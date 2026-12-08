// The Abandoned Freezer (v1.175.0) in the cartoon look: built once with the toon kit (bevelled shapes, light baked into
// vertex colours, unlit materials, one mesh per material). An industrial meat freezer: insulated blue-grey wall panels
// over steel kick plates, ice piled along the foot of every wall, icicles under the ceiling, pipes and machines, two rows
// of hanging frozen carcasses (simplified cartoon shapes under thick frost) on steel rails, frosted crates and shelves,
// big wall refrigeration units with round fans (still — the place is dead), cold blue / cyan lamps with dark gaps
// between them, a few flickering. Live extras (FreezerFx): flicker pools + halos and low drifting mist.
// The same frozen door is also drawn on the main map inside the Mega Mart shop (FreezerDoorView).
// Layout + collision: sim/freezer (the same spec).
import type { Quality } from '../gfx/envTextures';
import { type Freezer, freezerGrid } from '../../sim/freezer';
import { type V, norm, sub, cross, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import { FREEZER_DOOR } from '../../sim/mapData';

declare const BABYLON: any;

const LAMP_COL = { blue: [0.46, 0.72, 1.3] as V, cyan: [0.5, 1.08, 1.25] as V, warm: [1.25, 0.86, 0.5] as V };
const FROST: V = [0.9, 0.97, 1.08], ICE: V = [0.78, 0.92, 1.08], STEEL: V = [0.56, 0.64, 0.74], STEEL_D: V = [0.36, 0.42, 0.52];
const CRATE_COLD: V[] = [[0.98, 0.84, 0.66], [0.9, 0.78, 0.62], [1.0, 0.88, 0.72]];

type Kit = ReturnType<typeof makeKit>;

/** "FREEZER" sign texture (blue enamel plate, white letters, a snowflake). */
export function freezerSignTexture(scene: any) {
  const BB = BABYLON, t = new BB.DynamicTexture('fz_sign', { width: 512, height: 128 }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  g.fillStyle = '#1f5fa8'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#e8f4ff'; g.lineWidth = 8; g.strokeRect(10, 10, 492, 108);
  g.fillStyle = '#ffffff'; g.font = 'bold 78px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('FREEZER', 282, 68);
  g.strokeStyle = '#bfe6ff'; g.lineWidth = 7; g.lineCap = 'round';
  for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, c = Math.cos(a) * 30, s = Math.sin(a) * 30; g.beginPath(); g.moveTo(62 - c, 64 - s); g.lineTo(62 + c, 64 + s); g.stroke(); }
  // a little frost along the top edge
  g.fillStyle = 'rgba(235,248,255,.9)';
  for (let x = 0; x < 512; x += 18) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 9, 6 + ((x * 7) % 9)); g.lineTo(x + 18, 0); g.fill(); }
  t.update(true); return t;
}

/** A downward icicle: a 4-sided cone from (x, y, z) hanging `len`. */
function icicle(K: Kit, x: number, y: number, z: number, r: number, len: number, col: V = ICE) {
  const tip: V = [x, y - len, z], ring: V[] = [[x - r, y, z], [x, y, z - r], [x + r, y, z], [x, y, z + r]];
  for (let k = 0; k < 4; k++) K.poly('flat', [ring[k], ring[(k + 1) % 4], tip], col, [x, y - len * 0.4, z]);
}
/** A row of icicles along a line (a→b) at height y, pushed `o` off a wall along n. */
function icicleRow(K: Kit, a: [number, number], b: [number, number], y: number, n: [number, number], o: number, every = 0.32, max = 0.45) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
  for (let t = 0.1 + K.rnd() * every; t < L - 0.1; t += every * (0.6 + K.rnd() * 0.9)) {
    const len = 0.08 + K.rnd() ** 2 * max, r = 0.025 + len * 0.08;
    icicle(K, a[0] + dx * t + n[0] * (o + r), y, a[1] + dz * t + n[1] * (o + r), r, len);
  }
}
/** Frost cap on top of a box (slightly bigger, lumpy) + a few icicles under two of its edges. */
function frostCap(K: Kit, x0: number, z0: number, x1: number, z1: number, y: number, ici = true) {
  K.bbox('flat', x0 - 0.025, y - 0.012, z0 - 0.025, x1 + 0.025, y + 0.05 + K.rnd() * 0.03, z1 + 0.025, FROST, 0.025, false);
  if (!ici) return;
  icicleRow(K, [x0, z0 - 0.03], [x1, z0 - 0.03], y - 0.01, [0, -1], 0.0, 0.22, 0.18);
  icicleRow(K, [x1 + 0.03, z0], [x1 + 0.03, z1], y - 0.01, [1, 0], 0.0, 0.26, 0.15);
}

/** The heavy insulated FREEZER door on a wall face: base point (x, z) on the face, outward normal n (axis-aligned),
 *  width w, height h. Everything stays within 0.2 m of the wall (decorative, no collision). */
