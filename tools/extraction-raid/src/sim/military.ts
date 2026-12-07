// MILITARY OUTPOST (Dec 2026, Dainis's reference picture "Military Corner – Updated Design"): a fortified compound in the
// north-west corner, where extraction A's walls used to be. Extraction A now sits INSIDE it on a helipad, so south-side
// players still have a standard exit on the north side — but it is a higher-risk place to reach.
//  • Solid 3.6 m security fence (blocks walking, jumping, arrows and sight).
//  • One controlled main gate (south, from the west road): gate pillars, concrete barriers outside, sandbag walls
//    inside; plus one narrow sandbagged gap at the back (north).
//  • An accessible concrete command building (desks, cabinets, radio equipment, map table, supply boxes) = best loot.
//  • Two guard towers in opposite corners with real STAIRS, a walkable platform, railings and a roof; one armed sentry
//    on each platform (EnemySystem: `post` enemies hold their spot and shoot).
//  • A military transport truck, a camouflage-net canopy over supply crates, sandbag fighting positions, concrete
//    barriers, ammo boxes and barrels as cover.
// Pure data (no Babylon): collision, loot spots, enemy anchors + `vis` (every collision box with its look) that
// render/military draws.
import { v3, type V3 } from './math';
import type { Box } from './mapData';
import { type R2, toWorld } from './district';
import { type GWall, wallBoxes } from './garage';

export type MLook = 'fence' | 'concrete' | 'metal' | 'wood' | 'sand' | 'olive' | 'truck' | 'canvas' | 'step' | 'barrier' | 'dark';
export interface MStack { x0: number; z0: number; x1: number; z1: number; h: number; kind: 'ammo' | 'crate' }
/** Guard tower: square platform (centre, half size, deck height), roof height; stairs climb from (dx, dz) side. */
export interface MTower { x: number; z: number; half: number; deck: number; roof: number; stair: { dx: number; dz: number; n: number; tread: number; w: number } }
export interface MJersey { x: number; z: number; yaw: number }
export interface Military {
  yard: R2;
  post: { x0: number; z0: number; x1: number; z1: number; h: number; t: number; door: [number, number] };
  towers: MTower[];
  gate: { x0: number; x1: number; z: number; pillar: number; h: number };
  backGap: [number, number];
  fenceH: number;
  fence: R2[];
  jerseys: MJersey[];
  pad: R2;
  net: { x0: number; z0: number; x1: number; z1: number; y: number };
  truck: { x: number; z: number; yaw: number };
  stacks: MStack[];
  extract: { min: V3; max: V3 };
  area: { min: V3; max: V3 };
  scav: V3[];
  guards: V3[];
  /** Sentries standing on the tower platforms (y = deck height). */
  sentries: V3[];
  loot: { pos: V3; tier: 'mid' | 'high' }[];
  cases: { x: number; z: number; tier: 'mid' | 'high' }[];
  boxes: Box[];
  /** Every collision box with how it should look (the first, plain visual pass draws exactly these). */
  vis: { b: Box; look: MLook }[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Box['kind'] = 'prop'): Box =>
  ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind });
