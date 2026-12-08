// The Abandoned Freezer (v1.175.0) — the third dungeon, reached through a frozen door inside the Mega Mart shop.
// Layout from Dainis's concept picture: a small L-shaped entrance corridor (you arrive at its west end, walk east,
// turn the corner north and only then see the room) and an almost square industrial meat freezer. Two parallel
// rows of hanging frozen carcasses run ACROSS the room (west–east, so they cross your path when you enter from the
// south) — they are the main cover; five guards stand behind and between them and The Butcher waits at the back.
// Frozen crates, shelves, refrigeration units, trolleys and cabinets stand round the walls.
// Pure data (no Babylon): sim uses the boxes, render/freezer/FreezerView draws the same spec.
import { v3 } from './math';
import type { Box, BoxKind, MapData, Rect, Territory } from './mapData';
import { rackBox } from './rack';
import type { R4 } from './factory';
import { floorGrid } from './sewers';

/** Balancing knobs (Dainis: "keep enemy health, damage, movement speed and difficulty configurable"). */
export const FREEZER = {
  /** how many of the guard posts in `guards` are used (max = the list length) */
  guards: 5,
  /** guard health multiplier */
  guardHp: 1,
  /** The Butcher: health, size, speed and hit strength */
  bossName: 'The Butcher',
  bossHp: 1000, // v1.198.0 (was 420)
  bossScale: 1.42,
  bossWalk: 2.3,
  bossRun: 4.7, // v1.198.0 (was 3.9): faster than your walk, slower than your sprint
  /** damage multiplier on all his melee hits */
  bossDamage: 1.35,
};
export const FREEZER_TAGS = { guard: 'zguard', boss: 'frost_butcher' } as const;

export type FRoom = 'room' | 'hall';
export interface FFloor { r: R4; room: FRoom; ceil: number }
export type FPropKind = 'crate' | 'crates' | 'barrel' | 'shelf' | 'cabinet' | 'compressor' | 'trolley' | 'panelbox' | 'meatbin';
export interface FProp { kind: FPropKind; r: R4; h: number }
/** One hanging carcass: centre x/z, width (x), depth (z), bottom and top height, a seed for its shape. */
export interface Carcass { x: number; z: number; w: number; d: number; y0: number; y1: number; seed: number }
export interface Freezer {
  floors: FFloor[];
  /** the two meat rows: rail along x from x0 to x1 at z, rail height y; posts at `posts` x */
  rows: { z: number; x0: number; x1: number; y: number; posts: number[] }[];
  meat: Carcass[];
  props: FProp[];
  /** wall-mounted refrigeration units with big round fans (visual + a high collision box): on the wall at x/z,
   *  facing n (into the room), width along the wall, bottom/top height, fan count */
  units: { x: number; z: number; n: [number, number]; w: number; y0: number; y1: number; fans: number }[];
  /** frozen pipes along walls / ceiling: from a to b at height y */
  pipes: { a: [number, number]; b: [number, number]; y: number; r: number }[];
  /** wall control panels (visual): on the wall at x/z facing n, centre height y */
  panels: { x: number; z: number; n: [number, number]; y: number }[];
  /** cold lamps on walls / ceiling; 'warm' = the work lamp over the door you came in through */
  lamps: { x: number; z: number; y: number; n: [number, number] | null; col: 'blue' | 'cyan' | 'warm'; state: 'on' | 'flicker' | 'off' }[];
  /** floor drain grates (visual): centre, size */
  grates: [number, number, number][];
  /** ice patches on the floor (visual): centre x/z, radius, seed */
  ice: [number, number, number, number][];
  /** the insulated door you came through (visual, west end of the corridor) */
  door: { x: number; z: number; n: [number, number] };
  spawn: { x: number; z: number; yaw: number };
  guards: { kind: 'scavenger' | 'bandit' | 'elite'; x: number; z: number; route: [number, number][] }[];
  boss: { x: number; z: number };
  room: R4;
  cases: [number, number, 'mid' | 'high', 'crate' | 'barrel'][];
  loot: [number, number, number, 'mid' | 'high'][];
  bounds: R4;
}

