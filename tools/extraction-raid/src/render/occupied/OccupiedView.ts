// OCCUPIED TERRITORY VIEW (v1.204.0) — draws sim/occupied.ts with the cartoon kit: sharpened stake rows, sandbag
// walls, scrap-metal sheets, boarded windows, door timbers, warning boards, torn crew flags, watch posts, camp
// furniture and the paint (one atlas, alpha-tested). Light is baked into vertex colours (outdoor sun, or the warm
// even light of a hall when the piece stands inside). Few draw calls: wood, planks, flat, scrap, sign (+ tiles).
// Every face is recorded (toon.test.ts checks flicker + grain), every piece is seeded so nothing repeats.
import type { MapData } from '../../sim/mapData';
import { type Occupied, type Thing, THING, SIGN, STAKE, BAG_H } from '../../sim/occupied';
import { rng } from '../../sim/vegetation';
import { makeKit, SUN, dot, type V } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import type { Quality } from '../gfx/envTextures';
import { cellUV, occupiedCanvas } from './atlas';

declare const BABYLON: any;
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const crs = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Inside a hall? [x0, z0, x1, z1, roofY] */
export type Hall = [number, number, number, number, number];

export function buildOccupiedGeo(O: Occupied, q: Quality, halls: Hall[] = []) {
  const BRIGHT = 1.22;
  const inHall = (p: V) => halls.some(([x0, z0, x1, z1, y1]) => p[0] > x0 && p[0] < x1 && p[2] > z0 && p[2] < z1 && p[1] < y1);
  const K = makeKit((n, at) => inHall(at)
    ? ([1.0, 0.97, 0.9].map((c) => c * (0.86 + 0.16 * Math.max(0, n[1]) - 0.06 * Math.max(0, -n[1]))) as V)
    : (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 4409);
  const { poly, bbox, beam, band, crate, rnd } = K;
  const low = q === 0, seg = low ? 7 : 10;

  /** Quad with an atlas cell: centre C, right t, up u, half sizes hw/hh, normal n. */
  const decalQ = (C: V, t: V, u: V, hw: number, hh: number, n: V, cell: Parameters<typeof cellUV>[0], col: V = [1, 1, 1], flipU = false) => {
    const [u0, v1, u1, v0] = cellUV(cell), a = flipU ? u1 : u0, b = flipU ? u0 : u1; // the atlas canvas is uploaded top row = low v
    const P = (sx: number, sy: number): V => add(C, add(mul(t, sx * hw), mul(u, sy * hh)));
    poly('sign', [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], col, null, n, { uv: [[a, v0], [b, v0], [b, v1], [a, v1]] });
  };
  /** Wall frame: outward n, right t (text reads left→right), up. */
  const wallAxes = (nx: number, nz: number, tilt = 0) => {
    const n: V = [nx, 0, nz], t0: V = [-nz, 0, nx], u0: V = [0, 1, 0], c = Math.cos(tilt), s = Math.sin(tilt);
    return { n, t: add(mul(t0, c), mul(u0, s)), u: add(mul(u0, c), mul(t0, -s)) };
  };

  // ------------------------------------------------------------------------------------------------ paint
  for (const d of O.decals) {
    const { n, t, u } = wallAxes(d.nx, d.nz, d.tilt);
    decalQ([d.x + d.nx * d.off, d.y, d.z + d.nz * d.off], t, u, d.w / 2, d.h / 2, n, d.cell);
  }
  for (const f of O.floor) {
    const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
    decalQ([f.x, f.y, f.z], [c, 0, -s], [s, 0, c], f.w / 2, f.h / 2, [0, 1, 0], f.cell);
  }

  // ------------------------------------------------------------------------------------------------ scrap sheets
  for (const sh of O.sheets) {
    const { n, t, u } = wallAxes(sh.nx, sh.nz, sh.tilt), hw = sh.w / 2, hh = (sh.y1 - sh.y0) / 2, th = 0.025;
    const C: V = [sh.x + sh.nx * sh.off, (sh.y0 + sh.y1) / 2, sh.z + sh.nz * sh.off];
    const P = (sx: number, sy: number, back: number): V => add(add(C, add(mul(t, sx * hw), mul(u, sy * hh))), mul(n, -back * th));
    // uv: u along the sheet's width (ribs run up), 2 m per tile, own offset per sheet
    const o = (sh.x * 0.37 + sh.z * 0.53) % 1, uvq: [number, number][] = [[o, 0], [o + sh.w / 2, 0], [o + sh.w / 2, (2 * hh) / 2], [o, (2 * hh) / 2]];
    poly('scrap', [P(-1, -1, 0), P(1, -1, 0), P(1, 1, 0), P(-1, 1, 0)], sh.col, null, n, { uv: uvq });
    if (sh.both) poly('scrap', [P(-1, -1, 1), P(-1, 1, 1), P(1, 1, 1), P(1, -1, 1)], mul(sh.col, 0.82), null, mul(n, -1), { uv: [uvq[0], uvq[3], uvq[2], uvq[1]] });
    const E: V = mul(sh.col, 0.62);
    for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as [number, number][][]) {
      const mid = P((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.5), out = nrm(add(mul(t, (a[0] + b[0]) / 2), mul(u, (a[1] + b[1]) / 2)));
      void mid; poly('flat', [P(a[0], a[1], 0), P(b[0], b[1], 0), P(b[0], b[1], 1), P(a[0], a[1], 1)], E, null, out);
    }
  }

  // ------------------------------------------------------------------------------------------------ boarded windows
  for (const bd of O.boards) {
    const R = rng(bd.seed), { n, t, u } = wallAxes(bd.nx, bd.nz), C: V = [bd.x, (bd.y0 + bd.y1) / 2, bd.z], H = bd.y1 - bd.y0;
    const nP = 3 + Math.floor(R() * 2);
    for (let i = 0; i < nP; i++) {
      const y = -H / 2 + 0.16 + (i / (nP - 1)) * (H - 0.32) + (R() - 0.5) * 0.08, a = (R() - 0.5) * 0.36 + (i === 1 ? 0.25 : 0);
      const L = bd.w / 2 + 0.18 + R() * 0.14, off = bd.off + i * 0.046, sh = (R() - 0.5) * 0.2;
      const dir = add(mul(t, Math.cos(a)), mul(u, Math.sin(a)));
      const M = add(add(add(C, mul(u, y)), mul(t, sh)), mul(n, off));
      const tn = 0.86 + R() * 0.24, col: V = [tn * 1.04, tn * 0.94, tn * 0.84];
      beam('planks', add(M, mul(dir, -L)), add(M, mul(dir, L)), 0.04, 0.17 + R() * 0.06, col, n);
      // nail heads at both ends
      for (const e of [-1, 1]) { const N0 = add(add(M, mul(dir, e * (L - 0.12))), mul(n, 0.021)); bbox('flat', N0[0] - 0.018, N0[1] - 0.018, N0[2] - 0.018, N0[0] + 0.018, N0[1] + 0.018, N0[2] + 0.018, [0.4, 0.4, 0.44], 0.004); }
    }
  }

  // ------------------------------------------------------------------------------------------------ door timbers
  for (const f of O.frames) {
    const R = rng(Math.round(f.x0 * 97 + f.z * 31)), d0 = 0.08, d1 = 0.08 + 0.2, w = 0.24, col: V = [0.9, 0.78, 0.66];
    const boxD = (a0: number, a1: number, y0: number, y1: number, c: V, e0: number, e1: number) => {
      if (f.along === 'x') { const z0 = f.z + f.nz * e0, z1 = f.z + f.nz * e1; bbox('wood', a0, y0, Math.min(z0, z1), a1, y1, Math.max(z0, z1), c, 0.03); }
      else { const x0 = f.z + f.nx * e0, x1 = f.z + f.nx * e1; bbox('wood', Math.min(x0, x1), y0, a0, Math.max(x0, x1), y1, a1, c, 0.03); }
    };
    const box = (a0: number, a1: number, y0: number, y1: number, c: V) => boxD(a0, a1, y0, y1, c, d0, d1);
    const lo = f.x0 - 0.15, hi = f.x1 + 0.15;
    box(lo - w, lo, 0, f.h + 0.42, mul(col, 0.95 + R() * 0.1)); box(hi, hi + w, 0, f.h + 0.42, mul(col, 0.95 + R() * 0.1));
    boxD(lo - w - 0.12, hi + w + 0.14, f.h + 0.16, f.h + 0.4, mul(col, 0.9 + R() * 0.1), d0 - 0.025, d1 + 0.035); // lintel: deeper than the posts (no shared planes)
    // diagonal braces from the posts' feet (outside the opening) — beams sit just in front of the posts
    for (const [a, sgn] of [[lo - w / 2, -1], [hi + w / 2, 1]] as [number, number][]) {
      const P = (along: number, y: number, dd: number): V => f.along === 'x' ? [along, y, f.z + f.nz * dd] : [f.z + f.nx * dd, y, along];
      const n: V = f.along === 'x' ? [0, 0, f.nz] : [f.nx, 0, 0];
      beam('wood', P(a + sgn * 0.75, 0.05, d1 + 0.07), P(a, 1.35, d1 + 0.07), 0.12, 0.16, mul(col, 0.85), n);
    }
  }

  // ------------------------------------------------------------------------------------------------ stake rows
  for (const st of O.stakes) {
    const R = rng(st.seed), L = Math.hypot(st.x1 - st.x0, st.z1 - st.z0), d: V = [(st.x1 - st.x0) / L, 0, (st.z1 - st.z0) / L], n: V = [st.nx, 0, st.nz];
    const cnt = Math.max(2, Math.round(L / STAKE.gap)), LOG: V = [0.66, 0.48, 0.34];
    // a heavy log along the row (the stakes are lashed to it), on two crossed trestles at the ends
    beam('wood', [st.x0 - d[0] * 0.3 + n[0] * 0.18, 0.5, st.z0 - d[2] * 0.3 + n[2] * 0.18], [st.x1 + d[0] * 0.3 + n[0] * 0.18, 0.56, st.z1 + d[2] * 0.3 + n[2] * 0.18], 0.2, 0.2, mul(LOG, 0.9), n);
    for (const [ex, ez] of [[st.x0, st.z0], [st.x1, st.z1]]) for (const sg of [-1, 1]) { const sh = sg > 0 ? 0.15 : 0; beam('wood', [ex - n[0] * (0.25 - sh) + d[0] * sg * 0.12, 0, ez - n[2] * (0.25 - sh) + d[2] * sg * 0.12], [ex + n[0] * (0.6 + sh) - d[0] * sg * 0.12, 0.62, ez + n[2] * (0.6 + sh) - d[2] * sg * 0.12], 0.13, 0.13, mul(LOG, 0.82), d); }
    for (let i = 0; i <= cnt; i++) {
      const f = i / cnt, base: V = [st.x0 + d[0] * L * f + (R() - 0.5) * 0.08, 0, st.z0 + d[2] * L * f + (R() - 0.5) * 0.08];
      const lean = STAKE.lean + (R() - 0.5) * 0.2 + (i % 2 ? 0.12 : -0.05), len = STAKE.len * (0.82 + R() * 0.28), side = (R() - 0.5) * 0.5;
      const dir = nrm(add(add(mul(n, Math.sin(lean)), [0, Math.cos(lean), 0]), mul(d, side * 0.35)));
      const B0: V = add(base, mul(n, -0.2)), w = STAKE.r * 2 * (0.95 + R() * 0.45), T0 = add(B0, mul(dir, len - w * 2.2)), tip = add(B0, mul(dir, len));
      const tn = 0.86 + R() * 0.22, col: V = [LOG[0] * tn * 1.2, LOG[1] * tn * 1.2, LOG[2] * tn * 1.2];
      const sideV = nrm(crs(dir, [0, 1, 0])) as V, ok = Math.hypot(...sideV) > 0.5 ? sideV : d;
      beam('wood', B0, T0, w, w, col, ok);
      // sharpened point: 4 triangles to the tip, pale cut wood
      const up = nrm(crs(ok, dir)), cut: V = [1.22, 1.06, 0.82];
      const c4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(T0, add(mul(ok, (a * w) / 2), mul(up, (b * w) / 2))));
      for (let k = 0; k < 4; k++) poly('flat', [c4[k], c4[(k + 1) % 4], tip], cut, T0);
      // every other stake has a short prop from the back
      if (i % 2 === 0) { const M = add(B0, mul(dir, len * 0.42)); beam('wood', add(base, mul(n, -0.75)), M, w * 0.6, w * 0.6, mul(col, 0.85), ok); }
    }
  }

  // ------------------------------------------------------------------------------------------------ junk barricades
  const PAINT: V[] = [[0.42, 0.78, 0.86], [1.05, 0.62, 0.36], [0.95, 0.92, 0.84], [0.5, 0.62, 1.0], [0.62, 0.84, 0.5]];
  for (const j of O.junk) {
    const R = rng(j.seed), L = Math.hypot(j.x1 - j.x0, j.z1 - j.z0), d: V = [(j.x1 - j.x0) / L, 0, (j.z1 - j.z0) / L], n: V = [j.nx, 0, j.nz];
    // tyres lying in a row (two high here and there) along the back
    for (let a = 0.35; a < L - 0.2; a += 0.82) {
      const P = add([j.x0, 0, j.z0], add(mul(d, a), mul(n, -0.25))), hi = R() < 0.5 ? 2 : 1;
      for (let k = 0; k < hi; k++) { const y = k * 0.24; band('flat', P[0], P[2], y, 0.38, y + 0.24, 0.38, seg, [0.25, 0.25, 0.27]); band('flat', P[0], P[2], y + 0.24, 0.38, y + 0.24, 0.19, seg, [0.31, 0.31, 0.33]); band('flat', P[0], P[2], y, 0.19, y + 0.24, 0.19, seg, [0.18, 0.18, 0.2], true); }
    }
    // leaned panels: car doors (window + handle) and bonnets, each its own paint, lean and turn
    let a = 0.05, i = 0;
    while (a < L - 0.3) {
      const door = i % 3 !== 1, w = door ? 0.95 : 1.3, h = door ? 1.25 : 1.1, lean = (door ? 0.3 : 0.42) + R() * 0.12, tw = (R() - 0.5) * 0.25;
      const mid = Math.min(a + w / 2, L - w / 2), col = mul(PAINT[Math.floor(R() * PAINT.length)], 0.9 + R() * 0.15);
      const t = nrm(add(d, mul(n, tw))), up = nrm(add([0, Math.cos(lean), 0], mul(n, -Math.sin(lean))));
      const base = add(add([j.x0, 0.02, j.z0], mul(d, mid)), mul(n, 0.12 + i % 2 * 0.07)), face = nrm(crs(t, up)), out = dot(face, n) > 0 ? face : mul(face, -1);
      const C = add(base, mul(up, h / 2)), th = 0.06;
      const P = (sx: number, sy: number, sz: number): V => add(add(add(C, mul(t, sx * w / 2)), mul(up, sy * h / 2)), mul(out, sz * th / 2));
      const q4 = (a1: V, b1: V, c1: V, d1: V, c: V, nn: V) => poly('flat', [a1, b1, c1, d1], c, null, nn);
      q4(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), col, out); q4(P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), mul(col, 0.7), mul(out, -1));
      q4(P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), mul(col, 0.85), up); q4(P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1), mul(col, 0.8), mul(t, -1)); q4(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), mul(col, 0.8), t);
      const W2 = (sx: number, sy: number): V => add(P(sx, sy, 1), mul(out, 0.012));
      if (door) { q4(W2(-0.78, 0.15), W2(0.7, 0.15), W2(0.55, 0.82), W2(-0.78, 0.82), [0.2, 0.26, 0.32], out); q4(W2(0.45, -0.05), W2(0.7, -0.05), W2(0.7, 0.02), W2(0.45, 0.02), [0.75, 0.76, 0.8], out); }
      else { q4(W2(-0.9, 0.55), W2(0.9, 0.55), W2(0.9, 0.62), W2(-0.9, 0.62), mul(col, 0.7), out); for (const rx of [-0.35, 0.35]) q4(W2(rx - 0.18, -0.6), W2(rx + 0.18, -0.6), W2(rx + 0.12, -0.15), W2(rx - 0.12, -0.15), [0.72, 0.42, 0.26], out); }
      a += w * (0.72 + R() * 0.2); i++;
    }
    // a plank nailed across the front
    beam('planks', add([j.x0, 0.78, j.z0], add(mul(d, -0.1), mul(n, 0.34))), add([j.x1, 0.62, j.z1], add(mul(d, 0.1), mul(n, 0.3))), 0.045, 0.2, [0.95, 0.84, 0.7], n);
  }

  // ------------------------------------------------------------------------------------------------ sandbags
  const BAG: V[] = [[0.7, 0.6, 0.4], [0.62, 0.55, 0.38], [0.76, 0.64, 0.44], [0.6, 0.58, 0.42]];
  for (const b of O.bags) {
    const R = rng(Math.round(b.x0 * 131 + b.z0 * 71 + b.y * 13)), alongX = b.x1 - b.x0 >= b.z1 - b.z0;
    const L = alongX ? b.x1 - b.x0 : b.z1 - b.z0, D = alongX ? b.z1 - b.z0 : b.x1 - b.x0;
    const rows = Math.max(1, Math.round(b.h / BAG_H)), ch = b.h / rows, deep = Math.max(1, Math.round(D / 0.66));
    for (let r = 0; r < rows; r++) for (let k = 0; k < deep; k++) {
      const bl = 0.62, n = Math.max(1, Math.round(L / bl)), w = L / n, sh = r % 2 ? w / 2 : 0;
      for (let i = -1; i < n; i++) {
        let a0 = i * w + sh + 0.02, a1 = a0 + w - 0.04; a0 = Math.max(a0, 0.012); a1 = Math.min(a1, L - 0.012); if (a1 - a0 < 0.12) continue;
        const d0 = (k * D) / deep + 0.01, d1 = ((k + 1) * D) / deep - 0.01, y0 = b.y + r * ch, y1 = y0 + ch * (0.96 + R() * 0.08) + (r === rows - 1 ? 0.02 : 0);
        const col = mul(BAG[Math.floor(R() * BAG.length)], 0.94 + R() * 0.12), bev = Math.min(0.11, ch * 0.47, (a1 - a0) * 0.3);
        if (alongX) bbox('flat', b.x0 + a0, y0, b.z0 + d0, b.x0 + a1, y1, b.z0 + d1, col, bev, true);
        else bbox('flat', b.x0 + d0, y0, b.z0 + a0, b.x0 + d1, y1, b.z0 + a1, col, bev, true);
      }
    }
  }

  // ------------------------------------------------------------------------------------------------ signs
  for (const s of O.signs) {
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw), t: V = [c, 0, -sn], n: V = [-sn, 0, -c], hw = SIGN.w / 2, y0 = s.y + SIGN.top - SIGN.h;
    for (const e of [-1, 1]) { const P = add([s.x, 0, s.z], mul(t, e * (hw - 0.15))); beam('wood', [P[0], s.y, P[2]], [P[0], s.y + SIGN.top + 0.12, P[2]], SIGN.post, SIGN.post, [0.82, 0.66, 0.5], t); }
    const C: V = add([s.x, y0 + SIGN.h / 2, s.z], mul(n, 0.08));
    for (let k = 0; k < 3; k++) { const yy = -SIGN.h / 2 + (k + 0.5) * (SIGN.h / 3), Ck = add(C, [0, yy, 0]); beam('planks', add(Ck, mul(t, -hw - (k === 1 ? 0.04 : 0))), add(Ck, mul(t, hw + (k === 2 ? 0.03 : 0))), 0.05, SIGN.h / 3 - 0.012, [0.86, 0.72, 0.56], n); } // the board: three planks (back + edges)
    decalQ(add(C, mul(n, 0.034)), t, [0, 1, 0], hw, SIGN.h / 2, n, s.cell);
  }

  // ------------------------------------------------------------------------------------------------ flags
  for (const f of O.flags) {
    band('flat', f.x, f.z, f.y, 0.055, f.y + f.h, 0.04, 6, [0.62, 0.62, 0.66]);
    band('flat', f.x, f.z, f.y + f.h, 0.07, f.y + f.h + 0.08, 0.03, 6, [0.5, 0.5, 0.52]);
    const d: V = [Math.cos(f.yaw), 0, Math.sin(f.yaw)], side: V = [-d[2], 0, d[0]], top = f.y + f.h - 0.08, H = 0.95, W = 1.6, strips = low ? 3 : 5;
    const [u0, v1, u1, v0] = cellUV(f.cell);
    for (let i = 0; i < strips; i++) {
      const f0 = i / strips, f1 = (i + 1) / strips, w0 = Math.sin(f0 * 5.2) * 0.12 * f0, w1 = Math.sin(f1 * 5.2) * 0.12 * f1, dr0 = f0 * f0 * 0.18, dr1 = f1 * f1 * 0.18;
      const A: V = add(add([f.x, top - H - dr0, f.z], mul(d, 0.06 + f0 * W)), mul(side, w0)), B: V = add(add([f.x, top - H - dr1, f.z], mul(d, 0.06 + f1 * W)), mul(side, w1));
      const At: V = [A[0], top - dr0 * 0.4, A[2]], Bt: V = [B[0], top - dr1 * 0.4, B[2]];
      const nn = nrm(crs([B[0] - A[0], 0, B[2] - A[2]], [0, 1, 0]));
      const ua = u0 + (u1 - u0) * f0, ub = u0 + (u1 - u0) * f1;
      poly('sign', [A, B, Bt, At], [1, 1, 1], null, nn, { uv: [[ua, v0], [ub, v0], [ub, v1], [ua, v1]] });
      poly('sign', [A, At, Bt, B], [0.85, 0.85, 0.85], null, mul(nn, -1), { uv: [[ua, v0], [ua, v1], [ub, v1], [ub, v0]] });
    }
  }

  // ------------------------------------------------------------------------------------------------ watch posts
  for (const p of O.posts) {
    const R = rng(Math.round(p.x * 17 + p.z * 29)), s = p.s, y = p.y, D = p.deck, wood: V = [0.86, 0.7, 0.54];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const X = p.x + sx * (s - 0.08), Z = p.z + sz * (s - 0.08);
      bbox('wood', X - 0.08, y, Z - 0.08, X + 0.08, y + D + 1.9, Z + 0.08, mul(wood, 0.95 + R() * 0.1), 0.02, false);
    }
    // X braces on two sides (in front of the legs)
    for (const sz of [-1, 1]) beam('wood', [p.x - s + 0.1, y + 0.2, p.z + sz * (s + 0.02)], [p.x + s - 0.1, y + D - 0.25, p.z + sz * (s + 0.02)], 0.06, 0.12, mul(wood, 0.82), [0, 0, sz]);
    for (const sx of [-1, 1]) beam('wood', [p.x + sx * (s + 0.02), y + 0.2, p.z + s - 0.1], [p.x + sx * (s + 0.02), y + D - 0.25, p.z - s + 0.1], 0.06, 0.12, mul(wood, 0.82), [sx, 0, 0]);
    bbox('planks', p.x - s - 0.05, y + D - 0.12, p.z - s - 0.05, p.x + s + 0.05, y + D, p.z + s + 0.05, [1, 0.92, 0.82], 0.02, false); // deck overhangs the legs (no shared planes)
    // half walls: planks on three sides, a scrap sheet on the front
    for (const [sx, sz] of [[-1, 0], [1, 0], [0, 1]] as [number, number][]) {
      const a0: V = sx ? [p.x + sx * (s + 0.09), y + D, p.z - s] : [p.x - s, y + D, p.z + sz * (s + 0.09)];
      for (let k = 0; k < 3; k++) { const yy = y + D + 0.15 + k * 0.3; const A2: V = sx ? [a0[0], yy, p.z - s - 0.05] : [p.x - s - 0.05, yy, a0[2]], B2: V = sx ? [a0[0], yy, p.z + s + 0.05] : [p.x + s + 0.05, yy, a0[2]];
        beam('planks', A2, B2, 0.04, 0.26, [0.95 + R() * 0.1, 0.84, 0.7], sx ? [sx, 0, 0] : [0, 0, sz]); }
    }
    const fz = p.z - s - 0.12; poly('scrap', [[p.x - s, y + D, fz], [p.x + s, y + D, fz], [p.x + s, y + D + 1.0, fz], [p.x - s, y + D + 1.0, fz]], [0.62, 0.92, 0.95], null, [0, 0, -1], { uv: [[0, 0], [s, 0], [s, 0.5], [0, 0.5]] });
    // tin roof, sloping to the back
    const ry0 = y + D + 1.9, ry1 = ry0 + 0.32;
    poly('scrap', [[p.x - s - 0.25, ry1, p.z - s - 0.3], [p.x + s + 0.25, ry1, p.z - s - 0.3], [p.x + s + 0.25, ry0, p.z + s + 0.3], [p.x - s - 0.25, ry0, p.z + s + 0.3]], [1.08, 0.7, 0.5], null, [0, 1, 0.2], { uv: [[0, 0], [1.2, 0], [1.2, 1.4], [0, 1.4]] });
    poly('flat', [[p.x - s - 0.25, ry1, p.z - s - 0.3], [p.x - s - 0.25, ry0, p.z + s + 0.3], [p.x + s + 0.25, ry0, p.z + s + 0.3], [p.x + s + 0.25, ry1, p.z - s - 0.3]], [0.4, 0.3, 0.26], null, [0, -1, 0]);
    // look-only ladder on the back
    const lz = p.z + s + 0.14;
    for (const lx of [-0.24, 0.24]) bbox('wood', p.x + lx - 0.04, y, lz - 0.03, p.x + lx + 0.04, y + D + 0.4, lz + 0.03, wood, 0.01, false);
    for (let r = 0.35; r < D; r += 0.36) bbox('wood', p.x - 0.2, y + r, lz - 0.025, p.x + 0.2, y + r + 0.05, lz + 0.025, mul(wood, 0.9), 0.008, false);
  }

  // ------------------------------------------------------------------------------------------------ camp things
  const SLEEP: V[] = [[0.5, 0.78, 1.0], [0.42, 0.82, 0.52], [1.05, 0.66, 0.34], [0.72, 0.52, 0.92], [0.4, 0.74, 0.72]];
  const DRUMC: V[] = [[0.42, 0.62, 1.05], [0.46, 0.82, 0.42], [0.72, 0.74, 0.78], [0.36, 0.5, 0.78]];
  const thingGeo = (T: Thing) => {
    const R = rng(T.seed), c = Math.cos(T.yaw), s = Math.sin(T.yaw), y = T.y;
    const L = (a: number, b: number): [number, number] => [T.x + a * c - b * s, T.z + a * s + b * c]; // local (along, across) → world
    /** turned box via polys (bbox can't turn) */
    const tbox = (a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, col: V, m: 'flat' | 'planks' | 'wood' = 'flat', bottom = false) => {
      const P = (a: number, b: number, yy: number): V => { const [x, z] = L(a, b); return [x, yy, z]; };
      const C: V = (() => { const [x, z] = L((a0 + a1) / 2, (b0 + b1) / 2); return [x, (y0 + y1) / 2, z]; })();
      const g = m === 'flat' ? undefined : { g: (y1 - y0 > Math.max(a1 - a0, b1 - b0) ? [0, 1, 0] : a1 - a0 >= b1 - b0 ? [c, 0, s] : [-s, 0, c]) as V };
      poly(m, [P(a0, b0, y1), P(a1, b0, y1), P(a1, b1, y1), P(a0, b1, y1)], col, C, undefined, g);
      poly(m, [P(a0, b0, y0), P(a1, b0, y0), P(a1, b0, y1), P(a0, b0, y1)], mul(col, 0.94), C, undefined, g);
      poly(m, [P(a0, b1, y0), P(a1, b1, y0), P(a1, b1, y1), P(a0, b1, y1)], mul(col, 0.94), C, undefined, g);
      poly(m, [P(a0, b0, y0), P(a0, b1, y0), P(a0, b1, y1), P(a0, b0, y1)], mul(col, 0.9), C, undefined, g);
      poly(m, [P(a1, b0, y0), P(a1, b1, y0), P(a1, b1, y1), P(a1, b0, y1)], mul(col, 0.9), C, undefined, g);
      if (bottom) poly(m, [P(a0, b0, y0), P(a1, b0, y0), P(a1, b1, y0), P(a0, b1, y0)], col, C, undefined, g);
    };
    const H = THING[T.k];
    switch (T.k) {
      case 'tent': {
        // A-frame canvas tent: ridge along the local length, two roof slopes, closed back, open dark front, poles + pegs
        const TC: V[] = [[0.62, 0.72, 0.46], [0.95, 0.62, 0.36], [0.5, 0.66, 0.82]], col = TC[Math.floor(R() * TC.length)];
        const P = (a: number, b: number, yy: number): V => { const [x, z] = L(a, b); return [x, yy, z]; };
        const hx = 1.15, hz = 0.9, H = 1.45, C: V = [T.x, y + 0.6, T.z];
        poly('flat', [P(-hx, -hz, y), P(hx, -hz, y), P(hx, 0, y + H), P(-hx, 0, y + H)], col, C);
        poly('flat', [P(-hx, hz, y), P(-hx, 0, y + H), P(hx, 0, y + H), P(hx, hz, y)], mul(col, 0.88), C);
        poly('flat', [P(-hx, -hz, y), P(-hx, 0, y + H), P(-hx, hz, y)], mul(col, 0.8), C); // back
        // front: the canvas flaps pulled aside, the dark inside, a patch
        poly('flat', [P(hx, -hz, y), P(hx, -hz * 0.42, y), P(hx, -0.05, y + H - 0.05)], mul(col, 0.8), C);
        poly('flat', [P(hx, hz * 0.42, y), P(hx, hz, y), P(hx, 0.05, y + H - 0.05)], mul(col, 0.8), C);
        poly('flat', [P(hx - 0.02, -hz * 0.42, y + 0.01), P(hx - 0.02, hz * 0.42, y + 0.01), P(hx - 0.02, 0, y + H - 0.12)], [0.16, 0.14, 0.13], C);
        const pc: V = [1.05, 0.95, 0.6], sl = (a: number, b: number): V => { const p = P(a, b, y + H * (1 - Math.abs(b) / hz)); const nn = nrm(add(mul([-s, 0, c] as V, -H / hz), [0, 1, 0])); return add(p, mul(nn, 0.012)); };
        poly('flat', [sl(-0.35, -0.62), sl(0.15, -0.62), sl(0.15, -0.3), sl(-0.35, -0.3)], pc, null, nrm(add(mul([-s, 0, c] as V, -H / hz), [0, 1, 0]))); // a patch on the canvas
        for (const a of [-hx - 0.06, hx + 0.06]) { const B = P(a, 0, y), Tp = P(a, 0, y + H + 0.14); beam('wood', B, Tp, 0.05, 0.05, [0.62, 0.48, 0.34], [c, 0, s]); }
        break;
      }
      case 'mattress': {
        const col = R() < 0.5 ? [0.96, 0.94, 0.86] as V : [0.78, 0.88, 1.0] as V;
        tbox(-0.95, -0.45, 0.95, 0.45, y, y + 0.16, col);
        tbox(0.55, -0.32, 0.88, 0.32, y + 0.16, y + 0.25, [1.05, 1.04, 1.0]); // pillow
        const bc = SLEEP[Math.floor(R() * SLEEP.length)]; tbox(-0.92, -0.48, 0.32, 0.48, y + 0.1, y + 0.2, bc); // blanket (wider: its sides stand out)
        break;
      }
      case 'sleepbag': {
        const bc = SLEEP[Math.floor(R() * SLEEP.length)];
        tbox(-0.95, -0.36, 0.7, 0.36, y, y + 0.16, bc); tbox(0.7, -0.3, 0.95, 0.3, y, y + 0.13, mul(bc, 0.8));
        tbox(-0.4, -0.37, -0.3, 0.37, y + 0.02, y + 0.17, mul(bc, 0.7)); // strap
        break;
      }
      case 'cot': {
        for (const a of [-0.88, 0.88]) for (const b of [-0.3, 0.3]) tbox(a - 0.03, b - 0.03, a + 0.03, b + 0.03, y, y + 0.34, [0.5, 0.52, 0.5]);
        tbox(-0.98, -0.38, 0.98, 0.38, y + 0.34, y + 0.4, [0.62, 0.66, 0.42]);
        tbox(-0.5, -0.36, 0.6, 0.36, y + 0.38, y + 0.47, SLEEP[Math.floor(R() * SLEEP.length)]);
        break;
      }
      case 'rug': tbox(-1.1, -0.75, 1.1, 0.75, y + 0.004, y + 0.022, [0.95, 0.55, 0.42]); tbox(-0.9, -0.55, 0.9, 0.55, y + 0.022, y + 0.026, [1.05, 0.86, 0.5]); break;
      case 'table': {
        for (const a of [-0.65, 0.65]) for (const b of [-0.36, 0.36]) tbox(a - 0.05, b - 0.05, a + 0.05, b + 0.05, y, y + 0.72, [0.7, 0.55, 0.42], 'wood');
        tbox(-0.75, -0.45, 0.75, 0.45, y + 0.72, y + 0.78, [1, 0.9, 0.78], 'planks');
        // stuff on it: a lamp, cups, a map
        band('flat', ...L(0.4, 0.1), y + 0.78, 0.07, y + 0.98, 0.06, 6, [0.4, 0.62, 0.66]); band('flat', ...L(-0.3, -0.2), y + 0.78, 0.05, y + 0.88, 0.05, 6, [1.0, 1.0, 0.95]);
        tbox(-0.55, 0.0, -0.05, 0.34, y + 0.78, y + 0.785, [1.08, 1.02, 0.84]);
        break;
      }
      case 'chair': {
        for (const a of [-0.18, 0.18]) for (const b of [-0.18, 0.18]) tbox(a - 0.03, b - 0.03, a + 0.03, b + 0.03, y, y + 0.45, [0.68, 0.54, 0.4], 'wood');
        tbox(-0.22, -0.22, 0.22, 0.22, y + 0.45, y + 0.5, [0.95, 0.82, 0.66], 'planks'); tbox(-0.22, 0.18, 0.22, 0.23, y + 0.5, y + 0.9, [0.9, 0.78, 0.62], 'planks');
        break;
      }
      case 'bench': {
        for (const a of [-0.85, 0.85]) for (const b of [-0.3, 0.3]) tbox(a - 0.05, b - 0.05, a + 0.05, b + 0.05, y, y + 0.86, [0.6, 0.62, 0.66]);
        tbox(-0.95, -0.38, 0.95, 0.38, y + 0.86, y + 0.92, [1, 0.88, 0.74], 'planks'); tbox(-0.85, -0.3, 0.85, 0.3, y + 0.22, y + 0.26, [0.95, 0.84, 0.7], 'planks');
        tbox(0.55, -0.2, 0.8, 0.05, y + 0.92, y + 1.06, [0.5, 0.62, 0.92]); // tool box
        tbox(-0.6, -0.1, -0.1, -0.04, y + 0.92, y + 0.95, [0.6, 0.6, 0.64]); tbox(-0.2, -0.13, -0.08, -0.01, y + 0.92, y + 0.97, [0.68, 0.45, 0.3]); // a wrench + handle
        break;
      }
      case 'drum': case 'firebarrel': {
        const col = T.k === 'firebarrel' ? [0.72, 0.5, 0.38] as V : DRUMC[Math.floor(R() * DRUMC.length)];
        band('flat', T.x, T.z, y, 0.3, y + 0.88, 0.3, seg, col);
        for (const f of [0.3, 0.62]) band('flat', T.x, T.z, y + f - 0.03, 0.312, y + f + 0.03, 0.312, seg, mul(col, 0.8));
        const ring: V[] = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; ring.push([T.x + Math.cos(a) * 0.3, y + 0.88, T.z + Math.sin(a) * 0.3]); }
        if (T.k === 'drum') { poly('flat', ring, mul(col, 1.05), null, [0, 1, 0]); break; }
        band('flat', T.x, T.z, y + 0.6, 0.28, y + 0.88, 0.28, seg, [0.22, 0.17, 0.14], true); // sooty inside wall
        poly('flat', ring.map((p) => [p[0], y + 0.6, p[2]] as V), [0.2, 0.16, 0.14], null, [0, 1, 0]);
        // flames: three tilted tongues (static, bright)
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + R(), r0 = 0.12, cx = T.x + Math.cos(a) * 0.08, cz = T.z + Math.sin(a) * 0.08, h = 0.35 + R() * 0.3, tip: V = [cx + Math.cos(a) * 0.05, y + 0.9 + h, cz + Math.sin(a) * 0.05];
          const base: V[] = [0, 1, 2].map((j) => { const b = a + (j / 3) * Math.PI * 2; return [cx + Math.cos(b) * r0, y + 0.66, cz + Math.sin(b) * r0] as V; });
          for (let j = 0; j < 3; j++) poly('flat', [base[j], base[(j + 1) % 3], tip], k === 1 ? [1, 0.86, 0.3] : [1, 0.52, 0.16], [cx, y + 0.8, cz]);
        }
        break;
      }
      case 'campfire': {
        for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, [x, z] = L(Math.cos(a) * 0.52, Math.sin(a) * 0.52), r = 0.09 + R() * 0.04, g = 0.46 + R() * 0.16; bbox('flat', x - r, y, z - r, x + r, y + r * 1.4, z + r, [g, g, g * 1.02], 0.04, false); }
        tbox(-0.36, -0.36, 0.36, 0.36, y + 0.004, y + 0.03, [0.36, 0.33, 0.32]); // ash
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.4, [x0, z0] = L(Math.cos(a) * 0.38, Math.sin(a) * 0.38), [x1, z1] = L(-Math.cos(a) * 0.12, -Math.sin(a) * 0.12); beam('wood', [x0, y + 0.06, z0], [x1, y + 0.2, z1], 0.09, 0.09, [0.36, 0.26, 0.22], [-(z1 - z0), 0, x1 - x0]); }
        // cooking tripod + pot
        const top: V = [T.x, y + 1.0, T.z];
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.2; const F: V = [T.x + Math.cos(a) * 0.62, y, T.z + Math.sin(a) * 0.62]; beam('wood', F, top, 0.05, 0.05, [0.66, 0.52, 0.38], nrm([-Math.sin(a), 0, Math.cos(a)])); }
        band('flat', T.x, T.z, y + 0.42, 0.13, y + 0.62, 0.16, seg, [0.32, 0.34, 0.38]);
        break;
      }
      case 'supplies': {
        // pallet base, then cardboard boxes, a crate of cans and blue water jugs
        tbox(-0.6, -0.5, 0.6, 0.5, y, y + 0.14, [0.92, 0.82, 0.68], 'wood');
        tbox(-0.56, -0.46, 0.04, 0.12, y + 0.14, y + 0.62, [1.02, 0.84, 0.6], 'planks', true);
        tbox(0.08, -0.46, 0.56, 0.02, y + 0.14, y + 0.58, [0.98, 0.82, 0.58], 'planks', true);
        tbox(-0.5, -0.4, 0.0, 0.08, y + 0.62, y + 1.08, [1.0, 0.86, 0.62], 'planks', true);
        for (let k = 0; k < 3; k++) { const [x, z] = L(0.15 + k * 0.15, 0.3); band('flat', x, z, y + 0.14, 0.07, y + 0.48, 0.07, 7, [0.5, 0.78, 1.1]); band('flat', x, z, y + 0.48, 0.03, y + 0.54, 0.03, 6, [0.9, 0.9, 0.95]); }
        for (let k = 0; k < 4; k++) { const [x, z] = L(0.16 + (k % 2) * 0.17, 0.1 + Math.floor(k / 2) * 0.0 - 0.3 + 0.12); band('flat', x, z, y + 0.58, 0.055, y + 0.7, 0.055, 6, [0.85, 0.88, 0.92]); }
        break;
      }
      case 'water': for (let k = 0; k < 3; k++) { const [x, z] = L(-0.24 + k * 0.24, (k % 2) * 0.1 - 0.05); band('flat', x, z, y, 0.11, y + 0.38, 0.11, 7, [0.5, 0.8, 1.12]); band('flat', x, z, y + 0.38, 0.04, y + 0.46, 0.04, 6, [0.95, 0.95, 1.0]); } break;
      case 'tyres': for (let k = 0; k < 3; k++) { const yy = y + k * 0.25; band('flat', T.x, T.z, yy, 0.4, yy + 0.24, 0.4, seg, [0.25, 0.25, 0.27]); band('flat', T.x, T.z, yy + 0.24, 0.4, yy + 0.24, 0.2, seg, [0.3, 0.3, 0.32]); band('flat', T.x, T.z, yy, 0.2, yy + 0.24, 0.2, seg, [0.2, 0.2, 0.22], true); } break;
      case 'crate': crate({ x: T.x, z: T.z, s: 0.9, y }, T.seed); break;
    }
    void H;
  };
  O.things.forEach(thingGeo);
  void rnd;
  return { bufs: K.bufs, faces: K.faces };
}

