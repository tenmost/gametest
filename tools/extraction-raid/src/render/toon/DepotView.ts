// Cartoon storage depot (Dec 2026): first building in the bright, kid-friendly look. Static, built once per raid:
// one mesh per material, UNLIT with a warm sun baked into vertex colours, chunky bevelled shapes (every box gets
// cut edges, so each edge catches its own painted highlight), soft baked ground shadows. ~6 draw calls.
import type { Quality } from '../gfx/envTextures';
import type { MapData } from '../../sim/mapData';
import { type Depot, depotWallBoxes } from '../../sim/depot';
import { type ToonTex, toonTexture } from './toonTex';

declare const BABYLON: any;
import { type V, type Mat, type Buf, SUN, SCALE, dot, norm, makeKit } from './kit';

/** Rows in the sign texture (Warehouse 1, Warehouse 2). */
const SIGN_ROWS = 3; // rows: Warehouse 1, Warehouse 2, the main warehouse's front sign (v1.154.0)

/** World geometry of one depot: built in Warehouse 1's coordinates (`d.local`), then moved by `d.off`. */
export function buildDepotGeo(d: Depot, q: Quality) {
  const g = buildLocalGeo(d.local ?? d, q);
  const [dx, dz] = d.off ?? [0, 0];
  if (dx || dz) {
    for (const b of g.bufs.values()) for (let k = 0; k < b.p.length; k += 3) { b.p[k] += dx; b.p[k + 2] += dz; }
    for (const f of g.faces) f.pts = f.pts.map((p) => [p[0] + dx, p[1], p[2] + dz] as V);
  }
  return g;
}

