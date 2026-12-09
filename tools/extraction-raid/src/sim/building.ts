// BASE BUILDING (Dec 2026, Dainis: "like H1Z1 Just Survive — big squares, wood or metal sheets, primitive handmade;
// foundations, walls, floors, ramps; nothing hangs in the air"). Pure data + rules, no rendering: the World keeps the
// placed pieces, the renderer draws them (render/build) and online guests get the list from the host.
//
// GRID: square cells (BUILD.cell m) inside the build area north of the city (where the ancient forest was). A storey is
// BUILD.storey m: walls stand on a foundation (level 0) or on a floor (level 1+). Pieces:
//   found   = foundation slab on the ground (the only thing that touches the ground)
//   wall / doorway / window = on a cell EDGE
//   floor   = a slab on top of walls (a ceiling / the next storey's floor)
//   ramp    = fills one cell, rises one storey
//   door    = goes into a doorway; E opens / closes it
// SUPPORT: every piece must lead down to a foundation. A wall stands on a foundation, on the wall below it or on the
// edge of a floor; a floor rests on a wall under one of its edges (or sticks out ONE cell from such a floor); a ramp
// stands on a foundation or a floor; a door hangs in its doorway. When a piece is destroyed, everything that loses
// its support comes down with it (collapse).
import type { Box } from './mapData';
import type { ItemCategory, ItemStack } from './items';
import { v3, type V3 } from './math';

export const BUILD = {
  cell: 4, storey: 3, wallH: 2.8, slab: 0.2, found: 0.4, wallT: 0.26, maxLevel: 3,
  /** how far from your eyes you can place (m) */
  reach: 8,
  /** build area: cells x0 + i·cell, z0 + j·cell, i < nx, j < nz (minus the corner next to Warehouse 2, see buildable) */
  x0: -38, z0: 56, nx: 27, nz: 9,
  door: { w: 1.3, h: 2.2 }, window: { w: 1.4, sill: 1.0, top: 2.0 },
  /** ramp steps (collision): 10 steps of 0.3 m — you walk up without jumping */
  rampSteps: 10,
} as const;

