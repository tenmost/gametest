// ABANDONED REPAIR GARAGE (Dec 2026, Dainis's picture, area 4): across the east road leg from the petrol station /
// UFO crash site. A corrugated-metal workshop hall with two big open bays (a pickup on a blue lift, tool cabinets,
// workbench, shelves), a small office on its east side, a fenced yard with entrances on the north, west and south
// (+ a side door and a back door into the hall, so there is never one choke point), a forklift, a wrecked car, a
// rusty container, a canvas canopy with stock under it, pallets, tyres, barrels and crates as cover.
// Pure data (no Babylon): collision boxes, loot spots, enemy anchors. render/garage draws it from this spec.
import { v3, type V3 } from './math';
import type { Box } from './mapData';
import { type DProp, type DVehicle, type R2, propBoxes, toWorld, vehicleBoxes } from './district';
import { buildScrapYard, type Scrap } from './scrapyard';

/** Wall run along x (fixed z) or z (fixed x) with openings [a, b, top]. */
export interface GWall { axis: 'x' | 'z'; at: number; a: number; b: number; h: number; t: number; gaps: [number, number, number][] }
export interface GBarrel { x: number; z: number; r: number; h: number; col: [number, number, number] }
export interface GStack { x0: number; z0: number; x1: number; z1: number; h: number; kind: 'crate' | 'pallet' | 'tarp' }
export interface Garage {
  /** Fenced yard (concrete) [x0, z0, x1, z1]. */
  yard: R2;
  hall: { x0: number; z0: number; x1: number; z1: number; eave: number; ridge: number; t: number; bays: [number, number][]; bayTop: number; back: [number, number]; side: [number, number] };
  office: { x0: number; z0: number; x1: number; z1: number; h: number; t: number; door: [number, number]; inner: [number, number]; window: [number, number] };
  walls: GWall[];
  /** Two-post lift with a pickup raised on it. */
  lift: { posts: [number, number][]; car: DVehicle };
  cabinets: { r: R2; h: number }[];
  bench: { r: R2; h: number };
  shelves: { r: R2; h: number }[];
  desk: { r: R2; h: number };
  filing: { r: R2; h: number };
  container: { r: R2; h: number };
  canopy: { x0: number; z0: number; x1: number; z1: number; yBack: number; yFront: number };
  forklift: { x: number; z: number; yaw: number };
  vehicles: DVehicle[];
  props: DProp[];
  barrels: GBarrel[];
  tyres: { x: number; z: number; n: number }[];
  stacks: GStack[];
  /** Fence runs [x0, z0, x1, z1] (axis-aligned), chain-link panels between posts. */
  fence: R2[];
  floods: { x: number; z: number; yaw: number }[];
  /** Ceiling lamps inside the hall (x, y, z). */
  lamps: [number, number, number][];
  area: { min: V3; max: V3 };
  scav: V3[];
  /** The garage boss (The Mechanic, a Brute) and his guards. */
  boss: V3;
  guards: V3[];
  loot: V3[];
  cases: [number, number][];
  /** v1.149.0: the scrap yard round the building (sim/scrapyard) */
  scrap: Scrap;
  /** v1.182.0 (Dainis): the garage roofs are solid. Way up = rim stacks → crushed cars (4, then 6 high) in front of
   *  the office → office roof → its AC unit → a water tank → the hall roof (holes in it drop you into the hall). */
  roofs: {
    /** walkable terraces of the sloped hall roof (holes left open) */
    hallSlope: (x: number) => number;
    holes: [number, number, number, number][];
    office: [number, number];
    ac: [number, number, number, number, number];
    tank: { x: number; z: number; r: number; y0: number; y1: number };
    platform: { x0: number; z0: number; x1: number; z1: number; top: number };
    crate: [number, number, number];
    loot: V3[];
  };
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Box['kind'] = 'prop'): Box =>
  ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind });
