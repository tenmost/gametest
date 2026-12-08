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
  // v1.163.0 (Dainis: "night outside, quite dark inside, light only where it flickers"): a low night ambient, two
  // working lamps, three flickering ones (baked at a low average here; FactoryView adds the live flicker on top),
  // the furnace glow in the Foreman's hall, faint moonlight by the windows and soft shadows under every machine.
  const lampOn: V[] = f.lamps.filter((l) => l.state === 'on').map((l) => [l.x, 6.4, l.z]);
  const lampFl: V[] = f.lamps.filter((l) => l.state === 'flicker').map((l) => [l.x, 6.4, l.z]);
  const [bx0, bz0, bx1, bz1] = f.bossRoom, fu = f.furnace;
  const inBoss = (p: V) => p[0] > bx0 && p[0] < bx1 && p[2] > bz0 && p[2] < bz1;
  // solid things that shade the floor around them
  const solids: [number, number, number, number, number][] = [
    ...f.machines.map((m) => [m.r[0], m.r[1], m.r[2], m.r[3], m.h] as [number, number, number, number, number]),
    ...f.presses.map((p) => [p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2, p.h] as [number, number, number, number, number]),
    ...f.containers.map((c) => [c.r[0], c.r[1], c.r[2], c.r[3], c.h] as [number, number, number, number, number]),
    ...f.conveyors.map((c) => [c.x0, c.z - c.w / 2, c.x1, c.z + c.w / 2, c.h] as [number, number, number, number, number]),
    ...f.racks.map((r) => [r[0], r[1], r[2], r[3], r[4]] as [number, number, number, number, number]),
    ...f.tanks.map((t) => [t.x - t.r, t.z - t.r, t.x + t.r, t.z + t.r, t.h] as [number, number, number, number, number]),
    [fu.x0, fu.z0, fu.x1, fu.z1, fu.h], [f.lockers[0], f.lockers[1], f.lockers[2], f.lockers[3], 2], [f.desk[0], f.desk[1], f.desk[2], f.desk[3], 0.76],
    ...f.crates.map((c) => [c.x - c.s / 2, c.z - c.s / 2, c.x + c.s / 2, c.z + c.s / 2, c.y + c.s] as [number, number, number, number, number]),
  ];
  const shade = (p: V): number => { // 1 = open, lower = under / next to something (contact shadow + corners)
    let k = 0;
    for (const [x0, z0, x1, z1, h] of solids) {
      if (p[1] > h) continue;
      const dx = Math.max(x0 - p[0], 0, p[0] - x1), dz = Math.max(z0 - p[2], 0, p[2] - z1), d = Math.hypot(dx, dz);
      if (d < 0.9) k = Math.max(k, (1 - d / 0.9) * (1 - p[1] / Math.max(0.5, h)));
    }
    const wall = Math.min(p[0] - X0, X1 - p[0], p[2] - Z0, Z1 - p[2]), corner = Math.max(0, 1 - wall / 2.2) * (p[1] < 2 ? 0.25 : 0.1);
    return 1 - 0.55 * k - corner;
  };
  const BRIGHT = 0.8;
  const pool = (L: V, n: V, p: V, R: number, s: number) => {
    const d = Math.hypot(L[0] - p[0], L[1] - p[1], L[2] - p[2]);
    if (d > R) return 0;
    return s * (1 - d / R) ** 2 * (0.4 + 0.6 * Math.max(0, dot(n, norm(sub(L, p)))));
  };
  const light = (n: V, p: V): V => {
    const amb = 0.15 + 0.05 * Math.max(0, n[1]) + 0.03 * Math.max(0, -n[1]) + 0.04 * (p[1] / H);
    let l = 0;
    for (const L of lampOn) l += pool(L, n, p, 10, 1.35);
    for (const L of lampFl) l += pool(L, n, p, 9, 0.42);
    let r = amb * 0.86 + l * 0.66, g = amb * 0.92 + l * 0.56, b = amb * 1.12 + l * 0.36;
    // moonlight: a cool touch on the walls by the windows (high up)
    const wall = Math.min(p[0] - X0, X1 - p[0], p[2] - Z0, Z1 - p[2]);
    if (p[1] > 4.4 && wall < 1.2) { r += 0.03; g += 0.05; b += 0.11; }
    if (inBoss(p)) { // furnace embers: warm, fading out across the hall
      const d = Math.hypot((fu.x0 + fu.x1) / 2 - p[0], (fu.z0 + 0.2) - p[2]) + 0.3 * p[1];
      const k = Math.max(0, 1 - d / 11) ** 1.5;
      r = r * 0.9 + k * 0.85; g = g * 0.78 + k * 0.32; b = b * 0.74 + k * 0.08;
    }
    const sh = p[1] < 2.2 ? shade(p) : 1;
    return [r * sh * BRIGHT, g * sh * BRIGHT, b * sh * BRIGHT];
  };
  const K = makeKit(light, 424242);
  const { poly, bbox, beam, band, rnd } = K;
  const STEEL: V = [0.36, 0.56, 0.86], STEEL_D: V = [0.26, 0.36, 0.5], DARK: V = [0.24, 0.24, 0.27], YEL: V = [1.32, 1.04, 0.22], BLK: V = [0.16, 0.16, 0.18];
  const NIGHT: V = [0.05, 0.06, 0.1], RUST: V = [0.72, 0.44, 0.3], WHITE: V = [1.12, 1.12, 1.08];

  // ---------------------------------------------------------------- floor (1 m grid so the lamp pools show)
  for (let x = X0; x < X1 - 0.01; x += 0.5) for (let z = Z0; z < Z1 - 0.01; z += 0.5) {
    const boss = x >= bx0 && z >= bz0, tone = boss ? [0.9, 0.8, 0.76] : [0.94, 0.93, 0.9];
    poly('concrete', [[x, 0, z], [x + 0.5, 0, z], [x + 0.5, 0, z + 0.5], [x, 0, z + 0.5]], tone as V, null, [0, 1, 0]);
  }
  // painted walkway lines + hazard stripes around the presses
  const strip = (x0: number, z0: number, x1: number, z1: number, y: number, col: V) => poly('flat', [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], col, null, [0, 1, 0]);
  // worn walkway lines: painted in pieces, faded, with bits missing
  const WORN: V = [1.05, 0.86, 0.26];
  const worn = (x0: number, z0: number, x1: number, z1: number) => {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), L = alongX ? x1 - x0 : z1 - z0;
    for (let u = 0; u < L; u += 1.2) { if (rnd() < 0.22) continue; const u1 = Math.min(L, u + 0.6 + rnd() * 0.55), t = 0.75 + rnd() * 0.3, c: V = [WORN[0] * t, WORN[1] * t, WORN[2] * t];
      if (alongX) strip(x0 + u, z0, x0 + u1, z1, 0.012, c); else strip(x0, z0 + u, x1, z0 + u1, 0.012, c); }
  };
  worn(-15.2, -8.4, -14.95, 17.2); worn(-14.95, -8.4, 7.2, -8.15); worn(7.2, -8.4, 7.45, 3.2); worn(-14.95, 16.4, 7.2, 16.65);
  for (const p of f.presses) {
    const x0 = p.x - p.w / 2 - 0.55, x1 = p.x + p.w / 2 + 0.55, z0 = p.z - p.d / 2 - 0.55, z1 = p.z + p.d / 2 + 0.55;
    const n = Math.round((x1 - x0) / 0.5);
    for (let k = 0; k < n; k++) { const xa = x0 + k * 0.5, col = k % 2 ? BLK : YEL; strip(xa, z0, xa + 0.5, z0 + 0.3, 0.014, col); strip(xa, z1 - 0.3, xa + 0.5, z1, 0.014, col); }
  }
  // oil stains (flat dark blots, each on its own height)
  const STAINS: [number, number, number, V][] = [
    [-6, -6.5, 0.9, [0.3, 0.29, 0.3]], [9.5, 0.4, 0.7, [0.3, 0.29, 0.3]], [-19.5, 4, 0.6, [0.3, 0.29, 0.3]], [14.5, 12.2, 1.1, [0.28, 0.24, 0.22]], [-2.2, 5.4, 0.5, [0.3, 0.29, 0.3]],
    [17.8, -14.0, 1.3, [0.26, 0.25, 0.27]], [-8, -13.2, 0.8, [0.3, 0.29, 0.3]], [3.6, -2.4, 0.9, [0.3, 0.29, 0.3]], // oil under the generator, forklift, motor
    [-11, 6, 1.6, [0.62, 0.58, 0.52]], [5, 10, 1.8, [0.62, 0.58, 0.52]], [-20, -4, 1.4, [0.6, 0.56, 0.5]], [12, 0, 2.0, [0.6, 0.56, 0.5]], [-4, -12, 1.5, [0.6, 0.56, 0.5]], [20, 14, 1.6, [0.48, 0.4, 0.36]], // dust + grime
  ];
  for (const [i, [x, z, r, c]] of STAINS.entries()) {
    const ring: V[] = []; for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, rr = r * (0.7 + 0.4 * rnd()); ring.push([x + Math.cos(a) * rr, 0.016 + i * 0.0012, z + Math.sin(a) * rr * 0.75]); }
    poly('flat', ring, c, null, [0, 1, 0]);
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
      // night outside: black glass, a faint moon gleam on some panes
      poly('flat', [o(P(t0, y0), 0.03), o(P(t1, y0), 0.03), o(P(t1, y1), 0.03), o(P(t0, y1), 0.03)], NIGHT, null, inward);
      if (rnd() < 0.6) { const ta = t0 + (t1 - t0) * (0.12 + rnd() * 0.3), w2 = (t1 - t0) * 0.08;
        poly('flat', [o(P(ta, y0 + 0.4), 0.036), o(P(ta + w2, y0 + 0.4), 0.036), o(P(ta + w2 * 3, y1 - 0.3), 0.036), o(P(ta + w2 * 2, y1 - 0.3), 0.036)], [0.2, 0.26, 0.4], null, inward); }
      // rust run-off under the sill
      if (rnd() < 0.7) { const tr = t0 + (t1 - t0) * (0.2 + rnd() * 0.6), w3 = 0.18 / L, yb = y0 - 1.4 - rnd() * 1.2;
        poly('flat', [o(P(tr - w3, yb), 0.012), o(P(tr + w3, yb), 0.012), o(P(tr + w3 * 1.6, y0 - 0.23), 0.012), o(P(tr - w3 * 1.6, y0 - 0.23), 0.012)], [0.55, 0.36, 0.26], null, inward); }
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
  for (const z of [-11, -2, 7, 14]) poly('flat', [[X0 + 1, H - 0.02, z], [X1 - 1, H - 0.02, z], [X1 - 1, H - 0.02, z + 1.6], [X0 + 1, H - 0.02, z + 1.6]], [0.07, 0.09, 0.15], null, [0, -1, 0]); // skylights: night sky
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
  for (const lp of f.lamps) {
    const broken = lp.state === 'broken', y = broken ? 5.1 : 6.4, x = lp.x + (broken ? 0.7 : 0), z = lp.z;
    // cable (a broken lamp hangs crooked on one cable)
    beam('flat', [x, y + 0.3, z], [lp.x, H - 0.45, z], 0.035, 0.035, DARK, [0, 0, 1]);
    const SH: V = lp.state === 'on' ? [0.28, 0.5, 0.42] : [0.2, 0.3, 0.27];
    band('flat', x, z, y + 0.28, 0.1, y + 0.02, broken ? 0.36 : 0.48, 12, SH);
    band('flat', x, z, y + 0.03, broken ? 0.35 : 0.47, y + 0.27, 0.09, 12, lp.state === 'on' ? [0.95, 0.95, 0.88] : [0.3, 0.3, 0.3], true);
    if (lp.state === 'on') band('flat', x, z, y + 0.2, 0.16, y + 0.06, 0.18, 10, [3.6, 3.2, 2.3]);
    else if (lp.state === 'off') band('flat', x, z, y + 0.2, 0.16, y + 0.06, 0.18, 10, [0.35, 0.34, 0.3]);
  }
  // the lamp that fell: shade lying on the floor + glass bits
  { const x = -7.2, z = -11.4; band('flat', x, z, 0.02, 0.48, 0.3, 0.12, 12, [0.2, 0.3, 0.27]); for (let k = 0; k < 6; k++) { const a2 = rnd() * 6.28, r2 = 0.6 + rnd() * 0.6; strip(x + Math.cos(a2) * r2, z + Math.sin(a2) * r2, x + Math.cos(a2) * r2 + 0.08, z + Math.sin(a2) * r2 + 0.05, 0.03 + k * 0.001, [0.6, 0.66, 0.7]); } }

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

  // ---------------------------------------------------------------- helpers for round machine parts
  /** Closed tube from A to B (radius r, n sides); `caps` closes the ends. */
  const tube = (m: Mat, A: V, Bp: V, r: number, n: number, col: V, caps = true, r1 = r) => {
    const d = norm(sub(Bp, A)), ref0: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(d, ref0)), w = cross(d, u);
    const R = (P: V, rr: number, t: number): V => [P[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * rr, P[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * rr, P[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * rr];
    const C: V = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
    for (let k = 0; k < n; k++) { const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2; poly(m, [R(A, r, t0), R(A, r, t1), R(Bp, r1, t1), R(Bp, r1, t0)], col, C); }
    if (caps) {
      const ca: V[] = [], cb: V[] = []; for (let k = 0; k < n; k++) { const t = (k / n) * Math.PI * 2; ca.push(R(A, r, t)); cb.push(R(Bp, r1, t)); }
      const Cd: V = [col[0] * 0.86, col[1] * 0.86, col[2] * 0.86]; poly(m, ca, Cd, Bp); poly(m, cb, Cd, A);
    }
  };
  const scale = (c: V, k: number): V => [c[0] * k, c[1] * k, c[2] * k];
  const ORANGE: V = [1.3, 0.62, 0.2], GREEN: V = [0.42, 0.74, 0.46], TEAL: V = [0.3, 0.72, 0.74], GREY: V = [0.66, 0.68, 0.72], CREAM: V = [1.05, 1.0, 0.86];
  /** which side of a rect faces into the hall (away from the nearest outer/partition wall) */
  const front = (r: [number, number, number, number]): 'x0' | 'x1' | 'z0' | 'z1' => {
    const d = { x0: r[0] - X0, x1: X1 - r[2], z0: r[1] - Z0, z1: Z1 - r[3] };
    const near = (Object.keys(d) as ('x0' | 'x1' | 'z0' | 'z1')[]).reduce((a2, k) => (d[k] < d[a2] ? k : a2), 'x0');
    return near === 'x0' ? 'x1' : near === 'x1' ? 'x0' : near === 'z0' ? 'z1' : 'z0';
  };

  // ---------------------------------------------------------------- broken conveyors (sagging belt, rollers on the floor)
  for (const [ci, c] of f.conveyors.entries()) {
    const z0 = c.z - c.w / 2, z1 = c.z + c.w / 2, mid = (c.x0 + c.x1) / 2;
    for (let x = c.x0 + 0.15; x < c.x1 - 0.1; x += 1.7) for (const z of [z0 + 0.05, z1 - 0.17]) bbox('flat', x, 0, z, x + 0.12, c.h - 0.2, z + 0.12, STEEL, 0.02);
    // one side rail straight, the other snapped in the middle and hanging
    bbox('flat', c.x0, c.h - 0.2, z0, c.x1, c.h + 0.06, z0 + 0.12, YEL, 0.02);
    beam('flat', [c.x0, c.h - 0.07, z1 - 0.06], [mid - 0.1, c.h - 0.07, z1 - 0.06], 0.12, 0.26, YEL, [0, 0, 1]);
    beam('flat', [mid + 0.1, c.h - 0.5, z1 - 0.06], [c.x1, c.h - 0.07, z1 - 0.06], 0.12, 0.26, YEL, [0, 0, 1]);
    // belt: rubber, torn — one piece flat, the other sagging to the floor
    const by = c.h - 0.06;
    poly('flat', [[c.x0 + 0.05, by, z0 + 0.13], [mid - 0.3, by, z0 + 0.13], [mid - 0.3, by, z1 - 0.13], [c.x0 + 0.05, by, z1 - 0.13]], [0.2, 0.2, 0.22], null, [0, 1, 0]);
    poly('flat', [[mid + 0.2, 0.06 + ci * 0.004, z0 + 0.16], [c.x1 - 0.05, by - 0.02, z0 + 0.16], [c.x1 - 0.05, by - 0.02, z1 - 0.16], [mid + 0.2, 0.06 + ci * 0.004, z1 - 0.16]], [0.22, 0.21, 0.23], null, [0, 1, 0]);
    // end roller still in place + two rollers fallen onto the floor
    tube('flat', [c.x0 + 0.25, c.h - 0.22, z0 + 0.14], [c.x0 + 0.25, c.h - 0.22, z1 - 0.14], 0.15, 10, GREY);
    tube('flat', [mid + 0.6, 0.1, c.z + 0.95], [mid + 1.35, 0.1, c.z + 1.2], 0.09, 8, GREY);
    tube('flat', [mid - 0.9, 0.1, c.z - 0.95], [mid - 0.25, 0.1, c.z - 1.25], 0.09, 8, GREY);
    // motor box at one end
    bbox('flat', c.x1 - 0.7, 0.18, z0 - 0.42, c.x1 - 0.1, 0.72, z0 - 0.04, TEAL, 0.05);
    tube('flat', [c.x1 - 0.4, 0.45, z0 - 0.04], [c.x1 - 0.4, 0.45, z0 + 0.06], 0.13, 10, STEEL_D);
  }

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

  // ---------------------------------------------------------------- tipped, dented drums lying on the floor
  for (const [i, [x, z, yaw]] of f.tipped.entries()) {
    const ax = Math.abs(Math.cos(yaw)) > 0.7, C = DRUM[(i + 1) % DRUM.length], h = 0.44;
    const A: V = ax ? [x - h, 0.3, z] : [x, 0.3, z - h], Bp: V = ax ? [x + h, 0.3, z] : [x, 0.3, z + h];
    tube('flat', A, Bp, 0.3, 12, C);
    for (const t of [0.3, 0.7]) { const P: V = [A[0] + (Bp[0] - A[0]) * t, 0.3, A[2] + (Bp[2] - A[2]) * t], d: V = ax ? [0.025, 0, 0] : [0, 0, 0.025];
      tube('flat', sub(P, d), [P[0] + d[0], 0.3, P[2] + d[2]], 0.315, 12, scale(C, 0.7), false); }
    // spilled oil from the open end
    const e: V = ax ? [Bp[0] + 0.55, 0.02 + i * 0.002, z] : [x, 0.02 + i * 0.002, Bp[2] + 0.55];
    poly('flat', Array.from({ length: 9 }, (_, k) => { const t = (k / 9) * Math.PI * 2, rr = 0.5 * (0.7 + 0.4 * rnd()); return [e[0] + Math.cos(t) * rr, e[1], e[2] + Math.sin(t) * rr * 0.8] as V; }), [0.14, 0.13, 0.15], null, [0, 1, 0]);
  }

  // ---------------------------------------------------------------- loose parts on the floor (gears, pipe bits, bolts, plates)
  for (const [x, z, i] of f.scrap) {
    const k = i % 4, y0 = 0.004 * (i % 3);
    if (k === 0) { band('flat', x, z, y0, 0.32, y0 + 0.08, 0.32, 10, RUST); poly('flat', Array.from({ length: 10 }, (_, j) => [x + Math.cos((j / 10) * 6.283) * 0.32, y0 + 0.08, z + Math.sin((j / 10) * 6.283) * 0.32] as V), scale(RUST, 0.9), null, [0, 1, 0]);
      for (let j = 0; j < 8; j++) { const t = (j / 8) * 6.283; bbox('flat', x + Math.cos(t) * 0.34 - 0.04, y0, z + Math.sin(t) * 0.34 - 0.04, x + Math.cos(t) * 0.34 + 0.04, y0 + 0.08, z + Math.sin(t) * 0.34 + 0.04, RUST, 0.01); } }
    else if (k === 1) tube('flat', [x - 0.5, 0.07, z - 0.1], [x + 0.5, 0.07, z + 0.18], 0.07, 8, GREY);
    else if (k === 2) { for (let j = 0; j < 4; j++) bbox('flat', x + j * 0.14 - 0.2, y0, z + (j % 2) * 0.12, x + j * 0.14 - 0.12, y0 + 0.06, z + (j % 2) * 0.12 + 0.08, STEEL_D, 0.01); }
    else bbox('flat', x - 0.4, y0, z - 0.25, x + 0.4, y0 + 0.04, z + 0.25, [0.62, 0.64, 0.68], 0.01);
  }

  // ---------------------------------------------------------------- ventilation ducts along the walls (+ hangers, joints, branches down)
  for (const [di, d] of f.ducts.entries()) {
    const A: V = [d.a[0], d.y, d.a[1]], Bp: V = [d.b[0], d.y, d.b[1]], L = Math.hypot(Bp[0] - A[0], Bp[2] - A[2]), dir = norm(sub(Bp, A));
    tube('flat', A, Bp, 0.42, 12, [0.7, 0.74, 0.8]);
    for (let u = 1.5; u < L - 0.5; u += 3) { // joint rings + hanger rods to the roof
      const P: V = [A[0] + dir[0] * u, d.y, A[2] + dir[2] * u];
      tube('flat', [P[0] - dir[0] * 0.05, d.y, P[2] - dir[2] * 0.05], [P[0] + dir[0] * 0.05, d.y, P[2] + dir[2] * 0.05], 0.45, 12, [0.52, 0.56, 0.62], false);
      if (u % 6 < 3) beam('flat', [P[0], d.y + 0.44, P[2]], [P[0], H - 0.3 - di * 0.02, P[2]], 0.05, 0.05, DARK, [dir[0], 0, dir[2]]);
    }
    // where it meets the wall: a square flange plate
    const wallEnd = Math.min(Math.abs(A[0] - X0), Math.abs(A[0] - X1), Math.abs(A[2] - Z0), Math.abs(A[2] - Z1)) < 0.6 ? A : Bp;
    const back: V = [wallEnd[0] - dir[0] * (wallEnd === A ? -0.02 : 0.02), d.y, wallEnd[2] - dir[2] * (wallEnd === A ? -0.02 : 0.02)];
    tube('flat', back, [back[0] + dir[0] * (wallEnd === A ? 0.12 : -0.12), d.y, back[2] + dir[2] * (wallEnd === A ? 0.12 : -0.12)], 0.55, 4, STEEL_D);
    for (const [x, z] of d.down ?? []) {
      tube('flat', [x, d.y - 0.3, z], [x, 0.4, z], 0.3, 10, [0.66, 0.7, 0.76], false);
      tube('flat', [x, 0.0, z], [x, 0.4, z], 0.38, 10, STEEL_D); // floor box / fan housing
      tube('flat', [x, d.y - 0.45, z], [x, d.y - 0.25, z], 0.34, 10, [0.52, 0.56, 0.62], false);
    }
  }

  // ---------------------------------------------------------------- machines (all non-working, every one also cover)
  for (const [mi, m] of f.machines.entries()) {
    const [x0, z0, x1, z1] = m.r, h = m.h, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, longX = x1 - x0 >= z1 - z0, fr = front(m.r);
    const fx = fr === 'x0' ? x0 : fr === 'x1' ? x1 : cx, fz = fr === 'z0' ? z0 : fr === 'z1' ? z1 : cz, fn: V = fr === 'x0' ? [-1, 0, 0] : fr === 'x1' ? [1, 0, 0] : fr === 'z0' ? [0, 0, -1] : [0, 0, 1];
    /** a flat plate stuck on the front face (o = outward offset), u along the face, y up */
    const plate = (u0: number, u1: number, y0: number, y1: number, o: number, col: V) => {
      const along = fr === 'x0' || fr === 'x1';
      const P = (u: number, y: number): V => along ? [fx + fn[0] * o, y, cz + u] : [cx + u, y, fz + fn[2] * o];
      poly('flat', [P(u0, y0), P(u1, y0), P(u1, y1), P(u0, y1)], col, null, fn);
    };
    switch (m.kind) {
      case 'forklift': { // forks at x0 side (mast), counterweight at x1
        bbox('flat', x0 + 0.55, 0.25, z0 + 0.12, x1 - 0.05, 1.05, z1 - 0.12, ORANGE, 0.12);
        bbox('flat', x1 - 0.6, 0.3, z0 + 0.1, x1, 1.25, z1 - 0.1, scale(ORANGE, 0.72), 0.14); // counterweight
        for (const z of [z0 + 0.18, z1 - 0.3]) bbox('flat', x0 + 0.25, 0.05, z, x0 + 0.4, h - 0.05, z + 0.12, DARK, 0.02); // mast
        bbox('flat', x0 + 0.2, 0.9, z0 + 0.15, x0 + 0.45, 1.05, z1 - 0.15, DARK, 0.02);
        for (const z of [z0 + 0.32, z1 - 0.44]) bbox('flat', x0 + 0.02, 0.04, z, x0 + 0.5, 0.1, z + 0.12, STEEL_D, 0.01); // forks lying low
        for (const [x, z] of [[x0 + 0.62, z0 + 0.15], [x1 - 0.25, z0 + 0.15], [x0 + 0.62, z1 - 0.15], [x1 - 0.25, z1 - 0.15]]) beam('flat', [x, 1.05, z], [x, h - 0.04, z], 0.06, 0.06, DARK, [1, 0, 0]); // guard posts
        bbox('flat', x0 + 0.56, h - 0.08, z0 + 0.08, x1 - 0.18, h, z1 - 0.08, DARK, 0.02); // overhead guard
        bbox('wood', x0 + 1.3, 1.05, cz - 0.3, x0 + 1.85, 1.6, cz + 0.3, [0.3, 0.3, 0.32], 0.06); // seat
        tube('flat', [x0 + 0.95, 1.05, cz], [x0 + 1.15, 1.55, cz], 0.04, 6, DARK);
        for (const x of [x0 + 0.85, x1 - 0.5]) for (const z of [z0 + 0.02, z1 - 0.02]) { const s2 = z < cz ? -1 : 1;
          tube('flat', [x, 0.3, z - s2 * 0.14], [x, 0.3, z + s2 * 0.08], 0.29, 12, [0.16, 0.16, 0.18]); }
        break;
      }
      case 'generator': {
        bbox('flat', x0, 0, z0, x1, 0.25, z1, DARK, 0.04); // skid
        bbox('flat', x0 + 0.1, 0.25, z0 + 0.1, x0 + (x1 - x0) * 0.62, h - 0.05, z1 - 0.1, GREEN, 0.14); // enclosure
        for (let x = x0 + 0.4; x < x0 + (x1 - x0) * 0.6 - 0.2; x += 0.22) bbox('flat', x, 0.6, z1 - 0.13, x + 0.1, h - 0.45, z1 - 0.06, scale(GREEN, 0.7), 0.01); // louvres
        bbox('flat', x0 + (x1 - x0) * 0.64, 0.25, z0 + 0.3, x1 - 0.1, 1.5, z1 - 0.3, GREY, 0.1); // engine block
        tube('flat', [x1 - 0.75, 1.5, cz], [x1 - 0.75, h + 0.4, cz], 0.12, 8, RUST); // exhaust
        bbox('flat', x0 + 0.5, 1.0, z1 - 0.18, x0 + 1.1, 1.6, z1 - 0.08, CREAM, 0.02); // control panel
        bbox('flat', x0 + 0.6, 1.35, z1 - 0.2, x0 + 0.7, 1.45, z1 - 0.17, [1.4, 0.3, 0.25], 0.005);
        poly('flat', [[x0 + 1.5, 1.2, z1 - 0.115], [x0 + 2.1, 1.2, z1 - 0.115], [x0 + 1.8, 1.7, z1 - 0.115]], YEL, null, [0, 0, 1]); // warning sign
        break;
      }
      case 'cabinet': { // electrical cabinet: two doors, one hanging open, warning triangle, dials
        bbox('flat', x0, 0, z0, x1, h, z1, [0.6, 0.66, 0.72], 0.04);
        bbox('flat', x0 - 0.02, h - 0.02, z0 - 0.02, x1 + 0.02, h + 0.08, z1 + 0.02, STEEL_D, 0.02);
        const W2 = (fr === 'x0' || fr === 'x1' ? z1 - z0 : x1 - x0) / 2;
        plate(-W2 + 0.06, -0.02, 0.1, h - 0.12, 0.008, [0.54, 0.6, 0.66]); plate(0.02, W2 - 0.06, 0.1, h - 0.12, 0.008, [0.54, 0.6, 0.66]);
        plate(-W2 * 0.55, -W2 * 0.25, h * 0.62, h * 0.74, 0.014, YEL); plate(W2 * 0.3, W2 * 0.55, h * 0.5, h * 0.62, 0.014, [0.14, 0.15, 0.16]);
        plate(-0.12, -0.05, h * 0.45, h * 0.55, 0.022, BLK); plate(0.05, 0.12, h * 0.45, h * 0.55, 0.022, BLK);
        // cables out of the top into the roof
        tube('flat', [cx - 0.1, h + 0.08, cz], [cx - 0.1, H - 0.2, cz], 0.05, 6, BLK, false); tube('flat', [cx + 0.15, h + 0.08, cz], [cx + 0.15, H - 0.2, cz], 0.04, 6, BLK, false);
        break;
      }
      case 'compressor': { // horizontal air tank on feet + motor on top
        const r = (z1 - z0) / 2 - 0.12;
        for (const x of [x0 + 0.3, x1 - 0.4]) bbox('flat', x, 0, cz - r * 0.7, x + 0.1, 0.35, cz + r * 0.7, DARK, 0.02);
        tube('flat', [x0 + 0.1, 0.35 + r, cz], [x1 - 0.1, 0.35 + r, cz], r, 14, [1.15, 0.36, 0.28]);
        bbox('flat', cx - 0.45, 0.33 + 2 * r, cz - 0.3, cx + 0.45, h, cz + 0.3, GREY, 0.06);
        tube('flat', [cx + 0.45, h - 0.2, cz], [cx + 0.6, h - 0.2, cz], 0.18, 10, DARK);
        band('flat', x0 + 0.5, cz, 0.35 + 2 * r, 0.1, 0.35 + 2 * r + 0.2, 0.1, 8, CREAM); // gauge
        break;
      }
      case 'motor': { // heavy electric motor: finned drum, base, shaft + pulley, terminal box
        const r = Math.min((z1 - z0), (x1 - x0)) / 2 - 0.2;
        bbox('flat', x0, 0, z0 + 0.1, x1, 0.25, z1 - 0.1, DARK, 0.04);
        const A: V = longX ? [x0 + 0.3, 0.25 + r, cz] : [cx, 0.25 + r, z0 + 0.3], Bp: V = longX ? [x1 - 0.6, 0.25 + r, cz] : [cx, 0.25 + r, z1 - 0.6];
        tube('flat', A, Bp, r, 14, [0.34, 0.5, 0.86]);
        const dd = norm(sub(Bp, A)), Lm = Math.hypot(Bp[0] - A[0], Bp[2] - A[2]);
        for (let u = 0.2; u < Lm - 0.1; u += 0.26) { const P: V = [A[0] + dd[0] * u, A[1], A[2] + dd[2] * u];
          tube('flat', P, [P[0] + dd[0] * 0.06, P[1], P[2] + dd[2] * 0.06], r + 0.05, 14, [0.28, 0.42, 0.74], false); }
        tube('flat', Bp, [Bp[0] + dd[0] * 0.3, Bp[1], Bp[2] + dd[2] * 0.3], 0.07, 8, GREY);
        tube('flat', [Bp[0] + dd[0] * 0.3, Bp[1], Bp[2] + dd[2] * 0.3], [Bp[0] + dd[0] * 0.42, Bp[1], Bp[2] + dd[2] * 0.42], r * 0.8, 14, DARK);
        bbox('flat', A[0] + (longX ? 0.4 : -0.22), A[1] + r - 0.05, A[2] + (longX ? -0.22 : 0.4), A[0] + (longX ? 0.85 : 0.22), A[1] + r + 0.25, A[2] + (longX ? 0.22 : 0.85), GREY, 0.04);
        break;
      }
      case 'lathe': {
        for (const x of [x0 + 0.2, x1 - 0.55]) bbox('flat', x, 0, z0 + 0.15, x + 0.35, 0.85, z1 - 0.15, [0.44, 0.58, 0.5], 0.05); // legs
        bbox('flat', x0 + 0.05, 0.85, z0 + 0.35, x1 - 0.05, 1.0, z1 - 0.35, STEEL_D, 0.03); // bed
        bbox('flat', x0 + 0.1, 0.4, z0 + 0.25, x1 - 0.1, 0.48, z1 - 0.25, GREY, 0.02); // chip tray
        bbox('flat', x0, 1.0, z0 + 0.25, x0 + 0.9, h, z1 - 0.25, [0.5, 0.66, 0.56], 0.08); // headstock
        tube('flat', [x0 + 0.9, 1.2, cz], [x0 + 1.15, 1.2, cz], 0.2, 12, GREY); // chuck
        bbox('flat', x1 - 0.75, 1.0, z0 + 0.38, x1 - 0.2, 1.35, z1 - 0.38, [0.5, 0.66, 0.56], 0.05); // tailstock
        bbox('flat', cx - 0.25, 1.0, z0 + 0.3, cx + 0.25, 1.15, z1 - 0.3, DARK, 0.03); // carriage
        tube('flat', [x0 + 0.3, 1.2, z0 + 0.25], [x0 + 0.3, 1.2, z0 + 0.15], 0.11, 10, CREAM); // hand wheel
        break;
      }
      case 'trolley': { // parts cart with an engine block on it
        bbox('flat', x0 + 0.05, 0.6, z0 + 0.05, x1 - 0.05, 0.68, z1 - 0.05, [0.32, 0.6, 0.86], 0.02);
        bbox('flat', x0 + 0.05, 0.22, z0 + 0.05, x1 - 0.05, 0.28, z1 - 0.05, [0.32, 0.6, 0.86], 0.02);
        for (const x of [x0 + 0.1, x1 - 0.16]) for (const z of [z0 + 0.1, z1 - 0.16]) bbox('flat', x, 0.1, z, x + 0.06, 0.6, z + 0.06, DARK, 0.01);
        for (const x of [x0 + 0.13, x1 - 0.13]) for (const z of [z0 + 0.03, z1 - 0.03]) tube('flat', [x, 0.08, z - 0.03], [x, 0.08, z + 0.03], 0.08, 8, BLK);
        tube('flat', [x0 + 0.1, 0.68, z1 - 0.05], [x0 + 0.1, h, z1 - 0.05], 0.025, 6, DARK, false);
        bbox('flat', cx - 0.4, 0.68, z0 + 0.15, cx + 0.3, 0.98, z1 - 0.15, GREY, 0.05); // engine block
        for (let k = 0; k < 3; k++) tube('flat', [cx - 0.28 + k * 0.22, 0.98, cz], [cx - 0.28 + k * 0.22, 1.0 - 0.01, cz], 0.07, 8, DARK);
        break;
      }
      case 'bench': { // steel workbench: top, legs, drawers, vice, tools; pegboard on the wall above
        bbox('wood', x0, h - 0.06, z0, x1, h, z1, [1.0, 0.82, 0.62], 0.02);
        for (const x of [x0 + 0.05, x1 - 0.13]) for (const z of [z0 + 0.05, z1 - 0.13]) bbox('flat', x, 0, z, x + 0.08, h - 0.06, z + 0.08, STEEL, 0.01);
        bbox('flat', x0 + 0.1, 0.25, z0 + 0.1, x1 - 0.1, 0.3, z1 - 0.1, STEEL_D, 0.01); // shelf
        bbox('flat', x1 - 0.8, 0.35, z0 + 0.12, x1 - 0.15, h - 0.08, z1 - 0.15, [1.15, 0.38, 0.3], 0.03); // drawer unit
        for (const y of [0.5, 0.65, 0.8]) bbox('flat', x1 - 0.6, y, z0 + 0.08, x1 - 0.35, y + 0.03, z0 + 0.12, BLK, 0.005);
        bbox('flat', x0 + 0.3, h, z0 + 0.1, x0 + 0.62, h + 0.18, z0 + 0.4, [0.3, 0.46, 0.76], 0.03); // vice
        tube('flat', [x0 + 0.46, h + 0.1, z0 + 0.1], [x0 + 0.46, h + 0.1, z0 - 0.12], 0.025, 6, GREY);
        bbox('flat', cx - 0.35, h, z0 + 0.3, cx + 0.05, h + 0.04, z0 + 0.36, [0.8, 0.5, 0.3], 0.005); // hammer handle
        bbox('flat', cx + 0.05, h, z0 + 0.24, cx + 0.15, h + 0.08, z0 + 0.42, DARK, 0.01);
        bbox('flat', cx + 0.4, h, z0 + 0.4, cx + 0.7, h + 0.06, z0 + 0.7, [0.6, 0.62, 0.66], 0.01); // spanner set
        // pegboard on the wall above + tool silhouettes
        const py0 = h + 0.25, py1 = h + 1.25, pz = z1 - 0.02;
        bbox('wood', x0 + 0.2, py0, pz - 0.04, x1 - 0.2, py1, pz, [0.92, 0.74, 0.54], 0.01);
        for (let k = 0; k < 5; k++) { const x = x0 + 0.45 + k * (x1 - x0 - 0.9) / 4; poly('flat', [[x - 0.05, py0 + 0.2, pz - 0.046], [x + 0.05, py0 + 0.2, pz - 0.046], [x + 0.05, py1 - 0.2, pz - 0.046], [x - 0.05, py1 - 0.2, pz - 0.046]], k % 2 ? STEEL_D : [1.1, 0.4, 0.3], null, [0, 0, -1]); }
        break;
      }
      case 'cnc': { // enclosed machine: dark window, control panel, signal light tower
        bbox('flat', x0, 0, z0, x1, h - 0.3, z1, [0.86, 0.9, 0.94], 0.12);
        bbox('flat', x0 + 0.04, h - 0.3, z0 + 0.04, x1 - 0.04, h - 0.1, z1 - 0.04, TEAL, 0.05);
        const W2 = (fr === 'x0' || fr === 'x1' ? z1 - z0 : x1 - x0) / 2;
        plate(-W2 + 0.3, W2 * 0.25, 0.8, h - 0.6, 0.008, [0.06, 0.08, 0.12]); // window (dark inside)
        plate(-W2 + 0.35, -W2 + 0.55, 0.85, h - 0.65, 0.014, [0.22, 0.28, 0.4]);
        plate(W2 * 0.4, W2 - 0.15, 1.0, 1.7, 0.012, [0.2, 0.22, 0.26]); // panel
        plate(W2 * 0.48, W2 - 0.25, 1.35, 1.6, 0.018, [0.18, 0.3, 0.3]);
        const tx = x0 + 0.3, tz = z0 + 0.3; // light tower (all lamps dead)
        tube('flat', [tx, h - 0.1, tz], [tx, h + 0.15, tz], 0.04, 6, DARK, false);
        for (const [k, c] of ([[0, [0.6, 0.18, 0.16]], [1, [0.6, 0.5, 0.14]], [2, [0.2, 0.5, 0.24]]] as [number, V][])) tube('flat', [tx, h + 0.15 + k * 0.16, tz], [tx, h + 0.3 + k * 0.16, tz], 0.08, 10, c);
        break;
      }
      case 'hammer': { // power hammer: anvil base, C-frame column, ram, flywheel
        bbox('flat', x0, 0, z0, x1, 0.4, z1, DARK, 0.06);
        bbox('flat', x0 + 0.15, 0.4, z0 + 0.15, x0 + 1.2, h - 0.25, z1 - 0.15, [0.84, 0.36, 0.28], 0.12); // column
        bbox('flat', x0 + 0.1, h - 0.45, z0 + 0.3, x1 - 0.2, h, z1 - 0.3, [0.74, 0.3, 0.24], 0.1); // head
        bbox('flat', x1 - 1.0, 0.4, cz - 0.4, x1 - 0.25, 0.95, cz + 0.4, STEEL_D, 0.06); // anvil
        bbox('flat', x1 - 0.95, 1.5, cz - 0.3, x1 - 0.3, 2.3, cz + 0.3, GREY, 0.05); // ram (stuck up)
        tube('flat', [x0 + 0.6, h - 0.6, z0 - 0.0], [x0 + 0.6, h - 0.6, z0 + 0.12], 0.55, 16, DARK); // flywheel
        tube('flat', [x0 + 0.6, h - 0.6, z0 + 0.12], [x0 + 0.6, h - 0.6, z0 + 0.2], 0.18, 10, GREY);
        break;
      }
      case 'scrapheap': { // pile of junk: plates, pipes, a gear wheel
        for (let k = 0; k < 7; k++) { const x = x0 + 0.2 + rnd() * (x1 - x0 - 0.7), z = z0 + 0.15 + rnd() * (z1 - z0 - 0.6), w2 = 0.3 + rnd() * 0.35, y = (k % 3) * 0.2 + k * 0.004;
          bbox('flat', x, y, z, x + w2, y + 0.18 + rnd() * 0.12, z + 0.25 + rnd() * 0.2, k % 2 ? RUST : GREY, 0.03); }
        tube('flat', [x0 + 0.1, 0.55, z0 + 0.3], [x1 - 0.1, 0.62, z1 - 0.3], 0.1, 8, [0.58, 0.6, 0.64]);
        tube('flat', [cx, 0.3, z1 - 0.12], [cx, 0.3, z1 - 0.02], 0.34, 12, RUST);
        break;
      }
    }
    if (mi % 3 === 0 && m.kind !== 'scrapheap') { const sx = cx + (rnd() - 0.5) * 0.4; poly('flat', [[sx, h + 0.006, z0 + 0.25], [sx + 0.5, h + 0.006, z0 + 0.25], [sx + 0.5, h + 0.006, z0 + 0.6], [sx, h + 0.006, z0 + 0.6]], [0.55, 0.5, 0.46], null, [0, 1, 0]); } // dust on top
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
    poly('flat', [[mx0, my0, zf], [mx1, my0, zf], [mx1, my1, zf], [mx0, my1, zf]], [5.0, 2.2, 0.6], null, [0, 0, -1]); // glowing mouth
    poly('flat', [[mx0 + 0.25, my0 + 0.1, zf - 0.01], [mx1 - 0.25, my0 + 0.1, zf - 0.01], [mx1 - 0.25, my0 + 0.6, zf - 0.01], [mx0 + 0.25, my0 + 0.6, zf - 0.01]], [6.0, 3.6, 1.1], null, [0, 0, -1]);
    bbox('flat', mx0 - 0.15, my0 - 0.12, u.z0 - 0.12, mx1 + 0.15, my0, u.z0 + 0.04, DARK, 0.02);
    bbox('flat', mx0 - 0.15, my1, u.z0 - 0.12, mx1 + 0.15, my1 + 0.14, u.z0 + 0.04, DARK, 0.02);
    for (const x of [mx0 - 0.15, mx1]) bbox('flat', x, my0, u.z0 - 0.12, x + 0.15, my1, u.z0 + 0.04, DARK, 0.02);
    bbox('flat', u.x0 - 0.15, u.h, u.z0 - 0.15, u.x1 + 0.15, u.h + 0.3, u.z1 + 0.25, STEEL_D, 0.05); // hood
    band('flat', (u.x0 + u.x1) / 2, (u.z0 + u.z1) / 2, u.h + 0.3, 0.6, H, 0.6, 12, RUST); // chimney through the roof
    // coal heap by the mouth
    for (let k = 0; k < 9; k++) { const x = mx0 - 1.6 + rnd() * 1.2, z = u.z0 - 1.0 - rnd() * 0.8, s = 0.18 + rnd() * 0.16 + k * 0.006; bbox('flat', x, k * 0.003, z, x + s, s * 0.8 + k * 0.013, z + s, [0.2, 0.19, 0.2], 0.03); } }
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

/** Live flicker for the lamps marked 'flicker' (+ the furnace): an additive light pool on the floor, a faint beam
 *  and a bulb that buzzes, dies and comes back on its own random rhythm. 3–4 tiny meshes, no real lights. */
class Flicker {
  meshes: any[] = [];
  private items: { mats: any[]; bulb: any; base: number[]; cone: number; v: number; mode: number; t: number; seed: number }[] = [];
  private furnace: { mat: any; t: number } | null = null;
  constructor(scene: any, f: Factory) {
    const BB = BABYLON, grad = new BB.DynamicTexture('fac_pool', { width: 128, height: 128 }, scene, false);
    const g: CanvasRenderingContext2D = grad.getContext(), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,255,255,.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); grad.update(); grad.hasAlpha = true;
    const addMat = (name: string, col: [number, number, number], tex: any) => {
      const m = new BB.StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = new BB.Color3(...col);
      if (tex) { m.emissiveTexture = tex; m.opacityTexture = tex; }
      m.alphaMode = BB.Engine.ALPHA_ADD; m.alpha = 0; m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false; return m;
    };
    let seed = 1;
    for (const l of f.lamps.filter((x) => x.state === 'flicker')) {
      const pool = BB.MeshBuilder.CreateDisc('fac_pool', { radius: 6.5, tessellation: 24 }, scene);
      pool.rotation.x = Math.PI / 2; pool.position.set(l.x, 0.05, l.z);
      const pm = addMat('fac_poolM', [1, 0.86, 0.6], grad); pool.material = pm;
      const cone = BB.MeshBuilder.CreateCylinder('fac_cone', { height: 6.1, diameterTop: 0.8, diameterBottom: 6.5, tessellation: 18, cap: BB.Mesh.NO_CAP }, scene);
      cone.position.set(l.x, 3.1, l.z); const cm = addMat('fac_coneM', [1, 0.9, 0.7], null); cone.material = cm;
      const bulb = BB.MeshBuilder.CreateSphere('fac_bulb', { diameter: 0.34, segments: 6 }, scene);
      bulb.position.set(l.x, 6.5, l.z); const bm = new BB.StandardMaterial('fac_bulbM', scene); bm.disableLighting = true; bm.emissiveColor = new BB.Color3(0.3, 0.28, 0.22); bulb.material = bm;
      for (const m of [pool, cone, bulb]) { m.isPickable = false; m.doNotSyncBoundingInfo = true; this.meshes.push(m); }
      this.items.push({ mats: [pm, cm], bulb: bm, base: [0.95, 0.055], cone: 0, v: 0, mode: 0, t: 0.3 * seed, seed: seed++ * 7.31 });
    }
    // furnace glow pulsing on the floor in front of the mouth
    const fu = f.furnace, fp = BB.MeshBuilder.CreateDisc('fac_fpool', { radius: 4.2, tessellation: 24 }, scene);
    fp.rotation.x = Math.PI / 2; fp.scaling.y = 0.7; fp.position.set((fu.x0 + fu.x1) / 2, 0.055, fu.z0 - 1.4);
    const fm = addMat('fac_fpoolM', [1, 0.42, 0.14], grad); fp.material = fm; fp.isPickable = false; this.meshes.push(fp);
    this.furnace = { mat: fm, t: 0 };
  }
  update(dt: number) {
    for (const it of this.items) {
      it.t -= dt;
      if (it.t <= 0) { // pick the next stretch: steady on, buzzing, or dead for a while
        const r = Math.random(); it.mode = r < 0.4 ? 0 : r < 0.78 ? 1 : 2; it.t = it.mode === 0 ? 1 + Math.random() * 3 : it.mode === 1 ? 0.6 + Math.random() * 1.6 : 0.5 + Math.random() * 2.5;
      }
      const target = it.mode === 0 ? 1 : it.mode === 2 ? 0 : (Math.random() < 0.45 ? 0.15 : 1);
      it.v += (target - it.v) * Math.min(1, dt * (it.mode === 1 ? 40 : 14));
      const v = Math.max(0, it.v);
      it.mats[0].alpha = it.base[0] * v; it.mats[1].alpha = it.base[1] * v;
      it.bulb.emissiveColor.set(0.3 + 1.5 * v, 0.28 + 1.3 * v, 0.22 + 0.8 * v);
    }
    if (this.furnace) { const F = this.furnace; F.t += dt; F.mat.alpha = 0.55 + 0.12 * Math.sin(F.t * 2.3) + 0.08 * Math.sin(F.t * 5.7 + 1); }
  }
  dispose() { for (const m of this.meshes) { m.material?.emissiveTexture?.dispose?.(); m.material?.dispose?.(); m.dispose(); } this.meshes = []; }
}

export class FactoryView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, f: Factory, q: Quality) {
    const g = buildFactoryGeo(f, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, () => signTexture(scene), 'fac_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
    this.flicker = new Flicker(scene, f);
    this.stats.drawCalls += this.flicker.meshes.length;
  }
  private flicker: Flicker;
  update(dt: number) { this.flicker.update(dt); }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.flicker.dispose(); }
}
