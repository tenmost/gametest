// Procedural ENVIRONMENT texture library (no image files): aged concrete, worn floor, rusty corrugated
// containers, industrial metal, wooden crates, painted shelving steel, concrete pillars, cardboard + a decal atlas.
// Each texture is painted ONCE per session into a canvas (cached here, reused by every raid) at the size of the
// graphics level: LOW 256², MEDIUM 512², HIGH 1024². Per raid each canvas is uploaded once as a GPU texture
// (envTexture), shared by every mesh that uses it. Nothing is regenerated during gameplay.
//
// How a texture is painted: float buffers (colour + height) are filled from tileable value-noise layers,
// the height is turned into baked relief shading (light from the upper left = "simulated surface shading"),
// then canvas strokes add cracks, scratches, nails, stains. Every texture tiles seamlessly.
declare const BABYLON: any;

export type Quality = 0 | 1 | 2; // LOW | MEDIUM | HIGH
/** Graphics level from the setting. AUTO: phones/tablets MEDIUM (LOW on weak ones), computers HIGH (MEDIUM on weak ones). */
export function resolveQuality(setting: string | undefined, mobile: boolean): Quality {
  if (setting === 'low') return 0;
  if (setting === 'medium') return 1;
  if (setting === 'high') return 2;
  const nav = navigator as any, mem = nav.deviceMemory ?? 8, cores = nav.hardwareConcurrency ?? 8;
  if (mobile) return mem <= 3 || cores <= 4 ? 0 : 1;
  return mem <= 4 || cores <= 2 ? 1 : 2;
}
export const TEX_SIZE: Record<Quality, number> = { 0: 256, 1: 512, 2: 1024 };
export type EnvTex = 'concrete_wall' | 'warehouse_floor' | 'container_red' | 'industrial_metal' | 'crate_wood'
  | 'shelf_metal' | 'concrete_pillar' | 'cardboard' | 'decals' | 'facade' | 'rock' | 'ground_out' | 'asphalt' | 'paving' | 'vehicle'
  | 'corrugated' | 'roof_corr' | 'garage_floor';
export const ENV_TEXTURES: EnvTex[] = ['concrete_wall', 'warehouse_floor', 'container_red', 'industrial_metal', 'crate_wood',
  'shelf_metal', 'concrete_pillar', 'cardboard', 'decals', 'facade', 'rock', 'ground_out', 'asphalt', 'paving', 'vehicle',
  'corrugated', 'roof_corr', 'garage_floor'];

// ---------------------------------------------------------------- seeded random + tileable noise
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** One tileable value-noise layer (N×N, period px × py lattice cells), smooth-step interpolated. */
function layer(N: number, px: number, py: number, seed: number): Float32Array {
  const r = rng(seed), g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const out = new Float32Array(N * N), sx = px / N, sy = py / N;
  const xi = new Int32Array(N), xf = new Float32Array(N);
  for (let x = 0; x < N; x++) { const f = x * sx, i = Math.floor(f), t = f - i; xi[x] = i % px; xf[x] = t * t * (3 - 2 * t); }
  for (let y = 0; y < N; y++) {
    const f = y * sy, j = Math.floor(f), t = f - j, ty = t * t * (3 - 2 * t), r0 = (j % py) * px, r1 = ((j + 1) % py) * px;
    for (let x = 0; x < N; x++) {
      const i0 = xi[x], i1 = (i0 + 1) % px, tx = xf[x];
      const a = g[r0 + i0], b = g[r0 + i1], c = g[r1 + i0], d = g[r1 + i1];
      const top = a + (b - a) * tx, bot = c + (d - c) * tx;
      out[y * N + x] = top + (bot - top) * ty;
    }
  }
  return out;
}
/** Fractal noise 0..1 (octaves double the frequency; stays tileable). px/py = base lattice cells. */
function fbm(N: number, px: number, py: number, oct: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const fx = Math.min(N, px << o), fy = Math.min(N, py << o);
    const l = layer(N, fx, fy, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += l[i] * amp;
    tot += amp; amp *= gain;
  }
  // stretch the (centre-heavy) sum back towards 0..1
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(1, (out[i] / tot - 0.5) * 1.7 + 0.5));
  return out;
}
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash2 = (x: number, y: number, s = 0) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// ---------------------------------------------------------------- paint buffer
class Buf {
  r: Float32Array; g: Float32Array; b: Float32Array; h: Float32Array;
  constructor(readonly N: number) { const n = N * N; this.r = new Float32Array(n); this.g = new Float32Array(n); this.b = new Float32Array(n); this.h = new Float32Array(n); }
  set(i: number, r: number, g: number, b: number) { this.r[i] = r; this.g[i] = g; this.b[i] = b; }
  /** Bake the height map into the colour as relief shading (light from the upper left). */
  relief(strength: number) {
    const { N, h } = this, k = (strength * N) / 512;
    for (let y = 0; y < N; y++) {
      const yu = ((y - 1 + N) % N) * N, yd = ((y + 1) % N) * N, yc = y * N;
      for (let x = 0; x < N; x++) {
        const xl = (x - 1 + N) % N, xr = (x + 1) % N;
        const dx = h[yc + xl] - h[yc + xr], dy = h[yu + x] - h[yd + x];
        const f = Math.max(0.45, Math.min(1.6, 1 + (dx * 0.7 + dy * 0.7) * k));
        const i = yc + x; this.r[i] *= f; this.g[i] *= f; this.b[i] *= f;
      }
    }
  }
  toCanvas(alpha?: Float32Array): HTMLCanvasElement {
    const { N } = this, c = document.createElement('canvas'); c.width = c.height = N;
    const ctx = c.getContext('2d')!, img = ctx.createImageData(N, N), d = img.data;
    for (let i = 0, j = 0; i < N * N; i++, j += 4) {
      d[j] = Math.max(0, Math.min(255, this.r[i] * 255)); d[j + 1] = Math.max(0, Math.min(255, this.g[i] * 255));
      d[j + 2] = Math.max(0, Math.min(255, this.b[i] * 255)); d[j + 3] = alpha ? Math.max(0, Math.min(255, alpha[i] * 255)) : 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }
}
/** Run a drawing function 9 times shifted by ±N so strokes crossing an edge continue on the other side. */
function wrapped(ctx: CanvasRenderingContext2D, N: number, f: () => void) {
  for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { ctx.save(); ctx.translate(ox, oy); f(); ctx.restore(); }
}
/** Random-walk crack: dark line with a light lip, sometimes branching. */
function crack(ctx: CanvasRenderingContext2D, N: number, r: () => number, x: number, y: number, len: number, ang: number, width: number, depth = 0) {
  const pts: [number, number][] = [[x, y]];
  const step = N * 0.012;
  for (let i = 0; i < len / step; i++) { ang += (r() - 0.5) * 0.9; x += Math.cos(ang) * step; y += Math.sin(ang) * step; pts.push([x, y]); }
  const line = (style: string, w: number, dx: number, dy: number) => {
    ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(px + dx, py + dy) : ctx.moveTo(px + dx, py + dy))); ctx.stroke();
  };
  wrapped(ctx, N, () => { line('rgba(255,255,255,0.18)', width, width * 0.7, width * 0.7); line('rgba(20,16,12,0.75)', width, 0, 0); });
  if (depth < 2) for (let i = 2; i < pts.length - 2; i++) if (r() < 0.08) crack(ctx, N, r, pts[i][0], pts[i][1], len * 0.4, ang + (r() < 0.5 ? 1 : -1) * (0.6 + r()), width * 0.7, depth + 1);
}
function scratches(ctx: CanvasRenderingContext2D, N: number, r: () => number, n: number, light: string, dark: string, maxLen = 0.12, dir?: number) {
  const w = Math.max(1, N / 700);
  wrapped(ctx, N, () => {
    const rr = rng(n * 77 + N); // same scratches in every wrapped copy
    for (let i = 0; i < n; i++) {
      const cx = rr() * N, cy = rr() * N, a = dir ?? rr() * Math.PI, L = (0.01 + rr() * maxLen) * N;
      ctx.strokeStyle = rr() < 0.75 ? light : dark; ctx.lineWidth = w * (0.6 + rr());
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a) * L * 0.5 + (rr() - 0.5) * L * 0.1, cy + Math.sin(a) * L * 0.5, cx + Math.cos(a) * L, cy + Math.sin(a) * L); ctx.stroke();
    }
  });
  void r;
}
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, inner: string, outer: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, inner); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
}

// ---------------------------------------------------------------- the textures
function concreteWall(N: number) {
  const B = new Buf(N), r = rng(11);
  const mott = fbm(N, 3, 3, 5, 100), grain = fbm(N, 24, 24, 3, 200), patch = fbm(N, 4, 4, 4, 300), pores = layer(N, Math.min(N, 160), Math.min(N, 160), 400);
  const streakU = layer(N, 22, 1, 500), streakV = fbm(N, 3, 2, 3, 600), damp = fbm(N, 6, 6, 3, 650);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    let c = 0.6 + (mott[i] - 0.5) * 0.24 + (grain[i] - 0.5) * 0.12;
    let h = (grain[i] - 0.5) * 0.5;
    let rC = 1.0, gC = 0.975, bC = 0.93;
    // formwork panel seams (every 2 m) + tie holes
    const sv = Math.min(Math.abs(v - 0.5), v, 1 - v) * N;
    if (sv < N * 0.003) { c *= 0.78; h -= 0.8; }
    for (const tu of [0.25, 0.75]) for (const tv of [0.25, 0.75]) {
      const d = Math.hypot(u - tu, v - tv) * N;
      if (d < N * 0.011) { c *= 0.42; h -= 1.5; } else if (d < N * 0.019) { c *= 1.06; h += 0.3; }
    }
    if (pores[i] > 0.93) { c *= 0.72; h -= 0.6; }
    // moisture streaks running down + damp mottling
    const s = sstep(0.62, 0.92, streakU[i]) * (0.35 + 0.65 * streakV[i]);
    c *= 1 - 0.3 * s; rC -= 0.04 * s; bC -= 0.02 * s;
    const dm = sstep(0.66, 0.85, damp[i]); c *= 1 - 0.12 * dm; gC += 0.015 * dm;
    // damaged plaster: exposed rough underlayer with a lifted lip
    const p = patch[i];
    if (p > 0.79) { c = (0.42 + grain[i] * 0.2) * (0.92 + mott[i] * 0.15); rC = 1.03; gC = 0.97; bC = 0.9; h = -1.2 + grain[i]; }
    else if (p > 0.77) { c *= 1.1; h += 0.8; }
    B.set(i, c * rC, c * gC, c * bC); B.h[i] = h;
  }
  B.relief(1.6);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  for (let i = 0; i < 7; i++) crack(ctx, N, r, r() * N, r() * N, N * (0.12 + r() * 0.25), r() * Math.PI * 2, Math.max(1, N / 420));
  scratches(ctx, N, r, Math.round(30 * N / 512), 'rgba(255,255,255,0.10)', 'rgba(0,0,0,0.18)', 0.05);
  return cv;
}

