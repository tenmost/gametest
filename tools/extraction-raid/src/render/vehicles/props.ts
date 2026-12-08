// v1.149.0 (Dainis: "make the repair garage + petrol station feel designed — same cartoon style as the new
// vehicles"): rounded cartoon props on the shared vehicle atlas (no new materials / draw calls). Every builder is
// pure geometry in a local frame (x right, y up, z forward, y 0 = the ground it stands on); faces go through the
// VEmit emitter with a reference point inside the shape, so nothing can face inwards.
//  FBI SUV · petrol pump · scrap pile · stripped chassis · engine block · rim stack · skip bin · rugged case ·
//  water-filled barrier · light tower trailer · containment pod · sensor dish · engine hoist · tyre changer ·
//  rolling tool chest · propane cage · ice chest · roof AC unit · striped awning · loose parts (bumper, exhaust)
import { VR, at, type UVR } from './regions';
import { type VEmit, type V3, type UV, rrect, outN, disc, softBar, wheel, softWheel } from './geo';
import { through, shift, turnY, topRect, sideRect, vcyl, tubeZ } from './tank';

/** Upright rectangle on a z plane facing +z (dir 1) or −z (−1). */
export function rectZ(E: VEmit, x0: number, y0: number, x1: number, y1: number, z: number, dir: 1 | -1, reg: UVR, k = 1) {
  // Babylon is left-handed: seen from the front of a +z face, +x is on the LEFT, so u runs from x1 to x0 (text reads right)
  const uv: UV[] = dir > 0 ? [at(reg, 1, 0), at(reg, 0, 0), at(reg, 0, 1), at(reg, 1, 1)] : [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)];
  E([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], uv, [(x0 + x1) / 2, (y0 + y1) / 2, z - dir], k);
}
/** Round tube along a polyline (rings per segment, end caps). */
export function tubePath(E: VEmit, pts: V3[], r: number, seg: number, reg: UVR, k = 1) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, t: V3 = [d[0] / L, d[1] / L, d[2] / L];
    const up: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u: V3 = [t[1] * up[2] - t[2] * up[1], t[2] * up[0] - t[0] * up[2], t[0] * up[1] - t[1] * up[0]], ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
    const v: V3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    const P = (c: V3, q: number): V3 => [c[0] + (u[0] * Math.cos(q) + v[0] * Math.sin(q)) * r, c[1] + (u[1] * Math.cos(q) + v[1] * Math.sin(q)) * r, c[2] + (u[2] * Math.cos(q) + v[2] * Math.sin(q)) * r];
    const m: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    for (let j = 0; j < seg; j++) { const q0 = (j / seg) * Math.PI * 2, q1 = ((j + 1) / seg) * Math.PI * 2;
      E([P(a, q0), P(a, q1), P(b, q1), P(b, q0)], [at(reg, j / seg, 0), at(reg, (j + 1) / seg, 0), at(reg, (j + 1) / seg, 1), at(reg, j / seg, 1)], m, k); }
    if (i === 0) disc(E, a, r, [-t[0], -t[1], -t[2]], reg, seg);
    if (i === pts.length - 2) disc(E, b, r, t, reg, seg);
  }
}
/** Hexahedron from 8 corners (bottom 0-3 ccw seen from above, top 4-7), one region per face; skip = face indices to leave out (0 bottom, 1 top, 2..5 sides). */
export function hexa8(E: VEmit, C: V3[], reg: UVR | UVR[], skip: number[] = [], k = 1) {
  const R = (i: number) => (Array.isArray(reg[0]) ? (reg as UVR[])[i] : (reg as UVR));
  const ref: V3 = [0, 0, 0]; for (const p of C) { ref[0] += p[0] / 8; ref[1] += p[1] / 8; ref[2] += p[2] / 8; }
  const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  F.forEach((f, i) => { if (skip.includes(i)) return; const r = R(i); E(f.map((j) => C[j]), [at(r, 0, 0), at(r, 1, 0), at(r, 1, 1), at(r, 0, 1)], ref, k); });
}
const rng = (seed: number) => { let h = (seed * 2654435761) >>> 0 || 1; return () => { h = (h * 16807) % 2147483647; return h / 2147483647; }; };

