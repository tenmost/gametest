// CITY VEGETATION (v1.125.0, Dainis — "City Vegetation and Environmental Details"): procedural low-poly trees in
// three designs, placed in natural groups on the grass around the district. Pure data (no Babylon): the SAME tree
// shape (trunk / branch tubes, roots, foliage lumps) feeds the collision boxes here and the drawing in
// render/vegetation, so what you see is what blocks you.
//  - street  = fairly straight trunk, rounded canopy (pavements, building entrances)
//  - curved  = thick S-curved trunk, asymmetric branches, irregular foliage (grass areas, cover)
//  - split   = wide trunk that splits into 2–3 big limbs, large irregular canopy, visible roots (real cover)
// Trunks (and the low part of the big limbs) are solid 'prop' boxes: they stop players, enemies and projectiles.
// Canopies are visual only.
import { v3 } from './math';
import type { Park } from './park';
import type { Rec } from './recreation';
import type { Box } from './mapData';
import type { R2 } from './district';

export type TreeKind = 'street' | 'curved' | 'split' | 'giant' | 'wide' | 'tall' | 'broken' | 'fallen' | 'stump' | 'ancient';
export type P3 = [number, number, number];
/** nat = part of the natural outskirts (not a roadside group). */
export interface Tree {
  kind: TreeKind; x: number; z: number; seed: number; s: number; yaw: number; nat?: boolean;
  /** ancient trees: how many of the roots are arches; roots left out (they would cross a path / a road / a building) */
  arch?: number; skip?: number[];
  /** fallen trunks: explicit length and end-radius factor (the spawn dividers) */
  len?: number; endK?: number;
  /** v1.172.1: branches (tube indices) and leaf lumps left out because they would grow into a building / under a roof */
  cut?: { t: number[]; l: number[] };
}
/** A tapered tube along a path (radius per point). `solid` tubes give collision below SOLID_H. */
export interface Tube {
  pts: P3[]; r: number[]; solid?: boolean;
  /** lying on the ground (a fallen trunk): its collision box reaches down to the ground */
  lying?: boolean;
  /** end cap: 'wood' = pale cut/broken wood, 'jag' = splintered spikes (snapped trunk), none = bark */
  cap?: 'wood' | 'jag';
  /** drawing: twist of the bark facets (rad per m) and fluting of the cross-section (0…0.2) — ancient trunks */
  twist?: number; lobes?: number;
  /** a root arch: only the parts low enough to bump into are solid (you walk under the middle) */
  arch?: boolean;
}
/** Foliage lump = jittered low-poly ellipsoid (radii r), `k` = 0 (dark, low) … 1 (bright, top). */
export interface Lump { c: P3; r: P3; k: number; seed: number }
export interface TreeShape { tubes: Tube[]; roots: Tube[]; lumps: Lump[]; leaf: P3; bark: P3 }

/** Collision reaches this high on trunks (players jump ~1.1 m, so the head never gets above it). */
export const SOLID_H = 3.4;
/** Overall tree size (all three designs). */
export const TREE_K = 1.2;

/** Small seeded generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const nrm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Direction from a heading (yaw, 0 = +z) and an elevation above the horizon. */
const dirOf = (yaw: number, el: number): P3 => [Math.sin(yaw) * Math.cos(el), Math.sin(el), Math.cos(yaw) * Math.cos(el)];

/** Leaf palettes (vertex tints over a near-white painted leaf texture): fresh green, yellow-green, deep green,
 *  and — rarely — an autumn orange (the reference shows both). */
const LEAVES: P3[] = [[0.5, 0.86, 0.26], [0.6, 0.88, 0.25], [0.4, 0.76, 0.3], [0.54, 0.8, 0.24], [0.44, 0.82, 0.32]];
const AUTUMN: P3[] = [[1.0, 0.6, 0.18], [0.96, 0.7, 0.2]];
const BARKS: P3[] = [[1.0, 1.0, 1.0], [1.06, 0.98, 0.92], [0.94, 0.92, 0.9]];

/** A path that leaves `p0` along `d0` and bends towards `d1` (quadratic), n+1 points. */
function bend(p0: P3, d0: P3, d1: P3, len: number, n: number): P3[] {
  const c = add(p0, mul(d0, len * 0.5)), e = add(c, mul(d1, len * 0.5)), out: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), cc = t * t;
    out.push([p0[0] * a + c[0] * b + e[0] * cc, p0[1] * a + c[1] * b + e[1] * cc, p0[2] * a + c[2] * b + e[2] * cc]);
  }
  return out;
}
const taper = (n: number, r0: number, r1: number, flare = 1) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1); return (r0 + (r1 - r0) * t) * (i === 0 ? flare : 1);
});

/** Lumps around a centre: one main lump + `n` satellites (irregular, never a perfect ball). */
function cluster(R: () => number, c: P3, rad: number, n: number, out: Lump[], squash = 0.78, k0 = 0.5) {
  out.push({ c, r: [rad * (0.95 + R() * 0.2), rad * squash * (0.95 + R() * 0.15), rad * (0.95 + R() * 0.2)], k: k0, seed: (R() * 1e9) | 0 });
  const a0 = R() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.8, h = (R() - 0.35) * rad * 0.7, d = rad * (0.6 + R() * 0.35), r = rad * (0.5 + R() * 0.25);
    out.push({ c: [c[0] + Math.cos(a) * d, c[1] + h, c[2] + Math.sin(a) * d], r: [r, r * squash * (0.9 + R() * 0.25), r * (0.9 + R() * 0.2)], k: Math.min(1, Math.max(0, k0 + h / (rad * 1.4))), seed: (R() * 1e9) | 0 });
  }
}

