// Storage racks: solid to walk into, but shots only hit what is drawn (v1.183.1).
import type { Box, BoxKind } from './mapData';
import { V3, v3 } from './math';

/** Shot parts of a toon-kit storage rack [x0, z0, x1, z1, h] (render/toon/kit.ts `rack`): the four uprights, each shelf
 *  (beams + planks) and a low band for the stock on the lower three shelves. Arrows fly through the open gaps between. */
export function rackShot(r: [number, number, number, number, number]): { min: V3; max: V3 }[] {
  const [a, b, c, e, h] = r, out: { min: V3; max: V3 }[] = [];
  const P = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => out.push({ min: v3(x0, y0, z0), max: v3(x1, y1, z1) });
  for (const x of [a, c - 0.1]) for (const z of [b, e - 0.1]) P(x, 0, z, x + 0.1, h, z + 0.1);
  const levels = [0.12, h * 0.4, h * 0.75, h - 0.06];
  levels.forEach((y, i) => P(a, y, b, c, i < 3 ? y + 0.34 : y + 0.12, e));
  return out;
}
/** A solid rack box (blocks walking) whose shots only hit the drawn parts. */
export function rackBox(r: [number, number, number, number, number], kind: BoxKind = 'prop'): Box {
  return { min: v3(r[0], 0, r[1]), max: v3(r[2], r[4], r[3]), kind, shot: rackShot(r) };
}
