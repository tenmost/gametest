// Cartoon vehicles (pure geometry, no Babylon). Rounded low-poly shapes built from lofted rounded-rectangle
// sections; every detail (doors, handles, rust, moss, windows, lights, grille, rims) comes from the painted atlas
// (regions.ts / atlas.ts), so a whole car is ~600 triangles in ONE material that every vehicle on the map shares.
// Faces are emitted in vehicle-local space (x right, y up, z = nose) with a reference point INSIDE the shape;
// the emitter winds every face away from it, so no surface can end up facing inwards (= invisible from outside).
import { type UVR, VR, CAR, TRUCK, at } from './regions';

export type V3 = [number, number, number];
export type UV = [number, number];
/** P / ref in local space; k = extra brightness (1 = normal). Polygons with > 4 points are fanned. */
export type VEmit = (P: V3[], uv: UV[], ref: V3, k?: number) => void;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const cen = (P: V3[]): V3 => { const c: V3 = [0, 0, 0]; for (const p of P) { c[0] += p[0] / P.length; c[1] += p[1] / P.length; c[2] += p[2] / P.length; } return c; };
/** Outward normal (unnormalised) of P seen from ref. */
export function outN(P: V3[], ref: V3): V3 {
  let n = cross(sub(P[1], P[0]), sub(P[P.length - 1], P[0]));
  if (Math.hypot(...n) < 1e-9 && P.length > 3) n = cross(sub(P[2], P[1]), sub(P[0], P[1]));
  const c = cen(P), d = sub(c, ref);
  return n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
}

/** Rounded rectangle in 2D (a across, b up): corners with radius rt on top, rb at the bottom; n segments per arc.
 *  Points go counter-clockwise from the right-bottom. tag = which corner (0 br, 1 tr, 2 tl, 3 bl). */
export function rrect(ha: number, b0: number, b1: number, rt: number, rb: number, n: number): { p: [number, number]; tag: number }[] {
  const out: { p: [number, number]; tag: number }[] = [];
  const C: [number, number, number, number, number][] = [ // cx, cy, r, a0, tag
    [ha - rb, b0 + rb, rb, -Math.PI / 2, 0], [ha - rt, b1 - rt, rt, 0, 1], [-ha + rt, b1 - rt, rt, Math.PI / 2, 2], [-ha + rb, b0 + rb, rb, Math.PI, 3]];
  for (const [cx, cy, r, a0, tag] of C) for (let k = 0; k <= n; k++) { const a = a0 + (k / n) * Math.PI / 2; out.push({ p: [cx + Math.cos(a) * r, cy + Math.sin(a) * r], tag }); }
  return out;
}

export interface CarOpts {
  pal: number; stripe: boolean; smashed: boolean;
  /** wheel index 0..3 with a flat tyre (-1 = none): 0 rear-left 1 rear-right 2 front-left 3 front-right */
  flat: number; q: 0 | 1 | 2;
  /** v1.149.0: scrap-yard hulks / crushed bodies have no wheels */
  noWheels?: boolean;
}

