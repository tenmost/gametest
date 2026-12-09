// Bright cartoon textures for the new look (Dec 2026, Dainis's references: warm, clean, hand-painted, big simple
// shapes, light edges / dark gaps, almost no noise or grime). Painted once per session into canvases, uploaded once
// per raid. Colours are painted in (vertex colours only carry the baked light + small tints).
import type { Quality } from '../gfx/envTextures';

declare const BABYLON: any;

export type ToonTex = 'plaster' | 'wood' | 'roof' | 'ground' | 'planks' | 'brick' | 'sand' | 'concrete' | 'hoard' | 'bark' | 'leaf' | 'scrap';
const cache = new Map<string, HTMLCanvasElement>();

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const hex = (r: number, g: number, b: number, a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;

/** Soft painted blotch (wrapped so the tile stays seamless). */
function blot(g: CanvasRenderingContext2D, N: number, x: number, y: number, r: number, col: string) {
  for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
    const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
    gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
  }
}

/** Clean cream plaster (brick damage is separate geometry: render/toon/DepotView `brickDamage`). One tile = 7 m. */
function plaster(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(11);
  g.fillStyle = hex(240, 222, 192); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 14; i++) blot(g, N, r() * N, r() * N, N * (0.12 + r() * 0.2), r() < 0.5 ? 'rgba(255,248,232,0.55)' : 'rgba(222,200,168,0.35)');
  // a couple of hairline cracks
  g.strokeStyle = 'rgba(170,140,110,0.55)'; g.lineWidth = Math.max(1, N / 340);
  for (let k = 0; k < 3; k++) { let x = r() * N, y = r() * N; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 4; s++) { x += (r() - 0.5) * N * 0.08; y += N * 0.03 + r() * N * 0.03; g.lineTo(x, y); } g.stroke(); }
  return c;
}

/** Warm wooden planks running along u: dark gaps, light top edges, a few grain strokes, knots, nails. One tile = 2 m. */
function planks(N: number, n: number, seed: number, base: [number, number, number]) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(seed), ph = N / n;
  for (let i = 0; i < n; i++) {
    const y = i * ph;
    // 2-3 boards per row, each its own tone + slight hue (honey / reddish / pale), seeded
    const cuts = [0, ...Array.from({ length: 1 + Math.floor(r() * 2) }, () => r() * N).sort((p, q) => p - q), N];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const t = 0.86 + r() * 0.22, hr = 1 + (r() - 0.5) * 0.1, hb = 1 + (r() - 0.5) * 0.16;
      g.fillStyle = hex(base[0] * t * hr, base[1] * t, base[2] * t * hb); g.fillRect(cuts[k], y, cuts[k + 1] - cuts[k], ph);
      if (k > 0) { g.fillStyle = hex(base[0] * 0.4, base[1] * 0.3, base[2] * 0.25); g.fillRect(cuts[k], y, Math.max(2, N / 220), ph); }
    }
    const lg = g.createLinearGradient(0, y, 0, y + ph); lg.addColorStop(0, 'rgba(255,225,180,0.32)'); lg.addColorStop(0.25, 'rgba(255,225,180,0)'); lg.addColorStop(0.8, 'rgba(60,30,10,0)'); lg.addColorStop(1, 'rgba(60,30,10,0.3)');
    g.fillStyle = lg; g.fillRect(0, y, N, ph);
    g.strokeStyle = hex(base[0] * 0.62, base[1] * 0.55, base[2] * 0.5, 0.7); g.lineWidth = Math.max(1.5, N / 260);
    for (let k = 0; k < 3; k++) { const yy = y + ph * (0.25 + r() * 0.55); g.beginPath(); g.moveTo(-10, yy); for (let x = 0; x <= N + 10; x += N / 8) g.lineTo(x, yy + Math.sin(x * 0.02 + k + i) * ph * 0.06); g.stroke(); }
    if (r() < 0.6) { const kx = r() * N, ky = y + ph * (0.35 + r() * 0.3); g.fillStyle = hex(base[0] * 0.55, base[1] * 0.45, base[2] * 0.4); g.beginPath(); g.ellipse(kx, ky, ph * 0.18, ph * 0.1, 0, 0, Math.PI * 2); g.fill(); }
    // end joint + nails (one per plank, wraps)
    const jx = r() * N; g.fillStyle = hex(base[0] * 0.4, base[1] * 0.3, base[2] * 0.25); g.fillRect(jx, y, Math.max(2, N / 220), ph);
    for (const ny of [0.3, 0.7]) for (const nx of [jx - N * 0.02, jx + N * 0.025]) {
      g.fillStyle = hex(120, 128, 140); g.beginPath(); g.arc((nx + N) % N, y + ph * ny, Math.max(2, N / 170), 0, Math.PI * 2); g.fill();
      g.fillStyle = hex(220, 228, 236); g.beginPath(); g.arc((nx + N) % N - 1, y + ph * ny - 1, Math.max(1, N / 420), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = hex(base[0] * 0.3, base[1] * 0.2, base[2] * 0.15); g.fillRect(0, y + ph - Math.max(2, N / 140), N, Math.max(2, N / 140)); // gap
  }
  return c;
}