// ============================================================================ FBI SUV (= VEH.suv 1.96 × 4.8 × 1.85 m)
export interface SuvOpts { pal: number; fbi: boolean; doorOpen?: boolean; hatchOpen?: boolean; smashed?: boolean; q: 0 | 1 | 2 }
export function suvGeo(E: VEmit, o: SuvOpts) {
  const n = o.q === 0 ? 2 : 3, side = VR.carSide(o.pal), paint = VR.paint(o.pal), hl = 2.4, YB = 0.42, YT = 1.12;
  const ST: [number, number, number, number, number][] = [
    [-hl, 0.9, 0.5, 1.02, 0.16], [-hl + 0.14, 0.97, 0.44, 1.1, 0.2], [-1.0, 0.98, YB, YT, 0.22], [1.2, 0.98, YB, 1.1, 0.22], [2.1, 0.96, 0.46, 1.02, 0.2], [hl, 0.88, 0.52, 0.95, 0.16]];
  const ring = (s: typeof ST[number]) => rrect(s[1], s[2], s[3], s[4], 0.08, n);
  const sideUV = (p: V3): UV => at(side, (p[2] + hl) / (2 * hl), Math.min(1, Math.max(0, (p[1] - YB) / (YT - YB))));
  const topUV = (p: V3): UV => at(paint, (p[0] + 1) / 2, (p[2] + hl) / (2 * hl));
  const faceUV = (p: V3): UV => at(paint, (p[0] + 1) / 2, Math.min(1, p[1] / 1.2));
  for (let i = 0; i < ST.length - 1; i++) {
    const A = ring(ST[i]), B = ring(ST[i + 1]), za = ST[i][0], zb = ST[i + 1][0];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, P: V3[] = [[A[k].p[0], A[k].p[1], za], [A[k2].p[0], A[k2].p[1], za], [B[k2].p[0], B[k2].p[1], zb], [B[k].p[0], B[k].p[1], zb]];
      const ref: V3 = [0, (ST[i][2] + ST[i][3]) / 2, (za + zb) / 2], N = outN(P, ref), L = Math.hypot(...N) || 1, nx = N[0] / L, ny = N[1] / L, nz = N[2] / L;
      E(P, ny < -0.6 ? P.map(() => at(VR.dark, 0.5, 0.5)) : Math.abs(nx) >= Math.max(ny, Math.abs(nz)) * 0.8 ? P.map(sideUV) : ny >= Math.abs(nz) ? P.map(topUV) : P.map(faceUV), ref);
    }
  }
  for (const [s, dir] of [[ST[0], -1], [ST[ST.length - 1], 1]] as [typeof ST[number], number][]) { const P = ring(s).map((q) => [q.p[0], q.p[1], s[0]] as V3); E(P, P.map(faceUV), [0, (s[2] + s[3]) / 2, s[0] - dir]); }
  // cabin: boxy-but-soft greenhouse, long roof (SUV)
  const CB: [number, number, number, number, number][] = [[1.08, 0.95, -2.3, 1.25, 0.24], [1.2, 0.93, -2.27, 1.13, 0.23], [1.73, 0.86, -2.19, 0.46, 0.2], [1.84, 0.8, -2.11, 0.3, 0.16]];
  const cring = (c: typeof CB[number]) => { const out: { p: V3; tag: number }[] = [], [y, xe, z0, z1, rc] = c;
    ([[xe - rc, z1 - rc, 0], [-xe + rc, z1 - rc, Math.PI / 2], [-xe + rc, z0 + rc, Math.PI], [xe - rc, z0 + rc, Math.PI * 1.5]] as [number, number, number][]).forEach(([cx, cz, a0], tag) => {
      for (let k = 0; k <= n; k++) { const a = a0 + (k / n) * Math.PI / 2; out.push({ p: [cx + Math.cos(a) * rc, y, cz + Math.sin(a) * rc], tag }); } });
    return out; };
  const glassF = o.smashed ? VR.windshieldX : VR.windshield, glassS = o.smashed ? VR.sideX : VR.side;
  for (let i = 0; i < CB.length - 1; i++) {
    const A = cring(CB[i]), B = cring(CB[i + 1]), ref: V3 = [0, CB[0][0] - 0.3, (CB[i][2] + CB[i][3]) / 2];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, P = [A[k].p, A[k2].p, B[k2].p, B[k].p], corner = A[k].tag === A[k2].tag;
      let uv: UV[];
      if (i !== 1 || corner) uv = P.map((p) => Math.abs(p[0]) > 0.5 ? at(paint, (p[2] + hl) / (2 * hl), (p[1] - 1.0) / 0.9) : at(paint, (p[0] + 1) / 2, (p[1] - 1.0) / 0.9));
      else { const edge = A[k].tag, c2 = (p: V3) => (p[1] < 1.4 ? CB[1] : CB[2]), vv = (p: V3) => (p[1] < 1.4 ? 0 : 1);
        if (edge === 0 || edge === 2) { const reg = edge === 0 ? glassF : VR.rear, s = edge === 0 ? 1 : -1; uv = P.map((p) => { const c = c2(p), xh = c[1] - c[4]; return at(reg, 0.5 + s * p[0] / (2 * xh) * 0.999, vv(p)); }); }
        else uv = P.map((p) => { const c = c2(p), z0 = c[2] + c[4], z1 = c[3] - c[4]; return at(glassS, (p[2] - z0) / (z1 - z0), vv(p)); }); }
      E(P, uv, ref);
    }
  }
  { const T = cring(CB[CB.length - 1]).map((q) => q.p); E(T, T.map(topUV), [0, 1.2, -1]); }
  // front: grille, headlights (off), bumpers + a push bar on the FBI ones; back: tail lights, plate, spare wheel
  for (const sx of [-1, 1]) disc(E, [sx * 0.6, 0.84, hl + 0.006], 0.13, [0, 0, 1], VR.head, n * 4);
  rectZ(E, -0.36, 0.58, 0.36, 0.9, hl + 0.008, 1, VR.grille);
  for (const sx of [-1, 1]) rectZ(E, sx > 0 ? 0.52 : -0.8, 0.78, sx > 0 ? 0.8 : -0.52, 0.98, -hl - 0.006, -1, VR.tail);
  rectZ(E, -0.24, 0.6, 0.24, 0.74, -hl - 0.008, -1, VR.plate);
  for (const s of [-1, 1]) softBar(E, 'x', -0.95, 0.32, s > 0 ? hl - 0.08 : -hl - 0.16, 0.95, 0.56, s > 0 ? hl + 0.16 : -hl + 0.08, 0.07, n, VR.bumper);
  if (o.fbi) { for (const x of [-0.45, 0.45]) softBar(E, 'z', x - 0.05, 0.36, hl + 0.16, x + 0.05, 1.0, hl + 0.3, 0.03, 1, VR.dark); softBar(E, 'x', -0.55, 0.86, hl + 0.18, 0.55, 0.96, hl + 0.3, 0.03, 1, VR.dark); }
  else tubeZ(E, 0, 0.92, [[-hl - 0.24, 0.32], [-hl - 0.02, 0.32]], o.q === 0 ? 8 : 12, VR.dark, VR.rim);
  for (const sx of [-1, 1]) softBar(E, 'z', sx > 0 ? 0.92 : -1.08, 1.14, 0.95, sx > 0 ? 1.08 : -0.92, 1.3, 1.12, 0.03, 1, paint); // mirrors
  for (const sx of [-1, 1]) softBar(E, 'z', sx * 0.62 - 0.035, 1.84, -1.9, sx * 0.62 + 0.035, 1.9, 0.1, 0.015, 1, VR.dark); // roof rails
  if (o.fbi) { // light bar (the flashing glows are CrashView sprites) + FBI on the doors + tailgate
    softBar(E, 'x', -0.6, 1.86, -0.2, 0.6, 1.99, 0.12, 0.05, n, VR.dark);
    rectZ(E, -0.56, 1.875, 0.56, 1.975, 0.125, 1, VR.lightbar); rectZ(E, -0.56, 1.875, 0.56, 1.975, -0.205, -1, VR.lightbar);
    for (const sx of [-1, 1]) sideRect(E, sx, sx * 0.988, -0.25, 0.85, 0.62, 0.95, VR.fbi);
    rectZ(E, -0.42, 0.98, 0.42, 1.1, -hl - 0.008, -1, VR.fbi);
  }
  // wheels: soft tyres under the body
  for (const [sx, z] of [[-1, -1.55], [1, -1.55], [-1, 1.55], [1, 1.55]] as [number, number][]) softWheel(E, sx, 0.84, 0.42, z, 0.3, o.q === 0 ? 10 : 14, false);
  if (o.doorOpen) { // driver's door swung open (dark door opening behind it)
    sideRect(E, -1, -0.99, -0.12, 0.98, 0.5, 1.1, VR.inside);
    const D = through(E, turnY(-1.0, -0.98, 0.98));
    softBar(D, 'z', -1.05, 0.48, -0.1, -0.97, 1.14, 0.96, 0.03, 1, paint);
    sideRect(D, -1, -1.052, 0.0, 0.88, 1.16, 1.64, glassS);
    softBar(D, 'z', -1.05, 1.14, -0.1, -0.99, 1.68, -0.04, 0.02, 1, paint);
  }
  if (o.hatchOpen) { // tailgate lifted up and back over the roof line
    rectZ(E, -0.78, 0.62, 0.78, 1.68, -hl - 0.012, -1, VR.inside);
    const a = 1.15, c = Math.cos(a), s2 = Math.sin(a), H = (x: number, d: number, t: number): V3 => [x, 1.8 + s2 * d + c * t, -2.14 - c * d + s2 * t];
    const w = 0.8, L = 1.15;
    hexa8(E, [H(-w, 0, 0), H(w, 0, 0), H(w, L, 0), H(-w, L, 0), H(-w, 0, 0.07), H(w, 0, 0.07), H(w, L, 0.07), H(-w, L, 0.07)], [VR.dark, paint, paint, paint, paint, paint]);
  }
}

