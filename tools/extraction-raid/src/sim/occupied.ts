// OCCUPIED TERRITORY (v1.204.0, Dainis's spec "Environmental Storytelling and Occupied Territory Visual Upgrade"):
// the places where enemies live are dressed as captured, fortified, lived-in survivor settlements — bright cartoon
// style, not grim. Pure data (no Babylon), drawn by render/occupied/OccupiedView.ts, tested by tests/occupied.test.ts.
//   • WALL pieces (no collision): graffiti / painted symbols (atlas decals), scrap-metal sheets bolted on, boarded-up
//     windows, reinforcing timbers round doors. Each sits on its own plane in front of the wall.
//   • FREE pieces: pointed-stake barricades, sandbag walls, signs on posts, flags, watch posts, camp furniture (beds,
//     sleeping bags, tables, chairs, campfires, fire barrels, supply stacks, water) and scorch marks.
// Every solid piece adds a 'prop' collision box. A piece that would touch a wall, prop, loot spot, enemy anchor, spawn
// or a kept lane (doors, driveways, roof routes) is DROPPED with the reason (`dropped`), never squeezed in.
import type { Box } from './mapData';
import { v3 } from './math';

type R2 = [number, number, number, number];
export type DecalCell =
  | 'g_keepout' | 'g_territory' | 'g_turnback' | 'g_notres' | 'g_nothuman' | 'g_ours' | 'g_tally' | 'g_arrow'
  | 'f_butcher' | 'f_rats' | 'f_kings' | 'f_hand' | 's_quarantine' | 's_biohazard' | 's_restricted' | 's_organism' | 's_milx'
  | 'w_keepout' | 'w_turnback' | 'w_notres' | 'w_territory' | 'c_butcher' | 'c_rats' | 'c_kings' | 'c_hand' | 'c_torn'
  | 'g_scorch' | 'g_holes' | 'g_ratsword' | 'g_kingsword' | 'g_butcherword' | 'g_go';
/** Paint on a wall: centre (x, y, z) on the wall face, outward normal (nx, nz), size, slight turn, distance off the wall. */
export interface Decal { cell: DecalCell; x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; tilt: number; off: number; site: string }
/** Paint on the ground (scorch marks). */
export interface FloorDecal { cell: DecalCell; x: number; z: number; y: number; w: number; h: number; yaw: number; site: string }
/** Corrugated scrap sheet bolted to a wall (centre x/z on the wall face). */
export interface Sheet { x: number; z: number; nx: number; nz: number; y0: number; y1: number; w: number; tilt: number; off: number; col: [number, number, number]; site: string; /** wired to a fence: painted on both sides */ both?: boolean }
/** Barricade of scrap car parts (doors, bonnets, sheets) leaned on a row of tyres, along an axis-aligned line. */
export interface Junk { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number; h: number; seed: number; site: string }
/** Planks nailed across a window / gap (centre on the wall face). */
export interface Boards { x: number; z: number; nx: number; nz: number; y0: number; y1: number; w: number; off: number; seed: number; site: string }
/** Heavy timbers round a doorway (posts + lintel), outside the opening. */
export interface DoorFrame { x0: number; x1: number; z: number; nx: number; nz: number; h: number; off: number; along: 'x' | 'z'; site: string }
/** Row of sharpened stakes along an axis-aligned line, leaning out towards (nx, nz). */
export interface Stakes { x0: number; z0: number; x1: number; z1: number; nx: number; nz: number; h: number; seed: number; site: string }
/** Sandbag wall: an axis-aligned block of bags (x0..x1, z0..z1), height h, standing on y. */
export interface Bags { x0: number; z0: number; x1: number; z1: number; y: number; h: number; site: string }
export type ThingKind = 'tent' | 'mattress' | 'sleepbag' | 'cot' | 'table' | 'chair' | 'bench' | 'firebarrel' | 'campfire' | 'supplies' | 'water' | 'drum' | 'tyres' | 'crate' | 'rug';
export interface Thing { k: ThingKind; x: number; z: number; y: number; yaw: number; seed: number; site: string; inside: boolean }
export interface Sign { x: number; z: number; y: number; yaw: number; cell: DecalCell; site: string }
export interface Flag { x: number; z: number; y: number; h: number; cell: DecalCell; yaw: number; site: string }
/** Makeshift watch post: 4 legs, plank deck at `deck` (out of reach), half walls of planks/sheets, tin roof. */
export interface Post { x: number; z: number; y: number; deck: number; s: number; yaw: number; site: string }
export interface Occupied {
  decals: Decal[]; floor: FloorDecal[]; sheets: Sheet[]; boards: Boards[]; frames: DoorFrame[]; stakes: Stakes[]; bags: Bags[]; junk: Junk[];
  things: Thing[]; signs: Sign[]; flags: Flag[]; posts: Post[];
  boxes: Box[];
  /** wall spans that carry sheets/boards: climbing ivy keeps off them (x0, z0, x1, z1 of the wall strip) */
  wallKeep: R2[];
  dropped: { what: string; x: number; z: number; why: string }[];
}

