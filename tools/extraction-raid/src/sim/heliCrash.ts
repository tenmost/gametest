// Crashed twin-rotor army transport helicopter (v1.148.0, Dainis): in the south field where exit D used to be. The
// fuselage broke in two — the cockpit half lies tilted on its side, the tail half with the tall rear pylon twisted
// away from it — the rotor blades + both hubs lie in the grass, fires burn in the gap and on the up-turned engine,
// and the cargo spilled out: army crates (solid cover) and breakable crates (red = 3 hits, yellow = 2) with armour
// inside (loot source 'cargo'). Pure: shapes shared by the renderer (render/vehicles/heli.ts) + collision boxes.
import type { Box } from './mapData';
import { v3, type V3 } from './math';
import type { Fire } from './crashSite';
import { toWorld } from './district';
import type { MCrate } from './military';

/** Rounded-rectangle section of a lofted body (w = half width, yb/yt = bottom/top, rt/rb = corner radii). */
export interface HSec { z: number; w: number; yb: number; yt: number; rt: number; rb: number }
/** A lofted body part, shifted sideways by dx (sponsons, engines). */
export interface HLoft { dx: number; dy?: number; secs: HSec[] }
export interface Pose { x: number; y: number; z: number; yaw: number; roll: number; pitch: number }
export interface Blade { x: number; z: number; yaw: number; len: number; y: number; tilt: number; bent?: number; broken?: boolean }
export interface Hub { x: number; z: number; yaw: number; tilt: number; stubs: number[] }
export interface HFire extends Fire { y?: number; noBurn?: boolean }
export interface HeliCrash {
  front: Pose; rear: Pose;
  blades: Blade[]; hubs: Hub[];
  /** army cargo crates (solid, drawn with the toon kit like the outpost's) */
  crates: MCrate[];
  /** breakable crates: x, z, tier (high = red), kind — loot source 'cargo' (armour + helmets) */
  cases: [number, number, 'high' | 'mid', 'crate' | 'barrel'][];
  loot: V3[];
  fires: HFire[];
  /** scorched ground + the dug-up trench it slid along: x, z, rx, rz, yaw */
  scorch: [number, number, number, number, number][];
  /** loose skin panels lying around: x, z, w, l, yaw, tilt */
  panels: [number, number, number, number, number, number][];
  area: { min: V3; max: V3 };
  boxes: Box[];
}

const S = (z: number, w: number, yb: number, yt: number, rt: number, rb: number): HSec => ({ z, w, yb, yt, rt, rb });
/** Cockpit half: local +z = nose, z = −4 = the break. */
export const FRONT: HLoft[] = [
  { dx: 0, secs: [S(-4.0, 1.8, 0.2, 3.6, 0.9, 0.45), S(2.2, 1.8, 0.2, 3.6, 0.9, 0.45), S(3.3, 1.7, 0.3, 3.3, 0.9, 0.45), S(4.1, 1.45, 0.55, 2.75, 0.75, 0.45), S(4.6, 1.0, 0.9, 2.1, 0.5, 0.4), S(4.78, 0.55, 1.2, 1.8, 0.27, 0.27)] },
  { dx: 0, secs: [S(0.9, 0.55, 3.3, 3.75, 0.25, 0.05), S(1.4, 0.78, 3.3, 4.15, 0.36, 0.05), S(3.0, 0.72, 3.3, 3.95, 0.34, 0.05), S(3.5, 0.45, 3.2, 3.5, 0.2, 0.05)] }, // front rotor pylon
  ...[-1, 1].map((s) => ({ dx: s * 2.05, secs: [S(-3.6, 0.42, 0.25, 1.3, 0.3, 0.3), S(-3.2, 0.48, 0.2, 1.35, 0.35, 0.35), S(1.2, 0.48, 0.2, 1.35, 0.35, 0.35), S(1.8, 0.3, 0.4, 1.1, 0.22, 0.22)] })), // fuel sponsons
];
/** Tail half: local +z = the break (towards the cockpit), −z = the loading ramp; the tall rear pylon on top. */
export const REAR: HLoft[] = [
  { dx: 0, secs: [S(-3.2, 1.6, 1.55, 3.5, 0.8, 0.3), S(-2.6, 1.7, 0.85, 3.6, 0.85, 0.4), S(-1.8, 1.8, 0.2, 3.6, 0.9, 0.45), S(3.0, 1.8, 0.2, 3.6, 0.9, 0.45)] },
  { dx: 0, secs: [S(-3.5, 0.62, 3.2, 5.2, 0.3, 0.05), S(-2.6, 0.78, 3.2, 5.4, 0.36, 0.05), S(-1.2, 0.78, 3.2, 5.2, 0.36, 0.05), S(0.4, 0.62, 3.2, 3.9, 0.3, 0.05)] }, // rear pylon
  ...[-1, 1].map((s) => ({ dx: s * 1.05, dy: 0, secs: [S(-3.6, 0.32, 3.55, 4.15, 0.28, 0.28), S(-3.3, 0.44, 3.45, 4.32, 0.4, 0.4), S(-0.9, 0.44, 3.45, 4.32, 0.4, 0.4), S(-0.4, 0.3, 3.6, 4.2, 0.28, 0.28)] })), // engines
];