/** The shape of one tree in world coordinates (deterministic from its seed). */
export function treeShape(t: Tree): TreeShape {
  const R = rng(t.seed * 7919 + 13), s = t.s * TREE_K, O: P3 = [t.x, 0, t.z];
  const P = (p: P3): P3 => add(O, p);
  const tubes: Tube[] = [], roots: Tube[] = [], lumps: Lump[] = [];
  const leaf = R() < 0.08 ? AUTUMN[(R() * AUTUMN.length) | 0] : LEAVES[(R() * LEAVES.length) | 0];
  const bark = BARKS[(R() * BARKS.length) | 0];
  const rootRing = (n: number, r0: number, reach: number, y0: number) => {
    const a0 = R() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.6, L = reach * (0.7 + R() * 0.5), d: P3 = [Math.sin(a), 0, Math.cos(a)];
      const p0 = P([d[0] * r0 * 0.3, y0, d[2] * r0 * 0.3]), p1 = P([d[0] * L * 0.45, y0 * 0.55, d[2] * L * 0.45]), p2 = P([d[0] * L, -0.12, d[2] * L]);
      roots.push({ pts: [p0, p1, p2], r: [r0 * 0.42, r0 * 0.26, r0 * 0.08] });
    }
  };

  if (t.kind === 'street') {
    const h = (2.3 + R() * 0.6) * s, lean = dirOf(t.yaw, Math.PI / 2 - 0.06 - R() * 0.06);
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], lean, h + 0.1, 5);
    tubes.push({ pts: trunk, r: taper(6, 0.21 * s, 0.13 * s, 1.35), solid: true });
    const top = trunk[trunk.length - 1];
    // two short limbs into the crown
    for (let i = 0; i < 2; i++) {
      const d = dirOf(t.yaw + (i ? 2.2 : -1.9) + R() * 0.5, 0.75 + R() * 0.3), p0 = trunk[4];
      tubes.push({ pts: bend(p0, nrm(add(d, [0, 0.6, 0])), d, (0.9 + R() * 0.4) * s, 3), r: taper(4, 0.09 * s, 0.04 * s) });
    }
    const C = add(top, [0, 1.25 * s, 0]);
    cluster(R, C, 1.55 * s, 6 + ((R() * 2) | 0), lumps, 0.8, 0.55);
    lumps.push({ c: add(C, [(R() - 0.5) * 0.5, 1.0 * s, (R() - 0.5) * 0.5]), r: [0.95 * s, 0.75 * s, 0.95 * s], k: 1, seed: (R() * 1e9) | 0 });
    rootRing(4, 0.26 * s, 0.55 * s, 0.22 * s);
  } else if (t.kind === 'curved') {
    const h = (3.0 + R() * 0.5) * s, side = dirOf(t.yaw, 0), A = (1.35 + R() * 0.45) * s;
    // S-curve: leans out to one side, then turns back up
    const trunk: P3[] = [];
    for (let i = 0; i <= 7; i++) {
      const u = i / 7, off = A * (Math.sin(u * Math.PI * 0.9) * 0.95 - u * u * 0.45);
      trunk.push(P([side[0] * off, -0.1 + u * (h + 0.1), side[2] * off]));
    }
    tubes.push({ pts: trunk, r: taper(8, 0.36 * s, 0.2 * s, 1.3), solid: true });
    const top = trunk[7], mid = trunk[5];
    // asymmetric limbs: a long one over the bend side, a rising one, a short one back
    const limbs: [P3, number, number, number][] = [
      [mid, t.yaw + 0.3 + R() * 0.4, 0.22 + R() * 0.2, 2.5],
      [top, t.yaw + Math.PI * (0.8 + R() * 0.3), 0.9 + R() * 0.25, 1.7],
      [top, t.yaw - 1.4 - R() * 0.5, 0.55 + R() * 0.3, 1.35],
    ];
    for (const [p0, yaw, el, L0] of limbs) {
      const d = dirOf(yaw, el), L = L0 * s * (0.85 + R() * 0.3);
      const pts = bend(p0, nrm(add(d, [0, 0.5, 0])), nrm(add(d, [0, 0.35, 0])), L, 4);
      tubes.push({ pts, r: taper(5, 0.17 * s, 0.06 * s) });
      const end = pts[4];
      cluster(R, add(end, [0, 0.55 * s, 0]), (0.95 + R() * 0.35) * s, 3 + ((R() * 2) | 0), lumps, 0.74, 0.55);
    }
    cluster(R, add(top, [0, 0.9 * s, 0]), 1.15 * s, 3, lumps, 0.75, 0.75);
    rootRing(4, 0.4 * s, 0.9 * s, 0.32 * s);
  } else if (t.kind === 'split') {
    const h = (1.6 + R() * 0.35) * s, n = R() < 0.55 ? 2 : 3;
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], nrm([(R() - 0.5) * 0.15, 1, (R() - 0.5) * 0.15]), h + 0.1, 3);
    tubes.push({ pts: trunk, r: taper(4, 0.66 * s, 0.52 * s, 1.3), solid: true });
    const fork = trunk[3], a0 = t.yaw;
    for (let i = 0; i < n; i++) {
      const yaw = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5, el = 0.62 + R() * 0.2, d = dirOf(yaw, el), L = (3.2 + R() * 0.6) * s;
      const start = add(fork, [0, -0.35 * s, 0]);
      const pts = bend(start, nrm(add(d, [0, 0.15, 0])), nrm(add(d, [0, 1.1, 0])), L, 5);
      tubes.push({ pts, r: taper(6, 0.42 * s, 0.15 * s), solid: true });
      // a side limb from the middle
      const sd = dirOf(yaw + (R() < 0.5 ? 0.9 : -0.9), 0.4 + R() * 0.3), m = pts[3];
      const sp = bend(m, nrm(add(sd, [0, 0.4, 0])), sd, (1.4 + R() * 0.5) * s, 3);
      tubes.push({ pts: sp, r: taper(4, 0.15 * s, 0.05 * s) });
      const end = pts[5];
      cluster(R, add(end, [0, 0.45 * s, 0]), (1.7 + R() * 0.35) * s, 5 + ((R() * 2) | 0), lumps, 0.7, 0.6);
      cluster(R, add(sp[3], [0, 0.45 * s, 0]), 0.95 * s, 2, lumps, 0.74, 0.4);
    }
    // a lump over the fork joins the limbs into one wide crown
    cluster(R, add(fork, [0, 3.4 * s, 0]), 1.9 * s, 3, lumps, 0.66, 0.85);
    rootRing(5 + ((R() * 2) | 0), 0.7 * s, 1.7 * s, 0.5 * s);
  } else if (t.kind === 'giant') {
    // very old, very thick trunk (full cover), gnarled, four heavy limbs and a huge rounded crown
    const h = (2.3 + R() * 0.4) * s;
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], nrm([(R() - 0.5) * 0.25, 1, (R() - 0.5) * 0.25]), h + 0.1, 4);
    tubes.push({ pts: trunk, r: taper(5, 0.92 * s, 0.68 * s, 1.35), solid: true });
    const top = trunk[4], n = 4 + ((R() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const yaw = t.yaw + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.6, d = dirOf(yaw, 0.42 + R() * 0.35), L = (3.0 + R() * 0.9) * s;
      const pts = bend(add(top, [0, -0.45 * s, 0]), nrm(add(d, [0, 0.25, 0])), nrm(add(d, [0, 0.9, 0])), L, 5);
      tubes.push({ pts, r: taper(6, 0.5 * s, 0.16 * s), solid: true });
      // a knotty side limb
      const sd = dirOf(yaw + (R() < 0.5 ? 1 : -1) * (0.8 + R() * 0.4), 0.3 + R() * 0.3), sp = bend(pts[2], nrm(add(sd, [0, 0.3, 0])), sd, (1.3 + R() * 0.6) * s, 3);
      tubes.push({ pts: sp, r: taper(4, 0.17 * s, 0.06 * s) });
      cluster(R, add(pts[5], [0, 0.5 * s, 0]), (1.75 + R() * 0.4) * s, 5, lumps, 0.72, 0.6);
      cluster(R, add(sp[3], [0, 0.35 * s, 0]), (0.95 + R() * 0.2) * s, 2, lumps, 0.75, 0.4);
    }
    cluster(R, add(top, [0, 3.0 * s, 0]), 2.4 * s, 4, lumps, 0.66, 0.9);
    rootRing(7, 1.0 * s, 2.3 * s, 0.75 * s);
  } else if (t.kind === 'wide') {
    // short trunk, long almost level limbs, a low flat crown (shade + cover from above)
    const h = (1.7 + R() * 0.3) * s;
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], nrm([(R() - 0.5) * 0.2, 1, (R() - 0.5) * 0.2]), h + 0.1, 3);
    tubes.push({ pts: trunk, r: taper(4, 0.46 * s, 0.36 * s, 1.35), solid: true });
    const top = trunk[3], n = 5 + ((R() * 2) | 0);
    for (let i = 0; i < n; i++) {
      const yaw = t.yaw + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5, d = dirOf(yaw, 0.32 + R() * 0.18), L = (3.3 + R() * 0.8) * s;
      const pts = bend(add(top, [0, -0.15 * s, 0]), nrm(add(d, [0, 0.55, 0])), nrm(add(d, [0, -0.05, 0])), L, 4);
      tubes.push({ pts, r: taper(5, 0.2 * s, 0.06 * s) });
      cluster(R, add(pts[4], [0, 0.35 * s, 0]), (1.25 + R() * 0.25) * s, 3, lumps, 0.55, 0.55);
      cluster(R, add(pts[2], [0, 0.65 * s, 0]), (1.1 + R() * 0.2) * s, 2, lumps, 0.55, 0.7);
    }
    cluster(R, add(top, [0, 1.3 * s, 0]), 1.7 * s, 3, lumps, 0.5, 0.95);
    rootRing(5, 0.5 * s, 1.1 * s, 0.38 * s);
  } else if (t.kind === 'tall') {
    // tall and narrow (poplar-like): thin straight trunk, a stack of upright lumps
    const h = (5.2 + R() * 1.2) * s, lean = dirOf(t.yaw, Math.PI / 2 - 0.03 - R() * 0.04);
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], lean, h + 0.1, 6);
    tubes.push({ pts: trunk, r: taper(7, 0.27 * s, 0.09 * s, 1.35), solid: true });
    const m = 5;
    for (let i = 0; i < m; i++) {
      const u = i / (m - 1), c = trunk[Math.min(6, 2 + Math.round(u * 4))], rr = (1.05 - u * 0.45) * s;
      lumps.push({ c: add(c, [(R() - 0.5) * 0.3 * s, 0.6 * s, (R() - 0.5) * 0.3 * s]), r: [rr * (0.9 + R() * 0.2), rr * 1.45, rr * (0.9 + R() * 0.2)], k: u, seed: (R() * 1e9) | 0 });
    }
    lumps.push({ c: add(trunk[6], [0, 1.5 * s, 0]), r: [0.45 * s, 0.8 * s, 0.45 * s], k: 1, seed: (R() * 1e9) | 0 });
    rootRing(4, 0.28 * s, 0.6 * s, 0.22 * s);
  } else if (t.kind === 'broken') {
    // half-dead: the top snapped off (splintered end), a dead limb, a few leaves left on one sprout
    const h = (2.5 + R() * 0.9) * s;
    const trunk = bend(P([0, -0.1, 0]), [0, 1, 0], nrm([(R() - 0.5) * 0.35, 1, (R() - 0.5) * 0.35]), h + 0.1, 4);
    tubes.push({ pts: trunk, r: taper(5, 0.5 * s, 0.38 * s, 1.35), solid: true, cap: 'jag' });
    const dd = dirOf(t.yaw, 0.35 + R() * 0.3);
    tubes.push({ pts: bend(trunk[3], nrm(add(dd, [0, 0.4, 0])), dd, (1.6 + R() * 0.6) * s, 3), r: taper(4, 0.15 * s, 0.05 * s), cap: 'wood' });
    if (R() < 0.75) {
      const sd = dirOf(t.yaw + Math.PI * (0.8 + R() * 0.4), 0.7 + R() * 0.2), sp = bend(trunk[2], nrm(add(sd, [0, 0.5, 0])), sd, (1.5 + R() * 0.4) * s, 3);
      tubes.push({ pts: sp, r: taper(4, 0.12 * s, 0.05 * s) });
      cluster(R, add(sp[3], [0, 0.4 * s, 0]), 0.85 * s, 2, lumps, 0.75, 0.6);
    }
    rootRing(5, 0.55 * s, 1.2 * s, 0.4 * s);
  } else if (t.kind === 'fallen') {
    // a whole trunk lying on the ground, the root plate torn out of the earth at one end, broken-off top at the other
    const d = dirOf(t.yaw, 0), sideV: P3 = [d[2], 0, -d[0]], L0 = (6.2 + R() * 1.8) * Math.min(s, 2.2), L = t.len ?? L0, r0 = 0.46 * s, eK = t.endK ?? (s > 1.5 ? 0.8 : 0.65);
    const pts: P3[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, wob = Math.sin(u * Math.PI) * 0.25 * s * (R() < 0.5 ? 1 : -1) * 0.5;
      const r = r0 * (1 - u * (1 - eK));
      pts.push(P(add(mul(d, u * L), add(mul(sideV, wob), [0, r * 0.92, 0]))));
    }
    tubes.push({ pts, r: taper(7, r0, r0 * eK), solid: true, lying: true, cap: R() < 0.5 ? 'jag' : 'wood', twist: s > 1.5 ? 0.06 : 0, lobes: s > 1.5 ? 0.06 : 0 });
    // root plate: roots fan out round the base, up into the air and down into the ground
    const base = P([0, r0, 0]);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + R() * 0.4, rd = nrm(add(mul(sideV, Math.cos(a)), [0, Math.sin(a), 0]));
      const reach = (1.0 + R() * 0.6) * s, p1 = add(base, add(mul(rd, reach * 0.55), mul(d, -0.25 * s))), p2 = add(base, add(mul(rd, reach), mul(d, -0.55 * s)));
      if (p2[1] < -0.2) p2[1] = -0.2;
      roots.push({ pts: [add(base, mul(d, 0.25 * s)), p1, p2], r: [0.24 * s, 0.14 * s, 0.05 * s] });
    }
    // two broken-off branch stubs, one with a little dry foliage
    for (let i = 0; i < 2; i++) {
      const at = pts[2 + i * 2], bd = nrm(add(mul(sideV, i ? -0.7 : 0.7), [0, 0.8, 0]));
      const sp = bend(at, bd, nrm(add(bd, mul(d, 0.4))), (0.9 + R() * 0.5) * s, 2);
      tubes.push({ pts: sp, r: taper(3, 0.13 * s, 0.06 * s), cap: 'wood' });
      if (i === 1) cluster(R, add(sp[2], [0, 0.25 * s, 0]), 0.55 * s, 2, lumps, 0.7, 0.4);
    }
  } else if (t.kind === 'ancient') {
    // ANCIENT FOREST GIANT (v1.131.0, Dainis's forest picture): a 3–6 m thick, twisted, fluted trunk with a wide
    // flared base, huge limbs (two long low ones that reach out over the paths), a crown that closes over the sky,
    // big snaking surface roots and root ARCHES you can walk under.
    const s = t.s, R0 = 1.6 * s, H = (6.6 + R() * 1.6) * s * 0.92, side = dirOf(t.yaw, 0), A = (0.45 + R() * 0.4) * s;
    const trunk: P3[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, off = A * Math.sin(u * Math.PI * 1.1) * (u < 0.15 ? u / 0.15 : 1);
      trunk.push(P([side[0] * off, -0.3 + u * (H + 0.3), side[2] * off]));
    }
    tubes.push({ pts: trunk, r: [R0 * 1.62, R0 * 1.24, R0 * 1.02, R0 * 0.94, R0 * 0.86, R0 * 0.78, R0 * 0.7], solid: true, twist: 0.28 + R() * 0.15, lobes: 0.13 + R() * 0.05, cap: 'wood' });
    const nL = 6 + ((R() * 2) | 0), lowA = R() * Math.PI * 2;
    for (let i = 0; i < nL; i++) {
      const low = i < 3, yaw = low ? lowA + i * (2.0 + R() * 0.5) : t.yaw + (i / nL) * Math.PI * 2 + (R() - 0.5) * 0.7;
      const el = low ? 0.12 + R() * 0.12 : 0.38 + R() * 0.3, d = dirOf(yaw, el), L = (low ? 10 + R() * 2.5 : 6.5 + R() * 2.5) * s * 0.85;
      const at = trunk[low ? 4 : 5 + ((R() * 2) | 0)];
      const pts = bend(add(at, mul(d, R0 * 0.4)), nrm(add(d, [0, 0.55, 0])), nrm(add(d, [0, low ? 0.05 : 0.25, 0])), L, 5);
      tubes.push({ pts, r: taper(6, (low ? 0.62 : 0.55) * s, 0.2 * s), twist: 0.15 });
      cluster(R, add(pts[5], [0, (low ? 0.6 : 1.1) * s, 0]), (3.4 + R() * 0.9) * s, 4, lumps, 0.6, 0.6);
      cluster(R, add(pts[3], [0, 1.6 * s, 0]), (2.6 + R() * 0.6) * s, 1, lumps, 0.62, 0.7);
      const sd = dirOf(yaw + (R() < 0.5 ? 1 : -1) * (0.7 + R() * 0.4), el + 0.25), sp = bend(pts[2], nrm(add(sd, [0, 0.3, 0])), sd, (3.6 + R()) * s * 0.85, 3);
      tubes.push({ pts: sp, r: taper(4, 0.26 * s, 0.09 * s) });
      cluster(R, add(sp[3], [0, 0.9 * s, 0]), (2.2 + R() * 0.5) * s, 1, lumps, 0.65, 0.5);
    }
    cluster(R, add(trunk[6], [0, 3.4 * s, 0]), 4.8 * s, 4, lumps, 0.58, 0.95);
    // roots: snaking surface roots + `arch` root arches
    const nR = 7 + ((R() * 3) | 0), arches = t.arch ?? 1, a0 = t.yaw + 0.4;
    for (let i = 0; i < nR; i++) {
      const a = a0 + (i / nR) * Math.PI * 2 + (R() - 0.5) * 0.35, d: P3 = [Math.sin(a), 0, Math.cos(a)], sd: P3 = [d[2], 0, -d[0]];
      const at = (dist: number, y: number, wig: number): P3 => P(add(mul(d, dist), add(mul(sd, wig), [0, y, 0])));
      if (i < arches) {
        const reach = (8.6 + R() * 1.4) * s * 0.92;
        if (!t.skip?.includes(i)) roots.push({ pts: [at(R0 * 0.55, Math.min(2.1 * s, 2.5), 0), at(R0 * 1.15, Math.min(2.9 * s, 3.4), 0.2 * s), at(Math.max(reach * 0.5, R0 * 1.9), 4.1, 0.5 * s), at(reach * 0.72, 3.5, 0.3 * s), at(reach * 0.88, 1.6, -0.2 * s), at(reach, -0.25, -0.4 * s)],
          r: [0.95 * s, 0.78 * s, 0.6 * s, 0.56 * s, 0.55 * s, 0.6 * s], solid: true, arch: true, twist: 0.2 });
      } else {
        const reach = (6.5 + R() * 3) * s * 0.9, w = (R() - 0.5) * 1.6 * s;
        if (!t.skip?.includes(i)) roots.push({ pts: [at(R0 * 0.55, 1.5 * s, 0), at(R0 * 1.25, 0.85 * s, w * 0.2), at(R0 * 1.9, 0.42, w * 0.6), at(reach * 0.72, 0.16, -w * 0.4), at(reach, -0.06, w * 0.3)],
          r: [0.9 * s, 0.62 * s, 0.4, 0.27, 0.12], solid: true, twist: 0.2 });
      }
    }
  } else {
    // stump: cut (pale top with rings) or snapped
    const h = (0.45 + R() * 0.35) * s;
    tubes.push({ pts: [P([0, -0.1, 0]), P([0, h * 0.5, 0]), P([(R() - 0.5) * 0.06, h, (R() - 0.5) * 0.06])], r: [0.58 * s, 0.52 * s, 0.5 * s], solid: true, cap: R() < 0.65 ? 'wood' : 'jag' });
    rootRing(5, 0.55 * s, 1.15 * s, 0.32 * s);
  }
  const tb = t.cut ? tubes.filter((_, i) => !t.cut!.t.includes(i)) : tubes, lp = t.cut ? lumps.filter((_, i) => !t.cut!.l.includes(i)) : lumps;
  if (t.kind === 'broken' || t.kind === 'fallen' || t.kind === 'stump') return { tubes: tb, roots, lumps: lp, leaf: t.kind === 'fallen' ? AUTUMN[(R() * 2) | 0] : leaf, bark: mul(bark, 0.9) as P3 };
  return { tubes: tb, roots, lumps: lp, leaf, bark };
}

