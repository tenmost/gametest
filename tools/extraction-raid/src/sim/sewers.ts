// The Abandoned Sewers (v1.165.0) — the second dungeon, reached through a manhole on the main map's front road.
// A compact CROSS: you arrive in a side pocket at the west end (behind a corner), four vaulted drainage tunnels meet
// in a central intersection (enemies in every arm, so the middle is the dangerous part), and the north tunnel leads
// through a narrow door into The Drainkeeper's cistern chamber. Raised concrete walkways run along shallow sewage
// channels (0.35 m lower: you can step down into the water and back out; enemies keep to the walkways and cross
// on grate bridges). Pure data (no Babylon): sim uses the boxes, render/sewers/SewerView draws the same spec.
import { v3 } from './math';
import type { Box, BoxKind, MapData, Rect, Territory } from './mapData';
import type { R4 } from './factory';

/** Balancing knobs (Dainis: "keep guards, boss health and difficulty configurable"). */
export const SEWERS = {
  /** how many of the guard posts in `guards` are used (max = the list length) */
  guards: 7,
  /** The Drainkeeper's health (The Foreman: BOSS_TUNING.foreman) */
  bossHp: 820, // v1.198.0 (was 320)
  /** health multiplier for every guard */
  guardHp: 1,
};
export const SEWER_TAGS = { guard: 'sguard', boss: 'drainkeeper' } as const;
/** channel bed height (walkways are at 0) */
export const WATER_BED = -0.35;
/** water surface height (drawn) */
export const WATER_Y = -0.12;

export type SRoom = 'arm' | 'hub' | 'chamber' | 'nook' | 'door';
export interface SFloor { r: R4; room: SRoom; ceil: number }
/** A vaulted tunnel: axis 'x' (runs west-east) or 'z'; a0..a1 along, w0..w1 across; spring at `hw`, crown at `hc`. */
export interface STunnel { axis: 'x' | 'z'; a0: number; a1: number; w0: number; w1: number; hw: number; hc: number;
  /** what each end meets: 'wall' (dead end: cap) or a height (bigger room: the face above the arch up to it) */
  end0: 'wall' | number; end1: 'wall' | number }
export type SPropKind = 'barrels' | 'barrel' | 'crates' | 'pallets' | 'cabinet' | 'pump' | 'pipe' | 'pillar' | 'bags' | 'generator' | 'valvebox';
export interface SProp { kind: SPropKind; r: R4; h: number; yaw?: number }
export interface Sewers {
  floors: SFloor[];
  /** lowered water channels (walkways are the floors minus these; bridges are cut out of them) */
  channels: { r: R4; flow: 'x+' | 'x-' | 'z+' | 'z-' }[];
  bridges: R4[];
  tunnels: STunnel[];
  /** the cistern pool in the boss chamber (also lowered water) */
  pool: R4;
  props: SProp[];
  /** wall pipes (visual, high or flush on the wall): from a to b at height y, radius r */
  pipes: { a: [number, number]; b: [number, number]; y: number; r: number; rust?: boolean }[];
  /** round drainage openings in the walls (visual): centre x/z on the wall face, facing n, y = centre height; `pour` = water falls out */
  drains: { x: number; z: number; n: [number, number]; y: number; r: number; pour: boolean }[];
  /** maintenance ladders on walls (visual): bottom at x/z, facing n (into the room), top height */
  ladders: { x: number; z: number; n: [number, number]; top: number }[];
  /** wall lamps: position on the wall, facing n; colour; state */
  lamps: { x: number; z: number; y: number; n: [number, number]; col: 'yellow' | 'green'; state: 'on' | 'flicker' | 'off' }[];
  /** loose rubbish (visual): [x, z, kind 0 bag · 1 bottle · 2 debris · 3 broken plank · 4 can, seed] */
  litter: [number, number, number, number][];
  spawn: { x: number; z: number; yaw: number };
  guards: { kind: 'scavenger' | 'bandit' | 'elite'; x: number; z: number; route: [number, number][] }[];
  boss: { x: number; z: number };
  chamber: R4;
  cases: [number, number, 'mid' | 'high', 'crate' | 'barrel'][];
  loot: [number, number, number, 'mid' | 'high'][];
  /** bounds of everything (for the map size and the wall grid) */
  bounds: R4;
}

