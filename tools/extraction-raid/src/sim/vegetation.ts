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
import type { Box } from './mapData';
import type { R2 } from './district';

export type TreeKind = 'street' | 'curved' | 'split';
export type P3 = [number, number, number];
export interface Tree { kind: TreeKind; x: number; z: number; seed: number; s: number; yaw: number }
/** A tapered tube along a path (radius per point). `solid` tubes give collision below SOLID_H. */
export interface Tube { pts: P3[]; r: number[]; solid?: boolean }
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
  } else {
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
  }
  return { tubes, roots, lumps, leaf, bark };
}

/** Collision boxes for a tree: each solid tube segment below SOLID_H becomes an AABB around its axis (slightly
 *  inside the drawn bark, so you never bump into air). */
export function treeBoxes(t: Tree, sh = treeShape(t)): Box[] {
  const out: Box[] = [];
  for (const tb of sh.tubes) {
    if (!tb.solid) continue;
    for (let i = 0; i < tb.pts.length - 1; i++) {
      const a = tb.pts[i], b = tb.pts[i + 1];
      if (Math.min(a[1], b[1]) >= SOLID_H) break;
      const r = Math.min(tb.r[i], tb.r[i + 1]) * 0.82, y0 = Math.max(0, Math.min(a[1], b[1])), y1 = Math.min(SOLID_H, Math.max(a[1], b[1]));
      if (y1 - y0 < 0.05) continue;
      // clip the segment to y ≤ SOLID_H so a leaning limb's box doesn't reach out sideways above the cut
      const f = b[1] > SOLID_H ? (SOLID_H - a[1]) / (b[1] - a[1]) : 1, bx = a[0] + (b[0] - a[0]) * f, bz = a[2] + (b[2] - a[2]) * f;
      out.push({ min: v3(Math.min(a[0], bx) - r, y0, Math.min(a[2], bz) - r), max: v3(Math.max(a[0], bx) + r, y1, Math.max(a[2], bz) + r), kind: 'prop' });
    }
  }
  return out;
}

/** Street furniture + small plants (v1.125.0). `dir` = the way a bench / bin faces (0 +z, 1 +x, 2 −z, 3 −x). */
export type Dir = 0 | 1 | 2 | 3;
export type BushKind = 'low' | 'full' | 'tall' | 'spread';
export type RockSize = 'small' | 'med' | 'big';
export type TuftKind = 'grass' | 'flowers' | 'weeds';
export interface Bench { x: number; z: number; dir: Dir }
export interface Bin { x: number; z: number; dir: Dir }
export interface Rock { x: number; z: number; size: RockSize; seed: number; yaw: number }
export interface Bush { x: number; z: number; kind: BushKind; seed: number; s: number }
export interface Tuft { x: number; z: number; kind: TuftKind; seed: number; s: number }

export const BENCH = { len: 1.8, depth: 0.62, seat: 0.46, back: 0.9 };
export const BIN = { w: 0.6, h: 0.98 };
/** Rock radii (x, height, z) before the seeded squash. A big rock hides a crouching player (crouch height 1.15). */
export const ROCK: Record<RockSize, [number, number, number]> = { small: [0.32, 0.24, 0.28], med: [0.62, 0.55, 0.52], big: [1.25, 1.4, 0.95] };
export function rockRadii(r: Rock): [number, number, number] {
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
];

export interface VegCtx {
  boxes: Box[];
  /** Ground that must stay clear (roads, driveways, pavements, the car park, compounds, exits). */
  clear: R2[];
  /** Points that need open space around them: [x, z, radius] (spawns, enemy anchors, loot). */
  keep: [number, number, number][];
}
export interface Vegetation {
  trees: Tree[]; benches: Bench[]; bins: Bin[]; rocks: Rock[]; bushes: Bush[]; tufts: Tuft[];
  boxes: Box[]; dropped: { what: string; x: number; z: number; why: string }[];
}

/** Builds every group; each item that would hit geometry, a road / pavement, an exit or an important point is left
 *  out on its own (the rest of the group stays). */
export function buildVegetation(ctx: VegCtx): Vegetation {
  const V: Vegetation = { trees: [], benches: [], bins: [], rocks: [], bushes: [], tufts: [], boxes: [], dropped: [] };
  const solid = ctx.boxes.filter((b) => b.kind !== 'floor' && !(b.max.x - b.min.x > 60 || b.max.z - b.min.z > 60));
  const mine: Box[] = []; // solid items placed so far
  const boxD = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
  /** r = footprint, edge = margin to roads / pavements, gap = walkable gap to solid geometry (0 = just not inside),
   *  tall = crown radius kept off tall walls. */
  const fits = (what: string, x: number, z: number, r: number, edge: number, gap: number, tall = 0, keepR = r, gapMine = Math.min(gap, 0.45)) => {
    let why = '';
    const cl = ctx.clear.find((q) => x > q[0] - edge && x < q[2] + edge && z > q[1] - edge && z < q[3] + edge);
    const kp = ctx.keep.find(([px, pz, pr]) => Math.hypot(px - x, pz - z) <= pr + keepR);
    if (cl) why = 'clear ' + cl.map((v) => v.toFixed(1)).join(',');
    else if (kp) why = 'keep ' + kp.join(',');
    else for (const b of [...solid, ...mine]) {
      const d = boxD(b, x, z), gp = mine.includes(b) ? gapMine : gap;
      if (d < r + gp || (tall && b.max.y > 2.5 && b !== undefined && d < tall)) { why = `box ${b.kind} ${b.min.x.toFixed(1)},${b.min.z.toFixed(1)}..${b.max.x.toFixed(1)},${b.max.z.toFixed(1)}`; break; }
    }
    if (why) V.dropped.push({ what, x, z, why });
    return !why;
  };
  GROUPS.forEach(([g, gx, gz, dir], gi) => {
    const R = rng(gi * 104729 + 977), { f, u } = DIRV[dir], m = R() < 0.5 ? -1 : 1;
    const P = (a: number, b: number): [number, number] => [gx + u[0] * a * m - f[0] * b, gz + u[1] * a * m - f[1] * b];
    const tree = (kind: TreeKind, a: number, b: number, s: number) => {
      const [x, z] = P(a, b), t: Tree = { kind, x, z, s, seed: gi * 31 + 7, yaw: R() * Math.PI * 2 }, k = s * TREE_K;
      const foot = kind === 'split' ? 1.5 * k : kind === 'curved' ? 0.75 * k : 0.4 * k, crown = kind === 'split' ? 4.6 * k : kind === 'curved' ? 3.2 * k : 2.3 * k;
      if (!fits('tree', x, z, foot, foot, 1.0, crown * 0.75, foot + 0.5)) return;
      const bx = treeBoxes(t); V.trees.push(t); V.boxes.push(...bx); mine.push(...bx);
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
  return V;
}