export function freezerDoor(K: Kit, x: number, z: number, n: [number, number], w: number, h: number) {
  const T: [number, number] = [-n[1], n[0]]; // along the wall
  // world box from (t0..t1 along the wall, y0..y1, o0..o1 out from the wall)
  const box = (t0: number, t1: number, y0: number, y1: number, o0: number, o1: number, col: V, bev = 0.03, m: 'flat' | 'sign' = 'flat') => {
    const xa = x + T[0] * t0 + n[0] * o0, xb = x + T[0] * t1 + n[0] * o1, za = z + T[1] * t0 + n[1] * o0, zb = z + T[1] * t1 + n[1] * o1;
    K.bbox(m, Math.min(xa, xb), y0, Math.min(za, zb), Math.max(xa, xb), y1, Math.max(za, zb), col, bev, false);
  };
  const P = (t: number, y: number, o: number): V => [x + T[0] * t + n[0] * o, y, z + T[1] * t + n[1] * o];
  const hw = w / 2, FR = 0.17, DOOR: V = [0.74, 0.8, 0.88], FRAME: V = [0.46, 0.53, 0.63];
  // frost spreading on the wall round the whole door (a pale, ragged halo just off the wall)
  { const c = P(0, h * 0.55, 0.004), ring: V[] = [];
    for (let q = 0; q < 22; q++) { const a = (q / 22) * Math.PI * 2, rx = (hw + FR + 0.35) * (0.92 + 0.14 * Math.sin(a * 5 + 1)), ry = (h * 0.55 + FR + 0.3) * (0.9 + 0.12 * Math.sin(a * 7));
      ring.push([c[0] + T[0] * Math.cos(a) * rx, Math.max(0.01, c[1] + Math.sin(a) * ry), c[2] + T[1] * Math.cos(a) * rx]); }
    K.fan('flat', c, ring, [n[0], 0, n[1]], [0.82, 0.9, 1.0], [T[0], 0, T[1]], [0, 1, 0]); }
  // frame: posts + header, thick and rounded, a dark rubber seal inside it
  box(-hw - FR, -hw, 0, h + FR, 0.001, 0.12, FRAME, 0.045); box(hw, hw + FR, 0, h + FR, 0.004, 0.12, FRAME, 0.045);
  box(-hw, hw, h, h + FR, 0.007, 0.124, FRAME, 0.045); // (back faces staggered: never one plane)
  box(-hw, hw, 0.02, h, 0.01, 0.035, [0.12, 0.14, 0.17], 0.01);
  // the door slab: insulated, bevelled, three raised ribs, a kick plate with hazard stripes
  box(-hw + 0.04, hw - 0.04, 0.03, h - 0.03, 0.03, 0.15, DOOR, 0.06);
  for (const y of [0.62, 1.32, 2.0]) box(-hw + 0.16, hw - 0.16, y - 0.05, y + 0.05, 0.15, 0.17, [0.84, 0.9, 0.97], 0.025);
  box(-hw + 0.08, hw - 0.08, 0.06, 0.3, 0.15, 0.162, [0.16, 0.16, 0.18], 0.01);
  const NS = Math.max(2, Math.floor((w - 0.28) / 0.26)); for (let k = 0; k < NS; k++) { const t0 = -hw + 0.14 + k * ((w - 0.28) / NS); K.poly('flat', [P(t0, 0.08, 0.166), P(t0 + 0.13, 0.08, 0.166), P(t0 + 0.2, 0.28, 0.166), P(t0 + 0.07, 0.28, 0.166)], [1.15, 0.86, 0.18], null, [n[0], 0, n[1]]); }
  // frosted porthole window
  { const c = P(0, 1.85, 0.172), ring: V[] = [];
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ring.push([c[0] + T[0] * Math.cos(a) * 0.17, c[1] + Math.sin(a) * 0.17, c[2] + T[1] * Math.cos(a) * 0.17]); }
    K.fan('flat', c, ring, [n[0], 0, n[1]], [0.72, 0.86, 1.0], [T[0], 0, T[1]], [0, 1, 0]); }
  // hinges (left) + a big lever handle (right)
  for (const y of [0.4, 1.25, 2.1]) { box(-hw - 0.05, -hw + 0.22, y - 0.12, y + 0.12, 0.12, 0.22, STEEL_D, 0.035); box(-hw - 0.09, -hw - 0.01, y - 0.15, y + 0.15, 0.13, 0.21, [0.3, 0.34, 0.4], 0.03); }
  box(hw - 0.34, hw - 0.18, 1.08, 1.32, 0.154, 0.2, STEEL_D, 0.03); // handle base
  K.beam('flat', P(hw - 0.26, 1.2, 0.205), P(hw - 0.26, 0.82, 0.205), 0.05, 0.05, [0.82, 0.86, 0.9], [T[0], 0, T[1]]); // lever
  box(hw - 0.3, hw - 0.22, 0.74, 0.84, 0.18, 0.23, [0.2, 0.22, 0.26], 0.02); // grip end
  // the FREEZER sign above the door
  { const sy = h + FR + 0.12, s0 = -0.75, s1 = 0.75, o = 0.05;
    box(s0 - 0.05, s1 + 0.05, sy - 0.05, sy + 0.42, 0.0, 0.045, [0.24, 0.3, 0.38], 0.02);
    // text face (u: left → right as seen from the front)
    const A = P(s0, sy, o), B = P(s1, sy, o), C = P(s1, sy + 0.37, o), D = P(s0, sy + 0.37, o);
    // the kit reverses the corner order when the winding faces away from n; keep each corner's uv with its corner
    const N = cross(sub(B, A), sub(C, A)), rev = N[0] * n[0] + N[2] * n[1] < 0;
    const uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]; // checked on both doors (shop + corridor)
    K.poly('sign', rev ? [D, C, B, A] : [A, B, C, D], [1.15, 1.15, 1.15], null, [n[0], 0, n[1]], { uv: rev ? uv.slice().reverse() : uv }); }
  // frost round the frame: crusty fans at the corners and along the bottom, icicles under the header and the sign
  const crust = (t: number, y: number, r: number, k: number) => { const c = P(t, y, 0.13 + k * 0.0015), ring: V[] = [];
    for (let q = 0; q < 9; q++) { const a = (q / 9) * Math.PI * 2, rr = r * (0.6 + K.rnd() * 0.5); ring.push([c[0] + T[0] * Math.cos(a) * rr, c[1] + Math.sin(a) * rr * 0.8, c[2] + T[1] * Math.cos(a) * rr]); }
    K.fan('flat', c, ring, [n[0], 0, n[1]], FROST, [T[0], 0, T[1]], [0, 1, 0]); };
  crust(-hw - 0.09, h + 0.05, 0.22, 0); crust(hw + 0.09, h + 0.05, 0.2, 1); crust(-hw - 0.09, 0.12, 0.2, 2); crust(hw + 0.09, 0.1, 0.24, 3); crust(-hw - 0.09, 1.3, 0.14, 4);
  icicleRow(K, [P(-hw - 0.1, 0, 0)[0], P(-hw - 0.1, 0, 0)[2]], [P(hw + 0.1, 0, 0)[0], P(hw + 0.1, 0, 0)[2]], h, n, 0.13, 0.15, 0.22);
  icicleRow(K, [P(-0.75, 0, 0)[0], P(-0.75, 0, 0)[2]], [P(0.75, 0, 0)[0], P(0.75, 0, 0)[2]], h + FR + 0.07, n, 0.05, 0.2, 0.16);
  // ice on the floor in front of the door (spilled cold)
  { const c = P(0, 0.006, 0.55), ring: V[] = [];
    for (let q = 0; q < 12; q++) { const a = (q / 12) * Math.PI * 2, rr = 0.55 + K.rnd() * 0.3, u = Math.cos(a) * rr * 1.5, v = Math.sin(a) * rr * 0.6;
      ring.push([c[0] + T[0] * u + n[0] * v, 0.006, c[2] + T[1] * u + n[1] * v]); }
    K.fan('flat', c, ring, [0, 1, 0], [0.82, 0.92, 1.04], [1, 0, 0], [0, 0, 1]); }
}