export function sewerSpec(): Sewers {
  const ARM = 2.6, HUB = 5.2, CH = 6.0, NOOK = 2.6;
  const chamber: R4 = [-12, 21, 12, 40];
  return {
    floors: [
      { r: [-2.4, 20, 2.4, 21], room: 'door', ceil: 2.6 },
      { r: [-7, -7, 7, 7], room: 'hub', ceil: HUB },
      { r: chamber, room: 'chamber', ceil: CH },
      { r: [-32, -15, -24, -4.5], room: 'nook', ceil: NOOK }, // where you arrive
      { r: [25, 4.5, 32, 11], room: 'nook', ceil: NOOK },
      { r: [-12, -31, -4.5, -24], room: 'nook', ceil: NOOK },
      { r: [-32, -4.5, -7, 4.5], room: 'arm', ceil: ARM },
      { r: [7, -4.5, 32, 4.5], room: 'arm', ceil: ARM },
      { r: [-4.5, -31, 4.5, -7], room: 'arm', ceil: ARM },
      { r: [-4.5, 7, 4.5, 20], room: 'arm', ceil: ARM },
    ],
    channels: [
      { r: [-32, -1.1, -7, 1.1], flow: 'x+' }, { r: [7, -1.1, 32, 1.1], flow: 'x-' },
      { r: [-1.1, -31, 1.1, -7], flow: 'z+' }, { r: [-1.1, 7, 1.1, 18.5], flow: 'z-' },
    ],
    bridges: [[-17, -1.1, -15, 1.1], [17, -1.1, 19, 1.1], [-1.1, -19, 1.1, -17], [-1.1, 12, 1.1, 14]],
    tunnels: [
      { axis: 'x', a0: -32, a1: -7, w0: -4.5, w1: 4.5, hw: ARM, hc: 4.4, end0: 'wall', end1: HUB },
      { axis: 'x', a0: 7, a1: 32, w0: -4.5, w1: 4.5, hw: ARM, hc: 4.4, end0: HUB, end1: 'wall' },
      { axis: 'z', a0: -31, a1: -7, w0: -4.5, w1: 4.5, hw: ARM, hc: 4.4, end0: 'wall', end1: HUB },
      { axis: 'z', a0: 7, a1: 20, w0: -4.5, w1: 4.5, hw: ARM, hc: 4.4, end0: HUB, end1: 'wall' },
    ],
    pool: [-4, 27, 4, 33.5],
    props: [
      // intersection: four thick pillars (cover from every arm)
      { kind: 'pillar', r: [-5.2, -5.2, -4.2, -4.2], h: HUB }, { kind: 'pillar', r: [4.2, -5.2, 5.2, -4.2], h: HUB },
      { kind: 'pillar', r: [-5.2, 4.2, -4.2, 5.2], h: HUB }, { kind: 'pillar', r: [4.2, 4.2, 5.2, 5.2], h: HUB },
      { kind: 'barrels', r: [5.4, -6.8, 6.8, -5.6], h: 0.95 },
      // west arm (your side): cover along the outer walls
      { kind: 'crates', r: [-21.6, 3.5, -20.2, 4.45], h: 1.1 },
      { kind: 'barrels', r: [-12.8, -4.45, -11.4, -3.45], h: 0.95 },
      { kind: 'cabinet', r: [-27.2, 4.0, -25.4, 4.45], h: 1.9 },
      { kind: 'pallets', r: [-30.9, -14.6, -29.7, -13.6], h: 0.6 },
      // v1.179.0 (Dainis: "in the sewers there's no cover — put a box somewhere to hide behind"): more cover from the
      // arrival pocket to the hub
      { kind: 'crates', r: [-27.0, -6.9, -25.6, -5.7], h: 1.1 }, // at the pocket's mouth: peek out at the tunnel
      { kind: 'crates', r: [-17.9, -4.45, -16.7, -3.4], h: 1.1 }, // by the west bridge (south walkway)
      { kind: 'barrels', r: [-25.1, 3.45, -23.9, 4.45], h: 0.95 }, // next to the cabinet (north walkway)
      { kind: 'bags', r: [-6.95, 1.5, -5.15, 2.7], h: 0.7 }, // sandbags at the west arm's mouth into the hub
      { kind: 'bags', r: [5.15, -2.7, 6.95, -1.5], h: 0.7 }, // and at the east arm's mouth
      // east arm
      { kind: 'pipe', r: [10.5, -4.45, 14.5, -3.25], h: 1.2, yaw: 0 }, // a fallen drainage pipe section
      { kind: 'cabinet', r: [21.4, 4.0, 23.2, 4.45], h: 1.9 },
      { kind: 'barrels', r: [24.2, -4.45, 25.6, -3.45], h: 0.95 },
      { kind: 'generator', r: [26.2, 9.6, 28.8, 10.9], h: 1.3 },
      // south arm
      { kind: 'crates', r: [-4.45, -14.4, -3.4, -13.0], h: 1.1 },
      { kind: 'valvebox', r: [3.4, -26.4, 4.45, -24.6], h: 1.4 },
      { kind: 'bags', r: [2.6, -10.6, 4.4, -9.4], h: 0.7 },
      { kind: 'pump', r: [-11.6, -26.5, -10.2, -24.6], h: 1.2 },
      // north arm
      { kind: 'barrels', r: [-4.45, 15.6, -3.45, 17.0], h: 0.95 },
      { kind: 'pallets', r: [3.4, 9.0, 4.45, 10.4], h: 0.6 },
      { kind: 'crates', r: [3.4, 15.4, 4.45, 16.8], h: 1.1 }, // v1.179.0: cover on the way to the chamber
      // the cistern chamber: pillars around the pool + junk to hide behind
      { kind: 'pillar', r: [-9.0, 24.0, -7.4, 25.6], h: CH }, { kind: 'pillar', r: [7.4, 24.0, 9.0, 25.6], h: CH },
      { kind: 'pillar', r: [-9.0, 34.6, -7.4, 36.2], h: CH }, { kind: 'pillar', r: [7.4, 34.6, 9.0, 36.2], h: CH },
      { kind: 'generator', r: [-11.6, 29.2, -10.2, 32.2], h: 1.4 },
      { kind: 'valvebox', r: [10.4, 28.8, 11.6, 31.0], h: 1.6 },
      { kind: 'crates', r: [-6.2, 38.4, -4.4, 39.6], h: 1.1 },
      { kind: 'barrels', r: [4.2, 38.4, 5.6, 39.6], h: 0.95 },
    ],
    pipes: [
      { a: [-32, -4.25], b: [-7, -4.25], y: 2.35, r: 0.16, rust: true }, { a: [-32, 4.25], b: [-7, 4.25], y: 2.1, r: 0.22 },
      { a: [7, 4.25], b: [32, 4.25], y: 2.35, r: 0.16 }, { a: [7, -4.25], b: [32, -4.25], y: 1.9, r: 0.28, rust: true },
      { a: [-4.25, -31], b: [-4.25, -7], y: 2.3, r: 0.2, rust: true }, { a: [4.25, -31], b: [4.25, -7], y: 2.2, r: 0.14 },
      { a: [-4.25, 7], b: [-4.25, 20], y: 2.3, r: 0.18 }, { a: [4.25, 7], b: [4.25, 20], y: 2.05, r: 0.24, rust: true },
      { a: [-11.7, 21], b: [-11.7, 40], y: 4.6, r: 0.35, rust: true }, { a: [11.7, 21], b: [11.7, 40], y: 4.2, r: 0.3 },
      { a: [-12, 39.7], b: [12, 39.7], y: 5.0, r: 0.4, rust: true },
      { a: [-7, 6.75], b: [7, 6.75], y: 4.6, r: 0.3 }, { a: [-6.75, -7], b: [-6.75, 7], y: 4.3, r: 0.25, rust: true },
    ],
    drains: [
      { x: -32, z: 0, n: [1, 0], y: 0.55, r: 0.85, pour: true }, { x: 32, z: 0, n: [-1, 0], y: 0.55, r: 0.85, pour: true },
      { x: 0, z: -31, n: [0, 1], y: 0.55, r: 0.85, pour: true },
      { x: 0, z: 40, n: [0, -1], y: 1.4, r: 1.2, pour: true }, // into the cistern pool
      { x: -12, z: 37, n: [1, 0], y: 1.2, r: 0.6, pour: false }, { x: 12, z: 24, n: [-1, 0], y: 1.2, r: 0.6, pour: false },
      { x: -7, z: -5.6, n: [1, 0], y: 3.6, r: 0.5, pour: false }, { x: 7, z: 5.6, n: [-1, 0], y: 3.6, r: 0.5, pour: false },
    ],
    ladders: [
      { x: -31.95, z: 3.2, n: [1, 0], top: ARM + 1.6 }, { x: 31.95, z: -3.2, n: [-1, 0], top: ARM + 1.6 },
      { x: 3.0, z: -30.95, n: [0, 1], top: ARM + 1.6 }, { x: 9.0, z: 39.95, n: [0, -1], top: CH },
      { x: -28.2, z: -14.95, n: [0, 1], top: NOOK + 1.6 }, // in your arrival pocket: the shaft you climbed down
    ],
    lamps: [
      { x: -28, z: -4.5, y: 2.15, n: [0, -1], col: 'yellow', state: 'on' }, // pocket (safe, lit)
      { x: -20, z: 4.5, y: 2.2, n: [0, -1], col: 'green', state: 'flicker' },
      { x: -12, z: -4.5, y: 2.2, n: [0, 1], col: 'yellow', state: 'off' },
      { x: -7, z: -2.2, y: 3.2, n: [1, 0], col: 'yellow', state: 'on' }, // hub: lit from two sides
      { x: 7, z: 2.2, y: 3.2, n: [-1, 0], col: 'green', state: 'flicker' },
      { x: 2.2, z: -7, y: 3.2, n: [0, 1], col: 'yellow', state: 'off' },
      { x: 14, z: 4.5, y: 2.2, n: [0, -1], col: 'yellow', state: 'flicker' },
      { x: 28, z: 11, y: 2.1, n: [0, -1], col: 'green', state: 'on' },
      { x: -4.5, z: -20, y: 2.2, n: [1, 0], col: 'yellow', state: 'on' },
      { x: -8, z: -24, y: 2.1, n: [0, -1], col: 'green', state: 'off' },
      { x: 4.5, z: 13, y: 2.2, n: [-1, 0], col: 'green', state: 'flicker' },
      { x: -12, z: 26, y: 3.6, n: [1, 0], col: 'yellow', state: 'on' }, { x: 12, z: 35, y: 3.6, n: [-1, 0], col: 'yellow', state: 'flicker' },
      { x: -6, z: 40, y: 3.8, n: [0, -1], col: 'green', state: 'on' }, { x: 6, z: 21, y: 3.6, n: [0, 1], col: 'green', state: 'off' },
    ],
    litter: [
      [-30.2, -7.2, 0, 1], [-25.8, -13.8, 1, 2], [-23, 3.8, 0, 3], [-18.4, -3.9, 2, 4], [-9.4, 3.6, 1, 5], [-14, -2.2, 4, 6],
      [-6, 2.4, 2, 7], [3.4, -2.2, 3, 8], [6.2, 5.9, 0, 9], [-5.6, -6.1, 1, 10],
      [9.2, 3.9, 2, 11], [15.6, -2.2, 0, 12], [20.4, 2.6, 4, 13], [29.6, 6.3, 3, 14], [30.4, -3.6, 0, 15], [26.4, 2.2, 1, 16],
      [-3.6, -11.2, 1, 17], [3.6, -15.6, 2, 18], [-2.4, -21.3, 0, 19], [2.6, -28.6, 4, 20], [-9.4, -25.4, 3, 21], [-6.2, -30, 0, 22],
      [-3.4, 9.6, 2, 23], [2.4, 17.2, 0, 24], [3.6, 15.2, 1, 25],
      [-10.8, 23.2, 0, 26], [-2.4, 25.2, 2, 27], [6.4, 26.2, 4, 28], [10.6, 37.4, 0, 29], [-3.2, 37.2, 3, 30], [2.6, 36.2, 1, 31], [-9.6, 33.4, 2, 32],
    ],
    spawn: { x: -28, z: -12.5, yaw: 0 }, // facing north: the corner of the pocket hides you from the tunnel
    guards: [
      { kind: 'bandit', x: -11, z: 3.2, route: [[-11, 3.2], [-19, 3.2]] },
      { kind: 'scavenger', x: 3.2, z: 3.2, route: [[3.2, 3.2], [-3.2, 3.2], [-3.2, -3.2], [3.2, -3.2]] },
      { kind: 'bandit', x: 12, z: -2.8, route: [[12, -2.8], [21, -2.8]] },
      { kind: 'scavenger', x: 28.5, z: 8, route: [[28.5, 8], [27, 2.8]] },
      { kind: 'bandit', x: 2.8, z: -13, route: [[2.8, -13], [2.8, -22]] },
      { kind: 'scavenger', x: -8, z: -27.5, route: [[-8, -27.5], [-2.8, -25]] },
      { kind: 'elite', x: -2.8, z: 11, route: [[-2.8, 11], [-2.8, 17]] },
      { kind: 'scavenger', x: -20, z: -2.8, route: [[-20, -2.8], [-12, -2.8]] },
    ],
    boss: { x: 0, z: 36.5 },
    chamber,
    cases: [
      [-3.6, -29.6, 'mid', 'crate'], [30.7, 9.8, 'high', 'crate'], [25.8, 10.1, 'mid', 'barrel'],
      [-10.8, -29.9, 'mid', 'crate'], [-10.7, 38.7, 'high', 'crate'], [10.7, 38.7, 'high', 'crate'], [-10.9, 22.1, 'mid', 'barrel'],
    ],
    loot: [
      [-30.6, -11.2, 0, 'mid'], [-24.6, -3.3, 0, 'mid'], [-8.6, 2.9, 0, 'mid'], [6.1, -3.2, 0, 'mid'],
      [20.6, 3.5, 0, 'mid'], [3.4, -27.8, 0, 'mid'], [-6.2, -27, 0, 'mid'], [9.6, 22.4, 0, 'high'], [-5.6, 34.6, 0, 'high'],
    ],
    bounds: [-34, -33, 34, 42],
  };
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: BoxKind): Box =>
  ({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), kind });

