// OCCUPIED TERRITORY ATLAS (v1.204.0, Dainis's spec "Environmental Storytelling and Occupied Territory"):
// one 2048×2048 canvas, painted once per session, used by ONE alpha-tested material for every graffiti, warning sign,
// faction symbol and flag on the map. 4 columns × 8 rows of 512×256 cells. Graffiti cells are transparent (spray /
// brush paint only), sign + flag cells are opaque boards / cloth with torn (transparent) edges.
// Factions (original, no skulls, kid-safe): BUTCHER CREW (red cleaver, Mega Market), GREASE RATS (crossed wrenches,
// repair garage), SCRAP KINGS (spiky yellow crown, petrol station), RED HAND (red handprint, military base).
export const CELL_W = 512, CELL_H = 256, COLS = 4, ROWS = 8, AW = CELL_W * COLS, AH = CELL_H * ROWS;
export type CellId =
  | 'g_keepout' | 'g_territory' | 'g_turnback' | 'g_notres' | 'g_nothuman' | 'g_ours' | 'g_tally' | 'g_arrow'
  | 'f_butcher' | 'f_rats' | 'f_kings' | 'f_hand'
  | 's_quarantine' | 's_biohazard' | 's_restricted' | 's_organism' | 's_milx'
  | 'w_keepout' | 'w_turnback' | 'w_notres' | 'w_territory'
  | 'c_butcher' | 'c_rats' | 'c_kings' | 'c_hand' | 'c_torn'
  | 'g_scorch' | 'g_holes' | 'g_ratsword' | 'g_kingsword' | 'g_butcherword' | 'g_go';
const ORDER: CellId[] = [
  'g_keepout', 'g_territory', 'g_turnback', 'g_notres',
  'g_nothuman', 'g_ours', 'g_tally', 'g_arrow',
  'f_butcher', 'f_rats', 'f_kings', 'f_hand',
  's_quarantine', 's_biohazard', 's_restricted', 's_organism',
  's_milx', 'w_keepout', 'w_turnback', 'w_notres',
  'w_territory', 'c_butcher', 'c_rats', 'c_kings',
  'c_hand', 'c_torn', 'g_scorch', 'g_holes',
  'g_ratsword', 'g_kingsword', 'g_butcherword', 'g_go',
];
/** UV rectangle [u0, v0, u1, v1] of a cell (v up, like Babylon). */
export function cellUV(id: CellId): [number, number, number, number] {
  const i = ORDER.indexOf(id), c = i % COLS, r = Math.floor(i / COLS);
  const u0 = c / COLS, u1 = (c + 1) / COLS, v1 = 1 - r / ROWS, v0 = 1 - (r + 1) / ROWS;
  const e = 1.5 / AW; // keep away from the neighbour's edge (mip bleed)
  return [u0 + e, v0 + e, u1 - e, v1 - e];
}
/** Cells whose picture is a solid board (opaque) — the rest are paint on a wall. */
export const SOLID_CELL = (id: CellId) => id.startsWith('s_') || id.startsWith('w_') || id.startsWith('c_');

let seed = 97531; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
type C2 = CanvasRenderingContext2D;

