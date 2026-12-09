// Map data types + the raid map built from the user's layout sketch (360 × 450 units, north at the top).
// Pure collision/gameplay data: the renderer builds meshes from it and a future server can load it unchanged.
import { V3, v3 } from './math';
import type { Rarity } from './items';
import { isFree } from './physics';
import { buildCrashSite, CANOPY_TH, type CrashSite } from './crashSite';
import { buildConstruction, type Construction } from './construction';
import { buildHeliCrash, type HeliCrash } from './heliCrash';
import { buildPark } from './park';
import { buildRecreation } from './recreation';
import { buildVegetation, type Vegetation, PATHS } from './vegetation';
import { buildClutter, type Clutter } from './clutter';
import { buildOccupied, type Occupied } from './occupied';
import { buildGarage, GATE_N, GATE_W, type Garage } from './garage';
import { buildLocks, LOCK_MATS } from './locks';
import { buildMilitary, type Military } from './military';
import { buildDepot, type Depot } from './depot';
import { BUILD_RECTS } from './building';
/** Warehouse 2 = Warehouse 1 moved by this (yard x -37..-7.5, z 33..65). */
/** Wall-mounted unit on brackets (v1.185.0 roof routes): AC unit, fan box, cable box or meter cabinet. `dir` = which way is out from the wall. */
export interface WallUnit { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; kind: 'ac' | 'vent' | 'box' | 'cab'; wall: number; dir: number }
export interface WhProps { racks: [number, number, number, number, number][]; crates: { x: number; z: number; s: number; y: number }[]; boxes: Box[]; units: WallUnit[] }
export const DEPOT2_OFF = [41.5, 78] as const;
import { buildDistrict, type District } from './district';

export type BoxKind =
  | 'floor' | 'wall' | 'building' | 'house' | 'roof' | 'shelf' | 'crate' | 'counter' | 'pallet' | 'freezer'
  | 'container' | 'shipping' | 'barrier' | 'berm' | 'car' | 'bed' | 'rack' | 'extractWall' | 'bunker'
  /** dense foliage (a big bush): blocks sight (AI), not movement or shots */
  | 'foliage'
  /** see-through cordon tape (v1.180.0): blocks walking + jumping, NOT shots or sight */
  | 'tape'
  | 'stairs' | 'platform' | 'scaffold' | 'hidden' // hidden = collision only (inside the exit ramp), never drawn
  /** a piece a player built (sim/building): solid, shots + melee damage it */
  | 'build'
  | 'prop'; // outdoor district props (vehicles, lamp posts, bins, trolleys, barriers): collision only, drawn by render/district
export type LootTier = 'low' | 'mid' | 'high';
export type Side = 'north' | 'south';
import { rackBox } from './rack';
export { rackBox, rackShot } from './rack';
export interface Box {
  min: V3; max: V3; kind: BoxKind;
  /** v1.183.1: what shots hit inside this box (e.g. an open storage rack = uprights + shelves). Absent = the whole box. */
  shot?: { min: V3; max: V3 }[];
}


export interface SpawnPoint { slot: number; name: string; side: Side; pos: V3; yaw: number }
export interface ExtractPoint {
  id: string; // 'A' | 'B' | 'C' | 'D'
  type: 'standard' | 'bunker' | 'mountain'; // looked up in EXTRACT_TYPES (config) for timing + requirements
  /** spawns on this side may NOT use it; 'any' = open to everyone (v1.174.0) */
  side: Side | 'any';
  min: V3; max: V3; // rectangular zone (y range = standing room)
  /** not drawn in the world (no floor, no posts); still on the minimap */
  hidden?: boolean;
  /** only for players who permanently unlocked this (v1.175.0: 'ice_pick' = the Mountain climb) */
  needs?: string;
}
export interface Area { name: string; min: V3; max: V3; tier: LootTier }
export interface Road { pts: [number, number][]; width: number }
export type AnchorKind = 'scavenger' | 'bandit' | 'elite' | 'miniboss' | 'boss';
export interface AiAnchor { kind: AnchorKind; pos: V3; area: string }
export interface Rect { min: V3; max: V3 }
/** Guard area. With `rect` the area is that rectangle (minus `exclude`), otherwise a circle. */
export interface Territory { center: V3; radius: number; rect?: Rect; exclude?: Rect[];
  /** v1.180.0: how far (m) its enemies may chase a player OUTSIDE the area before giving up (0 / absent = never leave) */
  pursue?: number }
/** Inclined shipping container (visual): rises along +z from (z0, y0) to (z1, y1). Collision is in `boxes`. */
export interface Ramp { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; h: number }
export interface MapData {
  name: string;
  size: { w: number; d: number }; // metres, centred on 0,0
  boxes: Box[];
  spawns: SpawnPoint[];
  extracts: ExtractPoint[];
  areas: Area[]; // named buildings (minimap labels)
  roads: Road[]; // visual only
  /** Breakable crates / barrels (v1.122.0): the only place weapons + armour are found. pos = top centre (prompt),
   *  box = collision (removed when it breaks). Tier 'high' = red (3 hits), else yellow (2 hits). */
  containers: { pos: V3; box: Box; tier: LootTier; kind: 'crate' | 'barrel'; /** loot source if not the tier's (v1.148.0: 'cargo' = armour) */ source?: string }[];
  lootPoints: { pos: V3; tier: LootTier }[];
  targetSpawn: { pos: V3; yaw: number };
  /** Where enemies may spawn (from the enemy layout sketch). Positions are randomised around these. */
  aiAnchors: AiAnchor[];
  /** central park: gazebo, stone walls, flower beds (v1.129.0) */
  park: import('./park').Park;
  /** southern recreation area: court, playground, picnic shelter (v1.130.0) */
  rec: import('./recreation').Rec;
  /** Named guard areas: 'market' (boss + elites), 'shop', 'warehouse' (mini-bosses). */
  territories: Record<string, Territory>;
  /** Cover spots bosses can fall back to (inside their territory). */
  coverPoints: V3[];
  ramps: Ramp[];
  /** Areas used by tests / tools: the restricted storage zone and the boss chamber. */
  zones: Record<string, Rect>;
  /** Road, car park, pavements, vehicles and props around the main warehouse (drawn by render/district). */
  district: District;
  crash: CrashSite;
  /** Abandoned repair garage across the road from the crash site (area 4; render/garage). */
  garage: Garage;
  /** Cartoon-style storage depot (south-west; render/toon) — first building in the new bright look. */
  depot: Depot;
  /** Warehouse 2: the same cartoon depot north of the main warehouse, other racks/crates inside. */
  depot2: Depot;
  /** Main warehouse props in the cartoon style (storage racks along the shop walls, crates in three sizes). */
  whProps: WhProps;
  /** Abandoned military base in the north-west corner (extraction A on its helipad; render/military). */
  military: Military;
  /** Construction site in the south-west corner (where extraction C was; render/construction). */
  construction: Construction;
  heli?: HeliCrash;
  /** Trees (v1.125.0; render/vegetation). Trunk boxes are in `boxes`. */
  vegetation: Vegetation;
  /** Abandoned-city dressing (v1.139.0): cover groups (solid), litter, overgrowth on the buildings (render/clutter). */
  clutter: Clutter;
  /** v1.204.0: occupied-territory dressing (barricades, sandbags, scrap sheets, boarded windows, camps, crew paint) */
  occupied?: Occupied;
  /** Hidden dungeon entrances on this map (v1.162.0): a silent trigger, only for a player carrying the clue. */
  entrances?: DungeonEntrance[];
  /** Set on a dungeon map (v1.162.0): no extraction zones — killing every guard + the boss extracts you. */
  dungeon?: { id: string; guardTag: string; bossTag: string };
  /** The Abandoned Factory's layout (drawn by render/factory). */
  factory?: import('./factory').Factory;
  /** The Abandoned Sewers' layout (v1.165.0; drawn by render/sewers). */
  sewers?: import('./sewers').Sewers;
  /** The Abandoned Freezer's layout (v1.175.0; drawn by render/freezer). */
  freezer?: import('./freezer').Freezer;
  /** v1.219.0 locked places (petrol station shop, Warehouse 1, the garage yard): barriers you break / cut open. */
  locks?: import('./locks').Lock[];
  /** Building materials lying ready at the start of a raid (Dec 2026: next to the spawns + on the road by Warehouse 2). */
  materials?: { pos: V3; def: string; qty: number }[];
  /** TEST (Dec 2026): guns lying ready at the start (rolled with a full magazine) — next to the plank piles. */
  testGuns?: { pos: V3; def: string; rarity: Rarity }[];
  /** Rectangles the AI never walks into (v1.165.0: the sewer water channels). */
  aiBlock?: Rect[];
}
/** Hidden dungeon entrance: a rectangle at a standing height. `dungeon` = id in sim/dungeons DUNGEONS. */
export interface DungeonEntrance { dungeon: string; min: V3; max: V3;
  /** something drawn there (v1.165.0): 'manhole' = a round cover in the road at the trigger's centre */
  look?: 'manhole' | 'freezer' }