/** AABB round a rotated rectangle (centre, half sizes, yaw), shrunk a little so it hugs the shape. */
export function obb(x: number, z: number, hw: number, hl: number, yaw: number, y0: number, y1: number, shrink = 0.04): Box {
  const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => toWorld(x, z, yaw, a, b));
  const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
  return B(Math.min(...xs) + shrink, y0, Math.min(...zs) + shrink, Math.max(...xs) - shrink, y1, Math.max(...zs) - shrink);
}
/** Military truck (local +z = bonnet). */
export const TRUCK = { hw: 1.2, cargo: { z0: -3.8, z1: 1.0, top: 3.25 }, cab: { z0: 1.05, z1: 2.55, top: 2.75 }, bonnet: { z0: 2.55, z1: 3.8, top: 1.85 } };
/** Step boxes of a tower stair (solid from the ground up, like the warehouse stairs). The top step is at deck height. */
export function stairSteps(t: MTower) {
  const s = t.stair, rise = t.deck / s.n, out: { x0: number; z0: number; x1: number; z1: number; top: number }[] = [];
  for (let i = 0; i < s.n; i++) {
    const top = t.deck - rise * i, d0 = t.half + i * s.tread, d1 = d0 + s.tread;
    if (s.dx !== 0) { const xa = t.x + s.dx * d0, xb = t.x + s.dx * d1; out.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: t.z - s.w / 2, z1: t.z + s.w / 2, top }); }
    else { const za = t.z + s.dz * d0, zb = t.z + s.dz * d1; out.push({ z0: Math.min(za, zb), z1: Math.max(za, zb), x0: t.x - s.w / 2, x1: t.x + s.w / 2, top }); }
  }
  return out;
}

