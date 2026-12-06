// Map data types + the raid map built from the user's layout sketch (360 × 450 units, north at the top).
// Pure collision/gameplay data: the renderer builds meshes from it and a future server can load it unchanged.
import { V3, v3 } from './math';
import { isFree } from './physics';

export type BoxKind =
  | 'floor' | 'wall' | 'building' | 'house' | 'roof' | 'shelf' | 'crate' | 'counter' | 'pallet' | 'freezer'
  | 'container' | 'shipping' | 'barrier' | 'berm' | 'car' | 'bed' | 'rack' | 'extractWall' | 'bunker';
export type LootTier = 'low' | 'mid' | 'high';
export type Side = 'north' | 'south';
export interface Box { min: V3; max: V3; kind: BoxKind }
export interface SpawnPoint { slot: number; name: string; side: Side; pos: V3; yaw: number }
export interface ExtractPoint {
  id: string; // 'A' | 'B' | 'C' | 'D'
  type: 'standard' | 'bunker'; // looked up in EXTRACT_TYPES (config) for timing + requirements
  side: Side;
  min: V3; max: V3; // rectangular zone (y range = standing room)
}
export interface Area { name: string; min: V3; max: V3; tier: LootTier }
export interface Road { pts: [number, number][]; width: number }
export type AnchorKind = 'scavenger' | 'bandit' | 'elite' | 'miniboss' | 'boss';
export interface AiAnchor { kind: AnchorKind; pos: V3; area: string }
export interface Territory { center: V3; radius: number }
export interface MapData {
  name: string;
  size: { w: number; d: number }; // metres, centred on 0,0
  boxes: Box[];
  spawns: SpawnPoint[];
  extracts: ExtractPoint[];
  areas: Area[]; // named buildings (minimap labels)
  roads: Road[]; // visual only
  containers: { pos: V3; box: Box; tier: LootTier }[];
  lootPoints: { pos: V3; tier: LootTier }[];
  targetSpawn: { pos: V3; yaw: number };
  /** Where enemies may spawn (from the enemy layout sketch). Positions are randomised around these. */
  aiAnchors: AiAnchor[];
  /** Named guard areas: 'market' (boss + elites), 'shop', 'warehouse' (mini-bosses). */
  territories: Record<string, Territory>;
  /** Cover spots bosses can fall back to (inside their territory). */
  coverPoints: V3[];
}

// ---- Sketch → world conversion -------------------------------------------------------------
const S = 0.45; // metres per sketch unit
const SW = 360, SH = 450;
const X = (u: number) => (u - SW / 2) * S;
const Z = (v: number) => (SH / 2 - v) * S; // sketch y grows south, world z grows north

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: BoxKind): Box => ({
  min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
  max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)),
  kind,
});
/** Box from a sketch rectangle (u0,v0)-(u1,v1). */
const sbox = (u0: number, v0: number, u1: number, v1: number, h: number, kind: BoxKind, y0 = 0) => box(X(u0), y0, Z(v0), X(u1), y0 + h, Z(v1), kind);

/** Straight wall from (a) to (b) along one axis, with door gaps [centre, width] and lintels above doors. */
function wall(axis: 'x' | 'z', fixed: number, a: number, b: number, gaps: [number, number][], t: number, h: number, kind: BoxKind, doorH = 2.6): Box[] {
  const lo = Math.min(a, b), hi = Math.max(a, b), out: Box[] = [];
  const g = gaps.map(([c, w]) => [c - w / 2, c + w / 2]).sort((p, q) => p[0] - q[0]);
  let cur = lo;
  const seg = (s: number, e: number, y0: number, y1: number) => {
    if (e - s < 0.05 || y1 - y0 < 0.05) return;
    out.push(axis === 'x' ? box(s, y0, fixed - t / 2, e, y1, fixed + t / 2, kind) : box(fixed - t / 2, y0, s, fixed + t / 2, y1, e, kind));
  };
  for (const [s, e] of g) { seg(cur, s, 0, h); seg(s, e, doorH, h); cur = e; }
  seg(cur, hi, 0, h);
  return out;
}