export type PieceKind = 'found' | 'wall' | 'doorway' | 'window' | 'floor' | 'ramp' | 'door' | FurnKind;
/** v1.210.0 base furniture: stands on one of the four 2×2 m spots of a foundation / floor (q = 0..3), boxes stack (s). */
export type FurnKind = 'bench' | 'matbox' | 'weapbox' | 'armcab' | 'ammobox' | 'bed' | 'spikes' | 'barricade' | 'sentry';
export interface FurnSpec {
  name: string; /** size: along the local x (w), across (d), height (h) */ w: number; d: number; h: number;
  /** stackable on top of the same kind, up to `stack` high */ stack: number;
  /** storage: stacks it holds + what goes in (by item category) */ slots: number; holds: ItemCategory[];
  recipe: [string, number][]; hp: number; /** must be built near a workbench */ bench: boolean; desc: string;
  /** v1.219.0 defences: may stand on bare ground (l 0) in the build area, not only on a foundation */ ground?: boolean;
  /** profile unlock needed (a story recipe) */ needs?: string;
}
export const FURN: Record<FurnKind, FurnSpec> = {
  bench: { name: 'Workbench', w: 1.7, d: 0.8, h: 0.95, stack: 1, slots: 0, holds: [], recipe: [['planks', 14]], // v1.221.0: planks only (a new player has no scrap yet)
    hp: 600, bench: false,
    desc: 'You need one in your base to build storage boxes. Later: repairs and traps.' },
  matbox: { name: 'Material box', w: 1.3, d: 0.85, h: 0.75, stack: 3, slots: 8, holds: ['building', 'material'], recipe: [['planks', 6]], hp: 400, bench: true,
    desc: 'Holds planks, metal sheets and bricks. The hammer also builds with what is inside.' },
  weapbox: { name: 'Weapon box', w: 1.6, d: 0.6, h: 0.55, stack: 3, slots: 6, holds: ['weapon'], recipe: [['planks', 6], ['scrap', 1]], hp: 500, bench: true,
    desc: 'A long crate for weapons.' },
  armcab: { name: 'Armour cabinet', w: 1.1, d: 0.6, h: 1.9, stack: 1, slots: 6, holds: ['armor', 'helmet'], recipe: [['planks', 8], ['scrap', 1]], hp: 500, bench: true,
    desc: 'A tall cabinet for armour and helmets.' },
  bed: { name: 'Sleeping mat', w: 1.95, d: 0.85, h: 0.14, stack: 1, slots: 0, holds: [], recipe: [['planks', 4]], hp: 300, bench: false,
    desc: 'Your respawn point: die on the main map and you wake up here (your things stay where you fell). E on a mat makes it yours.' },
  ammobox: { name: 'Ammo box', w: 0.75, d: 0.45, h: 0.45, stack: 3, slots: 6, holds: ['ammo', 'throwable'], recipe: [['planks', 3], ['scrap', 2]], hp: 450, bench: true,
    desc: 'A small metal can for arrows, stones and bolas.' },
  // ---- v1.219.0 DEFENCES (Dainis): slow down and hurt the raiders that come for your boxes
  spikes: { name: 'Spike trap', w: 1.8, d: 1.8, h: 0.42, stack: 1, slots: 0, holds: [], recipe: [['planks', 6]], hp: 260, bench: false, ground: true,
    desc: 'Sharpened stakes on a frame. Enemies walking over it are slowed and hurt; it wears down as they do.' },
  barricade: { name: 'Barricade', w: 1.9, d: 0.6, h: 1.3, stack: 1, slots: 0, holds: [], recipe: [['planks', 8]], hp: 520, bench: false, ground: true,
    desc: 'A crossed-plank barricade. Raiders have to go round it or smash it.' },
  sentry: { name: 'Sentry', w: 0.9, d: 0.9, h: 1.4, stack: 1, slots: 0, holds: [], recipe: [['planks', 10], ['scrap', 6], ['metal_sheet', 4]], hp: 420, bench: false, ground: true, needs: 'recipe:sentry',
    desc: 'An automatic arrow thrower on a post: it shoots at enemies it can see within 22 m. Learnt from the story.' },
};
/** v1.219.0 defence numbers. */
export const DEFENCE = {
  spikes: { slow: 0.45, dmg: 6, tick: 0.5, wear: 8 },
  sentry: { range: 22, every: 1.15, dmg: 16, speed: 46 },
};
export const isFurn = (k: PieceKind | string): k is FurnKind => k in FURN;
/** v1.212.0 SALVAGE: the build hammer pulls apart abandoned cars / trucks, pallets, crates and drums (held, makes noise).
 *  uses = how many times per raid, give = [item, n] each time. */
