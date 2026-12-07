// Surroundings of the playable district: a pure geometry builder (no Babylon), so it can be unit-tested.
// Everything here lies OUTSIDE the playable rectangle (|x| ≥ HW or |z| ≥ HD); the real boundary is an invisible
// collision wall exactly on that line (mapData). Decoration only: no collision, AI or loot.
//   North: a steep rock cliff (pines + a radio mast on top)      East: big abandoned apartment blocks
//   South: collapsed buildings and rubble                         West: industrial halls, chimneys, blocked tunnel
//   Beyond: city ruins, a ruined skyline, hills and mountains. Roads leave the district and continue outwards.
// Output = one vertex buffer per material (so the renderer makes one draw call per material). Lighting is baked
// into vertex colours (unlit materials, like the warehouse); far scenery is pre-mixed with the haze colour.

export type SMat = 'rock' | 'facade' | 'concrete' | 'metal' | 'ground' | 'road' | 'far' | 'farcity' | 'glow' | 'leaf' | 'brick' | 'corr' | 'roofc' | 'wood';
export const SMATS: SMat[] = ['ground', 'road', 'rock', 'facade', 'concrete', 'metal', 'corr', 'roofc', 'brick', 'leaf', 'wood', 'far', 'farcity', 'glow'];
/** World size (m) of one texture tile per material. */
export const TILE: Record<SMat, number> = { rock: 16, facade: 12, concrete: 4, metal: 4, ground: 16, road: 12, far: 1, farcity: 28, glow: 1, leaf: 3.2, brick: 3, corr: 4, roofc: 4, wood: 2 };
/** Haze / fog colour: horizon of the sky, fog of near scenery and the colour far scenery fades into. */
// Cartoon look (Dec 2026): light sky blue, a bit over 1 so it stays clear blue under the scene's exposure (0.8)
import { HAZE, FOG, fogAmount } from '../fog';
export { HAZE };

type V3 = [number, number, number];
type RGB = [number, number, number];

export class Buf { p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; i: number[] = []; get verts() { return this.p.length / 3; } }

const SUN = (() => { const v: V3 = [-0.55, 0.6, -0.32]; const l = Math.hypot(...v); return v.map((x) => x / l) as V3; })();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Smooth 1-D value noise (0..1), period-free. */
function noise1(seed: number) {
  const r = rng(seed), g = Array.from({ length: 256 }, () => r());
  return (x: number) => { const i = Math.floor(x), t = x - i, s = t * t * (3 - 2 * t); return g[i & 255] + (g[(i + 1) & 255] - g[i & 255]) * s; };
}
function noise2(seed: number) {
  const r = rng(seed), g = Array.from({ length: 4096 }, () => r());
  const at = (x: number, y: number) => g[((x & 63) * 64 + (y & 63)) & 4095];
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), tx = x - i, ty = y - j, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

/** Baked light: soft sky from above + low warm sun from the west, darker at the foot of walls. */
export function shade(n: V3, y: number) {
  const sky = 0.58 + 0.2 * n[1];
  const sun = Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]) * 0.36;
  const ao = y < 0.3 ? 0.8 : y < 3.5 ? 0.8 + 0.057 * y : 1;
  return Math.min(1.06, sky + sun) * ao;
}

export interface SurroundOpts { hw: number; hd: number; quality: 0 | 1 | 2 }
export interface Surroundings { bufs: Map<SMat, Buf>; stats: { triangles: number; vertices: number } }

