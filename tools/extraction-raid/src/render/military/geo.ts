// Military outpost (north-west corner) geometry, emitted into the outdoor district's buffers (no extra draw calls).
// Collision boxes are drawn from `military.vis` with their look; the pieces that need a real shape are built here
// instead (v1.102.0, stage 2 of the hand-painted restyle):
//  • fence: corrugated panels + steel posts with Y-arms + barbed-wire coils on top, hazard band at the gate
//  • red/white concrete barriers, stacked sandbags (walls + rings)
//  • military trucks: chassis, 6 wheels, cab with windows, bonnet + grille + lamps, canvas cargo cover with ribs, stars
//  • the minibus in the building (shared district vehicle), towers: braced steel legs + pyramid roof + searchlight
//  • signs: MILITARY OUTPOST board, COMMAND sign, A-3 stencil, star banner, wall map, radio screens; roof antenna + dish
import type { GeoCtx } from '../garage/geo';
import type { DMat } from '../district/layout';
import { LBL, type LabelKey } from '../crash/atlas';
import { TRUCK, type Military, type MLook } from '../../sim/military';
import { VR } from '../vehicles/regions';
import { softBar } from '../vehicles/geo';
import { caseGeo, acGeo, drumGeo, tubePath } from '../vehicles/props';
import { through, turnY, vcyl } from '../vehicles/tank';

