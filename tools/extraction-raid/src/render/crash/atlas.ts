// Painted labels for the UFO crash site (one 1024² canvas atlas, drawn once per session) + the repeating
// FBI cordon tape. Region uv = [u0, v0 (bottom), u1, v1 (top)] for a texture with the default invertY.
declare const BABYLON: any;

const A = 1024, AH = 2048; // 1024 wide × 2048 tall (rows below 1024 = military outpost, v1.102.0)
/** canvas rect (x, y from top, w, h) → uv rect */
const R = (x: number, y: number, w: number, h: number): [number, number, number, number] => [x / A, 1 - (y + h) / AH, (x + w) / A, 1 - y / AH];
export const LBL = {
  fuel: R(0, 0, 512, 128), fuelBurnt: R(512, 0, 512, 128), fuelTank: R(0, 128, 512, 128),
  fbi: R(512, 128, 256, 128), fbiTent: R(768, 128, 256, 128), shop: R(0, 256, 512, 256), screen: R(512, 256, 256, 128),
  // repair garage (area 4)
  repair: R(0, 512, 1024, 192), emblem: R(512, 384, 128, 128), garage: R(0, 704, 384, 128), num04: R(384, 704, 256, 128),
  hazard: R(640, 704, 384, 64), hazSq: R(640, 704, 64, 64), win: R(0, 832, 256, 192), peg: R(256, 832, 256, 192),
  parts: R(512, 832, 256, 192), cabinet: R(768, 832, 256, 192), stencil: R(640, 384, 384, 128),
  // military outpost
  milSign: R(0, 1024, 512, 320), command: R(512, 1024, 512, 128), a3: R(512, 1152, 256, 128), star: R(768, 1152, 128, 128), banner: R(896, 1152, 128, 256),
  map: R(512, 1280, 384, 256), screens: R(0, 1344, 384, 128),
  // military interiors (v1.120.0): weapons poster, rocket poster, big tactical screen, computer monitor
  gearPoster: R(0, 1536, 256, 384), rocketPoster: R(256, 1536, 256, 384), tactical: R(512, 1536, 512, 256), monitor: R(0, 1920, 128, 96),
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
  weather(g, x, y, 512, 128, 7, false);
  if (burnt) { const gr = g.createLinearGradient(x + 512, 0, x, 0); gr.addColorStop(0, 'rgba(10,8,6,.95)'); gr.addColorStop(0.55, 'rgba(20,14,10,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, y, 512, 128); }
}

/** Cartoon sign finish (Dec 2026): painted plate bevel (lit top/left lip, shaded bottom/right lip), a few clean
 *  paint chips and — with rustEdge — two simple outlined rust spots at the edge. No speckle noise. Deterministic. */
function weather(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number, rustEdge = true) {
  const lip = Math.max(3, Math.min(w, h) * 0.05);
  g.fillStyle = 'rgba(255,255,255,0.28)'; g.fillRect(x, y, w, lip); g.fillRect(x, y, lip, h);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + h - lip, w, lip); g.fillRect(x + w - lip, y, lip, h);
  let s = (x * 73 + y * 151 + n) >>> 0; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let k = 0; k < 3; k++) { // paint chips: small light triangles near the edge
    const px = x + lip + r() * (w - 2 * lip), py = r() < 0.5 ? y + lip + 2 : y + h - lip - 10, cs = 6 + r() * 8;
    g.fillStyle = 'rgba(240,236,226,0.85)'; g.beginPath(); g.moveTo(px, py); g.lineTo(px + cs, py + cs * 0.3); g.lineTo(px + cs * 0.3, py + cs * 0.8); g.fill();
  }
  if (rustEdge) for (let k = 0; k < 2; k++) {
    const px = k ? x + w - lip * 2.5 : x + lip * 2.5, py = y + h * (0.25 + r() * 0.5), rr = 5 + r() * 6;
    g.fillStyle = 'rgba(196,106,52,0.9)'; g.beginPath(); g.ellipse(px, py, rr * 1.2, rr, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120,58,30,0.7)'; g.lineWidth = 2; g.stroke();
  }
}

