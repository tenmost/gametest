// Central park (v1.129.0, Dainis's plan area B: the green between the main shop and the branch road / Warehouse 2).
// The paths, trees, benches and plants live in sim/vegetation (PARK_* lists); this module holds the built parts:
// a wooden gazebo / picnic shelter (open to the north, rails on three sides, a picnic table with a loot spot) and
// low stone walls round two flower beds + a sitting wall. Pure: geometry for the renderer + collision boxes.
import type { Box } from './mapData';
import { v3, type V3 } from './math';

export interface Gazebo { x: number; z: number; half: number; eave: number; apex: number; post: number; rail: number }
/** Low stone wall run (axis-aligned box). */
export interface Wall { x0: number; z0: number; x1: number; z1: number; h: number }
export interface Bed { x0: number; z0: number; x1: number; z1: number }
export interface Park {
  gazebo: Gazebo;
  /** picnic table: top centre + size (along x), and the two benches (z offsets) */
  table: { x: number; z: number; len: number; w: number; top: number; seat: number; seatZ: number[] };
  walls: Wall[];
  beds: Bed[];
  boxes: Box[];
  loot: { pos: V3; tier: 'mid' }[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), kind: 'prop' });

export function buildPark(): Park {
  const gazebo: Gazebo = { x: 10.5, z: 26.2, half: 1.9, eave: 2.45, apex: 3.55, post: 0.11, rail: 0.95 };
  const { x, z, half: h, eave, apex, post, rail } = gazebo;
  const table = { x, z: z - 0.2, len: 1.7, w: 0.8, top: 0.76, seat: 0.45, seatZ: [-0.62, 0.62] };
  const boxes: Box[] = [];
  // corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxes.push(B(x + sx * (h - 0.15) - post, 0, z + sz * (h - 0.15) - post, x + sx * (h - 0.15) + post, eave, z + sz * (h - 0.15) + post));
  // rails west, east and south (the north side is the way in)
  const rt = 0.06, ri = h - 0.15;
  boxes.push(B(x - ri - rt, 0, z - ri + post, x - ri + rt, rail, z + ri - post), B(x + ri - rt, 0, z - ri + post, x + ri + rt, rail, z + ri - post));
  boxes.push(B(x - ri + post, 0, z - ri - rt, x + ri - post, rail, z - ri + rt));
  // the roof (players can't stand on it; arrows stop)
  boxes.push(B(x - h - 0.35, eave, z - h - 0.35, x + h + 0.35, eave + 0.3, z + h + 0.35), B(x - h * 0.6, eave + 0.3, z - h * 0.6, x + h * 0.6, apex - 0.35, z + h * 0.6));
  // picnic table + its two benches
  boxes.push(B(table.x - table.len / 2, 0, table.z - table.w / 2, table.x + table.len / 2, table.top, table.z + table.w / 2));
  for (const dz of table.seatZ) boxes.push(B(table.x - table.len / 2, 0, table.z + dz - 0.16, table.x + table.len / 2, table.seat, table.z + dz + 0.16));

  // low stone walls: two flower beds + one sitting wall along the path south of the gazebo path
  const beds: Bed[] = [{ x0: 24.2, z0: 33, x1: 28.2, z1: 35.6 }, { x0: -10.5, z0: 21.9, x1: -5.5, z1: 24.9 }];
  const walls: Wall[] = [{ x0: 13.5, z0: 29.15, x1: 17.5, z1: 29.55, h: 0.55 }];
  const t = 0.26, bh = 0.42;
  for (const b of beds) {
    walls.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z0 + t, h: bh }, { x0: b.x0, z0: b.z1 - t, x1: b.x1, z1: b.z1, h: bh });
    walls.push({ x0: b.x0, z0: b.z0 + t, x1: b.x0 + t, z1: b.z1 - t, h: bh - 0.03 }, { x0: b.x1 - t, z0: b.z0 + t, x1: b.x1, z1: b.z1 - t, h: bh - 0.03 });
  }
  for (const w of walls) boxes.push(B(w.x0, 0, w.z0, w.x1, w.h, w.z1));
  const loot = [{ pos: v3(table.x + 0.35, table.top, table.z), tier: 'mid' as const }];
  return { gazebo, table, walls, beds, boxes, loot };
}
