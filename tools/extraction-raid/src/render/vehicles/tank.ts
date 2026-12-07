// Cartoon main battle tank (v1.148.0, Dainis: "the tank you made — more details, prettier — and put copies where the
// grey jeeps were"). Pure geometry on the shared vehicle atlas (one draw call with every other vehicle): rounded
// lofted hull + cast turret, painted army camo, chunky tracks with link texture, olive road wheels, skirts in
// panels, fenders with tool boxes + jerry cans, engine grille, exhausts, headlights (off), tow hooks, periscopes,
// commander's cupola with a machine gun, smoke launchers, antennas, a stowage basket and a white star on each side.
// Same size + collision as before (sim/military TANK: 3.3 × 6.8 m hull, turret r 1.15 at z −0.3, gun 3.6 m).
import { TANK } from '../../sim/military';
import { VR, at, type UVR } from './regions';
import { type VEmit, type V3, type UV, type Sec, loftZ, softBar, disc, outN } from './geo';

/** Emitter that maps local points through f first (affine: refs go through it too). */
export const through = (E: VEmit, f: (p: V3) => V3): VEmit => (P, uv, ref, k) => E(P.map(f), uv, f(ref), k);
export const shift = (dx: number, dy: number, dz: number) => (p: V3): V3 => [p[0] + dx, p[1] + dy, p[2] + dz];
/** Turn around the y axis at (cx, cz) by a (local +z = forward stays the frame's convention). */
export const turnY = (a: number, cx = 0, cz = 0) => { const c = Math.cos(a), s = Math.sin(a); return (p: V3): V3 => { const x = p[0] - cx, z = p[2] - cz; return [cx + x * c + z * s, p[1], cz - x * s + z * c]; }; };

/** Flat quad facing up at height y (region stretched). */
export function topRect(E: VEmit, x0: number, z0: number, x1: number, z1: number, y: number, reg: UVR, k = 1) {
  E([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)], [(x0 + x1) / 2, y - 1, (z0 + z1) / 2], k);
}
/** Flat quad on an x plane facing out (sx = ±1): z0..z1 × y0..y1. */
export function sideRect(E: VEmit, sx: number, x: number, z0: number, z1: number, y0: number, y1: number, reg: UVR, k = 1) {
  const u = (z: number) => (sx > 0 ? (z - z0) / (z1 - z0) : (z1 - z) / (z1 - z0));
  E([[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], [at(reg, u(z0), 0), at(reg, u(z1), 0), at(reg, u(z1), 1), at(reg, u(z0), 1)], [x - sx, (y0 + y1) / 2, (z0 + z1) / 2], k);
}
/** Upright cylinder (side + top cap), region stretched round. */
export function vcyl(E: VEmit, x: number, z: number, y0: number, y1: number, r: number, seg: number, side: UVR, top: UVR, k = 1) {
  const c: V3 = [x, (y0 + y1) / 2, z];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    E([[x + Math.cos(a) * r, y0, z + Math.sin(a) * r], [x + Math.cos(b) * r, y0, z + Math.sin(b) * r], [x + Math.cos(b) * r, y1, z + Math.sin(b) * r], [x + Math.cos(a) * r, y1, z + Math.sin(a) * r]],
      [at(side, i / seg, 0), at(side, (i + 1) / seg, 0), at(side, (i + 1) / seg, 1), at(side, i / seg, 1)], c, k);
  }
  disc(E, [x, y1, z], r, [0, 1, 0], top, seg);
}
/** Round tube along z: circle sections (radius per station), both ends capped. */
export function tubeZ(E: VEmit, cx: number, cy: number, st: [number, number][], seg: number, reg: UVR, cap: UVR, k = 1) {
  for (let i = 0; i < st.length - 1; i++) {
    const [z0, r0] = st[i], [z1, r1] = st[i + 1];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2, b = ((j + 1) / seg) * Math.PI * 2;
      const P = (z: number, r: number, t: number): V3 => [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z];
      E([P(z0, r0, a), P(z0, r0, b), P(z1, r1, b), P(z1, r1, a)], [at(reg, j / seg, 0), at(reg, (j + 1) / seg, 0), at(reg, (j + 1) / seg, 1), at(reg, j / seg, 1)], [cx, cy, (z0 + z1) / 2], k);
    }
  }
  disc(E, [cx, cy, st[0][0]], st[0][1], [0, 0, -1], cap, seg);
  disc(E, [cx, cy, st[st.length - 1][0]], st[st.length - 1][1], [0, 0, 1], cap, seg);
}
/** Planar camo mapping (region stretched over the tank: u along z, v across / up). */
const camoUV = (P: V3[], n: V3): UV[] => P.map((p) => {
  const u = (p[2] + 3.7) / 7.4, ax = Math.abs(n[0]), ay = Math.abs(n[1]);
  const v = ay > ax ? (p[0] + 1.9) / 3.8 : (p[1] + 0.2) / 3.0;
  return at(VR.camo, Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v)));
});

