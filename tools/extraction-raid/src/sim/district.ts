// Outdoor district around the main warehouse (pure data, no Babylon): a road from the blocked tunnel in the west,
// around the warehouse past its main entrance, to the barricaded city street in the east; the supermarket car
// park in front of the entrance with pavements + kerbs, street lights and abandoned vehicles/props.
// mapData adds `boxes` (collision, kind 'prop') to the map; render/district draws everything from this spec.
import { v3 } from './math';
import type { Box } from './mapData';

/** [x0, z0, x1, z1] (x0 < x1, z0 < z1). */
export type R2 = [number, number, number, number];
export type VehicleKind = 'car' | 'van' | 'lorry' | 'suv' | 'tanker' | 'pickup' | 'tank';
/** v1.151.0: the cargo trucks ('van') are drawn this much bigger than modelled — about the army truck's size. */
export const TRUCK_K = 1.4;
export interface DVehicle { kind: VehicleKind; x: number; z: number; y?: number; yaw: number; color: [number, number, number]; cab?: [number, number, number]; flat?: number; smashed?: boolean; rust: number; /** suv without the FBI letters + light bar */ civil?: boolean; /** abandoned wreck: dirty, a flat tyre, a door left open (render only) */ wreck?: boolean; /** fixed body colour (index into the vehicle palette) */ pal?: number; /** tank: turret turned by this much (rad) */ gun?: number; /** v1.149.0: FBI markings + light bar (SUV), body darkened to this (0..1) */ fbi?: boolean; tint?: number; doorOpen?: boolean; hatchOpen?: boolean; /** scrap-yard hulk: parts missing (render only) */ stripped?: { wheels?: boolean; hood?: boolean; door?: boolean } }
export type PropKind = 'trolley' | 'trolleyRow' | 'trolleyDown' | 'bin' | 'dumpster' | 'jersey';
export interface DProp { kind: PropKind; x: number; z: number; yaw: number; n?: number; color?: [number, number, number] }
export interface DLamp { x: number; z: number; yaw: number; lean?: number }
export interface District {
  road: { rects: R2[]; centre: [number, number][]; width: number; entries: R2[]; crossing: R2; branches: [number, number][][] };
  lot: R2;
  /** Raised pavements (top at WALK_H) with kerbs. */
  walks: R2[];
  /** Stall line segments [x0, z0, x1, z1] (painted). */
  stalls: R2[];
  doorGap: R2;
  vehicles: DVehicle[];
  props: DProp[];
  lamps: DLamp[];
  /** v1.179.0 DUNGEON RECORD BOARD: a big billboard on the car park's south pavement, facing the shop (+z). */
  board: RecordBoard;
  boxes: Box[];
}
/** Billboard: panel x0..x1 at z (face on the +z side), from y0 to y1, on two legs at legX. */
export interface RecordBoard { x0: number; x1: number; z: number; y0: number; y1: number; legX: [number, number]; t: number }
/** Collision: two legs + the panel (high up: you walk under it, arrows hit it). */
export const boardBoxes = (b: RecordBoard): Box[] => [
  ...b.legX.map((x) => ({ min: v3(x - 0.17, 0, b.z - b.t - 0.36), max: v3(x + 0.17, b.y1 + 0.4, b.z - b.t + 0.01), kind: 'prop' as const })),
  { min: v3(b.x0 - 0.15, b.y0 - 0.45, b.z - b.t - 0.36), max: v3(b.x1 + 0.15, b.y1 + 0.4, b.z + 0.09), kind: 'prop' },
];

export const WALK_H = 0.12;
/** Vehicle footprints (half width, half length) and body heights. */
export const VEH = {
  car: { hw: 0.9, hl: 2.15, h: 1.45 },
  van: { hw: 0.97 * TRUCK_K, hl: 2.45 * TRUCK_K, h: 1.95 * TRUCK_K }, // the cargo truck model, drawn TRUCK_K× its modelled size
  lorry: { hw: 1.22, hl: 4.3, h: 3.5 },
  suv: { hw: 0.98, hl: 2.4, h: 1.85 },
  tanker: { hw: 1.25, hl: 4.7, h: 3.2 },
  pickup: { hw: 0.95, hl: 2.6, h: 1.8 },
  tank: { hw: 1.65, hl: 3.4, h: 1.55 }, // = sim/military TANK (hull; the turret box is added in vehicleBoxes)
} as const;
const PROP = { trolley: [0.29, 0.48, 1.0], bin: [0.3, 0.37, 1.1], dumpster: [0.95, 0.55, 1.35], jersey: [1.0, 0.3, 0.85], trolleyDown: [0.5, 0.48, 0.6] } as const;