/** Compact hatchback, ~4.3 × 1.8 × 1.45 m (= VEH.car). */
export function carGeo(E: VEmit, o: CarOpts) {
  const n = o.q === 0 ? 2 : 3;
  const side = VR.carSide(o.pal), paint = VR.paint(o.pal), top = o.stripe ? VR.stripe(o.pal) : paint;
  const { hl, yb: YB, yt: YT } = CAR;
  // ------------------------------------------------------------ body: lofted along z (rear → nose)
  const ST: [number, number, number, number, number][] = [ // z, half width, bottom, top, top radius
    [-hl, 0.82, 0.34, 0.84, 0.2], [-hl + 0.16, 0.89, 0.3, 0.9, 0.22], [-1.2, 0.9, YB, YT, 0.23],
    [0.9, 0.9, YB, 0.91, 0.23], [1.92, 0.89, 0.3, 0.85, 0.21], [hl, 0.83, 0.34, 0.79, 0.18]];
  const ring = (s: typeof ST[number]) => rrect(s[1], s[2], s[3], s[4], 0.07, n);
  const sideUV = (p: V3): UV => at(side, (p[2] + hl) / (2 * hl), Math.min(1, Math.max(0, (p[1] - YB) / (YT - YB))));
  const topUV = (p: V3): UV => at(top, (p[0] + 0.95) / 1.9, (p[2] + hl) / (2 * hl));
  const faceUV = (p: V3): UV => at(top, (p[0] + 0.95) / 1.9, Math.min(1, p[1] / 1.0));
  for (let i = 0; i < ST.length - 1; i++) {
    const A = ring(ST[i]), B = ring(ST[i + 1]), za = ST[i][0], zb = ST[i + 1][0];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length;
      const P: V3[] = [[A[k].p[0], A[k].p[1], za], [A[k2].p[0], A[k2].p[1], za], [B[k2].p[0], B[k2].p[1], zb], [B[k].p[0], B[k].p[1], zb]];
      const ref: V3 = [0, (ST[i][2] + ST[i][3]) / 2, (za + zb) / 2], N = outN(P, ref), L = Math.hypot(...N) || 1;
      const nx = N[0] / L, ny = N[1] / L, nz = N[2] / L;
      let uv: UV[];
      if (ny < -0.6) uv = P.map(() => at(VR.dark, 0.5, 0.5));
      else if (Math.abs(nx) >= Math.max(ny, Math.abs(nz)) * 0.8) uv = P.map(sideUV);
      else if (ny >= Math.abs(nz)) uv = P.map(topUV);
      else uv = P.map(faceUV);
      E(P, uv, ref);
    }
  }
  for (const [s, dir] of [[ST[0], -1], [ST[ST.length - 1], 1]] as [typeof ST[number], number][]) { // flat front + back faces
    const P = ring(s).map((q) => [q.p[0], q.p[1], s[0]] as V3);
    E(P, P.map(faceUV), [0, (s[2] + s[3]) / 2, s[0] - dir]);
  }
  // ------------------------------------------------------------ cabin: rounded rings from the waist up
  const CB: [number, number, number, number, number][] = [ // y, half width, back z, front z, corner radius
    [0.86, 0.86, -1.98, 0.84, 0.24], [0.99, 0.84, -1.94, 0.76, 0.23], [1.36, 0.72, -1.72, 0.12, 0.21], [1.45, 0.64, -1.6, -0.02, 0.17]];
  const cring = (c: typeof CB[number]) => { // x-z rounded rect: corners FR FL BL BR, tag = corner
    const out: { p: V3; tag: number }[] = [], [y, xe, z0, z1, rc] = c;
    const cs: [number, number, number][] = [[xe - rc, z1 - rc, 0], [-xe + rc, z1 - rc, Math.PI / 2], [-xe + rc, z0 + rc, Math.PI], [xe - rc, z0 + rc, Math.PI * 1.5]];
    cs.forEach(([cx, cz, a0], tag) => { for (let k = 0; k <= n; k++) { const a = a0 + (k / n) * Math.PI / 2; out.push({ p: [cx + Math.cos(a) * rc, y, cz + Math.sin(a) * rc], tag }); } });
    return out;
  };
  const glassF = o.smashed ? VR.windshieldX : VR.windshield, glassS = o.smashed ? VR.sideX : VR.side;
  for (let i = 0; i < CB.length - 1; i++) {
    const A = cring(CB[i]), B = cring(CB[i + 1]);
    const ref: V3 = [0, CB[0][0] - 0.3, (CB[i][2] + CB[i][3]) / 2];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, P = [A[k].p, A[k2].p, B[k2].p, B[k].p];
      const corner = A[k].tag === A[k2].tag;
      let uv: UV[];
      if (i !== 1 || corner) uv = P.map((p) => Math.abs(p[0]) > 0.5 ? at(paint, (p[2] + hl) / (2 * hl), (p[1] - 0.8) / 0.7) : at(paint, (p[0] + 0.95) / 1.9, (p[1] - 0.8) / 0.7));
      else {
        const edge = A[k].tag; // 0→1 front, 1→2 left, 2→3 back, 3→0 right
        const ring2 = (p: V3) => (p[1] < 1.1 ? CB[1] : CB[2]), vv = (p: V3) => (p[1] < 1.1 ? 0 : 1);
        if (edge === 0 || edge === 2) {
          const reg = edge === 0 ? glassF : VR.rear, s = edge === 0 ? 1 : -1;
          uv = P.map((p) => { const c = ring2(p), xh = c[1] - c[4]; return at(reg, 0.5 + s * p[0] / (2 * xh) * 0.999, vv(p)); });
        } else {
          uv = P.map((p) => { const c = ring2(p), z0 = c[2] + c[4], z1 = c[3] - c[4]; return at(glassS, (p[2] - z0) / (z1 - z0), vv(p)); });
        }
      }
      E(P, uv, ref);
    }
  }
  { const T = cring(CB[CB.length - 1]).map((q) => q.p); E(T, T.map(topUV), [0, 1.0, (CB[3][2] + CB[3][3]) / 2]); }
  // ------------------------------------------------------------ front + back details (painted, never lit up)
  disc(E, [0.56, 0.62, hl + 0.006], 0.125, [0, 0, 1], VR.head, n * 4);
  disc(E, [-0.56, 0.62, hl + 0.006], 0.125, [0, 0, 1], VR.head, n * 4);
  rect(E, -0.3, 0.42, 0.3, 0.66, hl + 0.008, 1, VR.grille);
  for (const sx of [-1, 1]) rect(E, sx > 0 ? 0.5 : -0.74, 0.6, sx > 0 ? 0.74 : -0.5, 0.76, -hl - 0.006, -1, VR.tail);
  rect(E, -0.22, 0.47, 0.22, 0.59, -hl - 0.008, -1, VR.plate);
  for (const s of [-1, 1]) { // wrap-round bumpers (rounded bars along x)
    const z0 = s > 0 ? hl - 0.08 : -hl - 0.15, z1 = s > 0 ? hl + 0.15 : -hl + 0.08;
    softBar(E, 'x', -0.86, 0.24, z0, 0.86, 0.44, z1, 0.06, n, VR.bumper);
  }
  for (const s of [-1, 1]) softBar(E, 'z', s > 0 ? 0.86 : -1.0, 0.92, 0.52, s > 0 ? 1.0 : -0.86, 1.06, 0.68, 0.03, 1, paint); // mirrors
  // ------------------------------------------------------------ wheels: tyre (tread), painted rim on the outside
  const ws: [number, number][] = [[-1, -CAR.axle], [1, -CAR.axle], [-1, CAR.axle], [1, CAR.axle]];
  if (!o.noWheels) ws.forEach(([sx, z], i) => wheel(E, sx, 0.82, CAR.r, z, 0.22, o.q === 0 ? 10 : 14, i === o.flat));
}