export const SALVAGE: Record<string, { name: string; uses: number; give: [string, number]; time: number }> = {
  car: { name: 'Car wreck', uses: 3, give: ['scrap', 3], time: 3 }, // v1.219.0: metal sheets only from the garage
  truck: { name: 'Truck wreck', uses: 4, give: ['scrap', 4], time: 3.5 },
  pallets: { name: 'Pallets', uses: 2, give: ['planks', 6], time: 2.5 },
  crate: { name: 'Wooden crate', uses: 2, give: ['planks', 4], time: 2.2 },
  drum: { name: 'Old drum', uses: 1, give: ['scrap', 1], time: 2 },
};
/** v1.213.0 WORKBENCH: what it makes (materials come from the backpack + nearby material boxes). */
export const BENCH_MAKE: { id: string; name: string; give: [string, number]; cost: [string, number][] }[] = [
  { id: 'arrows', name: '15 arrows', give: ['arrows', 15], cost: [['planks', 3]] },
  { id: 'stones', name: '15 stones', give: ['stones', 15], cost: [['planks', 2], ['scrap', 1]] },
  { id: 'bolas', name: 'Bolas', give: ['bolas', 1], cost: [['planks', 2], ['scrap', 1]] },
  { id: 'repair_kit', name: 'Repair kit', give: ['repair_kit', 1], cost: [['scrap', 3], ['planks', 2]] },
];
/** Repairing worn gear at the workbench: back to full; scrap by rarity (common 1 … legendary 5) + 2 planks. */
export const benchRepairCost = (tier: number): [string, number][] => [['scrap', 1 + tier], ['planks', 2]];
/** How far salvaging is heard (m). */
export const SALVAGE_NOISE = 20;
/** How long a dead player's things stay on the ground on the main map before they rot away (s). */
export const CORPSE_TIME = 600;
/** How close a workbench has to be for a storage box (m). Also how far the hammer reaches into material boxes. */
export const BENCH_RANGE = 16;
export type BuildMat = 'wood' | 'metal' | 'brick';
/** Edge direction: 'x' = an edge running along x (south edge of cell i,j), 'z' = along z (west edge of cell i,j). */
export type EdgeDir = 'x' | 'z';
export interface Piece {
  id: number; k: PieceKind; m: BuildMat; i: number; j: number; l: number;
  d?: EdgeDir; r?: number; hp: number; max: number; open?: boolean;
  /** furniture: spot on the cell (0..3), stack level, what is stored inside */
  q?: number; s?: number; items?: (ItemStack | null)[];
  /** sleeping mat: the players who sleep here (respawn) */
  own?: number[];
  /** v1.219.0 defences: standing on bare ground (no foundation under it) */
  gnd?: boolean;
  /** sentry (not sent online): seconds until the next shot, facing */
  cool?: number; aim?: number;
}
/** What the build hammer can do (the bar order). */
export const PIECES: { k: PieceKind | 'remove'; name: string; icon: string }[] = [
  { k: 'found', name: 'Foundation', icon: '⬛' },
  { k: 'wall', name: 'Wall', icon: '🧱' },
  { k: 'doorway', name: 'Doorway', icon: '🚪' },
  { k: 'window', name: 'Window wall', icon: '🪟' },
  { k: 'floor', name: 'Floor / ceiling', icon: '🟫' },
  { k: 'ramp', name: 'Ramp', icon: '📐' },
  { k: 'door', name: 'Door', icon: '🔒' },
  { k: 'bench', name: 'Workbench', icon: '🛠' },
  { k: 'matbox', name: 'Material box', icon: '📦' },
  { k: 'weapbox', name: 'Weapon box', icon: '🏹' },
  { k: 'armcab', name: 'Armour cabinet', icon: '🛡' },
  { k: 'ammobox', name: 'Ammo box', icon: '🎯' },
  { k: 'bed', name: 'Sleeping mat', icon: '🛏' },
  { k: 'spikes', name: 'Spike trap', icon: '⚠' },
  { k: 'barricade', name: 'Barricade', icon: '✚' },
  { k: 'sentry', name: 'Sentry', icon: '🎯' },
  { k: 'remove', name: 'Take down', icon: '✖' },
];
export const MATS: { m: BuildMat; item: string; name: string }[] = [
  { m: 'wood', item: 'planks', name: 'Wood' },
  { m: 'metal', item: 'metal_sheet', name: 'Metal' },
  { m: 'brick', item: 'bricks', name: 'Brick' },
];
/** v1.209.0: building takes time — hold the hammer on the spot (seconds, by material; foundations ×1.5, doors ×0.6). */
export const BUILD_TIME: Record<BuildMat, number> = { wood: 2.0, metal: 3.4, brick: 2.6 };
export const buildTime = (k: PieceKind, m: BuildMat) => (isFurn(k) ? (k === 'bench' || k === 'sentry' ? 3 : k === 'bed' ? 1.5 : 2) : BUILD_TIME[m] * (k === 'found' ? 1.5 : k === 'door' ? 0.6 : 1));
/** Taking a piece down with the hammer (hold). */
export const TAKE_DOWN_TIME = 1.5;
/** Repairing: hold the hammer on a hurt piece — every REPAIR.time s it gets REPAIR.share of its health back for REPAIR.cost of its full price. */
export const REPAIR = { time: 1.8, share: 0.25, cost: 0.25 };
/** Hurt, or an enemy hunting you nearby = no NEW pieces for this many seconds (repairs still work). */
export const COMBAT_LOCK = { hurt: 10, range: 30 };
export const repairCost = (k: PieceKind) => Math.max(1, Math.ceil(COST[k] * REPAIR.cost));
export const COST: Record<PieceKind, number> = { found: 8, wall: 4, doorway: 3, window: 3, floor: 4, ramp: 4, door: 3, bench: 14, matbox: 6, weapbox: 8, armcab: 10, ammobox: 5, bed: 4, spikes: 6, barricade: 8, sentry: 10 };
/** What a piece costs: [item, count] (structure pieces = the chosen material, furniture = its recipe). */
export const costOf = (k: PieceKind, m: BuildMat): [string, number][] => (isFurn(k) ? FURN[k].recipe : [[MATS.find((x) => x.m === m)!.item, COST[k]]]);
const HP_WOOD: Record<Exclude<PieceKind, FurnKind>, number> = { found: 1000, wall: 500, doorway: 400, window: 400, floor: 400, ramp: 400, door: 300 };
export const hpOf = (k: PieceKind, m: BuildMat) => (isFurn(k) ? FURN[k].hp : Math.round(HP_WOOD[k] * (m === 'metal' ? 4 : m === 'brick' ? 2.5 : 1)));
/** Share of the materials you get back when you take a piece down with the hammer. */
export const REFUND = 0.5;
export const PIECE_NAME: Record<PieceKind, string> = { found: 'Foundation', wall: 'Wall', doorway: 'Doorway', window: 'Window wall', floor: 'Floor', ramp: 'Ramp', door: 'Door', bench: 'Workbench', matbox: 'Material box', weapbox: 'Weapon box', armcab: 'Armour cabinet', ammobox: 'Ammo box', bed: 'Sleeping mat', spikes: 'Spike trap', barricade: 'Barricade', sentry: 'Sentry' };