/** Painted corrugated metal: soft light/dark bands along u, one overlap seam. Teal-blue. One tile = 4 m. */
function roof(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!;
  for (let x = 0; x < N; x++) {
    const k = 0.5 + 0.5 * Math.cos((x / N) * Math.PI * 2 * 12), t = 0.82 + k * 0.3;
    g.fillStyle = hex(78 * t, 160 * t, 186 * t); g.fillRect(x, 0, 1, N);
  }
  g.fillStyle = 'rgba(30,70,90,0.5)'; g.fillRect(0, N * 0.5, N, Math.max(2, N / 128));
  g.fillStyle = 'rgba(220,250,255,0.35)'; g.fillRect(0, N * 0.5 - Math.max(2, N / 128), N, Math.max(1, N / 256));
  const r = rng(5); for (let i = 0; i < 5; i++) blot(g, N, r() * N, r() * N, N * 0.15, 'rgba(255,255,255,0.12)');
  return c;
}

/** Warm sandy yard with pebbles and a few flagstone patches. One tile = 8 m. */
function ground(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(23);
  g.fillStyle = hex(232, 196, 132); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 18; i++) blot(g, N, r() * N, r() * N, N * (0.08 + r() * 0.16), r() < 0.5 ? 'rgba(245,214,156,0.6)' : 'rgba(205,165,105,0.4)');
  for (let k = 0; k < 2; k++) {
    const cx = r() * N, cy = r() * N, s = N * 0.05;
    for (let i = 0; i < 9; i++) {
      const x = cx + (i % 3) * s * 1.15 + (r() - 0.5) * s * 0.3, y = cy + Math.floor(i / 3) * s * 1.1, t = 0.9 + r() * 0.15;
      g.beginPath(); for (let a = 0; a < 6; a++) { const th = (a / 6) * Math.PI * 2 + r() * 0.3; g.lineTo(((x + Math.cos(th) * s * 0.55) + N) % N, ((y + Math.sin(th) * s * 0.5) + N) % N); }
      g.closePath(); g.fillStyle = hex(214 * t, 182 * t, 140 * t); g.fill(); g.strokeStyle = 'rgba(150,112,72,0.7)'; g.lineWidth = Math.max(1.5, N / 300); g.stroke();
    }
  }
  for (let i = 0; i < 160; i++) {
    const x = r() * N, y = r() * N, s = N * (0.003 + r() * 0.006);
    g.fillStyle = 'rgba(160,120,80,0.7)'; g.beginPath(); g.ellipse(x, y + s * 0.4, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(250,226,186,0.9)'; g.beginPath(); g.ellipse(x, y, s * 0.8, s * 0.55, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}

/** Cartoon bricks with mortar, each brick its own seeded tone, light top edge. One tile = 1.2 m (6 courses). */
function brick(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(41);
  g.fillStyle = hex(150, 104, 80); g.fillRect(0, 0, N, N);
  const rows = 12, bh = N / rows, bw = N / 4, m = Math.max(2, N / 128);
  for (let j = 0; j < rows; j++) for (let i = -1; i < 5; i++) {
    const x = i * bw + (j % 2) * bw / 2, y = j * bh, t = 0.82 + r() * 0.3, hue = r();
    const col: [number, number, number] = hue < 0.15 ? [176, 96, 70] : hue < 0.3 ? [214, 132, 88] : [204, 112, 78];
    g.fillStyle = hex(col[0] * t, col[1] * t, col[2] * t); g.fillRect(x + m / 2, y + m / 2, bw - m, bh - m);
    g.fillStyle = 'rgba(255,214,176,0.45)'; g.fillRect(x + m / 2, y + m / 2, bw - m, Math.max(2, bh * 0.16));
    g.fillStyle = 'rgba(70,30,15,0.25)'; g.fillRect(x + m / 2, y + bh - m / 2 - Math.max(2, bh * 0.14), bw - m, Math.max(2, bh * 0.14));
  }
  return c;
}

/** Golden sand: soft wind ripples, light grains, a few pebbles. One tile = 6 m. */
function sand(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(57);
  g.fillStyle = hex(238, 200, 128); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 16; i++) blot(g, N, r() * N, r() * N, N * (0.1 + r() * 0.18), r() < 0.5 ? 'rgba(252,222,160,0.6)' : 'rgba(214,170,100,0.4)');
  // ripples: wavy light/dark strokes (wrap vertically)
  for (let k = 0; k < 14; k++) {
    const y0 = (k / 14) * N + r() * N * 0.03, ph = r() * 6;
    for (const [dy, col] of [[0, 'rgba(196,150,86,0.45)'], [-Math.max(2, N / 200), 'rgba(255,238,196,0.55)']] as [number, string][]) {
      g.strokeStyle = col; g.lineWidth = Math.max(1.5, N / 300); g.beginPath();
      for (let x = 0; x <= N; x += N / 32) { const y = y0 + dy + Math.sin((x / N) * Math.PI * 4 + ph) * N * 0.012; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
  }
  for (let i = 0; i < 90; i++) {
    const x = r() * N, y = r() * N, s = N * (0.003 + r() * 0.005);
    g.fillStyle = 'rgba(150,112,70,0.6)'; g.beginPath(); g.ellipse(x, y + s * 0.4, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,236,200,0.9)'; g.beginPath(); g.ellipse(x, y, s * 0.75, s * 0.5, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}

/** Fresh cast concrete: light warm grey, faint formwork board lines along u, tie holes, soft blotches. One tile = 4 m. */
function concrete(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(73);
  g.fillStyle = hex(206, 204, 196); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 14; i++) blot(g, N, r() * N, r() * N, N * (0.1 + r() * 0.2), r() < 0.5 ? 'rgba(232,230,222,0.55)' : 'rgba(178,176,168,0.35)');
  const rows = 6, bh = N / rows;
  for (let j = 0; j < rows; j++) {
    g.fillStyle = 'rgba(150,146,138,0.55)'; g.fillRect(0, j * bh, N, Math.max(2, N / 220));
    g.fillStyle = 'rgba(240,238,232,0.5)'; g.fillRect(0, j * bh + Math.max(2, N / 220), N, Math.max(1, N / 400));
  }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const x = (i + 0.5) * N / 3, y = (j + 0.5) * N / 3, s = Math.max(2, N / 110);
    g.fillStyle = 'rgba(120,116,110,0.8)'; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(245,244,238,0.7)'; g.beginPath(); g.arc(x - s * 0.3, y - s * 0.3, s * 0.4, 0, Math.PI * 2); g.fill();
  }
  return c;
}

/** Site hoarding: painted green plywood panels (two per tile, seams + screws) with a yellow/black band at the bottom
 *  and a white band at the top. One tile = 2.4 m (v = 0 at the ground). */
function hoard(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(91);
  g.fillStyle = hex(70, 150, 96); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 10; i++) blot(g, N, r() * N, r() * N, N * (0.12 + r() * 0.15), r() < 0.5 ? 'rgba(110,190,130,0.35)' : 'rgba(40,110,70,0.25)');
  // panel seams (u) — two panels per tile
  for (const x of [0, N / 2]) { g.fillStyle = 'rgba(20,60,36,0.8)'; g.fillRect(x, 0, Math.max(2, N / 160), N); g.fillStyle = 'rgba(170,230,180,0.5)'; g.fillRect(x + Math.max(2, N / 160), 0, Math.max(1, N / 400), N); }
  // top white band (canvas y = 0 is the top of the panel: v runs up, the texture is flipped by the uploader)
  const top = N * 0.1, bot = N * 0.14;
  g.fillStyle = hex(244, 244, 236); g.fillRect(0, 0, N, top);
  g.fillStyle = 'rgba(30,70,40,0.5)'; g.fillRect(0, top, N, Math.max(2, N / 220));
  // bottom hazard stripes
  g.save(); g.beginPath(); g.rect(0, N - bot, N, bot); g.clip();
  g.fillStyle = hex(250, 206, 40); g.fillRect(0, N - bot, N, bot);
  g.fillStyle = hex(40, 36, 34); const w = N / 12; for (let x = -N; x < N * 2; x += w * 2) { g.beginPath(); g.moveTo(x, N); g.lineTo(x + w, N); g.lineTo(x + w + bot, N - bot); g.lineTo(x + bot, N - bot); g.closePath(); g.fill(); }
  g.restore();
  // screws
  for (const x of [N * 0.04, N * 0.46, N * 0.54, N * 0.96]) for (const y of [N * 0.2, N * 0.5, N * 0.8]) { g.fillStyle = 'rgba(30,50,40,0.8)'; g.beginPath(); g.arc(x, y, Math.max(1.5, N / 260), 0, Math.PI * 2); g.fill(); }
  return c;
}

/** Tree bark (v1.125.0): warm brown with long wavy grooves running along v (= up the trunk / along a limb), light
 *  ridges and a few knots. One tile = 1.6 m along, the whole way round a trunk across. */
function bark(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(117);
  g.fillStyle = hex(150, 98, 60); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 10; i++) blot(g, N, r() * N, r() * N, N * (0.12 + r() * 0.18), r() < 0.5 ? 'rgba(176,118,74,0.45)' : 'rgba(118,74,44,0.35)');
  const lines = 9;
  for (let k = 0; k < lines; k++) {
    const x0 = (k + r() * 0.4) * N / lines, ph = r() * 6, amp = N * (0.01 + r() * 0.012);
    for (const [dx, col, w] of [[0, 'rgba(72,40,22,0.75)', N / 70], [N / 60, 'rgba(214,160,108,0.55)', N / 160]] as [number, string, number][]) {
      for (const wrap of [-N, 0, N]) {
        g.strokeStyle = col; g.lineWidth = Math.max(1.5, w); g.lineCap = 'round'; g.beginPath();
        for (let y = 0; y <= N; y += N / 24) { const x = x0 + dx + wrap + Math.sin((y / N) * Math.PI * 2 * 2 + ph) * amp; if (y === 0) g.moveTo(x, y); else g.lineTo(x, y); }
        g.stroke();
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = r() * N, y = r() * N, s = N * (0.025 + r() * 0.02);
    g.fillStyle = 'rgba(80,46,26,0.85)'; g.beginPath(); g.ellipse(x, y, s * 0.7, s, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(206,150,96,0.7)'; g.lineWidth = Math.max(1.5, N / 200); g.beginPath(); g.ellipse(x - s * 0.15, y - s * 0.1, s * 0.45, s * 0.7, 0, 0, Math.PI * 2); g.stroke();
  }
  return c;
}

/** Foliage (v1.125.0): near-white painted leaf clumps — scalloped shadows under bright rims — so the vertex colour
 *  decides the green (or autumn orange) of each tree. One tile = 1.6 m. */
function leaf(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(131);
  g.fillStyle = hex(226, 230, 214); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) {
    const x = r() * N, y = r() * N, s = N * (0.045 + r() * 0.05);
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      const X = x + ox, Y = y + oy; if (X < -s * 2 || X > N + s * 2 || Y < -s * 2 || Y > N + s * 2) continue;
      g.fillStyle = 'rgba(120,132,104,0.32)'; g.beginPath(); g.ellipse(X, Y + s * 0.35, s, s * 0.7, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(250,252,240,0.55)'; g.beginPath(); g.ellipse(X - s * 0.1, Y - s * 0.12, s * 0.8, s * 0.5, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(150,160,130,0.35)'; g.lineWidth = Math.max(1, N / 300); g.beginPath(); g.moveTo(X - s * 0.5, Y); g.quadraticCurveTo(X, Y - s * 0.3, X + s * 0.5, Y); g.stroke();
    }
  }
  return c;
}

/** Scrap corrugated sheet (v1.204.0 occupied territory): near-white painted ribs along u (vertex colour gives the
 *  paint: teal, red, cream…), chipped paint, rust runs from bolt holes and the edges, a few dents. One tile = 2 m. */
function scrap(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(77);
  for (let x = 0; x < N; x++) { const k = 0.5 + 0.5 * Math.cos((x / N) * Math.PI * 2 * 10), t = 0.8 + k * 0.28; g.fillStyle = hex(236 * t, 232 * t, 222 * t); g.fillRect(x, 0, 1, N); }
  // rust: blotches (mostly lower half), runs down from bolt rows, chipped paint spots
  for (let i = 0; i < 16; i++) blot(g, N, r() * N, N * (0.45 + r() * 0.55), N * (0.05 + r() * 0.12), 'rgba(176,92,40,0.55)');
  for (const by of [0.08, 0.92]) for (let i = 0; i < 6; i++) {
    const bx = ((i + 0.5) / 6) * N, y = by * N;
    g.fillStyle = hex(90, 80, 70); g.beginPath(); g.arc(bx, y, Math.max(2, N / 120), 0, Math.PI * 2); g.fill();
    if (by < 0.5 || r() < 0.4) { const lg = g.createLinearGradient(0, y, 0, y + N * 0.25); lg.addColorStop(0, 'rgba(160,80,30,0.6)'); lg.addColorStop(1, 'rgba(160,80,30,0)'); g.fillStyle = lg; g.fillRect(bx - N / 90, y, N / 45, N * 0.25); }
  }
  for (let i = 0; i < 24; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,110,100,0.55)' : 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(r() * N, r() * N, N * (0.006 + r() * 0.02), N * (0.004 + r() * 0.012), r() * 3, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = 'rgba(60,50,40,0.35)'; g.lineWidth = Math.max(1, N / 300);
  for (let k = 0; k < 3; k++) { const x = r() * N, y = r() * N; g.beginPath(); g.ellipse(x, y, N * 0.06, N * 0.03, r() * 3, 0, Math.PI * 1.2); g.stroke(); }
  return c;
}

export function toonCanvas(name: ToonTex, q: Quality): HTMLCanvasElement {
  const N = q === 0 ? 256 : q === 1 ? 512 : 1024, key = name + N;
  let c = cache.get(key);
  if (!c) {
    c = name === 'plaster' ? plaster(N) : name === 'wood' ? planks(N, 6, 7, [196, 126, 72]) : name === 'planks' ? planks(N, 4, 31, [214, 152, 92]) : name === 'roof' ? roof(N) : name === 'brick' ? brick(N) : name === 'sand' ? sand(N) : name === 'concrete' ? concrete(N) : name === 'hoard' ? hoard(N) : name === 'bark' ? bark(N) : name === 'leaf' ? leaf(N) : name === 'scrap' ? scrap(N) : ground(N);
    cache.set(key, c);
  }
  return c;
}

export function toonTexture(scene: any, name: ToonTex, q: Quality) {
  const BB = BABYLON, c = toonCanvas(name, q), t = new BB.DynamicTexture('toon_' + name, { width: c.width, height: c.height }, scene, true);
  t.getContext().drawImage(c, 0, 0); t.update(true);
  t.wrapU = t.wrapV = BB.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = q === 0 ? 1 : 4;
  return t;
}