/** Flat disc facing `nrm` (a unit axis), UV = a circle in region r. */
export function disc(E: VEmit, c: V3, r: number, nrm: V3, reg: UVR, seg: number) {
  const P: V3[] = [], uv: UV[] = [];
  // two in-plane axes
  const a: V3 = Math.abs(nrm[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u = cross(a, nrm), v = cross(nrm, u);
  for (let k = 0; k < seg; k++) {
    const t = (k / seg) * Math.PI * 2, cu = Math.cos(t), sv = Math.sin(t);
    P.push([c[0] + (u[0] * cu + v[0] * sv) * r, c[1] + (u[1] * cu + v[1] * sv) * r, c[2] + (u[2] * cu + v[2] * sv) * r]);
    uv.push(at(reg, 0.5 + 0.5 * cu, 0.5 + 0.5 * sv));
  }
  E(P, uv, [c[0] - nrm[0], c[1] - nrm[1], c[2] - nrm[2]]);
}
/** Upright rectangle on a z plane, facing +z (dir 1) or −z (-1). */
function rect(E: VEmit, x0: number, y0: number, x1: number, y1: number, z: number, dir: 1 | -1, reg: UVR) {
  const P: V3[] = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  const uv: UV[] = dir > 0 ? [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)] : [at(reg, 1, 0), at(reg, 0, 0), at(reg, 0, 1), at(reg, 1, 1)];
  E(P, uv, [(x0 + x1) / 2, (y0 + y1) / 2, z - dir]);
}
/** Box with rounded edges around its long axis ('x' or 'z'), flat ends; texture region stretched per face. */
export function softBar(E: VEmit, axis: 'x' | 'z', x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, n: number, reg: UVR) {
  const [a0, a1] = axis === 'x' ? [x0, x1] : [z0, z1], [c0, c1] = axis === 'x' ? [z0, z1] : [x0, x1];
  const ha = (c1 - c0) / 2, mc = (c0 + c1) / 2, prof = rrect(ha, y0, y1, Math.min(r, ha, (y1 - y0) / 2), Math.min(r, ha, (y1 - y0) / 2), n);
  const pt = (q: [number, number], a: number): V3 => axis === 'x' ? [a, q[1], mc + q[0]] : [mc + q[0], q[1], a];
  const ref = (a: number): V3 => axis === 'x' ? [a, (y0 + y1) / 2, mc] : [mc, (y0 + y1) / 2, a];
  const L = prof.length;
  for (let k = 0; k < L; k++) {
    const k2 = (k + 1) % L, P = [pt(prof[k].p, a0), pt(prof[k2].p, a0), pt(prof[k2].p, a1), pt(prof[k].p, a1)];
    E(P, [at(reg, 0, k / L), at(reg, 0, (k + 1) / L), at(reg, 1, (k + 1) / L), at(reg, 1, k / L)], ref((a0 + a1) / 2));
  }
  for (const [a, d] of [[a0, -1], [a1, 1]] as [number, number][]) {
    const P = prof.map((q) => pt(q.p, a));
    E(P, prof.map((q) => at(reg, (q.p[0] + ha) / (2 * ha), (q.p[1] - y0) / (y1 - y0))), ref(a - d));
  }
}
/** Wheel on side sx (±1): outer face at x = sx·(xc + w/2). Flat tyre = the bottom squashed and bulged. */
export function wheel(E: VEmit, sx: number, xc: number, r: number, z: number, w: number, seg: number, flat: boolean) {
  const x0 = sx * (xc - w / 2), x1 = sx * (xc + w / 2), cy = r;
  const pt = (t: number, x: number, rr: number): V3 => {
    let y = cy + Math.cos(t) * rr, zz = z + Math.sin(t) * rr, xx = x;
    if (flat && y < cy - rr * 0.45) { const d = (cy - rr * 0.45) - y; y = cy - rr * 0.45 - d * 0.25; zz = z + Math.sin(t) * rr * (1 + d * 1.2); xx = x + Math.sign(x) * d * 0.25; }
    return [xx, Math.max(0.005, y - (flat ? r * 0.3 : 0)), zz];
  };
  const C: V3 = [sx * xc, cy - (flat ? r * 0.3 : 0), z];
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
    E([pt(a, x0, r), pt(b, x0, r), pt(b, x1, r), pt(a, x1, r)], [at(VR.tread, k / seg, 0), at(VR.tread, (k + 1) / seg, 0), at(VR.tread, (k + 1) / seg, 1), at(VR.tread, k / seg, 1)], C);
  }
  const ring = (x: number) => { const P: V3[] = [], uv: UV[] = []; for (let k = 0; k < seg; k++) { const t = (k / seg) * Math.PI * 2; P.push(pt(t, x, r)); uv.push(at(VR.rim, 0.5 + 0.5 * Math.sin(t) * sx, 0.5 + 0.5 * Math.cos(t))); } return { P, uv }; };
  const out = ring(x1), inn = ring(x0);
  E(out.P, out.uv, [C[0] - sx, C[1], C[2]]);
  E(inn.P, inn.P.map(() => at(VR.dark, 0.5, 0.5)), [C[0] + sx, C[1], C[2]]);
}

