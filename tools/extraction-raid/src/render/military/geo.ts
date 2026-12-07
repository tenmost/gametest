// Military outpost (north-west corner) — first, plain visual pass: every collision box drawn with its look (olive
// fence, weathered concrete, metal, wood, sandbags, olive truck, canvas),
// pad is gone (v1.99.1) and the camouflage net. Emitted into the outdoor district's buffers (no extra draw calls).
import type { GeoCtx } from '../garage/geo';
import type { DMat } from '../district/layout';
import type { Military, MLook } from '../../sim/military';

type RGB = [number, number, number];
const LOOK: Record<MLook, [DMat, RGB]> = {
  fence: ['corr', [0.62, 0.66, 0.5]], concrete: ['concrete', [0.86, 0.84, 0.8]], metal: ['metal', [0.5, 0.5, 0.46]],
  wood: ['wood', [0.85, 0.7, 0.5]], sand: ['vehicle', [0.78, 0.68, 0.48]], olive: ['vehicle', [0.4, 0.45, 0.28]],
  truck: ['vehicle', [0.36, 0.41, 0.25]], canvas: ['vehicle', [0.5, 0.52, 0.36]], step: ['metal', [0.42, 0.42, 0.4]],
  barrier: ['concrete', [0.92, 0.88, 0.84]], dark: ['metal', [0.18, 0.2, 0.18]],
};

export function militaryGeo(m: Military, C: GeoCtx) {
  const { lbox, all, quad, flat } = C;
  const I = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  // yard: dusty asphalt
  { const [x0, z0, x1, z1] = m.yard; flat('asphalt', x0, z0, x1, z1, 0.02, [0.78, 0.76, 0.7]); }
  // every collision box with its look (floor inside the command building is the yard asphalt)
  for (const { b, look } of m.vis) {
    const [mat, c] = LOOK[look];
    lbox(I, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, all(mat, c, b.min.y > 0.01 ? '' : 'b'));
  }
  // roof antenna mast (+ cross bars, red light) and a satellite dish on the concrete building
  { const H = m.hq, x = H.x1 - 2.2, z = H.z1 - 2.2, y0 = H.top + 0.3, y1 = y0 + 6.5;
    for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) lbox(I, x + dx - 0.04, y0, z + dz - 0.04, x + dx + 0.04, y1, z + dz + 0.04, all('metal', [0.45, 0.45, 0.42]));
    for (let y = y0 + 0.8; y < y1; y += 1.1) lbox(I, x - 0.29, y, z - 0.29, x + 0.29, y + 0.05, z + 0.29, all('metal', [0.42, 0.42, 0.4], ''));
    lbox(I, x - 0.12, y1, z - 0.12, x + 0.12, y1 + 0.2, z + 0.12, all('glow', [1.6, 0.2, 0.15], ''));
    const dx = H.x0 + 3, dz = H.z0 + 3, dy = H.top + 1.3;
    lbox(I, dx - 0.08, H.top + 0.3, dz - 0.08, dx + 0.08, dy, dz + 0.08, all('metal', [0.3, 0.3, 0.3]));
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2, R = 1.1, C: [number, number, number] = [dx, dy + 0.55, dz + 0.35];
      quad('metal', [C[0], C[1], C[2] + 0.25], [dx + Math.cos(a) * R, dy + 0.55 + Math.sin(a) * R, dz], [dx + Math.cos(b) * R, dy + 0.55 + Math.sin(b) * R, dz], [C[0], C[1], C[2] + 0.25], [0.85, 0.85, 0.82]);
      quad('metal', [C[0], C[1], C[2] + 0.25], [dx + Math.cos(b) * R, dy + 0.55 + Math.sin(b) * R, dz], [dx + Math.cos(a) * R, dy + 0.55 + Math.sin(a) * R, dz], [C[0], C[1], C[2] + 0.25], [0.6, 0.6, 0.58]); }
  }
  // camouflage net (both sides, slight sag)
  { const n = m.net, ym = n.y - 0.25, xm = (n.x0 + n.x1) / 2, zm = (n.z0 + n.z1) / 2, c: RGB = [0.42, 0.48, 0.3], c2: RGB = [0.3, 0.34, 0.22];
    const P: [number, number, number][] = [[n.x0, n.y, n.z0], [n.x1, n.y, n.z0], [n.x1, n.y, n.z1], [n.x0, n.y, n.z1]], M: [number, number, number] = [xm, ym, zm];
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; quad('vehicle', a, M, M, b, c); quad('vehicle', b, M, M, a, c2); }
  }
}