/** a minus b: up to four rectangles. */
export function subR2(a: R2, b: R2): R2[] {
  if (b[0] >= a[2] || b[2] <= a[0] || b[1] >= a[3] || b[3] <= a[1]) return [a];
  const out: R2[] = [], z0 = Math.max(a[1], b[1]), z1 = Math.min(a[3], b[3]);
  if (b[1] > a[1]) out.push([a[0], a[1], a[2], b[1]]);
  if (b[3] < a[3]) out.push([a[0], b[3], a[2], a[3]]);
  if (b[0] > a[0]) out.push([a[0], z0, b[0], z1]);
  if (b[2] < a[2]) out.push([b[2], z0, a[2], z1]);
  return out;
}

/** Local (lx, lz) → world, yaw around y; local +z = nose / long axis. */
export const toWorld = (x: number, z: number, yaw: number, lx: number, lz: number): [number, number] =>
  [x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z - lx * Math.sin(yaw) + lz * Math.cos(yaw)];

/** AABB around a rotated rectangle (centre, half sizes, yaw), shrunk a little so it hugs the shape. */
function obb(x: number, z: number, hw: number, hl: number, yaw: number, y0: number, y1: number, shrink = 0.06): Box {
  const c = [[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]].map(([a, b]) => toWorld(x, z, yaw, a, b));
  const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]);
  return { min: v3(Math.min(...xs) + shrink, y0, Math.min(...zs) + shrink), max: v3(Math.max(...xs) - shrink, y1, Math.max(...zs) - shrink), kind: 'prop' };
}

/** Collision for a vehicle: slices along its length (a diagonal vehicle is not one big square). */
export function vehicleBoxes(v: DVehicle): Box[] {
  const d = VEH[v.kind], n = v.kind === 'lorry' || v.kind === 'tanker' ? 6 : 3, out: Box[] = [];
  const diag = Math.abs(Math.sin(2 * v.yaw)) > 0.2, k = diag ? n + 2 : n;
  for (let i = 0; i < k; i++) {
    const a = -d.hl + (2 * d.hl * i) / k, b = a + (2 * d.hl) / k, mid = (a + b) / 2;
    const f = (mid + d.hl) / (2 * d.hl); // 0 = rear, 1 = nose
    let h: number = d.h;
    if (v.kind === 'car') h = f < 0.22 ? 1.0 : f > 0.75 ? 0.95 : d.h;
    if (v.kind === 'lorry') h = f > 0.9 ? 2.1 : d.h; // v1.153.0: rounded truck model — bonnet in front of a full-height cab
    if (v.kind === 'suv') h = f > 0.8 ? 1.2 : d.h;
    if (v.kind === 'tanker') h = f > 0.9 ? 2.0 : d.h;
    if (v.kind === 'pickup') h = f < 0.42 ? 1.05 : f > 0.82 ? 1.15 : d.h;
    if (Math.abs(v.flat ?? 0) > 1) { // lying on its side: the roof points sideways, the body is 2·hw high
      const s = Math.sign(v.flat!), [cx, cz] = toWorld(v.x, v.z, v.yaw, -s * h / 2, mid);
      out.push(obb(cx, cz, h / 2, (b - a) / 2, v.yaw, 0, 2 * d.hw)); continue;
    }
    const [cx, cz] = toWorld(v.x, v.z, v.yaw, 0, mid);
    out.push(obb(cx, cz, d.hw, (b - a) / 2, v.yaw, 0, h));
  }
  if (v.kind === 'tank') { const [tx, tz] = toWorld(v.x, v.z, v.yaw, 0, -0.3), r = 1.15; out.push({ min: v3(tx - r, 1.55, tz - r), max: v3(tx + r, 2.35, tz + r), kind: 'prop' }); }
  return out;
}

export function propBoxes(p: DProp): Box[] {
  if (p.kind === 'trolleyRow') { const n = p.n ?? 3, hl = 0.48 + 0.17 * (n - 1); const [cx, cz] = toWorld(p.x, p.z, p.yaw, 0, -0.17 * (n - 1)); return [obb(cx, cz, 0.29, hl, p.yaw, 0, 1.0)]; }
  const [hw, hl, h] = PROP[p.kind];
  return [obb(p.x, p.z, hw, hl, p.yaw, 0, h, 0.02)];
}
export const lampBox = (l: DLamp): Box => ({ min: v3(l.x - 0.14, 0, l.z - 0.14), max: v3(l.x + 0.14, 6.4, l.z + 0.14), kind: 'prop' });

