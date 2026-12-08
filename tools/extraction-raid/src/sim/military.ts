// MILITARY OUTPOST (Dec 2026, Dainis's reference pictures "Military Corner – Updated Design"): a fortified compound in
// the north-west corner, where extraction A used to be. v1.99.1 (Dainis): extraction A is DELETED; a two-storey concrete
// building stands there (garage bay with a minibus + loot boxes, stairs, first floor, balcony, roof antenna) and the
// towers have no stairs any more (only their sentries stand up there).
//  • Solid 3.6 m security fence (blocks walking, jumping, arrows and sight).
//  • One controlled main gate (south, from the west road): gate pillars, concrete barriers outside, sandbag walls
//    inside; plus one narrow sandbagged gap at the back (north).
//  • An accessible concrete command building (desks, cabinets, radio equipment, map table, supply boxes) = best loot.
//  • Two guard towers with a platform, railings and a roof (no stairs); one armed sentry on each platform
//    (EnemySystem: `post` enemies hold their spot and shoot).
//  • A military transport truck, a camouflage-net canopy over supply crates, sandbag fighting positions, concrete
//    barriers, ammo boxes and barrels as cover.
// Pure data (no Babylon): collision, loot spots, enemy anchors + `vis` (every collision box with its look) that
// render/military draws.
import { v3, type V3 } from './math';
import type { Box } from './mapData';
import { type R2, toWorld, vehicleBoxes } from './district';
import { type GWall, wallBoxes } from './garage';

