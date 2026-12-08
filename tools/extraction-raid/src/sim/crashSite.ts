// UFO CRASH SITE (Dec 2026, Dainis's picture): a small petrol station north of the east road leg, with a
// flying saucer crashed into its canopy, a fuel tanker, an FBI investigation camp (tent, SUVs, a sedan, flood
// lights, tables with monitors, generator, evidence cases) and a DO NOT CROSS cordon of tape + jersey barriers
// that is open on the WEST and SOUTH sides. Some spots burn: standing in a fire hurts (World.step). Nothing works.
// Pure data (no Babylon): collision boxes, fire zones, enemy anchors, loot spots. render/crash draws it.
import { v3, type V3 } from './math';
import type { Box } from './mapData';
import { type DProp, type DVehicle, type R2, propBoxes, vehicleBoxes } from './district';
import { buildFbiCamp, type FbiCamp } from './fbiCamp';

/** Thickness of the canopy slab (drawn and solid). */
export const CANOPY_TH = 0.75;
export interface ShopClimb {
  cases: { x: number; z: number; w: number; l: number; h: number; y: number }[];
  crates: { x: number; z: number; s: number; y: number }[];
  /** wall-mounted units: x0..x1 sticks out of the west wall (x1 = the wall), y0 = bottom (walk under), y1 = top */
  units: { kind: 'ac' | 'vent' | 'cab'; x0: number; z0: number; x1: number; z1: number; y0: number; y1: number }[];
}
export interface Fire { x: number; z: number; r: number; h: number }
export interface CrashSite {
  /** Raised concrete forecourt (top at PAD_H) with a kerb. */
  pad: R2;
  /** The petrol station shop: walls with a door in the south wall, a room you can walk into. */
  shop: { x0: number; z0: number; x1: number; z1: number; h: number; t: number; door: [number, number] };
  shopIn: { counter: R2; shelves: R2[]; fridges: R2; table: { x: number; z: number; w: number; l: number }; boxes: { x: number; z: number; s: number }[] };
  canopy: { x0: number; z0: number; x1: number; z1: number; y: number; breakX: number; pillars: [number, number][] };
  islands: R2[];
  pumps: { x: number; z: number; broken?: boolean }[];
  ufo: { x: number; y: number; z: number; r: number; roll: number; pitch: number };
  vehicles: DVehicle[];
  /** FBI tent: three walls + flat roof, open on the south side; a table with boxes inside. */
  tent: { x: number; z: number; w: number; l: number; h: number; t: number; table: { x: number; z: number; w: number; l: number }; boxes: { x: number; z: number; y: number; s: number; yaw: number }[] };
  tables: { x: number; z: number; yaw: number }[];
  floods: { x: number; z: number; yaw: number }[];
  generators: { x: number; z: number; yaw: number }[];
  crates: { x: number; z: number; s: number; yaw: number }[];
  props: DProp[]; // jersey barriers, dumpster
  /** Cordon: tape lines [x0, z0, x1, z1] between posts (posts at both ends). */
  tape: R2[];
  /** v1.149.0: the FBI investigation camp extras (sim/fbiCamp) */
  camp: FbiCamp;
  rubble: { x: number; z: number; s: number; yaw: number }[];
  fires: Fire[];
  /** Area the crash-site enemies stay in. */
  area: { min: V3; max: V3 };
  scav: V3[];
  loot: V3[];
  /** v1.182.0 (Dainis): a hidden way up onto the shop roof along its west wall — no stairs, just things you can
   *  jump on: FBI cases → crates → an AC unit, a vent box and a meter cabinet bolted to the wall → over the parapet. */
  climb: ShopClimb;
  /** The shop roof is solid (walkable) with a low parapet; roof AC units are cover; a red crate + loot up there. */
  roof: { y: number; parapet: number; ac: [number, number, number, number, number][]; crate: [number, number]; loot: V3[] };
  cases: [number, number][];
  boxes: Box[];
}

export const PAD_H = 0.12;
/** Fire damage: per tick of FIRE_TICK seconds while the feet are inside a fire. */
export const FIRE = { damage: 7, tick: 0.5 };

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Box['kind'] = 'prop'): Box =>
  ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind });

/** @param hw half width of the map (east edge = hw) */
export function buildCrashSite(hw: number): CrashSite {
  const E = hw - 1.4; // east limit (the map's hidden wall is at hw)
  const pad: R2 = [46, 11, E, 42];
  const shop = { x0: 48, z0: 31, x1: 63, z1: 40.5, h: 4.4, t: 0.3, door: [53.9, 56.1] as [number, number] };
  const shopIn = {
    counter: [49.2, 32.4, 52.6, 33.1] as R2, shelves: [[55, 34.6, 61, 35.2], [55, 37.4, 61, 38.0]] as R2[], fridges: [49, 39.5, 53.5, 40.2] as R2,
    table: { x: 50.8, z: 36.6, w: 1.2, l: 0.8 }, boxes: [{ x: 52.4, z: 37.7, s: 0.6 }, { x: 49.3, z: 38.2, s: 0.55 }, { x: 61.9, z: 33.2, s: 0.7 }],
  };
  // The canopy's east half is gone: the saucer came down through it (centre x 71.6, its belly on the forecourt).
  const canopy = { x0: 56, z0: 19, x1: 75, z1: 28.5, y: 5.0, breakX: 65.5, pillars: [[58.5, 21], [58.5, 26.5], [63.5, 21], [63.5, 26.5]] as [number, number][] };
  const islands: R2[] = [[60.2, 22.2, 62.8, 25.3]];
  const pumps = [{ x: 61.5, z: 22.9 }, { x: 61.5, z: 24.6 }, { x: 64.6, z: 17.9, broken: true }];
  const ufo = { x: 71.6, y: 3.0, z: 24.6, r: 6.6, roll: 0.38, pitch: -0.18 }; // south-west rim dug into the forecourt, north-east up
  const vehicles: DVehicle[] = [
    // v1.148.0 (Dainis): the two FBI SUVs are army tanks now (the military sealed the site off)
    { kind: 'tank', y: PAD_H, x: 49.6, z: 19.6, yaw: 0.5, gun: 0.95, color: [0.5, 0.7, 0.3], rust: 0 },
    { kind: 'tank', y: PAD_H, x: 55.3, z: 13.8, yaw: -1.47, gun: -0.7, color: [0.5, 0.7, 0.3], rust: 0 },
    { kind: 'car', y: PAD_H, x: 72.2, z: 14.6, yaw: -1.25, color: [0.07, 0.075, 0.08], rust: 0.1, smashed: true, pal: 5, tint: 0.2, fbi: true },
    // v1.149.0: two black FBI SUVs parked at the kerb of the east road leg, outside the cordon (one with the driver's
    // door open, one with the tailgate up — gear being unloaded)
    { kind: 'suv', x: 42.4, z: 34.6, yaw: 0.06, color: [0.08, 0.085, 0.09], rust: 0.1, pal: 5, tint: 0.17, fbi: true, doorOpen: true },
    { kind: 'suv', x: 42.7, z: 16.6, yaw: Math.PI - 0.08, color: [0.08, 0.085, 0.09], rust: 0.1, pal: 5, tint: 0.17, fbi: true, hatchOpen: true },
    { kind: 'tanker', y: PAD_H, x: 71.6, z: 36.4, yaw: Math.PI / 2 + 0.05, color: [0.86, 0.85, 0.8], cab: [0.62, 0.15, 0.12], rust: 0.55 },
  ];
  const tent = {
    x: 61.6, z: 15.8, w: 4.4, l: 3.6, h: 2.4, t: 0.1,
    table: { x: 61.4, z: 16.95, w: 1.6, l: 0.7 },
    // on the table (y .76) + two on the floor in the north-east corner
    boxes: [{ x: 61.45, z: 16.95, y: 0.76, s: 0.34, yaw: 0.2 }, { x: 62.0, z: 17.0, y: 0.76, s: 0.28, yaw: -0.35 }, { x: 62.02, z: 16.98, y: 0.97, s: 0.2, yaw: 0.5 },
      { x: 63.2, z: 17.0, y: 0, s: 0.5, yaw: 0.1 }, { x: 63.3, z: 16.35, y: 0, s: 0.4, yaw: -0.25 }],
  };
  const tables = [{ x: 56.4, z: 18.9, yaw: 0.12 }, { x: 66.8, z: 18.6, yaw: -0.4 }];
  const floods = [{ x: 55.2, z: 22.2, yaw: 0.6 }, { x: 66.2, z: 15.4, yaw: -0.5 }, { x: 76.8, z: 15.6, yaw: 0.9 }, { x: 50.2, z: 27.6, yaw: 2.2 }];
  const generators = [{ x: 64.6, z: 13.4, yaw: 0.2 }, { x: 73.6, z: 40.3, yaw: 0 }];
  const camp = buildFbiCamp();
  const crates = [{ x: 47.4, z: 33.2, s: 1.0, yaw: 0.1 }, { x: 47.5, z: 34.4, s: 0.9, yaw: -0.2 }, { x: 47.2, z: 32.3, s: 0.8, yaw: 0.3 }, { x: 61.1, z: 11.6, s: 0.7, yaw: 0.4 }];
  const cases: [number, number][] = [[59.4, 19.2], [66.4, 13.1], [61.6, 39.4]]; // last = inside the shop
  const props: DProp[] = [{ kind: 'dumpster', x: 49.8, z: 29.5, yaw: 0.05, color: [0.22, 0.34, 0.3] }];

  // Cordon round the forecourt, open on the west (z 23-29) and south (x 59.5-65.5) sides.
  const S = 10.2, W = 45.3, N = 42.8, gapS: [number, number] = [59.5, 65.5], gapW: [number, number] = [23, 29];
  const tape: R2[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number, step = 5.5) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / step));
    for (let k = 0; k < n; k++) tape.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, x0 + ((x1 - x0) * (k + 1)) / n, z0 + ((z1 - z0) * (k + 1)) / n]);
  };
  line(W, S, gapS[0], S); line(gapS[1], S, E + 0.2, S); // south
  line(W, S, W, gapW[0]); line(W, gapW[1], W, N); // west
  line(W, N, E + 0.2, N); // north
  // Jersey barriers at the corners, at both sides of each opening and some along the lines.
  const J = (x: number, z: number, yaw: number) => props.push({ kind: 'jersey', x, z, yaw });
  J(gapS[0] - 1.2, S, 0); J(gapS[1] + 1.2, S, 0); J(W, gapW[0] - 1.2, Math.PI / 2); J(W, gapW[1] + 1.2, Math.PI / 2);
  J(W + 0.9, S + 0.3, 0.75); J(E - 0.9, S, 0.05); J(52, S, -0.05); J(72, S, 0.08); J(W, 35, Math.PI / 2 + 0.06); J(55, N, 0); J(68, N, -0.05);

  const rubble: CrashSite['rubble'] = [];
  { let s = 7; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 26; k++) { const a = R() * Math.PI * 2, d = 6.2 + R() * 3.2; rubble.push({ x: ufo.x + Math.cos(a) * d * 0.9, z: ufo.z + Math.sin(a) * d * 0.75, s: 0.25 + R() * 0.55, yaw: R() * 6 }); }
    for (let k = 0; k < 10; k++) rubble.push({ x: 64 + R() * 3, z: 19.5 + R() * 9, s: 0.2 + R() * 0.45, yaw: R() * 6 }); }
  // keep rubble on the forecourt, out of the shop, its door path, the tanker and the pump island
  const blocked = (x: number, z: number) => (x > shop.x0 - 0.6 && x < shop.x1 + 0.6 && z > shop.z0 - 2.2) || (x > 65.8 && x < 77 && z > 33.8) || (x > 59.6 && x < 63.4 && z > 21.6 && z < 25.9);
  const rub = rubble.filter((r) => r.x < E - 0.5 && r.x > pad[0] + 0.5 && r.z > pad[1] + 0.5 && r.z < pad[3] - 0.5 && !blocked(r.x, r.z));

  const fires: Fire[] = [
    { x: 64.7, z: 23.6, r: 1.0, h: 1.5 }, // canopy wreck by the pumps
    { x: 69.4, z: 17.9, r: 1.0, h: 1.2 }, // in front of the saucer
    { x: 65.2, z: 29.4, r: 1.0, h: 1.4 }, // between the saucer and the shop
    { x: 75.6, z: 17.3, r: 0.9, h: 1.2 },
    { x: 50.1, z: 29.8, r: 0.6, h: 0.9 }, // burning dumpster
  ];

  // ---- collision
  const boxes: Box[] = [];
  // shop: four walls (door gap in the south wall) + the things inside
  { const { x0, z0, x1, z1, h, t, door } = shop;
    boxes.push(B(x0, 0, z0, door[0], h, z0 + t), B(door[1], 0, z0, x1, h, z0 + t), B(door[0], 2.4, z0, door[1], h, z0 + t)); // south + lintel
    boxes.push(B(x0, 0, z1 - t, x1, h, z1), B(x0, 0, z0, x0 + t, h, z1), B(x1 - t, 0, z0, x1, h, z1));
    const I = shopIn;
    boxes.push(B(I.counter[0], 0, I.counter[1], I.counter[2], 1.0, I.counter[3]));
    for (const sh of I.shelves) boxes.push(B(sh[0], 0, sh[1], sh[2], 1.75, sh[3]));
    boxes.push(B(I.fridges[0], 0, I.fridges[1], I.fridges[2], 2.0, I.fridges[3]));
    boxes.push(B(I.table.x - I.table.w / 2, 0, I.table.z - I.table.l / 2, I.table.x + I.table.w / 2, 0.76, I.table.z + I.table.l / 2));
    for (const b of I.boxes) boxes.push(B(b.x - b.s / 2, 0, b.z - b.s / 2, b.x + b.s / 2, b.s, b.z + b.s / 2)); }
  for (const [x, z] of canopy.pillars) boxes.push(B(x - 0.28, 0, z - 0.28, x + 0.28, canopy.y, z + 0.28));
  // v1.185.0 (Dainis: "I can jump on the canopy but fall through"): the intact canopy is solid — its drawn slab is
  // 0.75 m thick (render/district/layout.ts), so you can run around on top of it
  boxes.push(B(canopy.x0, canopy.y, canopy.z0, canopy.breakX, canopy.y + CANOPY_TH, canopy.z1));
  for (const p of pumps) boxes.push(B(p.x - 0.42, 0, p.z - 0.26, p.x + 0.42, p.broken ? 1.0 : 1.75, p.z + 0.26));
  // the saucer: stepped boxes under its tilted disc (low on the west where it dug in)
  for (const [x0, x1, h] of [[65.6, 67.8, 1.2], [67.8, 70.5, 2.6], [70.5, 73.5, 4.2], [73.5, 77.8, 5.6]] as [number, number, number][])
    boxes.push(B(x0, 0, ufo.z - ufo.r * 0.8, x1, h, ufo.z + ufo.r * 0.82));
  // tent: west, east and north walls (south side open), the table and the floor boxes
  { const x0 = tent.x - tent.w / 2, x1 = tent.x + tent.w / 2, z0 = tent.z - tent.l / 2, z1 = tent.z + tent.l / 2, T = tent.t, tb = tent.table;
    boxes.push(B(x0, 0, z0, x0 + T, tent.h, z1), B(x1 - T, 0, z0, x1, tent.h, z1), B(x0, 0, z1 - T, x1, tent.h, z1));
    boxes.push(B(tb.x - tb.w / 2, 0, tb.z - tb.l / 2, tb.x + tb.w / 2, 0.76, tb.z + tb.l / 2));
    for (const b of tent.boxes) if (b.y === 0) boxes.push(B(b.x - b.s / 2, 0, b.z - b.s / 2, b.x + b.s / 2, b.s, b.z + b.s / 2)); }
  for (const t of tables) boxes.push(B(t.x - 0.95, 0, t.z - 0.45, t.x + 0.95, 0.8, t.z + 0.45));
  for (const g of generators) boxes.push(B(g.x - 0.55, 0, g.z - 0.4, g.x + 0.55, 0.75, g.z + 0.4));
  for (const c of crates) boxes.push(B(c.x - c.s / 2, 0, c.z - c.s / 2, c.x + c.s / 2, c.s, c.z + c.s / 2));
  for (const r of rub) if (r.s > 0.6) boxes.push(B(r.x - r.s * 0.6, 0, r.z - r.s * 0.6, r.x + r.s * 0.6, r.s * 0.7, r.z + r.s * 0.6));
  for (const v of vehicles) boxes.push(...vehicleBoxes(v));
  for (const p of props) boxes.push(...propBoxes(p));
  // tape: you can't walk or jump through it (use the openings), but shots and eyes go straight through (v1.180.0,
  // Dainis: it was an invisible wall for arrows)
  for (const [x0, z0, x1, z1] of tape) boxes.push(B(x0 - 0.08, 0, z0 - 0.08, x1 + 0.08, 2.6, z1 + 0.08, 'tape'));
  boxes.push(...camp.boxes);

  // ---- v1.182.0: the secret roof route (west wall, north end) + the solid roof
  // Each step rises ≤ 0.86 m (a jump lifts ~1.09 m), the gaps between them are small, and a 1.2 m lane stays free
  // between the steps and the cordon tape so nobody's way is blocked.
  const climb: ShopClimb = {
    cases: [{ x: 47.3, z: 40.05, w: 1.0, l: 0.75, h: 0.45, y: 0 }, { x: 47.3, z: 40.05, w: 0.92, l: 0.68, h: 0.43, y: 0.45 }], // FBI cases, top 0.88
    crates: [{ x: 47.45, z: 39.05, s: 0.9, y: 0 }, { x: 47.47, z: 39.05, s: 0.84, y: 0.9 }], // two crates, top 1.74
    units: [
      { kind: 'ac', x0: 47.1, z0: 37.4, x1: 48, z1: 38.5, y0: 1.98, y1: 2.6 }, // outdoor AC unit on brackets
      { kind: 'vent', x0: 47.25, z0: 36.3, x1: 48, z1: 37.2, y0: 2.86, y1: 3.45 }, // extractor fan box (the conduit runs into it)
      { kind: 'cab', x0: 47.3, z0: 35.2, x1: 48, z1: 36.1, y0: 3.72, y1: 4.3 }, // meter cabinet just under the parapet
    ],
  };
  const PARA = 0.45; // parapet (with its cap) above the roof
  const roof = {
    y: shop.h, parapet: PARA,
    ac: [[shop.x0 + 3, shop.z0 + 3, 1.4, 1.0, 0.8], [shop.x0 + 5.2, shop.z0 + 3.2, 1.0, 1.0, 0.6], [shop.x1 - 3, shop.z1 - 2.5, 1.6, 1.2, 0.9], [shop.x0 + 9, shop.z1 - 3, 0.6, 0.6, 1.0]] as [number, number, number, number, number][],
    crate: [shop.x1 - 2.2, shop.z0 + 2.0] as [number, number], // red crate in the south-east corner, behind the parapet
    loot: [v3(shop.x0 + 7.4, shop.h, shop.z0 + 5.6), v3(shop.x1 - 5.6, shop.h, shop.z1 - 1.4)],
  };
  { const { x0, z0, x1, z1, h } = shop;
    boxes.push(B(x0, h - 0.3, z0, x1, h, z1)); // roof slab: solid, you can walk on it
    const t = 0.3; // parapet all round (cap included)
    boxes.push(B(x0 - 0.1, h, z0 - 0.1, x1 + 0.1, h + PARA, z0 + t), B(x0 - 0.1, h, z1 - t, x1 + 0.1, h + PARA, z1 + 0.1));
    boxes.push(B(x0 - 0.1, h, z0 + t, x0 + t, h + PARA, z1 - t), B(x1 - t, h, z0 + t, x1 + 0.1, h + PARA, z1 - t));
    for (const [x, z, w, l, hh] of roof.ac) boxes.push(B(x - w / 2, h, z - l / 2, x + w / 2, h + hh, z + l / 2)); }
  for (const c of climb.cases) if (c.y === 0) boxes.push(B(c.x - c.w / 2, 0, c.z - c.l / 2, c.x + c.w / 2, climb.cases.filter((q) => Math.hypot(q.x - c.x, q.z - c.z) < 0.1).reduce((m, q) => Math.max(m, q.y + q.h), 0), c.z + c.l / 2));
  for (const c of climb.crates) boxes.push(B(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2));
  for (const u of climb.units) boxes.push(B(u.x0, u.y0, u.z0, u.x1, u.y1, u.z1));

  const scav = [v3(52, 0, 24.5), v3(56.5, 0, 36.3), v3(67.2, 0, 16.6), v3(74.6, 0, 33.2), v3(49.2, 0, 13.4)];
  // loot: around the camp + inside the shop (on the table, the counter, between the shelves)
  const loot = [v3(57.6, 0, 16.8), v3(62.8, 0, 12.4), v3(55.2, 0, 27.4), v3(51.0, 0.77, 36.6), v3(50.6, 1.01, 32.75), v3(58, 0, 36.3), v3(59.8, 0, 39.0), v3(50.8, 0, 34.2), v3(60.95, 0.77, 16.85)]; // last = on the tent table
  return {
    pad, shop, shopIn, canopy, islands, pumps, ufo, vehicles, tent, tables, floods, generators, crates, props, tape, camp, rubble: rub, fires,
    area: { min: v3(pad[0], 0, pad[1]), max: v3(pad[2], 0, pad[3]) }, scav, loot, cases, boxes, climb, roof,
  };
}
