// The Abandoned Factory (v1.162.0) — the first dungeon. A compact, roofed factory hall, separate from the main raid
// map: protected office where you arrive (SW), storage racks along the west wall, presses + a conveyor in the middle,
// shipping containers along the south wall, and the Foreman's furnace room in the north-east corner.
// Pure data (no Babylon): sim uses the boxes, render/factory/FactoryView draws the same spec.
import { v3 } from './math';
import type { Box, BoxKind, MapData, Rect, Territory } from './mapData';
import { rackBox } from './rack';

export type R4 = [number, number, number, number]; // x0, z0, x1, z1

export interface FWall { a: [number, number]; b: [number, number]; h: number; t: number; gaps: [number, number][]; look: 'office' | 'boss' }
export interface Factory {
  /** inside of the outer walls */
  hall: { x0: number; z0: number; x1: number; z1: number; h: number; t: number };
  walls: FWall[];
  office: R4; bossRoom: R4;
  pillars: [number, number][];
  presses: { x: number; z: number; w: number; d: number; h: number; col: [number, number, number] }[];
  /** conveyor pieces (v1.163.0: broken in the middle — a belt hangs to the floor in the gap) */
  conveyors: { x0: number; x1: number; z: number; w: number; h: number }[];
  /** industrial equipment (v1.163.0): all solid, all switched off. r = footprint, h = height */
  machines: { kind: MachineKind; r: R4; h: number; col?: [number, number, number] }[];
  /** ventilation ducts high on the walls: [x0, z0, x1, z1, y] (round duct, r .42); `down` = a branch to the floor at [x, z] */
  ducts: { a: [number, number]; b: [number, number]; y: number; down?: [number, number][] }[];
  /** loose scrap / parts on the floor (no collision, small) */
  scrap: [number, number, number][];
  /** drums lying on their side (solid) */
  tipped: [number, number, number][];
  tanks: { x: number; z: number; r: number; h: number }[];
  /** shipping containers: footprint + door end ('x0' | 'x1' | 'z0' | 'z1') */
  containers: { r: R4; h: number; col: [number, number, number]; door: 'x0' | 'x1' | 'z0' | 'z1' }[];
  racks: [number, number, number, number, number][];
  crates: { x: number; z: number; s: number; y: number }[];
  drums: [number, number][];
  pallets: { x: number; z: number; n: number }[];
  lockers: R4; desk: R4;
  furnace: { x0: number; z0: number; x1: number; z1: number; h: number };
  /** ceiling lamps: most are dead, a few flicker (v1.163.0, Dainis: night outside, dark inside) */
  lamps: { x: number; z: number; state: 'on' | 'off' | 'flicker' | 'broken' }[];
  spawn: { x: number; z: number; yaw: number };
  guards: { kind: 'scavenger' | 'bandit'; x: number; z: number; route: [number, number][] }[];
  boss: { x: number; z: number };
  /** breakable loot crates / barrels [x, z, tier, kind] */
  cases: [number, number, 'mid' | 'high', 'crate' | 'barrel'][];
  loot: [number, number, number, 'mid' | 'high'][];
}

export type MachineKind = 'lathe' | 'cnc' | 'hammer' | 'motor' | 'generator' | 'cabinet' | 'bench' | 'trolley' | 'forklift' | 'scrapheap' | 'compressor';
export const FACTORY_TAGS = { guard: 'fguard', boss: 'foreman' } as const;

