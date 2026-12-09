// ABANDONED CITY CLUTTER (v1.139.0, Dainis: "it must look like an abandoned world — things lying about, cover to
// jump over and hide behind, grass growing on the buildings"). Pure: no Babylon, unit-tested (tests/clutter.test.ts),
// drawn by render/clutter/ClutterView.ts. Three layers:
//   • COVER groups (solid, collision 'prop'): oil drums, a drum on its side, tyre stacks, cardboard-box stacks, pallet
//     stacks and plain wooden crates in small natural mixes (like the reference: a tree, two rocks, two drums, two
//     crates). Waist-high = crouch cover, stacks = standing cover. Never red/yellow paint (= breakable crates only).
//   • LITTER (soft, no collision): newspapers, cans, bottles, flattened cardboard, trash bags and rubbish heaps on
//     pavements, the car park, road edges, the grass and the footpaths — every piece placed and turned on its own.
//   • OVERGROWTH on every building: ivy climbing from the ground, vines hanging from the roof edge, damp moss patches
//     at the foot of the walls (each one its own shape) and weeds along the wall base. Each piece is checked against
//     the real wall (collision boxes) so nothing hangs across a door, a window or the air.
import type { Box } from './mapData';
import { v3 } from './math';
import { rng, type Tuft } from './vegetation';
import { WALK_H } from './district';

type R2 = [number, number, number, number];
export type CoverKind = 'drum' | 'drumSide' | 'tyres' | 'boxes' | 'pallets' | 'crate';
export interface Cover { kind: CoverKind; x: number; z: number; yaw: number; seed: number; n: number; s: number; col: number; y: number }
export type LitterKind = 'paper' | 'can' | 'bottle' | 'card' | 'bag' | 'box' | 'leaves';
export interface Litter { kind: LitterKind; x: number; z: number; y: number; yaw: number; tilt: number; s: number; seed: number }
/** Climbing ivy (from the ground) or a hanging vine (from the roof edge) on a wall face. */
export interface Ivy { x: number; z: number; nx: number; nz: number; y0: number; y1: number; w: number; seed: number; hang: boolean; plane: number }
/** Damp moss patch at the foot of a wall (irregular, its own shape). */
export interface Stain { x: number; z: number; nx: number; nz: number; w: number; h: number; seed: number; off: number; /** water streak hanging from the roof edge (y0 = its bottom) instead of damp at the foot */ top?: number }
export interface Clutter { cover: Cover[]; litter: Litter[]; ivy: Ivy[]; stains: Stain[]; tufts: Tuft[]; boxes: Box[]; dropped: { what: string; x: number; z: number; why: string }[] }

/** Cover sizes: [half x, height, half z] of the collision box (before yaw). */
export const DRUM = { r: 0.3, h: 0.9 };
export const TYRE = { r: 0.38, h: 0.24 };
export const CBOX = 0.5; // one cardboard box (cube side)
export const PALLET = { hw: 0.6, hl: 0.5, h: 0.15 };
/** Drum paints (index): blue, green, grey, white, brown rust — never red or yellow (those mean "breakable"). */
export const DRUM_COL: [number, number, number][] = [[0.42, 0.62, 1.05], [0.46, 0.82, 0.42], [0.72, 0.74, 0.78], [1.05, 1.04, 1.0], [0.72, 0.5, 0.38], [0.36, 0.5, 0.78]];

/** A building whose outside walls get overgrowth: footprint + roof-edge height. */
export interface Bldg { r: R2; h: number; name: string; /** how far the drawn wall skin stands off the collision wall (main warehouse cladding ≈ 12 cm) */ skin?: number }
export interface ClutterCtx {
  boxes: Box[];
  walks: R2[]; roads: R2[]; entries: R2[]; lot: R2;
  /** no solid cover here (roads, driveways, compounds, exits, the door gap); litter may still lie on roads */
  noCover: R2[];
  /** nothing at all here (exits, compound interiors that have their own dressing) */
  noLitter: R2[];
  keep: [number, number, number][];
  buildings: Bldg[];
  /** dirt footpaths (centre lines + width) — cover keeps off them, litter may lie on them */
  paths: { pts: [number, number][]; w: number }[];
  size: { w: number; d: number };
  /** city trees [x, z, crown radius]: fallen leaves under them */
  trees?: [number, number, number][];
  /** street lamps [x, z]: weeds at their foot */
  lamps?: [number, number][];
  /** forest edge (z): north of it is the ancient forest — no rubbish in there, only along the trails' start */
  forestZ: number;
  /** v1.204.0: wall strips covered by scrap sheets / boarded windows (sim/occupied) — no ivy there */
  wallKeep?: R2[];
}