type RGB = [number, number, number];
type V3 = [number, number, number];
// cartoon palette (v1.118.0, Dainis: "happier, greener"): bright army greens, light concrete, clean painted metal
const GRN: RGB = [0.56, 0.84, 0.36], GRN_D: RGB = [0.4, 0.62, 0.28], POST: RGB = [0.36, 0.56, 0.3], CAP: RGB = [1.15, 0.86, 0.3];
const LOOK: Record<MLook, [DMat, RGB]> = {
  fence: ['corr', [0.7, 0.96, 0.52]], concrete: ['concrete', [1.1, 1.07, 1.0]], metal: ['metal', [0.78, 0.8, 0.76]],
  wood: ['wood', [1.0, 0.82, 0.58]], sand: ['vehicle', [0.9, 0.78, 0.52]], olive: ['vehicle', GRN],
  truck: ['vehicle', GRN], canvas: ['vehicle', [0.78, 0.86, 0.52]], step: ['metal', [0.6, 0.6, 0.56]],
  barrier: ['concrete', [1.0, 0.96, 0.9]], dark: ['metal', [0.3, 0.34, 0.32]], van: ['vehicle', GRN],
  leg: ['metal', POST], ladder: ['metal', CAP], boom: ['metal', [1, 1, 1]], rail: ['vehicle', GRN], crate: ['wood', [1, 1, 1]], tank: ['vehicle', GRN], barrel: ['vehicle', GRN], rocket: ['vehicle', GRN],
  pole: ['metal', POST], tent: ['vehicle', GRN], booth: ['concrete', GRN], hedgehog: ['metal', POST], target: ['wood', GRN], cans: ['vehicle', GRN],
  sacks: ['vehicle', GRN], ammo: ['vehicle', GRN], fuel: ['vehicle', GRN],
};
// v1.152.0 building palette (same cartoon family as Warehouse 1 + 2 and the garage): warm khaki walls, green roofs
const WALL: RGB = [1.22, 1.04, 0.74], ROOFC: RGB = [0.66, 0.92, 0.48];
const CUSTOM = new Set<MLook>(['sand', 'barrier', 'truck', 'canvas', 'van', 'ladder', 'boom', 'rail', 'crate', 'tank', 'barrel', 'rocket', 'pole', 'tent', 'booth', 'hedgehog', 'target', 'cans', 'sacks', 'ammo', 'fuel']); // crates: the toon kit (DepotView) // drawn with their own shapes below
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function militaryGeo(m: Military, C: GeoCtx) {
  const { lbox, lprism, all, quad, tri, quadUV, flat, frame, panel, R } = C;
  const I = (x: number, y: number, z: number): V3 => [x, y, z];
  const Q = C.quality;
  const uf = (mat: DMat, c: RGB, skip = 'b') => { const o = all(mat, c, skip); for (const k in o) if (o[k]) o[k] = { ...o[k]!, u: true }; return o; };
  /** Label on a wall plane: axis 'z' = plane z = at (a..b along x), 'x' = plane x = at (a..b along z); out = facing side. */
  const label = (k: LabelKey, axis: 'x' | 'z', at: number, out: 1 | -1, a: number, b: number, y0: number, y1: number, l = 0.95) => {
    const c: RGB = [l, l, l];
    if (axis === 'z') { if (out > 0) quadUV('label', [a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at], LBL[k], c); else quadUV('label', [b, y0, at], [a, y0, at], [a, y1, at], [b, y1, at], LBL[k], c); }
    else { if (out > 0) quadUV('label', [at, y0, b], [at, y0, a], [at, y1, a], [at, y1, b], LBL[k], c); else quadUV('label', [at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a], LBL[k], c); }
  };

  /** Horizontal cylinder / cone along local z in frame f (both open ends; r1 = 0 makes a cone). */
  const hcyl = (f: (x: number, y: number, z: number) => V3, cy: number, z0: number, z1: number, r0: number, r1: number, seg: number, mat: DMat, col: RGB, inner?: RGB) => {
    for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const P = (r: number, a: number, z: number) => f(Math.cos(a) * r, cy + Math.sin(a) * r, z);
      quad(mat, P(r0, a0, z0), P(r0, a1, z0), P(r1, a1, z1), P(r1, a0, z1), col);
      if (inner) quad(mat, P(r1, a0, z1), P(r1, a1, z1), P(r0, a1, z0), P(r0, a0, z0), inner); }
  };
  /** Flat ring/disc across a horizontal tube at local z (dir -1 faces back, +1 faces front; ri 0 = full disc). */
  const disc = (f: (x: number, y: number, z: number) => V3, cy: number, z: number, ro: number, ri: number, dir: 1 | -1, seg: number, mat: DMat, col: RGB) => {
    for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      const P = (r: number, a: number): V3 => f(Math.cos(a) * r, cy + Math.sin(a) * r, z);
      if (ri <= 0) { if (dir < 0) tri(mat, f(0, cy, z), P(ro, a1), P(ro, a0), col); else tri(mat, f(0, cy, z), P(ro, a0), P(ro, a1), col); }
      else if (dir < 0) quad(mat, P(ri, a0), P(ri, a1), P(ro, a1), P(ro, a0), col); else quad(mat, P(ro, a0), P(ro, a1), P(ri, a1), P(ri, a0), col); }
  };
  /** Desk computer: monitor on a stand (screen faces -z or +x etc. via frame), keyboard in front. */
  const computer = (x: number, z: number, y: number, yaw: number) => {
    const f = frame(x, y, z, yaw);
    lbox(f, -0.06, 0, -0.06, 0.06, 0.18, 0.06, all('metal', BK)); lbox(f, -0.15, 0, -0.1, 0.15, 0.03, 0.1, all('metal', BK));
    lbox(f, -0.3, 0.18, -0.04, 0.3, 0.56, 0.04, all('metal', [0.32, 0.34, 0.36]));
    const a = f(-0.27, 0.21, 0.042), b = f(0.27, 0.21, 0.042), c = f(0.27, 0.53, 0.042), d = f(-0.27, 0.53, 0.042);
    quadUV('label', a, b, c, d, LBL.monitor, [1.15, 1.15, 1.15]);
    lbox(f, -0.24, 0, 0.18, 0.24, 0.03, 0.34, all('metal', [0.86, 0.86, 0.84])); // keyboard
    lbox(f, 0.32, 0, 0.22, 0.4, 0.03, 0.32, all('metal', [0.86, 0.86, 0.84])); // mouse
  };
  /** Poster / screen with a dark frame on a wall (same arguments as label). */
  const framed = (k: LabelKey, axis: 'x' | 'z', at: number, out: 1 | -1, a: number, b: number, y0: number, y1: number, fc: RGB) => {
    const o = 0.025 * out;
    if (axis === 'z') lbox(I, a - 0.06, y0 - 0.06, Math.min(at, at + o), b + 0.06, y1 + 0.06, Math.max(at, at + o), all('metal', fc));
    else lbox(I, Math.min(at, at + o), y0 - 0.06, a - 0.06, Math.max(at, at + o), y1 + 0.06, b + 0.06, all('metal', fc));
    label(k, axis, at + o + 0.01 * out, out, a, b, y0, y1, 1.05);
  };

  // ------------------------------------------------------------------ yard: dusty asphalt
  { const [x0, z0, x1, z1] = m.yard; flat('asphalt', x0, z0, x1, z1, 0.02, [1.12, 1.08, 0.98]); /* cartoon: bright like the district roads */ }

  // ------------------------------------------------------------------ collision boxes with their look
  for (const { b, look } of m.vis) {
    if (CUSTOM.has(look)) continue;
    let [mat, c] = LOOK[look];
    if (look === 'concrete') { const thin = b.max.y - b.min.y < 0.45, roof = thin && (Math.abs(b.min.y - m.hq.top) < 0.01 || Math.abs(b.min.y - m.post.h) < 0.01);
      c = roof ? ROOFC : WALL; }
    lbox(I, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, all(mat, c, b.min.y > 0.01 ? '' : 'b'));
  }

  // ------------------------------------------------------------------ fence posts, Y-arms, barbed wire, gate hazard band
  for (const [x0, z0, x1, z1] of m.fence) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3)), H = m.fenceH, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const nx = alongX ? 0 : 1, nz = alongX ? 1 : 0; // fence normal
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
      lbox(I, x - 0.17, 0, z - 0.17, x + 0.17, H + 0.3, z + 0.17, all('metal', POST)); // chunky post
      lbox(I, x - 0.21, H + 0.3, z - 0.21, x + 0.21, H + 0.42, z + 0.21, all('metal', CAP)); // yellow cap
      for (const s of [-1, 1]) { const f = frame(x, H + 0.38, z, alongX ? 0 : Math.PI / 2, s * 0.6); lbox(f, -0.055, 0, -0.055, 0.055, 0.5, 0.055, all('metal', POST)); }
    }
    // concrete footing along the outside
    lbox(I, Math.min(x0, x1) - 0.15 * nx, 0, Math.min(z0, z1) - 0.15 * nz, Math.max(x0, x1) + 0.15 * nx, 0.35, Math.max(z0, z1) + 0.15 * nz, all('concrete', [0.8, 0.78, 0.74]));
    // barbed wire: coils on HIGH/MEDIUM, two strands on LOW
    const y = H + 0.56, wc: RGB = [0.62, 0.64, 0.6];
    if (Q === 0) { for (const s of [-0.25, 0.25]) { const a: V3 = [x0 + s * nx, y, z0 + s * nz], b: V3 = [x1 + s * nx, y, z1 + s * nz]; quad('metal', a, b, [b[0], y + 0.07, b[2]], [a[0], y + 0.07, a[2]], wc, false); quad('metal', b, a, [a[0], y + 0.07, a[2]], [b[0], y + 0.07, b[2]], wc, false); } }
    else {
      const step = 0.6, rings = Math.floor(len / step), seg = 6, rr = 0.28;
      for (let i = 0; i <= rings; i++) {
        const t = i / Math.max(1, rings), cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t, lean = (i % 2 ? 0.12 : -0.12);
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
          const P = (th: number, w: number): V3 => [cx + nx * Math.cos(th) * rr + (alongX ? lean : 0) + (alongX ? w : 0), y + Math.sin(th) * rr, cz + nz * Math.cos(th) * rr + (alongX ? 0 : lean) + (alongX ? 0 : w)];
          const A = P(a, 0), B2 = P(b, 0), A2 = P(a, 0.07), B3 = P(b, 0.07);
          quad('metal', A, B2, B3, A2, wc, false); quad('metal', A2, B3, B2, A, wc, false);
        }
      }
    }
  }
  { const g = m.gate; // gate pillars: hazard band + lamps; MILITARY OUTPOST board + stars on the fence outside
    for (const x of [g.x0, g.x1]) for (let k = 0; k < 6; k++) { const y = 0.4 + k * 0.25, c: RGB = k % 2 ? [0.12, 0.12, 0.12] : [1.1, 0.82, 0.15]; lbox(I, x - g.pillar / 2 - 0.01, y, g.z - g.pillar / 2 - 0.01, x + g.pillar / 2 + 0.01, y + 0.25, g.z + g.pillar / 2 + 0.01, all('metal', c, 'tb')); }
    const zf = g.z - 0.14;
    lbox(I, -71.2, 0.9, zf - 0.08, -65.6, 3.3, zf, all('metal', [0.3, 0.32, 0.28]));
    label('milSign', 'z', zf - 0.09, -1, -71.0, -65.8, 1.0, 3.2);
    for (const x of [-52.6, -47.6]) label('star', 'z', zf - 0.01, -1, x, x + 1.1, 1.4, 2.5, 0.9);
    // closed boom over part of the gate (solid in the sim): two red/white striped poles, end post with a STOP disc
    const [b0, b1] = g.boom, gz = g.z;
    lbox(I, b0 - 0.05, 0, gz - 0.22, b0 + 0.35, 1.35, gz + 0.22, all('metal', [0.95, 0.2, 0.15])); // pivot housing
    for (const y of [0.55, 1.12]) for (let k = 0; k < 6; k++) {
      const xa = b0 + 0.35 + ((b1 - b0 - 0.5) * k) / 6, xb = b0 + 0.35 + ((b1 - b0 - 0.5) * (k + 1)) / 6;
      lbox(I, xa, y - 0.08, gz - 0.08, xb, y + 0.08, gz + 0.08, all('metal', k % 2 ? [1.2, 1.18, 1.12] : [1.05, 0.2, 0.15]));
    }
    lbox(I, b1 - 0.15, 0, gz - 0.15, b1 + 0.0, 1.3, gz + 0.15, all('metal', CAP)); // end post
    const sy = 1.65, sr = 0.28; // STOP disc on the end post (both sides)
    for (const o of [-1, 1]) for (let k = 0; k < 10; k++) { const a1 = (k / 10) * Math.PI * 2, a2 = ((k + 1) / 10) * Math.PI * 2, X = b1 - 0.075, Z = gz + o * 0.16;
      const P = (aa: number): V3 => [X + Math.cos(aa) * sr, sy + Math.sin(aa) * sr, Z]; const c: RGB = [1.15, 0.22, 0.16];
      if (o < 0) tri('glow', [X, sy, Z], P(a2), P(a1), c); else tri('glow', [X, sy, Z], P(a1), P(a2), c); }
    lbox(I, b1 - 0.11, 1.3, gz - 0.04, b1 - 0.04, sy, gz + 0.04, all('metal', POST));
    for (const o of [-1, 1]) lbox(I, b1 - 0.075 - 0.17, sy - 0.05, gz + o * 0.165 - 0.004, b1 - 0.075 + 0.17, sy + 0.05, gz + o * 0.165 + 0.004, all('glow', [1.25, 1.22, 1.15]));
  }

  // ------------------------------------------------------------------ red / white concrete barriers
  for (const j of m.jerseys) {
    const f = frame(j.x, 0, j.z, j.yaw);
    for (let k = 0; k < 8; k++) {
      const a = -1 + k * 0.25, b = a + 0.25, c: RGB = k % 2 ? [0.95, 0.92, 0.88] : [0.82, 0.2, 0.15];
      lbox(f, a, 0, -0.3, b, 0.22, 0.3, uf('concrete', mul(c, 0.82), 'bwe'));
      lprism(f, 0.22, [a, b, -0.3, 0.3], 0.85, [a, b, -0.12, 0.12], all('concrete', c, k === 0 ? 'eb' : k === 7 ? 'wb' : 'web'));
    }
  }

  // ------------------------------------------------------------------ sandbags: stacked bags in every sandbag wall / ring
  /** Face wound away from ref (front = cross(b - a, d - a)). */
  const oq = (mat: DMat, a: V3, b: V3, c: V3, d: V3, ref: V3, col: RGB) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const cx = (a[0] + b[0] + c[0] + d[0]) / 4 - ref[0], cy = (a[1] + b[1] + c[1] + d[1]) / 4 - ref[1], cz = (a[2] + b[2] + c[2] + d[2]) / 4 - ref[2];
    if (n[0] * cx + n[1] * cy + n[2] * cz < 0) quad(mat, a, d, c, b, col); else quad(mat, a, b, c, d, col);
  };
  /** v1.152.0: a real sandbag — a soft pillow along local x (fat middle, tied-in ends), lying on y in frame f. */
  const pillow = (f: (x: number, y: number, z: number) => V3, L: number, W: number, H: number, y: number, col: RGB) => {
    const nu = Q ? 6 : 4, nv = Q ? 8 : 6, cy = y + H / 2, ring: V3[][] = [];
    for (let i = 0; i <= nu; i++) { const t = i / nu, e = Math.pow(Math.sin(Math.PI * t), 0.45), w = (W / 2) * (0.5 + 0.5 * e), h = (H / 2) * (0.45 + 0.55 * e), x = -L / 2 + L * t;
      const r: V3[] = []; for (let j = 0; j < nv; j++) { const a = (j / nv) * Math.PI * 2, sy = Math.sin(a); r.push(f(x, cy + (sy < 0 ? Math.max(sy, -0.85) : sy) * h, Math.cos(a) * w)); } ring.push(r); }
    const ctr = (x: number): V3 => f(x, cy, 0);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const t = (i + 0.5) / nu, k = 0.92 + 0.08 * Math.sin(Math.PI * t);
      oq('vehicle', ring[i][j], ring[i + 1][j], ring[i + 1][(j + 1) % nv], ring[i][(j + 1) % nv], ctr(-L / 2 + L * t), mul(col, k)); }
    for (const [i, x] of [[0, -L / 2 - 0.05], [nu, L / 2 + 0.05]] as [number, number][]) { const tip = f(x, cy, 0); // tied ends
      for (let j = 0; j < nv; j++) { const a = ring[i][j], b = ring[i][(j + 1) % nv]; oq('vehicle', a, b, tip, tip, ctr(i ? x - 0.3 : x + 0.3), mul(col, 0.84)); } }
  };
  const bagCol = (): RGB => { const k = 0.9 + R() * 0.16, g = R(); return g < 0.2 ? mul([0.86, 0.9, 0.62], k) : mul([1.08, 0.92, 0.62], k); }; // mostly tan, some olive
  const bag = (x0: number, y: number, z0: number, x1: number, z1: number, h: number) => {
    const alongX = x1 - x0 >= z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = Math.max(x1 - x0, z1 - z0) + 0.06;
    const T = Math.min(x1 - x0, z1 - z0), f = frame(cx, 0, cz, alongX ? 0 : Math.PI / 2), j = (R() - 0.5) * 0.05;
    for (const o of T > 0.6 ? [-0.24, 0.24] : [0]) pillow((px, py, pz) => f(px + j, py, pz + o * T), L, (T > 0.6 ? 0.55 : 0.62) * T, h + 0.05, y - 0.02, bagCol());
  };
  const wallBags = (x0: number, z0: number, x1: number, z1: number, H: number) => {
    const alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, rows = Math.round(H / 0.26), n = Math.max(1, Math.round(L / 0.72)), bl = L / n;
    for (let r = 0; r < rows; r++) for (let k = 0; k < n + (r % 2 ? 1 : 0); k++) {
      const off = r % 2 ? -bl / 2 : 0, a = Math.max(0, off + k * bl), b = Math.min(L, off + (k + 1) * bl); if (b - a < 0.15) continue;
      const y = r * (H / rows);
      if (alongX) bag(x0 + a + 0.01, y, z0, x0 + b - 0.01, z1, H / rows + 0.02); else bag(x0, y, z0 + a + 0.01, x1, z0 + b - 0.01, H / rows + 0.02);
    }
  };
  for (const [x0, z0, x1, z1] of m.sandbags) wallBags(x0, z0, x1, z1, 1.3);
  // sandbag rings: courses of bags laid round the circle like bricks (every second course shifted half a bag)
  for (const g of m.rings) {
    const rows = Math.round(g.h / 0.26), bh = g.h / rows, n = 14, half = g.r * Math.sin(Math.PI / n) + 0.06;
    for (let r = 0; r < rows; r++) for (let k = 0; k < n; k++) {
      const a = ((k + 0.5 + (r % 2) * 0.5) / n) * Math.PI * 2, d = Math.atan2(Math.sin(a - g.gap), Math.cos(a - g.gap));
      if (Math.abs(d) < g.gw + 0.3) continue; // bag ends line up with the collision segments at the gap
      const x = g.x + Math.sin(a) * g.r, z = g.z + Math.cos(a) * g.r, f = frame(x, 0, z, a + Math.PI / 2), y = r * bh;
      pillow(f, 2 * half + 0.12, 0.66, bh + 0.06, y - 0.02, bagCol());
    }
  }

  // ------------------------------------------------------------------ military trucks
  const OL: RGB = GRN, OD: RGB = GRN_D, CAN: RGB = [0.8, 0.86, 0.54], GL: RGB = [0.16, 0.22, 0.28], BK: RGB = [0.12, 0.12, 0.11];
  for (const t of m.trucks) {
    const f = frame(t.x, 0, t.z, t.yaw), T = TRUCK, hw = T.hw;
    lbox(f, -0.85, 0.55, -3.8, 0.85, 0.82, 3.7, all('metal', BK)); // chassis
    for (const [z, r] of [[-2.85, 0.55], [-1.6, 0.55], [2.95, 0.55]] as [number, number][]) for (const s of [-1, 1]) C.wheel(f, s * 1.0, r, z, r, 0.36, Q ? 10 : 8);
    // fenders
    for (const [z0, z1] of [[-3.55, -0.95], [2.3, 3.6]]) for (const s of [-1, 1]) lbox(f, s > 0 ? 0.82 : -1.24, 1.08, z0, s > 0 ? 1.24 : -0.82, 1.2, z1, all('vehicle', OD));
    // cargo bed + drop sides + canvas cover with ribs (rolled-up back)
    lbox(f, -hw, 0.82, T.cargo.z0, hw, 1.28, T.cargo.z1, all('vehicle', OL));
    lprism(f, 1.28, [-hw, hw, T.cargo.z0 + 0.15, T.cargo.z1], T.cargo.top, [-hw + 0.18, hw - 0.18, T.cargo.z0 + 0.15, T.cargo.z1], all('vehicle', CAN, 'b'));
    for (let z = T.cargo.z0 + 0.5; z < T.cargo.z1 - 0.2; z += 1.0) lprism(f, 1.28, [-hw - 0.02, hw + 0.02, z - 0.05, z + 0.05], T.cargo.top + 0.02, [-hw + 0.16, hw - 0.16, z - 0.05, z + 0.05], all('vehicle', mul(CAN, 0.72), 'bns'));
    lbox(f, -hw + 0.1, 1.28, T.cargo.z0 + 0.05, hw - 0.1, T.cargo.top - 0.55, T.cargo.z0 + 0.25, all('vehicle', mul(CAN, 0.85))); // rolled flap
    // cab: body, windows, roof; bonnet with grille, lamps, bumper; mirrors; stars on the doors
    lbox(f, -hw + 0.03, 0.82, T.cab.z0, hw - 0.03, T.cab.top, T.cab.z1, all('vehicle', OL));
    lbox(f, -hw + 0.08, T.cab.top, T.cab.z0 + 0.05, hw - 0.08, T.cab.top + 0.06, T.cab.z1 - 0.05, all('vehicle', OD));
    C.panel(f, 'z', T.cab.z1, 1, -hw + 0.18, hw - 0.18, 1.85, 2.6, 'metal', GL);
    for (const s of [-1, 1] as const) { C.panel(f, 'x', s * (hw - 0.03), s, T.cab.z0 + 0.25, T.cab.z1 - 0.3, 1.85, 2.55, 'metal', GL); lbox(f, s * (hw + 0.02), 1.9, T.cab.z1 - 0.1, s * (hw + 0.14), 2.3, T.cab.z1 - 0.02, all('metal', BK)); }
    lprism(f, 0.82, [-1.0, 1.0, T.bonnet.z0, T.bonnet.z1], T.bonnet.top, [-0.94, 0.94, T.bonnet.z0, T.bonnet.z1 - 0.18], all('vehicle', OL));
    C.panel(f, 'z', T.bonnet.z1, 1, -0.7, 0.7, 0.95, 1.65, 'metal', BK);
    for (let k = 0; k < 6; k++) C.panel(f, 'z', T.bonnet.z1 + 0.012, 1, -0.6 + k * 0.22, -0.52 + k * 0.22, 1.0, 1.6, 'metal', [0.3, 0.32, 0.28]);
    for (const s of [-1, 1]) { lbox(f, s * 0.82 - 0.13, 1.25, T.bonnet.z1, s * 0.82 + 0.13, 1.5, T.bonnet.z1 + 0.06, all('metal', BK)); C.panel(f, 'z', T.bonnet.z1 + 0.06, 1, s * 0.82 - 0.1, s * 0.82 + 0.1, 1.28, 1.47, 'glow', [1.3, 1.2, 0.85]); }
    lbox(f, -1.15, 0.6, T.bonnet.z1, 1.15, 0.85, T.bonnet.z1 + 0.18, all('metal', BK)); // bumper
    for (const s of [-1, 1]) { // white star on each door
      const X = s * (hw + 0.015), cz = (T.cab.z0 + T.cab.z1) / 2, cy = 1.35, P = (k: number): V3 => { const r = k % 2 ? 0.13 : 0.32, a = -Math.PI / 2 + (k * Math.PI) / 5; return [X, cy - Math.sin(a) * r, cz + Math.cos(a) * r * s]; };
      for (let k = 0; k < 10; k++) { const ctr = f(X, cy, cz), a = f(...P(k)), b = f(...P(k + 1)); tri('glow', ctr, a, b, [0.92, 0.92, 0.86]); tri('glow', ctr, b, a, [0.92, 0.92, 0.86]); }
    }
  }
  // the tank (v1.148.0): the shared cartoon tank model (render/vehicles/tank.ts); hull + turret are solid (sim)
  C.vehicleGeo({ kind: 'tank', x: m.tank.x, z: m.tank.z, yaw: m.tank.yaw, gun: m.tank.gun, color: [0.5, 0.7, 0.3], rust: 0 });
  // barrels: round, painted (green, a few blue / grey — red + yellow mean 'breakable'), dark hoops + lid
  { let bi = 0; for (const { b, look } of m.vis) if (look === 'barrel') {
    const x = (b.min.x + b.max.x) / 2, z = (b.min.z + b.max.z) / 2, r = (b.max.x - b.min.x) / 2, h = b.max.y, seg = Q ? 12 : 8;
    const col: RGB = bi % 4 === 1 ? [0.55, 0.75, 1.15] : bi % 4 === 3 ? [0.86, 0.9, 0.95] : GRN; bi++; // red/yellow = breakable only
    C.cylV(x, z, 0, h, r, r, seg, 'vehicle', col);
    for (const y of [0.18, h * 0.55]) C.cylV(x, z, y, y + 0.07, r + 0.025, r + 0.025, seg, 'metal', BK);
    for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2; // lid
      tri('vehicle', [x, h, z], [x + Math.cos(a1) * r, h, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, h, z + Math.sin(a0) * r], mul(col, 0.85)); }
    lbox(I, x - 0.06, h, z + r * 0.4, x + 0.06, h + 0.04, z + r * 0.4 + 0.12, all('metal', BK)); // bung
  } }
  for (const j of m.jeeps) C.vehicleGeo({ kind: 'suv', x: j.x, z: j.z, yaw: j.yaw, color: [0.5, 0.7, 0.3], rust: 0.2, pal: 3, civil: true }); // v1.152.0: army jeeps
  // the minibus in the concrete building (shared district vehicle model)
  C.vehicleGeo({ kind: 'van', x: m.hq.van.x, z: m.hq.van.z, yaw: m.hq.van.yaw, color: [0.52, 0.76, 0.34], rust: 0.2, pal: 3 });

  // ------------------------------------------------------------------ towers: braced legs, pyramid roof, searchlight
  for (const t of m.towers) {
    const h = t.half - 0.18;
    // chunky X braces between the legs (two levels per side)
    for (const [ax, az, bx, bz] of [[-h, -h, h, -h], [h, -h, h, h], [h, h, -h, h], [-h, h, -h, -h]]) {
      const alongX = Math.abs(bx - ax) > 0.1, mx = t.x + (ax + bx) / 2, mz = t.z + (az + bz) / 2, L = 2 * h;
      for (const [ya, yb] of [[0.35, 2.3], [2.3, 4.15]]) for (const sgn of [-1, 1]) {
        const ang = Math.atan2(yb - ya, L) * sgn, len = Math.hypot(L, yb - ya) - 0.2, my = (ya + yb) / 2, out = sgn > 0 ? 0.03 : -0.03;
        const f = frame(mx + (alongX ? 0 : out * Math.sign(ax)), my, mz + (alongX ? out * Math.sign(az) : 0), alongX ? 0 : Math.PI / 2, ang);
        lbox(f, -len / 2, -0.07, -0.06, len / 2, 0.07, 0.06, all('metal', POST));
      }
      lbox(I, Math.min(t.x + ax, t.x + bx) - (alongX ? 0 : 0.1), 2.24, Math.min(t.z + az, t.z + bz) - (alongX ? 0.1 : 0), Math.max(t.x + ax, t.x + bx) + (alongX ? 0 : 0.1), 2.38, Math.max(t.z + az, t.z + bz) + (alongX ? 0.1 : 0), all('metal', GRN_D)); // ring beam
    }
    // railing panels: green with a wooden top rail
    for (const { b, look } of m.vis) if (look === 'rail' && Math.abs((b.min.x + b.max.x) / 2 - t.x) < t.half + 0.3 && Math.abs((b.min.z + b.max.z) / 2 - t.z) < t.half + 0.3 && b.min.y > 3) {
      lbox(I, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y - 0.1, b.max.z, all('vehicle', GRN));
      lbox(I, b.min.x - 0.03, b.max.y - 0.1, b.min.z - 0.03, b.max.x + 0.03, b.max.y + 0.02, b.max.z + 0.03, all('wood', [1.0, 0.8, 0.55]));
    }
    // ladder (look only): two yellow rails + rungs
    { const L = t.ladder, top = t.deck - 0.15, isX = L.axis === 'x';
      for (const s2 of [-1, 1]) { const o = s2 * 0.26; if (isX) lbox(I, L.x - 0.06, 0, L.z + o - 0.06, L.x + 0.06, top + 0.9, L.z + o + 0.06, all('metal', CAP)); else lbox(I, L.x + o - 0.06, 0, L.z - 0.06, L.x + o + 0.06, top + 0.9, L.z + 0.06, all('metal', CAP)); }
      for (let y = 0.35; y < top; y += 0.36) { if (isX) lbox(I, L.x - 0.04, y, L.z - 0.2, L.x + 0.04, y + 0.07, L.z + 0.2, all('metal', CAP, '')); else lbox(I, L.x - 0.2, y, L.z - 0.04, L.x + 0.2, y + 0.07, L.z + 0.04, all('metal', CAP, '')); }
    }
    const y0 = t.roof + 0.25, ap: V3 = [t.x, y0 + 1.1, t.z], e = t.half + 0.45, c: RGB = [0.62, 0.86, 0.46];
    const E: V3[] = [[t.x - e, y0, t.z - e], [t.x + e, y0, t.z - e], [t.x + e, y0, t.z + e], [t.x - e, y0, t.z + e]];
    for (let k = 0; k < 4; k++) tri('roof', E[k], E[(k + 1) % 4], ap, c);
    lbox(I, t.x - 0.18, y0 + 1.05, t.z - 0.18, t.x + 0.18, y0 + 1.3, t.z + 0.18, all('metal', CAP)); // roof knob
    lbox(I, t.x + t.half - 0.55, t.deck + 0.92, t.z + t.half - 0.55, t.x + t.half - 0.1, t.deck + 1.3, t.z + t.half - 0.1, all('metal', BK));
    quad('glow', [t.x + t.half - 0.52, t.deck + 0.97, t.z + t.half - 0.08], [t.x + t.half - 0.13, t.deck + 0.97, t.z + t.half - 0.08], [t.x + t.half - 0.13, t.deck + 1.25, t.z + t.half - 0.08], [t.x + t.half - 0.52, t.deck + 1.25, t.z + t.half - 0.08], [1.35, 1.25, 0.9], false);
  }

  // ------------------------------------------------------------------ concrete building: A-3, banner, hazard band, lamps
  { const H = m.hq, zf = H.z0 - H.t / 2 - 0.012;
    label('a3', 'z', zf, -1, -74.7, -71.6, 1.3, 2.8);
    lbox(I, -65.5, H.slab + 2.8, zf - 0.06, -63.7, H.slab + 2.88, zf, all('metal', BK)); // banner rod
    label('banner', 'z', zf - 0.03, -1, -65.4, -63.8, H.slab + 0.35, H.slab + 2.8, 0.95);
    for (let x = H.bay[0]; x < H.bay[1] - 0.01; x += 0.35) { const c: RGB = Math.round((x - H.bay[0]) / 0.35) % 2 ? [0.12, 0.12, 0.12] : [1.1, 0.82, 0.15]; quad('metal', [Math.min(H.bay[1], x + 0.35), H.bayTop, zf], [x, H.bayTop, zf], [x, H.bayTop + 0.3, zf], [Math.min(H.bay[1], x + 0.35), H.bayTop + 0.3, zf], c); }
    for (const x of [H.bay[0] - 0.6, H.bay[1] + 0.6]) { lbox(I, x - 0.2, 3.0, zf - 0.25, x + 0.2, 3.2, zf, all('metal', BK)); quad('glow', [x - 0.17, 2.99, zf - 0.22], [x + 0.17, 2.99, zf - 0.22], [x + 0.17, 2.99, zf - 0.03], [x - 0.17, 2.99, zf - 0.03], [1.35, 1.15, 0.75], false); }
    // inside: wall map + radio screens upstairs (east wall faces west)
    label('map', 'x', H.x1 - H.t / 2 - 0.012, -1, 63.7, 65.6, H.slab + 1.2, H.slab + 2.4, 0.9);
    label('screens', 'x', -59.76, -1, 59.1, 61.1, H.slab + 0.8, H.slab + 1.4, 1.0);
  }
  // command building: COMMAND sign over the door, map inside, radio screens
  { const P = m.post, zf = P.z0 - P.t / 2 - 0.012;
    label('command', 'z', zf, -1, -54.6, -47.8, 2.58, 3.36);
    label('map', 'z', P.z1 - P.t / 2 - 0.012, -1, -56.0, -53.0, 1.2, 2.6, 0.9);
    label('screens', 'z', 51.94, -1, -49.5, -46.5, 0.95, 1.45, 1.0);
  }

  // ------------------------------------------------------------------ inside (v1.120.0): computers, screens, posters
  { const H = m.hq, U = H.slab, zN = H.z1 - H.t / 2, xW = H.x0 + H.t / 2, xE = H.x1 - H.t / 2;
    computer(-61.4, 66.2, U + 0.76, Math.PI); computer(-71.15, 66.2, U + 0.76, Math.PI); // upstairs desks (screens face the room)
    framed('tactical', 'z', zN, -1, -67.5, -64.6, U + 1.0, U + 2.45, [0.22, 0.24, 0.22]); // big tactical screen
    framed('gearPoster', 'x', xW, 1, 59.4, 60.6, U + 1.1, U + 2.9, [0.85, 0.72, 0.45]); // above the stairs
    framed('rocketPoster', 'z', zN, -1, -66.4, -65.2, 1.1, 2.9, [0.85, 0.72, 0.45]); // ground floor
    framed('gearPoster', 'x', xE, -1, 60.0, 61.2, 1.3, 3.1, [0.85, 0.72, 0.45]); // over the workbench
    for (let k = 0; k < 6; k++) lbox(I, -59.78, U + 0.25 + k * 0.08, 59.2 + (k % 3) * 0.08, -59.74, U + 0.3 + k * 0.08, 59.25 + (k % 3) * 0.08, all('glow', k % 2 ? [0.4, 1.4, 0.5] : [1.4, 0.4, 0.3], '')); // rack LEDs
  }
  { const P = m.post, xW = P.x0 + P.t / 2, xE = P.x1 - P.t / 2;
    computer(-55.9, 52.0, 0.76, Math.PI); computer(-51.4, 52.0, 0.76, Math.PI);
    framed('gearPoster', 'x', xW, 1, 49.0, 50.2, 1.0, 2.8, [0.85, 0.72, 0.45]);
    framed('rocketPoster', 'x', xE, -1, 47.6, 48.8, 1.0, 2.8, [0.85, 0.72, 0.45]);
  }
  // ------------------------------------------------------------------ rocket on a trailer (look only, the trailer box is solid)
  { const r = m.rocket, f = frame(r.x, 0, r.z, r.yaw), L = r.len / 2, seg = Q ? 14 : 10, cy = 1.22, R0 = 0.38;
    lbox(f, -0.7, 0.45, -L - 0.1, 0.7, 0.7, L + 0.1, all('vehicle', GRN_D)); // trailer bed
    lbox(f, -0.12, 0.45, -L - 1.0, 0.12, 0.6, -L - 0.1, all('vehicle', GRN_D)); // tow bar
    for (const z of [-L + 0.6, L - 0.9]) for (const s2 of [-1, 1]) C.wheel(f, s2 * 0.78, 0.38, z, 0.38, 0.22, Q ? 10 : 8);
    for (const z of [-L + 1.7, L - 1.4]) lbox(f, -0.45, 0.7, z - 0.15, 0.45, cy - R0 + 0.08, z + 0.15, all('metal', CAP)); // cradles
    hcyl(f, cy, -L + 0.3, L - 1.1, R0, R0, seg, 'vehicle', [1.2, 1.18, 1.12]); // white body
    hcyl(f, cy, -L + 0.6, -L + 0.95, R0 + 0.012, R0 + 0.012, seg, 'vehicle', [1.2, 0.92, 0.3]); // yellow band
    hcyl(f, cy, L - 1.1, L, R0, 0.0, seg, 'vehicle', [1.15, 0.3, 0.22]); // red nose cone
    hcyl(f, cy, -L + 0.05, -L + 0.3, R0 * 0.7, R0, seg, 'metal', BK, [0.16, 0.16, 0.17]); // nozzle (inside drawn too)
    disc(f, cy, -L + 0.3, R0, 0, -1, seg, 'metal', [0.22, 0.2, 0.2]); // closed back of the body, seen through the nozzle
    disc(f, cy, -L + 0.05, R0 * 0.7, R0 * 0.62, -1, seg, 'metal', BK); // nozzle lip
    for (const [z, d] of [[-L + 0.6, -1], [-L + 0.95, 1]] as const) disc(f, cy, z, R0 + 0.012, R0 - 0.002, d, seg, 'vehicle', [1.1, 0.84, 0.28]); // yellow band edges
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, d0 = R0 - 0.02, d1 = R0 + 0.3, P = (d: number, z: number): V3 => f(Math.cos(a) * d, cy + Math.sin(a) * d, z);
      const fc: RGB = [1.15, 0.3, 0.22]; quad('vehicle', P(d0, -L + 0.3), P(d1, -L + 0.3), P(d1, -L + 0.75), P(d0, -L + 1.25), fc); quad('vehicle', P(d0, -L + 1.25), P(d1, -L + 0.75), P(d1, -L + 0.3), P(d0, -L + 0.3), fc); }
  }

  // ------------------------------------------------------------------ roof antenna mast (+ red light) and a satellite dish
  { const H = m.hq, x = H.x1 - 2.2, z = H.z1 - 2.2, y0 = H.top + 0.3, y1 = y0 + 6.5;
    for (const [dx, dz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) lbox(I, x + dx - 0.04, y0, z + dz - 0.04, x + dx + 0.04, y1, z + dz + 0.04, all('metal', [0.45, 0.45, 0.42]));
    for (let y = y0 + 0.8; y < y1; y += 1.1) lbox(I, x - 0.29, y, z - 0.29, x + 0.29, y + 0.05, z + 0.29, all('metal', [0.42, 0.42, 0.4], ''));
    lbox(I, x - 0.12, y1, z - 0.12, x + 0.12, y1 + 0.2, z + 0.12, all('glow', [1.6, 0.2, 0.15], ''));
    const dx = H.x0 + 3, dz = H.z0 + 3, dy = H.top + 1.3;
    lbox(I, dx - 0.08, H.top + 0.3, dz - 0.08, dx + 0.08, dy, dz + 0.08, all('metal', [0.3, 0.3, 0.3]));
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2, Rr = 1.1, Cc: V3 = [dx, dy + 0.55, dz + 0.6];
      quad('metal', Cc, [dx + Math.cos(a) * Rr, dy + 0.55 + Math.sin(a) * Rr, dz], [dx + Math.cos(b) * Rr, dy + 0.55 + Math.sin(b) * Rr, dz], Cc, [0.85, 0.85, 0.82]);
      quad('metal', Cc, [dx + Math.cos(b) * Rr, dy + 0.55 + Math.sin(b) * Rr, dz], [dx + Math.cos(a) * Rr, dy + 0.55 + Math.sin(a) * Rr, dz], Cc, [0.6, 0.6, 0.58]); }
  }

  // ------------------------------------------------------------------ camouflage net (both sides, slight sag)
  for (const n of m.nets) { const ym = n.y - 0.25, xm = (n.x0 + n.x1) / 2, zm = (n.z0 + n.z1) / 2, c: RGB = [0.6, 0.82, 0.4], c2: RGB = [0.44, 0.62, 0.3];
    const P: V3[] = [[n.x0, n.y, n.z0], [n.x1, n.y, n.z0], [n.x1, n.y, n.z1], [n.x0, n.y, n.z1]], Mm: V3 = [xm, ym, zm];
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; quad('vehicle', a, Mm, Mm, b, c); quad('vehicle', b, Mm, Mm, a, c2); }
    // hanging scrim strips along the edges
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; for (let t = 0.05; t < 0.95; t += 0.18) { const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, dx = (b[0] - a[0]) * 0.06, dz = (b[2] - a[2]) * 0.06;
      quad('vehicle', [x, n.y, z], [x + dx, n.y, z + dz], [x + dx, n.y - 0.5, z + dz], [x, n.y - 0.6, z], mul(c, 0.9)); quad('vehicle', [x + dx, n.y, z + dz], [x, n.y, z], [x, n.y - 0.6, z], [x + dx, n.y - 0.5, z + dz], mul(c, 0.7)); } }
  }

  // ================================================================== v1.152.0: cartoon buildings + a lived-in yard
  const topQ = (mat: DMat, f: (x: number, y: number, z: number) => V3, x0: number, z0: number, x1: number, z1: number, y: number, col: RGB) =>
    quad(mat, f(x0, y, z1), f(x1, y, z1), f(x1, y, z0), f(x0, y, z0), col);
  const fan = (mat: DMat, cx: number, cz: number, rr: (a: number) => number, y: number, col: RGB, seg = 14) => {
    for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, r0 = rr(a0), r1 = rr(a1);
      tri(mat, [cx, y, cz], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], col); }
  };
  const ring = (mat: DMat, cx: number, cz: number, r0: number, r1: number, y: number, col: RGB, seg = 28) => {
    for (let k = 0; k < seg; k++) { const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2, P = (r: number, a: number): V3 => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
      quad(mat, P(r0, a1), P(r1, a1), P(r1, a0), P(r0, a0), col); }
  };
  const W1 = (): RGB => { const k = 2.1 + R() * 0.5; return [k, k, k * 0.97]; }, YL: RGB = [2.6, 2.15, 1.0];

  // ------------------------------------------------------------------ ground: concrete aprons, helipad, parking bays, mud, tyre tracks
  { const H = m.hq, P = m.post;
    flat('paving', H.x0 - 1.2, H.z0 - 2.6, H.x1 + 1.0, H.z1 + 0.6, 0.026, [1.12, 1.08, 1.0]);
    flat('paving', P.x0 - 1.0, P.z0 - 1.6, P.x1 + 1.0, P.z1 + 0.8, 0.026, [1.12, 1.08, 1.0]);
    const hp = m.helipad; // helipad: dark disc, white ring, big H, yellow corner lamps
    fan('paint', hp.x, hp.z, () => hp.r, 0.034, [0.62, 0.66, 0.62], 28);
    ring('paint', hp.x, hp.z, hp.r - 0.42, hp.r - 0.16, 0.037, W1());
    for (const [x0, z0, x1, z1] of [[-1.2, -1.5, -0.75, 1.5], [0.75, -1.5, 1.2, 1.5], [-0.75, -0.22, 0.75, 0.22]]) flat('paint', hp.x + x0, hp.z + z0, hp.x + x1, hp.z + z1, 0.039, W1());
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8, x = hp.x + Math.cos(a) * (hp.r + 0.25), z = hp.z + Math.sin(a) * (hp.r + 0.25);
      lbox(I, x - 0.13, 0, z - 0.13, x + 0.13, 0.09, z + 0.13, all('metal', [0.3, 0.32, 0.3])); lbox(I, x - 0.09, 0.09, z - 0.09, x + 0.09, 0.16, z + 0.09, all('glow', [1.6, 1.25, 0.35], 'b')); }
    // parking bays round both trucks (white frame + a yellow stop bar at the nose)
    for (const t of m.trucks) { const f = frame(t.x, 0, t.z, t.yaw), hw = 1.75, z0 = -4.3, z1 = 4.3, w = 0.09;
      for (const sx of [-1, 1]) topQ('paint', f, sx * hw - w, z0, sx * hw + w, z1, 0.036, W1());
      topQ('paint', f, -hw, z0 - w, hw, z0 + w, 0.036, W1()); topQ('paint', f, -hw + 0.3, z1 - 0.25, hw - 0.3, z1, 0.037, YL); }
    // muddy patches (soft blobs) and tyre tracks from the gate to the trucks
    for (const [x, z, r] of [[-58.4, 19.6, 2.2], [-52.6, 24.4, 1.8], [-62.8, 31.6, 1.6], [-70.6, 44.0, 1.5], [-48.2, 36.6, 1.4], [-56.0, 55.0, 1.7]] as [number, number, number][]) {
      const ph = R() * 6; fan('paint', x, z, (a) => r * (0.78 + 0.16 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 5 + ph * 2)), 0.031, [1.22, 0.94, 0.66], 16);
      fan('paint', x + 0.2, z - 0.1, (a) => r * 0.45 * (0.8 + 0.2 * Math.sin(a * 4 + ph)), 0.0325, [0.98, 0.74, 0.52], 12); }
    const track = (pts: [number, number][]) => { for (const off of [-0.85, 0.85]) for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L, o = off, w = 0.17;
      quad('paint', [ax + nx * (o - w), 0.033, az + nz * (o - w)], [bx + nx * (o - w), 0.033, bz + nz * (o - w)], [bx + nx * (o + w), 0.033, bz + nz * (o + w)], [ax + nx * (o + w), 0.033, az + nz * (o + w)], [0.8, 0.74, 0.66]);
      quad('paint', [ax + nx * (o + w), 0.033, az + nz * (o + w)], [bx + nx * (o + w), 0.033, bz + nz * (o + w)], [bx + nx * (o - w), 0.033, bz + nz * (o - w)], [ax + nx * (o - w), 0.033, az + nz * (o - w)], [0.8, 0.74, 0.66]); } };
    track([[-57.6, 14.6], [-57.2, 18.5], [-55.2, 22.0], [-52.6, 24.8]]);
    track([[-56.6, 22.4], [-56.6, 38.0], [-54.8, 47.6], [-55.0, 56.0]]);
    flat('paint', -59.0, 15.05, -55.9, 15.3, 0.036, W1()); // stop line inside the gate
  }

  if (C.vemit) {
    const E0 = C.vemit(I, () => 1), CR = VR.paint(5), GR = VR.paint(3), OL = VR.olive;
    const at = (f: (x: number, y: number, z: number) => V3) => C.vemit!(f, () => 1);
    // ------------------------------------------------------------------ both buildings: cream corners, eaves, base band, green frames, parapet
    const bld = (x0: number, z0: number, x1: number, z1: number, top: number, t: number, roofT: number, over: number, signFront = false) => {
      const o = t / 2 + 0.05;
      for (const [x, z] of [[x0, z0], [x0, z1], [x1, z1], [x1, z0]]) softBar(E0, 'z', x - o - 0.1, 0, z - o - 0.1, x + o + 0.1, top + 0.02, z + o + 0.1, 0.09, 2, CR);
      for (const z of signFront ? [z1] : [z0, z1]) softBar(E0, 'x', x0 + o, top - 0.42, z - o - 0.04, x1 - o, top - 0.02, z + o + 0.04, 0.07, 2, CR);
      for (const x of [x0, x1]) softBar(E0, 'z', x - o - 0.04, top - 0.42, z0 + o, x + o + 0.04, top - 0.02, z1 - o, 0.07, 2, CR);
      // base band (olive), broken by the doors
      const doors = m.openings.filter((q) => q.y0 < 0.01);
      const band = (axis: 'x' | 'z', at2: number, a: number, b: number) => { const gaps = doors.filter((q) => q.axis === axis && Math.abs(q.at - at2) < 0.01).map((q) => [q.a, q.b]).sort((p, q) => p[0] - q[0]); let cur = a;
        for (const [g0, g1] of [...gaps, [b, b]]) { if (g0 - cur > 0.25) { if (axis === 'x') softBar(E0, 'x', cur, 0, at2 - o, g0, 0.55, at2 + o, 0.06, 2, OL); else softBar(E0, 'z', at2 - o, 0, cur, at2 + o, 0.55, g0, 0.06, 2, OL); } cur = Math.max(cur, g1); } };
      band('x', z0, x0 + o + 0.1, x1 - o - 0.1); band('x', z1, x0 + o + 0.1, x1 - o - 0.1); band('z', x0, z0 + o + 0.1, z1 - o - 0.1); band('z', x1, z0 + o + 0.1, z1 - o - 0.1);
      // parapet round the flat roof (green with a cream cap)
      const y = top + roofT, ex0 = x0 - over, ex1 = x1 + over, ez0 = z0 - over, ez1 = z1 + over;
      softBar(E0, 'x', ex0, y, ez0, ex1, y + 0.4, ez0 + 0.28, 0.06, 2, GR); softBar(E0, 'x', ex0, y, ez1 - 0.28, ex1, y + 0.4, ez1, 0.06, 2, GR);
      softBar(E0, 'z', ex0, y, ez0 + 0.28, ex0 + 0.28, y + 0.4, ez1 - 0.28, 0.06, 2, GR); softBar(E0, 'z', ex1 - 0.28, y, ez0 + 0.28, ex1, y + 0.4, ez1 - 0.28, 0.06, 2, GR);
      softBar(E0, 'x', ex0 - 0.03, y + 0.4, ez0 - 0.03, ex1 + 0.03, y + 0.48, ez0 + 0.31, 0.03, 1, CR); softBar(E0, 'x', ex0 - 0.03, y + 0.4, ez1 - 0.31, ex1 + 0.03, y + 0.48, ez1 + 0.03, 0.03, 1, CR);
      softBar(E0, 'z', ex0 - 0.03, y + 0.4, ez0 + 0.31, ex0 + 0.31, y + 0.48, ez1 - 0.31, 0.03, 1, CR); softBar(E0, 'z', ex1 - 0.31, y + 0.4, ez0 + 0.31, ex1 + 0.03, y + 0.48, ez1 - 0.31, 0.03, 1, CR);
    };
    bld(m.hq.x0, m.hq.z0, m.hq.x1, m.hq.z1, m.hq.top, m.hq.t, 0.3, 0.15);
    bld(m.post.x0, m.post.z0, m.post.x1, m.post.z1, m.post.h, m.post.t, 0.35, 0.2, true); // front: the COMMAND sign
    // first-floor line on the two-storey building
    { const H = m.hq, o = H.t / 2 + 0.05; for (const z of [H.z0, H.z1]) softBar(E0, 'x', H.x0 + o, H.floor - 0.05, z - o - 0.03, H.x1 - o, H.floor + 0.3, z + o + 0.03, 0.05, 2, CR);
      for (const x of [H.x0, H.x1]) softBar(E0, 'z', x - o - 0.03, H.floor - 0.05, H.z0 + o, x + o + 0.03, H.floor + 0.3, H.z1 - o, 0.05, 2, CR); }
    // green frames round every door + window (and a cream sill under the windows)
    for (const q of m.openings) { const t = q.at > m.post.z0 - 1 && q.at < m.post.z0 + 1 && q.axis === 'x' ? m.post.t : m.hq.t, o = t / 2 + 0.07, w = 0.17;
      if (q.axis === 'x') { for (const x of [q.a - w, q.b]) softBar(E0, 'z', x, q.y0, q.at - o, x + w, q.y1 + w, q.at + o, 0.05, 2, GR);
        softBar(E0, 'x', q.a - w, q.y1, q.at - o, q.b + w, q.y1 + w, q.at + o, 0.05, 2, GR);
        if (q.y0 > 0.01) softBar(E0, 'x', q.a - w - 0.06, q.y0 - 0.14, q.at - o - 0.06, q.b + w + 0.06, q.y0, q.at + o + 0.06, 0.04, 2, CR); }
      else { for (const z of [q.a - w, q.b]) softBar(E0, 'x', q.at - o, q.y0, z, q.at + o, q.y1 + w, z + w, 0.05, 2, GR);
        softBar(E0, 'z', q.at - o, q.y1, q.a - w, q.at + o, q.y1 + w, q.b + w, 0.05, 2, GR);
        if (q.y0 > 0.01) softBar(E0, 'z', q.at - o - 0.06, q.y0 - 0.14, q.a - w - 0.06, q.at + o + 0.06, q.y0, q.b + w + 0.06, 0.04, 2, CR); } }
    // roof units
    for (const [x, z, y, w, l] of [[-48.4, 46.8, m.post.h + 0.35, 1.3, 1.0], [-53.6, 51.0, m.post.h + 0.35, 1.0, 0.9], [-62.0, 56.0, m.hq.top + 0.3, 1.4, 1.1]] as number[][]) acGeo(through(E0, (p) => [p[0] + x, p[1] + y, p[2] + z]), w, l, 0.7);

    // ------------------------------------------------------------------ checkpoint booth
    { const b = m.booth, Wb: RGB = WALL;
      lbox(I, b.x0, 0, b.z0, b.x1, 1.0, b.z1, all('concrete', Wb));
      lbox(I, b.x0 + 0.06, 1.0, b.z0 + 0.06, b.x1 - 0.06, 2.2, b.z1 - 0.06, all('metal', [0.42, 0.62, 0.78], 'b')); // glass band
      lbox(I, b.x0, 2.2, b.z0, b.x1, b.h, b.z1, all('concrete', Wb, 'b'));
      for (const [x, z] of [[b.x0, b.z0], [b.x0, b.z1], [b.x1, b.z1], [b.x1, b.z0]]) softBar(E0, 'z', x - 0.12, 0, z - 0.12, x + 0.12, b.h, z + 0.12, 0.06, 2, GR);
      softBar(E0, 'x', b.x0 - 0.35, b.h, b.z0 - 0.35, b.x1 + 0.35, b.h + 0.22, b.z1 + 0.35, 0.08, 2, GR); // roof overhang
      for (let k = 0; k < 8; k++) { const x0 = b.x0 + ((b.x1 - b.x0) * k) / 8, x1 = b.x0 + ((b.x1 - b.x0) * (k + 1)) / 8, c: RGB = k % 2 ? [0.12, 0.12, 0.12] : [1.1, 0.82, 0.15];
        quad('metal', [x1, 2.3, b.z0 - 0.011], [x0, 2.3, b.z0 - 0.011], [x0, 2.58, b.z0 - 0.011], [x1, 2.58, b.z0 - 0.011], c); }
      softBar(E0, 'x', b.x0 + 0.2, 1.0, b.z0 - 0.12, b.x1 - 0.2, 1.08, b.z0 + 0.02, 0.03, 1, CR); // counter ledge
      panel(I, 'z', b.z1, 1, b.x0 + 0.5, b.x0 + 1.4, 0, 2.1, 'metal', [0.36, 0.5, 0.3]); // door (yard side)
      label('star', 'x', b.x1 + 0.012, 1, b.z0 + 0.7, b.z0 + 1.7, 0.15, 0.95, 0.95);
      lbox(I, b.x1 - 0.5, b.h + 0.22, b.z0 + 0.3, b.x1 - 0.2, b.h + 0.55, b.z0 + 0.6, all('metal', BK)); // roof lamp
      quad('glow', [b.x1 - 0.48, b.h + 0.26, b.z0 + 0.29], [b.x1 - 0.22, b.h + 0.26, b.z0 + 0.29], [b.x1 - 0.22, b.h + 0.52, b.z0 + 0.29], [b.x1 - 0.48, b.h + 0.52, b.z0 + 0.29], [1.4, 1.25, 0.85], false); }

    // ------------------------------------------------------------------ army tents (A-frame canvas, door flap, guy ropes)
    for (const t of m.tents) {
      const f = frame(t.x, 0, t.z, t.yaw), hw = t.w / 2, hl = t.l / 2, wy = 0.95, cv: RGB = [0.78, 0.9, 0.52], cd: RGB = mul(cv, 0.86), ref = f(0, t.h * 0.4, 0);
      for (const s2 of [-1, 1]) { oq('vehicle', f(s2 * hw, 0, -hl), f(s2 * hw, 0, hl), f(s2 * hw, wy, hl), f(s2 * hw, wy, -hl), ref, cd); // low side walls
        oq('vehicle', f(s2 * hw, wy, -hl), f(s2 * hw, wy, hl), f(0, t.h, hl), f(0, t.h, -hl), ref, cv); } // roof slopes
      for (const s3 of [-1, 1]) { const z = s3 * hl; oq('vehicle', f(-hw, 0, z), f(hw, 0, z), f(hw, wy, z), f(-hw, wy, z), ref, cd); oq('vehicle', f(-hw, wy, z), f(hw, wy, z), f(0, t.h, z), f(0, t.h, z), ref, cd); }
      // door: dark opening + rolled-up flap on the +z end
      const dz = hl + 0.015; oq('vehicle', f(-0.5, 0, dz), f(0.5, 0, dz), f(0.38, 1.75, dz), f(-0.38, 1.75, dz), f(0, 1, 0), [0.28, 0.3, 0.22]);
      const Ef = at(f); softBar(Ef, 'x', -0.6, 1.72, hl - 0.02, 0.6, 1.92, hl + 0.18, 0.09, 2, OL);
      softBar(Ef, 'z', -0.06, t.h - 0.04, -hl - 0.25, 0.06, t.h + 0.08, hl + 0.25, 0.03, 1, VR.dark); // ridge pole
      for (const s3 of [-1, 1]) softBar(Ef, 'z', -0.05, 0, s3 * (hl + 0.2) - 0.05, 0.05, t.h + 0.05, s3 * (hl + 0.2) + 0.05, 0.02, 1, VR.dark); // end poles
      for (const s2 of [-1, 1]) for (const z of [-hl + 0.4, hl - 0.4]) { const a = f(s2 * hw, wy, z), b = f(s2 * (hw + 0.9), 0.02, z); // guy ropes + pegs
        quad('metal', a, b, [b[0], b[1] + 0.03, b[2]], [a[0], a[1] + 0.03, a[2]], [0.85, 0.78, 0.6], false); quad('metal', b, a, [a[0], a[1] + 0.03, a[2]], [b[0], b[1] + 0.03, b[2]], [0.85, 0.78, 0.6], false);
        lbox(I, b[0] - 0.03, 0, b[2] - 0.03, b[0] + 0.03, 0.16, b[2] + 0.03, all('wood', [1, 0.8, 0.55])); }
    }

    // ------------------------------------------------------------------ anti-tank hedgehogs (three crossed rusty beams)
    for (const h of m.hedgehogs) for (let k = 0; k < 3; k++) {
      const f = frame(h.x, 0.6, h.z, h.yaw + (k * Math.PI) / 3, k % 2 ? 0.7 : -0.7);
      lbox(f, -0.86, -0.07, -0.07, 0.86, 0.07, 0.07, all('metal', k === 1 ? [0.72, 0.46, 0.3] : [0.62, 0.42, 0.3], ''));
    }

    // ------------------------------------------------------------------ flag pole + waving green flag with a star
    { const F = m.flag; C.cylV(F.x, F.z, 0, F.h, 0.07, 0.05, 8, 'metal', [1.1, 1.1, 1.05]); C.cylV(F.x, F.z, 0, 0.35, 0.28, 0.24, 10, 'concrete', WALL);
      lbox(I, F.x - 0.11, F.h, F.z - 0.11, F.x + 0.11, F.h + 0.2, F.z + 0.11, all('metal', CAP));
      const fw = 1.9, fh = 1.15, y1 = F.h - 0.15, n = 6, P = (u: number, v: number): V3 => [F.x + 0.08 + u * fw, y1 - v * fh, F.z + Math.sin(u * 5.5) * 0.16 * u];
      for (let i = 0; i < n; i++) { const u0 = i / n, u1 = (i + 1) / n, c: RGB = i % 2 ? [0.42, 0.72, 0.3] : [0.46, 0.78, 0.32];
        quad('vehicle', P(u0, 1), P(u1, 1), P(u1, 0), P(u0, 0), c); quad('vehicle', P(u1, 1), P(u0, 1), P(u0, 0), P(u1, 0), mul(c, 0.85)); }
      const s0 = P(0.35, 0.25), s1 = P(0.65, 0.75); quadUV('label', [s1[0], s1[1], s0[2] + 0.02], [s0[0], s1[1], s0[2] + 0.02], [s0[0], s0[1], s0[2] + 0.02], [s1[0], s0[1], s0[2] + 0.02], LBL.star, [1.05, 1.05, 1.05]); }

    // ------------------------------------------------------------------ shooting targets on the north side
    for (const t of m.targets) { const f = frame(t.x, 0, t.z, t.yaw), Ef = at(f);
      for (const x of [-0.5, 0.5]) softBar(Ef, 'z', x - 0.05, 0, -0.05, x + 0.05, 1.85, 0.05, 0.02, 1, VR.dark);
      lbox(f, -0.62, 0.55, -0.06, 0.62, 1.85, 0.03, all('wood', [1.05, 0.88, 0.62]));
      const cy = 1.2, Z = 0.045; for (const [r0, c] of [[0.55, [1.6, 1.6, 1.55]], [0.42, [1.4, 0.28, 0.22]], [0.29, [1.6, 1.6, 1.55]], [0.16, [1.4, 0.28, 0.22]]] as [number, RGB][]) {
        const z = Z + (0.55 - r0) * 0.02; for (let k = 0; k < 16; k++) { const a0 = (k / 16) * Math.PI * 2, a1 = ((k + 1) / 16) * Math.PI * 2;
          tri('glow', f(0, cy, z), f(Math.cos(a0) * r0, cy + Math.sin(a0) * r0, z), f(Math.cos(a1) * r0, cy + Math.sin(a1) * r0, z), c); } } }

    // ------------------------------------------------------------------ jerry cans, ammo cases, sack pallets
    for (const c of m.cans) { const f = frame(c.x, 0, c.z, c.yaw);
      for (let i = 0; i < c.n; i++) { const x = -c.n * 0.1 + 0.1 + i * 0.2, Ef = at((px, py, pz) => f(px + x, py, pz));
        softBar(Ef, 'z', -0.085, 0, -0.24, 0.085, 0.44, 0.24, 0.04, 2, i % 3 === 1 ? OL : GR);
        softBar(Ef, 'z', -0.03, 0.44, -0.16, 0.03, 0.5, 0.12, 0.02, 1, VR.dark); vcyl(Ef, 0, 0.18, 0.42, 0.5, 0.03, 6, VR.dark, VR.dark); } }
    for (const a of m.ammo) { const f = frame(a.x, 0, a.z, a.yaw);
      for (let i = 0; i < a.n; i++) caseGeo(at((px, py, pz) => f(pz + (i % 2 ? 0.02 : -0.02), py + i * 0.42, -px)), 0.56, 0.98, 0.4, true); }
    for (const k of m.sacks) { for (let L2 = 0; L2 < k.n; L2++) { const turn = L2 % 2 === 1; for (const o of [-0.26, 0.26]) {
      const f = frame(k.x + (turn ? o : 0), 0, k.z + (turn ? 0 : o), k.yaw + (turn ? Math.PI / 2 : 0));
      pillow(f, 1.12, 0.5, 0.26, 0.15 + L2 * 0.24, R() < 0.5 ? [1.18, 1.12, 0.98] : [1.1, 0.96, 0.7]); } } }

    // ------------------------------------------------------------------ fuel tank on saddles
    { const F = m.fuel, f = frame(F.x, 0, F.z, F.yaw), cy = 0.55 + F.r, L = F.len / 2, seg = Q ? 16 : 10;
      hcyl(f, cy, -L, L, F.r, F.r, seg, 'vehicle', [1.18, 1.16, 1.08]);
      for (const z of [-L, L]) disc(f, cy, z, F.r, 0, z < 0 ? -1 : 1, seg, 'vehicle', [1.08, 1.06, 0.98]);
      hcyl(f, cy, -0.35, 0.35, F.r + 0.012, F.r + 0.012, seg, 'vehicle', [0.5, 0.8, 0.36]); // green band
      const Ef = at(f);
      for (const z of [-L + 0.7, L - 0.7]) { softBar(Ef, 'x', -F.r * 0.85, 0, z - 0.18, F.r * 0.85, 0.75, z + 0.18, 0.05, 2, GR); }
      vcyl(Ef, 0, -L + 0.9, cy + F.r - 0.05, cy + F.r + 0.18, 0.2, 10, VR.dark, VR.dark); // hatch
      tubePath(Ef, [[F.r * 0.8, 0.3, L - 0.2], [F.r * 0.8, 0.3, L + 0.3], [F.r * 0.8, 0.05, L + 0.45]], 0.05, 6, VR.dark); // hose
      for (const s2 of [-1, 1] as const) { const X = s2 * (F.r + 0.006); const a = f(X, cy - 0.28, -0.95), b = f(X, cy - 0.28, 0.95), c2 = f(X, cy + 0.2, 0.95), d = f(X, cy + 0.2, -0.95);
        if (s2 > 0) quadUV('label', a, b, c2, d, LBL.fuelTank, [1.05, 1.05, 1.05]); else quadUV('label', b, a, d, c2, LBL.fuelTank, [1.05, 1.05, 1.05]); } }

    // ------------------------------------------------------------------ flood lights: concrete foot, green pole, lamp bar aimed at the yard
    for (const [x, z] of m.lights) { const yaw = Math.atan2(-61 - x, 43 - z), f = frame(x, 0, z, yaw), Ef = at(f);
      C.cylV(x, z, 0, 0.4, 0.32, 0.28, 10, 'concrete', WALL); C.cylV(x, z, 0.4, 6.2, 0.11, 0.08, 8, 'metal', POST);
      softBar(Ef, 'x', -0.75, 6.15, -0.12, 0.75, 6.3, 0.12, 0.04, 1, VR.dark);
      for (const lx of [-0.5, 0, 0.5]) { softBar(Ef, 'x', lx - 0.2, 6.3, -0.05, lx + 0.2, 6.7, 0.25, 0.05, 2, VR.dark);
        const a = f(lx - 0.16, 6.34, 0.255), b = f(lx + 0.16, 6.34, 0.255), c2 = f(lx + 0.16, 6.66, 0.255), d = f(lx - 0.16, 6.66, 0.255); quad('glow', b, a, d, c2, [1.6, 1.45, 1.0], false); } }
  }
}