/** World geometry of the freezer (pure: kit buffers + recorded faces, so tests can check it). */
export function buildFreezerGeo(s: Freezer, q: Quality) {
  const lamps = s.lamps.map((l) => ({ ...l, p: (l.n ? [l.x + l.n[0] * 0.35, l.y, l.z + l.n[1] * 0.35] : [l.x, l.y - 0.4, l.z]) as V }));
  const solids: [number, number, number, number, number][] = s.props.map((p) => [p.r[0], p.r[1], p.r[2], p.r[3], p.h]);
  for (const c of s.meat) solids.push([c.x - c.w / 2, c.z - c.d / 2, c.x + c.w / 2, c.z + c.d / 2, 1.2]); // meat shades the floor under it
  for (const [x, z, , kind] of s.cases) { const h = kind === 'barrel' ? 0.36 : 0.45; solids.push([x - h, z - h, x + h, z + h, 1]); }
  const shade = (p: V) => {
    let k = 0;
    for (const [x0, z0, x1, z1, h] of solids) {
      if (p[1] > h) continue;
      const dx = Math.max(x0 - p[0], 0, p[0] - x1), dz = Math.max(z0 - p[2], 0, p[2] - z1), d = Math.hypot(dx, dz);
      if (d < 0.9) k = Math.max(k, (1 - d / 0.9) * (1 - Math.max(0, p[1]) / Math.max(0.5, h)));
    }
    return 1 - 0.55 * k;
  };
  const pool = (L: V, n: V, p: V, R: number, st: number) => {
    const d = Math.hypot(L[0] - p[0], L[1] - p[1], L[2] - p[2]);
    if (d > R) return 0;
    return st * (1 - d / R) ** 2 * (0.35 + 0.65 * Math.max(0, n[0] * (L[0] - p[0]) / (d || 1) + n[1] * (L[1] - p[1]) / (d || 1) + n[2] * (L[2] - p[2]) / (d || 1)));
  };
  const light = (n: V, p: V): V => {
    // dark and cold: a faint blue ambient, then bright pools round each lamp
    const amb = 0.16 + 0.05 * Math.max(0, n[1]) + 0.02 * Math.max(0, -n[1]);
    let r = amb * 0.62, g = amb * 0.82, b = amb * 1.25;
    for (const l of lamps) {
      const R = l.n ? 9.5 : 11.5, st = l.state === 'on' ? (l.col === 'warm' ? 1.2 : 1.6) : l.state === 'flicker' ? 0.45 : 0;
      const k = pool(l.p, n, p, R, st);
      if (k > 0) { const c = LAMP_COL[l.col]; r += k * c[0] * 0.7; g += k * c[1] * 0.7; b += k * c[2] * 0.7; }
    }
    const sh = p[1] < 1.6 ? shade(p) : 1;
    return [r * sh, g * sh, b * sh];
  };
  const K = makeKit(light, 424242), { poly, bbox, beam, band, fan, rnd } = K;
  const LOWQ = q === 0;

  // ---------------------------------------------------------------- floor: cold grey-blue tiles (1 m), ice patches, drains
  let tileN = 0;
  for (const f of s.floors) {
    const [x0, z0, x1, z1] = f.r;
    for (let x = x0; x < x1 - 0.01; x += 1) for (let z = z0; z < z1 - 0.01; z += 1) {
      const xa = Math.min(x1, x + 1), za = Math.min(z1, z + 1), t = 0.9 + ((tileN++ * 37) % 11) / 80;
      poly('concrete', [[x, 0, z], [xa, 0, z], [xa, 0, za], [x, 0, za]], [t * 0.78, t * 0.86, t * 0.98], null, [0, 1, 0]);
    }
  }
  s.ice.forEach(([cx, cz, r, seed], k) => {
    const y = 0.004 + k * 0.0011, ring: V[] = [];
    for (let q2 = 0; q2 < 12; q2++) { const a = (q2 / 12) * Math.PI * 2, rr = r * (0.55 + 0.45 * Math.abs(Math.sin(a * 2.3 + seed))); ring.push([cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr * 0.8]); }
    fan('flat', [cx, y, cz], ring, [0, 1, 0], [0.84, 0.95, 1.12], [1, 0, 0], [0, 0, 1]);
  });
  for (const [cx, cz, sz] of s.grates) {
    const h = sz / 2, y = 0.008;
    poly('flat', [[cx - h, y, cz - h], [cx + h, y, cz - h], [cx + h, y, cz + h], [cx - h, y, cz + h]], [0.09, 0.1, 0.13], null, [0, 1, 0]);
    for (let k = 0; k <= 5; k++) { const x = cx - h + (k / 5) * sz; bbox('flat', x - 0.03, y, cz - h, x + 0.03, y + 0.025, cz + h, STEEL, 0.008, false); }
    bbox('flat', cx - h - 0.05, y, cz - h - 0.05, cx + h + 0.05, y + 0.015, cz - h, STEEL_D, 0.006, false);
    bbox('flat', cx - h - 0.05, y, cz + h, cx + h + 0.05, y + 0.015, cz + h + 0.05, STEEL_D, 0.006, false);
  }

  // ---------------------------------------------------------------- walls: kick plate + insulated panels, ice at the foot
  const G = freezerGrid(s), GRID = 0.5, X = (i: number) => G.x0 + i * GRID, Z = (j: number) => G.z0 + j * GRID;
  type Run = { x0: number; z0: number; x1: number; z1: number; n: V };
  const runs = (want: (a: [number, number], b: [number, number]) => boolean): Run[] => {
    const out: Run[] = [];
    for (let j = 0; j <= G.nz; j++) for (const sgn of [1, -1]) {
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
  const roomOf = (i: number, j: number) => s.floors[G.at(i, j)];
  let wallN = 0;
  for (const k of runs((a, b) => G.at(a[0], a[1]) >= 0 && G.at(b[0], b[1]) < 0)) {
    const n: V = [k.n[0], 0, k.n[2]] /* k.n points into the room (cell a) */;
    const ci = Math.floor((((k.x0 + k.x1) / 2) + n[0] * 0.25 - G.x0) / GRID), cj = Math.floor((((k.z0 + k.z1) / 2) + n[2] * 0.25 - G.z0) / GRID);
    if (G.at(ci, cj) < 0) continue;
    const top = roomOf(ci, cj).ceil, L = Math.hypot(k.x1 - k.x0, k.z1 - k.z0), D: V = [(k.x1 - k.x0) / L, 0, (k.z1 - k.z0) / L];
    const P = (t: number, y: number, o = 0): V => [k.x0 + D[0] * t + n[0] * o, y, k.z0 + D[2] * t + n[2] * o];
    const tone = 0.94 + ((wallN++ * 29) % 9) / 70;
    for (let t = 0; t < L - 0.001; t += 1.2) {
      const t1 = Math.min(L, t + 1.2);
      poly('flat', [P(t, 0), P(t1, 0), P(t1, 0.9), P(t, 0.9)], [STEEL_D[0] * tone, STEEL_D[1] * tone, STEEL_D[2] * tone], null, n); // steel kick plate
      poly('plaster', [P(t, 0.9), P(t1, 0.9), P(t1, top), P(t, top)], [0.74 * tone, 0.84 * tone, 0.96 * tone], null, n); // insulated panel
      if (t1 < L - 0.05) beam('flat', P(t1, 0.92, 0.012 + (wallN % 3) * 0.002), P(t1, top - 0.02, 0.012 + (wallN % 3) * 0.002), 0.06, 0.03, [0.52, 0.6, 0.72], n); // panel seam
    }
    beam('flat', P(0.1, 0.9 + (wallN % 4) * 0.004, 0.03), P(L - 0.1, 0.9 + (wallN % 4) * 0.004, 0.03), 0.06, 0.08, [0.6, 0.68, 0.8], [0, 1, 0]); // rail between kick plate and panels
    // ice piled along the foot of the wall: a lumpy slope (each run on its own height step so corners never share a plane)
    const iceTop = (t: number) => 0.16 + 0.14 * Math.abs(Math.sin(t * 1.7 + wallN)) + 0.06 * Math.sin(t * 4.3), out = 0.22 + (wallN % 4) * 0.004;
    for (let t = 0.0; t < L - 0.001; t += 0.4) {
      const t1 = Math.min(L, t + 0.4);
      poly('flat', [P(t, 0.0015, out + 0.1 * Math.sin(t * 2.1)), P(t1, 0.0015, out + 0.1 * Math.sin(t1 * 2.1)), P(t1, iceTop(t1), 0.004), P(t, iceTop(t), 0.004)], ICE, null, [n[0], 0.7, n[2]]);
    }
    // icicles under the ceiling edge
    icicleRow(K, [k.x0 + D[0] * 0.05, k.z0 + D[2] * 0.05], [k.x1 - D[0] * 0.05, k.z1 - D[2] * 0.05], top - 0.01, [n[0], n[2]], 0.02, LOWQ ? 0.7 : 0.4, 0.42);
    // frost creeping down from the top (lighter fans)
    for (let t = 0.4 + rnd() * 1.4; t < L - 0.5; t += 1.8 + rnd() * 2.6) {
      const c = P(t, top - 0.35 - rnd() * 0.3, 0.01 + (wallN % 5) * 0.0015), ring: V[] = [];
      for (let q2 = 0; q2 < 9; q2++) { const a = (q2 / 9) * Math.PI * 2, rr = 0.25 + rnd() * 0.3; ring.push([c[0] + D[0] * Math.cos(a) * rr * 1.6, c[1] + Math.sin(a) * rr * (a < Math.PI ? 0.9 : 0.5), c[2] + D[2] * Math.cos(a) * rr * 1.6]); }
      fan('flat', c, ring, n, FROST, D, [0, 1, 0]);
    }
  }
  // header: where the low corridor opens into the high room (face above the opening, room side)
  for (const k of runs((a, b) => G.at(a[0], a[1]) >= 0 && G.at(b[0], b[1]) >= 0 && roomOf(a[0], a[1]).room === 'room' && roomOf(b[0], b[1]).room === 'hall')) {
    const n: V = [k.n[0], 0, k.n[2]] /* k.n points into the room (cell a) */, hall = s.floors.find((f) => f.room === 'hall')!.ceil, room = s.floors.find((f) => f.room === 'room')!.ceil;
    poly('plaster', [[k.x0, hall, k.z0], [k.x1, hall, k.z1], [k.x1, room, k.z1], [k.x0, room, k.z0]], [0.74, 0.84, 0.96], null, n);
    beam('flat', [k.x0 - 0.25, hall + 0.12, k.z0 + n[2] * 0.12], [k.x1 + 0.25, hall + 0.12, k.z1 + n[2] * 0.12], 0.24, 0.24, STEEL_D, [0, 0, 1]);
    icicleRow(K, [k.x0, k.z0 + n[2] * 0.25], [k.x1, k.z1 + n[2] * 0.25], hall - 0.005, [n[0], n[2]], 0, 0.18, 0.3);
  }

  // ---------------------------------------------------------------- ceilings + steel beams
  for (const f of s.floors) {
    const [x0, z0, x1, z1] = f.r;
    for (let x = x0; x < x1 - 0.01; x += 2) for (let z = z0; z < z1 - 0.01; z += 2)
      poly('concrete', [[x, f.ceil, z], [Math.min(x1, x + 2), f.ceil, z], [Math.min(x1, x + 2), f.ceil, Math.min(z1, z + 2)], [x, f.ceil, Math.min(z1, z + 2)]], [0.5, 0.56, 0.66], null, [0, -1, 0]);
    if (f.room === 'room') for (let z = z0 + 3; z < z1 - 1; z += 4) beam('flat', [x0 + 0.45, f.ceil - 0.22, z], [x1 - 0.45, f.ceil - 0.22, z], 0.3, 0.4, STEEL_D, [0, 0, 1]);
  }

  // ---------------------------------------------------------------- meat rows: posts, rails, hooks + frozen carcasses
  for (const r of s.rows) {
    for (const x of r.posts) {
      bbox('flat', x - 0.16, 0, r.z - 0.16, x + 0.16, r.y + 0.25, r.z + 0.16, STEEL_D, 0.05);
      bbox('flat', x - 0.3, 0, r.z - 0.3, x + 0.3, 0.1, r.z + 0.3, [0.3, 0.34, 0.42], 0.03); // foot plate
      frostCap(K, x - 0.18, r.z - 0.18, x + 0.18, r.z + 0.18, r.y + 0.25, false);
      beam('flat', [x, r.y + 0.25, r.z], [x, s.floors[2].ceil - 0.02, r.z], 0.08, 0.08, STEEL, [1, 0, 0]); // hanger up to the ceiling
    }
    beam('flat', [r.x0 - 0.18, r.y, r.z], [r.x1 + 0.18, r.y, r.z], 0.14, 0.12, STEEL, [0, 0, 1]); // the rail
    bbox('flat', r.x0 - 0.18, r.y + 0.055, r.z - 0.08, r.x1 + 0.18, r.y + 0.1, r.z + 0.08, FROST, 0.02, false); // frost on the rail
    icicleRow(K, [r.x0, r.z], [r.x1, r.z], r.y - 0.06, [0, 1], 0.06, LOWQ ? 0.9 : 0.5, 0.25);
  }
  const SEG = LOWQ ? 6 : 9;
  for (const c of s.meat) {
    // hook: a steel rod from the rail down to the top of the carcass + a little crossbar
    const rail = s.rows.find((r) => Math.abs(r.z - c.z) < 0.5)!;
    beam('flat', [c.x, rail.y - 0.04, rail.z], [c.x, c.y1 + 0.02, c.z], 0.035, 0.035, [0.74, 0.8, 0.88], [1, 0, 0]);
    bbox('flat', c.x - 0.12, c.y1 - 0.02, c.z - 0.025, c.x + 0.12, c.y1 + 0.03, c.z + 0.025, [0.6, 0.66, 0.74], 0.01, false);
    // body: an elliptic "lathe" shape — narrow at the top (where it hangs), broad in the middle, tapering down;
    // cartoon-simple (no anatomy), pink-red under a thick frost (light blue-white facets mixed in)
    const prof: [number, number][] = [[0, 0.2], [0.1, 0.32], [0.24, 0.78], [0.44, 1.0], [0.64, 0.94], [0.82, 0.7], [0.94, 0.38], [1, 0.12]];
    const H = c.y1 - c.y0, rx = c.w / 2, rz = c.d / 2, sd = c.seed;
    const ringAt = (k: number): V[] => { const [u, f] = prof[k], y = c.y1 - u * H, bump = 1 + 0.06 * Math.sin(sd * 3.1 + k * 1.7);
      return Array.from({ length: SEG }, (_, q2) => { const a = (q2 / SEG) * Math.PI * 2 + sd * 0.4; return [c.x + Math.cos(a) * rx * f * bump, y, c.z + Math.sin(a) * rz * f * (1 + 0.08 * Math.cos(a * 2 + sd))] as V; }); };
    const rings = prof.map((_, k) => ringAt(k)), ctr: V = [c.x, (c.y0 + c.y1) / 2, c.z];
    const MEAT: V = [1.6, 0.74, 0.78], MEAT_D: V = [1.32, 0.56, 0.62], MF: V = [1.35, 1.45, 1.6]; // bright: the cold light is dim
    for (let k = 0; k < rings.length - 1; k++) for (let q2 = 0; q2 < SEG; q2++) {
      const h = ((sd * 131 + k * 17 + q2 * 7) % 100) / 100, frost = k === 0 ? 0.75 : h < 0.35 ? 0.65 : h < 0.55 ? 0.25 : 0;
      const base = (k + q2) % 3 === 0 ? MEAT_D : MEAT;
      const col: V = [base[0] + (MF[0] - base[0]) * frost, base[1] + (MF[1] - base[1]) * frost, base[2] + (MF[2] - base[2]) * frost];
      poly('flat', [rings[k][q2], rings[k][(q2 + 1) % SEG], rings[k + 1][(q2 + 1) % SEG], rings[k + 1][q2]], col, ctr);
    }
    poly('flat', rings[0], MF, ctr); poly('flat', rings[rings.length - 1], [1.3, 0.8, 0.86], ctr);
    if (!LOWQ) { icicle(K, c.x + rx * 0.2, c.y0 + 0.02, c.z, 0.03, 0.12 + (sd % 3) * 0.04); icicle(K, c.x - rx * 0.35, c.y0 + H * 0.12, c.z + rz * 0.5, 0.025, 0.1); }
  }

  // ---------------------------------------------------------------- props round the walls
  let ci = 0;
  const crateAt = (x: number, z: number, sz: number, y = 0, cap = true) => { K.crate({ x, z, s: sz, y }, ci++, CRATE_COLD); if (cap) frostCap(K, x - sz / 2, z - sz / 2, x + sz / 2, z + sz / 2, y + sz, !LOWQ); };
  for (const p of s.props) {
    const [x0, z0, x1, z1] = p.r, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    switch (p.kind) {
      case 'crate': crateAt(cx, cz, Math.min(w, d, p.h)); break;
      case 'crates': { // a big crate + a smaller one on top / beside
        const big = Math.min(Math.max(w, d) * 0.62, p.h * 0.62, Math.min(w, d));
        const sm = Math.min(p.h - big, big * 0.8, 0.8);
        crateAt(x0 + big / 2, z0 + big / 2, big, 0, sm <= 0.3); if (sm > 0.3) crateAt(x0 + big / 2 + 0.03, z0 + big / 2 - 0.02, sm, big);
        const side = Math.min(w - big, d, big * 0.8); if (side > 0.45) crateAt(x1 - side / 2, z1 - side / 2, side);
        break;
      }
      case 'barrel': { // a steel drum (never red/yellow — that paint means "breakable")
        const r = Math.min(w, d) / 2 - 0.02, seg = LOWQ ? 8 : 12;
        band('flat', cx, cz, 0, r, p.h, r, seg, [0.48, 0.58, 0.72]);
        for (const y of [0.25, 0.7]) band('flat', cx, cz, y * p.h - 0.03, r + 0.015, y * p.h + 0.03, r + 0.015, seg, [0.32, 0.38, 0.48]);
        const lid: V[] = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; lid.push([cx + Math.cos(a) * r, p.h, cz + Math.sin(a) * r]); }
        poly('flat', lid, FROST, null, [0, 1, 0]); break;
      }
      case 'shelf': {
        K.rack([x0, z0, x1, z1, p.h], { up: [0.5, 0.6, 0.74], beam: [0.42, 0.66, 0.9] });
        frostCap(K, x0, z0, x1, z1, p.h + 0.075, !LOWQ); break; // cap on the top plank (it ends 6 cm over p.h)
      }
      case 'cabinet': { // big cold-room cabinet: steel box, two doors, handles, a frosted top
        bbox('flat', x0, 0, z0, x1, p.h, z1, [0.66, 0.74, 0.84], 0.06);
        const fz = z0 - 0.002; // the front faces south (into the room)
        for (const t of [0.25, 0.75]) { const x = x0 + w * t;
          bbox('flat', x - w * 0.22, 0.25, fz - 0.03, x + w * 0.22, p.h - 0.2, fz + 0.02, [0.74, 0.82, 0.92], 0.03, false);
          bbox('flat', x + (t < 0.5 ? w * 0.15 : -w * 0.17), 1.0, fz - 0.07, x + (t < 0.5 ? w * 0.17 : -w * 0.15), 1.45, fz - 0.02, STEEL_D, 0.01, false); }
        frostCap(K, x0, z0, x1, z1, p.h, !LOWQ); break;
      }
      case 'compressor': { // floor compressor: steel body, a round fan grille facing the room, pipes up the wall
        bbox('flat', x0, 0, z0, x1, p.h, z1, [0.58, 0.66, 0.78], 0.05);
        const fx = x0 - 0.01, fc: V = [fx, p.h * 0.55, cz], ring: V[] = [];
        for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; ring.push([fx, fc[1] + Math.sin(a) * 0.5, cz + Math.cos(a) * 0.5]); }
        fan('flat', fc, ring, [-1, 0, 0], [0.12, 0.14, 0.18], [0, 0, 1], [0, 1, 0]);
        for (let k = 0; k < 5; k++) beam('flat', [fx - 0.02, fc[1] - 0.48 + k * 0.24, cz - 0.5], [fx - 0.02, fc[1] - 0.48 + k * 0.24, cz + 0.5], 0.03, 0.03, STEEL, [0, 1, 0]);
        beam('flat', [x1 - 0.2, p.h, cz], [x1 - 0.2, 4.6, cz], 0.12, 0.12, STEEL_D, [1, 0, 0]);
        frostCap(K, x0, z0, x1, z1, p.h, !LOWQ); break;
      }
      case 'trolley': case 'meatbin': { // a steel tub (on wheels for a trolley) full of frozen meat chunks
        const y0 = p.kind === 'trolley' ? 0.2 : 0;
        if (p.kind === 'trolley') for (const [x, z] of [[x0 + 0.12, z0 + 0.12], [x1 - 0.12, z0 + 0.12], [x0 + 0.12, z1 - 0.12], [x1 - 0.12, z1 - 0.12]]) {
          bbox('flat', x - 0.05, 0, z - 0.04, x + 0.05, 0.12, z + 0.04, [0.15, 0.16, 0.2], 0.02);
          beam('flat', [x, 0.1, z], [x, y0 + 0.02, z], 0.03, 0.03, STEEL, [1, 0, 0]); }
        bbox('flat', x0, y0, z0, x1, p.h - 0.05, z1, [0.62, 0.7, 0.8], 0.05);
        const cr = makeChunk(x0 + 0.12, z0 + 0.12, x1 - 0.12, z1 - 0.12, p.h - 0.06);
        cr.forEach(([x, z, sz, hh], k) => bbox('flat', x - sz, p.h - 0.08 - k * 0.004, z - sz * 0.8, x + sz, p.h - 0.08 + hh, z + sz * 0.8, [1.5, 0.8, 0.84], 0.04));
        bbox('flat', x0 + 0.07, p.h - 0.06, z0 + 0.07, x1 - 0.07, p.h + 0.02, z1 - 0.07, FROST, 0.02, false);
        break;
      }
      case 'panelbox': { // electrical cabinet on the west wall: conduit up, small lamps on the front
        bbox('flat', x0, 0.2, z0, x1, p.h, z1, [0.46, 0.54, 0.64], 0.04);
        for (const [i, col] of ([[0, [0.3, 1.3, 0.5]], [1, [1.3, 0.4, 0.3]], [2, [1.2, 1.0, 0.3]]] as [number, V][]))
          bbox('flat', x1 - 0.005, p.h - 0.3 - i * 0.16, cz - 0.05, x1 + 0.02, p.h - 0.22 - i * 0.16, cz + 0.05, col, 0.01, false);
        beam('flat', [x0 + 0.15, p.h, cz], [x0 + 0.15, 4.6, cz], 0.07, 0.07, [0.24, 0.26, 0.3], [0, 0, 1]);
        frostCap(K, x0, z0, x1, z1, p.h, false); break;
      }
    }
  }
  function makeChunk(x0: number, z0: number, x1: number, z1: number, y: number) {
    const out: [number, number, number, number][] = []; void y;
    // a 3×2 grid of slots, one chunk each, small enough never to touch a neighbour (no shared planes)
    const sw = (x1 - x0) / 3, sd = (z1 - z0) / 2;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { if (rnd() < 0.2) continue;
      const sz = Math.min(sw / 2, sd / 2.0 / 0.8) * (0.62 + rnd() * 0.3);
      out.push([x0 + sw * (i + 0.5), z0 + sd * (j + 0.5), sz, 0.12 + rnd() * 0.12]); }
    return out;
  }

  // ---------------------------------------------------------------- wall refrigeration units with big round (still) fans
  for (const u of s.units) {
    const along = u.n[0] === 0, hw = u.w / 2, D = 0.85, n: V = [u.n[0], 0, u.n[1]], T: V = along ? [1, 0, 0] : [0, 0, 1];
    const x0 = along ? u.x - hw : Math.min(u.x, u.x + u.n[0] * D), x1 = along ? u.x + hw : Math.max(u.x, u.x + u.n[0] * D);
    const z0 = along ? Math.min(u.z, u.z + u.n[1] * D) : u.z - hw, z1 = along ? Math.max(u.z, u.z + u.n[1] * D) : u.z + hw;
    bbox('flat', x0, u.y0, z0, x1, u.y1, z1, [0.82, 0.88, 0.96], 0.08, false);
    const fz = (along ? u.z + u.n[1] * D : u.x + u.n[0] * D), fy = (u.y0 + u.y1) / 2, R = Math.min((u.y1 - u.y0) * 0.42, (u.w / u.fans) * 0.4);
    for (let f = 0; f < u.fans; f++) {
      const t = -hw + (u.w / u.fans) * (f + 0.5);
      const c: V = along ? [u.x + t, fy, fz + u.n[1] * 0.005] : [fz + u.n[0] * 0.005, fy, u.z + t], ring: V[] = [], guard: V[] = [];
      for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; const p: V = [c[0] + T[0] * Math.cos(a) * R, c[1] + Math.sin(a) * R, c[2] + T[2] * Math.cos(a) * R]; ring.push(p); guard.push([p[0] + n[0] * 0.06, p[1], p[2] + n[2] * 0.06]); }
      fan('flat', c, ring, n, [0.1, 0.12, 0.16], T, [0, 1, 0]); // dark opening
      for (let b = 0; b < 5; b++) { // blades (stopped)
        const a = (b / 5) * Math.PI * 2 + 0.3, a2 = a + 0.45, r0 = R * 0.18, r1 = R * 0.9, o = 0.02;
        const pt = (aa: number, rr: number): V => [c[0] + T[0] * Math.cos(aa) * rr + n[0] * o, c[1] + Math.sin(aa) * rr, c[2] + T[2] * Math.cos(aa) * rr + n[2] * o];
        poly('flat', [pt(a, r0), pt(a, r1), pt(a2, r1 * 0.95), pt(a2 - 0.15, r0)], [0.62, 0.7, 0.8], null, n);
      }
      const hub: V = [c[0] + n[0] * 0.05, c[1], c[2] + n[2] * 0.05];
      bbox('flat', hub[0] - 0.09, hub[1] - 0.09, hub[2] - 0.09, hub[0] + 0.09, hub[1] + 0.09, hub[2] + 0.09, STEEL_D, 0.04);
      for (let k = 0; k < 16; k++) { const o = (k % 2) * 0.004, A: V = [guard[k][0] + n[0] * o, guard[k][1], guard[k][2] + n[2] * o], B: V = [guard[(k + 1) % 16][0] + n[0] * o, guard[(k + 1) % 16][1], guard[(k + 1) % 16][2] + n[2] * o]; beam('flat', A, B, 0.05, 0.05, [0.72, 0.8, 0.9], n); } // guard ring
      for (const a of [0, Math.PI / 2]) { const go = a ? 0.05 : 0.042; const A: V = [c[0] + T[0] * Math.cos(a) * R + n[0] * go, c[1] + Math.sin(a) * R, c[2] + T[2] * Math.cos(a) * R + n[2] * go], Bv: V = [c[0] - T[0] * Math.cos(a) * R + n[0] * go, c[1] - Math.sin(a) * R, c[2] - T[2] * Math.cos(a) * R + n[2] * go]; beam('flat', A, Bv, 0.035, 0.035, [0.72, 0.8, 0.9], n); }
      // frost crusting the fan: a pale crescent on the upper half
      const fr: V[] = []; for (let k = 0; k <= 8; k++) { const a = (k / 8) * Math.PI; fr.push([c[0] + T[0] * Math.cos(a) * R * 1.08 + n[0] * 0.075, c[1] + Math.sin(a) * R * 1.08, c[2] + T[2] * Math.cos(a) * R * 1.08 + n[2] * 0.075]); }
      for (let k = 0; k < 8; k++) { const a = fr[k], b2 = fr[k + 1], inn = (p: V): V => [c[0] + (p[0] - c[0]) * 0.86, c[1] + (p[1] - c[1]) * 0.86, c[2] + (p[2] - c[2]) * 0.86]; poly('flat', [a, b2, inn(b2), inn(a)], FROST, null, n); }
    }
    frostCap(K, x0, z0, x1, z1, u.y1, false);
    // icicles under the unit's front edge
    const fa: [number, number] = along ? [u.x - hw, fz] : [fz, u.z - hw], fb: [number, number] = along ? [u.x + hw, fz] : [fz, u.z + hw];
    icicleRow(K, fa, fb, u.y0, [u.n[0], u.n[1]], -0.08, 0.2, 0.5);
  }

  // ---------------------------------------------------------------- pipes (frosted) + control panels
  const tube = (A: V, Bp: V, r: number, n: number, col: V) => {
    const d = norm(sub(Bp, A)), ref0: V = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(d, ref0)), w = cross(d, u);
    const R = (P: V, t: number): V => [P[0] + (u[0] * Math.cos(t) + w[0] * Math.sin(t)) * r, P[1] + (u[1] * Math.cos(t) + w[1] * Math.sin(t)) * r, P[2] + (u[2] * Math.cos(t) + w[2] * Math.sin(t)) * r];
    const C: V = [(A[0] + Bp[0]) / 2, (A[1] + Bp[1]) / 2, (A[2] + Bp[2]) / 2];
    for (let k = 0; k < n; k++) { const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2; const up = Math.sin((t0 + t1) / 2) > 0.3; poly('flat', [R(A, t0), R(A, t1), R(Bp, t1), R(Bp, t0)], up ? FROST : col, C); }
  };
  s.pipes.forEach((p, i) => {
    const A: V = [p.a[0], p.y, p.a[1]], Bp: V = [p.b[0], p.y, p.b[1]];
    tube(A, Bp, p.r, LOWQ ? 6 : 8, [0.52, 0.6, 0.72]);
    const L = Math.hypot(Bp[0] - A[0], Bp[2] - A[2]), d: V = [(Bp[0] - A[0]) / L, 0, (Bp[2] - A[2]) / L];
    for (let t = 1.2; t < L - 0.5; t += 2.4) tube([A[0] + d[0] * (t - 0.06), p.y, A[2] + d[2] * (t - 0.06)], [A[0] + d[0] * (t + 0.06), p.y, A[2] + d[2] * (t + 0.06)], p.r * 1.3, LOWQ ? 6 : 8, STEEL_D); // flanges
    if (!LOWQ) icicleRow(K, p.a, p.b, p.y - p.r * 0.8, [0, 0], 0, 0.45 + (i % 3) * 0.1, 0.3);
  });
  for (const pn of s.panels) {
    const n: V = [pn.n[0], 0, pn.n[1]], T: V = pn.n[0] === 0 ? [1, 0, 0] : [0, 0, 1], o0 = 0.0, o1 = 0.14;
    const x0 = pn.x - T[0] * 0.4 + n[0] * o0, x1 = pn.x + T[0] * 0.4 + n[0] * o1, z0 = pn.z - T[2] * 0.4 + n[2] * o0, z1 = pn.z + T[2] * 0.4 + n[2] * o1;
    bbox('flat', Math.min(x0, x1), pn.y - 0.45, Math.min(z0, z1), Math.max(x0, x1), pn.y + 0.45, Math.max(z0, z1), [0.58, 0.66, 0.78], 0.04, false);
    const f = (t: number, y: number, o: number): V => [pn.x + T[0] * t + n[0] * o, y, pn.z + T[2] * t + n[2] * o];
    poly('flat', [f(-0.3, pn.y - 0.05, o1 + 0.004), f(0.3, pn.y - 0.05, o1 + 0.004), f(0.3, pn.y + 0.32, o1 + 0.004), f(-0.3, pn.y + 0.32, o1 + 0.004)], [0.12, 0.2, 0.26], null, n); // dead screen
    for (const [k, col] of ([[-0.2, [0.3, 1.25, 0.55]], [0, [1.3, 0.38, 0.32]], [0.2, [0.4, 0.5, 0.6]]] as [number, V][]))
      bbox('flat', Math.min(f(k - 0.05, 0, o1 - 0.01)[0], f(k + 0.05, 0, o1 - 0.01)[0]), pn.y - 0.3, Math.min(f(k - 0.05, 0, o1 - 0.01)[2], f(k + 0.05, 0, o1 - 0.01)[2]),
        Math.max(f(k - 0.05, 0, o1 + 0.03)[0], f(k + 0.05, 0, o1 + 0.03)[0]), pn.y - 0.2, Math.max(f(k - 0.05, 0, o1 + 0.03)[2], f(k + 0.05, 0, o1 + 0.03)[2]), col, 0.01, false);
    poly('flat', [f(-0.42, pn.y + 0.47, o1 * 0.5), f(0.42, pn.y + 0.47, o1 * 0.5), f(0.42, pn.y + 0.47, o1 + 0.02), f(-0.42, pn.y + 0.47, o1 + 0.02)], FROST, null, [0, 1, 0]);
  }

  // ---------------------------------------------------------------- lamps: cold caged fixtures (glass = bright vertex colour)
  for (const l of s.lamps) {
    const c = LAMP_COL[l.col], on = l.state !== 'off', glass: V = on ? [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6] : [0.2, 0.24, 0.3];
    if (l.n) {
      const n = l.n, T: [number, number] = [-n[1], n[0]], hw = 0.42;
      const xa = l.x - T[0] * hw + n[0] * 0.012, xb = l.x + T[0] * hw + n[0] * 0.18, za = l.z - T[1] * hw + n[1] * 0.012, zb = l.z + T[1] * hw + n[1] * 0.18;
      bbox('flat', Math.min(xa, xb), l.y - 0.09, Math.min(za, zb), Math.max(xa, xb), l.y + 0.09, Math.max(za, zb), [0.3, 0.34, 0.42], 0.03, false);
      const ga = [l.x - T[0] * (hw - 0.06) + n[0] * 0.18, l.z - T[1] * (hw - 0.06) + n[1] * 0.18], gb = [l.x + T[0] * (hw - 0.06) + n[0] * 0.22, l.z + T[1] * (hw - 0.06) + n[1] * 0.22];
      bbox('flat', Math.min(ga[0], gb[0]), l.y - 0.06, Math.min(ga[1], gb[1]), Math.max(ga[0], gb[0]), l.y + 0.06, Math.max(ga[1], gb[1]), glass, 0.02, false);
      icicleRow(K, [l.x - T[0] * hw, l.z - T[1] * hw], [l.x + T[0] * hw, l.z + T[1] * hw], l.y - 0.09, [n[0], n[1]], 0.1, 0.15, 0.2);
    } else {
      const top = s.floors[2].ceil;
      beam('flat', [l.x, top, l.z], [l.x, l.y + 0.1, l.z], 0.03, 0.03, [0.2, 0.2, 0.24], [1, 0, 0]);
      band('flat', l.x, l.z, l.y - 0.05, 0.42, l.y + 0.12, 0.16, LOWQ ? 8 : 12, [0.42, 0.5, 0.62]);
      band('flat', l.x, l.z, l.y - 0.06, 0.16, l.y - 0.04, 0.4, LOWQ ? 8 : 12, glass, true);
    }
  }

  // ---------------------------------------------------------------- the door you came in through (west end of the corridor)
  freezerDoor(K, s.door.x, s.door.z, s.door.n, 1.6, 2.3);
  return { bufs: K.bufs, faces: K.faces };
}