/** Collision boxes for a tree: each solid tube segment below SOLID_H becomes an AABB around its axis (slightly
 *  inside the drawn bark, so you never bump into air). */
export function treeBoxes(t: Tree, sh = treeShape(t)): Box[] {
  const out: Box[] = [];
  for (const tb of sh.tubes) out.push(...tubeBoxes(tb, false));
  for (const tb of sh.roots) out.push(...tubeBoxes(tb, true));
  return out;
}
/** Collision boxes of one solid tube (roots: the box wraps the whole round root). */
export function tubeBoxes(tb: Tube, root: boolean): Box[] {
  const out: Box[] = [];
  if (!tb.solid) return out;
  for (let i = 0; i < tb.pts.length - 1; i++) {
    const a = tb.pts[i], b = tb.pts[i + 1];
    if (Math.min(a[1], b[1]) >= SOLID_H) { if (tb.arch) continue; break; }
    // root arches: the high middle is open (head room under it)
    if (tb.arch && Math.min(a[1] - tb.r[i], b[1] - tb.r[i + 1]) > 2.0) continue;
    // a thick upright trunk: two crossed boxes follow the round bark better than one square box
    const rr = Math.min(tb.r[i], tb.r[i + 1]);
    if (!tb.lying && !tb.arch && rr > 0.7 && Math.abs(b[1] - a[1]) > Math.hypot(b[0] - a[0], b[2] - a[2])) {
      const y0 = Math.max(0, Math.min(a[1], b[1])), y1 = Math.min(SOLID_H, Math.max(a[1], b[1])), cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2;
      const dx = Math.abs(b[0] - a[0]) / 2, dz = Math.abs(b[2] - a[2]) / 2, L = rr * 0.9, S2 = rr * 0.48;
      if (y1 - y0 < 0.05) continue;
      out.push({ min: v3(cx - dx - L, y0, cz - dz - S2), max: v3(cx + dx + L, y1, cz + dz + S2), kind: 'prop' });
      out.push({ min: v3(cx - dx - S2, y0, cz - dz - L), max: v3(cx + dx + S2, y1, cz + dz + L), kind: 'prop' });
      continue;
    }
    const r = Math.min(tb.r[i], tb.r[i + 1]) * 0.82;
    const y0 = tb.lying ? 0 : root ? Math.max(0, Math.min(a[1], b[1]) - r) : Math.max(0, Math.min(a[1], b[1])), y1 = Math.min(SOLID_H, Math.max(a[1], b[1]) + (tb.lying || root ? r : 0));
    if (y1 - y0 < 0.05) continue;
    // clip the segment to y ≤ SOLID_H so a leaning limb's box doesn't reach out sideways above the cut
    const f = b[1] > SOLID_H ? (SOLID_H - a[1]) / (b[1] - a[1]) : 1, bx = a[0] + (b[0] - a[0]) * f, bz = a[2] + (b[2] - a[2]) * f;
    out.push({ min: v3(Math.min(a[0], bx) - r, y0, Math.min(a[2], bz) - r), max: v3(Math.max(a[0], bx) + r, y1, Math.max(a[2], bz) + r), kind: 'prop' });
  }
  return out;
}

/** Street furniture + small plants (v1.125.0). `dir` = the way a bench / bin faces (0 +z, 1 +x, 2 −z, 3 −x). */
export type Dir = 0 | 1 | 2 | 3;
export type BushKind = 'low' | 'full' | 'tall' | 'spread' | 'huge';
export type RockSize = 'small' | 'med' | 'big' | 'huge';
export type TuftKind = 'grass' | 'flowers' | 'weeds' | 'mushroom';
export interface Bench { x: number; z: number; dir: Dir; nat?: boolean }
export interface Bin { x: number; z: number; dir: Dir; nat?: boolean }
/** r = explicit radii (x, height, z) for one-off boulders (the spawn rock walls) */
export interface Rock { x: number; z: number; size: RockSize; seed: number; yaw: number; nat?: boolean; r?: [number, number, number] }
export interface Bush { x: number; z: number; kind: BushKind; seed: number; s: number; nat?: boolean }
export interface Tuft { x: number; z: number; kind: TuftKind; seed: number; s: number; nat?: boolean; /** ground height (pavement weeds) */ y?: number; /** decorative extra (thinned on LOW graphics) */ fx?: boolean }