/** Rect minus holes (axis-aligned) → disjoint rects. */
export function subtract(r: R4, holes: R4[]): R4[] {
  let out: R4[] = [r];
  for (const h of holes) {
    const next: R4[] = [];
    for (const a of out) {
      if (h[0] >= a[2] || h[2] <= a[0] || h[1] >= a[3] || h[3] <= a[1]) { next.push(a); continue; }
      const x0 = Math.max(a[0], h[0]), x1 = Math.min(a[2], h[2]);
      if (a[0] < x0) next.push([a[0], a[1], x0, a[3]]);
      if (x1 < a[2]) next.push([x1, a[1], a[2], a[3]]);
      if (a[1] < h[1]) next.push([x0, a[1], x1, h[1]]);
      if (h[3] < a[3]) next.push([x0, h[3], x1, a[3]]);
    }
    out = next;
  }
  return out;
}

/** The water areas: channels minus bridges, plus the cistern pool. */
export function waterRects(s: Sewers): R4[] {
  return [...s.channels.flatMap((c) => subtract(c.r, s.bridges)), s.pool];
}

/** 0.5 m occupancy grid of the floor (shared by the walls, the renderer and the tests). */
export const GRID = 0.5;
export function floorGrid(s: Sewers) {
  const [bx0, bz0, bx1, bz1] = s.bounds, nx = Math.round((bx1 - bx0) / GRID), nz = Math.round((bz1 - bz0) / GRID);
  const room = new Int16Array(nx * nz).fill(-1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = bx0 + (i + 0.5) * GRID, z = bz0 + (j + 0.5) * GRID;
    const k = s.floors.findIndex((f) => x > f.r[0] && x < f.r[2] && z > f.r[1] && z < f.r[3]);
    room[j * nx + i] = k;
  }
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= nz ? -1 : room[j * nx + i]);
  return { nx, nz, x0: bx0, z0: bz0, room, at };
}

