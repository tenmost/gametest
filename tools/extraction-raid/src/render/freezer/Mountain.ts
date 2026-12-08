// The Mountain climb (v1.175.0): a climbing route up the north cliff behind the forest, used by players who
// permanently unlocked the Ice Pick. Scenery for everyone (the green zone + minimap marker only for Ice Pick owners):
// two fixed ropes clipped to bolts up the rock face, an icy streak, a short ladder for the first metres, a top anchor,
// a coil of rope + supply crate and a CLIMB ROUTE sign at the foot, ice patches on the ground. Toon kit, baked light.
import type { Quality } from '../gfx/envTextures';
import { type V, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import { MOUNTAIN } from '../../sim/mapData';

declare const BABYLON: any;

function signTexture(scene: any) {
  const BB = BABYLON, t = new BB.DynamicTexture('mt_sign', { width: 512, height: 256 }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  g.fillStyle = '#e9d9b4'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#6b4a2a'; g.lineWidth = 14; g.strokeRect(7, 7, 498, 242);
  // a mountain with snow + an ice pick
  g.fillStyle = '#5b6b80'; g.beginPath(); g.moveTo(40, 210); g.lineTo(140, 60); g.lineTo(240, 210); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(140, 60); g.lineTo(112, 102); g.lineTo(128, 96); g.lineTo(140, 108); g.lineTo(154, 94); g.lineTo(168, 102); g.fill();
  g.strokeStyle = '#2f7fc0'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(170, 205); g.lineTo(215, 120); g.stroke();
  g.strokeStyle = '#8e99a4'; g.lineWidth = 9; g.beginPath(); g.moveTo(190, 118); g.quadraticCurveTo(222, 110, 246, 138); g.stroke();
  g.fillStyle = '#3a2a1a'; g.font = 'bold 64px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('CLIMB', 380, 100); g.font = 'bold 44px Arial, sans-serif'; g.fillText('ROUTE', 380, 166);
  t.update(true); return t;
}

export function buildMountainGeo(D2: number, q: Quality) {
  const sunny = (n: V): V => { const k = 0.86 + 0.24 * Math.max(0, n[1]) + 0.1 * Math.max(0, -n[2]); return [k * 1.02, k, k * 0.96]; };
  const K = makeKit(sunny, 9191), { poly, bbox, beam, band, fan, rnd } = K;
  const ROPE: V = [1.25, 0.55, 0.25], ROPE2: V = [0.3, 0.75, 1.25], BOLT: V = [0.72, 0.76, 0.8], ICE: V = [0.86, 0.96, 1.12];
  const zf = D2 - 0.04; // right at the foot of the face
  // icy streaks down the rock where the route goes
  for (const [x, w, top] of [[MOUNTAIN.rope[0] - 0.7, 0.9, 9], [MOUNTAIN.rope[1] + 0.6, 1.1, 11.5]] as [number, number, number][]) {
    const pts: V[] = [];
    for (let k = 0; k <= 6; k++) { const y = (k / 6) * top; pts.push([x - w / 2 * (0.6 + 0.4 * Math.sin(k * 1.7)), y, zf + Math.min(0.42, y * 0.03)]); }
    for (let k = 6; k >= 0; k--) { const y = (k / 6) * top; pts.push([x + w / 2 * (0.6 + 0.4 * Math.cos(k * 1.3)), y, zf + Math.min(0.42, y * 0.03)]); }
    for (let k = 0; k < 6; k++) poly('flat', [pts[k], pts[k + 1], pts[12 - k], pts[13 - k]], ICE, null, [0, 0.05, -1]);
  }
  // two fixed ropes up the face, clipped to bolts every 1.4 m, a top anchor each
  for (const [i, x] of MOUNTAIN.rope.entries()) {
    const col = i ? ROPE2 : ROPE, top = 12.5 - i * 0.8;
    let prev: V = [x, 0.15, zf - 0.32];
    for (let y = 1.4; y <= top; y += 1.4) {
      const sway = Math.sin(y * 0.9 + i) * 0.12, p: V = [x + sway, y, zf - 0.06 + Math.min(0.3, y * 0.024)];
      beam('flat', prev, p, 0.05, 0.05, col, [1, 0, 0]);
      bbox('flat', p[0] - 0.06, y - 0.05, p[2] - 0.03, p[0] + 0.06, y + 0.05, p[2] + 0.05, BOLT, 0.015, false); // bolt + carabiner
      prev = p;
    }
    bbox('flat', prev[0] - 0.22, prev[1] + 0.05, prev[2] - 0.02, prev[0] + 0.22, prev[1] + 0.35, prev[2] + 0.08, [0.5, 0.54, 0.6], 0.03, false); // top anchor plate
    // the loose rope end lying on the ground
    band('flat', x + 0.35, zf - 0.7, 0, 0.32, 0.12, 0.26, 10, col);
  }
  // a short aluminium ladder for the first metres (between the ropes)
  { const x0 = 43.4, x1 = 44.0, zb = zf - 0.55, zt = zf - 0.04, H = 3.6;
    for (const x of [x0, x1]) beam('flat', [x, 0, zb], [x, H, zt], 0.06, 0.05, [0.82, 0.86, 0.9], [1, 0, 0]);
    for (let y = 0.35; y < H - 0.1; y += 0.32) { const z = zb + (zt - zb) * (y / H); beam('flat', [x0, y, z], [x1, y, z], 0.035, 0.035, [0.74, 0.78, 0.84], [0, 0, 1]); } }
  // gear at the foot: a supply crate (solid in the sim), a coil of rope on it, a CLIMB ROUTE sign on a post
  K.crate({ x: MOUNTAIN.x1 + 1.65, z: D2 - 1.15, s: 0.8, y: 0 }, 3);
  band('flat', MOUNTAIN.x1 + 1.65, D2 - 1.15, 0.8, 0.26, 0.92, 0.22, 10, ROPE);
  bbox('wood', MOUNTAIN.x0 - 1.0, 0, D2 - 1.3, MOUNTAIN.x0 - 0.8, 2.2, D2 - 1.1, [0.95, 0.85, 0.72], 0.03);
  { const x = MOUNTAIN.x0 - 0.9, z = D2 - 1.32, y0 = 1.35, y1 = 2.05, w = 0.7;
    bbox('wood', x - w - 0.04, y0 - 0.04, z - 0.06, x + w + 0.04, y1 + 0.04, z - 0.02, [0.86, 0.72, 0.56], 0.02, false);
    poly('sign', [[x + w, y0, z - 0.065], [x - w, y0, z - 0.065], [x - w, y1, z - 0.065], [x + w, y1, z - 0.065]], [1.08, 1.06, 1.0], null, [0, 0, -1], { uv: [[1, 0], [0, 0], [0, 1], [1, 1]] }); }
  // snow + ice on the ground at the foot of the cliff, a few frosty stones
  for (let k = 0; k < 7; k++) {
    const cx = MOUNTAIN.x0 - 1 + k * 1.55 + rnd() * 0.6, cz = D2 - 0.4 - rnd() * 1.6, y = 0.012 + k * 0.0013, ring: V[] = [];
    for (let j = 0; j < 10; j++) { const a = (j / 10) * Math.PI * 2, r = 0.5 + rnd() * 0.5; ring.push([cx + Math.cos(a) * r * 1.3, y, cz + Math.sin(a) * r * 0.7]); }
    fan('flat', [cx, y, cz], ring, [0, 1, 0], k % 2 ? ICE : [1.12, 1.15, 1.18], [1, 0, 0], [0, 0, 1]);
  }
  for (const [x, s] of [[MOUNTAIN.x0 + 0.4, 0.42], [MOUNTAIN.x1 - 0.3, 0.55], [MOUNTAIN.x1 + 0.6, 0.35]] as [number, number][]) {
    bbox('concrete', x - s, 0, D2 - 0.3 - s * 0.5, x + s, s * 1.1, D2 - 0.3 + s * 0.6, [0.82, 0.84, 0.9], 0.12);
    bbox('flat', x - s * 0.8, s * 1.1 - 0.02, D2 - 0.3 - s * 0.35, x + s * 0.8, s * 1.1 + 0.07, D2 - 0.3 + s * 0.45, [1.15, 1.18, 1.22], 0.05, false);
  }
  void q;
  return { bufs: K.bufs, faces: K.faces };
}

export class MountainView {
  meshes: any[] = [];
  private sign: any = null;
  constructor(scene: any, D2: number, q: Quality) {
    for (const mesh of toonMeshes(scene, buildMountainGeo(D2, q).bufs, q, () => (this.sign = signTexture(scene)), 'mt_')) this.meshes.push(mesh);
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.sign?.dispose?.(); }
}