function warehouseFloor(N: number) {
  const B = new Buf(N), r = rng(21);
  const big = fbm(N, 2, 2, 4, 110), mid = fbm(N, 14, 14, 3, 120), fine = layer(N, Math.min(N, 200), Math.min(N, 200), 130);
  const wear = fbm(N, 3, 3, 4, 140), dirt = fbm(N, 5, 5, 4, 150), trowel = fbm(N, 6, 2, 3, 160);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let c = 0.52 + (big[i] - 0.5) * 0.16 + (mid[i] - 0.5) * 0.08 + (fine[i] - 0.5) * 0.06 + (trowel[i] - 0.5) * 0.04;
    let h = (fine[i] - 0.5) * 0.25;
    let rC = 1, gC = 0.99, bC = 0.955;
    const d = sstep(0.55, 0.82, dirt[i]); c *= 1 - 0.24 * d; rC += 0.03 * d; bC -= 0.04 * d;
    const p = sstep(0.62, 0.86, wear[i]); c += 0.07 * p;
    if (fine[i] > 0.94) { c *= 0.8; h -= 0.4; } else if (fine[i] < 0.05) c *= 1.12; // aggregate specks
    // saw-cut slab joints on the tile edges (4 m slabs)
    const ej = Math.min(x, N - 1 - x, y, N - 1 - y);
    if (ej < N * 0.0035) { c *= 0.5; h -= 1.2; } else if (ej < N * 0.006) c *= 1.06;
    B.set(i, c * rC, c * gC, c * bC); B.h[i] = h;
  }
  B.relief(1.0);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  const k = N / 512;
  // tyre marks
  wrapped(ctx, N, () => {
    const rr = rng(5);
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = 'rgba(18,16,14,0.08)'; ctx.lineWidth = N * 0.022;
      const x0 = rr() * N, y0 = rr() * N, R = N * (0.3 + rr() * 0.5), a0 = rr() * 6.28;
      ctx.beginPath(); ctx.arc(x0, y0, R, a0, a0 + 0.6 + rr() * 0.6); ctx.stroke();
    }
    // oil / grime stains
    for (let i = 0; i < 4; i++) blob(ctx, rr() * N, rr() * N, N * (0.03 + rr() * 0.07), 'rgba(14,12,10,0.32)', 'rgba(14,12,10,0)');
    // faded paint flecks
    for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(214,170,40,${0.15 + rr() * 0.2})`; ctx.fillRect(rr() * N, rr() * N, (1 + rr() * 3) * k, (1 + rr() * 2) * k); }
  });
  scratches(ctx, N, r, Math.round(150 * k), 'rgba(235,232,225,0.20)', 'rgba(20,18,16,0.22)', 0.09);
  for (let i = 0; i < 4; i++) crack(ctx, N, r, r() * N, r() * N, N * (0.15 + r() * 0.3), r() * Math.PI * 2, Math.max(1, N / 380));
  return cv;
}

/** Red corrugated container steel. u = along the wall (2.4 m per tile, 8 ribs), v = height (2.6 m per tile). */
function containerRed(N: number) {
  const B = new Buf(N), r = rng(31);
  const tone = fbm(N, 4, 4, 4, 210), grain = layer(N, Math.min(N, 128), Math.min(N, 128), 220), rustU = layer(N, 16, 1, 230);
  const rustV = fbm(N, 3, 6, 3, 240), peel = fbm(N, 10, 10, 3, 250), bottom = fbm(N, 12, 4, 3, 260), spots = fbm(N, 24, 24, 2, 270);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    // trapezoid corrugation profile
    const t = (u * 8) % 1;
    const rib = t < 0.12 ? t / 0.12 : t < 0.5 ? 1 : t < 0.62 ? 1 - (t - 0.5) / 0.12 : 0;
    let h = rib * 2.2 + (grain[i] - 0.5) * 0.15;
    const sun = 1 + 0.12 * (1 - v);
    let R = 0.58 * (0.82 + tone[i] * 0.32) * sun, G = 0.14 * (0.8 + tone[i] * 0.3) * sun, Bc = 0.11 * (0.85 + tone[i] * 0.25) * sun;
    // rust: streaks running down from the top, rusty band at the bottom, spots
    const st = sstep(0.6, 0.9, rustU[i]) * Math.pow(1 - v, 0.6) * (0.4 + 0.6 * rustV[i]);
    const bt = sstep(0.8, 1.0, v + (bottom[i] - 0.5) * 0.3);
    const sp = sstep(0.74, 0.86, spots[i]) * 0.8;
    const rust = Math.min(1, st * 0.9 + bt + sp);
    if (rust > 0) {
      const rr = 0.42 + grain[i] * 0.12, rg = 0.21 + grain[i] * 0.06, rb = 0.1;
      R += (rr - R) * rust; G += (rg - G) * rust; Bc += (rb - Bc) * rust; h += rust * (grain[i] - 0.5) * 0.6;
    }
    // peeling paint: dull primer / bare metal patches with a pale chipped edge
    const p = peel[i];
    if (p > 0.83) { const m = 0.34 + grain[i] * 0.1; R = m * 1.05; G = m; Bc = m * 0.95; h -= 0.35; }
    else if (p > 0.815) { R *= 1.35; G *= 1.6; Bc *= 1.6; h += 0.2; }
    B.set(i, R, G, Bc); B.h[i] = h;
  }
  B.relief(2.6);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  scratches(ctx, N, r, Math.round(70 * N / 512), 'rgba(200,190,180,0.35)', 'rgba(30,10,8,0.35)', 0.1, 0.12);
  scratches(ctx, N, r, Math.round(30 * N / 512), 'rgba(200,190,180,0.25)', 'rgba(30,10,8,0.3)', 0.06);
  return cv;
}

/** Dark industrial metal panels (1 m panels, 2 m per tile), bolts, brushed grain, weathering. Neutral so tints work. */
function industrialMetal(N: number) {
  const B = new Buf(N), r = rng(41);
  const brushed = fbm(N, 3, 48, 3, 310), tone = fbm(N, 4, 4, 3, 320), grime = fbm(N, 6, 6, 3, 330), rust = fbm(N, 14, 14, 3, 340), fine = layer(N, Math.min(N, 150), Math.min(N, 150), 350);
  const P = 2; // panels per tile
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    const pu = (u * P) % 1, pv = (v * P) % 1, pid = Math.floor(u * P) + Math.floor(v * P) * P;
    let c = 0.47 * (0.9 + hash2(pid, 7) * 0.18) + (brushed[i] - 0.5) * 0.07 + (tone[i] - 0.5) * 0.06 + (fine[i] - 0.5) * 0.04;
    let h = 1 + (fine[i] - 0.5) * 0.1;
    let R = 1, G = 1.02, Bc = 1.05;
    const e = Math.min(pu, 1 - pu, pv, 1 - pv) * N / P; // px from the panel edge
    if (e < N * 0.004) { c *= 0.45; h = 0; } else if (e < N * 0.012) { h = 0.4 + (e / (N * 0.012)) * 0.6; c *= 1.04; }
    // bolts along the seams
    const bs = 1 / 16, bx = (pu % bs) / bs, by = (pv % bs) / bs, off = 0.028;
    for (const [du, dv] of [[pu - off, (by - 0.5) * bs], [1 - pu - off, (by - 0.5) * bs], [(bx - 0.5) * bs, pv - off], [(bx - 0.5) * bs, 1 - pv - off]]) {
      const d = Math.hypot(du, dv) * N / P;
      if (d < N * 0.0075) { h += 1.4 * Math.sqrt(1 - (d / (N * 0.0075)) ** 2); c *= 1.08; }
    }
    // grime collects at the lower part of each panel, rust spots near seams
    const gr = sstep(0.4, 1, pv) * 0.18 + sstep(0.6, 0.85, grime[i]) * 0.16; c *= 1 - gr;
    const rs = sstep(0.9, 0.97, rust[i] + (e < N * 0.03 ? 0.04 : 0));
    if (rs > 0) { R += (1.5 - R) * rs; G += (0.95 - G) * rs; Bc += (0.6 - Bc) * rs; c *= 1 - 0.15 * rs; }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.8);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  // rust drips below some bolts
  wrapped(ctx, N, () => {
    const rr = rng(9);
    for (let i = 0; i < 14; i++) {
      const x = rr() * N, y = rr() * N, L = N * (0.03 + rr() * 0.08);
      const g = ctx.createLinearGradient(x, y, x, y + L); g.addColorStop(0, 'rgba(110,55,20,0.45)'); g.addColorStop(1, 'rgba(110,55,20,0)');
      ctx.fillStyle = g; ctx.fillRect(x - N * 0.002, y, N * 0.004 + rr() * N * 0.004, L);
    }
  });
  scratches(ctx, N, r, Math.round(80 * N / 512), 'rgba(220,225,230,0.22)', 'rgba(0,0,0,0.25)', 0.08);
  return cv;
}

/** Wooden crate face (fits one face 0..1): border boards, planks, diagonal brace, nails, chipped corners. */
function crateWood(N: number) {
  const B = new Buf(N), r = rng(51);
  const grainH = fbm(N, 2, 30, 4, 410), grainV = fbm(N, 30, 2, 4, 420), fine = layer(N, Math.min(N, 180), Math.min(N, 180), 430), dirt = fbm(N, 5, 5, 3, 440), chip = fbm(N, 16, 16, 3, 450);
  const bw = 0.11, planks = 4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    let board = 0, along = u, across = v, vertical = false;
    if (u < bw || u > 1 - bw) { vertical = true; board = u < bw ? 100 : 101; along = v; across = (u < bw ? u : u - (1 - bw)) / bw; }
    else if (v < bw || v > 1 - bw) { board = v < bw ? 102 : 103; across = (v < bw ? v : v - (1 - bw)) / bw; }
    else {
      // diagonal brace from bottom-left to top-right
      const dd = Math.abs((u - bw) - (1 - bw - v)) / Math.SQRT2;
      if (dd < 0.055) { board = 104; across = dd / 0.055; along = (u + (1 - v)) / 2; }
      else { const pv = (v - bw) / (1 - 2 * bw) * planks; board = Math.floor(pv); across = pv % 1; }
    }
    const g = vertical ? grainV[i] : grainH[i];
    const ring = 0.5 + 0.5 * Math.sin((g * 9 + board * 1.7 + (vertical ? u : v) * 3) * Math.PI * 2);
    const bt = 0.86 + hash2(board, 3) * 0.28;
    let c = bt * (0.82 + ring * 0.18) * (0.92 + (fine[i] - 0.5) * 0.12);
    let h = 1 + ring * 0.08;
    // board edges
    const ed = Math.min(across, 1 - across);
    if (board < 100 || board === 104) { if (ed < 0.035) { c *= 0.35; h = 0; } else if (ed < 0.07) c *= 0.85; }
    else if (ed < 0.06) { c *= 0.55; h = 0.2; }
    if (board === 104) h += 0.25;
    if (board >= 100 && board < 104) h += 0.35; // frame boards stand proud
    // nails at the board ends
    void along;
    const nails: [number, number][] = [[bw / 2, bw / 2], [1 - bw / 2, bw / 2], [bw / 2, 1 - bw / 2], [1 - bw / 2, 1 - bw / 2], [bw / 2, 0.5], [1 - bw / 2, 0.5]];
    for (let p = 0; p < planks; p++) { const pv = bw + (p + 0.5) * (1 - 2 * bw) / planks; nails.push([bw / 2, pv], [1 - bw / 2, pv]); }
    for (const [nx, ny] of nails) { const d = Math.hypot(u - nx, v - ny) * N; if (d < N * 0.009) { c = 0.22 + (1 - d / (N * 0.009)) * 0.3; h += 0.5; } }
    // dirt + chipped corners/edges
    c *= 1 - sstep(0.55, 0.85, dirt[i]) * 0.25;
    const edge = Math.min(u, 1 - u, v, 1 - v), corner = Math.min(Math.hypot(u, v), Math.hypot(1 - u, v), Math.hypot(u, 1 - v), Math.hypot(1 - u, 1 - v));
    if (edge < 0.04 && chip[i] > 0.6) { c *= 1.25; h -= 0.6; }
    if (corner < 0.09 + chip[i] * 0.05) { c *= corner < 0.06 ? 1.3 : 0.6; h -= 0.5; }
    B.set(i, c * 0.62, c * 0.43, c * 0.25); B.h[i] = h;
  }
  B.relief(2.0);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  scratches(ctx, N, r, Math.round(25 * N / 512), 'rgba(230,200,160,0.3)', 'rgba(30,18,8,0.35)', 0.06);
  return cv;
}

/** Painted steel for shelving (light neutral paint so the vertex colour picks the paint colour). World tiling 1 m. */
function shelfMetal(N: number) {
  const B = new Buf(N), r = rng(61);
  const peelN = fbm(N, 12, 12, 3, 510), grime = fbm(N, 4, 4, 3, 520), fine = layer(N, Math.min(N, 140), Math.min(N, 140), 530), orange = fbm(N, 40, 40, 2, 540);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let c = 0.72 + (orange[i] - 0.5) * 0.05 + (fine[i] - 0.5) * 0.03;
    let h = (orange[i] - 0.5) * 0.2, R = 1, G = 1, Bc = 1;
    c *= 1 - sstep(0.55, 0.9, grime[i]) * 0.22;
    const p = peelN[i];
    if (p > 0.84) { c = 0.36 + fine[i] * 0.08; R = 1.0; G = 0.98; Bc = 0.96; h = -0.6; if (p > 0.89) { R = 1.35; G = 0.95; Bc = 0.68; } } // bare steel, rust in the middle
    else if (p > 0.83) { c *= 1.1; h = 0.3; }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.4);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  scratches(ctx, N, r, Math.round(110 * N / 512), 'rgba(255,255,255,0.3)', 'rgba(25,25,25,0.4)', 0.07);
  return cv;
}

/** Reinforced concrete pillar: u fits one face (chipped corners at u≈0/1), v = 2 m per tile. Board-formwork marks. */
function concretePillar(N: number) {
  const B = new Buf(N), r = rng(71);
  const mott = fbm(N, 3, 3, 4, 610), grain = fbm(N, 20, 20, 3, 620), chip = fbm(N, 6, 14, 3, 630), pits = layer(N, Math.min(N, 120), Math.min(N, 120), 640), streak = layer(N, 1, 4, 650);
  const boards = 6;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    const bi = Math.floor(u * boards), bu = (u * boards) % 1;
    let c = 0.64 * (0.94 + hash2(bi, 5) * 0.1) + (mott[i] - 0.5) * 0.14 + (grain[i] - 0.5) * 0.08;
    let h = (grain[i] - 0.5) * 0.4, R = 1, G = 0.985, Bc = 0.95;
    if (Math.min(bu, 1 - bu) * N / boards < N * 0.0025) { c *= 0.8; h -= 0.5; }
    if (pits[i] > 0.92) { c *= 0.62; h -= 0.8; }
    // rust streaks from the rebar
    for (const su of [0.27, 0.71]) {
      const d = Math.abs(u - su) * N;
      if (d < N * 0.012) { const k = (1 - d / (N * 0.012)) * (0.3 + 0.5 * streak[i]); R += 0.35 * k; G += 0.05 * k; Bc -= 0.25 * k; c *= 1 - 0.18 * k; }
    }
    // chipped corners: rough exposed aggregate along both vertical edges
    const e = Math.min(u, 1 - u);
    const lim = 0.035 + chip[i] * 0.06;
    if (e < lim) { const a = 0.42 + grain[i] * 0.25; c = a; R = 1.04; G = 0.98; Bc = 0.9; h = -1.2 + grain[i] * 0.8; }
    else if (e < lim + 0.006) { c *= 1.14; h += 0.6; }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.6);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  for (let i = 0; i < 3; i++) crack(ctx, N, r, (0.2 + r() * 0.6) * N, r() * N, N * 0.15, Math.PI / 2 + (r() - 0.5), Math.max(1, N / 450));
  return cv;
}

/** Cardboard box face: fibre, tape strip, crushed edges, printed arrows + a label. Fits one face 0..1. */
function cardboard(N: number) {
  const B = new Buf(N), r = rng(81);
  const fib = fbm(N, 6, 40, 3, 710), dirt = fbm(N, 4, 4, 3, 720), fine = layer(N, Math.min(N, 160), Math.min(N, 160), 730);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    let c = 0.92 + (fib[i] - 0.5) * 0.1 + (fine[i] - 0.5) * 0.05;
    let R = 0.5, G = 0.41, Bc = 0.31, h = (fib[i] - 0.5) * 0.2;
    if (Math.abs(v - 0.5) < 0.07) { R = 0.74; G = 0.66; Bc = 0.52; h += 0.3; if (Math.abs(Math.abs(v - 0.5) - 0.07) < 0.006) c *= 0.8; }
    const e = Math.min(u, 1 - u, v, 1 - v);
    if (e < 0.05) { c *= 0.78 + e * 4; h -= 0.3; }
    c *= 1 - sstep(0.6, 0.9, dirt[i]) * 0.25;
    B.set(i, R * c, G * c, Bc * c); B.h[i] = h;
  }
  B.relief(1.0);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  const k = N / 256;
  ctx.fillStyle = 'rgba(60,38,20,0.55)';
  for (const ax of [0.14, 0.24]) { // "this way up" arrows
    const x = ax * N, y = 0.16 * N;
    ctx.beginPath(); ctx.moveTo(x, y - 12 * k); ctx.lineTo(x + 8 * k, y); ctx.lineTo(x + 3 * k, y); ctx.lineTo(x + 3 * k, y + 12 * k);
    ctx.lineTo(x - 3 * k, y + 12 * k); ctx.lineTo(x - 3 * k, y); ctx.lineTo(x - 8 * k, y); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = 'rgba(232,226,210,0.85)'; ctx.fillRect(0.6 * N, 0.68 * N, 0.28 * N, 0.18 * N);
  ctx.fillStyle = 'rgba(30,30,30,0.8)';
  for (let i = 0; i < 18; i++) { const w = (r() < 0.5 ? 1 : 2) * k; ctx.fillRect(0.62 * N + i * 3.4 * k, 0.76 * N, w, 0.07 * N); }
  ctx.fillRect(0.62 * N, 0.7 * N, 0.16 * N, 2 * k);
  scratches(ctx, N, r, Math.round(12 * k), 'rgba(240,220,190,0.25)', 'rgba(40,25,10,0.3)', 0.05);
  return cv;
}

// ---------------------------------------------------------------- decal atlas (RGBA, 4×4 tiles)
export const DECAL = {
  HAZARD: 0, LINE: 1, SHADOW: 2, GLOW: 3,
  DIRT: 4, GRIME: 5, CRACK: 6, DAMAGE: 7,
  OIL: 8, STAIN: 9, NO_ENTRY: 10, STORAGE: 11,
  DANGER: 12, ARROW: 13, GRATE: 14, STREAKS: 15,
} as const;
export function decalRect(t: number): [number, number, number, number] {
  const cx = t % 4, cy = Math.floor(t / 4), pad = 0.004;
  return [cx / 4 + pad, 1 - (cy + 1) / 4 + pad, (cx + 1) / 4 - pad, 1 - cy / 4 - pad]; // u0, v0, u1, v1 (v up)
}
function decals(N: number) {
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const ctx = cv.getContext('2d')!, T = N / 4, r = rng(91);
  // cartoon look: the dirty decals (dirt, grime, oil, stain, streaks) are drawn much fainter
  const FAINT = new Set<number>([4, 5, 8, 9, 15]);
  const at = (t: number, f: (c: CanvasRenderingContext2D) => void) => { ctx.save(); ctx.translate((t % 4) * T, Math.floor(t / 4) * T); ctx.beginPath(); ctx.rect(0, 0, T, T); ctx.clip(); if (FAINT.has(t)) ctx.globalAlpha = 0.35; f(ctx); ctx.restore(); };
  const text = (c: CanvasRenderingContext2D, s: string, color: string, size: number, y = T / 2) => {
    c.fillStyle = color; c.font = `900 ${size}px Impact, "Arial Black", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(s, T / 2, y, T * 0.94);
  };
  at(DECAL.HAZARD, (c) => { c.fillStyle = '#e0b21c'; c.fillRect(0, 0, T, T); c.fillStyle = '#1b1a17'; for (let i = -4; i < 8; i++) { c.beginPath(); c.moveTo(i * T / 4, 0); c.lineTo(i * T / 4 + T / 8, 0); c.lineTo(i * T / 4 + T / 8 + T, T); c.lineTo(i * T / 4 + T, T); c.fill(); } });
  at(DECAL.LINE, (c) => { c.fillStyle = '#d9ab22'; c.fillRect(0, T * 0.15, T, T * 0.7); });
  at(DECAL.SHADOW, (c) => {
    // soft rectangle: opaque core, smooth falloff to the tile edge
    const img = c.createImageData(T, T);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const dx = Math.min(x, T - 1 - x) / (T * 0.5), dy = Math.min(y, T - 1 - y) / (T * 0.5);
      const a = sstep(0, 0.55, dx) * sstep(0, 0.55, dy); const j = (y * T + x) * 4; img.data[j + 3] = a * 255;
    }
    c.putImageData(img, (DECAL.SHADOW % 4) * T, Math.floor(DECAL.SHADOW / 4) * T);
  });
  at(DECAL.GLOW, (c) => blob(c, T / 2, T / 2, T / 2, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)'));
  at(DECAL.DIRT, (c) => { for (let i = 0; i < 40; i++) blob(c, T * (0.25 + r() * 0.5), T * (0.25 + r() * 0.5), T * (0.06 + r() * 0.16), 'rgba(35,28,20,0.22)', 'rgba(35,28,20,0)'); });
  at(DECAL.GRIME, (c) => { const g = c.createLinearGradient(0, 0, 0, T); g.addColorStop(0, 'rgba(30,26,20,0)'); g.addColorStop(0.55, 'rgba(30,26,20,0.35)'); g.addColorStop(1, 'rgba(22,18,14,0.8)'); c.fillStyle = g; c.fillRect(0, 0, T, T); });
  at(DECAL.CRACK, (c) => { const rr = rng(3); c.strokeStyle = 'rgba(15,12,10,0.85)'; c.lineCap = 'round'; const walk = (x: number, y: number, a: number, w: number, d: number) => { c.lineWidth = w; c.beginPath(); c.moveTo(x, y); for (let i = 0; i < 14; i++) { a += (rr() - 0.5) * 0.9; x += Math.cos(a) * T * 0.04; y += Math.sin(a) * T * 0.04; c.lineTo(x, y); if (d < 2 && rr() < 0.15) { c.stroke(); walk(x, y, a + (rr() - 0.5) * 2, w * 0.6, d + 1); c.lineWidth = w; c.beginPath(); c.moveTo(x, y); } } c.stroke(); }; for (let k = 0; k < 3; k++) walk(T / 2, T / 2, k * 2.1, Math.max(1.5, T / 60), 0); });
  at(DECAL.DAMAGE, (c) => {
    // broken plaster showing old brick and a bit of rebar, ragged edge
    const pts: [number, number][] = []; for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, rad = T * (0.32 + r() * 0.14); pts.push([T / 2 + Math.cos(a) * rad, T / 2 + Math.sin(a) * rad * 0.8]); }
    c.save(); c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = '#5a4a3e'; c.fill(); c.clip();
    const bh = T / 12, bwid = T / 5;
    for (let row = 0; row < 14; row++) for (let col = -1; col < 7; col++) { const x = col * bwid + (row % 2 ? bwid / 2 : 0), y = row * bh; const s = 0.6 + r() * 0.35; c.fillStyle = `rgb(${Math.round(150 * s)},${Math.round(78 * s)},${Math.round(56 * s)})`; c.fillRect(x + 1.5, y + 1.5, bwid - 3, bh - 3); }
    c.strokeStyle = '#3b2a22'; c.lineWidth = T / 45; c.beginPath(); c.moveTo(T * 0.2, T * 0.62); c.lineTo(T * 0.8, T * 0.58); c.stroke();
    c.restore(); c.strokeStyle = 'rgba(235,228,215,0.8)'; c.lineWidth = T / 50; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.stroke();
    c.strokeStyle = 'rgba(20,15,10,0.6)'; c.lineWidth = T / 90; c.stroke();
  });
  at(DECAL.OIL, (c) => { for (let i = 0; i < 6; i++) blob(c, T * (0.35 + r() * 0.3), T * (0.35 + r() * 0.3), T * (0.12 + r() * 0.2), 'rgba(8,8,10,0.55)', 'rgba(8,8,10,0)'); });
  at(DECAL.STAIN, (c) => { for (let i = 0; i < 9; i++) blob(c, T * (0.3 + r() * 0.4), T * (0.3 + r() * 0.4), T * (0.06 + r() * 0.16), 'rgba(70,18,12,0.5)', 'rgba(70,18,12,0)'); for (let i = 0; i < 30; i++) { c.fillStyle = 'rgba(60,15,10,0.5)'; c.beginPath(); c.arc(T * (0.15 + r() * 0.7), T * (0.15 + r() * 0.7), T * (0.004 + r() * 0.012), 0, 7); c.fill(); } });
  at(DECAL.NO_ENTRY, (c) => { c.fillStyle = 'rgba(160,24,20,0.92)'; c.fillRect(T * 0.03, T * 0.3, T * 0.94, T * 0.4); text(c, 'NO ENTRY', '#f1ece2', T * 0.25); });
  at(DECAL.STORAGE, (c) => text(c, 'STORAGE B2', 'rgba(235,228,212,0.95)', T * 0.2));
  at(DECAL.DANGER, (c) => { c.fillStyle = '#e0b21c'; c.fillRect(T * 0.03, T * 0.28, T * 0.94, T * 0.44); c.strokeStyle = '#1b1a17'; c.lineWidth = T * 0.03; c.strokeRect(T * 0.06, T * 0.31, T * 0.88, T * 0.38); text(c, 'DANGER', '#1b1a17', T * 0.24); });
  at(DECAL.ARROW, (c) => { c.fillStyle = 'rgba(236,232,220,0.95)'; c.beginPath(); c.moveTo(T / 2, T * 0.06); c.lineTo(T * 0.86, T * 0.46); c.lineTo(T * 0.62, T * 0.46); c.lineTo(T * 0.62, T * 0.94); c.lineTo(T * 0.38, T * 0.94); c.lineTo(T * 0.38, T * 0.46); c.lineTo(T * 0.14, T * 0.46); c.closePath(); c.fill(); });
  at(DECAL.GRATE, (c) => { c.fillStyle = '#2a2b2c'; c.fillRect(T * 0.1, T * 0.1, T * 0.8, T * 0.8); c.fillStyle = '#111'; for (let i = 0; i < 9; i++) c.fillRect(T * (0.15 + i * 0.08), T * 0.15, T * 0.04, T * 0.7); c.strokeStyle = '#555'; c.lineWidth = T * 0.02; c.strokeRect(T * 0.1, T * 0.1, T * 0.8, T * 0.8); });
  at(DECAL.STREAKS, (c) => { for (let i = 0; i < 26; i++) { const x = r() * T, w = T * (0.008 + r() * 0.03), L = T * (0.3 + r() * 0.7); const g = c.createLinearGradient(0, 0, 0, L); g.addColorStop(0, 'rgba(30,26,18,0.45)'); g.addColorStop(1, 'rgba(30,26,18,0)'); c.fillStyle = g; c.fillRect(x, 0, w, L); } });
  // wear: knock random holes into the alpha of the paint-like tiles so markings look faded
  const img = ctx.getImageData(0, 0, N, N), d = img.data, wear = fbm(N, 16, 16, 3, 990), fine = layer(N, Math.min(N, 200), Math.min(N, 200), 991);
  const worn = new Set<number>([DECAL.HAZARD, DECAL.LINE, DECAL.NO_ENTRY, DECAL.STORAGE, DECAL.DANGER, DECAL.ARROW]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = Math.floor(x / T) + Math.floor(y / T) * 4; if (!worn.has(t)) continue;
    const i = y * N + x, f = sstep(0.35, 0.75, wear[i]) * 0.85 + (fine[i] > 0.8 ? 0.3 : 0);
    d[i * 4 + 3] *= Math.max(0, 1 - f) * 0.9;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}