// ============================================================================ pickup (v1.156.0, Dainis: the old boxy pickup didn't fit)
/** Rounded cartoon pickup, ~5.2 × 1.9 m (= VEH.pickup): short two-door cab, covered bed with rails, chunky soft tyres. */
export function pickupGeo(E: VEmit, o: { pal: number; smashed?: boolean; q: 0 | 1 | 2 }) {
  const n = o.q === 0 ? 2 : 3, side = VR.carSide(o.pal), paint = VR.paint(o.pal), hl = 2.6, YB = 0.44, YT = 1.05;
  const ST: [number, number, number, number, number][] = [
    [-hl, 0.9, 0.5, 0.98, 0.14], [-hl + 0.14, 0.96, 0.46, YT, 0.18], [-1.0, 0.97, YB, YT, 0.2], [1.3, 0.97, YB, YT, 0.22], [2.25, 0.95, 0.48, 0.98, 0.2], [hl, 0.86, 0.52, 0.9, 0.16]];
  const ring = (s: typeof ST[number]) => rrect(s[1], s[2], s[3], s[4], 0.08, n);
  const sideUV = (p: V3): UV => at(side, (p[2] + hl) / (2 * hl), Math.min(1, Math.max(0, (p[1] - YB) / (YT - YB))));
  const topUV = (p: V3): UV => at(paint, (p[0] + 1) / 2, (p[2] + hl) / (2 * hl));
  const faceUV = (p: V3): UV => at(paint, (p[0] + 1) / 2, Math.min(1, p[1] / 1.2));
  for (let i = 0; i < ST.length - 1; i++) {
    const A = ring(ST[i]), B = ring(ST[i + 1]), za = ST[i][0], zb = ST[i + 1][0];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, P: V3[] = [[A[k].p[0], A[k].p[1], za], [A[k2].p[0], A[k2].p[1], za], [B[k2].p[0], B[k2].p[1], zb], [B[k].p[0], B[k].p[1], zb]];
      const ref: V3 = [0, (ST[i][2] + ST[i][3]) / 2, (za + zb) / 2], N = outN(P, ref), L = Math.hypot(...N) || 1, nx = N[0] / L, ny = N[1] / L, nz = N[2] / L;
      E(P, ny < -0.6 ? P.map(() => at(VR.dark, 0.5, 0.5)) : Math.abs(nx) >= Math.max(ny, Math.abs(nz)) * 0.8 ? P.map(sideUV) : ny >= Math.abs(nz) ? P.map(topUV) : P.map(faceUV), ref);
    }
  }
  for (const [s, dir] of [[ST[0], -1], [ST[ST.length - 1], 1]] as [typeof ST[number], number][]) { const P = ring(s).map((q) => [q.p[0], q.p[1], s[0]] as V3); E(P, P.map(faceUV), [0, (s[2] + s[3]) / 2, s[0] - dir]); }
  // short cab
  const CB: [number, number, number, number, number][] = [[1.0, 0.95, -0.6, 1.4, 0.24], [1.12, 0.93, -0.57, 1.28, 0.23], [1.7, 0.86, -0.49, 0.62, 0.2], [1.8, 0.8, -0.42, 0.47, 0.16]];
  const cring = (c: typeof CB[number]) => { const out: { p: V3; tag: number }[] = [], [y, xe, z0, z1, rc] = c;
    ([[xe - rc, z1 - rc, 0], [-xe + rc, z1 - rc, Math.PI / 2], [-xe + rc, z0 + rc, Math.PI], [xe - rc, z0 + rc, Math.PI * 1.5]] as [number, number, number][]).forEach(([cx, cz, a0], tag) => {
      for (let k = 0; k <= n; k++) { const a = a0 + (k / n) * Math.PI / 2; out.push({ p: [cx + Math.cos(a) * rc, y, cz + Math.sin(a) * rc], tag }); } });
    return out; };
  const glassF = o.smashed ? VR.windshieldX : VR.windshield, glassS = o.smashed ? VR.sideX : VR.side;
  for (let i = 0; i < CB.length - 1; i++) {
    const A = cring(CB[i]), B = cring(CB[i + 1]), ref: V3 = [0, CB[0][0] - 0.3, (CB[i][2] + CB[i][3]) / 2];
    for (let k = 0; k < A.length; k++) {
      const k2 = (k + 1) % A.length, P = [A[k].p, A[k2].p, B[k2].p, B[k].p], corner = A[k].tag === A[k2].tag;
      let uv: UV[];
      if (i !== 1 || corner) uv = P.map((p) => Math.abs(p[0]) > 0.5 ? at(paint, (p[2] + hl) / (2 * hl), (p[1] - 1.0) / 0.9) : at(paint, (p[0] + 1) / 2, (p[1] - 1.0) / 0.9));
      else { const edge = A[k].tag, c2 = (p: V3) => (p[1] < 1.4 ? CB[1] : CB[2]), vv = (p: V3) => (p[1] < 1.4 ? 0 : 1);
        if (edge === 0 || edge === 2) { const reg = edge === 0 ? glassF : VR.rear, s = edge === 0 ? 1 : -1; uv = P.map((p) => { const c = c2(p), xh = c[1] - c[4]; return at(reg, 0.5 + s * p[0] / (2 * xh) * 0.999, vv(p)); }); }
        else uv = P.map((p) => { const c = c2(p), z0 = c[2] + c[4], z1 = c[3] - c[4]; return at(glassS, (p[2] - z0) / (z1 - z0), vv(p)); }); }
      E(P, uv, ref);
    }
  }
  { const T = cring(CB[CB.length - 1]).map((q) => q.p); E(T, T.map(topUV), [0, 1.2, 0]); }
  // covered bed: dark canvas cover with rounded rails along the sides, tailgate handle
  { const y = YT + 0.006, z0 = -hl + 0.22, z1 = -0.68, D = at(VR.dark, 0.5, 0.5); E([[-0.74, y, z0], [0.74, y, z0], [0.74, y, z1], [-0.74, y, z1]], [D, D, D, D], [0, 0.6, (z0 + z1) / 2]); }
  for (const sx of [-1, 1]) softBar(E, 'z', sx > 0 ? 0.78 : -0.96, YT - 0.04, -hl + 0.08, sx > 0 ? 0.96 : -0.78, YT + 0.1, -0.64, 0.04, n, paint);
  softBar(E, 'x', -0.78, YT - 0.04, -0.68, 0.78, YT + 0.1, -0.6, 0.03, 1, paint);
  rectZ(E, -0.2, 0.8, 0.2, 0.88, -hl - 0.008, -1, VR.dark);
  // front: grille, headlights (off), bumpers; back: tail lights, plate, tow hitch
  for (const sx of [-1, 1]) disc(E, [sx * 0.6, 0.8, hl + 0.006], 0.12, [0, 0, 1], VR.head, n * 4);
  rectZ(E, -0.36, 0.56, 0.36, 0.84, hl + 0.008, 1, VR.grille);
  for (const sx of [-1, 1]) rectZ(E, sx > 0 ? 0.6 : -0.82, 0.72, sx > 0 ? 0.82 : -0.6, 0.94, -hl - 0.006, -1, VR.tail);
  rectZ(E, -0.24, 0.56, 0.24, 0.7, -hl - 0.008, -1, VR.plate);
  for (const s of [-1, 1]) softBar(E, 'x', -0.95, 0.32, s > 0 ? hl - 0.08 : -hl - 0.16, 0.95, 0.56, s > 0 ? hl + 0.16 : -hl + 0.08, 0.07, n, VR.bumper);
  softBar(E, 'z', -0.06, 0.36, -hl - 0.34, 0.06, 0.44, -hl - 0.15, 0.02, 1, VR.dark);
  for (const sx of [-1, 1]) softBar(E, 'z', sx > 0 ? 0.92 : -1.08, 1.1, 1.0, sx > 0 ? 1.08 : -0.92, 1.26, 1.17, 0.03, 1, paint); // mirrors
  for (const [sx, z] of [[-1, -1.7], [1, -1.7], [-1, 1.7], [1, 1.7]] as [number, number][]) softWheel(E, sx, 0.84, 0.42, z, 0.3, o.q === 0 ? 10 : 14, false);
}