/** The build area: every cell except the corner north of Warehouse 2's fence (x < -6, z < 68). */
export const buildable = (i: number, j: number) => i >= 0 && j >= 0 && i < BUILD.nx && j < BUILD.nz && !(i < 8 && j < 3);
/** Outline of the build area as rectangles [x0, z0, x1, z1] (for clearing the ground + the minimap). */
export const BUILD_RECTS: [number, number, number, number][] = [
  [BUILD.x0 + 8 * BUILD.cell, BUILD.z0, BUILD.x0 + BUILD.nx * BUILD.cell, BUILD.z0 + 3 * BUILD.cell],
  [BUILD.x0, BUILD.z0 + 3 * BUILD.cell, BUILD.x0 + BUILD.nx * BUILD.cell, BUILD.z0 + BUILD.nz * BUILD.cell],
];
export const cellX = (i: number) => BUILD.x0 + i * BUILD.cell;
export const cellZ = (j: number) => BUILD.z0 + j * BUILD.cell;
export const levelY = (l: number) => BUILD.found + l * BUILD.storey;
export const cellOf = (x: number, z: number): [number, number] => [Math.floor((x - BUILD.x0) / BUILD.cell), Math.floor((z - BUILD.z0) / BUILD.cell)];
export const isEdge = (k: PieceKind | string) => k === 'wall' || k === 'doorway' || k === 'window' || k === 'door';
/** The two cells on either side of an edge. */
export const edgeCells = (d: EdgeDir, i: number, j: number): [number, number][] => (d === 'x' ? [[i, j], [i, j - 1]] : [[i, j], [i - 1, j]]);
export const edgeOk = (d: EdgeDir, i: number, j: number) => edgeCells(d, i, j).some(([a, b]) => buildable(a, b));
/** Ramp direction r: 0 = rises towards +z, 1 = +x, 2 = -z, 3 = -x. */
export const RAMP_DIR: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Slot key: two pieces with the same key can't both exist. Doors have their own slot on the doorway's edge. */
export function slotKey(p: { k: PieceKind; i: number; j: number; l: number; d?: EdgeDir; q?: number; s?: number }) {
  if (isFurn(p.k)) return `F:${p.i}:${p.j}:${p.l}:${p.q ?? 0}:${p.s ?? 0}`;
  if (p.k === 'door') return `D:${p.d}:${p.i}:${p.j}:${p.l}`;
  if (isEdge(p.k)) return `E:${p.d}:${p.i}:${p.j}:${p.l}`;
  if (p.k === 'ramp') return `R:${p.i}:${p.j}:${p.l}`;
  return `C:${p.i}:${p.j}:${p.l}`; // found (l 0) / floor (l 1+)
}