function buildLocalGeo(d: Depot, q: Quality) {
  const H = d.hall, IN = [H.x0 + H.t, H.z0 + H.t, H.x1 - H.t, H.z1 - H.t];
  const inside = (p: V) => p[0] > IN[0] && p[0] < IN[2] && p[2] > IN[1] && p[2] < IN[3] && p[1] < H.ridge;
  // light: bright cartoon sun + sky fill; inside the hall a warm even light
  // ×BRIGHT: vertex colours may go over 1 (the material clamps emissive, not vertex colour), so the cartoon colours
  // stay bright under the scene's darker exposure (0.8)
  const BRIGHT = 1.22;
  const light = (n: V, at: V, k = 1): number => {
    if (inside(at)) return (0.84 + 0.08 * n[1] + 0.06 * Math.max(0, dot(n, SUN))) * k * BRIGHT;
    return (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * k * BRIGHT;
  };

  const { bufs, faces, buf, poly, bbox, fan, beam, band, rnd, rack, pallet, barrel, crate } = makeKit(light);
  /** Text panel facing +x (east) from the shared sign texture: row `d.sign` (one row per warehouse). */
  function signQuad(x: number, y0: number, y1: number, za: number, zb: number) {
    const r = d.sign ?? 0, v0 = 1 - (r + 1) / SIGN_ROWS, v1 = 1 - r / SIGN_ROWS;
    poly('sign', [[x, y0, za], [x, y0, zb], [x, y1, zb], [x, y1, za]], [1.18, 1.18, 1.18], null, [1, 0, 0],
      { uv: [[0, v1], [1, v1], [1, v0], [0, v0]] });
  }
  const WHITE: V = [1, 1, 1], WOOD: V = [1, 1, 1], DARKW: V = [0.72, 0.62, 0.56], RED: V = d.accent ?? [1.08, 0.5, 0.42];
  const { x0, z0, x1, z1, eave, ridge, t } = H, zm = (z0 + z1) / 2;

  // ---- walls (plaster, bevelled), interior faces lit softly by `light`
  for (const w of d.walls) for (const bx of depotWallBoxes(w)) bbox('plaster', bx.min.x, bx.min.y, bx.min.z, bx.max.x, bx.max.y, bx.max.z, WHITE, 0.05);
  // ---- brick damage: irregular seeded patches (plaster lip + bricks), near corners, windows and the wall bottoms
  {
    const decal = (O: V, U: V, n: V, w: number, h: number) => {
      const k = 10 + Math.floor(rnd() * 5), rad: number[] = [];
      for (let i = 0; i < k; i++) rad.push(0.62 + rnd() * 0.5);
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < k; i++) rad[i] = (rad[i] * 2 + rad[(i + 1) % k] + rad[(i + k - 1) % k]) / 4; // smooth a little
      if (rnd() < 0.6) { const j = Math.floor(rnd() * k); rad[j] *= 0.55; } // one bite out of the edge
      const tilt = (rnd() - 0.5) * 0.6, ring = (grow: number, off: number) => rad.map((r, i) => {
        const t = (i / k) * Math.PI * 2 + tilt, a = Math.cos(t) * r * w / 2 * grow, b = Math.sin(t) * r * h / 2 * grow;
        return [O[0] + U[0] * a + n[0] * off, O[1] + b, O[2] + U[2] * a + n[2] * off] as V;
      });
      const c0: V = [O[0] + n[0] * 0.025, O[1], O[2] + n[2] * 0.025], c1: V = [O[0] + n[0] * 0.035, O[1], O[2] + n[2] * 0.035];
      fan('plaster', c0, ring(1.16, 0.025), n, [0.8, 0.7, 0.6], U, [0, 1, 0]); // broken plaster lip
      fan('brick', c1, ring(1, 0.035), n, WHITE, U, [0, 1, 0]);
    };
    for (const [wi, w] of d.walls.entries()) for (const o of [-1, 1]) {
      const face = w.at + o * (t / 2), U: V = w.axis === 'z' ? [1, 0, 0] : [0, 0, 1], n: V = w.axis === 'z' ? [0, 0, o] : [o, 0, 0];
      const probe: V = w.axis === 'z' ? [(w.a + w.b) / 2, 1, face + o * 0.3] : [face + o * 0.3, 1, (w.a + w.b) / 2], isIn = inside(probe);
      const want = isIn ? 2 : 4 + (wi % 2), placed: number[][] = [];
      const ok = (c: number, y: number, ww: number, hh: number) =>
        c - ww / 2 > w.a + 0.55 && c + ww / 2 < w.b - 0.55 && y - hh / 2 > 0.12 && y + hh / 2 < w.h - 0.45 &&
        w.gaps.every(([g0, g1, gy0, gy1]) => c + ww / 2 < g0 - 0.25 || c - ww / 2 > g1 + 0.25 || y + hh / 2 < gy0 - 0.2 || y - hh / 2 > gy1 + 0.2) &&
        (w.axis !== 'z' || [-66.6, -61.4].every((mx) => Math.abs(c - mx) > ww / 2 + 0.35)) && // timber mid posts
        placed.every(([pc, py, pw, ph]) => Math.abs(pc - c) > (pw + ww) / 2 + 0.3 || Math.abs(py - y) > (ph + hh) / 2 + 0.3);
      for (let tries = 0; tries < 40 && placed.length < want; tries++) {
        const kind = rnd(), ww = 0.7 + rnd() * 1.0, hh = 0.45 + rnd() * 0.55;
        let c: number, y: number;
        if (kind < 0.3) { c = rnd() < 0.5 ? w.a + 0.6 + ww / 2 + rnd() * 0.5 : w.b - 0.6 - ww / 2 - rnd() * 0.5; y = 0.6 + rnd() * 3.6; } // corners
        else if (kind < 0.55 && w.gaps.length) { const g = w.gaps[Math.floor(rnd() * w.gaps.length)]; c = rnd() < 0.5 ? g[0] - 0.35 - ww / 2 : g[1] + 0.35 + ww / 2; y = g[2] > 0.1 ? (rnd() < 0.5 ? g[2] - 0.3 - hh / 2 : g[3] + 0.3 + hh / 2) : 0.5 + rnd() * 2; } // windows / doors
        else if (kind < 0.72) { c = w.a + rnd() * (w.b - w.a); y = 0.16 + hh / 2 + rnd() * 0.25; } // bottom
        else { c = w.a + rnd() * (w.b - w.a); y = 1 + rnd() * 3; }
        if (!ok(c, y, ww, hh)) continue;
        placed.push([c, y, ww, hh]);
        const O: V = w.axis === 'z' ? [c, y, face] : [face, y, c];
        decal(O, U, n, ww, hh);
      }
    }
  }
  // gable ends (plaster triangles, both sides) above the eave
  for (const [x, o] of [[x0, -1], [x1, 1]] as [number, number][]) for (const xi of [x, x - o * t]) {
    poly('plaster', [[xi, eave, z0], [xi, eave, z1], [xi, ridge - 0.05, zm]], WHITE, null, [xi === x ? o : -o, 0, 0]);
  }
  // ---- timber frame: chunky corner posts, eave beams, a base plinth
  for (const x of [x0, x1]) for (const z of [z0, z1]) bbox('wood', x - 0.32, 0, z - 0.32, x + 0.32, eave + 0.15, z + 0.32, WOOD, 0.09, true);
  bbox('wood', x0 - 0.2, eave - 0.35, z0 - 0.2, x1 + 0.2, eave + 0.02, z0 + 0.12, WOOD, 0.07);
  bbox('wood', x0 - 0.2, eave - 0.35, z1 - 0.12, x1 + 0.2, eave + 0.02, z1 + 0.2, WOOD, 0.07);
  bbox('wood', x0 - 0.2, eave - 0.35, z0, x0 + 0.12, eave + 0.02, z1, WOOD, 0.07);
  bbox('wood', x1 - 0.12, eave - 0.35, z0, x1 + 0.2, eave + 0.02, z1, WOOD, 0.07);
  for (const [a, b] of [[x0 + 0.3, x1 - 0.3]] as [number, number][]) { bbox('wood', a, 0, z0 - 0.12, b, 0.45, z0 + 0.05, DARKW, 0.05); bbox('wood', a, 0, z1 - 0.05, b, 0.45, z1 + 0.12, DARKW, 0.05); }
  // mid posts on the long walls
  for (const x of [-66.6, -61.4]) for (const z of [z0, z1]) if (!(z === z1 && x === -66.6)) bbox('wood', x - 0.22, 0.45, z - 0.18, x + 0.22, eave - 0.3, z + 0.18, WOOD, 0.06);

  // ---- big east door: frame + two open red leaves folded against the wall
  const [d0, d1, dt] = d.door;
  bbox('wood', x1 - 0.28, 0, d0 - 0.38, x1 + 0.22, dt, d0 + 0.02, WOOD, 0.08);
  bbox('wood', x1 - 0.28, 0, d1 - 0.02, x1 + 0.22, dt, d1 + 0.38, WOOD, 0.08);
  bbox('wood', x1 - 0.31, dt - 0.03, d0 - 0.42, x1 + 0.25, dt + 0.5, d1 + 0.42, WOOD, 0.08);
  const leafW = (d1 - d0) / 2;
  for (const [za, zb] of [[d0 - 0.4 - leafW, d0 - 0.4], [d1 + 0.4, d1 + 0.4 + leafW]] as [number, number][]) {
    bbox('planks', x1 + 0.24, 0.08, za, x1 + 0.4, dt - 0.1, zb, RED, 0.04, true);
    // white X brace + frame, the barn-door look
    const xo = x1 + 0.42, W2: V = [1.25, 1.2, 1.12];
    bbox('flat', xo - 0.03, 0.08, za, xo + 0.06, 0.32, zb, W2, 0.03); bbox('flat', xo - 0.03, dt - 0.34, za, xo + 0.06, dt - 0.1, zb, W2, 0.03);
    bbox('flat', xo - 0.03, 0.32, za, xo + 0.06, dt - 0.34, za + 0.22, W2, 0.03); bbox('flat', xo - 0.03, 0.32, zb - 0.22, xo + 0.06, dt - 0.34, zb, W2, 0.03);
    const y0 = 0.32, y1 = dt - 0.34, hw = 0.11;
    for (const [ya, yb, xx] of [[y0, y1, xo + 0.07], [y1, y0, xo + 0.085]]) poly('flat', [[xx, ya, za + 0.22], [xx, ya, za + 0.22 + 2 * hw], [xx, yb, zb - 0.22], [xx, yb, zb - 0.22 - 2 * hw]], W2, null, [1, 0, 0]); // the two X strokes on different layers
  }
  // name board over the big door, hung on the door header (in front of the header + eave beam)
  bbox('wood', x1 + 0.27, 4.02, d0 - 0.62, x1 + 0.41, 5.08, d1 + 0.62, WOOD, 0.05);
  signQuad(x1 + 0.43, 4.12, 4.98, d0 - 0.5, d1 + 0.5);
  // back door: frame + closed-looking door pulled open inwards (leaf flat against the inner wall)
  const [b0, b1, bt] = d.back;
  bbox('wood', b0 - 0.3, 0, z1 - 0.26, b0 + 0.02, bt, z1 + 0.18, WOOD, 0.06);
  bbox('wood', b1 - 0.02, 0, z1 - 0.26, b1 + 0.3, bt, z1 + 0.18, WOOD, 0.06);
  bbox('wood', b0 - 0.33, bt - 0.03, z1 - 0.29, b1 + 0.33, bt + 0.4, z1 + 0.21, WOOD, 0.06);
  bbox('planks', b1 + 0.32, 0.05, z1 - t - 0.12, b1 + 0.32 + (b1 - b0), bt - 0.05, z1 - t, RED, 0.03);

  // ---- windows: chunky frames, sills, dark glass with a sky glint, open shutters
  for (const w of d.walls) for (const g of w.gaps) {
    if (g[2] < 0.1) continue;
    const [a, b, y0, y1] = g, o = w.axis === 'z' ? (w.at < zm ? -1 : 1) : (w.at < (x0 + x1) / 2 ? -1 : 1), face = w.at + o * (t / 2);
    const R = (u0: number, v0: number, u1: number, v1: number, n0: number, n1: number, m: Mat, col: V, bev = 0.04) => w.axis === 'z'
      ? bbox(m, u0, v0, Math.min(face + o * n0, face + o * n1), u1, v1, Math.max(face + o * n0, face + o * n1), col, bev)
      : bbox(m, Math.min(face + o * n0, face + o * n1), v0, u0, Math.max(face + o * n0, face + o * n1), v1, u1, col, bev);
    R(a - 0.14, y0 - 0.12, b + 0.14, y0 + 0.02, -0.05, 0.22, 'wood', WOOD); // sill
    R(a - 0.16, y1, b + 0.16, y1 + 0.14, -0.07, 0.14, 'wood', WOOD);
    R(a - 0.14, y0 + 0.02, a + 0.02, y1, -0.05, 0.12, 'wood', WOOD); R(b - 0.02, y0 + 0.02, b + 0.14, y1, -0.05, 0.12, 'wood', WOOD);
    R(a, y0, b, y1, -t, -t + 0.05, 'flat', [0.28, 0.42, 0.56], 0.01); // glass (set back)
    R(a + 0.1, (y0 + y1) / 2 + 0.05, a + 0.35, y1 - 0.1, -t + 0.06, -t + 0.07, 'flat', [0.9, 1.0, 1.1], 0); // glint
    R((a + b) / 2 - 0.04, y0, (a + b) / 2 + 0.04, y1, -t + 0.05, -t + 0.12, 'wood', WOOD, 0.015); // mullion cross
    R(a, (y0 + y1) / 2 - 0.04, b, (y0 + y1) / 2 + 0.04, -t + 0.04, -t + 0.13, 'wood', WOOD, 0.015);
    R(a - 0.12, y0 - 0.1, b + 0.12, y0 + 0.02, -t - 0.16, -t + 0.02, 'wood', WOOD); R(a - 0.14, y1 - 0.02, b + 0.14, y1 + 0.1, -t - 0.12, -t + 0.02, 'wood', WOOD); // inner frame
    R(a - 0.12, y0 + 0.02, a + 0.02, y1 - 0.02, -t - 0.1, -t + 0.02, 'wood', WOOD); R(b - 0.02, y0 + 0.02, b + 0.12, y1 - 0.02, -t - 0.1, -t + 0.02, 'wood', WOOD);
    R(a - 0.75, y0 - 0.02, a - 0.16, y1 + 0.02, 0.02, 0.09, 'planks', [0.7, 0.9, 1.15], 0.03); // shutters (soft blue)
    R(b + 0.16, y0 - 0.02, b + 0.75, y1 + 0.02, 0.02, 0.09, 'planks', [0.7, 0.9, 1.15], 0.03);
  }

  // ---- floor inside: warm planks on a grid so the lamps' warm pools can be baked in
  const LAMPS: [number, number][] = [[-67.75, (z0 + z1) / 2 - 3.6], [-67.75, (z0 + z1) / 2 + 3.6], [-60.75, (z0 + z1) / 2 - 3.6], [-60.75, (z0 + z1) / 2 + 3.6]];
  {
    const fb = buf('planks'), st = q === 0 ? 1.5 : 0.75, nx2 = Math.ceil((IN[2] - IN[0]) / st), nz2 = Math.ceil((IN[3] - IN[1]) / st), fb0 = fb.p.length / 3;
    for (let j = 0; j <= nz2; j++) for (let i = 0; i <= nx2; i++) {
      const x = Math.min(IN[0] + i * st, IN[2]), z = Math.min(IN[1] + j * st, IN[3]);
      let pool = 0; for (const [lx, lz] of LAMPS) pool += Math.exp(-((x - lx) ** 2 + (z - lz) ** 2) / 7);
      const edge = Math.min(x - IN[0], IN[2] - x, z - IN[1], IN[3] - z), ao = edge < 0.6 ? 0.85 + 0.25 * edge : 1;
      const L = 0.94 * 1.22 * ao;
      fb.p.push(x, 0.02, z); fb.n.push(0, 1, 0); fb.uv.push(x / SCALE.planks, z / SCALE.planks);
      fb.c.push(L * (1 + 0.32 * pool), L * (0.96 + 0.26 * pool), L * (0.9 + 0.12 * pool), 1);
    }
    for (let j = 0; j < nz2; j++) for (let i = 0; i < nx2; i++) { const a = fb0 + j * (nx2 + 1) + i, b = a + 1, c = a + nx2 + 1, e = c + 1; fb.i.push(a, c, b, b, c, e); }
  }

  // ---- gable roof (ridge along x): thick slabs, overhang, wooden fascia + ridge cap, soft interior underside
  const ov = 0.75, rx0 = x0 - ov, rx1 = x1 + ov, slope = (ridge - eave) / (zm - z0), th = 0.24;
  for (const s of [-1, 1]) {
    const ze = s < 0 ? z0 - ov : z1 + ov, ye = eave + 0.1 - slope * ov;
    const top: V[] = [[rx0, ye, ze], [rx1, ye, ze], [rx1, ridge + 0.1, zm], [rx0, ridge + 0.1, zm]];
    const up = norm([0, 1, s * slope]);
    poly('roof', top, WHITE, null, up);
    const bot = top.map((p) => [p[0], p[1] - th, p[2]] as V);
    poly('roof', bot, [0.72, 0.72, 0.74], null, [-up[0], -up[1], -up[2]]);
    poly('roof', [top[0], top[1], bot[1], bot[0]], [0.9, 0.9, 0.9], null, [0, 0, s]);
    for (const [i, j, nx] of [[0, 3, -1], [1, 2, 1]] as [number, number, number][]) poly('roof', [top[i], top[j], bot[j], bot[i]], [0.9, 0.9, 0.9], null, [nx, 0, 0]);
    // fascia board along the eave
    bbox('wood', rx0, ye - 0.38, Math.min(ze, ze + s * 0.12), rx1, ye + 0.02, Math.max(ze, ze + s * 0.12), WOOD, 0.05);
    // a few raised seams along the slope
    for (let x = rx0 + 1.2; x < rx1 - 0.5; x += 2.4) {
      const a: V = [x - 0.06, ye + 0.02, ze], b: V = [x + 0.06, ye + 0.02, ze], c2: V = [x + 0.06, ridge + 0.12, zm], d2: V = [x - 0.06, ridge + 0.12, zm];
      poly('flat', [a, b, c2, d2], [0.55, 0.92, 1.05], null, up);
    }
  }
  bbox('wood', rx0 - 0.1, ridge - 0.05, zm - 0.28, rx1 + 0.1, ridge + 0.35, zm + 0.28, WOOD, 0.08);

  // ---- plank fence: chunky posts with rounded caps, two rails, pointed planks of slightly different heights/tones
  {
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const FH = d.fenceH, pb = q === 0 ? 0 : 0.02;
    const plankTop = (m: Mat, x0p: number, z0p: number, x1p: number, z1p: number, y: number, tip: number, col: V, alongX: boolean) => {
      // pointed top: two sloped faces meeting in a ridge across the plank's thickness
      const mx = (x0p + x1p) / 2, mz = (z0p + z1p) / 2, C2: V = [mx, y, mz];
      if (alongX) {
        poly(m, [[x0p, y, z0p], [mx, y + tip, z0p], [mx, y + tip, z1p], [x0p, y, z1p]], col, C2);
        poly(m, [[x1p, y, z0p], [x1p, y, z1p], [mx, y + tip, z1p], [mx, y + tip, z0p]], col, C2);
        poly(m, [[x0p, y, z0p], [x1p, y, z0p], [mx, y + tip, z0p]], col, C2); poly(m, [[x0p, y, z1p], [x1p, y, z1p], [mx, y + tip, z1p]], col, C2);
      } else {
        poly(m, [[x0p, y, z0p], [x0p, y + tip, mz], [x1p, y + tip, mz], [x1p, y, z0p]], col, C2);
        poly(m, [[x0p, y, z1p], [x1p, y, z1p], [x1p, y + tip, mz], [x0p, y + tip, mz]], col, C2);
        poly(m, [[x0p, y, z0p], [x0p, y, z1p], [x0p, y + tip, mz]], col, C2); poly(m, [[x1p, y, z0p], [x1p, y, z1p], [x1p, y + tip, mz]], col, C2);
      }
    };
    const posts = new Set<string>();
    const post = (x: number, z: number, h: number, w = 0.2) => {
      const k = x.toFixed(2) + ',' + z.toFixed(2); if (posts.has(k)) return; posts.add(k); // runs share their corner posts
      bbox('wood', x - w, 0, z - w, x + w, h, z + w, [0.86, 0.8, 0.76], 0.05, true);
      bbox('wood', x - w - 0.05, h, z - w - 0.05, x + w + 0.05, h + 0.12, z + w + 0.05, [1.05, 1, 0.95], 0.05); // cap
    };
    for (const [ax, az, bx, bz] of d.fence) {
      const alongX = az === bz, len = alongX ? bx - ax : bz - az, sgn = Math.sign(len), L = Math.abs(len);
      // rails (on the yard side of the planks)
      for (const y of [0.45, FH - 0.5]) {
        if (alongX) { const zz = az + (az > -30 ? -0.12 : 0.12); bbox('wood', Math.min(ax, bx) + 0.18, y, zz - 0.05, Math.max(ax, bx) - 0.18, y + 0.14, zz + 0.05, [0.8, 0.74, 0.7], 0.03); } // rails stop inside the end posts
        else { const xx = ax + (ax > -64 ? -0.12 : 0.12); bbox('wood', xx - 0.05, y, Math.min(az, bz) + 0.18, xx + 0.05, y + 0.14, Math.max(az, bz) - 0.18, [0.8, 0.74, 0.7], 0.03); }
      }
      // posts every ~2.6 m + both ends (planks stop at the posts instead of running through them)
      const np = Math.max(1, Math.round(L / 2.6)), postAt = Array.from({ length: np + 1 }, (_, k) => Math.min(alongX ? ax : az, alongX ? bx : bz) + (L * k) / np);
      // planks
      const pw = 0.24, gap = 0.05, n = Math.floor(L / (pw + gap));
      for (let k = 0; k < n; k++) {
        const a = Math.min(0, len) + k * (pw + gap) + gap / 2 + (L - n * (pw + gap)) / 2 + (sgn < 0 ? 0 : 0), b = a + pw;
        const h = FH - 0.22 + rnd() * 0.16, t2 = 0.9 + rnd() * 0.18, col: V = [t2, t2 * 0.97, t2 * 0.92];
        const p0 = Math.min(alongX ? ax : az, alongX ? bx : bz) + (a - Math.min(0, len));
        if (postAt.some((pp) => p0 < pp + 0.22 && p0 + pw > pp - 0.22)) continue;
        if (alongX) { const x0p = Math.min(ax, bx) + (a - Math.min(0, len)), x1p = x0p + pw; bbox('planks', x0p, 0.02, az - 0.035, x1p, h, az + 0.035, col, pb, true); plankTop('planks', x0p, az - 0.035, x1p, az + 0.035, h, 0.14, col, true); }
        else { const z0p = Math.min(az, bz) + (a - Math.min(0, len)), z1p = z0p + pw; bbox('planks', ax - 0.035, 0.02, z0p, ax + 0.035, h, z1p, col, pb, true); plankTop('planks', ax - 0.035, z0p, ax + 0.035, z1p, h, 0.14, col, false); }
      }
      for (let k = 0; k <= np; k++) { const f = k / np; post(alongX ? ax + (bx - ax) * f : ax, alongX ? az : az + (bz - az) * f, FH + 0.05); }
    }
    // gate: big posts with a crossbar sign board over the opening
    const gx = d.yard[2];
    for (const z of d.gate) { bbox('wood', gx - 0.32, 0, z - 0.32, gx + 0.32, 3.4, z + 0.32, [0.95, 0.88, 0.82], 0.08, true); bbox('roof', gx - 0.4, 3.4, z - 0.4, gx + 0.4, 3.62, z + 0.4, [1, 1, 1], 0.06); }
    bbox('wood', gx - 0.2, 2.75, d.gate[0], gx + 0.2, 3.1, d.gate[1], [0.95, 0.88, 0.82], 0.06);
    bbox('planks', gx + 0.2, 2.2, -31.5, gx + 0.32, 2.8, -28.5, RED, 0.04); // sign board in the warehouse colour
    signQuad(gx + 0.34, 2.27, 2.73, -31.38, -28.62);
  }

  // ---- roof support: trusses (tie beam, king post, rafters, struts), purlins along the hall, ridge beam
  {
    const under = (z: number) => eave - 0.14 + slope * Math.min(z - z0, z1 - z) - 0.16; // just under the roof boards
    const TW: V = [0.9, 0.82, 0.76];
    for (const x of [-69.5, -66, -62.5, -59]) {
      bbox('wood', x - 0.14, eave - 0.42, z0 + t, x + 0.14, eave - 0.12, z1 - t, TW, 0.04); // tie beam
      bbox('wood', x - 0.12, eave - 0.12, zm - 0.12, x + 0.12, ridge - 0.3, zm + 0.12, TW, 0.035, false); // king post
      for (const s2 of [-1, 1]) {
        const ze = s2 < 0 ? z0 + t : z1 - t;
        beam('wood', [x, under(ze), ze], [x, under(zm + s2 * 0.12), zm + s2 * 0.12], 0.22, 0.26, TW, [1, 0, 0]); // rafter (stops at the king post)
        const zh = zm + s2 * (zm - z0) * 0.5; beam('wood', [x, eave - 0.12, zm + s2 * 0.12], [x, under(zh), zh], 0.18, 0.18, TW, [1, 0, 0]); // strut
      }
    }
    for (const zz of [z0 + 3.2, z1 - 3.2]) bbox('wood', x0 + t, under(zz) - 0.1, zz - 0.12, x1 - t, under(zz) + 0.12, zz + 0.12, TW, 0.035); // purlins
    bbox('wood', x0 + t, ridge - 0.5, zm - 0.13, x1 - t, ridge - 0.24, zm + 0.13, TW, 0.035);
    // ---- industrial lamps hanging from the purlins: rod, teal enamel shade (bright inside), glowing bulb
    for (const [lx, lz] of LAMPS) {
      const top = under(lz) - 0.1, sy = 3.55;
      bbox('flat', lx - 0.025, sy + 0.32, lz - 0.025, lx + 0.025, top, lz + 0.025, [0.25, 0.25, 0.28], 0);
      band('flat', lx, lz, sy + 0.32, 0.1, sy + 0.22, 0.14, 8, [0.32, 0.78, 0.82]);
      band('flat', lx, lz, sy + 0.22, 0.14, sy, 0.46, 10, [0.32, 0.78, 0.82]);
      band('flat', lx, lz, sy + 0.22, 0.13, sy, 0.44, 10, [1.6, 1.5, 1.2], true);
      bbox('flat', lx - 0.1, sy - 0.04, lz - 0.1, lx + 0.1, sy + 0.16, lz + 0.1, [2.4, 2.2, 1.5], 0.04);
    }
  }
  // ---- shared props from the kit: racks, pallets, barrels, crates
  for (const r of d.shelves) rack(r);
  for (const p of d.pallets) pallet(p);
  for (const [bi, br] of d.barrels.entries()) barrel(br, bi, q);
  for (const [ci, c] of d.crates.entries()) crate(c, ci);

  // ---- yard ground: sandy grid with a soft baked shadow from the building (sun ray test)
  const [gx0, gz0, gx1, gz1] = d.yard, step = q === 0 ? 1 : 0.5;
  const nx = Math.ceil((gx1 - gx0) / step), nz = Math.ceil((gz1 - gz0) / step), gb = buf('ground'), base = gb.p.length / 3;
  const occl = (px: number, pz: number) => {
    // ray from the ground toward the sun vs. the hall's block + roof prism (approx. box up to the ridge)
    let hit = 0;
    for (const [ox, oz] of [[0, 0], [0.35, 0], [0, 0.35], [-0.35, 0], [0, -0.35]]) {
      const o: V = [px + ox, 0.05, pz + oz];
      for (let k = 0.3; k < 40; k += 0.3) {
        const p: V = [o[0] + SUN[0] * k, o[1] + SUN[1] * k, o[2] + SUN[2] * k];
        if (p[1] > ridge + 0.5) break;
        const yTop = p[1] <= eave ? eave : ridge - Math.abs(p[2] - zm) * slope;
        if (p[0] > x0 - ov && p[0] < x1 + ov && p[2] > z0 - ov && p[2] < z1 + ov && p[1] < yTop + 0.1 && (p[1] > eave - 0.4 || (p[0] > x0 && p[0] < x1 && p[2] > z0 && p[2] < z1))) { hit++; break; }
      }
    }
    return hit / 5;
  };
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = gx0 + Math.min(i * step, gx1 - gx0), z = gz0 + Math.min(j * step, gz1 - gz0);
    const sh = 1 - 0.34 * occl(x, z);
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), dd = Math.hypot(dx, dz), ao = dd < 1 ? 0.88 + 0.12 * dd : 1;
    const L = 1.08 * sh * ao * BRIGHT;
    gb.p.push(x, 0.015, z); gb.n.push(0, 1, 0); gb.uv.push(x / SCALE.ground, z / SCALE.ground); gb.c.push(L, L, L, 1);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, e = c + 1;
    const mx = gx0 + (i + 0.5) * step, mz = gz0 + (j + 0.5) * step;
    if (mx > IN[0] && mx < IN[2] && mz > IN[1] && mz < IN[3]) continue; // the plank floor covers the inside
    gb.i.push(a, c, b, b, c, e); // counter-clockwise seen from above
  }
  return { bufs, faces };
}

