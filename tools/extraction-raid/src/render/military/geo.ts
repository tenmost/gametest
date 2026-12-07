// Military outpost (north-west corner) — first, plain visual pass: every collision box drawn with its look (olive
// fence, weathered concrete, metal, wood, sandbags, olive truck, canvas), plus the yard's dusty asphalt, the helipad
// (concrete + painted H) and the camouflage net. Emitted into the outdoor district's buffers (no extra draw calls).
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
  // yard: dusty asphalt; helipad: concrete slab + painted H + circle marks
  { const [x0, z0, x1, z1] = m.yard; flat('asphalt', x0, z0, x1, z1, 0.02, [0.78, 0.76, 0.7]); }
  { const [x0, z0, x1, z1] = m.pad, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, Y = 0.05;
    lbox(I, x0, 0, z0, x1, Y, z1, all('concrete', [0.8, 0.8, 0.78]));
    const Wc: RGB = [1.25, 1.2, 1.0], Y2 = Y + 0.01;
    flat('paint', cx - 2.2, cz - 3, cx - 1.4, cz + 3, Y2, Wc); flat('paint', cx + 1.4, cz - 3, cx + 2.2, cz + 3, Y2, Wc); flat('paint', cx - 1.4, cz - 0.4, cx + 1.4, cz + 0.4, Y2, Wc);
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, b = ((k + 0.6) / 24) * Math.PI * 2, r0 = 5.0, r1 = 5.5;
      quad('paint', [cx + Math.sin(a) * r1, Y2, cz + Math.cos(a) * r1], [cx + Math.sin(b) * r1, Y2, cz + Math.cos(b) * r1], [cx + Math.sin(b) * r0, Y2, cz + Math.cos(b) * r0], [cx + Math.sin(a) * r0, Y2, cz + Math.cos(a) * r0], [1.2, 1.05, 0.3]); }
  }
  // every collision box with its look (floor inside the command building is the yard asphalt)
  for (const { b, look } of m.vis) {
    const [mat, c] = LOOK[look];
    lbox(I, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, all(mat, c, b.min.y > 0.01 ? '' : 'b'));
  }
  // camouflage net (both sides, slight sag)
  { const n = m.net, ym = n.y - 0.25, xm = (n.x0 + n.x1) / 2, zm = (n.z0 + n.z1) / 2, c: RGB = [0.42, 0.48, 0.3], c2: RGB = [0.3, 0.34, 0.22];
    const P: [number, number, number][] = [[n.x0, n.y, n.z0], [n.x1, n.y, n.z0], [n.x1, n.y, n.z1], [n.x0, n.y, n.z1]], M: [number, number, number] = [xm, ym, zm];
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; quad('vehicle', a, M, M, b, c); quad('vehicle', b, M, M, a, c2); }
  }
}
