// Painted vehicle atlas (canvas, painted once per session, cached): hand-painted cartoon paint in 8 colours with
// soft highlights, chipped paint, stylised rust, moss along the sills; opaque painted windows (clean + cracked),
// lights that are switched OFF, grille, rusty bumper metal, tyre tread, rusty orange rims, number plate.
import { VA, ROW, PAL, PX, CAR } from './regions';


declare const BABYLON: any;
type G = CanvasRenderingContext2D;
type Rect = readonly [number, number, number, number];

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgb = (c: [number, number, number], k = 1, a = 1) => `rgba(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))},${a})`;
const mixc = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Irregular soft blob (cartoon paint stroke). */
function blob(g: G, r: () => number, x: number, y: number, rx: number, ry: number, fill: string) {
  g.fillStyle = fill; g.beginPath();
  const m = 9;
  for (let k = 0; k <= m; k++) { const a = (k / m) * Math.PI * 2, s = 0.72 + r() * 0.42; const px = x + Math.cos(a) * rx * s, py = y + Math.sin(a) * ry * s; k ? g.lineTo(px, py) : g.moveTo(px, py); }
  g.closePath(); g.fill();
}
/** Stylised rust patch: dark core, orange body, light chipped rim + a few flecks. */
function rust(g: G, r: () => number, x: number, y: number, s: number) {
  blob(g, r, x, y, s * 1.25, s * 0.95, 'rgba(236,158,92,0.9)');
  blob(g, r, x, y, s, s * 0.78, '#b6582a');
  blob(g, r, x + s * 0.1, y + s * 0.05, s * 0.55, s * 0.42, '#7d3519');
  for (let i = 0; i < 5; i++) { g.fillStyle = r() < 0.5 ? '#c86a33' : '#8d3f1c'; g.beginPath(); g.arc(x + (r() - 0.5) * s * 3, y + (r() - 0.5) * s * 2.2, s * (0.08 + r() * 0.1), 0, 7); g.fill(); }
}
function chips(g: G, r: () => number, x0: number, y0: number, w: number, h: number, n: number, s: number) {
  for (let i = 0; i < n; i++) { const x = x0 + r() * w, y = y0 + r() * h; blob(g, r, x, y, s * (0.5 + r()), s * (0.4 + r() * 0.6), r() < 0.6 ? 'rgba(210,206,198,0.85)' : 'rgba(150,92,60,0.8)'); }
}
function moss(g: G, r: () => number, x: number, y: number, s: number) {
  blob(g, r, x, y, s * 1.3, s * 0.55, '#4f8a2c');
  for (let i = 0; i < 7; i++) { g.fillStyle = r() < 0.5 ? '#78b83c' : '#a6d555'; g.beginPath(); g.arc(x + (r() - 0.5) * s * 2.2, y - r() * s * 0.5, s * (0.12 + r() * 0.12), 0, 7); g.fill(); }
}
function rrPath(g: G, x: number, y: number, w: number, h: number, rr: number) {
  g.beginPath(); g.moveTo(x + rr, y); g.lineTo(x + w - rr, y); g.quadraticCurveTo(x + w, y, x + w, y + rr); g.lineTo(x + w, y + h - rr);
  g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h); g.lineTo(x + rr, y + h); g.quadraticCurveTo(x, y + h, x, y + h - rr); g.lineTo(x, y + rr); g.quadraticCurveTo(x, y, x + rr, y); g.closePath();
}

/** Plain weathered paint (+ optional two white racing stripes running along v = the car's length). */
function paintPanel(g: G, R: Rect, col: [number, number, number], r: () => number, stripe: boolean) {
  const [x, y, w, h] = R;
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, rgb(col, 1.1)); gr.addColorStop(1, rgb(col, 0.94));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  for (let i = 0; i < 6; i++) blob(g, r, x + r() * w, y + r() * h, w * (0.12 + r() * 0.1), h * (0.1 + r() * 0.08), r() < 0.6 ? rgb(col, 1.18, 0.45) : rgb(col, 0.82, 0.3));
  if (stripe) for (const u of [0.36, 0.56]) {
    g.fillStyle = '#f2efe6'; g.fillRect(x + u * w, y, w * 0.08, h);
    for (let i = 0; i < 6; i++) blob(g, r, x + (u + r() * 0.08) * w, y + r() * h, 3, 2.5, rgb(col, 1));
  }
  chips(g, r, x + 6, y + 6, w - 12, h - 12, 7, 2.5);
  for (let i = 0; i < 2; i++) rust(g, r, x + 20 + r() * (w - 40), y + 18 + r() * (h - 36), 5 + r() * 4);
  // dents: a darker crescent with a white highlight edge
  const dx = x + r() * w, dy = y + r() * h;
  blob(g, r, dx, dy, 16, 10, rgb(col, 0.78, 0.5)); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2; g.beginPath(); g.ellipse(dx - 3, dy - 2, 12, 7, 0.2, Math.PI, Math.PI * 1.85); g.stroke();
}