/** AABB round a rotated rectangle. */
function obb(x: number, z: number, hw: number, hl: number, yaw: number, y1: number): Box {
  const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => toWorld(x, z, yaw, a, b));
  const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
  return B(Math.min(...xs) + 0.05, 0, Math.min(...zs) + 0.05, Math.max(...xs) - 0.05, y1, Math.max(...zs) - 0.05);
}
/** Collision boxes of a wall run: solid parts + lintels over the openings. */
export function wallBoxes(w: GWall): Box[] {
  const out: Box[] = [], lo = Math.min(w.a, w.b), hi = Math.max(w.a, w.b), t = w.t / 2;
  const seg = (s: number, e: number, y0: number, y1: number) => {
    if (e - s < 0.02 || y1 - y0 < 0.02) return;
    out.push(w.axis === 'x' ? B(s, y0, w.at - t, e, y1, w.at + t) : B(w.at - t, y0, s, w.at + t, y1, e));
  };
  let cur = lo;
  for (const [s, e, top] of [...w.gaps].sort((p, q) => p[0] - q[0])) { seg(cur, s, 0, w.h); seg(s, e, top, w.h); cur = e; }
  seg(cur, hi, 0, w.h);
  return out;
}

/** @param hw half width of the map (east edge = hw) */
/** v1.219.0: the two metal gates of the locked yard (along the fence). */
export const GATE_N: [number, number] = [50.5, 55.5], GATE_W: [number, number] = [-30, -25];
export function buildGarage(hw: number): Garage {
  const E = hw - 1.4; // east limit (same as the crash site): 79.6
  const yard: R2 = [48, -50, E, -6];
  const hall = { x0: 55, z0: -33, x1: 73, z1: -17, eave: 5.6, ridge: 6.8, t: 0.3, bays: [[56.6, 61.8], [66.2, 71.4]] as [number, number][], bayTop: 4.4, back: [63.2, 65.8] as [number, number], side: [-27.6, -25] as [number, number] };
  const office = { x0: 73, z0: -25, x1: E, z1: -17, h: 3.4, t: 0.25, door: [74.1, 76.5] as [number, number], inner: [-23.6, -21.2] as [number, number], window: [77.1, 78.9] as [number, number] };
  const H = hall, O = office;
  const walls: GWall[] = [
    { axis: 'x', at: H.z1, a: H.x0, b: H.x1, h: H.eave, t: H.t, gaps: H.bays.map(([a, b]) => [a, b, H.bayTop]) }, // front: two bays
    { axis: 'x', at: H.z0, a: H.x0, b: H.x1, h: H.eave, t: H.t, gaps: [[H.back[0], H.back[1], 2.6]] }, // back door
    { axis: 'z', at: H.x0, a: H.z0, b: H.z1, h: H.eave, t: H.t, gaps: [[H.side[0], H.side[1], 2.6]] }, // side door to the west yard
    { axis: 'z', at: H.x1, a: H.z0, b: H.z1, h: H.eave, t: H.t, gaps: [[O.inner[0], O.inner[1], 2.4]] }, // into the office
    { axis: 'x', at: O.z1, a: H.x1 + H.t / 2, b: O.x1, h: O.h, t: O.t, gaps: [[O.door[0], O.door[1], 2.4]] }, // office front (window is glass in the wall)
    { axis: 'x', at: O.z0, a: H.x1 + H.t / 2, b: O.x1, h: O.h, t: O.t, gaps: [] },
    { axis: 'z', at: O.x1 - O.t / 2, a: O.z0, b: O.z1, h: O.h, t: O.t, gaps: [] },
  ];
  // inside the hall
  const lift = { posts: [[57.5, -24.2], [60.9, -24.2]] as [number, number][], car: { kind: 'pickup', x: 59.2, z: -24.2, y: 1.95, yaw: 0, color: [0.62, 0.6, 0.55], rust: 0.8 } as DVehicle };
  const cabinets = [{ r: [72.15, -30.3, 72.75, -28.9] as R2, h: 1.05 }, { r: [72.15, -27.9, 72.75, -26.7] as R2, h: 1.45 }, { r: [64.8, -18.15, 65.9, -17.5] as R2, h: 1.05 }];
  const bench = { r: [66.4, -32.85, 71.0, -32.05] as R2, h: 0.92 };
  const shelves = [{ r: [55.15, -32.6, 55.75, -29.6] as R2, h: 2.3 }, { r: [55.15, -23.8, 55.75, -20.4] as R2, h: 2.3 }];
  const desk = { r: [76.6, -24.65, 78.8, -23.85] as R2, h: 0.76 };
  const filing = { r: [78.75, -22.4, 79.35, -21.7] as R2, h: 1.3 };
  // yard
  const container = { r: [49.3, -44.2, 51.74, -38.1] as R2, h: 2.6 };
  const canopy = { x0: 48.6, z0: -22.3, x1: 52.3, z1: -17.7, yBack: 2.95, yFront: 2.55 };
  const forklift = { x: 51.4, z: -12.4, yaw: -0.45 };
  const vehicles: DVehicle[] = [
    { kind: 'car', x: 60.2, z: -11.2, yaw: 0.32, color: [0.72, 0.68, 0.6], rust: 1, smashed: true, flat: 0.05, stripped: { hood: true } }, // in front of the bays, bonnet off
    { kind: 'car', x: 70.6, z: -45.0, yaw: 1.3, color: [0.4, 0.45, 0.5], rust: 1, smashed: true, stripped: { wheels: true, hood: true, door: true } }, // back yard hulk on blocks
  ];
  const props: DProp[] = [

    { kind: 'dumpster', x: 76.6, z: -47.6, yaw: 0.1, color: [0.3, 0.34, 0.3] },
  ];
  const RUST: [number, number, number] = [0.55, 0.3, 0.18], BLUE: [number, number, number] = [0.22, 0.32, 0.5], RED: [number, number, number] = [0.3, 0.46, 0.3]; // v1.149.0: green (red + yellow mean 'breakable')
  const barrels: GBarrel[] = [
    { x: 71.9, z: -18.3, r: 0.3, h: 0.9, col: BLUE }, { x: 72.4, z: -19.0, r: 0.3, h: 0.9, col: RED }, // inside, bay 2 corner
    { x: 51.6, z: -21.6, r: 0.3, h: 0.9, col: BLUE }, { x: 51.75, z: -20.9, r: 0.3, h: 0.9, col: RUST }, // under the canopy
    { x: 56.8, z: -8.0, r: 0.3, h: 0.9, col: BLUE }, { x: 57.45, z: -8.35, r: 0.3, h: 0.9, col: RED }, { x: 56.5, z: -8.7, r: 0.3, h: 0.9, col: RED }, // front
    { x: 52.6, z: -36.6, r: 0.3, h: 0.9, col: BLUE }, { x: 53.2, z: -37.0, r: 0.3, h: 0.9, col: RUST }, { x: 52.7, z: -37.55, r: 0.3, h: 0.9, col: RED }, // back yard (by the hall)
    { x: 77.8, z: -30.0, r: 0.3, h: 0.9, col: RUST }, { x: 78.5, z: -30.5, r: 0.3, h: 0.9, col: BLUE },
    { x: 50.0, z: -46.4, r: 0.3, h: 0.9, col: RED },
  ];
  const tyres = [{ x: 62.2, z: -32.2, n: 4 }, { x: 49.4, z: -18.5, n: 3 }, { x: 57.0, z: -36.2, n: 4 }, { x: 57.8, z: -36.8, n: 3 }, { x: 71.6, z: -31.3, n: 2 }, { x: 74.7, z: -34.5, n: 4 }];
  const stacks: GStack[] = [
    { x0: 48.8, z0: -21.9, x1: 50.0, z1: -20.7, h: 1.1, kind: 'crate' }, // under the canopy
    { x0: 54.0, z0: -9.4, x1: 55.2, z1: -8.2, h: 1.0, kind: 'crate' }, // front
    { x0: 71.9, z0: -12.6, x1: 73.4, z1: -11.2, h: 1.2, kind: 'tarp' }, // v1.182.0: moved west (the crushed cars stand there now)
    { x0: 63.9, z0: -29.4, x1: 64.7, z1: -28.6, h: 0.8, kind: 'crate' }, // parts crate in the hall
  ];
  // Fence: north (driveway 50.5-55.5, bay gate 64-69), west (gap z -30..-25), south (gap 61-66), east (office closes it).
  const [X0, Z0, X1, Z1] = yard;
  const fence: R2[] = [
    // v1.219.0 (Dainis): the yard is LOCKED — only two welded metal gates (north driveway + west), cut with the torch
    [X0, Z1, GATE_N[0], Z1], [GATE_N[1], Z1, X1, Z1], // north (gate GATE_N)
    [X0, GATE_W[1], X0, Z1], [X0, Z0, X0, GATE_W[0]], // west (gate GATE_W)
    [X0, Z0, X1, Z0], // south (closed)
    [X1, Z0, X1, O.z0], [X1, O.z1, X1, Z1], // east
  ];
  const floods = [{ x: 48.7, z: -6.7, yaw: 2.4 }, { x: 79.0, z: -6.7, yaw: -2.4 }, { x: 49.0, z: -49.3, yaw: 0.8 }];
  const lamps: [number, number, number][] = [[59.2, 4.7, -20.2], [59.2, 4.7, -29.2], [68.8, 4.7, -21.0], [68.8, 4.7, -29.2], [64, 4.9, -25]];

  // ---- collision
  const boxes: Box[] = [];
  for (const w of walls) boxes.push(...wallBoxes(w));
  for (const [x, z] of lift.posts) boxes.push(B(x - 0.18, 0, z - 0.2, x + 0.18, 3.7, z + 0.2));
  { const c = lift.car; boxes.push(B(c.x - 0.98, c.y!, c.z - 2.4, c.x + 0.98, c.y! + 1.85, c.z + 2.4)); } // raised: you can walk under it
  for (const o of [...cabinets, bench, ...shelves, desk, filing, container]) boxes.push(B(o.r[0], 0, o.r[1], o.r[2], o.h, o.r[3]));
  for (const [x, z] of [[canopy.x0, canopy.z0], [canopy.x1, canopy.z0], [canopy.x0, canopy.z1], [canopy.x1, canopy.z1]]) boxes.push(B(x - 0.06, 0, z - 0.06, x + 0.06, 2.6, z + 0.06));
  boxes.push(obb(forklift.x, forklift.z, 0.62, 1.3, forklift.yaw, 2.15));
  for (const v of vehicles) boxes.push(...vehicleBoxes(v));
  for (const p of props) boxes.push(...propBoxes(p));
  for (const b of barrels) boxes.push(B(b.x - b.r * 0.9, 0, b.z - b.r * 0.9, b.x + b.r * 0.9, b.h, b.z + b.r * 0.9));
  for (const t of tyres) boxes.push(B(t.x - 0.36, 0, t.z - 0.36, t.x + 0.36, t.n * 0.25, t.z + 0.36));
  for (const s of stacks) boxes.push(B(s.x0, 0, s.z0, s.x1, s.h, s.z1));
  // chain-link fence: too high to jump, posts included
  for (const [x0, z0, x1, z1] of fence) boxes.push(B(x0 - 0.1, 0, z0 - 0.1, x1 + 0.1, 2.1, z1 + 0.1));
  // v1.219.0: solid posts where fence runs end (the 1 m AI grid slipped through thin corners)
  for (const [x0, z0, x1, z1] of fence) for (const [x, z] of [[x0, z0], [x1, z1]]) boxes.push(B(x - 0.3, 0, z - 0.3, x + 0.3, 2.1, z + 0.3));
  for (const f of floods) boxes.push(B(f.x - 0.12, 0, f.z - 0.12, f.x + 0.12, 6.4, f.z + 0.12));
  boxes.push(B(71.9, 0, -25.8, 72.7, 1.15, -25.1), B(77.1, 0, -22.9, 77.6, 0.9, -22.4)); // compressor, office chair
  const scrap = buildScrapYard();
  boxes.push(...scrap.boxes);

  // ---- v1.182.0: solid roofs + the hidden way up (the crushed car stacks are in scrapyard.ts)
  const ov = 0.45, xr = (H.x0 + H.x1) / 2, slope = (H.ridge - H.eave) / (xr - H.x0);
  const hallSlope = (x: number) => H.ridge - Math.abs(x - xr) * slope;
  // the torn-open roof panels (same as render/garage/geo.ts: west k 3 + 8, east k 5 of 12 strips)
  const zA = H.z0 - ov, dz = (H.z1 - H.z0 + 2 * ov) / 12, strip = (k: number) => [zA + k * dz, zA + (k + 1) * dz];
  const holes: [number, number, number, number][] = [
    [xr - 4.6, strip(3)[0], xr, strip(3)[1]], [xr - 2.2, strip(8)[0], xr, strip(8)[1]], [xr, strip(5)[0], xr + 2.2, strip(5)[1]]];
  for (let x = H.x0 - ov; x < H.x1 + ov - 1e-6; x += 0.5) {
    const xb = Math.min(H.x1 + ov, x + 0.5), cx = (x + xb) / 2, top = hallSlope(cx) + 0.005;
    let zs = [[H.z0 - ov, H.z1 + ov]];
    for (const [hx0, hz0, hx1, hz1] of holes) if (cx > hx0 && cx < hx1) zs = zs.flatMap(([a, b]) => [[a, Math.min(b, hz0)], [Math.max(a, hz1), b]].filter(([p, q]) => q - p > 0.05));
    for (const [a, b] of zs) boxes.push(B(x, top - 0.25, a, xb, top, b));
  }
  boxes.push(B(xr - 0.18, H.ridge - 0.05, H.z0 - ov, xr + 0.18, H.ridge + 0.1, H.z1 + ov)); // ridge cap
  boxes.push(B(68.03, hallSlope(68.2) - 0.1, -21.67, 68.37, hallSlope(68.2) + 1.62, -21.33)); // chimney
  boxes.push(B(63.3, 6.38, -16.95, 64.7, 8.3, -16.7)); // emblem on the front gable
  // office lean-to roof (3.52 at the hall wall → 3.35 at the east edge), its AC unit + dish mast
  const office2: [number, number] = [3.48, 3.41];
  boxes.push(B(H.x1 + 0.15, O.h - 0.2, O.z0 - 0.3, 76.45, office2[0], O.z1 + 0.3), B(76.45, O.h - 0.2, O.z0 - 0.3, O.x1 + 0.3, office2[1], O.z1 + 0.3));
  const ac: [number, number, number, number, number] = [75.2, -22.4, 76.4, -21.6, O.h + 0.74];
  boxes.push(B(ac[0], O.h, ac[1], ac[2], ac[4], ac[3]), B(77.88, O.h, -19.62, 78.0, O.h + 1.0, -19.5));
  // water tank on legs next to the hall wall: the last step up to the hall roof
  const tank = { x: 74.3, z: -22.0, r: 0.5, y0: office2[0], y1: 4.9 };
  boxes.push(B(tank.x - tank.r, tank.y0, tank.z - tank.r, tank.x + tank.r, tank.y1, tank.z + tank.r));
  // a level timber platform on the east slope with a red crate on it
  const platform = { x0: 65.6, z0: -31.2, x1: 66.8, z1: -30.0, top: hallSlope(65.6) + 0.12 };
  boxes.push(B(platform.x0, hallSlope(platform.x1) - 0.05, platform.z0, platform.x1, platform.top, platform.z1));
  const roofs = { hallSlope, holes, office: office2, ac, tank, platform, crate: [(platform.x0 + platform.x1) / 2, (platform.z0 + platform.z1) / 2, platform.top] as [number, number, number],
    loot: [v3(77.3, office2[1], -23.6)] };

  const scav = [v3(62.5, 0, -14.5), v3(66.6, 0, -43.6), v3(52, 0, -34)];
  const boss = v3(64.5, 0, -26.5), guards = [v3(64.2, 0, -12.8), v3(56.8, 0, -27.5), v3(74.4, 0, -28.2)];
  // loot: workbench, office desk, by the lift, under the canopy, back yard, by the container
  const loot = [v3(68.5, 0.93, -32.45), v3(77.7, 0.77, -24.25), v3(63.0, 0, -22.4), v3(50.7, 0, -19.3), v3(64.8, 0, -45.0), v3(52.7, 0, -41.0)];
  const cases: [number, number][] = [[63.9, -18.1], [74.6, -24.2]]; // tool chest in the hall, office

  return {
    yard, hall, office, walls, lift, cabinets, bench, shelves, desk, filing, container, canopy, forklift, vehicles, props, barrels, tyres, stacks, fence, floods, lamps,
    area: { min: v3(yard[0], 0, yard[1]), max: v3(yard[2], 0, yard[3]) }, scav, boss, guards, loot, cases, scrap, roofs, boxes,
  };
}