export type MLook = 'fence' | 'concrete' | 'metal' | 'wood' | 'sand' | 'olive' | 'truck' | 'canvas' | 'step' | 'barrier' | 'dark' | 'van' | 'leg' | 'ladder' | 'boom' | 'rail' | 'crate' | 'tank' | 'barrel' | 'rocket' | 'pole' | 'tent' | 'booth' | 'hedgehog' | 'target' | 'cans' | 'sacks' | 'ammo' | 'fuel';
/** Cartoon supply crate (drawn by the toon kit): centre, size, what it stands on; army = painted green, else wood. */
export interface MCrate { x: number; z: number; s: number; y: number; army: boolean }
/** Parked tank (look only, solid hull + turret): local +z = nose; turret turned by `gun` (radians). */
export const TANK = { hw: 1.65, hl: 3.4, hull: 1.55, turret: { r: 1.15, z: -0.3, y0: 1.55, y1: 2.35 }, gunLen: 3.6 };
/** Guard tower: square platform (centre, half size, deck height), roof height. No stairs (Dainis: nobody climbs them) — only the sentry stands up there. */
export interface MTower { x: number; z: number; half: number; deck: number; roof: number; crew: boolean; ladder: { x: number; z: number; axis: 'x' | 'z' } }
export interface MJersey { x: number; z: number; yaw: number }
export interface Military {
  yard: R2;
  post: { x0: number; z0: number; x1: number; z1: number; h: number; t: number; door: [number, number] };
  towers: MTower[];
  /** boom = the closed part of the gate (a red/white barrier you can't pass); the rest is the way in. */
  gate: { x0: number; x1: number; z: number; pillar: number; h: number; boom: [number, number] };
  fenceH: number;
  fence: R2[];
  jerseys: MJersey[];
  sandbags: R2[];
  rings: { x: number; z: number; r: number; h: number; gap: number; gw: number }[];
  /** Two-storey concrete building (north-west of the yard): garage bay with a minibus, stairs, balcony, roof antenna. */
  hq: { x0: number; z0: number; x1: number; z1: number; floor: number; slab: number; top: number; t: number; bay: [number, number]; bayTop: number;
    hole: R2; balcony: R2; van: { x: number; z: number; yaw: number } };
  net: { x0: number; z0: number; x1: number; z1: number; y: number };
  /** v1.152.0 (Dainis: "the base looks empty"): life in the yard — all solid. */
  nets: { x0: number; z0: number; x1: number; z1: number; y: number }[];
  /** Wall openings of both buildings (doors y0 = 0, windows) — the renderer frames them. */
  openings: { axis: 'x' | 'z'; at: number; a: number; b: number; y0: number; y1: number }[];
  /** A-frame army tents (closed), local +z = door end. */
  tents: { x: number; z: number; yaw: number; w: number; l: number; h: number }[];
  /** Checkpoint booth just inside the gate. */
  booth: { x0: number; z0: number; x1: number; z1: number; h: number };
  hedgehogs: { x: number; z: number; yaw: number }[];
  flag: { x: number; z: number; h: number };
  targets: { x: number; z: number; yaw: number }[];
  /** Jerry-can rows (n cans side by side along local x). */
  cans: { x: number; z: number; yaw: number; n: number }[];
  /** Pallets of sandbag sacks / supplies. */
  sacks: { x: number; z: number; yaw: number; n: number }[];
  /** Olive ammo cases stacked (n high). */
  ammo: { x: number; z: number; yaw: number; n: number }[];
  /** Horizontal fuel tank on saddles, along local z. */
  fuel: { x: number; z: number; yaw: number; len: number; r: number };
  lights: [number, number][];
  helipad: { x: number; z: number; r: number };
  jeeps: { x: number; z: number; yaw: number }[];
  trucks: { x: number; z: number; yaw: number }[];
  crates: MCrate[];
  tank: { x: number; z: number; yaw: number; gun: number };
  /** A rocket on a trailer (look only, solid), north of the command building; local +z = nose. */
  rocket: { x: number; z: number; yaw: number; len: number };
  area: { min: V3; max: V3 };
  scav: V3[];
  guards: V3[];
  /** The Commander (mini-boss) stands here in the yard. */
  boss: V3;
  /** Sentries standing on the tower platforms (y = deck height). */
  sentries: V3[];
  loot: { pos: V3; tier: 'mid' | 'high' }[];
  cases: { x: number; z: number; y?: number; tier: 'mid' | 'high' }[];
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
/** v1.153.0: = the rounded cargo-truck model drawn 1.24 × 1.67 × 1.55 (render/military/geo.ts). */
export const TRUCK = { hw: 1.2, cargo: { z0: -3.8, z1: 1.1, top: 3.25 }, cab: { z0: 1.15, z1: 3.05, top: 3.2 }, bonnet: { z0: 3.05, z1: 3.8, top: 1.9 } };
/** Straight wall run with openings [a, b, y0, y1] (doors: y0 0; windows: a sill). */
function wallRun(axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, t: number, gaps: [number, number, number, number][]): Box[] {
  const out: Box[] = [], cuts = [...new Set([a, b, ...gaps.flatMap((g) => [g[0], g[1]])])].filter((c) => c >= a && c <= b).sort((p, q) => p - q);
  for (let i = 0; i < cuts.length - 1; i++) {
    const s = cuts[i], e = cuts[i + 1], m = (s + e) / 2;
    const holes = gaps.filter((g) => g[0] < m && g[1] > m).map((g) => [g[2], g[3]]).sort((p, q) => p[0] - q[0]);
    let y = y0;
    const put = (ya: number, yb: number) => { if (yb - ya > 0.02) out.push(axis === 'x' ? B(s, ya, at - t / 2, e, yb, at + t / 2) : B(at - t / 2, ya, s, at + t / 2, yb, e)); };
    for (const [ha, hb] of holes) { put(y, ha); y = Math.max(y, hb); }
    put(y, y1);
  }
  return out;
}
/** Step boxes of the building's stair (solid from the ground up): bottom step first. */
export function hqSteps(m: Pick<Military, 'hq'>) {
  const h = m.hq, n = 14, rise = h.slab / n, [x0, z0, x1, z1] = h.hole, tread = (z1 - z0 - 0.2) / n, out: { x0: number; z0: number; x1: number; z1: number; top: number }[] = [];
  for (let i = 0; i < n; i++) out.push({ x0, x1, z0: z0 + 0.2 + i * tread, z1: z0 + 0.2 + (i + 1) * tread, top: rise * (i + 1) });
  return out;
}

/** @param hw half width of the map (west edge = -hw) */
export function buildMilitary(hw: number): Military {
  const X0 = -hw + 0.6, X1 = -42, Z0 = 14, Z1 = 72; // compound
  const yard: R2 = [X0, Z0, X1, Z1];
  const fenceH = 3.6;
  const gate = { x0: -62.4, x1: -55.6, z: Z0, pillar: 0.8, h: 3.9, boom: [-62.0, -59.0] as [number, number] };
  const post = { x0: -57, z0: 44, x1: -45, z1: 53, h: 3.4, t: 0.3, door: [-52.3, -50.1] as [number, number] };
  const P = post;
  const walls: GWall[] = [
    { axis: 'x', at: P.z0, a: P.x0, b: P.x1, h: P.h, t: P.t, gaps: [[P.door[0], P.door[1], 2.3]] }, // front door
    { axis: 'x', at: P.z1, a: P.x0, b: P.x1, h: P.h, t: P.t, gaps: [] },
    { axis: 'z', at: P.x0, a: P.z0, b: P.z1, h: P.h, t: P.t, gaps: [] },
    { axis: 'z', at: P.x1, a: P.z0, b: P.z1, h: P.h, t: P.t, gaps: [] },
  ];
  // ladders are only a look (Dainis: nobody climbs them) — a thin solid box so you can't walk through them
  const towers: MTower[] = [
    { x: -45.6, z: 17.6, half: 1.6, deck: 4.4, roof: 7.0, crew: true, ladder: { x: -47.4, z: 17.6, axis: 'x' } }, // south-east, over the gate
    { x: -76.8, z: 17.6, half: 1.6, deck: 4.4, roof: 7.0, crew: true, ladder: { x: -75.0, z: 17.6, axis: 'x' } }, // south-west
    // north-east (v1.118.0, Dainis: a tower on the north side too) — NO sentry: from up there one could see spawn N1
    { x: -45.6, z: 68.2, half: 1.6, deck: 4.4, roof: 7.0, crew: false, ladder: { x: -47.4, z: 68.2, axis: 'x' } },
  ];
  const fence: R2[] = [
    [X0, Z0, gate.x0 - gate.pillar / 2, Z0], [gate.x1 + gate.pillar / 2, Z0, X1, Z0],
    [X1, Z0, X1, Z1],
    [X0, Z1, X1, Z1], // north: closed (v1.118.0 — the back gap is gone, the gate is the only way in)
    [X0, Z0, X0, Z1],
  ];
  const sandbags: R2[] = [
    [-66.6, 16.5, -62.9, 17.4], // west side behind the gate (east side: the checkpoint booth)
    [-46.9, 58.0, -43.3, 58.8], [-46.9, 63.6, -43.3, 64.4], // round the ammo dump (north-east)
    [-59.6, 40.9, -55.6, 41.8], // in front of the command building, west
  ];
  const rings = [{ x: -66.0, z: 34.5, r: 2.0, h: 1.3, gap: Math.PI * 0.8, gw: 0.5 }, { x: -50.5, z: 61.6, r: 2.0, h: 1.3, gap: -Math.PI / 2, gw: 0.5 }];
  const jerseys: MJersey[] = [
    { x: -64.6, z: 11.2, yaw: 0.12 }, { x: -53.4, z: 11.2, yaw: -0.12 }, { x: -59.0, z: 9.1, yaw: 0 }, // gate chicane outside (road edge 6.8)
    { x: -63.6, z: 15.6, yaw: 0 }, { x: -54.4, z: 15.6, yaw: 0 }, // just inside the pillars
    { x: -69.0, z: 40.5, yaw: 0.5 }, { x: -60.5, z: 38.6, yaw: -0.2 }, { x: -47.6, z: 39.5, yaw: Math.PI / 2 }, // cover in the yard
  ];
  // two-storey concrete building where extraction A's helipad was
  const hq = { x0: -75, z0: 53, x1: -59, z1: 67, floor: 4.0, slab: 4.3, top: 7.4, t: 0.3, bay: [-71.2, -64.0] as [number, number], bayTop: 3.5,
    hole: [-74.85, 58.4, -73.35, 64.2] as R2, balcony: [-71.4, 51.3, -63.8, 53] as R2, van: { x: -67.6, z: 60.6, yaw: Math.PI } };
  const net = { x0: -67, z0: 22.2, x1: -59.6, z1: 28.4, y: 2.75 };
  const trucks = [{ x: -51.2, z: 30.4, yaw: 0.14 }, { x: -52.6, z: 57.2, yaw: Math.PI / 2 }];
  const barrels: [number, number][] = [[-76.4, 46.2], [-75.8, 46.6], [-77.0, 45.6], [-45.6, 55.6], [-45.0, 56.1], [-79.4, 54.0], [-78.8, 54.5], [-79.5, 54.9], [-60.4, 27.6], [-61.0, 27.8], [-43.0, 66.6], [-42.9, 67.3], [-54.6, 25.4], [-54.0, 25.8], [-79.3, 16.0]];
  // supply crates (v1.119.0, Dainis: "too small to hide behind"): chunky cartoon crates 1.1 / 1.5 m, stacked
  const L = 1.5, M = 1.1, S = 0.8, crates: MCrate[] = [];
  const put = (x: number, z: number, sz: number, on = 0, army = true) => crates.push({ x, z, s: sz, y: on, army });
  put(-66.0, 23.2, L); put(-66.05, 23.15, S, L, false); put(-61.6, 26.6, L, 0, false); put(-63.4, 27.6, M); // under the net
  put(-73.8, 46.6, L); put(-72.15, 46.5, M, 0, false); put(-73.8, 46.6, M, L); // west, by the building
  put(-43.7, 47.5, M); // east, behind the command building
  put(-72.9, 24.4, L); put(-72.9, 24.4, S, L, false); put(-72.95, 26.0, M, 0, false); // south-west
  put(-49.0, 22.2, L, 0, false); put(-49.0, 22.2, M, L); // by the south-east tower
  put(-57.5, 31.2, L); put(-56.0, 31.0, M, 0, false); // open yard: cover in the middle
  put(-45.6, 45.0, S, 0, false); put(-45.6, 45.85, S); // inside the command building
  put(-71.9, 66.0, M); put(-70.3, 66.1, S, 0, false); put(-61.5, 54.5, S); // two-storey building, ground floor
  put(-66.7, 62.1, S, 4.3, false); put(-65.0, 62.1, M, 4.3); // ... upstairs (on the first-floor slab, y = hq.slab)
  put(-45.1, 60.4, M); put(-45.15, 60.45, S, M, false); put(-44.4, 62.3, S); // ammo dump (between its sandbag walls)
  const tank = { x: -73.5, z: 36.6, yaw: Math.PI, gun: -0.75 }; // nose south, gun turned toward the gate
  const rocket = { x: -55.0, z: 65.3, yaw: -Math.PI / 2, len: 5.2 }; // on a trailer along the north fence, nose west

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
    const h = t.half;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = t.x + sx * (h - 0.18), z = t.z + sz * (h - 0.18); add(B(x - 0.18, 0, z - 0.18, x + 0.18, t.roof, z + 0.18), 'leg'); }
    { const L = t.ladder; add(L.axis === 'x' ? B(L.x - 0.12, 0, L.z - 0.32, L.x + 0.12, t.deck - 0.15, L.z + 0.32) : B(L.x - 0.32, 0, L.z - 0.12, L.x + 0.32, t.deck - 0.15, L.z + 0.12), 'ladder'); }
    add(B(t.x - h, t.deck - 0.15, t.z - h, t.x + h, t.deck, t.z + h), 'wood'); // platform
    const r = 0.08, rh = t.deck + 0.9; // railing all round (low enough for the sentry to see over)
    add(B(t.x - h, t.deck, t.z + h - r, t.x + h, rh, t.z + h + r), 'rail'); add(B(t.x - h, t.deck, t.z - h - r, t.x + h, rh, t.z - h + r), 'rail');
    add(B(t.x + h - r, t.deck, t.z - h + r, t.x + h + r, rh, t.z + h - r), 'rail'); add(B(t.x - h - r, t.deck, t.z - h + r, t.x - h + r, rh, t.z + h - r), 'rail');
    add(B(t.x - h - 0.35, t.roof, t.z - h - 0.35, t.x + h + 0.35, t.roof + 0.25, t.z + h + 0.35), 'fence'); // roof
  }
  // ---- the two-storey building: walls with the garage bay, doors and windows on both floors
  const openings: Military['openings'] = [{ axis: 'x', at: P.z0, a: P.door[0], b: P.door[1], y0: 0, y1: 2.3 }];
  const wallRunO = (axis: 'x' | 'z', at: number, a: number, b: number, y0: number, y1: number, t: number, gaps: [number, number, number, number][]) => {
    for (const g of gaps) openings.push({ axis, at, a: g[0], b: g[1], y0: g[2], y1: g[3] });
    return wallRun(axis, at, a, b, y0, y1, t, gaps);
  };
  { const H = hq, T = H.t, U = H.slab, W0 = U + 1.0, W1 = U + 2.25, w0 = 1.0, w1 = 2.25;
    for (const b of [
      ...wallRunO('x', H.z0, H.x0, H.x1, 0, H.top, T, [[H.bay[0], H.bay[1], 0, H.bayTop], [-62.6, -60.4, w0, w1], [-68.6, -66.6, U, U + 2.3], [-74, -72, W0, W1], [-62.6, -60.4, W0, W1]]), // south: bay, balcony door, windows
      ...wallRunO('x', H.z1, H.x0, H.x1, 0, H.top, T, [[-70.4, -68.4, w0, w1], [-64, -62, W0, W1], [-70.4, -68.4, W0, W1]]), // north
      ...wallRunO('z', H.x1, H.z0, H.z1, 0, H.top, T, [[63.6, 65.8, 0, 2.3], [56, 58, w0, w1], [55.6, 57.6, W0, W1], [61.4, 63.4, W0, W1]]), // east: side door + windows
      ...wallRunO('z', H.x0, H.z0, H.z1, 0, H.top, T, [[55, 57, W0, W1], [64.5, 66.3, W0, W1]]), // west
    ]) add(b, 'concrete');
    // first-floor slab with the stair hole
    const [hx0, hz0, hx1, hz1] = H.hole, ix0 = H.x0 + T / 2, ix1 = H.x1 - T / 2, iz0 = H.z0 + T / 2, iz1 = H.z1 - T / 2;
    add(B(hx1, H.floor, iz0, ix1, U, iz1), 'concrete'); add(B(ix0, H.floor, iz0, hx1, U, hz0), 'concrete'); add(B(ix0, H.floor, hz1, hx1, U, iz1), 'concrete');
    add(B(H.x0 - 0.15, H.top, H.z0 - 0.15, H.x1 + 0.15, H.top + 0.3, H.z1 + 0.15), 'concrete'); // roof
    for (const p of hqSteps({ hq: H })) add(B(p.x0, 0, p.z0, p.x1, p.top, p.z1, 'scaffold'), 'step');
    // railing round the stair hole upstairs (+ hand-rail along the stair)
    add(B(hx1, 0.5, hz0, hx1 + 0.08, U + 0.95, hz1 - 1.0), 'metal'); add(B(hx0, U, hz0 - 0.08, hx1 + 0.08, U + 0.95, hz0), 'metal');
    // balcony over the garage bay (from the first-floor door), railing round it
    const [bx0, bz0, bx1] = H.balcony;
    add(B(bx0, H.floor, bz0, bx1, U, H.z0 - T / 2), 'concrete');
    add(B(bx0, U, bz0, bx1, U + 1.0, bz0 + 0.1), 'metal'); add(B(bx0, U, bz0, bx0 + 0.1, U + 1.0, H.z0), 'metal'); add(B(bx1 - 0.1, U, bz0, bx1, U + 1.0, H.z0), 'metal');
    // ground floor: the minibus, crates, a workbench; first floor: desks, radio, lockers, crates
    for (const b of vehicleBoxes({ kind: 'van', x: H.van.x, z: H.van.z, yaw: H.van.yaw, color: [0.4, 0.44, 0.3], rust: 0.5 })) add(b, 'van');
    add(B(-60.6, 0, 59.8, -59.3, 0.92, 62.6), 'wood'); // workbench (east wall)
    for (const r of [[-63.4, 65.6, -60.8, 66.6, 0.76], [-71.6, 65.6, -69.2, 66.6, 0.76]]) add(B(r[0], U, r[1], r[2], U + r[4], r[3]), 'wood'); // desks
    add(B(-59.75, U, 54.4, -59.2, U + 1.9, 56.0), 'olive'); add(B(-59.75, U, 59.0, -59.2, U + 1.5, 61.2), 'dark'); // lockers, radio rack
  }
  for (const x of [gate.x0, gate.x1]) add(B(x - gate.pillar / 2, 0, gate.z - gate.pillar / 2, x + gate.pillar / 2, gate.h, gate.z + gate.pillar / 2), 'concrete');
  for (const [x0, z0, x1, z1] of fence) add(B(x0 - 0.12, 0, z0 - 0.12, x1 + 0.12, fenceH, z1 + 0.12), 'fence');
  for (const r of sandbags) add(B(r[0], 0, r[1], r[2], 1.3, r[3]), 'sand');
  // the boom: closed part of the gate — too high to jump or duck through (only the open part leads in)
  add(B(gate.boom[0], 0, gate.z - 0.12, gate.boom[1], 2.2, gate.z + 0.12, 'hidden'), 'boom');
  for (const g of rings) { // ring of sandbags: 12 short segments, the gap left open
    for (let k = 0; k < 12; k++) {
      const a = ((k + 0.5) / 12) * Math.PI * 2, d = Math.atan2(Math.sin(a - g.gap), Math.cos(a - g.gap));
      if (Math.abs(d) < g.gw) continue;
      const x = g.x + Math.sin(a) * g.r, z = g.z + Math.cos(a) * g.r;
      add(B(x - 0.45, 0, z - 0.45, x + 0.45, g.h, z + 0.45), 'sand');
    }
  }
  for (const j of jerseys) add(obb(j.x, j.z, 1.0, 0.3, j.yaw, 0, 0.85, 0.02), 'barrier');
  for (const [x, z] of [[net.x0, net.z0], [net.x1, net.z0], [net.x0, net.z1], [net.x1, net.z1]]) add(B(x - 0.06, 0, z - 0.06, x + 0.06, net.y, z + 0.06), 'metal');
  for (const t of trucks) { const T = TRUCK; // truck: cargo box (canvas), cab, bonnet
    const sec = (z0: number, z1: number, y1: number, n: number, look: MLook) => {
      for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n, [cx, cz] = toWorld(t.x, t.z, t.yaw, 0, (a + b) / 2); add(obb(cx, cz, T.hw, (b - a) / 2, t.yaw, 0, y1), look); }
    };
    sec(T.cargo.z0, T.cargo.z1, T.cargo.top, 3, 'canvas'); sec(T.cab.z0, T.cab.z1, T.cab.top, 1, 'truck'); sec(T.bonnet.z0, T.bonnet.z1, T.bonnet.top, 1, 'truck');
  }
  for (const [x, z] of barrels) add(B(x - 0.3, 0, z - 0.3, x + 0.3, 0.95, z + 0.3), 'barrel');
  for (const c of crates) add(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2), 'crate');
  add(obb(rocket.x, rocket.z, 0.75, rocket.len / 2 + 0.2, rocket.yaw, 0, 1.75, 0.02), 'rocket'); // rocket + trailer
  // the tank: hull (tracks + body) + turret are solid; the gun is above head height
  add(obb(tank.x, tank.z, TANK.hw, TANK.hl, tank.yaw, 0, TANK.hull, 0.02), 'tank');
  { const [tx, tz] = toWorld(tank.x, tank.z, tank.yaw, 0, TANK.turret.z), r = TANK.turret.r; add(B(tx - r, TANK.turret.y0, tz - r, tx + r, TANK.turret.y1, tz + r), 'tank'); }
  const lights: [number, number][] = [[-79.6, 14.8], [-43.0, 71.2], [-79.6, 46.0], [-42.6, 42.0]];
  for (const [x, z] of lights) add(B(x - 0.12, 0, z - 0.12, x + 0.12, 6.4, z + 0.12), 'pole'); // flood lights
  // ---- v1.152.0: a lived-in yard (Dainis: "it feels like nothing is there")
  const nets = [net, { x0: -53.7, z0: 26.4, x1: -48.6, z1: 35.0, y: 3.7 }]; // second net over the truck by the command building
  for (const [x, z] of [[nets[1].x0, nets[1].z0], [nets[1].x1, nets[1].z0], [nets[1].x0, nets[1].z1], [nets[1].x1, nets[1].z1]]) add(B(x - 0.06, 0, z - 0.06, x + 0.06, nets[1].y, z + 0.06), 'metal');
  const tents = [{ x: -77.2, z: 29.5, yaw: Math.PI / 2, w: 3.2, l: 4.4, h: 2.5 }, { x: -44.9, z: 25.6, yaw: Math.PI, w: 3.0, l: 4.4, h: 2.4 }];
  for (const t of tents) add(obb(t.x, t.z, t.w / 2, t.l / 2, t.yaw, 0, t.h, 0.02), 'tent');
  const booth = { x0: -52.9, z0: 16.6, x1: -50.7, z1: 18.8, h: 2.7 };
  add(B(booth.x0, 0, booth.z0, booth.x1, booth.h, booth.z1), 'booth');
  const hedgehogs = [{ x: -70.0, z: 19.6, yaw: 0.4 }, { x: -50.6, z: 24.6, yaw: -0.3 }, { x: -68.2, z: 21.4, yaw: 1.1 }];
  for (const h of hedgehogs) add(B(h.x - 0.62, 0, h.z - 0.62, h.x + 0.62, 1.25, h.z + 0.62), 'hedgehog');
  const flag = { x: -58.4, z: 43.2, h: 7.2 };
  add(B(flag.x - 0.09, 0, flag.z - 0.09, flag.x + 0.09, flag.h, flag.z + 0.09), 'pole');
  const targets = [{ x: -50.8, z: 70.9, yaw: Math.PI }, { x: -49.0, z: 70.9, yaw: Math.PI }];
  for (const t of targets) add(B(t.x - 0.65, 0, t.z - 0.1, t.x + 0.65, 1.9, t.z + 0.1), 'target');
  const cans = [{ x: -56.4, z: 34.8, yaw: 0.2, n: 4 }, { x: -78.0, z: 44.3, yaw: 0, n: 3 }, { x: -60.9, z: 56.0, yaw: Math.PI / 2, n: 3 }];
  for (const c of cans) add(obb(c.x, c.z, c.n * 0.1 + 0.02, 0.27, c.yaw, 0, 0.5, 0.0), 'cans');
  const sacks = [{ x: -77.0, z: 22.8, yaw: 0, n: 3 }, { x: -62.4, z: 23.3, yaw: 0.0, n: 2 }];
  for (const k of sacks) add(obb(k.x, k.z, 0.62, 0.52, k.yaw, 0, 0.14 + k.n * 0.24, 0.02), 'sacks');
  const ammo = [{ x: -43.6, z: 60.3, yaw: 0, n: 3 }, { x: -43.6, z: 61.6, yaw: 0, n: 2 }, { x: -46.4, z: 62.5, yaw: Math.PI / 2, n: 2 }, { x: -77.6, z: 50.0, yaw: 0.3, n: 2 }];
  for (const a of ammo) add(obb(a.x, a.z, 0.5, 0.28, a.yaw, 0, a.n * 0.42, 0.0), 'ammo');
  const fuel = { x: -78.0, z: 40.4, yaw: 0, len: 5.0, r: 0.78 };
  add(obb(fuel.x, fuel.z, fuel.r, fuel.len / 2 + 0.1, fuel.yaw, 0, 0.55 + 2 * fuel.r, 0.0), 'fuel');
  const helipad = { x: -65.5, z: 46.4, r: 3.3 };
  const jeeps = [{ x: -72.4, z: 50.4, yaw: Math.PI / 2 }];
  for (const j of jeeps) for (const b of vehicleBoxes({ kind: 'suv', x: j.x, z: j.z, yaw: j.yaw, color: [0.5, 0.7, 0.3], rust: 0 })) add(b, 'van');

  const guards = [v3(-59.5, 0, 33), v3(-48.5, 0, 41), v3(-66.5, 0, 47.5)];
  const sentries = towers.filter((t) => t.crew).map((t) => v3(t.x, t.deck, t.z));
  const U = hq.slab;
  const loot = [
    { pos: v3(-55.2, 0.77, 51.85), tier: 'high' as const }, { pos: v3(-52.2, 0.77, 51.85), tier: 'high' as const }, { pos: v3(-51.4, 0.93, 48.3), tier: 'high' as const }, // command building
    { pos: v3(-48, 0, 46.4), tier: 'mid' as const },
    { pos: v3(-62.4, 0, 24.4), tier: 'mid' as const }, { pos: v3(-64.4, 0, 25.0), tier: 'mid' as const }, // under the net
    { pos: v3(-52.6, 0, 25.6), tier: 'mid' as const }, { pos: v3(-72.4, 0, 47.9), tier: 'mid' as const },
    // the two-storey building: by the minibus, the workbench; upstairs desks + floor
    { pos: v3(-65.2, 0, 57.0), tier: 'mid' as const }, { pos: v3(-60.0, 0.93, 61.2), tier: 'mid' as const },
    { pos: v3(-62.1, U + 0.77, 66.1), tier: 'high' as const }, { pos: v3(-70.4, U + 0.77, 66.1), tier: 'high' as const }, { pos: v3(-68.0, U, 57.4), tier: 'mid' as const },
  ];
  const cases = [{ x: -47.0, z: 47.6, tier: 'high' as const }, { x: -55.4, z: 49.4, tier: 'high' as const }, { x: -65.2, z: 24.4, tier: 'mid' as const },
    { x: -64.6, z: 64.6, tier: 'mid' as const }, { x: -70.4, z: 63.8, tier: 'mid' as const }, // loot boxes beside the minibus
    { x: -62.6, z: 58.2, y: U, tier: 'high' as const }]; // upstairs

  return {
    yard, post, towers, gate, fenceH, fence, jerseys, sandbags, rings, hq, net, trucks, crates, tank, rocket,
    nets, openings, tents, booth, hedgehogs, flag, targets, cans, sacks, ammo, fuel, lights, helipad, jeeps,
    area: { min: v3(X0, 0, Z0), max: v3(X1, 0, Z1) }, scav: [], guards, boss: v3(-55, 0, 37), sentries, loot, cases, boxes, vis,
  };
}