// ============================================================================ petrol pump (on the island top)
export function pumpGeo(E: VEmit, q: 0 | 1 | 2) {
  const n = q === 0 ? 2 : 3, seg = q === 0 ? 6 : 10;
  softBar(E, 'x', -0.44, 0, -0.27, 0.44, 0.22, 0.27, 0.04, 1, VR.dark); // plinth
  softBar(E, 'x', -0.4, 0.22, -0.24, 0.4, 1.28, 0.24, 0.1, n, VR.paint(1)); // red body
  softBar(E, 'x', -0.43, 1.28, -0.27, 0.43, 1.66, 0.27, 0.12, n, VR.paint(5)); // white head
  softBar(E, 'x', -0.45, 1.66, -0.29, 0.45, 1.74, 0.29, 0.04, 1, VR.paint(1));
  for (const d of [-1, 1] as (1 | -1)[]) { rectZ(E, -0.34, 0.68, 0.34, 1.2, d * 0.242, d, VR.pumpface); rectZ(E, -0.36, 1.36, 0.36, 1.58, d * 0.272, d, VR.stripe(1)); }
  softBar(E, 'z', 0.4, 0.62, -0.1, 0.5, 0.98, 0.1, 0.03, 1, VR.dark); // nozzle holster
  tubePath(E, [[0.47, 0.7, 0.06], [0.62, 0.42, 0.12], [0.66, 0.12, 0.05], [0.6, 0.12, -0.16], [0.52, 0.5, -0.12], [0.48, 0.86, -0.05]], 0.028, seg, VR.dark);
  softBar(E, 'z', 0.45, 0.82, -0.05, 0.56, 0.95, 0.12, 0.02, 1, VR.dark); // nozzle
}

// ============================================================================ scrap yard
/** Lumpy pile of scrap: rusty mound of bent panels + sticking-out plates, pipes and a wheel. r = radius, h = height. */
export function pileGeo(E: VEmit, seed: number, r: number, h: number, q: 0 | 1 | 2) {
  const R = rng(seed), N = q === 0 ? 9 : 13, rings: V3[][] = [];
  const lev: [number, number][] = [[1, 0], [0.82, 0.34], [0.55, 0.68], [0.25, 0.92]];
  for (const [f, y] of lev) { const ring: V3[] = []; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2 + y * 0.6, j = 0.8 + R() * 0.4; ring.push([Math.cos(a) * r * f * j, y * h * (0.9 + R() * 0.2), Math.sin(a) * r * f * j]); } rings.push(ring); }
  const regs: UVR[] = [VR.bumper, VR.bumper, VR.paint(0), VR.paint(1), VR.paint(3), VR.paint(4), VR.paint(6), VR.dark, VR.bumper];
  const ctr: V3 = [0, h * 0.35, 0];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < N; k++) {
    const A = rings[i][k], B = rings[i][(k + 1) % N], C = rings[i + 1][(k + 1) % N], D = rings[i + 1][k], reg = regs[Math.floor(R() * regs.length)];
    E([A, B, C, D], [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)], ctr, 0.85 + R() * 0.3);
  }
  { const top: V3 = [0, h, 0], T = rings[rings.length - 1]; for (let k = 0; k < N; k++) E([T[k], T[(k + 1) % N], top], [at(VR.bumper, 0, 0), at(VR.bumper, 1, 0), at(VR.bumper, 0.5, 1)], ctr); }
  // sticking-out panels (car doors / bonnets in palette colours), pipes, a wheel
  for (let k = 0; k < 4; k++) {
    const a = R() * Math.PI * 2, d = r * (0.3 + R() * 0.35), y = h * (0.3 + R() * 0.45), p = R() < 0.5 ? 1 : 4;
    const P = through(E, (v) => { const t = turnY(a)(v); return [t[0] + Math.cos(a) * d, t[1] + y, t[2] - Math.sin(a) * d] as V3; });
    softBar(through(P, (v) => [v[0], v[1] * 0.9 + v[2] * 0.45, v[2] * 0.9 - v[1] * 0.45]), 'z', -0.42, -0.03, -0.55, 0.42, 0.03, 0.55, 0.02, 1, VR.paint([0, 1, 3, 4, 6][(p + k) % 5]));
  }
  for (let k = 0; k < 2; k++) { const a = R() * Math.PI * 2, y = h * (0.25 + R() * 0.5), L = r * 0.9;
    tubePath(E, [[Math.cos(a) * r * 0.2, y, Math.sin(a) * r * 0.2], [Math.cos(a) * L, y + 0.45 + R() * 0.3, Math.sin(a) * L]], 0.07, q === 0 ? 6 : 8, VR.dark); }
  { const a = R() * Math.PI * 2, d = r * 0.62; softWheel(through(E, (v) => { const t: V3 = [v[1] - 0.33, v[0], v[2]]; const u = turnY(a)(t); return [u[0] + Math.cos(a) * d, u[1] + h * 0.55, u[2] - Math.sin(a) * d]; }), 1, 0.0, 0.33, 0, 0.24, q === 0 ? 8 : 12, false); }
}