const bx = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box =>
  ({ min: v3(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)), max: v3(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)), kind: 'build' });

/** Edge as a line: start (x, z), unit direction along it, and length. */
export function edgeLine(d: EdgeDir, i: number, j: number) {
  const C = BUILD.cell;
  return d === 'x' ? { x: cellX(i), z: cellZ(j), ux: 1, uz: 0, len: C } : { x: cellX(i), z: cellZ(j), ux: 0, uz: 1, len: C };
}
/** A box on an edge from `a` to `b` metres along it, y0..y1, thickness t (centred on the edge line). */
function edgeBox(d: EdgeDir, i: number, j: number, a: number, b: number, y0: number, y1: number, t: number): Box {
  const L = edgeLine(d, i, j);
  return d === 'x' ? bx(L.x + a, y0, L.z - t / 2, L.x + b, y1, L.z + t / 2) : bx(L.x - t / 2, y0, L.z + a, L.x + t / 2, y1, L.z + b);
}

/** Collision of a piece (also what shots / melee hit). */
/** Furniture footprint: centre of its spot, the box (rotation r odd = turned 90°). */
export function furnBox(p: { k: PieceKind; i: number; j: number; l: number; q?: number; s?: number; r?: number; gnd?: boolean }) {
  const f = FURN[p.k as FurnKind], q = p.q ?? 0, cx = cellX(p.i) + (q & 1 ? 3 : 1), cz = cellZ(p.j) + (q & 2 ? 3 : 1);
  const turned = (p.r ?? 0) & 1, hw = (turned ? f.d : f.w) / 2, hd = (turned ? f.w : f.d) / 2, y0 = (p.gnd ? 0 : levelY(p.l)) + (p.s ?? 0) * f.h;
  return { cx, cz, y0, hw, hd, h: f.h, box: bx(cx - hw, y0, cz - hd, cx + hw, y0 + f.h, cz + hd) };
}
export function pieceBoxes(p: Piece): Box[] {
  if (isFurn(p.k)) return [furnBox(p).box];
  const C = BUILD.cell, T = BUILD.wallT, y = levelY(p.l), H = BUILD.wallH;
  const x0 = cellX(p.i), z0 = cellZ(p.j);
  const ext = T / 2; // walls overlap at the corners (no gaps), the drawn corner posts cover the overlap
  switch (p.k) {
    case 'found': return [bx(x0, -0.6, z0, x0 + C, BUILD.found, z0 + C)];
    case 'floor': return [bx(x0, y - BUILD.slab, z0, x0 + C, y, z0 + C)];
    case 'wall': return [edgeBox(p.d!, p.i, p.j, -ext, C + ext, y, y + H, T)];
    case 'doorway': {
      const a = (C - BUILD.door.w) / 2, b = a + BUILD.door.w;
      return [edgeBox(p.d!, p.i, p.j, -ext, a, y, y + H, T), edgeBox(p.d!, p.i, p.j, b, C + ext, y, y + H, T), edgeBox(p.d!, p.i, p.j, a, b, y + BUILD.door.h, y + H, T)];
    }
    case 'window': {
      const W = BUILD.window, a = (C - W.w) / 2, b = a + W.w;
      return [edgeBox(p.d!, p.i, p.j, -ext, a, y, y + H, T), edgeBox(p.d!, p.i, p.j, b, C + ext, y, y + H, T),
        edgeBox(p.d!, p.i, p.j, a, b, y, y + W.sill, T), edgeBox(p.d!, p.i, p.j, a, b, y + W.top, y + H, T)];
    }
    case 'door': {
      if (p.open) return [];
      const a = (C - BUILD.door.w) / 2;
      return [edgeBox(p.d!, p.i, p.j, a + 0.02, a + BUILD.door.w - 0.02, y, y + BUILD.door.h - 0.02, 0.12)];
    }
    case 'ramp': {
      const [dx, dz] = RAMP_DIR[p.r ?? 0], N = BUILD.rampSteps, out: Box[] = [];
      for (let k = 0; k < N; k++) {
        const a = (k / N) * C, b = ((k + 1) / N) * C, top = y + (k / N) * BUILD.storey + 0.04; // first step barely above the floor (you can step on from the ground), the last 0.26 below the next storey
        // along the rise: from a to b metres into the cell (measured from the low end)
        if (dx === 0) { const za = dz > 0 ? z0 + a : z0 + C - b, zb = dz > 0 ? z0 + b : z0 + C - a; out.push(bx(x0, y - 0.05, za, x0 + C, top, zb)); }
        else { const xa = dx > 0 ? x0 + a : x0 + C - b, xb = dx > 0 ? x0 + b : x0 + C - a; out.push(bx(xa, y - 0.05, z0, xb, top, z0 + C)); }
      }
      return out;
    }
  }
}