/** Footprint half sizes [hx, hz], height and whether it blocks (collision box). */
export const THING: Record<ThingKind, { hx: number; hz: number; h: number; solid: boolean }> = {
  tent: { hx: 1.15, hz: 0.9, h: 1.5, solid: true },
  mattress: { hx: 0.95, hz: 0.45, h: 0.22, solid: false },
  sleepbag: { hx: 0.95, hz: 0.38, h: 0.18, solid: false },
  cot: { hx: 0.98, hz: 0.38, h: 0.42, solid: false },
  rug: { hx: 1.1, hz: 0.75, h: 0.02, solid: false },
  table: { hx: 0.75, hz: 0.45, h: 0.78, solid: true },
  chair: { hx: 0.24, hz: 0.24, h: 0.9, solid: false },
  bench: { hx: 0.95, hz: 0.38, h: 0.92, solid: true },
  firebarrel: { hx: 0.32, hz: 0.32, h: 0.92, solid: true },
  campfire: { hx: 0.6, hz: 0.6, h: 0.25, solid: false },
  supplies: { hx: 0.62, hz: 0.52, h: 1.12, solid: true },
  water: { hx: 0.42, hz: 0.3, h: 0.46, solid: false },
  drum: { hx: 0.32, hz: 0.32, h: 0.92, solid: true },
  tyres: { hx: 0.42, hz: 0.42, h: 0.75, solid: true },
  crate: { hx: 0.45, hz: 0.45, h: 0.9, solid: true },
};
export const SIGN = { w: 1.6, h: 0.8, top: 2.05, post: 0.09 };
export const STAKE = { lean: 0.72, len: 1.85, gap: 0.42, r: 0.075 };
export const BAG_H = 0.21; // one course of sandbags

export interface OccCtx {
  boxes: Box[];
  /** nothing solid here: door lanes, driveways, roof-route landings, exits */
  keepRects: (R2 | [number, number, number, number, number, number])[];
  /** [x, z, radius, y] — loot spots, crates, enemy anchors, spawns */
  keepPts: [number, number, number, number][];
  /** test hook: inside a building (interior light) */
  inside: (x: number, z: number, y: number) => boolean;
}