/** Compact car side: u 0 = rear → 1 = nose, top = waist line. Arches, door seams, handle, rust, moss and grime. */
function carSide(g: G, R: Rect, col: [number, number, number], r: () => number) {
  const [x, y, w, h] = R, L = CAR.hl * 2, H = CAR.yt - CAR.yb;
  const U = (z: number) => x + ((z + CAR.hl) / L) * w, V = (yy: number) => y + (1 - (yy - CAR.yb) / H) * h;
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, rgb(col, 1.2)); gr.addColorStop(0.2, rgb(col, 1.08)); gr.addColorStop(0.75, rgb(col, 0.96)); gr.addColorStop(1, rgb(col, 0.72));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  g.fillStyle = rgb(col, 1.32, 0.9); g.fillRect(x, y + h * 0.1, w, 4); // painted shoulder highlight
  g.fillStyle = rgb(col, 0.7, 0.8); g.fillRect(x, y + h * 0.1 + 4, w, 2);
  for (let i = 0; i < 5; i++) blob(g, r, x + r() * w, y + h * (0.25 + r() * 0.45), w * 0.06, h * 0.12, rgb(col, 1.15, 0.35));
  // door seams (dark line + light bevel) and the handle
  for (const z of CAR.doors) { const X = U(z); g.fillStyle = rgb(col, 0.42); g.fillRect(X - 1.5, y + h * 0.16, 3, h * 0.66); g.fillStyle = rgb(col, 1.3, 0.8); g.fillRect(X + 1.5, y + h * 0.16, 2, h * 0.66); }
  g.fillStyle = rgb(col, 0.5); g.fillRect(x + h * 0.0, y + h * 0.84, w, 2); // sill line
  rrPath(g, U(CAR.handle) - 18, y + h * 0.24, 36, 9, 4); g.fillStyle = '#3a3634'; g.fill(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(U(CAR.handle) - 15, y + h * 0.24 + 2, 30, 2);
  // grime + rust along the sill, chips
  const gb = g.createLinearGradient(0, y + h * 0.7, 0, y + h); gb.addColorStop(0, 'rgba(70,50,35,0)'); gb.addColorStop(1, 'rgba(70,50,35,0.45)');
  g.fillStyle = gb; g.fillRect(x, y + h * 0.7, w, h * 0.3);
  chips(g, r, x, y + h * 0.15, w, h * 0.7, 18, 3);
  for (let i = 0; i < 4; i++) rust(g, r, x + w * (0.12 + r() * 0.76), y + h * (0.82 + r() * 0.12), 7 + r() * 6);
  rust(g, r, x + w * (0.3 + r() * 0.4), y + h * (0.3 + r() * 0.3), 6 + r() * 5);
  // wheel arches: dark well + a rusty lip
  for (const z of [-CAR.axle, CAR.axle]) {
    const cx = U(z), cy = V(CAR.r), rx = (CAR.arch / L) * w, ry = (CAR.arch / H) * h;
    g.fillStyle = 'rgba(230,140,80,0.9)'; g.beginPath(); g.ellipse(cx, cy, rx * 1.12, ry * 1.1, 0, 0, 7); g.fill();
    g.fillStyle = rgb(col, 0.55); g.beginPath(); g.ellipse(cx, cy, rx * 1.05, ry * 1.04, 0, 0, 7); g.fill();
    g.fillStyle = '#26211e'; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, 7); g.fill();
    for (let i = 0; i < 3; i++) { const a = Math.PI + 0.3 + r() * 2.5; rust(g, r, cx + Math.cos(a) * rx * 1.08, cy + Math.sin(a) * ry * 1.06, 5 + r() * 3); }
    moss(g, r, cx + rx * (1.25 + r() * 0.3) * (r() < 0.5 ? -1 : 1), y + h - 6, 9);
  }
}