/** Stripped chassis on blocks: ladder frame, axles, engine block, seat, two rear wheels left. Local z = nose. */
export function chassisGeo(E: VEmit, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  for (const sx of [-1, 1]) softBar(E, 'z', sx * 0.55 - 0.07, 0.5, -2.05, sx * 0.55 + 0.07, 0.68, 2.05, 0.03, 1, VR.bumper);
  for (const z of [-1.9, -0.7, 0.5, 1.9]) softBar(E, 'x', -0.55, 0.52, z - 0.06, 0.55, 0.64, z + 0.06, 0.02, 1, VR.bumper);
  for (const z of [-1.45, 1.4]) tubePath(E, [[-0.82, 0.38, z], [0.82, 0.38, z]], 0.06, seg, VR.dark);
  for (const sx of [-1, 1]) { softWheel(E, sx, 0.84, 0.38, -1.45, 0.26, q === 0 ? 10 : 14, false); disc(E, [sx * 0.86, 0.38, 1.4], 0.14, [sx, 0, 0], VR.dark, seg); }
  for (const sx of [-1, 1]) softBar(E, 'x', sx * 0.84 - 0.25, 0, 1.15, sx * 0.84 + 0.25, 0.3, 1.65, 0.03, 1, VR.heli); // concrete blocks under the front axle
  softBar(E, 'z', -0.36, 0.64, 0.9, 0.36, 1.2, 1.85, 0.08, 2, VR.paint(0)); // engine block
  softBar(E, 'z', -0.3, 1.2, 1.0, 0.3, 1.32, 1.75, 0.04, 1, VR.dark);
  tubePath(E, [[0.36, 0.9, 1.2], [0.5, 0.7, 0.6], [0.3, 0.45, -0.6], [0.25, 0.42, -2.2]], 0.05, seg, VR.dark); // exhaust
  softBar(E, 'z', -0.5, 0.68, -0.5, 0.1, 0.85, 0.2, 0.06, 2, VR.paint(1)); softBar(E, 'z', -0.5, 0.85, -0.55, 0.1, 1.45, -0.4, 0.06, 2, VR.paint(1)); // seat
  tubePath(E, [[-0.2, 0.85, 0.75], [-0.2, 1.3, 0.55]], 0.03, 6, VR.dark); disc(E, [-0.2, 1.32, 0.52], 0.18, [0, 0.5, -0.86], VR.dark, seg); // steering wheel
}

/** Engine block (on a pallet drawn by the toon kit): block, head, valve cover, manifold, pulleys. y 0 = pallet top. */
export function engineGeo(E: VEmit, pal: number, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  softBar(E, 'z', -0.34, 0, -0.45, 0.34, 0.5, 0.45, 0.07, 2, VR.paint(pal));
  softBar(E, 'z', -0.3, 0.5, -0.42, 0.3, 0.66, 0.42, 0.04, 1, VR.paint(pal));
  softBar(E, 'z', -0.22, 0.66, -0.38, 0.22, 0.78, 0.38, 0.05, 2, VR.dark);
  for (let k = 0; k < 4; k++) tubePath(E, [[0.3, 0.55, -0.3 + k * 0.2], [0.46, 0.5, -0.3 + k * 0.2], [0.48, 0.22, -0.1]], 0.04, 6, VR.bumper);
  for (const [y, r] of [[0.32, 0.16], [0.14, 0.11]]) disc(E, [0, y, 0.456], r, [0, 0, 1], VR.dark, seg);
}

/** Stack of loose rims (rusty orange faces up). */
export function rimStack(E: VEmit, n: number, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  for (let k = 0; k < n; k++) { const y = k * 0.2, dx = (k % 2 ? 0.03 : -0.02), dz = (k % 3 ? 0.02 : -0.03); vcyl(E, dx, dz, y, y + 0.19, 0.3, seg, VR.dark, VR.rim); }
}

/** Skip bin (industrial waste container): tapered walls, open top filled with scrap, lifting lugs. Local z = long. */
export function skipGeo(E: VEmit, pal: number, q: 0 | 1 | 2) {
  const P = VR.paint(pal), H = 1.4, b = [0.62, 1.3], t = [0.85, 1.75];
  const C = (w: number, l: number, y: number): V3[] => [[-w, y, -l], [w, y, -l], [w, y, l], [-w, y, l]];
  const lo = C(b[0], b[1], 0.08), hi = C(t[0], t[1], H);
  hexa8(E, [...lo, ...hi], [VR.dark, P, P, P, P, P], [1]);
  const li = C(t[0] - 0.08, t[1] - 0.08, H), lb = C(b[0] - 0.06, b[1] - 0.06, 0.3); // inside walls (seen over the rim)
  for (let i = 0; i < 4; i++) E([li[i], li[(i + 1) % 4], lb[(i + 1) % 4], lb[i]], [at(VR.inside, 0, 1), at(VR.inside, 1, 1), at(VR.inside, 1, 0), at(VR.inside, 0, 0)], [li[i][0] * 3, H, li[i][2] * 3]);
  for (let i = 0; i < 4; i++) E([hi[i], hi[(i + 1) % 4], li[(i + 1) % 4], li[i]], [at(P, 0, 0), at(P, 1, 0), at(P, 1, 1), at(P, 0, 1)], [0, H - 1, 0]); // rim
  const fill = C(t[0] - 0.12, t[1] - 0.12, H - 0.28); E(fill, fill.map((p) => at(VR.bumper, (p[0] + 1) / 2, (p[2] + 2) / 4)), [0, 0, 0]);
  const R = rng(pal * 7 + 3); for (let k = 0; k < 5; k++) { const x = (R() - 0.5) * 1.2, z = (R() - 0.5) * 2.6; tubePath(E, [[x, H - 0.3, z], [x + (R() - 0.5) * 0.8, H + 0.25 + R() * 0.3, z + (R() - 0.5) * 0.8]], 0.05, 6, k % 2 ? VR.dark : VR.bumper); }
  for (const s of [-1, 1]) for (const z of [-1, 1]) softBar(E, 'z', s > 0 ? 0.78 : -0.98, 0.95, z * 0.9 - 0.12, s > 0 ? 0.98 : -0.78, 1.2, z * 0.9 + 0.12, 0.03, 1, VR.dark);
  sideRect(E, 1, 0.86, -0.5, 0.5, 0.75, 1.05, VR.warn);
}