/** Road wheel facing out on side sx: rubber band + olive dish + dark hub. */
export function roadWheel(E: VEmit, sx: number, xOut: number, y: number, z: number, r: number, w: number, seg: number) {
  const x0 = sx * (xOut - w), x1 = sx * xOut, c: V3 = [sx * (xOut - w / 2), y, z];
  for (let j = 0; j < seg; j++) {
    const a = (j / seg) * Math.PI * 2, b = ((j + 1) / seg) * Math.PI * 2, P = (x: number, t: number): V3 => [x, y + Math.cos(t) * r, z + Math.sin(t) * r];
    E([P(x0, a), P(x0, b), P(x1, b), P(x1, a)], [at(VR.dark, 0.2, 0.2), at(VR.dark, 0.8, 0.2), at(VR.dark, 0.8, 0.8), at(VR.dark, 0.2, 0.8)], c);
  }
  disc(E, [x1, y, z], r * 0.86, [sx, 0, 0], VR.olive, seg);
  disc(E, [x1 + sx * 0.02, y, z], r * 0.32, [sx, 0, 0], VR.dark, Math.max(6, seg - 4));
  disc(E, [x0, y, z], r, [-sx, 0, 0], VR.dark, seg);
}

export interface TankOpts { gun: number; q: 0 | 1 | 2 }