/** layout writes counter-clockwise triangles; Babylon's front face is the other order. */
function flip(i: number[]) { const o = i.slice(); for (let k = 0; k < o.length; k += 3) { const t = o[k + 1]; o[k + 1] = o[k + 2]; o[k + 2] = t; } return o; }

/** Shared sign texture: one row per warehouse, cream board with a painted border, bold coloured name. */
function signTexture(scene: any, depots: { sign?: number; name: string; accent?: V }[]) {
  const BB = BABYLON, W = 1024, RH = 160, t = new BB.DynamicTexture('toon_sign', { width: W, height: RH * SIGN_ROWS }, scene, true);
  const g: CanvasRenderingContext2D = t.getContext();
  for (const d of depots) {
    const y = (d.sign ?? 0) * RH, a = d.accent ?? [1.08, 0.5, 0.42];
    const col = `rgb(${Math.round(Math.min(1, a[0] / 1.25) * 255)},${Math.round(Math.min(1, a[1] / 1.25) * 255)},${Math.round(Math.min(1, a[2] / 1.25) * 255)})`;
    g.fillStyle = '#fff3dc'; g.fillRect(0, y, W, RH);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, y, W, 10); g.fillStyle = 'rgba(120,80,40,0.25)'; g.fillRect(0, y + RH - 12, W, 12);
    g.strokeStyle = col; g.lineWidth = 10; g.beginPath(); g.roundRect(18, y + 18, W - 36, RH - 36, 22); g.stroke();
    g.font = `bold ${Math.round(RH * 0.56)}px "Lilita One", "Arial Black", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#3a2618'; g.strokeText(d.name, W / 2, y + RH / 2 + 4);
    g.fillStyle = col; g.fillText(d.name, W / 2, y + RH / 2 + 4);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillText(d.name, W / 2, y + RH / 2 + 1);
    g.fillStyle = col; g.fillText(d.name, W / 2, y + RH / 2 + 4);
  }
  t.update(true); t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
  return t;
}

/** Army crates: painted greens (army) or plain wood, lit like the depot yards (sun + sky). */
export const ARMY_PAL: V[] = [[0.62, 0.92, 0.42], [0.56, 0.84, 0.36], [0.72, 0.96, 0.5]];
export function militaryCrates(cr: { x: number; z: number; s: number; y: number; army: boolean }[], pallets: { x: number; z: number; n: number }[] = [], racks: [number, number, number, number, number][] = []) {
  const BRIGHT = 1.22, k = makeKit((n) => (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 24680);
  for (const [ci, c] of cr.entries()) k.crate(c, ci, c.army ? ARMY_PAL : undefined);
  for (const p of pallets) k.pallet(p); // v1.149.0: scrap-yard pallets + racks
  for (const r of racks) k.rack(r, { up: [0.35, 0.55, 1.0], beam: [1.1, 0.55, 0.2] });
  return k;
}

/** One unlit, frozen mesh per material from kit buffers (layout winding → Babylon winding). */
/** v1.154.0 (optimisation): splits a big map-wide buffer into square tiles (by triangle centre) so the camera's
 *  frustum culls what is behind / beside it. Each tile keeps only the vertices it uses. */
export function tileBuf(b: Buf, tile: number): Buf[] {
  const parts = new Map<string, { b: Buf; map: Map<number, number> }>();
  for (let t = 0; t < b.i.length; t += 3) {
    const a = b.i[t], c = b.i[t + 1], d = b.i[t + 2];
    const cx = (b.p[a * 3] + b.p[c * 3] + b.p[d * 3]) / 3, cz = (b.p[a * 3 + 2] + b.p[c * 3 + 2] + b.p[d * 3 + 2]) / 3;
    const key = Math.floor(cx / tile) + ',' + Math.floor(cz / tile);
    let P = parts.get(key); if (!P) parts.set(key, (P = { b: { p: [], n: [], uv: [], c: [], i: [] }, map: new Map() }));
    for (const v of [a, c, d]) {
      let j = P.map.get(v);
      if (j === undefined) {
        j = P.b.p.length / 3; P.map.set(v, j);
        P.b.p.push(b.p[v * 3], b.p[v * 3 + 1], b.p[v * 3 + 2]); P.b.n.push(b.n[v * 3], b.n[v * 3 + 1], b.n[v * 3 + 2]);
        P.b.uv.push(b.uv[v * 2], b.uv[v * 2 + 1]); P.b.c.push(b.c[v * 4], b.c[v * 4 + 1], b.c[v * 4 + 2], b.c[v * 4 + 3]);
      }
      P.b.i.push(j);
    }
  }
  return [...parts.values()].map((x) => x.b);
}

/** `tile` > 0: materials with more than 20k triangles are split into tiles of that size (frustum culling). */
export function toonMeshes(scene: any, bufs: Map<Mat, Buf>, q: Quality, sign?: () => any, prefix = 'toon_', tile = 0) {
  const BB = BABYLON, out: any[] = [];
  for (const [m, b0] of bufs) {
    if (!b0.i.length) continue;
    const pieces = tile > 0 && b0.i.length > 60000 ? tileBuf(b0, tile) : [b0];
    const mt = new BB.StandardMaterial(prefix + 'm_' + m, scene);
    for (const [pi, b] of pieces.entries()) {
    const mesh = new BB.Mesh(prefix + m + (pieces.length > 1 ? '_t' + pi : ''), scene), vd = new BB.VertexData();
    vd.positions = b.p; vd.normals = b.n; vd.uvs = b.uv; vd.colors = b.c; vd.indices = flip(b.i);
    vd.applyToMesh(mesh, false);
    if (pi === 0) {
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
    if (m === 'sign') { if (sign) mt.diffuseTexture = sign(); }
    else if (m !== 'flat') mt.diffuseTexture = toonTexture(scene, m, q);
    if (m === 'ground') mt.zOffset = -2;
    if (m === 'sand') mt.zOffset = -1;
    if (m === 'brick' && prefix !== 'bld_') mt.zOffset = -3; // patches sit a few cm off the wall
    mt.freeze();
    }
    mesh.material = mt; mesh.isPickable = false; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true;
    out.push(mesh);
    }
  }
  return out;
}

export class DepotView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, map: MapData, q: Quality) {
    const BB = BABYLON;
    const depots = [map.depot, map.depot2].filter(Boolean) as Depot[];
    if (!depots.length) return;
    // both warehouses share one mesh per material (same draw calls as one)
    const all = new Map<Mat, Buf>();
    for (const d of depots) for (const [m, b] of buildDepotGeo(d, q).bufs) {
      let o = all.get(m); if (!o) all.set(m, (o = { p: [], n: [], uv: [], c: [], i: [] }));
      const base = o.p.length / 3, cat = (to: number[], from: number[]) => { for (const v of from) to.push(v); };
      cat(o.p, b.p); cat(o.n, b.n); cat(o.uv, b.uv); cat(o.c, b.c); for (const i of b.i) o.i.push(i + base);
    }
    // military supply crates (v1.119.0): the same kit crates, painted army greens + plain wood, in the outdoor sun
    const cr = [...(map.military?.crates ?? []), ...(map.heli?.crates ?? []), ...(map.garage?.scrap?.crates ?? []),
      // v1.151.0: the garage yard's old crate stacks are kit crates too (one or two cubes on the stack's footprint)
      ...(map.garage?.stacks.slice(0, -1).filter((q) => q.kind === 'crate').flatMap((q) => { const s = Math.min(q.x1 - q.x0, q.z1 - q.z0), n = q.h > 1.25 ? 2 : 1, h = q.h / n;
        return Array.from({ length: n }, (_, i) => ({ x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, s: Math.min(s, h), y: i * h, army: false })); }) ?? [])]; // + the helicopter's spilled cargo (v1.148.0) + scrap yard (v1.149.0)
    if (cr?.length) {
      const k = militaryCrates(cr, [...(map.garage?.scrap?.pallets ?? []), ...(map.military?.sacks ?? []).map((q) => ({ x: q.x, z: q.z, n: 1 }))], map.garage?.scrap?.racks ?? []);
      for (const [m, b] of k.bufs) {
        let o = all.get(m); if (!o) all.set(m, (o = { p: [], n: [], uv: [], c: [], i: [] }));
        const base = o.p.length / 3, cat = (to: number[], from: number[]) => { for (const v of from) to.push(v); };
        cat(o.p, b.p); cat(o.n, b.n); cat(o.uv, b.uv); cat(o.c, b.c); for (const i of b.i) o.i.push(i + base);
      }
    }
    // v1.154.0 (Dainis: "the main building has no name on it"): big MEGA MARKET board over the main door
    const W0 = map.zones?.warehouse, MAIN = { sign: 2, name: 'MEGA MARKET', accent: [1.12, 0.46, 0.2] as V };
    if (W0) {
      const BRIGHT = 1.22, k = makeKit((n) => (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 13579);
      const cx = (W0.min.x + W0.max.x) / 2, zf = W0.min.z - 0.15, X0 = cx - 6.2, X1 = cx + 6.2, Y0 = 3.55, Y1 = 5.55;
      k.bbox('flat', X0 - 0.18, Y0 - 0.18, zf - 0.22, X1 + 0.18, Y1 + 0.18, zf - 0.02, [1.05, 0.5, 0.22], 0.05); // orange frame board
      const v0 = 1 - 3 / SIGN_ROWS, v1 = 1 - 2 / SIGN_ROWS, zs = zf - 0.235;
      k.poly('sign', [[X0, Y0, zs], [X0, Y1, zs], [X1, Y1, zs], [X1, Y0, zs]], [1.18, 1.18, 1.18], null, [0, 0, -1], { uv: [[0, v0], [0, v1], [1, v1], [1, v0]] }); // already faces −z (no reversal)
      for (const x of [X0 + 1.2, X1 - 1.2]) k.bbox('flat', x - 0.06, Y1 + 0.18, zf - 0.14, x + 0.06, 6.9, zf - 0.04, [0.5, 0.52, 0.56], 0.02); // hanging rods
      for (const [m, b] of k.bufs) {
        let o = all.get(m); if (!o) all.set(m, (o = { p: [], n: [], uv: [], c: [], i: [] }));
        const base = o.p.length / 3, cat = (to: number[], from: number[]) => { for (const v of from) to.push(v); };
        cat(o.p, b.p); cat(o.n, b.n); cat(o.uv, b.uv); cat(o.c, b.c); for (const i of b.i) o.i.push(i + base);
      }
    }
    for (const mesh of toonMeshes(scene, all, q, () => signTexture(scene, [...depots, MAIN]))) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