/** Rugged equipment case (black with orange latches) or an olive army case. */
export function caseGeo(E: VEmit, w: number, l: number, h: number, olive: boolean) {
  const body = olive ? VR.olive : VR.dark;
  softBar(E, 'z', -w / 2, 0, -l / 2, w / 2, h, l / 2, 0.06, 2, body);
  softBar(E, 'z', -w / 2 - 0.012, h * 0.62, -l / 2 - 0.012, w / 2 + 0.012, h * 0.68, l / 2 + 0.012, 0.01, 1, body);
  for (const x of [-w * 0.3, w * 0.3]) softBar(E, 'z', x - 0.06, h * 0.5, l / 2 - 0.02, x + 0.06, h * 0.72, l / 2 + 0.03, 0.01, 1, VR.paint(4)); // latches
  softBar(E, 'x', -w * 0.18, h, -0.03, w * 0.18, h + 0.05, 0.03, 0.01, 1, VR.dark); // handle
}

/** Water-filled plastic barrier: rounded white block with a blue band, length along z. */
export function barrierGeo(E: VEmit, len: number) {
  softBar(E, 'z', -0.3, 0, -len / 2, 0.3, 1.0, len / 2, 0.14, 2, VR.paint(5));
  softBar(E, 'z', -0.31, 0.56, -len / 2 + 0.05, 0.31, 0.72, len / 2 - 0.05, 0.03, 1, VR.paint(0));
  for (const z of [-len / 2 + 0.3, len / 2 - 0.3]) vcyl(E, 0, z, 1.0, 1.06, 0.09, 8, VR.paint(0), VR.paint(0));
}

/** Light-tower trailer: white generator box on two wheels, mast with a bar of 4 lamps, outriggers. */
export function lightTowerGeo(E: VEmit, q: 0 | 1 | 2) {
  softBar(E, 'z', -0.7, 0.45, -1.2, 0.7, 1.55, 1.2, 0.1, 2, VR.paint(5));
  softBar(E, 'z', -0.72, 0.9, -1.22, 0.72, 0.98, 1.22, 0.02, 1, VR.paint(4)); // orange stripe
  for (const sx of [-1, 1]) wheel(E, sx, 0.78, 0.34, 0, 0.2, q === 0 ? 10 : 12, false);
  softBar(E, 'z', -0.06, 0.4, 1.2, 0.06, 0.52, 2.2, 0.02, 1, VR.dark); // draw bar
  for (const [x, z] of [[-1.3, -1.0], [1.3, -1.0], [-1.3, 1.0], [1.3, 1.0]]) { tubePath(E, [[x * 0.5, 0.55, z], [x, 0.3, z * 1.05], [x, 0, z * 1.05]], 0.04, 6, VR.dark); }
  softBar(E, 'z', -0.1, 1.55, -0.6, 0.1, 6.2, -0.4, 0.03, 1, VR.dark); // mast
  softBar(E, 'x', -0.9, 6.2, -0.62, 0.9, 6.62, -0.38, 0.05, 1, VR.dark);
  for (const x of [-0.66, -0.22, 0.22, 0.66]) disc(E, [x, 6.41, -0.375], 0.17, [0, 0, 1], VR.head, q === 0 ? 8 : 12);
}

/** Containment pod on a cart: dark base, glass cylinder (the glowing sample is a CrashView sprite), hazard band. */
export function podGeo(E: VEmit, q: 0 | 1 | 2) {
  const seg = q === 0 ? 10 : 16;
  softBar(E, 'z', -0.6, 0.18, -0.8, 0.6, 0.48, 0.8, 0.06, 2, VR.dark);
  for (const sx of [-1, 1]) for (const z of [-0.6, 0.6]) wheel(E, sx, 0.5, 0.13, z, 0.08, 8, false);
  vcyl(E, 0, 0, 0.48, 0.62, 0.52, seg, VR.hazard, VR.dark);
  vcyl(E, 0, 0, 1.72, 1.9, 0.5, seg, VR.dark, VR.dark);
  vcyl(E, 0, 0, 1.9, 2.02, 0.16, seg, VR.paint(5), VR.paint(5));
  tubePath(E, [[0.45, 1.85, 0], [0.75, 1.6, 0.2], [0.8, 0.5, 0.5], [1.4, 0.03, 0.9]], 0.035, 6, VR.dark); // cable to the generator
}

/** Sensor tripod with a dish aimed at the saucer (local −z), a little control box. */
export function dishGeo(E: VEmit, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 14;
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; tubePath(E, [[Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7], [0, 1.35, 0]], 0.03, 6, VR.dark); }
  softBar(E, 'z', -0.05, 1.3, -0.05, 0.05, 1.8, 0.05, 0.01, 1, VR.dark);
  softBar(E, 'z', -0.18, 1.0, -0.12, 0.18, 1.24, 0.12, 0.03, 1, VR.paint(5));
  const D = through(E, (p) => { const c = Math.cos(0.5), s = Math.sin(0.5), y = p[1], z = p[2]; return [p[0], 1.85 + y * c - z * s, y * s + z * c]; });
  tubeZ(D, 0, 0, [[0.0, 0.08], [-0.12, 0.5], [-0.2, 0.62]], seg, VR.paint(5), VR.paint(5));
  tubePath(D, [[0, 0, -0.18], [0, 0, -0.62]], 0.03, 6, VR.dark);
}

