// Outdoor district geometry (pure: no Babylon, unit-tested): ground, road + car park asphalt, faded markings,
// raised pavements with kerbs, abandoned vehicles, trolleys, bins, dumpsters, jersey barriers, street lights, weeds.
// Built from the District spec in sim/district.ts (which also holds the collision). Output = one vertex buffer per
// material → one draw call per material. Lighting is baked into vertex colours (unlit materials), like the warehouse
// and the surroundings, with the same sky/sun so everything matches.
import { Buf, shade } from '../surroundings/layout';
import { type District, type DLamp, type DProp, type DVehicle, VEH, WALK_H, toWorld } from '../../sim/district';
import { type CrashSite, PAD_H } from '../../sim/crashSite';
import { LBL, type LabelKey } from '../crash/atlas';
import type { Garage } from '../../sim/garage';
import { garageGeo } from '../garage/geo';
import type { Military } from '../../sim/military';
import { militaryGeo } from '../military/geo';
import { tankGeo } from '../vehicles/tank';
import { heliFrontGeo, heliRearGeo, bladeGeo, hubGeo, panelGeo } from '../vehicles/heli';
import type { HeliCrash } from '../../sim/heliCrash';
import { type Mound, moundY } from '../../sim/vegetation';
import { type VEmit, outN, carGeo, truckGeo, disc } from '../vehicles/geo';
import { TRUCK_K } from '../../sim/district';
import { PAL, VR, at } from '../vehicles/regions';
import { suvGeo, pickupGeo, pumpGeo, pileGeo, chassisGeo, engineGeo, rimStack, skipGeo, caseGeo, barrierGeo, lightTowerGeo, podGeo, dishGeo, hoistGeo, tyreChangerGeo, toolChestGeo, propaneGeo, iceChestGeo, acGeo, awningGeo, partGeo, rectZ, tubePath } from '../vehicles/props';
import { topRect, sideRect, vcyl, through } from '../vehicles/tank';
import { softBar } from '../vehicles/geo';
import { STACK_H, STACK_LO, crush } from '../../sim/scrapyard';

export type DMat = 'ground' | 'asphalt' | 'paint' | 'paving' | 'concrete' | 'vehicle' | 'metal' | 'wood' | 'label' | 'tape' | 'glow'
  | 'corr' | 'roof' | 'gfloor' | 'container' | 'fence' | 'vatlas';
export const DMATS: DMat[] = ['ground', 'asphalt', 'paving', 'gfloor', 'concrete', 'metal', 'vehicle', 'vatlas', 'wood', 'corr', 'roof', 'container', 'label', 'tape', 'glow', 'paint', 'fence'];
/** World size (m) of one texture tile per material (paint uses the asphalt texture, so it lines up with it). */
export const DTILE: Record<DMat, number> = { ground: 16, asphalt: 12, paint: 12, paving: 3, concrete: 4, vehicle: 2, metal: 4, wood: 1.2, label: 1, tape: 1, glow: 1,
  corr: 6, roof: 4, gfloor: 6, container: 2.4, fence: 1, vatlas: 1 };
/** Colour of plain road asphalt (× texture × light) — the outside roads use the same so the seam is invisible. */
export const ROAD_COL = 1.18; // cartoon look: bright clean road (texture holds the colour)
export const GROUND_COL: [number, number, number] = [1.2, 1.2, 1.12]; // cartoon grass; = the surroundings' ground ring

type V3 = [number, number, number];
type RGB = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const tint = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const TRIM: Record<string, { ct: number; hw: number; hl: number; yb: number; yt: number; ax: number[]; r: number; bz: number; by: [number, number]; ly: number; hw2: number; mz: number; my: number; doors: number[] }> = {
  car: { ct: 0.17, hw: 0.9, hl: 2.15, yb: 0.32, yt: 0.9, ax: [1.35, -1.35], r: 0.33, bz: 2.26, by: [0.28, 0.5], ly: 0.68, hw2: 0.84, mz: 0.72, my: 1.02, doors: [0.8, -0.25, -1.2] },
  van: { ct: 0.05, hw: 0.97, hl: 2.45, yb: 0.32, yt: 1.0, ax: [1.6, -1.6], r: 0.36, bz: 2.56, by: [0.28, 0.52], ly: 0.76, hw2: 0.9, mz: 1.25, my: 1.5, doors: [1.02] },
  suv: { ct: 0.1, hw: 0.98, hl: 2.4, yb: 0.42, yt: 1.12, ax: [1.55, -1.55], r: 0.4, bz: 2.52, by: [0.36, 0.62], ly: 0.86, hw2: 0.9, mz: 1.0, my: 1.3, doors: [0.95, -0.5] },
  pickup: { ct: 0.1, hw: 0.95, hl: 2.6, yb: 0.42, yt: 1.05, ax: [1.65, -1.65], r: 0.42, bz: 2.72, by: [0.35, 0.6], ly: 0.8, hw2: 0.86, mz: 1.15, my: 1.3, doors: [1.25, -0.5] },
};
const PLATE: RGB = [1.2, 1.15, 0.85], CHROME: RGB = [0.75, 0.76, 0.78], HANDLE: RGB = [0.16, 0.16, 0.17];
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface DistrictGeo { bufs: Map<DMat, Buf>; stats: { triangles: number; vertices: number } }