/** Collision boxes of the whole sewer. */
export function sewerBoxes(s: Sewers): Box[] {
  const out: Box[] = [];
  const water = waterRects(s);
  // floors: walkways at 0, water channels lower
  for (const f of s.floors) for (const r of subtract(f.r, water)) out.push(B(r[0], -1, r[1], r[2], 0, r[3], 'floor'));
  for (const r of water) out.push(B(r[0], -1, r[1], r[2], WATER_BED, r[3], 'floor'));
  // ceilings (arrows stick in them)
  for (const f of s.floors) out.push(B(f.r[0], f.ceil, f.r[1], f.r[2], f.ceil + 0.5, f.r[3], 'hidden'));
  // walls: every non-floor cell within 1 m of the floor, merged into boxes (greedy runs, then stacked rows)
  const G = floorGrid(s), near = (i: number, j: number) => { for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) if (G.at(i + di, j + dj) >= 0) return true; return false; };
  const solid = new Uint8Array(G.nx * G.nz);
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) if (G.at(i, j) < 0 && near(i, j)) solid[j * G.nx + i] = 1;
  const runs = new Map<string, [number, number, number, number]>(); // "i0,i1" → open box [i0, i1, j0, j1]
  const flush = (key: string) => { const [i0, i1, j0, j1] = runs.get(key)!; out.push(B(G.x0 + i0 * GRID, -1, G.z0 + j0 * GRID, G.x0 + (i1 + 1) * GRID, 7.5, G.z0 + (j1 + 1) * GRID, 'wall')); runs.delete(key); };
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
  // props (cover)
  for (const p of s.props) out.push(B(p.r[0], 0, p.r[1], p.r[2], p.h, p.r[3], 'prop'));
  return out;
}