/** Engine hoist (shop crane): orange legs + post + boom with a chain and hook. Boom points to +z. */
export function hoistGeo(E: VEmit) {
  const P = VR.paint(4);
  for (const sx of [-1, 1]) softBar(E, 'z', sx * 0.45 - 0.05, 0, -0.6, sx * 0.45 + 0.05, 0.1, 1.0, 0.02, 1, P);
  softBar(E, 'x', -0.5, 0, -0.65, 0.5, 0.12, -0.5, 0.02, 1, P);
  softBar(E, 'z', -0.06, 0.1, -0.62, 0.06, 1.7, -0.5, 0.02, 1, P);
  tubePath(E, [[0, 1.55, -0.56], [0, 2.05, 0.9]], 0.06, 8, P);
  tubePath(E, [[0, 0.7, -0.5], [0, 1.6, 0.25]], 0.04, 6, VR.dark);
  tubePath(E, [[0, 2.0, 0.88], [0, 1.25, 0.9]], 0.015, 4, VR.dark);
  softBar(E, 'z', -0.05, 1.12, 0.85, 0.05, 1.26, 0.95, 0.01, 1, VR.dark);
}
/** Tyre changer machine: base cabinet, turntable, tower with a mount head. */
export function tyreChangerGeo(E: VEmit, q: 0 | 1 | 2) {
  softBar(E, 'z', -0.4, 0, -0.45, 0.4, 0.72, 0.45, 0.06, 2, VR.paint(1));
  vcyl(E, 0, 0.05, 0.72, 0.8, 0.36, q === 0 ? 8 : 12, VR.dark, VR.dark);
  softBar(E, 'z', -0.08, 0.72, -0.55, 0.08, 1.55, -0.4, 0.02, 1, VR.dark);
  softBar(E, 'z', -0.06, 1.42, -0.42, 0.06, 1.52, 0.05, 0.02, 1, VR.dark);
}
/** Rolling tool chest (blue drawers) — the outdoor ones lost their wheels. */
export function toolChestGeo(E: VEmit, pal: number, h: number) {
  softBar(E, 'z', -0.4, 0, -0.3, 0.4, h, 0.3, 0.05, 2, VR.paint(pal));
  for (let y = 0.15; y < h - 0.1; y += 0.17) softBar(E, 'x', -0.36, y, 0.29, 0.36, y + 0.03, 0.315, 0.008, 1, VR.dark);
  softBar(E, 'x', -0.3, h, -0.05, 0.3, h + 0.04, 0.05, 0.01, 1, VR.dark);
}
/** Propane cage: white frame with bars, four tanks inside. */
export function propaneGeo(E: VEmit, q: 0 | 1 | 2) {
  const W = 0.62, L = 0.32, H = 1.5, seg = q === 0 ? 8 : 10;
  for (const [x, z] of [[-W, -L], [W, -L], [-W, L], [W, L]]) softBar(E, 'z', x - 0.04, 0, z - 0.04, x + 0.04, H, z + 0.04, 0.01, 1, VR.paint(5));
  for (const y of [0.05, 0.75, H - 0.08]) { softBar(E, 'x', -W, y, -L - 0.03, W, y + 0.06, -L + 0.03, 0.01, 1, VR.paint(5)); softBar(E, 'x', -W, y, L - 0.03, W, y + 0.06, L + 0.03, 0.01, 1, VR.paint(5)); }
  softBar(E, 'z', -W - 0.04, H - 0.02, -L - 0.04, W + 0.04, H + 0.04, L + 0.04, 0.01, 1, VR.paint(5));
  for (let x = -W + 0.15; x < W; x += 0.15) softBar(E, 'z', x - 0.012, 0.1, L - 0.012, x + 0.012, H - 0.06, L + 0.012, 0.004, 1, VR.dark);
  for (const [x, y] of [[-0.32, 0.1], [0.3, 0.1], [-0.3, 0.82], [0.32, 0.82]]) { vcyl(E, x, 0, y, y + 0.52, 0.15, seg, VR.paint(5), VR.paint(5)); vcyl(E, x, 0, y + 0.52, y + 0.6, 0.05, 6, VR.dark, VR.dark); }
  rectZ(E, -0.25, 1.0, 0.25, 1.25, L + 0.045, 1, VR.warn);
}
/** Ice chest freezer: white box with a blue lid. */
export function iceChestGeo(E: VEmit) {
  softBar(E, 'x', -0.55, 0, -0.32, 0.55, 0.82, 0.32, 0.08, 2, VR.paint(5));
  softBar(E, 'x', -0.57, 0.82, -0.34, 0.57, 0.92, 0.34, 0.04, 1, VR.paint(0));
  softBar(E, 'x', -0.5, 0.2, 0.31, 0.5, 0.55, 0.335, 0.03, 1, VR.paint(0));
}
/** Roof AC unit: rounded box, fan grille on top. */
export function acGeo(E: VEmit, w: number, l: number, h: number) {
  softBar(E, 'x', -w / 2, 0, -l / 2, w / 2, h, l / 2, 0.08, 2, VR.paint(5));
  disc(E, [-w * 0.18, h + 0.005, 0], Math.min(w, l) * 0.34, [0, 1, 0], VR.dark, 10);
  topRect(E, w * 0.1, -l * 0.35, w * 0.42, l * 0.35, h + 0.005, VR.grille);
}
/** Striped shop awning along x: sloped canvas with a rounded front roll (red + white stripes). */
export function awningGeo(E: VEmit, w: number, d: number, drop: number) {
  const reg = VR.stripe(1), P: V3[] = [[-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, -drop, -d], [-w / 2, -drop, -d]];
  E(P, [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)], [0, 0.4, 0.2]);
  E(P, [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1), at(reg, 0, 1)], [0, -0.4, -0.2], 0.7);
  tubePath(E, [[-w / 2, -drop, -d], [w / 2, -drop, -d]], 0.09, 8, VR.paint(1));
  for (const s of [-1, 1]) E([[s * w / 2, 0, 0], [s * w / 2, -drop, -d], [s * w / 2, -drop - 0.25, -d]], [at(reg, 0, 0), at(reg, 1, 0), at(reg, 1, 1)], [s * w / 2 - s, -0.3, -d / 2]);
}
/** Loose car parts on the ground: a rusty bumper or an exhaust with its silencer. */
export function partGeo(E: VEmit, kind: 'bumper' | 'exhaust' | 'door', pal = 1) {
  if (kind === 'bumper') { softBar(E, 'x', -0.85, 0, -0.1, 0.85, 0.2, 0.12, 0.06, 2, VR.bumper); return; }
  if (kind === 'door') { softBar(E, 'z', -0.05, 0, -0.55, 0.05, 0.95, 0.55, 0.03, 1, VR.paint(pal)); return; }
  tubePath(E, [[-1.0, 0.06, 0], [-0.3, 0.07, 0.05], [0.4, 0.07, 0.0]], 0.05, 6, VR.dark);
  tubeZ(through(E, (p) => [p[2] + 0.75, p[1] + 0.13, -p[0]]), 0, 0, [[-0.35, 0.13], [0.35, 0.13]], 8, VR.bumper, VR.dark);
}

