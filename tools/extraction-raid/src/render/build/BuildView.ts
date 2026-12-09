// BUILT PIECES VIEW (Dec 2026): what players build with the hammer, in the cartoon kit (baked sun light, few draw
// calls). Primitive handmade look, cheerful colours — WOOD = honey-coloured boards nailed between chunky posts with
// a Z-brace; METAL = painted corrugated scrap sheets (teal / red / sunny yellow / sky blue) in a bolted steel frame.
// Corner posts appear wherever walls meet, so walls never show their ends. A hurt piece gets darker. Rebuilt when the
// World's build list changes. The hammer's ghost (green = OK, red = can't) is a separate see-through mesh.
import { BUILD, FURN, RAMP_DIR, cellX, cellZ, edgeLine, furnBox, isEdge, isFurn, levelY, pieceBoxes, type Piece } from '../../sim/building';
import type { BuildTarget } from '../../sim/buildSystem';
import { makeKit, SUN, dot, type V, type Face } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import type { Quality } from '../gfx/envTextures';

declare const BABYLON: any;

/** Paint for metal pieces (picked per piece from its slot, so a piece keeps its colour). */
const METAL_PAINT: V[] = [[0.45, 0.95, 1.0], [1.2, 0.5, 0.42], [1.25, 1.05, 0.45], [0.55, 0.78, 1.25], [0.75, 1.1, 0.6]];
const BRICK: V = [1.12, 1.0, 0.96], CONC: V = [0.98, 0.95, 0.9];
const WOOD: V = [1.12, 0.92, 0.72], WOOD_D: V = [0.78, 0.56, 0.36], STEEL: V = [0.6, 0.66, 0.74], STEEL_D: V = [0.42, 0.46, 0.52];
const hash = (a: number, b: number, c: number, d = 0) => { let h = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791) ^ (d * 2654435761); h = (h ^ (h >>> 13)) >>> 0; return h; };