/** Deterministic little hash for per-carcass variation. */
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function freezerSpec(): Freezer {
  const room: R4 = [0, 0, 24, 22], CEIL = 5.0, HALL = 3.2, RAIL = 3.45;
  const rows = [
    { z: 7.6, x0: 5, x1: 19, y: RAIL, posts: [5, 12, 19] },
    { z: 14.4, x0: 5, x1: 19, y: RAIL, posts: [5, 12, 19] },
  ];
  const meat: Carcass[] = [];
  rows.forEach((row, ri) => {
    for (const half of [[5.75, 11.25], [12.75, 18.25]]) for (let k = 0; k < 6; k++) {
      const n = ri * 100 + (half[0] > 12 ? 50 : 0) + k, s = hash(n), s2 = hash(n + 7.3);
      const x = half[0] + k * 1.1, w = 0.8 + s * 0.16, d = 0.5 + s2 * 0.14, y1 = 2.72 + s * 0.12;
      // neighbours hang a little in front / behind each other, so straight shots across the row mostly hit meat
      meat.push({ x, z: row.z + (k % 2 ? 0.14 : -0.14), w, d, y0: 0.5 + s2 * 0.25, y1, seed: n });
    }
  });
  return {
    floors: [
      { r: [-9, -6, 3.5, -3], room: 'hall', ceil: HALL }, // corridor, west → east (you arrive at its west end)
      { r: [0.5, -3, 3.5, 0], room: 'hall', ceil: HALL }, // the corner: north into the freezer
      { r: room, room: 'room', ceil: CEIL },
    ],
    rows, meat,
    props: [
      // corridor (outside the combat area): a frozen shelf and a barrel
      { kind: 'shelf', r: [-6.2, -3.55, -4.2, -3.05], h: 1.9 },
      { kind: 'barrel', r: [2.75, -5.75, 3.4, -5.1], h: 1.0 },
      // between the rows: a frosted crate stack (cover in the middle)
      { kind: 'crates', r: [10.8, 10.1, 13.2, 11.9], h: 1.5 },
      // north-west: the big cold-room cabinet (+ a control panel on the wall next to it)
      { kind: 'cabinet', r: [0.25, 19.7, 3.3, 21.75], h: 2.4 },
      { kind: 'meatbin', r: [4.8, 20.2, 6.6, 21.6], h: 0.95 },
      // north-east: crates, shelving with frozen boxes, a barrel
      { kind: 'crates', r: [18.4, 19.9, 20.2, 21.7], h: 1.5 },
      { kind: 'crate', r: [20.4, 20.3, 21.5, 21.7], h: 1.1 },
      { kind: 'shelf', r: [23.1, 14.8, 23.75, 19.2], h: 2.4 },
      { kind: 'barrel', r: [21.8, 18.0, 22.5, 18.7], h: 1.0 },
      // east wall: compressor, a trolley of frozen meat, crates
      { kind: 'compressor', r: [22.6, 9.6, 23.75, 12.2], h: 1.7 },
      { kind: 'trolley', r: [21.6, 5.4, 23.4, 6.6], h: 0.95 },
      { kind: 'crates', r: [21.9, 0.25, 23.75, 2.1], h: 1.5 },
      { kind: 'crate', r: [20.4, 0.25, 21.6, 1.45], h: 1.1 },
      // south wall (either side of where you come in)
      { kind: 'crates', r: [5.0, 0.25, 6.7, 1.95], h: 1.5 },
      { kind: 'crate', r: [6.9, 0.25, 8.0, 1.35], h: 1.1 },
      { kind: 'crate', r: [13.4, 0.25, 14.8, 1.25], h: 0.8 },
      // west wall: crates + an electrical cabinet
      { kind: 'crate', r: [0.25, 8.2, 1.45, 9.4], h: 1.1 },
      { kind: 'crate', r: [0.25, 9.6, 1.1, 10.45], h: 0.8 },
      { kind: 'panelbox', r: [0.25, 13.6, 0.85, 15.4], h: 2.0 },
      // behind the second row: a trolley next to The Butcher's spot
      { kind: 'trolley', r: [15.6, 17.6, 17.4, 18.8], h: 0.95 },
    ],
    units: [
      { x: 12, z: 22, n: [0, -1], w: 6.2, y0: 2.4, y1: 4.7, fans: 2 }, // the big twin-fan unit on the north wall
      { x: 24, z: 5.6, n: [-1, 0], w: 2.6, y0: 2.6, y1: 4.4, fans: 1 },
      { x: 0, z: 4.4, n: [1, 0], w: 2.6, y0: 2.6, y1: 4.4, fans: 1 },
    ],
    pipes: [
      { a: [0.2, 21.75], b: [8.6, 21.75], y: 4.55, r: 0.16 }, { a: [15.4, 21.75], b: [24, 21.75], y: 4.55, r: 0.16 },
      { a: [0.25, 0], b: [0.25, 22], y: 4.75, r: 0.12 }, { a: [23.75, 0], b: [23.75, 22], y: 4.75, r: 0.12 },
      { a: [12.6, 0.25], b: [12.6, 21.6], y: 4.42, r: 0.1 }, // under the ceiling, across the room
      { a: [-9, -3.25], b: [3.25, -3.25], y: 2.95, r: 0.1 }, // corridor
    ],
    panels: [
      { x: 3.75, z: 22, n: [0, -1], y: 1.5 }, { x: 0, z: 17.4, n: [1, 0], y: 1.45 }, { x: 24, z: 13.4, n: [-1, 0], y: 1.5 },
      { x: -2.4, z: -3, n: [0, -1], y: 1.45 },
    ],
    lamps: [
      { x: 5.2, z: 22, y: 3.9, n: [0, -1], col: 'cyan', state: 'on' },
      { x: 18.8, z: 22, y: 3.9, n: [0, -1], col: 'cyan', state: 'flicker' },
      { x: 0, z: 11, y: 3.6, n: [1, 0], col: 'blue', state: 'on' },
      { x: 24, z: 15.6, y: 3.6, n: [-1, 0], col: 'blue', state: 'on' },
      { x: 24, z: 2.6, y: 3.4, n: [-1, 0], col: 'blue', state: 'off' },
      { x: 12, z: 0, y: 3.5, n: [0, 1], col: 'cyan', state: 'flicker' },
      { x: 12, z: 11, y: 4.75, n: null, col: 'cyan', state: 'on' }, // hanging between the rows
      { x: -3, z: -3, y: 2.6, n: [0, -1], col: 'blue', state: 'on' }, // corridor
      { x: 2, z: -6, y: 2.6, n: [0, 1], col: 'blue', state: 'flicker' },
      { x: -7.7, z: -6, y: 2.45, n: [0, 1], col: 'warm', state: 'on' }, // beside the door you came in
    ],
    grates: [[12, 4.2, 1.1], [3.2, 12, 0.9], [20.6, 12.6, 0.9], [8.4, 18.2, 0.9], [-3.6, -4.5, 0.8]],
    ice: [[2.4, 3.4, 1.5, 1], [9, 4.4, 1.2, 2], [16.8, 3.2, 1.7, 3], [21, 9, 1.3, 4], [3.6, 15.8, 1.6, 5], [12, 18.6, 1.9, 6],
      [20.4, 16.4, 1.2, 7], [8.6, 11.2, 1.1, 8], [15.8, 9.6, 1.3, 9], [-6.4, -4.4, 1.0, 10], [1.9, -1.8, 0.8, 11]],
    door: { x: -9, z: -4.5, n: [1, 0] },
    spawn: { x: -7.6, z: -4.5, yaw: Math.PI / 2 }, // facing east along the corridor; the room is round the corner
    guards: [
      { kind: 'bandit', x: 8.2, z: 11, route: [[8.2, 11], [6.0, 11]] }, // between the rows, west
      { kind: 'scavenger', x: 16.6, z: 11, route: [[16.6, 11], [18.6, 11]] }, // between the rows, east
      { kind: 'elite', x: 6.4, z: 17.4, route: [[6.4, 17.4], [2.6, 17.4]] }, // behind the second row, west
      { kind: 'bandit', x: 18.4, z: 17.0, route: [[18.4, 17.0], [21.4, 16.2]] }, // behind the second row, east
      { kind: 'bandit', x: 21.2, z: 9.2, route: [[21.2, 9.2], [21.2, 13.4]] }, // at the east end of the rows
    ],
    boss: { x: 12, z: 18.6 },
    room,
    cases: [[-0.8, -5.4, 'mid', 'crate'], [8.2, 20.9, 'high', 'crate'], [22.9, 3.4, 'mid', 'barrel'], [17.6, 0.9, 'mid', 'crate']],
    loot: [[-4.6, -5.4, 0, 'mid'], [2.6, 5.4, 0, 'mid'], [12, 9.0, 0, 'mid'], [20.2, 13.2, 0, 'mid'], [10.4, 20.4, 0, 'high'], [3.0, 19.0, 0, 'mid']],
    bounds: [-10, -7, 25, 23],
  };
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: BoxKind): Box =>
  ({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), kind });

