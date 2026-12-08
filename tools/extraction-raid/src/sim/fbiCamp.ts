// FBI INVESTIGATION CAMP (v1.149.0, Dainis: "make the petrol station + UFO site more interesting, mysterious and
// memorable — and a real place to fight in"). Extra things round the crashed saucer, added to the crash site:
// a light-tower trailer, water-filled barriers that break the long open strips along the cordon, rugged
// equipment cases, a containment pod with a glowing sample, sensor dishes aimed at the saucer, purple alien
// fragments sticking out of the forecourt (big ones = full cover), small glowing shards, numbered evidence
// markers, biohazard boards at the openings, ground cables, an ice chest + a propane cage by the shop door.
// Pure data: shapes for render (render/district/layout.ts fbiGeo, CrashView glows) + collision boxes.
import { v3 } from './math';
import type { Box } from './mapData';
import { toWorld } from './district';

export const PAD = 0.12; // = crashSite PAD_H (forecourt top)
export interface Frag { x: number; z: number; h: number; r: number; yaw: number; lean: number }
export interface FbiCamp {
  tower: { x: number; z: number; yaw: number };
  frags: Frag[];
  shards: Frag[];
  pod: { x: number; z: number; yaw: number };
  cases: { x: number; z: number; w: number; l: number; h: number; yaw: number; olive: boolean; y: number }[];
  barriers: { x: number; z: number; yaw: number; len: number }[];
  dishes: { x: number; z: number; yaw: number }[];
  markers: { x: number; z: number; n: number }[];
  boards: { x: number; z: number; yaw: number }[];
  /** ground cables (polylines on the forecourt) */
  cables: [number, number][][];
  /** glowing alien goo on the forecourt: x, z, rx, rz, yaw */
  goo: [number, number, number, number, number][];
  ice: { x: number; z: number; yaw: number };
  propane: { x: number; z: number; yaw: number };
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box => ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind: 'prop' });
function obb(x: number, z: number, hw: number, hl: number, yaw: number, y1: number): Box {
  const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => toWorld(x, z, yaw, a, b));
  return B(Math.min(...c.map((p) => p[0])) + 0.04, 0, Math.min(...c.map((p) => p[1])) + 0.04, Math.max(...c.map((p) => p[0])) - 0.04, y1, Math.max(...c.map((p) => p[1])) - 0.04);
}