/**
 * @param hw/hd   half size of the map
 * @param wh      main warehouse outer wall faces [x0, z0, x1, z1] and the x of the main door's centre
 */
export function buildDistrict(hw: number, wh: R2, doorX: number): District {
  const RW = 9, RZ = 2.3; // road width; the tunnel (west) and the city street (east) both meet the line at z = RZ
  const LX = 40; // x of the road legs going round the warehouse
  const SZ = -51.8; // z of the road along the front
  const NZ = 48, D2X = -7.4; // north branch: z of its east-west part, x where it meets Warehouse 2's gate
  const h = RW / 2, E = hw + 2; // roads run 2 m past the line to meet the outside roads
  const road: R2[] = [
    [-E, RZ - h, -LX + h, RZ + h], // west leg (from the tunnel)
    [-LX - h, SZ - h, -LX + h, RZ - h], // round the west side
    [-LX + h, SZ - h, LX - h, SZ + h], // along the front
    [LX - h, SZ - h, LX + h, RZ - h], // round the east side
    [LX - h, RZ - h, E, RZ + h], // east leg (to the city street)
    // north branch (v1.123.0, Dainis: a road to every area): up the east side past the crash site, then west to
    // Warehouse 2's gate (east fence at x = D2X)
    [LX - h, RZ + h, LX + h, NZ - h], [D2X, NZ - h, LX + h, NZ + h],
  ];
  const branches: [number, number][][] = [[[LX, RZ + h], [LX, NZ], [D2X, NZ]]];
  const centre: [number, number][] = [[-E, RZ], [-LX, RZ], [-LX, SZ], [LX, SZ], [LX, RZ], [E, RZ]];
  const IN = LX - h - 2; // inner pavement edge (x) = 33.5
  const fz = wh[1], lotN = fz - 2.3, lotS = SZ + h + 2; // car park between the front walk and the inner pavement
  const lot: R2 = [-IN, lotS, IN, lotN];
  const entries: R2[] = [[-22, SZ + h, -16, lotS], [16, SZ + h, 22, lotS],
    // driveways from the road into every area (asphalt over the pavement + grass between)
    [50.5, -6, 55.5, RZ - h], [64, -6, 69, RZ - h], [LX + h, -30, 48, -25], // garage: north drive, bay gate, west gate
    [-49, -33.2, -LX - h, -26.8], // Warehouse 1 gate
    [-62, RZ + h, -56, 14], // military main gate
    [LX + h, 23.1, 46, 28.9], [59.5, RZ + h, 65.5, 11], // crash site: west + south gaps in the cordon
    [-47.5, -57, -LX - h, -50], // construction site gate
  ];
  const walks: R2[] = [
    [-IN, lotN, IN, fz], // walkway along the shop front
    [-LX + h, lotS, -IN, RZ + h + 2], [IN, lotS, LX - h, RZ + h + 2], // inner pavements of the side legs
    [-LX + h, SZ + h, -22, lotS], [-16, SZ + h, 16, lotS], [22, SZ + h, LX - h, lotS], // inner pavement of the front road (gaps = entries)
    [-hw, RZ + h, -LX + h, RZ + h + 2], [LX - h, RZ + h, hw, RZ + h + 2], // north side of the west / east legs
    [-hw, RZ - h - 2, -LX - h, RZ - h], [LX + h, RZ - h - 2, hw, RZ - h], // south side of the west / east legs
    [-LX - h - 2, SZ - h - 2, -LX - h, RZ - h - 2], [LX + h, SZ - h - 2, LX + h + 2, RZ - h - 2], // outer side of the corners
    [-LX - h, SZ - h - 2, LX + h, SZ - h], // south side of the front road
    [-IN, -15.6, wh[0], -12.4], [wh[2], -15.6, IN, -12.4], // paths from the side doors to the road
    [IN, RZ + h + 2, LX - h, NZ - h], [D2X, NZ - h - 2, IN, NZ - h], [D2X, NZ + h, LX + h + 2, NZ + h + 2], // north branch
  ];
  // pavements stop where a road or a driveway crosses them
  const cutters = [...road, ...entries];
  let cut = walks;
  for (const c of cutters) cut = cut.flatMap((w) => subR2(w, c));
  walks.length = 0; walks.push(...cut.filter((w) => w[2] - w[0] > 0.3 && w[3] - w[1] > 0.3));
  // Stalls: north row nose-in to the shop (gap in front of the door), aisle, south row facing it.
  const S = 2.6, sl = 5, stalls: R2[] = [];
  const doorGap: R2 = [doorX - 3.6, lotN - sl, doorX + 3.6, lotN];
  for (const side of [-1, 1]) for (let k = 0; k <= 11; k++) {
    const x = doorX + side * (3.6 + k * S);
    if (Math.abs(x) > IN - 0.6) continue;
    stalls.push([x - 0.06, lotN - sl, x + 0.06, lotN - 0.15]);
  }
  for (let x = -IN + 1; x <= IN - 0.9; x += S) {
    if (entries.some((e) => x > e[0] - 1.4 && x < e[2] + 1.4)) continue; // keep the driveways clear
    stalls.push([x - 0.06, lotS + 0.15, x + 0.06, lotS + sl]);
  }
  const crossing: R2 = [doorX - 1.6, SZ - h, doorX + 1.6, SZ + h];

  // Abandoned vehicles: some neatly parked, most left crooked or across lines (evacuation).
  const vehicles: DVehicle[] = [
    { kind: 'van', x: doorX - 13.0, z: lotN - 2.55, yaw: 0, color: [0.82, 0.8, 0.74], rust: 0.5 },
    { kind: 'car', x: doorX + 15.2, z: lotN - 2.7, yaw: 0.38, color: [0.62, 0.22, 0.2], rust: 0.7, smashed: true },
    { kind: 'van', x: -19.5, z: lotN - 10.2, yaw: 1.22, color: [0.32, 0.42, 0.55], rust: 0.4 },
    { kind: 'car', x: 11.5, z: lotS + 2.4, yaw: 2.55, color: [0.35, 0.47, 0.36], rust: 0.6, flat: 0.06 },
    { kind: 'car', x: -9.5, z: SZ + 0.6, yaw: 1.33, color: [0.45, 0.45, 0.47], rust: 1, smashed: true, flat: -0.07 },
    { kind: 'van', x: -LX + 0.8, z: -23, yaw: 0.22, color: [0.8, 0.6, 0.32], rust: 0.55 },
    // v1.153.0 (Dainis: "nothing covers the main door — campers see you come out"): the lorry stands across the car park in front of it
    { kind: 'lorry', x: doorX + 1.2, z: lotN - 7.6, yaw: Math.PI / 2 + 0.08, color: [0.86, 0.86, 0.82], cab: [0.6, 0.18, 0.15], rust: 0.45 },
    // v1.139.0 (Dainis: "more abandoned cars, different ones, a barricade made of cars"): more cars left in the car
    // park and on the roads, and two road blocks (cars + barriers) that still leave a way through
    { kind: 'car', x: -24.6, z: lotN - 2.6, yaw: 0.12, color: [0.36, 0.52, 0.72], rust: 0.6, wreck: true },
    { kind: 'tank', x: 24.6, z: lotN - 7.4, yaw: 1.95, gun: 0.45, color: [0.5, 0.7, 0.3], rust: 0 }, // v1.148.0: was a grey SUV
    { kind: 'pickup', x: LX + 1.6, z: -19.5, yaw: 0.12, color: [0.42, 0.56, 0.36], rust: 0.8, wreck: true, flat: 0.05 },
    { kind: 'car', x: -63.5, z: RZ + 2.2, yaw: 1.72, color: [0.86, 0.84, 0.78], rust: 0.7, wreck: true, smashed: true },
    { kind: 'van', x: 16, z: NZ + 1.4, yaw: 1.66, color: [0.38, 0.5, 0.62], rust: 0.6, wreck: true, smashed: true, flat: Math.PI / 2 }, // tipped over on its side
    { kind: 'pickup', x: 73.5, z: RZ + 2.0, yaw: -1.85, color: [0.7, 0.42, 0.3], rust: 0.9, wreck: true, flat: -0.05 },
    { kind: 'car', x: LX - 1.0, z: 18, yaw: 0.18, color: [0.55, 0.6, 0.48], rust: 0.8, wreck: true, flat: 0.06 },
    // road block 1: north branch (two cars across, a barrier, a gap by the east kerb)
    { kind: 'car', x: LX - 2.1, z: 31.0, yaw: Math.PI / 2 - 0.16, color: [0.7, 0.3, 0.26], rust: 0.8, wreck: true, smashed: true },
    // road block 2: west side road south of Warehouse 1's gate (van across, barrier, gap by the inner kerb)
    { kind: 'van', x: -LX - 1.3, z: -41.5, yaw: Math.PI / 2 + 0.12, color: [0.9, 0.88, 0.82], rust: 0.7, wreck: true },
  ];
  const props: DProp[] = [
    { kind: 'trolleyRow', x: doorX + 4.9, z: lotN - 1.2, yaw: Math.PI, n: 4 },
    { kind: 'trolley', x: doorX + 6.6, z: lotN - 7.2, yaw: 0.8 },
    { kind: 'trolleyDown', x: doorX - 6.2, z: lotS + 1.9, yaw: 2.0 },
    { kind: 'trolley', x: 29.8, z: lotN - 4.4, yaw: -0.5 },
    { kind: 'trolley', x: -14.8, z: SZ + 3.1, yaw: 1.2 },
    { kind: 'bin', x: doorX - 8.4, z: fz - 1.0, yaw: 0.05, color: [0.25, 0.4, 0.3] },
    { kind: 'bin', x: doorX - 9.3, z: fz - 1.05, yaw: -0.1, color: [0.28, 0.3, 0.33] },
    { kind: 'bin', x: doorX + 19.5, z: fz - 1.0, yaw: 0.25, color: [0.25, 0.4, 0.3] },
    { kind: 'dumpster', x: wh[0] - 3.4, z: -22.5, yaw: Math.PI / 2, color: [0.26, 0.38, 0.33] },
    { kind: 'dumpster', x: wh[2] + 3.4, z: -21.5, yaw: Math.PI / 2 + 0.1, color: [0.32, 0.36, 0.44] },
    { kind: 'jersey', x: -LX - 1.9, z: -9.5, yaw: 0.12 },
    { kind: 'jersey', x: -LX + 0.4, z: -9.9, yaw: -0.2 },
    { kind: 'jersey', x: -IN + 1.2, z: lotN - 9.2, yaw: Math.PI / 2 },
    { kind: 'jersey', x: -IN + 1.3, z: lotN - 11.6, yaw: Math.PI / 2 + 0.25 },
    { kind: 'jersey', x: LX + 1.6, z: -34, yaw: -0.35 },
    { kind: 'jersey', x: 36.5, z: SZ + 2.2, yaw: 0.6 },
    { kind: 'jersey', x: LX + 3.0, z: 29.6, yaw: 0.1 }, { kind: 'jersey', x: LX - 2.4, z: 27.6, yaw: 0.25 },
    { kind: 'jersey', x: -LX + 2.8, z: -42.6, yaw: -0.15 }, { kind: 'jersey', x: -LX - 1.6, z: -38.6, yaw: 0.2 },
  ];
  const lamps: DLamp[] = [];
  for (const x of [-30, -11, 9, 30]) lamps.push({ x, z: lotS - 1, yaw: Math.PI }); // over the front road, arm to the south
  for (const z of [-36, -18, 0]) { lamps.push({ x: -IN - 1, z, yaw: -Math.PI / 2 }); lamps.push({ x: IN + 1, z, yaw: Math.PI / 2, lean: z === -18 ? 0.09 : 0 }); }
  for (const x of [-52, -68]) lamps.push({ x, z: RZ + h + 1, yaw: Math.PI });
  for (const x of [52, 68]) lamps.push({ x, z: RZ + h + 1, yaw: Math.PI });
  for (const x of [-22, 22]) lamps.push({ x, z: SZ - h - 1, yaw: 0 });
  for (const z of [20, 34]) lamps.push({ x: IN + 1, z, yaw: Math.PI / 2 }); // north branch
  for (const x of [22, 4]) lamps.push({ x, z: NZ - h - 1, yaw: 0 });

  // v1.179.0 (Dainis: "a huge board in the game with the dungeon records"): faces the shop's main door across the car
  // park, on the 2 m pavement between the car park and the front road; you walk under it (panel from 2.5 m up).
  const bx = doorX - 5.8; // west of the lorry that shields the door, between two street lamps
  const board: RecordBoard = { x0: bx - 4.3, x1: bx + 4.3, z: lotS - 1.05, y0: 2.7, y1: 6.9, legX: [bx - 3.3, bx + 3.3], t: 0.3 };
  const boxes: Box[] = [...vehicles.flatMap(vehicleBoxes), ...props.flatMap(propBoxes), ...lamps.map(lampBox), ...boardBoxes(board)];
  return { road: { rects: road, centre, width: RW, entries, crossing, branches }, lot, walks, stalls, doorGap, vehicles, props, lamps, board, boxes };
}
