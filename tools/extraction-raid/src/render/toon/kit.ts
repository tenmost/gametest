// Reusable cartoon geometry kit (Dec 2026): flat-shaded bevelled shapes with light baked into vertex colours,
// grain-aware UVs, and the shared props (racks, pallets, barrels, crates). Used by the depots (Warehouse 1 + 2) and the
// main warehouse, so every building in the new look is made of the same pieces. Faces are recorded for tests/toon.test.ts.
import type { ToonTex } from './toonTex';

export type V = [number, number, number];
export type Mat = ToonTex | 'flat' | 'sign';
export interface Buf { p: number[]; n: number[]; uv: number[]; c: number[]; i: number[] }
export interface Face { m: Mat; n: V; pts: V[]; i0: number }

/** Warm afternoon sun from the south-east, high. */
export const SUN: V = (() => { const v: V = [0.45, 0.82, -0.36]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; })();
/** Materials with a direction (grain / corrugation) — their UVs follow each piece's length (bbox, beam). */
export const GRAIN = new Set<string>(['wood', 'planks']);
export const SCALE: Record<Mat, number> = { plaster: 7, wood: 2, planks: 2.4, roof: 4, ground: 8, flat: 1, brick: 1.2, sign: 1, sand: 6, concrete: 4, hoard: 2.4, bark: 1.6, leaf: 1.6, scrap: 2 };
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Crate wood tints (one style, gently different boards per crate). */
export const CRATE_PAL: V[] = [[1.04, 0.95, 0.86], [1.06, 0.86, 0.74], [1.1, 1.02, 0.9], [0.94, 0.9, 0.86], [1.02, 0.9, 0.7]];
/** Rack colours: Warehouse 1/2 blue uprights + orange beams. */
export const RACK_DEPOT = { up: [0.4, 0.62, 1.05] as V, beam: [1.25, 0.6, 0.25] as V };