/** Hand-painted letters: each letter its own size / tilt / offset; optional drips + overspray. */
function scrawl(g: C2, text: string, x: number, y: number, size: number, col: string, o: { font?: string; wob?: number; drip?: number; spray?: number; outline?: string; spacing?: number; maxW?: number } = {}) {
  const font = o.font ?? '900 {s}px Impact, "Arial Black", sans-serif', wob = o.wob ?? 0.12;
  g.save();
  g.font = font.replace('{s}', String(size));
  let total = 0; for (const ch of text) total += g.measureText(ch).width * (o.spacing ?? 1);
  const k = o.maxW && total > o.maxW ? o.maxW / total : 1;
  let cx = x - (total * k) / 2;
  for (const ch of text) {
    const s = size * k * (1 + (rnd() - 0.5) * wob * 1.4), w = g.measureText(ch).width * k * (o.spacing ?? 1);
    g.save();
    g.translate(cx + w / 2, y + (rnd() - 0.5) * size * wob * 0.6);
    g.rotate((rnd() - 0.5) * wob * 1.2);
    g.font = font.replace('{s}', String(Math.round(s)));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (o.spray) { g.shadowColor = col; g.shadowBlur = o.spray; }
    if (o.outline) { g.lineWidth = Math.max(4, s * 0.12); g.strokeStyle = o.outline; g.lineJoin = 'round'; g.strokeText(ch, 0, 0); }
    g.fillStyle = col; g.fillText(ch, 0, 0);
    g.restore();
    // paint drips below some letters
    if (o.drip && rnd() < o.drip && ch !== ' ') {
      g.fillStyle = col; const dx = cx + w * (0.3 + rnd() * 0.4), len = size * (0.25 + rnd() * 0.55), dw = Math.max(3, size * 0.05);
      g.beginPath(); g.moveTo(dx - dw / 2, y + s * 0.3); g.lineTo(dx + dw / 2, y + s * 0.3); g.lineTo(dx + dw * 0.35, y + s * 0.3 + len); g.arc(dx, y + s * 0.3 + len, dw * 0.45, 0, Math.PI); g.closePath(); g.fill();
    }
    cx += w;
  }
  g.restore();
}
/** Torn bottom / side edge: clears ragged triangles out of the cell (cloth, paper, old boards). */
function tear(g: C2, x: number, y: number, w: number, h: number, depth: number, sides: ('b' | 'r' | 'l')[]) {
  g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
  for (const s of sides) {
    g.beginPath();
    if (s === 'b') { g.moveTo(x, y + h); for (let t = 0; t <= w; t += 14 + rnd() * 18) g.lineTo(x + t, y + h - rnd() * depth); g.lineTo(x + w, y + h); }
    if (s === 'r') { g.moveTo(x + w, y); for (let t = 0; t <= h; t += 14 + rnd() * 18) g.lineTo(x + w - rnd() * depth, y + t); g.lineTo(x + w, y + h); }
    if (s === 'l') { g.moveTo(x, y); for (let t = 0; t <= h; t += 14 + rnd() * 18) g.lineTo(x + rnd() * depth, y + t); g.lineTo(x, y + h); }
    g.closePath(); g.fill();
  }
  // a hole or two
  for (let i = 0; i < 2; i++) { g.beginPath(); g.ellipse(x + w * (0.15 + rnd() * 0.7), y + h * (0.2 + rnd() * 0.6), 6 + rnd() * 10, 4 + rnd() * 8, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
/** Scratches, rust spots and a dent on a printed metal sign. */
function weather(g: C2, x: number, y: number, w: number, h: number) {
  g.save();
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(${150 + rnd() * 40},${70 + rnd() * 30},30,${0.35 + rnd() * 0.3})`; g.beginPath(); g.ellipse(x + rnd() * w, y + rnd() * h, 4 + rnd() * 16, 3 + rnd() * 10, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) { g.beginPath(); const sx = x + rnd() * w, sy = y + rnd() * h; g.moveTo(sx, sy); g.lineTo(sx + (rnd() - 0.5) * 60, sy + (rnd() - 0.5) * 20); g.stroke(); }
  // bolt holes in the corners
  g.fillStyle = '#3a3a3a'; for (const [bx, by] of [[x + 14, y + 14], [x + w - 14, y + 14], [x + 14, y + h - 14], [x + w - 14, y + h - 14]]) { g.beginPath(); g.arc(bx, by, 5, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function board(g: C2, x: number, y: number, w: number, h: number, bg: string, border: string, bw = 12, r = 10) {
  g.fillStyle = border; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
  g.fillStyle = bg; g.beginPath(); g.roundRect(x + bw, y + bw, w - 2 * bw, h - 2 * bw, Math.max(2, r - 4)); g.fill();
}
/** Bio-hazard style trefoil (three rings round a centre) — simplified, original drawing. */
function trefoil(g: C2, cx: number, cy: number, r: number, col: string) {
  g.save(); g.fillStyle = col; g.strokeStyle = col;
  for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + (k * Math.PI * 2) / 3; g.lineWidth = r * 0.22; g.beginPath(); g.arc(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.55, r * 0.42, 0, Math.PI * 2); g.stroke(); }
  g.lineWidth = r * 0.16; g.beginPath(); g.arc(cx, cy, r * 0.55, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(cx, cy, r * 0.14, 0, Math.PI * 2); g.fill();
  g.restore();
}
// ---- faction symbols (paint; used as graffiti and on flags)
function cleaver(g: C2, cx: number, cy: number, s: number, col: string) {
  g.save(); g.translate(cx, cy); g.rotate(-0.35); g.fillStyle = col; g.strokeStyle = col;
  g.beginPath(); g.moveTo(-s * 0.55, -s * 0.38); g.lineTo(s * 0.35, -s * 0.38); g.quadraticCurveTo(s * 0.5, -s * 0.1, s * 0.35, s * 0.22); g.lineTo(-s * 0.55, s * 0.22); g.closePath(); g.fill();
  g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(s * 0.18, -s * 0.18, s * 0.07, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = 'source-over';
  g.fillRect(-s * 0.98, -s * 0.12, s * 0.46, s * 0.2);
  g.lineWidth = s * 0.08; g.beginPath(); g.arc(0, 0, s * 1.05, 0, Math.PI * 2); g.stroke(); // ring round it
  g.restore();
}
function wrenches(g: C2, cx: number, cy: number, s: number, col: string) {
  g.save(); g.translate(cx, cy); g.fillStyle = col;
  for (const a of [0.78, -0.78]) {
    g.save(); g.rotate(a);
    g.fillRect(-s * 0.08, -s * 0.8, s * 0.16, s * 1.6);
    for (const e of [-1, 1]) { g.beginPath(); g.arc(0, e * s * 0.82, s * 0.24, 0, Math.PI * 2); g.fill(); g.save(); g.globalCompositeOperation = 'destination-out'; g.fillRect(-s * 0.08, e * s * 0.82 - (e > 0 ? 0 : s * 0.3), s * 0.16, s * 0.3); g.restore(); }
    g.restore();
  }
  g.restore();
}
function crown(g: C2, cx: number, cy: number, s: number, col: string, edge: string) {
  g.save(); g.translate(cx, cy);
  g.beginPath(); g.moveTo(-s, s * 0.45);
  const n = 5; for (let i = 0; i <= n; i++) { const x = -s + (i * 2 * s) / n; g.lineTo(x, i % 2 ? -s * 0.15 : -s * 0.75); }
  g.lineTo(s, s * 0.45); g.closePath();
  g.fillStyle = col; g.fill(); g.lineWidth = s * 0.09; g.strokeStyle = edge; g.lineJoin = 'round'; g.stroke();
  g.fillStyle = edge; for (const x of [-0.55, 0, 0.55]) { g.beginPath(); g.arc(x * s, s * 0.18, s * 0.1, 0, Math.PI * 2); g.fill(); }
  g.restore();
}
function hand(g: C2, cx: number, cy: number, s: number, col: string) {
  g.save(); g.translate(cx, cy); g.fillStyle = col;
  g.beginPath(); g.ellipse(0, s * 0.2, s * 0.42, s * 0.48, 0, 0, Math.PI * 2); g.fill();
  const F: [number, number, number, number][] = [[-0.34, -0.42, 0.11, 0.42], [-0.12, -0.6, 0.11, 0.5], [0.12, -0.6, 0.11, 0.5], [0.33, -0.45, 0.1, 0.4]];
  for (const [fx, fy, w, h] of F) { g.save(); g.translate(fx * s, fy * s); g.beginPath(); g.ellipse(0, 0, w * s, h * s, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  g.save(); g.translate(-s * 0.52, s * 0.1); g.rotate(-0.7); g.beginPath(); g.ellipse(0, 0, s * 0.1, s * 0.3, 0, 0, Math.PI * 2); g.fill(); g.restore();
  // paint drips
  for (let i = 0; i < 4; i++) { const x = (rnd() - 0.5) * s * 0.6; g.fillRect(x, s * 0.5, s * 0.05, s * (0.15 + rnd() * 0.35)); }
  g.restore();
}

function paint(id: CellId, g: C2, x: number, y: number) {
  const W = CELL_W, H = CELL_H, mx = x + W / 2, my = y + H / 2;
  switch (id) {
    case 'g_keepout': scrawl(g, 'KEEP OUT', mx, my, 118, '#d4241c', { drip: 0.5, spray: 6, wob: 0.16, maxW: 470 }); break;
    case 'g_territory': scrawl(g, 'OUR', mx, my - 52, 80, '#ffffff', { font: '700 {s}px "Comic Sans MS", "Chalkboard SE", "Trebuchet MS", sans-serif', wob: 0.22, outline: '#222' });
      scrawl(g, 'TERRITORY', mx, my + 48, 84, '#ffffff', { font: '700 {s}px "Comic Sans MS", "Chalkboard SE", "Trebuchet MS", sans-serif', wob: 0.22, outline: '#222', maxW: 480 }); break;
    case 'g_turnback': scrawl(g, 'TURN', mx, my - 50, 92, '#ff8a1a', { drip: 0.35, spray: 8, wob: 0.25 }); scrawl(g, 'BACK!', mx, my + 52, 100, '#ff8a1a', { drip: 0.35, spray: 8, wob: 0.25 }); break;
    case 'g_notres': // stencil: blocky letters with bridges
      scrawl(g, 'NO', mx, my - 56, 76, '#1c1c1c', { font: '900 {s}px "Courier New", monospace', wob: 0.03, spray: 3 });
      scrawl(g, 'TRESPASSERS', mx, my + 40, 76, '#1c1c1c', { font: '900 {s}px "Courier New", monospace', wob: 0.03, spray: 3, maxW: 490 });
      g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; for (let i = 0; i < 26; i++) g.fillRect(x + 20 + i * 18.5, my - 92 + (i % 2) * 96, 3, 64); g.restore(); break;
    case 'g_nothuman': scrawl(g, 'THEY ARE', mx, my - 54, 78, '#e8322a', { font: '700 {s}px "Brush Script MT", "Segoe Script", cursive', wob: 0.3, drip: 0.6 });
      scrawl(g, 'NOT HUMAN', mx, my + 50, 92, '#e8322a', { wob: 0.3, drip: 0.7, maxW: 480 }); break;
    case 'g_ours': scrawl(g, 'OURS NOW', mx, my, 110, '#e02b25', { wob: 0.2, drip: 0.6, spray: 5, maxW: 480 }); break;
    case 'g_tally': g.strokeStyle = '#f2f2f2'; g.lineWidth = 9; g.lineCap = 'round';
      for (let gi = 0; gi < 4; gi++) { const gx = x + 50 + gi * 110; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(gx + i * 18, y + 70 + rnd() * 8); g.lineTo(gx + i * 18 + (rnd() - 0.5) * 6, y + 190); g.stroke(); } g.beginPath(); g.moveTo(gx - 10, y + 175); g.lineTo(gx + 72, y + 85); g.stroke(); }
      break;
    case 'g_arrow': g.save(); g.strokeStyle = '#ffd11a'; g.fillStyle = '#ffd11a'; g.lineWidth = 22; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x + 70, my + 30); g.quadraticCurveTo(mx, my - 70, x + W - 140, my); g.stroke();
      g.beginPath(); g.moveTo(x + W - 60, my + 4); g.lineTo(x + W - 160, my - 56); g.lineTo(x + W - 150, my + 60); g.closePath(); g.fill(); g.restore();
      scrawl(g, 'GO AWAY', mx - 30, y + 205, 52, '#ffd11a', { wob: 0.2 }); break;
    case 'f_butcher': cleaver(g, mx, my, 100, '#d11f1f'); break;
    case 'f_rats': wrenches(g, mx - 90, my, 92, '#222'); scrawl(g, 'RATS', mx + 110, my, 96, '#ff7a1a', { wob: 0.2, outline: '#222', drip: 0.4 }); break;
    case 'f_kings': crown(g, mx, my + 10, 130, '#ffcc22', '#7a3c00'); break;
    case 'f_hand': hand(g, mx - 110, my + 10, 120, '#d8231c'); hand(g, mx + 120, my - 6, 110, '#d8231c'); break;
    // ---- printed government signs (the quarantine operation, now damaged)
    case 's_quarantine': board(g, x + 6, y + 6, W - 12, H - 12, '#ffd21f', '#1d1d1d', 14);
      g.save(); g.beginPath(); g.rect(x + 20, y + 20, W - 40, 40); g.clip(); for (let i = -2; i < 14; i++) { g.fillStyle = '#1d1d1d'; g.beginPath(); g.moveTo(x + 20 + i * 40, y + 60); g.lineTo(x + 40 + i * 40, y + 20); g.lineTo(x + 60 + i * 40, y + 20); g.lineTo(x + 40 + i * 40, y + 60); g.fill(); } g.restore();
      scrawl(g, 'QUARANTINE', mx, my + 20, 74, '#1d1d1d', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0, maxW: 460 });
      scrawl(g, 'ZONE', mx, my + 82, 50, '#1d1d1d', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      weather(g, x + 6, y + 6, W - 12, H - 12); tear(g, x, y, W, H, 26, ['r']); break;
    case 's_biohazard': board(g, x + 6, y + 6, W - 12, H - 12, '#ffd21f', '#1d1d1d', 14); trefoil(g, x + 120, my, 74, '#1d1d1d');
      scrawl(g, 'BIOLOGICAL', x + 350, my - 30, 52, '#1d1d1d', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0, maxW: 300 });
      scrawl(g, 'HAZARD', x + 350, my + 34, 62, '#1d1d1d', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      weather(g, x + 6, y + 6, W - 12, H - 12); break;
    case 's_restricted': board(g, x + 6, y + 6, W - 12, H - 12, '#ffffff', '#c81e1e', 18);
      g.fillStyle = '#c81e1e'; g.fillRect(x + 24, y + 24, W - 48, 70);
      scrawl(g, 'RESTRICTED', mx, y + 60, 58, '#ffffff', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0, maxW: 440 });
      scrawl(g, 'AREA', mx, y + 160, 72, '#c81e1e', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      weather(g, x + 6, y + 6, W - 12, H - 12); tear(g, x, y, W, H, 22, ['b']);
      scrawl(g, 'ha ha', x + 400, y + 200, 34, '#1d1d1d', { font: '700 {s}px "Comic Sans MS", sans-serif', wob: 0.3 }); break; // a bandit's scribble on top
    case 's_organism': board(g, x + 6, y + 6, W - 12, H - 12, '#f2f2f2', '#5b2a86', 14);
      g.fillStyle = '#7a3bb0'; g.beginPath(); g.ellipse(x + 80, my, 46, 52, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(x + 66, my - 10, 10, 0, Math.PI * 2); g.arc(x + 94, my - 10, 10, 0, Math.PI * 2); g.fill();
      scrawl(g, 'UNKNOWN ORGANISM', x + 300, my - 30, 40, '#3a1a5a', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0, maxW: 360 });
      scrawl(g, 'DETECTED', x + 300, my + 30, 52, '#5b2a86', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      weather(g, x + 6, y + 6, W - 12, H - 12); break;
    case 's_milx': // old army sign, painted over by the Red Hand
      board(g, x + 6, y + 6, W - 12, H - 12, '#3f5d2c', '#c9c2a3', 12);
      g.fillStyle = '#e8e2c4'; g.save(); g.translate(x + 90, my); g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 26 : 62; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.restore();
      scrawl(g, 'U.S. ARMY', x + 320, my - 30, 50, '#e8e2c4', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      scrawl(g, 'AUTHORISED ONLY', x + 320, my + 30, 32, '#e8e2c4', { font: '900 {s}px "Arial Black", Impact, sans-serif', wob: 0 });
      g.strokeStyle = '#d8231c'; g.lineWidth = 26; g.lineCap = 'round'; g.beginPath(); g.moveTo(x + 40, y + 30); g.lineTo(x + W - 40, y + H - 30); g.moveTo(x + W - 40, y + 30); g.lineTo(x + 40, y + H - 30); g.stroke();
      break;
    // ---- hand-painted wooden boards (bandits' own signs)
    case 'w_keepout': case 'w_turnback': case 'w_notres': case 'w_territory': {
      for (let i = 0; i < 3; i++) { const tn = 0.86 + rnd() * 0.12; g.fillStyle = `rgb(${Math.round(176 * tn)},${Math.round(124 * tn)},${Math.round(78 * tn)})`; g.fillRect(x + 4 + rnd() * 8, y + 8 + i * 80, W - 16 - rnd() * 14, 74); g.strokeStyle = 'rgba(90,50,20,.45)'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); const yy = y + 20 + i * 80 + k * 15; g.moveTo(x + 10, yy); g.bezierCurveTo(x + 150, yy + 6, x + 330, yy - 6, x + W - 14, yy + 2); g.stroke(); } }
      g.fillStyle = '#5a3a1e'; for (const nx of [x + 26, x + W - 30]) for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(nx, y + 44 + i * 80, 6, 0, Math.PI * 2); g.fill(); }
      const txt = id === 'w_keepout' ? 'KEEP OUT!' : id === 'w_turnback' ? 'TURN BACK' : id === 'w_notres' ? 'NO TRESPASSERS' : 'OUR TERRITORY';
      const colr = id === 'w_turnback' ? '#ffffff' : id === 'w_territory' ? '#ffe14a' : '#e8322a';
      scrawl(g, txt, mx, my, txt.length > 10 ? 64 : 92, colr, { font: '900 {s}px Impact, "Arial Black", sans-serif', wob: 0.18, drip: 0.4, maxW: 470 });
      tear(g, x, y, W, H, 14, ['r']); break;
    }
    // ---- flag cloth (torn), one per faction + a plain torn rag
    case 'c_butcher': case 'c_rats': case 'c_kings': case 'c_hand': case 'c_torn': {
      const bg = { c_butcher: '#f1ead8', c_rats: '#2b6d79', c_kings: '#6a2a7a', c_hand: '#2f3a2a', c_torn: '#c7462e' }[id];
      g.fillStyle = bg; g.fillRect(x + 2, y + 2, W - 4, H - 4);
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 6; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(x + 40 + i * 120, y); g.quadraticCurveTo(x + 70 + i * 120, my, x + 40 + i * 120, y + H); g.stroke(); }
      if (id === 'c_butcher') cleaver(g, mx, my, 80, '#c81e1e');
      if (id === 'c_rats') wrenches(g, mx, my, 86, '#ffb13a');
      if (id === 'c_kings') crown(g, mx, my + 6, 100, '#ffcc22', '#2a0a30');
      if (id === 'c_hand') hand(g, mx, my + 6, 96, '#e2261e');
      if (id === 'c_torn') { g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(x + 30, my - 18, W - 60, 36); }
      tear(g, x, y, W, H, 60, ['r', 'b']); break;
    }
    case 'g_scorch': { // soot burst (previous fighting): opaque jagged rays + spots in two greys (alpha-tested, so no soft fades)
      const ray = (len: number, col: string, wd: number) => { g.fillStyle = col; for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2 + rnd() * 0.2, l = len * (0.45 + rnd() * 0.55);
        g.beginPath(); g.moveTo(mx + Math.cos(a - wd) * 30, my + Math.sin(a - wd) * 18); g.lineTo(mx + Math.cos(a) * l * 1.7, my + Math.sin(a) * l * 0.85); g.lineTo(mx + Math.cos(a + wd) * 30, my + Math.sin(a + wd) * 18); g.closePath(); g.fill(); } };
      ray(130, 'rgb(98,88,80)', 0.16); ray(80, 'rgb(58,52,48)', 0.12);
      g.fillStyle = 'rgb(46,42,40)'; g.beginPath(); g.ellipse(mx, my, 62, 34, 0, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 26; i++) { const a = rnd() * 6.3, d = 120 + rnd() * 90; g.fillStyle = rnd() < 0.5 ? 'rgb(70,62,58)' : 'rgb(104,94,86)'; g.beginPath(); g.arc(mx + Math.cos(a) * d * 1.4, my + Math.sin(a) * d * 0.55, 3 + rnd() * 7, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'g_holes': { // dents + chips in a wall (arrows / stones hit it)
      for (let i = 0; i < 14; i++) { const hx = x + 40 + rnd() * (W - 80), hy = y + 30 + rnd() * (H - 60), r = 6 + rnd() * 9;
        g.fillStyle = 'rgba(40,32,26,.85)'; g.beginPath(); g.arc(hx, hy, r, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(255,255,255,.4)'; g.lineWidth = 2; for (let k = 0; k < 4; k++) { const a = rnd() * 6.3; g.beginPath(); g.moveTo(hx + Math.cos(a) * r, hy + Math.sin(a) * r); g.lineTo(hx + Math.cos(a) * r * 2.2, hy + Math.sin(a) * r * 2.2); g.stroke(); } }
      break;
    }
    case 'g_ratsword': scrawl(g, 'GREASE RATS', mx, my, 86, '#ff7a1a', { wob: 0.22, outline: '#1d1d1d', drip: 0.45, maxW: 480 }); break;
    case 'g_kingsword': crown(g, x + 90, my, 60, '#ffcc22', '#3a1a00'); scrawl(g, 'SCRAP KINGS', x + 310, my, 70, '#ffcc22', { wob: 0.18, outline: '#3a1a00', drip: 0.3, maxW: 360 }); break;
    case 'g_butcherword': scrawl(g, 'BUTCHER', mx, my - 46, 92, '#ffffff', { wob: 0.2, outline: '#a01818', drip: 0.4 }); scrawl(g, 'CREW', mx, my + 56, 92, '#d11f1f', { wob: 0.2, drip: 0.5 }); break;
    case 'g_go': scrawl(g, 'NO ENTRY', mx, my, 100, '#3a8fe8', { font: '700 {s}px "Comic Sans MS", "Trebuchet MS", sans-serif', wob: 0.24, outline: '#0b2140', maxW: 470 }); break;
  }
}

let canvas: HTMLCanvasElement | null = null;
export function occupiedCanvas(): HTMLCanvasElement {
  if (canvas) return canvas;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, AW, AH);
  for (const [i, id] of ORDER.entries()) {
    const x = (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
    g.save(); g.beginPath(); g.rect(x, y, CELL_W, CELL_H); g.clip();
    seed = 1000 + i * 7919; paint(id, g, x, y);
    g.restore();
  }
  canvas = c;
  return c;
}
