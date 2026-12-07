// Painted labels for the UFO crash site (one 1024² canvas atlas, drawn once per session) + the repeating
// FBI cordon tape. Region uv = [u0, v0 (bottom), u1, v1 (top)] for a texture with the default invertY.
declare const BABYLON: any;

const A = 1024;
/** canvas rect (x, y from top, w, h) → uv rect */
const R = (x: number, y: number, w: number, h: number): [number, number, number, number] => [x / A, 1 - (y + h) / A, (x + w) / A, 1 - y / A];
export const LBL = {
  fuel: R(0, 0, 512, 128), fuelBurnt: R(512, 0, 512, 128), fuelTank: R(0, 128, 512, 128),
  fbi: R(512, 128, 256, 128), fbiTent: R(768, 128, 256, 128), shop: R(0, 256, 512, 256), screen: R(512, 256, 256, 128),
};
export type LabelKey = keyof typeof LBL;

let atlasCanvas: HTMLCanvasElement | null = null, tapeCanvas: HTMLCanvasElement | null = null;

function drop(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string) {
  g.fillStyle = col; g.beginPath(); g.moveTo(x, y - s); g.bezierCurveTo(x + s * 0.9, y + s * 0.1, x + s * 0.7, y + s, x, y + s); g.bezierCurveTo(x - s * 0.7, y + s, x - s * 0.9, y + s * 0.1, x, y - s); g.fill();
}
function fuelSign(g: CanvasRenderingContext2D, x: number, y: number, burnt: boolean) {
  g.fillStyle = '#b3201b'; g.fillRect(x, y, 512, 128);
  g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y + 8, 512, 6);
  drop(g, x + 92, y + 58, 34, '#f4f1ea');
  g.fillStyle = '#f4f1ea'; g.font = '900 92px Arial Black, Impact, sans-serif'; g.textBaseline = 'middle'; g.fillText('FUEL', x + 150, y + 68);
  // weathering
  for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(40,20,15,${Math.random() * 0.25})`; g.fillRect(x + Math.random() * 512, y + Math.random() * 128, 2 + Math.random() * 8, 1 + Math.random() * 4); }
  if (burnt) { const gr = g.createLinearGradient(x + 512, 0, x, 0); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(0.55, 'rgba(20,14,10,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, y, 512, 128); }
}

function paintAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = A;
  const g = c.getContext('2d')!;
  g.fillStyle = '#777'; g.fillRect(0, 0, A, A);
  fuelSign(g, 0, 0, false); fuelSign(g, 512, 0, true);
  // tank side: light paint, red band, red FUEL
  g.fillStyle = '#dcd8cf'; g.fillRect(0, 128, 512, 128);
  g.fillStyle = '#b3201b'; g.fillRect(0, 128 + 96, 512, 22);
  drop(g, 70, 128 + 50, 30, '#b3201b');
  g.fillStyle = '#b3201b'; g.font = '900 78px Arial Black, Impact, sans-serif'; g.textBaseline = 'middle'; g.fillText('FUEL', 120, 128 + 52);
  for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(110,60,30,${Math.random() * 0.35})`; g.fillRect(Math.random() * 512, 128 + Math.random() * 128, 2 + Math.random() * 10, 1 + Math.random() * 6); }
  // FBI on black (vehicles) and on olive (tent)
  for (const [x, bg] of [[512, '#141618'], [768, '#5a6342']] as [number, string][]) {
    g.fillStyle = bg; g.fillRect(x, 128, 256, 128);
    g.fillStyle = '#f2f2ee'; g.font = '900 96px Arial Black, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FBI', x + 128, 128 + 68); g.textAlign = 'left';
  }
  // shop window: warm light, shelves, a counter, dirt on the glass
  { const x = 0, y = 256, w = 512, h = 256;
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#ffcf7a'); gr.addColorStop(1, '#c97a2c'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(60,35,15,.75)'; g.fillRect(x + 20 + k * 100, y + 60, 70, 150); for (let s = 0; s < 4; s++) { g.fillStyle = `hsl(${Math.random() * 360},45%,${35 + Math.random() * 20}%)`; for (let i = 0; i < 6; i++) g.fillRect(x + 24 + k * 100 + i * 11, y + 66 + s * 36, 8, 22); } }
    g.fillStyle = 'rgba(50,30,15,.85)'; g.fillRect(x + 300, y + 170, 180, 86);
    g.fillStyle = 'rgba(255,240,200,.35)'; for (let k = 0; k < 6; k++) g.fillRect(x + 30 + k * 85, y + 10, 40, 8);
    for (let k = 0; k < 300; k++) { g.fillStyle = `rgba(60,50,40,${Math.random() * 0.3})`; g.fillRect(x + Math.random() * w, y + Math.random() * h, 3 + Math.random() * 14, 2 + Math.random() * 10); }
    g.strokeStyle = 'rgba(30,25,20,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 380, y + 20); g.lineTo(x + 330, y + 110); g.lineTo(x + 420, y + 150); g.stroke(); // crack
  }
  // monitor screen: dark blue UI with a radar ring + scan lines
  { const x = 512, y = 256; g.fillStyle = '#0b2a4a'; g.fillRect(x, y, 256, 128);
    g.strokeStyle = '#4fd1ff'; g.lineWidth = 3; g.beginPath(); g.arc(x + 70, y + 64, 42, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(x + 70, y + 64, 20, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#9ff0ff'; for (let k = 0; k < 6; k++) g.fillRect(x + 130, y + 18 + k * 17, 40 + Math.random() * 70, 7);
    g.fillStyle = '#c86bff'; g.fillRect(x + 64, y + 44, 10, 10); }
  return c;
}

function paintTape(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 512; c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2c81e'; g.fillRect(0, 0, 512, 32);
  g.fillStyle = '#111'; g.font = '800 19px Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('FBI · INVESTIGATION AREA · DO NOT CROSS ·', 8, 17);
  return c;
}

export function crashLabelTexture(scene: any) {
  atlasCanvas ??= paintAtlas();
  const t = new BABYLON.DynamicTexture('crashAtlas', { width: A, height: A }, scene, true);
  t.getContext().drawImage(atlasCanvas, 0, 0); t.update(); t.anisotropicFilteringLevel = 4;
  return t;
}
export function crashTapeTexture(scene: any) {
  tapeCanvas ??= paintTape();
  const t = new BABYLON.DynamicTexture('crashTape', { width: 512, height: 32 }, scene, true);
  t.getContext().drawImage(tapeCanvas, 0, 0); t.update(); t.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE; t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