// ---------------------------------------------------------------- surroundings (outside the playable area)
/** Abandoned apartment facade: one tile = 12 m × 12 m = 4 bays × 4 floors of 3 m. Windows are dark glass,
 *  broken (black), boarded up or burnt (soot plume above). Concrete panels with floor seams and drip stains. */
function facade(N: number) {
  const B = new Buf(N);
  const mott = fbm(N, 4, 4, 5, 1100), grain = fbm(N, 32, 32, 3, 1110), drip = fbm(N, 40, 3, 3, 1120), damp = fbm(N, 5, 5, 3, 1130);
  const C = 4, cw = N / C; // cell size in px (3 m)
  const state = (bx: number, fy: number) => { const h = hash2(bx, fy, 1140); return h < 0.46 ? 0 : h < 0.72 ? 1 : h < 0.86 ? 2 : 3; }; // glass, broken, boarded, burnt
  // window rect inside a cell (fractions): 1.5 m wide, 1.5 m tall, sill at 0.9 m
  const wx0 = 0.25, wx1 = 0.75, wy0 = 0.3, wy1 = 0.8;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, vTop = y / N; // canvas y=0 is the TOP of the tile
    const fy = Math.floor((1 - vTop) * C), bx = Math.floor(u * C);
    const cu = (u * C) % 1, cv = ((1 - vTop) * C) % 1; // within the cell, cv 0 = floor level
    let c = 0.56 + (mott[i] - 0.5) * 0.2 + (grain[i] - 0.5) * 0.1;
    let R = 1.0, G = 0.97, Bc = 0.92, h = (grain[i] - 0.5) * 0.3;
    // horizontal floor band (slab edge) + vertical panel joints
    if (cv < 0.07) { c *= 0.9; h = 0.6; }
    if (Math.abs(cu - 0.5) > 0.495 || cv > 0.985) { c *= 0.7; h = -0.4; }
    // dirt runs down from the window corners and the slab edges
    const st = state(bx, fy);
    const under = cu > wx0 - 0.02 && cu < wx1 + 0.02 && cv < wy0;
    c *= 1 - (under ? sstep(0.45, 0.85, drip[i]) * 0.25 * (1 - cv / wy0) : 0) - sstep(0.62, 0.9, damp[i]) * 0.14;
    const inW = cu > wx0 && cu < wx1 && cv > wy0 && cv < wy1;
    if (inW) {
      const wu = (cu - wx0) / (wx1 - wx0), wv = (cv - wy0) / (wy1 - wy0);
      h = -1;
      if (st === 0) { // dark glass with a faint sky reflection and a frame cross
        const frame = Math.abs(wu - 0.5) < 0.03 || wv > 0.62 && wv < 0.67;
        c = frame ? 0.3 : 0.16 + wv * 0.12 + (hash2(bx, fy, 7) - 0.5) * 0.06; R = 0.82; G = 0.9; Bc = 1.08;
      } else if (st === 2) { // boards
        const plank = Math.floor(wv * 5), seam = (wv * 5) % 1 < 0.08;
        c = seam ? 0.18 : 0.42 + (hash2(plank, bx * 13 + fy, 3) - 0.5) * 0.12 + (grain[i] - 0.5) * 0.1; R = 1.12; G = 0.9; Bc = 0.62;
      } else { c = 0.05 + (grain[i] - 0.5) * 0.03; R = G = Bc = 1; } // broken / burnt: black void
      // a little glass left in a broken frame
      if (st === 1 && wv > 0.7 && wu < 0.35 && wu + (wv - 0.7) * 1.4 < 0.3) { c = 0.24; Bc = 1.1; }
    } else if (cu > wx0 - 0.03 && cu < wx1 + 0.03 && cv > wy0 - 0.04 && cv < wy1 + 0.02) { c *= 0.72; h = 0.8; } // reveal / sill
    // burnt windows: soot plume above
    if (st === 3 && !inW) {
      const du = Math.abs(cu - 0.5), above = cv - wy1;
      if (above > -0.02 && above < 0.5) c *= 1 - Math.max(0, 0.75 - du * 2.2 - above * 1.2) * (0.7 + (mott[i] - 0.5) * 0.4);
    }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.2);
  return B.toCanvas();
}