// ============================================================================ v1.151.0 garage restyle pieces
/** Oil drum: painted body (palette p), two rolled hoops, dark lid with a bung. */
export function drumGeo(E: VEmit, pal: number, h: number, r: number, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  vcyl(E, 0, 0, 0, h, r, seg, VR.paint(pal), VR.dark);
  for (const y of [h * 0.33, h * 0.66]) vcyl(E, 0, 0, y - 0.025, y + 0.025, r + 0.018, seg, VR.paint(pal), VR.paint(pal), 0.82);
  vcyl(E, 0, 0, h - 0.02, h + 0.015, r + 0.01, seg, VR.dark, VR.dark);
  vcyl(E, r * 0.45, 0, h + 0.015, h + 0.05, 0.05, 6, VR.dark, VR.dark);
}
/** Stack of n tyres lying flat (soft tyres, rusty rims facing up), slightly off-centre each. */
export function tyreStack(E: VEmit, n: number, q: 0 | 1 | 2) {
  const seg = q === 0 ? 8 : 12;
  for (let k = 0; k < n; k++) {
    const dx = (k % 2 ? 0.04 : -0.03), dz = (k % 3 ? -0.03 : 0.04), y = k * 0.25;
    // softWheel builds a wheel standing on x; turn it to lie flat: local (x, y, z) → (y - r, x, z)
    softWheel(through(E, (p) => [p[1] - 0.35 + dx, p[0] + y + 0.125, p[2] + dz]), 1, 0.0, 0.35, 0, 0.25, seg, false);
  }
}
/** Cartoon forklift: rounded yellow body + counterweight, black seat, overhead guard, mast, lowered forks, soft wheels. Local z = forks. */
export function forkliftGeo(E: VEmit, q: 0 | 1 | 2) {
  const Y = VR.paint(2), seg = q === 0 ? 10 : 14;
  softBar(E, 'z', -0.56, 0.25, -1.05, 0.56, 1.0, 0.62, 0.14, 2, Y);
  softBar(E, 'z', -0.6, 0.25, -1.32, 0.6, 1.2, -0.92, 0.16, 2, Y); // counterweight
  softBar(E, 'z', -0.26, 1.0, -0.42, 0.26, 1.12, 0.05, 0.05, 2, VR.dark); softBar(E, 'z', -0.26, 1.12, -0.42, 0.26, 1.5, -0.3, 0.05, 2, VR.dark); // seat
  for (const [x, z] of [[-0.5, -0.85], [0.5, -0.85], [-0.5, 0.42], [0.5, 0.42]] as [number, number][]) tubePath(E, [[x, 1.0, z], [x * 0.95, 2.08, z]], 0.035, 6, VR.dark);
  softBar(E, 'z', -0.56, 2.06, -0.9, 0.56, 2.13, 0.48, 0.03, 1, VR.dark);
  for (const x of [-0.36, 0.36]) softBar(E, 'z', x - 0.05, 0.1, 0.62, x + 0.05, 2.2, 0.72, 0.02, 1, VR.dark); // mast
  softBar(E, 'x', -0.42, 0.14, 0.72, 0.42, 0.62, 0.79, 0.02, 1, VR.dark);
  for (const x of [-0.27, 0.27]) softBar(E, 'z', x - 0.05, 0.04, 0.79, x + 0.05, 0.1, 1.85, 0.015, 1, VR.bumper); // forks
  for (const z of [0.3, -0.85]) for (const sx of [-1, 1]) softWheel(E, sx, 0.5, 0.27, z, 0.22, seg, false);
  softBar(E, 'z', -0.1, 1.0, 0.45, 0.1, 1.3, 0.6, 0.03, 1, VR.dark); // steering column
}

/** v1.152.1 (Dainis: "one solid object with little bumps, the bags in the texture"): a sandbag wall as ONE closed
 *  surface. P(s, d, y) = point at distance s along the wall (0..L), d across it (± = the two faces), height y.
 *  Rows of bags in a brick bond: each bag bulges out a little (0 at its edges, so the surface stays closed) and
 *  carries the one-bag texture; top row bulges up; flat ends. */
export function bagWall(E: VEmit, P: (s: number, d: number, y: number) => V3, L: number, T: number, H: number, q: 0 | 1 | 2, seed = 1) {
  const rows = Math.max(1, Math.round(H / 0.27)), rh = H / rows, n = Math.max(1, Math.round(L / 0.72)), bl = L / n;
  const A = 0.07, su = q ? 4 : 3, sv = q ? 3 : 2, sw = q ? 3 : 2, reg = VR.sandbag;
  let st = seed * 9301 + 49297; const rnd = () => ((st = (st * 9301 + 49297) % 233280) / 233280);
  const pw = (t: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, t)))), 0.55);
  const fade = (s: number) => Math.min(1, Math.min(s, L - s) / 0.12);
  const top = (s: number, u: number, w: number) => H + 0.075 * pw(u) * pw(w) * fade(s);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bl / 2 : 0;
    for (let c0 = -off; c0 < L - 0.01; c0 += bl) {
      const a = Math.max(0, c0), b = Math.min(L, c0 + bl); if (b - a < 0.03) continue;
      const k = 0.88 + rnd() * 0.18, U = (s: number) => (s - c0) / bl;
      for (const sd of [-1, 1]) for (let i = 0; i < su; i++) for (let j = 0; j < sv; j++) {
        const sA = a + ((b - a) * i) / su, sB = a + ((b - a) * (i + 1)) / su, vA = j / sv, vB = (j + 1) / sv, yA = (r + vA) * rh, yB = (r + vB) * rh;
        const pt = (s: number, v: number, y: number) => P(s, sd * (T / 2 + A * pw(U(s)) * pw(v) * fade(s)), y);
        E([pt(sA, vA, yA), pt(sB, vA, yA), pt(sB, vB, yB), pt(sA, vB, yB)], [at(reg, U(sA), vA), at(reg, U(sB), vA), at(reg, U(sB), vB), at(reg, U(sA), vB)], P((sA + sB) / 2, 0, (yA + yB) / 2), k);
      }
      if (r === rows - 1) for (let i = 0; i < su; i++) for (let w = 0; w < sw; w++) { // pillowy top
        const sA = a + ((b - a) * i) / su, sB = a + ((b - a) * (i + 1)) / su, wA = w / sw, wB = (w + 1) / sw, dA = -T / 2 + T * wA, dB = -T / 2 + T * wB;
        const pt = (s: number, ww: number, d: number) => P(s, d, top(s, U(s), ww));
        E([pt(sA, wA, dA), pt(sB, wA, dA), pt(sB, wB, dB), pt(sA, wB, dB)], [at(reg, U(sA), wA), at(reg, U(sB), wA), at(reg, U(sB), wB), at(reg, U(sA), wB)], P((sA + sB) / 2, 0, H - 0.3), k);
      }
    }
  }
  for (const s of [0, L]) for (let r = 0; r < rows; r++) for (let w = 0; w < sw; w++) { // flat ends: bag ends stacked
    const dA = -T / 2 + (T * w) / sw, dB = -T / 2 + (T * (w + 1)) / sw, yA = r * rh, yB = r === rows - 1 ? H : (r + 1) * rh;
    E([P(s, dA, yA), P(s, dB, yA), P(s, dB, yB), P(s, dA, yB)], [at(reg, w / sw, 0), at(reg, (w + 1) / sw, 0), at(reg, (w + 1) / sw, 1), at(reg, w / sw, 1)], P(s === 0 ? 0.3 : L - 0.3, 0, (yA + yB) / 2), 0.86);
  }
}
