// Crashed twin-rotor army helicopter (v1.148.0): pure geometry on the shared vehicle atlas (one draw call with
// every other vehicle). Light-grey rounded fuselage in two halves (shapes from sim/heliCrash, so the collision is
// the same body), coral rescue bands, cockpit glass, portholes, an open side door, torn skin round both broken
// ends (dark ribbed inside), fuel sponsons, the tall rear pylon with two engines, broken rotor masts, a lowered
// hazard-striped ramp, landing gear sticking out, rotor blades + hubs in the grass and loose skin panels.
import { FRONT, REAR, secAt, type HLoft, type HSec, type Blade, type Hub } from '../../sim/heliCrash';
import { VR, at } from './regions';
import { type VEmit, type V3, type UV, loftZ, softBar, disc } from './geo';
import { through, shift, turnY, sideRect, vcyl, roadWheel } from './tank';

/** Sections of a loft with extra stations inserted (same shape — lets bands / windows line up with quads). */
function refine(L: HLoft, extra: number[]): HSec[] {
  const zs = [...new Set([...L.secs.map((s) => s.z), ...extra.filter((z) => z > L.secs[0].z && z < L.secs[L.secs.length - 1].z)])].sort((a, b) => a - b);
  return zs.map((z) => secAt(L, z)!);
}
const toLoft = (s: HSec[]) => s.map((q) => ({ z: q.z, w: q.w, yb: q.yb, yt: q.yt, rt: q.rt, rb: q.rb }));
/** Two-sided thin triangle (torn skin): seen from both sides. */
function sheet(E: VEmit, P: V3[], uv: UV[], ref: V3) {
  E(P, uv, ref);
  const c: V3 = [0, 0, 0]; for (const p of P) { c[0] += p[0] / P.length; c[1] += p[1] / P.length; c[2] += p[2] / P.length; }
  E(P, uv, [2 * c[0] - ref[0], 2 * c[1] - ref[1], 2 * c[2] - ref[2]], 0.7);
}
/** Ring of points round a section (same order as the loft's rounded rectangle, coarse). */
function ringPts(s: HSec, n: number): [number, number][] {
  const out: [number, number][] = [];
  const C: [number, number, number, number][] = [[s.w - s.rb, s.yb + s.rb, s.rb, -Math.PI / 2], [s.w - s.rt, s.yt - s.rt, s.rt, 0], [-s.w + s.rt, s.yt - s.rt, s.rt, Math.PI / 2], [-s.w + s.rb, s.yb + s.rb, s.rb, Math.PI]];
  for (const [cx, cy, r, a0] of C) for (let k = 0; k <= n; k++) { const a = a0 + (k / n) * Math.PI / 2; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
/** Jagged torn skin round a broken end at z (dir = which way it sticks out), dark ribbed inside cap. */
function brokenEnd(E: VEmit, s: HSec, dir: 1 | -1, seed: number, q: number) {
  const R = ringPts(s, q ? 3 : 2), mid: V3 = [0, (s.yb + s.yt) / 2, s.z];
  let h = seed;
  const rnd = () => { h = (h * 16807) % 2147483647; return h / 2147483647; };
  // inside cap, pulled 0.25 m in (so the torn lip shows a rim)
  const zi = s.z - dir * 0.25, kin = 0.94;
  E(R.map(([x, y]) => [x * kin, mid[1] + (y - mid[1]) * kin, zi] as V3), R.map(([x, y]) => at(VR.inside, (x + s.w) / (2 * s.w), (y - s.yb) / (s.yt - s.yb))), [0, mid[1], zi - dir]);
  for (let k = 0; k < R.length; k++) {
    const a = R[k], b = R[(k + 1) % R.length];
    // inner wall between the lip and the cap (dark)
    const A: V3 = [a[0], a[1], s.z], Bp: V3 = [b[0], b[1], s.z], Ai: V3 = [a[0] * kin, mid[1] + (a[1] - mid[1]) * kin, zi], Bi: V3 = [b[0] * kin, mid[1] + (b[1] - mid[1]) * kin, zi];
    E([A, Bp, Bi, Ai], [at(VR.inside, 0, 0), at(VR.inside, 1, 0), at(VR.inside, 1, 1), at(VR.inside, 0, 1)], [(a[0] + b[0]) * 1.5, mid[1] + ((a[1] + b[1]) / 2 - mid[1]) * 3, (s.z + zi) / 2]); // faces the axis
    // tooth of torn skin, bent a little outwards
    const t = 0.15 + rnd() * 0.55, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, bend = 0.06 + rnd() * 0.12;
    const tip: V3 = [mx + (mx) * bend * 0.4, my + (my - mid[1]) * bend * 0.3, s.z + dir * t];
    sheet(E, [A, Bp, tip], [at(VR.heli, 0.1, 0.1), at(VR.heli, 0.3, 0.1), at(VR.heli, 0.2, 0.5)], [0, mid[1], s.z]);
  }
}

/** Skin UV: u along the body (8 panel columns per ~8 m), v round the section. */
const skin = (z0: number) => (P: V3[], _n: V3, bottom: boolean, t: number[]): UV[] => P.map((p, i) => at(VR.heli, Math.min(1, Math.max(0, (p[2] - z0) / 9)), bottom && i > 0 ? 1 : t[i]));

export interface HeliOpts { q: 0 | 1 | 2; seed: number }

/** Cockpit half in its own frame (local +z = nose, z = −4 the break). */
export function heliFrontGeo(E: VEmit, o: HeliOpts) {
  const n = o.q === 0 ? 2 : 3, body = FRONT[0], band = [0.4, 1.0], win = 3.3;
  const S = refine(body, [...band, win]);
  loftZ(E, toLoft(S), n, (P, nrm, bottom, t) => {
    const z = (P[0][2] + P[2][2]) / 2;
    if (z > band[0] && z < band[1]) return P.map((_, i) => at(VR.band, i === 1 || i === 2 ? 1 : 0, bottom && i > 0 ? 1 : t[i]));
    if (z > win && nrm[1] > -0.25 && Math.min(...P.map((p) => p[1])) > 1.55) return P.map((p) => at(VR.heliWin, Math.min(1, Math.max(0, (p[0] + 1.7) / 3.4)), Math.min(1, Math.max(0, (p[2] - win) / 1.5))));
    return skin(-4)(P, nrm, bottom, t);
  }, { front: () => at(VR.heli, 0.95, 0.5) });
  brokenEnd(E, S[0], -1, 7 + o.seed, o.q);
  loftZ(E, toLoft(FRONT[1].secs), n, skin(0), { back: () => at(VR.heli, 0.5, 0.5), front: () => at(VR.heli, 0.5, 0.5) }); // front pylon
  for (const sp of FRONT.slice(2)) loftZ(through(E, shift(sp.dx, 0, 0)), toLoft(sp.secs), n, skin(-4), { back: () => at(VR.heli, 0.4, 0.5), front: () => at(VR.heli, 0.4, 0.5) });
  const seg = o.q === 0 ? 8 : 12;
  // broken front rotor mast stub on the pylon
  vcyl(E, 0, 2.3, 4.05, 4.55, 0.22, seg, VR.dark, VR.dark);
  vcyl(E, 0, 2.3, 4.55, 4.7, 0.36, seg, VR.dark, VR.dark);
  // portholes along both sides, the open side door (right, front), a lowered step
  for (const sx of [-1, 1]) for (let z = -3.2; z < 2.4; z += 1.3) if (!(sx > 0 && z > 1.4)) disc(E, [sx * 1.812, 2.1, z], 0.22, [sx, 0, 0], VR.heliWin, seg);
  sideRect(E, 1, 1.814, 1.5, 2.55, 0.7, 2.55, VR.inside);
  // nose gear on the high side (+x): strut + wheel hanging in the air
  softBar(E, 'z', 1.95, -0.05, 2.3, 2.12, 0.3, 2.5, 0.03, 1, VR.dark);
  roadWheel(E, 1, 2.42, 0.0, 2.4, 0.26, 0.22, seg);
  // nose probe + antenna blade
  softBar(E, 'z', -0.05, 1.45, 4.7, 0.05, 1.55, 5.4, 0.02, 1, VR.dark);
  softBar(E, 'z', -0.03, 3.55, -2.5, 0.03, 4.0, -2.1, 0.01, 1, VR.dark);
}

/** Tail half in its own frame (local +z = the break, −z = the ramp). */
export function heliRearGeo(E: VEmit, o: HeliOpts) {
  const n = o.q === 0 ? 2 : 3, body = REAR[0], band = [-1.4, -0.9];
  const S = refine(body, band);
  loftZ(E, toLoft(S), n, (P, nrm, bottom, t) => {
    const z = (P[0][2] + P[2][2]) / 2;
    if (z > band[0] && z < band[1]) return P.map((_, i) => at(VR.band, i === 1 || i === 2 ? 1 : 0, bottom && i > 0 ? 1 : t[i]));
    return skin(-3.2)(P, nrm, bottom, t);
  }, { back: (p) => at(VR.hazard, Math.min(1, Math.max(0, (p[0] + 1.6) / 3.2)), Math.min(1, Math.max(0, (p[1] - 1.55) / 2))) });
  brokenEnd(E, S[S.length - 1], 1, 31 + o.seed, o.q);
  loftZ(E, toLoft(REAR[1].secs), n, skin(-3.5), { back: () => at(VR.heli, 0.5, 0.5), front: () => at(VR.heli, 0.5, 0.5) }); // rear pylon
  const seg = o.q === 0 ? 8 : 12;
  for (const en of REAR.slice(2)) {
    loftZ(through(E, shift(en.dx, 0, 0)), toLoft(en.secs), n, (P, _n, b, t) => P.map((p, i) => at(VR.heli, Math.min(1, Math.max(0, (p[2] + 3.6) / 4)), b && i > 0 ? 1 : t[i])),
      { back: () => at(VR.dark, 0.5, 0.5), front: () => at(VR.dark, 0.5, 0.5) }); // dark intake + exhaust
  }
  // broken rear rotor mast on top of the pylon
  vcyl(E, 0, -2.4, 5.3, 5.85, 0.24, seg, VR.dark, VR.dark);
  // ramp hanging down off the back (hinged at the bottom edge)
  { const z0 = -3.2, y0 = 1.58, a = 1.2, L = 1.5, c = Math.cos(a), s = Math.sin(a), P = (x: number, d: number, th: number): V3 => [x, y0 - s * d + c * th, z0 - c * d - s * th];
    const w = 1.45, C: V3[] = [P(-w, 0, 0), P(w, 0, 0), P(w, L, 0), P(-w, L, 0), P(-w, 0, 0.12), P(w, 0, 0.12), P(w, L, 0.12), P(-w, L, 0.12)];
    const ref: V3 = P(0, L / 2, 0.06), f = (i: number[], r = VR.hazard) => E(i.map((k) => C[k]), [at(r, 0, 0), at(r, 1, 0), at(r, 1, 1), at(r, 0, 1)], ref);
    f([0, 1, 2, 3]); f([4, 5, 6, 7], VR.inside); f([0, 1, 5, 4], VR.dark); f([3, 2, 6, 7], VR.dark); f([0, 3, 7, 4], VR.dark); f([1, 2, 6, 5], VR.dark);
  }
  // portholes + a rear gear leg on the high side (−x)
  for (const sx of [-1, 1]) for (let z = -1.9; z < 2.6; z += 1.3) disc(E, [sx * 1.812, 2.1, z], 0.22, [sx, 0, 0], VR.heliWin, seg);
  softBar(E, 'z', -2.12, -0.05, -1.7, -1.95, 0.3, -1.5, 0.03, 1, VR.dark);
  roadWheel(E, -1, 2.42, 0.0, -1.6, 0.26, 0.22, seg);
}

/** Rotor blade lying on the ground in its own frame (along +z from its root, flat). */
export function bladeGeo(E: VEmit, b: Blade) {
  const half = b.len / 2, bend = b.bent ?? 0;
  if (!bend) { softBar(E, 'z', -0.31, 0, -half, 0.31, 0.09, half, 0.04, 1, b.broken ? VR.dark : VR.blade); return; }
  // bent: two parts meeting at the middle
  softBar(E, 'z', -0.31, 0, -half, 0.31, 0.09, 0.02, 0.04, 1, VR.blade);
  softBar(through(E, turnY(bend)), 'z', -0.31, 0, -0.02, 0.31, 0.09, half, 0.04, 1, VR.blade);
}
/** Rotor hub lying on its side: a drum with three stub blades. */
export function hubGeo(E: VEmit, h: Hub, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  vcyl(E, 0, 0, 0.35, 0.95, 0.42, seg, VR.dark, VR.olive);
  vcyl(E, 0, 0, 0.95, 1.1, 0.2, seg, VR.dark, VR.dark);
  for (const a of h.stubs) softBar(through(E, turnY(a)), 'z', -0.25, 0.55, 0.35, 0.25, 0.72, 1.7, 0.03, 1, VR.blade);
}
/** Loose skin panel (bent sheet, both sides). */
export function panelGeo(E: VEmit, w: number, l: number) {
  const P: V3[] = [[-w / 2, 0.03, -l / 2], [w / 2, 0.05, -l / 2], [w / 2, 0.18, l / 2], [-w / 2, 0.1, l / 2]];
  sheet(E, P, [at(VR.heli, 0, 0), at(VR.heli, 0.2, 0), at(VR.heli, 0.2, 0.6), at(VR.heli, 0, 0.6)], [0, -1, 0]);
}