/** @param hw half width of the map (west edge = -hw) */
export function buildMilitary(hw: number): Military {
  const X0 = -hw + 0.6, X1 = -42, Z0 = 14, Z1 = 72; // compound
  const yard: R2 = [X0, Z0, X1, Z1];
  const fenceH = 3.6;
  const gate = { x0: -62.4, x1: -55.6, z: Z0, pillar: 0.8, h: 3.9 };
  const backGap: [number, number] = [-58.4, -55.8];
  const post = { x0: -57, z0: 44, x1: -45, z1: 53, h: 3.4, t: 0.3, door: [-52.3, -50.1] as [number, number] };
  const P = post;
  const walls: GWall[] = [
    { axis: 'x', at: P.z0, a: P.x0, b: P.x1, h: P.h, t: P.t, gaps: [[P.door[0], P.door[1], 2.3]] }, // front door
    { axis: 'x', at: P.z1, a: P.x0, b: P.x1, h: P.h, t: P.t, gaps: [] },
    { axis: 'z', at: P.x0, a: P.z0, b: P.z1, h: P.h, t: P.t, gaps: [] },
    { axis: 'z', at: P.x1, a: P.z0, b: P.z1, h: P.h, t: P.t, gaps: [] },
  ];
  const towers: MTower[] = [
    { x: -45.6, z: 17.6, half: 1.6, deck: 4.4, roof: 7.0, stair: { dx: 0, dz: 1, n: 15, tread: 0.32, w: 1.05 } }, // south-east, over the gate
    { x: -76.8, z: 17.6, half: 1.6, deck: 4.4, roof: 7.0, stair: { dx: 1, dz: 0, n: 15, tread: 0.32, w: 1.05 } }, // south-west (a north tower would see into spawn N1)
  ];
  const fence: R2[] = [
    [X0, Z0, gate.x0 - gate.pillar / 2, Z0], [gate.x1 + gate.pillar / 2, Z0, X1, Z0],
    [X1, Z0, X1, Z1],
    [X0, Z1, backGap[0], Z1], [backGap[1], Z1, X1, Z1],
    [X0, Z0, X0, Z1],
  ];
  const sandbags: R2[] = [
    [-65.4, 16.6, -62.8, 17.3], [-55.2, 16.6, -52.6, 17.3], // either side behind the gate
    [-58.6, 41.2, -56.4, 41.9], // in front of the command building, west
  ];
  const rings = [{ x: -66.5, z: 34.5, r: 1.6, h: 1.0, gap: Math.PI * 0.8, gw: 0.5 }, { x: -50.5, z: 61.8, r: 1.6, h: 1.0, gap: -Math.PI / 2, gw: 0.5 }];
  const jerseys: MJersey[] = [
    { x: -64.6, z: 11.2, yaw: 0.12 }, { x: -53.4, z: 11.2, yaw: -0.12 }, { x: -59.0, z: 9.1, yaw: 0 }, // gate chicane outside (road edge 6.8)
    { x: -63.6, z: 15.6, yaw: 0 }, { x: -54.4, z: 15.6, yaw: 0 }, // just inside the pillars
    { x: -69.0, z: 40.5, yaw: 0.5 }, { x: -60.5, z: 38.6, yaw: -0.2 }, { x: -47.6, z: 39.5, yaw: Math.PI / 2 }, // cover in the yard
    { x: -58.6, z: 74.6, yaw: 0 }, // outside the back gap
  ];
  const pad: R2 = [-72, 52, -59, 65];
  const net = { x0: -67, z0: 22.2, x1: -59.6, z1: 28.4, y: 2.75 };
  const truck = { x: -51.2, z: 30.4, yaw: 0.14 };
  const barrels: [number, number][] = [[-45.6, 55.6], [-45.0, 56.1], [-79.4, 54.0], [-78.8, 54.5], [-79.5, 54.9], [-60.4, 27.6], [-61.0, 27.8], [-43.0, 66.6], [-42.9, 67.3], [-54.6, 25.4], [-54.0, 25.8], [-79.3, 16.0]];
  const stacks: MStack[] = [
    { x0: -66.4, z0: 22.8, x1: -65.0, z1: 23.8, h: 1.2, kind: 'ammo' }, { x0: -64.4, z0: 22.8, x1: -63.0, z1: 23.8, h: 0.6, kind: 'ammo' }, // under the net
    { x0: -66.4, z0: 25.9, x1: -65.0, z1: 26.9, h: 0.6, kind: 'ammo' }, { x0: -62.6, z0: 25.6, x1: -61.4, z1: 26.8, h: 1.2, kind: 'crate' },
    { x0: -64.0, z0: 27.3, x1: -62.8, z1: 28.0, h: 0.6, kind: 'ammo' },
    { x0: -74.6, z0: 46.0, x1: -73.2, z1: 47.0, h: 1.2, kind: 'ammo' }, { x0: -72.9, z0: 46.0, x1: -71.7, z1: 47.2, h: 0.6, kind: 'crate' },
    { x0: -44.6, z0: 47.0, x1: -43.2, z1: 48.0, h: 0.6, kind: 'ammo' },
    { x0: -61.6, z0: 66.6, x1: -60.4, z1: 67.8, h: 1.2, kind: 'crate' },
    { x0: -73.6, z0: 24.0, x1: -72.2, z1: 25.0, h: 1.2, kind: 'ammo' }, { x0: -73.6, z0: 25.3, x1: -72.4, z1: 26.5, h: 0.6, kind: 'crate' },
    { x0: -48.6, z0: 21.6, x1: -47.2, z1: 22.6, h: 0.6, kind: 'ammo' },
    { x0: -46.0, z0: 44.6, x1: -45.4, z1: 45.6, h: 0.6, kind: 'ammo' }, { x0: -46.0, z0: 45.8, x1: -45.4, z1: 46.8, h: 1.0, kind: 'ammo' }, // supply boxes inside
  ];
  const extract = { min: v3(-71, 0, 53), max: v3(-60, 3, 64) }; // extraction A on the helipad

  // ---- collision (+ look of each box)
  const boxes: Box[] = [], vis: Military['vis'] = [];
  const add = (b: Box, look: MLook) => { boxes.push(b); vis.push({ b, look }); };
  for (const w of walls) for (const b of wallBoxes(w)) add(b, 'concrete');
  add(B(P.x0 - 0.2, P.h, P.z0 - 0.2, P.x1 + 0.2, P.h + 0.35, P.z1 + 0.2), 'concrete'); // roof slab
  // interior: desks, cabinets, radio rack, map table; generator outside
  for (const r of [[-56.4, 51.3, -54.0, 52.4, 0.76], [-53.4, 51.3, -51.0, 52.4, 0.76]]) add(B(r[0], 0, r[1], r[2], r[4], r[3]), 'wood');
  for (const r of [[-56.6, 44.6, -56.0, 46.2], [-56.6, 46.5, -56.0, 48.1], [-45.95, 49.6, -45.35, 51.2]]) add(B(r[0], 0, r[1], r[2], 1.9, r[3]), 'olive');
  add(B(-49.6, 0, 51.95, -46.4, 1.5, 52.6), 'dark'); // radio equipment
  add(B(-52.6, 0, 47.4, -50.2, 0.92, 49.2), 'wood'); // map table
  add(B(-44.6, 0, 54.0, -43.2, 1.1, 55.0), 'olive'); // generator
  for (const t of towers) {
    const h = t.half, s = t.stair;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = t.x + sx * (h - 0.1), z = t.z + sz * (h - 0.1); add(B(x - 0.11, 0, z - 0.11, x + 0.11, t.roof, z + 0.11), 'metal'); }
    add(B(t.x - h, t.deck - 0.15, t.z - h, t.x + h, t.deck, t.z + h), 'wood'); // platform
    const rail = (x0: number, z0: number, x1: number, z1: number) => add(B(x0, t.deck, z0, x1, t.deck + 0.9, z1), 'metal'); // low enough for the sentry to see over
    const gA = -s.w / 2 - 0.02, gB = s.w / 2 + 0.02, r = 0.06;
    for (const side of ['n', 's', 'e', 'w'] as const) {
      const open = (side === 'n' && s.dz > 0) || (side === 's' && s.dz < 0) || (side === 'e' && s.dx > 0) || (side === 'w' && s.dx < 0);
      if (side === 'n' || side === 's') { const z = t.z + (side === 'n' ? h : -h); if (open) { rail(t.x - h, z - r, t.x + gA, z + r); rail(t.x + gB, z - r, t.x + h, z + r); } else rail(t.x - h, z - r, t.x + h, z + r); }
      else { const x = t.x + (side === 'e' ? h : -h); if (open) { rail(x - r, t.z - h, x + r, t.z + gA); rail(x - r, t.z + gB, x + r, t.z + h); } else rail(x - r, t.z - h, x + r, t.z + h); }
    }
    add(B(t.x - h - 0.35, t.roof, t.z - h - 0.35, t.x + h + 0.35, t.roof + 0.25, t.z + h + 0.35), 'fence'); // roof
    const st = stairSteps(t);
    for (const p of st) add(B(p.x0, 0, p.z0, p.x1, p.top, p.z1, 'scaffold'), 'step');
    // stair hand-rails (nobody steps off the side half-way up)
    const lo = st[st.length - 1], hi = st[0];
    if (s.dx !== 0) for (const sz of [-1, 1]) { const z = t.z + sz * (s.w / 2 + 0.05); add(B(Math.min(hi.x0, lo.x0), 0.5, z - 0.04, Math.max(hi.x1, lo.x1), t.deck + 1.0, z + 0.04), 'metal'); }
    else for (const sx of [-1, 1]) { const x = t.x + sx * (s.w / 2 + 0.05); add(B(x - 0.04, 0.5, Math.min(hi.z0, lo.z0), x + 0.04, t.deck + 1.0, Math.max(hi.z1, lo.z1)), 'metal'); }
  }
  for (const x of [gate.x0, gate.x1]) add(B(x - gate.pillar / 2, 0, gate.z - gate.pillar / 2, x + gate.pillar / 2, gate.h, gate.z + gate.pillar / 2), 'concrete');
  for (const [x0, z0, x1, z1] of fence) add(B(x0 - 0.12, 0, z0 - 0.12, x1 + 0.12, fenceH, z1 + 0.12), 'fence');
  for (const r of sandbags) add(B(r[0], 0, r[1], r[2], 1.05, r[3]), 'sand');
  add(B(-62.4, 0, 69.0, -57.2, fenceH, 69.3), 'fence'); // blast screen in front of the back gap: no view in, you walk round its east end
  add(B(-62.4, 0, 68.4, -57.6, 1.05, 69.0), 'sand');
  for (const g of rings) { // ring of sandbags: 12 short segments, the gap left open
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * Math.PI * 2, d = Math.atan2(Math.sin(a - g.gap), Math.cos(a - g.gap));
      if (Math.abs(d) < g.gw) continue;
      const x = g.x + Math.sin(a) * g.r, z = g.z + Math.cos(a) * g.r;
      add(B(x - 0.35, 0, z - 0.35, x + 0.35, g.h, z + 0.35), 'sand');
    }
  }
  for (const j of jerseys) add(obb(j.x, j.z, 1.0, 0.3, j.yaw, 0, 0.85, 0.02), 'barrier');
  for (const [x, z] of [[net.x0, net.z0], [net.x1, net.z0], [net.x0, net.z1], [net.x1, net.z1]]) add(B(x - 0.06, 0, z - 0.06, x + 0.06, net.y, z + 0.06), 'metal');
  { const T = TRUCK, t = truck; // truck: cargo box (canvas), cab, bonnet
    const sec = (z0: number, z1: number, y1: number, n: number, look: MLook) => {
      for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, [cx, cz] = toWorld(t.x, t.z, t.yaw, 0, (a + b) / 2); add(obb(cx, cz, T.hw, (b - a) / 2, t.yaw, 0, y1), look); }
    };
    sec(T.cargo.z0, T.cargo.z1, T.cargo.top, 3, 'canvas'); sec(T.cab.z0, T.cab.z1, T.cab.top, 1, 'truck'); sec(T.bonnet.z0, T.bonnet.z1, T.bonnet.top, 1, 'truck');
  }
  for (const [x, z] of barrels) add(B(x - 0.27, 0, z - 0.27, x + 0.27, 0.9, z + 0.27), 'olive');
  for (const s of stacks) add(B(s.x0, 0, s.z0, s.x1, s.h, s.z1), s.kind === 'ammo' ? 'olive' : 'wood');
  for (const [x, z] of [[-79.6, 14.8], [-43.0, 71.2], [-79.6, 46.0]]) add(B(x - 0.12, 0, z - 0.12, x + 0.12, 6.4, z + 0.12), 'metal'); // flood lights
  add(B(-57.47, 0, 66.33, -57.33, 5, 66.47), 'metal'); // windsock pole

  const guards = [v3(-59.5, 0, 33), v3(-48.5, 0, 41), v3(-66.5, 0, 47.5)];
  const sentries = towers.map((t) => v3(t.x, t.deck, t.z));
  const loot = [
    { pos: v3(-55.2, 0.77, 51.85), tier: 'high' as const }, { pos: v3(-52.2, 0.77, 51.85), tier: 'high' as const }, { pos: v3(-51.4, 0.93, 48.3), tier: 'high' as const }, // command building
    { pos: v3(-48, 0, 46.4), tier: 'mid' as const },
    { pos: v3(-62.4, 0, 24.4), tier: 'mid' as const }, { pos: v3(-64.4, 0, 25.0), tier: 'mid' as const }, // under the net
    ...towers.map((t) => ({ pos: v3(t.x - 0.7, t.deck, t.z - 0.7), tier: 'mid' as const })), // up on the towers
    { pos: v3(-52.6, 0, 25.6), tier: 'mid' as const }, { pos: v3(-60.2, 0, 64.2), tier: 'mid' as const }, { pos: v3(-72.4, 0, 47.9), tier: 'mid' as const },
  ];
  const cases = [{ x: -47.0, z: 47.6, tier: 'high' as const }, { x: -55.4, z: 49.4, tier: 'high' as const }, { x: -65.2, z: 24.4, tier: 'mid' as const }, { x: -70.4, z: 66.2, tier: 'mid' as const }];

  return {
    yard, post, towers, gate, backGap, fenceH, fence, jerseys, pad, net, truck, stacks, extract,
    area: { min: v3(X0, 0, Z0), max: v3(X1, 0, Z1) }, scav: [], guards, sentries, loot, cases, boxes, vis,
  };
}
