// v1.179.0 DUNGEON RECORD BOARD (Dainis: "a huge board in the game with the dungeon records"). A cartoon billboard
// on the car park's south pavement facing the Mega Market door: wooden posts + plank back panel + orange frame + a
// teal roof cap (toon kit, baked light) and a painted sign (canvas) with each dungeon's top 3 this week and the
// all-time record. The numbers come from the server (meta/dungeonBoard): read at raid load, refreshed every 90 s.
import { t } from '../../i18n';
import type { RecordBoard } from '../../sim/district';
import { makeKit, SUN, dot, type V } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import { DG_IDS, cachedBoard, fetchBoard, fmtRun, type DgBoard, type DgId } from '../../meta/dungeonBoard';

declare const BABYLON: any;
type Quality = 0 | 1 | 2;

const WOOD: V = [0.86, 0.62, 0.42], FRAME: V = [1.2, 0.56, 0.2], CAP: V = [0.26, 0.62, 0.66], BOLT: V = [0.5, 0.5, 0.52];

/** Geometry of the board (pure: no Babylon). Front face of the plank panel = b.z; frame strips stand 8 cm proud of it. */
export function buildBoardGeo(b: RecordBoard) {
  const BRIGHT = 1.22;
  const k = makeKit((n) => (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 97531);
  const { bbox, beam } = k;
  const zf = b.z, zb = b.z - b.t;
  // posts behind the panel (1 cm gap), up to the roof cap
  for (const x of b.legX) bbox('wood', x - 0.17, 0, zb - 0.36, x + 0.17, b.y1 + 0.18, zb + 0.01, WOOD, 0.05, false);
  // plank back panel
  bbox('planks', b.x0 - 0.15, b.y0 - 0.15, zb + 0.02, b.x1 + 0.15, b.y1 + 0.15, zf, WOOD, 0.04, false);
  // tie beam between the posts, under the panel
  bbox('wood', b.legX[0] + 0.17, b.y0 - 0.45, zb - 0.3, b.legX[1] - 0.17, b.y0 - 0.17, zb - 0.06, WOOD, 0.03, false);
  // orange frame round the sign (proud of the planks; the corners overlap only inside the strips' own volume)
  const fw = 0.2, fz0 = zf, fz1 = zf + 0.09;
  bbox('flat', b.x0 - 0.15, b.y0 - 0.15, fz0, b.x1 + 0.15, b.y0 - 0.15 + fw, fz1, FRAME, 0.035, false);
  bbox('flat', b.x0 - 0.15, b.y1 + 0.15 - fw, fz0, b.x1 + 0.15, b.y1 + 0.15, fz1, FRAME, 0.035, false);
  bbox('flat', b.x0 - 0.15, b.y0 + 0.04, fz0 + 0.005, b.x0 - 0.15 + fw, b.y1 - 0.04, fz1 - 0.005, FRAME, 0.035, false);
  bbox('flat', b.x1 + 0.15 - fw, b.y0 + 0.04, fz0 + 0.005, b.x1 + 0.15, b.y1 - 0.04, fz1 - 0.005, FRAME, 0.035, false);
  // teal roof cap over the top, sloping a little to the front
  bbox('flat', b.x0 - 0.45, b.y1 + 0.18, zb - 0.48, b.x1 + 0.45, b.y1 + 0.42, zf + 0.5, CAP, 0.06, false);
  // two lamp arms with lamp heads over the sign
  for (const x of [b.x0 + 1.6, b.x1 - 1.6]) {
    beam('flat', [x, b.y1 + 0.3, zf + 0.45], [x, b.y1 + 0.3, zf + 1.05], 0.07, 0.07, BOLT, [1, 0, 0]);
    bbox('flat', x - 0.2, b.y1 + 0.12, zf + 0.92, x + 0.2, b.y1 + 0.34, zf + 1.22, CAP, 0.04, false);
  }
  return k;
}

const CW = 1024, CH = 500;
const NAMES: Record<DgId, [string, string]> = { factory: ['ABANDONED FACTORY', '#e8833a'], sewers: ['ABANDONED SEWERS', '#58b86a'], freezer: ['ABANDONED FREEZER', '#5bb6e8'] };

/** Paint the sign (also used by the bench to check the look). */
export function paintBoard(g: CanvasRenderingContext2D, data: DgBoard | null, offline: boolean) {
  const rr = (x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // dark wood-brown board with soft painted planks
  const bg = g.createLinearGradient(0, 0, 0, CH); bg.addColorStop(0, '#3a2a1e'); bg.addColorStop(1, '#2a1d14'); g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
  g.globalAlpha = 0.08; for (let y = 0; y < CH; y += 50) { g.fillStyle = (y / 50) % 2 ? '#000' : '#fff'; g.fillRect(0, y, CW, 2); } g.globalAlpha = 1;
  const font = (px: number, w = 800) => `${w} ${px}px "Lilita One", "Arial Black", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // header
  g.fillStyle = '#f2c056'; g.font = font(54); g.lineWidth = 8; g.strokeStyle = '#1a110a'; g.strokeText(t('DUNGEON RECORDS'), CW / 2, 46); g.fillText(t('DUNGEON RECORDS'), CW / 2, 46);
  g.fillStyle = '#e9dcc2'; g.font = font(20, 600); g.fillText(t('Fastest clears: arrive → clear every enemy → come back out · new week every Monday'), CW / 2, 92);
  const colW = 312, gap = 20, x0 = (CW - colW * 3 - gap * 2) / 2;
  DG_IDS.forEach((d, i) => {
    const x = x0 + i * (colW + gap), y = 116, [nm0, col] = NAMES[d], name = t(nm0);
    rr(x, y, colW, 340, 16); g.fillStyle = 'rgba(0,0,0,.32)'; g.fill(); g.lineWidth = 3; g.strokeStyle = col; g.stroke();
    rr(x + 10, y + 10, colW - 20, 44, 10); g.fillStyle = col; g.fill();
    g.fillStyle = '#1a110a'; let fs = 27; g.font = font(fs); while (g.measureText(name).width > colW - 40 && fs > 14) g.font = font(--fs); g.fillText(name, x + colW / 2, y + 33);
    g.fillStyle = '#f2c056'; g.font = font(19, 700); g.fillText(t('THIS WEEK'), x + colW / 2, y + 78);
    const wk = data?.week[d] ?? [];
    const medal = ['#f2c056', '#cfd6dc', '#d08a4c'];
    for (let r = 0; r < 3; r++) {
      const ry = y + 112 + r * 52, e = wk[r];
      g.beginPath(); g.arc(x + 34, ry, 17, 0, Math.PI * 2); g.fillStyle = e ? medal[r] : 'rgba(255,255,255,.12)'; g.fill();
      g.fillStyle = '#1a110a'; g.font = font(20); g.fillText(String(r + 1), x + 34, ry + 1);
      g.textAlign = 'left'; g.fillStyle = e ? '#fbf0d8' : 'rgba(251,240,216,.4)'; g.font = font(23, 700);
      let n = e ? e.n : r === 0 ? (offline ? t('— no connection —') : t('be the first!')) : '—';
      while (g.measureText(n).width > colW - 150 && n.length > 3) n = n.slice(0, -2) + '…';
      g.fillText(n, x + 62, ry + 1);
      g.textAlign = 'right'; g.fillStyle = '#9fe08a'; g.font = font(24); if (e) g.fillText(fmtRun(e.ms), x + colW - 16, ry + 1);
      g.textAlign = 'center';
    }
    // all-time record
    const ry = y + 276; rr(x + 10, ry, colW - 20, 56, 10); g.fillStyle = 'rgba(242,192,86,.16)'; g.fill();
    g.fillStyle = '#f2c056'; g.font = font(16, 700); g.fillText(t('★ ALL-TIME RECORD ★'), x + colW / 2, ry + 15);
    const rec = data?.record[d];
    g.font = font(22, 700); g.fillStyle = rec ? '#fbf0d8' : 'rgba(251,240,216,.4)';
    let rn = rec ? `${rec.n}  ${fmtRun(rec.ms)}` : 'nobody yet';
    while (g.measureText(rn).width > colW - 30 && rn.length > 6) rn = rn.slice(0, -2);
    g.fillText(rn, x + colW / 2, ry + 39);
  });
  g.fillStyle = '#d9c7a5'; g.font = font(17, 600); g.fillText(t('Log in on joyjoy.gg to get on the board · the server keeps the time'), CW / 2, CH - 26);
}

export class RecordBoardView {
  meshes: any[] = [];
  private tex: any; private timer: any;
  constructor(scene: any, b: RecordBoard, q: Quality) {
    const BB = BABYLON;
    const k = buildBoardGeo(b);
    this.meshes.push(...toonMeshes(scene, k.bufs, q, undefined, 'rboard_'));
    // the sign: a plane 2.5 cm in front of the planks, inside the frame
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const sign = BB.MeshBuilder.CreatePlane('rboard_sign', { width: w, height: h }, scene);
    sign.position.set((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.z + 0.025);
    sign.rotation.y = Math.PI; // the plane faces -z; turn it to face the car park (+z)
    this.tex = new BB.DynamicTexture('rboard_tex', { width: CW, height: CH }, scene, true);
    this.tex.hasAlpha = false;
    const mt = new BB.StandardMaterial('rboard_m', scene);
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = new BB.Color3(0.94, 0.94, 0.94);
    mt.diffuseTexture = this.tex;
    sign.material = mt; sign.isPickable = false; sign.freezeWorldMatrix();
    this.meshes.push(sign);
    this.draw(cachedBoard(), false);
    const load = () => fetchBoard().then((d) => this.draw(d, !d));
    load();
    this.timer = setInterval(load, 90000);
    scene.onDisposeObservable.add(() => clearInterval(this.timer));
  }
  private draw(d: DgBoard | null, offline: boolean) {
    if (!this.tex) return;
    const g = this.tex.getContext() as CanvasRenderingContext2D;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); paintBoard(g, d, offline); g.restore();
    this.tex.update(true);
  }
}