const rect = (r: R4, y0 = 0, y1 = 3): Rect => ({ min: v3(r[0], y0, r[1]), max: v3(r[2], y1, r[3]) });
const terr = (r: R4): Territory => ({ center: v3((r[0] + r[2]) / 2, 0, (r[1] + r[3]) / 2), radius: Math.hypot(r[2] - r[0], r[3] - r[1]) / 2, rect: rect(r) });

/** The sewers as a raid map. No extraction zones: clearing it extracts you. */
export function buildSewersMap(): MapData {
  const s = sewerSpec(), boxes = sewerBoxes(s);
  const containers: MapData['containers'] = [], lootPoints: MapData['lootPoints'] = [];
  for (const [x, z, tier, kind] of s.cases) {
    const b = kind === 'barrel' ? B(x - 0.36, 0, z - 0.36, x + 0.36, 1.05, z + 0.36, 'container') : B(x - 0.45, 0, z - 0.45, x + 0.45, 0.9, z + 0.45, 'container');
    boxes.push(b);
    containers.push({ pos: v3(x, b.max.y, z), box: b, tier, kind });
  }
  for (const [x, z, y, tier] of s.loot) lootPoints.push({ pos: v3(x, y, z), tier });
  const [bx0, bz0, bx1, bz1] = s.bounds;
  // the nav grid is centred on 0: make it cover the bounds both ways
  const W = 2 * Math.max(-bx0, bx1) + 2, D = 2 * Math.max(-bz0, bz1) + 2;
  const ch: R4 = [s.chamber[0] + 0.4, s.chamber[1] + 0.4, s.chamber[2] - 0.4, s.chamber[3] - 0.4];
  const none = undefined as any; // the main map's districts don't exist here
  return {
    name: 'Abandoned Sewers', size: { w: W, d: D }, boxes,
    spawns: [{ slot: 0, name: 'Maintenance shaft', side: 'south', pos: v3(s.spawn.x, 0, s.spawn.z), yaw: s.spawn.yaw }],
    extracts: [], areas: [], roads: [], containers, lootPoints,
    targetSpawn: { pos: v3(0, 0, 0), yaw: 0 },
    aiAnchors: [],
    territories: { sewers: terr([bx0, bz0, bx1, s.chamber[1] - 0.6]), drainkeeper: terr(ch) },
    coverPoints: [v3(-8.2, 0, 26.6), v3(8.2, 0, 26.6), v3(-8.2, 0, 33.6), v3(8.2, 0, 33.6), v3(-5.6, 0, 5.6), v3(5.6, 0, -5.6)],
    ramps: [], zones: {},
    park: none, rec: none, district: none, crash: none, garage: none, depot: none, depot2: none, whProps: none,
    military: none, construction: none, vegetation: none, clutter: none,
    sewers: s,
    // enemies never walk into the water (they cross on the bridges)
    aiBlock: waterRects(s).map((r) => rect([r[0] - 0.35, r[1] - 0.35, r[2] + 0.35, r[3] + 0.35])),
    dungeon: { id: 'sewers', guardTag: SEWER_TAGS.guard, bossTag: SEWER_TAGS.boss },
  };
}