export const BENCH = { len: 1.8, depth: 0.62, seat: 0.46, back: 0.9 };
export const BIN = { w: 0.6, h: 0.98 };
/** Rock radii (x, height, z) before the seeded squash. A big rock hides a crouching player (crouch height 1.15). */
export const ROCK: Record<RockSize, [number, number, number]> = { small: [0.32, 0.24, 0.28], med: [0.62, 0.55, 0.52], big: [1.25, 1.4, 0.95], huge: [2.1, 2.35, 1.65] };
export function rockRadii(r: Rock): [number, number, number] {
  if (r.r) return r.r;
  const R = rng(r.seed * 31 + 5), b = ROCK[r.size], k = 0.9 + R() * 0.25;
  return [b[0] * k * (0.9 + R() * 0.2), b[1] * (0.95 + R() * 0.1), b[2] * k * (0.9 + R() * 0.2)];
}
/** Local frame of a facing: u = along (to the right of the facing), f = facing. */
export const DIRV: Record<Dir, { f: [number, number]; u: [number, number] }> = {
  0: { f: [0, 1], u: [-1, 0] }, 1: { f: [1, 0], u: [0, 1] }, 2: { f: [0, -1], u: [1, 0] }, 3: { f: [-1, 0], u: [0, -1] },
};
export function benchBoxes(b: Bench): Box[] {
  const { f, u } = DIRV[b.dir], L = BENCH.len / 2, D = BENCH.depth / 2;
  const at = (a: number, c: number): [number, number] => [b.x + u[0] * a + f[0] * c, b.z + u[1] * a + f[1] * c];
  const rect = (a0: number, c0: number, a1: number, c1: number, y1: number): Box => {
    const p = at(a0, c0), q = at(a1, c1);
    return { min: v3(Math.min(p[0], q[0]), 0, Math.min(p[1], q[1])), max: v3(Math.max(p[0], q[0]), y1, Math.max(p[1], q[1])), kind: 'prop' };
  };
  return [rect(-L, -D, L, D * 0.6, BENCH.seat), rect(-L, -D, L, -D + 0.16, BENCH.back)];
}
/** A huge bush (radius ≈ 1.25·s): soft, but its 'foliage' box hides a player inside from enemy eyes. */
export const HUGE_BUSH = { r: 1.25, h: 1.85 };
export function bushBox(b: Bush): Box | null {
  if (b.kind !== 'huge') return null;
  const r = HUGE_BUSH.r * b.s * 0.8;
  return { min: v3(b.x - r, 0, b.z - r), max: v3(b.x + r, HUGE_BUSH.h * Math.min(1.1, b.s), b.z + r), kind: 'foliage' };
}
export const binBox = (b: Bin): Box => ({ min: v3(b.x - BIN.w / 2, 0, b.z - BIN.w / 2), max: v3(b.x + BIN.w / 2, BIN.h, b.z + BIN.w / 2), kind: 'prop' });
export function rockBox(r: Rock): Box | null {
  if (r.size === 'small') return null; // pebbles: visual only
  const [rx, ry, rz] = rockRadii(r), c = Math.abs(Math.cos(r.yaw)), sn = Math.abs(Math.sin(r.yaw));
  const hx = (rx * c + rz * sn) * 0.7, hz = (rx * sn + rz * c) * 0.7;
  return { min: v3(r.x - hx, 0, r.z - hz), max: v3(r.x + hx, ry * 0.92, r.z + hz), kind: 'prop' };
}

/** Group templates. Local coordinates: a = along the road (right of the facing), b = back from the front line (away
 *  from the road / open side). Every group is varied by its seed (mirror, bush designs, tree design, extra bits). */
type GroupKind = 'rest' | 'green' | 'street' | 'cover' | 'bed';
/** [template, x, z, facing (towards the road / open side)] — roadsides with street lamps, around the main
 *  warehouse, Warehouse 1 + 2 and between the buildings. Empty fields (exits, north/south meadows) stay empty. */
const GROUPS: [GroupKind, number, number, Dir][] = [
  // main warehouse, west strip (pavement x −33.5, faces the road to the west)
  ['cover', -32.8, -26.4, 3], ['street', -32.6, -18.6, 3], ['rest', -32.7, -7.0, 3], ['street', -32.6, 3.6, 3], ['bed', -32.6, -10.6, 3],
  // main warehouse, east strip
  ['street', 32.6, -26.0, 1], ['rest', 32.7, -21.0, 1], ['bed', 32.6, -9.6, 1], ['street', 32.6, -5.0, 1], ['green', 32.0, 3.5, 1],
  // north branch road, west side (north-east of the main warehouse)
  ['street', 32.6, 12.5, 1], ['green', 32.2, 19.0, 1], ['rest', 32.6, 31.0, 1],
  // branch road along the north side of the main warehouse
  ['street', -3.0, 40.6, 0], ['rest', 10.0, 40.6, 0], ['cover', 16.5, 40.6, 0], ['rest', 24.5, 40.6, 0],
  ['street', 6.0, 55.4, 2], ['street', 20.0, 55.4, 2],
  // between the main warehouse and Warehouse 2
  ['green', -3.5, 27.5, 3], ['cover', -14.5, 21.5, 2],
  // around Warehouse 2 (yard x −37…−7.5, z 33…65)
  ['rest', -27.0, 26.2, 2], ['green', -17.0, 25.6, 2], ['street', -38.4, 40.0, 1], ['street', -38.4, 56.0, 1], ['cover', -4.4, 36.5, 1],
  // west road: south side = in front of Warehouse 1, north side = the military fence
  ['green', -74.0, -5.6, 0], ['rest', -64.5, -5.4, 0], ['street', -57.0, -5.6, 0], ['cover', -51.0, -5.6, 0],
  ['street', -74.5, 9.8, 2], ['bed', -66.0, 9.6, 2], ['street', -49.5, 9.8, 2],
  // Warehouse 1, east side (strip by the west vertical road)
  ['bed', -46.9, -18.0, 1], ['bed', -46.9, -40.0, 1],
  // south side of the front road (in front of the car park)
  ['rest', -20.5, -58.9, 0], ['street', -12.0, -58.9, 0], ['cover', -6.5, -58.9, 0], ['street', 6.0, -58.9, 0],
  ['bed', 11.5, -58.9, 0], ['street', 16.5, -58.9, 0], ['rest', 24.0, -58.9, 0],
  // v1.154.0 (Dainis: "more bushes and stones around the trees by the shop"): more cover round the park + warehouse sides
  ['cover', 0.5, 34.5, 2], ['green', 20.5, 33.0, 0], ['cover', 28.5, 24.5, 3], ['bed', -10.5, 33.5, 0], ['cover', -20.5, 37.0, 2],
  ['cover', -32.8, -14.6, 3], ['cover', 32.6, -15.2, 1], ['cover', 32.6, 7.8, 1],
];

export interface VegCtx {
  boxes: Box[];
  /** the central park's built parts (gazebo, stone walls, flower beds) */
  park?: Park;
  /** the southern recreation area's built parts */
  rec?: Rec;
  /** the spawn shields + dividers (collision only): dressed as boulder walls / giant fallen trunks */
  spawnWalls?: Box[];
  /** Ground that must stay clear (roads, driveways, pavements, the car park, compounds, exits). */
  clear: R2[];
  /** Points that need open space around them: [x, z, radius] (spawns, enemy anchors, loot). */
  keep: [number, number, number][];
}
/** Dirt footpath (centre line + width), dirt patch, low grassy mound (v1.128.0, natural outskirts). */
export interface Path { pts: [number, number][]; w: number }
export interface Patch { x: number; z: number; r: number; seed: number }
export interface Mound { x: number; z: number; rx: number; rz: number; h: number }
export const MOUND_STEP = 0.12;
/** Height of a mound's surface at (x, z) (0 outside). */
export const moundY = (m: Mound, x: number, z: number) => { const q = ((x - m.x) / m.rx) ** 2 + ((z - m.z) / m.rz) ** 2; return q < 1 ? m.h * (1 - q) : 0; };
/** Walkable terraces under a mound (stepped boxes, each level MOUND_STEP high, never above the drawn surface). */
export function moundBoxes(m: Mound): Box[] {
  const out: Box[] = [], n = Math.floor(m.h / MOUND_STEP + 1e-6), dz = 0.5;
  for (let k = 1; k <= n; k++) {
    const y = k * MOUND_STEP, sk = Math.sqrt(1 - y / m.h), hz = m.rz * sk;
    for (let z0 = -hz; z0 < hz - 1e-6; z0 += dz) {
      const z1 = Math.min(hz, z0 + dz), zo = Math.max(Math.abs(z0), Math.abs(z1)), hx = m.rx * sk * Math.sqrt(Math.max(0, 1 - (zo / hz) ** 2));
      if (hx < 0.15) continue;
      out.push({ min: v3(m.x - hx, 0, m.z + z0), max: v3(m.x + hx, y, m.z + z1), kind: 'hidden' });
    }
  }
  return out;
}

/** Northern natural outskirts (Dainis's plan, area A): winding dirt paths from the north spawns to the pavement, the
 *  gap between the military base and Warehouse 2, and round exit B. */