function glass(g: G, R: Rect, r: () => number, kind: 'front' | 'rear' | 'side', cracked: boolean) {
  const [x, y, w, h] = R, br = 6;
  g.fillStyle = '#2a2c31'; g.fillRect(x, y, w, h); // rubber frame / pillars
  const pane = (px: number, py: number, pw: number, ph: number) => {
    const gr = g.createLinearGradient(0, py, 0, py + ph); gr.addColorStop(0, '#b9e3f2'); gr.addColorStop(0.45, '#6fb3d2'); gr.addColorStop(1, '#3d6f93');
    rrPath(g, px, py, pw, ph, 10); g.fillStyle = gr; g.fill();
    g.save(); rrPath(g, px, py, pw, ph, 10); g.clip();
    g.fillStyle = 'rgba(30,45,60,0.35)'; g.beginPath(); g.ellipse(px + pw * 0.35, py + ph * 1.02, pw * 0.22, ph * 0.5, 0, 0, 7); g.fill(); // seat hint
    g.fillStyle = 'rgba(255,255,255,0.55)'; // diagonal reflections
    for (const [o, s] of [[0.18, 0.12], [0.36, 0.05], [0.66, 0.09]]) { g.beginPath(); g.moveTo(px + pw * o, py + ph); g.lineTo(px + pw * (o + s), py + ph); g.lineTo(px + pw * (o + s + 0.22), py); g.lineTo(px + pw * (o + 0.22), py); g.closePath(); g.fill(); }
    g.fillStyle = 'rgba(120,90,60,0.25)'; g.fillRect(px, py + ph * 0.8, pw, ph * 0.2); // dust along the bottom
    if (cracked) {
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
      const ix = px + pw * (0.3 + r() * 0.4), iy = py + ph * (0.3 + r() * 0.4);
      for (let k = 0; k < 7; k++) { let cx = ix, cy = iy, a = (k / 7) * Math.PI * 2 + r() * 0.4; g.beginPath(); g.moveTo(cx, cy); for (let s = 0; s < 4; s++) { cx += Math.cos(a) * pw * 0.09; cy += Math.sin(a) * ph * 0.14; a += (r() - 0.5) * 0.8; g.lineTo(cx, cy); } g.stroke(); }
      g.beginPath(); g.ellipse(ix, iy, pw * 0.05, ph * 0.07, 0, 0, 7); g.stroke();
    }
    g.restore();
  };
  if (kind === 'side') { pane(x + br + 4, y + br + 6, w * 0.48 - br, h - 2 * br - 10); pane(x + w * 0.52 + 6, y + br + 6, w * 0.48 - br - 10, h - 2 * br - 10); }
  else pane(x + br + 6, y + br + 4, w - 2 * br - 12, h - 2 * br - 8);
  if (kind === 'front') { g.strokeStyle = '#1d1e21'; g.lineWidth = 5; g.lineCap = 'round'; for (const sx of [0.28, 0.62]) { g.beginPath(); g.moveTo(x + w * sx, y + h - 14); g.lineTo(x + w * (sx + 0.2), y + h - 40); g.stroke(); } }
}