type DoorSide = 'n' | 's' | 'e' | 'w';
interface BuildingSpec {
  name: string; rect: [number, number, number, number]; h: number; tier: LootTier; kind?: BoxKind;
  doors: [DoorSide, number, number][]; // side, position 0..1 along the wall (west→east / south→north), width m
  inside?: [number, number, number, number, number, BoxKind][]; // fx0, fz0, fx1, fz1, height, kind (fractions of the interior)
  containers?: [number, number][]; // fractions
  lootGrid?: number; // spacing of floor loot candidates (m)
}

export function buildRaidMap(): MapData {
  const boxes: Box[] = [];
  const areas: Area[] = [];
  const containers: MapData['containers'] = [];
  const loot: MapData['lootPoints'] = [];
  const coverPoints: V3[] = [];
  const W = SW * S, D = SH * S;

  // Ground + perimeter fence (open sky, no global ceiling).
  boxes.push(box(-W / 2 - 2, -1, -D / 2 - 2, W / 2 + 2, 0, D / 2 + 2, 'floor'));
  const PT = 1, PH = 4.5;
  boxes.push(box(-W / 2 - PT, 0, D / 2, W / 2 + PT, PH, D / 2 + PT, 'wall'));
  boxes.push(box(-W / 2 - PT, 0, -D / 2 - PT, W / 2 + PT, PH, -D / 2, 'wall'));
  boxes.push(box(-W / 2 - PT, 0, -D / 2, -W / 2, PH, D / 2, 'wall'));
  boxes.push(box(W / 2, 0, -D / 2, W / 2 + PT, PH, D / 2, 'wall'));

  // ---- Buildings ---------------------------------------------------------------------------
  const B = (spec: BuildingSpec) => {
    const [u0, v0, u1, v1] = spec.rect;
    const x0 = X(u0), x1 = X(u1), z0 = Z(v1), z1 = Z(v0), t = 0.4, h = spec.h, kind = spec.kind ?? 'building';
    const gaps = (side: DoorSide) => spec.doors.filter((d) => d[0] === side).map(([, f, w]) => (side === 'n' || side === 's' ? [x0 + (x1 - x0) * f, w] : [z0 + (z1 - z0) * f, w]) as [number, number]);
    boxes.push(...wall('x', z1, x0, x1, gaps('n'), t, h, kind));
    boxes.push(...wall('x', z0, x0, x1, gaps('s'), t, h, kind));
    boxes.push(...wall('z', x0, z0, z1, gaps('w'), t, h, kind));
    boxes.push(...wall('z', x1, z0, z1, gaps('e'), t, h, kind));
    boxes.push(box(x0 - 0.3, h, z0 - 0.3, x1 + 0.3, h + 0.35, z1 + 0.3, 'roof'));
    areas.push({ name: spec.name, min: v3(x0, 0, z0), max: v3(x1, h, z1), tier: spec.tier });
    const fx = (f: number) => x0 + 0.6 + (x1 - x0 - 1.2) * f, fz = (f: number) => z0 + 0.6 + (z1 - z0 - 1.2) * f;
    for (const [a, b, c, d, hh, k] of spec.inside ?? []) {
      const bx = box(fx(a), 0, fz(b), fx(c), hh, fz(d), k);
      boxes.push(bx);
      if (hh <= 1.3) loot.push({ pos: v3((bx.min.x + bx.max.x) / 2, hh, (bx.min.z + bx.max.z) / 2), tier: spec.tier }); // on top of benches/beds
    }
    for (const [a, b] of spec.containers ?? []) addContainer(fx(a), fz(b), spec.tier);
    const step = spec.lootGrid ?? 4.5;
    for (let x = x0 + 1.5; x < x1 - 1.2; x += step) for (let z = z0 + 1.5; z < z1 - 1.2; z += step) loot.push({ pos: v3(x, 0, z), tier: spec.tier });
  };
  const addContainer = (x: number, z: number, tier: LootTier) => {
    const b = box(x - 0.6, 0, z - 0.4, x + 0.6, 0.8, z + 0.4, 'container');
    boxes.push(b);
    containers.push({ pos: v3(x, 0.8, z), box: b, tier });
  };

  // Houses: three small houses with alleys between them (low tier).
  for (const [a, b] of [[78, 100], [106, 128], [134, 156]]) {
    B({ name: 'Houses', rect: [a, 110, b, 158], h: 3.2, tier: 'low', kind: 'house',
      doors: [['n', 0.5, 1.6], ['s', 0.35, 1.6]],
      inside: [[0, 0.45, 0.45, 0.5, 2.6, 'house'], [0.15, 0.85, 0.45, 1, 0.8, 'bed'], [0.6, 0, 1, 0.12, 0.9, 'counter']],
      containers: [[0.85, 0.75]], lootGrid: 3.5 });
  }
  areas.splice(areas.length - 3, 3, { name: 'Houses', min: v3(X(78), 0, Z(158)), max: v3(X(156), 3.2, Z(110)), tier: 'low' });

  B({ name: 'Garage', rect: [211, 110, 285, 158], h: 5, tier: 'mid',
    doors: [['s', 0.3, 6], ['w', 0.5, 3], ['n', 0.7, 3], ['e', 0.4, 3]],
    inside: [[0.12, 0.35, 0.32, 0.65, 1.6, 'car'], [0.55, 0.35, 0.75, 0.65, 1.6, 'car'], [0.05, 0.9, 0.45, 1, 1.0, 'counter'], [0.88, 0.1, 1, 0.5, 2.2, 'rack']],
    containers: [[0.5, 0.92], [0.95, 0.75]] });

  B({ name: 'Shop', rect: [28, 181, 94, 256], h: 4.5, tier: 'mid',
    doors: [['e', 0.48, 3], ['n', 0.5, 3], ['s', 0.4, 3], ['w', 0.6, 2.5]],
    inside: [[0.15, 0.2, 0.25, 0.75, 2, 'shelf'], [0.45, 0.2, 0.55, 0.75, 2, 'shelf'], [0.75, 0.2, 0.85, 0.75, 2, 'shelf'], [0.3, 0.88, 0.7, 0.95, 1, 'counter']],
    containers: [[0.05, 0.05], [0.95, 0.95]] });

  B({ name: 'Warehouse', rect: [267, 181, 333, 256], h: 7, tier: 'mid',
    doors: [['w', 0.52, 3.5], ['n', 0.4, 4], ['s', 0.6, 5], ['e', 0.5, 3]],
    inside: [[0.12, 0.15, 0.3, 0.3, 1.8, 'pallet'], [0.62, 0.15, 0.8, 0.3, 1.8, 'pallet'], [0.12, 0.65, 0.3, 0.8, 1.8, 'pallet'],
      [0.62, 0.65, 0.8, 0.8, 1.8, 'pallet'], [0.42, 0.4, 0.5, 0.6, 3, 'rack'], [0.9, 0.3, 1, 0.7, 3, 'rack']],
    containers: [[0.38, 0.1], [0.7, 0.9], [0.05, 0.45]] });

  // Main market: central high-value building.
  const mk: BuildingSpec = { name: 'Main market', rect: [127, 183, 232, 256], h: 5.5, tier: 'high',
    doors: [['w', 0.5, 3], ['e', 0.5, 3], ['n', 0.3, 3], ['n', 0.7, 3], ['s', 0.5, 6], ['s', 0.2, 3]],
    inside: [], containers: [[0.1, 0.95], [0.4, 0.95], [0.6, 0.95], [0.9, 0.95], [0.5, 0.05]], lootGrid: 6 };
  B(mk);
  {
    const x0 = X(127), x1 = X(232), z0 = Z(256), z1 = Z(183);
    // Storage room along the north wall (two openings).
    boxes.push(...wall('x', z1 - 4.2, x0, x1, [[-8, 2.4], [8, 2.4]], 0.3, 5.5, 'building'));
    // Shelf aisles with ledges (loot sits on them), split by a cross-aisle.
    // Central arena for the boss fight: no shelves at x=±4, four pillars + low barriers for cover.
    for (const x of [-16, -10, 10, 16]) for (const [za, zb] of [[z0 + 9, z0 + 15.5], [z0 + 17.5, z1 - 6]]) {
      const zc = (za + zb) / 2, L = zb - za;
      boxes.push(box(x - 0.35, 0, zc - L / 2, x + 0.35, 2.2, zc + L / 2, 'shelf'));
      boxes.push(box(x - 0.75, 0, zc - L / 2, x + 0.75, 0.35, zc + L / 2, 'shelf'));
      boxes.push(box(x - 0.75, 1.0, zc - L / 2, x + 0.75, 1.08, zc + L / 2, 'shelf'));
      for (let z = za + 1; z < zb; z += 2.2) for (const s of [-1, 1]) loot.push({ pos: v3(x + s * 0.55, 0.35, z), tier: 'high' }, { pos: v3(x + s * 0.55, 1.08, z + 1.1), tier: 'high' });
    }
    // Checkouts near the main entrance.
    for (const x of [-12, 12]) { boxes.push(box(x - 0.5, 0, z0 + 4, x + 0.5, 1, z0 + 6.4, 'counter')); loot.push({ pos: v3(x, 1, z0 + 5.2), tier: 'high' }); }
    for (const [px, pz] of [[-5, z0 + 11], [5, z0 + 11], [-5, z0 + 23], [5, z0 + 23]]) boxes.push(box(px - 0.65, 0, pz - 0.65, px + 0.65, 5.5, pz + 0.65, 'berm'));
    boxes.push(box(-1.4, 0, z0 + 7, 1.4, 1.1, z0 + 7.6, 'barrier'));
    boxes.push(box(-1.4, 0, z1 - 7.6, 1.4, 1.1, z1 - 7, 'barrier'));
    for (const [px, pz] of [[-5, z0 + 11], [5, z0 + 11], [-5, z0 + 23], [5, z0 + 23]]) for (const [dx, dz] of [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) coverPoints.push(v3(px + dx, 0, pz + dz));
    for (const x of [-10, 10]) for (const z of [z0 + 8, z1 - 5]) coverPoints.push(v3(x, 0, z));
  }

  B({ name: 'Workshop', rect: [79, 291, 154, 340], h: 4, tier: 'mid',
    doors: [['n', 0.3, 3], ['e', 0.5, 3], ['s', 0.6, 3]],
    inside: [[0.05, 0.85, 0.5, 1, 1, 'counter'], [0.6, 0.3, 0.75, 0.7, 1, 'counter'], [0.9, 0.05, 1, 0.45, 2.2, 'rack'], [0.15, 0.2, 0.35, 0.45, 1.6, 'crate']],
    containers: [[0.55, 0.92], [0.05, 0.1]] });

  B({ name: 'Medical', rect: [211, 291, 285, 340], h: 4, tier: 'mid',
    doors: [['n', 0.6, 3], ['w', 0.5, 3], ['s', 0.4, 3]],
    inside: [[0.1, 0.65, 0.25, 0.95, 0.6, 'bed'], [0.35, 0.65, 0.5, 0.95, 0.6, 'bed'], [0.6, 0.65, 0.75, 0.95, 0.6, 'bed'],
      [0.88, 0.1, 1, 0.55, 1.9, 'rack'], [0.15, 0.1, 0.45, 0.2, 1, 'counter']],
    containers: [[0.95, 0.85], [0.6, 0.1]] });

  // Covered passages: roof on pillars with broken half-walls (cover, several exits).
  const passage = (u0: number, u1: number, v0: number, v1: number) => {
    const x0 = X(u0), x1 = X(u1), z0 = Z(v1), z1 = Z(v0);
    boxes.push(box(x0, 3.1, z0, x1, 3.4, z1, 'roof'));
    for (const x of [x0 + 0.3, (x0 + x1) / 2, x1 - 0.3]) for (const z of [z0 + 0.3, z1 - 0.3]) boxes.push(box(x - 0.25, 0, z - 0.25, x + 0.25, 3.1, z + 0.25, 'berm'));
    for (const z of [z0 + 0.3, z1 - 0.3]) boxes.push(...wall('x', z, x0 + 0.6, x1 - 0.6, [[(x0 + x1) / 2 - 3, 2], [(x0 + x1) / 2 + 3, 2]], 0.3, 1.1, 'barrier'));
  };
  passage(94, 127, 211, 228);
  passage(232, 267, 211, 228);

  // ---- Small loot caches (green circles) ---------------------------------------------------
  const caches: [number, number][] = [[35, 108], [325, 108], [40, 300], [320, 300], [112, 175], [245, 175], [111, 267], [245, 267],
    [178, 286], [178, 161], [20, 155], [340, 155], [20, 280], [340, 280]];
  caches.forEach(([u, v], i) => {
    const x = X(u), z = Z(v);
    boxes.push(box(x - 2.2, 0, z - 0.5, x - 1.2, 1, z + 0.5, 'crate'));
    boxes.push(box(x + 1.0, 0, z + 0.6, x + 2.4, 1.4, z + 2.0, 'crate'));
    if (i % 2 === 0) addContainer(x + 0.2, z - 1.6, 'low');
    loot.push({ pos: v3(x, 0, z), tier: 'low' }, { pos: v3(x - 1.7, 1, z), tier: 'low' }, { pos: v3(x + 0.4, 0, z + 2.6), tier: 'low' });
  });

  // ---- Outdoor cover: shipping containers + low concrete barriers ---------------------------
  const ship: [number, number, 'h' | 'v'][] = [[150, 92, 'h'], [214, 92, 'h'], [64, 168, 'v'], [296, 168, 'v'], [14, 220, 'v'], [346, 220, 'v'],
    [62, 272, 'v'], [298, 272, 'v'], [150, 360, 'h'], [214, 360, 'h'], [196, 130, 'v'], [164, 320, 'v']];
  for (const [u, v, o] of ship) {
    const x = X(u), z = Z(v), [hx, hz] = o === 'h' ? [3, 1.25] : [1.25, 3];
    boxes.push(box(x - hx, 0, z - hz, x + hx, 2.6, z + hz, 'shipping'));
  }
  for (const [u, v] of [[100, 100], [260, 100], [100, 352], [260, 352], [180, 112], [180, 340], [60, 225], [300, 225]]) {
    boxes.push(box(X(u) - 1.5, 0, Z(v) - 0.3, X(u) + 1.5, 1.0, Z(v) + 0.3, 'barrier'));
  }

  // ---- Spawns: three north, three south, separated by berms and shielded --------------------
  const spawns: SpawnPoint[] = [];
  const sp: [string, Side, number, number][] = [['N1', 'north', 35, 32], ['N2', 'north', 180, 32], ['N3', 'north', 325, 32],
    ['S1', 'south', 35, 418], ['S2', 'south', 180, 418], ['S3', 'south', 325, 418]];
  sp.forEach(([name, side, u, v], slot) => {
    const pos = v3(X(u), 0, Z(v));
    spawns.push({ slot, name, side, pos, yaw: side === 'north' ? Math.PI : 0 });
    const dz = side === 'north' ? -7 : 7; // shield wall in front of each spawn
    boxes.push(box(pos.x - 4, 0, pos.z + dz - 0.5, pos.x + 4, 2.8, pos.z + dz + 0.5, 'berm'));
  });
  for (const u of [120, 240]) {
    boxes.push(sbox(u - 1, 12, u + 1, 50, 4, 'berm')); // north spawn dividers
    boxes.push(sbox(u - 1, 400, u + 1, 438, 4, 'berm')); // south spawn dividers
  }

  // ---- Extractions (walls with diagonally offset entrances, as sketched) --------------------
  const extracts: ExtractPoint[] = [];
  const EXT: [string, 'standard' | 'bunker', Side, number, number][] = [['A', 'standard', 'north', 56, 49], ['B', 'bunker', 'north', 248, 49],
    ['C', 'standard', 'south', 56, 359], ['D', 'bunker', 'south', 248, 359]];
  for (const [id, type, side, u, v] of EXT) {
    const H = type === 'bunker' ? 3.4 : 3.2, k: BoxKind = 'extractWall';
    boxes.push(sbox(u, v - 1, u + 56, v + 1, H, k)); // north wall
    boxes.push(sbox(u, v + 41, u + 56, v + 43, H, k)); // south wall
    boxes.push(sbox(u - 1, v, u + 1, v + 13, H, k)); // west stub (entrance below it)
    boxes.push(sbox(u + 55, v + 29, u + 57, v + 42, H, k)); // east stub (entrance above it)
    // Cover blocks outside each entrance break long sightlines into the zone.
    boxes.push(sbox(u - 14, v + 10, u - 9, v + 44, 2.6, 'shipping'));
    boxes.push(sbox(u + 65, v + 3, u + 70, v + 31, 2.6, 'shipping'));
    // Inner baffles behind each entrance: you walk around either end, nobody sees straight in.
    boxes.push(sbox(u + 6, v + 17, u + 8, v + 38, 2.8, k));
    boxes.push(sbox(u + 48, v + 4, u + 50, v + 25, 2.8, k));
    if (type === 'bunker') {
      boxes.push(sbox(u - 1, v - 1, u + 57, v + 43, 0.4, 'bunker', H)); // concrete roof
      boxes.push(sbox(u + 24, v + 16, u + 32, v + 26, H, 'bunker')); // central pillar (cover inside)
    } else {
      boxes.push(sbox(u + 25, v + 17, u + 31, v + 25, 2.6, 'shipping')); // cover block inside the zone
    }
    extracts.push({ id, type, side, min: v3(X(u + 9), 0, Z(v + 34)), max: v3(X(u + 47), 3, Z(v + 8)) });
  }

  const roads: Road[] = [
    { pts: [[180, 15], [180, 110], [150, 165], [205, 240], [180, 340], [180, 435]].map(([u, v]) => [X(u), Z(v)]) as [number, number][], width: 20 * S },
    { pts: [[15, 220], [345, 220]].map(([u, v]) => [X(u), Z(v)]) as [number, number][], width: 20 * S },
    { pts: [[55, 100], [55, 160], [105, 210], [105, 280], [55, 345]].map(([u, v]) => [X(u), Z(v)]) as [number, number][], width: 11 * S },
    { pts: [[305, 100], [305, 160], [255, 210], [255, 280], [305, 345]].map(([u, v]) => [X(u), Z(v)]) as [number, number][], width: 11 * S },
  ];

  // Keep only loot points that are not inside geometry.
  const lootPoints = loot.filter((l) => isFree(v3(l.pos.x, l.pos.y + 0.02, l.pos.z), 0.12, 0.25, boxes));

  // ---- Enemy layout (from the enemy sketch) ------------------------------------------------
  const P = (u: number, v: number) => v3(X(u), 0, Z(v));
  const aiAnchors: AiAnchor[] = [
    ...[[35, 110], [325, 110], [35, 300], [325, 300], [115, 140], [248, 140], [115, 320], [248, 320], [175, 105], [175, 345]]
      .map(([u, v]) => ({ kind: 'scavenger' as const, pos: P(u, v), area: 'open' })),
    ...[[48, 204, 'shop'], [75, 248, 'shop'], [280, 204, 'warehouse'], [310, 248, 'warehouse'], [108, 274, 'workshop'], [252, 167, 'garage']]
      .map(([u, v, a]) => ({ kind: 'bandit' as const, pos: P(u as number, v as number), area: a as string })),
    ...[[139, 207], [221, 207], [139, 249], [221, 249]].map(([u, v]) => ({ kind: 'elite' as const, pos: P(u, v), area: 'market' })),
    { kind: 'miniboss', pos: P(60, 226), area: 'shop' },
    { kind: 'miniboss', pos: P(300, 226), area: 'warehouse' },
    { kind: 'boss', pos: P(180, 226), area: 'market' },
  ];
  const territories: Record<string, Territory> = {
    market: { center: P(180, 219.5), radius: 29 },
    shop: { center: P(61, 218.5), radius: 15 },
    warehouse: { center: P(300, 218.5), radius: 15 },
  };

  return {
    aiAnchors, territories, coverPoints,
    name: 'Supermarket district', size: { w: W, d: D }, boxes, spawns, extracts, areas, roads, containers, lootPoints,
    targetSpawn: { pos: v3(X(196), 0, Z(272)), yaw: 0 },
  };
}
