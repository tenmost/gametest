// ABANDONED CITY CLUTTER (v1.139.0) — geometry for sim/clutter.ts: cover groups (oil drums, tyre stacks, cardboard
// boxes, pallets, crates), litter (newspapers, cans, bottles, flattened cardboard, trash bags, soft boxes) and the
// overgrowth on the buildings (climbing ivy, hanging vines, damp moss at the foot of the walls). Same cartoon kit and
// baked sun as the trees, so it all matches; three draw calls (flat colours, planks, wood). Every piece is turned and
// sized on its own (seeded), so nothing repeats as a pattern.
import type { MapData } from '../../sim/mapData';
import { type Clutter, type Cover, type Ivy, type Litter, type Stain, DRUM, DRUM_COL, TYRE, CBOX } from '../../sim/clutter';
import { rng } from '../../sim/vegetation';
import { makeKit, SUN, dot, type V } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import type { Quality } from '../gfx/envTextures';

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export function buildClutterGeo(C: Pick<Clutter, 'cover' | 'litter' | 'ivy' | 'stains'>, q: Quality) {
  const BRIGHT = 1.22;
  const K = makeKit((n) => (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 7310);
  const { poly, bbox, band, pallet, crate, fan } = K;
  const seg = q === 0 ? 7 : 10;

  /** Cylinder between A and B (radius r), with caps; colour per part. */
  function cyl(A: V, B: V, r: number, sd: number, col: V, cap: V | null = col) {
    const d = nrm(sub(B, A)), s0 = nrm(crs(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), s1 = nrm(crs(d, s0));
    const P = (C2: V, a: number): V => add(C2, add(mul(s0, Math.cos(a) * r), mul(s1, Math.sin(a) * r)));
    const M = mul(add(A, B), 0.5);
    for (let k = 0; k < sd; k++) { const a = (k / sd) * Math.PI * 2, b = ((k + 1) / sd) * Math.PI * 2; poly('flat', [P(A, a), P(A, b), P(B, b), P(B, a)], col, M); }
    if (cap) for (const [E, o] of [[A, -1], [B, 1]] as [V, number][]) { const ring: V[] = []; for (let k = 0; k < sd; k++) ring.push(P(E, (k / sd) * Math.PI * 2)); poly('flat', ring, cap, null, mul(d, o)); }
  }
  /** Turned box (no bevel), bottom left out when it stands on something. */
  function tbox(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, yaw: number, col: V, tilt = 0, bottom = false) {
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    const P = (a: number, b: number, e: number): V => { const y2 = b * ct - e * st, e2 = b * st + e * ct; return [cx + a * c - e2 * s, cy + y2, cz + a * s + e2 * c]; };
    const C2: V = [cx, cy, cz];
    const f = (pts: V[]) => poly('flat', pts, col, C2);
    f([P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz)]); f([P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)]);
    f([P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)]); f([P(hx, -hy, -hz), P(hx, -hy, hz), P(hx, hy, hz), P(hx, hy, -hz)]);
    f([P(-hx, hy, -hz), P(hx, hy, -hz), P(hx, hy, hz), P(-hx, hy, hz)]);
    if (bottom) f([P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz)]);
  }
  /** Lumpy blob (trash bag): a squashed, jittered sphere. */
  function blob(c: V, rx: number, ry: number, rz: number, col: V, seed: number) {
    const R = rng(seed), NA = q === 0 ? 6 : 8, NB = 4, pts: V[][] = [];
    for (let i = 0; i <= NB; i++) {
      const row: V[] = [], th = (i / NB) * Math.PI - Math.PI / 2;
      for (let j = 0; j < NA; j++) { const ph = (j / NA) * Math.PI * 2, k = i === 0 || i === NB ? 1 : 0.86 + R() * 0.28;
        row.push([c[0] + Math.cos(th) * Math.cos(ph) * rx * k, c[1] + Math.sin(th) * ry * (i === 0 ? 0.9 : k), c[2] + Math.cos(th) * Math.sin(ph) * rz * k]); }
      pts.push(row);
    }
    for (let i = 0; i < NB; i++) for (let j = 0; j < NA; j++) {
      const a = pts[i][j], b = pts[i][(j + 1) % NA], d = pts[i + 1][(j + 1) % NA], e = pts[i + 1][j], tone = 0.9 + ((i * 7 + j * 3) % 5) * 0.04;
      if (i === 0) { poly('flat', [a, d, e], mul(col, tone), c); continue; }
      poly('flat', [a, b, d], mul(col, tone), c); poly('flat', [a, d, e], mul(col, tone * 1.04), c);
    }
  }

  // ------------------------------------------------------------------ cover
  const TYRE_C: V = [0.2, 0.2, 0.22], CARD: V[] = [[1.1, 0.84, 0.56], [1.02, 0.76, 0.5], [1.12, 0.92, 0.66], [0.96, 0.78, 0.56]];
  function drumAt(x: number, z: number, col: V, seed: number) {
    const R = rng(seed), H = DRUM.h, r = DRUM.r, dent = R() < 0.3 ? 0.94 : 1;
    band('flat', x, z, 0, r * dent, H * 0.33, r, seg, col);
    band('flat', x, z, H * 0.33, r + 0.018, H * 0.36, r + 0.018, seg, mul(col, 0.85)); // rolling rib
    band('flat', x, z, H * 0.36, r, H * 0.64, r, seg, mul(col, 1.03));
    band('flat', x, z, H * 0.64, r + 0.018, H * 0.67, r + 0.018, seg, mul(col, 0.85));
    band('flat', x, z, H * 0.67, r, H - 0.02, r * 0.99, seg, col);
    band('flat', x, z, H - 0.02, r * 0.99, H, r * 0.93, seg, mul(col, 0.9)); // rim
    const lid: V[] = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; lid.push([x + Math.cos(a) * r * 0.93, H - 0.012, z + Math.sin(a) * r * 0.93]); }
    poly('flat', lid, mul(col, 0.88), null, [0, 1, 0]);
    // bung cap + a streak of rust down one side on old ones
    const a0 = R() * 6.3; bbox('flat', x + Math.cos(a0) * r * 0.55 - 0.04, H - 0.012, z + Math.sin(a0) * r * 0.55 - 0.04, x + Math.cos(a0) * r * 0.55 + 0.04, H + 0.012, z + Math.sin(a0) * r * 0.55 + 0.04, [0.5, 0.5, 0.52], 0.008, false);
    if (R() < 0.5) { const a1 = R() * 6.3, w = 0.16, P = (t: number, y: number): V => [x + Math.cos(a1 + t) * (r + 0.004), y, z + Math.sin(a1 + t) * (r + 0.004)];
      const y0 = H * (0.38 + R() * 0.1), y1 = H * (0.58 + R() * 0.06);
      poly('flat', [P(-w * 0.5, y0), P(w * 0.5, y0), P(w * 0.3, y1), P(-w * 0.4, y1)], [0.62, 0.36, 0.2], [x, y0, z]); }
  }
  function drumSide(cv: Cover, col: V) {
    const d: V = [Math.sin(cv.yaw), 0, Math.cos(cv.yaw)], r = DRUM.r, A = add([cv.x, r, cv.z], mul(d, -DRUM.h / 2)), B = add([cv.x, r, cv.z], mul(d, DRUM.h / 2));
    cyl(A, B, r, seg, col, mul(col, 0.88));
    for (const f of [0.33, 0.67]) { const M = add(A, mul(d, DRUM.h * f)); cyl(add(M, mul(d, -0.015)), add(M, mul(d, 0.015)), r + 0.018, seg, mul(col, 0.85), null); }
  }
  function tyres(cv: Cover) {
    const R = rng(cv.seed);
    for (let k = 0; k < cv.n; k++) {
      const x = cv.x + (R() - 0.5) * 0.08, z = cv.z + (R() - 0.5) * 0.08, y = k * TYRE.h, h = TYRE.h, ro = TYRE.r, ri = 0.2;
      band('flat', x, z, y, ro * 0.92, y + h * 0.5, ro, seg + 2, TYRE_C); band('flat', x, z, y + h * 0.5, ro, y + h, ro * 0.92, seg + 2, mul(TYRE_C, 1.1));
      band('flat', x, z, y + h * 0.2, ri, y + h, ri, seg + 2, mul(TYRE_C, 0.7), true); // the hole
      for (let i = 0; i < seg + 2; i++) { const a = (i / (seg + 2)) * Math.PI * 2, b = ((i + 1) / (seg + 2)) * Math.PI * 2;
        const P = (t: number, rr: number): V => [x + Math.cos(t) * rr, y + h + (k % 2 ? 0.002 : 0), z + Math.sin(t) * rr];
        poly('flat', [P(a, ri), P(b, ri), P(b, ro * 0.92), P(a, ro * 0.92)], mul(TYRE_C, 1.25), null, [0, 1, 0]); }
    }
  }
  function boxStack(cv: Cover) {
    const R = rng(cv.seed);
    let y = 0;
    for (let k = 0; k < cv.n; k++) {
      const s = CBOX * (0.92 - k * 0.05) * (0.94 + R() * 0.1), h = s * (0.8 + R() * 0.2), yaw = cv.yaw + (R() - 0.5) * 0.5, col = CARD[(R() * CARD.length) | 0];
      tbox(cv.x + (R() - 0.5) * 0.06, y + h / 2, cv.z + (R() - 0.5) * 0.06, s / 2, h / 2, s / 2, yaw, col);
      tbox(cv.x, y + h + 0.004, cv.z, s * 0.09, 0.005, s / 2 + 0.006, yaw, [1.35, 1.25, 1.0]); // tape across the top
      y += h;
    }
  }
  for (const cv of C.cover) {
    const col = DRUM_COL[cv.col % DRUM_COL.length];
    if (cv.kind === 'drum') drumAt(cv.x, cv.z, col, cv.seed);
    else if (cv.kind === 'drumSide') drumSide(cv, col);
    else if (cv.kind === 'tyres') tyres(cv);
    else if (cv.kind === 'boxes') boxStack(cv);
    else if (cv.kind === 'pallets') { pallet({ x: cv.x, z: cv.z, n: cv.n }); if (cv.n >= 3) tbox(cv.x + 0.1, cv.n * 0.15 + CBOX * 0.4, cv.z - 0.05, CBOX * 0.45, CBOX * 0.4, CBOX * 0.45, cv.yaw + 0.3, CARD[cv.seed % 4]); }
    else if (cv.kind === 'crate') crate({ x: cv.x, z: cv.z, s: cv.s, y: 0 }, cv.seed % 97);
  }

  // ------------------------------------------------------------------ litter
  const PAPER: V[] = [[1.06, 1.04, 0.98], [0.98, 0.96, 0.9], [1.04, 0.98, 0.84], [1.0, 0.88, 0.92], [0.86, 0.94, 1.04]];
  const CAN: V[] = [[1.25, 0.32, 0.26], [0.32, 0.55, 1.15], [0.4, 0.95, 0.4], [1.0, 1.0, 1.04], [1.2, 0.8, 0.25]];
  const LEAF: V[] = [[1.25, 0.62, 0.2], [1.1, 0.42, 0.16], [1.25, 0.9, 0.3], [0.8, 0.5, 0.26], [1.15, 0.75, 0.25]];
  const BAG: V[] = [[0.22, 0.23, 0.25], [0.18, 0.28, 0.2], [0.32, 0.33, 0.36], [0.62, 0.62, 0.66]];
  let leafN = 0;
  function litter(L: Litter, li: number) {
    const R = rng(L.seed), y = L.y + 0.006 + (li % 7) * 0.0012, c = Math.cos(L.yaw), s = Math.sin(L.yaw);
    const W = (a: number, b: number, h: number): V => [L.x + a * c - b * s, y + h, L.z + a * s + b * c];
    if (L.kind === 'paper') { // a newspaper / flyer folded once: two leaves meeting at a slight angle
      const w = 0.13 * L.s, d = 0.18 * L.s, up = 0.015 + R() * 0.035, col = PAPER[(R() * PAPER.length) | 0];
      poly('flat', [W(-w, -d, 0), W(0, -d, up), W(0, d, up), W(-w, d, 0)], col, null, [0, 1, 0]);
      poly('flat', [W(0, -d, up), W(w * 0.9, -d, 0.004), W(w * 0.9, d, 0.004), W(0, d, up)], mul(col, 0.94), null, [0, 1, 0]);
      if (R() < 0.5) { const k = 0.6; poly('flat', [W(-w * 0.9, -d * k, 0.004 + up * 0.08), W(-w * 0.2, -d * k, up * 0.85), W(-w * 0.2, -d * k + 0.03, up * 0.86), W(-w * 0.9, -d * k + 0.03, 0.005 + up * 0.08)], [0.35, 0.35, 0.38], null, [0, 1, 0]); } // headline stripe (raised, never in the paper's plane)
    } else if (L.kind === 'card') { // flattened cardboard, a corner turned up
      tbox(L.x, y + 0.008, L.z, 0.24 * L.s, 0.008, 0.18 * L.s, L.yaw, mul(CARD[(R() * CARD.length) | 0], 0.92), L.tilt);
    } else if (L.kind === 'can') {
      const col = CAN[(R() * CAN.length) | 0], A = W(-0.06, 0, 0.033), B = W(0.06, 0, 0.033);
      cyl(A, B, 0.033, 6, col, [0.85, 0.86, 0.9]);
    } else if (L.kind === 'bottle') {
      const col: V = R() < 0.5 ? [0.3, 0.7, 0.35] : [0.7, 0.42, 0.2];
      cyl(W(-0.1, 0, 0.035), W(0.05, 0, 0.035), 0.035, 6, col); cyl(W(0.05, 0, 0.035), W(0.12, 0, 0.035), 0.014, 5, mul(col, 1.1));
    } else if (L.kind === 'bag') {
      const r = 0.24 * L.s; blob([L.x, L.y + r * 0.7, L.z], r, r * 0.75, r * (0.85 + R() * 0.2), BAG[(R() * BAG.length) | 0], L.seed);
      bbox('flat', L.x - 0.03, L.y + r * 1.35, L.z - 0.03, L.x + 0.03, L.y + r * 1.55, L.z + 0.03, BAG[0], 0.01, false); // knot
    } else if (L.kind === 'leaves') { // a little drift of fallen leaves (orange / brown / yellow), each turned its own way
      const n = 4 + ((R() * 5) | 0);
      for (let k = 0; k < n; k++) {
        const a = R() * 6.3, d = R() * 0.35 * L.s, cx = L.x + Math.cos(a) * d, cz = L.z + Math.sin(a) * d, sz = 0.05 + R() * 0.05, rot = R() * 6.3, lift = 0.003 + (leafN++ % 19) * 0.0011; // every leaf its own height: no two in one plane
        const P = (t: number, r2: number): V => [cx + Math.cos(rot + t) * r2, L.y + lift + (t === 0 ? 0.012 : 0), cz + Math.sin(rot + t) * r2];
        poly('flat', [P(0, sz), P(Math.PI / 2, sz * 0.55), P(Math.PI, sz * 0.8), P(Math.PI * 1.5, sz * 0.55)], LEAF[(R() * LEAF.length) | 0], null, [0, 1, 0]);
      }
    } else if (L.kind === 'box') {
      const sz = 0.3 + R() * 0.15; tbox(L.x, L.y + sz * 0.4, L.z, sz / 2, sz * 0.4, sz / 2 * 0.9, L.yaw, CARD[(R() * CARD.length) | 0], (R() - 0.5) * 0.25);
    }
  }
  C.litter.forEach(litter);

  // ------------------------------------------------------------------ overgrowth
  const IVY: V[] = [[0.34, 0.62, 0.22], [0.4, 0.68, 0.24], [0.28, 0.54, 0.2], [0.46, 0.72, 0.26], [0.38, 0.58, 0.18]];
  /** One ivy leaf: a little diamond facing roughly out of the wall, tilted its own way. */
  function leaf(c: V, n: V, size: number, col: V, R: () => number) {
    const tilt = add(n, [(R() - 0.5) * 0.9, (R() - 0.2) * 0.8, (R() - 0.5) * 0.9]), N = nrm(tilt);
    const u = nrm(crs(N, Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = nrm(crs(N, u)), rot = R() * Math.PI;
    const U = add(mul(u, Math.cos(rot)), mul(v, Math.sin(rot))), Vv = add(mul(u, -Math.sin(rot)), mul(v, Math.cos(rot)));
    poly('flat', [add(c, mul(U, size)), add(c, mul(Vv, size * 0.62)), add(c, mul(U, -size * 0.7)), add(c, mul(Vv, -size * 0.62))], col, null, N);
  }
  function ivy(I: Ivy, ii: number) {
    const R = rng(I.seed), n: V = [I.nx, 0, I.nz], along: V = [-I.nz, 0, I.nx];
    const at = (t: number, y: number, off: number): V => [I.x + along[0] * t + n[0] * off, y, I.z + along[2] * t + n[2] * off];
    const strands = Math.max(3, Math.round(I.w * 2.4)), H = I.y1 - I.y0, dens = q === 0 ? 7 : 18;
    for (let s = 0; s < strands; s++) {
      let t = (R() - 0.5) * I.w * 0.8, y = I.hang ? I.y1 : I.y0;
      const len = I.hang ? H * (0.45 + R() * 0.55) : H * (0.5 + R() * 0.5), stepY = 0.22, off = 0.045 + ((ii * 3 + s) % 9) * 0.005; // stems stand off the wall further than the moss + streaks (1–4 cm)
      for (let d = 0; d < len; d += stepY) {
        const t2 = Math.max(-I.w / 2, Math.min(I.w / 2, t + (R() - 0.5) * 0.28)), y2 = I.hang ? y - stepY : y + stepY;
        const so = off + (Math.round(d / stepY) % 2) * 0.0025; // neighbouring stem pieces in two planes (no flicker at the joints)
        const A = at(t, y, so), B = at(t2, y2, so), side = nrm(crs(nrm(sub(B, A)), n));
        poly('flat', [add(A, mul(side, -0.012)), add(A, mul(side, 0.012)), add(B, mul(side, 0.012)), add(B, mul(side, -0.012))], [0.42, 0.36, 0.22], null, n); // stem
        // leaves: thicker low down on climbing ivy, thinning towards the tip of a hanging vine
        const f = d / len, nl = Math.round((I.hang ? 1 - f * 0.6 : 1.3 - f * 0.7) * dens * stepY * 2.2);
        for (let k = 0; k < nl; k++) {
          const lt = t + (R() - 0.5) * 0.42, ly = y + (I.hang ? -1 : 1) * R() * stepY, lo = 0.095 + (leafN++ % 30) * 0.0025; // each leaf its own distance from the wall (never two in one plane)
          leaf(at(lt, ly, lo), n, 0.09 + R() * 0.09, mul(IVY[(R() * IVY.length) | 0], 0.92 + R() * 0.2), R);
        }
        t = t2; y = y2;
      }
    }
  }
  C.ivy.forEach(ivy);
  /** Damp moss at the foot of a wall: an irregular blob on the wall, a darker heart, its own shape every time. */
  function stain(S: Stain) {
    const R = rng(S.seed), n: V = [S.nx, 0, S.nz], U: V = [-S.nz, 0, S.nx], Y: V = [0, 1, 0];
    if (S.top !== undefined) { // dirty streak from the roof edge: wide at the top, ragged and narrow at the bottom
      const yt = S.top + S.h, m = 7, L: V[] = [], Rr: V[] = [], col: V = [0.56, 0.52, 0.46];
      for (let i = 0; i <= m; i++) { const f = i / m, y = yt - f * S.h, hw = (S.w / 2) * (1 - f * 0.75) * (0.8 + R() * 0.4), sh = (R() - 0.5) * 0.08;
        const P = (u: number): V => [S.x + U[0] * u + n[0] * S.off, y, S.z + U[2] * u + n[2] * S.off]; L.push(P(sh - hw)); Rr.push(P(sh + hw)); }
      for (let i = 0; i < m; i++) poly('flat', [L[i], Rr[i], Rr[i + 1], L[i + 1]], mul(col, 0.95 + (i % 2) * 0.08), null, n);
      return;
    }
    const moss = R() < 0.6, base: V = moss ? [0.36, 0.5, 0.24] : [0.42, 0.38, 0.32];
    for (const [k, off, col] of [[1, S.off, base], [0.55, S.off + 0.004, mul(base, 0.8)]] as [number, number, V][]) {
      const ctr: V = [S.x + n[0] * off, Math.max(0.03, S.h * 0.35 * k), S.z + n[2] * off], ring: V[] = [], m = 12;
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2, rr = 0.75 + R() * 0.35, du = Math.cos(a) * (S.w / 2) * k * rr, dy = Math.sin(a) * (S.h / 2) * k * rr;
        ring.push([ctr[0] + U[0] * du, Math.max(0.012, ctr[1] + dy), ctr[2] + U[2] * du]);
      }
      fan('flat', ctr, ring, n, col, U, Y);
    }
  }
  C.stains.forEach(stain);
  return { bufs: K.bufs, faces: K.faces };
}

export class ClutterView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, map: MapData, q: Quality) {
    if (!map.clutter) return;
    const g = buildClutterGeo(map.clutter, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, undefined, 'clut_', 48)) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
