// The Abandoned Factory (v1.162.0) in the cartoon look: built once with the toon kit (bevelled shapes, light baked
// into vertex colours, unlit materials, one mesh per material). Indoor light = hanging lamps + roof skylights, the
// Foreman's furnace room glows red. Layout + collision: sim/factory (the same spec).
import type { Quality } from '../gfx/envTextures';
import type { Factory } from '../../sim/factory';
import { type V, type Mat, dot, norm, cross, sub, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';

declare const BABYLON: any;

const SIGNS = ['FURNACE ROOM', 'DANGER · KEEP OUT', 'PRESS LINE 2', 'OFFICE'];

/** World geometry (pure: kit buffers + recorded faces, so tests can check it). */
export function buildFactoryGeo(f: Factory, q: Quality) {
  const { x0: X0, z0: Z0, x1: X1, z1: Z1, h: H } = f.hall;
  const lamps: V[] = f.lamps.map(([x, z]) => [x, 6.4, z]);
  const [bx0, bz0, bx1, bz1] = f.bossRoom, fu = f.furnace;
  const inBoss = (p: V) => p[0] > bx0 && p[0] < bx1 && p[2] > bz0 && p[2] < bz1;
  const BRIGHT = 1.12;
  const light = (n: V, p: V): V => {
    const amb = 0.5 + 0.12 * Math.max(0, n[1]) + 0.05 * Math.max(0, -n[1]) + 0.06 * (p[1] / H);
    let l = 0;
    for (const L of lamps) {
      const d = Math.hypot(L[0] - p[0], L[1] - p[1], L[2] - p[2]);
      if (d > 12) continue;
      const k = (1 - d / 12) ** 2, dir = norm(sub(L, p));
      l += k * (0.45 + 0.55 * Math.max(0, dot(n, dir)));
    }
    let r = amb * 0.94 + l * 0.62, g = amb * 0.97 + l * 0.52, b = amb * 1.04 + l * 0.34;
    if (inBoss(p)) { // furnace glow + red tint
      const d = Math.hypot((fu.x0 + fu.x1) / 2 - p[0], (fu.z0 + 0.2) - p[2]) + 0.3 * p[1];
      const k = Math.max(0, 1 - d / 10) ** 1.6;
      r = r * 0.96 + k * 0.42; g = g * 0.8 + k * 0.17; b = b * 0.76 + k * 0.05;
    }
    return [r * BRIGHT, g * BRIGHT, b * BRIGHT];
  };
  const K = makeKit(light, 424242);
  const { poly, bbox, beam, band, rnd } = K;
  const STEEL: V = [0.36, 0.56, 0.86], STEEL_D: V = [0.26, 0.36, 0.5], DARK: V = [0.24, 0.24, 0.27], YEL: V = [1.32, 1.04, 0.22], BLK: V = [0.16, 0.16, 0.18];
  const GLASS: V = [0.78, 0.94, 1.18], RUST: V = [0.72, 0.44, 0.3], WHITE: V = [1.12, 1.12, 1.08];

  // ---------------------------------------------------------------- floor (1 m grid so the lamp pools show)
  for (let x = X0; x < X1; x += 1) for (let z = Z0; z < Z1; z += 1) {
    const boss = x >= bx0 && z >= bz0, tone = boss ? [0.92, 0.82, 0.8] : [1, 1, 1];
    poly('concrete', [[x, 0, z], [x + 1, 0, z], [x + 1, 0, z + 1], [x, 0, z + 1]], tone as V, null, [0, 1, 0]);
  }
  // painted walkway lines + hazard stripes around the presses
  const strip = (x0: number, z0: number, x1: number, z1: number, y: number, col: V) => poly('flat', [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], col, null, [0, 1, 0]);
  strip(-15.2, -8.4, -14.95, 17.2, 0.012, YEL); strip(-14.95, -8.4, 7.2, -8.15, 0.012, YEL);
  strip(7.2, -8.4, 7.45, 3.2, 0.012, YEL); strip(-14.95, 17, 7.2, 17.25, 0.012, YEL);
  for (const p of f.presses) {
    const x0 = p.x - p.w / 2 - 0.55, x1 = p.x + p.w / 2 + 0.55, z0 = p.z - p.d / 2 - 0.55, z1 = p.z + p.d / 2 + 0.55;
    const n = Math.round((x1 - x0) / 0.5);
    for (let k = 0; k < n; k++) { const xa = x0 + k * 0.5, col = k % 2 ? BLK : YEL; strip(xa, z0, xa + 0.5, z0 + 0.3, 0.014, col); strip(xa, z1 - 0.3, xa + 0.5, z1, 0.014, col); }
  }
  // oil stains (flat dark blots, each on its own height)
  for (const [i, [x, z, r]] of ([[-6, -6.5, 0.9], [9.5, 0.4, 0.7], [-19.5, 4, 0.6], [14.5, 12.2, 1.1], [-2.2, 5.4, 0.5], [19.4, -12.2, 0.8]] as [number, number, number][]).entries()) {
    const ring: V[] = []; for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, rr = r * (0.75 + 0.35 * rnd()); ring.push([x + Math.cos(a) * rr, 0.016 + i * 0.0015, z + Math.sin(a) * rr * 0.8]); }
    poly('flat', ring, [0.34, 0.33, 0.34], null, [0, 1, 0]);
  }

  // ---------------------------------------------------------------- outer walls (inside faces): brick base, painted upper, windows, pilasters
  const BANDY = 2.4;
  let wallN = 0;
  const wallFace = (a: V, b: V, inward: V) => {
    const ly = 0.012 * wallN++; // ledges meeting in a corner sit at different heights (no shared plane)
    // a → b along the wall at y 0; inward = normal into the hall
    const P = (t: number, y: number): V => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t];
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let s = 0; s < L; s += 3) {
      const t0 = s / L, t1 = Math.min(L, s + 3) / L;
      poly('brick', [P(t0, 0), P(t1, 0), P(t1, BANDY), P(t0, BANDY)], [1.02, 0.9, 0.84], null, inward);
      poly('plaster', [P(t0, BANDY), P(t1, BANDY), P(t1, H), P(t0, H)], [0.82, 0.98, 0.96], null, inward);
    }
    const o = (v: V, d: number): V => [v[0] + inward[0] * d, v[1], v[2] + inward[2] * d];
    // ledge along the top of the brick
    beam('flat', o(P(0, BANDY + 0.06 + ly), 0.06), o(P(1, BANDY + 0.06 + ly), 0.06), 0.14, 0.14, [0.9, 0.86, 0.78], [0, 1, 0]);
    // high windows every 6 m (some panes broken = darker)
    for (let s = 3; s + 2 < L; s += 6) {
      const t0 = (s - 1.3) / L, t1 = (s + 1.3) / L, y0 = 5.2, y1 = 7.6;
      const br = rnd() < 0.3;
      poly('flat', [o(P(t0, y0), 0.03), o(P(t1, y0), 0.03), o(P(t1, y1), 0.03), o(P(t0, y1), 0.03)], br ? [0.36, 0.44, 0.52] : GLASS, null, inward);
      const fr = (A: V, Bv: V) => beam('flat', o(A, 0.07), o(Bv, 0.07), 0.12, 0.08, STEEL_D, inward);
      fr(P(t0, y0), P(t1, y0)); fr(P(t0, y1), P(t1, y1));
      const fv = (A: V, Bv: V) => beam('flat', o(A, 0.078), o(Bv, 0.078), 0.12, 0.08, STEEL_D, inward);
      fv(P(t0, y0 + 0.05), P(t0, y1 - 0.05)); fv(P(t1, y0 + 0.05), P(t1, y1 - 0.05)); fv(P((t0 + t1) / 2, y0 + 0.05), P((t0 + t1) / 2, y1 - 0.05));
      beam('flat', o(P(t0 + 0.002, (y0 + y1) / 2), 0.09), o(P(t1 - 0.002, (y0 + y1) / 2), 0.09), 0.08, 0.06, STEEL_D, inward);
      poly('flat', [o(P(t0 - 0.004, y0 - 0.22), 0.1), o(P(t1 + 0.004, y0 - 0.22), 0.1), o(P(t1 + 0.004, y0 - 0.06), 0.1), o(P(t0 - 0.004, y0 - 0.06), 0.1)], [0.9, 0.86, 0.78], null, [0, 1, 0]);
    }
  };
  wallFace([X0, 0, Z0], [X1, 0, Z0], [0, 0, 1]);
  wallFace([X1, 0, Z1], [X0, 0, Z1], [0, 0, -1]);
  wallFace([X0, 0, Z1], [X0, 0, Z0], [1, 0, 0]);
  wallFace([X1, 0, Z0], [X1, 0, Z1], [-1, 0, 0]);
  // steel pilasters along the walls every 6 m (start inside the wall: no face on the wall plane)
  for (let x = X0 + 6; x < X1 - 1; x += 6) { bbox('flat', x - 0.2, 0, Z0 - 0.05, x + 0.2, H - 0.02, Z0 + 0.28, STEEL, 0.03); bbox('flat', x - 0.2, 0, Z1 - 0.28, x + 0.2, H - 0.02, Z1 + 0.05, STEEL, 0.03); }
  for (let z = Z0 + 6; z < Z1 - 1; z += 6) {
    bbox('flat', X0 - 0.05, 0, z - 0.2, X0 + 0.28, H - 0.02, z + 0.2, STEEL, 0.03);
    if (Math.abs(z + 2) > 3) bbox('flat', X1 - 0.28, 0, z - 0.2, X1 + 0.05, H - 0.02, z + 0.2, STEEL, 0.03); // not over the roller door
  }
  // a closed roller door on the east wall (painted, never opens)
  { const z0 = -4.5, z1 = 0.5, xs = X1 - 0.04;
    for (let y = 0; y < 4.4; y += 0.22) poly('flat', [[xs, y, z0], [xs, y, z1], [xs, y + 0.2, z1], [xs, y + 0.2, z0]], (Math.round(y / 0.22) % 2 ? [0.62, 0.66, 0.7] : [0.7, 0.74, 0.78]) as V, null, [-1, 0, 0]);
    bbox('flat', X1 - 0.3, 4.4, z0 - 0.2, X1 + 0.05, 5.0, z1 + 0.2, STEEL_D, 0.04);
    for (const z of [z0 - 0.2, z1]) bbox('flat', X1 - 0.24, 0, z, X1 + 0.05, 4.4, z + 0.2, YEL, 0.03); }

  // ---------------------------------------------------------------- roof: underside, skylights, trusses
  poly('roof', [[X0, H, Z0], [X1, H, Z0], [X1, H, Z1], [X0, H, Z1]], [0.86, 0.9, 0.96], null, [0, -1, 0]);
  for (const z of [-11, -2, 7, 14]) poly('flat', [[X0 + 1, H - 0.02, z], [X1 - 1, H - 0.02, z], [X1 - 1, H - 0.02, z + 1.6], [X0 + 1, H - 0.02, z + 1.6]], [1.25, 1.32, 1.4], null, [0, -1, 0]);
  for (let x = X0 + 6; x < X1 - 1; x += 6) {
    const yb = 7.4, yt = H - 0.18, side: V = [1, 0, 0];
    beam('flat', [x, yb, Z0 - 0.03], [x, yb, Z1 + 0.03], 0.16, 0.18, STEEL_D, side);
    beam('flat', [x + 0.01, yt, Z0 - 0.03], [x + 0.01, yt, Z1 + 0.03], 0.18, 0.2, STEEL_D, side);
    const n = 12;
    for (let k = 0; k <= n; k++) {
      const z = Z0 + 0.3 + ((Z1 - Z0 - 0.6) * k) / n;
      beam('flat', [x - 0.012, yb + 0.09, z], [x - 0.012, yt - 0.1, z], 0.1, 0.1, STEEL_D, side);
      if (k < n) { const z2 = Z0 + 0.3 + ((Z1 - Z0 - 0.6) * (k + 1)) / n; const dx = k % 2 ? 0.014 : 0.022; beam('flat', [x + dx, yb + 0.1, k % 2 ? z : z2], [x + dx, yt - 0.11, k % 2 ? z2 : z], 0.07, 0.08, STEEL_D, side); }
    }
  }
  // purlins along x between the trusses
  for (const z of [-15, -6, 3, 12]) beam('flat', [X0 - 0.03, H - 0.42, z], [X1 + 0.03, H - 0.42, z], 0.12, 0.14, [0.6, 0.62, 0.66], [0, 0, 1]);

  // ---------------------------------------------------------------- hanging lamps (+ cables)
  for (const L of lamps) {
    beam('flat', [L[0], L[1] + 0.3, L[2]], [L[0], H - 0.45, L[2]], 0.035, 0.035, DARK, [1, 0, 0]);
    band('flat', L[0], L[2], L[1] + 0.28, 0.1, L[1] + 0.02, 0.48, 12, [0.28, 0.5, 0.42]);
    band('flat', L[0], L[2], L[1] + 0.03, 0.47, L[1] + 0.27, 0.09, 12, [0.95, 0.95, 0.88], true); // white inside of the shade
    band('flat', L[0], L[2], L[1] + 0.2, 0.16, L[1] + 0.06, 0.18, 10, [1.8, 1.6, 1.15]);
  }

  // ---------------------------------------------------------------- partition walls (office + furnace room)
  for (const w of f.walls) {
    const alongX = w.a[1] === w.b[1], lo = alongX ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), hi = alongX ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
    const fixed = alongX ? w.a[1] : w.a[0], ht = w.t / 2;
    // a z-running wall stops at the face of an x-running wall it meets (no overlapping corner block)
    let lo2 = lo, hi2 = hi;
    if (!alongX) for (const o2 of f.walls) if (o2.a[1] === o2.b[1] && fixed >= Math.min(o2.a[0], o2.b[0]) - 0.01 && fixed <= Math.max(o2.a[0], o2.b[0]) + 0.01) {
      if (Math.abs(o2.a[1] - lo) < 0.01) lo2 = lo + o2.t / 2 + 0.04; if (Math.abs(o2.a[1] - hi) < 0.01) hi2 = hi - o2.t / 2 - 0.04;
    }
    const segs: [number, number][] = []; let cur = lo2;
    for (const [g0, g1] of [...w.gaps].sort((p2, q2) => p2[0] - q2[0]).concat([[hi2, hi2]])) { if (g0 - cur > 0.05) segs.push([cur, g0]); cur = Math.max(cur, g1); }
    const boss = w.look === 'boss', m: Mat = boss ? 'brick' : 'plaster', col: V = boss ? [1.0, 0.82, 0.76] : [0.8, 1.0, 0.92];
    for (const [a, b] of segs) {
      // ends that meet the outer wall run into it (no face on its plane)
      const a2 = a <= (alongX ? X0 : Z0) + 0.01 ? a - 0.2 : a, b2 = b >= (alongX ? X1 : Z1) - 0.01 ? b + 0.2 : b;
      if (alongX) bbox(m, a2, 0, fixed - ht, b2, w.h, fixed + ht, col, 0.03);
      else bbox(m, fixed - ht, 0, a2, fixed + ht, w.h, b2, col, 0.03);
      // cap (wider, on top)
      if (alongX) bbox('flat', a2, w.h, fixed - ht - 0.04, b2, w.h + 0.12, fixed + ht + 0.04, boss ? STEEL_D : [0.95, 0.92, 0.86], 0.02);
      else bbox('flat', fixed - ht - 0.04, w.h, a2, fixed + ht + 0.04, w.h + 0.12, b2, boss ? STEEL_D : [0.95, 0.92, 0.86], 0.02);
    }
    // door frames: jambs + lintel beam above each gap; the furnace room's get hazard stripes
    for (const [g0, g1] of w.gaps) for (const g of [g0, g1]) {
      const c0 = g === g0 ? g - 0.12 : g - 0.012, c1 = g === g0 ? g + 0.012 : g + 0.12; // jamb face 1 cm past the wall's end
      if (alongX) bbox('flat', c0, 0, fixed - ht - 0.06, c1, w.h - 0.01, fixed + ht + 0.06, boss ? YEL : STEEL, 0.02);
      else bbox('flat', fixed - ht - 0.06, 0, c0, fixed + ht + 0.06, w.h - 0.01, c1, boss ? YEL : STEEL, 0.02);
    }
  }

  // ---------------------------------------------------------------- free-standing steel columns
  for (const [x, z] of f.pillars) {
    bbox('flat', x - 0.25, 0, z - 0.25, x + 0.25, H + 0.05, z + 0.25, STEEL, 0.04);
    for (let k = 0; k < 4; k++) bbox('flat', x - 0.29, k * 0.3, z - 0.29, x + 0.29, k * 0.3 + 0.3, z + 0.29, k % 2 ? BLK : YEL, 0.02);
  }

  // ---------------------------------------------------------------- presses
  for (const [pi, p] of f.presses.entries()) {
    const x0 = p.x - p.w / 2, x1 = p.x + p.w / 2, z0 = p.z - p.d / 2, z1 = p.z + p.d / 2, C = p.col, Cd: V = [C[0] * 0.75, C[1] * 0.75, C[2] * 0.75];
    bbox('flat', x0, 0, z0, x1, 0.45, z1, DARK, 0.06); // base
    bbox('flat', x0 + 0.12, 0.45, z0 + 0.1, x0 + 0.72, p.h - 0.6, z1 - 0.1, C, 0.06); // side frames
    bbox('flat', x1 - 0.72, 0.45, z0 + 0.1, x1 - 0.12, p.h - 0.6, z1 - 0.1, C, 0.06);
    bbox('flat', x0 + 0.04, p.h - 0.6, z0 + 0.04, x1 - 0.04, p.h, z1 - 0.04, Cd, 0.08); // crown
    bbox('flat', x0 + 0.8, 0.45, z0 + 0.3, x1 - 0.8, 1.05, z1 - 0.3, STEEL_D, 0.04); // bed
    bbox('flat', x0 + 0.86, 1.7 + 0.2 * pi, z0 + 0.36, x1 - 0.86, 2.6, z1 - 0.36, [0.7, 0.72, 0.76], 0.04); // ram
    for (const dx of [-0.35, 0.35]) band('flat', p.x + dx, p.z, 2.6, 0.12, p.h - 0.6, 0.12, 8, [0.86, 0.88, 0.9]); // guide rods
    band('flat', p.x, p.z, p.h, 0.5, p.h + 0.15, 0.5, 12, DARK); // motor
    band('flat', p.x, p.z, p.h + 0.15, 0.46, p.h + 0.75, 0.46, 12, [0.4, 0.66, 0.42]);
    poly('flat', Array.from({ length: 12 }, (_, k) => [p.x + Math.cos((k / 12) * Math.PI * 2) * 0.46, p.h + 0.75, p.z + Math.sin((k / 12) * Math.PI * 2) * 0.46] as V), [0.36, 0.6, 0.38], null, [0, 1, 0]);
    // control box on the front (south face) with three buttons
    bbox('flat', x0 + 0.95, 1.1, z0 - 0.3, x0 + 1.55, 1.75, z0 + 0.0, [0.92, 0.92, 0.9], 0.03);
    for (const [k, bc] of ([[0, [1.4, 0.3, 0.25]], [1, [0.35, 1.2, 0.4]], [2, YEL]] as [number, V][])) bbox('flat', x0 + 1.04 + k * 0.17, 1.45, z0 - 0.36, x0 + 1.14 + k * 0.17, 1.55, z0 - 0.29, bc, 0.01);
  }

  // ---------------------------------------------------------------- conveyor
  { const c = f.conveyor, z0 = c.z - c.w / 2, z1 = c.z + c.w / 2;
    for (let x = c.x0 + 0.2; x < c.x1; x += 2.2) for (const z of [z0 + 0.06, z1 - 0.18]) bbox('flat', x, 0, z, x + 0.12, c.h - 0.18, z + 0.12, STEEL, 0.02);
    for (const z of [z0, z1 - 0.12]) bbox('flat', c.x0, c.h - 0.2, z, c.x1, c.h + 0.08, z + 0.12, YEL, 0.02);
    poly('flat', [[c.x0 + 0.05, c.h - 0.06, z0 + 0.12], [c.x1 - 0.05, c.h - 0.06, z0 + 0.12], [c.x1 - 0.05, c.h - 0.06, z1 - 0.12], [c.x0 + 0.05, c.h - 0.06, z1 - 0.12]], [0.22, 0.22, 0.24], null, [0, 1, 0]);
    for (const x of [c.x0 + 0.25, c.x1 - 0.25]) { // end rollers
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, b = ((k + 1) / 8) * Math.PI * 2;
        const P = (t: number, z: number): V => [x + Math.cos(t) * 0.16, c.h - 0.22 + Math.sin(t) * 0.16, z];
        poly('flat', [P(a, z0 + 0.13), P(b, z0 + 0.13), P(b, z1 - 0.13), P(a, z1 - 0.13)], [0.6, 0.62, 0.66], [x, c.h - 0.22, c.z]); } }
    for (const [i, x] of [-2.2, 1.1, 4.4].entries()) { const s = 0.45 + i * 0.08; bbox('planks', x, c.h - 0.06, c.z - s / 2, x + s, c.h - 0.06 + s * 0.8, c.z + s / 2, [1.05, 0.88, 0.7], 0.02, false); } }

  // ---------------------------------------------------------------- tank with a square safety railing (= its collision box)
  for (const t of f.tanks) {
    bbox('concrete', t.x - t.r, 0, t.z - t.r, t.x + t.r, 0.25, t.z + t.r, [0.95, 0.94, 0.92], 0.04);
    const R = t.r - 0.35;
    band('flat', t.x, t.z, 0.25, R, t.h - 0.8, R, 16, [0.84, 0.88, 0.92]);
    for (const y of [1, 2.2, 3.4]) band('flat', t.x, t.z, y - 0.06, R + 0.03, y + 0.06, R + 0.03, 16, STEEL_D);
    band('flat', t.x, t.z, t.h - 0.8, R, t.h - 0.1, 0.3, 16, [0.8, 0.84, 0.88]);
    band('flat', t.x, t.z, t.h - 0.1, 0.3, t.h, 0.3, 10, DARK);
    for (const [cx, cz] of [[t.x - t.r + 0.06, t.z - t.r + 0.06], [t.x + t.r - 0.06, t.z - t.r + 0.06], [t.x - t.r + 0.06, t.z + t.r - 0.06], [t.x + t.r - 0.06, t.z + t.r - 0.06]]) bbox('flat', cx - 0.05, 0.25, cz - 0.05, cx + 0.05, 1.3, cz + 0.05, YEL, 0.015);
    for (const y of [0.75, 1.25]) {
      beam('flat', [t.x - t.r + 0.06, y, t.z - t.r + 0.06], [t.x + t.r - 0.06, y, t.z - t.r + 0.06], 0.05, 0.05, YEL, [0, 0, 1]);
      beam('flat', [t.x - t.r + 0.07, y + 0.005, t.z + t.r - 0.06], [t.x + t.r - 0.07, y + 0.005, t.z + t.r - 0.06], 0.05, 0.05, YEL, [0, 0, 1]);
      beam('flat', [t.x - t.r + 0.06, y + 0.01, t.z - t.r + 0.07], [t.x - t.r + 0.06, y + 0.01, t.z + t.r - 0.07], 0.05, 0.05, YEL, [1, 0, 0]);
      beam('flat', [t.x + t.r - 0.06, y + 0.015, t.z - t.r + 0.07], [t.x + t.r - 0.06, y + 0.015, t.z + t.r - 0.07], 0.05, 0.05, YEL, [1, 0, 0]);
    }
    // pipe from the tank up to the roof
    band('flat', t.x + 0.7, t.z + 0.4, t.h - 0.6, 0.12, H, 0.12, 8, [0.7, 0.4, 0.3]);
  }

  // ---------------------------------------------------------------- shipping containers (ribbed sides, door end)
  for (const s of f.containers) {
    const [x0, z0, x1, z1] = s.r, h = s.h, C = s.col, Cd: V = [C[0] * 0.78, C[1] * 0.78, C[2] * 0.78], long = x1 - x0 > z1 - z0;
    bbox('flat', x0 + 0.04, 0.12, z0 + 0.04, x1 - 0.04, h - 0.08, z1 - 0.04, C, 0.03);
    // ribs on both long sides (start inside the body)
    const L0 = long ? x0 : z0, L1 = long ? x1 : z1;
    for (let u = L0 + 0.45; u < L1 - 0.4; u += 0.42) {
      if (long) for (const [za, zb] of [[z0 - 0.02, z0 + 0.06], [z1 - 0.06, z1 + 0.02]]) bbox('flat', u, 0.16, za, u + 0.16, h - 0.14, zb, Cd, 0.012);
      else for (const [xa, xb] of [[x0 - 0.02, x0 + 0.06], [x1 - 0.06, x1 + 0.02]]) bbox('flat', xa, 0.16, u, xb, h - 0.14, u + 0.16, Cd, 0.012);
    }
    // frame: corner posts + top/bottom rails
    for (const cx of [x0, x1 - 0.16]) for (const cz of [z0, z1 - 0.16]) bbox('flat', cx, 0, cz, cx + 0.16, h, cz + 0.16, DARK, 0.02);
    if (long) for (const z of [z0, z1 - 0.12]) { bbox('flat', x0 + 0.16, 0, z, x1 - 0.16, 0.14, z + 0.12, DARK, 0.02); bbox('flat', x0 + 0.16, h - 0.1, z, x1 - 0.16, h, z + 0.12, DARK, 0.02); }
    else for (const x of [x0, x1 - 0.12]) { bbox('flat', x, 0, z0 + 0.16, x + 0.12, 0.14, z1 - 0.16, DARK, 0.02); bbox('flat', x, h - 0.1, z0 + 0.16, x + 0.12, h, z1 - 0.16, DARK, 0.02); }
    // door end: two leaves + 4 lock bars
    const de = s.door, along = de === 'x0' || de === 'x1', e = de === 'x0' ? x0 : de === 'x1' ? x1 : de === 'z0' ? z0 : z1, sg = de === 'x0' || de === 'z0' ? -1 : 1;
    const a0 = along ? z0 : x0, a1 = along ? z1 : x1;
    for (let k = 0; k < 4; k++) {
      const u = a0 + 0.35 + ((a1 - a0 - 0.7) * k) / 3, o = e + sg * 0.07;
      if (along) beam('flat', [o, 0.2, u], [o, h - 0.16, u], 0.05, 0.05, [0.8, 0.8, 0.82], [0, 0, 1]);
      else beam('flat', [u, 0.2, o], [u, h - 0.16, o], 0.05, 0.05, [0.8, 0.8, 0.82], [1, 0, 0]);
    }
  }

  // ---------------------------------------------------------------- racks, crates, pallets, wooden barrels, steel drums
  for (const r of f.racks) K.rack(r, { up: [0.3, 0.72, 0.78], beam: [1.25, 0.6, 0.25] });
  for (const [ci, c] of f.crates.entries()) K.crate(c, ci);
  for (const p of f.pallets) K.pallet(p);
  const DRUM: V[] = [[0.42, 0.62, 1.05], [0.5, 0.82, 0.48], [0.7, 0.72, 0.76]];
  for (const [i, [x, z]] of f.drums.entries()) {
    const C = DRUM[i % DRUM.length];
    band('flat', x, z, 0, 0.3, 0.92, 0.3, 12, C);
    for (const y of [0.3, 0.62]) band('flat', x, z, y - 0.03, 0.315, y + 0.03, 0.315, 12, [C[0] * 0.7, C[1] * 0.7, C[2] * 0.7]);
    poly('flat', Array.from({ length: 12 }, (_, k) => [x + Math.cos((k / 12) * Math.PI * 2) * 0.3, 0.92, z + Math.sin((k / 12) * Math.PI * 2) * 0.3] as V), [C[0] * 0.9, C[1] * 0.9, C[2] * 0.9], null, [0, 1, 0]);
  }

  // ---------------------------------------------------------------- office: lockers + desk with a monitor
  { const [x0, z0, x1, z1] = f.lockers;
    bbox('flat', x0, 0, z0, x1, 2.0, z1, [0.46, 0.62, 0.86], 0.03);
    const n = Math.round((z1 - z0) / 0.6);
    for (let k = 1; k < n; k++) { const z = z0 + ((z1 - z0) * k) / n; poly('flat', [[x0 - 0.006, 0.05, z - 0.015], [x0 - 0.006, 0.05, z + 0.015], [x0 - 0.006, 1.95, z + 0.015], [x0 - 0.006, 1.95, z - 0.015]], DARK, null, [-1, 0, 0]); }
    for (let k = 0; k < n; k++) { const z = z0 + ((z1 - z0) * (k + 0.5)) / n; for (const y of [1.6, 1.68, 1.76]) poly('flat', [[x0 - 0.008, y, z - 0.18], [x0 - 0.008, y, z + 0.18], [x0 - 0.008, y + 0.03, z + 0.18], [x0 - 0.008, y + 0.03, z - 0.18]], [0.3, 0.4, 0.56], null, [-1, 0, 0]); } }
  { const [x0, z0, x1, z1] = f.desk;
    bbox('wood', x0, 0.7, z0, x1, 0.78, z1, [1.02, 0.88, 0.72], 0.02);
    for (const x of [x0 + 0.06, x1 - 0.14]) for (const z of [z0 + 0.06, z1 - 0.14]) bbox('flat', x, 0, z, x + 0.08, 0.7, z + 0.08, DARK, 0.01);
    bbox('flat', x0 + 0.4, 0.78, z0 + 0.5, x0 + 0.5, 1.2, z0 + 1.3, BLK, 0.015);
    poly('flat', [[x0 + 0.505, 0.84, z0 + 0.56], [x0 + 0.505, 0.84, z0 + 1.24], [x0 + 0.505, 1.15, z0 + 1.24], [x0 + 0.505, 1.15, z0 + 0.56]], [0.4, 0.9, 0.8], null, [1, 0, 0]); }

  // ---------------------------------------------------------------- the Foreman's furnace
  { const u = fu;
    bbox('brick', u.x0, 0, u.z0, u.x1, u.h, u.z1 + 0.2, [0.95, 0.78, 0.7], 0.06);
    const mx0 = u.x0 + 0.9, mx1 = u.x1 - 0.9, my0 = 0.5, my1 = 1.9, zf = u.z0 - 0.02;
    poly('flat', [[mx0, my0, zf], [mx1, my0, zf], [mx1, my1, zf], [mx0, my1, zf]], [2.2, 1.0, 0.3], null, [0, 0, -1]); // glowing mouth
    poly('flat', [[mx0 + 0.25, my0 + 0.1, zf - 0.01], [mx1 - 0.25, my0 + 0.1, zf - 0.01], [mx1 - 0.25, my0 + 0.6, zf - 0.01], [mx0 + 0.25, my0 + 0.6, zf - 0.01]], [2.6, 1.6, 0.5], null, [0, 0, -1]);
    bbox('flat', mx0 - 0.15, my0 - 0.12, u.z0 - 0.12, mx1 + 0.15, my0, u.z0 + 0.04, DARK, 0.02);
    bbox('flat', mx0 - 0.15, my1, u.z0 - 0.12, mx1 + 0.15, my1 + 0.14, u.z0 + 0.04, DARK, 0.02);
    for (const x of [mx0 - 0.15, mx1]) bbox('flat', x, my0, u.z0 - 0.12, x + 0.15, my1, u.z0 + 0.04, DARK, 0.02);
    bbox('flat', u.x0 - 0.15, u.h, u.z0 - 0.15, u.x1 + 0.15, u.h + 0.3, u.z1 + 0.25, STEEL_D, 0.05); // hood
    band('flat', (u.x0 + u.x1) / 2, (u.z0 + u.z1) / 2, u.h + 0.3, 0.6, H, 0.6, 12, RUST); // chimney through the roof
    // coal heap by the mouth
    for (let k = 0; k < 9; k++) { const x = mx0 - 1.6 + rnd() * 1.2, z = u.z0 - 1.0 - rnd() * 0.8, s = 0.18 + rnd() * 0.16; bbox('flat', x, 0, z, x + s, s * 0.8, z + s, [0.2, 0.19, 0.2], 0.03); } }
  // meat hooks on a rail across the furnace room (Foreman's trophies)
  beam('flat', [bx0 + 1, 3.3, 15.6], [bx1 - 4.5, 3.3, 15.6], 0.1, 0.12, STEEL_D, [0, 0, 1]);
  for (let x = bx0 + 1.8; x < bx1 - 5; x += 1.1) {
    beam('flat', [x, 3.25, 15.6], [x, 2.65, 15.6], 0.025, 0.025, [0.6, 0.6, 0.64], [1, 0, 0]);
    beam('flat', [x, 2.68, 15.6], [x + 0.12, 2.5, 15.6], 0.03, 0.03, [0.6, 0.6, 0.64], [0, 0, 1]);
  }

  // ---------------------------------------------------------------- signs
  const sign = (row: number, c: V, w: number, h: number, facing: V) => {
    const v0 = 1 - (row + 1) / SIGNS.length, v1 = 1 - row / SIGNS.length;
    const right: V = norm(cross([0, 1, 0], facing)); // left-handed: text reads left→right seen from `facing`
    const P = (u: number, v: number): V => [c[0] + right[0] * u * w / 2, c[1] + v * h / 2, c[2] + right[2] * u * w / 2];
    poly('sign', [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], [1.15, 1.15, 1.15], null, facing, { uv: [[1, v0], [0, v0], [0, v1], [1, v1]] });
  };
  sign(0, [16.25, 3.1, 4 - 0.25], 2.6, 0.5, [0, 0, -1]); // FURNACE ROOM between the two openings
  sign(1, [9.5, 2.95, 4 - 0.25], 2.6, 0.5, [0, 0, -1]);
  sign(2, [X0 + 0.07, 3.2, 3], 2.8, 0.55, [1, 0, 0]);
  sign(3, [-22.4, 2.9, -9 + 0.2], 2.2, 0.45, [0, 0, 1]);

  return { bufs: K.bufs, faces: K.faces };
}

function signTexture(scene: any) {
  const BB = BABYLON, W = 1024, RH = 160, t = new BB.DynamicTexture('fac_sign', { width: W, height: RH * SIGNS.length }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  SIGNS.forEach((txt, i) => {
    const y = i * RH, warn = i < 2;
    g.fillStyle = warn ? '#ffd23f' : '#e9f3ef'; g.fillRect(0, y, W, RH);
    g.strokeStyle = warn ? '#2a2420' : '#2b6f7a'; g.lineWidth = 12; g.beginPath(); g.roundRect(16, y + 16, W - 32, RH - 32, 20); g.stroke();
    g.font = `bold ${Math.round(RH * 0.5)}px "Lilita One", "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#3a2618'; g.strokeText(txt, W / 2, y + RH / 2 + 4);
    g.fillStyle = warn ? '#e2402c' : '#2b6f7a'; g.fillText(txt, W / 2, y + RH / 2 + 4);
  });
  t.update(true); t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
  return t;
}

export class FactoryView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, f: Factory, q: Quality) {
    const g = buildFactoryGeo(f, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, () => signTexture(scene), 'fac_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