export const PATHS: Path[] = [
  // ANCIENT FOREST (v1.131.0): narrow trails winding between the giants — N1 → round the military fence → north of
  // Warehouse 2 → the branch-road pavement; N2 → south; N3 → past exit B; links between them; loops behind the spawns
  { w: 1.3, pts: [[-59.5, 83], [-57.5, 78.5], [-51, 76.2], [-44, 74.8]] },
  { w: 1.4, pts: [[-44, 74.8], [-35, 73.2], [-26.5, 72.6], [-18, 70.5], [-9, 68.6], [-5.2, 66.6], [-4.4, 62.5], [-5, 54]] },
  { w: 1.3, pts: [[5.8, 83], [6.6, 77.5], [3.6, 72.4], [5.8, 66], [9.5, 60], [12.2, 54]] },
  { w: 1.3, pts: [[59.4, 83], [58, 77], [55.6, 70], [53.4, 62], [49.2, 57], [46, 54]] },
  // the gap between the military fence and Warehouse 2 down to the west road
  { w: 1.3, pts: [[-44, 74.8], [-40.6, 73.6], [-40.1, 70.5], [-40.1, 63], [-41.15, 56], [-39.9, 48], [-41.15, 40], [-40, 31], [-39.8, 20], [-40.2, 8.3]] },
  { w: 1.2, pts: [[-9, 68.6], [-2, 70.6], [3.6, 72.4]] },
  { w: 1.3, pts: [[6.6, 77.5], [15, 73], [26, 73.4], [31, 75.4], [36, 79.4], [46, 80], [56.5, 74.5]] },
  { w: 1.2, pts: [[-60, 90.5], [-55, 96.5], [-44, 99], [-33, 99.5], [-27, 99.7], [-21, 99.3], [-10, 96], [-4.5, 91.5]] },
  { w: 1.2, pts: [[4.5, 91.5], [10, 97], [21, 99.3], [27, 99.7], [33, 99.5], [45, 97.6], [56, 94], [60.5, 90.5]] },
  // central park (v1.129.0, area B): from the branch-road pavement to the east pavement, a north spur, the gazebo
  // spur, and west past the bench south of Warehouse 2 to the gap path
  { w: 1.8, pts: [[1.5, 41.8], [2.5, 37], [6, 33.5], [12, 31.6], [19, 30.8], [25, 27.5], [29, 24], [33.8, 23.2]] },
  { w: 1.6, pts: [[20.8, 41.8], [20.5, 36], [19, 30.8]] },
  { w: 1.6, pts: [[6, 33.5], [-1, 32.6], [-7.5, 31.2], [-11.5, 27.6], [-15, 25], [-21, 24.7], [-27, 24.5], [-33, 24.3], [-39.85, 24.6]] },
  { w: 1.4, pts: [[10.6, 32], [10.5, 28.3]] },
  // southern recreation area (v1.130.0, area C): S2 → pavement, pavement → playground / court, playground ↔ S2 path ↔
  // court, court → round the north of exit D → picnic shelter → S3 and back to the end of the pavement, S1 → the
  // construction site's broken panel and on to the playground's west gate
  { w: 1.8, pts: [[-7, -83], [-6.6, -78.5], [-3.4, -70], [-1.9, -63], [-0.8, -57.6]] },
  { w: 1.6, pts: [[-14.2, -57.6], [-14.2, -63.9]] },
  { w: 1.6, pts: [[14.5, -57.6], [14.5, -64.2]] },
  { w: 1.4, pts: [[-8.3, -70], [-3.4, -70]] },
  { w: 1.4, pts: [[-3.4, -70], [4.8, -68.4]] },
  { w: 1.5, pts: [[25.4, -68.4], [29.5, -63.6], [36, -61.4], [48, -61.2], [55.5, -63.2], [58.6, -64.6]] },
  { w: 1.6, pts: [[59.2, -83], [57.8, -76], [59.4, -69.4]] },
  { w: 1.6, pts: [[55.5, -63.2], [50, -60.2], [44.2, -57.6]] },
  { w: 1.6, pts: [[-58, -83], [-58.6, -77.6], [-63.8, -76.6], [-64.2, -74]] },
  { w: 1.4, pts: [[-58.6, -77.6], [-45, -78.6], [-30.6, -76.3], [-27, -75.8], [-23, -75.7], [-21.3, -73]] },
];
export const PATCHES: [number, number, number][] = [
  [-44, 74.8, 2.3], [-9, 68.6, 1.9], [3.6, 72.4, 1.9], [6.6, 77.5, 1.8], [56.5, 74.5, 1.8], [-60, 90.5, 1.8], [60.5, 90.5, 1.8], [33, 99.4, 1.4], [-33, 99.4, 1.4],
];
/** Low grassy mounds (none in the ancient forest: the roots make the floor uneven). */
export const MOUNDS: Mound[] = [];
/** Natural clusters: [kind, x, z, size, yaw] — trees (any TreeKind) and rocks ('rock:<size>'). Bushes, grass and
 *  flowers are scattered round each one by its seed. Big trees, fallen trunks and big rocks are cover. */
type NatItem = [string, number, number, number, number, number?];
const NATURE: NatItem[] = [
  // ANCIENT FOREST (v1.131.0, Dainis's forest picture): giants with 3–6 m trunks ('ancient', size 1–1.6, last = how
  // many root arches), giant fallen trunks ('fallen' size ≈ 2), huge bushes to hide in ('bush:huge'), boulders
  ['fallen', 25.5, 59, 2.3, 1.52, 7], ['fallen', -43, 80.5, 2.4, 1.9],
  ['ancient', -74, 95, 1.4, 0.3, 1], ['ancient', -48, 91.5, 1.25, 2.0, 1], ['ancient', -74, 75.8, 1.05, 1.0, 1], ['ancient', -36, 84, 1.15, 4.0, 1],
  ['ancient', -16, 90, 1.6, 1.2, 2], ['ancient', -15, 77, 1.2, 0.6, 1], ['ancient', 15, 90, 1.45, 2.5, 2], ['ancient', 14, 80.5, 1.15, 3.6, 1],
  ['ancient', 1, 64, 1.0, 5.0, 1], ['ancient', 21, 63, 1.25, 1.7, 1], ['ancient', 38, 91, 1.4, 0.9, 1], 
  ['ancient', 75, 95, 1.35, 4.4, 1], ['ancient', 74, 77.5, 1.1, 0.2, 1], ['ancient', 64, 63.5, 1.15, 2.2, 1], ['ancient', 49, 86.5, 1.0, 5.5, 1],
  ['ancient', -1, 75.2, 1.1, 3.4, 1], ['ancient', -63, 75.5, 0.95, 0.5, 1], ['ancient', 65, 73.5, 1.1, 4.9, 1], ['ancient', -10, 83.5, 0.95, 3.0, 1], ['ancient', -55, 86.5, 1.0, 2.4, 1], ['ancient', -77, 87, 1.0, 1.1, 1], ['ancient', -11, 79.5, 1.0, 4.4, 1],
  ['ancient', 56, 90.5, 1.0, 5.2, 1], ['ancient', 74.5, 85, 0.95, 2.9, 1], 
  ['bush:huge', -71.5, 80.8, 1.35, 0], ['bush:huge', -59, 80.8, 1.35, 0], ['bush:huge', -6.8, 81.2, 1.3, 0], ['bush:huge', 6.8, 81.2, 1.3, 0],
  ['bush:huge', 59, 80.8, 1.35, 0], ['bush:huge', 71.5, 80.8, 1.35, 0], ['bush:huge', -22, 75.8, 1.3, 0], ['bush:huge', 22, 77, 1.3, 0],
  ['bush:huge', -48, 79, 1.3, 0], ['bush:huge', 48, 76, 1.2, 0], ['bush:huge', 30, 64, 1.3, 0], ['bush:huge', -2, 66.5, 1.2, 0], ['bush:huge', 66, 70, 1.3, 0],
  ['bush:huge', -56, 84.5, 1.3, 0], ['bush:huge', -73, 84, 1.4, 0], ['bush:huge', -52, 80.5, 1.2, 0], ['bush:huge', -64, 75.5, 1.3, 0],
  ['bush:huge', -6.5, 78, 1.3, 0], ['bush:huge', 7.5, 82, 1.2, 0], ['bush:huge', 10.5, 74, 1.3, 0], ['bush:huge', -3, 74.5, 1.2, 0], ['bush:huge', -10, 72, 1.2, 0],
  ['bush:huge', 56, 83.5, 1.3, 0], ['bush:huge', 69, 74.5, 1.3, 0], ['bush:huge', 61, 76.5, 1.2, 0], ['bush:huge', -44, 85, 1.4, 0], ['bush:huge', -30, 78, 1.3, 0],
  ['bush:huge', 31, 86, 1.3, 0], ['bush:huge', 44, 90, 1.3, 0], ['bush:huge', -24, 84, 1.4, 0], ['bush:huge', 20, 84, 1.3, 0], ['bush:huge', -40, 92, 1.2, 0],
  ['bush:huge', 72.5, 90, 1.3, 0], ['bush:huge', -72, 91.5, 1.3, 0], ['bush:huge', 18, 68, 1.3, 0], ['bush:huge', 0, 58.5, 1.2, 0], ['bush:huge', 60, 58, 1.3, 0],
  // v1.141.0: the old exit-B spot (x 35–52, z 64–76) is forest now
  ['ancient', 40.5, 71, 1.15, 2.7, 1], ['ancient', 47.5, 66.5, 0.95, 4.1, 1], ['bush:huge', 36, 66, 1.3, 0], ['bush:huge', 45, 74.5, 1.25, 0],
  ['bush:huge', 51, 71.5, 1.2, 0], ['rock:huge', 35.5, 74.5, 1, 1.2], ['rock:big', 43.2, 64, 1, 0.3], ['fallen', 50.5, 76.5, 0.9, 0.5],
  ['rock:huge', -30, 90, 1, 0.7], ['rock:big', -27.8, 88.6, 1, 2.1], ['rock:huge', 43, 85.5, 1, 1.9], ['rock:huge', 69, 66, 1, 2.6], ['rock:big', 8, 70, 1, 0.4],
  // central park (between the main shop and the branch road)
  ['giant', 18, 24.2, 0.95, 0.9], ['wide', -22, 31, 0.95, 1.7], ['tall', -21.5, 21.8, 0.95, 0], ['tall', -2.8, 21.6, 0.9, 0], ['tall', 13, 21.6, 0.95, 0],
  ['tall', 24, 22, 0.9, 0], ['curved', 4.5, 39, 0.9, 2.2], ['rock:big', 5.5, 28.5, 1, 0.4], ['rock:med', 4, 29.6, 1, 1.9],
  ['rock:med', -2.5, 36.8, 1, 0.8], ['stump', 26.5, 30, 0.85, 0],
  // southern recreation area (kept open: lanes between the court, playground and shelter)
  ['tall', 8, -79.5, 0.95, 0], ['tall', 13, -79.8, 0.9, 0], ['tall', 18, -79.5, 0.95, 0], ['tall', 23, -79.8, 0.9, 0], ['tall', -24.5, -82, 0.95, 0],
  ['wide', -14, -79.5, 0.95, 2.1], ['giant', 35, -86, 0.95, 1.3], ['wide', 56, -80.5, 0.9, 0.6], ['curved', 68.5, -62.5, 0.9, 3.9], ['broken', 74, -70, 0.9, 1.1],
  ['stump', 70, -76, 0.85, 0], ['rock:big', 30, -79.6, 1, 0.5], ['rock:med', 28.6, -77.4, 1, 2.2], ['rock:big', 73, -63, 1, 2.6], ['split', -36.5, -82, 0.9, 0.7],
  ['curved', -7.5, -79.5, 0.85, 5.5], ['rock:med', -46, -81.5, 1, 1.0],
];
/** Park benches + bins: [x, z, facing] (benches face a path; every bench gets a small paved pad). */
const PARK_BENCH: [number, number, Dir][] = [[15.5, 33.5, 2], [-23.5, 22.4, 0], [22.35, 34.0, 3],
  /* recreation: by the court, in the playground, by the shelter */ [9.5, -62.9, 2], [20.5, -62.9, 2], [-11.8, -74.4, 0], [56.9, -72.2, 1]];