/** Centre of a piece (prompts, reach, hammer target). */
export function pieceCentre(p: { k: PieceKind; i: number; j: number; l: number; d?: EdgeDir; q?: number; s?: number; r?: number; gnd?: boolean }): V3 {
  const C = BUILD.cell, y = levelY(p.l);
  if (isFurn(p.k)) { const f = furnBox(p); return v3(f.cx, f.y0 + f.h / 2, f.cz); }
  if (isEdge(p.k)) { const L = edgeLine(p.d!, p.i, p.j); return v3(L.x + L.ux * C / 2, y + (p.k === 'door' ? BUILD.door.h / 2 : BUILD.wallH / 2), L.z + L.uz * C / 2); }
  if (p.k === 'found') return v3(cellX(p.i) + C / 2, BUILD.found / 2, cellZ(p.j) + C / 2);
  if (p.k === 'floor') return v3(cellX(p.i) + C / 2, y - BUILD.slab / 2, cellZ(p.j) + C / 2);
  return v3(cellX(p.i) + C / 2, y + BUILD.storey / 2, cellZ(p.j) + C / 2); // ramp
}

/** Which pieces are held up (lead down to a foundation). Returns the set of piece ids that stand. */
export function supported(pieces: Iterable<Piece>): Set<number> {
  const list = [...pieces], by = new Map<string, Piece>();
  for (const p of list) by.set(slotKey(p), p);
  const ok = new Set<number>(), hang = new Map<number, number>(); // floor id → cells away from a wall-held floor
  const has = (key: string) => { const p = by.get(key); return p && ok.has(p.id) ? p : null; };
  const wallAt = (d: EdgeDir, i: number, j: number, l: number) => { const p = has(`E:${d}:${i}:${j}:${l}`); return !!p; };
  const floorAt = (i: number, j: number, l: number) => (l === 0 ? !!has(`C:${i}:${j}:0`) : !!has(`C:${i}:${j}:${l}`));
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of list) {
      if (ok.has(p.id)) continue;
      let up = false;
      if (p.k === 'found') up = true;
      else if (p.k === 'wall' || p.k === 'doorway' || p.k === 'window') {
        // on a foundation / floor next to the edge, or on the wall below
        up = edgeCells(p.d!, p.i, p.j).some(([a, b]) => floorAt(a, b, p.l)) || (p.l > 0 && wallAt(p.d!, p.i, p.j, p.l - 1));
      } else if (p.k === 'door') up = !!has(`E:${p.d}:${p.i}:${p.j}:${p.l}`) && by.get(`E:${p.d}:${p.i}:${p.j}:${p.l}`)!.k === 'doorway';
      else if (p.k === 'ramp') up = floorAt(p.i, p.j, p.l);
      else if (isFurn(p.k)) up = (p.s ?? 0) === 0 ? (p.gnd ? !!FURN[p.k as FurnKind].ground && p.l === 0 : floorAt(p.i, p.j, p.l)) : !!has(`F:${p.i}:${p.j}:${p.l}:${p.q ?? 0}:${(p.s ?? 0) - 1}`);
      else if (p.k === 'floor') {
        const walls = [wallAt('x', p.i, p.j, p.l - 1), wallAt('x', p.i, p.j + 1, p.l - 1), wallAt('z', p.i, p.j, p.l - 1), wallAt('z', p.i + 1, p.j, p.l - 1)];
        if (walls.some(Boolean)) { up = true; hang.set(p.id, 0); }
        else {
          // one cell out from a floor that a wall holds (a small balcony / overhang)
          for (const [a, b] of [[p.i + 1, p.j], [p.i - 1, p.j], [p.i, p.j + 1], [p.i, p.j - 1]]) {
            const n = has(`C:${a}:${b}:${p.l}`);
            if (n && (hang.get(n.id) ?? 9) === 0) { up = true; hang.set(p.id, 1); break; }
          }
        }
      }
      if (up) { ok.add(p.id); changed = true; }
    }
  }
  return ok;
}