/** Local → world for a pose (same maths as the district frame: roll around z, then pitch, then yaw + position). */
export function poseXf(p: Pose) {
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
  return (lx: number, ly: number, lz: number): V3 => {
    let X = lx * cr - ly * sr, Y = lx * sr + ly * cr, Z = lz;
    const Y2 = Y * cp - Z * sp, Z2 = Y * sp + Z * cp; Y = Y2; Z = Z2;
    const [wx, wz] = toWorld(p.x, p.z, p.yaw, X, Z);
    return v3(wx, p.y + Y, wz);
  };
}
/** Section at z (linear between stations), null outside the loft. */
export function secAt(L: HLoft, z: number): HSec | null {
  const s = L.secs; if (z < s[0].z || z > s[s.length - 1].z) return null;
  for (let i = 0; i < s.length - 1; i++) if (z <= s[i + 1].z) {
    const a = s[i], b = s[i + 1], t = (z - a.z) / Math.max(1e-6, b.z - a.z), m = (u: number, v: number) => u + (v - u) * t;
    return S(z, m(a.w, b.w), m(a.yb, b.yb), m(a.yt, b.yt), m(a.rt, b.rt), m(a.rb, b.rb));
  }
  return null;
}
/** Outline points of a section (rounded corners cut, so a box round them hugs the shape). */
const outline = (s: HSec, dx: number, dy: number): [number, number][] => [
  [dx + s.w, dy + s.yb + s.rb], [dx + s.w - s.rb, dy + s.yb], [dx - s.w + s.rb, dy + s.yb], [dx - s.w, dy + s.yb + s.rb],
  [dx - s.w, dy + s.yt - s.rt], [dx - s.w + s.rt, dy + s.yt], [dx + s.w - s.rt, dy + s.yt], [dx + s.w, dy + s.yt - s.rt]];

/** Lowest point of a piece once rolled + pitched (so it can be dropped to just below the ground). */
function lowest(parts: HLoft[], roll: number, pitch: number) {
  const f = poseXf({ x: 0, y: 0, z: 0, yaw: 0, roll, pitch }); let lo = Infinity;
  for (const L of parts) for (const s of L.secs) for (const [x, y] of outline(s, L.dx, L.dy ?? 0)) lo = Math.min(lo, f(x, y, s.z).y);
  return lo;
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Box['kind'] = 'prop'): Box => ({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), kind });

/** Collision of a piece: slices across its length, each the box round every part's outline there (in the piece's
 *  turned frame), as AABBs in the world (a diagonal slice is shrunk a little so it hugs the body). */
export function pieceBoxes(p: Pose, parts: HLoft[], step = 0.55): Box[] {
  const roll = poseXf({ x: 0, y: 0, z: 0, yaw: 0, roll: p.roll, pitch: p.pitch });
  let z0 = Infinity, z1 = -Infinity; for (const L of parts) { z0 = Math.min(z0, L.secs[0].z); z1 = Math.max(z1, L.secs[L.secs.length - 1].z); }
  const out: Box[] = [];
  for (let a = z0; a < z1 - 1e-6; a += step) {
    const b = Math.min(z1, a + step); let xl = Infinity, xr = -Infinity, yt = -Infinity, zl = Infinity, zr = -Infinity;
    for (const L of parts) for (const z of [a, (a + b) / 2, b]) { const s = secAt(L, z); if (!s) continue;
      for (const [x, y] of outline(s, L.dx, L.dy ?? 0)) { const q = roll(x, y, z); xl = Math.min(xl, q.x); xr = Math.max(xr, q.x); yt = Math.max(yt, q.y); zl = Math.min(zl, q.z); zr = Math.max(zr, q.z); } }
    if (!isFinite(xl)) continue;
    const cx = (xl + xr) / 2, cz = (zl + zr) / 2, hw = (xr - xl) / 2, hl = (zr - zl) / 2;
    const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([u, v]) => toWorld(p.x, p.z, p.yaw, cx + u, cz + v));
    const xs = c.map((q) => q[0]), zs = c.map((q) => q[1]), sh = Math.abs(Math.sin(2 * p.yaw)) * 0.25;
    out.push(B(Math.min(...xs) + sh, 0, Math.min(...zs) + sh, Math.max(...xs) - sh, p.y + yt, Math.max(...zs) - sh));
  }
  return out;
}

