// Outdoor district geometry (pure: no Babylon, unit-tested): ground, road + car park asphalt, faded markings,
// raised pavements with kerbs, abandoned vehicles, trolleys, bins, dumpsters, jersey barriers, street lights, weeds.
// Built from the District spec in sim/district.ts (which also holds the collision). Output = one vertex buffer per
// material → one draw call per material. Lighting is baked into vertex colours (unlit materials), like the warehouse
// and the surroundings, with the same sky/sun so everything matches.
import { Buf, shade } from '../surroundings/layout';
import { type District, type DLamp, type DProp, type DVehicle, VEH, WALK_H, toWorld } from '../../sim/district';

export type DMat = 'ground' | 'asphalt' | 'paint' | 'paving' | 'concrete' | 'vehicle' | 'metal';
export const DMATS: DMat[] = ['ground', 'asphalt', 'paving', 'concrete', 'metal', 'vehicle', 'paint'];
/** World size (m) of one texture tile per material (paint uses the asphalt texture, so it lines up with it). */
export const DTILE: Record<DMat, number> = { ground: 16, asphalt: 12, paint: 12, paving: 3, concrete: 4, vehicle: 2, metal: 4 };
/** Colour of plain road asphalt (× texture × light) — the outside roads use the same so the seam is invisible. */
export const ROAD_COL = 0.85;

type V3 = [number, number, number];
type RGB = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const tint = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface DistrictGeo { bufs: Map<DMat, Buf>; stats: { triangles: number; vertices: number } }