export function factorySpec(): Factory {
  const X0 = -24, Z0 = -18, X1 = 24, Z1 = 18, H = 9, T = 0.5;
  const office: R4 = [X0, Z0, -14, -9], bossRoom: R4 = [8, 4, X1, Z1];
  return {
    hall: { x0: X0, z0: Z0, x1: X1, z1: Z1, h: H, t: T },
    office, bossRoom,
    walls: [
      // office (where you arrive): one door to the north, so the hall can't see in
      { a: [-14, Z0], b: [-14, -9], h: 3.4, t: 0.3, gaps: [], look: 'office' },
      { a: [X0, -9], b: [-14, -9], h: 3.4, t: 0.3, gaps: [[-20.8, -18.4]], look: 'office' },
      // the Foreman's furnace room: two openings in front, one at the side
      { a: [8, 4], b: [X1, 4], h: 3.6, t: 0.4, gaps: [[11, 14], [18.5, 21.5]], look: 'boss' },
      { a: [8, 4], b: [8, Z1], h: 3.6, t: 0.4, gaps: [[9.5, 12.5]], look: 'boss' },
    ],
    pillars: [[-4, -6], [4, -6], [-4, 7], [4, 7], [-12, -2.5], [13, 8]],
    presses: [
      { x: -8.5, z: -3, w: 3.2, d: 2.6, h: 3.4, col: [1.25, 0.62, 0.22] },
      { x: -8.5, z: 8, w: 3.2, d: 2.6, h: 3.4, col: [0.3, 0.78, 0.86] },
    ],
    conveyors: [{ x0: -4.6, x1: 0.6, z: 1.6, w: 1.2, h: 1.0 }, { x0: 2.6, x1: 6.5, z: 1.6, w: 1.2, h: 1.0 }],
    machines: [
      // south strip
      { kind: 'forklift', r: [-9.4, -15.4, -6.6, -14.0], h: 2.2 },
      { kind: 'generator', r: [15.2, Z0 + 0.25, 20.4, Z0 + 2.5], h: 2.1 },
      { kind: 'cabinet', r: [11.4, Z0 + 0.05, 14.4, Z0 + 0.75], h: 2.1 },
      { kind: 'compressor', r: [21.2, -16.9, 23.6, -14.9], h: 1.5 },
      // middle
      { kind: 'motor', r: [0.6, -5.2, 3.2, -3.4], h: 1.45 },
      { kind: 'lathe', r: [-2.8, 8.0, 0.8, 9.4], h: 1.45 },
      { kind: 'trolley', r: [-1.3, 11.4, 0.3, 12.3], h: 1.0 },
      // north wall: benches
      { kind: 'bench', r: [-8.2, Z1 - 1.2, -5.0, Z1 - 0.1], h: 0.95 },
      { kind: 'bench', r: [-0.12, Z1 - 1.2, 3.0, Z1 - 0.1], h: 0.95 },
      // east side
      { kind: 'cnc', r: [18.4, -7.6, 21.8, -5.0], h: 2.1 },
      { kind: 'cabinet', r: [X1 - 0.7, -12.08, X1 - 0.05, -9.08], h: 2.1 },
      // the Foreman's machine hall
      { kind: 'hammer', r: [21.2, 6.4, 23.7, 10.2], h: 3.1 },
      { kind: 'motor', r: [9.1, 13.0, 11.7, 14.8], h: 1.45 },
      { kind: 'scrapheap', r: [18.6, 5.4, 20.6, 7.0], h: 0.75 },
      { kind: 'cabinet', r: [8.25, 5.2, 8.9, 8.4], h: 2.1 },
    ],
    ducts: [
      { a: [X0 + 0.4, Z1 - 0.75], b: [X1 - 1.7, Z1 - 0.75], y: 4.3, down: [[-9.4, Z1 - 0.75]] },
      { a: [X0 + 0.4, Z0 + 0.75], b: [8, Z0 + 0.75], y: 4.1 },
      { a: [X1 - 0.75, Z0 + 0.4], b: [X1 - 0.75, Z1 - 0.4], y: 4.5, down: [[X1 - 0.75, 13.5]] },
    ],
    scrap: [[1.5, 1.2, 0], [1.9, 2.4, 1], [-3.6, -8.5, 2], [6.2, 5.8, 3], [14.2, 7.6, 4], [17.4, 12.0, 5], [11.8, 11.2, 6], [-11.6, -6.4, 7], [20.1, -3.4, 8], [9.6, -1.2, 9], [-5.2, 15.2, 10], [-15.2, -5.6, 11]],
    tipped: [[-5.6, 14.2, 0.4], [22.0, -2.4, 1.2], [13.6, 15.6, 2.1]],
    tanks: [{ x: 2, z: -10.5, r: 1.5, h: 4.6 }],
    containers: [
      { r: [-2.5, Z0 + 0.15, 3.56, Z0 + 2.59], h: 2.6, col: [0.32, 0.66, 0.92], door: 'x1' },
      { r: [10.8, -13.2, 13.24, -7.14], h: 2.6, col: [0.42, 0.78, 0.4], door: 'z1' },
    ],
    racks: [
      [X0 + 0.3, -7, X0 + 1.5, 5, 3.0], [-17.6, -6, -16.4, 4, 3.0],
      [X0 + 0.3, 7.5, X0 + 1.5, Z1 - 0.6, 3.0], [-17.6, 7.5, -16.4, 15.5, 3.0],
    ],
    crates: [{ x: -12.4, z: -14.6, s: 1.5, y: 0 }, { x: -12.4, z: -14.6, s: 0.8, y: 1.5 }, { x: 6.6, z: -9.6, s: 1.1, y: 0 }],
    drums: [[5.2, -14.3], [5.9, -13.5], [-6.2, 13.8], [17.6, -10.4], [21.9, -0.9], [-21.8, -10.4]],
    pallets: [{ x: -1, z: -6.2, n: 3 }, { x: 16.5, z: -2.5, n: 2 }],
    lockers: [-14.6, -17.6, -14.18, -14.2],
    desk: [-23.6, -13.9, -22.2, -11.9],
    furnace: { x0: 16, z0: 13.2, x1: 20, z1: Z1, h: 4.6 },
    lamps: [
      { x: -19, z: -13.5, state: 'on' }, { x: -19, z: 0, state: 'off' }, { x: -19, z: 11, state: 'broken' }, { x: -8, z: 2.5, state: 'flicker' },
      { x: 2, z: 2.5, state: 'off' }, { x: 2, z: -10, state: 'off' }, { x: -8, z: -12, state: 'broken' }, { x: 12, z: -8, state: 'flicker' },
      { x: 20, z: -8, state: 'off' }, { x: 12, z: 11, state: 'off' }, { x: 17, z: 9, state: 'flicker' }, { x: 1.5, z: 14.5, state: 'on' },
    ],
    spawn: { x: -19.4, z: -14.6, yaw: 0 }, // facing north, towards the office door
    guards: [
      { kind: 'scavenger', x: -11, z: 3, route: [[-11, 3], [-12, 12], [-4, 12.5]] },
      { kind: 'bandit', x: 7.5, z: -12.6, route: [[7.5, -12.6], [8, -3]] },
      { kind: 'scavenger', x: -13, z: 15.4, route: [[-13, 15.4], [-13, 6.2]] },
      { kind: 'scavenger', x: 3, z: 12.4, route: [[3, 12.4], [6, 9.5], [-1, 6]] },
      { kind: 'bandit', x: 16.5, z: 0.4, route: [[16.5, 0.4], [21, 0.4]] },
    ],
    // v1.184.2 (Dainis): The Foreman stands in the middle of the hall with his men, not in his furnace room
    boss: { x: 0.5, z: 4.6 },
    cases: [
      [-15.4, -16.6, 'mid', 'crate'], [-20.2, 16.2, 'mid', 'crate'], [-0.6, -13.4, 'mid', 'barrel'],
      [9.3, -16.6, 'high', 'crate'], [22.3, 16.4, 'high', 'crate'], [9.4, 16.3, 'high', 'crate'],
    ],
    loot: [
      [-22.9, -12.9, 0.78, 'mid'], [-19.8, -1.5, 0, 'mid'], [-5.4, -12, 0, 'mid'], [5.2, 4.4, 0, 'mid'],
      [9.6, -3.2, 0, 'mid'], [-13, 13.4, 0, 'mid'], [14.2, 15.6, 0, 'high'], [21.5, 11.6, 0, 'high'],
    ],
  };
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: BoxKind): Box =>
  ({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), kind });

