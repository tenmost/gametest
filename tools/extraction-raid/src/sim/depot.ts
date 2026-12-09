// Cartoon storage depot (Dec 2026, Dainis): the FIRST building in the bright, kid-friendly cartoon style — a test
// of the new look before the rest of the map follows. South-west quarter (free ground west of the road's x -40 leg).
// Pure data + collision; render/toon draws it. Built in steps: 1 = building, 2 = fence, 3 = crates.
import { v3 } from './math';
import type { Box } from './mapData';
import { rackBox } from './rack';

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
  /** Storage racks [x0, z0, x1, z1, height], pallets {x, z, n stacked}, barrels {x, z}. */
  shelves: [number, number, number, number, number][];
  pallets: { x: number; z: number; n: number }[];
  barrels: { x: number; z: number }[];
  boxes: Box[];
  /** Sign text over the big door + on the gate ("WAREHOUSE 1"), row in the shared sign texture, door/sign colour. */
  name: string;
  sign: number;
  accent: [number, number, number];
  /** World offset of this copy; `local` = the same depot in Warehouse 1's coordinates (the view builds from it). */
  off: [number, number];
  local?: Depot;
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

/** Warehouse 1 (variant 1, where it always was) and Warehouse 2 (variant 2 = other racks/crates, moved by `off`). */
export function buildDepot(variant: 1 | 2 = 1, off: [number, number] = [0, 0]): Depot {
  const L = buildLocal(variant);
  if (!off[0] && !off[1]) return L;
  return shiftDepot(L, off[0], off[1]);
}

function shiftDepot(L: Depot, dx: number, dz: number): Depot {
  const sx = (r: number[]) => [r[0] + dx, r[1] + dz, r[2] + dx, r[3] + dz] as R4;
  const sw = (w: DWall): DWall => {
    const d = w.axis === 'x' ? dz : dx; // a / b / gaps run along the wall
    return { ...w, at: w.at + (w.axis === 'x' ? dx : dz), a: w.a + d, b: w.b + d, gaps: w.gaps.map((g) => [g[0] + d, g[1] + d, g[2], g[3]] as Gap) };
  };
  const H = L.hall;
  return {
    ...L,
    yard: sx(L.yard),
    hall: { ...H, x0: H.x0 + dx, x1: H.x1 + dx, z0: H.z0 + dz, z1: H.z1 + dz },
    walls: L.walls.map(sw),
    door: [L.door[0] + dz, L.door[1] + dz, L.door[2]],
    back: [L.back[0] + dx, L.back[1] + dx, L.back[2]],
    fence: L.fence.map(sx),
    gate: [L.gate[0] + dz, L.gate[1] + dz],
    side: [L.side[0] + dx, L.side[1] + dx],
    crates: L.crates.map((c) => ({ ...c, x: c.x + dx, z: c.z + dz })),
    shelves: L.shelves.map((r) => [r[0] + dx, r[1] + dz, r[2] + dx, r[3] + dz, r[4]] as [number, number, number, number, number]),
    pallets: L.pallets.map((p) => ({ ...p, x: p.x + dx, z: p.z + dz })),
    barrels: L.barrels.map((b) => ({ x: b.x + dx, z: b.z + dz })),
    boxes: L.boxes.map((b) => ({ min: v3(b.min.x + dx, b.min.y, b.min.z + dz), max: v3(b.max.x + dx, b.max.y, b.max.z + dz), kind: b.kind })),
    off: [dx, dz],
    local: L,
  };
}