export class OccupiedView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, map: MapData, q: Quality) {
    if (!map.occupied) return;
    const W = map.zones.warehouse, halls: Hall[] = [[W.min.x, W.min.z, W.max.x, W.max.z, 7]];
    // the other roofed rooms where pieces stand inside (warm even light there, not the sun)
    const gh = map.garage?.hall, go = map.garage?.office, hq = map.military?.hq as any, cs = map.crash?.shop;
    if (gh) halls.push([gh.x0, gh.z0, gh.x1, gh.z1, gh.eave]);
    if (go) halls.push([go.x0, go.z0, go.x1, go.z1, go.h]);
    if (hq) halls.push([hq.x0, hq.z0, hq.x1, hq.z1, 7.4]);
    if (cs) halls.push([cs.x0, cs.z0, cs.x1, cs.z1, cs.h]);
    halls.push([-57, 44, -45, 53, 3.4]); // command building
    const g = buildOccupiedGeo(map.occupied, q, halls);
    const BB = BABYLON, atlas = () => {
      const c = occupiedCanvas(), t = new BB.DynamicTexture('occ_atlas', { width: c.width, height: c.height }, scene, true);
      t.getContext().drawImage(c, 0, 0); t.update(true); t.hasAlpha = true; t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = q === 0 ? 1 : 4;
      return t;
    };
    for (const mesh of toonMeshes(scene, g.bufs, q, atlas, 'occ_', 48)) {
      if (mesh.name.startsWith('occ_sign') && mesh.material && !mesh.material.__z) { mesh.material.unfreeze(); mesh.material.zOffset = -1; mesh.material.__z = 1; mesh.material.freeze(); }
      this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3;
    }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