/** Wall from a to b (along x or z) with door gaps [from, to] along its length. */
export function wallBoxes(w: FWall, kind: BoxKind = 'wall'): Box[] {
  const alongX = w.a[1] === w.b[1], lo = alongX ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), hi = alongX ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
  const fixed = alongX ? w.a[1] : w.a[0], out: Box[] = [];
  let cur = lo;
  for (const [g0, g1] of [...w.gaps].sort((p, q) => p[0] - q[0]).concat([[hi, hi]])) {
    if (g0 - cur > 0.05) out.push(alongX ? B(cur, 0, fixed - w.t / 2, g0, w.h, fixed + w.t / 2, kind) : B(fixed - w.t / 2, 0, cur, fixed + w.t / 2, w.h, g0, kind));
    cur = Math.max(cur, g1);
  }
  return out;
}

const rect = (r: R4, y0 = 0, y1 = 3): Rect => ({ min: v3(r[0], y0, r[1]), max: v3(r[2], y1, r[3]) });
const terr = (r: R4): Territory => ({ center: v3((r[0] + r[2]) / 2, 0, (r[1] + r[3]) / 2), radius: Math.hypot(r[2] - r[0], r[3] - r[1]) / 2, rect: rect(r) });

/** Collision boxes of the whole factory. */
export function factoryBoxes(f: Factory): Box[] {
  const { x0, z0, x1, z1, h, t } = f.hall, out: Box[] = [];
  out.push(B(x0 - t, -1, z0 - t, x1 + t, 0, z1 + t, 'floor')); // the ground
  // outer walls + roof (arrows stick in it)
  out.push(B(x0 - t, 0, z0 - t, x1 + t, h, z0, 'building'), B(x0 - t, 0, z1, x1 + t, h, z1 + t, 'building'));
  out.push(B(x0 - t, 0, z0, x0, h, z1, 'building'), B(x1, 0, z0, x1 + t, h, z1, 'building'));
  out.push(B(x0 - t, h, z0 - t, x1 + t, h + 0.6, z1 + t, 'hidden'));
  for (const w of f.walls) out.push(...wallBoxes(w));
  for (const [x, z] of f.pillars) out.push(B(x - 0.25, 0, z - 0.25, x + 0.25, h, z + 0.25, 'prop'));
  for (const p of f.presses) out.push(B(p.x - p.w / 2, 0, p.z - p.d / 2, p.x + p.w / 2, p.h, p.z + p.d / 2, 'prop'));
  for (const c of f.conveyors) out.push(B(c.x0, 0, c.z - c.w / 2, c.x1, c.h, c.z + c.w / 2, 'prop'));
  for (const m of f.machines) out.push(B(m.r[0], 0, m.r[1], m.r[2], m.h, m.r[3], 'prop'));
  for (const [x, z, yaw] of f.tipped) { const ax = Math.abs(Math.cos(yaw)) > 0.7, hx = ax ? 0.48 : 0.32, hz = ax ? 0.32 : 0.48; out.push(B(x - hx, 0, z - hz, x + hx, 0.62, z + hz, 'prop')); }
  for (const d of f.ducts) { // ducts: arrows hit them; branches down to the floor are solid columns
    const r = 0.42; out.push(B(Math.min(d.a[0], d.b[0]) - r, d.y - r, Math.min(d.a[1], d.b[1]) - r, Math.max(d.a[0], d.b[0]) + r, d.y + r, Math.max(d.a[1], d.b[1]) + r, 'hidden'));
    for (const [x, z] of d.down ?? []) out.push(B(x - 0.34, 0, z - 0.34, x + 0.34, d.y, z + 0.34, 'prop'));
  }
  for (const k of f.tanks) out.push(B(k.x - k.r, 0, k.z - k.r, k.x + k.r, k.h, k.z + k.r, 'prop'));
  for (const s of f.containers) out.push(B(s.r[0], 0, s.r[1], s.r[2], s.h, s.r[3], 'shipping'));
  for (const r of f.racks) out.push(rackBox(r, 'rack'));
  for (const q of f.crates) out.push(B(q.x - q.s / 2, q.y, q.z - q.s / 2, q.x + q.s / 2, q.y + q.s, q.z + q.s / 2, 'prop'));
  for (const [x, z] of f.drums) out.push(B(x - 0.32, 0, z - 0.32, x + 0.32, 0.95, z + 0.32, 'prop'));
  for (const p of f.pallets) out.push(B(p.x - 0.6, 0, p.z - 0.5, p.x + 0.6, p.n * 0.15, p.z + 0.5, 'prop'));
  out.push(B(f.lockers[0], 0, f.lockers[1], f.lockers[2], 2.0, f.lockers[3], 'prop'));
  out.push(B(f.desk[0], 0, f.desk[1], f.desk[2], 0.76, f.desk[3], 'prop'));
  const u = f.furnace; out.push(B(u.x0, 0, u.z0, u.x1, u.h, u.z1, 'prop'));
  return out;
}