/** @param hole  rectangle [x0, z0, x1, z1] the ground leaves out (the main warehouse has its own floor) */
export function buildDistrictGeo(d: District, size: { w: number; d: number }, hole: [number, number, number, number], quality: 0 | 1 | 2 = 1, crash: CrashSite | null = null, garage: Garage | null = null, military: Military | null = null, mounds: Mound[] = [], heli: HeliCrash | null = null): DistrictGeo {
  const bufs = new Map<DMat, Buf>(DMATS.map((m) => [m, new Buf()]));
  const R = rng(61206);

  // ------------------------------------------------------------------ emitters (counter-clockwise seen from outside)
  const uvOf = (m: DMat, p: V3, n: V3) => {
    const T = DTILE[m], ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] / T, p[2] / T];
    const h = ax > az ? (n[0] > 0 ? -p[2] : p[2]) : (n[2] > 0 ? p[0] : -p[0]);
    return [h / T, p[1] / T];
  };
  const quad = (m: DMat, a: V3, b: V3, c: V3, dd: V3, col: RGB, lit = true) => {
    const n = norm(cross(sub(b, a), sub(dd, a))), B = bufs.get(m)!, base = B.verts;
    for (const p of [a, b, c, dd]) {
      const [u, v] = uvOf(m, p, n), s = lit ? shade(n, p[1]) : 1;
      B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(col[0] * s, col[1] * s, col[2] * s, 1);
    }
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const tri = (m: DMat, a: V3, b: V3, c: V3, col: RGB) => {
    const n = norm(cross(sub(b, a), sub(c, a))), B = bufs.get(m)!, base = B.verts;
    for (const p of [a, b, c]) { const [u, v] = uvOf(m, p, n), s = shade(n, p[1]); B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(col[0] * s, col[1] * s, col[2] * s, 1); }
    B.i.push(base, base + 1, base + 2);
  };
  /** Quad with its own texture rectangle (labels, tape): uv a→b→c→d = (u0,v0) (u1,v0) (u1,v1) (u0,v1). */
  const quadUV = (m: DMat, a: V3, b: V3, c: V3, dd: V3, uv: [number, number, number, number], col: RGB = [1, 1, 1]) => {
    const n = norm(cross(sub(b, a), sub(dd, a))), B = bufs.get(m)!, base = B.verts, [u0, v0, u1, v1] = uv;
    const U: [number, number][] = [[u1, v0], [u0, v0], [u0, v1], [u1, v1]]; // a = bottom-right as seen from the front
    [a, b, c, dd].forEach((p, k) => { B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(U[k][0], U[k][1]); B.c.push(col[0], col[1], col[2], 1); });
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** Quad with its own colour per corner (baked light pools); unshaded. */
  const quadV = (m: DMat, a: V3, b: V3, c: V3, dd: V3, cols: RGB[]) => {
    const n = norm(cross(sub(b, a), sub(dd, a))), B = bufs.get(m)!, base = B.verts;
    [a, b, c, dd].forEach((p, k) => { const [u, v] = uvOf(m, p, n); B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(cols[k][0], cols[k][1], cols[k][2], 1); });
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** Flat up-facing rectangle. */
  const flat = (m: DMat, x0: number, z0: number, x1: number, z1: number, y: number, col: RGB) =>
    quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col);
  /** Flat rotated rectangle (centre, half sizes, yaw). */
  const flatR = (m: DMat, x: number, z: number, hw: number, hl: number, yaw: number, y: number, col: RGB) => {
    const P = (a: number, b: number): V3 => { const [wx, wz] = toWorld(x, z, yaw, a, b); return [wx, y, wz]; };
    quad(m, P(-hw, hl), P(hw, hl), P(hw, -hl), P(-hw, -hl), col);
  };
  /** Box from 8 corners C(ix, iy, iz); per-face colours/materials; skip = faces to leave out (s n w e t b). */
  type Face = { m: DMat; c: RGB; u?: boolean } | null; // u = unlit (indoor faces keep their own colour)
  const hexa = (C: (ix: number, iy: number, iz: number) => V3, f: { s?: Face; n?: Face; w?: Face; e?: Face; t?: Face; b?: Face }) => {
    if (f.s) quad(f.s.m, C(1, 0, 0), C(0, 0, 0), C(0, 1, 0), C(1, 1, 0), f.s.c, !f.s.u);
    if (f.n) quad(f.n.m, C(0, 0, 1), C(1, 0, 1), C(1, 1, 1), C(0, 1, 1), f.n.c, !f.n.u);
    if (f.w) quad(f.w.m, C(0, 0, 0), C(0, 0, 1), C(0, 1, 1), C(0, 1, 0), f.w.c, !f.w.u);
    if (f.e) quad(f.e.m, C(1, 0, 1), C(1, 0, 0), C(1, 1, 0), C(1, 1, 1), f.e.c, !f.e.u);
    if (f.t) quad(f.t.m, C(0, 1, 1), C(1, 1, 1), C(1, 1, 0), C(0, 1, 0), f.t.c, !f.t.u);
    if (f.b) quad(f.b.m, C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1), f.b.c, !f.b.u);
  };
  const all = (m: DMat, c: RGB, skip = 'b') => {
    const F = { m, c }, o: Record<string, Face> = {};
    for (const k of ['s', 'n', 'w', 'e', 't', 'b']) o[k] = skip.includes(k) ? null : F;
    return o;
  };
  /** Local frame: x right, y up, z forward; turned by yaw (+ roll around the long axis, + lean), placed at (x, y, z). */
  const frame = (x: number, y: number, z: number, yaw: number, roll = 0, pitch = 0) => {
    const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return (lx: number, ly: number, lz: number): V3 => {
      let X = lx * cr - ly * sr, Y = lx * sr + ly * cr, Z = lz; // roll around z
      const Y2 = Y * cp - Z * sp, Z2 = Y * sp + Z * cp; Y = Y2; Z = Z2; // pitch around x
      const [wx, wz] = toWorld(x, z, yaw, X, Z);
      return [wx, y + Y, wz];
    };
  };
  type XF = ReturnType<typeof frame>;
  const lbox = (xf: XF, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: Record<string, Face>) =>
    hexa((ix, iy, iz) => xf(ix ? x1 : x0, iy ? y1 : y0, iz ? z1 : z0), faces);
  /** Prism: bottom rect at y0, (smaller) top rect at y1 — car cabins, windscreens. */
  const lprism = (xf: XF, y0: number, b: number[], y1: number, t: number[], faces: Record<string, Face>) =>
    hexa((ix, iy, iz) => { const r = iy ? t : b; return xf(ix ? r[1] : r[0], iy ? y1 : y0, iz ? r[3] : r[2]); }, faces);
  /** Flat panel just outside a face (windows, stripes, lights): axis 'x' | 'z' side with the panel's rectangle. */
  const panel = (xf: XF, axis: 'x' | 'z', at: number, out: 1 | -1, a0: number, a1: number, y0: number, y1: number, m: DMat, c: RGB) => {
    if (axis === 'x') { // panel on a ±x face: a = z range
      const X = at + out * 0.012;
      if (out > 0) quad(m, xf(X, y0, a1), xf(X, y0, a0), xf(X, y1, a0), xf(X, y1, a1), c);
      else quad(m, xf(X, y0, a0), xf(X, y0, a1), xf(X, y1, a1), xf(X, y1, a0), c);
    } else { // ±z face: a = x range
      const Z = at + out * 0.012;
      if (out > 0) quad(m, xf(a0, y0, Z), xf(a1, y0, Z), xf(a1, y1, Z), xf(a0, y1, Z), c);
      else quad(m, xf(a1, y0, Z), xf(a0, y0, Z), xf(a0, y1, Z), xf(a1, y1, Z), c);
    }
  };
  /** Wheel: cylinder along local x (cx = middle of the tyre). */
  const wheel = (xf: XF, cx: number, cy: number, cz: number, r: number, w: number, seg = 8) => {
    const T: RGB = [0.1, 0.1, 0.1], H: RGB = [0.32, 0.31, 0.3], x0 = cx - w / 2, x1 = cx + w / 2;
    const p = (th: number, x: number) => xf(x, cy + r * Math.cos(th), cz + r * Math.sin(th));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
      quad('vehicle', p(a, x0), p(b, x0), p(b, x1), p(a, x1), T);
      tri('vehicle', xf(x1, cy, cz), p(a, x1), p(b, x1), k % 2 ? H : tint(H, 0.8));
      tri('vehicle', xf(x0, cy, cz), p(b, x0), p(a, x0), T);
    }
  };
  const cylV = (x: number, z: number, y0: number, y1: number, r0: number, r1: number, seg: number, m: DMat, col: RGB) => {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      quad(m, [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0], [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0],
        [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1], [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1], col);
    }
  };

  /** Quad wound to face away from `ref` (local frame points), per-vertex colour = col × light × grime(local y). */
  const oq = (m: DMat, P: V3[], L: V3[], col: RGB, ref: V3, g: (ly: number) => number) => {
    let n = norm(cross(sub(P[1], P[0]), sub(P[P.length - 1], P[0])));
    const c: V3 = [0, 0, 0]; for (const p of P) { c[0] += p[0] / P.length; c[1] += p[1] / P.length; c[2] += p[2] / P.length; }
    if (n[0] * (c[0] - ref[0]) + n[1] * (c[1] - ref[1]) + n[2] * (c[2] - ref[2]) < 0) { P = P.slice().reverse(); L = L.slice().reverse(); n = [-n[0], -n[1], -n[2]]; }
    const B = bufs.get(m)!, base = B.verts;
    P.forEach((p, k) => { const [u, v] = uvOf(m, p, n), sh = shade(n, p[1]) * g(L[k][1]); B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(col[0] * sh, col[1] * sh, col[2] * sh, 1); });
    for (let k = 1; k < P.length - 1; k++) B.i.push(base, base + k, base + k + 1);
  };
  /** Rounded (chamfered) box along local z: top edges chamfered by ct, bottom edges by cb, the two ends inset by ce.
   *  `g` darkens by local height (a wreck's grime). Bottom face left out. */
  const rbox = (xf: XF, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, ct: number, cb: number, ce: number, g: (ly: number) => number = () => 1, m: DMat = 'vehicle') => {
    const ring = (e: number): [number, number][] => { const a0 = x0 + e, a1 = x1 - e, b0 = y0 + e * 0.4, b1 = y1 - e, t = Math.max(0.01, ct - e * 0.3), b = Math.max(0.005, cb);
      return [[a0 + b, b0], [a0, b0 + b], [a0, b1 - t], [a0 + t, b1], [a1 - t, b1], [a1, b1 - t], [a1, b0 + b], [a1 - b, b0]]; };
    const secs: [number, [number, number][]][] = [[z0, ring(ce)], [z0 + ce, ring(0)], [z1 - ce, ring(0)], [z1, ring(ce)]];
    const ref: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], R3 = xf(ref[0], ref[1], ref[2]);
    for (let si = 0; si < 3; si++) {
      const [za, ra] = secs[si], [zb, rb] = secs[si + 1];
      for (let k = 0; k < 7; k++) { // 7 = leave out the bottom strip (k 7 → 0)
        const L: V3[] = [[ra[k][0], ra[k][1], za], [ra[k + 1][0], ra[k + 1][1], za], [rb[k + 1][0], rb[k + 1][1], zb], [rb[k][0], rb[k][1], zb]];
        // local reference for the outward test: the box axis at this face's height (works for the chamfers too)
        const lref: V3 = [ref[0], ref[1], (za + zb) / 2];
        oq(m, L.map((q) => xf(q[0], q[1], q[2])), L, col, xf(lref[0], lref[1], lref[2]), g);
      }
    }
    for (const [z, rr] of [secs[0], secs[3]] as [number, [number, number][]][]) { const L = rr.map(([a, b]) => [a, b, z] as V3); oq(m, L.map((q) => xf(q[0], q[1], q[2])), L, col, R3, g); }
  };
  /** Rounded cabin: rings from the waist up (rect [x0, x1, z0, z1] per ring), band colours per side (s n w e) + roof. */
  const cabin = (xf: XF, rings: { y: number; r: number[] }[], bands: { s: RGB; n: RGB; w: RGB; e: RGB }[], roof: RGB, g: (ly: number) => number = () => 1) => {
    const C = (r: number[], y: number): V3[] => [[r[0], y, r[2]], [r[1], y, r[2]], [r[1], y, r[3]], [r[0], y, r[3]]]; // sw se ne nw
    const top = rings[rings.length - 1], ctr: V3 = [(top.r[0] + top.r[1]) / 2, (rings[0].y + top.y) / 2, (rings[0].r[2] + rings[0].r[3]) / 2];
    for (let i = 0; i < rings.length - 1; i++) {
      const A = C(rings[i].r, rings[i].y), B2 = C(rings[i + 1].r, rings[i + 1].y), bd = bands[i];
      const side = [bd.s, bd.e, bd.n, bd.w]; // edges sw→se (south), se→ne (east), ne→nw (north), nw→sw (west)
      for (let k = 0; k < 4; k++) { const L = [A[k], A[(k + 1) % 4], B2[(k + 1) % 4], B2[k]]; oq('vehicle', L.map((q) => xf(q[0], q[1], q[2])), L, side[k], xf(ctr[0], ctr[1] - 0.6, ctr[2]), g); }
    }
    const L = C(top.r, top.y); oq('vehicle', L.map((q) => xf(q[0], q[1], q[2])), L, roof, xf(ctr[0], ctr[1] - 5, ctr[2]), g);
  };

  // ------------------------------------------------------------------ colours
  const G: RGB = GROUND_COL; // = the surroundings' ground ring (seamless at the map edge)
  const ASP: RGB = [ROAD_COL, ROAD_COL, ROAD_COL], LOT: RGB = [1.12, 1.12, 1.14];
  const PAVE: RGB = [1.2, 1.18, 1.14], KERB: RGB = [1.15, 1.12, 1.06];
  const GLASS: RGB = [0.14, 0.16, 0.18], GLASS_X: RGB = [0.36, 0.38, 0.38], DARK: RGB = [0.2, 0.2, 0.21];
  const white = () => { const k = 2.0 + R() * 0.9; return [k, k, k * 0.97] as RGB; };
  const YEL: RGB = [2.6, 2.2, 1.1];

  // ------------------------------------------------------------------ ground (hole under the warehouse)
  const hw = size.w / 2 + 2, hd = size.d / 2 + 2, [hx0, hz0, hx1, hz1] = hole;
  flat('ground', -hw, -hd, hw, hz0, 0, G); flat('ground', -hw, hz1, hw, hd, 0, G);
  flat('ground', -hw, hz0, hx0, hz1, 0, G); flat('ground', hx1, hz0, hw, hz1, 0, G);
  // low grassy mounds (natural outskirts): a polar grid whose rim dips just under the flat ground
  for (const m of mounds) {
    const NR = quality === 0 ? 5 : 7, NA = quality === 0 ? 18 : 28;
    const at = (i: number, j: number): V3 => {
      const s = Math.max(0.03, i / NR), a = (j / NA) * Math.PI * 2, x = m.x + Math.cos(a) * m.rx * s, z = m.z + Math.sin(a) * m.rz * s;
      return [x, i === NR ? -0.03 : moundY(m, x, z), z];
    };
    // radial (i) × round (j) points down, so the quad goes a → (j+1) → (i+1, j+1) → (i+1) to face up
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) quad('ground', at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), G);
    const C: V3 = [m.x, m.h, m.z];
    for (let j = 0; j < NA; j++) tri('ground', at(0, j + 1), at(0, j), C, G); // close the top
  }

  // ------------------------------------------------------------------ road + car park asphalt
  const AY = 0.02;
  for (const [x0, z0, x1, z1] of d.road.rects) flat('asphalt', x0, z0, x1, z1, AY, ASP);
  for (const [x0, z0, x1, z1] of d.road.entries) flat('asphalt', x0, z0, x1, z1, AY, LOT);
  { const [x0, z0, x1, z1] = d.lot; flat('asphalt', x0, z0, x1, z1, AY, LOT); }

  // ------------------------------------------------------------------ pavements: paving on top, concrete kerb faces
  for (const [x0, z0, x1, z1] of d.walks) {
    const y = WALK_H;
    flat('paving', x0, z0, x1, z1, y, tint(PAVE, 0.93 + R() * 0.1));
    lbox((a, b, c) => [a, b, c], x0, 0, z0, x1, y, z1, { s: { m: 'concrete', c: KERB }, n: { m: 'concrete', c: KERB }, w: { m: 'concrete', c: KERB }, e: { m: 'concrete', c: KERB }, t: null, b: null });
  }

  // ------------------------------------------------------------------ markings (faded paint)
  const PY = 0.032, line = (x0: number, z0: number, x1: number, z1: number, c: RGB = white()) => {
    // faded: some lines lose pieces
    if (R() < 0.18) { const along = x1 - x0 > z1 - z0, cut = 0.3 + R() * 0.4; if (along) x1 = x0 + (x1 - x0) * cut; else z0 = z1 - (z1 - z0) * cut; }
    flat('paint', x0, z0, x1, z1, PY, c);
  };
  for (const [x0, z0, x1, z1] of d.stalls) line(x0, z0, x1, z1);
  // the aisle side of each stall row + the shop-front edge
  const [lx0, lz0, lx1, lz1] = d.lot;
  { const zA = d.stalls.find((s) => s[3] > lz1 - 1)?.[1] ?? lz1 - 5, zB = d.stalls.find((s) => s[1] < lz0 + 1)?.[3] ?? lz0 + 5;
    for (let x = lx0 + 0.4; x < lx1 - 0.4; x += 2.6) { if (R() < 0.75) flat('paint', x, zA - 0.06, Math.min(lx1 - 0.4, x + 2.2), zA + 0.06, PY, white()); if (R() < 0.75) flat('paint', x, zB - 0.06, Math.min(lx1 - 0.4, x + 2.2), zB + 0.06, PY, white()); }
    // arrows in the aisle (two each way)
    const zm = (zA + zB) / 2;
    for (const [ax, dir] of [[-20, 1], [-6, -1], [9, 1], [24, -1]] as [number, number][]) {
      flat('paint', ax - 1.1, zm - 0.07, ax + 1.1, zm + 0.07, PY, white());
      const tip: V3 = [ax + dir * 1.7, PY, zm], up: V3 = [ax + dir * 0.9, PY, zm + 0.45], lo: V3 = [ax + dir * 0.9, PY, zm - 0.45];
      tri('paint', dir > 0 ? lo : up, dir > 0 ? up : lo, tip, white());
    }
  }
  // hatched no-parking box in front of the main door
  { const [gx0, gz0, gx1, gz1] = d.doorGap;
    line(gx0, gz0, gx0 + 0.12, gz1, white()); line(gx1 - 0.12, gz0, gx1, gz1, white());
    for (let t = gx0 + 0.6; t < gx1 - 0.4; t += 1.0) {
      const P = (x: number, z: number): V3 => [x, PY, z], w = 0.09, dz = gz1 - gz0;
      quad('paint', P(t - w, gz1 - 0.2), P(t + w, gz1 - 0.2), P(Math.min(gx1 - 0.2, t + 1.6) + w, gz0 + Math.max(0.2, dz - 1.6 - 0.2)), P(Math.min(gx1 - 0.2, t + 1.6) - w, gz0 + Math.max(0.2, dz - 1.6 - 0.2)), white());
    }
  }
  // road: faded yellow centre dashes, white edge lines, zebra crossing in front of the shop
  const RWd = d.road.width;
  for (const C of [d.road.centre, ...(d.road.branches ?? [])]) for (let k = 0; k < C.length - 1; k++) {
    const [ax, az] = C[k], [bx, bz] = C[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let t = k === 0 ? 1 : RWd / 2 + 1; t < L - (k === C.length - 2 ? 1 : RWd / 2 + 1) - 3; t += 6.5) {
      const px = ax + ux * t, pz = az + uz * t, qx = px + ux * 3, qz = pz + uz * 3;
      if (R() < 0.12) continue; // worn away
      flat('paint', Math.min(px, qx) - Math.abs(uz) * 0.07, Math.min(pz, qz) - Math.abs(ux) * 0.07, Math.max(px, qx) + Math.abs(uz) * 0.07, Math.max(pz, qz) + Math.abs(ux) * 0.07, PY, tint(YEL, 0.75 + R() * 0.3));
    }
  }
  { const [cx0, cz0, cx1, cz1] = d.road.crossing;
    for (let z = cz0 + 0.5; z < cz1 - 0.5; z += 1.0) flat('paint', cx0, z, cx1, z + 0.5, PY, white()); }
  // contact shadows under vehicles + props (darker asphalt)
  for (const v of d.vehicles) {
    const s = VEH[v.kind], tip = Math.abs(v.flat ?? 0) > 1; // a vehicle on its side lies next to its own spot
    const [x, z] = tip ? toWorld(v.x, v.z, v.yaw, -Math.sign(v.flat!) * s.h / 2, 0) : [v.x, v.z];
    flatR('paint', x, z, (tip ? s.h / 2 : s.hw) + 0.18, s.hl + 0.15, v.yaw, PY - 0.004, [0.42, 0.42, 0.43]);
  }

  // ------------------------------------------------------------------ label helpers (texture atlas, self-lit)
  /** Label on a ±x side of a local frame: z range a0..a1 (a0 = rear), y range. */
  function sideLabel(xf: XF, sd: 1 | -1, at: number, a0: number, a1: number, y0: number, y1: number, k: LabelKey) {
    const X = at * sd + sd * 0.014;
    if (sd > 0) quadUV('label', xf(X, y0, a1), xf(X, y0, a0), xf(X, y1, a0), xf(X, y1, a1), LBL[k]);
    else quadUV('label', xf(X, y0, a0), xf(X, y0, a1), xf(X, y1, a1), xf(X, y1, a0), LBL[k]);
  }
  /** Label lying on top (bonnet): reads from the front. */
  function topLabel(xf: XF, x0: number, x1: number, z0: number, z1: number, y: number, k: LabelKey) {
    quadUV('label', xf(x1, y, z1), xf(x0, y, z1), xf(x0, y, z0), xf(x1, y, z0), LBL[k]);
  }
  // ------------------------------------------------------------------ vehicles
  // v1.146.0 cartoon vehicles: one painted atlas, rounded lofted shapes, every face wound away from a point inside it.
  // Each vehicle keeps one body colour for good: the first palette colour (from a start picked by its position)
  // that no vehicle within 32 m already has.
  const placed: { x: number; z: number; p: number; k: string }[] = [];
  const palFor = (v: DVehicle) => {
    if (v.pal != null) { placed.push({ x: v.x, z: v.z, p: v.pal, k: v.kind }); return v.pal; }
    // nobody within 32 m may share the colour; among the rest, the colour used least by this kind of vehicle wins
    const h = Math.abs(Math.floor(v.x * 7.31 + v.z * 13.17)) % PAL.length, near = new Set(placed.filter((q) => Math.hypot(q.x - v.x, q.z - v.z) < 32).map((q) => q.p));
    let p = h, best = 1e9;
    for (let k = 0; k < PAL.length; k++) {
      const c = (h + k * 3) % PAL.length, score = (near.has(c) ? 1000 : 0) + placed.filter((q) => q.k === v.kind && q.p === c).length * 10 + k * 0.01;
      if (score < best) { best = score; p = c; }
    }
    placed.push({ x: v.x, z: v.z, p, k: v.kind }); return p;
  };
  const vemit = (xf: XF, g: (ly: number) => number): VEmit => (P, uv, ref, k = 1) => {
    const W = P.map((q) => xf(q[0], q[1], q[2])), rW = xf(ref[0], ref[1], ref[2]);
    let n = outN(W, rW); n = norm(n);
    // outN only tells the side: wind the points so the (right-handed) cross product points along n
    const raw = cross(sub(W[1], W[0]), sub(W[W.length - 1], W[0]));
    let idx = W.map((_, i) => i);
    if (raw[0] * n[0] + raw[1] * n[1] + raw[2] * n[2] < 0) idx = idx.reverse();
    const B = bufs.get('vatlas')!, base = B.verts;
    for (const i of idx) { const p = W[i], s = shade(n, p[1]) * 1.18 * k * g(P[i][1]); B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(uv[i][0], uv[i][1]); B.c.push(s, s, s, 1); }
    for (let t = 1; t < idx.length - 1; t++) B.i.push(base, base + t, base + t + 1);
  };
  /** Nearest vehicle-atlas paint row for a body colour (0..1 rgb). */
  const palNear = (c: readonly number[]) => { let best = 0, bd = 1e9; PAL.forEach((h, i) => { const r = parseInt(h.slice(1, 3), 16) / 255, gg = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255;
    const dd = (r - c[0]) ** 2 + (gg - c[1]) ** 2 + (b - c[2]) ** 2; if (dd < bd) { bd = dd; best = i; } }); return best; };
  /** Darkens only the body paint (palette rows of the atlas, v > 0.25): black FBI cars keep bright glass + decals. */
  const tintE = (E: VEmit, t: number): VEmit => (P, uv, ref, k = 1) => E(P, uv, ref, uv[0][1] > 0.25 ? k * t : k);
  /** Hulk in the scrap yard: on concrete blocks, bonnet gone (dark engine bay), driver's door gone. */
  const strippedCar = (E: VEmit, st: NonNullable<DVehicle['stripped']>) => {
    if (st.wheels) for (const sx of [-1, 1]) for (const z of [-1.35, 1.35]) { softBar(E, 'z', sx * 0.62 - 0.2, 0, z - 0.24, sx * 0.62 + 0.2, 0.3, z + 0.24, 0.03, 1, VR.heli); vcyl(through(E, (p) => [p[1] * sx + sx * 0.6, p[0] + 0.33, p[2]]), 0, z, 0, 0.1, 0.16, 8, VR.dark, VR.dark); }
    if (st.hood) { E([[-0.72, 0.915, 0.92], [0.72, 0.915, 0.92], [0.7, 0.868, 1.9], [-0.7, 0.868, 1.9]], [at(VR.inside, 0, 0), at(VR.inside, 1, 0), at(VR.inside, 1, 1), at(VR.inside, 0, 1)], [0, 0.4, 1.4]);
      softBar(E, 'z', -0.28, 0.86, 1.1, 0.28, 0.96, 1.6, 0.04, 1, VR.paint(0)); }
    if (st.door) sideRect(E, -1, -0.908, -0.42, 0.78, 0.36, 0.7, VR.inside);
  };
  for (const v of d.vehicles) vehicleGeo(v);
  if (crash) for (const v of crash.vehicles) { const s2 = VEH[v.kind]; flatR('paint', v.x, v.z, s2.hw + 0.15, s2.hl + 0.1, v.yaw, (v.y ?? 0) + 0.008, [0.72, 0.72, 0.74]); vehicleGeo(v); }
  if (heli) { // v1.148.0: the crashed helicopter (shared vehicle atlas) + scorched ground and the trench it dug
    const g = (ly: number) => 0.9 + 0.12 * Math.min(1, Math.max(0, ly / 3));
    heliFrontGeo(vemit(frame(heli.front.x, heli.front.y, heli.front.z, heli.front.yaw, heli.front.roll, heli.front.pitch), g), { q: quality, seed: 1 });
    heliRearGeo(vemit(frame(heli.rear.x, heli.rear.y, heli.rear.z, heli.rear.yaw, heli.rear.roll, heli.rear.pitch), g), { q: quality, seed: 2 });
    for (const b of heli.blades) bladeGeo(vemit(frame(b.x, b.y, b.z, b.yaw, b.tilt), () => 0.95), b);
    for (const h of heli.hubs) hubGeo(vemit(frame(h.x, 0.05, h.z, h.yaw, h.tilt), () => 0.95), h, quality);
    for (const [x, z, w, l, yaw, tilt] of heli.panels) panelGeo(vemit(frame(x, 0, z, yaw, tilt), () => 1), w, l);
    // soft irregular patches (fans, clockwise like flatR so they face up): torn-up earth outside, a sooty middle
    const blot = (x: number, z: number, rx: number, rz: number, yaw: number, y: number, c: RGB, seed: number) => {
      const n = 14, P = (k: number): V3 => { const a = -(k / n) * Math.PI * 2, w = 0.78 + 0.32 * Math.abs(Math.sin(k * 2.3 + seed * 1.7)); const [wx, wz] = toWorld(x, z, yaw, Math.cos(a) * rx * w, Math.sin(a) * rz * w); return [wx, y, wz]; };
      for (let k = 0; k < n; k++) tri('paint', [x, y, z], P(k), P(k + 1), c);
    };
    heli.scorch.forEach(([x, z, rx, rz, yaw], i) => {
      blot(x, z, rx, rz, yaw, 0.014 + i * 0.002, [0.78, 0.62, 0.42], i);
      blot(x, z, rx * 0.62, rz * 0.62, yaw + 0.3, 0.015 + i * 0.002, i === 3 ? [0.66, 0.5, 0.34] : [0.48, 0.42, 0.37], i + 5);
    });
  }
  function vehicleGeo(v: DVehicle) {
    const s = VEH[v.kind], roll = v.flat ?? 0, lift = Math.abs(Math.sin(roll)) * s.hw;
    const xf = frame(v.x, (v.y ?? 0) + lift, v.z, v.yaw, roll);
    if (v.kind === 'car') {
      const h = Math.abs(Math.floor(v.x * 3.7 + v.z * 5.3));
      const g = (ly: number) => (v.wreck ? 0.86 : 0.94) + 0.12 * Math.min(1, Math.max(0, (ly - 0.3) / 0.6));
      const E0 = vemit(xf, g), E = v.tint ? tintE(E0, v.tint) : E0, st = v.stripped;
      carGeo(E, { pal: v.pal ?? palFor(v), stripe: !v.fbi && !st && h % 3 === 0, smashed: !!v.smashed, flat: v.wreck || v.flat ? h % 4 : -1, q: quality, noWheels: !!st?.wheels });
      if (v.fbi) for (const sx of [-1, 1]) sideRect(E, sx, sx * 0.907, -0.4, 0.75, 0.4, 0.66, VR.fbi);
      if (st) strippedCar(E, st);
      return;
    }
    if (v.kind === 'suv') { // v1.149.0: rounded cartoon SUV (FBI: black, markings, light bar)
      const g = (ly: number) => 0.92 + 0.12 * Math.min(1, Math.max(0, (ly - 0.4) / 0.9)), E0 = vemit(xf, g);
      suvGeo(v.tint ? tintE(E0, v.tint) : E0, { pal: v.pal ?? 5, fbi: !!v.fbi, doorOpen: v.doorOpen, hatchOpen: v.hatchOpen, smashed: v.smashed, q: quality });
      return;
    }
    if (v.kind === 'pickup') { // v1.156.0 (Dainis: the boxy pickup didn't fit): rounded cartoon pickup
      const g = (ly: number) => (v.wreck ? 0.86 : 0.94) + 0.12 * Math.min(1, Math.max(0, (ly - 0.4) / 0.9));
      pickupGeo(vemit(xf, g), { pal: v.pal ?? palFor(v), smashed: !!v.smashed, q: quality });
      return;
    }
    if (v.kind === 'tank') { // v1.148.0: cartoon tank (also the military outpost's)
      tankGeo(vemit(xf, (ly) => 0.92 + 0.1 * Math.min(1, Math.max(0, ly / 1.6))), { gun: v.gun ?? 0, q: quality });
      return;
    }
    if (v.kind === 'lorry' || v.kind === 'tanker') { // v1.153.0 (Dainis: "the red-cab lorry doesn't fit"): the rounded cargo-truck model, scaled to the lorry
      const d = VEH[v.kind], K = [d.hw / 0.97, d.h / 1.94, d.hl / 2.45], xk: XF = (x, y, z) => xf(x * K[0], y * K[1], z * K[2]);
      const g = (ly: number) => 0.94 + 0.12 * Math.min(1, Math.max(0, (ly - 0.3) / 0.8));
      truckGeo(vemit(xk, g), { pal: palNear(v.cab ?? [0.6, 0.2, 0.18]), bedPal: palNear(v.color), bed: v.kind === 'tanker' ? 'tank' : 'box', smashed: !!v.smashed, flat: -1, q: quality });
      return;
    }
    if (v.kind === 'van') { // v1.147.0: the vans are now small cargo trucks (same size + collision)
      const h = Math.abs(Math.floor(v.x * 3.7 + v.z * 5.3));
      const g = (ly: number) => (v.wreck ? 0.86 : 0.94) + 0.12 * Math.min(1, Math.max(0, (ly - 0.3) / 0.8));
      const K = TRUCK_K, xk: XF = (x, y, z) => xf(x * K, y * K, z * K); // v1.151.0: drawn 1.4× bigger (Dainis: as big as the army truck)
      truckGeo(vemit(xk, g), { pal: palFor(v), smashed: !!v.smashed, flat: v.wreck && Math.abs(roll) < 1 ? h % 4 : -1, q: quality });
      return;
    }
    const body = (k = 1): Face => ({ m: 'vehicle', c: tint(v.color, k) });
    const glass = (): Face => ({ m: 'vehicle', c: v.smashed ? GLASS_X : GLASS });
    const dark: Face = { m: 'vehicle', c: DARK };
    // a wreck is dusty: darker towards the sills, uneven
    const gs = (v.x * 12.9898 + v.z * 78.233) % 1;
    const grime = (ly: number) => v.wreck ? 0.74 + 0.26 * Math.min(1, Math.max(0, (ly - 0.3) / 0.55)) - 0.05 * Math.abs(Math.sin(ly * 23 + gs * 40)) : 1;
    const lights = (zf: number, zb: number, y: number, hw2: number) => {
      panel(xf, 'z', zf, 1, -hw2, -hw2 + 0.32, y, y + 0.13, 'vehicle', [1.05, 1.0, 0.82]); panel(xf, 'z', zf, 1, hw2 - 0.32, hw2, y, y + 0.13, 'vehicle', [1.05, 1.0, 0.82]);
      panel(xf, 'z', zb, -1, -hw2, -hw2 + 0.26, y, y + 0.14, 'vehicle', [0.55, 0.1, 0.08]); panel(xf, 'z', zb, -1, hw2 - 0.26, hw2, y, y + 0.14, 'vehicle', [0.55, 0.1, 0.08]);
    };
    if (v.kind === 'pickup') {
      // pickup: cab + open bed with low sides, bull bar
      rbox(xf, -0.95, 0.42, -2.6, 0.95, 1.05, 2.6, v.color, 0.1, 0.05, 0.06, grime);
      lprism(xf, 1.05, [-0.92, 0.92, -0.55, 1.3], 1.78, [-0.86, 0.86, -0.45, 0.72], { s: body(), n: glass(), w: glass(), e: glass(), t: body(1.05), b: null });
      for (const sd of [-1, 1] as (1 | -1)[]) lbox(xf, sd * 0.95 - (sd > 0 ? 0.07 : 0), 1.05, -2.6, sd * 0.95 + (sd < 0 ? 0.07 : 0), 1.42, -0.6, all('vehicle', tint(v.color, 0.92)));
      lbox(xf, -0.95, 1.05, -2.6, 0.95, 1.42, -2.52, all('vehicle', tint(v.color, 0.9)));
      lbox(xf, -0.9, 1.05, -2.5, 0.9, 1.07, -0.62, all('vehicle', DARK)); // bed floor
      panel(xf, 'z', -0.55, -1, -0.8, 0.8, 1.15, 1.68, 'vehicle', GLASS);
      lbox(xf, -0.85, 0.35, 2.6, 0.85, 0.95, 2.72, all('metal', DARK)); lbox(xf, -0.97, 0.3, -2.7, 0.97, 0.52, -2.6, all('vehicle', DARK));
      lights(2.6, -2.6, 0.8, 0.86);
      for (const z of [1.65, -1.65]) for (const x of [-0.85, 0.85]) wheel(xf, x, 0.42, z, 0.42, 0.3, quality === 0 ? 8 : 12);
    } else if (v.kind === 'tanker') {
      const cab = v.cab ?? [0.6, 0.15, 0.12];
      lbox(xf, -1.0, 0.45, -4.7, 1.0, 0.92, 2.4, all('vehicle', DARK));
      lbox(xf, -1.2, 0.55, 2.4, 1.2, 2.9, 4.7, { s: { m: 'vehicle', c: cab }, n: { m: 'vehicle', c: cab }, w: { m: 'vehicle', c: cab }, e: { m: 'vehicle', c: cab }, t: { m: 'vehicle', c: tint(cab, 0.95) }, b: null });
      panel(xf, 'z', 4.7, 1, -1.05, 1.05, 1.75, 2.62, 'vehicle', v.smashed ? GLASS_X : GLASS);
      for (const sd of [-1, 1] as (1 | -1)[]) panel(xf, 'x', 1.2 * sd, sd, 3.5, 4.5, 1.75, 2.5, 'vehicle', GLASS);
      lbox(xf, -1.2, 0.4, 4.68, 1.2, 0.72, 4.85, all('vehicle', DARK));
      lights(4.7, -4.7, 0.85, 1.05);
      // the tank: a lying cylinder with dished ends
      const seg = quality === 0 ? 12 : 18, R0 = 1.18, cy = 2.12, z0 = -4.55, z1 = 2.15, TC = v.color;
      const P = (a: number, z: number, r = R0): V3 => xf(Math.cos(a) * r, cy + Math.sin(a) * r, z);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, rust = (Math.sin(a * 3 + 1) > 0.7 ? 0.82 : 1);
        quad('vehicle', P(a, z0), P(b, z0), P(b, z1), P(a, z1), tint(TC, rust)); // outward (was inside-out → invisible)
        tri('vehicle', xf(0, cy, z0 - 0.25), P(b, z0), P(a, z0), tint(TC, 0.9));
        tri('vehicle', xf(0, cy, z1 + 0.18), P(a, z1), P(b, z1), tint(TC, 0.9));
      }
      for (const z of [-3.2, -1.1, 1.0]) lbox(xf, -0.22, cy + R0 - 0.05, z - 0.3, 0.22, cy + R0 + 0.12, z + 0.3, all('metal', [0.5, 0.5, 0.5])); // hatches
      for (const sd of [-1, 1] as (1 | -1)[]) {
        // FUEL on the tank side (slightly outside the curve) + red stripe
        const X = (R0 + 0.02) * sd;
        if (sd > 0) quadUV('label', xf(X, cy - 0.5, 0.9), xf(X, cy - 0.5, -3.3), xf(X, cy + 0.55, -3.3), xf(X, cy + 0.55, 0.9), LBL.fuelTank);
        else quadUV('label', xf(X, cy - 0.5, -3.3), xf(X, cy - 0.5, 0.9), xf(X, cy + 0.55, 0.9), xf(X, cy + 0.55, -3.3), LBL.fuelTank);
      }
      for (const z of [4.0, -2.9, -4.0]) for (const x of [-1.04, 1.04]) wheel(xf, x, 0.5, z, 0.5, 0.36, 10);
    } else {
      const cab = v.cab ?? [0.6, 0.2, 0.18];
      lbox(xf, -1.0, 0.45, -4.3, 1.0, 0.92, 2.1, all('vehicle', DARK));
      lbox(xf, -1.15, 0.55, 2.05, 1.15, 2.85, 4.3, { s: { m: 'vehicle', c: cab }, n: { m: 'vehicle', c: cab }, w: { m: 'vehicle', c: cab }, e: { m: 'vehicle', c: cab }, t: { m: 'vehicle', c: tint(cab, 0.95) }, b: null });
      panel(xf, 'z', 4.3, 1, -1.02, 1.02, 1.75, 2.58, 'vehicle', v.smashed ? GLASS_X : GLASS);
      for (const sd of [-1, 1] as (1 | -1)[]) panel(xf, 'x', 1.15 * sd, sd, 3.15, 4.12, 1.75, 2.5, 'vehicle', GLASS);
      lbox(xf, -1.1, 2.85, 2.25, 1.1, 3.2, 3.1, all('vehicle', tint(cab, 0.9)));
      lbox(xf, -1.22, 0.92, -4.3, 1.22, 3.5, 1.95, all('vehicle', v.color));
      for (const sd of [-1, 1] as (1 | -1)[]) panel(xf, 'x', 1.22 * sd, sd, -4.0, 1.6, 2.25, 2.6, 'vehicle', tint(cab, 1.05)); // company stripe
      panel(xf, 'z', -4.3, -1, -0.03, 0.03, 1.0, 3.4, 'vehicle', DARK); // rear door seam
      lbox(xf, -1.2, 0.4, 4.28, 1.2, 0.72, 4.45, all('vehicle', DARK));
      lights(4.3, -4.3, 0.85, 1.05);
      for (const z of [3.35, -2.4, -3.5]) for (const x of [-1.04, 1.04]) wheel(xf, x, 0.5, z, 0.5, 0.36, 10);
    }
    trim(xf, v);
  }
  /** Hand-painted details shared by every vehicle: painted edge highlight, wheel arches, grille, plates, mirrors,
   *  door seams + handles; lorries/tankers get mudguards, fuel tanks and big mirrors. Flat panels just outside faces. */
  function trim(xf: XF, v: DVehicle) {
    const t = TRIM[v.kind];
    if (t) {
      const hi = tint(v.color, 1.32), arch = tint(DARK, 0.55);
      for (const sd of [-1, 1] as (1 | -1)[]) {
        // flat side ends where the rounded shoulder starts (yt − ct): everything painted stays on the flat part
        const ys = t.yt - t.ct;
        panel(xf, 'x', t.hw * sd, sd, -t.hl + 0.12, t.hl - 0.12, ys - 0.05, ys - 0.01, 'vehicle', hi); // painted highlight along the waist
        for (const z of t.ax) panel(xf, 'x', (t.hw + 0.006) * sd, sd, z - t.r - 0.1, z + t.r + 0.1, t.yb + 0.04, Math.min(ys - 0.07, 0.33 + t.r * 1.2), 'vehicle', arch);
        for (const z of t.doors) panel(xf, 'x', t.hw * sd, sd, z - 0.012, z + 0.012, t.yb + 0.1, ys - 0.07, 'vehicle', tint(v.color, 0.55));
        for (const z of t.doors.slice(0, 2)) panel(xf, 'x', t.hw * sd, sd, z - 0.36, z - 0.18, ys - 0.17, ys - 0.11, 'vehicle', HANDLE);
        lbox(xf, sd > 0 ? t.hw : -t.hw - 0.16, t.my - 0.08, t.mz - 0.06, sd > 0 ? t.hw + 0.16 : -t.hw, t.my + 0.08, t.mz + 0.06, all('vehicle', tint(v.color, 0.85))); // mirror
      }
      panel(xf, 'z', t.hl, 1, -t.hw2 + 0.38, t.hw2 - 0.38, t.ly - 0.08, t.ly + 0.12, 'vehicle', tint(DARK, 0.6)); // grille
      panel(xf, 'z', t.hl, 1, -t.hw2 + 0.38, t.hw2 - 0.38, t.ly + 0.13, t.ly + 0.15, 'vehicle', CHROME);
      panel(xf, 'z', t.bz, 1, -0.26, 0.26, t.by[0] + 0.06, t.by[1] - 0.06, 'vehicle', PLATE);
      panel(xf, 'z', -t.bz, -1, -0.26, 0.26, t.by[0] + 0.06, t.by[1] - 0.06, 'vehicle', PLATE);
      return;
    }
    if (v.kind !== 'lorry' && v.kind !== 'tanker') return;
    const L = v.kind === 'tanker' ? 4.7 : 4.3, CW = v.kind === 'tanker' ? 1.2 : 1.15, cab = v.cab ?? [0.6, 0.2, 0.18];
    panel(xf, 'z', L, 1, -0.72, 0.72, 0.95, 1.6, 'vehicle', tint(DARK, 0.6)); // grille
    for (let k = 0; k < 4; k++) panel(xf, 'z', L + 0.004, 1, -0.72, 0.72, 1.05 + k * 0.15, 1.08 + k * 0.15, 'vehicle', CHROME);
    panel(xf, 'z', L + 0.17, 1, -0.3, 0.3, 0.46, 0.66, 'vehicle', PLATE);
    panel(xf, 'z', L, 1, -CW + 0.04, CW - 0.04, 2.62, 2.7, 'vehicle', tint(cab, 1.35)); // painted highlight over the windscreen
    for (const sd of [-1, 1] as (1 | -1)[]) {
      const x0 = sd > 0 ? CW : -CW - 0.3, x1 = sd > 0 ? CW + 0.3 : -CW;
      lbox(xf, x0, 2.2, L - 0.3, x1, 2.26, L - 0.24, all('metal', DARK)); // mirror arm
      lbox(xf, sd > 0 ? CW + 0.22 : -CW - 0.34, 1.85, L - 0.34, sd > 0 ? CW + 0.34 : -CW - 0.22, 2.4, L - 0.2, all('vehicle', DARK)); // mirror
      panel(xf, 'x', CW * sd, sd, L - 1.55, L - 1.5, 0.7, 2.6, 'vehicle', tint(cab, 0.5)); // door seam
      panel(xf, 'x', CW * sd, sd, L - 1.45, L - 1.25, 1.55, 1.62, 'vehicle', HANDLE);
      lbox(xf, sd > 0 ? 0.98 : -1.18, 0.45, 0.6, sd > 0 ? 1.18 : -0.98, 0.85, 1.6, all('metal', CHROME)); // fuel tank
      for (const z of v.kind === 'tanker' ? [-2.9, -4.0] : [-2.4, -3.5]) lbox(xf, sd > 0 ? 0.82 : -1.28, 1.04, z - 0.6, sd > 0 ? 1.28 : -0.82, 1.1, z + 0.6, all('vehicle', DARK)); // mudguard
      const FA = v.kind === 'tanker' ? 4.0 : 3.35;
      lbox(xf, sd > 0 ? 0.82 : -1.28, 1.04, FA - 0.6, sd > 0 ? 1.28 : -0.82, 1.1, Math.min(FA + 0.55, L - 0.05), all('vehicle', tint(cab, 0.8))); // front wheel arch lip
    }
  }

  // ------------------------------------------------------------------ props
  const STEEL: RGB = [0.72, 0.74, 0.76], RED: RGB = [0.62, 0.14, 0.12];
  const trolley = (xf: XF) => {
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB = STEEL) => lbox(xf, x0, y0, z0, x1, y1, z1, all('metal', c, ''));
    const t = 0.018, yb = 0.45, yt = 0.98, X = 0.27, Z0 = -0.44, Z1 = 0.4;
    for (const y of [yb, yt]) { bar(-X, y, Z0, X, y + t, Z0 + t); bar(-X, y, Z1 - t, X, y + t, Z1); bar(-X, y, Z0, -X + t, y + t, Z1); bar(X - t, y, Z0, X, y + t, Z1); }
    for (const x of [-X, X - t]) for (let k = 0; k <= 5; k++) { const z = Z0 + ((Z1 - Z0 - t) * k) / 5; bar(x, yb, z, x + t, yt, z + t); }
    for (const z of [Z0, Z1 - t]) for (let k = 1; k < 4; k++) { const x = -X + ((2 * X) * k) / 4; bar(x, yb, z, x + t, yt, z + t); }
    bar(-X, yb - 0.02, Z0, X, yb, Z1, tint(STEEL, 0.8)); // basket floor
    bar(-0.3, yt + 0.02, Z0 - 0.14, 0.3, yt + 0.07, Z0 - 0.09, RED); // handle
    for (const x of [-0.26, 0.24]) { bar(x, 0.1, Z0 - 0.08, x + 0.02, yt + 0.04, Z0 - 0.06); bar(x, 0.1, Z0, x + 0.02, yb, Z0 + 0.02); bar(x, 0.1, Z1 - 0.05, x + 0.02, yb, Z1 - 0.03); }
    bar(-0.26, 0.2, Z0 - 0.06, 0.26, 0.23, Z0 - 0.03); bar(-0.26, 0.12, Z0 + 0.05, 0.26, 0.14, Z1 - 0.05, tint(STEEL, 0.75)); // lower tray
    for (const x of [-0.24, 0.22]) for (const z of [Z0 - 0.04, Z1 - 0.06]) bar(x, 0, z, x + 0.04, 0.1, z + 0.08, DARK);
  };
  const jersey = (xf: XF) => {
    const prof: [number, number][] = [[-0.3, 0], [-0.3, 0.1], [-0.14, 0.3], [-0.1, 0.85], [0.1, 0.85], [0.14, 0.3], [0.3, 0.1], [0.3, 0]];
    const c: RGB = tint(KERB, 0.95), L = 1.0;
    for (let i = 0; i < prof.length - 1; i++) {
      const [z0, y0] = prof[i], [z1, y1] = prof[i + 1];
      quad('concrete', xf(L, y0, z0), xf(-L, y0, z0), xf(-L, y1, z1), xf(L, y1, z1), c);
    }
    for (let i = 1; i < prof.length - 2; i++) {
      tri('concrete', xf(L, prof[0][1], prof[0][0]), xf(L, prof[i][1], prof[i][0]), xf(L, prof[i + 1][1], prof[i + 1][0]), c);
      tri('concrete', xf(-L, prof[0][1], prof[0][0]), xf(-L, prof[i + 1][1], prof[i + 1][0]), xf(-L, prof[i][1], prof[i][0]), c);
    }
    // faded red/white warning band
    for (const sd of [-1, 1] as (1 | -1)[]) for (let k = 0; k < 4; k++) {
      const x0 = -L + 0.1 + k * 0.48;
      if (sd > 0) quad('concrete', xf(x0 + 0.38, 0.55, 0.12 * sd + sd * 0.005), xf(x0, 0.55, 0.12 * sd + sd * 0.005), xf(x0, 0.7, 0.11 * sd + sd * 0.005), xf(x0 + 0.38, 0.7, 0.11 * sd + sd * 0.005), k % 2 ? [1.1, 1.1, 1.05] : [0.85, 0.32, 0.26]);
      else quad('concrete', xf(x0, 0.55, -0.12 - 0.005), xf(x0 + 0.38, 0.55, -0.12 - 0.005), xf(x0 + 0.38, 0.7, -0.11 - 0.005), xf(x0, 0.7, -0.11 - 0.005), k % 2 ? [1.1, 1.1, 1.05] : [0.85, 0.32, 0.26]);
    }
  };
  for (const p of d.props) propGeo(p);
  function propGeo(p: DProp) {
    if (p.kind === 'trolley') trolley(frame(p.x, 0, p.z, p.yaw));
    else if (p.kind === 'trolleyRow') for (let k = 0; k < (p.n ?? 3); k++) { const [x, z] = toWorld(p.x, p.z, p.yaw, 0, -0.34 * k); trolley(frame(x, 0.012 * k, z, p.yaw)); }
    else if (p.kind === 'trolleyDown') trolley(frame(p.x, 0.3, p.z, p.yaw, Math.PI / 2 - 0.08));
    else if (p.kind === 'jersey') jersey(frame(p.x, 0, p.z, p.yaw));
    else if (p.kind === 'bin') {
      const xf = frame(p.x, 0, p.z, p.yaw), c = p.color ?? [0.3, 0.4, 0.32];
      lbox(xf, -0.29, 0.08, -0.34, 0.29, 1.0, 0.33, all('vehicle', c));
      lbox(xf, -0.31, 1.0, -0.38, 0.31, 1.07, 0.36, all('vehicle', tint(c, 0.85), ''));
      wheel(xf, -0.24, 0.09, -0.3, 0.09, 0.06, 6); wheel(xf, 0.24, 0.09, -0.3, 0.09, 0.06, 6);
    } else if (p.kind === 'dumpster') {
      const xf = frame(p.x, 0, p.z, p.yaw), c = p.color ?? [0.28, 0.38, 0.33];
      lbox(xf, -0.95, 0.14, -0.55, 0.95, 1.22, 0.55, all('vehicle', c));
      lprism(xf, 1.22, [-0.97, -0.01, -0.58, 0.58], 1.34, [-0.97, -0.01, -0.58, 0.46], all('vehicle', tint(c, 0.7), ''));
      lprism(xf, 1.22, [0.01, 0.97, -0.58, 0.58], 1.3, [0.01, 0.97, -0.58, 0.5], all('vehicle', tint(c, 0.75), ''));
      for (const x of [-0.8, 0.8]) for (const z of [-0.42, 0.42]) lbox(xf, x - 0.05, 0, z - 0.05, x + 0.05, 0.14, z + 0.05, all('metal', DARK));
    }
  }

  // ------------------------------------------------------------------ street lights
  for (const l of d.lamps) lampGeo(l);
  function lampGeo(l: DLamp) {
    // cartoon street lamp (Dec 2026): two-step cream plinth, chunky teal pole with gold collars, arm, rounded lantern
    // head with a glowing warm underside. Pieces overlap by ≥ 1 cm, never in the same plane (quality rules).
    // clean painted metal = the untextured 'glow' material (flat colour + baked face light)
    const TEAL: RGB = [0.3, 0.6, 0.64], DTEAL: RGB = [0.22, 0.46, 0.52], GOLD: RGB = [0.95, 0.72, 0.28], LIT: RGB = [2.4, 2.1, 1.3];
    const W = (a: number, b: number, c: number): V3 => [a, b, c], seg = quality === 0 ? 8 : 12;
    lbox(W, l.x - 0.3, 0, l.z - 0.3, l.x + 0.3, 0.22, l.z + 0.3, all('paving', KERB));
    lbox(W, l.x - 0.21, 0.22, l.z - 0.21, l.x + 0.21, 0.4, l.z + 0.21, all('paving', tint(KERB, 1.04)));
    const lean = l.lean ?? 0;
    if (!lean) {
      cylV(l.x, l.z, 0.4, 5.9, 0.11, 0.08, seg, 'glow', TEAL);
      for (const [y0, y1, r] of [[0.4, 0.62, 0.15], [2.6, 2.72, 0.125], [5.72, 5.9, 0.11]] as [number, number, number][]) { cylV(l.x, l.z, y0, y1, r, r, seg, 'glow', GOLD); }
    }
    const xf = frame(l.x, 0, l.z, l.yaw, lean);
    if (lean) lbox(xf, -0.09, 0.4, -0.09, 0.09, 5.9, 0.09, all('glow', TEAL));
    lbox(xf, -0.07, 5.82, -0.02, 0.07, 5.96, 1.5, all('glow', TEAL, '')); // arm
    lbox(xf, -0.03, 5.5, 0.05, 0.03, 5.82, 0.11, all('glow', GOLD, '')); // little bracket under the arm
    lbox(xf, -0.03, 5.62, 0.11, 0.03, 5.68, 0.62, all('glow', GOLD, ''));
    // lantern head: wide teal hood, narrower cap, gold finial, glowing bottom
    lbox(xf, -0.3, 5.7, 1.28, 0.3, 5.86, 1.96, all('glow', DTEAL, 'b'));
    lbox(xf, -0.21, 5.86, 1.38, 0.21, 6.0, 1.86, all('glow', TEAL, 'b'));
    lbox(xf, -0.05, 6.0, 1.57, 0.05, 6.12, 1.67, all('glow', GOLD, 'b'));
    quad('glow', xf(-0.26, 5.695, 1.32), xf(0.26, 5.695, 1.32), xf(0.26, 5.695, 1.92), xf(-0.26, 5.695, 1.92), LIT, false);
  }

  // ------------------------------------------------------------------ weeds (along kerbs, in the car park, round posts)
  const tuft = (x: number, z: number, h: number) => {
    const dry = R() < 0.25, g: RGB = dry ? [0.95, 0.88, 0.55] : [0.55 + R() * 0.2, 0.85 + R() * 0.2, 0.38]; // some dried out
    const n = 5 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) { // thin blades leaning outwards, both sides drawn
      const a = R() * Math.PI * 2, w = 0.025 + R() * 0.02, bx = x + Math.cos(a) * 0.05, bz = z + Math.sin(a) * 0.05;
      const tx = bx + Math.cos(a) * h * (0.25 + R() * 0.35), tz = bz + Math.sin(a) * h * (0.25 + R() * 0.35), th = h * (0.6 + R() * 0.4);
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      const A: V3 = [bx - px, 0.02, bz - pz], B2: V3 = [bx + px, 0.02, bz + pz], T: V3 = [tx, th, tz];
      tri('ground', A, B2, T, g); tri('ground', B2, A, T, g);
    }
  };
  const nT = quality === 0 ? 40 : 80;
  for (let k = 0; k < nT; k++) {
    const w = d.walks[Math.floor(R() * d.walks.length)], alongX = w[2] - w[0] > w[3] - w[1];
    const x = alongX ? w[0] + R() * (w[2] - w[0]) : (R() < 0.5 ? w[0] - 0.12 : w[2] + 0.12);
    const z = alongX ? (R() < 0.5 ? w[1] - 0.12 : w[3] + 0.12) : w[1] + R() * (w[3] - w[1]);
    tuft(x, z, 0.18 + R() * 0.35);
  }
  for (let k = 0; k < nT / 4; k++) tuft(d.lot[0] + R() * (d.lot[2] - d.lot[0]), d.lot[1] + R() * (d.lot[3] - d.lot[1]), 0.15 + R() * 0.25);

  // ------------------------------------------------------------------ UFO crash site (petrol station + FBI camp)
  function crashGeo(c: CrashSite) {
    const I = (a: number, b: number, cc: number): V3 => [a, b, cc];
    const Y0 = PAD_H, CON: RGB = [0.62, 0.62, 0.6], WALL: RGB = [0.95, 0.92, 0.85], RED2: RGB = [0.78, 0.13, 0.11], DK: RGB = [0.16, 0.16, 0.17];
    // forecourt slab + kerb, wet dark patches, scorch marks under the fires
    { const [x0, z0, x1, z1] = c.pad;
      flat('concrete', x0, z0, x1, z1, Y0, CON);
      lbox(I, x0, 0, z0, x1, Y0, z1, { s: { m: 'concrete', c: KERB }, n: { m: 'concrete', c: KERB }, w: { m: 'concrete', c: KERB }, e: { m: 'concrete', c: KERB }, t: null, b: null });
      for (let k = 0; k < 14; k++) { const x = x0 + 2 + R() * (x1 - x0 - 4), z = z0 + 2 + R() * (z1 - z0 - 4); flatR('paint', x, z, 0.8 + R() * 1.6, 0.6 + R() * 1.2, R() * 3, Y0 + 0.006, [0.82, 0.83, 0.88]); }
      for (const f of c.fires) for (let j = 0; j < 6; j++) flatR('paint', f.x + (R() - 0.5) * f.r * 1.4, f.z + (R() - 0.5) * f.r * 1.4, f.r * (0.3 + R() * 0.4), f.r * (0.25 + R() * 0.35), R() * 3, Y0 + 0.009 + j * 0.0008, [0.62, 0.56, 0.5]);
      // lane lines on the forecourt
      for (const [ix0, iz0, ix1, iz1] of c.islands) { flat('paint', ix0 - 1.2, iz0 - 1.4, ix1 + 1.2, iz0 - 1.3, Y0 + 0.007, [1.9, 1.9, 1.8]); flat('paint', ix0 - 1.2, iz1 + 1.3, ix1 + 1.2, iz1 + 1.4, Y0 + 0.007, [1.9, 1.9, 1.8]); }
    }
    // ---- shop building: dirty white walls, red band with FUEL, lit windows, door, roof clutter
    { const s = c.shop, H = s.h;
      // walls: weathered outside (sun-lit), dim inside (unlit) — door gap in the south wall
      const T = s.t, [d0, d1] = s.door, IN: RGB = [0.5, 0.47, 0.42], out = (c2: RGB): Face => ({ m: 'concrete', c: c2 }), ins: Face = { m: 'concrete', c: IN, u: true };
      lbox(I, s.x0, Y0, s.z0, d0, H, s.z0 + T, { s: out(WALL), n: ins, w: out(WALL), e: ins, t: null, b: null });
      lbox(I, d1, Y0, s.z0, s.x1, H, s.z0 + T, { s: out(WALL), n: ins, w: ins, e: out(WALL), t: null, b: null });
      lbox(I, d0, 2.4, s.z0, d1, H, s.z0 + T, { s: out(WALL), n: ins, w: null, e: null, t: null, b: { m: 'concrete', c: IN, u: true } });
      lbox(I, s.x0, Y0, s.z1 - T, s.x1, H, s.z1, { s: ins, n: out(WALL), w: out(WALL), e: out(WALL), t: null, b: null });
      lbox(I, s.x0, Y0, s.z0 + T, s.x0 + T, H, s.z1 - T, { s: null, n: null, w: out(WALL), e: ins, t: null, b: null });
      lbox(I, s.x1 - T, Y0, s.z0 + T, s.x1, H, s.z1 - T, { s: null, n: null, w: ins, e: out(WALL), t: null, b: null });
      flat('concrete', s.x0, s.z0, s.x1, s.z1, H + 0.005, [0.3, 0.3, 0.31]); // roof
      quad('concrete', [s.x0 + T, H - 0.3, s.z0 + T], [s.x1 - T, H - 0.3, s.z0 + T], [s.x1 - T, H - 0.3, s.z1 - T], [s.x0 + T, H - 0.3, s.z1 - T], [0.36, 0.35, 0.33], false); // ceiling
      // inside: tiled floor, counter + till, two shelf racks with goods, fridges, a small table and boxes
      { const fl: RGB = [0.62, 0.6, 0.56]; flat('paving', s.x0 + T, s.z0 + T, s.x1 - T, s.z1 - T, Y0 + 0.006, fl);
        const In = c.shopIn, uf = (cc: RGB, skip = 'b') => { const o = all('vehicle', cc, skip); for (const k in o) if (o[k]) o[k] = { ...o[k]!, u: true }; return o; };
        const [cx0, cz0, cx1, cz1] = In.counter;
        lbox(I, cx0, Y0, cz0, cx1, 1.0, cz1, uf([0.45, 0.3, 0.2])); lbox(I, cx0 - 0.03, 0.98, cz0 - 0.03, cx1 + 0.03, 1.03, cz1 + 0.03, uf([0.6, 0.58, 0.55]));
        lbox(I, cx0 + 0.4, 1.03, cz0 + 0.15, cx0 + 0.85, 1.3, cz0 + 0.5, uf([0.18, 0.18, 0.2])); // till
        const goods = (x0: number, x1: number, z0: number, z1: number, y: number) => { for (let x = x0 + 0.05; x < x1 - 0.2; x += 0.22 + R() * 0.12) { if (R() < 0.25) continue; const h = 0.15 + R() * 0.22, cc: RGB = [0.35 + R() * 0.6, 0.3 + R() * 0.5, 0.2 + R() * 0.5]; lbox(I, x, y, z0 + 0.05, x + 0.16, y + h, z1 - 0.05, uf(cc)); } };
        for (const [x0, z0, x1, z1] of In.shelves) {
          lbox(I, x0, Y0, z0, x1, 0.12, z1, uf([0.22, 0.23, 0.25]));
          for (const y of [0.12, 0.62, 1.12, 1.62]) lbox(I, x0, y, z0, x1, y + 0.04, z1, uf([0.42, 0.44, 0.47]));
          for (const x of [x0, x1 - 0.05]) lbox(I, x, Y0, z0, x + 0.05, 1.75, z1, uf([0.3, 0.31, 0.33]));
          for (const y of [0.16, 0.66, 1.16]) goods(x0, x1, z0, z1, y);
        }
        { const [fx0, fz0, fx1, fz1] = In.fridges; lbox(I, fx0, Y0, fz0, fx1, 2.0, fz1, uf([0.75, 0.76, 0.78]));
          for (let x = fx0 + 0.1; x < fx1 - 0.6; x += 1.12) quad('glow', [x + 1.0, 0.3, fz0 - 0.012], [x, 0.3, fz0 - 0.012], [x, 1.85, fz0 - 0.012], [x + 1.0, 1.85, fz0 - 0.012], [0.32, 0.42, 0.5], false); }
        { const t = In.table; lbox(I, t.x - t.w / 2, 0.72, t.z - t.l / 2, t.x + t.w / 2, 0.76, t.z + t.l / 2, uf([0.5, 0.36, 0.22]));
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lbox(I, t.x + a * (t.w / 2 - 0.06) - 0.03, Y0, t.z + b * (t.l / 2 - 0.06) - 0.03, t.x + a * (t.w / 2 - 0.06) + 0.03, 0.72, t.z + b * (t.l / 2 - 0.06) + 0.03, uf([0.3, 0.22, 0.15])); }
        for (const b of In.boxes) { const o = all('wood', [0.6, 0.53, 0.42]); for (const k in o) if (o[k]) o[k] = { ...o[k]!, u: true }; lbox(I, b.x - b.s / 2, Y0, b.z - b.s / 2, b.x + b.s / 2, b.s, b.z + b.s / 2, o); }
        // dark glass on the inside of the shop windows
        for (const [a, b] of [[s.x0 + 1.4, s.x0 + 4.8], [s.x0 + 9.0, s.x0 + 12.4], [s.x0 + 12.9, s.x1 - 0.6]]) quad('glow', [a, Y0 + 0.5, s.z0 + T + 0.01], [b, Y0 + 0.5, s.z0 + T + 0.01], [b, 2.65, s.z0 + T + 0.01], [a, 2.65, s.z0 + T + 0.01], [0.35, 0.33, 0.3], false);
      }
      lbox(I, s.x0 - 0.05, H, s.z0 - 0.05, s.x1 + 0.05, H + 0.35, s.z0 + 0.25, all('concrete', WALL)); // parapet front
      for (const [a, b] of [[s.x0 - 0.05, s.x0 + 0.25], [s.x1 - 0.25, s.x1 + 0.05]]) lbox(I, a, H, s.z0, b, H + 0.35, s.z1, all('concrete', WALL));
      lbox(I, s.x0, H, s.z1 - 0.25, s.x1, H + 0.35, s.z1 + 0.05, all('concrete', WALL));
      // red band (front + west side) with FUEL signs
      panel(I, 'z', s.z0, -1, s.x0, s.x1, 3.15, 3.95, 'concrete', RED2);
      panel(I, 'x', s.x0, -1, s.z0, s.z1, 3.15, 3.95, 'concrete', RED2);
      quadUV('label', [s.x0 + 2.6, 3.1, s.z0 - 0.03], [s.x0 + 0.6, 3.1, s.z0 - 0.03], [s.x0 + 0.6, 4.0, s.z0 - 0.03], [s.x0 + 2.6, 4.0, s.z0 - 0.03], LBL.fuel);
      quadUV('label', [s.x0 - 0.03, 3.1, s.z0 + 1.0], [s.x0 - 0.03, 3.1, s.z0 + 3.4], [s.x0 - 0.03, 4.0, s.z0 + 3.4], [s.x0 - 0.03, 4.0, s.z0 + 1.0], LBL.fuel);
      // shop windows (warm light inside) + door
      for (const [a, b] of [[s.x0 + 1.4, s.x0 + 4.8], [s.x0 + 9.0, s.x0 + 12.4], [s.x0 + 12.9, s.x1 - 0.6]]) {
        quadUV('label', [b, Y0 + 0.5, s.z0 - 0.02], [a, Y0 + 0.5, s.z0 - 0.02], [a, 2.65, s.z0 - 0.02], [b, 2.65, s.z0 - 0.02], LBL.shop);
        lbox(I, a - 0.08, Y0, s.z0 - 0.1, a + 0.04, 2.75, s.z0, all('metal', DK)); lbox(I, b - 0.04, Y0, s.z0 - 0.1, b + 0.08, 2.75, s.z0, all('metal', DK));
        lbox(I, a, 2.65, s.z0 - 0.1, b, 2.75, s.z0, all('metal', DK));
      }
      for (const x of [d0 - 0.1, d1]) lbox(I, x, Y0, s.z0 - 0.08, x + 0.1, 2.5, s.z0 + T + 0.04, all('metal', DK)); // door frame (the door itself is open)
      lbox(I, d0 - 0.1, 2.4, s.z0 - 0.08, d1 + 0.1, 2.5, s.z0 + T + 0.04, all('metal', DK));
      // grime streaks + a vine on the west corner
      for (let k = 0; k < 9; k++) { const x = s.x0 + 0.5 + R() * (s.x1 - s.x0 - 1); panel(I, 'z', s.z0, -1, x, x + 0.15 + R() * 0.3, 2.7, 3.1, 'concrete', [0.55, 0.52, 0.46]); }
      for (let k = 0; k < 18; k++) { const y = 0.6 + R() * 3.2, z = s.z0 + R() * 2.2; panel(I, 'x', s.x0, -1, z, z + 0.25 + R() * 0.4, y, y + 0.2 + R() * 0.3, 'ground', [0.42, 0.7, 0.3]); }
      // roof clutter: AC units, vents, an old crate
      for (const [x, z, w, l, h] of [[s.x0 + 3, s.z0 + 3, 1.4, 1.0, 0.8], [s.x0 + 5.2, s.z0 + 3.2, 1.0, 1.0, 0.6], [s.x1 - 3, s.z1 - 2.5, 1.6, 1.2, 0.9], [s.x0 + 9, s.z1 - 3, 0.6, 0.6, 1.0]])
        acGeo(vemit(frame(x, H + 0.006, z, 0), () => 1), w, l, h);
      { // v1.149.0: striped awnings over the windows, rounded parapet caps, an electrical box + conduit on the west wall
        const E = vemit(frame(0, 0, 0, 0), () => 1);
        for (const [a, b] of [[s.x0 + 1.2, s.x0 + 5.0], [s.x0 + 8.8, s.x0 + 12.4], [s.x0 + 12.9, s.x1 - 0.4]]) awningGeo(vemit(frame((a + b) / 2, 3.0, s.z0 - 0.03, 0), () => 1), b - a, 1.0, 0.45);
        softBar(E, 'x', s.x0 - 0.1, H + 0.35, s.z0 - 0.1, s.x1 + 0.1, H + 0.45, s.z0 + 0.3, 0.05, 2, VR.paint(5));
        softBar(E, 'x', s.x0 - 0.1, H + 0.35, s.z1 - 0.3, s.x1 + 0.1, H + 0.45, s.z1 + 0.1, 0.05, 2, VR.paint(5));
        for (const [a, b] of [[s.x0 - 0.1, s.x0 + 0.3], [s.x1 - 0.3, s.x1 + 0.1]]) softBar(E, 'z', a, H + 0.35, s.z0 + 0.3, b, H + 0.45, s.z1 - 0.3, 0.05, 2, VR.paint(5));
        const eb = vemit(frame(s.x0 - 0.13, Y0, 36.6, -Math.PI / 2), () => 1);
        softBar(eb, 'x', -0.36, 0.9, -0.12, 0.36, 1.75, 0.12, 0.04, 2, VR.heli); rectZ(eb, -0.15, 1.3, 0.15, 1.6, 0.125, 1, VR.warn);
        tubePath(eb, [[0.2, 1.75, 0], [0.2, H + 0.2 - Y0, 0]], 0.04, 6, VR.dark); tubePath(eb, [[-0.2, 0.9, 0], [-0.2, 0.05, 0]], 0.04, 6, VR.dark);
      }
      { // v1.182.0: the secret way up — FBI cases, two crates, then an AC unit, an extractor fan box and a meter
        // cabinet bolted to the west wall on brackets (collision = sim/crashSite climb; tops match exactly)
        const K = c.climb, E = vemit(frame(0, 0, 0, 0), () => 1);
        for (const k of K.cases) caseGeo(vemit(frame(k.x, k.y, k.z, 0.04 - k.y * 0.2), () => 1), k.w, k.l, k.h, k.y > 0);
        for (const k of K.crates) lbox(frame(k.x, k.y, k.z, k.y ? 0.07 : -0.03), -k.s / 2, 0, -k.s / 2, k.s / 2, k.s, k.s / 2, all('wood', [0.95, 0.85, 0.7]));
        const brackets = (u: (typeof K.units)[number]) => { // two steel L-brackets under the unit, back to the wall
          for (const z of [u.z0 + 0.14, u.z1 - 0.14]) {
            softBar(E, 'x', u.x0 + 0.04, u.y0 - 0.06, z - 0.03, s.x0 - 0.005, u.y0, z + 0.03, 0.008, 1, VR.dark);
            tubePath(E, [[u.x0 + 0.12, u.y0 - 0.04, z], [s.x0 - 0.01, u.y0 - 0.5, z]], 0.025, 5, VR.dark);
          }
        };
        for (const u of K.units) {
          const w = s.x0 - u.x0, l = u.z1 - u.z0, h = u.y1 - u.y0, cx = (u.x0 + s.x0) / 2, cz = (u.z0 + u.z1) / 2;
          brackets(u);
          if (u.kind === 'ac') acGeo(vemit(frame(cx, u.y0, cz, 0), () => 1), w, l, h);
          else if (u.kind === 'vent') {
            softBar(E, 'x', u.x0, u.y0, u.z0, s.x0 - 0.005, u.y1, u.z1, 0.05, 2, VR.paint(6));
            disc(E, [u.x0 - 0.006, (u.y0 + u.y1) / 2, cz], Math.min(l, h) * 0.38, [-1, 0, 0], VR.dark, 12); // fan
            for (const dz of [-0.16, 0, 0.16]) softBar(E, 'z', u.x0 - 0.02, (u.y0 + u.y1) / 2 - 0.01, cz + dz - 0.012, u.x0 - 0.008, (u.y0 + u.y1) / 2 + 0.01, cz + dz + 0.012, 0.003, 1, VR.paint(5)); // guard bars
          } else {
            softBar(E, 'x', u.x0, u.y0, u.z0, s.x0 - 0.005, u.y1, u.z1, 0.04, 2, VR.heli);
            softBar(E, 'z', u.x0 - 0.03, u.y0 + h * 0.45, cz + l * 0.3, u.x0 - 0.005, u.y0 + h * 0.62, cz + l * 0.36, 0.008, 1, VR.dark); // handle
            softBar(E, 'z', u.x0 - 0.02, u.y0 + h * 0.66, cz - l * 0.3, u.x0 - 0.004, u.y0 + h * 0.86, cz - l * 0.02, 0.006, 1, VR.warn); // warning sticker
          }
        }
      }
    }
    // ---- canopy: intact west part on pillars, east part broken and leaning onto the saucer
    { const k = c.canopy, y = k.y, th = 0.75;
      const fascia = (x0: number, x1: number, z0: number, z1: number, xf: XF) => {
        lbox(xf, x0, y, z0, x1, y + th, z1, { s: { m: 'concrete', c: RED2 }, n: { m: 'concrete', c: RED2 }, w: { m: 'concrete', c: RED2 }, e: { m: 'concrete', c: RED2 }, t: { m: 'concrete', c: [0.4, 0.4, 0.4] }, b: { m: 'concrete', c: [0.86, 0.84, 0.8] } });
      };
      fascia(k.x0, k.breakX, k.z0, k.z1, I);
      quadUV('label', [k.x0 + 6.6, y + 0.05, k.z0 - 0.03], [k.x0 + 2.4, y + 0.05, k.z0 - 0.03], [k.x0 + 2.4, y + 0.7, k.z0 - 0.03], [k.x0 + 6.6, y + 0.7, k.z0 - 0.03], LBL.fuel);
      quadUV('label', [k.x0 - 0.03, y + 0.05, k.z0 + 2.6], [k.x0 - 0.03, y + 0.05, k.z0 + 6.8], [k.x0 - 0.03, y + 0.7, k.z0 + 6.8], [k.x0 - 0.03, y + 0.7, k.z0 + 2.6], LBL.fuel);
      // light panels underneath (dead, but pale)
      for (let x = k.x0 + 1.5; x < k.breakX - 1; x += 3) for (const z of [k.z0 + 2.4, k.z1 - 2.4]) quad('glow', [x, y - 0.01, z - 0.4], [x + 1.4, y - 0.01, z - 0.4], [x + 1.4, y - 0.01, z + 0.4], [x, y - 0.01, z + 0.4], [0.5, 0.5, 0.48], false);
      // broken part: hinged at breakX, its east end lies on the saucer (roll down to the east)
      const L = 3.2, drop = 1.9, ang = Math.atan2(drop, L); // a torn piece hanging down into the saucer
      const bxf = (lx: number, ly: number, lz: number): V3 => [k.breakX + 0.15 + lx * Math.cos(ang) + ly * Math.sin(ang), y + 0.2 - lx * Math.sin(ang) + ly * Math.cos(ang), lz];
      lbox(bxf, 0, 0, k.z0 + 0.6, L, th, k.z1 - 0.2, { s: { m: 'concrete', c: RED2 }, n: { m: 'concrete', c: RED2 }, w: { m: 'concrete', c: [0.35, 0.33, 0.32] }, e: { m: 'concrete', c: [0.3, 0.3, 0.3] }, t: { m: 'concrete', c: [0.38, 0.38, 0.38] }, b: { m: 'concrete', c: [0.6, 0.58, 0.55] } });
      quadUV('label', bxf(4.4, 0.05, k.z0 + 0.57), bxf(0.6, 0.05, k.z0 + 0.57), bxf(0.6, 0.68, k.z0 + 0.57), bxf(4.4, 0.68, k.z0 + 0.57), LBL.fuelBurnt);
      // torn edge pieces + hanging steel
      for (let j = 0; j < 6; j++) { const z = k.z0 + 1 + R() * (k.z1 - k.z0 - 2), w = 0.5 + R() * 0.8; lbox(frame(k.breakX + 0.2 + R() * 0.5, y - 0.4 - R() * 0.8, z, R() * 3, 0.5 + R()), -w / 2, 0, -0.06, w / 2, 0.5 + R() * 0.6, 0.06, all('metal', [0.45, 0.42, 0.4], '')); }
      // pillars: white with red feet (one cracked on the east row)
      for (const [x, z] of k.pillars) { // v1.149.0: round pillars, red base, collar, a NO SMOKING plate facing the road
        const E = vemit(frame(x, Y0, z, 0), () => 1), seg = quality === 0 ? 10 : 14;
        vcyl(E, 0, 0, 0, y - Y0, 0.24, seg, VR.paint(5), VR.paint(5)); vcyl(E, 0, 0, 0, 0.78, 0.3, seg, VR.paint(1), VR.paint(1));
        vcyl(E, 0, 0, 0.78, 0.86, 0.33, seg, VR.paint(5), VR.paint(5)); vcyl(E, 0, 0, y - Y0 - 0.3, y - Y0, 0.3, seg, VR.paint(1), VR.paint(1));
        if (z < 24) rectZ(E, -0.19, 1.25, 0.19, 1.62, -0.245, -1, VR.nosmoke);
      }
      { // rounded white trims along the fascia edges (top + bottom, front + west + back) and a dangling cable
        const E = vemit(frame(0, 0, 0, 0), () => 1);
        for (const yy of [y, y + th]) { softBar(E, 'x', k.x0 - 0.07, yy - 0.06, k.z0 - 0.07, k.breakX, yy + 0.06, k.z0 + 0.05, 0.05, 2, VR.paint(5)); softBar(E, 'x', k.x0 - 0.07, yy - 0.06, k.z1 - 0.05, k.breakX, yy + 0.06, k.z1 + 0.07, 0.05, 2, VR.paint(5));
          softBar(E, 'z', k.x0 - 0.07, yy - 0.06, k.z0 - 0.07, k.x0 + 0.05, yy + 0.06, k.z1 + 0.07, 0.05, 2, VR.paint(5)); }
        tubePath(E, [[k.breakX + 0.3, y - 0.1, 24.2], [k.breakX + 0.5, y - 1.6, 23.9], [k.breakX + 0.4, y - 2.8, 23.4], [k.breakX + 0.9, Y0 + 0.05, 22.9], [k.breakX + 1.8, Y0 + 0.04, 22.6]], 0.03, 6, VR.dark);
      }
      lbox(frame(k.breakX + 2.6, Y0, k.z0 + 2.5, 0.2, 0.25), -0.25, 0, -0.25, 0.25, 3.2, 0.25, all('concrete', [0.85, 0.83, 0.8])); // snapped pillar, leaning
    }
    // ---- pump islands + pumps (one knocked over)
    for (const [x0, z0, x1, z1] of c.islands) lbox(I, x0, Y0, z0, x1, Y0 + 0.16, z1, all('concrete', [0.8, 0.78, 0.72], 'b'));
    for (const p of c.pumps) { // v1.149.0: rounded cartoon pumps with a display, stripe, holster + hose (one knocked over)
      const xf = p.broken ? frame(p.x + 0.2, Y0 + 0.16, p.z, 0.3, 1.15) : frame(p.x, Y0 + 0.16, p.z, Math.PI / 2);
      pumpGeo(vemit(xf, () => 1), quality);
    }
    // ---- the saucer: lathe body tilted into the canopy, damaged plates, cockpit dome (glow strips: CrashView)
    { const u = c.ufo, seg = quality === 0 ? 24 : 36;
      const xf = frame(u.x, u.y, u.z, 0, u.roll, u.pitch);
      // profile from the bottom centre round the rim to the top centre: [radius, height]
      const prof: [number, number][] = [[0, -1.0], [1.6, -0.95], [3.6, -0.7], [5.4, -0.3], [u.r, 0], [u.r - 0.15, 0.25], [5.2, 0.55], [3.2, 0.95], [2.2, 1.1]];
      const dome: [number, number][] = [[2.2, 1.1], [2.1, 1.5], [1.6, 2.0], [0.8, 2.3], [0, 2.4]];
      const ring = (p: [number, number][], m: DMat, col: (k: number, j: number) => RGB) => {
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
          for (let j = 0; j < p.length - 1; j++) {
            const [r0, h0] = p[j], [r1, h1] = p[j + 1];
            const A = xf(Math.cos(a) * r0, h0, Math.sin(a) * r0), Bq = xf(Math.cos(b) * r0, h0, Math.sin(b) * r0), Cq = xf(Math.cos(b) * r1, h1, Math.sin(b) * r1), D = xf(Math.cos(a) * r1, h1, Math.sin(a) * r1);
            if (r0 < 0.01) tri(m, A, D, Cq, col(k, j)); else if (r1 < 0.01) tri(m, Bq, A, D, col(k, j)); else quad(m, Bq, A, D, Cq, col(k, j));
          }
        }
      };
      const hurt = (k: number) => (Math.sin(k * 2.3) > 0.55 && Math.cos(k * 0.7) < 0.2);
      ring(prof, 'metal', (k, j) => (hurt(k) && j > 2 && j < 7 ? [0.3, 0.27, 0.33] : j === 4 || j === 5 ? [0.45, 0.25, 0.6] : j % 2 ? [0.95, 0.96, 1.05] : [0.8, 0.82, 0.9]));
      ring(dome, 'glow', (k, j) => (j < 1 ? [0.5, 0.42, 0.62] : [0.28, 0.16, 0.42])); // tinted glass, lit from inside
      // ripped hull plates sticking up
      for (let k = 0; k < 7; k++) { const a = 2.4 + R() * 1.6, r = 3 + R() * 2.4, w = 0.6 + R() * 0.9; lbox(frame(...(() => { const p = xf(Math.cos(a) * r, 0.7, Math.sin(a) * r); return [p[0], p[1], p[2]] as [number, number, number]; })(), a + R(), 0.5 + R() * 0.6, R() * 0.5), -w / 2, 0, -0.03, w / 2, 0.4 + R() * 0.6, 0.03, all('metal', [0.6, 0.6, 0.64], '')); }
    }
    // rubble (concrete lumps + slabs round the crash)
    for (const r of c.rubble) lbox(frame(r.x, Y0 - 0.05, r.z, r.yaw, (R() - 0.5) * 0.5, (R() - 0.5) * 0.4), -r.s * 0.6, 0, -r.s * 0.5, r.s * 0.6, r.s * 0.7, r.s * 0.5, all('concrete', tint(CON, 0.75 + R() * 0.3)));
    // ---- FBI tent: olive walls on three sides, flat roof, open on the south side; table with boxes inside
    { const t = c.tent, x0 = t.x - t.w / 2, x1 = t.x + t.w / 2, z0 = t.z - t.l / 2, z1 = t.z + t.l / 2, T = t.t, H = t.h;
      const OL: RGB = [0.36, 0.4, 0.27], o = (cc: RGB): Face => ({ m: 'vehicle', c: cc }), ins: Face = { m: 'vehicle', c: [0.24, 0.27, 0.18], u: true };
      lbox(I, x0, Y0, z0, x0 + T, H, z1, { s: o(tint(OL, 0.9)), n: null, w: o(tint(OL, 0.92)), e: ins, t: null, b: null });
      lbox(I, x1 - T, Y0, z0, x1, H, z1, { s: o(tint(OL, 0.9)), n: null, w: ins, e: o(tint(OL, 0.92)), t: null, b: null });
      lbox(I, x0, Y0, z1 - T, x1, H, z1, { s: ins, n: o(tint(OL, 0.85)), w: o(tint(OL, 0.92)), e: o(tint(OL, 0.92)), t: null, b: null });
      // flat roof: one slab, a little overhang; dark underside
      const ov = 0.18;
      lbox(I, x0 - ov, H, z0 - ov, x1 + ov, H + 0.1, z1 + ov, { s: o(tint(OL, 0.8)), n: o(tint(OL, 0.8)), w: o(tint(OL, 0.8)), e: o(tint(OL, 0.8)), t: o(tint(OL, 1.05)), b: { m: 'vehicle', c: [0.2, 0.22, 0.15], u: true } });
      // corner poles at the open side + a dark tarp floor
      for (const x of [x0 + 0.02, x1 - 0.06]) lbox(I, x, Y0, z0 - 0.02, x + 0.04, H, z0 + 0.02, all('metal', [0.55, 0.55, 0.5]));
      quad('vehicle', [x0 + T, Y0 + 0.008, z1 - T], [x1 - T, Y0 + 0.008, z1 - T], [x1 - T, Y0 + 0.008, z0], [x0 + T, Y0 + 0.008, z0], [0.2, 0.22, 0.17], false);
      // FBI on the outside of the north wall and both side walls
      quadUV('label', [t.x - 0.75, 0.8, z1 + 0.015], [t.x + 0.75, 0.8, z1 + 0.015], [t.x + 0.75, 1.6, z1 + 0.015], [t.x - 0.75, 1.6, z1 + 0.015], LBL.fbiTent);
      quadUV('label', [x1 + 0.015, 0.8, t.z + 0.75], [x1 + 0.015, 0.8, t.z - 0.75], [x1 + 0.015, 1.6, t.z - 0.75], [x1 + 0.015, 1.6, t.z + 0.75], LBL.fbiTent);
      quadUV('label', [x0 - 0.015, 0.8, t.z - 0.75], [x0 - 0.015, 0.8, t.z + 0.75], [x0 - 0.015, 1.6, t.z + 0.75], [x0 - 0.015, 1.6, t.z - 0.75], LBL.fbiTent);
      // table + boxes (inside = unlit)
      const uf = (m: DMat, cc: RGB) => { const r = all(m, cc); for (const k in r) if (r[k]) r[k] = { ...r[k]!, u: true }; return r; };
      const tb = t.table;
      lbox(I, tb.x - tb.w / 2, 0.72, tb.z - tb.l / 2, tb.x + tb.w / 2, 0.76, tb.z + tb.l / 2, uf('metal', [0.52, 0.52, 0.5]));
      for (const [a2, b2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lx = tb.x + a2 * (tb.w / 2 - 0.06), lz = tb.z + b2 * (tb.l / 2 - 0.06); lbox(I, lx - 0.02, Y0, lz - 0.02, lx + 0.02, 0.72, lz + 0.02, uf('metal', DK)); }
      for (const bx of t.boxes) lbox(frame(bx.x, bx.y || Y0, bx.z, bx.yaw), -bx.s / 2, 0, -bx.s / 2, bx.s / 2, bx.s * (bx.y ? 0.75 : 1), bx.s / 2, uf('wood', [0.7, 0.6, 0.45]));
      // guy ropes from the roof corners
      for (const [a2, b2] of [[x0 - 0.7, z0 - 0.7], [x1 + 0.7, z0 - 0.7], [x0 - 0.7, z1 + 0.7], [x1 + 0.7, z1 + 0.7]]) { const qx = a2 < t.x ? x0 - ov : x1 + ov, qz = b2 < t.z ? z0 - ov : z1 + ov; quad('metal', [a2, 0.02, b2], [a2 + 0.02, 0.02, b2 + 0.02], [qx + 0.02, H, qz + 0.02], [qx, H, qz], [0.7, 0.68, 0.6]); }
    }
    // ---- tables with monitors + laptop
    for (const t of c.tables) {
      const xf = frame(t.x, Y0, t.z, t.yaw);
      lbox(xf, -0.95, 0.74, -0.45, 0.95, 0.79, 0.45, all('metal', [0.5, 0.5, 0.5]));
      for (const [x, z] of [[-0.9, -0.4], [0.86, -0.4], [-0.9, 0.36], [0.86, 0.36]]) lbox(xf, x, 0, z, x + 0.04, 0.74, z + 0.04, all('metal', DK));
      for (const x of [-0.55, 0.05, 0.6]) {
        lbox(xf, x - 0.28, 0.82, 0.05, x + 0.28, 1.2, 0.1, all('vehicle', DK)); lbox(xf, x - 0.03, 0.79, 0.08, x + 0.03, 0.84, 0.12, all('metal', DK));
        quadUV('label', xf(x + 0.25, 0.85, 0.045), xf(x - 0.25, 0.85, 0.045), xf(x - 0.25, 1.17, 0.045), xf(x + 0.25, 1.17, 0.045), LBL.screen);
      }
    }
    // ---- flood lights on tripods (lamp faces glow; CrashView adds the halo)
    for (const f of c.floods) {
      const xf = frame(f.x, Y0, f.z, f.yaw);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2, p = xf(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), q = xf(0, 1.3, 0); quad('metal', p, [p[0] + 0.03, p[1], p[2]], [q[0] + 0.03, q[1], q[2]], q, DK); quad('metal', [p[0] + 0.03, p[1], p[2]], p, q, [q[0] + 0.03, q[1], q[2]], DK); }
      lbox(xf, -0.025, 1.2, -0.025, 0.025, 2.5, 0.025, all('metal', DK));
      lbox(xf, -0.42, 2.4, -0.06, 0.42, 2.75, 0.12, all('metal', [0.22, 0.22, 0.22]));
      for (const x of [-0.21, 0.21]) quad('glow', xf(x + 0.17, 2.43, -0.075), xf(x - 0.17, 2.43, -0.075), xf(x - 0.17, 2.72, -0.075), xf(x + 0.17, 2.72, -0.075), [1, 0.97, 0.85], false);
    }
    // ---- generator, crates
    for (const g of c.generators) { const xf = frame(g.x, Y0, g.z, g.yaw); lbox(xf, -0.55, 0.05, -0.38, 0.55, 0.72, 0.38, all('vehicle', [0.9, 0.42, 0.08])); lbox(xf, -0.58, 0, -0.42, 0.58, 0.78, 0.42, { s: null, n: null, w: null, e: null, t: { m: 'metal', c: DK }, b: null }); panel(xf, 'z', -0.38, -1, -0.35, 0.1, 0.25, 0.55, 'metal', DK); }
    for (const k of c.crates) lbox(frame(k.x, k.x < 50 ? 0 : Y0, k.z, k.yaw), -k.s / 2, 0, -k.s / 2, k.s / 2, k.s, k.s / 2, all('wood', [0.95, 0.85, 0.7]));
    for (const p of c.props) propGeo(p);
    fbiGeo(c);
    // ---- cordon: posts + FBI tape (both sides)
    for (const [x0, z0, x1, z1] of c.tape) {
      for (const [x, z] of [[x0, z0], [x1, z1]]) lbox(I, x - 0.04, 0, z - 0.04, x + 0.04, 1.12, z + 0.04, all('metal', [0.75, 0.72, 0.4]));
      const L = Math.hypot(x1 - x0, z1 - z0), rep = L / 2.4, sag = 0.08;
      const n = 4;
      for (let j = 0; j < n; j++) {
        const t0 = j / n, t1 = (j + 1) / n, y0 = 0.96 - Math.sin(Math.PI * t0) * sag, y1 = 0.96 - Math.sin(Math.PI * t1) * sag;
        const A: V3 = [x0 + (x1 - x0) * t0, y0, z0 + (z1 - z0) * t0], Bq: V3 = [x0 + (x1 - x0) * t1, y1, z0 + (z1 - z0) * t1];
        const h = 0.075, uv: [number, number, number, number] = [rep * t0, 0, rep * t1, 1];
        quadUV('tape', A, Bq, [Bq[0], Bq[1] + h, Bq[2]], [A[0], A[1] + h, A[2]], uv);
        quadUV('tape', Bq, A, [A[0], A[1] + h, A[2]], [Bq[0], Bq[1] + h, Bq[2]], [rep * t1, 0, rep * t0, 1]);
      }
    }
  }

  /** v1.149.0: the FBI investigation camp round the saucer (sim/fbiCamp). */
  function fbiGeo(c: CrashSite) {
    const C = c.camp, Y0 = PAD_H, one = () => 1;
    lightTowerGeo(vemit(frame(C.tower.x, Y0, C.tower.z, C.tower.yaw), one), quality);
    podGeo(vemit(frame(C.pod.x, Y0, C.pod.z, C.pod.yaw), one), quality);
    cylV(C.pod.x, C.pod.z, Y0 + 0.62, Y0 + 1.72, 0.44, 0.44, quality === 0 ? 10 : 16, 'glow', [0.72, 0.42, 1.15]); // glowing sample tube
    for (const k of C.cases) caseGeo(vemit(frame(k.x, Y0 + k.y, k.z, k.yaw), one), k.w, k.l, k.h, k.olive);
    for (const b of C.barriers) barrierGeo(vemit(frame(b.x, Y0, b.z, b.yaw), one), b.len);
    for (const d of C.dishes) dishGeo(vemit(frame(d.x, Y0, d.z, d.yaw + Math.PI), one), quality);
    iceChestGeo(vemit(frame(C.ice.x, Y0, C.ice.z, C.ice.yaw), one));
    propaneGeo(vemit(frame(C.propane.x, Y0, C.propane.z, C.propane.yaw), one), quality);
    for (const b of C.boards) { const E = vemit(frame(b.x, Y0, b.z, b.yaw), one);
      for (const x of [-0.35, 0.35]) softBar(E, 'z', x - 0.03, 0, -0.03, x + 0.03, 1.15, 0.03, 0.01, 1, VR.dark);
      softBar(E, 'x', -0.42, 1.0, -0.025, 0.42, 1.65, 0.025, 0.02, 1, VR.paint(5)); rectZ(E, -0.3, 1.04, 0.3, 1.61, 0.03, 1, VR.biohazard); rectZ(E, -0.3, 1.04, 0.3, 1.61, -0.03, -1, VR.biohazard); }
    // alien fragments: faceted purple crystals leaning out of the concrete, a torn hull plate beside the big ones
    const crystal = (f: { x: number; z: number; h: number; r: number; yaw: number; lean: number }, big: boolean) => {
      const xf = frame(f.x, Y0 - 0.12, f.z, f.yaw, f.lean, f.lean * 0.4), n = 6, R0 = f.r, Rm = f.r * 0.82, ym = f.h * 0.72;
      const P = (r: number, k: number, y: number): V3 => xf(Math.cos((k / n) * Math.PI * 2) * r, y, Math.sin((k / n) * Math.PI * 2) * r * 0.8);
      for (let k = 0; k < n; k++) { const c1: RGB = k % 2 ? [0.78, 0.36, 1.2] : [0.58, 0.24, 1.0], c2: RGB = k % 2 ? [1.05, 0.62, 1.35] : [0.85, 0.48, 1.25];
        quad('glow', P(R0, k + 1, 0), P(R0, k, 0), P(Rm, k, ym), P(Rm, k + 1, ym), c1);
        tri('glow', P(Rm, k + 1, ym), P(Rm, k, ym), xf(0, f.h, 0), c2); }
      if (big) lbox(frame(f.x + Math.cos(f.yaw) * (f.r + 0.4), Y0, f.z - Math.sin(f.yaw) * (f.r + 0.4), f.yaw + 0.8, 0.5, -0.3), -0.45, 0, -0.04, 0.45, 0.9, 0.04, all('metal', [0.72, 0.72, 0.8], ''));
    };
    for (const f of C.frags) crystal(f, true);
    for (const f of C.shards) crystal(f, false);
    // numbered evidence markers (little yellow tents), cables, purple goo
    for (const m of C.markers) { const xf = frame(m.x, Y0, m.z, m.n * 0.9), Yc: RGB = [1.15, 0.92, 0.2];
      quad('vehicle', xf(-0.09, 0, -0.06), xf(0.09, 0, -0.06), xf(0.09, 0.2, 0), xf(-0.09, 0.2, 0), Yc); quad('vehicle', xf(0.09, 0, 0.06), xf(-0.09, 0, 0.06), xf(-0.09, 0.2, 0), xf(0.09, 0.2, 0), Yc);
      tri('vehicle', xf(-0.09, 0, 0.06), xf(-0.09, 0, -0.06), xf(-0.09, 0.2, 0), [0.8, 0.65, 0.15]); tri('vehicle', xf(0.09, 0, -0.06), xf(0.09, 0, 0.06), xf(0.09, 0.2, 0), [0.8, 0.65, 0.15]); }
    C.cables.forEach((pts, ci) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      flatR('paint', (ax + bx) / 2, (az + bz) / 2, 0.035, L / 2 + 0.02, Math.atan2(bx - ax, bz - az), Y0 + 0.012 + ci * 0.001, [0.3, 0.3, 0.32]); } });
    C.goo.forEach(([x, z, rx, rz, yaw], gi) => { const n = 12, P = (k: number): V3 => { const a = -(k / n) * Math.PI * 2, w = 0.75 + 0.3 * Math.abs(Math.sin(k * 1.9 + gi)); const [wx, wz] = toWorld(x, z, yaw, Math.cos(a) * rx * w, Math.sin(a) * rz * w); return [wx, Y0 + 0.011 + gi * 0.001, wz]; };
      for (let k = 0; k < n; k++) tri('glow', [x, Y0 + 0.011 + gi * 0.001, z], P(k), P(k + 1), [0.5, 0.22, 0.85]); });
  }
  /** v1.149.0: the scrap yard round the repair garage (sim/scrapyard); pallets, crates + racks: the toon kit (DepotView). */
  function scrapGeo(g: Garage) {
    const S = g.scrap, Y0 = 0.025, one = () => 1;
    S.stacks.forEach((st, si) => { for (let l = 0; l < st.n; l++) {
      const jy = st.yaw + ((si * 7 + l * 3) % 5 - 2) * 0.05, xf = frame(st.x + (l % 2 ? 0.08 : -0.06), Y0 + l * STACK_H - STACK_LO, st.z + (l % 2 ? -0.06 : 0.05), jy);
      carGeo(through(vemit(xf, (ly) => 0.88 + 0.1 * Math.min(1, ly / 0.9)), (p) => [p[0] * 1.02, crush(p[1]), p[2]]), { pal: st.pals[l], stripe: false, smashed: true, flat: -1, q: quality, noWheels: true }); } });
    for (const c of S.chassis) chassisGeo(vemit(frame(c.x, Y0, c.z, c.yaw), one), quality);
    for (const p of S.piles) pileGeo(vemit(frame(p.x, Y0, p.z, p.seed), one), p.seed, p.r, p.h, quality);
    for (const r of S.rims) rimStack(vemit(frame(r.x, Y0, r.z, 0), one), r.n, quality);
    for (const e of S.engines) engineGeo(vemit(frame(e.x, Y0 + 0.15, e.z, e.yaw), one), e.pal, quality);
    for (const k of S.skips) skipGeo(vemit(frame(k.x, Y0, k.z, k.yaw), one), k.pal, quality);
    hoistGeo(vemit(frame(S.hoist.x, Y0, S.hoist.z, S.hoist.yaw), one));
    tyreChangerGeo(vemit(frame(S.changer.x, Y0, S.changer.z, S.changer.yaw), one), quality);
    for (const c of S.chests) toolChestGeo(vemit(frame(c.x, Y0, c.z, c.yaw), one), c.pal, c.h);
    for (const p of S.parts) partGeo(vemit(frame(p.x, Y0, p.z, p.yaw), one), p.kind, p.pal);
    { const E = vemit(frame(0, 0, 0, 0), one), [x0, z0, x1, z1] = S.bench.r, h = S.bench.h; // outdoor workbench with a vice
      softBar(E, 'x', x0, h - 0.06, z0, x1, h, z1, 0.02, 1, VR.bed); for (const x of [x0 + 0.08, x1 - 0.14]) softBar(E, 'z', x, 0, z0 + 0.06, x + 0.06, h - 0.06, z1 - 0.06, 0.01, 1, VR.dark);
      softBar(E, 'z', x0 + 0.3, h, z0 + 0.12, x0 + 0.5, h + 0.16, z0 + 0.32, 0.02, 1, VR.paint(0)); }
    { const E = vemit(frame(0, 0, 0, 0), one), [x0, z0, x1, z1] = S.store.r, h = S.store.h; // blue site storage box
      softBar(E, 'x', x0, Y0, z0, x1, h, z1, 0.06, 2, VR.paint(0)); for (let x = x0 + 0.3; x < x1 - 0.2; x += 0.35) softBar(E, 'x', x, 0.2, z0 - 0.02, x + 0.08, h - 0.2, z0 + 0.02, 0.01, 1, VR.paint(0));
      rectZ(E, x0 + 0.5, 1.2, x0 + 1.4, 1.65, z0 - 0.03, -1, VR.sticker); }
    for (const [x0, z0, x1, z1] of S.lines) flat('paint', x0, z0, x1, z1, Y0 + 0.008, [1.9, 1.55, 0.3]);
    S.stains.forEach(([x, z, rx, rz, yaw], i) => { const n = 12, y = Y0 + 0.006 + i * 0.0007, P = (k: number): V3 => { const a = -(k / n) * Math.PI * 2, w = 0.7 + 0.35 * Math.abs(Math.sin(k * 2.1 + i)); const [wx, wz] = toWorld(x, z, yaw, Math.cos(a) * rx * w, Math.sin(a) * rz * w); return [wx, y, wz]; };
      for (let k = 0; k < n; k++) tri('paint', [x, y, z], P(k), P(k + 1), [0.6, 0.56, 0.55]); });
    for (const [x, z, yaw] of S.tools) { const E = vemit(frame(x, Y0, z, yaw), one); softBar(E, 'z', -0.025, 0, -0.18, 0.025, 0.025, 0.18, 0.01, 1, VR.bumper); softBar(E, 'x', -0.06, 0, 0.16, 0.06, 0.03, 0.22, 0.01, 1, VR.bumper); }
    for (const h of S.hoses) tubePath(vemit(frame(0, 0, 0, 0), one), h.map(([x, z]) => [x, Y0 + 0.03, z]), 0.03, 6, VR.dark);
    for (const sg of S.signs) { const E = vemit(frame(sg.x, 0, sg.z, sg.yaw), one), w = sg.kind === 'scrap' ? 1.25 : 0.32, reg = sg.kind === 'scrap' ? VR.scrap : sg.kind === 'warn' ? VR.warn : VR.sticker;
      rectZ(E, -w, sg.kind === 'scrap' ? 1.2 : 1.1, w, sg.kind === 'scrap' ? 1.85 : (sg.kind === 'warn' ? 1.6 : 1.42), 0, 1, reg); }
  }
  if (crash) crashGeo(crash);
  if (garage) garageGeo(garage, { quad, tri, quadUV, quadV, flat, flatR, lbox, lprism, all, frame, panel, wheel, cylV, vehicleGeo, propGeo, R, quality, vemit });
  if (garage?.scrap) scrapGeo(garage);
  if (military) militaryGeo(military, { quad, tri, quadUV, quadV, flat, flatR, lbox, lprism, all, frame, panel, wheel, cylV, vehicleGeo, propGeo, R, quality, vemit });

  let tris = 0, verts = 0;
  for (const b of bufs.values()) { tris += b.i.length / 3; verts += b.verts; }
  return { bufs, stats: { triangles: tris, vertices: verts } };
}
