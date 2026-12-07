// Cartoon vehicles (pure geometry, no Babylon). Rounded low-poly shapes built from lofted rounded-rectangle
// sections; every detail (doors, handles, rust, moss, windows, lights, grille, rims) comes from the painted atlas
// (regions.ts / atlas.ts), so a whole car is ~600 triangles in ONE material that every vehicle on the map shares.
// Faces are emitted in vehicle-local space (x right, y up, z = nose) with a reference point INSIDE the shape;
// the emitter winds every face away from it, so no surface can end up facing inwards (= invisible from outside).
import { type UVR, VR, CAR, at } from './regions';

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
function rrect(ha: number, b0: number, b1: number, rt: number, rb: number, n: number): { p: [number, number]; tag: number }[] {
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
  ws.forEach(([sx, z], i) => wheel(E, sx, 0.82, CAR.r, z, 0.22, o.q === 0 ? 10 : 14, i === o.flat));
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