const inR = (q: R2, x: number, z: number, m = 0) => x > q[0] - m && x < q[2] + m && z > q[1] - m && z < q[3] + m;
const boxD = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));

export function buildClutter(ctx: ClutterCtx): Clutter {
  const C: Clutter = { cover: [], litter: [], ivy: [], stains: [], tufts: [], boxes: [], dropped: [] };
  const solid = ctx.boxes.filter((b) => b.kind !== 'floor' && b.kind !== 'foliage' && b.max.y > 0.05 && !(b.max.x - b.min.x > 60 || b.max.z - b.min.z > 60));
  // spatial hash of solids (2 m cells) — thousands of checks
  const CELL = 2, grid = new Map<number, Box[]>();
  const keyOf = (i: number, j: number) => (i + 500) * 1000 + (j + 500);
  const addG = (b: Box) => {
    for (let i = Math.floor(b.min.x / CELL); i <= Math.floor(b.max.x / CELL); i++) for (let j = Math.floor(b.min.z / CELL); j <= Math.floor(b.max.z / CELL); j++) {
      const k = keyOf(i, j); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(b);
    }
  };
  for (const b of solid) addG(b);
  const near = (x: number, z: number, r: number) => {
    const out = new Set<Box>();
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) for (const b of grid.get(keyOf(i, j)) ?? []) out.add(b);
    return out;
  };
  const segs: [number, number, number, number, number][] = [];
  for (const p of ctx.paths) for (let i = 0; i < p.pts.length - 1; i++) segs.push([p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1], p.w / 2]);
  const pathD = (x: number, z: number) => {
    let d = 1e9;
    for (const [ax, az, bx, bz, hw] of segs) {
      const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t) - hw);
    }
    return d;
  };
  const HW = ctx.size.w / 2 - 1.5, HD = ctx.size.d / 2 - 1.5;
  /** Height of the ground the piece lies on (pavement top, asphalt, grass). */
  const groundY = (x: number, z: number) => ctx.walks.some((w) => inR(w, x, z)) ? WALK_H : ctx.roads.some((w) => inR(w, x, z)) || ctx.entries.some((w) => inR(w, x, z)) || inR(ctx.lot, x, z) ? 0.02 : pathD(x, z) < 0 ? 0.04 : 0;
  /** Is there a solid box over this ground spot (litter would be inside it)? */
  const covered = (x: number, z: number, r: number) => { for (const b of near(x, z, r + 0.1)) if (b.min.y < 0.6 && boxD(b, x, z) < r) return true; return false; };

  // ------------------------------------------------------------------ COVER groups
  const mine: Box[] = [];
  /** footprint check for one cover piece: r = radius, gap = walkable gap to other solids (own group excluded) */
  const fits = (what: string, x: number, z: number, r: number, gap: number, own: Box[]) => {
    let why = '';
    if (Math.abs(x) > HW - r || Math.abs(z) > HD - r) why = 'edge';
    else if (z > ctx.forestZ) why = 'forest';
    else if (ctx.noCover.some((q) => inR(q, x, z, r + 0.4))) why = 'clear';
    else if (ctx.walks.some((q) => inR(q, x, z, r + 0.15))) why = 'walk';
    else if (ctx.keep.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr + r)) why = 'keep';
    else if (pathD(x, z) < r + 0.6) why = 'path';
    else {
      for (const b of near(x, z, r + gap + 0.5)) if (!own.includes(b) && b.max.y > 0.12 && boxD(b, x, z) < r + gap) { why = `box ${b.kind}`; break; }
      if (!why) for (const b of mine) if (!own.includes(b) && boxD(b, x, z) < r + gap) { why = 'cover'; break; }
      if (!why) for (const b of own) if (boxD(b, x, z) < r * 0.85) { why = 'own'; break; }
    }
    if (why) C.dropped.push({ what, x, z, why });
    return !why;
  };
  const place = (cv: Cover, r: number, gap: number, own: Box[], bx: Box) => {
    if (!fits(cv.kind, cv.x, cv.z, r, gap, own)) return false;
    C.cover.push(cv); C.boxes.push(bx); mine.push(bx); own.push(bx);
    return true;
  };
  const sq = (x: number, z: number, hx: number, hz: number, y1: number, y0 = 0): Box => ({ min: v3(x - hx, y0, z - hz), max: v3(x + hx, y1, z + hz), kind: 'prop' });
  /** A cover group around (gx, gz): 2–5 pieces from one template, turned by `yaw`. */
  const group = (gx: number, gz: number, R: () => number, tpl: number) => {
    const yaw = R() * Math.PI * 2, c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (a: number, b: number): [number, number] => [gx + a * c - b * s, gz + a * s + b * c];
    const own: Box[] = [];
    const col = () => (R() * DRUM_COL.length) | 0, seed = () => (R() * 1e6) | 0;
    const drum = (a: number, b: number) => { const [x, z] = P(a, b); return place({ kind: 'drum', x, z, yaw: R() * 6.3, seed: seed(), n: 1, s: 1, col: col(), y: 0 }, DRUM.r, 1.0, own, sq(x, z, DRUM.r * 0.92, DRUM.r * 0.92, DRUM.h)); };
    const drumSide = (a: number, b: number) => { // lying on its side, axis along the group's yaw (+ a little)
      const [x, z] = P(a, b), y2 = yaw + (R() - 0.5) * 0.6, hl = DRUM.h / 2, ex = Math.abs(Math.cos(y2)) * DRUM.r + Math.abs(Math.sin(y2)) * hl, ez = Math.abs(Math.sin(y2)) * DRUM.r + Math.abs(Math.cos(y2)) * hl;
      return place({ kind: 'drumSide', x, z, yaw: y2, seed: seed(), n: 1, s: 1, col: col(), y: 0 }, Math.max(ex, ez), 1.0, own, sq(x, z, ex * 0.92, ez * 0.92, DRUM.r * 2));
    };
    const crate = (a: number, b: number, sz: number) => { const [x, z] = P(a, b), h = sz / 2, ey = yaw % (Math.PI / 2), e = h * (Math.abs(Math.cos(ey)) + Math.abs(Math.sin(ey)));
      return place({ kind: 'crate', x, z, yaw, seed: seed(), n: 1, s: sz, col: col(), y: 0 }, e, 1.0, own, sq(x, z, e * 0.9, e * 0.9, sz)); };
    const tyres = (a: number, b: number, n: number) => { const [x, z] = P(a, b); return place({ kind: 'tyres', x, z, yaw: R() * 6.3, seed: seed(), n, s: 1, col: 0, y: 0 }, TYRE.r, 1.0, own, sq(x, z, TYRE.r * 0.9, TYRE.r * 0.9, n * TYRE.h)); };
    const boxes = (a: number, b: number, n: number) => { const [x, z] = P(a, b), e = CBOX * 0.72; return place({ kind: 'boxes', x, z, yaw: yaw + (R() - 0.5) * 0.5, seed: seed(), n, s: 1, col: 0, y: 0 }, e, 1.0, own, sq(x, z, e * 0.92, e * 0.92, n * CBOX * 0.98)); };
    const pallets = (a: number, b: number, n: number) => { const [x, z] = P(a, b), y2 = Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2) + (R() - 0.5) * 0.3, e = Math.max(PALLET.hw, PALLET.hl) * (Math.abs(Math.cos(y2 % (Math.PI / 2))) + Math.abs(Math.sin(y2 % (Math.PI / 2))));
      return place({ kind: 'pallets', x, z, yaw: y2, seed: seed(), n, s: 1, col: 0, y: 0 }, e * 0.85, 1.0, own, sq(x, z, e * 0.8, e * 0.8, n * PALLET.h + (n >= 3 ? CBOX : 0))); };
    switch (tpl) {
      case 0: drum(0, 0); drum(0.66, 0.12); crate(1.65, -0.1, 1.1); crate(-0.95, 0.45, 0.8); break; // the reference: two drums + two crates
      case 1: drum(0, 0); drum(0.64, 0.05); drum(0.3, 0.6); drumSide(-1.2, -0.3); break; // three drums + one knocked over
      case 2: tyres(0, 0, 3 + ((R() * 3) | 0)); tyres(0.85, 0.2, 2); tyres(-0.4, 0.95, 1); break; // tyre stacks
      case 3: boxes(0, 0, 3); boxes(0.82, 0.1, 2); boxes(0.3, 0.85, 1); break; // cardboard boxes
      case 4: pallets(0, 0, 3 + ((R() * 4) | 0)); drum(1.25, 0.2); crate(0.2, 1.25, 0.8); break; // pallets + a drum
      case 5: crate(0, 0, 1.1); crate(1.25, 0.05, 1.1); drumSide(0.6, 1.25); boxes(-1.05, 0.2, 2); break; // crates + rubbish
      default: drum(0, 0); tyres(0.9, 0.3, 2); boxes(-0.9, 0.2, 2); break;
    }
  };

  // where cover groups go: bands round the buildings + yards, the car park, the grass beside the roads, the park and
  // recreation edges. Seeded, at least 9 m apart; each piece must leave a walkable gap (1 m) to everything else.
  const spots: [number, number, number][] = []; // x, z, template
  const R = rng(912031);
  const zones: [R2, number][] = [ // rect, how many groups to try for
    [[-33, -45, 33, -31], 12], // car park
    [[-31, -30, 31, 24], 12], // round the main warehouse (the building itself is solid, so only the band outside counts)
    [[-80, -46, -46, -10], 7], // Warehouse 1 surroundings
    [[-40, 26, -4, 66], 7], // Warehouse 2 surroundings
    [[-80, 8, -40, 74], 5], // outside the military fence
    [[44, -50, 80, -6], 5], // round the repair garage
    [[42, 8, 80, 46], 4], // round the crash site
    [[-30, -76, 76, -56], 8], // south: recreation area edges
    [[-28, 18, 34, 46], 6], // the park
    [[-80, -14, -44, 8], 5], [[44, -6, 80, 8], 4], // west / east road ends
  ];
  for (const [r, n] of zones) {
    let made = 0;
    for (let t = 0; t < n * 30 && made < n; t++) {
      const x = r[0] + R() * (r[2] - r[0]), z = r[1] + R() * (r[3] - r[1]);
      if (spots.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 7.5)) continue;
      const before = C.cover.length;
      group(x, z, R, (R() * 7) | 0);
      // a group of one lonely piece looks placed by accident: keep only groups of 2+
      if (C.cover.length - before >= 2) { spots.push([x, z, 0]); made++; for (const b of C.boxes.slice(before)) addG(b); }
      else while (C.cover.length > before) { C.cover.pop(); const b = C.boxes.pop()!; mine.splice(mine.indexOf(b), 1); }
    }
  }

  // ------------------------------------------------------------------ LITTER
  const LR = rng(553311);
  const litterAt = (kind: LitterKind, x: number, z: number, s = 1) => {
    if (Math.abs(x) > HW || Math.abs(z) > HD) return;
    if (ctx.noLitter.some((q) => inR(q, x, z)) || covered(x, z, 0.25)) return;
    const y = groundY(x, z), tilt = kind === 'paper' || kind === 'card' ? (LR() - 0.5) * 0.22 : 0;
    C.litter.push({ kind, x, z, y, yaw: LR() * Math.PI * 2, tilt, s: s * (0.85 + LR() * 0.3), seed: (LR() * 1e6) | 0 });
  };
  const KINDS: LitterKind[] = ['paper', 'paper', 'paper', 'can', 'can', 'bottle', 'card', 'card', 'bag'];
  const scatterIn = (r: R2, per: number) => {
    const n = Math.round(((r[2] - r[0]) * (r[3] - r[1])) / per);
    for (let i = 0; i < n; i++) litterAt(KINDS[(LR() * KINDS.length) | 0], r[0] + LR() * (r[2] - r[0]), r[1] + LR() * (r[3] - r[1]));
  };
  for (const w of ctx.walks) scatterIn(w, 6);
  scatterIn(ctx.lot, 9);
  for (const rd of ctx.roads) { // along the road edges (gutters), not the middle
    const along = rd[2] - rd[0] > rd[3] - rd[1], len = along ? rd[2] - rd[0] : rd[3] - rd[1];
    for (let t = 0; t < len; t += 2.2 + LR() * 4) for (const e of [0, 1]) if (LR() < 0.45) {
      const off = 0.25 + LR() * 1.1, x = along ? rd[0] + t : (e ? rd[2] - off : rd[0] + off), z = along ? (e ? rd[3] - off : rd[1] + off) : rd[1] + t;
      litterAt(KINDS[(LR() * KINDS.length) | 0], x, z);
    }
  }
  // grass beside the roads and the buildings: a lighter sprinkle
  for (let i = 0; i < 520; i++) {
    const x = (LR() - 0.5) * 2 * HW, z = -HD + LR() * (ctx.forestZ + HD);
    litterAt(LR() < 0.6 ? 'paper' : LR() < 0.5 ? 'can' : 'card', x, z);
  }
  // fallen leaves: drifts under the city trees and blown along the pavements
  for (const [tx, tz, cr] of ctx.trees ?? []) for (let k = 0; k < 5; k++) { const a = LR() * 6.3, d = LR() * cr * 1.3; litterAt('leaves', tx + Math.cos(a) * d, tz + Math.sin(a) * d, 0.8 + LR() * 0.6); }
  for (const w of ctx.walks) { const n = Math.round(((w[2] - w[0]) * (w[3] - w[1])) / 30); for (let i = 0; i < n; i++) litterAt('leaves', w[0] + LR() * (w[2] - w[0]), w[1] + LR() * (w[3] - w[1]), 0.6 + LR() * 0.5); }
  // rubbish heaps: bags + a couple of soft boxes + newspapers, against walls, by bins and in car-park corners
  const heap = (x: number, z: number) => {
    const n = 3 + ((LR() * 4) | 0);
    for (let k = 0; k < n; k++) { const a = LR() * 6.3, d = LR() * 0.7; litterAt('bag', x + Math.cos(a) * d, z + Math.sin(a) * d, 0.9 + LR() * 0.5); }
    for (let k = 0; k < 2; k++) { const a = LR() * 6.3, d = 0.3 + LR() * 0.7; litterAt('box', x + Math.cos(a) * d, z + Math.sin(a) * d); }
    for (let k = 0; k < 5; k++) { const a = LR() * 6.3, d = 0.6 + LR() * 1.4; litterAt(LR() < 0.7 ? 'paper' : 'can', x + Math.cos(a) * d, z + Math.sin(a) * d); }
  };
  for (const b of ctx.buildings) for (let k = 0; k < 3; k++) {
    // against the outside wall, half a metre out
    const side = (LR() * 4) | 0, t = 0.15 + LR() * 0.7, [x0, z0, x1, z1] = b.r;
    const x = side === 0 ? x0 - 0.7 : side === 1 ? x1 + 0.7 : x0 + (x1 - x0) * t, z = side === 2 ? z0 - 0.7 : side === 3 ? z1 + 0.7 : z0 + (z1 - z0) * t;
    if (!ctx.keep.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < pr) && !ctx.noCover.some((q) => inR(q, x, z))) heap(x, z);
  }
  for (const [x, z] of [[-31.5, -43.5], [31.5, -43.5], [-31.5, -32.5], [12, -32], [-26, 20.2], [24.5, 20.5], [-60, -12], [-28, 31], [52, -4.4], [-43, 12.5]]) heap(x, z);

  // ------------------------------------------------------------------ OVERGROWTH on every building
  const OR = rng(77331);
  /** Is (x, y, z) inside a solid box? (the real wall) */
  const solidAt = (x: number, y: number, z: number) => { for (const b of near(x, z, 0.05)) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && y > b.min.y && y < b.max.y) return true; return false; };
  /** The outside face of the wall at (along) on one side of a building: march in from 1 m outside. Returns the face
   *  coordinate, or null when there is no wall there (door, window, gap). */
  const faceAt = (b: Bldg, side: number, t: number, y: number) => {
    const [x0, z0, x1, z1] = b.r, sx = side === 0 ? -1 : side === 1 ? 1 : 0, sz = side === 2 ? -1 : side === 3 ? 1 : 0;
    const ex = side === 0 ? x0 : side === 1 ? x1 : t, ez = side === 2 ? z0 : side === 3 ? z1 : t;
    for (let d = 1.2; d > -0.6; d -= 0.01) {
      const x = ex + sx * d, z = ez + sz * d;
      if (solidAt(x, y, z)) return { x: x + sx * 0.005, z: z + sz * 0.005, nx: sx, nz: sz, f: sx ? x : z };
    }
    return null;
  };
  /** Check a rectangle on the wall: every sample must hit the same face (±3 cm). */
  const wallRect = (b: Bldg, side: number, t0: number, t1: number, y0: number, y1: number) => {
    let f: number | null = null, out: ReturnType<typeof faceAt> = null;
    for (const t of [t0, (t0 + t1) / 2, t1]) for (const y of [y0, (y0 + y1) / 2, y1]) {
      const h = faceAt(b, side, t, Math.max(0.05, y)); if (!h) return null;
      if (f === null) { f = h.f; out = h; } else if (Math.abs(h.f - f) > 0.03) return null;
    }
    return out && { ...out, f: f! };
  };
  for (const b of ctx.buildings) {
    const [x0, z0, x1, z1] = b.r;
    for (let side = 0; side < 4; side++) {
      const len = side < 2 ? z1 - z0 : x1 - x0, lo = side < 2 ? z0 : x0;
      const usedI: [number, number][] = [], usedS: [number, number][] = [];
      // ivy: climbing patches (wider at the base), and vines hanging from the roof edge
      const nIvy = Math.max(1, Math.round(len / 6));
      for (let k = 0; k < nIvy * 3 && usedI.length < nIvy; k++) {
        const hang = OR() < 0.35, w = 1.2 + OR() * 2.2, c = lo + 0.8 + OR() * (len - 1.6);
        const y0 = hang ? b.h - 1.2 - OR() * 2.2 : 0, y1 = hang ? b.h - 0.12 : Math.min(b.h - 0.3, 1.8 + OR() * (b.h - 1.5));
        if (usedI.some(([a, e]) => c + w / 2 > a - 1 && c - w / 2 < e + 1)) continue;
        if (ctx.wallKeep?.some((q) => (side < 2 ? inR(q, side === 0 ? x0 : x1, Math.max(q[1], Math.min(q[3], c)), 0.5) && c + w / 2 > q[1] && c - w / 2 < q[3]
          : inR(q, Math.max(q[0], Math.min(q[2], c)), side === 2 ? z0 : z1, 0.5) && c + w / 2 > q[0] && c - w / 2 < q[2]))) continue;
        const hit = wallRect(b, side, c - w / 2, c + w / 2, y0 + 0.05, y1 - 0.05);
        if (!hit) { C.dropped.push({ what: 'ivy', x: side < 2 ? x0 : c, z: side < 2 ? c : z0, why: 'no wall' }); continue; }
        const [x, z] = side < 2 ? [hit.f, c] : [c, hit.f];
        const sk = b.skin ?? 0;
        C.ivy.push({ x: x + hit.nx * sk, z: z + hit.nz * sk, nx: hit.nx, nz: hit.nz, y0, y1, w, seed: (OR() * 1e6) | 0, hang, plane: hit.f });
        usedI.push([c - w / 2, c + w / 2]);
      }
      // damp moss at the foot of the wall: irregular patches, never touching each other
      const nSt = Math.round(len / 5);
      for (let k = 0; k < nSt * 3 && usedS.length < nSt; k++) {
        const w = 0.6 + OR() * 1.6, h = 0.25 + OR() * 0.75, c = lo + 0.5 + OR() * (len - 1);
        if (usedS.some(([a, e]) => c + w / 2 > a - 0.3 && c - w / 2 < e + 0.3)) continue;
        const hit = wallRect(b, side, c - w / 2, c + w / 2, 0.05, h);
        if (!hit) continue;
        const [x, z] = side < 2 ? [hit.f, c] : [c, hit.f];
        C.stains.push({ x, z, nx: hit.nx, nz: hit.nz, w, h, seed: (OR() * 1e6) | 0, off: (b.skin ?? 0) + 0.012 + (usedS.length % 5) * 0.003 });
        usedS.push([c - w / 2, c + w / 2]);
      }
      // dirty water streaks running down from the roof edge (narrow, each its own length)
      const usedT: [number, number][] = [];
      for (let k = 0; k < Math.round(len / 4) * 3 && usedT.length < Math.round(len / 4); k++) {
        const w = 0.25 + OR() * 0.55, h = 0.6 + OR() * Math.min(2.4, b.h * 0.45), c = lo + 0.4 + OR() * (len - 0.8), yb = b.h - 0.15 - h;
        if (usedT.some(([a, e]) => c + w / 2 > a - 0.25 && c - w / 2 < e + 0.25)) continue;
        const hit = wallRect(b, side, c - w / 2, c + w / 2, yb, b.h - 0.2);
        if (!hit) continue;
        const [x, z] = side < 2 ? [hit.f, c] : [c, hit.f];
        C.stains.push({ x, z, nx: hit.nx, nz: hit.nz, w, h, seed: (OR() * 1e6) | 0, off: (b.skin ?? 0) + 0.006, top: yb });
        usedT.push([c - w / 2, c + w / 2]);
      }
      // weeds + grass all along the wall base (outside, where nothing solid stands)
      for (let t = lo + 0.3 + OR(); t < lo + len - 0.3; t += 0.6 + OR() * 1.6) {
        const hit = faceAt(b, side, t, 0.3); if (!hit) continue;
        const out = 0.12 + OR() * 0.3, x = side < 2 ? hit.f + hit.nx * out : t, z = side < 2 ? t : hit.f + hit.nz * out;
        if (covered(x, z, 0.12) || ctx.roads.some((q) => inR(q, x, z)) || ctx.entries.some((q) => inR(q, x, z))) continue;
        const k = OR();
        C.tufts.push({ x, z, kind: k < 0.55 ? 'grass' : k < 0.85 ? 'weeds' : 'flowers', seed: (OR() * 1e6) | 0, s: 0.8 + OR() * 0.5, nat: true, y: groundY(x, z) });
      }
    }
  }
  // weeds through the cracks: kerb edges of the pavements and at the foot of the street lamps
  for (const w of ctx.walks) {
    const along = w[2] - w[0] > w[3] - w[1], len = along ? w[2] - w[0] : w[3] - w[1];
    for (let t = 0.6 + OR() * 2; t < len - 0.4; t += 2.5 + OR() * 5) {
      const e = OR() < 0.5, x = along ? w[0] + t : (e ? w[2] - 0.12 : w[0] + 0.12), z = along ? (e ? w[3] - 0.12 : w[1] + 0.12) : w[1] + t;
      if (covered(x, z, 0.12) || ctx.noLitter.some((q) => inR(q, x, z))) continue;
      C.tufts.push({ x, z, kind: OR() < 0.7 ? 'grass' : 'weeds', seed: (OR() * 1e6) | 0, s: 0.55 + OR() * 0.35, nat: true, y: WALK_H });
    }
  }
  for (const [lx, lz] of ctx.lamps ?? []) for (let k = 0; k < 3; k++) {
    const a = OR() * 6.3, d = 0.38 + OR() * 0.2, x = lx + Math.cos(a) * d, z = lz + Math.sin(a) * d;
    C.tufts.push({ x, z, kind: k ? 'grass' : 'weeds', seed: (OR() * 1e6) | 0, s: 0.6 + OR() * 0.3, nat: true, y: groundY(x, z) });
  }
  return C;
}