/** @param hole  rectangle [x0, z0, x1, z1] the ground leaves out (the main warehouse has its own floor) */
export function buildDistrictGeo(d: District, size: { w: number; d: number }, hole: [number, number, number, number], quality: 0 | 1 | 2 = 1): DistrictGeo {
  const bufs = new Map<DMat, Buf>(DMATS.map((m) => [m, new Buf()]));
  const R = rng(61206);

  // ------------------------------------------------------------------ emitters (counter-clockwise seen from outside)
  const uvOf = (m: DMat, p: V3, n: V3) => {
    const T = DTILE[m], ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (ay >= ax && ay >= az) return [p[0] / T, p[2] / T];
    const h = ax > az ? (n[0] > 0 ? -p[2] : p[2]) : (n[2] > 0 ? p[0] : -p[0]);
    return [h / T, p[1] / T];
  };
  const quad = (m: DMat, a: V3, b: V3, c: V3, dd: V3, col: RGB, lit = true) => {
    const n = norm(cross(sub(b, a), sub(dd, a))), B = bufs.get(m)!, base = B.verts;
    for (const p of [a, b, c, dd]) {
      const [u, v] = uvOf(m, p, n), s = lit ? shade(n, p[1]) : 1;
      B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(col[0] * s, col[1] * s, col[2] * s, 1);
    }
    B.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const tri = (m: DMat, a: V3, b: V3, c: V3, col: RGB) => {
    const n = norm(cross(sub(b, a), sub(c, a))), B = bufs.get(m)!, base = B.verts;
    for (const p of [a, b, c]) { const [u, v] = uvOf(m, p, n), s = shade(n, p[1]); B.p.push(p[0], p[1], p[2]); B.n.push(n[0], n[1], n[2]); B.uv.push(u, v); B.c.push(col[0] * s, col[1] * s, col[2] * s, 1); }
    B.i.push(base, base + 1, base + 2);
  };
  /** Flat up-facing rectangle. */
  const flat = (m: DMat, x0: number, z0: number, x1: number, z1: number, y: number, col: RGB) =>
    quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col);
  /** Flat rotated rectangle (centre, half sizes, yaw). */
  const flatR = (m: DMat, x: number, z: number, hw: number, hl: number, yaw: number, y: number, col: RGB) => {
    const P = (a: number, b: number): V3 => { const [wx, wz] = toWorld(x, z, yaw, a, b); return [wx, y, wz]; };
    quad(m, P(-hw, hl), P(hw, hl), P(hw, -hl), P(-hw, -hl), col);
  };
  /** Box from 8 corners C(ix, iy, iz); per-face colours/materials; skip = faces to leave out (s n w e t b). */
  type Face = { m: DMat; c: RGB } | null;
  const hexa = (C: (ix: number, iy: number, iz: number) => V3, f: { s?: Face; n?: Face; w?: Face; e?: Face; t?: Face; b?: Face }) => {
    if (f.s) quad(f.s.m, C(1, 0, 0), C(0, 0, 0), C(0, 1, 0), C(1, 1, 0), f.s.c);
    if (f.n) quad(f.n.m, C(0, 0, 1), C(1, 0, 1), C(1, 1, 1), C(0, 1, 1), f.n.c);
    if (f.w) quad(f.w.m, C(0, 0, 0), C(0, 0, 1), C(0, 1, 1), C(0, 1, 0), f.w.c);
    if (f.e) quad(f.e.m, C(1, 0, 1), C(1, 0, 0), C(1, 1, 0), C(1, 1, 1), f.e.c);
    if (f.t) quad(f.t.m, C(0, 1, 1), C(1, 1, 1), C(1, 1, 0), C(0, 1, 0), f.t.c);
    if (f.b) quad(f.b.m, C(0, 0, 0), C(1, 0, 0), C(1, 0, 1), C(0, 0, 1), f.b.c);
  };
  const all = (m: DMat, c: RGB, skip = 'b') => {
    const F = { m, c }, o: Record<string, Face> = {};
    for (const k of ['s', 'n', 'w', 'e', 't', 'b']) o[k] = skip.includes(k) ? null : F;
    return o;
  };
  /** Local frame: x right, y up, z forward; turned by yaw (+ roll around the long axis, + lean), placed at (x, y, z). */
  const frame = (x: number, y: number, z: number, yaw: number, roll = 0, pitch = 0) => {
    const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
    return (lx: number, ly: number, lz: number): V3 => {
      let X = lx * cr - ly * sr, Y = lx * sr + ly * cr, Z = lz; // roll around z
      const Y2 = Y * cp - Z * sp, Z2 = Y * sp + Z * cp; Y = Y2; Z = Z2; // pitch around x
      const [wx, wz] = toWorld(x, z, yaw, X, Z);
      return [wx, y + Y, wz];
    };
  };
  type XF = ReturnType<typeof frame>;
  const lbox = (xf: XF, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: Record<string, Face>) =>
    hexa((ix, iy, iz) => xf(ix ? x1 : x0, iy ? y1 : y0, iz ? z1 : z0), faces);
  /** Prism: bottom rect at y0, (smaller) top rect at y1 — car cabins, windscreens. */
  const lprism = (xf: XF, y0: number, b: number[], y1: number, t: number[], faces: Record<string, Face>) =>
    hexa((ix, iy, iz) => { const r = iy ? t : b; return xf(ix ? r[1] : r[0], iy ? y1 : y0, iz ? r[3] : r[2]); }, faces);
  /** Flat panel just outside a face (windows, stripes, lights): axis 'x' | 'z' side with the panel's rectangle. */
  const panel = (xf: XF, axis: 'x' | 'z', at: number, out: 1 | -1, a0: number, a1: number, y0: number, y1: number, m: DMat, c: RGB) => {
    if (axis === 'x') { // panel on a ±x face: a = z range
      const X = at + out * 0.012;
      if (out > 0) quad(m, xf(X, y0, a1), xf(X, y0, a0), xf(X, y1, a0), xf(X, y1, a1), c);
      else quad(m, xf(X, y0, a0), xf(X, y0, a1), xf(X, y1, a1), xf(X, y1, a0), c);
    } else { // ±z face: a = x range
      const Z = at + out * 0.012;
      if (out > 0) quad(m, xf(a0, y0, Z), xf(a1, y0, Z), xf(a1, y1, Z), xf(a0, y1, Z), c);
      else quad(m, xf(a1, y0, Z), xf(a0, y0, Z), xf(a0, y1, Z), xf(a1, y1, Z), c);
    }
  };
  /** Wheel: cylinder along local x (cx = middle of the tyre). */
  const wheel = (xf: XF, cx: number, cy: number, cz: number, r: number, w: number, seg = 8) => {
    const T: RGB = [0.1, 0.1, 0.1], H: RGB = [0.32, 0.31, 0.3], x0 = cx - w / 2, x1 = cx + w / 2;
    const p = (th: number, x: number) => xf(x, cy + r * Math.cos(th), cz + r * Math.sin(th));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
      quad('vehicle', p(a, x0), p(b, x0), p(b, x1), p(a, x1), T);
      tri('vehicle', xf(x1, cy, cz), p(a, x1), p(b, x1), k % 2 ? H : tint(H, 0.8));
      tri('vehicle', xf(x0, cy, cz), p(b, x0), p(a, x0), T);
    }
  };
  const cylV = (x: number, z: number, y0: number, y1: number, r0: number, r1: number, seg: number, m: DMat, col: RGB) => {
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
      quad(m, [x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0], [x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0],
        [x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1], [x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1], col);
    }
  };

  // ------------------------------------------------------------------ colours
  const G: RGB = [0.5, 0.5, 0.48]; // = the surroundings' ground ring (seamless at the map edge)
  const ASP: RGB = [ROAD_COL, ROAD_COL, ROAD_COL], LOT: RGB = [0.8, 0.8, 0.81];
  const PAVE: RGB = [0.92, 0.9, 0.86], KERB: RGB = [0.86, 0.85, 0.8];
  const GLASS: RGB = [0.14, 0.16, 0.18], GLASS_X: RGB = [0.36, 0.38, 0.38], DARK: RGB = [0.2, 0.2, 0.21];
  const white = () => { const k = 2.0 + R() * 0.9; return [k, k, k * 0.97] as RGB; };
  const YEL: RGB = [2.6, 2.2, 1.1];

  // ------------------------------------------------------------------ ground (hole under the warehouse)
  const hw = size.w / 2 + 2, hd = size.d / 2 + 2, [hx0, hz0, hx1, hz1] = hole;
  flat('ground', -hw, -hd, hw, hz0, 0, G); flat('ground', -hw, hz1, hw, hd, 0, G);
  flat('ground', -hw, hz0, hx0, hz1, 0, G); flat('ground', hx1, hz0, hw, hz1, 0, G);

  // ------------------------------------------------------------------ road + car park asphalt
  const AY = 0.02;
  for (const [x0, z0, x1, z1] of d.road.rects) flat('asphalt', x0, z0, x1, z1, AY, ASP);
  for (const [x0, z0, x1, z1] of d.road.entries) flat('asphalt', x0, z0, x1, z1, AY, LOT);
  { const [x0, z0, x1, z1] = d.lot; flat('asphalt', x0, z0, x1, z1, AY, LOT); }

  // ------------------------------------------------------------------ pavements: paving on top, concrete kerb faces
  for (const [x0, z0, x1, z1] of d.walks) {
    const y = WALK_H;
    flat('paving', x0, z0, x1, z1, y, tint(PAVE, 0.93 + R() * 0.1));
    lbox((a, b, c) => [a, b, c], x0, 0, z0, x1, y, z1, { s: { m: 'concrete', c: KERB }, n: { m: 'concrete', c: KERB }, w: { m: 'concrete', c: KERB }, e: { m: 'concrete', c: KERB }, t: null, b: null });
  }

  // ------------------------------------------------------------------ markings (faded paint)
  const PY = 0.032, line = (x0: number, z0: number, x1: number, z1: number, c: RGB = white()) => {
    // faded: some lines lose pieces
    if (R() < 0.18) { const along = x1 - x0 > z1 - z0, cut = 0.3 + R() * 0.4; if (along) x1 = x0 + (x1 - x0) * cut; else z0 = z1 - (z1 - z0) * cut; }
    flat('paint', x0, z0, x1, z1, PY, c);
  };
  for (const [x0, z0, x1, z1] of d.stalls) line(x0, z0, x1, z1);
  // the aisle side of each stall row + the shop-front edge
  const [lx0, lz0, lx1, lz1] = d.lot;
  { const zA = d.stalls.find((s) => s[3] > lz1 - 1)?.[1] ?? lz1 - 5, zB = d.stalls.find((s) => s[1] < lz0 + 1)?.[3] ?? lz0 + 5;
    for (let x = lx0 + 0.4; x < lx1 - 0.4; x += 2.6) { if (R() < 0.75) flat('paint', x, zA - 0.06, Math.min(lx1 - 0.4, x + 2.2), zA + 0.06, PY, white()); if (R() < 0.75) flat('paint', x, zB - 0.06, Math.min(lx1 - 0.4, x + 2.2), zB + 0.06, PY, white()); }
    // arrows in the aisle (two each way)
    const zm = (zA + zB) / 2;
    for (const [ax, dir] of [[-20, 1], [-6, -1], [9, 1], [24, -1]] as [number, number][]) {
      flat('paint', ax - 1.1, zm - 0.07, ax + 1.1, zm + 0.07, PY, white());
      const tip: V3 = [ax + dir * 1.7, PY, zm], up: V3 = [ax + dir * 0.9, PY, zm + 0.45], lo: V3 = [ax + dir * 0.9, PY, zm - 0.45];
      tri('paint', dir > 0 ? lo : up, dir > 0 ? up : lo, tip, white());
    }
  }
  // hatched no-parking box in front of the main door
  { const [gx0, gz0, gx1, gz1] = d.doorGap;
    line(gx0, gz0, gx0 + 0.12, gz1, white()); line(gx1 - 0.12, gz0, gx1, gz1, white());
    for (let t = gx0 + 0.6; t < gx1 - 0.4; t += 1.0) {
      const P = (x: number, z: number): V3 => [x, PY, z], w = 0.09, dz = gz1 - gz0;
      quad('paint', P(t - w, gz1 - 0.2), P(t + w, gz1 - 0.2), P(Math.min(gx1 - 0.2, t + 1.6) + w, gz0 + Math.max(0.2, dz - 1.6 - 0.2)), P(Math.min(gx1 - 0.2, t + 1.6) - w, gz0 + Math.max(0.2, dz - 1.6 - 0.2)), white());
    }
  }
  // road: faded yellow centre dashes, white edge lines, zebra crossing in front of the shop
  const C = d.road.centre, RWd = d.road.width;
  for (let k = 0; k < C.length - 1; k++) {
    const [ax, az] = C[k], [bx, bz] = C[k + 1], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    for (let t = k === 0 ? 1 : RWd / 2 + 1; t < L - (k === C.length - 2 ? 1 : RWd / 2 + 1) - 3; t += 6.5) {
      const px = ax + ux * t, pz = az + uz * t, qx = px + ux * 3, qz = pz + uz * 3;
      if (R() < 0.12) continue; // worn away
      flat('paint', Math.min(px, qx) - Math.abs(uz) * 0.07, Math.min(pz, qz) - Math.abs(ux) * 0.07, Math.max(px, qx) + Math.abs(uz) * 0.07, Math.max(pz, qz) + Math.abs(ux) * 0.07, PY, tint(YEL, 0.75 + R() * 0.3));
    }
  }
  { const [cx0, cz0, cx1, cz1] = d.road.crossing;
    for (let z = cz0 + 0.5; z < cz1 - 0.5; z += 1.0) flat('paint', cx0, z, cx1, z + 0.5, PY, white()); }
  // contact shadows under vehicles + props (darker asphalt)
  for (const v of d.vehicles) { const s = VEH[v.kind]; flatR('paint', v.x, v.z, s.hw + 0.18, s.hl + 0.15, v.yaw, PY - 0.004, [0.42, 0.42, 0.43]); }

  // ------------------------------------------------------------------ vehicles
  for (const v of d.vehicles) vehicleGeo(v);
  function vehicleGeo(v: DVehicle) {
    const s = VEH[v.kind], roll = v.flat ?? 0, lift = Math.abs(Math.sin(roll)) * s.hw;
    const xf = frame(v.x, lift, v.z, v.yaw, roll);
    const body = (k = 1): Face => ({ m: 'vehicle', c: tint(v.color, k) });
    const glass = (): Face => ({ m: 'vehicle', c: v.smashed ? GLASS_X : GLASS });
    const dark: Face = { m: 'vehicle', c: DARK };
    const lights = (zf: number, zb: number, y: number, hw2: number) => {
      panel(xf, 'z', zf, 1, -hw2, -hw2 + 0.32, y, y + 0.13, 'vehicle', [1.05, 1.0, 0.82]); panel(xf, 'z', zf, 1, hw2 - 0.32, hw2, y, y + 0.13, 'vehicle', [1.05, 1.0, 0.82]);
      panel(xf, 'z', zb, -1, -hw2, -hw2 + 0.26, y, y + 0.14, 'vehicle', [0.55, 0.1, 0.08]); panel(xf, 'z', zb, -1, hw2 - 0.26, hw2, y, y + 0.14, 'vehicle', [0.55, 0.1, 0.08]);
    };
    if (v.kind === 'car') {
      lbox(xf, -0.9, 0.32, -2.15, 0.9, 0.9, 2.15, all('vehicle', v.color));
      lprism(xf, 0.9, [-0.84, 0.84, -1.3, 0.85], 1.42, [-0.7, 0.7, -0.98, 0.36], { s: glass(), n: glass(), w: glass(), e: glass(), t: body(0.95), b: null });
      lbox(xf, -0.92, 0.28, 2.12, 0.92, 0.5, 2.26, all('vehicle', DARK)); lbox(xf, -0.92, 0.28, -2.26, 0.92, 0.5, -2.12, all('vehicle', DARK));
      lights(2.15, -2.15, 0.68, 0.84);
      for (const z of [1.35, -1.35]) for (const x of [-0.8, 0.8]) wheel(xf, x, 0.33, z, 0.33, 0.24);
    } else if (v.kind === 'van') {
      lbox(xf, -0.97, 0.32, -2.45, 0.97, 1.0, 2.45, all('vehicle', v.color));
      lbox(xf, -0.95, 1.0, -2.45, 0.95, 1.93, 1.05, { s: body(), n: null, w: body(), e: body(), t: body(0.97), b: null });
      lprism(xf, 1.0, [-0.94, 0.94, 1.05, 2.05], 1.93, [-0.9, 0.9, 1.05, 1.3], { s: null, n: glass(), w: glass(), e: glass(), t: body(0.97), b: null });
      for (const sd of [-1, 1] as (1 | -1)[]) {
        panel(xf, 'x', 0.95 * sd, sd, -2.15, -0.25, 1.22, 1.74, 'vehicle', v.smashed ? GLASS_X : GLASS);
        panel(xf, 'x', 0.95 * sd, sd, 0.05, 1.0, 1.22, 1.74, 'vehicle', GLASS);
        panel(xf, 'x', 0.97 * sd, sd, -0.12, -0.08, 0.4, 1.0, 'vehicle', DARK); // sliding-door seam
      }
      panel(xf, 'z', -2.45, -1, -0.8, 0.8, 1.28, 1.76, 'vehicle', GLASS);
      lbox(xf, -0.99, 0.28, 2.42, 0.99, 0.52, 2.56, all('vehicle', DARK)); lbox(xf, -0.99, 0.28, -2.56, 0.99, 0.52, -2.42, all('vehicle', DARK));
      lights(2.45, -2.45, 0.76, 0.9);
      for (const z of [1.6, -1.6]) for (const x of [-0.86, 0.86]) wheel(xf, x, 0.36, z, 0.36, 0.26);
    } else {
      const cab = v.cab ?? [0.6, 0.2, 0.18];
      lbox(xf, -1.0, 0.45, -4.3, 1.0, 0.92, 2.1, all('vehicle', DARK));
      lbox(xf, -1.15, 0.55, 2.05, 1.15, 2.85, 4.3, { s: { m: 'vehicle', c: cab }, n: { m: 'vehicle', c: cab }, w: { m: 'vehicle', c: cab }, e: { m: 'vehicle', c: cab }, t: { m: 'vehicle', c: tint(cab, 0.95) }, b: null });
      panel(xf, 'z', 4.3, 1, -1.02, 1.02, 1.75, 2.58, 'vehicle', v.smashed ? GLASS_X : GLASS);
      for (const sd of [-1, 1] as (1 | -1)[]) panel(xf, 'x', 1.15 * sd, sd, 3.15, 4.12, 1.75, 2.5, 'vehicle', GLASS);
      lbox(xf, -1.1, 2.85, 2.25, 1.1, 3.2, 3.1, all('vehicle', tint(cab, 0.9)));
      lbox(xf, -1.22, 0.92, -4.3, 1.22, 3.5, 1.95, all('vehicle', v.color));
      for (const sd of [-1, 1] as (1 | -1)[]) panel(xf, 'x', 1.22 * sd, sd, -4.0, 1.6, 2.25, 2.6, 'vehicle', tint(cab, 1.05)); // company stripe
      panel(xf, 'z', -4.3, -1, -0.03, 0.03, 1.0, 3.4, 'vehicle', DARK); // rear door seam
      lbox(xf, -1.2, 0.4, 4.28, 1.2, 0.72, 4.45, all('vehicle', DARK));
      lights(4.3, -4.3, 0.85, 1.05);
      for (const z of [3.35, -2.4, -3.5]) for (const x of [-1.04, 1.04]) wheel(xf, x, 0.5, z, 0.5, 0.36, 10);
    }
  }

  // ------------------------------------------------------------------ props
  const STEEL: RGB = [0.72, 0.74, 0.76], RED: RGB = [0.62, 0.14, 0.12];
  const trolley = (xf: XF) => {
    const bar = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: RGB = STEEL) => lbox(xf, x0, y0, z0, x1, y1, z1, all('metal', c, ''));
    const t = 0.018, yb = 0.45, yt = 0.98, X = 0.27, Z0 = -0.44, Z1 = 0.4;
    for (const y of [yb, yt]) { bar(-X, y, Z0, X, y + t, Z0 + t); bar(-X, y, Z1 - t, X, y + t, Z1); bar(-X, y, Z0, -X + t, y + t, Z1); bar(X - t, y, Z0, X, y + t, Z1); }
    for (const x of [-X, X - t]) for (let k = 0; k <= 5; k++) { const z = Z0 + ((Z1 - Z0 - t) * k) / 5; bar(x, yb, z, x + t, yt, z + t); }
    for (const z of [Z0, Z1 - t]) for (let k = 1; k < 4; k++) { const x = -X + ((2 * X) * k) / 4; bar(x, yb, z, x + t, yt, z + t); }
    bar(-X, yb - 0.02, Z0, X, yb, Z1, tint(STEEL, 0.8)); // basket floor
    bar(-0.3, yt + 0.02, Z0 - 0.14, 0.3, yt + 0.07, Z0 - 0.09, RED); // handle
    for (const x of [-0.26, 0.24]) { bar(x, 0.1, Z0 - 0.08, x + 0.02, yt + 0.04, Z0 - 0.06); bar(x, 0.1, Z0, x + 0.02, yb, Z0 + 0.02); bar(x, 0.1, Z1 - 0.05, x + 0.02, yb, Z1 - 0.03); }
    bar(-0.26, 0.2, Z0 - 0.06, 0.26, 0.23, Z0 - 0.03); bar(-0.26, 0.12, Z0 + 0.05, 0.26, 0.14, Z1 - 0.05, tint(STEEL, 0.75)); // lower tray
    for (const x of [-0.24, 0.22]) for (const z of [Z0 - 0.04, Z1 - 0.06]) bar(x, 0, z, x + 0.04, 0.1, z + 0.08, DARK);
  };
  const jersey = (xf: XF) => {
    const prof: [number, number][] = [[-0.3, 0], [-0.3, 0.1], [-0.14, 0.3], [-0.1, 0.85], [0.1, 0.85], [0.14, 0.3], [0.3, 0.1], [0.3, 0]];
    const c: RGB = tint(KERB, 0.95), L = 1.0;
    for (let i = 0; i < prof.length - 1; i++) {
      const [z0, y0] = prof[i], [z1, y1] = prof[i + 1];
      quad('concrete', xf(L, y0, z0), xf(-L, y0, z0), xf(-L, y1, z1), xf(L, y1, z1), c);
    }
    for (let i = 1; i < prof.length - 2; i++) {
      tri('concrete', xf(L, prof[0][1], prof[0][0]), xf(L, prof[i][1], prof[i][0]), xf(L, prof[i + 1][1], prof[i + 1][0]), c);
      tri('concrete', xf(-L, prof[0][1], prof[0][0]), xf(-L, prof[i + 1][1], prof[i + 1][0]), xf(-L, prof[i][1], prof[i][0]), c);
    }
    // faded red/white warning band
    for (const sd of [-1, 1] as (1 | -1)[]) for (let k = 0; k < 4; k++) {
      const x0 = -L + 0.1 + k * 0.48;
      if (sd > 0) quad('concrete', xf(x0 + 0.38, 0.55, 0.12 * sd + sd * 0.005), xf(x0, 0.55, 0.12 * sd + sd * 0.005), xf(x0, 0.7, 0.11 * sd + sd * 0.005), xf(x0 + 0.38, 0.7, 0.11 * sd + sd * 0.005), k % 2 ? [1.1, 1.1, 1.05] : [0.85, 0.32, 0.26]);
      else quad('concrete', xf(x0, 0.55, -0.12 - 0.005), xf(x0 + 0.38, 0.55, -0.12 - 0.005), xf(x0 + 0.38, 0.7, -0.11 - 0.005), xf(x0, 0.7, -0.11 - 0.005), k % 2 ? [1.1, 1.1, 1.05] : [0.85, 0.32, 0.26]);
    }
  };
  for (const p of d.props) propGeo(p);
  function propGeo(p: DProp) {
    if (p.kind === 'trolley') trolley(frame(p.x, 0, p.z, p.yaw));
    else if (p.kind === 'trolleyRow') for (let k = 0; k < (p.n ?? 3); k++) { const [x, z] = toWorld(p.x, p.z, p.yaw, 0, -0.34 * k); trolley(frame(x, 0.012 * k, z, p.yaw)); }
    else if (p.kind === 'trolleyDown') trolley(frame(p.x, 0.3, p.z, p.yaw, Math.PI / 2 - 0.08));
    else if (p.kind === 'jersey') jersey(frame(p.x, 0, p.z, p.yaw));
    else if (p.kind === 'bin') {
      const xf = frame(p.x, 0, p.z, p.yaw), c = p.color ?? [0.3, 0.4, 0.32];
      lbox(xf, -0.29, 0.08, -0.34, 0.29, 1.0, 0.33, all('vehicle', c));
      lbox(xf, -0.31, 1.0, -0.38, 0.31, 1.07, 0.36, all('vehicle', tint(c, 0.85), ''));
      wheel(xf, -0.24, 0.09, -0.3, 0.09, 0.06, 6); wheel(xf, 0.24, 0.09, -0.3, 0.09, 0.06, 6);
    } else if (p.kind === 'dumpster') {
      const xf = frame(p.x, 0, p.z, p.yaw), c = p.color ?? [0.28, 0.38, 0.33];
      lbox(xf, -0.95, 0.14, -0.55, 0.95, 1.22, 0.55, all('vehicle', c));
      lprism(xf, 1.22, [-0.97, -0.01, -0.58, 0.58], 1.34, [-0.97, -0.01, -0.58, 0.46], all('vehicle', tint(c, 0.7), ''));
      lprism(xf, 1.22, [0.01, 0.97, -0.58, 0.58], 1.3, [0.01, 0.97, -0.58, 0.5], all('vehicle', tint(c, 0.75), ''));
      for (const x of [-0.8, 0.8]) for (const z of [-0.42, 0.42]) lbox(xf, x - 0.05, 0, z - 0.05, x + 0.05, 0.14, z + 0.05, all('metal', DARK));
    }
  }

  // ------------------------------------------------------------------ street lights
  for (const l of d.lamps) lampGeo(l);
  function lampGeo(l: DLamp) {
    lbox((a, b, c) => [a, b, c], l.x - 0.22, 0, l.z - 0.22, l.x + 0.22, 0.28, l.z + 0.22, all('concrete', KERB));
    const lean = l.lean ?? 0;
    if (!lean) cylV(l.x, l.z, 0.28, 6.2, 0.09, 0.065, quality === 0 ? 6 : 8, 'metal', [0.5, 0.52, 0.54]);
    const xf = frame(l.x, 0, l.z, l.yaw, lean);
    if (lean) lbox(xf, -0.07, 0.28, -0.07, 0.07, 6.2, 0.07, all('metal', [0.5, 0.52, 0.54]));
    lbox(xf, -0.04, 5.95, 0, 0.04, 6.03, 1.75, all('metal', [0.5, 0.52, 0.54], ''));
    lbox(xf, -0.19, 5.82, 1.3, 0.19, 5.98, 2.0, all('metal', [0.34, 0.35, 0.36], 'b'));
    quad('metal', xf(-0.16, 5.815, 1.34), xf(0.16, 5.815, 1.34), xf(0.16, 5.815, 1.96), xf(-0.16, 5.815, 1.96), [0.95, 0.93, 0.82], false);
  }

  // ------------------------------------------------------------------ weeds (along kerbs, in the car park, round posts)
  const tuft = (x: number, z: number, h: number) => {
    const dry = R() < 0.25, g: RGB = dry ? [0.95, 0.88, 0.55] : [0.55 + R() * 0.2, 0.85 + R() * 0.2, 0.38]; // some dried out
    const n = 5 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) { // thin blades leaning outwards, both sides drawn
      const a = R() * Math.PI * 2, w = 0.025 + R() * 0.02, bx = x + Math.cos(a) * 0.05, bz = z + Math.sin(a) * 0.05;
      const tx = bx + Math.cos(a) * h * (0.25 + R() * 0.35), tz = bz + Math.sin(a) * h * (0.25 + R() * 0.35), th = h * (0.6 + R() * 0.4);
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      const A: V3 = [bx - px, 0.02, bz - pz], B2: V3 = [bx + px, 0.02, bz + pz], T: V3 = [tx, th, tz];
      tri('ground', A, B2, T, g); tri('ground', B2, A, T, g);
    }
  };
  const nT = quality === 0 ? 40 : 80;
  for (let k = 0; k < nT; k++) {
    const w = d.walks[Math.floor(R() * d.walks.length)], alongX = w[2] - w[0] > w[3] - w[1];
    const x = alongX ? w[0] + R() * (w[2] - w[0]) : (R() < 0.5 ? w[0] - 0.12 : w[2] + 0.12);
    const z = alongX ? (R() < 0.5 ? w[1] - 0.12 : w[3] + 0.12) : w[1] + R() * (w[3] - w[1]);
    tuft(x, z, 0.18 + R() * 0.35);
  }
  for (let k = 0; k < nT / 4; k++) tuft(d.lot[0] + R() * (d.lot[2] - d.lot[0]), d.lot[1] + R() * (d.lot[3] - d.lot[1]), 0.15 + R() * 0.25);

  let tris = 0, verts = 0;
  for (const b of bufs.values()) { tris += b.i.length / 3; verts += b.verts; }
  return { bufs, stats: { triangles: tris, vertices: verts } };
}