export function buildPiecesGeo(pieces: Iterable<Piece>, q: Quality) {
  const BRIGHT = 1.2;
  const K = makeKit((n) => (0.72 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT, 99173);
  const { bbox, beam, poly } = K;
  const list = [...pieces];
  const slabs = new Set(list.filter((p) => p.k === 'found' || p.k === 'floor').map((p) => `${p.i}:${p.j}:${p.l}`));
  /** a foundation (level 0) or floor (level l) in this cell = the inside of the room there */
  const slabAt = (i: number, j: number, l: number) => slabs.has(`${i}:${j}:${l}`);
  const C = BUILD.cell, T = BUILD.wallT, H = BUILD.wallH, low = q === 0;
  const tint = (c: V, p: Piece, k = 1): V => { const f = (0.62 + 0.38 * (p.hp / Math.max(1, p.max))) * k; return [c[0] * f, c[1] * f, c[2] * f]; };
  const tone = (p: Piece, i: number) => 0.9 + (hash(p.i, p.j, p.l, i) % 1000) / 1000 * 0.2;
  const paint = (p: Piece) => METAL_PAINT[hash(p.i, p.j, p.l, p.d === 'z' ? 7 : 3) % METAL_PAINT.length];

  /** a box in an edge's local frame: s along the edge (0..C), w across (±, + = the side the normal points), y up */
  const eBox = (p: Piece, m: 'planks' | 'wood' | 'scrap' | 'flat' | 'concrete' | 'brick', s0: number, s1: number, w0: number, w1: number, y0: number, y1: number, col: V, bev = 0.02) => {
    const L = edgeLine(p.d!, p.i, p.j);
    if (L.ux) bbox(m, L.x + s0, y0, L.z + w0, L.x + s1, y1, L.z + w1, col, bev, false);
    else bbox(m, L.x + w0, y0, L.z + s0, L.x + w1, y1, L.z + s1, col, bev, false);
  };
  const ePt = (p: Piece, s: number, w: number, y: number): V => { const L = edgeLine(p.d!, p.i, p.j); return L.ux ? [L.x + s, y, L.z + w] : [L.x + w, y, L.z + s]; };
  const eSide = (p: Piece): V => (p.d === 'x' ? [0, 0, 1] : [1, 0, 0]);

  // ---------------------------------------------------------------- walls / doorways / windows
  /** the solid parts of an edge piece as [s0, s1, y0, y1] (local) */
  const parts = (p: Piece): [number, number, number, number][] => {
    const P = 0.17; // posts at both ends cover s < P and s > C - P
    if (p.k === 'wall') return [[P, C - P, 0, H]];
    if (p.k === 'doorway') { const a = (C - BUILD.door.w) / 2, b = a + BUILD.door.w; return [[P, a, 0, H], [b, C - P, 0, H], [a, b, BUILD.door.h, H]]; }
    const W = BUILD.window, a = (C - W.w) / 2, b = a + W.w; return [[P, a, 0, H], [b, C - P, 0, H], [a, b, 0, W.sill], [a, b, W.top, H]];
  };
  const wallPiece = (p: Piece) => {
    const y = levelY(p.l), metal = p.m === 'metal', brick = p.m === 'brick';
    for (const [s0, s1, y0, y1] of parts(p)) {
      if (brick) { eBox(p, 'brick', s0, s1, -0.1, 0.1, y + y0, y + y1, tint(BRICK, p), 0.015); continue; }
      if (!metal) {
        // horizontal boards, each its own tone, with a hair of gap so they read as separate boards
        const n = Math.max(1, Math.round((y1 - y0) / 0.34));
        for (let k = 0; k < n; k++) {
          const a = y + y0 + ((y1 - y0) * k) / n, b = y + y0 + ((y1 - y0) * (k + 1)) / n - 0.012, t = tone(p, k);
          eBox(p, 'planks', s0, s1, -0.085 - (k % 2) * 0.006, 0.085 + (k % 2) * 0.006, a, b, tint([WOOD[0] * t, WOOD[1] * t, WOOD[2] * t], p), 0.018);
        }
      } else {
        const pc = paint(p), t = tone(p, 1);
        eBox(p, 'scrap', s0, s1, -0.07, 0.07, y + y0, y + y1, tint([pc[0] * t, pc[1] * t, pc[2] * t], p), 0.01);
      }
    }
    // frame: bottom + top rails on both faces, and the opening's frame
    const fr = brick ? CONC : metal ? STEEL : WOOD_D, m = brick ? 'concrete' : metal ? 'flat' : 'wood';
    for (const sd of [-1, 1]) {
      const w0 = sd > 0 ? 0.085 : -0.135, w1 = sd > 0 ? 0.135 : -0.085, P = 0.17;
      if (brick) { eBox(p, m, P, C - P, sd > 0 ? 0.1 : -0.14, sd > 0 ? 0.14 : -0.1, y + 0.02, y + 0.16, tint(fr, p), 0.02); eBox(p, m, P, C - P, sd > 0 ? 0.1 : -0.14, sd > 0 ? 0.14 : -0.1, y + H - 0.16, y + H - 0.02, tint(fr, p), 0.02); }
      else {
      eBox(p, m, P, C - P, w0, w1, y + 0.02, y + 0.2, tint(fr, p), 0.02);
      eBox(p, m, P, C - P, w0, w1, y + H - 0.2, y + H - 0.02, tint(fr, p), 0.02);
      }
      if (p.k !== 'wall') {
        const isDoor = p.k === 'doorway', a = (C - (isDoor ? BUILD.door.w : BUILD.window.w)) / 2, b = C - a;
        const top = isDoor ? BUILD.door.h : BUILD.window.top, bot = isDoor ? 0.2 : BUILD.window.sill;
        // jambs + head (+ sill) sit a little further out than the rails so nothing shares a plane
        const v0 = sd > 0 ? (brick ? 0.104 : 0.09) : (brick ? -0.17 : -0.15), v1 = sd > 0 ? (brick ? 0.17 : 0.15) : (brick ? -0.104 : -0.09);
        eBox(p, m, a - 0.12, a, v0, v1, y + bot, y + top + 0.12, tint(fr, p, 0.95), 0.02);
        eBox(p, m, b, b + 0.12, v0, v1, y + bot, y + top + 0.12, tint(fr, p, 0.95), 0.02);
        eBox(p, m, a, b, v0, v1, y + top, y + top + 0.12, tint(fr, p, 0.95), 0.02);
        if (!isDoor) eBox(p, m, a - 0.16, b + 0.16, sd > 0 ? 0.09 : -0.2, sd > 0 ? 0.2 : -0.09, y + bot - 0.09, y + bot, tint(fr, p, 1.05), 0.02);
      }
    }
    // the plain wall gets a Z-brace (wood) or a diagonal strap (metal) on its outer face
    if (p.k === 'wall' && !brick) {
      const side = eSide(p), w = 0.15;
      beam(metal ? 'flat' : 'wood', ePt(p, 0.3, w, y + 0.32), ePt(p, C - 0.3, w, y + H - 0.32), metal ? 0.07 : 0.12, 0.05, tint(fr, p, 1.05), side);
    }
    if (metal && !low) { // bolts along the rails
      for (const sd of [-1, 1]) for (let s = 0.45; s < C - 0.3; s += 0.7) for (const yy of [0.11, H - 0.11]) eBox(p, 'flat', s - 0.03, s + 0.03, sd > 0 ? 0.135 : -0.15, sd > 0 ? 0.15 : -0.135, y + yy - 0.03, y + yy + 0.03, STEEL_D, 0.008);
    }
  };

  // ---------------------------------------------------------------- doors
  const doorPiece = (p: Piece) => {
    const y = levelY(p.l), a = (C - BUILD.door.w) / 2 + 0.03, b = a + BUILD.door.w - 0.06, h = BUILD.door.h - 0.04, metal = p.m !== 'wood';
    if (p.open) { // swung open: stands across the opening on the INSIDE (the side with a floor / foundation), hinged at s = a
      const L = edgeLine(p.d!, p.i, p.j), len = b - a, tk = 0.07, col = tint(metal ? paint(p) : WOOD, p), m = metal ? 'scrap' : 'planks';
      const inPlus = slabAt(p.i, p.j, p.l), sg = inPlus ? 1 : -1, o0 = 0.16 * sg, o1 = (0.16 + len) * sg;
      if (L.ux) { const hx = L.x + a; bbox(m, hx + 0.02, y + 0.02, L.z + Math.min(o0, o1), hx + 0.02 + tk, y + h, L.z + Math.max(o0, o1), col, 0.015, false); }
      else { const hz = L.z + a; bbox(m, L.x + Math.min(o0, o1), y + 0.02, hz + 0.02, L.x + Math.max(o0, o1), y + h, hz + 0.02 + tk, col, 0.015, false); }
      return;
    }
    if (!metal) {
      const n = 4;
      for (let k = 0; k < n; k++) { const s0 = a + ((b - a) * k) / n, s1 = a + ((b - a) * (k + 1)) / n - 0.01, t = tone(p, k + 3); eBox(p, 'planks', s0, s1, -0.05, 0.05, y + 0.02, y + h, tint([WOOD[0] * t * 1.04, WOOD[1] * t * 0.95, WOOD[2] * t * 0.85], p), 0.012); }
      for (const sd of [-1, 1]) {
        const w0 = sd > 0 ? 0.05 : -0.085, w1 = sd > 0 ? 0.085 : -0.05;
        eBox(p, 'wood', a + 0.05, b - 0.05, w0, w1, y + 0.35, y + 0.5, tint(WOOD_D, p), 0.015);
        eBox(p, 'wood', a + 0.05, b - 0.05, w0, w1, y + h - 0.5, y + h - 0.35, tint(WOOD_D, p), 0.015);
        beam('wood', ePt(p, a + 0.12, sd * 0.068, y + 0.5), ePt(p, b - 0.12, sd * 0.068, y + h - 0.5), 0.1, 0.03, tint(WOOD_D, p), eSide(p));
      }
    } else {
      const pc = paint(p);
      eBox(p, 'scrap', a, b, -0.05, 0.05, y + 0.02, y + h, tint([pc[1], pc[2], pc[0]], p), 0.012);
      for (const sd of [-1, 1]) eBox(p, 'flat', a, b, sd > 0 ? 0.05 : -0.08, sd > 0 ? 0.08 : -0.05, y + h * 0.48, y + h * 0.56, tint(STEEL, p), 0.01);
    }
    // round knob on both sides (cheerful brass)
    for (const sd of [-1, 1]) eBox(p, 'flat', b - 0.2, b - 0.12, sd > 0 ? 0.05 : -0.13, sd > 0 ? 0.13 : -0.05, y + 1.0, y + 1.08, [1.3, 1.05, 0.45], 0.03);
  };

  // ---------------------------------------------------------------- foundations + floors
  const slab = (p: Piece) => {
    const x0 = cellX(p.i), z0 = cellZ(p.j), x1 = x0 + C, z1 = z0 + C, metal = p.m === 'metal';
    if (p.m === 'brick') { // poured concrete slab with a brick border
      const top = p.k === 'found' ? BUILD.found : levelY(p.l), bot = p.k === 'found' ? -0.05 : top - BUILD.slab;
      bbox('concrete', x0 + 0.02, bot, z0 + 0.02, x1 - 0.02, top - 0.03, z1 - 0.02, tint(CONC, p), 0.04, false);
      bbox('concrete', x0 + 0.3, top - 0.03, z0 + 0.3, x1 - 0.3, top, z1 - 0.3, tint([CONC[0] * 1.06, CONC[1] * 1.06, CONC[2] * 1.04], p), 0.01, false);
      for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.3], [x0, z1 - 0.3, x1, z1], [x0, z0 + 0.3, x0 + 0.3, z1 - 0.3], [x1 - 0.3, z0 + 0.3, x1, z1 - 0.3]])
        bbox('brick', a, top - 0.12, b, c, top + 0.012, d, tint(BRICK, p), 0.015, false);
      return;
    }
    if (p.k === 'found') {
      const top = BUILD.found;
      if (metal) {
        bbox('concrete', x0 + 0.02, -0.05, z0 + 0.02, x1 - 0.02, top - 0.06, z1 - 0.02, tint([1.05, 1.02, 0.98], p), 0.05, false);
        bbox('scrap', x0 + 0.12, top - 0.06, z0 + 0.12, x1 - 0.12, top, z1 - 0.12, tint(paint(p), p), 0.01, false);
        for (const [a, b, c, d] of [[x0, z0, x1, z0 + 0.12], [x0, z1 - 0.12, x1, z1], [x0, z0 + 0.12, x0 + 0.12, z1 - 0.12], [x1 - 0.12, z0 + 0.12, x1, z1 - 0.12]])
          bbox('flat', a, top - 0.08, b, c, top + 0.005, d, tint(STEEL, p), 0.02, false);
      } else {
        // timber deck: a frame of thick beams round the edge, boards across the top
        bbox('wood', x0, -0.05, z0, x1, top - 0.08, z0 + 0.3, tint(WOOD_D, p), 0.04, false);
        bbox('wood', x0, -0.05, z1 - 0.3, x1, top - 0.08, z1, tint(WOOD_D, p), 0.04, false);
        bbox('wood', x0, -0.05, z0 + 0.3, x0 + 0.3, top - 0.08, z1 - 0.3, tint(WOOD_D, p), 0.04, false);
        bbox('wood', x1 - 0.3, -0.05, z0 + 0.3, x1, top - 0.08, z1 - 0.3, tint(WOOD_D, p), 0.04, false);
        bbox('wood', x0 + 0.3, -0.05, z0 + 0.3, x1 - 0.3, top - 0.1, z1 - 0.3, tint([0.5, 0.36, 0.24], p), 0.02, false);
        const n = 8;
        for (let k = 0; k < n; k++) { const a = x0 + (C * k) / n + 0.01, b = x0 + (C * (k + 1)) / n - 0.01, t = tone(p, k);
          bbox('planks', a, top - 0.08, z0 + 0.02, b, top, z1 - 0.02, tint([WOOD[0] * t, WOOD[1] * t, WOOD[2] * t], p), 0.015, false); }
      }
      return;
    }
    // floor / ceiling: boards (wood) or a sheet (metal) on two edge joists
    const y = levelY(p.l), b0 = y - BUILD.slab;
    if (metal) {
      bbox('scrap', x0 + 0.01, b0, z0 + 0.01, x1 - 0.01, y, z1 - 0.01, tint(paint(p), p, 0.95), 0.01, false);
      for (const [a, b, c, d] of [[x0 + 0.02, z0 + 0.02, x1 - 0.02, z0 + 0.13], [x0 + 0.02, z1 - 0.13, x1 - 0.02, z1 - 0.02], [x0 + 0.02, z0 + 0.13, x0 + 0.13, z1 - 0.13], [x1 - 0.13, z0 + 0.13, x1 - 0.02, z1 - 0.13]])
        bbox('flat', a, y - 0.03, b, c, y + 0.012, d, tint(STEEL, p), 0.01, false);
    } else {
      const n = 8;
      for (let k = 0; k < n; k++) { const a = z0 + (C * k) / n + 0.008, c = z0 + (C * (k + 1)) / n - 0.008, t = tone(p, k + 9);
        bbox('planks', x0 + 0.01, b0 + 0.06, a, x1 - 0.01, y, c, tint([WOOD[0] * t, WOOD[1] * t * 0.97, WOOD[2] * t * 0.94], p), 0.012, false); }
      for (const xx of [x0 + 0.3, x1 - 0.5]) bbox('wood', xx, b0, z0 + 0.04, xx + 0.2, b0 + 0.06, z1 - 0.04, tint(WOOD_D, p), 0.01, false);
    }
  };

  // ---------------------------------------------------------------- ramps
  const rampPiece = (p: Piece) => {
    const y = levelY(p.l), [dx, dz] = RAMP_DIR[p.r ?? 0], x0 = cellX(p.i), z0 = cellZ(p.j), metal = p.m !== 'wood', brick = p.m === 'brick';
    // local frame: u = rise direction (0 low → C high), v = across (0..C)
    const P = (u: number, v: number, h: number): V => {
      if (dx > 0) return [x0 + u, y + h, z0 + v];
      if (dx < 0) return [x0 + C - u, y + h, z0 + C - v];
      if (dz > 0) return [x0 + C - v, y + h, z0 + u];
      return [x0 + v, y + h, z0 + C - u];
    };
    const rise = BUILD.storey, th = 0.12, side: V = dx !== 0 ? [0, 0, 1] : [1, 0, 0];
    const surf = (v0: number, v1: number, col: V) => {
      const a = P(0, v0, th), b = P(C, v0, rise + th), c = P(C, v1, rise + th), d = P(0, v1, th);
      const g: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      poly(brick ? 'concrete' : metal ? 'scrap' : 'planks', [a, b, c, d], col, null, [0, 1, 0], metal ? undefined : { g });
    };
    if (!metal) { for (let k = 0; k < 6; k++) { const t = tone(p, k + 20); surf((C * k) / 6 + 0.01, (C * (k + 1)) / 6 - 0.01, tint([WOOD[0] * t, WOOD[1] * t, WOOD[2] * t], p)); } }
    else surf(0.02, C - 0.02, tint(brick ? CONC : paint(p), p));
    // stringers along both sides + cleats across (to climb on) + two legs under the high end
    for (const v of [0.06, C - 0.06]) beam(metal ? 'flat' : 'wood', P(0, v, 0.0), P(C, v, rise), 0.14, 0.2, tint(metal ? STEEL : WOOD_D, p), side);
    for (let k = 1; k < 8; k++) { const u = (C * k) / 8; beam(metal ? 'flat' : 'wood', P(u, 0.18, (rise * u) / C + th + 0.03), P(u, C - 0.18, (rise * u) / C + th + 0.03), 0.06, 0.05, tint(metal ? STEEL_D : WOOD_D, p), [0, 1, 0]); }
    for (const v of [0.33, C - 0.33]) beam(metal ? 'flat' : 'wood', P(C - 0.45, v, 0), P(C - 0.45, v, rise * (C - 0.45) / C + 0.09), 0.16, 0.16, tint(metal ? STEEL_D : WOOD_D, p), side);
  };

  // ---------------------------------------------------------------- corner posts where walls meet
  const posts = new Map<string, { x: number; z: number; l: number; metal: boolean; brick?: boolean; hp: number }>();
  for (const p of list) if (isEdge(p.k) && p.k !== 'door') {
    const L = edgeLine(p.d!, p.i, p.j);
    for (const s of [0, C]) {
      const x = L.x + L.ux * s, z = L.z + L.uz * s, key = `${x.toFixed(2)}:${z.toFixed(2)}:${p.l}`, old = posts.get(key);
      if (!old || (old.metal && p.m === 'wood')) posts.set(key, { x, z, l: p.l, metal: p.m === 'metal', brick: p.m === 'brick' && (!old || old.brick), hp: Math.min(old?.hp ?? 1, p.hp / p.max) });
    }
  }
  for (const pt of posts.values()) {
    const y = levelY(pt.l), r = 0.19, f = 0.7 + 0.3 * pt.hp;
    const c: V = pt.brick ? [CONC[0] * f, CONC[1] * f, CONC[2] * f] : pt.metal ? [STEEL[0] * f, STEEL[1] * f, STEEL[2] * f] : [WOOD_D[0] * f, WOOD_D[1] * f, WOOD_D[2] * f];
    bbox(pt.brick ? 'concrete' : pt.metal ? 'flat' : 'wood', pt.x - r, y, pt.z - r, pt.x + r, y + H + 0.04, pt.z + r, c, 0.04, false);
    bbox(pt.brick ? 'concrete' : pt.metal ? 'flat' : 'wood', pt.x - r - 0.04, y + H + 0.04, pt.z - r - 0.04, pt.x + r + 0.04, y + H + 0.11, pt.z + r + 0.04, pt.metal ? [1.25, 1.0, 0.4] : [c[0] * 1.15, c[1] * 1.15, c[2] * 1.15], 0.03, false);
  }

  // ---------------------------------------------------------------- furniture (v1.210.0)
  const furn = (p: Piece) => {
    const fb = furnBox(p), r = (p.r ?? 0) & 3, y = fb.y0;
    const W = (fb.hw * 2), D = (fb.hd * 2); void W; void D;
    // local box (x along the piece's width, z = its front at -z) → world, turned by r·90°
    const L = (m: any, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: V, bev = 0.015) => {
      const rot = (x: number, z: number): [number, number] => (r === 0 ? [x, z] : r === 1 ? [-z, x] : r === 2 ? [-x, -z] : [z, -x]);
      const [ax, az] = rot(x0, z0), [bx2, bz2] = rot(x1, z1);
      bbox(m, fb.cx + Math.min(ax, bx2), y + y0, fb.cz + Math.min(az, bz2), fb.cx + Math.max(ax, bx2), y + y1, fb.cz + Math.max(az, bz2), tint(col, p), bev, false);
    };
    const spec = FURN[p.k as keyof typeof FURN], hw = spec.w / 2, hd = spec.d / 2, h = fb.h;
    const TEAL: V = [0.45, 0.95, 1.0], OLIVE: V = [0.62, 0.76, 0.46], OLIVE_D: V = [0.45, 0.56, 0.34], CREAM: V = [1.15, 1.08, 0.92], BRASS: V = [1.3, 1.05, 0.45], BLUE: V = [0.55, 0.8, 1.2], BLUE_D: V = [0.4, 0.58, 0.9];
    if (p.k === 'bench') {
      L('planks', -hw, h - 0.08, -hd, hw, h, hd, WOOD);                                   // top
      for (const [x, z] of [[-hw + 0.06, -hd + 0.06], [hw - 0.16, -hd + 0.06], [-hw + 0.06, hd - 0.16], [hw - 0.16, hd - 0.16]]) L('wood', x, 0, z, x + 0.1, h - 0.08, z + 0.1, WOOD_D);
      L('planks', -hw + 0.1, 0.18, -hd + 0.1, hw - 0.1, 0.24, hd - 0.1, WOOD, 0.01);          // lower shelf
      L('flat', -hw + 0.04, h, hd - 0.06, hw - 0.04, h + 0.55, hd - 0.02, TEAL, 0.01);       // pegboard at the back
      L('wood', -hw + 0.02, h + 0.55, hd - 0.07, hw - 0.02, h + 0.61, hd - 0.01, WOOD_D);
      L('flat', hw - 0.32, h, -hd + 0.02, hw - 0.1, h + 0.14, -hd + 0.2, STEEL, 0.01);      // vice
      L('flat', hw - 0.38, h + 0.04, -hd - 0.04, hw - 0.04, h + 0.1, -hd + 0.02, STEEL_D, 0.008);
      L('flat', -hw + 0.25, h, -0.05, -hw + 0.85, h + 0.012, 0.1, STEEL, 0.004);            // saw blade
      L('wood', -hw + 0.85, h, -0.05, -hw + 1.0, h + 0.05, 0.1, [1.2, 0.62, 0.3], 0.01);     // saw grip (orange)
      L('flat', -0.15, h, -hd + 0.12, 0.25, h + 0.04, -hd + 0.18, [1.2, 0.62, 0.3], 0.01);  // hammer handle
      L('flat', 0.22, h, -hd + 0.06, 0.32, h + 0.08, -hd + 0.24, STEEL, 0.01);              // hammer head
      for (const x of [-0.5, -0.2, 0.15, 0.45]) L('flat', x, h + 0.25, hd - 0.12, x + 0.05, h + 0.38, hd - 0.06, STEEL_D, 0.006); // tools on the pegboard
      L('planks', -0.45, h - 0.3, -hd - 0.01, 0.45, h - 0.1, -hd + 0.05, WOOD, 0.01);        // drawer
      L('flat', -0.08, h - 0.22, -hd - 0.04, 0.08, h - 0.18, -hd - 0.01, BRASS, 0.008);
    } else if (p.k === 'matbox') {
      L('planks', -hw + 0.04, 0, -hd + 0.04, hw - 0.04, h - 0.04, hd - 0.04, WOOD, 0.01);   // body
      for (const [a, b] of [[-hw + 0.01, -hd + 0.01], [hw - 0.09, -hd + 0.01], [-hw + 0.01, hd - 0.09], [hw - 0.09, hd - 0.09]]) L('wood', a, 0.012, b, a + 0.08, h - 0.07, b + 0.08, WOOD_D, 0.01); // corner posts
      L('wood', -hw, h - 0.07, -hd, hw, h, hd, WOOD_D, 0.015);                              // lid rim
      L('planks', -hw + 0.1, h - 0.03, -hd + 0.1, hw - 0.1, h + 0.02, hd - 0.1, WOOD, 0.008);    // lid
      L('flat', -0.28, h * 0.32, -hd - 0.012, 0.28, h * 0.62, -hd + 0.04, [0.55, 1.15, 0.55], 0.006); // green tag
    } else if (p.k === 'weapbox') {
      L('flat', -hw, 0, -hd, hw, h - 0.06, hd, OLIVE, 0.03);
      L('flat', -hw - 0.02, h - 0.1, -hd - 0.02, hw + 0.02, h, hd + 0.02, OLIVE_D, 0.02);      // lid
      for (const x of [-hw + 0.3, hw - 0.36]) L('flat', x, 0.02, -hd - 0.025, x + 0.06, h - 0.02, hd + 0.025, CREAM, 0.006); // straps
      for (const x of [-0.35, 0.3]) L('flat', x, h - 0.2, -hd - 0.05, x + 0.07, h - 0.04, -hd + 0.01, STEEL, 0.008);        // latches
      for (const s of [-1, 1]) L('wood', s > 0 ? hw : -hw - 0.05, h * 0.45, -0.12, s > 0 ? hw + 0.05 : -hw, h * 0.6, 0.12, WOOD_D, 0.01); // handles
    } else if (p.k === 'armcab') {
      L('flat', -hw, 0.08, -hd, hw, h - 0.08, hd, BLUE, 0.02);                              // body
      L('flat', -hw - 0.04, h - 0.08, -hd - 0.04, hw + 0.04, h, hd + 0.02, BLUE_D, 0.02);     // top cornice
      for (const x of [-hw + 0.05, hw - 0.12]) for (const z of [-hd + 0.05, hd - 0.12]) L('wood', x, 0, z, x + 0.07, 0.08, z + 0.07, WOOD_D, 0.008); // feet
      L('flat', -hw + 0.06, 0.16, -hd - 0.02, -0.015, h - 0.16, -hd + 0.01, [0.62, 0.88, 1.25], 0.01); // left door
      L('flat', 0.015, 0.16, -hd - 0.02, hw - 0.06, h - 0.16, -hd + 0.01, [0.62, 0.88, 1.25], 0.01);   // right door
      for (const x of [-0.07, 0.04]) L('flat', x, h * 0.48, -hd - 0.05, x + 0.03, h * 0.55, -hd - 0.02, BRASS, 0.006); // knobs
      for (let k = 0; k < 3; k++) L('flat', -hw + 0.12, h - 0.42 + k * 0.06, -hd - 0.035, -0.08, h - 0.39 + k * 0.06, -hd - 0.02, BLUE_D, 0.004); // vent slats
    } else if (p.k === 'bed') { // sleeping mat: foam pad on a low pallet, pillow, folded blanket
      L('planks', -hw, 0, -hd, hw, 0.06, hd, WOOD, 0.01);
      L('flat', -hw + 0.04, 0.06, -hd + 0.04, hw - 0.04, 0.11, hd - 0.04, [0.6, 1.05, 0.75], 0.02);
      L('flat', hw - 0.42, 0.11, -hd + 0.12, hw - 0.08, 0.19, hd - 0.12, CREAM, 0.035);
      L('flat', -hw + 0.12, 0.11, -hd + 0.06, 0.28, 0.16, hd - 0.06, [0.62, 0.6, 1.2], 0.02);
      L('flat', 0.18, 0.16, -hd + 0.07, 0.28, 0.165, hd - 0.07, [0.85, 0.82, 1.3], 0.004);
    } else if (p.k === 'spikes') { // v1.219.0 spike trap: low plank frame full of sharpened stakes
      L('wood', -hw, 0, -hd, hw, 0.1, -hd + 0.1, WOOD_D); L('wood', -hw, 0, hd - 0.1, hw, 0.1, hd, WOOD_D);
      L('wood', -hw, 0, -hd + 0.1, -hw + 0.1, 0.1, hd - 0.1, WOOD_D); L('wood', hw - 0.1, 0, -hd + 0.1, hw, 0.1, hd - 0.1, WOOD_D);
      L('planks', -hw + 0.1, 0, -hd + 0.1, hw - 0.1, 0.05, hd - 0.1, WOOD, 0.01);
      const n = 5, stepX = (2 * hw - 0.3) / (n - 1), stepZ = (2 * hd - 0.3) / (n - 1);
      for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
        const x = -hw + 0.15 + a * stepX + ((b & 1) ? stepX * 0.25 : 0), z = -hd + 0.15 + b * stepZ, top = h - 0.1 + ((a * 7 + b * 3) % 5) * 0.025;
        L('wood', x - 0.035, 0.05, z - 0.035, x + 0.035, top, z + 0.035, WOOD, 0.012);           // stake
        L('flat', x - 0.018, top, z - 0.018, x + 0.018, top + 0.08, z + 0.018, CREAM, 0.006);     // pale sharpened tip
      }
    } else if (p.k === 'barricade') { // v1.219.0 barricade: two trestles, heavy boards, cross braces
      for (const x of [-hw + 0.05, hw - 0.17]) { L('wood', x, 0, -hd + 0.05, x + 0.12, h, -hd + 0.17, WOOD_D); L('wood', x, 0, hd - 0.17, x + 0.12, h - 0.2, hd - 0.05, WOOD_D); L('wood', x - 0.01, 0.25, -hd + 0.06, x + 0.13, 0.33, hd - 0.06, WOOD_D, 0.01); }
      for (let k = 0; k < 4; k++) L('planks', -hw, 0.18 + k * 0.29, -hd + 0.17, hw, 0.42 + k * 0.29, -hd + 0.25 - (k & 1) * 0.02, WOOD, 0.012);
      for (const [y0, y1] of [[0.2, 0.55], [0.6, 0.95]]) L('wood', -0.55, y0, -hd + 0.09, 0.55, y1 * 0.5 + y0 * 0.5, -hd + 0.15, WOOD_D, 0.01);
      L('flat', -0.05, h * 0.5, -hd + 0.07, 0.05, h * 0.5 + 0.1, -hd + 0.09, STEEL, 0.005);
    } else if (p.k === 'sentry') { // v1.219.0 sentry: post on a crossed base, turret box, crossbow arms + arrow drum
      L('wood', -hw, 0, -0.08, hw, 0.12, 0.08, WOOD_D); L('wood', -0.08, 0.01, -hd, 0.08, 0.135, hd, WOOD_D);
      L('wood', -0.09, 0.13, -0.09, 0.09, h - 0.45, 0.09, WOOD_D, 0.02);
      L('flat', -0.2, h - 0.47, -0.2, 0.2, h - 0.42, 0.2, STEEL_D, 0.01);                       // turntable
      L('flat', -0.18, h - 0.42, -0.26, 0.18, h - 0.14, 0.22, OLIVE, 0.03);                    // turret body
      L('flat', -0.03, h - 0.3, -hd - 0.1, 0.03, h - 0.25, -0.26, STEEL, 0.006);                // rail
      L('wood', -hw + 0.02, h - 0.315, -0.36, hw - 0.02, h - 0.265, -0.32, WOOD, 0.01);            // prod
      L('flat', -0.12, h - 0.14, -0.12, 0.12, h, 0.14, TEAL, 0.02);                            // drum
      L('flat', -0.06, h - 0.2, 0.22, 0.06, h - 0.1, 0.34, STEEL_D, 0.01);                     // crank box
      L('flat', -0.04, h - 0.42, -0.3, 0.04, h - 0.34, -0.26, BRASS, 0.006);                   // sight
    } else { // ammobox
      L('flat', -hw, 0, -hd, hw, h - 0.05, hd, OLIVE, 0.025);
      L('flat', -hw - 0.015, h - 0.08, -hd - 0.015, hw + 0.015, h, hd + 0.015, OLIVE_D, 0.015); // lid
      L('flat', -hw - 0.012, h * 0.3, -hd - 0.012, hw + 0.012, h * 0.45, hd + 0.012, CREAM, 0.006); // band
      L('flat', -0.16, h - 0.03, -0.03, -0.12, h + 0.08, 0.03, STEEL_D, 0.006); L('flat', 0.12, h - 0.03, -0.03, 0.16, h + 0.08, 0.03, STEEL_D, 0.006);
      L('flat', -0.16, h + 0.08, -0.03, 0.16, h + 0.11, 0.03, STEEL, 0.006);                 // handle
      L('flat', hw - 0.12, h - 0.14, -hd - 0.04, hw - 0.04, h - 0.04, -hd + 0.01, STEEL, 0.006); // clasp
    }
  };

  for (const p of list) {
    if (isFurn(p.k)) { furn(p); continue; }
    if (p.k === 'found' || p.k === 'floor') slab(p);
    else if (p.k === 'ramp') rampPiece(p);
    else if (p.k === 'door') doorPiece(p);
    else wallPiece(p);
  }
  return { bufs: K.bufs, faces: K.faces as Face[] };
}