const PARK_BIN: [number, number, Dir][] = [[17.6, 33.5, 2], [-25.6, 22.4, 0], [22.35, 36.1, 3],
  [11.6, -62.9, 2], [-9.6, -74.4, 0], [59.5, -62.5, 1], [22.5, -62.9, 2]];

/** v1.154.0: a dry-stone wall dressing a spawn divider, with a plank hut leaning on it (door in its outer wall). */
export interface Hut { x0: number; z0: number; x1: number; z1: number; h: number; side: number; door: [number, number]; crate: [number, number]; ammo: [number, number]; seed: number }
export interface StoneWall { x: number; z0: number; z1: number; t: number; seed: number; hut?: Hut }
const bx3 = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), kind: 'prop' });
export interface Vegetation {
  walls: StoneWall[]; huts: Hut[];
  trees: Tree[]; benches: Bench[]; bins: Bin[]; rocks: Rock[]; bushes: Bush[]; tufts: Tuft[];
  paths: Path[]; patches: Patch[]; mounds: Mound[]; park?: Park; rec?: Rec;
  boxes: Box[]; dropped: { what: string; x: number; z: number; why: string }[];
}

/** Builds every group; each item that would hit geometry, a road / pavement, an exit or an important point is left
 *  out on its own (the rest of the group stays). */