/** Wire format for online (host → guests): [id, kind, mat, i, j, l, dir, rot, hp, max, open]. */
export type PieceWire = (number | number[] | (ItemStack | null)[])[];
const MATK: BuildMat[] = ['wood', 'metal', 'brick'];
const KINDS: PieceKind[] = ['found', 'wall', 'doorway', 'window', 'floor', 'ramp', 'door', 'bench', 'matbox', 'weapbox', 'armcab', 'ammobox', 'bed', 'spikes', 'barricade', 'sentry'];
export const toWire = (p: Piece): PieceWire => [p.id, KINDS.indexOf(p.k), MATK.indexOf(p.m), p.i, p.j, p.l, p.d === 'z' ? 1 : 0, p.r ?? 0, Math.round(p.hp), p.max, p.open ? 1 : 0, ...(isFurn(p.k) ? [p.q ?? 0, p.s ?? 0, p.items ?? [], p.own ?? [], p.gnd ? 1 : 0] : [])];
export function fromWire(wv: PieceWire): Piece | null {
  const w = wv as any[];
  const k = KINDS[w[1]];
  if (!k || !Number.isFinite(w[0])) return null;
  const p: Piece = { id: w[0], k, m: w[2] ? 'metal' : 'wood', i: w[3] | 0, j: w[4] | 0, l: w[5] | 0, hp: +w[8] || 0, max: +w[9] || 1 };
  p.m = MATK[w[2] | 0] ?? 'wood';
  if (isEdge(k)) p.d = w[6] ? 'z' : 'x';
  if (k === 'ramp') p.r = (w[7] | 0) & 3;
  if (k === 'door') p.open = !!w[10];
  if (isFurn(k)) { p.r = (w[7] | 0) & 3; p.q = (w[11] | 0) & 3; p.s = Math.max(0, w[12] | 0); p.items = Array.isArray(w[13]) ? w[13] : []; p.own = Array.isArray(w[14]) ? w[14].filter(Number.isFinite) : []; p.gnd = !!w[15]; }
  return p;
}
