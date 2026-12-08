// The Abandoned Sewers (v1.165.0) in the cartoon look: built once with the toon kit (bevelled shapes, light baked into
// vertex colours, unlit materials, one mesh per material). Round brick tunnels with raised concrete walkways beside
// slow, dirty green-brown water; yellow + green caged lamps (some flicker, some dead), rusty pipes, drains pouring
// into the channels, moss on the damp walls, rubbish everywhere. Water = one cheap scrolling texture (no reflections).
// Layout + collision: sim/sewers (the same spec).
import type { Quality } from '../gfx/envTextures';
import { type Sewers, floorGrid, GRID, subtract, waterRects, WATER_Y, WATER_BED } from '../../sim/sewers';
import type { R4 } from '../../sim/factory';
import { type V, dot, norm, sub, cross, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';

declare const BABYLON: any;

const LAMP_COL = { yellow: [1.0, 0.8, 0.42] as V, green: [0.46, 1.0, 0.52] as V };

/** World geometry (pure: kit buffers + recorded faces, so tests can check it) + the water quads. */
export function buildSewerGeo(s: Sewers, q: Quality) {
  const water = waterRects(s), inWater = (x: number, z: number) => water.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const ceilAt = (x: number, z: number) => { for (const f of s.floors) if (x > f.r[0] && x < f.r[2] && z > f.r[1] && z < f.r[3]) return f; return null; };
  const lamps = s.lamps.map((l) => ({ ...l, p: [l.x + l.n[0] * 0.3, l.y, l.z + l.n[1] * 0.3] as V }));
  // solids that shade the floor around them (contact shadows)
  const solids: [number, number, number, number, number][] = s.props.map((p) => [p.r[0], p.r[1], p.r[2], p.r[3], p.h]);
  for (const [x, z, , kind] of s.cases) { const h = kind === 'barrel' ? 0.36 : 0.45; solids.push([x - h, z - h, x + h, z + h, kind === 'barrel' ? 1.05 : 0.9]); }
  const shade = (p: V) => {
    let k = 0;
    for (const [x0, z0, x1, z1, h] of solids) {
      if (p[1] > h) continue;
      const dx = Math.max(x0 - p[0], 0, p[0] - x1), dz = Math.max(z0 - p[2], 0, p[2] - z1), d = Math.hypot(dx, dz);
      if (d < 0.8) k = Math.max(k, (1 - d / 0.8) * (1 - Math.max(0, p[1]) / Math.max(0.5, h)));
    }
    return 1 - 0.5 * k;
  };
  const pool = (L: V, n: V, p: V, R: number, st: number) => {
    const d = Math.hypot(L[0] - p[0], L[1] - p[1], L[2] - p[2]);
    if (d > R) return 0;
    return st * (1 - d / R) ** 2 * (0.35 + 0.65 * Math.max(0, dot(n, norm(sub(L, p)))));
  };
  const BRIGHT = 1.0;
  const light = (n: V, p: V): V => {
    // much darker than the district: a cold, faint ambient with a green tint, then the lamps
    const amb = 0.17 + 0.05 * Math.max(0, n[1]) + 0.025 * Math.max(0, -n[1]);
    let r = amb * 0.82, g = amb * 1.0, b = amb * 0.92;
    for (const l of lamps) {
      const k = pool(l.p, n, p, l.state === 'on' ? 11 : 9, l.state === 'on' ? 1.45 : l.state === 'flicker' ? 0.5 : 0);
      if (k > 0) { const c = LAMP_COL[l.col]; r += k * c[0] * 0.75; g += k * c[1] * 0.75; b += k * c[2] * 0.75; }
    }
    const sh = p[1] < 1.6 ? shade(p) : 1;
    return [r * sh * BRIGHT, g * sh * BRIGHT, b * sh * BRIGHT];
  };
  const K = makeKit(light, 515151);
  const { poly, bbox, beam, band, fan, rnd, crate, pallet } = K;
  const CONC: V = [0.82, 0.84, 0.78], CONC_D: V = [0.62, 0.64, 0.58], BRICK: V = [0.98, 0.84, 0.74], MOSS: V = [0.42, 0.62, 0.3], MOSS_D: V = [0.3, 0.46, 0.24];
  const RUST: V = [0.78, 0.46, 0.28], STEEL: V = [0.5, 0.56, 0.6], DARK: V = [0.2, 0.22, 0.22], OLIVE: V = [0.52, 0.6, 0.36], GRATE: V = [0.34, 0.36, 0.36];
  const tube = (m: 'flat' | 'concrete', A: V, Bp: V, r: number, n: number, col: V, caps = true, r1 = r) => {
    const d = norm(sub(Bp, A)), ref0: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(d, ref0)), w = cross(d, u);
    const R = (P: V, rr: number, t: number): V => [P[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * rr, P[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * rr, P[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * rr];
    const C: V = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
    for (let k = 0; k < n; k++) { const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2; poly(m, [R(A, r, t0), R(A, r, t1), R(Bp, r1, t1), R(Bp, r1, t0)], col, C); }
    if (caps) {
      const ca: V[] = [], cb: V[] = []; for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2; ca.push(R(A, r, t)); cb.push(R(Bp, r1, t)); }
      const Cd: V = [col[0] * 0.82, col[1] * 0.82, col[2] * 0.82]; poly(m, ca, Cd, Bp); poly(m, cb, Cd, A);
    }
  };
  const ring = (c: V, n: V, r: number, seg: number, y = 0): V[] => { // points of a circle in the plane ⟂ n
    const ref0: V = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(n, ref0)), w = cross(n, u);
    return Array.from({ length: seg }, (_, k) => { const t = (k / seg) * Math.PI * 2 + y; return [c[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, c[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, c[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r] as V; });
  };

  // ---------------------------------------------------------------- walkways (1 m tiles so the lamp pools show) + kerbs
  let tileN = 0;
  for (const f of s.floors) for (const r of subtract(f.r, [...water, ...s.bridges])) {
    for (let x = r[0]; x < r[2] - 0.01; x += 1) for (let z = r[1]; z < r[3] - 0.01; z += 1) {
      const x1 = Math.min(r[2], x + 1), z1 = Math.min(r[3], z + 1), t = 0.92 + ((tileN++ * 37) % 11) / 90;
      poly('concrete', [[x, 0, z], [x1, 0, z], [x1, 0, z1], [x, 0, z1]], f.room === 'chamber' ? [t * 0.86, t * 0.82, t * 0.78] : [t * 0.9, t * 0.92, t * 0.86], null, [0, 1, 0]);
    }
  }
  // kerb faces: every edge between a walkway and the water drops 0.35 m (only the part above the bed)
  const G = floorGrid(s), X = (i: number) => G.x0 + i * GRID, Z = (j: number) => G.z0 + j * GRID;
  const wet = (i: number, j: number) => G.at(i, j) >= 0 && inWater(X(i) + GRID / 2, Z(j) + GRID / 2);
  const dry = (i: number, j: number) => G.at(i, j) >= 0 && !inWater(X(i) + GRID / 2, Z(j) + GRID / 2);
  // edge runs (merged) between cells a and b: horizontal edges (between rows) and vertical (between columns)
  type Run = { x0: number; z0: number; x1: number; z1: number; n: V };
  const runs = (want: (a: [number, number], b: [number, number]) => boolean): Run[] => {
    const out: Run[] = [];
    for (let j = 0; j <= G.nz; j++) for (const sgn of [1, -1]) { // edge at z = Z(j); a = cell below (j-1), b = cell above (j)
      let start = -1;
      for (let i = 0; i <= G.nx; i++) {
        const a: [number, number] = sgn > 0 ? [i, j - 1] : [i, j], b: [number, number] = sgn > 0 ? [i, j] : [i, j - 1];
        const on = i < G.nx && want(a, b);
        if (on && start < 0) start = i;
        if (!on && start >= 0) { out.push({ x0: X(start), z0: Z(j), x1: X(i), z1: Z(j), n: [0, 0, -sgn] }); start = -1; }
      }
    }
    for (let i = 0; i <= G.nx; i++) for (const sgn of [1, -1]) {
      let start = -1;
      for (let j = 0; j <= G.nz; j++) {
        const a: [number, number] = sgn > 0 ? [i - 1, j] : [i, j], b: [number, number] = sgn > 0 ? [i, j] : [i - 1, j];
        const on = j < G.nz && want(a, b);
        if (on && start < 0) start = j;
        if (!on && start >= 0) { out.push({ x0: X(i), z0: Z(start), x1: X(i), z1: Z(j), n: [-sgn, 0, 0] }); start = -1; }
      }
    }
    return out;
  };
  // kerb: a = dry walkway cell, b = wet cell → face looks into the water (from the walkway side towards b)
  for (const k of runs((a, b) => dry(a[0], a[1]) && wet(b[0], b[1]))) {
    const n: V = [-k.n[0], 0, -k.n[2]];
    poly('concrete', [[k.x0, WATER_BED, k.z0], [k.x1, WATER_BED, k.z1], [k.x1, 0, k.z1], [k.x0, 0, k.z0]], CONC_D, null, n);
    // a slimy green line just above the water
    const o = 0.006; poly('flat', [[k.x0 + n[0] * o, WATER_Y - 0.01, k.z0 + n[2] * o], [k.x1 + n[0] * o, WATER_Y - 0.01, k.z1 + n[2] * o], [k.x1 + n[0] * o, WATER_Y + 0.07, k.z1 + n[2] * o], [k.x0 + n[0] * o, WATER_Y + 0.07, k.z0 + n[2] * o]], MOSS, null, n);
  }
  // kerb edging: a painted worn lip along the walkway edge (some missing)
  // ---------------------------------------------------------------- walls (floor edges against solid)
  const roomOf = (i: number, j: number) => s.floors[G.at(i, j)];
  const springOf = (i: number, j: number) => { const f = roomOf(i, j); return f.room === 'arm' ? 2.6 : f.ceil; };
  let wallN = 0, ledgeN = 0;
  for (const k of runs((a, b) => G.at(a[0], a[1]) >= 0 && G.at(b[0], b[1]) < 0)) {
    // the wall faces back into the room: n points from the wall (b) to the room (a)
    const n: V = [k.n[0], 0, k.n[2]] /* k.n points into the room (cell a) */;
    const ci = Math.floor((((k.x0 + k.x1) / 2) + n[0] * 0.25 - G.x0) / GRID), cj = Math.floor((((k.z0 + k.z1) / 2) + n[2] * 0.25 - G.z0) / GRID);
    if (G.at(ci, cj) < 0) continue;
    const top = springOf(ci, cj), wetR = wet(ci, cj), y0 = wetR ? WATER_BED : 0;
    const L = Math.hypot(k.x1 - k.x0, k.z1 - k.z0), D: V = [(k.x1 - k.x0) / L, 0, (k.z1 - k.z0) / L];
    const P = (t: number, y: number): V => [k.x0 + D[0] * t, y, k.z0 + D[2] * t];
    const tone = 0.93 + ((wallN++ * 29) % 9) / 60;
    for (let t = 0; t < L - 0.001; t += 2) {
      const t1 = Math.min(L, t + 2);
      poly('concrete', [P(t, y0), P(t1, y0), P(t1, 0.7), P(t, 0.7)], [MOSS_D[0] * 1.35 * tone, MOSS_D[1] * 1.35 * tone, MOSS_D[2] * 1.35 * tone], null, n); // damp, mossy foot
      poly('brick', [P(t, 0.7), P(t1, 0.7), P(t1, top), P(t, top)], [BRICK[0] * tone, BRICK[1] * tone, BRICK[2] * tone * 0.96], null, n);
    }
    // a concrete ledge at the foot (only on dry walkways)
    const ly = 0.08 + (ledgeN++) * 0.0015; // ledges meeting in a corner never share a plane
    if (!wetR && L > 0.9) beam('concrete', [k.x0 + n[0] * 0.07 + D[0] * 0.02, ly, k.z0 + n[2] * 0.07 + D[2] * 0.02], [k.x1 + n[0] * 0.07 - D[0] * 0.02, ly, k.z1 + n[2] * 0.07 - D[2] * 0.02], 0.14, 0.18, [CONC[0] * 0.8, CONC[1] * 0.82, CONC[2] * 0.76], [0, 1, 0]);
    // damp streaks running down from the top (dark, each on its own offset)
    for (let t = 0.6 + rnd() * 1.2; t < L - 0.4; t += 1.6 + rnd() * 2.4) {
      const w = 0.25 + rnd() * 0.4, y1 = top - 0.05, y2 = top - 0.8 - rnd() * 1.4, o = 0.004 + (wallN % 5) * 0.0015;
      poly('flat', [[P(t, y2)[0] + n[0] * o, y2, P(t, y2)[2] + n[2] * o], [P(t + w, y2)[0] + n[0] * o, y2 + 0.2, P(t + w, y2)[2] + n[2] * o], [P(t + w, y1)[0] + n[0] * o, y1, P(t + w, y1)[2] + n[2] * o], [P(t, y1)[0] + n[0] * o, y1, P(t, y1)[2] + n[2] * o]],
        [0.36, 0.4, 0.3], null, n);
    }
    // moss patches at the foot
    for (let t = 0.5 + rnd(); t < L - 0.6; t += 2.2 + rnd() * 3) {
      const c = P(t, 0.72), o = 0.012 + (wallN % 4) * 0.002, ctr: V = [c[0] + n[0] * o, 0.75 + rnd() * 0.25, c[2] + n[2] * o], ringP: V[] = [];
      for (let q2 = 0; q2 < 9; q2++) { const a = (q2 / 9) * Math.PI * 2, rr = 0.16 + rnd() * 0.18; ringP.push([ctr[0] + D[0] * Math.cos(a) * rr * 1.5, ctr[1] + Math.sin(a) * rr * (a > 0 && a < Math.PI ? 1.4 : 0.6), ctr[2] + D[2] * Math.cos(a) * rr * 1.5]); }
      fan('flat', ctr, ringP, n, rnd() < 0.5 ? MOSS : [0.5, 0.66, 0.32], D, [0, 1, 0]);
    }
  }
  // headers where a low room opens into a high one (the door into the boss chamber)
  for (const k of runs((a, b) => G.at(a[0], a[1]) >= 0 && G.at(b[0], b[1]) >= 0 && roomOf(a[0], a[1]).room === 'chamber' && roomOf(b[0], b[1]).room === 'door')) {
    const n: V = [k.n[0], 0, k.n[2]] /* k.n points into the room (cell a) */;
    poly('brick', [[k.x0, 2.6, k.z0], [k.x1, 2.6, k.z1], [k.x1, 6, k.z1], [k.x0, 6, k.z0]], BRICK, null, n);
    beam('concrete', [k.x0 - 0.3, 2.77, k.z0 + n[2] * 0.17], [k.x1 + 0.3, 2.77, k.z1 + n[2] * 0.17], 0.3, 0.3, CONC_D, [0, 0, 1]); // lintel (off the wall)
  }

  // ---------------------------------------------------------------- ceilings (flat rooms) + vaults (tunnels)
  for (const f of s.floors) if (f.room !== 'arm') {
    const [x0, z0, x1, z1] = f.r;
    for (let x = x0; x < x1 - 0.01; x += 2) for (let z = z0; z < z1 - 0.01; z += 2)
      poly('concrete', [[x, f.ceil, z], [Math.min(x1, x + 2), f.ceil, z], [Math.min(x1, x + 2), f.ceil, Math.min(z1, z + 2)], [x, f.ceil, Math.min(z1, z + 2)]], [0.6, 0.62, 0.58], null, [0, -1, 0]);
    if (f.room === 'chamber' || f.room === 'hub') { // heavy concrete beams under the ceiling
      const along = f.room === 'chamber' ? 'z' : 'x';
      for (let u = (along === 'z' ? x0 : z0) + 3; u < (along === 'z' ? x1 : z1) - 1; u += 4) {
        if (along === 'z') beam('concrete', [u, f.ceil - 0.27, z0 + 0.02], [u, f.ceil - 0.27, z1 - 0.02], 0.4, 0.5, CONC_D, [1, 0, 0]);
        else beam('concrete', [x0 + 0.02, f.ceil - 0.27, u], [x1 - 0.02, f.ceil - 0.27, u], 0.4, 0.5, CONC_D, [0, 0, 1]);
      }
    }
  }
  const SEG = q === 0 ? 8 : 12;
  for (const t of s.tunnels) {
    const half = (t.w1 - t.w0) / 2, mid = (t.w0 + t.w1) / 2, rise = t.hc - t.hw;
    const arc = (k: number) => { const a = (k / SEG) * Math.PI; return { w: mid + Math.cos(a) * half, y: t.hw + Math.sin(a) * rise, n: norm([-Math.cos(a) / half, -Math.sin(a) / rise, 0]) }; };
    const W = (along: number, w: number, y: number): V => (t.axis === 'x' ? [along, y, w] : [w, y, along]);
    const NN = (n: V): V => (t.axis === 'x' ? [0, n[1], n[0]] : [n[0], n[1], 0]);
    for (let a = t.a0; a < t.a1 - 0.01; a += 2) {
      const a1 = Math.min(t.a1, a + 2);
      for (let k = 0; k < SEG; k++) {
        const p0 = arc(k), p1 = arc(k + 1), nm = norm([(p0.n[0] + p1.n[0]) / 2, (p0.n[1] + p1.n[1]) / 2, 0]);
        poly('brick', [W(a, p0.w, p0.y), W(a1, p0.w, p0.y), W(a1, p1.w, p1.y), W(a, p1.w, p1.y)], [BRICK[0] * 0.86, BRICK[1] * 0.84, BRICK[2] * 0.82], null, NN(nm));
      }
    }
    // concrete ribs every 4 m
    for (let a = t.a0 + 2; a < t.a1 - 1; a += 4) for (let k = 0; k < SEG; k++) {
      const p0 = arc(k), p1 = arc(k + 1), o = 0.16;
      const nm = NN(norm([(p0.n[0] + p1.n[0]) / 2, (p0.n[1] + p1.n[1]) / 2, 0]));
      const off = (v: V): V => [v[0] + nm[0] * o, v[1] + nm[1] * o, v[2] + nm[2] * o];
      for (const [aa, sgn] of [[a - 0.2, -1], [a + 0.2, 1]] as [number, number][]) {
        const sideN: V = t.axis === 'x' ? [sgn, 0, 0] : [0, 0, sgn];
        poly('concrete', [W(aa, p0.w, p0.y), off(W(aa, p0.w, p0.y)), off(W(aa, p1.w, p1.y)), W(aa, p1.w, p1.y)], CONC_D, null, sideN);
      }
      poly('concrete', [off(W(a - 0.2, p0.w, p0.y)), off(W(a + 0.2, p0.w, p0.y)), off(W(a + 0.2, p1.w, p1.y)), off(W(a - 0.2, p1.w, p1.y))], CONC_D, null, nm);
    }
    // the ends: a dead end gets a cap (arch shape); where it meets a taller room, the face above the arch
    for (const [end, along, dir] of [[t.end0, t.a0, 1], [t.end1, t.a1, -1]] as [number | 'wall', number, number][]) {
      const nIn: V = t.axis === 'x' ? [dir, 0, 0] : [0, 0, dir];
      if (end === 'wall') {
        const c = W(along, mid, t.hw), pts: V[] = [];
        for (let k = 0; k <= SEG; k++) { const p = arc(k); pts.push(W(along, p.w, p.y)); }
        for (let k = 0; k < SEG; k++) poly('brick', [c, pts[k], pts[k + 1]], BRICK, null, nIn);
      } else {
        const out: V = [-nIn[0], 0, -nIn[2]];
        for (let k = 0; k < SEG; k++) {
          const p0 = arc(k), p1 = arc(k + 1);
          poly('brick', [W(along, p0.w, p0.y), W(along, p1.w, p1.y), W(along, p1.w, end), W(along, p0.w, end)], BRICK, null, out);
        }
        // a concrete arch frame around the tunnel mouth (seen from the big room)
        for (let k = 0; k < SEG; k++) {
          const p0 = arc(k), p1 = arc(k + 1), sc = 1.08;
          const q0 = { w: mid + (p0.w - mid) * sc, y: t.hw + (p0.y - t.hw) * sc + 0.0 }, q1 = { w: mid + (p1.w - mid) * sc, y: t.hw + (p1.y - t.hw) * sc };
          poly('concrete', [W(along + out[0] * 0.04 + out[2] * 0.04, p0.w, p0.y), W(along + out[0] * 0.04 + out[2] * 0.04, p1.w, p1.y), W(along + out[0] * 0.04 + out[2] * 0.04, q1.w, q1.y + 0.25), W(along + out[0] * 0.04 + out[2] * 0.04, q0.w, q0.y + 0.25)], CONC, null, out);
        }
      }
    }
  }

  // ---------------------------------------------------------------- bridges: steel grates with rails
  for (const [bi, r] of s.bridges.entries()) {
    const [x0, z0, x1, z1] = r, alongX = x1 - x0 < z1 - z0; // a bridge crosses the channel: its slats run across the flow
    bbox('flat', x0 + 0.02, -0.18, z0 + 0.02, x1 - 0.02, -0.02, z1 - 0.02, DARK, 0.02, false);
    const n = 9;
    for (let k = 0; k < n; k++) {
      const f0 = (k + 0.2) / n, f1 = (k + 0.8) / n;
      if (alongX) bbox('flat', x0 + 0.04, -0.02, z0 + (z1 - z0) * f0, x1 - 0.04, 0.0 + 0.004 * (k % 2), z0 + (z1 - z0) * f1, GRATE, 0.01, false);
      else bbox('flat', x0 + (x1 - x0) * f0, -0.02, z0 + 0.04, x0 + (x1 - x0) * f1, 0.0 + 0.004 * (k % 2), z1 - 0.04, GRATE, 0.01, false);
    }
    // hand rails on both sides (one bent)
    for (const side of [0, 1]) {
      const bent = bi === 1 && side === 1;
      if (alongX) { const x = side ? x1 - 0.06 : x0 + 0.06; for (const z of [z0 + 0.1, z1 - 0.1]) beam('flat', [x, 0, z], [x, 1.0, z], 0.06, 0.06, OLIVE, [1, 0, 0]); beam('flat', [x, 1.0, z0 + 0.1], [x + (bent ? 0.25 : 0), bent ? 0.75 : 1.0, z1 - 0.1], 0.07, 0.07, OLIVE, [1, 0, 0]); }
      else { const z = side ? z1 - 0.06 : z0 + 0.06; for (const x of [x0 + 0.1, x1 - 0.1]) beam('flat', [x, 0, z], [x, 1.0, z], 0.06, 0.06, OLIVE, [0, 0, 1]); beam('flat', [x0 + 0.1, 1.0, z], [x1 - 0.1, bent ? 0.75 : 1.0, z + (bent ? 0.25 : 0)], 0.07, 0.07, OLIVE, [0, 0, 1]); }
    }
  }
  // hub: a big round drain grate in the middle where the four channels meet
  { const c: V = [0, 0.006, 0], seg = 20;
    poly('flat', ring(c, [0, 1, 0], 1.6, seg), [0.3, 0.32, 0.32], null, [0, 1, 0]);
    poly('flat', ring([0, 0.012, 0], [0, 1, 0], 1.3, seg), [0.08, 0.1, 0.08], null, [0, 1, 0]);
    for (let k = -4; k <= 4; k++) bbox('flat', -1.2, 0.012, k * 0.28 - 0.05, 1.2, 0.05, k * 0.28 + 0.05, GRATE, 0.01, false);
  }

  // ---------------------------------------------------------------- pipes along the walls (brackets + valves)
  for (const [pi, p] of s.pipes.entries()) {
    const A: V = [p.a[0], p.y, p.a[1]], Bp: V = [p.b[0], p.y, p.b[1]], col = p.rust ? RUST : STEEL;
    tube('flat', A, Bp, p.r, q === 0 ? 6 : 10, col, false);
    const L = Math.hypot(Bp[0] - A[0], Bp[2] - A[2]), d: V = [(Bp[0] - A[0]) / L, 0, (Bp[2] - A[2]) / L];
    for (let t = 1.5; t < L - 0.5; t += 3) { // bracket collars
      const c: V = [A[0] + d[0] * t, p.y, A[2] + d[2] * t];
      tube('flat', [c[0] - d[0] * 0.06, c[1], c[2] - d[2] * 0.06], [c[0] + d[0] * 0.06, c[1], c[2] + d[2] * 0.06], p.r + 0.03, q === 0 ? 6 : 10, DARK, true);
      if (p.rust && (Math.floor(t) + pi) % 3 === 0) { // rust drip under the pipe
        tube('flat', [c[0] + d[0] * 0.4, p.y - p.r, c[2] + d[2] * 0.4], [c[0] + d[0] * 0.4, p.y - p.r - 0.25, c[2] + d[2] * 0.4], 0.03, 5, [0.6, 0.34, 0.2], true, 0.01);
      }
    }
    if (pi % 3 === 0 && L > 6) { // a valve wheel
      const c: V = [A[0] + d[0] * L * 0.4, p.y + p.r + 0.18, A[2] + d[2] * L * 0.4];
      tube('flat', [c[0], p.y, c[2]], c, 0.04, 6, DARK, true);
      const wr = ring(c, [0, 1, 0], 0.22, 10);
      for (let k = 0; k < wr.length; k++) beam('flat', wr[k], wr[(k + 1) % wr.length], 0.04, 0.04, [0.74, 0.22, 0.18], [0, 1, 0]);
      beam('flat', [c[0] - 0.2, c[1], c[2]], [c[0] + 0.2, c[1], c[2]], 0.03, 0.03, [0.74, 0.22, 0.18], [0, 0, 1]);
    }
  }

  // ---------------------------------------------------------------- drain openings (round, some pouring water)
  const pours: { top: V; bot: V; w: number; n: V }[] = [];
  for (const d of s.drains) {
    const n: V = [d.n[0], 0, d.n[1]], c: V = [d.x + n[0] * 0.02, d.y, d.z + n[2] * 0.02], seg = q === 0 ? 10 : 16;
    const outer = ring(c, n, d.r + 0.2, seg), inner = ring([c[0] + n[0] * 0.005, c[1], c[2] + n[2] * 0.005], n, d.r, seg);
    for (let k = 0; k < seg; k++) poly('concrete', [outer[k], outer[(k + 1) % seg], inner[(k + 1) % seg], inner[k]], CONC_D, null, n); // concrete ring
    poly('flat', ring([c[0] + n[0] * 0.008, c[1], c[2] + n[2] * 0.008], n, d.r, seg), [0.04, 0.05, 0.04], null, n); // dark hole
    if (!d.pour) { // a rusty broken grate half over it
      for (let k = -2; k <= 2; k++) {
        const u: V = norm(cross(n, [0, 1, 0])), o: V = [c[0] + n[0] * 0.05 + u[0] * k * d.r * 0.38, c[1], c[2] + n[2] * 0.05 + u[2] * k * d.r * 0.38];
        beam('flat', [o[0], c[1] - d.r * 0.9, o[2]], [o[0], c[1] + (k === 1 ? 0.1 : d.r * 0.85), o[2]], 0.05, 0.05, RUST, n);
      }
    } else pours.push({ top: [c[0] + n[0] * 0.05, c[1] - d.r * 0.55, c[2] + n[2] * 0.05], bot: [c[0] + n[0] * 0.45, WATER_Y, c[2] + n[2] * 0.45], w: d.r * 1.1, n });
  }

  // ---------------------------------------------------------------- ladders (maintenance shafts)
  for (const l of s.ladders) {
    const n: V = [l.n[0], 0, l.n[1]], u: V = norm(cross(n, [0, 1, 0])), o = 0.12;
    for (const sd of [-1, 1]) { const x = l.x + u[0] * 0.24 * sd + n[0] * o, z = l.z + u[2] * 0.24 * sd + n[2] * o; beam('flat', [x, 0, z], [x, l.top, z], 0.06, 0.05, [0.66, 0.64, 0.4], n); }
    for (let y = 0.3; y < l.top - 0.1; y += 0.32) beam('flat', [l.x - u[0] * 0.24 + n[0] * o, y, l.z - u[2] * 0.24 + n[2] * o], [l.x + u[0] * 0.24 + n[0] * o, y, l.z + u[2] * 0.24 + n[2] * o], 0.04, 0.04, [0.6, 0.58, 0.36], [0, 1, 0]);
  }

  // ---------------------------------------------------------------- lamps: caged boxes on the walls
  for (const l of lamps) {
    const n: V = [l.n[0], 0, l.n[1]], u: V = norm(cross(n, [0, 1, 0])), c: V = [l.x + n[0] * 0.16, l.y, l.z + n[2] * 0.16];
    const B = (a: number, b: number, h0: number, h1: number, d0: number, d1: number, col: V) => {
      const pts = [[a, d0], [b, d1]];
      const xs = [l.x + u[0] * pts[0][0] + n[0] * pts[0][1], l.x + u[0] * pts[1][0] + n[0] * pts[1][1]], zs = [l.z + u[2] * pts[0][0] + n[2] * pts[0][1], l.z + u[2] * pts[1][0] + n[2] * pts[1][1]];
      bbox('flat', Math.min(...xs), h0, Math.min(...zs), Math.max(...xs), h1, Math.max(...zs), col, 0.015, false);
    };
    B(-0.2, 0.2, l.y + 0.12, l.y + 0.2, 0.025, 0.3, DARK); // hood (just off the wall)
    B(-0.06, 0.06, l.y - 0.02, l.y + 0.12, 0.02, 0.18, [0.3, 0.3, 0.28]); // socket
    const glow: V = l.state === 'off' ? [0.16, 0.16, 0.14] : l.state === 'flicker' ? [LAMP_COL[l.col][0] * 1.2, LAMP_COL[l.col][1] * 1.2, LAMP_COL[l.col][2] * 1.2] : [LAMP_COL[l.col][0] * 2.6, LAMP_COL[l.col][1] * 2.6, LAMP_COL[l.col][2] * 2.6];
    tube('flat', [c[0], l.y - 0.18, c[2]], [c[0], l.y + 0.1, c[2]], 0.1, 8, glow, true);
    // cage bars
    for (const k of [0, 1, 2, 3]) { const a = (k / 4) * Math.PI * 2 + 0.4, x = c[0] + Math.cos(a) * 0.15, z = c[2] + Math.sin(a) * 0.15; beam('flat', [x, l.y - 0.22, z], [x, l.y + 0.12, z], 0.018, 0.018, DARK, [1, 0, 0]); }
    band('flat', c[0], c[2], l.y - 0.24, 0.155, l.y - 0.2, 0.155, 8, DARK);
    // cable down the wall
    beam('flat', [l.x + n[0] * 0.03 + u[0] * 0.12, l.y + 0.15, l.z + n[2] * 0.03 + u[2] * 0.12], [l.x + n[0] * 0.03 + u[0] * 0.12, l.y + 1.2, l.z + n[2] * 0.03 + u[2] * 0.12], 0.025, 0.02, [0.12, 0.12, 0.12], n);
  }

  // ---------------------------------------------------------------- props (cover)
  for (const [pi, p] of s.props.entries()) {
    const [x0, z0, x1, z1] = p.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    switch (p.kind) {
      case 'pillar': {
        bbox('concrete', x0, 0, z0, x1, p.h - 0.03, z1, CONC, 0.08);
        bbox('concrete', x0 - 0.1, 0, z0 - 0.1, x1 + 0.1, 0.6, z1 + 0.1, [MOSS_D[0] * 1.5, MOSS_D[1] * 1.5, MOSS_D[2] * 1.5], 0.05); // mossy plinth
        bbox('concrete', x0 - 0.12, p.h - 0.4, z0 - 0.12, x1 + 0.12, p.h - 0.015, z1 + 0.12, CONC_D, 0.05); // capital, just under the ceiling
        // hazard stripes band on one face
        for (let k = 0; k < 4; k++) { const yy = 1.2 + k * 0.12; poly('flat', [[x0 - 0.006, yy, z0 + 0.08], [x0 - 0.006, yy, z1 - 0.08], [x0 - 0.006, yy + 0.06, z1 - 0.08], [x0 - 0.006, yy + 0.06, z0 + 0.08]], k % 2 ? DARK : [1.1, 0.86, 0.22], null, [-1, 0, 0]); }
        break;
      }
      case 'barrels': case 'barrel': { // dented metal drums (never red/yellow = breakable)
        const nx = Math.max(1, Math.floor(w / 0.66)), nz = Math.max(1, Math.floor(d / 0.66)), cols: V[] = [[0.36, 0.56, 0.86], [0.42, 0.6, 0.36], [0.5, 0.52, 0.5], [0.64, 0.44, 0.3]];
        for (let k = 0; k < nx * nz; k++) {
          const bx = x0 + (w / nx) * ((k % nx) + 0.5), bz = z0 + (d / nz) * (Math.floor(k / nx) + 0.5), col = cols[(pi + k) % cols.length];
          const h = 0.84 + ((pi * 3 + k * 5) % 7) * 0.012; // every drum its own height (no shared lid planes)
          band('flat', bx, bz, 0, 0.3, h, 0.31, q === 0 ? 8 : 12, col);
          for (const f of [0.18, 0.5, 0.82]) band('flat', bx, bz, f * h - 0.03, 0.325, f * h + 0.03, 0.325, q === 0 ? 8 : 12, [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7]);
          poly('flat', ring([bx, h, bz], [0, 1, 0], 0.31, q === 0 ? 8 : 12), [col[0] * 0.8, col[1] * 0.8, col[2] * 0.8], null, [0, 1, 0]);
          poly('flat', ring([bx, h + 0.004, bz], [0, 1, 0], 0.14, 8), [0.6, 0.34, 0.2], null, [0, 1, 0]); // rust spot on the lid
        }
        break;
      }
      case 'crates': { const sz = Math.min(w, d, 1.1); crate({ x: cx, z: cz, s: sz, y: 0 }, pi); break; }
      case 'pallets': pallet({ x: cx, z: cz, n: Math.max(1, Math.round(p.h / 0.15)) }); break;
      case 'cabinet': { // electrical cabinet: doors, vents, warning plate, conduit
        const C: V = [0.52, 0.62, 0.56];
        bbox('flat', x0, 0, z0, x1, p.h, z1, C, 0.04);
        // the cabinet stands against a side wall: its front faces the walkway (−z or +z = towards the channel)
        const front = cz > 0 ? -1 : 1, zf = front < 0 ? z0 - 0.004 : z1 + 0.004;
        const P2 = (a: number, b: number, y0: number, y1: number, col: V, k = 0) => poly('flat', [[a, y0, zf + front * k * 0.003], [b, y0, zf + front * k * 0.003], [b, y1, zf + front * k * 0.003], [a, y1, zf + front * k * 0.003]], col, null, [0, 0, front]);
        P2(cx - 0.012, cx + 0.012, 0.15, p.h - 0.12, DARK); // door split
        P2(x0 + 0.2, cx - 0.2, 1.3, 1.5, [1.15, 0.9, 0.2], 1); // warning plate
        P2(x0 + 0.26, cx - 0.26, 1.34, 1.46, [0.12, 0.1, 0.08], 2);
        for (let k = 0; k < 4; k++) P2(cx + 0.15, x1 - 0.15, 0.4 + k * 0.12, 0.46 + k * 0.12, [0.32, 0.36, 0.34], 1); // vents
        beam('flat', [cx, p.h, cz], [cx, 2.55, cz], 0.1, 0.1, [0.22, 0.24, 0.24], [1, 0, 0]); // conduit up
        break;
      }
      case 'pump': {
        bbox('flat', x0, 0, z0, x1, 0.3, z1, DARK, 0.04);
        tube('flat', [cx, 0.3, z0 + 0.2], [cx, 0.3, z1 - 0.2], 0.35, q === 0 ? 8 : 12, [0.36, 0.5, 0.66]); // motor drum (lying)
        tube('flat', [cx, 0.3, z1 - 0.2], [cx, 1.15, z1 - 0.2], 0.12, 8, RUST); // outlet pipe
        break;
      }
      case 'pipe': { // a fallen drainage pipe section (concrete, lying along x)
        const r = Math.min(d, p.h) / 2;
        tube('concrete', [x0 + 0.05, r, cz], [x1 - 0.05, r, cz], r, q === 0 ? 10 : 16, CONC, false);
        tube('concrete', [x0 + 0.05, r, cz], [x1 - 0.05, r, cz], r - 0.1, q === 0 ? 10 : 16, [0.18, 0.2, 0.18], false); // inside (dark)
        for (const x of [x0 + 0.05, x1 - 0.05]) { const ro = ring([x, r, cz], [1, 0, 0], r, q === 0 ? 10 : 16), ri = ring([x, r, cz], [1, 0, 0], r - 0.1, q === 0 ? 10 : 16);
          for (let k = 0; k < ro.length; k++) poly('concrete', [ro[k], ro[(k + 1) % ro.length], ri[(k + 1) % ro.length], ri[k]], CONC_D, null, [x < cx ? -1 : 1, 0, 0]); }
        break;
      }
      case 'bags': // rubbish bags heaped against the wall
        for (let k = 0; k < 4; k++) { const bx = x0 + 0.1 + (k % 2) * (w - 0.8), bz = z0 + 0.05 + Math.floor(k / 2) * (d - 0.6), s2 = 0.5 + rnd() * 0.25;
          bbox('flat', bx, k * 0.004, bz, bx + s2 + 0.15, 0.3 + rnd() * 0.25 + (k > 1 ? 0.12 : 0), bz + s2, k % 2 ? [0.14, 0.18, 0.16] : [0.26, 0.36, 0.22], 0.14); }
        break;
      case 'generator': {
        const C: V = [0.42, 0.6, 0.4];
        bbox('flat', x0, 0, z0, x1, 0.18, z1, DARK, 0.03);
        bbox('flat', x0 + 0.05, 0.18, z0 + 0.05, x1 - 0.05, p.h, z1 - 0.05, C, 0.08);
        tube('flat', [x0 + 0.35, p.h, z0 + 0.3], [x0 + 0.35, p.h + 0.5, z0 + 0.3], 0.07, 6, RUST);
        for (let k = 0; k < 5; k++) { const y = 0.35 + k * 0.15; bbox('flat', x0 + 0.02, y, z0 + 0.3, x0 + 0.06, y + 0.06, z1 - 0.3, DARK, 0.01); }
        break;
      }
      case 'valvebox': {
        bbox('flat', x0, 0, z0, x1, p.h, z1, [0.56, 0.6, 0.6], 0.06);
        const fx = cx > 0 ? x0 - 0.12 : x1 + 0.12, ny = p.h * 0.65;
        tube('flat', [cx > 0 ? x0 : x1, ny, cz], [fx, ny, cz], 0.04, 6, DARK);
        const wr = ring([fx, ny, cz], [1, 0, 0], 0.28, 10);
        for (let k = 0; k < wr.length; k++) beam('flat', wr[k], wr[(k + 1) % wr.length], 0.05, 0.05, [0.78, 0.22, 0.18], [1, 0, 0]);
        beam('flat', [fx, ny - 0.26, cz], [fx, ny + 0.26, cz], 0.035, 0.035, [0.78, 0.22, 0.18], [1, 0, 0]);
        tube('flat', [cx, p.h, cz], [cx, 2.55, cz], 0.14, 8, RUST, false);
        break;
      }
    }
  }

  // ---------------------------------------------------------------- litter: bags, bottles, rubble, planks, cans
  for (const [x, z, kind, sd] of s.litter) {
    const a = sd * 1.37, ca = Math.cos(a), sa = Math.sin(a), y0 = 0.002 + (sd % 9) * 0.0015;
    switch (kind) {
      case 0: bbox('flat', x - 0.25, y0, z - 0.2, x + 0.25, 0.32, z + 0.2, sd % 2 ? [0.16, 0.2, 0.18] : [0.28, 0.38, 0.22], 0.12); break;
      case 1: tube('flat', [x, 0.06, z], [x + ca * 0.26, 0.06, z + sa * 0.26], 0.05, 6, sd % 2 ? [0.36, 0.66, 0.4] : [0.6, 0.42, 0.22], true); break;
      case 2: for (let k = 0; k < 3; k++) bbox('concrete', x + (k - 1) * 0.22, y0 + k * 0.003, z + ((k * 7) % 3 - 1) * 0.15, x + (k - 1) * 0.22 + 0.2 + k * 0.03, 0.08 + k * 0.05, z + ((k * 7) % 3 - 1) * 0.15 + 0.18, CONC_D, 0.03); break;
      case 3: beam('wood', [x - ca * 0.6, 0.05 + y0, z - sa * 0.6], [x + ca * 0.6, 0.05 + y0, z + sa * 0.6], 0.16, 0.05, [0.9, 0.78, 0.6], [0, 1, 0]); break;
      case 4: tube('flat', [x, 0.045, z], [x + ca * 0.12, 0.045, z + sa * 0.12], 0.04, 6, [0.7, 0.72, 0.76], true); break;
    }
  }
  // dirt blots on the walkways
  for (let k = 0; k < 26; k++) {
    const f = s.floors[k % s.floors.length], x = f.r[0] + 0.6 + rnd() * (f.r[2] - f.r[0] - 1.2), z = f.r[1] + 0.6 + rnd() * (f.r[3] - f.r[1] - 1.2);
    if (inWater(x, z) || inWater(x + 0.8, z) || inWater(x - 0.8, z) || inWater(x, z + 0.8) || inWater(x, z - 0.8)) continue;
    if (Math.hypot(x, z) < 2.8) continue; // never on the hub's drain grate (it lies at the same height)
    const r = 0.4 + rnd() * 0.6, pts: V[] = [];
    for (let q2 = 0; q2 < 10; q2++) { const a = (q2 / 10) * Math.PI * 2, rr = r * (0.7 + 0.4 * rnd()); pts.push([x + Math.cos(a) * rr, 0.01 + k * 0.0009, z + Math.sin(a) * rr]); }
    poly('flat', pts, k % 3 ? [0.32, 0.34, 0.28] : [0.3, 0.4, 0.24], null, [0, 1, 0]);
  }

  // ---------------------------------------------------------------- water quads (own mesh: scrolling texture)
  const wq: { pts: V[]; uv: [number, number][] }[] = [];
  const flowOf = (r: R4) => s.channels.find((c) => r[0] >= c.r[0] - 0.01 && r[2] <= c.r[2] + 0.01 && r[1] >= c.r[1] - 0.01 && r[3] <= c.r[3] + 0.01)?.flow ?? 'z+';
  for (const r of water) {
    const f = flowOf(r), [x0, z0, x1, z1] = r, S2 = 2.4;
    // v follows the flow (so one scrolling offset moves every channel downstream)
    const uv = (x: number, z: number): [number, number] => f === 'x+' ? [z / S2, -x / S2] : f === 'x-' ? [-z / S2, x / S2] : f === 'z+' ? [-x / S2, -z / S2] : [x / S2, z / S2];
    wq.push({ pts: [[x0, WATER_Y, z0], [x1, WATER_Y, z0], [x1, WATER_Y, z1], [x0, WATER_Y, z1]], uv: [uv(x0, z0), uv(x1, z0), uv(x1, z1), uv(x0, z1)] });
  }
  // pouring water: a sheet falling from each drain into the channel
  for (const p of pours) {
    const u: V = norm(cross(p.n, [0, 1, 0])), h = p.w / 2;
    wq.push({ pts: [[p.bot[0] - u[0] * h, p.bot[1], p.bot[2] - u[2] * h], [p.bot[0] + u[0] * h, p.bot[1], p.bot[2] + u[2] * h], [p.top[0] + u[0] * h * 0.8, p.top[1], p.top[2] + u[2] * h * 0.8], [p.top[0] - u[0] * h * 0.8, p.top[1], p.top[2] - u[2] * h * 0.8]], uv: [[0, 0], [1, 0], [1, 2], [0, 2]] });
  }
  return { bufs: K.bufs, faces: K.faces, water: wq, pours };
}

function waterTexture(scene: any) {
  const BB = BABYLON, N = 256, t = new BB.DynamicTexture('sw_water', { width: N, height: N }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  g.fillStyle = '#3e4a24'; g.fillRect(0, 0, N, N);
  let sd = 9; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let k = 0; k < 70; k++) { // murky blotches (wrapped)
    const x = r() * N, y = r() * N, rr = 10 + r() * 34, c = r() < 0.5 ? 'rgba(84,96,40,.45)' : 'rgba(46,52,22,.5)';
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.fillStyle = c; g.beginPath(); g.ellipse(x + dx, y + dy, rr, rr * 0.6, 0, 0, Math.PI * 2); g.fill(); }
  }
  g.lineCap = 'round';
  for (let k = 0; k < 46; k++) { // light ripple streaks along the flow (v)
    const x = r() * N, y = r() * N, L = 14 + r() * 30;
    g.strokeStyle = `rgba(170,190,110,${0.18 + r() * 0.25})`; g.lineWidth = 1.5 + r() * 2;
    for (const dy of [-N, 0, N]) { g.beginPath(); g.moveTo(x, y + dy); g.quadraticCurveTo(x + 4, y + dy + L / 2, x, y + dy + L); g.stroke(); }
  }
  for (let k = 0; k < 18; k++) { // scum / foam bits
    const x = r() * N, y = r() * N;
    g.fillStyle = 'rgba(190,196,140,.55)'; for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.beginPath(); g.arc(x + dx, y + dy, 1.5 + r() * 3, 0, Math.PI * 2); g.fill(); }
  }
  t.update(true); t.wrapU = t.wrapV = BB.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
  return t;
}

/** Live lamp flicker + soft mist over the water (a few additive planes, no real lights). */
class SewerFx {
  meshes: any[] = [];
  private items: { mats: any[]; bulb: any; v: number; mode: number; t: number }[] = [];
  private mist: { mesh: any; base: number[]; ph: number }[] = [];
  constructor(scene: any, s: Sewers) {
    const BB = BABYLON, grad = new BB.DynamicTexture('sw_pool', { width: 128, height: 128 }, scene, false);
    const g: CanvasRenderingContext2D = grad.getContext(), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.4, 'rgba(255,255,255,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); grad.update(); grad.hasAlpha = true;
    const addMat = (name: string, col: number[], tex: any) => {
      const m = new BB.StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = new BB.Color3(col[0], col[1], col[2]);
      if (tex) { m.emissiveTexture = tex; m.opacityTexture = tex; }
      m.alphaMode = BB.Engine.ALPHA_ADD; m.alpha = 0; m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false; return m;
    };
    for (const l of s.lamps.filter((x) => x.state === 'flicker')) {
      const c = LAMP_COL[l.col], px = l.x + l.n[0] * 1.6, pz = l.z + l.n[1] * 1.6;
      const pool = BB.MeshBuilder.CreateDisc('sw_pool', { radius: 4.2, tessellation: 20 }, scene);
      pool.rotation.x = Math.PI / 2; pool.position.set(px, 0.06, pz);
      const pm = addMat('sw_poolM', [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], grad); pool.material = pm;
      const halo = BB.MeshBuilder.CreatePlane('sw_halo', { size: 1.1 }, scene);
      halo.position.set(l.x + l.n[0] * 0.18, l.y - 0.04, l.z + l.n[1] * 0.18); halo.billboardMode = BB.Mesh.BILLBOARDMODE_ALL;
      const hm = addMat('sw_haloM', c, grad); halo.material = hm;
      for (const m of [pool, halo]) { m.isPickable = false; this.meshes.push(m); }
      this.items.push({ mats: [pm, hm], bulb: null, v: 0, mode: 0, t: Math.random() });
    }
    // halos on the steady lamps (no flicker, just a soft glow)
    for (const l of s.lamps.filter((x) => x.state === 'on')) {
      const halo = BB.MeshBuilder.CreatePlane('sw_halo', { size: 1.3 }, scene);
      halo.position.set(l.x + l.n[0] * 0.18, l.y - 0.04, l.z + l.n[1] * 0.18); halo.billboardMode = BB.Mesh.BILLBOARDMODE_ALL;
      const hm = addMat('sw_haloM', LAMP_COL[l.col], grad); hm.alpha = 0.55; halo.material = hm; halo.isPickable = false; this.meshes.push(halo);
    }
    // a little mist: flat soft patches hanging just over the water, drifting slowly
    const water = waterRects(s); let k = 0;
    for (const r of water) for (let u = 0; u < 1; u += 0.34) {
      const x = r[0] + (r[2] - r[0]) * (0.15 + u * 0.8), z = r[1] + (r[3] - r[1]) * (0.15 + ((k * 0.37) % 0.7));
      const m = BB.MeshBuilder.CreateDisc('sw_mist', { radius: 2.4, tessellation: 16 }, scene);
      m.rotation.x = Math.PI / 2; m.scaling.y = 0.55; m.position.set(x, 0.25 + (k % 3) * 0.12, z);
      const mm = addMat('sw_mistM', [0.32, 0.4, 0.32], grad); mm.alpha = 0.32; m.material = mm; m.isPickable = false;
      this.meshes.push(m); this.mist.push({ mesh: m, base: [x, z], ph: k++ * 1.7 });
    }
  }
  private time = 0;
  update(dt: number) {
    this.time += dt;
    for (const it of this.items) {
      it.t -= dt;
      if (it.t <= 0) { const r = Math.random(); it.mode = r < 0.45 ? 0 : r < 0.8 ? 1 : 2; it.t = it.mode === 0 ? 1 + Math.random() * 3 : it.mode === 1 ? 0.5 + Math.random() * 1.4 : 0.4 + Math.random() * 2; }
      const target = it.mode === 0 ? 1 : it.mode === 2 ? 0 : (Math.random() < 0.4 ? 0.2 : 1);
      it.v += (target - it.v) * Math.min(1, dt * (it.mode === 1 ? 36 : 12));
      it.mats[0].alpha = 0.22 * it.v; it.mats[1].alpha = 0.7 * it.v; // subtle (Dainis: "some subtly flickering")
    }
    for (const m of this.mist) {
      m.mesh.position.x = m.base[0] + Math.sin(this.time * 0.13 + m.ph) * 0.8;
      m.mesh.position.z = m.base[1] + Math.cos(this.time * 0.11 + m.ph) * 0.5;
      m.mesh.material.alpha = 0.24 + 0.1 * Math.sin(this.time * 0.4 + m.ph);
    }
  }
  dispose() { for (const m of this.meshes) { m.material?.emissiveTexture?.dispose?.(); m.material?.dispose?.(); m.dispose(); } this.meshes = []; }
}

export class SewerView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  private waterMat: any;
  private fx: SewerFx;
  constructor(scene: any, s: Sewers, q: Quality) {
    const BB = BABYLON, g = buildSewerGeo(s, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, undefined, 'sw_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    // water: one mesh, one unlit scrolling material
    const p: number[] = [], uv: number[] = [], idx: number[] = [], nrm: number[] = [];
    for (const w of g.water) {
      const b = p.length / 3;
      for (const [i, v] of w.pts.entries()) { p.push(...v); uv.push(...w.uv[i]); nrm.push(0, 1, 0); }
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const wm = new BB.Mesh('sw_water', scene), vd = new BB.VertexData();
    vd.positions = p; vd.uvs = uv; vd.indices = idx; vd.normals = nrm; vd.applyToMesh(wm, false);
    const mt = new BB.StandardMaterial('sw_waterM', scene);
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black();
    mt.emissiveColor = BB.Color3.White(); mt.diffuseTexture = waterTexture(scene); mt.backFaceCulling = false;
    wm.material = mt; wm.isPickable = false; wm.freezeWorldMatrix();
    this.waterMat = mt; this.meshes.push(wm); this.stats.triangles += idx.length / 3;
    this.fx = new SewerFx(scene, s);
    this.stats.drawCalls = this.meshes.length + this.fx.meshes.length;
  }
  update(dt: number) {
    const t = this.waterMat.diffuseTexture;
    if (t) t.vOffset = (t.vOffset + dt * 0.11) % 1;
    this.fx.update(dt);
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.fx.dispose(); }
}