function parts(g: G) {
  const r = rng(91);
  { // headlight OFF: chrome bezel, dull glass
    const [x, y, w, h] = PX.head, cx = x + w / 2, cy = y + h / 2, R0 = w / 2;
    g.fillStyle = '#9c968b'; g.fillRect(x, y, w, h);
    g.fillStyle = '#d7d2c6'; g.beginPath(); g.arc(cx, cy, R0, 0, 7); g.fill();
    g.fillStyle = '#6f6a62'; g.beginPath(); g.arc(cx, cy, R0 * 0.82, 0, 7); g.fill();
    const gr = g.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, R0 * 0.78); gr.addColorStop(0, '#efe8cf'); gr.addColorStop(1, '#a79c80');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R0 * 0.76, 0, 7); g.fill();
    g.strokeStyle = 'rgba(90,80,64,0.5)'; g.lineWidth = 2; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(cx + k * 10, cy - R0 * 0.6); g.lineTo(cx + k * 10, cy + R0 * 0.6); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.ellipse(cx - 14, cy - 16, 12, 7, -0.6, 0, 7); g.fill();
    g.fillStyle = 'rgba(120,80,50,0.35)'; g.beginPath(); g.arc(cx + 10, cy + 18, 14, 0, 7); g.fill();
  }
  { const [x, y, w, h] = PX.tail; g.fillStyle = '#3a2c28'; g.fillRect(x, y, w, h); rrPath(g, x + 5, y + 5, w - 10, h - 10, 8); g.fillStyle = '#8f2a22'; g.fill();
    g.fillStyle = '#c0582e'; g.fillRect(x + w * 0.62, y + 9, w * 0.25, h - 18); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 12, y + 10, w * 0.4, 5); }
  { const [x, y, w, h] = PX.plate; g.fillStyle = '#3a3634'; g.fillRect(x, y, w, h); rrPath(g, x + 5, y + 6, w - 10, h - 12, 6); g.fillStyle = '#ece4c6'; g.fill();
    g.fillStyle = '#3a3a44'; for (let k = 0; k < 5; k++) g.fillRect(x + 18 + k * 19, y + 18, 11, h - 36); rust(g, r, x + w - 20, y + h - 16, 5); }
  { const [x, y, w, h] = PX.grille; g.fillStyle = '#7d766c'; g.fillRect(x, y, w, h); rrPath(g, x + 8, y + 8, w - 16, h - 16, 18); g.fillStyle = '#2c2a28'; g.fill();
    g.fillStyle = '#8c857a'; for (let k = 0; k < 5; k++) { rrPath(g, x + 18, y + 18 + k * 19, w - 36, 9, 4); g.fill(); }
    rust(g, r, x + w * 0.75, y + h * 0.7, 8); moss(g, r, x + w * 0.2, y + h - 12, 8); }
  { const [x, y, w, h] = PX.bumper; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#b4aea4'); gr.addColorStop(0.35, '#8d877d'); gr.addColorStop(1, '#5f5a53');
    g.fillStyle = gr; g.fillRect(x, y, w, h); for (let i = 0; i < 5; i++) rust(g, r, x + r() * w, y + h * (0.3 + r() * 0.6), 6 + r() * 7); moss(g, r, x + w * 0.4, y + h - 8, 10); }
  { const [x, y, w, h] = PX.tread; g.fillStyle = '#2a2827'; g.fillRect(x, y, w, h); g.fillStyle = '#403d3b';
    for (let k = 0; k < 16; k++) { const X = x + k * 16; g.beginPath(); g.moveTo(X, y + 6); g.lineTo(X + 10, y + h / 2); g.lineTo(X, y + h - 6); g.lineTo(X + 6, y + h - 6); g.lineTo(X + 16, y + h / 2); g.lineTo(X + 6, y + 6); g.closePath(); g.fill(); } }
  { const [x, y, w, h] = PX.dark; g.fillStyle = '#28252a'; g.fillRect(x, y, w, h); }
  { const [x, y, w, h] = PX.amber; g.fillStyle = '#7c4a1c'; g.fillRect(x, y, w, h); g.fillStyle = '#d78a2c'; g.fillRect(x + 8, y + 8, w - 16, h - 16); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x + 12, y + 12, w - 30, 8); }
  { const [x, y, w, h] = PX.bed; g.fillStyle = '#6a5038'; g.fillRect(x, y, w, h); g.fillStyle = '#4c3826'; for (let k = 0; k < 4; k++) g.fillRect(x, y + k * 16 + 14, w, 2); for (let i = 0; i < 3; i++) rust(g, r, x + r() * w, y + r() * h, 5); }
  for (const R of [PX.rim]) { // tyre wall + rusty orange rim, hub and nuts
    const [x, y, w] = R, cx = x + w / 2, cy = y + w / 2, R0 = w / 2;
    g.fillStyle = '#242221'; g.fillRect(x, y, w, w);
    g.fillStyle = '#2d2b2a'; g.beginPath(); g.arc(cx, cy, R0, 0, 7); g.fill();
    g.strokeStyle = '#4a4644'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R0 * 0.82, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    g.fillStyle = '#7c3b1c'; g.beginPath(); g.arc(cx, cy, R0 * 0.6, 0, 7); g.fill();
    const gr = g.createRadialGradient(cx - 12, cy - 12, 5, cx, cy, R0 * 0.58); gr.addColorStop(0, '#e79a52'); gr.addColorStop(1, '#a95424');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, R0 * 0.55, 0, 7); g.fill();
    g.fillStyle = '#5e2a14'; for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * R0 * 0.36, cy + Math.sin(a) * R0 * 0.36, 9, 6, a, 0, 7); g.fill(); }
    g.fillStyle = '#c87038'; g.beginPath(); g.arc(cx, cy, R0 * 0.2, 0, 7); g.fill();
    g.fillStyle = '#4a2412'; for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; g.beginPath(); g.arc(cx + Math.cos(a) * R0 * 0.12, cy + Math.sin(a) * R0 * 0.12, 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,240,210,0.45)'; g.beginPath(); g.ellipse(cx - R0 * 0.25, cy - R0 * 0.3, 14, 7, -0.6, 0, 7); g.fill();
    chips(g, r, cx - R0 * 0.5, cy - R0 * 0.5, R0, R0, 6, 2);
  }
}

/** Canvas tarp over the cargo bed: u = along the truck, v = round the section (0/1 = the two bottom hems, .5 = top).
 *  Beige canvas, folds, a band in the truck's colour on both sides, straps, patches, ivy hanging down. */