/** Live lamp flicker + halos + low cold mist drifting over the floor (additive planes, no real lights). */
class FreezerFx {
  meshes: any[] = [];
  private items: { mats: any[]; v: number; mode: number; t: number }[] = [];
  private mist: { mesh: any; base: number[]; ph: number }[] = [];
  private time = 0;
  constructor(scene: any, s: Freezer, q: Quality) {
    const BB = BABYLON, grad = new BB.DynamicTexture('fz_pool', { width: 128, height: 128 }, scene, false);
    const g: CanvasRenderingContext2D = grad.getContext(), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.4, 'rgba(255,255,255,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128); grad.update(); grad.hasAlpha = true;
    const addMat = (name: string, col: number[]) => {
      const m = new BB.StandardMaterial(name, scene); m.disableLighting = true; m.emissiveColor = new BB.Color3(col[0], col[1], col[2]);
      m.emissiveTexture = grad; m.opacityTexture = grad;
      m.alphaMode = BB.Engine.ALPHA_ADD; m.alpha = 0; m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false; return m;
    };
    const at = (l: Freezer['lamps'][0], o: number): [number, number, number] => (l.n ? [l.x + l.n[0] * o, l.y - 0.04, l.z + l.n[1] * o] : [l.x, l.y - 0.1, l.z]);
    for (const l of s.lamps.filter((x) => x.state === 'flicker')) {
      const c = LAMP_COL[l.col], [hx, hy, hz] = at(l, 0.25), [px, , pz] = at(l, 1.8);
      const pool = BB.MeshBuilder.CreateDisc('fz_pool', { radius: 4.4, tessellation: 20 }, scene);
      pool.rotation.x = Math.PI / 2; pool.position.set(px, 0.05, pz); const pm = addMat('fz_poolM', [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6]); pool.material = pm;
      const halo = BB.MeshBuilder.CreatePlane('fz_halo', { size: 1.2 }, scene);
      halo.position.set(hx, hy, hz); halo.billboardMode = BB.Mesh.BILLBOARDMODE_ALL; const hm = addMat('fz_haloM', c); halo.material = hm;
      for (const m of [pool, halo]) { m.isPickable = false; this.meshes.push(m); }
      this.items.push({ mats: [pm, hm], v: 0, mode: 0, t: Math.random() });
    }
    for (const l of s.lamps.filter((x) => x.state === 'on')) {
      const [hx, hy, hz] = at(l, 0.25), halo = BB.MeshBuilder.CreatePlane('fz_halo', { size: l.n ? 1.4 : 2.0 }, scene);
      halo.position.set(hx, hy, hz); halo.billboardMode = BB.Mesh.BILLBOARDMODE_ALL;
      const hm = addMat('fz_haloM', LAMP_COL[l.col]); hm.alpha = 0.5; halo.material = hm; halo.isPickable = false; this.meshes.push(halo);
      // a soft cold glint on the floor under each steady lamp (light catching the frozen floor)
      const [px, , pz] = at(l, 1.4), gl = BB.MeshBuilder.CreateDisc('fz_glint', { radius: 2.6, tessellation: 18 }, scene);
      gl.rotation.x = Math.PI / 2; gl.position.set(px, 0.045, pz); const gm = addMat('fz_glintM', [LAMP_COL[l.col][0] * 0.35, LAMP_COL[l.col][1] * 0.35, LAMP_COL[l.col][2] * 0.35]); gm.alpha = 0.6; gl.material = gm; gl.isPickable = false; this.meshes.push(gl);
    }
    // low mist over the floor, drifting slowly (fewer on LOW)
    const spots: [number, number][] = [[3, 3], [9, 5], [16, 4.5], [21, 7.5], [4, 11], [12, 12.4], [19.5, 11], [3.5, 18], [10, 17.5], [16.5, 19.5], [21.5, 17], [-5, -4.6], [1.6, -2.4]];
    spots.filter((_, i) => q > 0 || i % 2 === 0).forEach(([x, z], k) => {
      const m = BB.MeshBuilder.CreateDisc('fz_mist', { radius: 2.6, tessellation: 16 }, scene);
      m.rotation.x = Math.PI / 2; m.scaling.y = 0.6; m.position.set(x, 0.14 + (k % 3) * 0.09, z);
      const mm = addMat('fz_mistM', [0.36, 0.46, 0.6]); mm.alpha = 0.3; m.material = mm; m.isPickable = false;
      this.meshes.push(m); this.mist.push({ mesh: m, base: [x, z], ph: k * 1.9 });
    });
  }
  update(dt: number) {
    this.time += dt;
    for (const it of this.items) {
      it.t -= dt;
      if (it.t <= 0) { const r = Math.random(); it.mode = r < 0.5 ? 0 : r < 0.82 ? 1 : 2; it.t = it.mode === 0 ? 1.5 + Math.random() * 4 : it.mode === 1 ? 0.4 + Math.random() * 1.2 : 0.3 + Math.random() * 1.6; }
      const target = it.mode === 0 ? 1 : it.mode === 2 ? 0.1 : (Math.random() < 0.35 ? 0.25 : 1);
      it.v += (target - it.v) * Math.min(1, dt * (it.mode === 1 ? 30 : 10));
      it.mats[0].alpha = 0.26 * it.v; it.mats[1].alpha = 0.75 * it.v; // gentle, irregular (Dainis)
    }
    for (const m of this.mist) {
      m.mesh.position.x = m.base[0] + Math.sin(this.time * 0.12 + m.ph) * 0.9;
      m.mesh.position.z = m.base[1] + Math.cos(this.time * 0.1 + m.ph) * 0.6;
      m.mesh.material.alpha = 0.22 + 0.1 * Math.sin(this.time * 0.35 + m.ph);
    }
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(); m.dispose(); } this.meshes = []; }
}