/** 0.5 m occupancy grid of the floor (walls, renderer, tests) — same grid code as the sewers. */
export const freezerGrid = (s: Freezer) => floorGrid(s as any);

/** Collision boxes of the whole freezer. */
export function freezerBoxes(s: Freezer): Box[] {
  const out: Box[] = [];
  for (const f of s.floors) out.push(B(f.r[0], -1, f.r[1], f.r[2], 0, f.r[3], 'floor'));
  for (const f of s.floors) out.push(B(f.r[0], f.ceil, f.r[1], f.r[2], f.ceil + 0.5, f.r[3], 'hidden')); // ceilings
  // walls: every non-floor cell within 1 m of the floor, merged into boxes (greedy runs, then stacked rows)
  const G = freezerGrid(s), GRID = 0.5;
  const near = (i: number, j: number) => { for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (G.at(i + di, j + dj) >= 0) return true; return false; };
  const solid = new Uint8Array(G.nx * G.nz);
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) if (G.at(i, j) < 0 && near(i, j)) solid[j * G.nx + i] = 1;
  const runs = new Map<string, [number, number, number, number]>();
  const flush = (key: string) => { const [i0, i1, j0, j1] = runs.get(key)!; out.push(B(G.x0 + i0 * GRID, -1, G.z0 + j0 * GRID, G.x0 + (i1 + 1) * GRID, 6.5, G.z0 + (j1 + 1) * GRID, 'wall')); runs.delete(key); };
  for (let j = 0; j < G.nz; j++) {
    const seen = new Set<string>();
    for (let i = 0; i < G.nx;) {
      if (!solid[j * G.nx + i]) { i++; continue; }
      let e = i; while (e + 1 < G.nx && solid[j * G.nx + e + 1]) e++;
      const key = `${i},${e}`; seen.add(key);
      const r = runs.get(key);
      if (r && r[3] === j - 1) r[3] = j; else { if (r) flush(key); runs.set(key, [i, e, j, j]); }
      i = e + 1;
    }
    for (const k of [...runs.keys()]) if (!seen.has(k)) flush(k);
  }
  for (const k of [...runs.keys()]) flush(k);
  // meat rows: posts (full height to the rail) + every carcass (real cover: stops shots, blocks sight)
  for (const r of s.rows) for (const x of r.posts) out.push(B(x - 0.16, 0, r.z - 0.16, x + 0.16, r.y + 0.25, r.z + 0.16, 'prop'));
  for (const c of s.meat) out.push(B(c.x - c.w / 2, c.y0, c.z - c.d / 2, c.x + c.w / 2, c.y1, c.z + c.d / 2, 'prop'));
  // props round the walls (cover)
  for (const p of s.props) out.push(p.kind === 'shelf' ? rackBox([p.r[0], p.r[1], p.r[2], p.r[3], p.h]) : B(p.r[0], 0, p.r[1], p.r[2], p.h, p.r[3], 'prop'));
  // wall refrigeration units: high on the wall (arrows stick in them; you walk under)
  for (const u of s.units) {
    const along = u.n[0] === 0, hw = u.w / 2, D = 0.85;
    const x0 = along ? u.x - hw : u.x, x1 = along ? u.x + hw : u.x + u.n[0] * D, z0 = along ? u.z : u.z - hw, z1 = along ? u.z + u.n[1] * D : u.z + hw;
    out.push(B(x0, u.y0, z0, x1, u.y1, z1, 'hidden'));
  }
  return out;
}