/** Tank in its own frame (x right, y up, z = nose). */
export function tankGeo(E: VEmit, o: TankOpts) {
  const T = TANK, hw = T.hw, hl = T.hl, W = 1.18, lo = o.q === 0, seg = lo ? 8 : 12, n = lo ? 2 : 3;
  // ---------------------------------------------------------------- tracks: rounded belt with link plates, wheels on the outside
  const tw = 0.33, tx = hw - 0.02 - tw;
  const tz: Sec[] = [{ z: -hl, w: tw, yb: 0.36, yt: 0.82, rt: 0.12, rb: 0.12 }, { z: -hl + 0.22, w: tw, yb: 0.12, yt: 0.9, rt: 0.12, rb: 0.12 }];
  for (let z = -hl + 0.6; z < hl - 0.6; z += 0.5) tz.push({ z, w: tw, yb: 0.03, yt: 0.92, rt: 0.12, rb: 0.1 });
  tz.push({ z: hl - 0.6, w: tw, yb: 0.03, yt: 0.92, rt: 0.12, rb: 0.1 }, { z: hl - 0.25, w: tw, yb: 0.22, yt: 0.95, rt: 0.12, rb: 0.12 }, { z: hl, w: tw, yb: 0.5, yt: 0.9, rt: 0.1, rb: 0.1 });
  for (const sx of [-1, 1]) {
    loftZ(through(E, shift(sx * tx, 0, 0)), tz, n, (P, nrm) => {
      if (Math.abs(nrm[0]) > 0.75) return P.map(() => at(VR.dark, 0.5, 0.5));
      const za = Math.min(...P.map((p) => p[2])), zb = Math.max(...P.map((p) => p[2])), L = Math.max(0.01, zb - za);
      return P.map((p) => at(VR.links, ((p[2] - za) / L) * (L / 0.9), Math.min(1, Math.max(0, (p[0] + tw) / (2 * tw)))));
    }, { back: () => at(VR.dark, 0.5, 0.5), front: () => at(VR.dark, 0.5, 0.5) });
    // 6 road wheels, front sprocket, rear idler (outer faces just proud of the track side)
    const xo = hw + 0.02;
    for (let k = 0; k < 6; k++) roadWheel(E, sx, xo, 0.36, -hl + 0.95 + k * ((2 * hl - 1.9) / 5), 0.33, 0.16, seg);
    roadWheel(E, sx, xo, 0.62, hl - 0.38, 0.27, 0.14, seg);
    roadWheel(E, sx, xo, 0.55, -hl + 0.36, 0.26, 0.14, seg);
    // fender over the track + side skirt in 4 panels (gaps between them)
    softBar(E, 'z', sx > 0 ? hw - 0.7 : -hw - 0.05, 0.92, -hl + 0.08, sx > 0 ? hw + 0.05 : -hw + 0.7, 1.0, hl - 0.08, 0.03, 1, VR.olive);
    const p0 = -hl + 0.45, p1 = hl - 0.75, pw = (p1 - p0) / 4;
    for (let k = 0; k < 4; k++) softBar(E, 'z', sx > 0 ? hw + 0.03 : -hw - 0.09, 0.64, p0 + k * pw + 0.03, sx > 0 ? hw + 0.09 : -hw - 0.03, 0.92, p0 + (k + 1) * pw - 0.03, 0.025, 1, VR.camo);
    // tool box + two jerry cans on the fender, a white star on the hull side
    softBar(E, 'z', sx > 0 ? W + 0.06 : -hw + 0.06, 1.0, 0.1, sx > 0 ? hw - 0.06 : -W - 0.06, 1.32, 1.3, 0.05, 1, VR.olive);
    for (const zc of [-hl + 0.45, -hl + 0.85]) softBar(E, 'z', sx > 0 ? W + 0.1 : -hw + 0.12, 1.0, zc - 0.17, sx > 0 ? hw - 0.12 : -W - 0.1, 1.46, zc + 0.17, 0.04, 1, VR.olive);
    sideRect(E, sx, sx * (W + 0.012), -0.95, -0.4, 1.0, 1.42, VR.star);
    // headlight (off) in a small box on the front corner + a guard
    softBar(E, 'z', sx > 0 ? W + 0.12 : -hw + 0.12, 1.0, hl - 0.34, sx > 0 ? hw - 0.12 : -W - 0.12, 1.24, hl - 0.12, 0.04, 1, VR.olive);
    disc(E, [sx * (W + 0.235), 1.12, hl - 0.11], 0.09, [0, 0, 1], VR.head, seg);
    // tow hook + exhaust
    softBar(E, 'z', sx * 0.75 - 0.08, 0.5, hl - 0.34, sx * 0.75 + 0.08, 0.68, hl - 0.16, 0.03, 1, VR.dark);
    softBar(E, 'z', sx * 0.9 - 0.14, 1.02, -hl - 0.1, sx * 0.9 + 0.14, 1.24, -hl + 0.12, 0.05, 1, VR.dark);
  }
  // ---------------------------------------------------------------- hull: belly between the tracks + rounded upper hull
  softBar(E, 'z', -(hw - 0.67), 0.3, -hl + 0.3, hw - 0.67, 0.97, hl - 0.28, 0.08, 1, VR.olive);
  const hull: Sec[] = [
    { z: -hl + 0.04, w: W - 0.08, yb: 0.92, yt: 1.38, rt: 0.12, rb: 0.04 }, { z: -hl + 0.3, w: W, yb: 0.92, yt: T.hull, rt: 0.14, rb: 0.04 },
    { z: hl - 1.3, w: W, yb: 0.92, yt: T.hull, rt: 0.14, rb: 0.04 }, { z: hl - 0.1, w: W - 0.06, yb: 0.92, yt: 1.08, rt: 0.08, rb: 0.04 }];
  loftZ(E, hull, n, (P, nrm) => camoUV(P, nrm), { back: (p) => camoUV([p], [0, 0, -1])[0], front: (p) => camoUV([p], [0, 0, 1])[0] });
  topRect(E, -0.62, -hl + 0.5, 0.62, -hl + 1.6, T.hull + 0.006, VR.grille, 0.9); // engine deck grille
  for (const x of [-0.55, -0.25]) softBar(E, 'z', x - 0.1, T.hull, hl - 1.5, x + 0.1, T.hull + 0.12, hl - 1.32, 0.02, 1, VR.dark); // driver's periscopes
  // ---------------------------------------------------------------- turret (turned by gun): rounded cast shell, mantlet, gun
  const tzc = T.turret.z, y0 = T.turret.y0 - 0.02, R = turnY(o.gun, 0, tzc), Et = through(E, (p) => R([p[0], p[1], p[2] + tzc]));
  const tur: Sec[] = [
    { z: -1.3, w: 0.72, yb: y0, yt: 2.12, rt: 0.28, rb: 0.08 }, { z: -1.0, w: 0.98, yb: y0, yt: 2.3, rt: 0.36, rb: 0.08 },
    { z: 0.15, w: 1.12, yb: y0, yt: T.turret.y1, rt: 0.42, rb: 0.08 }, { z: 0.72, w: 1.0, yb: y0, yt: 2.28, rt: 0.42, rb: 0.08 }, { z: 1.0, w: 0.74, yb: y0, yt: 2.1, rt: 0.3, rb: 0.08 }];
  loftZ(Et, tur, lo ? 3 : 4, (P, nrm) => camoUV(P.map((p) => [p[0] * 1.4, p[1], p[2] * 1.6] as V3), nrm), { back: (p) => camoUV([p], [0, 0, -1])[0], front: (p) => camoUV([p], [0, 0, 1])[0] });
  softBar(Et, 'z', -0.42, 1.68, 0.92, 0.42, 2.12, 1.32, 0.12, n, VR.olive); // mantlet
  const gy = 1.9, g1 = T.turret.r + T.gunLen;
  tubeZ(Et, 0, gy, [[1.3, 0.13], [2.0, 0.1], [2.95, 0.1], [3.0, 0.15], [3.55, 0.15], [3.6, 0.1], [g1 - 0.42, 0.1], [g1 - 0.38, 0.165], [g1, 0.165]], seg, VR.olive, VR.olive);
  disc(Et, [0, gy, g1 + 0.004], 0.07, [0, 0, 1], VR.dark, seg); // bore
  // commander's cupola + open hatch lid, machine gun, antennas, smoke launchers, stowage basket, loader's hatch
  vcyl(Et, 0.42, -0.45, 2.24, 2.5, 0.3, seg, VR.olive, VR.olive);
  vcyl(Et, 0.42, -0.45, 2.5, 2.52, 0.2, seg, VR.dark, VR.dark);
  softBar(Et, 'x', 0.18, 2.52, -0.82, 0.68, 2.58, -0.68, 0.02, 1, VR.olive); // lid (open, lying back)
  softBar(Et, 'z', 0.38, 2.58, -0.4, 0.46, 2.66, 0.55, 0.02, 1, VR.dark); // machine gun
  softBar(Et, 'z', 0.36, 2.52, -0.45, 0.48, 2.6, -0.2, 0.02, 1, VR.dark);
  vcyl(Et, -0.42, -0.55, 2.28, 2.36, 0.24, seg, VR.olive, VR.olive); // loader's hatch
  for (const [x, z] of [[-0.62, -1.05], [-0.4, -1.2]] as [number, number][]) softBar(Et, 'x', x - 0.018, 2.15, z - 0.018, x + 0.018, 4.0, z + 0.018, 0.005, 1, VR.dark);
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const y = 1.86 + k * 0.12; softBar(Et, 'z', sx > 0 ? 0.98 : -1.1, y, 0.42, sx > 0 ? 1.1 : -0.98, y + 0.1, 0.72, 0.03, 1, VR.dark);
  }
  softBar(Et, 'z', -0.82, 1.72, -1.72, 0.82, 2.08, -1.28, 0.03, 1, VR.bed); // stowage basket on the bustle
  void outN;
}