/** The Mountain climb extraction at the foot of the north cliff (v1.175.0): x range + south edge of the zone. */
export const MOUNTAIN = { x0: 40, x1: 48, z0: 95.6, rope: [41.6, 46.4] };
/** The frozen door inside the Mega Mart shop (v1.175.0): on the shop face of the divider wall, centre x, face z. */
export const FREEZER_DOOR = { x: -4.8, z: -6.15, w: 1.9, h: 2.45 };
/** The sewer manhole on the front road (v1.165.0): centre of the cover. */
export const MANHOLE = { x: -24, z: -54.2, r: 0.62 };

export function inTerritory(t: Territory, p: V3, margin = 0): boolean {
  if (!t.rect) return Math.hypot(p.x - t.center.x, p.z - t.center.z) <= t.radius + margin;
  const r = t.rect;
  if (p.x < r.min.x - margin || p.x > r.max.x + margin || p.z < r.min.z - margin || p.z > r.max.z + margin) return false;
  for (const e of t.exclude ?? []) if (p.x > e.min.x + margin && p.x < e.max.x - margin && p.z > e.min.z + margin && p.z < e.max.z - margin) return false; // margin = tolerance on every edge
  return true;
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

/** Straight wall from (a) to (b) along one axis, with openings [centre, width, bottom?, top?]: solid below `bottom`
 *  (a window sill) and above `top` (a lintel; default doorH). */
type Gap = [number, number] | [number, number, number, number];
function wall(axis: 'x' | 'z', fixed: number, a: number, b: number, gaps: Gap[], t: number, h: number, kind: BoxKind, doorH = 2.6): Box[] {
  const lo = Math.min(a, b), hi = Math.max(a, b), out: Box[] = [];
  const g = gaps.map(([c, w, y0, y1]) => [c - w / 2, c + w / 2, y0 ?? 0, y1 ?? doorH]).sort((p, q) => p[0] - q[0]);
  let cur = lo;
  const seg = (s: number, e: number, y0: number, y1: number) => {
    if (e - s < 0.05 || y1 - y0 < 0.05) return;
    out.push(axis === 'x' ? box(s, y0, fixed - t / 2, e, y1, fixed + t / 2, kind) : box(fixed - t / 2, y0, s, fixed + t / 2, y1, e, kind));
  };
  for (const [s, e, y0, y1] of g) { seg(cur, s, 0, h); seg(s, e, 0, y0); seg(s, e, y1, h); cur = e; }
  seg(cur, hi, 0, h);
  return out;
}

type DoorSide = 'n' | 's' | 'e' | 'w';
interface BuildingSpec {
  name: string; rect: [number, number, number, number]; h: number; tier: LootTier; kind?: BoxKind;
  doors: ([DoorSide, number, number] | [DoorSide, number, number, number, number])[]; // side, position 0..1 along the wall (west→east / south→north), width m [, sill, top]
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

  // Ground + boundary (open sky, no global ceiling). The boundary is INVISIBLE collision on the map edge;
  // what players see there is the surrounding city (cliff, apartment blocks, ruins, industry), drawn just
  // outside the line by render/surroundings. Tall enough that nothing can be jumped or thrown over.
  boxes.push(box(-W / 2 - 2, -1, -D / 2 - 2, W / 2 + 2, 0, D / 2 + 2, 'floor'));
  const PT = 1, PH = 30;
  boxes.push(box(-W / 2 - PT, 0, D / 2, W / 2 + PT, PH, D / 2 + PT, 'hidden'));
  boxes.push(box(-W / 2 - PT, 0, -D / 2 - PT, W / 2 + PT, PH, -D / 2, 'hidden'));
  boxes.push(box(-W / 2 - PT, 0, -D / 2, -W / 2, PH, D / 2, 'hidden'));
  boxes.push(box(W / 2, 0, -D / 2, W / 2 + PT, PH, D / 2, 'hidden'));

  // ---- Buildings ---------------------------------------------------------------------------
  const B = (spec: BuildingSpec) => {
    const [u0, v0, u1, v1] = spec.rect;
    const x0 = X(u0), x1 = X(u1), z0 = Z(v1), z1 = Z(v0), t = 0.4, h = spec.h, kind = spec.kind ?? 'building';
    const gaps = (side: DoorSide) => spec.doors.filter((d) => d[0] === side).map(([, f, w, y0, y1]) => {
      const c = side === 'n' || side === 's' ? x0 + (x1 - x0) * f : z0 + (z1 - z0) * f;
      return (y0 === undefined ? [c, w] : [c, w, y0, y1]) as Gap;
    });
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
  const addContainer = (x: number, z: number, tier: LootTier, y = 0, kind?: 'crate' | 'barrel', source?: string) => {
    // breakable crate (0.9 m cube) or barrel (0.72 × 1.05 m); which one is fixed by the spot
    const k = kind ?? ((Math.round(x * 7) + Math.round(z * 13)) & 1 ? 'barrel' : 'crate');
    const b = k === 'barrel' ? box(x - 0.36, y, z - 0.36, x + 0.36, y + 1.05, z + 0.36, 'container') : box(x - 0.45, y, z - 0.45, x + 0.45, y + 0.9, z + 0.45, 'container');
    boxes.push(b);
    containers.push({ pos: v3(x, b.max.y, z), box: b, tier, kind: k, ...(source ? { source } : {}) });
  };





  // Dec 2026 (Dainis): every other building (houses, garage, shop, side warehouse, workshop, medical) was removed —
  // only the main warehouse stands. Their bandit / mini-boss anchors still spawn enemies in the open there.

  // ---- Main warehouse (central, square): shop in front, one-way rear route, sealed boss chamber -------
  // Layout (north = up):            ┌───────────────── N wall ─────────────────┐  exit ramp pokes out
  //   storage rooms  │ boss chamber (ramp container in its west part, L-tunnel entrance in its SE)
  //   winding corridors / containers ─ strip ─ tunnel door
  //   ════ solid divider (window only above the stair platform) ════
  //   shop / retail area (main entrance south, side entrances west + east)
  const whProps: WhProps = { racks: [], crates: [], boxes: [], units: [] };
  const WH = 7; // wall height = roof height: every inner wall is sealed to the roof
  const wx0 = X(127), wx1 = X(232), wz0 = Z(287), wz1 = Z(183); // ≈ 47 × 47 m
  const DIV = -6; // divider wall between the shop and the restricted zone
  const SILL = 3.2; // stair platform height = drop into the restricted zone
  const sideF = (-14 - wz0) / (wz1 - wz0); // side doors at z = -14 (shop area)
  // Exit ramp (inclined container) in the west part of the boss chamber, rising north through the north wall.
  const RX = 6.42, RW = 2.44, RZ0 = 6.5, RZ1 = wz1 - 0.2, RY = 3.4, RH = 2.6, RN = 17;
  B({ name: 'Main market', rect: [127, 183, 232, 287], h: WH, tier: 'mid', lootGrid: 999,
    doors: [['s', 0.5, 6], ['w', sideF, 3], ['e', sideF, 3], ['n', (RX - wx0) / (wx1 - wx0), RW, RY, RY + 2.4]],
    inside: [], containers: [] });
  const wallX = (z: number, xa: number, xb: number, gaps: Gap[] = [], top = WH, k: BoxKind = 'building') => boxes.push(...wall('x', z, xa, xb, gaps, 0.3, top, k));
  const wallZ = (x: number, za: number, zb: number, gaps: Gap[] = [], top = WH, k: BoxKind = 'building') => boxes.push(...wall('z', x, za, zb, gaps, 0.3, top, k));
  const ix0 = wx0 + 0.2, ix1 = wx1 - 0.2, iz0 = wz0 + 0.2, iz1 = wz1 - 0.2; // inner faces of the outer walls
  const shipBox = (xa: number, za: number, xb: number, zb: number) => boxes.push(box(xa, 0, za, xb, 2.6, zb, 'shipping'));
  const crate = (x: number, z: number, w = 1.1, h = 1) => boxes.push(box(x - w / 2, 0, z - w / 2, x + w / 2, h, z + w / 2, 'crate'));

  // 1) Divider: solid to the roof, one window above the stair platform (sill = platform top).
  const PX0 = ix0, PX1 = -19.6; // platform x range
  wallX(DIV, ix0, ix1, [[(PX0 + PX1) / 2, PX1 - PX0, SILL, 5.8]]);

  // 2) Shop / retail area (z iz0..DIV): two shelf aisles in the middle, checkouts by the main entrance, pallets,
  //    cartoon storage racks along the walls + crates in three sizes (drawn by the toon kit, `whProps`).
  for (const x of [-4, 4]) {
    const za = -22, zb = -13, zc = (za + zb) / 2, L = zb - za;
    boxes.push(box(x - 0.35, 0, zc - L / 2, x + 0.35, 2.2, zc + L / 2, 'shelf'));
    boxes.push(box(x - 0.75, 0, zc - L / 2, x + 0.75, 0.35, zc + L / 2, 'shelf'));
    boxes.push(box(x - 0.75, 1.0, zc - L / 2, x + 0.75, 1.08, zc + L / 2, 'shelf'));
    for (let z = za + 1; z < zb; z += 2.2) for (const s of [-1, 1]) loot.push({ pos: v3(x + s * 0.55, 0.35, z), tier: 'mid' }, { pos: v3(x + s * 0.55, 1.08, z + 1.1), tier: 'mid' });
  }
  for (const x of [-9, 9]) { boxes.push(box(x - 0.5, 0, iz0 + 3, x + 0.5, 1, iz0 + 5.4, 'counter')); loot.push({ pos: v3(x, 1, iz0 + 4.2), tier: 'mid' }); }
  for (const [x, z] of [[-20, -24], [19, -24], [19, -9]]) { boxes.push(box(x - 1, 0, z - 1, x + 1, 1.4, z + 1, 'pallet')); loot.push({ pos: v3(x, 1.4, z), tier: 'mid' }); }
  addContainer(-21.5, -16, 'mid'); addContainer(21.3, -19, 'mid');
  {
    const RD = 0.85, RH2 = 2.5, [sx0, sz0, sx1, sz1] = [ix0 + 0.2, iz0 + 0.2, ix1 - 0.2, DIV - 0.35]; // 20 cm off the shop walls
    whProps.racks.push(
      [sx0, -25.4, sx0 + RD, -18.0, RH2], [sx1 - RD, -25.4, sx1, -18.0, RH2], [sx1 - RD, -11.6, sx1, -7.0, RH2], // west / east walls
      [-21.6, sz0, -12.6, sz0 + RD, RH2], [12.6, sz0, 21.6, sz0 + RD, RH2], // south wall, either side of the checkouts
      [2.0, sz1 - RD, 10.0, sz1, RH2], [12.5, sz1 - RD, 20.5, sz1, RH2]); // divider (shop side)
    const L = 1.5, M = 1.1, S = 0.8, put = (x: number, z: number, sz: number, on = 0) => whProps.crates.push({ x, z, s: sz, y: on });
    put(-21.6, -20.0, L); put(-21.7, -20.1, S, L); put(-14.5, -24.0, M); put(-13.25, -24.1, S);
    put(15.5, -10.5, L); put(16.95, -10.6, M); put(15.5, -10.5, M, L); put(8.0, -10.0, S); put(14.8, -24.2, M);
    // v1.179.0 (Dainis: "put something next to the freezer door to hide behind"): crates either side of its apron
    put(-7.6, -7.6, M); put(-7.55, -7.65, S, M); put(-1.8, -8.4, L); put(-0.55, -8.55, S);
    for (const [a, b, c, e, h] of whProps.racks) {
      whProps.boxes.push(rackBox([a, b, c, e, h]));
      const alongX = c - a > e - b, n = Math.max(1, Math.floor((alongX ? c - a : e - b) / 3));
      for (let k = 0; k < n; k++) for (const y of [0.24, h * 0.4 + 0.12]) {
        const u = (k + 0.5) / n, px = alongX ? a + (c - a) * u : (a + c) / 2, pz = alongX ? (b + e) / 2 : b + (e - b) * u;
        loot.push({ pos: v3(px, y, pz), tier: 'mid' });
      }
    }
    for (const c of whProps.crates) whProps.boxes.push(box(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2, 'prop'));
    boxes.push(...whProps.boxes);
    loot.push({ pos: v3(-21.6, L, -20.0 + 0.45), tier: 'mid' }, { pos: v3(15.5, L + M, -10.5), tier: 'mid' });
  }
  for (let x = -18; x <= 18; x += 6) for (const z of [-25, -10]) loot.push({ pos: v3(x, 0, z), tier: 'mid' });

  // 3) Broken stairs: up along the divider to the platform; steps 3 and 6 are missing (jump the gaps).
  boxes.push(box(PX0, 0, DIV - 3.4, PX1, SILL, DIV - 0.15, 'platform'));
  const SD = 1.1, SZ0 = DIV - 2.6;
  for (let k = 1; k <= 9; k++) {
    if (k === 3 || k === 6) continue; // broken
    const xa = PX1 + (9 - k) * SD;
    boxes.push(box(xa, 0, SZ0, xa + SD, (SILL / 10) * k, DIV - 0.15, 'stairs'));
  }
  loot.push({ pos: v3(-21.6, SILL, DIV - 2.5), tier: 'mid' });

  // 4) Restricted storage (z DIV..iz1, west of the chamber) — winding corridors, rooms and containers.
  //    Everything inside stays ≤ 1 m (crates) or ≥ 2.6 m (containers, walls): no way to climb back to the window.
  const CHX = 4, CHZ = 2; // boss chamber = x CHX..ix1, z CHZ..iz1
  wallZ(-15, DIV, 11); // west column (landing zone, going north)
  shipBox(ix0, 0, -18, 2.44); shipBox(-21, 6, -15.15, 8.44);
  crate(-17, -3); crate(-22.3, 4.2); crate(-16.2, 4.4, 1, 0.8);
  wallX(11, -15.15, -5); wallZ(-5, 11, iz1, [[13.7, 2.4]]); // storage room A (north-west)
  wallX(11, -5, CHX - 0.15, [[1.7, 2.4]]); // storage room B (north) → door south
  wallX(4.5, -10, CHX - 0.15); shipBox(-8, 7.5, -2, 9.94); // middle area with a long wall
  shipBox(-6, DIV + 0.15, -3.56, 0.5);
  shipBox(7, -0.6, 13, CHZ - 0.15); shipBox(15, DIV + 0.15, 21, -3.41); // strip along the chamber's south wall
  for (const [x, z] of [[-12, 13.5], [-9, 16.8], [-1.5, 15.5], [2.3, 17.3], [-12.5, 1.5], [-1, -3.5], [10, -4.6], [21.6, 0.3]]) crate(x, z);
  boxes.push(box(-13, 0, 17, -10, 1.4, 18.3, 'pallet')); boxes.push(box(-3.8, 0, 12.2, -1.8, 1.0, 13.4, 'pallet'));
  for (const [x, z] of [[-19.5, 17.5], [-7, 13], [3, 13.5], [-13.8, 6], [0.5, -1.5], [22.2, -4.6]] as [number, number][]) addContainer(x, z, 'high');
  // v1.154.0 (Dainis: "only containers and a few boxes"): tall storage racks (2.8 m — above the 2.6 m climb line, so still
  // no way back to the window) + single cartoon crates (≤ 1.1 m) along the route to the boss tunnel
  {
    const RH3 = 2.8, nR = whProps.racks.length, nC = whProps.crates.length;
    whProps.racks.push(
      [-18.6, 17.65, -14.2, 18.5, RH3], [ix0 + 0.2, 11.6, ix0 + 1.05, 16.0, RH3], // room A: north + west walls
      [-4.6, 17.85, 0.4, 18.5, RH3], // room B: north wall
      [-2.5, 3.45, 3.4, 4.3, RH3], // middle: against the long wall
      [13.4, 1.0, 17.4, 1.83, RH3]); // strip: against the chamber's south wall, by the tunnel
    for (const [x, z, sz] of [[-19.2, 10.1, 1.1], [12.3, -4.9, 1.1], [-10.2, 9.9, 0.8], [-16.4, 13.6, 0.8], [6.2, -4.9, 0.8]] as [number, number, number][])
      whProps.crates.push({ x, z, s: sz, y: 0 });
    for (const [a, b, c, e, h] of whProps.racks.slice(nR)) {
      const r = rackBox([a, b, c, e, h]); whProps.boxes.push(r); boxes.push(r);
      const alongX = c - a > e - b, n = Math.max(1, Math.floor((alongX ? c - a : e - b) / 2.2));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n, px = alongX ? a + (c - a) * u : (a + c) / 2, pz = alongX ? (b + e) / 2 : b + (e - b) * u;
        loot.push({ pos: v3(px, k % 2 ? 1.24 : 0.24, pz), tier: 'high' });
      }
    }
    for (const c of whProps.crates.slice(nC)) { const r = box(c.x - c.s / 2, 0, c.z - c.s / 2, c.x + c.s / 2, c.s, c.z + c.s / 2, 'prop'); whProps.boxes.push(r); boxes.push(r); }
  }
  // v1.185.0 (Dainis): two secret routes onto the roof, on the WEST and EAST sides. Like the petrol station: two
  // crates (0.85, 1.7) and then six units hung on the wall, each 0.8 m higher than the last, ending under the eave —
  // one jump from the top unit gets you onto the roof (7.35). Each unit hangs above head height, so it blocks nobody.
  {
    const nC = whProps.crates.length, kinds: WallUnit['kind'][] = ['ac', 'vent', 'box', 'ac', 'vent', 'cab'];
    const route = (wallX: number, dir: number, z0: number) => {
      const at = (d: number) => wallX + dir * d, cx = at(0.6);
      whProps.crates.push({ x: cx, z: z0, s: 0.85, y: 0 }, { x: cx, z: z0 + 1, s: 0.85, y: 0 }, { x: cx, z: z0 + 1, s: 0.85, y: 0.85 });
      [2.5, 3.3, 4.1, 4.9, 5.75, 6.55].forEach((top, i) => {
        const za = z0 + 1.65 + i * 1.3;
        whProps.units.push({ x0: Math.min(at(0.02), at(1.1)), x1: Math.max(at(0.02), at(1.1)), y0: top - 0.55, y1: top, z0: za, z1: za + 1, kind: kinds[i], wall: wallX, dir });
      });
    };
    route(wx0 - 0.2, -1, 4.0); // west wall, rising north
    route(wx1 + 0.2, 1, -26.4); // east wall, south of the side door, rising north
    for (const c of whProps.crates.slice(nC)) { const r = box(c.x - c.s / 2, c.y, c.z - c.s / 2, c.x + c.s / 2, c.y + c.s, c.z + c.s / 2, 'prop'); whProps.boxes.push(r); boxes.push(r); }
    for (const u of whProps.units) { const r = box(u.x0, u.y0, u.z0, u.x1, u.y1, u.z1, 'prop'); whProps.boxes.push(r); boxes.push(r); }
  }
  // the roof itself (7.35, solid since day one) gets three loot boxes + two loot spots
  for (const [x, z, t] of [[-17.5, -21.5, 'high'], [16.5, 12.0, 'high'], [0.5, -3.0, 'mid']] as [number, number, LootTier][]) addContainer(x, z, t, WH + 0.35, 'crate');
  loot.push({ pos: v3(-6.0, WH + 0.35, 8.0), tier: 'mid' }, { pos: v3(9.0, WH + 0.35, -19.0), tier: 'mid' });

  for (const [x, z] of [[-19, -4], [-22, 10], [-18, 15], [-11, 15], [-7, 17.5], [-2, 17], [1, 14], [-12, 8], [-3, 6], [-12, -1], [-8, -4], [-1, 2.5], [5, -3], [12, -2.5], [17, -1], [22, -1]] as [number, number][])
    loot.push({ pos: v3(x, 0, z), tier: 'high' });

  // 5) Boss chamber: sealed to the roof. The only way in is an L-shaped container tunnel from the strip.
  wallZ(CHX, CHZ - 0.15, iz1);
  const TX0 = 17.58, TX1 = 20.02, TZ1 = 8.5, T2Z0 = 6.06, T2X0 = 11, TT = 0.15, TH = 2.45;
  wallX(CHZ, CHX - 0.15, ix1, [[(TX0 + TX1) / 2, TX1 - TX0 - 2 * TT, 0, TH]]);
  const tb = (xa: number, za: number, xb: number, zb: number, y0 = 0, y1 = 2.6) => boxes.push(box(xa, y0, za, xb, y1, zb, 'shipping'));
  tb(TX0, CHZ + 0.15, TX0 + TT, T2Z0); tb(TX1 - TT, CHZ + 0.15, TX1, TZ1); tb(TX0, TZ1 - TT, TX1, TZ1); // leg 1 (north)
  tb(T2X0, T2Z0, TX0, T2Z0 + TT); tb(T2X0, TZ1 - TT, TX0, TZ1); // leg 2 (west), open at x = T2X0
  tb(TX0, CHZ + 0.15, TX1, TZ1, TH, 2.6); tb(T2X0, T2Z0, TX0, TZ1, TH, 2.6); // tunnel roof
  // Inside: two pillars, low cover, loot boxes.
  for (const [x, z] of [[12.5, 14], [19, 13]]) {
    boxes.push(box(x - 0.65, 0, z - 0.65, x + 0.65, WH, z + 0.65, 'berm'));
    for (const [dx, dz] of [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]]) coverPoints.push(v3(x + dx, 0, z + dz));
  }
  boxes.push(box(14.5, 0, 10, 17, 1.1, 10.6, 'barrier')); boxes.push(box(9.5, 0, 4, 10.1, 1.1, 6.5, 'barrier'));
  coverPoints.push(v3(15.7, 0, 11.3), v3(15.7, 0, 9.3), v3(11, 0, 5.2), v3(21, 0, 17.5));
  for (const [x, z] of [[22.2, 17.8], [15.5, 18], [9.5, 17.8], [22.3, 9.5]] as [number, number][]) addContainer(x, z, 'high');
  for (const [x, z] of [[10, 10], [16, 16], [21, 15.5], [9, 3.5], [14, 4], [22, 11]] as [number, number][]) loot.push({ pos: v3(x, 0, z), tier: 'high' });

  // 6) Exit ramp: inclined container inside the chamber, both ends open, top end through the north wall
  //    — you run off the top and drop RY m to the ground outside. Collision = steps.
  const SL = (RZ1 - RZ0) / RN;
  for (let i = 0; i < RN; i++) {
    const za = RZ0 + i * SL, zb = za + SL, lo = (RY * i) / RN, top = (RY * (i + 1)) / RN;
    boxes.push(box(RX - RW / 2, 0, za, RX + RW / 2, lo, zb, 'scaffold'));
    boxes.push(box(RX - RW / 2 + TT, lo, za, RX + RW / 2 - TT, top, zb, 'hidden'));
    boxes.push(box(RX - RW / 2, lo, za, RX - RW / 2 + TT, top + RH, zb, 'hidden'));
    boxes.push(box(RX + RW / 2 - TT, lo, za, RX + RW / 2, top + RH, zb, 'hidden'));
    boxes.push(box(RX - RW / 2, top + 2.4, za, RX + RW / 2, top + RH, zb, 'hidden'));
  }
  // Outside: no ledge (you could look back down the tube) — you walk off the top straight into a RY m drop.
  // A small canopy over the hole stops arcing arrows from dropping into it.
  const LZ0 = wz1 + 0.2, LZ1 = LZ0 + 3;
  boxes.push(box(RX - 1.8, RY + 2.4, LZ0, RX + 1.8, RY + 2.6, LZ1, 'roof'));
  const ramps: Ramp[] = [{ x0: RX - RW / 2, x1: RX + RW / 2, z0: RZ0, z1: RZ1 + 0.4, y0: 0, y1: RY + (RY / (RZ1 - RZ0)) * 0.4, h: RH }];
  const tunnelLegs: Rect[] = [{ min: v3(TX0, 0, CHZ), max: v3(TX1, TH, TZ1) }, { min: v3(T2X0, 0, T2Z0), max: v3(TX0, TH, TZ1) }];
  const zones: Record<string, Rect> = {
    shop: { min: v3(ix0, 0, iz0), max: v3(ix1, WH, DIV - 0.15) },
    restricted: { min: v3(ix0, 0, DIV + 0.15), max: v3(ix1, WH, iz1) },
    chamber: { min: v3(CHX + 0.15, 0, CHZ + 0.15), max: v3(ix1, WH, iz1) },
    tunnel: { min: v3(T2X0, 0, CHZ + 0.15), max: v3(TX1, TH, TZ1) },
    ramp: { min: v3(RX - RW / 2, 0, RZ0), max: v3(RX + RW / 2, RY + RH, RZ1) },
    exitDrop: { min: v3(RX - 1.8, 0, LZ0), max: v3(RX + 1.8, RY, LZ1) },
    // Renderer only (room visibility + materials): outer wall centre lines and the three ground-floor doors.
    warehouse: { min: v3(wx0, 0, wz0), max: v3(wx1, WH, wz1) },
    doorS: { min: v3((wx0 + wx1) / 2 - 3, 0, wz0 - 0.2), max: v3((wx0 + wx1) / 2 + 3, 2.6, wz0 + 0.2) },
    doorW: { min: v3(wx0 - 0.2, 0, -15.5), max: v3(wx0 + 0.2, 2.6, -12.5) },
    doorE: { min: v3(wx1 - 0.2, 0, -15.5), max: v3(wx1 + 0.2, 2.6, -12.5) },
    window: { min: v3(PX0, SILL, DIV - 0.15), max: v3(PX1, 5.8, DIV + 0.15) },
  };





  // ---- Outdoor district: road from the tunnel round the warehouse to the city street, car park, props ----
  // (Dec 2026, Dainis: only the main warehouse + the edge of the map; no other buildings, boxes or loot outside.)
  const district = buildDistrict(W / 2, [wx0 - 0.2, wz0 - 0.2, wx1 + 0.2, wz1 + 0.2], (wx0 + wx1) / 2);
  boxes.push(...district.boxes);
  // ---- UFO crash site: petrol station + FBI camp north of the east road leg (render/crash, sim/crashSite)
  const crash = buildCrashSite(W / 2);
  boxes.push(...crash.boxes);
  for (const p of crash.loot) loot.push({ pos: p, tier: 'mid' });
  for (const [x, z] of crash.cases) addContainer(x, z, 'mid');
  addContainer(crash.roof.crate[0], crash.roof.crate[1], 'high', crash.roof.y, 'crate'); // v1.182.0: red crate on the shop roof
  for (const p of crash.roof.loot) loot.push({ pos: p, tier: 'mid' });
  // ---- Abandoned repair garage (area 4): south of the east road leg, across from the petrol station
  const garage = buildGarage(W / 2);
  boxes.push(...garage.boxes);
  for (const p of garage.loot) loot.push({ pos: p, tier: 'mid' });
  for (const [x, z] of garage.cases) addContainer(x, z, 'mid');
  addContainer(garage.roofs.crate[0], garage.roofs.crate[1], 'high', garage.roofs.crate[2], 'crate'); // v1.182.0: red crate on the hall roof
  for (const p of garage.roofs.loot) loot.push({ pos: p, tier: 'mid' });
  // ---- Abandoned military base (north-west corner, where extraction A's walls used to be)
  const military = buildMilitary(W / 2);
  boxes.push(...military.boxes);
  for (const l of military.loot) loot.push(l);
  for (const c of military.cases) addContainer(c.x, c.z, c.tier, c.y ?? 0);
  // ---- Cartoon storage depot (south-west quarter) — test of the new bright style
  const depot = buildDepot();
  boxes.push(...depot.boxes);
  // ---- Warehouse 2: same building + fence in the open field north of the main warehouse (gate faces east)
  const depot2 = buildDepot(2, [DEPOT2_OFF[0], DEPOT2_OFF[1]]);
  boxes.push(...depot2.boxes);
  // ---- v1.219.0 LOCKED PLACES: the petrol shop door is barricaded, Warehouse 1 has a heavy gate, the garage yard
  // has welded metal gates. Their boxes are normal collision until a player opens them (World.openPlace).
  const locks = buildLocks({ shopDoor: crash.shop.door, shopZ: crash.shop.z0 + crash.shop.t / 2, depotGate: depot.gate, depotX: depot.yard[2],
    garageNorth: GATE_N, garageZ: garage.yard[3], garageWest: GATE_W, garageX: garage.yard[0] });
  boxes.push(...locks.map((l) => l.box));
  // Breakable crates/barrels + loose ammo in both depots (v1.122.0): free floor spots, never in a doorway path.
  for (const [di, d] of [depot, depot2].entries()) {
    const [ox, oz] = d.off;
    const blocked = (x: number, z: number) => // local coords: big door → gate lane, back door lane, south side gap
      (x > -61 && Math.abs(z + 30) < 3.6) || (x > -68.2 && x < -62.6 && z > -25.5) || (x > -68.4 && x < -61.6 && z < -40.5);
    const free = (x: number, z: number, r: number) => !boxes.some((q) => q.kind !== 'floor' && q.kind !== 'foliage' && q.max.y > 0.05 && q.min.y < 2.2
      && x + r > q.min.x && x - r < q.max.x && z + r > q.min.z && z - r < q.max.z);
    const cand = (x0: number, z0: number, x1: number, z1: number) => {
      const out: [number, number][] = [];
      for (let x = x0; x <= x1; x += 1.3) for (let z = z0; z <= z1; z += 1.3) if (!blocked(x, z) && free(x + ox, z + oz, 0.85)) out.push([x + ox, z + oz]);
      let h = 99991 + di * 7919; // fixed shuffle per depot
      for (let i = out.length - 1; i > 0; i--) { h = (h * 48271) % 2147483647; const j = h % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
      return out;
    };
    const pick = (list: [number, number][], n: number, taken: [number, number][]) => {
      const got: [number, number][] = [];
      for (const p of list) if (got.length < n && taken.every((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) > 3.2)) { got.push(p); taken.push(p); }
      return got;
    };
    const taken: [number, number][] = [];
    const hall = cand(-70.8, -36.8, -57.2, -23.2), yard = cand(-77.5, -44, -50, -14).filter(([x, z]) => {
      const lx = x - ox, lz = z - oz; return !(lx > -72.6 && lx < -55.4 && lz > -38.6 && lz < -21.4); });
    pick(hall, 3, taken).forEach(([x, z], i) => addContainer(x, z, i === 0 ? 'high' : 'mid', 0, i === 1 ? 'barrel' : 'crate'));
    pick(yard, 2, taken).forEach(([x, z], i) => addContainer(x, z, 'mid', 0, i === 0 ? 'barrel' : 'crate'));
    for (const [x, z] of pick(hall, 2, taken)) loot.push({ pos: v3(x, 0, z), tier: 'low' });
    for (const [x, z] of pick(yard, 1, taken)) loot.push({ pos: v3(x, 0, z), tier: 'low' });
  }

  // ---- Construction site (v1.123.0): south-west corner where extraction C was (render/construction)
  const construction = buildConstruction();
  boxes.push(...construction.boxes);
  for (const [x, z, y, tier, kind] of construction.cases) addContainer(x, z, tier, y, kind);
  for (const p of construction.loot) loot.push({ pos: p, tier: 'low' });



  // ---- Spawns (Dec 2026, Dainis: survival / base building): the old six spawns and their shield walls are gone. Three
  // spots along the south edge of the BUILD AREA (where the ancient forest was), two places each (a 4-player party
  // still gets one place per player). Everyone faces north into the build area. All on one side ('south'), so every
  // player may use the same exits (E, and B with an extraction key).
  const spawns: SpawnPoint[] = [];
  const spawnWalls: Box[] = [];
  ([['A', -24, 71], ['B', 14, 58.6], ['C', 52, 58.6]] as [string, number, number][]).forEach(([n, x, z]) => {
    for (const [k, dx] of [[1, -1.4], [2, 1.4]] as [number, number][]) spawns.push({ slot: spawns.length, name: `${n}${k}`, side: 'south', pos: v3(x + dx, 0, z), yaw: 0 });
  });
  // building materials: planks at each spot and on the road by Warehouse 2. v1.219.0 (Dainis): bricks ONLY behind
  // Warehouse 1's locked gate, metal sheets ONLY inside the locked garage, and more planks inside the barricaded
  // petrol shop. Everything comes back every raid.
  const materials: { pos: V3; def: string; qty: number }[] = [];
  for (const [x, z] of [[-24, 71], [14, 58.6], [52, 58.6]] as [number, number][]) materials.push({ pos: v3(x, 0, z + 2.6), def: 'planks', qty: 40 });
  for (const x of [-2, 6]) materials.push({ pos: v3(x, 0, 49.6), def: 'planks', qty: 40 });
  for (const [x, z] of LOCK_MATS.petrol) materials.push({ pos: v3(x, 0, z), def: 'planks', qty: 30 });
  for (const [x, z] of LOCK_MATS.depot1) materials.push({ pos: v3(x, 0, z), def: 'bricks', qty: 40 });
  for (const [x, z] of LOCK_MATS.garage) materials.push({ pos: v3(x, 0, z), def: 'metal_sheet', qty: 12 });
  // TEST (Dec 2026, Dainis: "put it by the planks on the road so I can pick it up and shoot at once"): an AKR-47 with a
  // full magazine + HP rounds next to every plank pile at the spawns and between the two piles on the road.
  const testGuns: { pos: V3; def: string; rarity: Rarity }[] = [];
  for (const [x, z] of [[-24, 71], [14, 58.6], [52, 58.6]] as [number, number][]) {
    testGuns.push({ pos: v3(x + 1.5, 0, z + 2.6), def: 'akr47', rarity: 'rare' });
    materials.push({ pos: v3(x + 2.5, 0, z + 2.6), def: 'rounds_hp', qty: 30 }); // v1.235.0: test rifles keep one spare magazine
  }
  testGuns.push({ pos: v3(2, 0, 49.6), def: 'akr47', rarity: 'legendary' });
  testGuns.push({ pos: v3(4.3, 0, 49.6), def: 'arx4', rarity: 'legendary' }, { pos: v3(-0.3, 0, 49.6), def: 'sr98', rarity: 'legendary' }); // v1.237.0 test the new guns
  materials.push({ pos: v3(1.2, 0, 50.7), def: 'rounds_hp', qty: 30 }); materials.push({ pos: v3(2.8, 0, 50.7), def: 'rounds_ap', qty: 15 });

  // ---- Extractions: open zones (posts + coloured floor, drawn by the renderer). v1.123.0 (Dainis): extraction C
  // is deleted (the construction site stands there) and the plain block walls, roofs and red cover blocks around
  // B and D are gone. A was deleted in v1.100.0 (military HQ). Both remaining exits are bunker-key exits.
  const extracts: ExtractPoint[] = [];
  // v1.141.0 (Dainis): B moved out of the north forest (the spot is forest now) to the end of the WEST road in front of
  // the blocked tunnel; still a bunker-key exit for the south spawns, shown on the minimap.
  extracts.push({ id: 'B', type: 'bunker', side: 'north', min: v3(-W / 2 + 0.6, 0, -2.6), max: v3(-W / 2 + 11, 3, 7.2) });
  // v1.148.0 (Dainis): D is no longer in the south field (the crashed helicopter lies there) — it is the SAME spot in
  // front of the tunnel, for the north spawns, still a bunker-key exit, and not drawn (walk to the tunnel and wait).
  extracts.push({ id: 'D', type: 'bunker', side: 'south', min: v3(-W / 2 + 0.6, 0, -2.6), max: v3(-W / 2 + 11, 3, 7.2), hidden: true });
  // v1.174.0 (Dainis: "make a free exit at the end of a road that leads to the city"): E = standard exit (no key, opens
  // after 5 min) for EVERY spawn, on the south lane of the east road where it leaves for the city; the wreck on the north
  // lane is cover while you wait. Halfway between the north and south spawns, so it is fair to both sides.
  extracts.push({ id: 'E', type: 'standard', side: 'any', min: v3(W / 2 - 7.4, 0, -2.2), max: v3(W / 2 - 0.6, 3, 2.5) });
  // v1.175.0 (Dainis): the Mountain climb — a route up the north cliff for players who permanently unlocked the Ice
  // Pick (Abandoned Freezer). Open to every side, standard timing, nothing used up; drawn + on the minimap only for them.
  extracts.push({ id: 'M', type: 'mountain', side: 'any', needs: 'ice_pick', min: v3(MOUNTAIN.x0, 0, MOUNTAIN.z0), max: v3(MOUNTAIN.x1, 3, D / 2 - 0.6) });
  // its gear at the foot of the cliff (solid): a supply crate east of the zone, a route sign west of it
  boxes.push(box(MOUNTAIN.x1 + 1.2, 0, D / 2 - 1.6, MOUNTAIN.x1 + 2.1, 0.8, D / 2 - 0.7, 'prop'), box(MOUNTAIN.x0 - 1.0, 0, D / 2 - 1.3, MOUNTAIN.x0 - 0.8, 2.2, D / 2 - 1.1, 'prop'));

  const roads: Road[] = [district.road.centre, ...district.road.branches].map((pts) => ({ pts, width: district.road.width }));

  // ---- Central park (v1.129.0): gazebo with a picnic table (loot spot), low stone walls round flower beds
  const park = buildPark();
  boxes.push(...park.boxes); loot.push(...park.loot);
  // ---- Southern recreation area (v1.130.0): basketball court, playground, picnic shelter + tables
  const rec = buildRecreation();
  boxes.push(...rec.boxes);
  // ---- Crashed army helicopter (v1.148.0) in the south field where exit D was: two halves, rotors, fires, cargo
  const heli = buildHeliCrash();
  boxes.push(...heli.boxes);
  for (const [x, z, tier, kind] of heli.cases) addContainer(x, z, tier, 0, kind, 'cargo');
  for (const p of heli.loot) loot.push({ pos: p, tier: 'mid' });

  // Keep only loot points that are not inside geometry.
  const lootPoints = loot.filter((l) => isFree(v3(l.pos.x, l.pos.y + 0.02, l.pos.z), 0.12, 0.25, boxes));

  // ---- Enemy layout (from the enemy sketch) ------------------------------------------------
  const P = (u: number, v: number) => v3(X(u), 0, Z(v));
  const aiAnchors: AiAnchor[] = [
    ...[[35, 110], [325, 110], [35, 300], [325, 345], [115, 140], [248, 140], [115, 320], [248, 320], [175, 105], [175, 345]]
      .map(([u, v]) => ({ kind: 'scavenger' as const, pos: P(u, v), area: 'open' })),
    ...[[48, 204, 'shop'], [75, 248, 'shop'], [280, 204, 'warehouse'], [310, 232, 'warehouse'], [108, 274, 'workshop'], [252, 167, 'yard']]
      .map(([u, v, a]) => ({ kind: 'bandit' as const, pos: P(u as number, v as number), area: a as string })),
    ...[[-10, -2], [-10, 15]].map(([x, z]) => ({ kind: 'bandit' as const, pos: v3(x, 0, z), area: 'storage' })), // restricted storage
    ...[[10, 12], [21, 16], [8.5, 4], [16, 4.5]].map(([x, z]) => ({ kind: 'elite' as const, pos: v3(x, 0, z), area: 'market' })), // inside the chamber
    { kind: 'miniboss', pos: P(60, 226), area: 'shop' },
    { kind: 'miniboss', pos: P(300, 226), area: 'warehouse' },
    { kind: 'boss', pos: v3(12.8, 0, 11.2), area: 'market' }, // open lanes east + north for his charge
    ...crash.scav.map((p) => ({ kind: 'scavenger' as const, pos: p, area: 'crash' })), // UFO crash site
    ...garage.scav.map((p) => ({ kind: 'scavenger' as const, pos: p, area: 'garage' })), // repair garage
    ...garage.guards.map((p) => ({ kind: 'bandit' as const, pos: p, area: 'garage' })),
    { kind: 'miniboss' as const, pos: garage.boss, area: 'garage' },
    { kind: 'miniboss' as const, pos: military.boss, area: 'military' }, // The Commander (v1.158.0)
    ...military.guards.map((p) => ({ kind: 'bandit' as const, pos: p, area: 'military' })), // military outpost: ground guards
    ...military.sentries.map((p) => ({ kind: 'bandit' as const, pos: p, area: 'tower' })), // ... and a sentry on each tower
    ...construction.scav.map((p) => ({ kind: 'scavenger' as const, pos: p, area: 'construction' })), // construction site
  ];
  const ch = zones.chamber;
  const territories: Record<string, Territory> = {
    // Boss + elite guards: the sealed chamber only (not the entrance tunnel, not the exit ramp).
    market: { center: v3((ch.min.x + ch.max.x) / 2, 0, (ch.min.z + ch.max.z) / 2), radius: Math.hypot(ch.max.x - ch.min.x, ch.max.z - ch.min.z) / 2,
      rect: ch, exclude: [...tunnelLegs, { min: v3(zones.ramp.min.x - 0.5, 0, zones.ramp.min.z - 0.8), max: v3(zones.ramp.max.x + 0.5, 0, zones.ramp.max.z) }] },
    shop: { center: P(61, 218.5), radius: 15 },
    warehouse: { center: P(300, 218.5), radius: 15 },
    crash: { center: v3((crash.area.min.x + crash.area.max.x) / 2, 0, (crash.area.min.z + crash.area.max.z) / 2), radius: 26,
      rect: { min: v3(crash.area.min.x - 1.5, 0, crash.area.min.z - 1.5), max: v3(crash.area.max.x, 0, crash.area.max.z + 1) }, pursue: 22 },
    garage: { center: v3((garage.area.min.x + garage.area.max.x) / 2, 0, (garage.area.min.z + garage.area.max.z) / 2), radius: 24,
      rect: { min: v3(garage.area.min.x - 1, 0, garage.area.min.z - 1), max: v3(garage.area.max.x, 0, garage.area.max.z + 1) }, pursue: 24 },
    military: { center: v3((military.area.min.x + military.area.max.x) / 2, 0, (military.area.min.z + military.area.max.z) / 2), radius: 34,
      rect: { min: v3(military.area.min.x, 0, military.area.min.z), max: v3(military.area.max.x, 0, military.area.max.z) } },
    construction: { center: v3(-60, 0, -63), radius: 26, rect: construction.area, exclude: [construction.areaCut], pursue: 20 },
    // v1.219.0 locked places' bosses stay inside
    petrolshop: { center: v3((crash.shop.x0 + crash.shop.x1) / 2, 0, (crash.shop.z0 + crash.shop.z1) / 2), radius: 9,
      rect: { min: v3(crash.shop.x0, 0, crash.shop.z0), max: v3(crash.shop.x1, 0, crash.shop.z1) }, pursue: 12 },
    depot1: { center: v3((depot.yard[0] + depot.yard[2]) / 2, 0, (depot.yard[1] + depot.yard[3]) / 2), radius: 22,
      rect: { min: v3(depot.yard[0], 0, depot.yard[1]), max: v3(depot.yard[2], 0, depot.yard[3]) }, pursue: 16 },
  };

  // ---- City vegetation (v1.125.0): trees in natural groups on the grass; trunks are solid (render/vegetation)
  const ar = (a: { min: { x: number; z: number }; max: { x: number; z: number } }): [number, number, number, number] => [a.min.x, a.min.z, a.max.x, a.max.z];
  const vegetation = buildVegetation({
    boxes, park, rec, spawnWalls,
    clear: [...district.road.rects, ...district.road.entries, ...district.walks, district.lot, district.road.crossing, ar(crash.area), ar(garage.area), ar(military.area), ar(heli.area),
      depot.yard, depot2.yard, ...construction.yard, ...extracts.map((e): [number, number, number, number] => [e.min.x - 6, e.min.z - 6, e.max.x + 6, e.max.z + 6]), ar(zones.exitDrop),
      ...BUILD_RECTS.map(([a, b, c, d]): [number, number, number, number] => [a - 1.5, b - 1.5, c + 1.5, d + 1.5])], // the build area (Dec 2026): bare ground
    keep: [...spawns.map((s) => [s.pos.x, s.pos.z, 6] as [number, number, number]), ...aiAnchors.map((a) => [a.pos.x, a.pos.z, 2.5] as [number, number, number]),
      ...lootPoints.map((l) => [l.pos.x, l.pos.z, 1.5] as [number, number, number])],
  });
  boxes.push(...vegetation.boxes);
  // ---- v1.185.0 (Dainis: "the loot boxes are too exposed, in random places — put them where the guards are and
  // on the roofs"): the boxes that stood loose round the open map are gone; these go into the guarded areas instead.
  {
    const ar = (a: { min: { x: number; z: number }; max: { x: number; z: number } }): [number, number, number, number] => [a.min.x, a.min.z, a.max.x, a.max.z];
    const near = (x: number, z: number, r: number) => containers.some((c) => Math.hypot(c.pos.x - x, c.pos.z - z) < r);
    const guarded = (rects: [number, number, number, number][], n: number, tier: LootTier, avoid: [number, number, number][] = []) => {
      const cand: [number, number][] = [];
      for (const [x0, z0, x1, z1] of rects) for (let x = x0 + 1.5; x <= x1 - 1.5; x += 1.25) for (let z = z0 + 1.5; z <= z1 - 1.5; z += 1.25) {
        if (avoid.some(([ax, az, r]) => Math.hypot(ax - x, az - z) < r) || near(x, z, 3)) continue;
        if (extracts.some((e) => x > e.min.x - 4 && x < e.max.x + 4 && z > e.min.z - 4 && z < e.max.z + 4)) continue;
        if (isFree(v3(x, 0.02, z), 1.6, 1.3, boxes)) cand.push([x, z]); // 1.6 m clear round it: it never closes a lane
      }
      for (let k = 0; k < n && cand.length; k++) { // the spot farthest from every other loot box, so they spread out
        let best = 0, bd = -1;
        cand.forEach(([x, z], i) => { const d = Math.min(...containers.map((c) => Math.hypot(c.pos.x - x, c.pos.z - z))); if (d > bd) { bd = d; best = i; } });
        const [x, z] = cand.splice(best, 1)[0];
        addContainer(x, z, tier, 0, k % 2 ? 'barrel' : 'crate');
      }
    };
    guarded([ar(military.area)], 2, 'mid');
    guarded([ar(garage.area)], 1, 'mid');
    addContainer(78.6, -23.9, 'mid', garage.roofs.office[1], 'crate'); // garage office roof
    guarded([ar(crash.area)], 1, 'mid', [...crash.fires.map((f): [number, number, number] => [f.x, f.z, f.r + 2.5])]);
    addContainer(60.6, 23.8, 'high', crash.canopy.y + CANOPY_TH, 'crate'); // red crate on the petrol station canopy
    loot.push({ pos: v3(57.4, crash.canopy.y + CANOPY_TH, 20.6), tier: 'mid' });
    guarded(construction.yard, 1, 'mid');
    { // second box on the first floor: a free spot on the slab, away from the stair hole, the dungeon entrance and the other box
      const B = construction.building, y = B.floor1, [hx0, hz0, hx1, hz1] = B.hole;
      let best: [number, number] | null = null, bd = -1;
      for (let x = B.x0 + 1.2; x <= B.x1 - 1.2; x += 0.5) for (let z = B.z0 + 1.2; z <= B.z1 - 1.2; z += 0.5) {
        if (x > hx0 - 1.5 && x < hx1 + 1.5 && z > hz0 - 1.5 && z < hz1 + 1.5) continue;
        if (x > -77.5 && x < -72.4 && z > -72.2 && z < -65.3) continue;
        if (!isFree(v3(x, y + 0.02, z), 1.0, 1.2, boxes)) continue;
        const d = Math.min(...containers.map((c) => Math.hypot(c.pos.x - x, c.pos.z - z, (c.pos.y - y) * 3)));
        if (d > bd) { bd = d; best = [x, z]; }
      }
      if (best) addContainer(best[0], best[1], 'mid', y, 'crate');
    }
  }  // v1.185.0: the v1.154.0 boxes dotted round the open map are gone (they moved to the guarded areas + roofs)
  for (const h of vegetation.huts) { lootPoints.push({ pos: v3(h.ammo[0], 0, h.ammo[1]), tier: 'low' }); } // v1.154.0 wall huts

  // ---- Occupied territory (v1.204.0): the enemy-held places dressed as fortified survivor camps (sim/occupied)
  const WHZ = zones.warehouse;
  const occupied = buildOccupied({
    boxes,
    keepRects: [
      district.doorGap, [-4.2, -29.4, 3.8, -27.7], [-4.2, -27.7, 3.8, -23.5], // main door, outside + inside
      [-27.5, -16.6, -23.7, -11.4], [-23.7, -16.6, -20.2, -11.4], [23.4, -16.6, 27.2, -11.4], [19.9, -16.6, 23.4, -11.4], // side doors
      [-26.5, 3.0, -23.8, 14.5, 0, 8], [-24.2, 2.5, -19.5, 14.5, 6.5, 10], [23.5, -27.8, 26.8, -15.8, 0, 8], [19.5, -27.8, 23.6, -15.8, 6.5, 10], // roof routes (foot + landing on the roof)
      ...extracts.map((e) => ar(e)), ...district.road.rects, ...district.road.entries,
      // repair garage: bay mouths (inside + out), side door, back door, office doors, west + south gates
      [56.4, -19.6, 62.0, -10.0], [66.0, -19.6, 71.6, -15.5], [54.0, -28.0, 58.5, -24.6], [62.7, -35.5, 66.3, -31.5], [73.8, -19.5, 76.8, -15.0], [70.5, -24.0, 73.6, -20.8],
      [47.0, -30.2, 52.0, -24.8], [60.6, -52.0, 66.4, -46.0], [63.6, -16.0, 69.4, -5.5],
      // petrol station: cordon gaps (west + south, in + out), shop door
      [43.0, 22.6, 50.5, 29.4], [59.2, 8.0, 65.8, 14.5], [53.4, 27.5, 56.6, 31.2],
      // military: gate (both sides), HQ bay + side door, command door
      [-63.4, 10.0, -54.6, 19.5], [-71.6, 48.0, -63.6, 53.2], [-59.0, 63.2, -55.6, 66.2], [-52.8, 41.0, -49.6, 44.2],
    ],
    keepPts: [
      ...lootPoints.map((l) => [l.pos.x, l.pos.z, 1.2, l.pos.y] as [number, number, number, number]),
      ...containers.map((c) => [c.pos.x, c.pos.z, 1.4, c.pos.y] as [number, number, number, number]),
      ...aiAnchors.map((a) => [a.pos.x, a.pos.z, 1.6, a.pos.y] as [number, number, number, number]),
      ...spawns.map((s) => [s.pos.x, s.pos.z, 6, 0] as [number, number, number, number]),
    ],
    inside: (x, z, y) => y < 7 && x > WHZ.min.x && x < WHZ.max.x && z > WHZ.min.z && z < WHZ.max.z,
  });
  boxes.push(...occupied.boxes);

  // ---- Abandoned-city clutter (v1.139.0): cover groups, litter, ivy + moss on every building
  const hq = military.hq as { x0: number; z0: number; x1: number; z1: number }, gh = garage.hall, go = garage.office, cs = crash.shop;
  const clutter = buildClutter({
    boxes, walks: district.walks, roads: district.road.rects, entries: district.road.entries, lot: district.lot,
    noCover: [...district.road.rects, ...district.road.entries, district.road.crossing, district.doorGap, [district.doorGap[0] - 0.5, district.road.crossing[1] - 1, district.doorGap[2] + 0.5, zones.warehouse.min.z], ar(crash.area), ar(garage.area), ar(military.area), ar(heli.area),
      depot.yard, depot2.yard, ...construction.yard, ...extracts.map((e) => ar(e)), ar(zones.exitDrop), ar(zones.warehouse), ...BUILD_RECTS],
    noLitter: [...extracts.map((e) => ar(e)), ...BUILD_RECTS],
    keep: [...spawns.map((s) => [s.pos.x, s.pos.z, 8] as [number, number, number]), ...aiAnchors.map((a) => [a.pos.x, a.pos.z, 2.5] as [number, number, number]),
      ...lootPoints.map((l) => [l.pos.x, l.pos.z, 1.5] as [number, number, number]), ...containers.map((c) => [c.pos.x, c.pos.z, 1.6] as [number, number, number]),
      ...district.lamps.map((l) => [l.x, l.z, 0.8] as [number, number, number])],
    buildings: [
      { r: ar(zones.warehouse), h: 7, name: 'main warehouse' },
      { r: [depot.hall.x0, depot.hall.z0, depot.hall.x1, depot.hall.z1], h: depot.hall.eave, name: 'warehouse 1' },
      { r: [depot2.hall.x0, depot2.hall.z0, depot2.hall.x1, depot2.hall.z1], h: depot2.hall.eave, name: 'warehouse 2' },
      { r: [gh.x0, gh.z0, gh.x1, gh.z1], h: gh.eave, name: 'garage' }, { r: [go.x0, go.z0, go.x1, go.z1], h: go.h, name: 'garage office' },
      { r: [cs.x0, cs.z0, cs.x1, cs.z1], h: cs.h, name: 'petrol station shop' },
      { r: [hq.x0, hq.z0, hq.x1, hq.z1], h: 7.2, name: 'military HQ' }, { r: [-57, 44, -45, 53], h: 3.4, name: 'command building' },
    ],
    lamps: district.lamps.map((l) => [l.x, l.z] as [number, number]),
    trees: vegetation.trees.filter((t) => !t.nat && t.kind !== 'fallen' && t.kind !== 'stump').map((t) => [t.x, t.z, 2.4 * t.s] as [number, number, number]),
    paths: PATHS, size: { w: W, d: D }, forestZ: 57, wallKeep: occupied.wallKeep,
  });
  boxes.push(...clutter.boxes);
  // Dec 2026 (Dainis: "remove all the other loot on the main map — weapons only in the main shop and on NPCs"): every
  // loot spot and breakable crate outside the Mega Mart (building + its roof) is gone, with its collision.
  {
    const W = zones.warehouse, inMart = (p: V3) => p.x >= W.min.x - 0.5 && p.x <= W.max.x + 0.5 && p.z >= W.min.z - 0.5 && p.z <= W.max.z + 0.5;
    const gone = new Set(containers.filter((c) => !inMart(c.pos)).map((c) => c.box));
    for (let i = boxes.length - 1; i >= 0; i--) if (gone.has(boxes[i])) boxes.splice(i, 1);
    const keepC = containers.filter((c) => inMart(c.pos)); containers.length = 0; containers.push(...keepC);
    const keepL = lootPoints.filter((l) => inMart(l.pos)); lootPoints.length = 0; lootPoints.push(...keepL);
  }
  vegetation.tufts.push(...clutter.tufts);
  // v1.149.0: weeds growing through the cracks + along the fence of the scrap yard
  garage.scrap.weeds.forEach(([x, z], i) => { if (isFree(v3(x, 0.05, z), 0.12, 0.3, boxes)) vegetation.tufts.push({ x, z, kind: i % 3 ? 'weeds' : 'grass', seed: 7000 + i * 13, s: 0.6 + (i % 5) * 0.08, nat: true, y: 0.025, fx: i % 2 === 1 }); });

  return {
    // v1.162.0: hidden entrance to the Abandoned Factory — on the construction frame's first-floor slab, under the
    // upper slab (Dainis's picture). No visuals: only the player carrying the Factory Access Note sees it on the map.
    entrances: [
      { dungeon: 'factory', min: v3(-76.5, construction.building.floor1 - 0.3, -71.2), max: v3(-73.4, construction.building.floor1 + 2.2, -66.3) },
      { dungeon: 'sewers', min: v3(MANHOLE.x - 1.3, -0.3, MANHOLE.z - 1.3), max: v3(MANHOLE.x + 1.3, 2.2, MANHOLE.z + 1.3), look: 'manhole' },
      // v1.175.0: the Abandoned Freezer — a heavy frozen door on the shop side of the divider wall (decorative); the
      // trigger is the floor right in front of it. The shop's boss doesn't have to be beaten first.
      { dungeon: 'freezer', min: v3(FREEZER_DOOR.x - 1.4, -0.3, FREEZER_DOOR.z - 2.4), max: v3(FREEZER_DOOR.x + 1.4, 2.2, FREEZER_DOOR.z), look: 'freezer' },
    ],
    materials, testGuns, locks, aiAnchors, territories, coverPoints, ramps, zones, district, crash, garage, military, construction, heli, vegetation, clutter, occupied, park, rec, depot, depot2, whProps,
    name: 'Supermarket district', size: { w: W, d: D }, boxes, spawns, extracts, areas, roads, containers, lootPoints,
    targetSpawn: { pos: v3(X(196), 0, Z(302)), yaw: 0 },
  };
}

/** v1.219.0: the same map with every locked place already broken open (tests of the places themselves). */
export function openLocks(map: MapData): MapData {
  const shut = new Set((map.locks ?? []).map((l) => l.box));
  return { ...map, boxes: map.boxes.filter((b) => !shut.has(b)), locks: [] };
}