/** Layered rock (cliff, boulders, rubble): one tile = 16 m. Horizontal strata, vertical joints, lichen patches. */
function rockTex(N: number) {
  const B = new Buf(N);
  const strata = fbm(N, 2, 18, 4, 1200, 0.55), big = fbm(N, 3, 3, 5, 1210), fine = fbm(N, 28, 28, 3, 1220), joint = layer(N, 9, 2, 1230), lichen = fbm(N, 7, 7, 4, 1240);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let c = 0.5 + (strata[i] - 0.5) * 0.28 + (big[i] - 0.5) * 0.18 + (fine[i] - 0.5) * 0.14;
    let h = strata[i] * 0.8 + fine[i] * 0.5 + big[i] * 0.6;
    const j = Math.abs(joint[i] - 0.5);
    if (j < 0.008) { c *= 0.72; h -= 0.5; }
    let R = 1.04, G = 0.98, Bc = 0.9;
    const l = sstep(0.62, 0.8, lichen[i]);
    R += (0.94 - R) * l * 0.6; G += (0.98 - G) * l * 0.6; Bc += (0.84 - Bc) * l * 0.6;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(2.4);
  return B.toCanvas();
}

// ---------------------------------------------------------------- CARTOON STYLE (Dec 2026, Dainis: bright, clean,
// kid-friendly — like the cartoon depot). Painted directly, big simple shapes, no noise; NOT run through paintify.
const TOON = new Set<string>(['ground_out', 'asphalt', 'paving', 'facade', 'rock', 'concrete_wall', 'warehouse_floor', 'container_red', 'industrial_metal', 'crate_wood', 'shelf_metal', 'cardboard', 'corrugated', 'roof_corr', 'garage_floor', 'vehicle']);
const cs = (r: number, g: number, b: number, a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
/** Seamless soft blotch (drawn 9× so it wraps). */
function tblot(g: CanvasRenderingContext2D, N: number, x: number, y: number, rad: number, col: string) {
  for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
    const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
    gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = gr; g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
  }
}
/** Seamless irregular blob shape (filled + outlined). */
function tshape(g: CanvasRenderingContext2D, N: number, r: () => number, cx: number, cy: number, w: number, h: number, fill: string, edge?: string, lw = 2) {
  const k = 9, rad = Array.from({ length: k }, () => 0.75 + r() * 0.4);
  for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) {
    g.beginPath();
    for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI * 2, rr = rad[i % k]; const x = cx + dx + Math.cos(a) * w * rr, y = cy + dy + Math.sin(a) * h * rr; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.closePath(); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = lw; g.stroke(); }
  }
}
/** Simple cartoon crack: a few straight segments, dark line with a light lip. */
function tcrack(g: CanvasRenderingContext2D, N: number, r: () => number, x: number, y: number, len: number, lw: number) {
  const pts: [number, number][] = [[x, y]]; let a = r() * Math.PI * 2;
  for (let i = 0; i < 4; i++) { a += (r() - 0.5) * 1.1; const l = len / 4 * (0.7 + r() * 0.6); x += Math.cos(a) * l; y += Math.sin(a) * l; pts.push([x, y]); }
  for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) for (const [col, w, o] of [['rgba(255,255,255,0.28)', lw * 1.8, 1], ['rgba(40,44,54,0.75)', lw, 0]] as [string, number, number][]) {
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
    pts.forEach(([px, py], i) => (i ? g.lineTo(px + dx + o, py + dy + o) : g.moveTo(px + dx + o, py + dy + o))); g.stroke();
  }
}
/** Cartoon grass: fresh green with lighter / darker soft patches, little sandy bare spots and grass strokes. 16 m. */
function groundToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2300), k = N / 512;
  g.fillStyle = cs(138, 196, 92); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 22; i++) tblot(g, N, r() * N, r() * N, N * (0.06 + r() * 0.14), r() < 0.5 ? 'rgba(170,220,110,0.55)' : 'rgba(96,160,70,0.45)');
  for (let i = 0; i < 2; i++) tshape(g, N, r, r() * N, r() * N, N * (0.02 + r() * 0.025), N * (0.015 + r() * 0.02), cs(206, 190, 132), cs(150, 140, 96, 0.35), 1.5 * k); // small bare spots only
  for (let i = 0; i < 260; i++) { // grass strokes: light tips, dark roots
    const x = r() * N, y = r() * N, h = (5 + r() * 7) * k, lean = (r() - 0.5) * 4 * k;
    g.strokeStyle = r() < 0.5 ? 'rgba(80,140,58,0.8)' : 'rgba(186,232,128,0.85)'; g.lineWidth = Math.max(1, 1.6 * k); g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean, y - h); g.stroke();
  }
  for (let i = 0; i < 14; i++) { const x = r() * N, y = r() * N, s = (1.5 + r() * 2) * k; g.fillStyle = 'rgba(120,110,96,0.8)'; g.beginPath(); g.ellipse(x, y + s * 0.4, s, s * 0.7, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = 'rgba(230,226,214,1)'; g.beginPath(); g.ellipse(x, y, s * 0.8, s * 0.55, 0, 0, Math.PI * 2); g.fill(); }
  return c;
}
/** Cartoon road: clean blue-grey asphalt, soft tone patches, a couple of neat repair patches and simple cracks. 12 m. */
function asphaltToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2400), k = N / 512;
  g.fillStyle = cs(104, 112, 128); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 18; i++) tblot(g, N, r() * N, r() * N, N * (0.08 + r() * 0.16), r() < 0.55 ? 'rgba(126,134,150,0.5)' : 'rgba(86,94,110,0.4)');
  for (let i = 0; i < 2; i++) { // repair patches: slightly darker rounded rectangles with a light rim
    const x = r() * N, y = r() * N, w = N * (0.12 + r() * 0.1), h = N * (0.07 + r() * 0.08);
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); (g as any).roundRect ? (g as any).roundRect(x + dx, y + dy, w, h, 6 * k) : g.rect(x + dx, y + dy, w, h); g.fillStyle = cs(92, 100, 116); g.fill(); g.strokeStyle = 'rgba(160,168,182,0.7)'; g.lineWidth = 2 * k; g.stroke(); }
  }
  for (let i = 0; i < 5; i++) tcrack(g, N, r, r() * N, r() * N, N * (0.08 + r() * 0.12), Math.max(1.5, 2.2 * k));
  for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N, s = (1 + r() * 1.6) * k; g.fillStyle = r() < 0.5 ? 'rgba(150,158,172,0.7)' : 'rgba(80,86,100,0.6)'; g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill(); } // a few chunky pebbles
  return c;
}
/** Cartoon paving: warm cream slabs (5 × 5 per 3 m tile), each its own tone, bevel light/dark edges, clean joints. */
function pavingToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2500), n = 5, s = N / n, j = Math.max(2, N / 128), b = Math.max(2, N / 90);
  g.fillStyle = cs(150, 132, 112); g.fillRect(0, 0, N, N); // joints
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const t = 0.92 + r() * 0.14, hue = r(), px = x * s + j / 2, py = y * s + j / 2, w = s - j;
    const base: [number, number, number] = hue < 0.2 ? [236, 214, 186] : hue < 0.35 ? [226, 222, 210] : [240, 226, 196];
    g.fillStyle = cs(base[0] * t, base[1] * t, base[2] * t); g.fillRect(px, py, w, w);
    g.fillStyle = 'rgba(255,252,240,0.6)'; g.fillRect(px, py, w, b); g.fillRect(px, py, b, w); // lit top-left bevel
    g.fillStyle = 'rgba(120,96,70,0.28)'; g.fillRect(px, py + w - b, w, b); g.fillRect(px + w - b, py, b, w); // shaded bottom-right
    if (r() < 0.22) { g.fillStyle = 'rgba(150,120,90,0.18)'; g.beginPath(); g.ellipse(px + w * (0.3 + r() * 0.4), py + w * (0.3 + r() * 0.4), w * 0.18, w * 0.12, r() * 3, 0, Math.PI * 2); g.fill(); }
  }
  return c;
}