// ======================================================================================= v1.147.0 cargo truck
export type Sec = { z: number; w: number; yb: number; yt: number; rt: number; rb?: number };
/** Loft rounded-rect sections along z. uv(P, n, seg, bottom, t) gets the face's points, its outward unit normal,
 *  and per point the round-the-section parameter t (0 = right bottom … 1 = left bottom). Flat end caps optional. */
export function loftZ(E: VEmit, S: Sec[], n: number, uv: (P: V3[], nrm: V3, bottom: boolean, t: number[]) => UV[], caps?: { back?: (p: V3) => UV; front?: (p: V3) => UV }) {
  const ring = (s: Sec) => {
    const R = rrect(s.w, s.yb, s.yt, s.rt, s.rb ?? 0.05, n), t = [0];
    for (let k = 1; k < R.length; k++) t.push(t[k - 1] + Math.hypot(R[k].p[0] - R[k - 1].p[0], R[k].p[1] - R[k - 1].p[1]));
    const L = t[t.length - 1]; return R.map((q, k) => ({ p: q.p, t: t[k] / L }));
  };
  for (let i = 0; i < S.length - 1; i++) {
    const A = ring(S[i]), B = ring(S[i + 1]), za = S[i].z, zb = S[i + 1].z;
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, bottom = k2 === 0;
      const P: V3[] = [[A[k].p[0], A[k].p[1], za], [A[k2].p[0], A[k2].p[1], za], [B[k2].p[0], B[k2].p[1], zb], [B[k].p[0], B[k].p[1], zb]];
      const ref: V3 = [0, (S[i].yb + S[i].yt) / 2, (za + zb) / 2], N = outN(P, ref), l = Math.hypot(...N) || 1;
      E(P, uv(P, [N[0] / l, N[1] / l, N[2] / l], bottom, [A[k].t, bottom ? 1 : A[k2].t, bottom ? 1 : B[k2].t, B[k].t]), ref);
    }
  }
  for (const [s, d, f] of [[S[0], -1, caps?.back], [S[S.length - 1], 1, caps?.front]] as [Sec, number, ((p: V3) => UV) | undefined][]) {
    if (!f) continue;
    const P = ring(s).map((q) => [q.p[0], q.p[1], s.z] as V3);
    E(P, P.map(f), [0, (s.yb + s.yt) / 2, s.z - d]);
  }
}
/** Soft, chunky tyre: rounded shoulders (3 bands across the width), rim painted on the outer face. */
export function softWheel(E: VEmit, sx: number, xc: number, r: number, z: number, w: number, seg: number, flat: boolean) {
  const xs = [xc - w / 2, xc - w * 0.3, xc + w * 0.3, xc + w / 2].map((x) => sx * x), rs = [r * 0.84, r, r, r * 0.84];
  const sq = flat ? r * 0.3 : 0, cy = r - sq * 0.0;
  const pt = (t: number, x: number, rr: number): V3 => {
    let y = r + Math.cos(t) * rr, zz = z + Math.sin(t) * rr, xx = x;
    const lim = r - rr * 0.45;
    if (flat && y < lim) { const d = lim - y; y = lim - d * 0.25; zz = z + Math.sin(t) * rr * (1 + d * 1.2); xx = x + Math.sign(x) * d * 0.3; }
    return [xx, Math.max(0.005, y - sq), zz];
  };
  const C: V3 = [sx * xc, cy - sq, z];
  for (let b = 0; b < 3; b++) for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, c = ((k + 1) / seg) * Math.PI * 2, v0 = b / 3, v1 = (b + 1) / 3;
    E([pt(a, xs[b], rs[b]), pt(c, xs[b], rs[b]), pt(c, xs[b + 1], rs[b + 1]), pt(a, xs[b + 1], rs[b + 1])],
      [at(VR.tread, k / seg, v0), at(VR.tread, (k + 1) / seg, v0), at(VR.tread, (k + 1) / seg, v1), at(VR.tread, k / seg, v1)], C);
  }
  const face = (x: number, rr: number, reg: UVR) => { const P: V3[] = [], uv: UV[] = []; for (let k = 0; k < seg; k++) { const t = (k / seg) * Math.PI * 2; P.push(pt(t, x, rr)); uv.push(at(reg, 0.5 + 0.5 * Math.sin(t) * sx, 0.5 + 0.5 * Math.cos(t))); } return { P, uv }; };
  const o = face(xs[3], rs[3], VR.rim), i = face(xs[0], rs[0], VR.dark);
  E(o.P, o.uv, [C[0] - sx, C[1], C[2]]);
  E(i.P, i.uv, [C[0] + sx, C[1], C[2]]);
}
/** Rounded mudguard arch over a wheel (half ring, thickness th, across x0..x1 on side sx). */
function fender(E: VEmit, sx: number, x0: number, x1: number, cy: number, cz: number, R: number, th: number, seg: number, reg: UVR) {
  const P = (a: number, rr: number, x: number): V3 => [sx * x, cy + Math.sin(a) * rr, cz + Math.cos(a) * rr];
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI, b = ((k + 1) / seg) * Math.PI, m = (a + b) / 2;
    const out: V3 = [sx * (x0 + x1) / 2, cy, cz], far: V3 = [sx * (x0 + x1) / 2, cy + Math.sin(m) * (R + 3), cz + Math.cos(m) * (R + 3)];
    E([P(a, R + th, x0), P(b, R + th, x0), P(b, R + th, x1), P(a, R + th, x1)], [at(reg, 0, k / seg), at(reg, 0, (k + 1) / seg), at(reg, 1, (k + 1) / seg), at(reg, 1, k / seg)], out);
    E([P(a, R, x0), P(b, R, x0), P(b, R, x1), P(a, R, x1)], [at(VR.dark, 0.5, 0.5), at(VR.dark, 0.5, 0.5), at(VR.dark, 0.5, 0.5), at(VR.dark, 0.5, 0.5)], far);
    if (k === 0 || k === seg - 1) { const e = k === 0 ? a : b, f = k === 0 ? 1 : -1; // close the two ends of the arch
      E([P(e, R, x0), P(e, R + th, x0), P(e, R + th, x1), P(e, R, x1)], [at(reg, 0, 0), at(reg, 0, 0.1), at(reg, 1, 0.1), at(reg, 1, 0)], [sx * (x0 + x1) / 2, cy + Math.sin(e + f * 0.3) * (R + th / 2), cz + Math.cos(e + f * 0.3) * (R + th / 2)]); }
    for (const [x, d] of [[x0, -1], [x1, 1]] as [number, number][]) E([P(a, R, x), P(b, R, x), P(b, R + th, x), P(a, R + th, x)], [at(reg, 0.2, 0.2), at(reg, 0.4, 0.2), at(reg, 0.4, 0.4), at(reg, 0.2, 0.4)], [sx * (x - d), cy + Math.sin(m) * (R + th / 2), cz + Math.cos(m) * (R + th / 2)]);
  }
}