export class FreezerView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  private fx: FreezerFx;
  private sign: any = null;
  constructor(scene: any, s: Freezer, q: Quality) {
    const g = buildFreezerGeo(s, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, () => (this.sign = freezerSignTexture(scene)), 'fz_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.fx = new FreezerFx(scene, s, q);
    this.stats.drawCalls = this.meshes.length + this.fx.meshes.length;
  }
  update(dt: number) { this.fx.update(dt); }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.fx.dispose(); this.sign?.dispose?.(); }
}

/** The frozen FREEZER door on the main map (inside the Mega Mart shop): decorative only. */
export function buildFreezerDoorGeo() {
  // the shop's own light: bright, slightly warm, a cold glow coming from the door itself
  const light = (n: V, p: V): V => {
    const amb = 0.78 + 0.14 * Math.max(0, n[1]), cold = Math.max(0, 1 - Math.hypot(p[0] - FREEZER_DOOR.x, p[2] - FREEZER_DOOR.z - 0.6, p[1] - 1.2) / 3) * 0.25;
    return [amb + cold * 0.4, amb + cold * 0.8, amb * 0.96 + cold * 1.2];
  };
  const K = makeKit(light, 7171);
  freezerDoor(K, FREEZER_DOOR.x, FREEZER_DOOR.z, [0, -1], FREEZER_DOOR.w, FREEZER_DOOR.h);
  return { bufs: K.bufs, faces: K.faces };
}
export class FreezerDoorView {
  meshes: any[] = [];
  private sign: any = null;
  constructor(scene: any, q: Quality) {
    for (const mesh of toonMeshes(scene, buildFreezerDoorGeo().bufs, q, () => (this.sign = freezerSignTexture(scene)), 'fzd_')) this.meshes.push(mesh);
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.sign?.dispose?.(); }
}