function tarp(g: G, R: Rect, col: [number, number, number], r: () => number) {
  const [x, y, w, h] = R, bz: [number, number, number] = [214, 184, 140];
  g.fillStyle = rgb(bz); g.fillRect(x, y, w, h);
  for (let i = 0; i < 9; i++) { const X = x + (i + 0.5) * w / 9; const gr = g.createLinearGradient(X - 14, 0, X + 14, 0); gr.addColorStop(0, 'rgba(120,90,60,0)'); gr.addColorStop(0.5, 'rgba(120,90,60,0.22)'); gr.addColorStop(1, 'rgba(120,90,60,0)'); g.fillStyle = gr; g.fillRect(X - 14, y, 28, h); }
  const gt = g.createLinearGradient(0, y, 0, y + h); gt.addColorStop(0, 'rgba(80,55,35,0.35)'); gt.addColorStop(0.18, 'rgba(255,240,210,0)'); gt.addColorStop(0.5, 'rgba(255,245,220,0.25)'); gt.addColorStop(0.82, 'rgba(255,240,210,0)'); gt.addColorStop(1, 'rgba(80,55,35,0.35)');
  g.fillStyle = gt; g.fillRect(x, y, w, h);
  for (const v of [0.2, 0.8]) { // painted band in the truck colour (chipped)
    g.fillStyle = rgb(col, 0.95); g.beginPath(); g.moveTo(x, y + h * (v - 0.05)); g.lineTo(x + w, y + h * (v - 0.07)); g.lineTo(x + w, y + h * (v + 0.04)); g.lineTo(x, y + h * (v + 0.05)); g.closePath(); g.fill();
    for (let i = 0; i < 8; i++) blob(g, r, x + r() * w, y + h * (v + (r() - 0.5) * 0.08), 4, 3, rgb(bz));
  }
  for (const v of [0.04, 0.96]) { g.fillStyle = '#7a5a3a'; g.fillRect(x, y + h * v - 3, w, 6); } // hems
  for (let i = 0; i < 6; i++) { const X = x + (i + 0.5) * w / 6; g.fillStyle = '#5e4630'; g.fillRect(X - 3, y, 6, h * 0.12); g.fillRect(X - 3, y + h * 0.88, 6, h * 0.12); g.fillStyle = '#c87a2e'; g.fillRect(X - 5, y + h * 0.08, 10, 6); g.fillRect(X - 5, y + h * 0.92 - 6, 10, 6); }
  for (let i = 0; i < 3; i++) { const px = x + 20 + r() * (w - 40), py = y + h * (0.3 + r() * 0.4); g.fillStyle = 'rgba(150,120,85,0.9)'; g.fillRect(px, py, 22, 16); g.strokeStyle = 'rgba(90,65,40,0.8)'; g.setLineDash([3, 3]); g.strokeRect(px, py, 22, 16); g.setLineDash([]); }
  for (let i = 0; i < 4; i++) { const px = x + r() * w, py = y + h * (0.35 + r() * 0.3); blob(g, r, px, py, 10, 6, 'rgba(95,70,45,0.35)'); } // stains
  // ivy hanging over the top, down both sides
  for (let k = 0; k < 2; k++) {
    const X = x + w * (0.15 + r() * 0.6);
    g.strokeStyle = '#3d6b25'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X, y + h * 0.5);
    for (const s of [-1, 1]) { g.moveTo(X, y + h * 0.5); let cx = X, cy = y + h * 0.5; for (let i = 0; i < 7; i++) { cx += (r() - 0.5) * 10; cy += s * h * 0.055; g.lineTo(cx, cy); } }
    g.stroke();
    for (let i = 0; i < 18; i++) { const s = r() < 0.5 ? -1 : 1, cy = y + h * (0.5 + s * r() * 0.38), cx = X + (r() - 0.5) * 16; g.fillStyle = r() < 0.5 ? '#5fa236' : '#86c447'; g.beginPath(); g.ellipse(cx, cy, 5, 3, r() * 3, 0, 7); g.fill(); }
  }
}
/** Truck cab door: u 0 = back of the cab → 1 = front, top = roof. Door panel, handle, step, rust, moss. */
function truckDoor(g: G, R: Rect, col: [number, number, number], r: () => number) {
  const [x, y, w, h] = R;
  const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, rgb(col, 1.22)); gr.addColorStop(0.15, rgb(col, 1.06)); gr.addColorStop(0.8, rgb(col, 0.95)); gr.addColorStop(1, rgb(col, 0.72));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  rrPath(g, x + w * 0.12, y + h * 0.08, w * 0.72, h * 0.8, 14); g.strokeStyle = rgb(col, 0.45); g.lineWidth = 3; g.stroke();
  rrPath(g, x + w * 0.12 + 2, y + h * 0.08 + 3, w * 0.72, h * 0.8, 14); g.strokeStyle = rgb(col, 1.3, 0.7); g.lineWidth = 1.5; g.stroke();
  rrPath(g, x + w * 0.2, y + h * 0.5, 34, 10, 4); g.fillStyle = '#3a3634'; g.fill();
  g.fillStyle = '#5a5550'; g.fillRect(x + w * 0.2, y + h * 0.9, w * 0.6, 8); // step
  for (let i = 0; i < 6; i++) blob(g, r, x + r() * w, y + h * (0.2 + r() * 0.5), w * 0.08, h * 0.08, rgb(col, 1.15, 0.35));
  chips(g, r, x, y + 10, w, h - 20, 12, 3);
  for (let i = 0; i < 3; i++) rust(g, r, x + w * (0.1 + r() * 0.8), y + h * (0.78 + r() * 0.15), 6 + r() * 5);
  rust(g, r, x + w * (0.3 + r() * 0.5), y + h * (0.25 + r() * 0.3), 5);
  moss(g, r, x + w * (0.2 + r() * 0.6), y + h - 6, 9);
}

