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

type RGB = [number, number, number];
type V3 = [number, number, number];
const LOOK: Record<MLook, [DMat, RGB]> = {
  fence: ['corr', [0.6, 0.66, 0.48]], concrete: ['concrete', [0.9, 0.88, 0.83]], metal: ['metal', [0.52, 0.52, 0.48]],
  wood: ['wood', [0.88, 0.72, 0.5]], sand: ['vehicle', [0.78, 0.68, 0.48]], olive: ['vehicle', [0.42, 0.48, 0.3]],
  truck: ['vehicle', [0.36, 0.41, 0.25]], canvas: ['vehicle', [0.5, 0.52, 0.36]], step: ['metal', [0.42, 0.42, 0.4]],
  barrier: ['concrete', [0.92, 0.88, 0.84]], dark: ['metal', [0.2, 0.22, 0.2]], van: ['vehicle', [0.4, 0.44, 0.3]],
};
const CUSTOM = new Set<MLook>(['sand', 'barrier', 'truck', 'canvas', 'van']); // drawn with their own shapes below
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function militaryGeo(m: Military, C: GeoCtx) {
  const { lbox, lprism, all, quad, tri, quadUV, flat, frame, R } = C;
  const I = (x: number, y: number, z: number): V3 => [x, y, z];
  const Q = C.quality;
  const uf = (mat: DMat, c: RGB, skip = 'b') => { const o = all(mat, c, skip); for (const k in o) if (o[k]) o[k] = { ...o[k]!, u: true }; return o; };
  /** Label on a wall plane: axis 'z' = plane z = at (a..b along x), 'x' = plane x = at (a..b along z); out = facing side. */
  const label = (k: LabelKey, axis: 'x' | 'z', at: number, out: 1 | -1, a: number, b: number, y0: number, y1: number, l = 0.95) => {
    const c: RGB = [l, l, l];
    if (axis === 'z') { if (out > 0) quadUV('label', [a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at], LBL[k], c); else quadUV('label', [b, y0, at], [a, y0, at], [a, y1, at], [b, y1, at], LBL[k], c); }
    else { if (out > 0) quadUV('label', [at, y0, b], [at, y0, a], [at, y1, a], [at, y1, b], LBL[k], c); else quadUV('label', [at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a], LBL[k], c); }
  };

  // ------------------------------------------------------------------ yard: dusty asphalt
  { const [x0, z0, x1, z1] = m.yard; flat('asphalt', x0, z0, x1, z1, 0.02, [1.12, 1.08, 0.98]); /* cartoon: bright like the district roads */ }

  // ------------------------------------------------------------------ collision boxes with their look
  for (const { b, look } of m.vis) {
    if (CUSTOM.has(look)) continue;
    const [mat, c] = LOOK[look];
    lbox(I, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, all(mat, c, b.min.y > 0.01 ? '' : 'b'));
  }

  // ------------------------------------------------------------------ fence posts, Y-arms, barbed wire, gate hazard band
  for (const [x0, z0, x1, z1] of m.fence) {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 3)), H = m.fenceH, alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const nx = alongX ? 0 : 1, nz = alongX ? 1 : 0; // fence normal
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
      lbox(I, x - 0.09, 0, z - 0.09, x + 0.09, H + 0.35, z + 0.09, all('metal', [0.36, 0.38, 0.34]));
      for (const s of [-1, 1]) { const f = frame(x, H + 0.3, z, alongX ? 0 : Math.PI / 2, s * 0.6); lbox(f, -0.025, 0, -0.025, 0.025, 0.42, 0.025, all('metal', [0.36, 0.38, 0.34])); }
    }
    // concrete footing along the outside
    lbox(I, Math.min(x0, x1) - 0.15 * nx, 0, Math.min(z0, z1) - 0.15 * nz, Math.max(x0, x1) + 0.15 * nx, 0.35, Math.max(z0, z1) + 0.15 * nz, all('concrete', [0.8, 0.78, 0.74]));
    // barbed wire: coils on HIGH/MEDIUM, two strands on LOW
    const y = H + 0.42, wc: RGB = [0.5, 0.5, 0.48];
    if (Q === 0) { for (const s of [-0.25, 0.25]) { const a: V3 = [x0 + s * nx, y, z0 + s * nz], b: V3 = [x1 + s * nx, y, z1 + s * nz]; quad('metal', a, b, [b[0], y + 0.03, b[2]], [a[0], y + 0.03, a[2]], wc, false); quad('metal', b, a, [a[0], y + 0.03, a[2]], [b[0], y + 0.03, b[2]], wc, false); } }
    else {
      const step = 0.5, rings = Math.floor(len / step), seg = 6, rr = 0.24;
      for (let i = 0; i <= rings; i++) {
        const t = i / Math.max(1, rings), cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t, lean = (i % 2 ? 0.12 : -0.12);
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
          const P = (th: number, w: number): V3 => [cx + nx * Math.cos(th) * rr + (alongX ? lean : 0) + (alongX ? w : 0), y + Math.sin(th) * rr, cz + nz * Math.cos(th) * rr + (alongX ? 0 : lean) + (alongX ? 0 : w)];
          const A = P(a, 0), B2 = P(b, 0), A2 = P(a, 0.03), B3 = P(b, 0.03);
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
    // broken boom barrier: stand + red/white arm hanging down to the ground
    const bx = -62.7, bz = 14.5;
    for (let k = 0; k < 8; k++) { const f = frame(bx, 1.0, bz, Math.PI / 2 + 0.05, 0, -0.17); lbox(f, -0.06, -0.06, k * 0.6, 0.06, 0.06, k * 0.6 + 0.6, all('metal', k % 2 ? [1.15, 1.12, 1.05] : [0.85, 0.15, 0.12])); }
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
  const bag = (x0: number, y: number, z0: number, x1: number, z1: number, h: number) => {
    const c: RGB = mul([0.86, 0.74, 0.5], 0.85 + R() * 0.2);
    lprism(I, y, [x0, x1, z0, z1], y + h, [x0 + 0.05, x1 - 0.05, z0 + 0.04, z1 - 0.04], all('vehicle', c, 'b'));
  };
  const wallBags = (x0: number, z0: number, x1: number, z1: number, H: number) => {
    const alongX = x1 - x0 >= z1 - z0, L = alongX ? x1 - x0 : z1 - z0, rows = Math.round(H / 0.18), n = Math.max(1, Math.round(L / 0.55)), bl = L / n;
    for (let r = 0; r < rows; r++) for (let k = 0; k < n + (r % 2 ? 1 : 0); k++) {
      const off = r % 2 ? -bl / 2 : 0, a = Math.max(0, off + k * bl), b = Math.min(L, off + (k + 1) * bl); if (b - a < 0.15) continue;
      const y = r * (H / rows);
      if (alongX) bag(x0 + a + 0.01, y, z0, x0 + b - 0.01, z1, H / rows + 0.02); else bag(x0, y, z0 + a + 0.01, x1, z0 + b - 0.01, H / rows + 0.02);
    }
  };
  for (const [x0, z0, x1, z1] of m.sandbags) wallBags(x0, z0, x1, z1, 1.05);
  for (const g of m.rings) for (let k = 0; k < 12; k++) {
    const a = ((k + 0.5) / 12) * Math.PI * 2, d = Math.atan2(Math.sin(a - g.gap), Math.cos(a - g.gap));
    if (Math.abs(d) < g.gw) continue;
    const x = g.x + Math.sin(a) * g.r, z = g.z + Math.cos(a) * g.r;
    wallBags(x - 0.35, z - 0.35, x + 0.35, z + 0.35, g.h);
  }

  // ------------------------------------------------------------------ military trucks
  const OL: RGB = [0.42, 0.48, 0.29], OD: RGB = [0.3, 0.34, 0.21], CAN: RGB = [0.56, 0.58, 0.4], GL: RGB = [0.16, 0.22, 0.28], BK: RGB = [0.12, 0.12, 0.11];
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
  // the minibus in the concrete building (shared district vehicle model)
  C.vehicleGeo({ kind: 'van', x: m.hq.van.x, z: m.hq.van.z, yaw: m.hq.van.yaw, color: [0.42, 0.47, 0.3], rust: 0.5 });

  // ------------------------------------------------------------------ towers: braced legs, pyramid roof, searchlight
  for (const t of m.towers) {
    const h = t.half - 0.1;
    for (const [ax, az, bx, bz] of [[-h, -h, h, -h], [h, -h, h, h], [h, h, -h, h], [-h, h, -h, -h]]) {
      for (const [ya, yb] of [[0.3, 2.3], [2.3, 4.2]]) for (const sw of [0, 1]) {
        const p0: V3 = [t.x + ax, sw ? yb : ya, t.z + az], p1: V3 = [t.x + bx, sw ? ya : yb, t.z + bz], d = 0.05;
        quad('metal', p0, p1, [p1[0], p1[1] + d, p1[2]], [p0[0], p0[1] + d, p0[2]], [0.34, 0.33, 0.3], false); quad('metal', [p0[0], p0[1] + d, p0[2]], [p1[0], p1[1] + d, p1[2]], p1, p0, [0.34, 0.33, 0.3], false);
      }
    }
    const y0 = t.roof + 0.25, ap: V3 = [t.x, y0 + 1.1, t.z], e = t.half + 0.45, c: RGB = [0.5, 0.5, 0.44];
    const E: V3[] = [[t.x - e, y0, t.z - e], [t.x + e, y0, t.z - e], [t.x + e, y0, t.z + e], [t.x - e, y0, t.z + e]];
    for (let k = 0; k < 4; k++) tri('roof', E[k], E[(k + 1) % 4], ap, c);
    lbox(I, t.x + t.half - 0.5, t.deck + 0.9, t.z + t.half - 0.5, t.x + t.half - 0.1, t.deck + 1.25, t.z + t.half - 0.1, all('metal', BK));
    quad('glow', [t.x + t.half - 0.48, t.deck + 0.95, t.z + t.half - 0.08], [t.x + t.half - 0.12, t.deck + 0.95, t.z + t.half - 0.08], [t.x + t.half - 0.12, t.deck + 1.2, t.z + t.half - 0.08], [t.x + t.half - 0.48, t.deck + 1.2, t.z + t.half - 0.08], [1.35, 1.25, 0.9], false);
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
    label('command', 'z', zf, -1, -54.2, -48.2, 2.55, 3.3);
    label('map', 'z', P.z1 - P.t / 2 - 0.012, -1, -56.0, -53.0, 1.2, 2.6, 0.9);
    label('screens', 'z', 51.94, -1, -49.5, -46.5, 0.95, 1.45, 1.0);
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
  { const n = m.net, ym = n.y - 0.25, xm = (n.x0 + n.x1) / 2, zm = (n.z0 + n.z1) / 2, c: RGB = [0.44, 0.5, 0.3], c2: RGB = [0.32, 0.36, 0.22];
    const P: V3[] = [[n.x0, n.y, n.z0], [n.x1, n.y, n.z0], [n.x1, n.y, n.z1], [n.x0, n.y, n.z1]], Mm: V3 = [xm, ym, zm];
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; quad('vehicle', a, Mm, Mm, b, c); quad('vehicle', b, Mm, Mm, a, c2); }
    // hanging scrim strips along the edges
    for (let k = 0; k < 4; k++) { const a = P[k], b = P[(k + 1) % 4]; for (let t = 0.05; t < 0.95; t += 0.18) { const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, dx = (b[0] - a[0]) * 0.06, dz = (b[2] - a[2]) * 0.06;
      quad('vehicle', [x, n.y, z], [x + dx, n.y, z + dz], [x + dx, n.y - 0.5, z + dz], [x, n.y - 0.6, z], mul(c, 0.9)); quad('vehicle', [x + dx, n.y, z + dz], [x, n.y, z], [x, n.y - 0.6, z], [x + dx, n.y - 0.5, z + dz], mul(c, 0.7)); } }
  }
}
