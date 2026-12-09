// SCRAP YARD (v1.149.0, Dainis: "turn the empty yard round the repair garage into an abandoned vehicle repair +
// scrap yard"). The garage building stays; around it:
//  • back yard = the scrap lanes: crushed car bodies stacked 2–3 high along the south + east fence (full cover),
//    three scrap piles in the middle (one full height, two half), a stripped chassis on blocks, the hulk with no
//    wheels / bonnet / door under an engine hoist, engines on pallets, a skip bin, rim stacks, loose parts
//  • back of the hall: a blue storage box (site container) against the wall, the back door kept open
//  • east strip: an outdoor repair corner (tool chests, workbench, rack, tyre changer)
//  • front-west: the forklift's loading area (painted lines, a pallet rack, pallets + crates)
//  • details: oil stains, tools, hoses / cables, a SCRAP YARD board + warning stickers on the fence, weeds
// Lanes between the big pieces are ≥ 1.4 m so players and AI never get stuck; every entrance stays open.
// Pure data: shapes for render (render/district/layout.ts scrapGeo + the toon kit) + collision boxes.
import { v3 } from './math';
import type { Box } from './mapData';
import { rackBox } from './rack';
import { toWorld, type R2 } from './district';
import type { MCrate } from './military';

export interface Scrap {
  /** crushed car bodies stacked n high (no wheels), body palette per level */
  stacks: { x: number; z: number; yaw: number; n: number; pals: number[] }[];
  chassis: { x: number; z: number; yaw: number }[];
  piles: { x: number; z: number; r: number; h: number; seed: number }[];
  rims: { x: number; z: number; n: number }[];
  engines: { x: number; z: number; yaw: number; pal: number }[];
  skips: { x: number; z: number; yaw: number; pal: number }[];
  hoist: { x: number; z: number; yaw: number };
  changer: { x: number; z: number; yaw: number };
  chests: { x: number; z: number; yaw: number; pal: number; h: number }[];
  bench: { r: R2; h: number };
  store: { r: R2; h: number };
  racks: [number, number, number, number, number][];
  pallets: { x: number; z: number; n: number }[];
  crates: MCrate[];
  parts: { x: number; z: number; yaw: number; kind: 'bumper' | 'exhaust' | 'door'; pal: number }[];
  /** painted loading-zone lines [x0, z0, x1, z1] */
  lines: R2[];
  stains: [number, number, number, number, number][];
  tools: [number, number, number][];
  hoses: [number, number][][];
  /** signs on the fence: x, z, facing yaw, kind */
  signs: { x: number; z: number; yaw: number; kind: 'scrap' | 'sticker' | 'warn' }[];
  weeds: [number, number][];
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind: 'prop' });
function obb(x: number, z: number, hw: number, hl: number, yaw: number, y1: number): Box {
  const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => toWorld(x, z, yaw, a, b));
  return B(Math.min(...c.map((p) => p[0])) + 0.05, 0, Math.min(...c.map((p) => p[1])) + 0.05, Math.max(...c.map((p) => p[0])) - 0.05, y1, Math.max(...c.map((p) => p[1])) - 0.05);
}
/** One crushed car body (v1.151.0): the car model (0.24 … 1.45 m without wheels) squashed to STACK_SQ of its height,
 *  so each body's bumpers sit right on the roof of the one below (no gap). */
export const STACK_SQ = 0.55;
/** Crushed height: the body below the waist (0.92 m) is squashed to 55 %, the cabin above it flattened to 10 %. */
export const crush = (y: number) => (y < 0.92 ? y * STACK_SQ : 0.92 * STACK_SQ + (y - 0.92) * 0.1);
export const STACK_LO = crush(0.24), STACK_H = crush(1.45) - crush(0.24) - 0.006;