/** Cartoon facade (12 m tile = 4 bays × 4 floors): near-white walls (vertex colour gives each building its pastel),
 *  floor bands with lit tops, chunky framed windows: blue glass with a glint / broken / boarded / burnt. */
function facadeToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2600), C = 4, cw = N / C, k = N / 512;
  g.fillStyle = cs(238, 232, 222); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 10; i++) tblot(g, N, r() * N, r() * N, N * (0.08 + r() * 0.12), r() < 0.5 ? 'rgba(255,252,244,0.5)' : 'rgba(214,206,194,0.35)');
  for (let fy = 0; fy < C; fy++) {
    const y0 = fy * cw;
    g.fillStyle = cs(206, 198, 186); g.fillRect(0, y0 + cw - 7 * k, N, 7 * k); // floor band
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(0, y0 + cw - 7 * k, N, 2 * k);
    for (let bx = 0; bx < C; bx++) {
      const x0 = bx * cw + cw * 0.24, w = cw * 0.52, wy = y0 + cw * 0.22, h = cw * 0.5, st = r();
      g.fillStyle = cs(150, 132, 112); g.fillRect(x0 - 5 * k, wy - 5 * k, w + 10 * k, h + 10 * k); // frame
      g.fillStyle = cs(250, 246, 236); g.fillRect(x0 - 5 * k, wy - 5 * k, w + 10 * k, 3 * k);
      g.fillStyle = cs(236, 228, 214); g.fillRect(x0 - 8 * k, wy + h + 5 * k, w + 16 * k, 5 * k); // sill
      if (st < 0.5) { // glass
        const gr = g.createLinearGradient(0, wy, 0, wy + h); gr.addColorStop(0, cs(120, 190, 230)); gr.addColorStop(1, cs(70, 130, 190));
        g.fillStyle = gr; g.fillRect(x0, wy, w, h);
        g.fillStyle = 'rgba(255,255,255,0.75)'; g.beginPath(); g.moveTo(x0 + w * 0.12, wy + h * 0.75); g.lineTo(x0 + w * 0.3, wy + h * 0.15); g.lineTo(x0 + w * 0.4, wy + h * 0.15); g.lineTo(x0 + w * 0.22, wy + h * 0.75); g.fill();
        g.fillStyle = cs(150, 132, 112); g.fillRect(x0 + w / 2 - 2 * k, wy, 4 * k, h);
      } else if (st < 0.7) { // broken: dark inside, a few glass shards
        g.fillStyle = cs(46, 56, 78); g.fillRect(x0, wy, w, h);
        g.fillStyle = cs(140, 200, 235);
        g.beginPath(); g.moveTo(x0, wy); g.lineTo(x0 + w * 0.4, wy); g.lineTo(x0 + w * 0.15, wy + h * 0.45); g.lineTo(x0, wy + h * 0.6); g.fill();
        g.beginPath(); g.moveTo(x0 + w, wy + h); g.lineTo(x0 + w * 0.55, wy + h); g.lineTo(x0 + w * 0.8, wy + h * 0.5); g.fill();
      } else if (st < 0.88) { // boarded up
        g.fillStyle = cs(46, 56, 78); g.fillRect(x0, wy, w, h);
        for (let b = 0; b < 3; b++) { const by = wy + h * (0.12 + b * 0.3), t = 0.9 + r() * 0.2; g.save(); g.translate(x0 + w / 2, by); g.rotate((r() - 0.5) * 0.25); g.fillStyle = cs(206 * t, 150 * t, 92 * t); g.fillRect(-w * 0.58, 0, w * 1.16, h * 0.2); g.fillStyle = 'rgba(255,230,190,0.5)'; g.fillRect(-w * 0.58, 0, w * 1.16, 2 * k); g.restore(); }
      } else { // burnt: dark window, soot plume above
        g.fillStyle = cs(40, 40, 46); g.fillRect(x0, wy, w, h);
        g.fillStyle = 'rgba(70,64,62,0.45)'; g.beginPath(); g.ellipse(x0 + w / 2, wy - h * 0.15, w * 0.55, h * 0.4, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  for (let i = 0; i < 3; i++) tcrack(g, N, r, r() * N, r() * N, N * 0.08, Math.max(1.5, 1.8 * k));
  return c;
}
/** Cartoon rock: warm painted strata (ochre / terracotta / sand) with wavy edges, lit band tops, a few cracks. 16 m. */
function rockToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2700), k = N / 512;
  const pal: [number, number, number][] = [[214, 150, 96], [196, 116, 84], [228, 186, 128], [204, 136, 92], [186, 128, 100]];
  g.fillStyle = cs(...pal[pal.length - 1]); g.fillRect(0, 0, N, N); // under the first band's wavy top edge (was black slits)
  let y = 0, i = 0;
  while (y < N) {
    const h = N * (0.06 + r() * 0.1), col = pal[i++ % pal.length], t = 0.92 + r() * 0.14, ph = r() * 6, amp = h * 0.18;
    const edge = (x: number, yy: number) => yy + Math.sin((x / N) * Math.PI * 2 * 2 + ph) * amp + Math.sin((x / N) * Math.PI * 2 * 5 + ph * 2) * amp * 0.4;
    g.fillStyle = cs(col[0] * t, col[1] * t, col[2] * t); g.beginPath(); g.moveTo(0, edge(0, y));
    for (let x = 0; x <= N; x += N / 32) g.lineTo(x, edge(x, y)); g.lineTo(N, N + amp * 2); g.lineTo(0, N + amp * 2); g.fill();
    g.strokeStyle = 'rgba(255,236,200,0.55)'; g.lineWidth = 3 * k; g.beginPath(); for (let x = 0; x <= N; x += N / 32) (x ? g.lineTo(x, edge(x, y) + 2 * k) : g.moveTo(x, edge(x, y) + 2 * k)); g.stroke();
    g.strokeStyle = 'rgba(110,60,40,0.35)'; g.lineWidth = 2 * k; g.beginPath(); for (let x = 0; x <= N; x += N / 32) (x ? g.lineTo(x, edge(x, y)) : g.moveTo(x, edge(x, y))); g.stroke();
    y += h;
  }
  for (let j = 0; j < 2; j++) tcrack(g, N, r, r() * N, r() * N, N * (0.1 + r() * 0.08), Math.max(2, 2.6 * k));
  return c;
}
/** Cartoon concrete: clean warm light grey, soft patches, formwork panel joints, tie-hole dots, a few cracks. 4 m. */
function concreteToon(N: number) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, r = rng(2800), k = N / 512;
  g.fillStyle = cs(214, 208, 198); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 14; i++) tblot(g, N, r() * N, r() * N, N * (0.08 + r() * 0.14), r() < 0.5 ? 'rgba(232,228,220,0.6)' : 'rgba(186,180,170,0.4)');
  for (const t of [0, 0.5]) { // panel joints (1 per 2 m), lit edge
    g.fillStyle = 'rgba(150,144,134,0.8)'; g.fillRect(0, t * N, N, 3 * k); g.fillRect(t * N, 0, 3 * k, N);
    g.fillStyle = 'rgba(250,248,240,0.7)'; g.fillRect(0, t * N + 3 * k, N, 2 * k); g.fillRect(t * N + 3 * k, 0, 2 * k, N);
  }
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = 'rgba(140,134,124,0.7)'; g.beginPath(); g.arc((x + 0.5) * N / 4, (y + 0.5) * N / 4, 3 * k, 0, Math.PI * 2); g.fill(); }
  for (let i = 0; i < 3; i++) tcrack(g, N, r, r() * N, r() * N, N * 0.12, Math.max(1.5, 2 * k));
  return c;
}

// ---- CARTOON SHARED MATERIAL LIBRARY (Dec 2026, Dainis's conversion spec): painted metal, corrugated metal,
// container steel, wood crate faces, shelf paint, cardboard, floors. Same orientation/tiling as the old painters.
const mk = (N: number) => { const c = document.createElement('canvas'); c.width = c.height = N; return [c, c.getContext('2d')!] as const; };
/** Bevelled rectangle: fill, lit top/left lip, shaded bottom/right lip (the cartoon "panel" look). */
function bevel(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, lip: number, hi = 'rgba(255,255,255,0.45)', lo = 'rgba(0,0,0,0.22)') {
  g.fillStyle = fill; g.fillRect(x, y, w, h);
  g.fillStyle = hi; g.fillRect(x, y, w, lip); g.fillRect(x, y, lip, h);
  g.fillStyle = lo; g.fillRect(x, y + h - lip, w, lip); g.fillRect(x + w - lip, y, lip, h);
}
function bolt(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = 'rgba(70,74,84,0.8)'; g.beginPath(); g.arc(x + r * 0.2, y + r * 0.2, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(235,238,244,0.95)'; g.beginPath(); g.arc(x, y, r * 0.8, 0, Math.PI * 2); g.fill();
}
/** Simple cartoon rust spot: rounded orange-brown blob with a darker rim (seamless). */
function rustSpot(g: CanvasRenderingContext2D, N: number, r: () => number, x: number, y: number, w: number) {
  tshape(g, N, r, x, y, w, w * (0.6 + r() * 0.5), 'rgba(196,106,52,0.85)', 'rgba(120,58,30,0.6)', Math.max(1, w * 0.12));
}
/** Painted metal panels: neutral light grey (vertex colour gives the paint), 2 × 2 bevelled panels, corner bolts. 2 m. */
function metalToon(N: number) {
  const [c, g] = mk(N), r = rng(2900), k = N / 512, p = N / 2, lip = 4 * k;
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
    const t = 0.95 + r() * 0.08; bevel(g, x * p, y * p, p, p, cs(186 * t, 190 * t, 196 * t), lip);
    for (const [bx, by] of [[0.08, 0.08], [0.92, 0.08], [0.08, 0.92], [0.92, 0.92]]) bolt(g, x * p + bx * p, y * p + by * p, 4 * k);
  }
  for (let i = 0; i < 6; i++) tblot(g, N, r() * N, r() * N, N * 0.12, 'rgba(255,255,255,0.18)');
  rustSpot(g, N, r, r() * N, r() * N, N * 0.025);
  return c;
}
/** Corrugated cladding (u = along the wall, 6 m tile): 16 ribs, light rib tops, soft valleys, sheet seams, two
 *  simplified rust spots and a short rust drip. Light neutral so vertex colours tint it. */
