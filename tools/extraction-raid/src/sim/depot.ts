// Cartoon storage depot (Dec 2026, Dainis): the FIRST building in the bright, kid-friendly cartoon style — a test
// of the new look before the rest of the map follows. South-west quarter (free ground west of the road's x -40 leg).
// Pure data + collision; render/toon draws it. Built in steps: 1 = building, 2 = fence, 3 = crates.
import { v3 } from './math';
import type { Box } from './mapData';

export type R4 = [number, number, number, number];
/** Opening in a wall run: [a, b] along the wall, [y0, y1] height. */
export type Gap = [number, number, number, number];
export interface DWall { axis: 'x' | 'z'; at: number; a: number; b: number; t: number; h: number; gaps: Gap[] }

export interface Depot {
  yard: R4;
  /** Building footprint (outer wall faces), eave height, ridge height (ridge runs along x). */
  hall: { x0: number; z0: number; x1: number; z1: number; eave: number; ridge: number; t: number };
  walls: DWall[];
  /** Big front door (east wall) and back door (north wall): [a, b, top]. */
  door: [number, number, number];
  back: [number, number, number];
  /** Wooden plank fence runs [x0, z0, x1, z1] (axis-aligned), height `fenceH`; gaps = the gate (east) + a side gap (south). */
  fence: R4[];
  fenceH: number;
  gate: [number, number];
  side: [number, number];
  /** Step 3: wooden crates, one style in three sizes; y = what it stands on (stacks). */
  crates: { x: number; z: number; s: number; y: number }[];
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box =>
  ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind: 'prop' });

/** Collision for a wall run with openings: solid pieces between the gaps + lintels above them. */
export function depotWallBoxes(w: DWall): Box[] {
  const out: Box[] = [], h = w.t / 2;
  const seg = (a: number, b: number, y0: number, y1: number) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    out.push(w.axis === 'x' ? B(w.at - h, y0, a, w.at + h, y1, b) : B(a, y0, w.at - h, b, y1, w.at + h));
  };
  const gaps = [...w.gaps].sort((p, q) => p[0] - q[0]);
  let a = w.a;
  for (const [g0, g1, y0, y1] of gaps) { seg(a, g0, 0, w.h); seg(g0, g1, 0, y0); seg(g0, g1, y1, w.h); a = g1; }
  seg(a, w.b, 0, w.h);
  return out;
}

export function buildDepot(): Depot {
  const yard: R4 = [-78.5, -45, -49, -13];
  const hall = { x0: -72, z0: -38, x1: -56, z1: -22, eave: 5.2, ridge: 7.4, t: 0.4 };
  const door: [number, number, number] = [-32.2, -27.8, 4.0]; // east wall, along z
  const back: [number, number, number] = [-66.2, -64.6, 2.4]; // north wall, along x
  const { x0, z0, x1, z1, eave, t } = hall, h = t / 2;
  const walls: DWall[] = [
    { axis: 'z', at: z0 + h, a: x0, b: x1, t, h: eave, gaps: [[-68.5, -67, 2.6, 3.8], [-61, -59.5, 2.6, 3.8]] }, // south (2 windows)
    { axis: 'z', at: z1 - h, a: x0, b: x1, t, h: eave, gaps: [[back[0], back[1], 0, back[2]], [-61, -59.5, 2.6, 3.8]] }, // north
    { axis: 'x', at: x0 + h, a: z0 + t, b: z1 - t, t, h: eave, gaps: [[-31, -29, 2.6, 3.8]] }, // west (window)
    { axis: 'x', at: x1 - h, a: z0 + t, b: z1 - t, t, h: eave, gaps: [[door[0], door[1], 0, door[2]]] }, // east (big door)
  ];
  const boxes: Box[] = [];
  for (const w of walls) boxes.push(...depotWallBoxes(w));
  // roof: a slab over the eaves (the gable above it is only drawn; nothing can reach it)
  boxes.push(B(x0 - 0.5, eave, z0 - 0.5, x1 + 0.5, eave + 0.3, z1 + 0.5));
  // ---- step 2: plank fence round the yard; gate on the east (lines up with the big door), small gap south
  const [fx0, fz0, fx1, fz1] = yard, fenceH = 1.9, gate: [number, number] = [-33.2, -26.8], side: [number, number] = [-66.6, -63.4];
  const fence: R4[] = [
    [fx0, fz1, fx1, fz1], // north
    [fx0, fz0, side[0], fz0], [side[1], fz0, fx1, fz0], // south
    [fx0, fz0, fx0, fz1], // west
    [fx1, fz0, fx1, gate[0]], [fx1, gate[1], fx1, fz1], // east
  ];
  for (const [a, b, c, e] of fence) boxes.push(B(Math.min(a, c) - 0.12, 0, Math.min(b, e) - 0.12, Math.max(a, c) + 0.12, fenceH, Math.max(b, e) + 0.12));
  // ---- step 3: crates (same look, sizes 0.8 / 1.1 / 1.5 m), stacks in the corners, paths to both doors kept clear
  const L = 1.5, M = 1.1, S = 0.8;
  const crates: Depot['crates'] = [];
  const put = (x: number, z: number, s: number, on = 0) => crates.push({ x, z, s, y: on });
  // inside the hall
  put(-70.7, -36.6, L); put(-70.9, -36.8, S, L); put(-69.0, -36.8, M); put(-70.9, -34.9, M);
  put(-70.7, -23.4, L); put(-69.1, -23.4, L); put(-70.7, -23.4, M, L); put(-70.9, -25.2, S);
  put(-61.8, -36.6, L); put(-60.2, -36.8, M); put(-61.8, -36.6, M, L);
  put(-59.4, -23.5, M); put(-58.0, -23.7, S); put(-66.8, -30.2, L); put(-65.2, -30.0, S);
  // in the yard
  put(-51.0, -16.0, M); put(-52.5, -16.0, S); put(-51.0, -16.0, S, M);
  put(-76.6, -42.6, L); put(-76.6, -40.9, M); put(-76.6, -42.6, S, L); put(-76.8, -15.8, M);
  for (const c of crates) boxes.push(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2));
  return { yard, hall, walls, door, back, fence, fenceH, gate, side, crates, boxes };
}