let seedN = 1;
export function buildOccupied(ctx: OccCtx): Occupied {
  const O: Occupied = { decals: [], floor: [], sheets: [], boards: [], frames: [], stakes: [], bags: [], junk: [], things: [], signs: [], flags: [], posts: [], boxes: [], wallKeep: [], dropped: [] };
  seedN = 1;
  const solids = ctx.boxes.filter((b) => b.kind !== 'floor' && b.kind !== 'foliage');
  const hitBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
    [...solids, ...O.boxes].find((b) => b.min.x < x1 - 0.01 && b.max.x > x0 + 0.01 && b.min.y < y1 - 0.01 && b.max.y > y0 + 0.01 && b.min.z < z1 - 0.01 && b.max.z > z0 + 0.01);
  const blocked = (what: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, solid: boolean): string | null => {
    for (const r of ctx.keepRects) {
      const ry0 = r.length > 4 ? r[4]! : 0, ry1 = r.length > 4 ? r[5]! : 3.5; // a lane on the ground unless told otherwise
      if (solid && x0 < r[2] && x1 > r[0] && z0 < r[3] && z1 > r[1] && y0 < ry1 && y0 + 0.01 > ry0 - 0.5) return 'kept lane';
    }
    for (const [px, pz, rad, py] of ctx.keepPts) {
      if (Math.abs(py - y0) > 2) continue;
      const d = Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(z0 - pz, 0, pz - z1));
      if (d < rad) return 'loot / anchor / spawn';
    }
    const b = hitBox(x0, y0, z0, x1, y1, z1);
    if (b) return `touches ${b.kind} at ${b.min.x.toFixed(1)},${b.min.z.toFixed(1)}`;
    return null;
  };
  const addBox = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => O.boxes.push({ min: v3(x0, y0, z0), max: v3(x1, y1, z1), kind: 'prop' });
  const drop = (what: string, x: number, z: number, why: string) => O.dropped.push({ what, x, z, why });

  // ---------------------------------------------------------------------------------------------- placing helpers
  /** footprint of a rotated rectangle (yaw radians) */
  const foot = (x: number, z: number, hx: number, hz: number, yaw: number): R2 => {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), ex = hx * c + hz * s, ez = hx * s + hz * c;
    return [x - ex, z - ez, x + ex, z + ez];
  };
  const thing = (site: string, k: ThingKind, x: number, z: number, yaw = 0, y = 0) => {
    const T = THING[k], f = foot(x, z, T.hx, T.hz, yaw);
    const why = blocked(k, f[0], y, f[1], f[2], y + T.h, f[3], T.solid) ?? (T.solid ? null : null);
    // soft things still may not stand inside a wall / prop
    const soft = !T.solid ? hitBox(f[0], y + 0.02, f[1], f[2], y + Math.max(0.1, T.h), f[3]) : null;
    if (why || soft) { drop(k, x, z, why ?? `soft piece inside ${soft!.kind}`); return false; }
    O.things.push({ k, x, z, y, yaw, seed: seedN++ * 7919, site, inside: ctx.inside(x, z, y) });
    if (T.solid) addBox(f[0], y, f[1], f[2], y + T.h, f[3]);
    return true;
  };
  const bags = (site: string, x0: number, z0: number, x1: number, z1: number, h = 1.08, y = 0) => {
    const why = blocked('bags', x0, y, z0, x1, y + h, z1, true);
    if (why) { drop('sandbags', (x0 + x1) / 2, (z0 + z1) / 2, why); return false; }
    O.bags.push({ x0, z0, x1, z1, y, h, site }); addBox(x0, y, z0, x1, y + h, z1); return true;
  };
  const stakes = (site: string, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, h = 1.6) => {
    // collision: a strip from 0.8 m behind the line (the back props) to 1.35 m in front (the points lean out)
    const F = 1.35, Bk = 0.8;
    const bx0 = Math.min(x0, x1) + (nx < 0 ? -F : nx > 0 ? -Bk : -0.2), bx1 = Math.max(x0, x1) + (nx > 0 ? F : nx < 0 ? Bk : 0.2);
    const bz0 = Math.min(z0, z1) + (nz < 0 ? -F : nz > 0 ? -Bk : -0.2), bz1 = Math.max(z0, z1) + (nz > 0 ? F : nz < 0 ? Bk : 0.2);
    const why = blocked('stakes', bx0, 0, bz0, bx1, h, bz1, true);
    if (why) { drop('stakes', (x0 + x1) / 2, (z0 + z1) / 2, why); return false; }
    O.stakes.push({ x0, z0, x1, z1, nx, nz, h, seed: seedN++ * 104729, site }); addBox(bx0, 0, bz0, bx1, h, bz1); return true;
  };
  const junk = (site: string, x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, h = 1.35) => {
    const ax = Math.abs(nz) > 0.5, bx0 = Math.min(x0, x1) - (ax ? 0.1 : 0.55), bx1 = Math.max(x0, x1) + (ax ? 0.1 : 0.55), bz0 = Math.min(z0, z1) - (ax ? 0.55 : 0.1), bz1 = Math.max(z0, z1) + (ax ? 0.55 : 0.1);
    const why = blocked('junk', bx0, 0, bz0, bx1, h, bz1, true);
    if (why) { drop('junk barricade', (x0 + x1) / 2, (z0 + z1) / 2, why); return false; }
    O.junk.push({ x0, z0, x1, z1, nx, nz, h, seed: seedN++ * 7727, site }); addBox(bx0, 0, bz0, bx1, h, bz1); return true;
  };
  /** First of several placements that fits (earlier failures are forgotten when one works). */
  const any = (...tries: (() => boolean)[]) => { const n = O.dropped.length; for (const t of tries) if (t()) { O.dropped.length = n; return true; } return false; };
  const sign = (site: string, x: number, z: number, yaw: number, cell: DecalCell, y = 0) => {
    // collision only round the post(s); the board is above head-ish height of a crouch, below a jump — post boxes only
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = SIGN.w / 2 - 0.15;
    const posts: [number, number][] = [[x - c * hw, z + s * hw], [x + c * hw, z - s * hw]];
    const f = foot(x, z, SIGN.w / 2, 0.12, yaw);
    const why = blocked('sign', f[0], y, f[1], f[2], y + SIGN.top, f[3], true);
    if (why) { drop('sign ' + cell, x, z, why); return false; }
    O.signs.push({ x, z, y, yaw, cell, site });
    for (const [px, pz] of posts) addBox(px - 0.07, y, pz - 0.07, px + 0.07, y + SIGN.top, pz + 0.07);
    return true;
  };
  const flag = (site: string, x: number, z: number, y: number, h: number, cell: DecalCell, yaw: number) => {
    const why = blocked('flag', x - 0.08, y, z - 0.08, x + 0.08, y + h, z + 0.08, true);
    if (why) { drop('flag', x, z, why); return false; }
    O.flags.push({ x, z, y, h, cell, yaw, site }); addBox(x - 0.06, y, z - 0.06, x + 0.06, y + h, z + 0.06); return true;
  };
  const post = (site: string, x: number, z: number, yaw = 0, deck = 2.6, s = 1.1, y = 0) => {
    const why = blocked('watch post', x - s, y, z - s, x + s, y + deck + 2.2, z + s, true);
    if (why) { drop('watch post', x, z, why); return false; }
    O.posts.push({ x, z, y, deck, s, yaw, site });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(x + sx * (s - 0.08) - 0.08, y, z + sz * (s - 0.08) - 0.08, x + sx * (s - 0.08) + 0.08, y + deck, z + sz * (s - 0.08) + 0.08);
    addBox(x - s, y + deck - 0.12, z - s, x + s, y + deck + 1.05, z + s); // deck + half walls (out of reach: 2.6 m)
    return true;
  };
  const keepWall = (x: number, z: number, nx: number, nz: number, w: number) => {
    const ax = Math.abs(nz) > 0.5; // wall along x
    O.wallKeep.push(ax ? [x - w / 2 - 0.4, z - 0.6, x + w / 2 + 0.4, z + 0.6] : [x - 0.6, z - w / 2 - 0.4, x + 0.6, z + w / 2 + 0.4]);
  };
  /** Wall paint. (x, z) on the wall face; normal (nx, nz) outward. */
  /** Is there a solid wall right behind this paint rectangle everywhere (no paint over doors, windows or air)? */
  const onWall = (x: number, z: number, nx: number, nz: number, y: number, w: number, h: number) => {
    for (const a of [-0.45, 0, 0.45]) for (const b of [-0.45, 0, 0.45]) {
      const px = x - nx * 0.06 + -nz * a * w, pz = z - nz * 0.06 + nx * a * w, py = y + b * h;
      if (!solids.some((q) => px > q.min.x && px < q.max.x && pz > q.min.z && pz < q.max.z && py > q.min.y && py < q.max.y)) return false;
    }
    return true;
  };
  const paint = (site: string, cell: DecalCell, x: number, z: number, nx: number, nz: number, y: number, w: number, h: number, tilt = 0, off?: number) => {
    if (!onWall(x, z, nx, nz, y, w, h)) { drop('paint ' + cell, x, z, 'no wall behind it'); return; }
    O.decals.push({ cell, x, y, z, nx, nz, w, h, tilt, off: off ?? 0.034 + (O.decals.length % 3) * 0.004, site });
    keepWall(x, z, nx, nz, w); // fresh paint: no old ivy growing over it
  };
  const floor = (site: string, cell: DecalCell, x: number, z: number, w: number, h: number, yaw = 0, y = 0.022) => O.floor.push({ cell, x, z, y: y + (O.floor.length % 4) * 0.002, w, h, yaw, site });
  const sheet = (site: string, x: number, z: number, nx: number, nz: number, y0: number, y1: number, w: number, col: [number, number, number], tilt = 0, fence = false) => {
    const off = (fence ? 0.075 : 0.16) + (O.sheets.filter((s) => Math.hypot(s.x - x, s.z - z) < 4).length % 4) * 0.022;
    O.sheets.push({ x, z, nx, nz, y0, y1, w, tilt, off, col, site, both: fence }); if (!fence) keepWall(x, z, nx, nz, w);
  };
  const board = (site: string, x: number, z: number, nx: number, nz: number, y0: number, y1: number, w: number, off = 0.2) => {
    O.boards.push({ x, z, nx, nz, y0, y1, w, off, seed: seedN++ * 6151, site }); keepWall(x, z, nx, nz, w);
  };

  // =================================================================================== MEGA MARKET — the stronghold
  // The Butcher's crew holds the main shop: reinforced door, boarded windows, scrap-metal patches, stake barricades
  // and two sandbag guard nests out front, crew paint on every face, a lookout + flags on the roof, and a camp inside
  // (beds by the west wall, a fire barrel, the crew's table, stolen supplies stacked by the east wall).
  {
    const S = 'mega', FZ = -28.1, WX = -24.05, EX = 23.6; // outside wall faces (south, west, east)
    // windows on the south face: the outer four get planks (the middle two hide behind the MEGA MARKET sign)
    for (const x of [-18, -12, 12, 18]) board(S, x, FZ, 0, -1, 4.32, 5.78, 3.36, 0.22);
    // main door: heavy timbers round it, scrap sheets patched over the wall either side and above it
    O.frames.push({ x0: -3.23, x1: 2.77, z: FZ, nx: 0, nz: -1, h: 2.6, off: 0.24, along: 'x', site: S });
    sheet(S, -4.75, FZ, 0, -1, 0.05, 2.45, 1.9, [0.62, 0.92, 0.95], 0.03);
    sheet(S, 4.35, FZ, 0, -1, 0.05, 2.25, 1.7, [1.08, 0.7, 0.5], -0.04);
    sheet(S, -1.2, FZ, 0, -1, 2.95, 3.5, 2.6, [0.95, 0.93, 0.86], 0.02);
    sheet(S, 1.4, FZ, 0, -1, 2.92, 3.48, 1.7, [0.75, 0.88, 0.62], -0.05);
    sheet(S, -21.5, FZ, 0, -1, 0.05, 1.9, 2.1, [0.8, 0.82, 0.86], 0.05);
    sheet(S, 21.2, FZ, 0, -1, 0.05, 2.2, 1.8, [0.62, 0.92, 0.95], -0.03);
    // side doors: timbers + a sheet over the lintel
    O.frames.push({ x0: -15.5, x1: -12.5, z: WX, nx: -1, nz: 0, h: 2.6, off: 0.24, along: 'z', site: S });
    O.frames.push({ x0: -15.5, x1: -12.5, z: EX, nx: 1, nz: 0, h: 2.6, off: 0.24, along: 'z', site: S });
    sheet(S, WX, -14, -1, 0, 2.95, 3.55, 3.4, [1.08, 0.7, 0.5], 0.03);
    sheet(S, EX, -14, 1, 0, 2.95, 3.55, 3.4, [0.62, 0.92, 0.95], -0.02);
    sheet(S, WX, -10.2, -1, 0, 0.05, 2.3, 2.0, [0.95, 0.93, 0.86], -0.04);
    // crew paint (south face — under the windows, never on the sign or the door)
    paint(S, 'g_butcherword', -15.2, FZ, 0, -1, 2.05, 4.2, 2.1, -0.05);
    paint(S, 'f_butcher', -9.1, FZ, 0, -1, 2.55, 2.4, 1.2, 0.08);
    paint(S, 'g_keepout', 9.6, FZ, 0, -1, 2.1, 4.4, 2.2, 0.04);
    paint(S, 'g_tally', -6.9, FZ, 0, -1, 1.15, 1.5, 0.75, -0.03);
    paint(S, 'g_holes', 5.9, FZ, 0, -1, 1.45, 1.8, 0.9, 0.1);
    paint(S, 'g_ours', 16.2, FZ, 0, -1, 2.3, 3.8, 1.9, -0.07);
    paint(S, 'g_scorch', 13.3, FZ, 0, -1, 1.0, 3.4, 1.7, 0);
    paint(S, 'f_butcher', 20.6, FZ, 0, -1, 3.2, 2.0, 1.0, -0.1);
    // west face (shop part + storage part) and east face south of the door (the roof route is further north)
    paint(S, 'g_territory', WX, -21.6, -1, 0, 2.1, 4.4, 2.2, 0.03);
    paint(S, 'f_butcher', WX, -25.8, -1, 0, 3.6, 2.0, 1.0, 0.05);
    paint(S, 'g_nothuman', WX, -4.2, -1, 0, 2.2, 4.0, 2.0, -0.06);
    paint(S, 'g_arrow', WX, 0.6, -1, 0, 1.3, 2.8, 1.4, 0.04);
    paint(S, 'g_turnback', EX, -9.0, 1, 0, 2.2, 3.4, 1.7, 0.05);
    paint(S, 'g_butcherword', EX, -3.0, 1, 0, 2.2, 4.0, 2.0, -0.04);
    // out front: two sandbag guard nests beside the door lane, stake rows along the pavement, warning boards
    bags(S, -7.0, -31.45, -4.55, -30.85); bags(S, -7.0, -30.85, -6.4, -29.75);
    bags(S, 5.1, -31.45, 7.4, -30.85); bags(S, 6.8, -30.85, 7.4, -29.75);
    stakes(S, -11.2, -31.1, -7.7, -31.1, 0, -1); stakes(S, 8.3, -31.1, 12.4, -31.1, 0, -1);
    thing(S, 'drum', -7.6, -29.6); thing(S, 'tyres', 8.0, -29.5);
    sign(S, -17.2, -31.6, 0, 'w_keepout'); sign(S, 18.2, -31.4, 0.18, 'w_turnback');
    floor(S, 'g_scorch', 11.8, -33.6, 3.2, 1.8, 0.4); floor(S, 'g_scorch', -8.6, -34.2, 2.4, 1.4, -0.7);
    // roof: lookout nest over the door + two crew flags at the front corners
    const RY = 7.35;
    bags(S, -2.6, -27.75, 2.2, -27.25, 0.9, RY); bags(S, -2.6, -27.25, -2.1, -26.05, 0.9, RY); bags(S, 1.7, -27.25, 2.2, -26.05, 0.9, RY);
    flag(S, -22.6, -26.9, RY, 3.4, 'c_butcher', 0.2); flag(S, 12.6, -27.0, RY, 3.0, 'c_butcher', -0.25);
    thing(S, 'drum', -1.6, -25.2, 0, RY); thing(S, 'sleepbag', 0.8, -24.8, 0.3, RY);
    // inside: sleeping area along the west wall (south of the side door), the crew's table + fire barrel,
    // stolen supplies stacked by the east wall
    thing(S, 'mattress', -19.6, -21.8, Math.PI / 2); thing(S, 'mattress', -18.2, -22.0, Math.PI / 2 + 0.12); thing(S, 'sleepbag', -16.8, -23.0, Math.PI / 2 - 0.1);
    thing(S, 'cot', -19.4, -19.6, Math.PI / 2); thing(S, 'rug', -14.6, -20.4, 0.1);
    thing(S, 'firebarrel', -13.4, -16.8); thing(S, 'table', -10.6, -19.6, 0.05); thing(S, 'chair', -10.5, -18.6, 0.3); thing(S, 'chair', -11.8, -19.9, Math.PI / 2 + 0.4); thing(S, 'chair', -9.4, -20.3, -1.9);
    thing(S, 'water', -16.4, -18.2, 0.4);
    thing(S, 'supplies', 16.4, -20.7); thing(S, 'supplies', 16.5, -18.9, 0.05); thing(S, 'crate', 14.6, -20.8, 0.1);
    thing(S, 'water', 14.6, -19.0, 1.2); thing(S, 'drum', 18.4, -18.4); thing(S, 'drum', 18.3, -21.0);
    thing(S, 'bench', 15.0, -16.6, 0);
  }

  // =================================================================================== REPAIR GARAGE — Grease Rats' hideout
  // A bandit gang lives in the workshop: scrap sheets wired to the front fence, a barricade of car doors and tyres in
  // front of bay 2, a lookout post in the yard, gang paint, a sandbag post at the west gate, beds + a table + a fire
  // barrel in the hall, stolen supplies by the back wall and a campfire behind the hall.
  {
    const S = 'garage', NZ = -16.85, WXo = 54.85, SZ = -33.15, OF = -16.88, FZ = -6.0;
    const TEAL: [number, number, number] = [0.62, 0.92, 0.95], RUST: [number, number, number] = [1.08, 0.7, 0.5], CREAM: [number, number, number] = [0.95, 0.93, 0.86], OLIVE: [number, number, number] = [0.75, 0.88, 0.62];
    // front fence: scrap sheets wired on (both sides painted), leaving the driveway + bay gate open
    sheet(S, 58.4, FZ, 0, 1, 0.05, 1.95, 1.7, RUST, 0.03, true); sheet(S, 60.25, FZ, 0, 1, 0.05, 1.85, 1.6, TEAL, -0.04, true); sheet(S, 62.35, FZ, 0, 1, 0.05, 2.0, 1.9, CREAM, 0.02, true);
    sheet(S, 72.2, FZ, 0, 1, 0.05, 1.9, 1.8, OLIVE, -0.03, true); sheet(S, 74.3, FZ, 0, 1, 0.05, 2.0, 1.8, RUST, 0.04, true); sheet(S, 76.5, FZ, 0, 1, 0.05, 1.8, 1.7, TEAL, 0, true); sheet(S, 78.5, FZ, 0, 1, 0.05, 1.95, 1.8, CREAM, -0.03, true);
    // hall front: gang paint between the bays, patches on the narrow wall ends + the office
    paint(S, 'g_ratsword', 64.0, NZ, 0, 1, 2.0, 3.9, 1.95, 0.04);
    paint(S, 'f_rats', 78.05, OF, 0, 1, 2.1, 2.6, 1.3, -0.06);
    sheet(S, 55.8, NZ, 0, 1, 0.05, 2.6, 1.3, RUST, 0.02); sheet(S, 72.2, NZ, 0, 1, 0.05, 2.3, 1.3, TEAL, -0.03);
    junk(S, 69.8, -13.9, 73.4, -13.9, 0, 1);
    thing(S, 'tyres', 55.7, -15.3); thing(S, 'drum', 55.4, -14.3); thing(S, 'firebarrel', 74.4, -14.0);
    any(() => post(S, 76.6, -8.2, 0), () => post(S, 52.2, -9.0, 0));
    flag(S, 78.7, -8.6, 0, 4.6, 'c_rats', 2.6); flag(S, 49.4, -7.9, 0, 4.2, 'c_rats', 0.4);
    any(() => sign(S, 61.2, -4.4, Math.PI, 'w_notres'), () => sign(S, 76.0, -4.4, Math.PI, 'w_notres'), () => sign(S, 46.7, -12.0, Math.PI / 2, 'w_notres'));
    floor(S, 'g_scorch', 63.6, -15.4, 2.6, 1.5, 0.3);
    // west side: paint, patches, a sandbag post inside the west gate, a warning board outside it
    paint(S, 'g_notres', WXo, -21.0, -1, 0, 2.1, 4.0, 2.0, 0.03); paint(S, 'f_rats', WXo, -30.6, -1, 0, 2.7, 2.0, 1.0, -0.05);
    sheet(S, WXo, -18.4, -1, 0, 0.05, 2.4, 1.6, OLIVE, 0.04); sheet(S, WXo, -32.0, -1, 0, 0.05, 2.0, 1.4, RUST, -0.03);
    bags(S, 49.4, -32.1, 51.7, -31.5); bags(S, 51.1, -31.5, 51.7, -30.5);
    sign(S, 46.7, -31.5, Math.PI / 2, 'w_turnback');
    // back wall: timbers round the back door, paint, fight damage
    O.frames.push({ x0: 63.2, x1: 65.8, z: SZ, nx: 0, nz: -1, h: 2.6, off: 0.24, along: 'x', site: S });
    paint(S, 'g_turnback', 58.8, SZ, 0, -1, 2.2, 3.6, 1.8, -0.04); paint(S, 'g_holes', 60.9, SZ, 0, -1, 1.3, 1.8, 0.9, 0.05); paint(S, 'g_tally', 71.4, SZ, 0, -1, 1.5, 1.5, 0.75, 0.03);
    sheet(S, 56.3, SZ, 0, -1, 0.05, 2.2, 1.6, TEAL, 0.03);
    // inside the hall: beds in the south-west corner, the gang's table + fire barrel, stolen supplies by the back wall
    thing(S, 'mattress', 56.6, -30.6, Math.PI / 2); thing(S, 'sleepbag', 57.8, -30.8, Math.PI / 2 + 0.1); thing(S, 'cot', 59.6, -31.4, 0.04);
    thing(S, 'water', 59.6, -30.3, 0.5);
    thing(S, 'table', 66.5, -21.8, 0.08); thing(S, 'chair', 66.4, -20.8, 0.2); thing(S, 'chair', 67.7, -22.2, -1.4); thing(S, 'chair', 65.3, -22.4, 1.9);
    thing(S, 'firebarrel', 68.4, -24.6);
    thing(S, 'supplies', 69.6, -29.4); thing(S, 'supplies', 69.6, -28.0, 0.06); thing(S, 'crate', 68.0, -29.2, 0.12);
    thing(S, 'mattress', 78.3, -19.6, Math.PI / 2 + 0.05); thing(S, 'rug', 77.0, -20.2, 0.1);
    // behind the hall: the gang's campfire with a cooking pot
    any(() => thing(S, 'campfire', 58.5, -38.0), () => thing(S, 'campfire', 60.0, -38.6), () => thing(S, 'campfire', 61.6, -40.6));
    any(() => thing(S, 'sleepbag', 57.2, -40.0, 0.4), () => thing(S, 'sleepbag', 60.0, -40.4, -0.3));
  }

  // =================================================================================== PETROL STATION — quarantine, then the Scrap Kings
  // First the government sealed the crash site (QUARANTINE / BIOHAZARD / RESTRICTED / UNKNOWN ORGANISM boards, all now
  // dented and rusty); then a scavenger gang moved in anyway: crowns sprayed over the government signs, tents and a
  // campfire on the forecourt (the walkways round the shop + saucer stay open), a sandbag post inside the south gap, a lookout post, flags on
  // the canopy. The saucer, the FBI camp and the cordon openings stay exactly as they were.
  {
    const S = 'petrol', WX = 48.0, NZ = 40.5, EX = 63.0;
    // government boards at the two cordon openings (outside) and round the saucer
    sign(S, 46.9, 30.5, Math.PI / 2, 's_quarantine');
    any(() => sign(S, 57.6, 9.3, 0, 's_quarantine'), () => sign(S, 67.6, 9.3, 0, 's_quarantine'));
    any(() => sign(S, 68.2, 9.4, 0.12, 's_biohazard'), () => sign(S, 70.6, 9.4, 0, 's_biohazard'));
    sign(S, 77.4, 18.8, 0, 's_organism');
    // the gang's own board inside the west gap
    // shop walls: printed RESTRICTED + BIOHAZARD panels, then gang paint (a crown right over the government panel)
    paint(S, 's_restricted', EX, 36.2, 1, 0, 2.5, 2.1, 1.05, 0.02, 0.034);
    paint(S, 'f_kings', EX, 36.7, 1, 0, 2.2, 1.5, 0.75, -0.18, 0.046);
    paint(S, 's_biohazard', WX, 38.0, -1, 0, 2.6, 2.0, 1.0, -0.03, 0.034);
    paint(S, 'g_kingsword', WX, 34.0, -1, 0, 2.6, 3.8, 1.9, 0.04, 0.042);
    paint(S, 'g_ours', 51.2, NZ, 0, 1, 2.3, 3.6, 1.8, 0.05); paint(S, 'f_kings', 56.0, NZ, 0, 1, 2.5, 2.6, 1.3, -0.04); paint(S, 'g_holes', 60.4, NZ, 0, 1, 1.6, 1.8, 0.9, 0.08);
    paint(S, 'g_nothuman', EX, 33.0, 1, 0, 1.6, 3.2, 1.6, -0.05, 0.038);
    // gang camp on the forecourt by the pumps: two tents, a campfire with sleeping bags, their board, stolen cases by the tanker
    thing(S, 'tent', 55.0, 24.0, 0); thing(S, 'tent', 57.6, 24.6, 0.18);
    thing(S, 'campfire', 53.2, 27.6); thing(S, 'sleepbag', 57.9, 27.9, -0.4); thing(S, 'sleepbag', 52.0, 29.4, 0.1);
    thing(S, 'water', 56.8, 22.4, 0.3); sign(S, 55.6, 21.9, 0.05, 'w_keepout');
    any(() => thing(S, 'supplies', 77.6, 35.6, 0.1), () => thing(S, 'supplies', 76.8, 37.4, 0));
    // defensive positions: a sandbag post inside the south gap, a lookout post in the north-east corner
    bags(S, 53.0, 11.3, 55.6, 11.9);
    post(S, 78.45, 40.0, 0);
    // flags on the canopy top and over the camp
    flag(S, 56.6, 27.9, 5.75, 3.0, 'c_kings', 0.4); any(() => flag(S, 64.9, 19.6, 5.75, 2.6, 'c_kings', -2.4), () => flag(S, 64.6, 27.9, 5.75, 2.6, 'c_kings', 2.8));
    any(() => flag(S, 66.6, 39.6, 0, 4.2, 'c_torn', 1.2), () => flag(S, 66.4, 31.0, 0, 4.2, 'c_torn', 1.0));
    floor(S, 'g_scorch', 52.6, 24.6, 3.0, 1.7, 0.6); floor(S, 'g_scorch', 61.2, 15.4, 2.4, 1.4, -0.3);
  }

  // =================================================================================== MILITARY BASE — taken by the Red Hand
  // The army left; a raider faction holds the outpost now: red handprints slapped over the MILITARY OUTPOST board and
  // the old army signs, windows boarded, timbers on the doors, torn Red Hand flags on the HQ roof, a tower and the
  // gate, crew paint on every building, and their living area in the strip behind the HQ (tents, campfire, beds,
  // supplies) watched from a lookout post in the north-west corner.
  {
    const S = 'military', FZ = 13.88, HS = 52.85, HE = -58.85, HW = -75.15, HN = 67.15, CS = 43.85, CE = -44.85;
    // outside: handprints over the MILITARY OUTPOST board (in front of it), crew paint on the fence panels
    paint(S, 'f_hand', -68.4, FZ, 0, -1, 2.1, 3.4, 1.7, 0.08, 0.115);
    paint(S, 'g_ours', -76.6, FZ, 0, -1, 1.9, 3.6, 1.8, -0.04, 0.06); paint(S, 'g_turnback', -49.2, FZ, 0, -1, 1.9, 3.8, 1.9, 0.05, 0.06);
    any(() => sign(S, -66.6, 18.6, 0, 's_milx'), () => sign(S, -73.0, 21.6, 0, 's_milx'));
    // HQ: paint, boarded windows (ground + upper), timbers on the side door
    paint(S, 'f_hand', -73.0, HS, 0, -1, 2.0, 1.8, 0.9, 0.1); paint(S, 's_milx', -63.3, HS, 0, -1, 2.4, 1.3, 0.65, -0.03);
    paint(S, 'g_territory', HW, 60.6, -1, 0, 2.4, 4.4, 2.2, 0.03); paint(S, 'f_hand', HW, 54.0, -1, 0, 2.8, 1.6, 0.8, -0.1);
    paint(S, 'g_nothuman', HE, 59.7, 1, 0, 2.5, 3.0, 1.5, -0.04); paint(S, 'g_holes', HE, 54.3, 1, 0, 1.5, 1.8, 0.9, 0.06);
    paint(S, 'f_hand', -72.7, HN, 0, 1, 2.2, 2.6, 1.3, 0.05); paint(S, 'g_keepout', -66.2, HN, 0, 1, 2.0, 4.0, 2.0, -0.03);
    board(S, -61.5, HS, 0, -1, 1.0, 2.25, 2.2); board(S, HE, 57.0, 1, 0, 1.0, 2.25, 2.0); board(S, -73.0, HS, 0, -1, 5.3, 6.55, 2.0); board(S, HW, 56.0, -1, 0, 5.3, 6.55, 2.0);
    O.frames.push({ x0: 63.6, x1: 65.8, z: HE, nx: 1, nz: 0, h: 2.3, off: 0.24, along: 'z', site: S });
    sheet(S, HE, 62.4, 1, 0, 0.05, 2.3, 1.8, [1.08, 0.7, 0.5], 0.03);
    // command building: paint, door timbers
    paint(S, 'g_ours', -54.6, CS, 0, -1, 1.8, 4.0, 2.0, 0.04); paint(S, 'f_hand', -47.5, CS, 0, -1, 2.0, 2.4, 1.2, -0.06);
    paint(S, 'g_tally', CE, 48.0, 1, 0, 1.3, 1.5, 0.75, 0.02);
    O.frames.push({ x0: -52.3, x1: -50.1, z: CS, nx: 0, nz: -1, h: 2.3, off: 0.24, along: 'x', site: S });
    // torn Red Hand flags: HQ roof, the south-east tower roof, inside the gate
    flag(S, -73.6, 54.2, 7.7, 3.2, 'c_hand', 0.3); flag(S, -45.6, 18.4, 7.25, 2.4, 'c_hand', -0.5);
    any(() => flag(S, -64.8, 17.4, 0, 4.4, 'c_hand', 0.9), () => flag(S, -66.0, 20.4, 0, 4.4, 'c_hand', 0.9));
    // living area behind the HQ: tents, campfire, beds, supplies; lookout post in the north-west corner
    thing(S, 'tent', -55.5, 69.6, 0); thing(S, 'tent', -52.4, 68.8, 0.12);
    thing(S, 'campfire', -48.8, 69.2); thing(S, 'sleepbag', -50.9, 66.9, 0.4); thing(S, 'sleepbag', -48.6, 67.4, 0.2);
    thing(S, 'supplies', -61.0, 68.6);
    thing(S, 'water', -58.2, 70.4, 0.2); any(() => thing(S, 'crate', -59.6, 70.2), () => thing(S, 'crate', -60.6, 70.3));
    any(() => post(S, -78.6, 69.0, 0), () => post(S, -78.6, 66.0, 0));
    // upstairs in the HQ: their beds
    const F1 = 4.3;
    any(() => thing(S, 'mattress', -64.0, 64.8, 0, F1), () => thing(S, 'mattress', -66.5, 65.6, 0, F1), () => thing(S, 'mattress', -70.0, 65.6, 0, F1));
    any(() => thing(S, 'sleepbag', -61.4, 60.0, Math.PI / 2, F1), () => thing(S, 'sleepbag', -61.4, 56.0, Math.PI / 2, F1));
    floor(S, 'g_scorch', -60.4, 30.6, 2.8, 1.6, 0.2); floor(S, 'g_scorch', -50.0, 40.0, 2.2, 1.3, -0.5);
  }
  return O;
}