export class BuildView {
  meshes: any[] = [];
  private rev = -1;
  private t = 0;
  private ghost: any = null;
  private ghostKey = '';
  private gMat: any; private rMat: any;
  constructor(private scene: any, private q: Quality) {
    const BB = BABYLON;
    const mk = (n: string, c: [number, number, number]) => { const m = new BB.StandardMaterial(n, scene); m.disableLighting = true; m.emissiveColor = new BB.Color3(...c); m.alpha = 0.3; m.backFaceCulling = false; return m; };
    this.gMat = mk('build_ghost_ok', [0.35, 1, 0.45]); this.rMat = mk('build_ghost_bad', [1, 0.3, 0.25]);
  }
  /** Rebuild the meshes when the pieces changed (at most ~7 times a second). */
  update(pieces: Map<number, Piece>, rev: number, dt: number) {
    this.t -= dt;
    if (rev === this.rev || this.t > 0) return;
    this.rev = rev; this.t = 0.14;
    for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); }
    this.meshes = [];
    if (!pieces.size) return;
    const g = buildPiecesGeo(pieces.values(), this.q);
    for (const mesh of toonMeshes(this.scene, g.bufs, this.q, undefined, 'bld_')) this.meshes.push(mesh);
  }
  /** The hammer's ghost: the boxes of the piece you'd place (green / red), or the piece you'd take down (red). */
  setGhost(t: BuildTarget | null, pieces?: Map<number, Piece>) {
    const BB = BABYLON;
    let p: Piece | null = null, ok = false;
    if (t?.piece) { p = t.piece; ok = t.ok; }
    else if (t?.repair !== undefined && pieces) { p = pieces.get(t.repair) ?? null; ok = t.ok; }
    else if (t?.target !== undefined && pieces) { p = pieces.get(t.target) ?? null; ok = false; }
    const key = p ? `${p.k}:${p.i}:${p.j}:${p.l}:${p.d ?? ''}:${p.r ?? ''}:${p.q ?? ''}:${p.s ?? ''}:${ok}:${t?.target ?? ''}:${t?.repair ?? ''}` : '';
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost?.dispose(); this.ghost = null;
    if (!p) return;
    const boxes = pieceBoxes(p.k === 'door' ? { ...p, open: false } : p);
    const ms = boxes.map((b, i) => { const m = BB.MeshBuilder.CreateBox('bg' + i, { width: b.max.x - b.min.x + 0.04, height: b.max.y - b.min.y + 0.04, depth: b.max.z - b.min.z + 0.04 }, this.scene); m.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2); return m; });
    this.ghost = ms.length > 1 ? BB.Mesh.MergeMeshes(ms, true) : ms[0];
    if (!this.ghost) return;
    this.ghost.material = ok ? this.gMat : this.rMat; this.ghost.isPickable = false;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; this.ghost?.dispose(); this.gMat.dispose(); this.rMat.dispose(); }
}