function buildLocal(variant: 1 | 2): Depot {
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
    // v1.219.0: Warehouse 1 is a locked place (heavy gate, stone hammer) — its south side gap is closed
    ...(variant === 1 ? [[fx0, fz0, fx1, fz0] as R4] : [[fx0, fz0, side[0], fz0] as R4, [side[1], fz0, fx1, fz0] as R4]), // south
    [fx0, fz0, fx0, fz1], // west
    [fx1, fz0, fx1, gate[0]], [fx1, gate[1], fx1, fz1], // east
  ];
  for (const [a, b, c, e] of fence) boxes.push(B(Math.min(a, c) - 0.12, 0, Math.min(b, e) - 0.12, Math.max(a, c) + 0.12, fenceH, Math.max(b, e) + 0.12));
  // ---- step 3: crates (same look, sizes 0.8 / 1.1 / 1.5 m), stacks in the corners, paths to both doors kept clear
  const L = 1.5, M = 1.1, S = 0.8;
  const crates: Depot['crates'] = [];
  const put = (x: number, z: number, s: number, on = 0) => crates.push({ x, z, s, y: on });
  let shelves: Depot['shelves'], pallets: Depot['pallets'], barrels: Depot['barrels'];
  if (variant === 1) {
    // inside the hall
    put(-70.7, -36.6, L); put(-70.9, -36.8, S, L); put(-69.0, -36.8, M); put(-70.9, -34.9, M);
    put(-70.7, -23.4, L); put(-69.1, -23.4, L); put(-70.7, -23.4, M, L); put(-70.9, -25.2, S);
    put(-61.8, -36.6, L); put(-60.2, -36.8, M); put(-61.8, -36.6, M, L);
    put(-59.4, -23.5, M); put(-58.0, -23.7, S);
    // v1.154.0 (Dainis: "not much going on — a bigger stack in the middle"): a crate mountain in the middle of the hall
    put(-66.6, -30.9, L); put(-65.06, -30.9, L); put(-66.6, -29.36, L); put(-65.0, -29.3, M);
    put(-66.6, -30.9, M, L); put(-65.06, -30.9, S, L); put(-66.6, -29.36, S, L); put(-66.6, -30.9, S, L + M);
    // in the yard
    put(-51.0, -16.0, M); put(-52.5, -16.0, S); put(-51.0, -16.0, S, M);
    put(-76.6, -42.6, L); put(-76.6, -40.9, M); put(-76.6, -42.6, S, L); put(-76.8, -15.8, M);
    // ---- racks against the walls, pallets, a few barrels (all solid)
    shelves = [[-67.8, -37.6, -64.2, -36.75, 2.5], [-71.6, -33.9, -70.75, -29.3, 2.3], [-62.4, -23.25, -60.3, -22.4, 2.5]];
    pallets = [{ x: -57.7, z: -36.6, n: 1 }, { x: -55.0, z: -42.6, n: 3 }, { x: -73.2, z: -19.2, n: 2 }, { x: -72.0, z: -40.8, n: 1 }];
    barrels = [{ x: -54.8, z: -35.3 }, { x: -54.75, z: -34.4 }, { x: -53.95, z: -34.85 }, { x: -71.0, z: -27.7 }, { x: -70.95, z: -26.85 }, { x: -50.6, z: -43.6 }];
  } else {
    // Warehouse 2: racks along every wall, a crate island in the middle, other stacks — doors kept clear
    shelves = [[-71.6, -37.6, -67.4, -36.75, 2.5], [-63.0, -37.6, -58.6, -36.75, 2.5], [-71.6, -35.8, -70.75, -32.6, 2.3],
      [-71.6, -27.4, -70.75, -24.0, 2.3], [-70.6, -23.25, -67.4, -22.4, 2.5], [-62.4, -23.25, -59.2, -22.4, 2.5]];
    put(-65.5, -31.0, L); put(-63.9, -31.2, M); put(-65.5, -31.0, M, L);
    put(-65.5, -29.45, L); put(-63.85, -29.5, M); put(-65.5, -29.45, M, L); put(-65.5, -31.0, S, L + M); put(-63.9, -31.2, S, M); // v1.154.0: taller island
    put(-58.0, -25.0, L); put(-58.0, -25.0, S, L); put(-59.6, -25.2, M); put(-57.8, -35.4, M); put(-57.7, -34.2, S);
    put(-69.4, -34.2, S); put(-69.7, -26.2, M);
    put(-75.5, -16.5, L); put(-75.5, -16.5, M, L); put(-73.8, -16.3, S); put(-52.0, -42.0, M); put(-52.0, -40.7, S);
    put(-76.5, -36.0, M); put(-76.3, -34.6, S); put(-76.5, -36.0, S, M);
    pallets = [{ x: -53.0, z: -18.0, n: 2 }, { x: -74.5, z: -42.5, n: 3 }, { x: -62.0, z: -34.6, n: 1 }, { x: -51.5, z: -37.5, n: 1 }];
    barrels = [{ x: -59.9, z: -35.4 }, { x: -60.75, z: -35.0 }, { x: -51.0, z: -20.5 }, { x: -51.85, z: -20.05 }, { x: -77.0, z: -28.0 }, { x: -76.95, z: -27.15 }];
  }
  // v1.154.0 (Dainis: "boxes next to fences so we can jump over"): a low + a tall crate against the fence — outside the
  // north fence (climb in) and inside the south fence (climb out)
  // (v1.219.0: Warehouse 1 is locked, so it keeps only the inside steps — you can climb OUT, never in)
  for (const [x, z, dz] of [...(variant === 1 ? [] : [[-70.0, fz1 + 0.12 + 0.04 + L / 2, 0.3]]), [-60.0, fz0 + 0.12 + 0.04 + L / 2, 0.3]]) { put(x, z, L); put(x - 1.15, z + dz, S); }
  for (const c of crates) boxes.push(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2));
  for (const r of shelves) boxes.push(rackBox(r));
  for (const p of pallets) boxes.push(B(p.x - 0.6, 0, p.z - 0.5, p.x + 0.6, 0.15 * p.n, p.z + 0.5));
  for (const b of barrels) boxes.push(B(b.x - 0.36, 0, b.z - 0.36, b.x + 0.36, 1.05, b.z + 0.36));
  return { yard, hall, walls, door, back, fence, fenceH, gate, side, crates, shelves, pallets, barrels, boxes,
    name: 'WAREHOUSE ' + variant, sign: variant - 1, accent: variant === 1 ? [1.2, 0.42, 0.34] : [0.46, 0.8, 1.32], off: [0, 0] };
}