/** v1.148.0: tank + helicopter parts (one painter, fixed colours). */
function military(g: G) {
  const r = rng(4242);
  { // cartoon army camo: bright green base, dark-green + sand blobs with a soft darker rim, chips + scuffs
    const [x, y, w, h] = PX.camo; g.fillStyle = '#7fb447'; g.fillRect(x, y, w, h);
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (let i = 0; i < 16; i++) { const bx = x + r() * w, by = y + r() * h, s = 18 + r() * 22, dark = i % 3 !== 2;
      blob(g, r, bx, by, s * 1.6 + 3, s + 3, dark ? '#3f6a26' : '#a99360'); blob(g, r, bx, by, s * 1.6, s, dark ? '#4f7f30' : '#d2bd83'); }
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(255,255,230,0.18)'); gr.addColorStop(1, 'rgba(40,40,20,0.12)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    chips(g, r, x, y, w, h, 18, 2.2); g.restore();
  }
  { const [x, y, w, h] = PX.olive; g.fillStyle = '#6e9a3e'; g.fillRect(x, y, w, h); chips(g, r, x + 8, y + 8, w - 16, h - 16, 4, 2); }
  { // track links: u along the track (8 links), v across
    const [x, y, w, h] = PX.links; g.fillStyle = '#2c2b2a'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 8; k++) { const X = x + k * (w / 8); rrPath(g, X + 3, y + 6, w / 8 - 6, h - 12, 5); g.fillStyle = '#5b5853'; g.fill();
      g.fillStyle = '#7a766f'; g.fillRect(X + 5, y + 8, w / 8 - 10, 6); g.fillStyle = '#3a3836'; g.fillRect(X + w / 16 - 2, y + 18, 4, h - 36); }
  }
  { // white star in a ring (painted, slightly chipped)
    const [x, y, w] = PX.star, cx = x + w / 2, cy = y + w / 2; g.fillStyle = '#7fb447'; g.fillRect(x, y, w, w);
    g.strokeStyle = '#f3efe2'; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, w * 0.42, 0, 7); g.stroke();
    g.fillStyle = '#f3efe2'; g.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? w * 0.15 : w * 0.36; k ? g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.closePath(); g.fill();
    chips(g, r, x + 20, y + 20, w - 40, w - 40, 5, 2);
  }
  { // helicopter skin: light grey with panel seams, rivet rows, a few soft stains
    const [x, y, w, h] = PX.heli; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#e3e6e6'); gr.addColorStop(1, '#c4cacb');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    for (let i = 0; i < 7; i++) blob(g, r, x + r() * w, y + r() * h, 30, 14, 'rgba(255,255,255,0.35)');
    g.fillStyle = 'rgba(90,100,105,0.55)'; for (let k = 1; k < 8; k++) g.fillRect(x + k * (w / 8), y, 2, h); g.fillRect(x, y + h * 0.5, w, 2);
    g.fillStyle = 'rgba(80,90,95,0.6)'; for (let k = 0; k < 8; k++) for (let j = 0; j < 12; j++) { g.beginPath(); g.arc(x + k * (w / 8) + 8, y + 6 + j * 10, 1.4, 0, 7); g.fill(); }
    for (let i = 0; i < 3; i++) blob(g, r, x + r() * w, y + h * (0.6 + r() * 0.35), 26, 9, 'rgba(110,95,80,0.25)');
    chips(g, r, x, y, w, h, 10, 2);
  }
  { // rotor blade: dark grey, white root band, yellow tip at u = 1
    const [x, y, w, h] = PX.blade; g.fillStyle = '#5c6266'; g.fillRect(x, y, w, h);
    g.fillStyle = '#737a7e'; g.fillRect(x, y, w, h * 0.35); g.fillStyle = '#4a4f52'; g.fillRect(x, y + h * 0.82, w, h * 0.18);
    g.fillStyle = '#f0c63a'; g.fillRect(x + w * 0.86, y, w * 0.14, h); g.fillStyle = '#f3efe2'; g.fillRect(x + w * 0.05, y, w * 0.05, h);
    chips(g, r, x, y, w, h, 8, 2);
  }
  { // coral rescue band with white edges
    const [x, y, w, h] = PX.band; g.fillStyle = '#f3efe2'; g.fillRect(x, y, w, h); g.fillStyle = '#ee7a4e'; g.fillRect(x, y + h * 0.16, w, h * 0.68);
    for (let i = 0; i < 6; i++) blob(g, r, x + r() * w, y + h * (0.3 + r() * 0.4), 10, 6, 'rgba(255,180,140,0.5)'); chips(g, r, x, y, w, h, 8, 2);
  }
  { // black/yellow hazard stripes
    const [x, y, w, h] = PX.hazard; g.fillStyle = '#f0c63a'; g.fillRect(x, y, w, h); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = '#2b2a28';
    for (let k = -2; k < 12; k++) { const X = x + k * 32; g.beginPath(); g.moveTo(X, y + h); g.lineTo(X + 16, y + h); g.lineTo(X + 16 + h * 0.6, y); g.lineTo(X + h * 0.6, y); g.closePath(); g.fill(); }
    chips(g, r, x, y, w, h, 6, 2); g.restore();
  }
  { // torn open inside: dark grey with frame ribs + loose cables
    const [x, y, w, h] = PX.inside; g.fillStyle = '#3c3f42'; g.fillRect(x, y, w, h); g.fillStyle = '#55595c'; for (let k = 0; k < 6; k++) g.fillRect(x + k * (w / 6) + 6, y, 8, h);
    g.strokeStyle = '#d8a43a'; g.lineWidth = 2; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(x + r() * w, y); g.quadraticCurveTo(x + r() * w, y + h, x + r() * w, y + h * 0.7); g.stroke(); }
  }
  { // cockpit glass: teal panes, dark frames, reflections
    const [x, y, w, h] = PX.heliWin; g.fillStyle = '#34383c'; g.fillRect(x, y, w, h);
    for (let k = 0; k < 3; k++) { const px = x + 8 + k * (w - 16) / 3, pw = (w - 16) / 3 - 8; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#bfe9ef'); gr.addColorStop(0.5, '#6cb9c6'); gr.addColorStop(1, '#3d7a8c');
      rrPath(g, px, y + 10, pw, h - 20, 12); g.fillStyle = gr; g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.moveTo(px + pw * 0.2, y + h - 12); g.lineTo(px + pw * 0.35, y + h - 12); g.lineTo(px + pw * 0.75, y + 12); g.lineTo(px + pw * 0.6, y + 12); g.closePath(); g.fill(); }
  }
}

