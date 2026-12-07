// Southern recreation area (v1.130.0, Dainis's plan area C, between the front road and the south spawns): a
// basketball court with markings + two hoops, a fenced playground (swings, slide, climbing frame) on sand, a covered
// picnic shelter east of the helicopter wreck, open picnic tables and low stone walls. Paths, trees, benches and plants are in
// sim/vegetation (REC_* lists). Pure: shapes for the renderer + collision boxes. Not crowded on purpose: open lanes
// between the pieces, the posts / fences / walls give cover.
import type { Box } from './mapData';
import type { Wall } from './park';
import { v3 } from './math';

export interface Table { x: number; z: number; len: number; w: number; top: number; seat: number; seatZ: number[] }
export interface Rec {
  court: { x0: number; z0: number; x1: number; z1: number };
  /** hoop pole stands outside the court end; `dir` = which way the board faces (+1 = +x) */
  hoops: { x: number; z: number; dir: 1 | -1 }[];
  playground: { x0: number; z0: number; x1: number; z1: number };
  /** wooden picket fence runs round the playground (gaps = gates) */
  fence: Wall[];
  swings: { x: number; z: number };
  slide: { x: number; z: number };
  climber: { x: number; z: number; s: number };
  shelter: { x: number; z: number; hx: number; hz: number; eave: number; apex: number };
  tables: Table[];
  walls: Wall[];
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), kind: 'prop' });
const table = (x: number, z: number): Table => ({ x, z, len: 1.7, w: 0.8, top: 0.76, seat: 0.45, seatZ: [-0.62, 0.62] });
export function tableBoxes(T: Table): Box[] {
  const out = [B(T.x - T.len / 2, 0, T.z - T.w / 2, T.x + T.len / 2, T.top, T.z + T.w / 2)];
  for (const dz of T.seatZ) out.push(B(T.x - T.len / 2, 0, T.z + dz - 0.16, T.x + T.len / 2, T.seat, T.z + dz + 0.16));
  return out;
}

export function buildRecreation(): Rec {
  const court = { x0: 5, z0: -76.5, x1: 25, z1: -64.5 };
  const cz = (court.z0 + court.z1) / 2;
  const hoops: Rec['hoops'] = [{ x: court.x0 - 0.45, z: cz, dir: 1 }, { x: court.x1 + 0.45, z: cz, dir: -1 }];
  const playground = { x0: -21, z0: -76, x1: -8.5, z1: -64 };
  // fence: north gate x −15.2…−13.2, east gate z −71…−69, west gate z −74…−72
  const t = 0.07, fh = 0.85, { x0, z0, x1, z1 } = playground;
  const fence: Wall[] = [
    { x0, z0: z1 - t, x1: -15.2, z1: z1 + t, h: fh }, { x0: -13.2, z0: z1 - t, x1, z1: z1 + t, h: fh },
    { x0, z0: z0 - t, x1, z1: z0 + t, h: fh },
    { x0: x0 - t, z0: z0 + t, x1: x0 + t, z1: -74, h: fh }, { x0: x0 - t, z0: -72, x1: x0 + t, z1: z1 - t, h: fh },
    { x0: x1 - t, z0: z0 + t, x1: x1 + t, z1: -71, h: fh }, { x0: x1 - t, z0: -69, x1: x1 + t, z1: z1 - t, h: fh },
  ];
  const swings = { x: -17.2, z: -67.6 }, slide = { x: -11.6, z: -67.2 }, climber = { x: -17.2, z: -73.2, s: 2.2 };
  const shelter = { x: 62, z: -67, hx: 3.2, hz: 2.2, eave: 2.5, apex: 3.45 };
  const tables = [table(60.2, -67), table(63.8, -67), table(29.2, -72.6), table(66.8, -73.5)];
  // low stone walls: west of the court (a gap where the cross path comes in)
  const walls: Wall[] = [{ x0: 3.3, z0: -76, x1: 3.7, z1: -69.6, h: 0.6 }, { x0: 3.3, z0: -67.2, x1: 3.7, z1: -65, h: 0.6 }];

  const boxes: Box[] = [];
  for (const h of hoops) boxes.push(B(h.x - 0.09, 0, h.z - 0.09, h.x + 0.09, 3.3, h.z + 0.09)); // the pole (the board hangs over the court above head height)
  for (const f of fence) boxes.push(B(f.x0, 0, f.z0, f.x1, f.h, f.z1));
  // swings: the A-frame feet (players walk under the 2.3 m beam; seats + chains are not solid)
  for (const sx of [-1.75, 1.75]) boxes.push(B(swings.x + sx - 0.12, 0, swings.z - 0.85, swings.x + sx + 0.12, 2.3, swings.z + 0.85));
  // slide: platform tower (1.5 m) + the chute down to −z
  boxes.push(B(slide.x - 0.6, 0, slide.z - 0.6, slide.x + 0.6, 1.62, slide.z + 0.6), B(slide.x - 0.38, 0, slide.z - 3.6, slide.x + 0.38, 0.9, slide.z - 0.6));
  // climbing frame: corner posts
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) boxes.push(B(climber.x + sx * climber.s / 2 - 0.07, 0, climber.z + sz * climber.s / 2 - 0.07, climber.x + sx * climber.s / 2 + 0.07, climber.s, climber.z + sz * climber.s / 2 + 0.07));
  // shelter: six posts + the roof
  for (const px of [-1, 0, 1]) for (const pz of [-1, 1]) boxes.push(B(shelter.x + px * (shelter.hx - 0.15) - 0.1, 0, shelter.z + pz * (shelter.hz - 0.15) - 0.1, shelter.x + px * (shelter.hx - 0.15) + 0.1, shelter.eave, shelter.z + pz * (shelter.hz - 0.15) + 0.1));
  boxes.push(B(shelter.x - shelter.hx - 0.4, shelter.eave, shelter.z - shelter.hz - 0.4, shelter.x + shelter.hx + 0.4, shelter.eave + 0.3, shelter.z + shelter.hz + 0.4));
  for (const T of tables) boxes.push(...tableBoxes(T));
  for (const w of walls) boxes.push(B(w.x0, 0, w.z0, w.x1, w.h, w.z1));
  return { court, hoops, playground, fence, swings, slide, climber, shelter, tables, walls, boxes };
}