function vcylE(E: VEmit, x: number, z: number, y0: number, y1: number, r: number, seg: number, reg: UVR) {
  for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, P = (t: number, y: number): V3 => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
    E([P(a, y0), P(b, y0), P(b, y1), P(a, y1)], [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)], [x, (y0 + y1) / 2, z]); }
  const top: V3[] = []; for (let k = 0; k < seg; k++) { const t = (k / seg) * Math.PI * 2; top.push([x + Math.cos(t) * r, y1, z + Math.sin(t) * r]); }
  E(top, top.map(() => at(reg, 0.5, 0.5)), [x, y1 - 1, z]);
}
export interface TruckOpts { pal: number; smashed: boolean; flat: number; q: 0 | 1 | 2;
  /** v1.153.0: what sits on the bed — canvas tarp (default), a rounded fuel tank or a box body; bedPal = its paint row; star = army stars on the doors */
  bed?: 'tarp' | 'tank' | 'box'; bedPal?: number; star?: boolean }
/** Small cargo truck: rounded cab + short bonnet + canvas-covered bed, soft chunky tyres under mudguards. */
export function truckGeo(E: VEmit, o: TruckOpts) {
  const n = o.q === 0 ? 2 : 3, T = TRUCK, paint = VR.paint(o.pal), door = VR.truckDoor(o.pal), tarpR = VR.tarp(o.pal), D = at(VR.dark, 0.5, 0.5);
  const dark = (P: V3[]) => P.map(() => D);
  const paintUV = (P: V3[], nrm: V3) => P.map((p) => Math.abs(nrm[0]) > 0.6 ? at(paint, (p[2] + T.hl) / (2 * T.hl), Math.min(1, Math.max(0, (p[1] - 0.4) / 1.6)))
    : Math.abs(nrm[1]) > Math.abs(nrm[2]) ? at(paint, (p[0] + 1) / 2, (p[2] + T.hl) / (2 * T.hl)) : at(paint, (p[0] + 1) / 2, Math.min(1, p[1] / 2)));
  // ---------------------------------------------------------------- chassis + bed
  softBar(E, 'z', -0.6, 0.42, -T.hl + 0.1, 0.6, 0.74, T.cab1 - 0.1, 0.05, 1, VR.dark);
  softBar(E, 'z', -T.hw, 0.78, -T.hl, T.hw, 0.97, 0.72, 0.04, 1, VR.bed);
  // ---------------------------------------------------------------- canvas tarp over the bed (slight sag in the middle)
  const bed = o.bed ?? 'tarp', bp = VR.paint(o.bedPal ?? o.pal), bs = VR.stripe(o.bedPal ?? o.pal);
  if (bed === 'tarp') loftZ(E, [{ z: -T.hl + 0.02, w: 0.95, yb: 0.95, yt: 1.94, rt: 0.36 }, { z: -0.85, w: 0.94, yb: 0.95, yt: 1.86, rt: 0.38 }, { z: 0.7, w: 0.95, yb: 0.95, yt: 1.93, rt: 0.36 }], n + 1,
    (P, _nrm, bottom, t) => bottom ? dark(P) : P.map((p, i) => at(tarpR, (p[2] + T.hl) / (0.7 + T.hl), t[i])),
    { back: (p) => at(tarpR, 0.5 + p[0] * 0.25, (p[1] - 0.95)), front: (p) => at(tarpR, 0.5 + p[0] * 0.25, (p[1] - 0.95)) });
  else if (bed === 'tank') { // rounded fuel tank: a pill-shaped loft with domed ends, a walkway + hatches on top
    const R = 0.47, c = 1.45;
    loftZ(E, [{ z: -T.hl + 0.05, w: 0.7, yb: c - 0.36, yt: c + 0.36, rt: 0.34, rb: 0.34 }, { z: -T.hl + 0.22, w: 0.92, yb: c - R, yt: c + R, rt: R - 0.02, rb: R - 0.02 },
      { z: 0.5, w: 0.92, yb: c - R, yt: c + R, rt: R - 0.02, rb: R - 0.02 }, { z: 0.68, w: 0.7, yb: c - 0.36, yt: c + 0.36, rt: 0.34, rb: 0.34 }], n + 2,
      (P, _nrm, _b, t) => P.map((p, i) => at(bs, (p[2] + T.hl) / (0.7 + T.hl), Math.abs(t[i] - 0.5) * 2)),
      { back: (p) => at(bp, 0.5 + p[0] * 0.4, (p[1] - 1) * 0.8), front: (p) => at(bp, 0.5 + p[0] * 0.4, (p[1] - 1) * 0.8) });
    softBar(E, 'z', -0.2, c + R - 0.04, -T.hl + 0.3, 0.2, c + R + 0.04, 0.4, 0.02, 1, VR.bumper);
    for (const z of [-1.5, -0.4]) vcylE(E, 0, z, c + R - 0.02, c + R + 0.12, 0.17, 10, VR.dark);
    for (const z of [-T.hl + 0.5, 0.25]) softBar(E, 'z', -0.85, 0.9, z - 0.08, 0.85, 1.12, z + 0.08, 0.04, 1, VR.dark); // saddles
  } else { // box body (lorry): rounded corners, striped sides, rear doors
    loftZ(E, [{ z: -T.hl, w: 0.97, yb: 0.95, yt: 2.02, rt: 0.12, rb: 0.04 }, { z: 0.72, w: 0.97, yb: 0.95, yt: 2.02, rt: 0.12, rb: 0.04 }], 2,
      (P, nrm, bottom) => bottom ? dark(P) : P.map((p) => Math.abs(nrm[0]) > 0.6 ? at(bs, (p[2] + T.hl) / (0.72 + T.hl), (p[1] - 0.95) / 1.07) : at(bp, (p[0] + 1) / 2, (p[2] + T.hl) / (0.72 + T.hl))),
      { back: (p) => at(bp, 0.5 + p[0] * 0.45, (p[1] - 0.95) / 1.07), front: (p) => at(bp, 0.5 + p[0] * 0.45, (p[1] - 0.95) / 1.07) });
    const zr = -T.hl - 0.008; // rear doors: seam + handles
    E([[0.02, 1.0, zr], [-0.02, 1.0, zr], [-0.02, 1.95, zr], [0.02, 1.95, zr]], [D, D, D, D], [0, 1.5, zr + 1]);
    for (const x of [-0.14, 0.14]) softBar(E, 'z', x - 0.025, 1.2, zr - 0.05, x + 0.025, 1.7, zr, 0.01, 1, VR.bumper);
  }
  // ---------------------------------------------------------------- cab
  const cabUV = (P: V3[], nrm: V3, bottom: boolean) => bottom ? dark(P) : Math.abs(nrm[0]) > 0.7
    ? P.map((p) => at(door, (p[2] - T.cab0) / (T.cab1 - T.cab0), Math.min(1, Math.max(0, (p[1] - T.cy0) / (T.cy1 - T.cy0))))) : paintUV(P, nrm);
  loftZ(E, [{ z: T.cab0, w: 0.95, yb: T.cy0, yt: 1.9, rt: 0.24 }, { z: T.cab0 + 0.14, w: 0.97, yb: T.cy0, yt: T.cy1, rt: 0.26 }, { z: T.cab1 - 0.14, w: 0.97, yb: T.cy0, yt: T.cy1, rt: 0.26 }, { z: T.cab1, w: 0.94, yb: 0.8, yt: 1.88, rt: 0.24 }], n, cabUV,
    { back: (p) => at(paint, (p[0] + 1) / 2, p[1] / 2), front: (p) => at(paint, (p[0] + 1) / 2, p[1] / 2) });
  if (o.star) for (const sx of [-1, 1]) { const X = sx * 0.978, zc = (T.cab0 + T.cab1) / 2 - 0.05; // army star on each door
    E([[X, 0.9, zc - 0.17 * sx], [X, 0.9, zc + 0.17 * sx], [X, 1.22, zc + 0.17 * sx], [X, 1.22, zc - 0.17 * sx]], [at(VR.star, 0, 0), at(VR.star, 1, 0), at(VR.star, 1, 1), at(VR.star, 0, 1)], [0, 1.05, zc]); }
  // windows: windscreen, side windows (painted, opaque), roof marker lights (off)
  const zf = T.cab1 + 0.006, ws = o.smashed ? VR.windshieldX : VR.windshield;
  E([[-0.8, 1.2, zf], [0.8, 1.2, zf], [0.78, 1.78, zf], [-0.78, 1.78, zf]], [at(ws, 1, 0), at(ws, 0, 0), at(ws, 0, 1), at(ws, 1, 1)], [0, 1.5, zf - 1]);
  for (const sx of [-1, 1]) { const X = sx * 0.976; E([[X, 1.28, T.cab0 + 0.35], [X, 1.28, T.cab1 - 0.12], [X, 1.76, T.cab1 - 0.16], [X, 1.76, T.cab0 + 0.38]], [at(VR.rear, 0, 0), at(VR.rear, 1, 0), at(VR.rear, 1, 1), at(VR.rear, 0, 1)], [0, 1.5, (T.cab0 + T.cab1) / 2]); }
  for (const x of [-0.45, 0, 0.45]) softBar(E, 'x', x - 0.1, T.cy1 - 0.02, T.cab1 - 0.3, x + 0.1, T.cy1 + 0.07, T.cab1 - 0.18, 0.03, 1, VR.amber);
  for (const sx of [-1, 1]) { // mirrors on arms
    softBar(E, 'x', sx > 0 ? 0.96 : -1.14, 1.5, T.cab1 - 0.08, sx > 0 ? 1.14 : -0.96, 1.54, T.cab1 - 0.04, 0.015, 1, VR.dark);
    softBar(E, 'z', sx > 0 ? 1.1 : -1.2, 1.3, T.cab1 - 0.12, sx > 0 ? 1.2 : -1.1, 1.62, T.cab1, 0.03, 1, VR.bumper);
  }
  // ---------------------------------------------------------------- bonnet, grille, headlights (off), bumper with hooks
  loftZ(E, [{ z: T.cab1 - 0.06, w: 0.9, yb: 0.5, yt: 1.16, rt: 0.2 }, { z: T.hl - 0.16, w: 0.9, yb: 0.5, yt: 1.13, rt: 0.22 }, { z: T.hl - 0.02, w: 0.85, yb: 0.52, yt: 1.06, rt: 0.18 }], n, (P, nrm, b) => b ? dark(P) : paintUV(P, nrm),
    { back: (p) => at(paint, (p[0] + 1) / 2, p[1] / 2), front: (p) => at(paint, (p[0] + 1) / 2, p[1] / 2) });
  const zn = T.hl - 0.012;
  E([[-0.42, 0.58, zn], [0.42, 0.58, zn], [0.42, 1.0, zn], [-0.42, 1.0, zn]], [at(VR.grille, 0, 0), at(VR.grille, 1, 0), at(VR.grille, 1, 1), at(VR.grille, 0, 1)], [0, 0.8, zn - 1]);
  for (const sx of [-1, 1]) disc(E, [sx * 0.64, 0.8, zn + 0.002], 0.14, [0, 0, 1], VR.head, n * 4);
  softBar(E, 'x', -0.96, 0.4, T.hl - 0.06, 0.96, 0.6, T.hl + 0.1, 0.06, n, VR.bumper);
  for (const sx of [-1, 1]) softBar(E, 'x', sx * 0.55 - 0.05, 0.46, T.hl + 0.1, sx * 0.55 + 0.05, 0.56, T.hl + 0.18, 0.02, 1, VR.amber);
  // rear: bumper bar with tail lights + plate
  softBar(E, 'x', -0.96, 0.55, -T.hl - 0.12, 0.96, 0.78, -T.hl + 0.02, 0.05, n, VR.bumper);
  const zr = -T.hl - 0.126;
  for (const sx of [-1, 1]) E([[sx * 0.62, 0.6, zr], [sx * 0.88, 0.6, zr], [sx * 0.88, 0.74, zr], [sx * 0.62, 0.74, zr]], [at(VR.tail, 0, 0), at(VR.tail, 1, 0), at(VR.tail, 1, 1), at(VR.tail, 0, 1)], [sx * 0.75, 0.67, zr + 1]);
  E([[-0.2, 0.6, zr], [0.2, 0.6, zr], [0.2, 0.74, zr], [-0.2, 0.74, zr]], [at(VR.plate, 1, 0), at(VR.plate, 0, 0), at(VR.plate, 0, 1), at(VR.plate, 1, 1)], [0, 0.67, zr + 1]);
  // fuel tank (rounded) on the left between the wheels
  softBar(E, 'z', -0.98, 0.42, 0.2, -0.62, 0.74, 0.95, 0.14, n, VR.bumper);
  // ---------------------------------------------------------------- wheels under rounded mudguards
  const seg = o.q === 0 ? 10 : 14;
  T.axle.forEach((z, ai) => [-1, 1].forEach((sx, si) => {
    softWheel(E, sx, 0.8, T.r, z, 0.3, seg, o.flat === ai * 2 + si);
    fender(E, sx, 0.62, 0.99, T.r, z, T.r + 0.08, 0.05, o.q === 0 ? 5 : 7, z > 0 ? paint : VR.bed);
  }));
}