/** v1.149.0: FBI decal, light-bar lenses, signs and the pump face (small fixed pictures). */
function signs(g: G) {
  const r = rng(777), txt = (t: string, x: number, y: number, w: number, h: number, col: string, size: number, weight = '900') => {
    g.fillStyle = col; g.font = `${weight} ${size}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + w / 2, y + h / 2 + 2); };
  { const [x, y, w, h] = PX.fbi; g.fillStyle = '#222326'; g.fillRect(x, y, w, h); txt('FBI', x, y, w, h, '#f1c232', 50); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x, y + 6, w, 3); }
  { const [x, y, w, h] = PX.lightbar; g.fillStyle = '#1d1d20'; g.fillRect(x, y, w, h); rrPath(g, x + 4, y + 8, w / 2 - 6, h - 16, 8); g.fillStyle = '#e0362c'; g.fill(); rrPath(g, x + w / 2 + 2, y + 8, w / 2 - 6, h - 16, 8); g.fillStyle = '#2f66e0'; g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 10, y + 12, w / 2 - 20, 5); g.fillRect(x + w / 2 + 8, y + 12, w / 2 - 20, 5); }
  { const [x, y, w, h] = PX.warn; g.fillStyle = '#efe9da'; g.fillRect(x, y, w, h); g.fillStyle = '#f0c63a'; g.strokeStyle = '#26231f'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + w / 2, y + 6); g.lineTo(x + w - 6, y + h - 7); g.lineTo(x + 6, y + h - 7); g.closePath(); g.fill(); g.stroke(); txt('!', x, y + 6, w, h - 10, '#26231f', 30); }
  { const [x, y, w, h] = PX.nosmoke; g.fillStyle = '#efe9da'; g.fillRect(x, y, w, h); g.strokeStyle = '#d33a2c'; g.lineWidth = 6; g.beginPath(); g.arc(x + w / 2, y + h / 2, 24, 0, 7); g.stroke();
    g.fillStyle = '#26231f'; g.fillRect(x + 16, y + 29, 30, 7); g.fillStyle = '#e07a30'; g.fillRect(x + 42, y + 29, 5, 7); g.beginPath(); g.moveTo(x + 14, y + 14); g.lineTo(x + 50, y + 50); g.stroke(); }
  { const [x, y, w, h] = PX.pumpface; g.fillStyle = '#e9e4d8'; g.fillRect(x, y, w, h); rrPath(g, x + 6, y + 6, 70, 30, 5); g.fillStyle = '#20302a'; g.fill(); txt('8.88', x + 6, y + 6, 70, 30, '#8ef08a', 20, '700');
    for (let k = 0; k < 3; k++) { rrPath(g, x + 8 + k * 22, y + 42, 18, 14, 3); g.fillStyle = ['#e0362c', '#f1c232', '#3a9a4a'][k]; g.fill(); } rrPath(g, x + 86, y + 6, 36, 52, 6); g.fillStyle = '#2a2a2c'; g.fill(); rust(g, r, x + 100, y + 50, 4); }
  { const [x, y, w, h] = PX.scrap; g.fillStyle = '#e7d8b0'; g.fillRect(x, y, w, h); g.strokeStyle = '#6b4b2a'; g.lineWidth = 5; g.strokeRect(x + 3, y + 3, w - 6, h - 6); txt('SCRAP YARD', x, y, w, h, '#b03a24', 36);
    for (let i = 0; i < 4; i++) rust(g, r, x + 20 + r() * (w - 40), y + 10 + r() * (h - 20), 5); }
  { const [x, y, w, h] = PX.sticker; g.fillStyle = '#d6372a'; g.fillRect(x, y, w, h); g.fillStyle = '#f5f0e2'; g.fillRect(x + 4, y + 4, w - 8, h - 8); g.fillStyle = '#d6372a'; g.fillRect(x + 4, y + 4, w - 8, 20); txt('DANGER', x, y + 2, w, 20, '#f5f0e2', 17); txt('KEEP OUT', x, y + 26, w, 30, '#26231f', 17); }
  { const [x, y, w, h] = PX.biohazard; g.fillStyle = '#f0c63a'; g.fillRect(x, y, w, h); g.strokeStyle = '#26231f'; g.lineWidth = 3; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
    g.fillStyle = '#26231f'; const cx = x + w / 2, cy = y + h / 2 + 2; for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k * Math.PI * 2) / 3; g.beginPath(); g.arc(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 10, 0, 7); g.fill(); }
    g.fillStyle = '#f0c63a'; for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k * Math.PI * 2) / 3; g.beginPath(); g.arc(cx + Math.cos(a) * 13, cy + Math.sin(a) * 13, 6, 0, 7); g.fill(); } g.beginPath(); g.arc(cx, cy, 5, 0, 7); g.fill(); g.fillStyle = '#26231f'; g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill(); }
}

/** v1.152.1: one cartoon sandbag (tile = one bag): tan burlap, weave, dark seam at the edges, a stitched seam, soft folds. */
function sandbag(g: G) {
  const [x, y, w, h] = PX.sandbag, r = rng(4242);
  const grd = g.createRadialGradient(x + w * 0.45, y + h * 0.4, 4, x + w / 2, y + h / 2, w * 0.62);
  grd.addColorStop(0, '#e9cf98'); grd.addColorStop(0.65, '#d2b077'); grd.addColorStop(1, '#8f6d3e');
  g.fillStyle = grd; g.fillRect(x, y, w, h);
  g.globalAlpha = 0.16; g.strokeStyle = '#6e5130'; g.lineWidth = 1; // burlap weave
  for (let i = 2; i < w; i += 4) { g.beginPath(); g.moveTo(x + i, y); g.lineTo(x + i, y + h); g.stroke(); }
  for (let j = 2; j < h; j += 4) { g.beginPath(); g.moveTo(x, y + j); g.lineTo(x + w, y + j); g.stroke(); }
  g.globalAlpha = 1;
  g.strokeStyle = 'rgba(110,80,44,.45)'; g.lineWidth = 2; // soft folds
  for (let k = 0; k < 3; k++) { const fx = x + 18 + r() * (w - 36); g.beginPath(); g.moveTo(fx, y + 6 + r() * 8); g.quadraticCurveTo(fx + 8, y + h / 2, fx - 4, y + h - 8 - r() * 8); g.stroke(); }
  g.strokeStyle = '#7a5a33'; g.lineWidth = 2; g.setLineDash([5, 4]); // stitched seam near the top
  g.beginPath(); g.moveTo(x + 8, y + 9); g.lineTo(x + w - 8, y + 9); g.stroke(); g.setLineDash([]);
  g.lineWidth = 5; g.strokeStyle = '#5a4126'; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3); // seam between bags
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,240,200,.35)'; g.beginPath(); g.moveTo(x + 10, y + h * 0.3); g.quadraticCurveTo(x + w / 2, y + 5, x + w - 10, y + h * 0.3); g.stroke(); // light on the bulge
}

let cached: HTMLCanvasElement | null = null;
export function paintVehicleAtlas(): HTMLCanvasElement {
  if (cached) return cached;
  const c = document.createElement('canvas'); c.width = VA; c.height = VA;
  const g = c.getContext('2d')!;
  g.fillStyle = '#777'; g.fillRect(0, 0, VA, VA);
  PAL.forEach((h, p) => {
    const col = hex(h), r = rng(5000 + p * 31);
    carSide(g, PX.carSide(p), col, r);
    paintPanel(g, PX.paint(p), col, r, false);
    paintPanel(g, PX.stripe(p), col, r, true);
    tarp(g, PX.tarp(p), col, r);
    truckDoor(g, PX.truckDoor(p), col, r);
  });
  const r = rng(77);
  glass(g, PX.windshield, r, 'front', false); glass(g, PX.windshieldX, r, 'front', true);
  glass(g, PX.rear, r, 'rear', false); glass(g, PX.side, r, 'side', false); glass(g, PX.sideX, r, 'side', true);
  parts(g);
  military(g);
  signs(g);
  sandbag(g);
  void ROW;
  return (cached = c);
}

export function vehicleAtlasTexture(scene: any, q: 0 | 1 | 2) {
  const src = paintVehicleAtlas(), N = q === 0 ? 1024 : VA;
  const t = new BABYLON.DynamicTexture('vehAtlas', { width: N, height: N }, scene, true);
  t.getContext().drawImage(src, 0, 0, N, N); t.update(); t.anisotropicFilteringLevel = 4;
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