function corrugatedToon(N: number) {
  const [c, g] = mk(N), r = rng(3000), k = N / 512;
  for (let x = 0; x < N; x++) { const rib = 0.5 + 0.5 * Math.cos(((x / N) * 16 % 1) * Math.PI * 2), t = 0.78 + rib * 0.3; g.fillStyle = cs(196 * t, 198 * t, 200 * t); g.fillRect(x, 0, 1, N); }
  for (const sx of [0, 0.25, 0.5, 0.75]) { g.fillStyle = 'rgba(70,74,82,0.55)'; g.fillRect(sx * N, 0, 3 * k, N); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(sx * N + 3 * k, 0, 2 * k, N); }
  g.fillStyle = 'rgba(70,74,82,0.5)'; g.fillRect(0, N * 0.5, N, 3 * k);
  for (let i = 0; i < 2; i++) { const x = r() * N, y = r() * N; rustSpot(g, N, r, x, y, N * 0.03); g.fillStyle = 'rgba(180,96,50,0.55)'; g.fillRect(x - 3 * k, y, 6 * k, N * 0.08); }
  return c;
}
/** Corrugated roof (ribs vary along v so they follow the slope when u = x, 4 m tile): light neutral, sheet seams. */
function roofToon(N: number) {
  const [c, g] = mk(N), r = rng(3100), k = N / 512;
  for (let y = 0; y < N; y++) { const rib = 0.5 + 0.5 * Math.cos(((y / N) * 16 % 1) * Math.PI * 2), t = 0.78 + rib * 0.3; g.fillStyle = cs(192 * t, 194 * t, 198 * t); g.fillRect(0, y, N, 1); }
  for (const sx of [0, 0.5]) { g.fillStyle = 'rgba(70,74,82,0.5)'; g.fillRect(sx * N, 0, 4 * k, N); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(sx * N + 4 * k, 0, 2 * k, N); }
  for (let i = 0; i < 3; i++) rustSpot(g, N, r, r() * N, r() * N, N * 0.03);
  return c;
}
/** Container steel (u = along, 8 ribs per 2.4 m), painted red, crisp rib highlights, top/bottom rails, 2 rust spots. */
function containerToon(N: number) {
  const [c, g] = mk(N), r = rng(3200), k = N / 512;
  for (let x = 0; x < N; x++) { const f = (x / N) * 8 % 1, rib = f < 0.5 ? 1 : 0, edge = Math.abs(f - 0.5) < 0.03 || f < 0.03 ? 1 : 0, t = 0.86 + rib * 0.16; g.fillStyle = edge ? cs(120, 40, 34) : cs(206 * t, 72 * t, 58 * t); g.fillRect(x, 0, 1, N); }
  g.fillStyle = cs(150, 52, 44); g.fillRect(0, 0, N, 10 * k); g.fillRect(0, N - 10 * k, N, 10 * k);
  g.fillStyle = 'rgba(255,200,180,0.5)'; g.fillRect(0, 10 * k, N, 2 * k);
  for (let i = 0; i < 2; i++) rustSpot(g, N, r, r() * N, r() * N, N * 0.035);
  return c;
}
/** Crate face (fits one face): frame boards, vertical planks, a diagonal brace (grain along it), nails. */
function crateToon(N: number) {
  const [c, g] = mk(N), r = rng(3300), b = N * 0.11, k = N / 512;
  const plank = (x: number, y: number, w: number, h: number, t: number) => { bevel(g, x, y, w, h, cs(206 * t, 140 * t, 82 * t), 3 * k, 'rgba(255,228,180,0.5)', 'rgba(80,40,10,0.35)'); };
  for (let i = 0; i < 4; i++) plank(b + i * (N - 2 * b) / 4, b, (N - 2 * b) / 4, N - 2 * b, 0.9 + r() * 0.16);
  g.save(); g.translate(N / 2, N / 2); g.rotate(-Math.atan2(N - 2 * b, N - 2 * b)); plank(-N * 0.55, -b * 0.45, N * 1.1, b * 0.9, 1.02); g.restore();
  for (const [x, y, w, h] of [[0, 0, N, b], [0, N - b, N, b], [0, b, b, N - 2 * b], [N - b, b, b, N - 2 * b]]) plank(x, y, w, h, 0.84);
  for (const [x, y] of [[b / 2, b / 2], [N - b / 2, b / 2], [b / 2, N - b / 2], [N - b / 2, N - b / 2]]) bolt(g, x, y, 4 * k);
  return c;
}
/** Shelf paint: light neutral with a soft highlight band (vertex colour = paint colour). 1 m tile. */
function shelfToon(N: number) {
  const [c, g] = mk(N), r = rng(3400);
  g.fillStyle = cs(214, 216, 220); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 6; i++) tblot(g, N, r() * N, r() * N, N * 0.2, 'rgba(255,255,255,0.3)');
  rustSpot(g, N, r, r() * N, r() * N, N * 0.03);
  return c;
}
/** Cardboard face (fits one face): warm tan, folded flap lines, a tape strip, a printed arrow. */
function cardboardToon(N: number) {
  const [c, g] = mk(N), k = N / 512;
  bevel(g, 0, 0, N, N, cs(214, 168, 112), 6 * k, 'rgba(255,230,190,0.5)', 'rgba(90,50,20,0.3)');
  g.fillStyle = cs(232, 206, 150); g.fillRect(N * 0.42, 0, N * 0.16, N); // tape
  g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(N * 0.42, 0, 3 * k, N);
  g.fillStyle = cs(120, 76, 40); g.beginPath(); g.moveTo(N * 0.2, N * 0.42); g.lineTo(N * 0.28, N * 0.3); g.lineTo(N * 0.36, N * 0.42); g.closePath(); g.fill(); g.fillRect(N * 0.26, N * 0.42, N * 0.04, N * 0.12);
  return c;
}
/** Cartoon floor slabs (n × n per tile): light warm grey, bevelled joints, soft patches, an oil stain. */
function floorToon(N: number, n: number, seed: number, base: [number, number, number]) {
  const [c, g] = mk(N), r = rng(seed), s = N / n, k = N / 512;
  g.fillStyle = cs(base[0] * 0.7, base[1] * 0.7, base[2] * 0.7); g.fillRect(0, 0, N, N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const t = 0.94 + r() * 0.1; bevel(g, x * s + 2 * k, y * s + 2 * k, s - 4 * k, s - 4 * k, cs(base[0] * t, base[1] * t, base[2] * t), 4 * k, 'rgba(255,255,255,0.35)', 'rgba(0,0,0,0.12)'); }
  for (let i = 0; i < 8; i++) tblot(g, N, r() * N, r() * N, N * 0.1, r() < 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(120,114,104,0.16)');
  tshape(g, N, r, r() * N, r() * N, N * 0.05, N * 0.035, 'rgba(70,76,96,0.32)');
  for (let i = 0; i < 2; i++) tcrack(g, N, r, r() * N, r() * N, N * 0.1, Math.max(1.5, 2 * k));
  return c;
}

/** Cartoon vehicle paint (near-white; vertex colour = the car's colour, 2 m tile): soft highlight patches,
 *  two cartoon dents and a couple of simplified rust spots — no scratches or grime noise. */
function vehicleToon(N: number) {
  const [c, g] = mk(N), r = rng(3700), k = N / 512;
  g.fillStyle = cs(236, 234, 230); g.fillRect(0, 0, N, N);
  for (let i = 0; i < 8; i++) tblot(g, N, r() * N, r() * N, N * (0.1 + r() * 0.12), r() < 0.6 ? 'rgba(255,255,255,0.55)' : 'rgba(206,202,196,0.35)');
  for (let i = 0; i < 2; i++) { const x = r() * N, y = r() * N, w = N * (0.05 + r() * 0.04); tblot(g, N, x, y, w, 'rgba(150,146,140,0.35)'); g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 2 * k; g.beginPath(); g.ellipse(x - w * 0.1, y - w * 0.1, w * 0.7, w * 0.45, 0.4, Math.PI, Math.PI * 1.8); g.stroke(); }
  for (let i = 0; i < 2; i++) rustSpot(g, N, r, r() * N, r() * N, N * (0.025 + r() * 0.02));
  return c;
}

/** Ground outside the play area: patchy cracked asphalt, dust and gravel. One tile = 16 m. */
function groundOut(N: number) {
  const B = new Buf(N), r = rng(1300);
  const patch = fbm(N, 3, 3, 5, 1310), fine = fbm(N, 40, 40, 3, 1320), gravel = layer(N, Math.min(N, 200), Math.min(N, 200), 1330), stain = fbm(N, 6, 6, 3, 1340);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dust = sstep(0.42, 0.62, patch[i]);
    let c = 0.4 + dust * 0.16 + (fine[i] - 0.5) * 0.12 + (gravel[i] > 0.82 ? 0.08 : gravel[i] < 0.15 ? -0.06 : 0);
    c *= 1 - sstep(0.6, 0.85, stain[i]) * 0.2;
    const R = 1 + dust * 0.08, G = 0.99, Bc = 0.95 - dust * 0.1;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = fine[i] * 0.4 + (gravel[i] > 0.82 ? 0.5 : 0);
  }
  B.relief(1.2);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  for (let k = 0; k < 9; k++) crack(ctx, N, r, r() * N, r() * N, N * (0.15 + r() * 0.3), r() * Math.PI * 2, Math.max(1, N / 380));
  return cv;
}

/** Weathered dark-grey asphalt (roads + car park): aggregate, worn patches, patched repairs, cracks, potholes,
 *  oil stains, dirt and weeds growing through the cracks. One tile = 12 m. */