export function buildHeliCrash(): HeliCrash {
  // the two halves: cockpit (nose west, tilted onto its right side) + tail (twisted, leaning the other way)
  const pose = (x: number, z: number, yaw: number, roll: number, pitch: number, parts: HLoft[], sink: number): Pose => ({ x, z, yaw, roll, pitch, y: -lowest(parts, roll, pitch) - sink });
  const front = pose(39.0, -71.0, -Math.PI / 2 + 0.22, 0.42, 0.05, FRONT, 0.18);
  const rear = pose(48.6, -69.6, -Math.PI / 2 - 0.38, -0.3, -0.04, REAR, 0.15);
  // rotor blades lying in the grass (Chinook: 3 per rotor); hubs with broken stubs
  const blades: Blade[] = [
    { x: 39.6, z: -77.4, yaw: Math.PI / 2 - 0.12, len: 7.4, y: 0.06, tilt: 0.08 },
    { x: 33.4, z: -66.2, yaw: 0.42, len: 6.2, y: 0.07, tilt: -0.1, bent: 0.35 },
    { x: 36.2, z: -78.6, yaw: Math.PI / 2 + 0.35, len: 3.4, y: 0.05, tilt: 0.05, broken: true },
    { x: 51.4, z: -75.8, yaw: 1.15, len: 6.8, y: 0.06, tilt: 0.1 },
    { x: 45.6, z: -64.4, yaw: Math.PI / 2 + 0.2, len: 6.6, y: 0.07, tilt: -0.06, bent: -0.3 },
    { x: 54.4, z: -69.0, yaw: -0.25, len: 3.6, y: 0.05, tilt: 0.12, broken: true },
  ];
  const hubs: Hub[] = [{ x: 34.6, z: -75.6, yaw: 0.7, tilt: 0.5, stubs: [0, 2.1, 4.2] }, { x: 53.2, z: -72.6, yaw: -0.4, tilt: 0.65, stubs: [0.4, 2.5, 4.6] }];
  // spilled cargo: army crates (cover) + breakable crates with armour (between the halves and out of the ramp)
  const crates: MCrate[] = [
    { x: 43.4, z: -75.5, s: 1.1, y: 0, army: true }, { x: 44.9, z: -76.0, s: 0.8, y: 0, army: true },
    { x: 41.9, z: -65.6, s: 0.8, y: 0, army: true }, { x: 45.9, z: -66.1, s: 1.1, y: 0, army: true }, { x: 45.9, z: -66.1, s: 0.8, y: 1.1, army: false },
    { x: 53.6, z: -66.5, s: 1.1, y: 0, army: true }, { x: 55.0, z: -67.4, s: 0.8, y: 0, army: false },
  ];
  const cases: HeliCrash['cases'] = [[43.9, -67.9, 'high', 'crate'], [52.6, -64.9, 'high', 'crate'], [41.4, -75.4, 'mid', 'crate'], [47.2, -75.2, 'mid', 'crate'], [55.2, -71.0, 'mid', 'barrel']];
  const loot = [v3(42.6, 0, -73.0), v3(54.6, 0, -64.6), v3(36.6, 0, -76.6)];
  const fires: HFire[] = [
    { x: 44.3, z: -71.2, r: 1.0, h: 1.8 }, // in the gap between the halves
    { x: 37.0, z: -74.6, r: 0.7, h: 1.1 }, // grass by the nose
    { x: 50.4, z: -73.2, r: 0.75, h: 1.2 }, // under the low engine side
  ];
  // the up-turned engine burns (on the tail half's high side; no ground damage there)
  { const f = poseXf(rear), roll = rear.roll, sx = roll < 0 ? 1 : -1, p = f(sx * 1.05, 4.4, -2.2); fires.push({ x: p.x, z: p.z, y: p.y, r: 0.55, h: 1.3, noBurn: true }); }
  const scorch: HeliCrash['scorch'] = [[39.5, -71.4, 6.2, 2.9, front.yaw], [44.4, -71.0, 2.6, 2.2, 0.4], [49.0, -70.0, 4.2, 2.8, rear.yaw], [30.8, -71.9, 3.6, 1.3, front.yaw]];
  const panels: HeliCrash['panels'] = [[42.2, -77.6, 1.1, 1.6, 0.6, 0.2], [47.6, -66.8, 0.8, 1.3, -0.8, -0.25], [36.0, -68.4, 0.9, 1.2, 2.1, 0.15], [51.0, -77.8, 0.7, 1.0, 1.4, 0.3]];

  const boxes: Box[] = [...pieceBoxes(front, FRONT), ...pieceBoxes(rear, REAR)];
  for (const h of hubs) boxes.push(B(h.x - 0.55, 0, h.z - 0.55, h.x + 0.55, 0.95, h.z + 0.55));
  for (const c of crates) boxes.push(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2));
  const area = { min: v3(30, 0, -79.5), max: v3(56.5, 0, -62.8) };
  return { front, rear, blades, hubs, crates, cases, loot, fires, scorch, panels, area, boxes };
}