function spanner(g: CanvasRenderingContext2D, cx: number, cy: number, L: number, ang: number, col: string) {
  g.save(); g.translate(cx, cy); g.rotate(ang); g.fillStyle = col;
  g.fillRect(-L / 2, -L * 0.05, L, L * 0.1);
  g.beginPath(); g.arc(-L / 2, 0, L * 0.13, 0, Math.PI * 2); g.arc(L / 2, 0, L * 0.12, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'destination-out'; g.fillRect(-L / 2 - L * 0.16, -L * 0.045, L * 0.16, L * 0.09); g.fillRect(L / 2, -L * 0.04, L * 0.16, L * 0.08);
  g.restore();
}
function paintGarage(g: CanvasRenderingContext2D) {
  // REPAIR GARAGE: faded red board, white letters, rusty frame
  { const x = 0, y = 512, w = 1024, h = 192;
    g.fillStyle = '#3b3230'; g.fillRect(x, y, w, h);
    g.fillStyle = '#8f231c'; g.fillRect(x + 14, y + 14, w - 28, h - 28);
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(0,0,0,.25)'); g.fillStyle = gr; g.fillRect(x + 14, y + 14, w - 28, h - 28);
    g.strokeStyle = '#d8d0c4'; g.lineWidth = 6; g.strokeRect(x + 26, y + 26, w - 52, h - 52);
    g.fillStyle = '#ece6da'; g.font = '900 118px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('REPAIR GARAGE', x + w / 2, y + h / 2 + 6); g.textAlign = 'left';
    weather(g, x, y, w, h, 900);
    g.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(143,35,28,.9)'; g.fillRect(x + 60 + Math.random() * 900, y + 50 + Math.random() * 100, 4 + Math.random() * 14, 3 + Math.random() * 9); } // chipped letters
    g.globalCompositeOperation = 'source-over';
    for (const bx of [36, w - 36]) for (const by of [36, h - 36]) { g.fillStyle = '#6a5d52'; g.beginPath(); g.arc(x + bx, y + by, 7, 0, Math.PI * 2); g.fill(); }
  }
  // emblem: crossed spanners on a red plate
  { const x = 512, y = 384; g.fillStyle = '#7d2019'; g.fillRect(x, y, 128, 128); g.strokeStyle = '#d8d0c4'; g.lineWidth = 5; g.strokeRect(x + 6, y + 6, 116, 116);
    spanner(g, x + 64, y + 64, 92, Math.PI / 4, '#e6e0d4'); spanner(g, x + 64, y + 64, 92, -Math.PI / 4, '#cfc8bb'); weather(g, x, y, 128, 128, 120); }
  // GARAGE stencil with a gear, on grey corrugated (office)
  { const x = 0, y = 704; g.fillStyle = '#6d6862'; g.fillRect(x, y, 384, 128);
    for (let k = 0; k < 24; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; g.fillRect(x + k * 16, y, 8, 128); }
    g.fillStyle = 'rgba(232,228,220,.82)'; g.font = '900 62px Arial Black, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GARAGE', x + 192, y + 92); g.textAlign = 'left';
    g.save(); g.translate(x + 192, y + 36); g.fillStyle = 'rgba(232,228,220,.82)'; for (let k = 0; k < 8; k++) { g.rotate(Math.PI / 4); g.fillRect(-5, -26, 10, 12); } g.beginPath(); g.arc(0, 0, 17, 0, Math.PI * 2); g.fill(); g.fillStyle = '#6d6862'; g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill(); g.restore();
    weather(g, x, y, 384, 128, 260); }
  // 04 stencil
  { const x = 384, y = 704; g.fillStyle = '#5f5a55'; g.fillRect(x, y, 256, 128);
    for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.08)'; g.fillRect(x + k * 16, y, 8, 128); }
    g.fillStyle = 'rgba(236,232,224,.85)'; g.font = '900 112px Arial Black, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('04', x + 128, y + 70); g.textAlign = 'left';
    weather(g, x, y, 256, 128, 240); }
  // hazard stripes: 45° yellow/black, period 32 px (a 64 px square tiles seamlessly)
  { const x = 640, y = 704; g.fillStyle = '#e0b31d'; g.fillRect(x, y, 384, 128);
    g.save(); g.beginPath(); g.rect(x, y, 384, 128); g.clip(); g.fillStyle = '#17140f';
    for (let k = -6; k < 16; k++) { const sx = x + k * 32; g.beginPath(); g.moveTo(sx, y + 128); g.lineTo(sx + 16, y + 128); g.lineTo(sx + 144, y); g.lineTo(sx + 128, y); g.fill(); }
    g.restore(); weather(g, x, y, 384, 128, 300, false); }
  // office window: warm light behind dirty glass, half-closed blinds, frame
  { const x = 0, y = 832, w = 256, h = 192;
    const gr = g.createRadialGradient(x + 128, y + 90, 10, x + 128, y + 90, 160); gr.addColorStop(0, '#ffd48a'); gr.addColorStop(1, '#a35d22'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    for (let k = 0; k < 9; k++) { g.fillStyle = 'rgba(70,45,20,.55)'; g.fillRect(x, y + 8 + k * 9, w, 5); }
    g.fillStyle = 'rgba(40,28,16,.7)'; g.fillRect(x + 150, y + 120, 80, 70); // shelf silhouette
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(70,60,45,${Math.random() * 0.3})`; g.fillRect(x + Math.random() * w, y + Math.random() * h, 3 + Math.random() * 12, 2 + Math.random() * 8); }
    g.strokeStyle = '#2d2a27'; g.lineWidth = 10; g.strokeRect(x + 5, y + 5, w - 10, h - 10); g.lineWidth = 6; g.beginPath(); g.moveTo(x + 128, y); g.lineTo(x + 128, y + h); g.stroke(); }
  // pegboard with hanging tools
  { const x = 256, y = 832, w = 256, h = 192; g.fillStyle = '#8a6d4b'; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(40,28,18,.55)'; for (let i = 0; i < 24; i++) for (let j = 0; j < 18; j++) g.fillRect(x + 6 + i * 10.4, y + 6 + j * 10.4, 2.4, 2.4);
    const tool = (cx: number, cy: number, L: number, a: number, col: string) => spanner(g, cx, cy, L, a, col);
    for (let k = 0; k < 7; k++) tool(x + 22 + k * 15, y + 48, 54 - k * 4, Math.PI / 2, '#9aa0a6');
    for (let k = 0; k < 4; k++) { g.fillStyle = ['#c0392b', '#2b6cb0', '#d4a017', '#333'][k]; g.fillRect(x + 140 + k * 26, y + 30, 10, 46); g.fillStyle = '#b8bcc0'; g.fillRect(x + 143 + k * 26, y + 76, 4, 30); } // screwdrivers
    g.fillStyle = '#c0392b'; g.fillRect(x + 30, y + 120, 70, 22); g.fillStyle = '#9aa0a6'; g.fillRect(x + 96, y + 116, 30, 30); // hammer-ish
    g.strokeStyle = '#555'; g.lineWidth = 5; g.beginPath(); g.arc(x + 190, y + 145, 26, 0, Math.PI * 2); g.stroke(); // coiled hose
    weather(g, x, y, w, h, 200, false); }
  // shelf with parts: boxes, oil cans, filters
  { const x = 512, y = 832, w = 256, h = 192; g.fillStyle = '#2c2a28'; g.fillRect(x, y, w, h);
    for (let s = 0; s < 3; s++) {
      const sy = y + 8 + s * 62; g.fillStyle = '#6b6e72'; g.fillRect(x, sy + 52, w, 6);
      for (let px = x + 4; px < x + w - 20;) { const bw = 14 + Math.random() * 34, bh = 20 + Math.random() * 30, k = Math.random();
        g.fillStyle = k < 0.4 ? `hsl(30,${30 + Math.random() * 20}%,${35 + Math.random() * 15}%)` : k < 0.7 ? ['#b5341f', '#1f5fa8', '#d9a21a', '#2b7a3d'][Math.floor(Math.random() * 4)] : '#8b8f94';
        g.fillRect(px, sy + 52 - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(px, sy + 52 - bh, bw, 3); px += bw + 3; }
    }
    weather(g, x, y, w, h, 160, false); }
  // red tool cabinet front: drawers, handles
  { const x = 768, y = 832, w = 256, h = 192; g.fillStyle = '#9c1f18'; g.fillRect(x, y, w, h);
    const rows = [0, 22, 44, 66, 92, 130]; for (let k = 0; k < rows.length - 1; k++) { const y0 = y + 8 + rows[k], y1 = y + 8 + rows[k + 1] - 4; g.fillStyle = '#b5261d'; g.fillRect(x + 10, y0, w - 20, y1 - y0); g.fillStyle = '#c9ccd0'; g.fillRect(x + 40, y0 + 4, w - 80, 5); }
    g.fillStyle = '#7f1913'; g.fillRect(x + 10, y + 150, w - 20, 34);
    weather(g, x, y, w, h, 300); }
  // NO PARKING / KEEP CLEAR stencil for the bay floor + doors
  { const x = 640, y = 384, w = 384, h = 128; g.fillStyle = '#5b5751'; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(226,190,40,.88)'; g.font = '900 54px Arial Black, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KEEP CLEAR', x + w / 2, y + h / 2 + 4); g.textAlign = 'left';
    weather(g, x, y, w, h, 200, false); }
}

/** Five-point star (filled). */
function starShape(g: CanvasRenderingContext2D, cx: number, cy: number, R1: number, col: string) {
  g.fillStyle = col; g.beginPath();
  for (let k = 0; k < 10; k++) { const r = k % 2 ? R1 * 0.4 : R1, a = -Math.PI / 2 + (k * Math.PI) / 5; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
  g.closePath(); g.fill();
}
function paintMilitary(g: CanvasRenderingContext2D) {
  const txt = (t: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'center') => { g.fillStyle = col; g.font = `900 ${size}px Impact, Arial Black, sans-serif`; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(t, x, y); g.textAlign = 'left'; };
  // MILITARY OUTPOST board: olive-grey steel, white star + stencil letters, bolts, weathering
  { const x = 0, y = 1024, w = 512, h = 320;
    g.fillStyle = '#2f3328'; g.fillRect(x, y, w, h); g.fillStyle = '#4f5641'; g.fillRect(x + 12, y + 12, w - 24, h - 24);
    g.strokeStyle = '#c9c6b8'; g.lineWidth = 5; g.strokeRect(x + 26, y + 26, w - 52, h - 52);
    starShape(g, x + w / 2, y + 82, 40, '#e8e4d6');
    txt('MILITARY', x + w / 2, y + 168, 74, '#e8e4d6'); txt('OUTPOST A-3', x + w / 2, y + 250, 64, '#e8e4d6');
    weather(g, x, y, w, h, 700);
    for (const bx of [24, w - 24]) for (const by of [24, h - 24]) { g.fillStyle = '#7d7a6e'; g.beginPath(); g.arc(x + bx, y + by, 7, 0, Math.PI * 2); g.fill(); } }
  // COMMAND sign: concrete-grey board, star box, letters
  { const x = 512, y = 1024, w = 512, h = 128;
    g.fillStyle = '#5c5f58'; g.fillRect(x, y, w, h); g.fillStyle = '#d9d6cc'; g.fillRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#3b4030'; g.fillRect(x + 20, y + 18, 92, 92); starShape(g, x + 66, y + 64, 36, '#e8e4d6');
    txt('COMMAND', x + 314, y + 68, 82, '#2d3028'); weather(g, x, y, w, h, 260, false); }
  // A-3 stencil on concrete
  { const x = 512, y = 1152, w = 256, h = 128; g.fillStyle = '#8d8b84'; g.fillRect(x, y, w, h); txt('A-3', x + w / 2, y + 70, 104, '#ecebe4'); weather(g, x, y, w, h, 240, false); }
  // white star on olive drab
  { const x = 768, y = 1152; g.fillStyle = '#4a5236'; g.fillRect(x, y, 128, 128); starShape(g, x + 64, y + 66, 52, '#ecebe2'); weather(g, x, y, 128, 128, 60, false); }
  // hanging banner: dark navy cloth, gold edge, white star
  { const x = 896, y = 1152, w = 128, h = 256;
    g.fillStyle = '#1d2433'; g.fillRect(x, y, w, h); g.fillStyle = '#c9a13a'; g.fillRect(x, y, w, 10); g.fillRect(x + 6, y + h - 52, w - 12, 6);
    starShape(g, x + 64, y + 110, 46, '#ecebe2'); weather(g, x, y, w, h, 120, false); }
  // wall map: terrain colours, roads, red marks
  { const x = 512, y = 1280, w = 384, h = 256;
    g.fillStyle = '#d8cfa8'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 14; k++) { g.fillStyle = ['#a9c08b', '#c4b98c', '#9fb7c8'][k % 3]; g.beginPath(); g.ellipse(x + 30 + Math.random() * (w - 60), y + 30 + Math.random() * (h - 60), 20 + Math.random() * 50, 14 + Math.random() * 34, Math.random() * 3, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#5b4a36'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 10, y + 140); g.bezierCurveTo(x + 120, y + 60, x + 240, y + 220, x + 374, y + 100); g.stroke();
    g.strokeStyle = '#b8261d'; g.lineWidth = 5; for (const [a, b] of [[120, 90], [250, 170], [300, 60]]) { g.beginPath(); g.arc(x + a, y + b, 12, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = '#3a3a3a'; g.lineWidth = 6; g.strokeRect(x + 3, y + 3, w - 6, h - 6); }
  // radio screens: green displays in a dark rack
  { const x = 0, y = 1344, w = 384, h = 128; g.fillStyle = '#1e2220'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 3; k++) { const sx = x + 14 + k * 124; g.fillStyle = '#0d2b18'; g.fillRect(sx, y + 16, 106, 70); g.strokeStyle = '#59e07f'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 20; i++) g.lineTo(sx + 6 + i * 4.7, y + 52 + Math.sin(i * 0.9 + k) * 14); g.stroke();
      for (let i = 0; i < 4; i++) { g.fillStyle = ['#d9a52c', '#8fbf62', '#c94a3a', '#d8d8d0'][i]; g.beginPath(); g.arc(sx + 16 + i * 24, y + 104, 6, 0, Math.PI * 2); g.fill(); } } }
}

/** Military interior pictures: cartoon weapons poster, rocket poster, tactical radar screen, computer monitor. */
function paintMilitaryInside(g: CanvasRenderingContext2D) {
  const txt = (t: string, x: number, y: number, size: number, col: string) => { g.fillStyle = col; g.font = `900 ${size}px Impact, Arial Black, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y); g.textAlign = 'left'; };
  const ink = '#24301c';
  // KNOW YOUR GEAR poster: cream paper, green header, axe / arrow thrower / stone shooter
  { const x = 0, y = 1536, w = 256, h = 384;
    g.fillStyle = '#f3ead2'; g.fillRect(x, y, w, h); g.fillStyle = '#4f9a3a'; g.fillRect(x, y, w, 70);
    txt('KNOW YOUR', x + w / 2, y + 24, 30, '#fffbe8'); txt('GEAR!', x + w / 2, y + 52, 30, '#ffd23f');
    g.lineCap = 'round'; g.lineJoin = 'round';
    // axe
    g.strokeStyle = ink; g.lineWidth = 14; g.beginPath(); g.moveTo(x + 60, y + 170); g.lineTo(x + 150, y + 100); g.stroke();
    g.strokeStyle = '#c98a4b'; g.lineWidth = 8; g.stroke();
    g.fillStyle = '#b9c2c8'; g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.moveTo(x + 138, y + 92); g.quadraticCurveTo(x + 190, y + 84, x + 196, y + 128); g.lineTo(x + 160, y + 124); g.closePath(); g.fill(); g.stroke();
    // arrow thrower (crossbow-ish): stock, bow arc, string, drum
    const cy = y + 232;
    g.fillStyle = '#c98a4b'; g.strokeStyle = ink; g.lineWidth = 5; g.beginPath(); g.roundRect(x + 40, cy - 9, 170, 18, 6); g.fill(); g.stroke();
    g.strokeStyle = ink; g.lineWidth = 9; g.beginPath(); g.arc(x + 170, cy, 52, -1.25, 1.25); g.stroke(); g.strokeStyle = '#6d8a3b'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = '#e8e2cc'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 186, cy - 49); g.lineTo(x + 120, cy); g.lineTo(x + 186, cy + 49); g.stroke();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x + 110, cy, 15, 0, Math.PI * 2); g.fill(); g.strokeStyle = ink; g.lineWidth = 4; g.stroke();
    // stone shooter: Y frame, band, stone
    const sy = y + 320;
    g.strokeStyle = ink; g.lineWidth = 16; g.beginPath(); g.moveTo(x + 128, sy + 40); g.lineTo(x + 128, sy); g.lineTo(x + 100, sy - 34); g.moveTo(x + 128, sy); g.lineTo(x + 156, sy - 34); g.stroke();
    g.strokeStyle = '#c98a4b'; g.lineWidth = 9; g.stroke();
    g.strokeStyle = '#d64b3a'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 100, sy - 34); g.quadraticCurveTo(x + 128, sy - 4, x + 156, sy - 34); g.stroke();
    g.fillStyle = '#9aa0a4'; g.beginPath(); g.arc(x + 128, sy - 14, 9, 0, Math.PI * 2); g.fill(); g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
    g.strokeStyle = '#4f9a3a'; g.lineWidth = 8; g.strokeRect(x + 4, y + 4, w - 8, h - 8); }
  // ROCKET poster: dark blue, rocket with fins + flame, DANGER stripe
  { const x = 256, y = 1536, w = 256, h = 384;
    g.fillStyle = '#20345a'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 30; k++) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x + ((k * 97) % 240) + 8, y + ((k * 53) % 260) + 20, 3, 3); }
    const cx = x + w / 2;
    g.fillStyle = '#ff8a2b'; g.beginPath(); g.moveTo(cx - 22, y + 268); g.quadraticCurveTo(cx, y + 340, cx + 22, y + 268); g.fill();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(cx - 12, y + 268); g.quadraticCurveTo(cx, y + 316, cx + 12, y + 268); g.fill();
    g.fillStyle = '#d64b3a'; g.strokeStyle = ink; g.lineWidth = 5;
    for (const sgn of [-1, 1]) { g.beginPath(); g.moveTo(cx + sgn * 26, y + 200); g.lineTo(cx + sgn * 62, y + 262); g.lineTo(cx + sgn * 26, y + 256); g.closePath(); g.fill(); g.stroke(); }
    g.fillStyle = '#eef1f2'; g.beginPath(); g.moveTo(cx, y + 60); g.quadraticCurveTo(cx + 40, y + 110, cx + 30, y + 262); g.lineTo(cx - 30, y + 262); g.quadraticCurveTo(cx - 40, y + 110, cx, y + 60); g.fill(); g.stroke();
    g.fillStyle = '#d64b3a'; g.beginPath(); g.moveTo(cx, y + 60); g.quadraticCurveTo(cx + 22, y + 82, cx + 30, y + 108); g.lineTo(cx - 30, y + 108); g.quadraticCurveTo(cx - 22, y + 82, cx, y + 60); g.fill(); g.stroke();
    g.fillStyle = '#5fb7e8'; g.beginPath(); g.arc(cx, y + 150, 13, 0, Math.PI * 2); g.fill(); g.stroke();
    for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#1b1b1b' : '#ffd23f'; g.beginPath(); g.moveTo(x + k * 32, y + h - 46); g.lineTo(x + k * 32 + 32, y + h - 46); g.lineTo(x + k * 32 + 16, y + h - 14); g.lineTo(x + k * 32 - 16, y + h - 14); g.fill(); }
    txt('DANGER', cx, y + 32, 34, '#ffd23f'); }
  // TACTICAL screen: dark green radar, grid, sweep, blips
  { const x = 512, y = 1536, w = 512, h = 256;
    g.fillStyle = '#0e2418'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(95,230,130,.25)'; g.lineWidth = 2; for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(x + k * 64, y); g.lineTo(x + k * 64, y + h); g.stroke(); } for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x, y + k * 64); g.lineTo(x + w, y + k * 64); g.stroke(); }
    const rx = x + 150, ry = y + 128; g.strokeStyle = '#5fe682'; g.lineWidth = 3; for (const r of [40, 80, 110]) { g.beginPath(); g.arc(rx, ry, r, 0, Math.PI * 2); g.stroke(); }
    const gr = g.createRadialGradient(rx, ry, 0, rx, ry, 110); gr.addColorStop(0, 'rgba(95,230,130,.55)'); gr.addColorStop(1, 'rgba(95,230,130,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(rx, ry); g.arc(rx, ry, 110, -0.9, -0.2); g.fill();
    for (const [a, b, c] of [[40, -30, '#ff5a4a'], [-60, 50, '#ffd23f'], [70, 60, '#5fe682']] as [number, number, string][]) { g.fillStyle = c; g.beginPath(); g.arc(rx + a, ry + b, 7, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#5fe682'; g.font = '900 26px Impact, sans-serif'; g.textBaseline = 'middle';
    ['SECTOR 7', 'STATUS: OK', 'CONTACTS 3'].forEach((t, i) => g.fillText(t, x + 300, y + 60 + i * 50));
    g.strokeStyle = '#3d4a3a'; g.lineWidth = 10; g.strokeRect(x + 5, y + 5, w - 10, h - 10); }
  // computer monitor: blue desktop with windows + a bar chart
  { const x = 0, y = 1920, w = 128, h = 96;
    g.fillStyle = '#2f7fd0'; g.fillRect(x, y, w, h); g.fillStyle = '#e9f1f8'; g.fillRect(x + 10, y + 10, 70, 46); g.fillStyle = '#2b3a4a'; g.fillRect(x + 10, y + 10, 70, 8);
    for (let k = 0; k < 4; k++) { g.fillStyle = ['#4f9a3a', '#ffd23f', '#d64b3a', '#2f7fd0'][k]; g.fillRect(x + 18 + k * 14, y + 50 - (10 + k * 7), 10, 10 + k * 7); }
    g.fillStyle = '#ffd23f'; g.fillRect(x + 88, y + 14, 30, 22); g.fillStyle = '#1d4f86'; g.fillRect(x, y + h - 14, w, 14); }
}

let chainCanvas: HTMLCanvasElement | null = null;
/** Chain-link fence (alpha): 128 px = 0.5 m, diamond mesh of galvanised wire with a little rust. */
function paintChain(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; g.clearRect(0, 0, 128, 128);
  g.lineWidth = 2.2; g.lineCap = 'round';
  for (let k = -8; k < 16; k++) for (const d of [1, -1]) {
    g.strokeStyle = Math.random() < 0.15 ? 'rgba(130,80,45,.95)' : 'rgba(165,168,170,.95)';
    g.beginPath(); g.moveTo(k * 16, d > 0 ? 0 : 128); g.lineTo(k * 16 + 128, d > 0 ? 128 : 0); g.stroke();
  }
  return c;
}
export function chainTexture(scene: any) {
  chainCanvas ??= paintChain();
  const t = new BABYLON.DynamicTexture('garageChain', { width: 128, height: 128 }, scene, true);
  t.getContext().drawImage(chainCanvas, 0, 0); t.update(); t.hasAlpha = true; t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  return t;
}

function paintAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = A; c.height = AH;
  const g = c.getContext('2d')!;
  g.fillStyle = '#777'; g.fillRect(0, 0, A, AH);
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
  paintGarage(g);
  paintMilitary(g); paintMilitaryInside(g);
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
  const t = new BABYLON.DynamicTexture('crashAtlas', { width: A, height: AH }, scene, true);
  t.getContext().drawImage(atlasCanvas, 0, 0); t.update(); t.anisotropicFilteringLevel = 4;
  return t;
}
export function crashTapeTexture(scene: any) {
  tapeCanvas ??= paintTape();
  const t = new BABYLON.DynamicTexture('crashTape', { width: 512, height: 32 }, scene, true);
  t.getContext().drawImage(tapeCanvas, 0, 0); t.update(); t.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE; t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