/** The factory as a raid map (spawn, enemies, loot, territories). No extraction zones: clearing it extracts you. */
export function buildFactoryMap(): MapData {
  const f = factorySpec(), boxes = factoryBoxes(f);
  const containers: MapData['containers'] = [], lootPoints: MapData['lootPoints'] = [];
  for (const [x, z, tier, kind] of f.cases) {
    const b = kind === 'barrel' ? B(x - 0.36, 0, z - 0.36, x + 0.36, 1.05, z + 0.36, 'container') : B(x - 0.45, 0, z - 0.45, x + 0.45, 0.9, z + 0.45, 'container');
    boxes.push(b);
    containers.push({ pos: v3(x, b.max.y, z), box: b, tier, kind });
  }
  for (const [x, z, y, tier] of f.loot) lootPoints.push({ pos: v3(x, y, z), tier });
  const W = f.hall.x1 - f.hall.x0 + 2, D = f.hall.z1 - f.hall.z0 + 2;
  const hall: R4 = [f.hall.x0 + 0.3, f.hall.z0 + 0.3, f.hall.x1 - 0.3, f.hall.z1 - 0.3];
  const br: R4 = [f.bossRoom[0] + 0.4, f.bossRoom[1] + 0.4, f.bossRoom[2] - 0.3, f.bossRoom[3] - 0.3];
  const none = undefined as any; // the main map's districts don't exist here
  return {
    name: 'Abandoned Factory', size: { w: W, d: D }, boxes,
    spawns: [{ slot: 0, name: 'Factory office', side: 'south', pos: v3(f.spawn.x, 0, f.spawn.z), yaw: f.spawn.yaw }],
    extracts: [], areas: [], roads: [], containers, lootPoints,
    targetSpawn: { pos: v3(0, 0, 0), yaw: 0 },
    aiAnchors: [],
    territories: { factory: terr(hall), foreman: terr(br) },
    coverPoints: [v3(13, 0, 9.6), v3(18.2, 0, 7.6), v3(10.4, 0, 12.3), v3(20.6, 0, 11.2)],
    ramps: [], zones: {},
    park: none, rec: none, district: none, crash: none, garage: none, depot: none, depot2: none, whProps: none,
    military: none, construction: none, vegetation: none, clutter: none,
    factory: f,
    dungeon: { id: 'factory', guardTag: FACTORY_TAGS.guard, bossTag: FACTORY_TAGS.boss },
  };
}
