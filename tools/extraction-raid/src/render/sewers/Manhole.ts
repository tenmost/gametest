// The sewer manhole on the main map's front road (v1.165.0): a round, rusty cast-iron cover set into the asphalt —
// just road furniture (no prompt, no marker). Only a player carrying the Sewer Access Note can use it (sim/World).
import { MANHOLE } from '../../sim/mapData';

declare const BABYLON: any;

function coverTexture(scene: any) {
  const BB = BABYLON, N = 256, t = new BB.DynamicTexture('mh_tex', { width: N, height: N }, scene, true), g: CanvasRenderingContext2D = t.getContext();
  const c = N / 2;
  g.clearRect(0, 0, N, N);
  // outer frame (worn grey-brown), then the iron cover
  g.fillStyle = '#5c5a54'; g.beginPath(); g.arc(c, c, c - 1, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#3a3c3d'; g.beginPath(); g.arc(c, c, c * 0.86, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#1e2021'; g.lineWidth = 6; g.beginPath(); g.arc(c, c, c * 0.86, 0, Math.PI * 2); g.stroke();
  // raised grid pattern (cartoon: light tops, dark gaps)
  g.save(); g.beginPath(); g.arc(c, c, c * 0.76, 0, Math.PI * 2); g.clip();
  for (let k = -6; k <= 6; k++) for (let j = -6; j <= 6; j++) {
    const x = c + k * 19 - 7, y = c + j * 19 - 7;
    g.fillStyle = (k + j) % 2 ? '#585b5c' : '#4f5253'; g.fillRect(x, y, 14, 14);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, 14, 3);
  }
  g.restore();
  // centre plate with two lifting holes
  g.fillStyle = '#44474a'; g.beginPath(); g.arc(c, c, c * 0.26, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#26282a'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#111'; for (const dx of [-18, 18]) { g.beginPath(); g.ellipse(c + dx, c, 7, 4, 0, 0, Math.PI * 2); g.fill(); }
  // rust + grime blotches
  let sd = 5; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let k = 0; k < 16; k++) {
    const a = r() * Math.PI * 2, d = r() * c * 0.8, rr = 6 + r() * 16;
    g.fillStyle = r() < 0.6 ? 'rgba(150,84,46,.45)' : 'rgba(40,36,30,.4)';
    g.beginPath(); g.ellipse(c + Math.cos(a) * d, c + Math.sin(a) * d, rr, rr * 0.7, a, 0, Math.PI * 2); g.fill();
  }
  t.update(true); t.hasAlpha = true; t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE;
  return t;
}

export class ManholeView {
  meshes: any[] = [];
  constructor(scene: any) {
    const BB = BABYLON, m = BB.MeshBuilder.CreateDisc('mh_cover', { radius: MANHOLE.r + 0.14, tessellation: 28 }, scene);
    m.rotation.x = Math.PI / 2; m.position.set(MANHOLE.x, 0.034, MANHOLE.z); m.rotation.y = 0.6;
    const mt = new BB.StandardMaterial('mh_mat', scene);
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black();
    mt.emissiveColor = BB.Color3.White(); mt.diffuseTexture = coverTexture(scene); mt.useAlphaFromDiffuseTexture = true; mt.diffuseTexture.hasAlpha = true;
    mt.zOffset = -3; mt.freeze();
    m.material = mt; m.isPickable = false; m.freezeWorldMatrix();
    this.meshes.push(m);
  }
}
