// Abandoned repair garage (area 4) geometry — pure (no Babylon), emitted into the outdoor district's buffers, so it
// adds no draw calls of its own beyond the shared materials (corrugated walls, roof sheets, garage concrete,
// container, chain-link fence). Built from the Garage spec in sim/garage.ts (which also holds the collision).
// Light is baked into vertex colours: outside = the district's sky/sun shading + warm pools under the flood lights
// and door lamps; inside = dim ambient + warm pools under the ceiling lamps + daylight from the open bays.
import { shade } from '../surroundings/layout';
import type { DMat } from '../district/layout';
import { LBL, type LabelKey } from '../crash/atlas';
import type { Garage } from '../../sim/garage';
import type { VEmit } from '../vehicles/geo';
import { softBar } from '../vehicles/geo';
import { VR } from '../vehicles/regions';
import { tubePath, drumGeo, tyreStack, forkliftGeo } from '../vehicles/props';

type V3 = [number, number, number];
type RGB = [number, number, number];
type Face = { m: DMat; c: RGB; u?: boolean } | null;
type XF = (x: number, y: number, z: number) => V3;
/** Emitters handed over by buildDistrictGeo (same buffers, same winding: counter-clockwise seen from outside). */
export interface GeoCtx {
  quad: (m: DMat, a: V3, b: V3, c: V3, d: V3, col: RGB, lit?: boolean) => void;
  tri: (m: DMat, a: V3, b: V3, c: V3, col: RGB) => void;
  quadUV: (m: DMat, a: V3, b: V3, c: V3, d: V3, uv: [number, number, number, number], col?: RGB) => void;
  quadV: (m: DMat, a: V3, b: V3, c: V3, d: V3, cols: RGB[]) => void;
  flat: (m: DMat, x0: number, z0: number, x1: number, z1: number, y: number, col: RGB) => void;
  flatR: (m: DMat, x: number, z: number, hw: number, hl: number, yaw: number, y: number, col: RGB) => void;
  lbox: (xf: XF, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: Record<string, Face>) => void;
  lprism: (xf: XF, y0: number, b: number[], y1: number, t: number[], faces: Record<string, Face>) => void;
  all: (m: DMat, c: RGB, skip?: string) => Record<string, Face>;
  frame: (x: number, y: number, z: number, yaw: number, roll?: number, pitch?: number) => XF;
  panel: (xf: XF, axis: 'x' | 'z', at: number, out: 1 | -1, a0: number, a1: number, y0: number, y1: number, m: DMat, c: RGB) => void;
  wheel: (xf: XF, cx: number, cy: number, cz: number, r: number, w: number, seg?: number) => void;
  cylV: (x: number, z: number, y0: number, y1: number, r0: number, r1: number, seg: number, m: DMat, col: RGB) => void;
  vehicleGeo: (v: any) => void;
  propGeo: (p: any) => void;
  R: () => number;
  quality: 0 | 1 | 2;
  /** v1.151.0: rounded atlas pieces (vehicle atlas) in a local frame */
  vemit?: (xf: XF, g: (ly: number) => number) => VEmit;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mul = (c: RGB, k: RGB | number): RGB => (typeof k === 'number' ? [c[0] * k, c[1] * k, c[2] * k] : [c[0] * k[0], c[1] * k[1], c[2] * k[2]]);
const I: XF = (x, y, z) => [x, y, z];

export function garageGeo(g: Garage, C: GeoCtx) {
  const { quad, tri, quadUV, quadV, flatR, lbox, all, frame, cylV, R } = C;
  const H = g.hall, O = g.office, Q = C.quality;
  const Y0 = 0.025; // yard concrete level (above the ground, below the pavements)

  // ------------------------------------------------------------------ baked light
  const WARM: RGB = [1.0, 0.7, 0.4];
  const officeLamp: V3 = [(O.x0 + O.x1) / 2, O.h - 0.3, (O.z0 + O.z1) / 2];
  // outside: floods, two lamps over the bays, one over the office door
  const outLamps: [V3, number][] = [
    ...g.floods.map((f) => [[f.x + Math.sin(f.yaw) * 0.8, 6.0, f.z + Math.cos(f.yaw) * 0.8] as V3, 1.1] as [V3, number]),
    [[58.6, 5.3, H.z1 + 0.5], 0.8], [[69.4, 5.3, H.z1 + 0.5], 0.8], [[75.3, 3.0, O.z1 + 0.6], 0.55],
  ];
  const lightOut = (p: V3, n: V3): RGB => {
    const s = shade(n, p[1]); let w = 0;
    for (const [l, k] of outLamps) { const d = sub(l, p), dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], f = Math.max(0, (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / Math.sqrt(dd)); w += k * f * Math.exp(-dd / 46); }
    return [s + w * WARM[0], s + w * WARM[1], s + w * WARM[2]];
  };
  const inOffice = (p: V3) => p[0] > O.x0 + 0.05 && p[2] > O.z0 - 0.05 && p[2] < O.z1 + 0.05;
  const lightIn = (p: V3, n: V3): RGB => {
    let w = 0, amb = 0.2;
    const lamps: V3[] = inOffice(p) ? [officeLamp] : g.lamps;
    for (const l of lamps) { const d = sub(l, p), dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], f = 0.35 + 0.65 * Math.max(0, (n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / Math.sqrt(dd)); w += 1.25 * f * Math.exp(-dd / 16); }
    if (!inOffice(p)) { const day = Math.max(0, 1 - (H.z1 - p[2]) / 7); amb += 0.22 * day; } // daylight through the open bays
    if (p[1] > H.eave - 0.3) amb *= 0.8;
    return [amb * 0.95 + w * WARM[0], amb * 0.97 + w * WARM[1], amb * 1.05 + w * WARM[2]];
  };
  /** Face from corner a with edges ab, ad, subdivided ~every `cell` m so light pools show; mode in/out. */
  const face = (m: DMat, a: V3, b: V3, d: V3, col: RGB, mode: 'in' | 'out', cell = 1.4) => {
    const e1 = sub(b, a), e2 = sub(d, a), n = norm(cross(e1, e2));
    const nu = Math.max(1, Math.min(14, Math.round(Math.hypot(...e1) / cell))), nv = Math.max(1, Math.min(14, Math.round(Math.hypot(...e2) / cell)));
    const P = (i: number, j: number): V3 => [a[0] + (e1[0] * i) / nu + (e2[0] * j) / nv, a[1] + (e1[1] * i) / nu + (e2[1] * j) / nv, a[2] + (e1[2] * i) / nu + (e2[2] * j) / nv];
    const L = (p: V3) => mul(col, mode === 'in' ? lightIn(p, n) : lightOut(p, n));
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const p0 = P(i, j), p1 = P(i + 1, j), p2 = P(i + 1, j + 1), p3 = P(i, j + 1);
      quadV(m, p0, p1, p2, p3, [L(p0), L(p1), L(p2), L(p3)]);
    }
  };
  type Side = 's' | 'n' | 'w' | 'e' | 't' | 'b';
  type FS = { m: DMat; c: RGB; mode: 'in' | 'out' } | null;
  /** Axis-aligned box with lit faces (faces given per side; missing = not drawn). */
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, f: Partial<Record<Side, FS>>, cell = 1.4) => {
    const F: Record<Side, [V3, V3, V3]> = {
      s: [[x1, y0, z0], [x0, y0, z0], [x1, y1, z0]], n: [[x0, y0, z1], [x1, y0, z1], [x0, y1, z1]],
      w: [[x0, y0, z0], [x0, y0, z1], [x0, y1, z0]], e: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z1]],
      t: [[x0, y1, z1], [x1, y1, z1], [x0, y1, z0]], b: [[x0, y0, z0], [x1, y0, z0], [x0, y0, z1]],
    };
    for (const k of Object.keys(f) as Side[]) { const s = f[k]; if (s) face(s.m, F[k][0], F[k][1], F[k][2], s.c, s.mode, cell); }
  };
  /** Simple object inside (single light value at its centre, unlit faces). */
  const inCol = (c: RGB, x: number, y: number, z: number): RGB => mul(c, lightIn([x, y, z], [0, 1, 0]));
  const uf = (m: DMat, c: RGB, skip = 'b') => { const o = all(m, c, skip); for (const k in o) if (o[k]) o[k] = { ...o[k]!, u: true }; return o; };
  const inBox = (m: DMat, c: RGB, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b') =>
    lbox(I, x0, y0, z0, x1, y1, z1, uf(m, inCol(c, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), skip));
  const inside = (x: number, z: number) => x > H.x0 && x < O.x1 && z > H.z0 && z < H.z1 && (x < H.x1 || z > O.z0);
  /** Label quad facing ±x / ±z on a plane, a..b along the plane, y range; light = in/out at its centre. */
  const label = (k: LabelKey, axis: 'x' | 'z', at: number, out: 1 | -1, a: number, b: number, y0: number, y1: number, mode: 'in' | 'out' | 'self' = 'self', k2 = 1) => {
    const n: V3 = axis === 'x' ? [out, 0, 0] : [0, 0, out], cx = axis === 'x' ? at : (a + b) / 2, cz = axis === 'x' ? (a + b) / 2 : at;
    const l = mode === 'self' ? [k2, k2, k2] as RGB : mul(mode === 'in' ? lightIn([cx, (y0 + y1) / 2, cz], n) : lightOut([cx, (y0 + y1) / 2, cz], n), k2);
    if (axis === 'z') { // plane z = at; a/b = x
      if (out > 0) quadUV('label', [a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at], LBL[k], l);
      else quadUV('label', [b, y0, at], [a, y0, at], [a, y1, at], [b, y1, at], LBL[k], l);
    } else { // plane x = at; a/b = z
      if (out > 0) quadUV('label', [at, y0, b], [at, y0, a], [at, y1, a], [at, y1, b], LBL[k], l);
      else quadUV('label', [at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a], LBL[k], l);
    }
  };

  // ------------------------------------------------------------------ colours
  // v1.151.0 (Dainis: same cartoon world as Warehouse 1 + 2): painted teal walls, warm cream inside, a red-orange roof
  const WALL: RGB = [0.55, 0.95, 1.1], WALL_IN: RGB = [1.0, 0.95, 0.86], ROOF: RGB = [1.25, 0.62, 0.42], CON: RGB = [1.08, 1.0, 0.88];
  const STEEL: RGB = [1.05, 0.98, 0.86], DARK: RGB = [0.16, 0.16, 0.17], YEL: RGB = [1.15, 0.82, 0.12], BLUE: RGB = [0.18, 0.36, 0.82];
  const RED: RGB = [0.7, 0.13, 0.1], WOOD: RGB = [0.95, 0.82, 0.62], OLIVE: RGB = [0.4, 0.45, 0.3];

  // ------------------------------------------------------------------ yard concrete (+ stains, puddles, kerb)
  { const [x0, z0, x1, z1] = g.yard, S: RGB = [1.02, 0.95, 0.84];
    const yardRect = (a: number, b: number, c: number, d: number) => face('gfloor', [a, Y0, d], [c, Y0, d], [a, Y0, b], S, 'out', 2.2);
    yardRect(x0, H.z1, x1, z1); yardRect(x0, z0, x1, H.z0); yardRect(x0, H.z0, H.x0, H.z1);
    yardRect(H.x1, H.z0, x1, O.z0); // east strip behind the office
    lbox(I, x0, 0, z0, x1, Y0, z1, { s: { m: 'concrete', c: CON }, n: { m: 'concrete', c: CON }, w: { m: 'concrete', c: CON }, e: { m: 'concrete', c: CON }, t: null, b: null });
  }

  // ------------------------------------------------------------------ hall + office walls
  const hallC: [number, number] = [(H.x0 + H.x1) / 2, (H.z0 + H.z1) / 2];
  for (const w of g.walls) {
    const isOffice = w.h < H.eave, t = w.t / 2, lo = Math.min(w.a, w.b), hi = Math.max(w.a, w.b);
    const shared = w.axis === 'z' && Math.abs(w.at - H.x1) < 0.01; // hall/office wall: inside on both sides
    const pieces: [number, number, number, number][] = []; // a, b, y0, y1
    let cur = lo;
    for (const [s, e, top] of [...w.gaps].sort((p, q) => p[0] - q[0])) { pieces.push([cur, s, 0, w.h]); pieces.push([s, e, top, w.h]); cur = e; }
    pieces.push([cur, hi, 0, w.h]);
    for (const [a, b, y0, y1] of pieces) {
      if (b - a < 0.02) continue;
      const lower = shared && a < O.z0 - 0.01 ? Math.min(b, O.z0) : a; // the part of the shared wall south of the office faces the yard
      const outerOf = (sideSign: number) => {
        if (shared) return false;
        if (w.axis === 'x') return isOffice ? (sideSign > 0 ? w.at >= O.z1 - 0.01 : w.at <= O.z0 + 0.01) : (sideSign > 0 ? w.at > hallC[1] : w.at < hallC[1]);
        return isOffice ? sideSign > 0 : (sideSign > 0 ? w.at > hallC[0] : w.at < hallC[0]);
      };
      const fs = (sg: number): FS => (outerOf(sg) ? { m: 'corr', c: WALL, mode: 'out' } : { m: 'corr', c: WALL_IN, mode: 'in' });
      const ends: FS = { m: 'metal', c: [0.55, 0.52, 0.5], mode: y0 > 0 ? 'in' : 'out' };
      if (w.axis === 'x') box(a, y0, w.at - t, b, y1, w.at + t, { s: fs(-1), n: fs(1), w: ends, e: ends, t: { m: 'metal', c: STEEL, mode: 'out' }, b: y0 > 0 ? ends : null });
      else if (shared && lower > a) { // south part of the shared wall: yard on its east side
        box(w.at - t, y0, a, w.at + t, y1, lower, { w: { m: 'corr', c: WALL_IN, mode: 'in' }, e: { m: 'corr', c: WALL, mode: 'out' }, s: ends, n: null, t: { m: 'metal', c: STEEL, mode: 'out' } });
        if (b > lower) box(w.at - t, y0, lower, w.at + t, y1, b, { w: fs(-1), e: fs(1), s: null, n: ends, t: { m: 'metal', c: STEEL, mode: 'in' }, b: y0 > 0 ? ends : null });
      } else box(w.at - t, y0, a, w.at + t, y1, b, { w: fs(-1), e: fs(1), s: ends, n: ends, t: { m: 'metal', c: STEEL, mode: 'out' }, b: y0 > 0 ? ends : null });
    }
  }
  // the shared wall above the office roof (office h → eave) faces the yard on the east
  // (it is part of the hall wall run, already drawn with an 'in' east face only where the office is; add the outside skin up there)
  face('corr', [H.x1 + 0.18, O.h, O.z1], [H.x1 + 0.18, O.h, O.z0], [H.x1 + 0.18, H.eave, O.z1], WALL, 'out');
  // gables (north + south) above the eave
  for (const [z, out] of [[H.z1 + H.t / 2, 1], [H.z0 - H.t / 2, -1]] as [number, 1 | -1][]) {
    const A: V3 = [H.x0, H.eave, z], B2: V3 = [H.x1, H.eave, z], T: V3 = [(H.x0 + H.x1) / 2, H.ridge, z];
    const ci = mul(WALL_IN, lightIn([hallC[0], H.eave, z], [0, 0, -out])), co = mul(WALL, lightOut([hallC[0], H.eave + 0.6, z], [0, 0, out]));
    if (out > 0) tri('corr', B2, T, A, WALL); else tri('corr', A, T, B2, WALL); void co;
    const zi = z - out * H.t; // inner skin (a degenerate quad = one triangle facing into the hall)
    if (out > 0) { const Ai: V3 = [H.x0, H.eave, zi], Bi: V3 = [H.x1, H.eave, zi], Ti: V3 = [T[0], H.ridge, zi]; quadV('corr', Ai, Ti, Ti, Bi, [ci, ci, ci, ci]); }
    else { const Ai: V3 = [H.x0, H.eave, zi], Bi: V3 = [H.x1, H.eave, zi], Ti: V3 = [T[0], H.ridge, zi]; quadV('corr', Bi, Ti, Ti, Ai, [ci, ci, ci, ci]); }
  }
  // concrete plinth along the outside of the hall + office
  { const p = 0.05, h = 0.45;
    for (const [x0, z0, x1, z1] of [[H.x0 - H.t / 2 - p, H.z0 - H.t / 2 - p, H.x1, H.z0 - H.t / 2], [H.x0 - H.t / 2 - p, H.z0 - H.t / 2, H.x0 - H.t / 2, H.z1 + H.t / 2 + p]] as number[][])
      box(x0, Y0, z0, x1, h, z1, { s: { m: 'concrete', c: CON, mode: 'out' }, n: { m: 'concrete', c: CON, mode: 'out' }, w: { m: 'concrete', c: CON, mode: 'out' }, e: { m: 'concrete', c: CON, mode: 'out' }, t: { m: 'concrete', c: CON, mode: 'out' } }); }

  // ------------------------------------------------------------------ hazard stripes round the bay openings (+ jambs)
  { const s = 0.3, zf = H.z1 + H.t / 2 + 0.012, zb = H.z1 - H.t / 2;
    const squaresV = (axis: 'x' | 'z', at: number, out: 1 | -1, a: number, y0: number, y1: number) => { for (let y = y0; y < y1 - 0.01; y += s) label('hazSq', axis, at, out, a, a + s, y, Math.min(y1, y + s), 'out', 0.9); };
    for (const [a, b] of H.bays) {
      void squaresV; void zb; // v1.151.0: rounded orange bay frames (below) replace the hazard squares
      // rolled-up shutter: dented slats hanging just under the lintel (visual only, above head height)
      for (let k = 0; k < 4; k++) { const y = H.bayTop - 0.08 - k * 0.09; inBox('metal', [0.55, 0.56, 0.58], a + 0.05, y - 0.08, H.z1 - 0.32, b - 0.05, y, H.z1 - 0.26, ''); }
      inBox('metal', [0.4, 0.4, 0.42], a, H.bayTop - 0.02, H.z1 - 0.6, b, H.bayTop + 0.32, H.z1 - 0.16, ''); // drum housing
    }
    // floor stripe across each bay entrance (outside, on the slab)
    for (const [a, b] of H.bays) for (let x = a; x < b - 0.01; x += s) quadUV('label', [Math.min(b, x + s), Y0 + 0.012, H.z1 + 0.15], [x, Y0 + 0.012, H.z1 + 0.15], [x, Y0 + 0.012, H.z1 + 0.15 + s], [Math.min(b, x + s), Y0 + 0.012, H.z1 + 0.15 + s], LBL.hazSq, mul([0.85, 0.85, 0.85], lightOut([x, 0, H.z1], [0, 1, 0])));
  }

  // ------------------------------------------------------------------ signs, lamps on the facade, 04
  { const z = H.z1 + H.t / 2, sx0 = 59.4, sx1 = 68.6, y0 = 4.66, y1 = 6.38;
    label('repair', 'z', z + 0.112, 1, sx0, sx1, y0, y1, 'out', 1.05);
    // emblem on two posts above the ridge line
    for (const x of [63.55, 64.45]) lbox(I, x - 0.04, y1, z + 0.02, x + 0.04, 6.95, z + 0.08, all('metal', DARK));
    lbox(I, 63.3, 6.9, z + 0.02, 64.7, 8.3, z + 0.1, all('metal', [0.3, 0.27, 0.25]));
    label('emblem', 'z', z + 0.112, 1, 63.35, 64.65, 6.95, 8.25, 'out', 1.0);
    // gooseneck lamps beside the sign
    for (const x of [58.6, 69.4]) {
      lbox(I, x - 0.03, 5.55, z, x + 0.03, 5.62, z + 0.45, all('metal', DARK));
      lbox(I, x - 0.2, 5.26, z + 0.32, x + 0.2, 5.5, z + 0.68, all('metal', [0.26, 0.27, 0.28], 'b'));
      quad('glow', [x - 0.17, 5.255, z + 0.35], [x + 0.17, 5.255, z + 0.35], [x + 0.17, 5.255, z + 0.65], [x - 0.17, 5.255, z + 0.65], [1.25, 1.0, 0.62], false);
    }
    // 04 on the west wall (seen from the road), hazard band under it
    label('num04', 'x', H.x0 - H.t / 2 - 0.012, -1, -23.6, -20.4, 3.3, 4.9, 'out', 0.95);
    for (let zz = -32.7; zz < -17.4; zz += 0.3) label('hazSq', 'x', H.x0 - H.t / 2 - 0.012, -1, zz, Math.min(-17.3, zz + 0.3), 2.85, 3.0, 'out', 0.8);
  }

  // ------------------------------------------------------------------ roof: two corrugated slopes, damaged panels, holes
  { const ov = 0.45, zA = H.z0 - ov, zB = H.z1 + ov, xr = (H.x0 + H.x1) / 2, slope = (H.ridge - H.eave) / (xr - H.x0);
    const yAt = (x: number) => H.ridge - Math.abs(x - xr) * slope;
    const n = 12, dz = (zB - zA) / n, th = 0.06;
    for (const sd of [-1, 1]) {
      const xe = sd < 0 ? H.x0 - ov : H.x1 + ov, ye = yAt(xe);
      for (let k = 0; k < n; k++) {
        const z0 = zA + k * dz, z1 = z0 + dz;
        const hole = (sd < 0 && (k === 3 || k === 8)) || (sd > 0 && k === 5);
        const bent = sd > 0 && k === 9;
        let xs = xr, ys = H.ridge + 0.02; // ridge end
        let xo = xe, yo = ye;
        if (hole) { xs = xr + sd * (k === 3 ? 4.6 : 2.2); ys = yAt(xs); } // only the lower part is left
        if (bent) { yo = ye - 0.55; xo = xe - sd * 0.25; }
        // top (outside, lit) + underside (inside, dark + lamp light)
        const a: V3 = [xs, ys, sd < 0 ? z0 : z1], b: V3 = [xs, ys, sd < 0 ? z1 : z0], c: V3 = [xo, yo, sd < 0 ? z1 : z0], d: V3 = [xo, yo, sd < 0 ? z0 : z1];
        face('roof', d, c, a, ROOF, 'out', 2.5);
        const lo = (p: V3): V3 => [p[0], p[1] - th, p[2]];
        face('roof', lo(d), lo(a), lo(c), mul(ROOF, 0.55), 'in', 2.5);
        if (hole) { // torn edge of the remaining sheet (both sides)
          quad('metal', [xs, ys, z0], [xs, ys, z1], [xs, ys - th, z1], [xs, ys - th, z0], mul(STEEL, 0.7));
          quad('metal', [xs, ys, z1], [xs, ys, z0], [xs, ys - th, z0], [xs, ys - th, z1], mul(STEEL, 0.5));
        }
      }
      // eave fascia + gutter
      lbox(I, Math.min(xe, xe - sd * 0.08), ye - 0.22, zA, Math.max(xe, xe - sd * 0.08), ye + 0.02, zB, all('metal', [0.42, 0.38, 0.35]));
    }
    lbox(I, xr - 0.18, H.ridge - 0.02, zA, xr + 0.18, H.ridge + 0.1, zB, all('metal', [0.45, 0.4, 0.36])); // ridge cap
    // gable trim
    for (const z of [zA, zB]) for (const sd of [-1, 1]) { const xe = sd < 0 ? H.x0 - ov : H.x1 + ov; const a: V3 = [xr, H.ridge + 0.05, z], b: V3 = [xe, yAt(xe) + 0.05, z]; quad('metal', [a[0], a[1], z - 0.05], [b[0], b[1], z - 0.05], [b[0], b[1] - 0.2, z - 0.05], [a[0], a[1] - 0.2, z - 0.05], [0.38, 0.35, 0.33]); quad('metal', [b[0], b[1], z + 0.05], [a[0], a[1], z + 0.05], [a[0], a[1] - 0.2, z + 0.05], [b[0], b[1] - 0.2, z + 0.05], [0.38, 0.35, 0.33]); }
    // steel trusses under the roof (inside)
    for (const z of [-30, -25, -20]) {
      inBox('metal', [0.45, 0.45, 0.47], H.x0, H.eave - 0.12, z - 0.08, H.x1, H.eave, z + 0.08, '');
      for (const sd of [-1, 1]) { const x0 = sd < 0 ? H.x0 : xr, x1 = sd < 0 ? xr : H.x1, y0 = yAt(x0) - 0.15, y1 = yAt(x1) - 0.15; const c = inCol([0.45, 0.45, 0.47], (x0 + x1) / 2, 6, z); quad('metal', [x0, y0, z + 0.06], [x1, y1, z + 0.06], [x1, y1 - 0.12, z + 0.06], [x0, y0 - 0.12, z + 0.06], c, false); quad('metal', [x1, y1, z - 0.06], [x0, y0, z - 0.06], [x0, y0 - 0.12, z - 0.06], [x1, y1 - 0.12, z - 0.06], c, false); }
    }
    // chimney pipe + rain cap on the east slope
    { const x = 68.2, z = -21.5, y = yAt(x); cylV(x, z, y - 0.1, y + 1.4, 0.17, 0.17, Q ? 10 : 6, 'metal', [0.42, 0.38, 0.34]); cylV(x, z, y + 1.4, y + 1.62, 0.32, 0.05, Q ? 10 : 6, 'metal', [0.35, 0.32, 0.3]); }
  }
  // office roof: lean-to, AC unit, satellite dish
  { const y0 = O.h + 0.12, y1 = O.h - 0.05, ov = 0.3, x0 = H.x1, x1 = O.x1 + ov, z0 = O.z0 - ov, z1 = O.z1 + ov;
    face('roof', [x0, y0, z1], [x1, y1, z1], [x0, y0, z0], ROOF, 'out', 2.5);
    face('roof', [x0, y0 - 0.05, z0], [x1, y1 - 0.05, z0], [x0, y0 - 0.05, z1], mul(ROOF, 0.5), 'in', 2.5);
    lbox(I, x1 - 0.08, y1 - 0.22, z0, x1, y1 + 0.02, z1, all('metal', [0.4, 0.36, 0.33]));
    box(75.2, y0 - 0.05, -22.4, 76.4, y0 + 0.62, -21.6, { s: { m: 'metal', c: [0.82, 0.82, 0.8], mode: 'out' }, n: { m: 'metal', c: [0.82, 0.82, 0.8], mode: 'out' }, w: { m: 'metal', c: [0.82, 0.82, 0.8], mode: 'out' }, e: { m: 'metal', c: [0.82, 0.82, 0.8], mode: 'out' }, t: { m: 'metal', c: [0.82, 0.82, 0.8], mode: 'out' } });
    cylV(75.8, -21.99, y0 + 0.2, y0 + 0.5, 0.25, 0.25, 8, 'metal', DARK); // fan grille side
    lbox(I, 77.9, y0 - 0.05, -19.6, 77.98, y0 + 0.9, -19.52, all('metal', DARK));
    const dx = frame(77.95, y0 + 0.95, -19.4, 0.6, 0, -0.7);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, b = ((k + 1) / 8) * Math.PI * 2; quad('metal', dx(0, 0, -0.08), dx(Math.cos(b) * 0.45, Math.sin(b) * 0.45, 0.06), dx(Math.cos(a) * 0.45, Math.sin(a) * 0.45, 0.06), dx(0, 0, -0.08), [0.85, 0.85, 0.83]); }
  }

  // v1.182.0: water tank on legs (last step up to the hall roof) + a timber platform on the east slope with a red crate
  { const T = g.roofs.tank, leg = 0.04, yl = T.y1 - 0.7;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lbox(I, T.x + dx * T.r * 0.72 - leg, T.y0, T.z + dz * T.r * 0.72 - leg, T.x + dx * T.r * 0.72 + leg, yl, T.z + dz * T.r * 0.72 + leg, all('metal', DARK));
    for (const d of [-1, 1]) lbox(I, T.x - T.r * 0.72, yl - 0.08, T.z + d * T.r * 0.72 - 0.03, T.x + T.r * 0.72, yl, T.z + d * T.r * 0.72 + 0.03, all('metal', DARK)); // cross rails
    cylV(T.x, T.z, yl, T.y1 - 0.06, T.r, T.r, Q ? 14 : 8, 'metal', [0.38, 0.62, 0.7]); // tank (teal, faded)
    cylV(T.x, T.z, T.y1 - 0.06, T.y1, T.r, T.r * 0.82, Q ? 14 : 8, 'metal', [0.32, 0.52, 0.6]); // lid rim
    for (const y of [yl + 0.2, yl + 0.45]) cylV(T.x, T.z, y, y + 0.05, T.r + 0.015, T.r + 0.015, Q ? 14 : 8, 'metal', [0.55, 0.36, 0.22]); // rusty bands
    lbox(I, T.x - 0.03, T.y0, T.z + T.r + 0.05, T.x + 0.03, yl + 0.3, T.z + T.r + 0.11, all('metal', DARK)); // pipe down to the roof
    const P = g.roofs.platform, y0 = g.roofs.hallSlope(P.x1) - 0.05;
    for (let k = 0; k < 5; k++) { const z0 = P.z0 + k * (P.z1 - P.z0) / 5 + 0.015, z1 = z0 + (P.z1 - P.z0) / 5 - 0.03; lbox(I, P.x0, P.top - 0.06, z0, P.x1, P.top, z1, all('wood', mul(WOOD, 0.9 + (k % 2) * 0.12))); } // deck boards
    for (const z of [P.z0 + 0.06, P.z1 - 0.06]) lbox(I, P.x0 + 0.02, y0, z - 0.05, P.x1 - 0.02, P.top - 0.06, z + 0.05, all('wood', mul(WOOD, 0.6))); // bearers (deeper on the downhill side)
  }

  // ------------------------------------------------------------------ office front: window, door, sign, awning
  { const z = O.z1 + O.t / 2;
    label('win', 'z', z + 0.012, 1, O.window[0], O.window[1], 0.95, 2.15, 'self', 0.9);
    for (const [a, b, c, d] of [[O.window[0] - 0.08, 0.87, O.window[1] + 0.08, 0.95], [O.window[0] - 0.08, 2.15, O.window[1] + 0.08, 2.23]]) lbox(I, a, b, z, c, d, z + 0.08, all('metal', [0.3, 0.29, 0.28]));
    label('garage', 'z', z + 0.012, 1, 76.6, 79.3, 2.45, 3.35, 'out', 0.95);
    // door leaf hanging open against the wall (outside)
    lbox(I, O.door[0] - 0.95, 0.03, z + 0.02, O.door[0] - 0.05, 2.32, z + 0.07, all('vehicle', [0.42, 0.4, 0.36]));
    lbox(I, O.door[0] - 0.85, 1.25, z + 0.07, O.door[0] - 0.75, 1.32, z + 0.13, all('metal', STEEL));
    // awning
    const a0 = O.door[0] - 0.4, a1 = O.window[1] + 0.35;
    face('roof', [a0, 2.62, z + 1.15], [a1, 2.62, z + 1.15], [a0, 2.86, z], ROOF, 'out', 3);
    face('roof', [a1, 2.6, z + 1.15], [a0, 2.6, z + 1.15], [a1, 2.84, z], mul(ROOF, 0.6), 'out', 3);
    for (const x of [a0 + 0.1, a1 - 0.1]) lbox(I, x - 0.03, 2.55, z, x + 0.03, 2.86, z + 1.1, all('metal', DARK));
    // inside: floor, desk, chair, filing cabinet, ceiling lamp
    face('gfloor', [O.x0 + 0.15, 0.03, O.z1 - 0.12], [O.x1 - 0.12, 0.03, O.z1 - 0.12], [O.x0 + 0.15, 0.03, O.z0 + 0.12], [0.86, 0.82, 0.76], 'in', 1);
    face('corr', [O.x0 + 0.15, O.h - 0.04, O.z0 + 0.12], [O.x1 - 0.12, O.h - 0.04, O.z0 + 0.12], [O.x0 + 0.15, O.h - 0.04, O.z1 - 0.12], [0.6, 0.58, 0.55], 'in', 2);
    const D = g.desk.r; inBox('wood', mul(WOOD, 0.55), D[0], g.desk.h - 0.05, D[1], D[2], g.desk.h, D[3], '');
    for (const [x, zz] of [[D[0] + 0.05, D[1] + 0.05], [D[2] - 0.09, D[1] + 0.05], [D[0] + 0.05, D[3] - 0.09], [D[2] - 0.09, D[3] - 0.09]]) inBox('metal', DARK, x, 0, zz, x + 0.04, g.desk.h - 0.05, zz + 0.04);
    inBox('vehicle', [0.15, 0.15, 0.16], D[0] + 0.3, g.desk.h, D[1] + 0.2, D[0] + 0.75, g.desk.h + 0.32, D[1] + 0.25); // old monitor
    inBox('vehicle', [0.85, 0.82, 0.7], D[0] + 1.1, g.desk.h, D[1] + 0.15, D[0] + 1.5, g.desk.h + 0.02, D[1] + 0.45); // papers
    inBox('vehicle', [0.2, 0.2, 0.22], 77.1, 0.45, -22.9, 77.6, 0.52, -22.4); inBox('metal', DARK, 77.32, 0, -22.7, 77.38, 0.45, -22.6); // chair
    const F = g.filing.r; inBox('metal', [0.52, 0.55, 0.5], F[0], 0, F[1], F[2], g.filing.h, F[3]);
    for (let k = 0; k < 3; k++) inBox('metal', STEEL, F[0] - 0.01, 0.25 + k * 0.4, F[1] + 0.25, F[0], 0.3 + k * 0.4, F[3] - 0.25, '');
    inBox('metal', [0.3, 0.3, 0.3], officeLamp[0] - 0.3, O.h - 0.12, officeLamp[2] - 0.08, officeLamp[0] + 0.3, O.h - 0.05, officeLamp[2] + 0.08, '');
    quad('glow', [officeLamp[0] - 0.28, O.h - 0.125, officeLamp[2] - 0.06], [officeLamp[0] + 0.28, O.h - 0.125, officeLamp[2] - 0.06], [officeLamp[0] + 0.28, O.h - 0.125, officeLamp[2] + 0.06], [officeLamp[0] - 0.28, O.h - 0.125, officeLamp[2] + 0.06], [1.2, 1.05, 0.8], false);
  }

  // ------------------------------------------------------------------ hall interior
  // floor (warm pools under the lamps), ceiling lamps
  face('gfloor', [H.x0 + 0.15, 0.03, H.z1 - 0.15], [H.x1 - 0.15, 0.03, H.z1 - 0.15], [H.x0 + 0.15, 0.03, H.z0 + 0.15], [0.95, 0.93, 0.9], 'in', 1.1);
  for (const [x, y, z] of g.lamps) {
    quad('metal', [x, H.eave, z - 0.02], [x, H.eave, z + 0.02], [x, y + 0.2, z + 0.02], [x, y + 0.2, z - 0.02], DARK, false); quad('metal', [x, H.eave, z + 0.02], [x, H.eave, z - 0.02], [x, y + 0.2, z - 0.02], [x, y + 0.2, z + 0.02], DARK, false);
    const sh: RGB = [0.3, 0.32, 0.3];
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2, b = ((k + 1) / 6) * Math.PI * 2; quad('metal', [x + Math.cos(b) * 0.42, y, z + Math.sin(b) * 0.42], [x + Math.cos(a) * 0.42, y, z + Math.sin(a) * 0.42], [x + Math.cos(a) * 0.1, y + 0.22, z + Math.sin(a) * 0.1], [x + Math.cos(b) * 0.1, y + 0.22, z + Math.sin(b) * 0.1], sh, false); }
    quad('glow', [x - 0.3, y + 0.02, z + 0.3], [x + 0.3, y + 0.02, z + 0.3], [x + 0.3, y + 0.02, z - 0.3], [x - 0.3, y + 0.02, z - 0.3], [1.35, 1.1, 0.7], false);
  }
  // KEEP CLEAR stencil inside bay 2, oil stains under the lift
  quadUV('label', [70.6, 0.045, -19.4], [67.0, 0.045, -19.4], [67.0, 0.045, -18.2], [70.6, 0.045, -18.2], LBL.stencil, mul([0.95, 0.95, 0.95], lightIn([68.8, 0, -18.8], [0, 1, 0])));
  // two-post lift (blue) with the pickup raised on it
  { const L = g.lift, cy = L.car.y!;
    for (const [x, z] of L.posts) {
      inBox('metal', BLUE, x - 0.18, 0.03, z - 0.2, x + 0.18, 3.7, z + 0.2, '');
      inBox('metal', [0.3, 0.3, 0.32], x - 0.32, 0.03, z - 0.32, x + 0.32, 0.08, z + 0.32, '');
      inBox('metal', YEL, x - 0.19, 0.6, z - 0.21, x + 0.19, 0.75, z + 0.21, ''); // warning band
      const sd = x < L.car.x ? 1 : -1; // arms swing under the car
      for (const dz of [-1.5, 1.5]) { const x1 = L.car.x - sd * 0.4; inBox('metal', mul(BLUE, 0.8), Math.min(x, x1), cy - 0.14, z + dz * 0.5 - 0.06, Math.max(x, x1), cy - 0.04, z + dz * 0.5 + 0.06, ''); }
      inBox('metal', BLUE, x - 0.22, cy - 0.2, z - 0.24, x + 0.22, cy, z + 0.24, ''); // carriage
    }
    C.vehicleGeo(L.car);
  }
  // tool cabinets (red, drawer fronts from the atlas), workbench + pegboard, shelves with parts
  for (const cb of g.cabinets) {
    const [x0, z0, x1, z1] = cb.r, c = inCol(RED, (x0 + x1) / 2, cb.h / 2, (z0 + z1) / 2);
    lbox(I, x0, 0.1, z0, x1, cb.h, z1, { s: { m: 'vehicle', c, u: true }, n: { m: 'vehicle', c, u: true }, w: { m: 'vehicle', c, u: true }, e: { m: 'vehicle', c, u: true }, t: { m: 'metal', c: inCol([0.35, 0.35, 0.36], x0, cb.h, z0), u: true }, b: null });
    for (const [x, z] of [[x0 + 0.06, z0 + 0.06], [x1 - 0.1, z0 + 0.06], [x0 + 0.06, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) inBox('metal', DARK, x, 0, z, x + 0.05, 0.1, z + 0.05);
    const wide = x1 - x0 > z1 - z0; // drawers face the room
    if (wide) label('cabinet', 'z', z0 - 0.012, -1, x0 + 0.03, x1 - 0.03, 0.14, cb.h - 0.04, 'in', 1);
    else label('cabinet', 'x', x0 - 0.012, -1, z0 + 0.03, z1 - 0.03, 0.14, cb.h - 0.04, 'in', 1);
  }
  { const [x0, z0, x1, z1] = g.bench.r, h = g.bench.h;
    inBox('wood', [0.8, 0.62, 0.45], x0, h - 0.06, z0, x1, h, z1, '');
    for (const x of [x0 + 0.05, x1 - 0.1]) for (const z of [z0 + 0.04, z1 - 0.09]) inBox('metal', DARK, x, 0, z, x + 0.05, h - 0.06, z + 0.05);
    inBox('metal', [0.3, 0.3, 0.32], x0 + 0.05, 0.18, z0 + 0.05, x1 - 0.05, 0.22, z1 - 0.05);
    inBox('metal', [0.25, 0.3, 0.45], x0 + 0.3, h, z0 + 0.25, x0 + 0.55, h + 0.22, z0 + 0.5); // vice
    inBox('vehicle', RED, x1 - 0.9, h, z0 + 0.15, x1 - 0.4, h + 0.18, z0 + 0.45); // toolbox
    inBox('metal', [0.5, 0.5, 0.52], x0 + 1.4, h, z0 + 0.1, x0 + 1.9, h + 0.35, z0 + 0.55); // engine part
    label('peg', 'z', H.z0 + H.t / 2 + 0.012, 1, x0 + 0.4, x1 - 0.4, 1.15, 2.95, 'in', 1);
  }
  for (const s of g.shelves) {
    const [x0, z0, x1, z1] = s.r;
    for (const [x, z] of [[x0, z0], [x1 - 0.05, z0], [x0, z1 - 0.05], [x1 - 0.05, z1 - 0.05]]) inBox('metal', [0.4, 0.42, 0.45], x, 0, z, x + 0.05, s.h, z + 0.05, '');
    for (const y of [0.15, 0.85, 1.55, 2.25]) inBox('metal', [0.45, 0.47, 0.5], x0, y, z0, x1, y + 0.04, z1, '');
    for (const y of [0.19, 0.89, 1.59]) label('parts', 'x', x1 + 0.012, 1, z0 + 0.05, z1 - 0.05, y, y + 0.66, 'in', 1);
  }
  // parts crate, compressor, extinguisher, hose reel
  { const s = g.stacks[g.stacks.length - 1]; inBox('wood', WOOD, s.x0, 0, s.z0, s.x1, s.h, s.z1, ''); }
  inBox('vehicle', [0.2, 0.45, 0.25], 71.9, 0.03, -25.8, 72.7, 0.75, -25.1); cylV(72.3, -25.45, 0.75, 1.15, 0.22, 0.22, 8, 'vehicle', inCol([0.25, 0.5, 0.28], 72.3, 1, -25.4));
  cylV(55.42, -28.3, 0.35, 0.95, 0.09, 0.09, 6, 'vehicle', inCol(RED, 55.4, 0.8, -28.3)); // extinguisher (beside the side door)
  cylV(64.1, -17.6, 1.2, 1.4, 0.32, 0.32, 8, 'metal', inCol([0.2, 0.2, 0.2], 64, 1.3, -17.6)); // hose reel on the pillar

  // ------------------------------------------------------------------ barrels, tyres, crates, pallets, tarp
  const lit = (x: number, y: number, z: number) => (inside(x, z) ? lightIn([x, y, z], [0, 1, 0]) : lightOut([x, y, z], [0.3, 0.6, 0.3]));
  const seg = Q ? 10 : 7;
  // v1.151.0: rounded painted oil drums + soft tyre stacks (vehicle atlas)
  const palOf = (c: RGB) => (c[2] > c[0] + 0.1 ? 0 : c[1] > c[0] ? 3 : 4); // blue / green / rust-orange
  for (const b of g.barrels) if (C.vemit) drumGeo(C.vemit(frame(b.x, Y0, b.z, R() * 6), () => 1), palOf(b.col), b.h, b.r, Q);
  for (const t of g.tyres) if (C.vemit) tyreStack(C.vemit(frame(t.x, Y0, t.z, R() * 6), () => 1), t.n, Q);
  const pallet = (x0: number, z0: number, x1: number, z1: number, y: number, L: RGB) => {
    const c = mul([0.72, 0.58, 0.42], L);
    for (let k = 0; k < 5; k++) { const z = z0 + ((z1 - z0 - 0.1) * k) / 4; lbox(I, x0, y + 0.1, z, x1, y + 0.13, z + 0.1, uf('wood', c, '')); }
    for (const z of [z0, (z0 + z1) / 2 - 0.05, z1 - 0.1]) lbox(I, x0, y, z, x1, y + 0.1, z + 0.1, uf('wood', mul(c, 0.8), ''));
  };
  for (const s of g.stacks.slice(0, -1).filter((q) => q.kind === 'tarp')) { // crate stacks = toon-kit crates (DepotView, v1.151.0)
    const L = lit((s.x0 + s.x1) / 2, s.h / 2, (s.z0 + s.z1) / 2);
    if (s.kind === 'pallet') { for (let y = 0; y < s.h - 0.05; y += 0.14) pallet(s.x0, s.z0, s.x1, s.z1, Y0 + y, mul(L, 0.95 + R() * 0.1)); continue; }
    pallet(s.x0, s.z0, s.x1, s.z1, Y0, L);
    if (s.kind === 'tarp') { // draped green tarp over a crate
      lbox(I, s.x0 + 0.05, 0.13, s.z0 + 0.05, s.x1 - 0.05, s.h - 0.15, s.z1 - 0.05, uf('wood', mul(WOOD, L)));
      C.lprism(I, 0.13, [s.x0 - 0.05, s.x1 + 0.05, s.z0 - 0.05, s.z1 + 0.05], s.h, [s.x0 + 0.15, s.x1 - 0.15, s.z0 + 0.15, s.z1 - 0.15], uf('vehicle', mul(OLIVE, L)));
      continue;
    }
    // crates: one or two levels, slightly turned
    const lv = s.h > 1.2 ? 2 : 1, ch = (s.h - 0.13) / lv;
    for (let k = 0; k < lv; k++) { const w = 0.04 * (k ? 1 : 0); lbox(I, s.x0 + 0.04 + w, 0.13 + k * ch, s.z0 + 0.04, s.x1 - 0.04 - w, 0.13 + (k + 1) * ch - 0.01, s.z1 - 0.04 - w, uf('wood', mul(WOOD, mul(L, 0.95 + R() * 0.1)))); }
  }

  // ------------------------------------------------------------------ container (rusty red 20 ft)
  { const [x0, z0, x1, z1] = g.container.r, h = g.container.h, c: RGB = [1.0, 0.95, 0.92];
    box(x0, Y0, z0, x1, h, z1, { s: { m: 'container', c, mode: 'out' }, w: { m: 'container', c, mode: 'out' }, e: { m: 'container', c, mode: 'out' }, t: { m: 'container', c: mul(c, 0.85), mode: 'out' } }, 2);
    // doors on the north end: two leaves, lock rods, one leaf slightly open
    box(x0, Y0, z1 - 0.02, x1, h, z1, { n: { m: 'container', c: mul(c, 0.7), mode: 'out' } }, 2); // door end (the open leaf stands in front)
    const df = frame((x0 + x1) / 2, Y0, z1, -0.5);
    lbox(df, 0, 0, 0, x1 - (x0 + x1) / 2, h - 0.05, 0.05, all('container', [0.85, 0.42, 0.33]));
    for (const x of [x0 + 0.35, (x0 + x1) / 2 - 0.3]) lbox(I, x - 0.025, 0.1, z1, x + 0.025, h - 0.1, z1 + 0.05, all('metal', [0.45, 0.4, 0.36]));
  }

  // ------------------------------------------------------------------ canopy (damaged canvas over the storage corner)
  { const k = g.canopy, cv: RGB = [0.62, 0.92, 0.5];
    if (C.vemit) { const E = C.vemit(I, () => 1);
      for (const [x, z] of [[k.x0, k.z0], [k.x1, k.z0], [k.x0, k.z1], [k.x1, k.z1]]) { const y = z === k.z0 ? k.yBack : k.yFront; tubePath(E, [[x, 0, z], [x, y, z]], 0.06, 8, VR.paint(4)); }
      for (const z of [k.z0, k.z1]) { const y = z === k.z0 ? k.yBack : k.yFront; tubePath(E, [[k.x0, y - 0.04, z], [k.x1, y - 0.04, z]], 0.05, 8, VR.paint(4)); } }
    // canvas in 3 sagging strips; the middle one is torn and hangs down
    const n = 3, sag = 0.18;
    for (let i = 0; i < n; i++) {
      const xa = k.x0 + ((k.x1 - k.x0) * i) / n, xb = k.x0 + ((k.x1 - k.x0) * (i + 1)) / n, zm = (k.z0 + k.z1) / 2, ym = (k.yBack + k.yFront) / 2 - sag;
      const P0: V3 = [xa, k.yBack, k.z0], P1: V3 = [xb, k.yBack, k.z0], M0: V3 = [xa, ym, zm], M1: V3 = [xb, ym, zm], F0: V3 = [xa, k.yFront, k.z1], F1: V3 = [xb, k.yFront, k.z1];
      const c = mul(cv, 0.9 + R() * 0.15);
      if (i === 1) { // torn: back half stays, the front half hangs
        quad('vehicle', P0, M0, M1, P1, c); quad('vehicle', P1, M1, M0, P0, mul(c, 0.6));
        const H0: V3 = [xa + 0.1, ym - 1.1, zm + 0.25], H1: V3 = [xb - 0.2, ym - 0.8, zm + 0.15];
        quad('vehicle', M0, H0, H1, M1, mul(c, 0.8)); quad('vehicle', M1, H1, H0, M0, mul(c, 0.55));
        quad('vehicle', [xa, k.yFront - 0.05, k.z1], F0, F1, [xb, k.yFront - 0.05, k.z1], c);
        continue;
      }
      quad('vehicle', P0, M0, M1, P1, c); quad('vehicle', M0, F0, F1, M1, c);
      quad('vehicle', P1, M1, M0, P0, mul(c, 0.55)); quad('vehicle', M1, F1, F0, M0, mul(c, 0.55));
    }
  }

  // ------------------------------------------------------------------ forklift (yellow, overhead guard, mast, forks)
  if (C.vemit) forkliftGeo(C.vemit(frame(g.forklift.x, Y0, g.forklift.z, g.forklift.yaw), () => 1), Q);

  // ------------------------------------------------------------------ vehicles + props (shared district emitters)
  for (const v of g.vehicles) { C.vehicleGeo(v); }
  for (const p of g.props) C.propGeo(p);

  // ------------------------------------------------------------------ fence: posts, rails, chain-link both sides
  for (const [x0, z0, x1, z1] of g.fence) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.5)), H2 = 2.05;
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    if (C.vemit) { const E = C.vemit(I, () => 1); // v1.151.0: rounded teal posts with cream caps, a round top rail
      for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n; softBar(E, 'z', x - 0.06, 0, z - 0.06, x + 0.06, H2 + 0.02, z + 0.06, 0.03, 1, VR.paint(6)); softBar(E, 'z', x - 0.085, H2 + 0.02, z - 0.085, x + 0.085, H2 + 0.12, z + 0.085, 0.03, 1, VR.paint(5)); }
      tubePath(E, [[x0, H2 - 0.03, z0], [x1, H2 - 0.03, z1]], 0.035, 6, VR.paint(6));
    }
    const L = mul([1, 1, 1], lightOut([(x0 + x1) / 2, 1, (z0 + z1) / 2], [0, 0.5, 0.86]));
    const u1 = len / 0.5, v1 = H2 / 0.5;
    if (alongX) quadUV('fence', [x1, 0.05, z0], [x0, 0.05, z0], [x0, H2 - 0.04, z0], [x1, H2 - 0.04, z0], [0, 0, u1, v1], L);
    else quadUV('fence', [x0, 0.05, z1], [x0, 0.05, z0], [x0, H2 - 0.04, z0], [x0, H2 - 0.04, z1], [0, 0, u1, v1], L);
  }

  // ------------------------------------------------------------------ flood lights on poles
  for (const f of g.floods) {
    const xf = frame(f.x, 0, f.z, f.yaw);
    lbox(xf, -0.25, 0, -0.25, 0.25, 0.3, 0.25, all('concrete', CON));
    cylV(f.x, f.z, 0.3, 6.1, 0.1, 0.07, Q ? 8 : 6, 'metal', [0.48, 0.48, 0.47]);
    lbox(xf, -0.7, 6.05, 0.05, 0.7, 6.12, 0.15, all('metal', DARK));
    for (const x of [-0.42, 0.42]) {
      lbox(xf, x - 0.24, 5.85, 0.1, x + 0.24, 6.3, 0.35, all('metal', [0.25, 0.25, 0.26]));
      const a = xf(x + 0.21, 5.89, 0.355), b = xf(x - 0.21, 5.89, 0.355), c = xf(x - 0.21, 6.26, 0.355), d = xf(x + 0.21, 6.26, 0.355);
      quad('glow', a, b, c, d, [1.35, 1.2, 0.85], false);
    }
  }

  // ------------------------------------------------------------------ weeds along the fence, walls and kerb
  const tuft = (x: number, z: number, h: number) => {
    const col: RGB = R() < 0.3 ? [0.9, 0.82, 0.5] : [0.5 + R() * 0.2, 0.8 + R() * 0.2, 0.35];
    for (let k = 0; k < 5; k++) { const a = R() * Math.PI * 2, w = 0.03, tx = x + Math.cos(a) * h * 0.4, tz = z + Math.sin(a) * h * 0.4, px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      const A: V3 = [x - px, Y0, z - pz], B2: V3 = [x + px, Y0, z + pz], T: V3 = [tx, h * (0.6 + R() * 0.4), tz]; tri('ground', A, B2, T, col); tri('ground', B2, A, T, col); }
  };
  const nT = Q === 0 ? 30 : 70;
  for (let k = 0; k < nT; k++) {
    const f = g.fence[Math.floor(R() * g.fence.length)], t = R();
    const x = f[0] + (f[2] - f[0]) * t + (R() - 0.5) * 0.4, z = f[1] + (f[3] - f[1]) * t + (R() - 0.5) * 0.4;
    tuft(x, z, 0.2 + R() * 0.4);
  }
  for (let k = 0; k < nT / 3; k++) { const z = H.z0 + R() * (H.z1 - H.z0); tuft(H.x0 - 0.35, z, 0.2 + R() * 0.3); }

  // ------------------------------------------------------------------ v1.151.0 cartoon trims (rounded, painted, vehicle atlas)
  if (C.vemit) {
    const E = C.vemit(I, () => 1), CR = VR.paint(5), OR = VR.paint(4), t = H.t / 2 + 0.03;
    // chunky cream corner posts + base band + eave beam round the hall
    for (const [x, z] of [[H.x0, H.z0], [H.x0, H.z1], [H.x1, H.z1], [H.x1, H.z0]]) softBar(E, 'z', x - 0.24, Y0, z - 0.24, x + 0.24, H.eave + 0.08, z + 0.24, 0.08, 2, CR);
    for (const z of [H.z0, H.z1]) { softBar(E, 'x', H.x0, H.eave - 0.3, z - t - 0.06, H.x1, H.eave + 0.05, z + t + 0.06, 0.08, 2, CR); }
    softBar(E, 'z', H.x0 - t - 0.06, H.eave - 0.3, H.z0, H.x0 + t + 0.06, H.eave + 0.05, H.z1, 0.08, 2, CR);
    // base band on the outside walls, broken by the openings
    const band = (axis: 'x' | 'z', at: number, a: number, b: number, gaps: [number, number][]) => { let cur = a;
      for (const [s0, s1] of [...gaps, [b, b] as [number, number]]) { if (s0 - cur > 0.3) { if (axis === 'x') softBar(E, 'x', cur, Y0, at - t - 0.04, s0, 0.55, at + t + 0.04, 0.06, 2, CR); else softBar(E, 'z', at - t - 0.04, Y0, cur, at + t + 0.04, 0.55, s0, 0.06, 2, CR); } cur = s1; } };
    band('x', H.z1, H.x0 + 0.24, H.x1 - 0.24, H.bays); band('x', H.z0, H.x0 + 0.24, H.x1 - 0.24, [H.back]); band('z', H.x0, H.z0 + 0.24, H.z1 - 0.24, [H.side]);
    // orange bay / door frames
    const frameX = (a: number, b: number, top: number, z: number) => { for (const x of [a, b]) softBar(E, 'z', x - 0.16, Y0, z - t - 0.08, x + 0.16, top + 0.2, z + t + 0.08, 0.06, 2, OR); softBar(E, 'x', a - 0.16, top, z - t - 0.08, b + 0.16, top + 0.3, z + t + 0.08, 0.06, 2, OR); };
    for (const [a, b] of H.bays) frameX(a, b, H.bayTop, H.z1);
    frameX(H.back[0], H.back[1], 2.6, H.z0);
    for (const z of H.side) softBar(E, 'x', H.x0 - t - 0.08, Y0, z - 0.14, H.x0 + t + 0.08, 2.8, z + 0.14, 0.06, 2, OR);
    softBar(E, 'z', H.x0 - t - 0.08, 2.6, H.side[0] - 0.14, H.x0 + t + 0.08, 2.9, H.side[1] + 0.14, 0.06, 2, OR);
    // office: cream corners, orange door frame + window sill
    for (const [x, z] of [[O.x1, O.z0], [O.x1, O.z1]]) softBar(E, 'z', x - 0.42, Y0, z - 0.22, x, O.h + 0.06, z + 0.22, 0.07, 2, CR);
    softBar(E, 'x', H.x1, O.h - 0.25, O.z1 - 0.2, O.x1, O.h + 0.04, O.z1 + 0.22, 0.07, 2, CR);
    for (const x of O.door) softBar(E, 'z', x - 0.12, Y0, O.z1 - 0.16, x + 0.12, 2.55, O.z1 + 0.2, 0.05, 2, OR);
    softBar(E, 'x', O.door[0] - 0.12, 2.4, O.z1 - 0.16, O.door[1] + 0.12, 2.62, O.z1 + 0.2, 0.05, 2, OR);
    softBar(E, 'x', O.window[0] - 0.12, 0.8, O.z1 - 0.02, O.window[1] + 0.12, 0.92, O.z1 + 0.24, 0.04, 2, OR);
    // REPAIR GARAGE board: rounded orange frame behind the painted sign
    softBar(E, 'x', 59.2, 4.5, H.z1 + H.t / 2 - 0.05, 68.8, 6.55, H.z1 + H.t / 2 + 0.095, 0.08, 2, OR);
  }
}