export function buildSurroundings(o: SurroundOpts): Surroundings {
  const HW = o.hw, HD = o.hd, Q = o.quality;
  const bufs = new Map<SMat, Buf>(SMATS.map((m) => [m, new Buf()]));
  const R = rng(20261206);

  // ------------------------------------------------------------------ low-level emitters
  /** Haze for far scenery (0 = none). Far material is not fogged, so the fade is baked in here. */
  const farHaze = (x: number, y: number, z: number) => {
    const d = Math.hypot(x, z);
    // the same curve as the scene fog (render/fog.ts), seen from the middle of the map; low parts a touch hazier
    return clamp(fogAmount(d) + (1 - sstep(0, 60, y)) * 0.08, 0, FOG.farMax);
  };
  /** Hard guarantee: decoration never enters the play area — a vertex inside is pushed out to the line. */
  const keepOut = (p: V3): V3 => {
    const dx = HW - Math.abs(p[0]), dz = HD - Math.abs(p[2]);
    if (dx <= 0 || dz <= 0) return p;
    return dx < dz ? [Math.sign(p[0] || 1) * HW, p[1], p[2]] : [p[0], p[1], Math.sign(p[2] || 1) * HD];
  };
  const vtx = (m: SMat, b: Buf, p: V3, n: V3, u: number, v: number, col: RGB, lit = true) => {
    p = keepOut(p);
    let c: RGB = lit ? [col[0] * shade(n, p[1]), col[1] * shade(n, p[1]), col[2] * shade(n, p[1])] : col;
    if (m === 'far') c = mix(c, HAZE, farHaze(p[0], p[1], p[2]));
    // distant ruins carry the window texture (mean ≈ 0.55): brighten so texture × colour lands on the hazed tone
    if (m === 'farcity') { const f = Math.min(0.5, farHaze(p[0], p[1], p[2]) + 0.02); c = mix(c, HAZE, f); const k = 1.02 + 0.25 * f; c = [c[0] * k, c[1] * k, c[2] * k]; }
    b.p.push(p[0], p[1], p[2]); b.n.push(n[0], n[1], n[2]); b.uv.push(u, v); b.c.push(c[0], c[1], c[2], 1);
  };
  /** Planar UV for a face with normal n: walls use (horizontal, y), floors use (x, z). */
  const planarUV = (m: SMat, p: V3, n: V3, origin?: [number, number]) => {
    const T = TILE[m];
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] / T, p[2] / T];
    const h = ax > az ? (n[0] > 0 ? -p[2] : p[2]) : (n[2] > 0 ? p[0] : -p[0]);
    return [(h - (origin ? origin[0] : 0)) / T, (p[1] - (origin ? origin[1] : 0)) / T];
  };
  /** Flat-shaded triangle. */
  const tri = (m: SMat, a: V3, b: V3, c: V3, col: RGB, uvOrigin?: [number, number]) => {
    const B = bufs.get(m)!, n = norm(cross(sub(b, a), sub(c, a))), base = B.verts;
    for (const p of [a, b, c]) { const [u, v] = planarUV(m, p, n, uvOrigin); vtx(m, B, p, n, u, v, col); }
    B.i.push(base, base + 1, base + 2);
  };
  /** Quad a-b-c-d (counter-clockwise seen from outside); planar UVs (or explicit ones). bb = building bounds
   *  [x0, z0, x1, z1] so wall textures start at the building corner (facade windows line up across pieces). */
  const quad = (m: SMat, a: V3, b: V3, c: V3, d: V3, col: RGB, uvs?: [number, number][], bb?: number[]) => {
    let n = norm(cross(sub(b, a), sub(d, a)));
    if ((m === 'ground' || m === 'road') && n[1] < 0) { [b, d] = [d, b]; if (uvs) uvs = [uvs[0], uvs[3], uvs[2], uvs[1]]; n = [-n[0], -n[1], -n[2]]; } // flat things face up
    const B = bufs.get(m)!, base = B.verts;
    let org: [number, number] | undefined;
    if (bb) {
      const ax = Math.abs(n[0]), az = Math.abs(n[2]);
      org = [ax > az ? (n[0] > 0 ? -bb[3] : bb[1]) : (n[2] > 0 ? bb[0] : -bb[2]), 0];
    }
    [a, b, c, d].forEach((p, k) => { const [u, v] = uvs ? uvs[k] : planarUV(m, p, n, org); vtx(m, B, p, n, u, v, col); });
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  /** Both sides (inside of the tunnel tube). */
  const quad2 = (m: SMat, a: V3, b: V3, c: V3, d: V3, col: RGB) => { quad(m, a, b, c, d, col); quad(m, d, c, b, a, col); };
  /** Axis-aligned box: side / top materials; skip = faces to leave out (n s e w t b). */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, side: SMat, col: RGB,
    top: SMat = side, opt: { skip?: string; bb?: number[]; topCol?: RGB } = {}) => {
    const sk = opt.skip ?? 'b', bb = opt.bb ?? [x0, z0, x1, z1];
    if (!sk.includes('s')) quad(side, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col, undefined, bb);
    if (!sk.includes('n')) quad(side, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, undefined, bb);
    if (!sk.includes('w')) quad(side, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col, undefined, bb);
    if (!sk.includes('e')) quad(side, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col, undefined, bb);
    if (!sk.includes('t')) quad(top, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], opt.topCol ?? col);
    if (!sk.includes('b')) quad(top, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
  };
  /** Oriented box (centre, yaw around y, pitch around local x, roll around local z). Planar UVs. */
  const obox = (c: V3, half: V3, yaw: number, pitch: number, roll: number, m: SMat, col: RGB) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
    const tf = (x: number, y: number, z: number): V3 => {
      let X = x * cr - y * sr, Y = x * sr + y * cr, Z = z; // roll (z)
      const Y2 = Y * cp - Z * sp, Z2 = Y * sp + Z * cp; Y = Y2; Z = Z2; // pitch (x)
      const X3 = X * cy + Z * sy, Z3 = -X * sy + Z * cy; X = X3; Z = Z3; // yaw (y)
      return [c[0] + X, c[1] + Y, c[2] + Z];
    };
    const [hx, hy, hz] = half;
    const P = (sx: number, sy2: number, sz: number) => tf(sx * hx, sy2 * hy, sz * hz);
    const F: [V3, V3, V3, V3][] = [
      [P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], [P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1)],
      [P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1)], [P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1)],
      [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)], [P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)],
    ];
    for (const f of F) quad(m, f[0], f[1], f[2], f[3], col);
  };
  /** Jittered icosahedron: boulders, rubble chunks. */
  const ICO = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const v: V3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => norm(p as V3));
    const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    return { v, f };
  })();
  const boulder = (c: V3, r: number, m: SMat, col: RGB, flat = 0.75) => {
    const p = ICO.v.map((v) => [c[0] + v[0] * r * (0.75 + R() * 0.5), c[1] + Math.max(v[1] * r * flat * (0.75 + R() * 0.5), -0.2), c[2] + v[2] * r * (0.75 + R() * 0.5)] as V3);
    for (const [a, b, d] of ICO.f) tri(m, p[a], p[b], p[d], col);
  };
  /** Height field over a grid of xs × zs (flat-shaded triangles). Triangles for which skip() is true are left out. */
  const field = (xs: number[], zs: number[], h: (x: number, z: number) => number, m: SMat | ((ny: number, y: number) => SMat), col: (x: number, y: number, z: number, ny: number) => RGB,
    jitter = 0, skip?: (x: number, y: number, z: number) => boolean) => {
    const jr = rng(xs.length * 131 + zs.length);
    const P: V3[][] = zs.map((z, j) => xs.map((x, i) => {
      const edge = i === 0 || j === 0 || i === xs.length - 1 || j === zs.length - 1;
      // jitter only along x near the start rows (z jitter there would fold a steep face over itself)
      const jx = edge ? 0 : (jr() - 0.5) * jitter, jz = edge || j < 4 ? 0 : (jr() - 0.5) * jitter * Math.min(1, (zs[j] - zs[j - 1]) / 4);
      return [x + jx, h(x + jx, z + jz), z + jz] as V3;
    }));
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const a = P[j][i], b = P[j][i + 1], c = P[j + 1][i + 1], d = P[j + 1][i];
      for (const [p, q, r2] of ((i + j) % 2 ? [[a, d, c], [a, c, b]] : [[a, d, b], [b, d, c]]) as [V3, V3, V3][]) {
        const cx = (p[0] + q[0] + r2[0]) / 3, cyy = (p[1] + q[1] + r2[1]) / 3, cz = (p[2] + q[2] + r2[2]) / 3;
        if (skip && skip(cx, cyy, cz)) continue;
        // a triangle that would cut across a corner of the play area is left out
        const kp = [p, q, r2].map(keepOut);
        if ([[0, 1], [1, 2], [2, 0]].some(([u, w]) => !outside((kp[u][0] + kp[w][0]) / 2, (kp[u][2] + kp[w][2]) / 2, 0.02))) continue;
        // grid winding = the surface's outer side (never flipped: a steep face may lean back over itself)
        const n = norm(cross(sub(q, p), sub(r2, p)));
        tri(typeof m === 'function' ? m(n[1], cyy) : m, p, q, r2, col(cx, cyy, cz, Math.abs(n[1])));
      }
    }
  };
  const lin = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
  const cyl = (x: number, z: number, y0: number, y1: number, r0: number, r1: number, seg: number, m: SMat, col: RGB, cap = true) => {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      quad(m, [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0], [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0],
        [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1], [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1], col);
      if (cap && r1 > 0.01) tri(m, [x, y1, z], [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1], [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1], col);
    }
  };

  // ------------------------------------------------------------------ colours
  const CONC: RGB = [1.1, 1.08, 1.04], CONC_D: RGB = [0.86, 0.83, 0.79], SOOT: RGB = [0.62, 0.6, 0.58];
  const ROCK: RGB = [1.12, 1.08, 1.04], GRASS: RGB = [0.7, 1.05, 0.48], RUB: RGB = [1.1, 1.06, 1.0]; // cartoon: textures carry the colour
  const BRICK: RGB = [0.78, 0.5, 0.4], RUST: RGB = [0.72, 0.52, 0.4], METAL: RGB = [0.78, 0.8, 0.82];
  const tint = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

  // ------------------------------------------------------------------ building kits
  /** Apartment block (slices of 3 m along its long axis). damage: roof = broken roofline, corner = one end
   *  collapsed in steps with floor slabs sticking out. Facade windows line up across slices. */
  const apartment = (x0: number, x1: number, z0: number, z1: number, H: number, damage: 'none' | 'roof' | 'cornerLo' | 'cornerHi', seed: number, soot = 1) => {
    const r = rng(seed), alongZ = z1 - z0 >= x1 - x0, L = alongZ ? z1 - z0 : x1 - x0, n = Math.max(1, Math.round(L / 3)), s = L / n;
    const PASTEL: RGB[] = [[1.16, 0.8, 0.62], [1.1, 0.88, 0.7], [1.02, 0.96, 0.9], [1.14, 0.72, 0.56], [0.96, 0.92, 0.88], [1.12, 0.94, 0.74]];
    const col = tint(PASTEL[Math.floor(r() * PASTEL.length)], Math.max(0.85, soot) * (0.95 + r() * 0.1)); // cartoon pastel per building
    const hs: number[] = [];
    for (let k = 0; k < n; k++) {
      let h = H;
      if (damage === 'roof' && r() < 0.28) h = H - 3 * (1 + Math.floor(r() * 3));
      if (damage === 'cornerLo' || damage === 'cornerHi') {
        const e = damage === 'cornerLo' ? k : n - 1 - k, span = Math.min(6, Math.floor(n * 0.4));
        if (e < span) h = Math.max(3, Math.round((H * (0.25 + 0.75 * (e / span)) - r() * 6) / 3) * 3);
      }
      hs.push(h);
    }
    for (let k = 0; k < n; k++) {
      const a = (alongZ ? z0 : x0) + k * s, b = a + s, h = hs[k];
      const first = k === 0, last = k === n - 1;
      // inner slice ends are broken concrete where they are exposed
      const skip = (alongZ ? (first ? '' : 's') + (last ? '' : 'n') : (first ? '' : 'w') + (last ? '' : 'e')) + 'b';
      if (alongZ) box(x0, 0, a, x1, h, b, 'facade', col, 'ground', { skip, bb: [x0, z0, x1, z1], topCol: GRASSTOP });
      else box(a, 0, z0, b, h, z1, 'facade', col, 'ground', { skip, bb: [x0, z0, x1, z1], topCol: GRASSTOP });
      // exposed step to the lower neighbour: broken concrete face + slabs sticking out
      for (const [nb, dir] of [[k - 1, -1], [k + 1, 1]] as [number, number][]) {
        if (nb < 0 || nb >= n || hs[nb] >= h) continue;
        const p = dir < 0 ? a : b, lo = hs[nb];
        if (alongZ) quad('concrete', dir < 0 ? [x1, lo, p] : [x0, lo, p], dir < 0 ? [x0, lo, p] : [x1, lo, p], dir < 0 ? [x0, h, p] : [x1, h, p], dir < 0 ? [x1, h, p] : [x0, h, p], CONC_D);
        else quad('concrete', dir < 0 ? [p, lo, z0] : [p, lo, z1], dir < 0 ? [p, lo, z1] : [p, lo, z0], dir < 0 ? [p, h, z1] : [p, h, z0], dir < 0 ? [p, h, z0] : [p, h, z1], CONC_D);
        for (let y = lo + 3; y < h - 0.5; y += 3) if (r() < 0.55) {
          const out = 0.6 + r() * 1.8, w = alongZ ? (x1 - x0) * (0.4 + r() * 0.5) : (z1 - z0) * (0.4 + r() * 0.5);
          if (alongZ) obox([(x0 + x1) / 2 + (r() - 0.5) * 2, y, p + dir * out / 2], [w / 2, 0.15, out / 2], 0, dir * (r() - 0.3) * 0.3, 0, 'concrete', CONC_D);
          else obox([p + dir * out / 2, y, (z0 + z1) / 2 + (r() - 0.5) * 2], [out / 2, 0.15, w / 2], 0, 0, dir * (r() - 0.3) * 0.3, 'concrete', CONC_D);
        }
      }
      // rooftop: parapet stubs / stairwell box
      if (h === H && r() < 0.12) {
        const cx = alongZ ? (x0 + x1) / 2 : (a + b) / 2, cz = alongZ ? (a + b) / 2 : (z0 + z1) / 2;
        box(cx - 2, h, cz - 1.5, cx + 2, h + 3, cz + 1.5, 'concrete', CONC_D, 'ground', { topCol: GRASSTOP });
      }
      // years of neglect: bushes and the odd young tree on the roof
      if (r() < 0.45) {
        const cx = alongZ ? x0 + 1.5 + r() * (x1 - x0 - 3) : a + s / 2, cz = alongZ ? a + s / 2 : z0 + 1.5 + r() * (z1 - z0 - 3);
        if (r() < 0.25 && Q > 0) tree(cx, cz, h, 3 + r() * 2.5, r); else bush(cx, cz, h, 0.7 + r() * 0.8, r);
      }
    }
    // v1.145.0 Fortnite-style chunky details: parapet lip on every slice, a coloured shop band with roller shutters
    // on the face toward the district, corner pilasters, rooftop water tanks / AC boxes / aerials
    {
      const TRIM: RGB = [1.16, 1.12, 1.04], ACC: RGB[] = [[0.42, 0.78, 0.9], [1.12, 0.6, 0.46], [1.1, 0.9, 0.42], [0.62, 0.9, 0.56], [0.86, 0.66, 1.05]];
      const acc = ACC[Math.floor(r() * ACC.length)];
      const nx = alongZ ? (x0 > 0 ? -1 : 1) : 0, nz = alongZ ? 0 : (z0 > 0 ? -1 : 1);
      for (let k = 0; k < n; k++) {
        const a = (alongZ ? z0 : x0) + k * s, b = a + s, h = hs[k];
        if (alongZ) box(x0 - 0.25, h, a, x1 + 0.25, h + 0.55, b, 'concrete', TRIM, 'ground', { skip: 'b' + (k ? 's' : '') + (k < n - 1 ? 'n' : ''), topCol: GRASSTOP });
        else box(a, h, z0 - 0.25, b, h + 0.55, z1 + 0.25, 'concrete', TRIM, 'ground', { skip: 'b' + (k ? 'w' : '') + (k < n - 1 ? 'e' : ''), topCol: GRASSTOP });
        // shop band: shutter strip (0–3.1 m) + sign band (3.1–3.9 m), 12 cm off the face
        const o = 0.12, fx = nx < 0 ? x0 - o : nx > 0 ? x1 + o : 0, fz = nz < 0 ? z0 - o : nz > 0 ? z1 + o : 0;
        const P = (u: number, y: number): V3 => (alongZ ? [fx, y, u] : [u, y, fz]);
        const strip = (y0: number, y1: number, m: SMat, c: RGB) => (alongZ ? (nx < 0 ? quad(m, P(b, y0), P(a, y0), P(a, y1), P(b, y1), c) : quad(m, P(a, y0), P(b, y0), P(b, y1), P(a, y1), c))
          : (nz < 0 ? quad(m, P(a, y0), P(b, y0), P(b, y1), P(a, y1), c) : quad(m, P(b, y0), P(a, y0), P(a, y1), P(b, y1), c)));
        strip(0.05, 3.1, 'corr', k % 3 === 1 && r() < 0.5 ? [0.36, 0.34, 0.36] : tint(acc, 0.9 + r() * 0.1));
        strip(3.1, 3.9, 'concrete', TRIM);
        // rooftop clutter on full-height slices
        if (h === H && r() < 0.22) {
          const cx = alongZ ? x0 + 2 + r() * (x1 - x0 - 4) : (a + b) / 2, cz = alongZ ? (a + b) / 2 : z0 + 2 + r() * (z1 - z0 - 4), yy = h + 0.55;
          if (r() < 0.5) { // water tank on legs
            for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(cx + lx * 1.1 - 0.12, yy, cz + lz * 1.1 - 0.12, cx + lx * 1.1 + 0.12, yy + 2, cz + lz * 1.1 + 0.12, 'metal', [0.5, 0.46, 0.44]);
            cyl(cx, cz, yy + 2, yy + 4.6, 1.5, 1.5, Q === 0 ? 8 : 12, 'corr', tint(acc, 1.05), false);
            cyl(cx, cz, yy + 4.6, yy + 5.6, 1.6, 0.15, Q === 0 ? 8 : 12, 'roofc', [1.1, 0.5, 0.4]);
          } else { // AC boxes + an aerial
            box(cx - 0.8, yy, cz - 0.6, cx + 0.8, yy + 1.1, cz + 0.6, 'metal', [0.9, 0.92, 0.94]);
            box(cx + 1.4, yy, cz - 0.5, cx + 2.6, yy + 0.9, cz + 0.5, 'metal', [0.86, 0.88, 0.9]);
            obox([cx - 1.6, yy + 2.5, cz], [0.06, 2.5, 0.06], 0, 0, (r() - 0.5) * 0.4, 'metal', [0.4, 0.4, 0.42]);
          }
        }
      }
      // a torn red banner or two on the face toward the district
      for (let bn = 0; bn < (L > 30 ? 2 : 1); bn++) {
        if (r() > 0.7) continue;
        const i = Math.floor(r() * n), hh = hs[i];
        if (hh < 11) continue;
        const u = (alongZ ? z0 : x0) + (i + 0.5) * s, y1 = Math.min(hh - 1.2, 13);
        banner(alongZ ? (nx < 0 ? x0 : x1) : u, y1, alongZ ? u : (nz < 0 ? z0 : z1), nx, nz, 2.4, 5, seed * 7 + bn);
      }
      // corner pilasters at both ends (all the way up the end slices)
      for (const [e, k] of [[0, 0], [1, n - 1]] as [number, number][]) {
        const p = (alongZ ? (e ? z1 : z0) : (e ? x1 : x0)), w = 0.7, hh = hs[k] + 0.55;
        for (const side of [0, 1]) {
          const q = alongZ ? (side ? x1 : x0) : (side ? z1 : z0);
          if (alongZ) box(q - w / 2 - 0.05, 0, p - w / 2 - 0.05, q + w / 2 + 0.05, hh + 0.1, p + w / 2 + 0.05, 'concrete', TRIM);
          else box(p - w / 2 - 0.05, 0, q - w / 2 - 0.05, p + w / 2 + 0.05, hh + 0.1, q + w / 2 + 0.05, 'concrete', TRIM);
        }
      }
    }
    // ivy climbing the face that looks at the district
    {
      const nx = alongZ ? (x0 > 0 ? -1 : 1) : 0, nz = alongZ ? 0 : (z0 > 0 ? -1 : 1), fx = nx < 0 ? x0 : x1, fz = nz < 0 ? z0 : z1;
      for (let k = 0; k < Math.max(1, Math.round(L / 10)); k++) {
        const t = 1 + r() * (L - 2), i = Math.min(n - 1, Math.floor(t / s)), hh = hs[i] * (0.35 + r() * 0.5);
        ivy(alongZ ? fx : x0 + t, alongZ ? z0 + t : fz, nx, nz, 0, hh, r);
      }
    }
    // rubble at the foot of a collapsed end
    if (damage === 'cornerLo' || damage === 'cornerHi') {
      const ex = alongZ ? (x0 + x1) / 2 : damage === 'cornerLo' ? x0 : x1, ez = alongZ ? (damage === 'cornerLo' ? z0 : z1) : (z0 + z1) / 2;
      for (let k = 0; k < 7; k++) boulder([ex + (r() - 0.5) * 12, 0, ez + (r() - 0.5) * 12], 1.2 + r() * 2.2, 'rock', RUB, 0.6);
    }
  };
  /** Ruined building: shell walls broken into 3 m pieces of random height, leaning slabs, rubble inside. */
  const ruin = (x0: number, x1: number, z0: number, z1: number, Hmax: number, seed: number) => {
    const r = rng(seed), t = 0.45;
    const RUIN: RGB[] = [[1.16, 0.8, 0.62], [1.1, 0.88, 0.7], [1.02, 0.96, 0.9], [1.14, 0.72, 0.56], [0.96, 0.92, 0.88]], wallCol = RUIN[Math.floor(r() * RUIN.length)];
    const wallRun = (ax: number, az: number, bx: number, bz: number) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3));
      for (let k = 0; k < n; k++) {
        const f0 = k / n, f1 = (k + 1) / n, h = r() < 0.18 ? 0 : Math.max(1, Math.round((Hmax * (0.35 + r() * 0.65)) / 1.5) * 1.5);
        if (!h) continue;
        const px0 = ax + (bx - ax) * f0, pz0 = az + (bz - az) * f0, px1 = ax + (bx - ax) * f1, pz1 = az + (bz - az) * f1;
        box(Math.min(px0, px1) - (az === bz ? 0 : t), 0, Math.min(pz0, pz1) - (ax === bx ? 0 : t), Math.max(px0, px1) + (az === bz ? 0 : t), h, Math.max(pz0, pz1) + (ax === bx ? 0 : t), 'facade', tint(wallCol, 0.94 + r() * 0.08), 'ground', { bb: [x0, z0, x1, z1], topCol: GRASSTOP });
      }
    };
    wallRun(x0, z0, x1, z0); wallRun(x0, z1, x1, z1); wallRun(x0, z0, x0, z1); wallRun(x1, z0, x1, z1);
    // collapsed floor slabs leaning against the walls
    const nS = 2 + Math.floor(r() * 3);
    for (let k = 0; k < nS; k++) {
      const w = 4 + r() * 6, l = 5 + r() * 7, cx = x0 + 2 + r() * (x1 - x0 - 4), cz = z0 + 2 + r() * (z1 - z0 - 4);
      obox([cx, l * 0.32, cz], [w / 2, 0.18, l / 2], r() * Math.PI, 0.45 + r() * 0.5, (r() - 0.5) * 0.3, 'concrete', CONC_D);
    }
    for (let k = 0; k < 5; k++) boulder([x0 + r() * (x1 - x0), 0, z0 + r() * (z1 - z0)], 1.4 + r() * 2.4, 'rock', RUB, 0.55);
    // nature took the inside back
    for (let k = 0; k < 4; k++) bush(x0 + 1.5 + r() * (x1 - x0 - 3), z0 + 1.5 + r() * (z1 - z0 - 3), 0, 1 + r() * 1.2, r);
    if (Q > 0) tree(x0 + 2 + r() * (x1 - x0 - 4), z0 + 2 + r() * (z1 - z0 - 4), 0, 7 + r() * 5, r);
    ivy(x0 + 2 + r() * (x1 - x0 - 4), z1 + t, 0, 1, 0, Hmax * 0.5, r);
  };
  /** Rubble mound (height field dome with noise). */
  const mound = (cx: number, cz: number, rx: number, rz: number, h: number, seed: number, clipInner = true) => {
    const nz = noise2(seed), N = Q === 0 ? 6 : 9;
    field(lin(cx - rx, cx + rx, N), lin(cz - rz, cz + rz, N), (x, z) => {
      const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
      const base = Math.max(0, 1 - d * d);
      let y = h * base * (0.7 + nz(x * 0.35, z * 0.35) * 0.6);
      if (clipInner && !outside(x, z)) y = 0; // keep it off the play area
      return y;
    }, 'rock', (_x, y) => tint(RUB, 0.85 + Math.min(0.15, y * 0.03)), 0, (x, y, z) => (clipInner && !outside(x, z, -0.01)) || y < 0.02);
  };
  const outside = (x: number, z: number, eps = 0) => Math.abs(x) >= HW - eps || Math.abs(z) >= HD - eps;
  /** Concrete road barrier (jersey block) along x or z. */
  let jN = 0;
  const jersey = (x: number, z: number, alongX: boolean, len = 3) => {
    const hx = alongX ? len / 2 : 0.35, hz = alongX ? 0.35 : len / 2;
    box(x - hx, 0, z - hz, x + hx, 0.95, z + hz, 'concrete', (jN++ % 2) ? [1.14, 0.46, 0.4] : [1.18, 1.14, 1.06]);
  };
  /** Wrecked car / truck (body + cabin), optionally tipped over. */
  const wreck = (x: number, z: number, yaw: number, kind: 'car' | 'truck' | 'bus', tip = 0) => {
    const col: RGB = kind === 'bus' ? [0.75, 0.62, 0.38] : kind === 'truck' ? RUST : [0.55 + R() * 0.2, 0.5, 0.45];
    const [L, W, Hh] = kind === 'bus' ? [11, 2.5, 3.0] : kind === 'truck' ? [8, 2.4, 3.2] : [4.2, 1.8, 1.0];
    obox([x, (tip ? W / 2 : Hh / 2 + 0.25), z], [L / 2, tip ? W / 2 : Hh / 2, tip ? Hh / 2 : W / 2], yaw, 0, 0, 'metal', col);
    if (kind === 'car') obox([x, tip ? W / 2 : 1.55, z], [1.2, 0.35, 0.8], yaw, 0, 0, 'metal', tint(col, 0.75));
  };
  const pine = (x: number, z: number, y: number, h: number) => {
    const col: RGB = [0.32, 0.4, 0.3];
    cyl(x, z, y - 0.5, y + h * 0.25, 0.25, 0.2, 4, 'rock', [0.45, 0.38, 0.32], false);
    cyl(x, z, y + h * 0.15, y + h * 0.7, h * 0.2, h * 0.08, 6, 'rock', col);
    cyl(x, z, y + h * 0.5, y + h, h * 0.14, 0.02, 6, 'rock', tint(col, 1.08));
  };

  // ------------------------------------------------------------------ overgrowth kit (v1.143.0, Dainis: "an abandoned world left
  // for years" — grass on roofs and containers, ivy, bushes, trees growing out of the rubble; bright cartoon colours)
  const LEAF: RGB[] = [[0.56, 0.92, 0.34], [0.46, 0.84, 0.3], [0.66, 0.96, 0.38], [0.4, 0.76, 0.3]];
  const leafCol = (r: () => number, k = 1): RGB => tint(LEAF[Math.floor(r() * LEAF.length)], (0.92 + r() * 0.16) * k);
  const GRASSTOP: RGB = [0.92, 1.12, 0.78];
  /** Jittered icosahedron with its own radii (rx, ry, rz) — leafy clumps, ivy pads, rubble. */
  const blob = (c: V3, rad: V3, m: SMat, col: RGB, r: () => number = R) => {
    const p = ICO.v.map((v) => { const j = 0.78 + r() * 0.44; return [c[0] + v[0] * rad[0] * j, c[1] + v[1] * rad[1] * j, c[2] + v[2] * rad[2] * j] as V3; });
    for (const [a, b, d] of ICO.f) tri(m, p[a], p[b], p[d], col);
  };
  /** Cartoon tree: tapered trunk + 2–4 round leafy clumps. */
  const tree = (x: number, z: number, y: number, h: number, r: () => number = R) => {
    const bark: RGB = [0.62, 0.42, 0.3];
    cyl(x, z, y - 0.4, y + h * 0.55, h * 0.06, h * 0.035, Q === 0 ? 5 : 7, 'rock', bark, false);
    const g = leafCol(r), n = Q === 0 ? 2 : 3 + Math.floor(r() * 2);
    blob([x, y + h * 0.7, z], [h * 0.3, h * 0.24, h * 0.3], 'leaf', g, r);
    for (let k = 1; k < n; k++) { const a = r() * 6.28, d = h * 0.2; blob([x + Math.cos(a) * d, y + h * (0.55 + r() * 0.3), z + Math.sin(a) * d], [h * 0.2, h * 0.17, h * 0.2], 'leaf', tint(g, 0.9 + r() * 0.2), r); }
  };
  const bush = (x: number, z: number, y: number, s: number, r: () => number = R) => blob([x, y + s * 0.35, z], [s, s * 0.7, s * (0.8 + r() * 0.4)], 'leaf', leafCol(r), r);
  /** Ivy climbing a wall: pads stacked up the face (n = outward normal on x or z), thinner near the top. */
  const ivy = (x: number, z: number, nx: number, nz: number, y0: number, h: number, r: () => number = R) => {
    const g = leafCol(r, 0.9);
    let o = 0;
    for (let y = y0 + 0.5; y < y0 + h; y += 0.75 + r() * 0.3) {
      const w = 1.5 * (1 - 0.5 * (y - y0) / h) + r() * 0.5; o += (r() - 0.5) * 0.7;
      blob([x + nx * 0.1 + nz * o, y, z + nz * 0.1 + nx * o], [Math.abs(nx) ? 0.16 : w, 0.75 + r() * 0.25, Math.abs(nz) ? 0.16 : w], 'leaf', tint(g, 0.92 + r() * 0.14), r);
      if (r() < 0.35) { const sd = (r() < 0.5 ? -1 : 1) * (w + 0.4); blob([x + nx * 0.1 + nz * (o + sd), y - 0.2, z + nz * 0.1 + nx * (o + sd)], [Math.abs(nx) ? 0.14 : 0.7, 0.55, Math.abs(nz) ? 0.14 : 0.7], 'leaf', tint(g, 0.95), r); }
    }
  };
  /** Old shipping container (corrugated, painted) with a grass mat + weeds growing on the roof. */
  const CONT: RGB[] = [[1.1, 0.5, 0.42], [0.46, 0.72, 1.1], [0.5, 0.92, 0.6], [1.15, 0.88, 0.4], [0.92, 0.6, 1.0]];
  const container = (x: number, y: number, z: number, yaw: number, r: () => number = R, grass = true) => {
    const col = tint(CONT[Math.floor(r() * CONT.length)], 0.92 + r() * 0.1);
    obox([x, y + 1.3, z], [3.05, 1.3, 1.22], yaw, 0, 0, 'corr', col);
    if (!grass) return;
    obox([x, y + 2.66, z], [2.9, 0.08, 1.12], yaw, 0, 0, 'ground', GRASSTOP);
    for (let k = 0; k < 2 + Math.floor(r() * 2); k++) { const a = (r() - 0.5) * 4.6; bush(x + Math.cos(yaw) * a, z - Math.sin(yaw) * a, y + 2.7, 0.5 + r() * 0.5, r); }
    if (r() < 0.5) ivy(x + Math.sin(yaw) * 1.25, z + Math.cos(yaw) * 1.25, Math.sin(yaw), Math.cos(yaw), y, 2.4, r);
  };
  /** Overgrown rubble embankment right outside the line, unbroken from corner to corner (no holes to look through).
   *  side S/E/W; gap(s) = 0 where a road leaves the district. Grass on the gentle slopes, rubble on the steep ones. */
  const bermN = noise1(501), bermN2 = noise1(502);
  const bermAt = (side: 'S' | 'E' | 'W', x: number, z: number, gap: (s: number) => number, Hk = 1) => {
    const d = side === 'S' ? -HD - z : side === 'E' ? x - HW : -HW - x, sAlong = side === 'S' ? x : z;
    if (d <= 0.02) return 0;
    // v1.145.1 corners: each bank runs on past the corner and slopes down to nothing at its ends (no cut-off walls)
    const [a0, a1] = side === 'S' ? [-HW - 18, HW + 18] : [-HD - 18, HD + 8], ends = sstep(a0, a0 + 6, sAlong) * sstep(a1, a1 - 6, sAlong);
    const H = (2.9 + bermN(sAlong / 11 + (side === 'S' ? 0 : side === 'E' ? 50 : 90)) * 2.2 + bermN2(sAlong / 3.3) * 0.5) * gap(sAlong) * Hk * ends;
    return H * sstep(0.7, 5.2, d) * (1 - sstep(6.2, 11.5, d)); // gentle grassy front to the district, back slope down behind
  };
  const berm = (side: 'S' | 'E' | 'W', gap: (s: number) => number, Hk = 1) => {
    const L = side === 'S' ? HW + 18 : HD + 18, along = lin(-L, side === 'S' ? L : HD + 8, Q === 0 ? 64 : 120), deep = [0, 0.7, 1.5, 2.4, 3.4, 4.6, 6, 7.6, 9.4, 11.6];
    const xs = side === 'S' ? along : side === 'E' ? deep.map((d) => HW + d) : deep.map((d) => -HW - d).reverse();
    const zs = side === 'S' ? deep.map((d) => -HD - d).reverse() : along;
    const hf = (x: number, z: number) => bermAt(side, x, z, gap, Hk);
    field(xs, zs, hf, (ny) => (ny > 0.4 ? 'ground' : 'rock'), (_x, y, _z, ny) => (ny > 0.4 ? tint(GRASSTOP, 0.9 + Math.min(0.1, y * 0.025)) : tint(RUB, 0.9 + y * 0.02)), 0.6,
      (_x, y) => y < 0.02);
    // what grows and lies on it: bushes, young trees, broken slabs, a rusty drum now and then
    const r = rng(side === 'S' ? 601 : side === 'E' ? 602 : 603);
    for (let a = -L + 3; a < (side === 'S' ? L : HD) - 3; a += 3.5 + r() * 4) {
      const d = 2.4 + r() * 4.2, x = side === 'S' ? a : side === 'E' ? HW + d : -HW - d, z = side === 'S' ? -HD - d : a, y = hf(x, z);
      if (y < 0.8) continue;
      const k = r();
      if (k < 0.5) bush(x, z, y - 0.2, 0.8 + r() * 0.9, r);
      else if (k < 0.66 && Q > 0) tree(x, z, y - 0.3, 4 + r() * 3.5, r);
      else if (k < 0.82) obox([x, y + 0.1, z], [1 + r() * 1.2, 0.16, 0.8 + r() * 0.6], r() * 3, (r() - 0.5) * 0.6, (r() - 0.5) * 0.5, 'concrete', CONC_D);
      else cyl(x, z, y - 0.4, y + 0.6, 0.32, 0.32, 7, 'metal', tint(CONT[Math.floor(r() * CONT.length)], 0.85));
    }
  };

  // ------------------------------------------------------------------ v1.145.0 (Dainis's reference pictures): torn red banners
  // with a white gear emblem, sandbag piles, wooden watchtowers
  /** Banner hanging on a wall: n = outward normal (x or z), top centre at (x, y1, z), tattered bottom, gear emblem. */
  const banner = (x: number, y1: number, z: number, nx: number, nz: number, w: number, h: number, seed: number) => {
    const r = rng(seed), U: V3 = [nz, 0, -nx], off = 0.16;
    const P = (u: number, y: number, o = off): V3 => [x + U[0] * u + nx * o, y, z + U[2] * u + nz * o];
    const red: RGB = tint([1.1, 0.32, 0.28], 0.92 + r() * 0.1), yb = y1 - h + 0.7;
    box(Math.min(P(-w / 2 - 0.3, 0, off + 0.05)[0], P(w / 2 + 0.3, 0, off + 0.05)[0]) - (nx ? 0.05 : 0), y1, Math.min(P(-w / 2 - 0.3, 0, off + 0.05)[2], P(w / 2 + 0.3, 0, off + 0.05)[2]) - (nz ? 0.05 : 0),
      Math.max(P(-w / 2 - 0.3, 0, off + 0.05)[0], P(w / 2 + 0.3, 0, off + 0.05)[0]) + (nx ? 0.05 : 0), y1 + 0.14, Math.max(P(-w / 2 - 0.3, 0, off + 0.05)[2], P(w / 2 + 0.3, 0, off + 0.05)[2]) + (nz ? 0.05 : 0), 'wood', [0.8, 0.56, 0.4]);
    quad('glow', P(-w / 2, yb), P(w / 2, yb), P(w / 2, y1), P(-w / 2, y1), red);
    const n = 5, du = w / n;
    for (let k = 0; k < n; k++) { const u0 = -w / 2 + k * du; tri('glow', P(u0, yb), P(u0 + du * (0.3 + r() * 0.4), yb - 0.4 - r() * 0.5), P(u0 + du, yb), red); }
    // gear: white disc with 8 teeth and a red hub
    const cy = y1 - h * 0.42, R0 = w * 0.26, W: RGB = [1.22, 1.18, 1.1], o2 = off + 0.015;
    for (let k = 0; k < 16; k++) { const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2; tri('glow', P(0, cy, o2), P(Math.cos(a0) * R0, cy + Math.sin(a0) * R0, o2), P(Math.cos(a1) * R0, cy + Math.sin(a1) * R0, o2), W); }
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), t0 = R0 * 0.95, t1 = R0 * 1.32, hw = R0 * 0.2;
      quad('glow', P(ca * t0 + sa * hw, cy + sa * t0 - ca * hw, o2), P(ca * t1 + sa * hw, cy + sa * t1 - ca * hw, o2), P(ca * t1 - sa * hw, cy + sa * t1 + ca * hw, o2), P(ca * t0 - sa * hw, cy + sa * t0 + ca * hw, o2), W); }
    for (let k = 0; k < 12; k++) { const a0 = (k / 12) * Math.PI * 2, a1 = ((k + 1) / 12) * Math.PI * 2, rr = R0 * 0.38, o3 = off + 0.03; tri('glow', P(0, cy, o3), P(Math.cos(a0) * rr, cy + Math.sin(a0) * rr, o3), P(Math.cos(a1) * rr, cy + Math.sin(a1) * rr, o3), red); }
  };
  const SAND: RGB = [1.15, 0.98, 0.72];
  /** Pile of sandbags (rows of flattened rounded bags) along yaw. */
  const sandbags = (x: number, z: number, yaw: number, len: number, rows: number, seed: number) => {
    const r = rng(seed), cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (let j = 0; j < rows; j++) for (let u = -len / 2 + 0.4 + (j % 2) * 0.35; u < len / 2 - 0.3; u += 0.72) {
      const uu = u + (r() - 0.5) * 0.08; blob([x + cy * uu, 0.14 + j * 0.25, z - sy * uu], [0.4, 0.15, 0.27], 'concrete', tint(SAND, 0.92 + r() * 0.12), r);
    }
  };
  /** Wooden watchtower: 4 legs with X braces, a railed platform, a little hut with a pointed roof, a floodlight. */
  const watchTower = (x: number, z: number, y: number, h: number, yaw: number) => {
    const W: RGB = [0.86, 0.6, 0.42], Wd: RGB = [0.7, 0.48, 0.34];
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) obox([x + lx * 1.9, y + h / 2 - 0.5, z + lz * 1.9], [0.2, h / 2 + 0.5, 0.2], 0, lz * 0.05, -lx * 0.05, 'wood', W);
    for (const f of [0.3, 0.65]) for (const [a, b] of [[-1, 1], [1, -1]]) { obox([x, y + h * f, z + a * 1.95], [1.9, 0.1, 0.09], 0, 0, b * 0.55, 'wood', Wd); obox([x + a * 1.95, y + h * f, z], [0.09, 0.1, 1.9], 0, b * 0.55, 0, 'wood', Wd); }
    box(x - 2.6, y + h, z - 2.6, x + 2.6, y + h + 0.3, z + 2.6, 'wood', W);
    for (const [a, b, c, d] of [[-2.55, -2.55, 2.55, -2.4], [-2.55, 2.4, 2.55, 2.55], [-2.55, -2.4, -2.4, 2.4], [2.4, -2.4, 2.55, 2.4]] as number[][]) box(x + a, y + h + 0.3, z + b, x + c, y + h + 1.3, z + d, 'wood', Wd);
    box(x - 1.6, y + h + 0.3, z - 1.6, x + 1.6, y + h + 2.8, z + 1.6, 'wood', W, 'wood', { skip: 'b' });
    cyl(x, z, y + h + 2.8, y + h + 4.6, 3.0, 0.2, 4, 'roofc', [0.86, 0.5, 0.36]);
    box(x + 1.7, y + h + 2.2, z - 0.3, x + 2.2, y + h + 2.6, z + 0.3, 'glow', [1.3, 1.25, 1.05]); // floodlight
  };

  // ------------------------------------------------------------------ Fortnite-style landmarks (v1.145.0): water towers,
  // torn billboards, leaning lamp posts and road signs — chunky, bright, a bit broken, overgrown
  const waterTower = (x: number, z: number, h: number, col: RGB, seed: number) => {
    const r = rng(seed), lean = (r() - 0.5) * 0.06;
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) obox([x + lx * 2.6, h / 2, z + lz * 2.6], [0.28, h / 2, 0.28], 0, lz * 0.07 + lean, -lx * 0.07, 'metal', [0.55, 0.5, 0.48]);
    for (const f of [0.35, 0.7]) { const y = h * f, w = 2.6 * (1 - f * 0.08); box(x - w, y, z - w - 0.15, x + w, y + 0.25, z - w + 0.15, 'metal', [0.5, 0.46, 0.44]); box(x - w, y, z + w - 0.15, x + w, y + 0.25, z + w + 0.15, 'metal', [0.5, 0.46, 0.44]); }
    box(x - 3.6, h - 0.3, z - 3.6, x + 3.6, h, z + 3.6, 'metal', [0.6, 0.56, 0.52]);
    cyl(x, z, h, h + 6, 3.4, 3.4, Q === 0 ? 10 : 16, 'corr', col, false);
    for (const y of [h + 1.6, h + 4.2]) cyl(x, z, y, y + 0.35, 3.5, 3.5, Q === 0 ? 10 : 16, 'metal', [0.5, 0.46, 0.44], false);
    cyl(x, z, h + 6, h + 8.4, 3.7, 0.3, Q === 0 ? 10 : 16, 'roofc', [1.1, 0.48, 0.38]);
    bush(x + 2.2, z + 1.6, h + 6.8, 1.1, r); // something grows on top
    for (let k = 0; k < 3; k++) blob([x + (r() - 0.5) * 6, 1.4, z + (r() - 0.5) * 6], [1.3, 1.8, 1.3], 'leaf', leafCol(r), r);
  };
  const billboard = (x: number, z: number, yaw: number, seed: number, by = 0) => {
    const r = rng(seed), W = 12, Hh = 6, y0 = 6 + by, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const W2 = (u: number, y: number, d = 0): V3 => [x + cy * u + sy * d, y, z - sy * u + cy * d]; // d = toward the viewer side (local +z)
    for (const u of [-3.6, 3.6]) obox([x + cy * u - sy * 0.6, (by - 1 + y0 + 0.5) / 2, z - sy * u - cy * 0.6], [0.3, (y0 + 1.5 - by) / 2, 0.3], yaw, 0, 0, 'metal', [0.5, 0.46, 0.44]);
    obox([x - sy * 0.55, y0 + Hh / 2, z - cy * 0.55], [W / 2 + 0.35, Hh / 2 + 0.35, 0.25], yaw, 0, 0, 'concrete', [1.12, 1.08, 1.0]); // frame
    obox([x - sy * 0.6, y0 - 0.2, z - cy * 0.6], [W / 2 + 0.3, 0.12, 0.9], yaw, 0, 0, 'metal', [0.5, 0.46, 0.44]); // catwalk
    // the poster, in torn panels (some missing → the frame shows through)
    const BG: RGB[] = [[1.15, 0.74, 0.4], [0.5, 0.82, 1.1], [1.1, 0.56, 0.62], [0.62, 0.95, 0.62]], bg = BG[Math.floor(r() * BG.length)];
    const pan = (u0: number, u1: number, v0: number, v1: number, c: RGB, d: number) => quad('glow', W2(u0, y0 + v0, d), W2(u1, y0 + v0, d), W2(u1, y0 + v1, d), W2(u0, y0 + v1, d), c);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { if (r() < 0.16) continue; pan(-W / 2 + i * 3, -W / 2 + (i + 1) * 3, j * 3, (j + 1) * 3, tint(bg, 0.96 + r() * 0.08), -0.28); }
    // a big cartoon sun + a few chunky stripes (no words)
    const sx = -2.5, syy = y0 + 3.4, R0 = 1.7;
    for (let k = 0; k < 14; k++) { const a0 = (k / 14) * Math.PI * 2, a1 = ((k + 1) / 14) * Math.PI * 2; tri('glow', [x + cy * sx - sy * -0.25, syy, z - sy * sx - cy * -0.25], [x + cy * (sx + Math.cos(a0) * R0) - sy * -0.25, syy + Math.sin(a0) * R0, z - sy * (sx + Math.cos(a0) * R0) - cy * -0.25], [x + cy * (sx + Math.cos(a1) * R0) - sy * -0.25, syy + Math.sin(a1) * R0, z - sy * (sx + Math.cos(a1) * R0) - cy * -0.25], [1.25, 1.12, 0.5]); }
    for (let k = 0; k < 3; k++) pan(0.4, 5.2 - k * 0.9, 3.8 - k * 1.1, 4.4 - k * 1.1, k ? [1.2, 1.16, 1.08] : [0.32, 0.3, 0.38], -0.25);
    for (let k = 0; k < 3; k++) blob([x + cy * (r() - 0.5) * 9 - sy * 0.4, y0 + 0.6, z - sy * (r() - 0.5) * 9 - cy * 0.4], [0.9, 1.2, 0.5], 'leaf', leafCol(r), r); // vines up the frame
  };
  const leanLamp = (x: number, z: number, yaw: number, tilt: number) => {
    obox([x + Math.sin(yaw) * Math.sin(tilt) * 3.5, 3.5 * Math.cos(tilt), z + Math.cos(yaw) * Math.sin(tilt) * 3.5], [0.12, 3.5, 0.12], yaw, tilt, 0, 'metal', [0.3, 0.6, 0.62]);
    const tx = x + Math.sin(yaw) * Math.sin(tilt) * 7, ty = 7 * Math.cos(tilt), tz = z + Math.cos(yaw) * Math.sin(tilt) * 7;
    obox([tx, ty, tz], [0.35, 0.22, 0.7], yaw, tilt, 0, 'metal', [0.3, 0.6, 0.62]);
  };
  const roadSign = (x: number, z: number, yaw: number, tilt: number, seed: number) => {
    const r = rng(seed), cols: RGB[] = [[1.15, 0.36, 0.3], [1.2, 0.9, 0.3], [0.36, 0.62, 1.1]];
    obox([x + Math.sin(yaw) * Math.sin(tilt) * 1.4, 1.4 * Math.cos(tilt), z + Math.cos(yaw) * Math.sin(tilt) * 1.4], [0.06, 1.4, 0.06], yaw, tilt, 0, 'metal', [0.55, 0.56, 0.58]);
    obox([x + Math.sin(yaw) * Math.sin(tilt) * 2.9, 2.9 * Math.cos(tilt), z + Math.cos(yaw) * Math.sin(tilt) * 2.9], [0.55, 0.55, 0.04], yaw, tilt, Math.PI / 4 * (r() < 0.5 ? 1 : 0), 'glow', cols[Math.floor(r() * cols.length)]);
  };

  // ================================================================== NORTH: cliff
  {
    const hn = noise1(31), hn2 = noise1(32), j2 = noise2(33);
    const xs = lin(-260, 260, Q === 0 ? 48 : 72);
    const zs = [HD, HD + 0.6, HD + 2, HD + 4.5, HD + 8, HD + 13, HD + 20, HD + 30, HD + 45, HD + 65, HD + 95, HD + 140, HD + 200];
    const cliffH = (x: number) => 44 + hn(x / 38) * 26 + hn2(x / 11) * 8;
    const heightAt = (x: number, z: number) => {
      const dz = z - HD;
      if (dz <= 0.01) return 0;
      const H = cliffH(x);
      const prof = dz < 0.7 ? 0.32 * (dz / 0.7) : 0.32 + 0.68 * sstep(0, 1, (dz - 0.7) / 13);
      return H * prof + Math.max(0, dz - 22) * 0.16 + (j2(x / 9, z / 9) - 0.5) * (dz > 1 ? 5 : 0);
    };
    field(xs, zs, heightAt, 'rock', (_x, y, _z, ny) => {
      const g = sstep(0.8, 0.93, ny) * sstep(25, 40, y); // grass only on the gentle top
      // vertical streaks + horizontal strata so the wall doesn't look like one painted sheet
      const k = (0.84 + hn(_x / 13 + 40) * 0.22) * (0.94 + 0.06 * Math.sin(y * 0.45 + hn2(_x / 30) * 3));
      return mix(tint(ROCK, k * (0.92 - (y < 6 ? 0.1 : 0) + Math.min(0.12, y * 0.002))), GRASS, g);
    }, 2.2);
    // boulders at the foot (all beyond the line)
    for (let k = 0; k < 26; k++) { const x = -150 + R() * 300, z = HD + 1.5 + R() * 3.5; boulder([x, 0, z], 0.8 + R() * 1.8, 'rock', ROCK, 0.7); }
    // rock fall where the main road meets the cliff
    for (let k = 0; k < 9; k++) boulder([(R() - 0.5) * 14, 0, HD + 1.6 + R() * 4], 1.2 + R() * 2, 'rock', ROCK, 0.8);
    // pines on top (sparse)
    if (Q > 0) for (let k = 0; k < 60; k++) {
      const x = -200 + R() * 400, z = HD + 26 + R() * 150, y = heightAt(x, z);
      pine(x, z, y, 7 + R() * 7);
    }
    // ivy pouring over the cliff edge, wooden watchtowers on the top
    { const r = rng(811); for (let k = 0; k < (Q === 0 ? 10 : 22); k++) {
      const x = -150 + r() * 300, zt = HD + 13 + r() * 4, yt = heightAt(x, zt) - 1, g = leafCol(r, 0.95), len = 8 + r() * 16;
      for (let y = yt; y > Math.max(2, yt - len); y -= 2) { const zz = HD + 1.2 + (y / yt) * 9 + (r() - 0.5); blob([x + (r() - 0.5) * 1.5, y, zz], [1.6 + r() * 1.4, 1.5, 0.9], 'leaf', tint(g, 0.9 + r() * 0.15), r); }
    } }
    for (const [tx, tz, yaw] of [[-34, HD + 30, 0.3], [62, HD + 34, -0.2], [-96, HD + 36, 0.1]] as [number, number, number][]) watchTower(tx, tz, heightAt(tx, tz) - 0.6, 9, yaw);
    // radio mast on the ridge (+ red warning light)
    const mx = 38, mz = HD + 48, my = heightAt(mx, mz) - 1, mh = 34;
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const b0: V3 = [mx + sx * 2.4, my, mz + sz * 2.4], b1: V3 = [mx + sx * 0.35, my + mh, mz + sz * 0.35];
      obox([(b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, (b0[2] + b1[2]) / 2], [0.12, mh / 2, 0.12], 0, -sz * Math.atan2(2.05, mh), sx * Math.atan2(2.05, mh), 'metal', [0.35, 0.33, 0.32]);
    }
    for (let y = 4; y < mh; y += 5) { const w = 2.4 - (2.05 * y) / mh; box(mx - w, my + y, mz - w, mx + w, my + y + 0.25, mz + w, 'metal', [0.35, 0.33, 0.32]); }
    boulder([mx, my + mh + 0.5, mz], 0.45, 'glow', [1, 0.15, 0.1], 1);
  }

  // ================================================================== EAST: apartment blocks
  {
    const x0 = HW + 3;
    apartment(x0, x0 + 15, -99, -63, 33, 'roof', 101);
    apartment(x0, x0 + 18, -54, -12, 27, 'cornerHi', 102, 0.92);
    apartment(x0, x0 + 15, 15, 57, 42, 'cornerLo', 103);
    apartment(x0, x0 + 18, 66, 99, 30, 'roof', 104, 0.95);
    // second row (taller, behind a street at x≈HW+30)
    apartment(x0 + 34, x0 + 52, -96, -48, 54, 'roof', 105, 0.9);
    apartment(x0 + 34, x0 + 50, -36, -12, 39, 'cornerHi', 106, 0.88);
    apartment(x0 + 34, x0 + 52, 18, 60, 60, 'roof', 107, 0.9);
    apartment(x0 + 34, x0 + 50, 72, 108, 45, 'cornerLo', 108, 0.92);
    // gaps between near blocks: low ruins + rubble right on the line
    ruin(x0, x0 + 14, -62, -55, 9, 110); ruin(x0, x0 + 12, 58, 65, 8, 111);
    mound(HW + 3, -58.5, 5, 6, 4.2, 112); mound(HW + 3, 61.5, 5, 6, 4, 113);
    // the east road leaves the district between E2 and E3: low barricade of blocks, a bus and rubble
    for (let z = -11; z <= 14; z += 3.2) if (Math.abs(z - 3) > 2.5) jersey(HW + 0.36, z, false, 3);
    wreck(HW + 6, 0.5, Math.PI / 2 + 0.25, 'bus', 1);
    sandbags(HW + 1.8, -12.6, Math.PI / 2, 3, 3, 804); sandbags(HW + 1.9, 15.4, Math.PI / 2 + 0.2, 2.6, 2, 805);
    mound(HW + 2.5, -8.5, 3.5, 4, 2.2, 114); mound(HW + 2.5, 12.5, 3.5, 3.5, 2.4, 115);
    wreck(HW + 14, -6, 0.5, 'car'); wreck(HW + 22, 9, -0.3, 'car', 1);
    // rubble + wrecks along the foot of the blocks
    berm('E', (zz) => sstep(1, 4.5, Math.max(-12 - zz, zz - 15)), 0.8);
    waterTower(HW + 24.5, -60, 18, [1.15, 0.9, 0.42], 701);
    billboard(HW + 14, -HD - 20, -Math.PI / 4, 723);
    roadSign(HW + 6, 14.6, 1.2, 0.25, 711); leanLamp(HW + 12, 7.6, Math.PI / 2, 0.3);
    container(HW + 12.5, 0, -HD - 13, 0.3); container(HW + 12.9, 0, -HD - 10.2, 0.22); container(HW + 12.6, 2.6, -HD - 11.6, 0.05);
  }

  // ================================================================== SOUTH: collapsed buildings
  {
    const z0 = -HD - 3;
    ruin(-78, -48, z0 - 24, z0, 15, 201);
    ruin(-42, -12, z0 - 18, z0, 12, 202);
    ruin(12, 42, z0 - 26, z0, 15, 203);
    ruin(48, 78, z0 - 16, z0, 10, 204);
    // continuous rubble along the line (lower at the road)
    berm('S', (xx) => sstep(7, 11, Math.abs(xx)));
    waterTower(-92, -HD - 22, 14, [0.46, 0.8, 0.95], 702);
    roadSign(8, -HD - 6, 0.3, 0.3, 712); leanLamp(5.6, -HD - 16, 0, 0.25); leanLamp(-5.6, -HD - 32, Math.PI, 0.15);
    for (let x = -6; x <= 6; x += 3.2) jersey(x, -HD - 0.36, true, 3);
    sandbags(-7.4, -HD - 1.6, 0.2, 3.2, 3, 801); sandbags(7.6, -HD - 1.8, -0.15, 2.8, 2, 802); sandbags(2, -HD - 2.2, 0, 2.4, 2, 803);
    wreck(3, -HD - 6, 0.35, 'truck', 1); wreck(-6, -HD - 12, -0.2, 'car');
    // fallen slabs sloping down onto the street from the ruins
    for (let k = 0; k < 7; k++) {
      const x = -70 + R() * 140; if (Math.abs(x) < 10) continue;
      obox([x, 1.6, -HD - 4 - R() * 3], [3 + R() * 2.5, 0.18, 2.5], (R() - 0.5) * 0.8, -0.35 - R() * 0.3, (R() - 0.5) * 0.2, 'concrete', CONC_D);
    }
    // further south: city blocks along the road and a cross street at z≈-HD-45
    apartment(-60, -30, -HD - 70, -HD - 52, 21, 'roof', 240, 0.9);
    apartment(-26, -9, -HD - 84, -HD - 54, 18, 'cornerLo', 241, 0.85);
    apartment(9, 30, -HD - 80, -HD - 54, 24, 'roof', 242, 0.9);
    apartment(36, 66, -HD - 72, -HD - 54, 15, 'cornerHi', 243, 0.88);
    apartment(-75, -48, -HD - 120, -HD - 96, 30, 'roof', 244, 0.85);
    apartment(-27, -9, -HD - 135, -HD - 96, 36, 'roof', 245, 0.9);
    apartment(9, 33, -HD - 126, -HD - 96, 27, 'cornerLo', 246, 0.86);
    apartment(45, 72, -HD - 114, -HD - 96, 21, 'roof', 247, 0.9);
  }

  // ================================================================== WEST: industrial + blocked tunnel
  {
    const x1 = -HW - 4;
    // industrial halls, cartoon colours like the district's warehouses: cream base, painted corrugated walls,
    // red / teal roofs, light glazing — and years of ivy, weeds and moss on them
    const WALLC: RGB[] = [[0.5, 0.86, 0.92], [0.66, 0.82, 1.1], [1.12, 0.9, 0.5], [0.6, 0.96, 0.7], [1.1, 0.66, 0.56]];
    const ROOFC: RGB[] = [[1.1, 0.46, 0.38], [0.4, 0.78, 0.86], [1.12, 0.66, 0.36]];
    const GLASS: RGB = [0.62, 0.86, 1.12];
    const hall = (xa: number, xb: number, za: number, zb: number, H: number, saw: boolean, seed: number) => {
      const r = rng(seed), wc = WALLC[Math.floor(r() * WALLC.length)], rc = ROOFC[Math.floor(r() * ROOFC.length)];
      box(xa, 0, za, xb, 4, zb, 'concrete', [1.12, 1.08, 1.0], 'concrete', { skip: 'bt' });
      box(xa, 4, za, xb, H, zb, 'corr', wc, 'corr', { skip: 'bt' });
      box(xa - 0.15, 3.85, za - 0.15, xb + 0.15, 4.15, zb + 0.15, 'concrete', [1.15, 1.12, 1.06]); // ledge between base and cladding
      if (!saw) { // gable roof along z
        const xm = (xa + xb) / 2, rh = H + (xb - xa) * 0.18;
        quad('roofc', [xa - 0.6, H - 0.1, za - 0.4], [xa - 0.6, H - 0.1, zb + 0.4], [xm, rh, zb + 0.4], [xm, rh, za - 0.4], rc);
        quad('roofc', [xb + 0.6, H - 0.1, zb + 0.4], [xb + 0.6, H - 0.1, za - 0.4], [xm, rh, za - 0.4], [xm, rh, zb + 0.4], tint(rc, 0.92));
        quad('corr', [xa, H, zb], [xb, H, zb], [xm, rh, zb], [xm, rh, zb], wc);
        quad('corr', [xb, H, za], [xa, H, za], [xm, rh, za], [xm, rh, za], wc);
        // moss + weeds along the roof
        for (let k = 0; k < 3; k++) { const zz = za + 4 + r() * (zb - za - 8), f = 0.3 + r() * 0.5; bush(xm + (xb - xm) * f, zz, rh - (rh - H) * f, 1 + r(), r); }
      } else { // saw-tooth roof: light glazing faces south
        const n = 4, st = (zb - za) / n;
        for (let k = 0; k < n; k++) {
          const a = za + k * st, b = a + st;
          quad('roofc', [xa, H + 4, b], [xb, H + 4, b], [xb, H, a], [xa, H, a], tint(rc, 0.94 + 0.03 * k));
          quad('metal', [xa, H, b], [xb, H, b], [xb, H + 4, b], [xa, H + 4, b], GLASS);
          tri('corr', [xa, H, a], [xa, H, b], [xa, H + 4, b], wc); tri('corr', [xb, H, b], [xb, H, a], [xb, H + 4, b], wc);
          if (r() < 0.6) bush(xa + 3 + r() * (xb - xa - 6), a + st * 0.45, H + 1.6, 0.9 + r() * 0.7, r);
        }
      }
      // big wooden doors on the side facing the district + ivy + weeds at the foot
      for (let k = 0; k < 2; k++) { const zc = za + (zb - za) * (0.3 + k * 0.4); box(xb, 0, zc - 3, xb + 0.08, 5, zc + 3, 'corr', [0.95, 0.66, 0.44]); box(xb, 5, zc - 3.3, xb + 0.2, 5.3, zc + 3.3, 'concrete', [1.15, 1.12, 1.06]); }
      banner(xb, H - 0.6, za + (zb - za) * 0.5, 1, 0, 3, Math.min(5.5, H - 4.6), seed * 3);
      for (let k = 0; k < 3; k++) ivy(xb, za + 3 + r() * (zb - za - 6), 1, 0, 0, H * (0.4 + r() * 0.5), r);
      for (let k = 0; k < 4; k++) bush(xa + r() * (xb - xa), r() < 0.5 ? za - 1 : zb + 1, 0, 0.9 + r() * 0.8, r);
    };
    hall(x1 - 30, x1, -99, -51, 10, false, 301);
    hall(x1 - 26, x1, 33, 99, 11, true, 302);
    hall(x1 - 70, x1 - 42, -95, -60, 14, true, 303);
    hall(x1 - 64, x1 - 40, 55, 100, 9, false, 304);
    // chimneys: cartoon brick stacks with white bands, standing by the halls (none in the tunnel hill), a bush on top
    for (const [cx, cz, h] of [[-140, -53, 40], [-121, -56, 46], [-119, -112, 34]] as [number, number, number][]) {
      const seg = Q === 0 ? 8 : 12, rAt = (y: number) => 2.6 - (0.8 * y) / h;
      cyl(cx, cz, 0, h, 2.6, 1.8, seg, 'brick', [1.12, 0.72, 0.58], false);
      for (const f of [0.6, 0.84]) cyl(cx, cz, h * f, h * f + 1.4, rAt(h * f) + 0.12, rAt(h * f + 1.4) + 0.12, seg, 'concrete', [1.18, 1.16, 1.1], false);
      cyl(cx, cz, h, h + 1.3, 2.1, 2.1, seg, 'brick', [0.92, 0.56, 0.46]);
      cyl(cx, cz, h + 1.28, h + 1.32, 1.5, 1.5, seg, 'concrete', [0.3, 0.28, 0.28]); // sooty opening
      bush(cx + 1.4, cz + 0.4, h + 1.2, 1.1, R); // seeds took root up there
      for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4; blob([cx + Math.cos(a) * 2.5, 1.2 + k * 0.6, cz + Math.sin(a) * 2.5], [1.2, 1.6, 1.2], 'leaf', leafCol(R), R); }
    }
    // gaps on the line: low barricades and a container
    for (let z = -49; z <= 31; z += 3.2) if (z < -15 || z > 20) jersey(-HW - 0.36, z, false, 3);
    sandbags(-HW - 1.7, -6.4, Math.PI / 2, 2.6, 3, 806); sandbags(-HW - 1.7, 11.2, Math.PI / 2 - 0.1, 2.6, 2, 807);
    berm('W', (zz) => sstep(8, 12, Math.abs(zz - 2.3)));
    waterTower(-116, -44, 16, [1.12, 0.62, 0.5], 703);
    billboard(-HW - 14, -40, Math.PI / 2, 721);
    roadSign(-HW - 8, 8.5, -1.4, 0.35, 713); leanLamp(-HW - 13, -3.6, -Math.PI / 2, 0.2);
    container(-HW - 11.5, 0, -30, Math.PI / 2 + 0.05); container(-HW - 11.8, 0, -23.4, Math.PI / 2 - 0.08); container(-HW - 11.6, 2.6, -26.6, Math.PI / 2 + 0.2);
    container(-HW - 12, 0, 27, Math.PI / 2 + 0.12); container(-HW - 15, 0, 33.5, 0.4);
    container(-HW - 12.5, 0, -HD - 13, -0.25); container(-HW - 16.5, 0, -HD - 11.5, Math.PI / 2 - 0.3);
    // tunnel: hillside with a concrete portal; the mouth is choked with debris
    const PX = -HW - 21, TZ = 2.3, TW = 11, TH = 7.5;
    const hnz = noise2(320);
    const hillH = (x: number, z: number) => {
      const inPortal = Math.abs(z - TZ) < 16;
      const fx = inPortal ? sstep(-PX + 0.3, -PX + 2.5, -x) : sstep(-PX - 1, -PX + 16, -x);
      const fz = sstep(48, 20, Math.abs(z - TZ));
      return (inPortal ? 16 : 20) * fx * fz + (fx * fz > 0.05 ? (hnz(x / 8, z / 8) - 0.5) * 4 * fx : 0) + Math.max(0, -x + PX - 30) * 0.12 * fz;
    };
    field(lin(PX - 120, PX + 0.4, Q === 0 ? 16 : 24), lin(TZ - 50, TZ + 50, Q === 0 ? 16 : 24), hillH, 'rock',
      (_x, y, _z, ny) => mix(ROCK, GRASS, sstep(0.75, 0.9, ny) * sstep(6, 12, y)), 1.2,
      (x, y, z) => y < TH + 1.5 && Math.abs(z - TZ) < TW / 2 + 0.5 && x > PX - 40);
    // portal wall with an opening (arch built from stepped blocks)
    const wz0 = TZ - 16, wz1 = TZ + 16, ot0 = TZ - TW / 2, ot1 = TZ + TW / 2;
    box(PX - 1, 0, wz0, PX, 14, ot0, 'concrete', CONC, 'concrete', { skip: 'b' });
    box(PX - 1, 0, ot1, PX, 14, wz1, 'concrete', CONC, 'concrete', { skip: 'b' });
    box(PX - 1, TH + 1.6, ot0, PX, 14, ot1, 'concrete', CONC);
    for (let k = 0; k < 4; k++) { const w = [2.2, 1.3, 0.7, 0.3][k], y = TH - 0.4 * k; box(PX - 1, y, ot0, PX, y + 0.4 + 0.4 * k, ot0 + w, 'concrete', CONC); box(PX - 1, y, ot1 - w, PX, y + 0.4 + 0.4 * k, ot1, 'concrete', CONC); }
    box(PX - 1, TH, ot0, PX, TH + 1.6, ot1, 'concrete', CONC, 'concrete', { skip: 'tb' });
    box(PX - 0.2, 13.4, wz0 - 0.4, PX + 0.6, 14.4, wz1 + 0.4, 'concrete', CONC_D); // cornice
    // wing walls angled back into the hill
    obox([PX - 5, 5, wz0 - 4.6], [5.5, 5, 0.5], 0.75, 0, 0, 'concrete', CONC);
    obox([PX - 5, 5, wz1 + 4.6], [5.5, 5, 0.5], -0.75, 0, 0, 'concrete', CONC);
    // the dark tube behind the opening
    const tb = PX - 40;
    quad2('concrete', [PX - 1, 0, ot0], [tb, 0, ot0], [tb, TH + 1.6, ot0], [PX - 1, TH + 1.6, ot0], [0.12, 0.12, 0.13]);
    quad2('concrete', [tb, 0, ot1], [PX - 1, 0, ot1], [PX - 1, TH + 1.6, ot1], [tb, TH + 1.6, ot1], [0.12, 0.12, 0.13]);
    quad2('concrete', [PX - 1, TH + 1.6, ot0], [tb, TH + 1.6, ot0], [tb, TH + 1.6, ot1], [PX - 1, TH + 1.6, ot1], [0.08, 0.08, 0.09]);
    quad2('concrete', [tb, 0, ot0], [tb, 0, ot1], [tb, TH + 1.6, ot1], [tb, TH + 1.6, ot0], [0.04, 0.04, 0.045]);
    quad('road', [PX - 1, 0.03, ot0], [PX - 1, 0.03, ot1], [tb, 0.03, ot1], [tb, 0.03, ot0], [0.33, 0.33, 0.34]);
    // debris choking the mouth
    for (let k = 0; k < 16; k++) boulder([PX - 2 + R() * 6, 0, TZ + (R() - 0.5) * (TW - 1)], 1 + R() * 1.8, 'rock', RUB, 0.85);
    for (let k = 0; k < 4; k++) obox([PX + 1 + R() * 3, 1.5 + R(), TZ + (R() - 0.5) * 7], [2.4, 0.18, 1.6], R() * 3, 0.3 + R() * 0.5, (R() - 0.5) * 0.4, 'concrete', CONC_D);
    wreck(PX + 4, TZ - 2.5, 1.3, 'car', 1);
    wreck(PX + 9, TZ + 3, 1.75, 'car');
  }

  // ================================================================== ground + roads beyond the line
  {
    const G: RGB = [1.2, 1.2, 1.12], E = 900, ix = HW + 2, iz = HD + 2;
    // ring around the inner ground (no overlap = no z-fighting)
    quad('ground', [-E, 0, iz], [E, 0, iz], [E, 0, E], [-E, 0, E], G);
    quad('ground', [-E, 0, -E], [E, 0, -E], [E, 0, -iz], [-E, 0, -iz], G);
    quad('ground', [ix, 0, -iz], [E, 0, -iz], [E, 0, iz], [ix, 0, iz], G);
    quad('ground', [-E, 0, -iz], [-ix, 0, -iz], [-ix, 0, iz], [-E, 0, iz], G);
    const A: RGB = [1.18, 1.18, 1.18], road = // = ROAD_COL of the district's asphalt (same texture → no seam at the line)
      (ax: number, az: number, bx: number, bz: number, w: number) => {
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), nx = (-dz / l) * w / 2, nzz = (dx / l) * w / 2;
      quad('road', [ax - nx, 0.03, az - nzz], [bx - nx, 0.03, bz - nzz], [bx + nx, 0.03, bz + nzz], [ax + nx, 0.03, az + nzz], A);
      // faded centre dashes
      for (let t = 6; t < Math.min(l, 320); t += 9) {
        const px = ax + (dx / l) * t, pz = az + (dz / l) * t, ex = (dx / l) * 1.6, ez = (dz / l) * 1.6, sx = (-dz / l) * 0.09, sz = (dx / l) * 0.09;
        quad('road', [px - sx - ex, 0.04, pz - sz - ez], [px - sx + ex, 0.04, pz - sz + ez], [px + sx + ex, 0.04, pz + sz + ez], [px + sx - ex, 0.04, pz + sz - ez], [1.9, 1.6, 0.85]);
      }
    };
    road(HW + 2, 2.3, 700, 2.3, 9); // east
    road(0, -HD - 2, 0, -700, 9); // south
    road(-HW - 2, 2.3, -HW - 21, 2.3, 9); // west, into the tunnel
    road(HW + 31, -700, HW + 31, HD - 1, 8); // street between the east rows
    road(-700, -HD - 45, 700, -HD - 45, 10); // cross street in the south
    road(-HW - 37, -HD - 45, -HW - 37, -50, 8); // industrial access road
  }

  // ================================================================== FAR: hills, mountains, ruined skyline (not fogged, pre-hazed)
  {
    const ring = (r0: number, r1: number, hFn: (a: number) => number, seg: number, col: RGB, yBase = -2) => {
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        const P = (a: number, r: number, y: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
        // front slope (faces the centre) and a back slope
        quad('far', P(a1, r0, yBase), P(a0, r0, yBase), P(a0, (r0 + r1) / 2, hFn(a0)), P(a1, (r0 + r1) / 2, hFn(a1)), col);
        quad('far', P(a1, (r0 + r1) / 2, hFn(a1)), P(a0, (r0 + r1) / 2, hFn(a0)), P(a0, r1, yBase), P(a1, r1, yBase), tint(col, 0.9));
      }
    };
    const mn = noise1(401), mn2 = noise1(402), hl = noise1(403);
    const north = (a: number) => Math.max(0, Math.cos(a)); // a = 0 → +z (north)
    ring(560, 820, (a) => 70 + mn(a * 7) * 110 + mn2(a * 23) * 30 + north(a) * 140, Q === 0 ? 72 : 120, [0.34, 0.38, 0.45]);
    ring(380, 470, (a) => 14 + hl(a * 11) * 32 + north(a) * 40, Q === 0 ? 60 : 96, [0.3, 0.34, 0.3]);
    // ruined skyline: towers (some skeletal) on a ring, not in front of the roads and not behind the cliff
    const sr = rng(404);
    let placed = 0;
    for (let k = 0; k < 400 && placed < (Q === 0 ? 45 : 75); k++) {
      const a = Math.PI * 0.32 + sr() * Math.PI * 1.36, d = 235 + sr() * 210, x = Math.sin(a) * d, z = Math.cos(a) * d;
      if ((x > 0 && Math.abs(z - 2.3) < 18) || (z < 0 && Math.abs(x) < 18)) continue;
      placed++;
      const TOW: RGB[] = [[0.92, 0.6, 0.48], [0.86, 0.7, 0.56], [0.8, 0.76, 0.72], [0.94, 0.66, 0.52], [0.74, 0.7, 0.7], [0.9, 0.78, 0.6]];
      const w = 12 + sr() * 22, dp = 10 + sr() * 16, h = 30 + sr() * 85, yaw = sr() * Math.PI, c = tint(TOW[Math.floor(sr() * TOW.length)], 0.92 + sr() * 0.12);
      {
        obox([x, h / 2, z], [w / 2, h / 2, dp / 2], yaw, 0, 0, 'farcity', c);
        // broken top: a smaller stepped chunk, sometimes leaning
        if (sr() < 0.7) obox([x + (sr() - 0.5) * w * 0.4, h + 3 + sr() * 6, z], [w * (0.15 + sr() * 0.2), 3 + sr() * 6, dp / 2 * 0.9], yaw, 0, (sr() - 0.5) * 0.3, 'farcity', c);
        // overgrown roof: a green mat and a few tree crowns (far = pre-hazed flat colour)
        if (sr() < 0.6) {
          obox([x, h + 0.4, z], [w / 2 * 0.96, 0.45, dp / 2 * 0.96], yaw, 0, 0, 'far', [0.42, 0.74, 0.34]);
          for (let k = 0; k < 2 + Math.floor(sr() * 3); k++) blob([x + (sr() - 0.5) * w * 0.7, h + 1.6, z + (sr() - 0.5) * dp * 0.6], [2.4 + sr() * 2, 2 + sr() * 1.5, 2.4 + sr() * 2], 'far', [0.36, 0.68, 0.3], sr);
        }
      }
    }
  }

  let tris = 0, verts = 0;
  for (const b of bufs.values()) { tris += b.i.length / 3; verts += b.verts; }
  return { bufs, stats: { triangles: tris, vertices: verts } };
}