export function buildScrapYard(): Scrap {
  const H = Math.PI / 2;
  const stacks = [
    { x: 51.6, z: -48.4, yaw: H + 0.05, n: 3, pals: [0, 4, 6] }, { x: 55.95, z: -48.45, yaw: H - 0.04, n: 2, pals: [1, 3] },
    { x: 70.8, z: -48.4, yaw: H + 0.06, n: 3, pals: [7, 2, 0] },
    { x: 78.45, z: -37.4, yaw: 0.03, n: 2, pals: [4, 6] }, { x: 78.45, z: -42.0, yaw: -0.04, n: 3, pals: [3, 1, 5] },
    // v1.182.0: two stacks in front of the office (4 and 6 high) — with the rim stacks they are the way onto its roof
    { x: 76.55, z: -12.45, yaw: 0.02, n: 4, pals: [6, 0, 4, 2] }, { x: 78.45, z: -14.15, yaw: -0.02, n: 6, pals: [1, 5, 3, 7, 0, 6] },
  ];
  const chassis = [{ x: 59.4, z: -45.0, yaw: H + 0.1 }];
  const piles = [{ x: 63.6, z: -41.4, r: 2.4, h: 2.3, seed: 3 }, { x: 57.3, z: -40.9, r: 1.8, h: 1.5, seed: 11 }, { x: 73.3, z: -38.2, r: 1.6, h: 1.4, seed: 23 }];
  const rims = [{ x: 74.9, z: -10.6, n: 5 }, { x: 75.65, z: -9.85, n: 3 }, { x: 78.35, z: -34.3, n: 4 }];
  const engines = [{ x: 68.8, z: -37.4, yaw: 0.3, pal: 0 }, { x: 60.3, z: -48.1, yaw: 1.2, pal: 3 }];
  const skips = [{ x: 54.6, z: -44.7, yaw: 0, pal: 6 }];
  const hoist = { x: 73.9, z: -43.6, yaw: -1.95 };
  const changer = { x: 75.4, z: -32.3, yaw: 0.4 };
  const chests = [{ x: 75.9, z: -29.0, yaw: 0, pal: 0, h: 1.15 }, { x: 76.85, z: -29.05, yaw: 0, pal: 7, h: 0.95 }];
  const bench = { r: [74.3, -25.75, 76.2, -25.12] as R2, h: 0.92 };
  const store = { r: [66.6, -35.5, 69.4, -33.3] as R2, h: 2.3 };
  const racks: Scrap['racks'] = [[78.78, -28.6, 79.45, -25.5, 2.2], [48.15, -16.3, 49.05, -11.4, 2.4]];
  const pallets = [{ x: 50.7, z: -15.7, n: 3 }, { x: 53.3, z: -15.6, n: 1 }, ...engines.map((e) => ({ x: e.x, z: e.z, n: 1 }))];
  const crates: MCrate[] = [{ x: 53.3, z: -15.6, s: 1.1, y: 0.15, army: false }, { x: 53.35, z: -15.6, s: 0.8, y: 1.25, army: false }, { x: 50.7, z: -15.7, s: 0.8, y: 0.45, army: false }];
  // v1.150.0 (Dainis): crate steps against the FRONT fence (north, z −6) — jump onto the low crate, then the tall one,
  // then over the 2.1 m fence onto the pavement (jump height ≈ 1.09 m: 0 → 0.8 → 1.5 → over). Two spots.
  const CLIMB: [number, number][] = []; // v1.219.0: removed — the garage yard is locked (metal gates, cutting torch)
  for (const [x, z] of CLIMB) crates.push({ x: x - 1.15, z: z - 0.3, s: 0.8, y: 0, army: false }, { x, z, s: 1.5, y: 0, army: true });
  const parts: Scrap['parts'] = [
    { x: 62.0, z: -37.2, yaw: 0.4, kind: 'bumper', pal: 0 }, { x: 66.3, z: -44.9, yaw: 1.2, kind: 'exhaust', pal: 0 }, { x: 71.4, z: -40.2, yaw: 0.9, kind: 'door', pal: 4 },
    { x: 55.6, z: -38.6, yaw: -0.5, kind: 'bumper', pal: 0 }, { x: 61.0, z: -34.6, yaw: 1.7, kind: 'door', pal: 0 }, { x: 77.0, z: -46.0, yaw: 0.3, kind: 'exhaust', pal: 0 },
  ];
  const lines: R2[] = [[49.6, -16.6, 54.6, -16.48], [49.6, -10.1, 54.6, -9.98], [54.48, -16.6, 54.6, -9.98]];
  const stains: Scrap['stains'] = [[59.4, -45.0, 2.0, 1.1, H], [70.6, -45.0, 1.6, 1.0, 1.3], [68.8, -37.4, 0.8, 0.6, 0], [60.2, -11.2, 1.4, 0.9, 0.3], [64.0, -15.0, 1.0, 0.7, 1], [52.0, -13.2, 0.9, 0.6, 0.4], [75.5, -32.0, 0.8, 0.6, 0], [54.6, -42.4, 0.7, 0.5, 0.2]];
  const tools: Scrap['tools'] = [[61.4, -43.4, 0.5], [69.4, -42.8, 1.9], [74.5, -31.0, 2.6], [58.8, -13.0, 1.1], [66.0, -36.2, 0.2], [75.2, -26.5, 2.0]];
  const hoses: Scrap['hoses'] = [[[75.4, -31.8], [74.6, -30.6], [73.6, -30.3], [73.25, -29.2]], [[66.6, -34.4], [65.3, -36.1], [64.2, -38.6]], [[60.6, -11.8], [62.4, -13.6], [64.4, -15.0], [65.8, -16.6]]];
  const signs: Scrap['signs'] = [{ x: 67.6, z: -49.93, yaw: 0, kind: 'scrap' }, { x: 67.6, z: -50.07, yaw: Math.PI, kind: 'scrap' }, { x: 79.52, z: -44.8, yaw: -H, kind: 'warn' }, { x: 48.08, z: -40.5, yaw: H, kind: 'sticker' }, { x: 48.08, z: -21.0, yaw: H, kind: 'warn' }];
  const weeds: [number, number][] = [];
  { let s = 51; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let x = 48.6; x < 79; x += 1.3 + R()) weeds.push([x, -49.65 + R() * 0.2]);
    for (let z = -49; z < -26; z += 1.4 + R()) weeds.push([79.2 - R() * 0.2, z]);
    for (let z = -49; z < -6.5; z += 1.5 + R()) weeds.push([48.4 + R() * 0.2, z]);
    for (const p of piles) for (let k = 0; k < 5; k++) { const a = R() * 6.28; weeds.push([p.x + Math.cos(a) * (p.r + 0.1), p.z + Math.sin(a) * (p.r + 0.1)]); }
    for (let k = 0; k < 14; k++) weeds.push([50 + R() * 28, -48 + R() * 12]); } // cracks in the back yard

  const boxes: Box[] = [];
  for (const s of stacks) boxes.push(obb(s.x, s.z, 1.0, 2.25, s.yaw, s.n * STACK_H + 0.05));
  for (const c of chassis) boxes.push(obb(c.x, c.z, 0.85, 2.1, c.yaw, 0.95));
  for (const p of piles) boxes.push(B(p.x - p.r * 0.72, 0, p.z - p.r * 0.72, p.x + p.r * 0.72, p.h * 0.86, p.z + p.r * 0.72));
  for (const r of rims) boxes.push(B(r.x - 0.3, 0, r.z - 0.3, r.x + 0.3, r.n * 0.2, r.z + 0.3));
  for (const e of engines) boxes.push(obb(e.x, e.z, 0.6, 0.6, e.yaw, 0.95));
  for (const k of skips) boxes.push(obb(k.x, k.z, 0.85, 1.75, k.yaw, 1.45));
  boxes.push(B(hoist.x - 0.12, 0, hoist.z - 0.12, hoist.x + 0.12, 1.7, hoist.z + 0.12));
  boxes.push(obb(changer.x, changer.z, 0.42, 0.5, changer.yaw, 0.85));
  for (const c of chests) boxes.push(obb(c.x, c.z, 0.4, 0.3, c.yaw, c.h));
  boxes.push(B(bench.r[0], 0, bench.r[1], bench.r[2], bench.h, bench.r[3]), B(store.r[0], 0, store.r[1], store.r[2], store.h, store.r[3]));
  for (const r of racks) boxes.push(rackBox(r));
  boxes.push(B(50.1, 0, -16.2, 51.3, 1.25, -15.2), B(52.75, 0, -16.15, 53.85, 2.05, -15.05));
  for (const c of crates.slice(3)) boxes.push(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2));
  return { stacks, chassis, piles, rims, engines, skips, hoist, changer, chests, bench, store, racks, pallets, crates, parts, lines, stains, tools, hoses, signs, weeds, boxes };
}