function asphalt(N: number) {
  const B = new Buf(N), r = rng(1400), k = N / 512;
  const big = fbm(N, 3, 3, 5, 1410), fine = fbm(N, 48, 48, 3, 1420), agg = layer(N, Math.min(N, 256), Math.min(N, 256), 1430);
  const dirt = fbm(N, 4, 4, 4, 1440), wear = fbm(N, 7, 7, 3, 1450);
  const holes: [number, number, number][] = [[0.27, 0.62, 0.05], [0.71, 0.18, 0.035], [0.83, 0.77, 0.026]];
  const patches: [number, number, number, number, number][] = [[0.08, 0.14, 0.2, 0.12, 0.9], [0.55, 0.48, 0.16, 0.22, 1.12]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    let c = 0.3 + (big[i] - 0.5) * 0.09 + (fine[i] - 0.5) * 0.07;
    let h = fine[i] * 0.35;
    if (agg[i] > 0.86) { c += 0.07; h += 0.45; } else if (agg[i] < 0.1) { c -= 0.04; h -= 0.2; } // aggregate stones
    const w = sstep(0.58, 0.8, wear[i]); c += 0.05 * w; // worn lighter (sun-bleached) areas
    let R = 1, G = 1, Bc = 1.03;
    const d = sstep(0.55, 0.8, dirt[i]); c += 0.03 * d; R += 0.09 * d; G += 0.04 * d; Bc -= 0.08 * d; // dust / dried mud
    for (const [px, py, pw, ph, t] of patches) if (u > px && u < px + pw && v > py && v < py + ph) { // patched repairs
      c *= t; const e = Math.min(u - px, px + pw - u, v - py, py + ph - v); if (e < 0.004) { c *= 0.75; h -= 0.6; }
    }
    for (const [hx, hy, hr] of holes) { // potholes: dark wet bottom, broken lighter rim
      let dx = Math.abs(u - hx), dy = Math.abs(v - hy); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const rr = Math.hypot(dx, dy * 1.25) / hr + (fine[i] - 0.5) * 0.35;
      if (rr < 1) { c = 0.12 + rr * 0.08 + (agg[i] > 0.7 ? 0.05 : 0); h = -1.6 + rr * 1.2; R = 0.95; G = 0.97; Bc = 1.02; }
      else if (rr < 1.3) { c += 0.05; h += 0.4; }
    }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.5);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  wrapped(ctx, N, () => {
    const rr = rng(1460);
    for (let i = 0; i < 6; i++) blob(ctx, rr() * N, rr() * N, N * (0.02 + rr() * 0.05), 'rgba(8,8,10,0.42)', 'rgba(8,8,10,0)'); // oil
    for (let i = 0; i < 4; i++) blob(ctx, rr() * N, rr() * N, N * (0.05 + rr() * 0.07), 'rgba(110,92,70,0.16)', 'rgba(110,92,70,0)'); // dirt
    for (let i = 0; i < 3; i++) { ctx.strokeStyle = 'rgba(10,10,10,0.10)'; ctx.lineWidth = N * 0.018; const x0 = rr() * N; ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0 + (rr() - 0.5) * N * 0.2, N); ctx.stroke(); } // tyre tracks
  });
  // long cracks + alligator cracking, weeds growing out of some of them
  const tufts: [number, number][] = [];
  for (let i = 0; i < 10; i++) { const x = r() * N, y = r() * N; crack(ctx, N, r, x, y, N * (0.14 + r() * 0.32), r() * Math.PI * 2, Math.max(1, N / 330)); if (i % 2 === 0) tufts.push([x, y]); }
  for (let j = 0; j < 2; j++) { const cx = r() * N, cy = r() * N; for (let i = 0; i < 14; i++) crack(ctx, N, r, cx + (r() - 0.5) * N * 0.14, cy + (r() - 0.5) * N * 0.14, N * 0.04, r() * Math.PI * 2, Math.max(1, N / 520), 2); }
  wrapped(ctx, N, () => {
    const rr = rng(1470);
    for (const [x, y] of tufts) for (let b = 0; b < 9; b++) {
      const a = rr() * Math.PI * 2, L = (3 + rr() * 7) * k, ox = x + (rr() - 0.5) * 10 * k, oy = y + (rr() - 0.5) * 10 * k;
      ctx.strokeStyle = `rgba(${70 + rr() * 40},${95 + rr() * 45},${40 + rr() * 20},0.9)`; ctx.lineWidth = Math.max(1, 1.4 * k);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + Math.cos(a) * L, oy + Math.sin(a) * L); ctx.stroke();
    }
  });
  scratches(ctx, N, r, Math.round(60 * k), 'rgba(200,200,195,0.07)', 'rgba(0,0,0,0.12)', 0.06);
  return cv;
}

/** Concrete paving slabs (pavements): one tile = 3 m = 5 × 5 slabs, joints with moss, stains, a broken slab. */
function paving(N: number) {
  const B = new Buf(N), r = rng(1500), n = 5;
  const mott = fbm(N, 6, 6, 4, 1510), fine = fbm(N, 40, 40, 3, 1520), dirt = fbm(N, 4, 4, 4, 1530);
  const tone = Array.from({ length: n * n }, () => 0.9 + r() * 0.16);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, sx = Math.floor((x / N) * n), sy = Math.floor((y / N) * n);
    const fx = ((x / N) * n) % 1, fy = ((y / N) * n) % 1, e = Math.min(fx, 1 - fx, fy, 1 - fy);
    let c = 0.6 * tone[sy * n + sx] + (mott[i] - 0.5) * 0.12 + (fine[i] - 0.5) * 0.08;
    let h = fine[i] * 0.3, R = 1, G = 0.99, Bc = 0.95;
    if (e < 0.025) { c *= 0.45; h -= 1; const m = sstep(0.4, 0.7, dirt[i]); R -= 0.1 * m; G += 0.08 * m; Bc -= 0.18 * m; } // joint (mossy)
    else if (e < 0.05) c *= 0.92;
    const d = sstep(0.6, 0.85, dirt[i]); c *= 1 - 0.25 * d; R += 0.05 * d; Bc -= 0.05 * d;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.3);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  for (let i = 0; i < 3; i++) crack(ctx, N, r, r() * N, r() * N, N * 0.12, r() * Math.PI * 2, Math.max(1, N / 420));
  wrapped(ctx, N, () => { const rr = rng(1540); for (let i = 0; i < 5; i++) blob(ctx, rr() * N, rr() * N, N * (0.02 + rr() * 0.05), 'rgba(30,26,20,0.25)', 'rgba(30,26,20,0)'); });
  return cv;
}

/** Old vehicle paint (near-white base; vertex colour gives the hue): fading, grime, rust patches, scratches,
 *  dents. One tile = 2 m. */
function vehicle(N: number) {
  const B = new Buf(N), r = rng(1600);
  const fade = fbm(N, 3, 3, 4, 1610), fine = fbm(N, 30, 30, 3, 1620), rust = fbm(N, 5, 5, 5, 1630), dent = fbm(N, 4, 4, 3, 1640), grime = fbm(N, 2, 6, 3, 1650);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let c = 0.9 + (fade[i] - 0.5) * 0.09 + (fine[i] - 0.5) * 0.03; // hand-painted: calm paint, few clear rust spots
    let R = 1, G = 1, Bc = 1, h = dent[i] * 0.8;
    const g = sstep(0.55, 0.9, grime[i]); c *= 1 - 0.18 * g; R += 0.02 * g; Bc -= 0.06 * g; // grime streaks
    const ru = sstep(0.71, 0.75, rust[i]);
    if (ru > 0) { const t = ru * 0.9; c = c * (1 - t) + 0.5 * t; R = R * (1 - t) + 1.05 * t; G = G * (1 - t) + 0.66 * t; Bc = Bc * (1 - t) + 0.36 * t; h += t * fine[i] * 1.2; }
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(0.9);
  const cv = B.toCanvas();
  scratches(cv.getContext('2d')!, N, r, Math.round(70 * N / 512), 'rgba(255,255,255,0.18)', 'rgba(40,30,20,0.25)', 0.08);
  return cv;
}

/** Weathered corrugated wall cladding (repair garage). One tile = 4 m: 16 vertical ribs, 1 m sheet overlaps,
 *  rust patches + streaks running down from the sheet tops and a rusty band at the bottom, scratches, dents.
 *  Fairly neutral grey so vertex colours can tint it. Canvas bottom = ground level (v 0). */
function corrugated(N: number) {
  const B = new Buf(N), r = rng(1700);
  const tone = fbm(N, 4, 4, 4, 1710), fine = layer(N, Math.min(N, 140), Math.min(N, 140), 1720), rustA = fbm(N, 5, 5, 5, 1730);
  const streak = layer(N, 26, 1, 1740), streakV = fbm(N, 3, 4, 3, 1750), dent = fbm(N, 6, 3, 3, 1760), bottom = fbm(N, 10, 3, 3, 1770);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N; // v 0 = top of the canvas (= 4 m up), v 1 = ground
    const ph = (u * 16) % 1, rib = 0.5 + 0.5 * Math.cos(ph * Math.PI * 2);
    let h = rib * 2.4 + (dent[i] - 0.5) * 1.2 + (fine[i] - 0.5) * 0.12;
    const sheet = Math.floor(u * 4), sv = (v * 2) % 1; // 1 m wide, 2 m high sheets
    let c = 0.46 * (0.9 + hash2(sheet, Math.floor(v * 2), 3) * 0.16) + (tone[i] - 0.5) * 0.1 + (fine[i] - 0.5) * 0.04;
    let R = 1, G = 1.0, Bc = 1.03;
    if (sv < 0.012) { c *= 0.55; h -= 0.6; } else if (sv < 0.03) { c *= 1.08; }
    if (Math.abs(((u * 4) % 1) - 0.5) > 0.494) { c *= 0.7; } // sheet overlap
    // rust: patches, streaks from the overlaps down, bottom band
    const top = sv; // 0 at a sheet's top edge
    const st = sstep(0.55, 0.88, streak[i]) * Math.pow(1 - top, 1.4) * (0.4 + 0.6 * streakV[i]);
    const bt = sstep(0.78, 1.0, v + (bottom[i] - 0.5) * 0.25);
    const pa = sstep(0.68, 0.84, rustA[i]) * 0.85;
    const rust = Math.min(1, st * 0.85 + bt * 0.9 + pa);
    if (rust > 0) {
      const k = rust * (0.8 + (fine[i] - 0.5) * 0.6), dark = rustA[i] > 0.74 ? 0.75 : 1;
      R += (1.42 * dark - R) * k; G += (0.78 * dark - G) * k; Bc += (0.42 * dark - Bc) * k; c *= 1 - 0.1 * k; h += k * (fine[i] - 0.5) * 0.8;
    }
    // ridge highlights catch the light, valleys hold dirt
    c *= 0.8 + rib * 0.32;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.4);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  // rivet rows at the sheet joins
  ctx.fillStyle = 'rgba(30,22,16,0.55)';
  for (const vy of [0, 0.5]) for (let k = 0; k < 32; k++) { const x = (k + 0.5) / 32 * N, y = vy * N + N * 0.02; ctx.beginPath(); ctx.arc(x, y, Math.max(1, N / 512), 0, Math.PI * 2); ctx.fill(); }
  scratches(ctx, N, r, Math.round(60 * N / 512), 'rgba(220,215,205,0.22)', 'rgba(20,12,8,0.3)', 0.06);
  return cv;
}

/** Corrugated roof sheets seen from above/below. One tile = 4 m: ribs run ACROSS the canvas rows (they follow the
 *  slope when uv u = x), sheets 1 m wide with dark overlaps, heavy rust, a few patched sheets. */
function roofCorr(N: number) {
  const B = new Buf(N), r = rng(1800);
  const tone = fbm(N, 4, 4, 4, 1810), fine = layer(N, Math.min(N, 140), Math.min(N, 140), 1820), rust = fbm(N, 6, 6, 5, 1830), moss = fbm(N, 8, 8, 3, 1840);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    const rib = 0.5 + 0.5 * Math.cos(((v * 16) % 1) * Math.PI * 2);
    const sheet = Math.floor(v * 4) * 7 + Math.floor(u * 2);
    let c = 0.44 * (0.85 + hash2(sheet, 5) * 0.25) + (tone[i] - 0.5) * 0.1;
    let R = 1, G = 1, Bc = 1.02, h = rib * 2.2 + (fine[i] - 0.5) * 0.15;
    if (Math.abs(((u * 2) % 1) - 0.5) > 0.49) { c *= 0.55; h -= 0.5; } // overlap of sheet ends
    const rs = sstep(0.5, 0.75, rust[i] + (1 - rib) * 0.08);
    if (rs > 0) { const k = rs * (0.75 + fine[i] * 0.4); R += (1.45 - R) * k; G += (0.74 - G) * k; Bc += (0.4 - Bc) * k; c *= 1 - 0.18 * k; }
    const ms = sstep(0.72, 0.85, moss[i]) * (1 - rib) * 0.6; G += 0.12 * ms; R -= 0.06 * ms; Bc -= 0.08 * ms; c *= 1 - 0.15 * ms;
    c *= 0.78 + rib * 0.34;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.3);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  scratches(ctx, N, r, Math.round(40 * N / 512), 'rgba(220,210,200,0.18)', 'rgba(20,10,5,0.3)', 0.05);
  return cv;
}