export function buildVegetation(ctx: VegCtx): Vegetation {
  const V: Vegetation = { walls: [], huts: [], trees: [], benches: [], bins: [], rocks: [], bushes: [], tufts: [], paths: PATHS, patches: [], mounds: MOUNDS, park: ctx.park, rec: ctx.rec, boxes: [], dropped: [] };
  const pk = ctx.park, gz = pk?.gazebo;
  /** inside the gazebo (+ its eaves) or a flower bed: no random planting there */
  const rc = ctx.rec, inR = (x: number, z: number, r: number, q: { x0: number; z0: number; x1: number; z1: number }, m: number) => x > q.x0 - r - m && x < q.x1 + r + m && z > q.z0 - r - m && z < q.z1 + r + m;
  const inPark = (x: number, z: number, r: number) => (!!pk && ((gz && Math.abs(x - gz.x) < gz.half + 0.45 + r && Math.abs(z - gz.z) < gz.half + 0.45 + r)
    || pk.beds.some((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r)))
    || (!!rc && (inR(x, z, r, rc.court, 1.2) || inR(x, z, r, rc.playground, 0.4)
      || inR(x, z, r, { x0: rc.shelter.x - rc.shelter.hx, z0: rc.shelter.z - rc.shelter.hz, x1: rc.shelter.x + rc.shelter.hx, z1: rc.shelter.z + rc.shelter.hz }, 0.6)
      || rc.tables.some((T) => inR(x, z, r, { x0: T.x - T.len / 2, z0: T.z - 0.8, x1: T.x + T.len / 2, z1: T.z + 0.8 }, 0.5))));
  const segs: [number, number, number, number, number][] = [];
  for (const p of PATHS) for (let i = 0; i < p.pts.length - 1; i++) segs.push([p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1], p.w / 2]);
  /** Distance from a point to the edge of the nearest footpath (negative = on the path). */
  const pathD = (x: number, z: number) => {
    let d = 1e9;
    for (const [ax, az, bx, bz, hw] of segs) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t) - hw);
    }
    return d;
  };
  const inMound = (x: number, z: number, r: number) => MOUNDS.find((m) => ((x - m.x) / (m.rx + r)) ** 2 + ((z - m.z) / (m.rz + r)) ** 2 < 1);
  for (const m of MOUNDS) V.boxes.push(...moundBoxes(m));
  const solid = ctx.boxes.filter((b) => b.kind !== 'floor' && !(b.max.x - b.min.x > 60 || b.max.z - b.min.z > 60));
  // v1.172.1 (Dainis: "trees coming through the roof" on the military HQ's first floor): every raised slab (a roof
  // or an upper floor) marks a covered space; branches and leaf lumps that would reach under it are left out.
  const roofs = solid.filter((b) => b.min.y > 0.5 && b.max.y >= 2.4 && b.max.x - b.min.x >= 2.5 && b.max.z - b.min.z >= 2.5);
  const canopyCut = (t: Tree) => {
    delete t.cut;
    const sh = treeShape(t), cut = { t: [] as number[], l: [] as number[] };
    const under = (x: number, y: number, z: number, m: number) => roofs.some((b) => x > b.min.x - m && x < b.max.x + m && z > b.min.z - m && z < b.max.z + m && y < b.max.y + 0.3);
    sh.tubes.forEach((tb, i) => { if (i > 0 && tb.pts.some((p, k) => under(p[0], p[1] - tb.r[k], p[2], tb.r[k] + 0.15))) cut.t.push(i); });
    sh.lumps.forEach((l, i) => { if (under(l.c[0], l.c[1] - l.r[1], l.c[2], Math.max(l.r[0], l.r[2]) + 0.15)) cut.l.push(i); });
    if (cut.t.length || cut.l.length) t.cut = cut;
  };
  const mine: Box[] = []; // solid items placed so far
  const boxD = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
  /** r = footprint, edge = margin to roads / pavements, gap = walkable gap to solid geometry (0 = just not inside),
   *  tall = crown radius kept off tall walls. */
  const fits = (what: string, x: number, z: number, r: number, edge: number, gap: number, tall = 0, keepR = r, gapMine = Math.min(gap, 0.45)) => {
    let why = '';
    const cl = ctx.clear.find((q) => x > q[0] - edge && x < q[2] + edge && z > q[1] - edge && z < q[3] + edge);
    const kp = ctx.keep.find(([px, pz, pr]) => Math.hypot(px - x, pz - z) <= pr + keepR);
    const pd = pathD(x, z), md = inMound(x, z, r);
    if (cl) why = 'clear ' + cl.map((v) => v.toFixed(1)).join(',');
    else if (kp) why = 'keep ' + kp.join(',');
    else if (pd < (gap > 0 ? r + 0.35 : Math.min(r, 0.6) + 0.1)) why = 'path ' + pd.toFixed(2);
    else if (md) why = 'mound ' + md.x + ',' + md.z;
    else if (what !== 'bench' && what !== 'bin' && inPark(x, z, r)) why = 'park structure';
    else for (const b of [...solid, ...mine]) {
      const d = boxD(b, x, z), gp = mine.includes(b) ? gapMine : gap;
      if (d < r + gp || (tall && b.max.y > 2.5 && b !== undefined && d < tall)) { why = `box ${b.kind} ${b.min.x.toFixed(1)},${b.min.z.toFixed(1)}..${b.max.x.toFixed(1)},${b.max.z.toFixed(1)}`; break; }
    }
    if (why) V.dropped.push({ what, x, z, why });
    return !why;
  };
  // ------------------------------------------------------------------ spawn walls → boulders + fallen giants (v1.131.0)
  (ctx.spawnWalls ?? []).forEach((w, wi) => {
    const cx = (w.min.x + w.max.x) / 2, cz = (w.min.z + w.max.z) / 2, lx = w.max.x - w.min.x, lz = w.max.z - w.min.z;
    if (lz > lx * 4) {
      // divider: a giant fallen trunk along it, the torn-up root plate at the end that faces the spawns' open side
      // root plate at the map-edge end, the thinner broken end towards the middle of the map (paths pass there)
      // v1.154.0 (Dainis: "those big fallen trees are ugly — maybe a small building with loot"): an old dry-stone wall
      // (the invisible collision stays the same) with a little plank hut leaning on it half-way along: door, crate, ammo
      const R = rng(wi * 7919 + 3), side = wi % 2 ? -1 : 1, xw = side > 0 ? w.max.x : w.min.x;
      const hz = cz + (R() - 0.5) * 6, HL = 2.1, HD = 3.0, HH = 2.5, xo = xw + side * HD;
      const hut: Hut = { x0: Math.min(xw, xo), x1: Math.max(xw, xo), z0: hz - HL, z1: hz + HL, h: HH, side, door: [hz - 0.85, hz + 0.85],
        crate: [xw + side * 1.05, hz + 0.95], ammo: [xw + side * 0.9, hz - 1.2], seed: wi * 131 + 17 };
      V.walls.push({ x: cx, z0: w.min.z, z1: w.max.z, t: Math.min(1.15, lx * 0.6), seed: wi * 53 + 5, hut });
      const T = 0.14, hb: Box[] = [
        bx3(Math.min(xo - side * T, xo), 0, hut.z0, Math.max(xo - side * T, xo), HH, hut.door[0]), // front wall, either side of the door
        bx3(Math.min(xo - side * T, xo), 0, hut.door[1], Math.max(xo - side * T, xo), HH, hut.z1),
        bx3(Math.min(xo - side * T, xo), 2.05, hut.door[0], Math.max(xo - side * T, xo), HH, hut.door[1]), // lintel
        bx3(hut.x0, 0, hut.z0, hut.x1, HH, hut.z0 + T), bx3(hut.x0, 0, hut.z1 - T, hut.x1, HH, hut.z1), // side walls
        bx3(hut.x0, HH, hut.z0 - 0.25, hut.x1 + 0.25, HH + 0.2, hut.z1 + 0.25)]; // roof
      V.boxes.push(...hb); mine.push(...hb); V.huts.push(hut);
      ctx.clear.push([hut.x0 - 0.3, hut.z0 - 0.4, hut.x1 + 0.3, hut.z1 + 0.4], side > 0 ? [xo, hz - 1.6, xo + 3.2, hz + 1.6] : [xo - 3.2, hz - 1.6, xo, hz + 1.6]); // keep the hut + the ground in front of its door free
    } else {
      // shield: three huge boulders shoulder to shoulder (taller than the old wall) + a few smaller stones
      const R = rng(wi * 4243 + 11);
      for (const [dx, rx, ry, rz] of [[-2.9, 2.1, 4.4, 1.5], [0, 2.3, 4.6, 1.6], [2.9, 2.1, 4.3, 1.5]]) {
        const rk: Rock = { x: cx + dx + (R() - 0.5) * 0.3, z: cz + (R() - 0.5) * 0.2, size: 'huge', seed: wi * 97 + ((dx * 10) | 0) + 500, yaw: (R() - 0.5) * 0.2, nat: true, r: [rx, ry, rz] };
        V.rocks.push(rk); const b = rockBox(rk); if (b) { V.boxes.push(b); mine.push(b); }
      }
      for (const [dx, dz] of [[-5.2, 0.9], [4.9, -1.1], [-1.5, 1.9]]) V.rocks.push({ x: cx + dx, z: cz + dz * (cz > 0 ? 1 : -1), size: 'small', seed: wi * 31 + ((dx * 7) | 0), yaw: R() * 3, nat: true });
    }
  });
  GROUPS.forEach(([g, gx, gz, dir], gi) => {
    const R = rng(gi * 104729 + 977), { f, u } = DIRV[dir], m = R() < 0.5 ? -1 : 1;
    const P = (a: number, b: number): [number, number] => [gx + u[0] * a * m - f[0] * b, gz + u[1] * a * m - f[1] * b];
    const tree = (kind: TreeKind, a: number, b: number, s: number) => {
      const [x, z] = P(a, b), t: Tree = { kind, x, z, s, seed: gi * 31 + 7, yaw: R() * Math.PI * 2 }, k = s * TREE_K;
      const foot = kind === 'split' ? 1.5 * k : kind === 'curved' ? 0.75 * k : 0.4 * k, crown = kind === 'split' ? 4.6 * k : kind === 'curved' ? 3.2 * k : 2.3 * k;
      if (!fits('tree', x, z, foot, foot, 1.0, crown * 0.75, foot + 0.5)) return;
      canopyCut(t); const bx = treeBoxes(t); V.trees.push(t); V.boxes.push(...bx); mine.push(...bx);
      // v1.139.0: a ring of grass + weeds round the foot of every city tree
      for (let k = 0; k < 5; k++) { const a = R() * Math.PI * 2, d = foot + 0.25 + R() * 0.9, gx2 = x + Math.cos(a) * d, gz2 = z + Math.sin(a) * d;
        if (fits('tuft', gx2, gz2, 0.15, 0.2, 0)) V.tufts.push({ x: gx2, z: gz2, kind: R() < 0.7 ? 'grass' : 'weeds', seed: (R() * 1e6) | 0, s: 0.8 + R() * 0.45, fx: true }); }
    };
    const bench = (a: number, b: number) => {
      const [x, z] = P(a, b), bn: Bench = { x, z, dir };
      if (!fits('bench', x, z, 0.95, 0.35, 0.5)) return;
      const bx = benchBoxes(bn); V.benches.push(bn); V.boxes.push(...bx); mine.push(...bx);
    };
    const bin = (a: number, b: number) => {
      const [x, z] = P(a, b), bn: Bin = { x, z, dir };
      if (!fits('bin', x, z, 0.35, 0.3, 0.4)) return;
      const bx = binBox(bn); V.bins.push(bn); V.boxes.push(bx); mine.push(bx);
    };
    const rock = (size: RockSize, a: number, b: number) => {
      const [x, z] = P(a, b), rk: Rock = { x, z, size, seed: (R() * 1e6) | 0, yaw: R() * Math.PI };
      const [rx, , rz] = rockRadii(rk), r = Math.max(rx, rz);
      if (!fits('rock', x, z, r * 0.7, size === 'small' ? 0.15 : r * 0.8, size === 'small' ? 0 : 0.7)) return;
      V.rocks.push(rk); const bx = rockBox(rk); if (bx) { V.boxes.push(bx); mine.push(bx); }
    };
    const bush = (kind: BushKind, a: number, b: number, s = 1) => {
      const [x, z] = P(a, b); if (fits('bush', x, z, 0.3, 0.55 * s, 0)) V.bushes.push({ x, z, kind, seed: (R() * 1e6) | 0, s: s * (0.9 + R() * 0.25) });
    };
    const tuft = (kind: TuftKind, a: number, b: number, s = 1) => {
      const [x, z] = P(a, b); if (fits('tuft', x, z, 0.15, 0.3, 0)) V.tufts.push({ x, z, kind, seed: (R() * 1e6) | 0, s: s * (0.85 + R() * 0.3) });
    };
    const bk = (): BushKind => (['low', 'full', 'tall', 'spread'] as BushKind[])[(R() * 4) | 0];
    if (g === 'rest') {
      bench(0, 0.75); bin(1.95, 0.55);
      tree(R() < 0.55 ? 'street' : 'curved', -1.1 + R() * 0.4, 2.9, 0.95 + R() * 0.15);
      bush(bk(), 2.0, 2.3); bush('full', -2.7, 1.7, 0.9); tuft('flowers', 0.6, 2.2); tuft('grass', -1.9, 0.7); tuft('grass', 2.6, 1.0, 0.8);
      rock('small', -1.9, 3.3); if (R() < 0.6) rock('small', 0.9, 3.4);
    } else if (g === 'green') {
      tree(R() < 0.55 ? 'split' : 'curved', 0, 2.9, 0.95 + R() * 0.15);
      bush(bk(), 2.6, 1.3); bush(bk(), -2.5, 3.9); bush('low', -2.9, 1.2, 0.9);
      rock(R() < 0.5 ? 'big' : 'med', 2.4, 4.0); rock('small', 1.0, 1.4); rock('small', -1.2, 4.6);
      tuft('flowers', -1.5, 1.0); tuft('grass', 1.7, 0.6); tuft('weeds', 3.4, 2.6); tuft('grass', -0.4, 5.0, 0.8);
    } else if (g === 'street') {
      tree('street', 0, 1.1, 0.9 + R() * 0.2);
      tuft('grass', 0.6, 0.55); tuft(R() < 0.5 ? 'flowers' : 'weeds', -0.7, 1.4); if (R() < 0.6) bush('low', 1.3, 1.6, 0.8);
      if (R() < 0.5) rock('small', -0.6, 0.55);
    } else if (g === 'cover') {
      rock('big', 0, 1.45); rock('med', 2.5, 1.9); rock('small', -1.3, 0.75);
      bush(bk(), -1.8, 2.1); tuft('grass', 1.0, 0.55); tuft('weeds', 2.9, 1.0); tuft('flowers', -0.4, 2.8);
    } else {
      bush('spread', 0, 1.0); bush('low', 1.6, 1.4, 0.85); bush('tall', -1.5, 1.3, 0.9);
      tuft('flowers', 0.8, 0.45); tuft('flowers', -0.8, 0.5); tuft('grass', 2.6, 0.8); rock('small', -2.6, 0.9);
    }
  });

  // ------------------------------------------------------------------ natural outskirts (v1.128.0)
  const BUSHK: BushKind[] = ['low', 'full', 'tall', 'spread'];
  const scatter = (R: () => number, x: number, z: number, r0: number, nb: number, nt: number) => {
    for (let i = 0; i < nb; i++) {
      const a = R() * Math.PI * 2, d = r0 + 0.6 + R() * 1.8, bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d, s = 0.85 + R() * 0.45;
      if (fits('bush', bx, bz, 0.3, 0.55 * s, 0)) V.bushes.push({ x: bx, z: bz, kind: BUSHK[(R() * 4) | 0], seed: (R() * 1e6) | 0, s, nat: true });
    }
    for (let i = 0; i < nt; i++) {
      const a = R() * Math.PI * 2, d = r0 * 0.6 + 0.3 + R() * 2.4, tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d, k = R();
      if (fits('tuft', tx, tz, 0.15, 0.3, 0)) V.tufts.push({ x: tx, z: tz, kind: k < 0.55 ? 'grass' : k < 0.8 ? 'weeds' : 'flowers', seed: (R() * 1e6) | 0, s: 0.9 + R() * 0.4, nat: true });
    }
  };
  const FOOT: Partial<Record<TreeKind, [number, number]>> = {
    giant: [1.25, 5.2], wide: [0.55, 4.6], tall: [0.38, 1.6], broken: [0.6, 1.4], stump: [0.65, 0], street: [0.4, 2.3], curved: [0.75, 3.2], split: [1.5, 4.6],
  };
  // path samples (for keeping roots off the trails)
  const psamp: [number, number, number][] = [];
  for (const p of PATHS) for (let i = 0; i < p.pts.length - 1; i++) {
    const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d <= L; d += 0.4) psamp.push([ax + ((bx - ax) * d) / L, az + ((bz - az) * d) / L, p.w / 2]);
  }
  const boxHits = (b: Box, own: Box[]) => psamp.some(([x, z, hw]) => x > b.min.x - hw - 0.25 && x < b.max.x + hw + 0.25 && z > b.min.z - hw - 0.25 && z < b.max.z + hw + 0.25)
    || ctx.clear.some((q) => b.max.x > q[0] && b.min.x < q[2] && b.max.z > q[1] && b.min.z < q[3])
    || ctx.keep.some(([px, pz, pr]) => Math.hypot(Math.max(b.min.x - px, 0, px - b.max.x), Math.max(b.min.z - pz, 0, pz - b.max.z)) < pr)
    || [...solid, ...mine].some((o) => !own.includes(o) && o.kind !== 'foliage' && b.max.x > o.min.x && b.min.x < o.max.x && b.max.z > o.min.z && b.min.z < o.max.z && b.max.y > o.min.y && b.min.y < o.max.y);
  // pass 1: the giants' trunks (their roots come last, trimmed round everything else)
  const giants: { t: Tree; trunk: Box[]; i: number }[] = [];
  NATURE.forEach(([kind, x, z, size, yaw, arch], i) => {
    if (kind !== 'ancient') return;
    const t: Tree = { kind: 'ancient', x, z, s: size, seed: i * 53 + 9001, yaw, nat: true, arch: Math.max(arch ?? 1, size >= 1.1 ? 2 : 1) }, foot = 1.6 * size * 1.45;
    if (!fits('ancient', x, z, foot, foot, 1.0, 0, foot + 0.5)) return;
    canopyCut(t); const trunk = treeShape(t).tubes.flatMap((tb) => tubeBoxes(tb, false));
    giants.push({ t, trunk, i }); V.trees.push(t); V.boxes.push(...trunk); mine.push(...trunk);
  });
  const rootPass = () => {
    const rootBoxes: Box[] = [];
    for (const g of giants) {
      const sh = treeShape(g.t);
      // leave out every root that would lie across a trail, a road, a yard, a spawn or other solid things (other
      // giants' roots may cross it)
      g.t.skip = [];
      sh.roots.forEach((rt, ri) => { if (tubeBoxes(rt, true).some((b) => boxHits(b, [...g.trunk, ...rootBoxes]))) g.t.skip!.push(ri); });
      const rb = treeShape(g.t).roots.flatMap((rt) => tubeBoxes(rt, true));
      rootBoxes.push(...rb); V.boxes.push(...rb);
    }
    for (const b of rootBoxes) mine.push(b);
  };
  NATURE.forEach(([kind, x, z, size, yaw, arch], i) => {
    const R = rng(i * 7717 + 4001);
    if (kind === 'ancient') {
      const g = giants.find((q) => q.i === i); if (!g) return;
      const foot = 1.6 * size * 1.45; void yaw; void arch;
      // mushrooms + grass round the foot
      for (let k = 0; k < 5; k++) { const a = R() * Math.PI * 2, d = foot + 0.4 + R() * 3, mx = x + Math.cos(a) * d, mz = z + Math.sin(a) * d;
        if (fits('tuft', mx, mz, 0.15, 0.3, 0)) V.tufts.push({ x: mx, z: mz, kind: k < 2 ? 'mushroom' : 'grass', seed: (R() * 1e6) | 0, s: 1 + R() * 0.5, nat: true }); }
      scatter(R, x, z, foot + 1.5, 2, 5);
      return;
    }
    if (kind.startsWith('bush:')) {
      const b: Bush = { x, z, kind: kind.slice(5) as BushKind, seed: i * 71 + 3, s: size, nat: true }, r = HUGE_BUSH.r * size;
      if (pathD(x, z) < r * 0.95 || !fits('bush', x, z, r * 0.6, r * 0.6, 0, 0, r * 0.6, -r)) return; // may grow over roots
      V.bushes.push(b); const fb = bushBox(b); if (fb) V.boxes.push(fb);
      return;
    }
    if (kind.startsWith('rock:')) {
      const rk: Rock = { x, z, size: kind.slice(5) as RockSize, seed: i * 131 + 17, yaw, nat: true };
      const [rx, , rz] = rockRadii(rk), r = Math.max(rx, rz);
      if (!fits('rock', x, z, r * 0.7, r * 0.8, 0.7, 0, r * 0.7, -r * 0.4)) return; // rocks of one formation may touch
      V.rocks.push(rk); const bx = rockBox(rk); if (bx) { V.boxes.push(bx); mine.push(bx); }
      scatter(R, x, z, r * 0.8, rk.size === 'huge' ? 2 : 1, 4);
      if (rk.size !== 'med') { const a = R() * Math.PI * 2, d = r * 0.9 + 0.4; const sx = x + Math.cos(a) * d, sz = z + Math.sin(a) * d;
        if (fits('rock', sx, sz, 0.3, 0.2, 0)) V.rocks.push({ x: sx, z: sz, size: 'small', seed: i * 131 + 18, yaw: R() * 3, nat: true }); }
      return;
    }
    const t: Tree = { kind: kind as TreeKind, x, z, s: size, seed: i * 53 + 9001, yaw, nat: true, ...(kind === 'fallen' && arch ? { len: arch } : {}) }, k = size * TREE_K;
    if (t.kind === 'fallen') {
      const sh = treeShape(t), log = sh.tubes[0];
      if (!log.pts.every((p) => fits('fallen', p[0], p[2], 0.6, 0.6, 0.7, 0, 0.9, size > 1.5 ? -0.5 : 0.45))) return;
      const bx = treeBoxes(t, sh); V.trees.push(t); V.boxes.push(...bx); mine.push(...bx);
      scatter(R, x + (log.pts[3][0] - x), z + (log.pts[3][2] - z), 1.2, 2, 5);
      return;
    }
    const [f0, c0] = FOOT[t.kind]!, foot = f0 * k;
    if (!fits(t.kind, x, z, foot, foot, 1.0, c0 * k * 0.75, foot + 0.5)) return;
    canopyCut(t); const bx = treeBoxes(t); V.trees.push(t); V.boxes.push(...bx); mine.push(...bx);
    scatter(R, x, z, foot, t.kind === 'stump' ? 1 : 2 + ((R() * 2) | 0), t.kind === 'giant' || t.kind === 'wide' ? 7 : 4);
  });
  rootPass();
  // park benches + bins, and the flower beds (dense flowers + low bushes inside the stone walls)
  for (const [x, z, dir] of PARK_BENCH) { const bn: Bench = { x, z, dir, nat: true }; if (fits('bench', x, z, 0.95, 0.35, 0.5)) { const bx = benchBoxes(bn); V.benches.push(bn); V.boxes.push(...bx); mine.push(...bx); } }
  for (const [x, z, dir] of PARK_BIN) { const bn: Bin = { x, z, dir, nat: true }; if (fits('bin', x, z, 0.35, 0.3, 0.4)) { const bx = binBox(bn); V.bins.push(bn); V.boxes.push(bx); mine.push(bx); } }
  pk?.beds.forEach((b, bi) => {
    const R = rng(bi * 6151 + 29), i0 = 0.45;
    for (let x = b.x0 + i0; x < b.x1 - i0 + 1e-6; x += 0.55) for (let z = b.z0 + i0; z < b.z1 - i0 + 1e-6; z += 0.55) {
      const jx = x + (R() - 0.5) * 0.2, jz = z + (R() - 0.5) * 0.2;
      if (R() < 0.18) V.bushes.push({ x: jx, z: jz, kind: 'low', seed: (R() * 1e6) | 0, s: 0.6 + R() * 0.15, nat: true });
      else V.tufts.push({ x: jx, z: jz, kind: R() < 0.8 ? 'flowers' : 'grass', seed: (R() * 1e6) | 0, s: 0.95 + R() * 0.3, nat: true });
    }
  });
  // grass, weeds and a few flowers along the edges of the footpaths
  PATHS.forEach((p, pi) => {
    const R = rng(pi * 3301 + 77);
    for (let i = 0; i < p.pts.length - 1; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      for (let d = 1.2 + R() * 2; d < L - 0.8; d += 2.6 + R() * 3) {
        const side = R() < 0.5 ? -1 : 1, off = p.w / 2 + 0.4 + R() * 0.5, x = ax + ((bx - ax) * d) / L + nx * off * side, z = az + ((bz - az) * d) / L + nz * off * side, k = R();
        if (fits('tuft', x, z, 0.15, 0.3, 0)) V.tufts.push({ x, z, kind: k < 0.6 ? 'grass' : k < 0.85 ? 'weeds' : 'flowers', seed: (R() * 1e6) | 0, s: 0.85 + R() * 0.35, nat: true });
      }
    }
  });
  // FOREST FLOOR (v1.139.0, Dainis: "more grass, more fly agarics — some big ones too — small stones"): a jittered grid
  // over the ancient forest; every piece checked on its own (never inside a trunk, root, rock or on a trail)
  { const R = rng(70771);
    for (let gx = -78; gx <= 78; gx += 2.4) for (let gz = 56; gz <= 99; gz += 2.4) {
      const x = gx + (R() - 0.5) * 2.2, z = gz + (R() - 0.5) * 2.2, k = R();
      if (k < 0.05) continue;
      if (k < 0.12) { // small stone
        const rk: Rock = { x, z, size: 'small', seed: (R() * 1e6) | 0, yaw: R() * 3, nat: true };
        if (fits('rock', x, z, 0.3, 0.2, 0)) V.rocks.push(rk);
        continue;
      }
      if (k < 0.24) { // fly agarics: mostly small clusters, now and then a big one
        const big = R() < 0.2, s = big ? 2.2 + R() * 1.2 : 1 + R() * 0.8;
        if (fits('tuft', x, z, big ? 0.35 : 0.18, 0.3, 0)) V.tufts.push({ x, z, kind: 'mushroom', seed: (R() * 1e6) | 0, s, nat: true });
        continue;
      }
      const kind: TuftKind = k < 0.72 ? 'grass' : k < 0.9 ? 'weeds' : 'flowers';
      if (fits('tuft', x, z, 0.15, 0.25, 0)) V.tufts.push({ x, z, kind, seed: (R() * 1e6) | 0, s: 0.9 + R() * 0.5, nat: true, fx: kind !== 'flowers' });
    } }
  PATCHES.forEach(([x, z, r], i) => { if (!ctx.clear.some((q) => x + r > q[0] && x - r < q[2] && z + r > q[1] && z - r < q[3])) V.patches.push({ x, z, r, seed: i * 911 + 3 }); });
  return V;
}