const rect = (r: R4, y0 = 0, y1 = 3): Rect => ({ min: v3(r[0], y0, r[1]), max: v3(r[2], y1, r[3]) });
const terr = (r: R4): Territory => ({ center: v3((r[0] + r[2]) / 2, 0, (r[1] + r[3]) / 2), radius: Math.hypot(r[2] - r[0], r[3] - r[1]) / 2, rect: rect(r) });

/** The freezer as a raid map. No extraction zones: clearing it extracts you. */
export function buildFreezerMap(): MapData {
  const s = freezerSpec(), boxes = freezerBoxes(s);
  const containers: MapData['containers'] = [], lootPoints: MapData['lootPoints'] = [];
  for (const [x, z, tier, kind] of s.cases) {
    const b = kind === 'barrel' ? B(x - 0.36, 0, z - 0.36, x + 0.36, 1.05, z + 0.36, 'container') : B(x - 0.45, 0, z - 0.45, x + 0.45, 0.9, z + 0.45, 'container');
    boxes.push(b);
    containers.push({ pos: v3(x, b.max.y, z), box: b, tier, kind });
  }
  for (const [x, z, y, tier] of s.loot) lootPoints.push({ pos: v3(x, y, z), tier });
  const [bx0, bz0, bx1, bz1] = s.bounds;
  const W = 2 * Math.max(-bx0, bx1) + 2, D = 2 * Math.max(-bz0, bz1) + 2;
  const inner: R4 = [s.room[0] + 0.4, s.room[1] + 0.4, s.room[2] - 0.4, s.room[3] - 0.4];
  const none = undefined as any;
  return {
    name: 'Abandoned Freezer', size: { w: W, d: D }, boxes,
    spawns: [{ slot: 0, name: 'Freezer door', side: 'south', pos: v3(s.spawn.x, 0, s.spawn.z), yaw: s.spawn.yaw }],
    extracts: [], areas: [], roads: [], containers, lootPoints,
    targetSpawn: { pos: v3(0, 0, 0), yaw: 0 },
    aiAnchors: [],
    // the guards and The Butcher never leave the freezer room (the corridor is yours)
    territories: { freezer: terr(inner), butcher: terr(inner) },
    coverPoints: [v3(4.2, 0, 11), v3(19.8, 0, 11), v3(12, 0, 9.4), v3(12, 0, 12.6), v3(4.2, 0, 4.8), v3(19.8, 0, 18)],
    ramps: [], zones: {},
    park: none, rec: none, district: none, crash: none, garage: none, depot: none, depot2: none, whProps: none,
    military: none, construction: none, vegetation: none, clutter: none,
    freezer: s,
    dungeon: { id: 'freezer', guardTag: FREEZER_TAGS.guard, bossTag: FREEZER_TAGS.boss },
  };
}