/** Garage / yard concrete: 3 m slabs with saw joints, grey variation, cracks, dark oil stains, tyre smears, dirt
 *  and worn edges. One tile = 6 m. */
function garageFloor(N: number) {
  const B = new Buf(N), r = rng(1900);
  const mott = fbm(N, 4, 4, 5, 1910), grain = fbm(N, 28, 28, 3, 1920), dirt = fbm(N, 5, 5, 4, 1930), pores = layer(N, Math.min(N, 180), Math.min(N, 180), 1940);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, u = x / N, v = y / N;
    const slab = Math.floor(u * 2) + Math.floor(v * 2) * 2;
    let c = 0.6 * (0.93 + hash2(slab, 9) * 0.12) + (mott[i] - 0.5) * 0.18 + (grain[i] - 0.5) * 0.08;
    let h = (grain[i] - 0.5) * 0.4, R = 1, G = 0.985, Bc = 0.95;
    const ju = Math.abs(((u * 2) % 1) - 0.5), jv = Math.abs(((v * 2) % 1) - 0.5);
    if (ju > 0.497 || jv > 0.497) { c *= 0.55; h -= 1; } else if (ju > 0.488 || jv > 0.488) { c *= 0.9; } // joints, worn edges
    if (pores[i] > 0.94) { c *= 0.75; h -= 0.5; }
    const d = sstep(0.55, 0.85, dirt[i]); c *= 1 - 0.22 * d; R += 0.03 * d; Bc -= 0.05 * d;
    B.set(i, c * R, c * G, c * Bc); B.h[i] = h;
  }
  B.relief(1.2);
  const cv = B.toCanvas(), ctx = cv.getContext('2d')!;
  wrapped(ctx, N, () => {
    const rr = rng(77);
    for (let k = 0; k < 9; k++) { const x = rr() * N, y = rr() * N, s = N * (0.02 + rr() * 0.06); blob(ctx, x, y, s, 'rgba(14,12,10,0.62)', 'rgba(14,12,10,0)'); blob(ctx, x + s * 0.4, y - s * 0.2, s * 0.6, 'rgba(10,9,8,0.45)', 'rgba(10,9,8,0)'); } // oil
    for (let k = 0; k < 4; k++) { const x = rr() * N, y = rr() * N; ctx.strokeStyle = 'rgba(25,22,20,0.22)'; ctx.lineWidth = N * 0.018; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + N * 0.1, y + N * 0.05, x + N * 0.2, y - N * 0.03, x + N * 0.35, y + N * 0.02); ctx.stroke(); } // tyre smears
  });
  for (let i = 0; i < 9; i++) crack(ctx, N, r, r() * N, r() * N, N * (0.1 + r() * 0.25), r() * Math.PI * 2, Math.max(1, N / 380));
  scratches(ctx, N, r, Math.round(35 * N / 512), 'rgba(255,255,255,0.08)', 'rgba(0,0,0,0.2)', 0.06);
  return cv;
}

const PAINTERS: Record<EnvTex, (N: number) => HTMLCanvasElement> = {
  concrete_wall: concreteToon, warehouse_floor: (N) => floorToon(N, 2, 3500, [206, 200, 190]), container_red: containerToon, industrial_metal: metalToon,
  crate_wood: crateToon, shelf_metal: shelfToon, concrete_pillar: concretePillar, cardboard: cardboardToon, decals,
  facade: facadeToon, rock: rockToon, ground_out: groundToon, asphalt: asphaltToon, paving: pavingToon, vehicle: vehicleToon,
  corrugated: corrugatedToon, roof_corr: roofToon, garage_floor: (N) => floorToon(N, 2, 3600, [200, 198, 192]),
};

// ---------------------------------------------------------------- HAND-PAINTED LOOK (v1.101.0, Dainis: "Fortnite-like:
// strong but slightly muted colours, soft painted highlights and shadows, clearly defined edges, simplified dirt, rust and
// damage, hand-painted surfaces, low-cost"). One filter run ONCE on every painted canvas (no shader, no runtime cost):
//  1. Kuwahara smoothing (summed-area tables, tile-wrapped): grain and speckle melt into flat painted patches while
//     edges (seams, planks, ribs, cracks, rust borders) stay sharp.
//  2. Soft value bands: luminance is pulled toward a few steps → painted light/shadow shapes instead of noise.
//  3. Colour grade: a little more colour but kept muted, warm painted highlights, cool shadows.
//  4. Ink edges: strong value changes get a thin darker line → clearly defined edges.
export const PAINT_STYLE = { radius: 1 / 140, bands: 5, bandMix: 0.6, sat: 1.35, warm: 0.08, cool: 0.08, ink: 0.35, contrast: 1.15 };
/** Big flat ground surfaces get gentler bands + ink (strong bands turned their dirt into camouflage blotches). */
const PAINT_SOFT: Partial<Record<EnvTex, Partial<typeof PAINT_STYLE>>> = {
  asphalt: { bandMix: 0.25, ink: 0.12, contrast: 1.0 }, ground_out: { bandMix: 0.25, ink: 0.12, contrast: 1.0 }, rock: { bandMix: 0.4, ink: 0.2 },
  garage_floor: { bandMix: 0.3, ink: 0.15 }, warehouse_floor: { bandMix: 0.3, ink: 0.15 }, concrete_wall: { bandMix: 0.4, ink: 0.22 },
};
function paintify(src: HTMLCanvasElement, keepAlpha: boolean, name?: EnvTex): HTMLCanvasElement {
  const N = src.width, S = { ...PAINT_STYLE, ...(name ? PAINT_SOFT[name] : {}) }, ctx = src.getContext('2d')!, img = ctx.getImageData(0, 0, N, N), d = img.data;
  const R = Math.max(1, Math.round(N * S.radius)), M = N + 2 * R + 1; // padded (wrapped) summed-area tables
  const sr = new Float64Array(M * M), sg = new Float64Array(M * M), sb = new Float64Array(M * M), sl = new Float64Array(M * M), sl2 = new Float64Array(M * M);
  for (let y = 1; y < M; y++) {
    const yy = (((y - 1 - R) % N) + N) % N;
    let ar = 0, ag = 0, ab = 0, al = 0, al2 = 0;
    for (let x = 1; x < M; x++) {
      const xx = (((x - 1 - R) % N) + N) % N, j = (yy * N + xx) * 4, r = d[j], g = d[j + 1], b = d[j + 2], l = 0.3 * r + 0.59 * g + 0.11 * b;
      ar += r; ag += g; ab += b; al += l; al2 += l * l;
      const i = y * M + x, u = i - M;
      sr[i] = sr[u] + ar; sg[i] = sg[u] + ag; sb[i] = sb[u] + ab; sl[i] = sl[u] + al; sl2[i] = sl2[u] + al2;
    }
  }
  const box = (T: Float64Array, x0: number, y0: number, x1: number, y1: number) => T[y1 * M + x1] - T[y0 * M + x1] - T[y1 * M + x0] + T[y0 * M + x0];
  const n = (R + 1) * (R + 1), out = new Float32Array(N * N * 3), lum = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = x + R, cy = y + R; // padded coordinates of this pixel (SAT index = coord + 1)
    let best = 1e30, br = 0, bg = 0, bb = 0;
    for (const [qx, qy] of [[cx - R, cy - R], [cx, cy - R], [cx - R, cy], [cx, cy]]) {
      const x0 = qx, y0 = qy, x1 = qx + R + 1, y1 = qy + R + 1;
      const m = box(sl, x0, y0, x1, y1) / n, v = box(sl2, x0, y0, x1, y1) / n - m * m;
      if (v < best) { best = v; br = box(sr, x0, y0, x1, y1) / n; bg = box(sg, x0, y0, x1, y1) / n; bb = box(sb, x0, y0, x1, y1) / n; }
    }
    const i = y * N + x; out[i * 3] = br / 255; out[i * 3 + 1] = bg / 255; out[i * 3 + 2] = bb / 255; lum[i] = (0.3 * br + 0.59 * bg + 0.11 * bb) / 255;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, j = i * 4;
    let r = out[i * 3], g = out[i * 3 + 1], b = out[i * 3 + 2];
    const L = lum[i];
    // soft value bands
    const q = Math.round(L * S.bands) / S.bands, Lt = L + (q - L) * S.bandMix, k = L > 0.002 ? Lt / L : 1;
    r *= k; g *= k; b *= k;
    // saturation (a little stronger, still muted) + contrast round mid-grey
    const l2 = 0.3 * r + 0.59 * g + 0.11 * b;
    r = l2 + (r - l2) * S.sat; g = l2 + (g - l2) * S.sat; b = l2 + (b - l2) * S.sat;
    r = 0.5 + (r - 0.5) * S.contrast; g = 0.5 + (g - 0.5) * S.contrast; b = 0.5 + (b - 0.5) * S.contrast;
    // warm painted highlights, cool shadows
    const hi = Math.max(0, l2 - 0.55) / 0.45, lo = Math.max(0, 0.45 - l2) / 0.45;
    r += S.warm * hi - S.cool * 0.5 * lo; g += S.warm * 0.6 * hi - S.cool * 0.2 * lo; b += -S.warm * 0.4 * hi + S.cool * lo;
    // ink: darken where the value changes sharply (tile-wrapped neighbours)
    const xl = (x - 1 + N) % N, xr = (x + 1) % N, yu = (y - 1 + N) % N, yd = (y + 1) % N;
    const e = Math.abs(lum[y * N + xl] - lum[y * N + xr]) + Math.abs(lum[yu * N + x] - lum[yd * N + x]);
    const ink = 1 - S.ink * sstep(0.08, 0.3, e);
    d[j] = Math.max(0, Math.min(255, r * ink * 255)); d[j + 1] = Math.max(0, Math.min(255, g * ink * 255)); d[j + 2] = Math.max(0, Math.min(255, b * ink * 255));
    if (!keepAlpha) d[j + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return src;
}

// ---------------------------------------------------------------- cache + GPU upload
const canvases = new Map<string, HTMLCanvasElement>();
export const texStats = { generated: 0, ms: 0 };
(globalThis as any).__envTexStats = texStats; // read by the FPS overlay / test tools
const sizeFor = (name: EnvTex, q: Quality) => (name === 'decals' ? Math.max(512, TEX_SIZE[q]) : TEX_SIZE[q]);

/** The painted canvas (generated on first use, then cached for the whole session). */
export function envCanvas(name: EnvTex, q: Quality): HTMLCanvasElement {
  const N = sizeFor(name, q), key = name + '@' + N;
  let c = canvases.get(key);
  if (!c) {
    const t0 = performance.now();
    c = PAINTERS[name](N);
    if (name !== 'decals' && !TOON.has(name)) c = paintify(c, false, name); // decals keep their crisp alpha shapes
    texStats.generated++; texStats.ms += performance.now() - t0;
    canvases.set(key, c);
  }
  return c;
}

/** Paint the textures of a graphics level in idle time (one per idle slot) so starting a raid is instant. */
export function prewarmEnvTextures(q: Quality) {
  const todo = ENV_TEXTURES.filter((n) => !canvases.has(n + '@' + sizeFor(n, q)));
  const idle: (cb: () => void) => void = (window as any).requestIdleCallback ? (cb) => (window as any).requestIdleCallback(cb, { timeout: 1500 }) : (cb) => setTimeout(cb, 60);
  const next = () => { const n = todo.shift(); if (!n) return; envCanvas(n, q); idle(next); };
  idle(next);
}

/** GPU texture for this scene (created once per scene, shared by every material that uses it). */
export function envTexture(scene: any, name: EnvTex, q: Quality): any {
  const cache: Map<string, any> = scene.__envTex ?? (scene.__envTex = new Map());
  let t = cache.get(name);
  if (t) return t;
  const BB = BABYLON, cv = envCanvas(name, q);
  t = new BB.DynamicTexture('env_' + name, cv, scene, true, BB.Texture.TRILINEAR_SAMPLINGMODE);
  t.update(true, false, true); // upload once (invertY: canvas top = v 1)
  t.wrapU = t.wrapV = BB.Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = q === 2 ? 8 : q === 1 ? 4 : 1;
  if (name === 'decals') t.hasAlpha = true;
  cache.set(name, t);
  return t;
}