export function buildFbiCamp(): FbiCamp {
  const tower = { x: 76.2, z: 40.0, yaw: -2.85 }; // lamps face the saucer
  // big fragments (cover) round the saucer + small glowing shards (decoration)
  const frags: Frag[] = [{ x: 66.4, z: 33.3, h: 2.5, r: 0.75, yaw: 0.4, lean: 0.25 }, { x: 78.6, z: 27.4, h: 2.1, r: 0.6, yaw: 1.2, lean: -0.3 }, { x: 73.9, z: 16.4, h: 1.9, r: 0.6, yaw: 2.1, lean: 0.35 }];
  const shards: Frag[] = [];
  { let s = 91; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const [cx, cz] of [[66.4, 33.3], [78.6, 27.4], [73.9, 16.4], [64.6, 20.0], [69.8, 31.8]]) for (let k = 0; k < 3; k++) {
      const a = R() * 6.28, d = 0.9 + R() * 1.1; shards.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, h: 0.25 + R() * 0.45, r: 0.08 + R() * 0.08, yaw: R() * 6, lean: (R() - 0.5) * 0.9 }); } }
  const pod = { x: 77.6, z: 14.6, yaw: 0.2 };
  const cases: FbiCamp['cases'] = [
    { x: 55.6, z: 17.2, w: 1.0, l: 0.6, h: 0.45, yaw: 0.1, olive: false, y: 0 }, { x: 55.62, z: 17.2, w: 0.8, l: 0.5, h: 0.4, yaw: -0.15, olive: true, y: 0.45 },
    { x: 64.9, z: 19.0, w: 0.9, l: 0.6, h: 0.5, yaw: 0.5, olive: false, y: 0 },
    { x: 68.6, z: 40.8, w: 1.1, l: 0.65, h: 0.5, yaw: 0, olive: true, y: 0 }, { x: 68.6, z: 40.8, w: 1.0, l: 0.6, h: 0.45, yaw: 0.12, olive: false, y: 0.5 }, { x: 68.62, z: 40.79, w: 0.7, l: 0.45, h: 0.35, yaw: -0.2, olive: false, y: 0.95 },
    { x: 71.0, z: 40.9, w: 0.9, l: 0.6, h: 0.45, yaw: 0.3, olive: true, y: 0 },
  ];
  // barriers: north strip (between the shop corner and the tower) + south strip east of the sedan
  const barriers = [{ x: 59.6, z: 41.4, yaw: Math.PI / 2 + 0.08, len: 2.0 }, { x: 64.2, z: 41.2, yaw: Math.PI / 2 - 0.05, len: 2.0 },
    { x: 75.6, z: 11.6, yaw: Math.PI / 2, len: 2.0 }, { x: 77.9, z: 11.7, yaw: Math.PI / 2 - 0.1, len: 2.0 }];
  const dishes = [{ x: 70.2, z: 33.6, yaw: Math.atan2(71.6 - 70.2, 24.6 - 33.6) }, { x: 64.3, z: 37.6, yaw: Math.atan2(71.6 - 64.3, 24.6 - 37.6) }];
  const markers = [{ x: 65.2, z: 31.6, n: 1 }, { x: 67.8, z: 31.4, n: 2 }, { x: 76.9, z: 25.8, n: 3 }, { x: 72.6, z: 17.7, n: 4 }, { x: 75.4, z: 15.6, n: 5 }, { x: 63.9, z: 19.6, n: 6 }];
  const boards = [{ x: 45.9, z: 21.5, yaw: -Math.PI / 2 }, { x: 45.9, z: 30.5, yaw: -Math.PI / 2 }, { x: 58.2, z: 9.6, yaw: Math.PI }, { x: 66.8, z: 9.6, yaw: Math.PI }];
  const cables: [number, number][][] = [
    [[73.6, 40.3], [74.8, 40.6], [75.4, 40.1]], // generator → light tower
    [[64.6, 13.4], [65.6, 14.6], [66.4, 15.6], [66.6, 17.9]], // old generator → table
    [[64.6, 13.4], [70.0, 12.6], [75.0, 13.4], [77.0, 14.1]], // → containment pod
    [[73.6, 40.3], [71.8, 37.6], [70.4, 34.2]], // → dish
    [[66.6, 17.9], [70.0, 22.6]],
  ];
  const goo: FbiCamp['goo'] = [[67.0, 31.8, 1.4, 0.8, 0.3], [70.8, 18.8, 1.2, 0.7, 1.1], [77.6, 25.4, 1.0, 0.6, 2.2], [74.6, 30.8, 0.9, 0.5, 0.7]];
  const ice = { x: 52.3, z: 30.4, yaw: 0 }, propane = { x: 57.8, z: 30.45, yaw: 0 };

  const boxes: Box[] = [];
  boxes.push(obb(tower.x, tower.z, 0.75, 1.3, tower.yaw, 1.6), B(tower.x - 0.15, 0, tower.z - 0.15, tower.x + 0.15, 6.6, tower.z + 0.15));
  for (const f of frags) boxes.push(B(f.x - f.r * 0.85, 0, f.z - f.r * 0.85, f.x + f.r * 0.85, f.h * 0.92, f.z + f.r * 0.85));
  boxes.push(obb(pod.x, pod.z, 0.6, 0.8, pod.yaw, 2.0));
  for (const c of cases) if (c.y === 0) { const top = cases.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < 0.1).reduce((m, q) => Math.max(m, q.y + q.h), 0); boxes.push(obb(c.x, c.z, c.w / 2, c.l / 2, c.yaw, top)); }
  for (const b of barriers) boxes.push(obb(b.x, b.z, 0.3, b.len / 2, b.yaw, 1.0));
  boxes.push(obb(ice.x, ice.z, 0.57, 0.34, ice.yaw, 0.92), obb(propane.x, propane.z, 0.66, 0.36, propane.yaw, 1.54));
  return { tower, frags, shards, pod, cases, barriers, dishes, markers, boards, cables, goo, ice, propane, boxes };
}