/** `light(n, at)` = brightness (number) or rgb light of a face with normal n whose probe point is `at` (baked into vertex colours). */
/** v1.154.0 (optimisation): on LOW graphics kit crates are built from plain boxes (a bevelled box is 44 triangles, a plain one 12). */
let KIT_LOW = false;
export function setKitLow(on: boolean) { KIT_LOW = on; }
export function makeKit(light0: (n: V, at: V) => number | V, seed0 = 1234567) {
  let lowNow = false;
  const light = (n: V, at: V): V => { const l = light0(n, at); return typeof l === 'number' ? [l, l, l] : l; };
  const bufs = new Map<Mat, Buf>();
  const faces: Face[] = [];
  const buf = (m: Mat) => { let b = bufs.get(m); if (!b) bufs.set(m, (b = { p: [], n: [], uv: [], c: [], i: [] })); return b; };
  /** Convex flat polygon; order is fixed so its normal points away from `ref` (or uses `want`). */
  /** UV rule for a face: `g` = grain direction (texture u runs along it, so wood grain / corrugation follows the
   *  piece), `uv` = explicit coordinates, nothing = planar by the face's dominant axis (plaster, ground). */
  type UVS = { g?: V; uv?: [number, number][] } | undefined;
  function poly(m: Mat, pts: V[], col: V, ref: V | null, want?: V, uvs?: UVS) {
    let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    const c: V = [0, 0, 0]; for (const p of pts) { c[0] += p[0] / pts.length; c[1] += p[1] / pts.length; c[2] += p[2] / pts.length; }
    const out = want ?? (ref ? sub(c, ref) : n);
    if (dot(n, out) < 0) { pts = pts.slice().reverse(); n = [-n[0], -n[1], -n[2]]; }
    const b = buf(m), s = SCALE[m], base = b.p.length / 3, ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const probe: V = [c[0] + n[0] * 0.12, c[1] + n[1] * 0.12, c[2] + n[2] * 0.12];
    const L = light(n, probe);
    faces.push({ m, n, pts: pts.slice(), i0: base });
    // grain axis projected into the face plane; an end face (grain ⟂ face) falls back to the planar rule
    let G: V | null = null, Vv: V | null = null;
    if (uvs?.g) {
      const gp = sub(uvs.g, [n[0] * dot(uvs.g, n), n[1] * dot(uvs.g, n), n[2] * dot(uvs.g, n)]);
      if (Math.hypot(...gp) > 0.95) G = norm(gp); // grain lies in this face
      else { // end cap / bevel strip across the grain: run the texture along the face's longest edge
        let best = 0; for (let k = 0; k < pts.length; k++) { const e = sub(pts[(k + 1) % pts.length], pts[k]), l = Math.hypot(...e); if (l > best) { best = l; G = norm(e); } }
      }
      if (G) Vv = norm(cross(n, G));
    }
    for (const [pi, p] of pts.entries()) {
      b.p.push(...p); b.n.push(...n);
      let u: number, v: number;
      if (ay >= ax && ay >= az) { u = p[0]; v = p[2]; } else if (ax >= az) { u = p[2]; v = p[1]; } else { u = p[0]; v = p[1]; }
      if (uvs?.uv) { [u, v] = uvs.uv[pi]; b.uv.push(u, v); }
      else if (G && Vv) b.uv.push(dot(p, G) / s, dot(p, Vv) / s);
      else b.uv.push(u / s, v / s);
      // a touch of contact darkening at the very bottom of walls / props
      const ao = p[1] < 0.35 && ay < 0.5 ? 0.86 + 0.4 * p[1] : 1;
      b.c.push(col[0] * L[0] * ao, col[1] * L[1] * ao, col[2] * L[2] * ao, 1);
    }
    for (let k = 1; k < pts.length - 1; k++) b.i.push(base, base + k, base + k + 1);
  }

  /** Bevelled box: 6 inset faces, 12 edge strips, 8 corner triangles — each facet catches its own light. */
  function bbox(m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: V, bev = 0.06, skipBottom = true, mSide?: Mat) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
    const b0 = Math.min(bev, hx * 0.45, hy * 0.45, hz * 0.45), b = lowNow ? 0 : b0, C: V = [cx, cy, cz];
    // wood/planks: grain along the piece's longest side (a post grains up, a beam along its length)
    const gAx: V = hy >= hx && hy >= hz ? [0, 1, 0] : hx >= hz ? [1, 0, 0] : [0, 0, 1];
    const uvG = (mm: Mat): UVS => (GRAIN.has(mm) ? { g: gAx } : undefined);
    // corner (sx,sy,sz) → its vertex on the face of axis a
    const P = (sx: number, sy: number, sz: number, a: number): V => [
      cx + sx * (a === 0 ? hx : hx - b), cy + sy * (a === 1 ? hy : hy - b), cz + sz * (a === 2 ? hz : hz - b)];
    const S = [-1, 1];
    const side = mSide ?? m;
    for (const s of S) {
      poly(side, [P(s, -1, -1, 0), P(s, 1, -1, 0), P(s, 1, 1, 0), P(s, -1, 1, 0)], col, C, undefined, uvG(side));
      if (!(skipBottom && s < 0 && y0 < 0.02)) poly(m, [P(-1, s, -1, 1), P(1, s, -1, 1), P(1, s, 1, 1), P(-1, s, 1, 1)], col, C, undefined, uvG(m));
      poly(side, [P(-1, -1, s, 2), P(1, -1, s, 2), P(1, 1, s, 2), P(-1, 1, s, 2)], col, C, undefined, uvG(side));
    }
    if (b < 0.005) return;
    for (const a of S) for (const c of S) {
      // edges along x (y=a, z=c), along y (x=a, z=c), along z (x=a, y=c)
      if (!(skipBottom && a < 0 && y0 < 0.02)) poly(side, [P(-1, a, c, 1), P(1, a, c, 1), P(1, a, c, 2), P(-1, a, c, 2)], col, C, undefined, uvG(side));
      poly(side, [P(a, -1, c, 0), P(a, 1, c, 0), P(a, 1, c, 2), P(a, -1, c, 2)], col, C, undefined, uvG(side));
      if (!(skipBottom && c < 0 && y0 < 0.02)) poly(side, [P(a, c, -1, 0), P(a, c, 1, 0), P(a, c, 1, 1), P(a, c, -1, 1)], col, C, undefined, uvG(side));
    }
    for (const sx of S) for (const sy of S) for (const sz of S) {
      if (skipBottom && sy < 0 && y0 < 0.02) continue;
      poly(side, [P(sx, sy, sz, 0), P(sx, sy, sz, 1), P(sx, sy, sz, 2)], col, C, undefined, uvG(side));
    }
  }

  let seed = seed0; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  /** Star-shaped flat patch fanned from its centre (normal n, axes U/Y in the plane). */
  function fan(m: Mat, ctr: V, ring: V[], n: V, col: V, U: V, Y: V) {
    const b = buf(m), base = b.p.length / 3, L = light(n, [ctr[0] + n[0] * 0.12, ctr[1], ctr[2] + n[2] * 0.12]), s2 = SCALE[m];
    const pts = [ctr, ...ring];
    for (const p of pts) { b.p.push(...p); b.n.push(...n); b.uv.push(dot(p, U) / s2, p[1] / s2); b.c.push(col[0] * L[0], col[1] * L[1], col[2] * L[2], 1); }
    const flipW = dot(cross(U, Y), n) < 0;
    for (let k = 0; k < ring.length; k++) { const a = base + 1 + k, c = base + 1 + ((k + 1) % ring.length); if (flipW) b.i.push(base, c, a); else b.i.push(base, a, c); }
  }
  /** Oriented beam between two points (in a vertical plane), width w across, height h. */
  function beam(m: Mat, A: V, Bp: V, w: number, h: number, col: V, side: V) {
    const d = norm(sub(Bp, A)), up = norm(cross(side, d)), C: V = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
    const corner = (P: V, sw: number, sh: number): V => [P[0] + side[0] * sw * w / 2 + up[0] * sh * h / 2, P[1] + side[1] * sw * w / 2 + up[1] * sh * h / 2, P[2] + side[2] * sw * w / 2 + up[2] * sh * h / 2];
    const q = (s1: number, s2: number) => [corner(A, s1, s2), corner(Bp, s1, s2)];
    const [a00, b00] = q(-1, -1), [a10, b10] = q(1, -1), [a11, b11] = q(1, 1), [a01, b01] = q(-1, 1);
    const g = { g: d };
    poly(m, [a00, b00, b10, a10], col, C, undefined, g); poly(m, [a01, a11, b11, b01], col, C, undefined, g); poly(m, [a00, a01, b01, b00], col, C, undefined, g); poly(m, [a10, b10, b11, a11], col, C, undefined, g);
    poly(m, [a00, a10, a11, a01], col, C); poly(m, [b00, b01, b11, b10], col, C);
  }
  /** Lathe ring band from radius r0 at y0 to r1 at y1 around (cx, cz); outward unless `inner`. */
  function band(m: Mat, cx: number, cz: number, y0: number, r0: number, y1: number, r1: number, seg: number, col: V, inner = false) {
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, am = (a + b) / 2;
      const P = (r: number, y: number, t: number): V => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
      const out: V = [Math.cos(am) * (inner ? -1 : 1), 0, Math.sin(am) * (inner ? -1 : 1)];
      const S2 = SCALE[m], va = (a * (r0 + r1)) / 2 / S2, vb = (b * (r0 + r1)) / 2 / S2;
      poly(m, [P(r0, y0, a), P(r0, y0, b), P(r1, y1, b), P(r1, y1, a)], col, null, out, { uv: [[y0 / S2, va], [y0 / S2, vb], [y1 / S2, vb], [y1 / S2, va]] });
    }
  }


  // ---- storage rack: uprights, beams, plank shelves with a bit of stock (seeded)
  function rack(r: [number, number, number, number, number], col: { up: V; beam: V } = RACK_DEPOT) {
    const [a, b, c, e, h] = r;
    const UP = col.up, BEAM = col.beam;
    for (const x of [a, c - 0.1]) for (const z of [b, e - 0.1]) bbox('flat', x, 0, z, x + 0.1, h, z + 0.1, UP, 0.02);
    const levels = [0.12, h * 0.4, h * 0.75, h - 0.06];
    for (const y of levels) {
      bbox('flat', a + 0.012, y, b + 0.012, c - 0.012, y + 0.08, b + 0.092, BEAM, 0.015); bbox('flat', a + 0.012, y, e - 0.092, c - 0.012, y + 0.08, e - 0.012, BEAM, 0.015);
      bbox('planks', a + 0.05, y + 0.08, b + 0.05, c - 0.05, y + 0.12, e - 0.05, [1, 0.95, 0.9], 0.01, false);
    }
    // stock: small boxes and paint tins on the lower three shelves (seeded)
    const alongX = c - a > e - b;
    for (const y of levels.slice(0, 3)) {
      let u = (alongX ? a : b) + 0.15; const end = (alongX ? c : e) - 0.15;
      while (u < end - 0.3) {
        const sz = 0.3 + rnd() * 0.25, kind = rnd();
        if (u + sz > end) break;
        const cx2 = alongX ? u + sz / 2 : (a + c) / 2, cz2 = alongX ? (b + e) / 2 : u + sz / 2, y0 = y + 0.12;
        if (kind < 0.55) { const tn = 0.85 + rnd() * 0.3; bbox('planks', cx2 - sz / 2, y0, cz2 - sz * 0.45, cx2 + sz / 2, y0 + sz * 0.8, cz2 + sz * 0.45, [tn * 1.05, tn * 0.92, tn * 0.8], 0.02, false); }
        else if (kind < 0.85) { const pc: V = ([[1.2, 0.45, 0.35], [0.4, 0.75, 1.1], [1.15, 0.95, 0.35]] as V[])[Math.floor(rnd() * 3)]; band('flat', cx2, cz2, y0, 0.11, y0 + 0.26, 0.11, 8, pc); bbox('flat', cx2 - 0.1, y0 + 0.26, cz2 - 0.1, cx2 + 0.1, y0 + 0.29, cz2 + 0.1, [0.85, 0.85, 0.88], 0.01, false); }
        u += sz + 0.08 + rnd() * 0.15;
      }
    }
  }
  /** Pallet: three runners + five slats (stacked n high). */
  function pallet(p: { x: number; z: number; n: number }) {
    for (let k = 0; k < p.n; k++) {
    const y = k * 0.15, tn = 0.9 + rnd() * 0.15, PC: V = [tn, tn * 0.93, tn * 0.85];
    for (const dz of [-0.42, 0, 0.42]) bbox('wood', p.x - 0.6, y, p.z + dz - 0.06, p.x + 0.6, y + 0.1, p.z + dz + 0.06, PC, 0.015);
    for (let i = 0; i < 5; i++) { const x = p.x - 0.6 + 0.04 + i * 0.27; bbox('planks', x, y + 0.1, p.z - 0.5, x + 0.2, y + 0.15, p.z + 0.5, PC, 0.012, false); }
  }
  }
  /** Wooden barrel: bulging staves, dark iron hoops, plank lid. */
  function barrel(br: { x: number; z: number }, bi: number, q: number) {
    const H2 = 1.05, R0 = 0.34, seg = q === 0 ? 8 : 12, rings = 4, tn = 0.9 + ((bi * 53) % 7) / 30, BC: V = bi % 3 === 2 ? [0.6, 0.8, 1.15] : [tn, tn * 0.92, tn * 0.84]; // blue, never red/yellow (= breakable)
    const rAt = (f: number) => R0 * (0.84 + 0.16 * Math.sin(Math.PI * f));
    for (let k = 0; k < rings; k++) band('planks', br.x, br.z, (k / rings) * H2, rAt(k / rings), ((k + 1) / rings) * H2, rAt((k + 1) / rings), seg, BC);
    for (const f of [0.14, 0.5, 0.86]) band('flat', br.x, br.z, f * H2 - 0.04, rAt(f) + 0.018, f * H2 + 0.04, rAt(f) + 0.018, seg, [0.42, 0.4, 0.44]);
    const lid: V[] = []; for (let k = 0; k < seg; k++) { const a2 = (k / seg) * Math.PI * 2; lid.push([br.x + Math.cos(a2) * rAt(1), H2, br.z + Math.sin(a2) * rAt(1)]); }
    poly('planks', lid, [BC[0] * 0.95, BC[1] * 0.95, BC[2] * 0.95], null, [0, 1, 0]);
  }
  /** Crate: plank panels inside a chunky bevelled edge frame + one diagonal brace per side (one style, any size). */
  function crate(c: { x: number; z: number; s: number; y: number }, ci: number, pal: V[] = CRATE_PAL) {
    lowNow = KIT_LOW;
    const h = c.s / 2, e = Math.max(0.07, c.s * 0.085), x0c = c.x - h, x1c = c.x + h, z0c = c.z - h, z1c = c.z + h, y0c = c.y, y1c = c.y + c.s;
    const pv = pal[(ci * 7 + 3) % pal.length], tone = 0.92 + ((ci * 37) % 10) / 60;
    const P: V = [tone * pv[0], tone * pv[1], tone * pv[2]], F: V = [tone * pv[0] * 0.78, tone * pv[1] * 0.74, tone * pv[2] * 0.72];
    bbox('planks', x0c + 0.03, y0c + 0.03, z0c + 0.03, x1c - 0.03, y1c - 0.03, z1c - 0.03, P, 0.02, c.y < 0.02);
    // 12 frame beams
    for (const y of [y0c, y1c - e]) {
      bbox('wood', x0c, y, z0c, x1c, y + e, z0c + e, F, 0.025); bbox('wood', x0c, y, z1c - e, x1c, y + e, z1c, F, 0.025);
      bbox('wood', x0c, y, z0c + e, x0c + e, y + e, z1c - e, F, 0.025); bbox('wood', x1c - e, y, z0c + e, x1c, y + e, z1c - e, F, 0.025);
    }
    for (const x of [x0c, x1c - e]) for (const z of [z0c, z1c - e]) bbox('wood', x, y0c + e, z, x + e, y1c - e, z + e, F, 0.025, true);
    // diagonal braces on the four sides (flat strips just outside the panels)
    const bw = e * 0.55, o = 0.035;
    const diag = (A: V, Bv: V, perp: V, out: V) => poly('wood', [
      [A[0] - perp[0] * bw, A[1] - perp[1] * bw, A[2] - perp[2] * bw], [A[0] + perp[0] * bw, A[1] + perp[1] * bw, A[2] + perp[2] * bw],
      [Bv[0] + perp[0] * bw, Bv[1] + perp[1] * bw, Bv[2] + perp[2] * bw], [Bv[0] - perp[0] * bw, Bv[1] - perp[1] * bw, Bv[2] - perp[2] * bw]], F, null, out, { g: norm(sub(Bv, A)) });
    const ya = y0c + e, yb = y1c - e, k = 0.7071;
    for (const [z, sz] of [[z0c - o + 0.03, -1], [z1c + o - 0.03, 1]] as [number, number][]) diag([x0c + e, ya, z], [x1c - e, yb, z], [k, -k, 0], [0, 0, sz]);
    for (const [x, sx] of [[x0c - o + 0.03, -1], [x1c + o - 0.03, 1]] as [number, number][]) diag([x, ya, z1c - e], [x, yb, z0c + e], [0, -k, -k], [sx, 0, 0]);
    lowNow = false;
  }
  return { bufs, faces, buf, poly, bbox, fan, beam, band, rnd, rack, pallet, barrel, crate };
}
