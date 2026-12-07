// Construction site (v1.123.0) in the cartoon look: built once per raid with the toon kit (bevelled shapes, warm sun
// baked into vertex colours, unlit materials, one mesh per material). Collision + layout: sim/construction.
import type { Quality } from '../gfx/envTextures';
import type { MapData } from '../../sim/mapData';
import { type Construction, SITE_FENCE_H, sandH, type Sand, type Tipper } from '../../sim/construction';
import { type V, type Mat, SUN, dot, norm, cross, sub, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';

declare const BABYLON: any;

const SIGN_TEXT = ['CONSTRUCTION SITE', 'KEEP OUT', 'DANGER · HARD HATS'];
type M3 = { o: V; x: V; y: V; z: V };
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const at = (M: M3, p: V): V => add(M.o, add(mul(M.x, p[0]), add(mul(M.y, p[1]), mul(M.z, p[2]))));

/** World geometry (pure: kit buffers + recorded faces, so tests can check it). */
export function buildConstructionGeo(c: Construction, q: Quality) {
  const Bd = c.building;
  const under = (p: V) => p[0] > Bd.x0 + 0.1 && p[0] < Bd.x1 - 0.1 && p[2] > Bd.z0 + 0.1 && p[2] < Bd.z1 - 0.1 && p[1] < Bd.floor1 - Bd.slabT;
  const BRIGHT = 1.22;
  const light = (n: V, p: V): number => {
    const sun = 0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1]);
    return (under(p) ? 0.66 + 0.1 * n[1] : sun) * BRIGHT;
  };
  const K = makeKit(light, 97531);
  const { poly, bbox, beam, band, rnd, pallet, barrel } = K;

  // ---------------------------------------------------------------- helpers
  /** Box in a local frame (no bevel): 6 faces. */
  const obox = (m: Mat, M: M3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: V, skip: { b?: boolean } = {}) => {
    const P = (x: number, y: number, z: number) => at(M, [x, y, z]), C = P((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    poly(m, [P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], col, C);
    poly(m, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], col, C);
    poly(m, [P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0)], col, C);
    if (!skip.b) poly(m, [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], col, C);
    poly(m, [P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), P(x1, y0, z0)], col, C);
    poly(m, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], col, C);
  };
  /** Cylinder along the local x axis (wheels, drums lying down). */
  const cylX = (m: Mat, M: M3, cx: number, cy: number, cz: number, r: number, hw: number, seg: number, col: V, hub?: V) => {
    const P = (x: number, a: number, rr = r) => at(M, [cx + x, cy + Math.cos(a) * rr, cz + Math.sin(a) * rr]), C = at(M, [cx, cy, cz]);
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
      poly(m, [P(-hw, a), P(hw, a), P(hw, b), P(-hw, b)], col, C);
    }
    for (const s of [-1, 1]) {
      const ring: V[] = []; for (let k = 0; k < seg; k++) ring.push(P(s * hw, (k / seg) * Math.PI * 2));
      poly(m, ring, col, C);
      if (hub) { const h2: V[] = []; for (let k = 0; k < seg; k++) h2.push(P(s * (hw + 0.012), (k / seg) * Math.PI * 2, r * 0.5)); poly('flat', h2, hub, C); }
    }
  };
  /** Lattice member A→B, square w. */
  // members meeting at a joint get slightly different sizes, so no two faces end up in the same plane (flicker)
  let latN = 0;
  const lat = (A: V, Bp: V, w: number, col: V, jit = true) => {
    const d = norm(sub(Bp, A)), ref: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], f = jit ? 1 + 0.12 * (latN++ % 7) : 1;
    beam('flat', A, Bp, w * f, w * f, col, norm(cross(d, ref)));
  };
  const YEL: V = [1.32, 1.02, 0.2], YEL_D: V = [1.05, 0.78, 0.14], CONC: V = [1.02, 1.0, 0.97], RUST: V = [0.62, 0.36, 0.24];
  const GLASS: V = [0.36, 0.56, 0.72], DARK: V = [0.22, 0.22, 0.24], TYRE: V = [0.2, 0.2, 0.22], WHITE: V = [1.15, 1.15, 1.1];

  // ---------------------------------------------------------------- yard dirt
  for (const [x0, z0, x1, z1] of c.yard) poly('sand', [[x0, 0.018, z0], [x1, 0.018, z0], [x1, 0.018, z1], [x0, 0.018, z1]], [0.86, 0.76, 0.66], null, [0, 1, 0]);

  // ---------------------------------------------------------------- hoarding: green panels, posts, gate header, signs
  const POST: V = [0.4, 0.44, 0.42];
  for (const f of c.fence) {
    const alongX = f.a[1] === f.b[1], lo = alongX ? Math.min(f.a[0], f.b[0]) : Math.min(f.a[1], f.b[1]), hi = alongX ? Math.max(f.a[0], f.b[0]) : Math.max(f.a[1], f.b[1]);
    const cuts = [lo, ...f.gaps.flat().sort((p, q2) => p - q2), hi], fixed = alongX ? f.a[1] : f.a[0];
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const a = cuts[i], b = cuts[i + 1]; if (b - a < 0.05) continue;
      if (alongX) bbox('hoard', a, 0, fixed - 0.04, b, SITE_FENCE_H, fixed + 0.04, [1, 1, 1], 0.015);
      else { // runs along z stop short of the corners, so their top doesn't overlap the x runs' top
        const a2 = a === lo ? a + 0.045 : a, b2 = b === hi ? b - 0.045 : b;
        bbox('hoard', fixed - 0.04, 0, a2, fixed + 0.04, SITE_FENCE_H, b2, [1, 1, 1], 0.015);
      }
      // posts every ~2.4 m on the inside face, plus both ends
      const n = Math.max(1, Math.round((b - a) / 2.4));
      for (let k = 0; k <= n; k++) {
        const t = Math.min(b - 0.06, Math.max(a + 0.06, a + ((b - a) * k) / n));
        const inside = alongX ? (fixed > -60 ? -1 : 1) : (fixed > -60 ? -1 : 1); // the yard is west/south of the east/north runs
        const o = inside * 0.1;
        if (!alongX && (k === 0 && a === lo || k === n && b === hi)) continue; // corners: the x run's post stands there
        if (alongX) bbox('flat', t - 0.05, 0, fixed + o - 0.05, t + 0.05, SITE_FENCE_H + 0.08, fixed + o + 0.05, POST, 0.015);
        else bbox('flat', fixed + o - 0.05, 0, t - 0.05, fixed + o + 0.05, SITE_FENCE_H + 0.08, t + 0.05, POST, 0.015);
      }
    }
  }
  // gate: striped posts + a header beam with the site board (faces the road, +x)
  const signQ = (row: number, pts: V[], want: V) => {
    const v0 = 1 - (row + 1) / SIGN_TEXT.length, v1 = 1 - row / SIGN_TEXT.length;
    poly('sign', pts, [1.15, 1.15, 1.15], null, want, { uv: [[1, v0], [0, v0], [0, v1], [1, v1]] }); // (Babylon is left-handed: u runs this way round)
  };
  { const gx = c.gateX, [g0, g1] = c.gate;
    for (const z of [g0 + 0.18, g1 - 0.18]) { // inside the opening, against the panel ends
      for (let k = 0; k < 8; k++) bbox('flat', gx - 0.18, k * 0.5, z - 0.18, gx + 0.18, (k + 1) * 0.5 - (k < 7 ? 0.004 : 0), z + 0.18, k % 2 ? [0.25, 0.24, 0.24] : [1.3, 1.05, 0.25], 0.02, k === 0);
    }
    bbox('flat', gx - 0.2, 4.0, g0 - 0.36, gx + 0.2, 4.35, g1 + 0.36, [1.3, 1.05, 0.25], 0.03, false);
    // board under the beam, both faces
    const y0 = 3.15, y1 = 3.95, za = g0 + 0.6, zb = g1 - 0.6;
    bbox('flat', gx - 0.06, y0 - 0.05, za - 0.05, gx + 0.06, y1 + 0.05, zb + 0.05, [0.95, 0.95, 0.92], 0.015, false);
    signQ(0, [[gx + 0.075, y0, zb], [gx + 0.075, y0, za], [gx + 0.075, y1, za], [gx + 0.075, y1, zb]], [1, 0, 0]);
    signQ(0, [[gx - 0.075, y0, za], [gx - 0.075, y0, zb], [gx - 0.075, y1, zb], [gx - 0.075, y1, za]], [-1, 0, 0]);
  }
  // keep-out boards on the outside of the south and east runs
  { const zS = -75.5 - 0.06;
    for (const x of [-74, -54]) signQ(1, [[x + 1.5, 1.0, zS], [x - 1.5, 1.0, zS], [x - 1.5, 1.8, zS], [x + 1.5, 1.8, zS]], [0, 0, -1]);
    const xE = -30 + 0.06;
    for (const z of [-74.6, -60.6]) signQ(2, [[xE, 1.0, z + 0.8], [xE, 1.0, z - 0.8], [xE, 1.7, z - 0.8], [xE, 1.7, z + 0.8]], [1, 0, 0]); }
  // the blown-over panel lying in the south gap
  { const [x0, z0, x1, z1] = c.fallen; bbox('hoard', x0, 0.015, z0, x1, 0.07, z1, [0.92, 0.92, 0.9], 0.012); }

  // ---------------------------------------------------------------- the unfinished building
  { const cw = Bd.colW / 2;
    for (const [i, [x, z]] of Bd.cols.entries()) {
      bbox('concrete', x - cw, 0, z - cw, x + cw, Bd.floor1 - Bd.slabT, z + cw, CONC, 0.03);
      const top = Bd.floor1 + Bd.colUp[i];
      bbox('concrete', x - cw, Bd.floor1, z - cw, x + cw, top, z + cw, CONC, 0.03, false);
      // rebar sticking out of the top (bent, rusty)
      if (top < Bd.floor2 - Bd.slabT - 0.01 || x < -71) {
        const y0 = x < -71 ? Bd.floor2 : top;
        for (const [dx, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
          const hgt = 0.5 + rnd() * 0.6, lean = (rnd() - 0.5) * 0.25;
          beam('flat', [x + dx, y0 - 0.02, z + dz], [x + dx + lean, y0 + hgt, z + dz + lean * 0.6], 0.035, 0.035, RUST, [0, 0, 1]);
        }
      }
    }
    // first-floor slab (four pieces around the stair hole) + the half second floor
    const [hx0, hz0, hx1, hz1] = Bd.hole, y0 = Bd.floor1 - Bd.slabT, y1 = Bd.floor1;
    for (const [a, b, cc, d] of [[Bd.x0, Bd.z0, Bd.x1, hz0], [Bd.x0, hz1, Bd.x1, Bd.z1], [Bd.x0, hz0, hx0, hz1], [hx1, hz0, Bd.x1, hz1]] as [number, number, number, number][])
      bbox('concrete', a, y0, b, cc, y1, d, [1.06, 1.04, 1.0], 0.02, false);
    { const [a, b, cc, d] = Bd.upper; bbox('concrete', a, Bd.floor2 - Bd.slabT, b, cc, Bd.floor2, d, [1.06, 1.04, 1.0], 0.02, false); }
    // steel props holding up the edge of the second floor (on the first floor)
    for (const z of [-71.6, -66.0]) {
      beam('flat', [-71.25, Bd.floor1 + 0.01, z], [-71.25, Bd.floor2 - Bd.slabT - 0.01, z], 0.07, 0.07, [1.25, 0.5, 0.25], [1, 0, 0]);
      bbox('flat', -71.45, Bd.floor1, z - 0.2, -71.05, Bd.floor1 + 0.04, z + 0.2, DARK, 0.01, false);
    }
    // stairs: plain concrete steps
    for (const s of Bd.steps) bbox('concrete', s.x0, 0, s.z0, s.x1, s.top, s.z1, [0.98, 0.97, 0.94], 0.015);
    // brick infill
    for (const [x0, z0, x1, z1, wy0, wy1] of Bd.walls) bbox('brick', x0, wy0, z0, x1, wy1, z1, [1, 1, 1], 0.02, wy0 < 0.02);
    // red-white barrier tape round the stair hole on the first floor
    { const yT = Bd.floor1 + 0.9; for (const [ax, az, bx, bz] of [[hx0, hz1, hx1, hz1], [hx0, hz0, hx0, hz1]] as [number, number, number, number][]) {
      for (const [px, pz] of (ax === bx ? [[ax, az]] : [[ax, az], [bx, bz]])) beam('flat', [px, Bd.floor1, pz], [px, yT + 0.05, pz], 0.05, 0.05, [1.2, 1.2, 1.15], [1, 0, 0]);
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 0.5));
      for (let k = 0; k < n; k++) { const t0 = k / n, t1 = (k + 1) / n;
        beam('flat', [ax + (bx - ax) * t0, yT, az + (bz - az) * t0], [ax + (bx - ax) * t1, yT, az + (bz - az) * t1], 0.012, 0.07, k % 2 ? [1.25, 1.25, 1.2] : [1.35, 0.3, 0.22], ax === bx ? [1, 0, 0] : [0, 0, 1]); }
    } }
  }

  // ---------------------------------------------------------------- the toppled tower crane
  { const cr = c.crane;
    bbox('concrete', cr.pad[0], 0, cr.pad[1], cr.pad[2], cr.padH, cr.pad[3], [0.95, 0.94, 0.9], 0.05);
    // stump: 4 chords, broken at uneven heights, cross bracing
    const [sx0, sz0, sx1, sz1] = cr.stump, tops = [cr.stumpTop, cr.stumpTop - 0.9, cr.stumpTop - 0.3, cr.stumpTop - 1.4], cw = 0.14;
    const corners: [number, number][] = [[sx0 + cw, sz0 + cw], [sx1 - cw, sz0 + cw], [sx1 - cw, sz1 - cw], [sx0 + cw, sz1 - cw]];
    corners.forEach(([x, z], i) => lat([x, cr.padH, z], [x + (i === 0 ? -0.25 : 0), tops[i], z + (i === 0 ? -0.18 : 0)], cw * 2, YEL));
    const scx = (sx0 + sx1) / 2, scz = (sz0 + sz1) / 2;
    for (let y = cr.padH + 0.2, lv = 0; y < cr.stumpTop - 1.6; y += 1.0, lv++)
      for (let i = 0; i < 4; i++) {
        const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4], mx = (ax + bx) / 2 - scx, mz = (az + bz) / 2 - scz, l = Math.hypot(mx, mz), o = 0.03 + 0.02 * ((i + lv) % 2);
        const ox = (mx / l) * o, oz = (mz / l) * o;
        lat([ax + ox, y + i * 0.02, az + oz], [bx + ox, y + 0.9, bz + oz], 0.09, YEL_D); lat([ax, y + 0.05 * i, az], [bx, y + 0.05 * i, bz], 0.09, YEL_D);
      }
    // mast lying along x: 4 chords + ring frames + zigzag lacing on every face. Layered so no two members share a
    // plane: chords (faces ±0.10 off the face planes), ring members end inside the chords (±0.05), the two diagonal
    // sets sit inside (0 / −0.06 and −0.045 / −0.105).
    const m = cr.mast, h = m.w, zc = m.z, half = m.w / 2 - 0.12, yb = 0.12, yt = h - 0.12;
    const ch: [number, number][] = [[yb, zc - half], [yb, zc + half], [yt, zc + half], [yt, zc - half]];
    for (const [y, z] of ch) lat([m.x0, y, z], [m.x1, y, z], 0.2, YEL, false);
    const panels = Math.round((m.x1 - m.x0) / 1.8), yc = h / 2;
    const inward = (ya: number, za: number, yb2: number, zb2: number, o: number) => { const my = (ya + yb2) / 2 - yc, mz = (za + zb2) / 2 - zc, l = Math.hypot(my, mz) || 1; return [(my / l) * o, (mz / l) * o]; };
    for (let k = 0; k <= panels; k++) {
      const x = m.x0 + ((m.x1 - m.x0) * k) / panels;
      for (let i = 0; i < 4; i++) {
        const [ya, za] = ch[i], [yb2, zb2] = ch[(i + 1) % 4], L = Math.hypot(yb2 - ya, zb2 - za), uy = (yb2 - ya) / L, uz = (zb2 - za) / L;
        lat([x, ya + uy * 0.1, za + uz * 0.1], [x, yb2 - uy * 0.1, zb2 - uz * 0.1], 0.1, YEL_D, false);
      }
      if (k < panels) {
        const xn = m.x0 + ((m.x1 - m.x0) * (k + 1)) / panels, oo = k % 2 ? 0.03 : 0.075;
        for (let i = 0; i < 4; i++) {
          const [ya, za] = ch[i], [yb2, zb2] = ch[(i + 1) % 4], [oy, oz] = inward(ya, za, yb2, zb2, -oo);
          if (k % 2) lat([x, ya + oy, za + oz], [xn, yb2 + oy, zb2 + oz], 0.06, YEL_D, false); else lat([x, yb2 + oy, zb2 + oz], [xn, ya + oy, za + oz], 0.06, YEL_D, false);
        }
      }
    }
    // slewing unit + operator cab: a tilted yellow block with a dark window, crushed against the ground
    const [cx0, cz0, cx1, cz1] = cr.cab, ccx = (cx0 + cx1) / 2, ccz = (cz0 + cz1) / 2, tilt = 0.22;
    const M: M3 = { o: [ccx, 0, ccz], x: [Math.cos(tilt), Math.sin(tilt), 0], y: [-Math.sin(tilt), Math.cos(tilt), 0], z: [0, 0, 1] };
    const hx = (cx1 - cx0) / 2 - 0.12, hz = (cz1 - cz0) / 2 - 0.08;
    obox('flat', M, -hx, 0.3, -hz, hx, cr.cabH - 0.25, hz, YEL);
    obox('flat', M, -hx - 0.02, 1.2, -hz + 0.25, -hx + 0.01, cr.cabH - 0.55, hz - 0.25, GLASS);
    obox('flat', M, -hx + 0.25, 1.2, hz - 0.01, hx - 0.4, cr.cabH - 0.55, hz + 0.02, GLASS);
    obox('flat', M, -hx + 0.1, cr.cabH - 0.25, -hz + 0.1, hx - 0.1, cr.cabH - 0.1, hz - 0.1, YEL_D);
    // hook block + a loop of cable on the ground
    bbox('flat', -71.0, 0, -54.2, -70.3, 0.75, -53.6, [1.3, 0.45, 0.2], 0.05);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, b = ((k + 1) / 12) * Math.PI * 2, y = 0.045 + (k % 2) * 0.012; beam('flat', [-69.4 + Math.cos(a) * 0.9, y, -54.6 + Math.sin(a) * 0.6], [-69.4 + Math.cos(b) * 0.9, y, -54.6 + Math.sin(b) * 0.6], 0.05, 0.05, DARK, [0, 1, 0]); }
    // jib: lying "on its side" as a ramp from the cab onto the first floor: two top chords + a grating deck you walk
    // on, an apex chord below, lacing from the apex to both chords
    const j = cr.jib, len = j.z0 - j.z1, deck = (z: number) => j.y0 + ((j.y1 - j.y0) * (j.z0 - z)) / len + 0.18;
    const n = Math.round(len / 1.15), xl = j.x - j.w / 2 + 0.08, xr = j.x + j.w / 2 - 0.08;
    const zEnd = j.z1 - 0.9; // the broken end lies a little way onto the slab
    const dk = (z: number) => (z < j.z1 ? j.y1 + 0.18 : deck(z));
    for (const x of [xl, xr]) { lat([x, dk(j.z0) - 0.08, j.z0], [x, dk(j.z1) - 0.08, j.z1], 0.16, YEL, false); lat([x, dk(j.z1) - 0.08, j.z1], [x + (x < j.x ? -0.12 : 0.08), dk(zEnd) - 0.08, zEnd], 0.13, YEL, false); }
    const apex = (z: number) => Math.max(0.1, dk(z) - 0.85);
    lat([j.x, apex(j.z0), j.z0], [j.x, apex(j.z1 + 0.6), j.z1 + 0.6], 0.14, YEL_D);
    for (let k = 0; k <= n; k++) {
      const z = j.z0 - (len * k) / n;
      lat([xl, dk(z) - 0.1, z], [xr, dk(z) - 0.1, z], 0.08, YEL_D, false);
      if (k < n && apex(z) < dk(z) - 0.3) { const zn = j.z0 - (len * (k + 1)) / n, e = k % 2 ? 0.03 : 0; lat([j.x - e, apex(z), z], [xl - e, dk(zn) - 0.1, zn], 0.07, YEL_D); lat([j.x + e, apex(z), z], [xr + e, dk(zn) - 0.1, zn], 0.07, YEL_D); }
    }
    // grating deck: dark panels between the chords, one per bay
    for (let k = 0; k < n; k++) {
      const za = j.z0 - (len * k) / n, zb = j.z0 - (len * (k + 1)) / n;
      poly('flat', [[xl + 0.06, dk(za) - 0.02, za], [xr - 0.06, dk(za) - 0.02, za], [xr - 0.06, dk(zb) - 0.02, zb], [xl + 0.06, dk(zb) - 0.02, zb]], [0.46, 0.46, 0.5], null, [0, 1, 0]);
    }
  }

  // ---------------------------------------------------------------- sand: mound + piles (heightfields)
  const sandMesh = (s: Sand, tone: V) => {
    const st = 0.5, nx = Math.ceil((s.x1 - s.x0) / st), nz = Math.ceil((s.z1 - s.z0) / st);
    const H = (x: number, z: number) => { const h = sandH(s, x, z); return h > 0 ? h + 0.035 : 0.02; };
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const x0 = s.x0 + i * st, x1 = Math.min(s.x1, x0 + st), z0 = s.z0 + k * st, z1 = Math.min(s.z1, z0 + st);
      const p00: V = [x0, H(x0, z0), z0], p10: V = [x1, H(x1, z0), z0], p11: V = [x1, H(x1, z1), z1], p01: V = [x0, H(x0, z1), z1];
      if (Math.max(p00[1], p10[1], p11[1], p01[1]) < 0.05) continue;
      const t = (0.96 + rnd() * 0.06), col: V = [tone[0] * t, tone[1] * t, tone[2] * t];
      // flat-ish cell (on one slope plane): one quad; across a hip / the rounded top: two triangles
      const nrm = norm(cross(sub(p10, p00), sub(p11, p00))), planar = Math.abs(dot(nrm, sub(p01, p00))) < 0.015;
      if (planar) poly('sand', [p00, p10, p11, p01], col, null, [0, 1, 0]);
      else { poly('sand', [p00, p10, p11], col, null, [0, 1, 0]); poly('sand', [p00, p11, p01], col, null, [0, 1, 0]); }
    }
  };
  for (const [i, s] of c.sand.entries()) sandMesh(s, i === 0 ? [1.02, 1.0, 0.98] : [0.98, 0.96, 0.94]);

  // ---------------------------------------------------------------- tipper lorries
  const tipper = (t: Tipper) => {
    const cy = Math.cos(t.yaw), sy = Math.sin(t.yaw);
    // yaw frame: local +z = nose (district convention: toWorld)
    let M: M3 = { o: [t.x, 0, t.z], x: [cy, 0, -sy], y: [0, 1, 0], z: [sy, 0, cy] };
    if (t.side) { // rolled onto its right side: local up → world sideways, lifted so the left side rests on the ground
      const X = M.x, Y = M.y;
      M = { o: add(add(M.o, mul(X, 1.5)), [0, 1.25, 0]), x: Y, y: mul(X, -1), z: M.z };
    }
    const COL = t.color, CAB = t.color, BED: V = [t.color[0] * 0.85, t.color[1] * 0.85, t.color[2] * 0.85];
    obox('flat', M, -0.55, 0.55, -4.24, 0.55, 0.9, 3.3, DARK); // chassis (ends short of the hinge plane)
    for (const z of [2.75, -1.5, -2.85]) for (const s of [-1, 1]) cylX('flat', M, s * 1.0, 0.52, z, 0.52, 0.18, 10, TYRE, [0.85, 0.85, 0.88]);
    // cab
    obox('flat', M, -1.2, 0.9, 2.1, 1.2, 2.95, 4.25, CAB);
    obox('flat', M, -1.1, 2.95, 2.2, 1.1, 3.08, 4.05, [CAB[0] * 0.8, CAB[1] * 0.8, CAB[2] * 0.8]);
    obox('flat', M, -1.02, 1.95, 4.25, 1.02, 2.8, 4.29, GLASS); // windscreen
    for (const s of [-1, 1]) obox('flat', M, s > 0 ? 1.2 : -1.24, 1.95, 3.05, s > 0 ? 1.24 : -1.2, 2.75, 4.0, GLASS);
    obox('flat', M, -1.25, 0.55, 4.25, 1.25, 0.95, 4.45, [0.3, 0.3, 0.32]); // bumper
    obox('flat', M, -0.8, 1.05, 4.25, 0.8, 1.75, 4.3, [0.24, 0.24, 0.26]); // grille
    for (const s of [-1, 1]) obox('flat', M, s * 0.98 - 0.16, 1.15, 4.25, s * 0.98 + 0.16, 1.4, 4.32, [1.5, 1.45, 1.2]);
    for (const s of [-1, 1]) obox('flat', M, s * 1.12 - 0.15, 0.95, 2.35, s * 1.12 + 0.15, 1.1, 3.3, [0.32, 0.32, 0.34]); // steps / mudguard
    // tipper body: hinged at the back (z = −4.3, y = 1.2), raised by `bed` radians
    const a = t.bed, ca = Math.cos(a), sa = Math.sin(a), hinge = at(M, [0, 1.2, -4.3]);
    const Mb: M3 = { o: hinge, x: M.x, y: add(mul(M.y, ca), mul(M.z, -sa)), z: add(mul(M.y, sa), mul(M.z, ca)) };
    const L = 6.1;
    obox('flat', Mb, -1.2, 0, 0.02, 1.2, 0.14, L - 0.1, BED); // floor (inside the sides, ends in the front wall)
    for (const s of [-1, 1]) obox('flat', Mb, s > 0 ? 1.08 : -1.22, 0.14, 0, s > 0 ? 1.22 : -1.08, 1.45, L - 0.006, COL); // sides (their front ends hide in the front wall)
    obox('flat', Mb, -1.21, 0.05, L - 0.14, 1.21, 1.75, L, COL); // front wall (taller, inside the sides)
    obox('flat', Mb, -1.19, 1.75, L - 0.6, 1.19, 1.85, L - 0.01, BED); // cab guard
    for (const s of [-1, 1]) for (const z of [1.2, 2.6, 4.0]) obox('flat', Mb, s > 0 ? 1.22 : -1.27, 0.2, z, s > 0 ? 1.27 : -1.22, 1.4, z + 0.16, BED); // ribs
    // tailgate swung open from its top hinge
    const tg = t.side ? 0.4 : 0.9, Mt: M3 = { o: at(Mb, [0, 1.45, 0]), x: Mb.x, y: add(mul(Mb.y, Math.cos(tg)), mul(Mb.z, Math.sin(tg))), z: add(mul(Mb.y, -Math.sin(tg)), mul(Mb.z, Math.cos(tg))) };
    obox('flat', Mt, -1.2, -1.35, -0.12, 1.2, 0, 0, COL);
    // what's left of the load
    obox('sand', Mb, -1.06, 0.14, L * 0.55, 1.06, t.side ? 0.5 : 0.7, L - 0.16, [1, 0.98, 0.95]);
    if (!t.side) { // hydraulic ram from the chassis to the front of the body
      const A = at(M, [0, 0.95, 1.5]), Bp = at(Mb, [0, 0, L - 0.9]);
      const dA = norm(sub(Bp, A)); beam('flat', A, Bp, 0.22, 0.22, [0.3, 0.3, 0.33], M.x); beam('flat', add(A, mul(dA, 0.06)), add(A, mul(dA, Math.hypot(...sub(Bp, A)) * 0.55)), 0.32, 0.32, [0.36, 0.36, 0.4], M.x);
    }
  };
  for (const t of c.trucks) tipper(t);

  // ---------------------------------------------------------------- site cabin, toilet, materials, tools
  { const [x0, z0, x1, z1] = c.cabin, h = c.cabinH, CREAM: V = [1.15, 1.1, 1.0], BLUE: V = [0.4, 0.62, 1.1];
    bbox('flat', x0 + 0.1, 0.2, z0 + 0.06, x1 - 0.1, h - 0.15, z1 - 0.06, CREAM, 0.06);
    bbox('roof', x0, h - 0.15, z0, x1, h, z1, [1, 1, 1], 0.03, false);
    bbox('flat', x0, 0, z0, x1, 0.22, z1, BLUE, 0.03);
    // door + windows on the north side (toward the mast and the gate road)
    bbox('flat', x0 + 0.7, 0.22, z1 - 0.08, x0 + 1.6, 2.15, z1 - 0.02, BLUE, 0.02, false);
    for (const wx of [x0 + 2.6, x0 + 4.4]) bbox('flat', wx - 0.6, 1.1, z1 - 0.08, wx + 0.6, 2.0, z1 - 0.02, GLASS, 0.02, false);
    bbox('flat', x0 + 2.3, 1.0, z0 + 0.02, x0 + 3.6, 1.9, z0 + 0.08, GLASS, 0.02, false);
    bbox('concrete', x0 + 0.65, 0, z1, x0 + 1.65, 0.22, z1 + 0.5, CONC, 0.02); }
  { const [x0, z0, x1, z1] = c.toilet, BL: V = [0.35, 0.6, 1.2];
    bbox('flat', x0, 0, z0, x1, 2.15, z1, BL, 0.06); bbox('flat', x0 - 0.04, 2.15, z0 - 0.04, x1 + 0.04, 2.3, z1 + 0.04, WHITE, 0.04, false);
    bbox('flat', x1 - 0.02, 0.1, z0 + 0.12, x1 + 0.02, 1.95, z1 - 0.12, [0.28, 0.5, 1.05], 0.02, false);
    bbox('flat', x1 + 0.02, 1.0, z0 + 0.18, x1 + 0.06, 1.12, z0 + 0.4, [1.3, 0.4, 0.3], 0.01, false); }
  // brick packs on pallets (brick texture, wrapped)
  for (const b of c.bricks) {
    if (b.y < 0.01) pallet({ x: b.x, z: b.z, n: 1 }); else bbox('wood', b.x - 0.5, b.y, b.z - 0.5, b.x + 0.5, b.y + 0.15, b.z + 0.5, [0.95, 0.9, 0.82], 0.02, false);
    for (let k = 0; k < b.n; k++) bbox('brick', b.x - 0.46, b.y + 0.15 + k * 0.6, b.z - 0.46, b.x + 0.46, b.y + 0.15 + (k + 1) * 0.6 - 0.01, b.z + 0.46, [1, 1, 1], 0.03, false);
  }
  // cement bags
  for (const b of c.bags) {
    pallet({ x: b.x, z: b.z, n: 1 });
    for (let k = 0; k < 4; k++) for (let i = 0; i < 2; i++) {
      const y = 0.15 + k * 0.2, rot = k % 2, w = rot ? 0.5 : 1.0, l = rot ? 1.0 : 0.5, ox = rot ? (i - 0.5) * 0.55 : 0, oz = rot ? 0 : (i - 0.5) * 0.52;
      bbox('flat', b.x + ox - w / 2 + 0.03, y, b.z + oz - l / 2 + 0.03, b.x + ox + w / 2 - 0.03, y + 0.19, b.z + oz + l / 2 - 0.03, [1.15, 1.1, 0.98], 0.07, false);
    }
  }
  // rebar bundle on timber sleepers
  { const r = c.rebar;
    for (const dx of [-r.l / 2 + 0.6, 0, r.l / 2 - 0.6]) bbox('wood', r.x + dx - 0.12, 0, r.z - 0.45, r.x + dx + 0.12, 0.16, r.z + 0.45, [0.95, 0.88, 0.8], 0.02);
    for (let k = 0; k < 14; k++) { const z = r.z - 0.34 + (k % 7) * 0.11, y = 0.2 + Math.floor(k / 7) * 0.08, d = (rnd() - 0.5) * 0.4;
      bbox('flat', r.x - r.l / 2 + d, y, z - 0.025, r.x + r.l / 2 + d, y + 0.05, z + 0.025, RUST, 0.004, false); } }
  // cable drum (standing on a flange)
  { const d = c.drum, RIM: V = [0.98, 0.72, 0.46]; band('flat', d.x, d.z, 0, 0.85, 0.08, 0.85, 14, RIM); band('flat', d.x, d.z, 0.77, 0.85, 0.85, 0.85, 14, RIM);
    poly('wood', Array.from({ length: 14 }, (_, k) => [d.x + Math.cos((k / 14) * Math.PI * 2) * 0.85, 0.85, d.z + Math.sin((k / 14) * Math.PI * 2) * 0.85] as V), [1, 0.95, 0.88], null, [0, 1, 0]);
    poly('wood', Array.from({ length: 14 }, (_, k) => [d.x + Math.cos((k / 14) * Math.PI * 2) * 0.85, 0.77, d.z + Math.sin((k / 14) * Math.PI * 2) * 0.85] as V), [0.8, 0.75, 0.7], null, [0, -1, 0]);
    poly('wood', Array.from({ length: 14 }, (_, k) => [d.x + Math.cos((k / 14) * Math.PI * 2) * 0.85, 0.08, d.z + Math.sin((k / 14) * Math.PI * 2) * 0.85] as V), [1, 0.95, 0.88], null, [0, 1, 0]);
    band('flat', d.x, d.z, 0.08, 0.62, 0.77, 0.62, 14, [0.22, 0.22, 0.25]); }
  // cement mixer: orange drum tilted on a little frame
  { const mx = c.mixer, O: V = [1.35, 0.55, 0.2];
    bbox('flat', mx.x - 0.5, 0, mx.z - 0.7, mx.x + 0.5, 0.55, mx.z + 0.7, [0.35, 0.36, 0.4], 0.03);
    cylX('flat', { o: [mx.x, 0, mx.z], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, 0.62, 0.32, -0.55, 0.32, 0.06, 10, TYRE, [0.8, 0.8, 0.84]);
    const t = 0.55, Mm: M3 = { o: [mx.x, 0.95, mx.z], x: [1, 0, 0], y: [0, Math.cos(t), -Math.sin(t)], z: [0, Math.sin(t), Math.cos(t)] };
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2, P = (r: number, y: number, an: number) => at(Mm, [Math.cos(an) * r, y, Math.sin(an) * r]);
      poly('flat', [P(0.42, -0.35, a), P(0.42, -0.35, b), P(0.5, 0.15, b), P(0.5, 0.15, a)], O, at(Mm, [0, 0, 0]));
      poly('flat', [P(0.5, 0.15, a), P(0.5, 0.15, b), P(0.3, 0.55, b), P(0.3, 0.55, a)], [O[0] * 0.9, O[1] * 0.9, O[2] * 0.9], at(Mm, [0, 0, 0])); }
    poly('flat', Array.from({ length: 10 }, (_, k) => at(Mm, [Math.cos((k / 10) * Math.PI * 2) * 0.3, 0.55, Math.sin((k / 10) * Math.PI * 2) * 0.3])), [0.25, 0.22, 0.2], at(Mm, [0, 0, 0]));
    poly('flat', Array.from({ length: 10 }, (_, k) => at(Mm, [Math.cos((k / 10) * Math.PI * 2) * 0.42, -0.35, Math.sin((k / 10) * Math.PI * 2) * 0.42])), O, at(Mm, [0, 0, 0])); }
  // wheelbarrow
  { const w = c.barrow, cyw = Math.cos(w.yaw), syw = Math.sin(w.yaw), Mw: M3 = { o: [w.x, 0, w.z], x: [cyw, 0, -syw], y: [0, 1, 0], z: [syw, 0, cyw] };
    cylX('flat', Mw, 0, 0.2, 0.7, 0.2, 0.05, 8, TYRE, [0.8, 0.8, 0.84]);
    obox('flat', Mw, -0.32, 0.35, -0.3, 0.32, 0.65, 0.55, [0.3, 0.62, 1.15]);
    for (const s of [-1, 1]) { const e = s > 0 ? 0.012 : 0; obox('flat', Mw, s * 0.25 - 0.025, 0.3 + e, -0.95, s * 0.25 + 0.025, 0.36 + e, 0.7, [0.4, 0.4, 0.44]); obox('flat', Mw, s * 0.25 - 0.018, 0, -0.5 - e, s * 0.25 + 0.018, 0.32 + e, -0.45 - e, [0.4, 0.4, 0.44]); } }
  // traffic cones
  for (const [x, z] of c.cones) {
    bbox('flat', x - 0.22, 0, z - 0.22, x + 0.22, 0.05, z + 0.22, [1.3, 0.45, 0.2], 0.015);
    band('flat', x, z, 0.05, 0.16, 0.28, 0.12, 10, [1.35, 0.48, 0.22]); band('flat', x, z, 0.28, 0.12, 0.4, 0.09, 10, [1.3, 1.3, 1.25]); band('flat', x, z, 0.4, 0.09, 0.68, 0.025, 10, [1.35, 0.48, 0.22]);
  }
  for (const [i, [x, z]] of c.barrels.entries()) barrel({ x, z }, i * 3 + 2, q); // blue (never red/yellow — those break)
  // a few dropped hard hats
  for (const [x, z, y] of [[-73.0, -66.5, 0], [-58.5, -60.2, 0], [-68.0, -71.0, c.building.floor1]] as [number, number, number][]) {
    for (let k = 0; k < 4; k++) { const r0 = 0.16 * Math.cos((k / 4) * Math.PI / 2), r1 = 0.16 * Math.cos(((k + 1) / 4) * Math.PI / 2);
      band('flat', x, z, y + 0.02 + 0.16 * Math.sin((k / 4) * Math.PI / 2), r0, y + 0.02 + 0.16 * Math.sin(((k + 1) / 4) * Math.PI / 2), Math.max(0.01, r1), 10, [1.4, 1.12, 0.22]); }
    band('flat', x, z, y + 0.01, 0.2, y + 0.03, 0.2, 10, [1.3, 1.05, 0.2]);
  }
  return { bufs: K.bufs, faces: K.faces };
}

function signTexture(scene: any) {
  const BB = BABYLON, W = 1024, RH = 160, t = new BB.DynamicTexture('site_sign', { width: W, height: RH * SIGN_TEXT.length }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  SIGN_TEXT.forEach((txt, i) => {
    const y = i * RH, warn = i > 0;
    g.fillStyle = warn ? '#ffd23f' : '#fff3dc'; g.fillRect(0, y, W, RH);
    g.strokeStyle = warn ? '#2a2420' : '#2f8a52'; g.lineWidth = 12; g.beginPath(); g.roundRect(16, y + 16, W - 32, RH - 32, 20); g.stroke();
    g.font = `bold ${Math.round(RH * (txt.length > 14 ? 0.42 : 0.56))}px "Lilita One", "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = '#3a2618'; g.strokeText(txt, W / 2, y + RH / 2 + 4);
    g.fillStyle = warn ? '#e2402c' : '#2f8a52'; g.fillText(txt, W / 2, y + RH / 2 + 4);
  });
  t.update(true); t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
  return t;
}

export class ConstructionView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, map: MapData, q: Quality) {
    if (!map.construction) return;
    const g = buildConstructionGeo(map.construction, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, () => signTexture(scene), 'site_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
