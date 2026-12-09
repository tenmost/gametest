// MAIN WAREHOUSE view (shop, restricted storage, container tunnel, The Butcher's chamber, inclined exit container).
// Visual only: built from the SAME collision boxes the simulation uses (nothing here changes collision, layout,
// AI, loot or extraction). Detail comes from the shared procedural textures (envTextures.ts) + a few cheap extras.
//
// Performance design:
//  • Static geometry is merged into ONE mesh per (room cell × material) → ~6–10 draw calls per visible room,
//    frozen matrices/materials, and whole rooms are switched off when the camera's room can't see them (cells.ts).
//  • Lighting is BAKED into vertex colours at build time (ambient per room + every lamp with a ray-cast shadow
//    test against the collision boxes + contact darkening near the floor/walls). Materials are UNLIT, so the GPU
//    cost per pixel is one texture fetch × colour: no dynamic lights, no shadow maps, no post-processing.
//  • Repeated props (stock boxes, pallets, lamps, bulbs, glow halos, meat hooks) are THIN INSTANCES (1 draw each).
//  • UVs are world-space for surfaces (walls, floors, metal, containers) so the tiling is the same on every size.
import type { MapData, Box, Rect } from '../../sim/mapData';
import { WarehouseCells, CELLS, type Cell } from './cells';
import { envTexture, DECAL, decalRect, type Quality, type EnvTex } from '../gfx/envTextures';
import { makeKit, type V } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
declare const BABYLON: any;

/** Main warehouse props in the cartoon kit: yellow racks with teal beams, painted crates (Warehouse 1/2 = blue + orange, plain wood). */
const WH_RACK = { up: [1.3, 1.0, 0.34] as V, beam: [0.34, 0.86, 0.9] as V };
const WH_CRATES: V[] = [[0.98, 0.78, 1.1], [0.64, 0.88, 1.1], [0.8, 1.04, 0.62], [1.08, 0.98, 0.82], [0.7, 1.02, 1.0]]; // no red / yellow (= breakable)
const WH_CRATES_OUT: V[] = [[0.64, 0.88, 1.1], [0.8, 1.04, 0.62], [0.7, 1.02, 1.0]]; // outside in sunlight the pink tone reads as red

type V3 = [number, number, number];
type Mat = 'concrete' | 'floor' | 'container' | 'metal' | 'crate' | 'shelf' | 'pillar' | 'cardboard' | 'decal' | 'glow' | 'halo';
const MATS: Mat[] = ['floor', 'concrete', 'pillar', 'metal', 'shelf', 'container', 'crate', 'cardboard', 'glow', 'decal', 'halo'];
const TEX: Partial<Record<Mat, EnvTex>> = {
  concrete: 'concrete_wall', floor: 'warehouse_floor', container: 'container_red', metal: 'industrial_metal', crate: 'crate_wood',
  shelf: 'shelf_metal', pillar: 'concrete_pillar', cardboard: 'cardboard', decal: 'decals', halo: 'decals',
};
type UVMode = 'world' | 'big' | 'fit' | 'pillar' | 'container';
const TILE: Record<string, [number, number]> = { concrete: [4, 4], floor: [4, 4], metal: [2, 2], shelf: [1, 1], container: [2.4, 2.6], crate: [1, 1], cardboard: [1, 1], pillar: [1, 2] };

// Room light: ambient (r,g,b) — the rest comes from the lamps.
const AMB: Record<Cell, V3> = {
  // cartoon look (Dec 2026): bright, warm interiors; the boss chamber stays moodier but colourful
  out: [0.66, 0.68, 0.7], shop: [0.72, 0.68, 0.6], storage: [0.6, 0.6, 0.64], tunnel: [0.4, 0.37, 0.34], chamber: [0.46, 0.32, 0.3], ramp: [0.46, 0.43, 0.4],
};
interface Lamp { p: V3; c: V3; R: number; k: number; boxes?: Box[] }
/** Set window.__whDebug before a raid to label every quad with the code that made it (overlap audit). */
const DEBUG_TAGS = typeof window !== 'undefined' && !!(window as any).__whDebug;
class Acc { p: number[] = []; n: number[] = []; uv: number[] = []; c: number[] = []; i: number[] = []; t: string[] = []; }
interface Inst { kind: string; m: number[]; c: number[] }

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Text/arrow direction on a wall facing n (so stencils read left-to-right from the front). */
const wallU = (n: V3): V3 => cross(n, [0, 1, 0]);
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const aabb = (p: V3, q: V3): [V3, V3] => [[Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.min(p[2], q[2])], [Math.max(p[0], q[0]), Math.max(p[1], q[1]), Math.max(p[2], q[2])]];
const inBox = (b: { min: { x: number; y: number; z: number }; max: { x: number; y: number; z: number } }, p: V3, e = 0) =>
  p[0] > b.min.x + e && p[0] < b.max.x - e && p[1] > b.min.y + e && p[1] < b.max.y - e && p[2] > b.min.z + e && p[2] < b.max.z - e;

export class WarehouseView {
  readonly cells: WarehouseCells;
  /** Collision boxes that belong to the warehouse (the generic renderer must skip them). */
  readonly owned = new Set<Box>();
  stats = { vertices: 0, triangles: 0, meshes: 0, instances: 0, buildMs: 0 };
  private acc = new Map<string, Acc>(); // `${cell}|${mat}`
  private inst = new Map<string, Inst>(); // `${cell}|${kind}`
  private meshes: Record<Cell, any[]> = { out: [], shop: [], storage: [], tunnel: [], chamber: [], ramp: [] };
  private mats = new Map<Mat, any>();
  private lamps: Lamp[] = [];
  private toonOwned = new Set<Box>();
  private solids: Box[] = []; // collision boxes used for baked shadows / contact darkening
  private frontCCW = true;
  /** Debug: source label of the quads being emitted (only kept when window.__whDebug is set). */
  private tg = '';
  private camCell: string | null = null;
  private beacons: { node: any; speed: number; n?: V3; t?: number; base?: number }[] = [];
  private Z: MapData['zones'];
  private W: Rect; private ix0: number; private ix1: number; private iz0: number; private iz1: number;
  private DIV: number; private CHX: number; private CHZ: number;

  constructor(private scene: any, private map: MapData, private q: Quality) {
    const t0 = performance.now();
    this.cells = new WarehouseCells(map);
    const Z = (this.Z = map.zones), W = (this.W = Z.warehouse);
    this.ix0 = W.min.x + 0.2; this.ix1 = W.max.x - 0.2; this.iz0 = W.min.z + 0.2; this.iz1 = W.max.z - 0.2;
    this.DIV = Z.shop.max.z + 0.15; this.CHX = Z.chamber.min.x - 0.15; this.CHZ = Z.chamber.min.z - 0.15;
    const BB = BABYLON;
    // Which triangle winding Babylon treats as front: read it from its own box.
    const vd = BB.VertexData.CreateBox({ size: 1 }), P = vd.positions, I = vd.indices, Nn = vd.normals;
    const p0: V3 = [P[I[0] * 3], P[I[0] * 3 + 1], P[I[0] * 3 + 2]], p1: V3 = [P[I[1] * 3], P[I[1] * 3 + 1], P[I[1] * 3 + 2]], p2: V3 = [P[I[2] * 3], P[I[2] * 3 + 1], P[I[2] * 3 + 2]];
    this.frontCCW = dot(cross(sub(p1, p0), sub(p2, p0)), [Nn[I[0] * 3], Nn[I[0] * 3 + 1], Nn[I[0] * 3 + 2]]) > 0;

    for (const b of map.boxes) if (this.mine(b)) { this.owned.add(b); if (b.kind !== 'floor') this.solids.push(b); }
    // cartoon props (racks, crates) are drawn by the toon kit, not as plain collision boxes
    for (const b of map.whProps?.boxes ?? []) if (this.owned.has(b)) this.toonOwned.add(b);
    for (const b of map.occupied?.boxes ?? []) if (this.owned.has(b)) this.toonOwned.add(b); // v1.204.0: drawn by OccupiedView
    this.placeLamps();
    this.build();
    this.finish();
    this.toonProps();
    this.stats.buildMs = Math.round(performance.now() - t0);
  }

  /** A collision box is part of the warehouse if its centre is inside the outer walls (or it is the exit canopy). */
  private mine(b: Box) {
    if (b.kind === 'floor') return false;
    const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, W = this.W, e = this.Z.exitDrop;
    if (cx > W.min.x - 0.25 && cx < W.max.x + 0.25 && cz > W.min.z - 0.25 && cz < W.max.z + 0.25) return true;
    return b.kind === 'roof' && cx > e.min.x && cx < e.max.x && cz > e.min.z && cz < e.max.z;
  }

  // ================================================================ lamps (also used for the baked light)
  private placeLamps() {
    const L = (x: number, y: number, z: number, c: V3, R: number, k: number) => this.lamps.push({ p: [x, y, z], c, R, k });
    const warm: V3 = [1, 0.9, 0.72], cool: V3 = [0.82, 0.88, 1], white: V3 = [0.95, 0.9, 0.8], red: V3 = [1, 0.16, 0.1];
    // shop: 3 rows of pendant lamps + daylight from the doors and the skylights
    for (const x of [-17, -8.5, 0, 8.5, 17]) for (const z of [-24.5, -17.5, -10.5]) L(x, 5.3, z, warm, 12, 0.78);
    L((this.W.min.x + this.W.max.x) / 2, 1.8, this.W.min.z + 0.6, cool, 11, 0.6);
    L(this.W.min.x + 0.6, 1.6, -14, cool, 7, 0.45); L(this.W.max.x - 0.6, 1.6, -14, cool, 7, 0.45);
    for (const x of [-12, 0, 12]) for (const z of [-21, -11.5]) L(x, 6.7, z, cool, 10, 0.22);
    // storage: fewer, weaker lamps (some are dead — they get a dark bulb and no light)
    for (const [x, z] of [[-19.5, -2.5], [-10, -2], [10.5, -3.2], [19.5, -2.5], [-19.5, 5], [-19.5, 15.5], [-10, 15.5], [0.5, 15.5], [1, 7.5]] as [number, number][]) L(x, 5.5, z, white, 10, 0.72);
    // tunnel: one caged bulb in the first leg; chamber: two dim lamps + red emergency lights
    L(18.8, 2.2, 5.2, [1, 0.8, 0.55], 6, 0.8); L(13.5, 2.2, 7.3, [1, 0.3, 0.2], 5, 0.6);
    L(9.5, 5.4, 16.5, [0.9, 0.84, 0.74], 11, 0.62); L(21.5, 5.4, 7, [0.9, 0.84, 0.74], 11, 0.55); L(16, 5.4, 12.5, [0.9, 0.82, 0.7], 10, 0.45);
    for (const b of this.beaconSpots()) L(b.p[0] + b.n[0] * 0.6, b.p[1], b.p[2] + b.n[2] * 0.6, red, 10, 0.85);
    // daylight down the exit container from the hole in the north wall
    const r = this.map.ramps[0];
    if (r) L((r.x0 + r.x1) / 2, r.y1 + 1.6, r.z1 - 0.6, cool, 7.5, 0.95);
    for (const l of this.lamps) l.boxes = this.solids.filter((b) => b.kind !== 'container' && this.boxNear(b, l.p, l.R));
  }
  private beaconSpots(): { p: V3; n: V3 }[] {
    const ch = this.Z.chamber;
    return [
      { p: [15, 4.3, ch.max.z - 0.05], n: [0, 0, -1] }, { p: [ch.max.x - 0.05, 4.3, 11.5], n: [-1, 0, 0] },
      { p: [9, 4.3, ch.min.z + 0.05], n: [0, 0, 1] }, { p: [ch.min.x + 0.05, 4.3, 4.6], n: [1, 0, 0] },
    ];
  }
  private deadLamp(x: number, z: number) { return (x === -10 && z === -2) || (x === 1 && z === 7.5); }
  private boxNear(b: Box, p: V3, R: number) {
    const dx = Math.max(b.min.x - p[0], 0, p[0] - b.max.x), dy = Math.max(b.min.y - p[1], 0, p[1] - b.max.y), dz = Math.max(b.min.z - p[2], 0, p[2] - b.max.z);
    return dx * dx + dy * dy + dz * dz < R * R;
  }
  /** Is the straight line a→b blocked by a collision box? (slab test) */
  private blocked(a: V3, b: V3, boxes: Box[]) {
    const d = sub(b, a);
    for (const bx of boxes) {
      if (inBox(bx, a)) continue; // props placed inside a collision volume (stock, pallets) are lit from outside it
      let t0 = 0.0001, t1 = 0.999;
      const mn = [bx.min.x, bx.min.y, bx.min.z], mx = [bx.max.x, bx.max.y, bx.max.z];
      let hit = true;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (a[k] <= mn[k] || a[k] >= mx[k]) { hit = false; break; } continue; }
        let ta = (mn[k] - a[k]) / d[k], tb = (mx[k] - a[k]) / d[k];
        if (ta > tb) { const t = ta; ta = tb; tb = t; }
        if (ta > t0) t0 = ta; if (tb < t1) t1 = tb;
        if (t0 > t1) { hit = false; break; }
      }
      if (hit) return true;
    }
    return false;
  }

  /** Baked light (multiplier) for a vertex at p with normal n in a room. */
  private light(p: V3, n: V3, cell: Cell): V3 {
    if (cell === 'out') { const k = 0.66 + 0.34 * n[1] - (p[1] < 0.8 && n[1] < 0.5 ? (0.8 - p[1]) * 0.18 : 0); return [k, k * 1.01, k * 1.03]; }
    const a = AMB[cell], up = 0.82 + 0.18 * n[1];
    let r = a[0] * up, g = a[1] * up, b = a[2] * up;
    const o = add(p, mul(n, 0.05));
    for (const l of this.lamps) {
      const d = sub(l.p, o), dist = Math.hypot(d[0], d[1], d[2]);
      if (dist >= l.R) continue;
      const lam = dot(n, d) / (dist || 1);
      if (lam <= 0.02) continue;
      if (this.blocked(o, l.p, l.boxes!)) continue;
      const att = l.k * (1 - dist / l.R) ** 2 * (0.25 + 0.75 * lam);
      r += l.c[0] * att; g += l.c[1] * att; b += l.c[2] * att;
    }
    // contact darkening: wall bases, ceiling corners, floor next to anything standing on it
    let ao = 1;
    if (Math.abs(n[1]) < 0.5) ao *= (0.62 + 0.38 * sstep(0, 1.1, p[1])) * (0.84 + 0.16 * sstep(7, 5.6, p[1]));
    else if (n[1] > 0.5 && p[1] < 0.1) ao *= this.floorAO(p);
    return [r * ao, g * ao, b * ao];
  }
  private floorAO(p: V3) {
    let d = 9;
    for (const b of this.solids) {
      if (b.min.y > 0.3 || b.max.y < 0.3 || b.kind === 'roof') continue;
      const dx = Math.max(b.min.x - p[0], 0, p[0] - b.max.x), dz = Math.max(b.min.z - p[2], 0, p[2] - b.max.z);
      const dd = Math.hypot(dx, dz) - Math.min(0.5, (b.max.y - b.min.y) * 0.08); // taller things darken further out
      if (dd < d) d = dd;
    }
    return 0.58 + 0.42 * sstep(0, 1.3, d);
  }

  // ================================================================ geometry accumulation
  private A(cell: Cell, m: Mat) { const k = cell + '|' + m; let a = this.acc.get(k); if (!a) this.acc.set(k, (a = new Acc())); return a; }
  private quad(a: Acc, P: V3[], n: V3, UV: [number, number][], C: number[][]) {
    const base = a.p.length / 3;
    if (DEBUG_TAGS) a.t.push(this.tg); // which builder made this quad (tests/ui/zfight.mjs)
    for (let k = 0; k < 4; k++) { a.p.push(...P[k]); a.n.push(...n); a.uv.push(...UV[k]); a.c.push(...C[k]); }
    const s = dot(cross(sub(P[1], P[0]), sub(P[2], P[0])), n) > 0;
    if (s === this.frontCCW) a.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else a.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  private uvOf(mode: UVMode, mat: Mat, p: V3, n: V3, O: V3, U: V3, V: V3, lu: number, lv: number): [number, number] {
    let [tu, tv] = TILE[mat] ?? [1, 1];
    if (mode === 'big') { tu *= 2; tv *= 1.5; } // wall cladding: 2 × 1.5 m sheets
    if (mode === 'fit') return [dot(sub(p, O), U) / lu, dot(sub(p, O), V) / lv];
    if (mode === 'pillar') return [dot(sub(p, O), U) / lu, p[1] / tv];
    if (Math.abs(n[1]) > 0.5) return [p[0] / tu, p[2] / (mode === 'container' ? tu : tv)];
    return [(Math.abs(n[0]) > 0.5 ? p[2] : p[0]) / tu, p[1] / tv];
  }
  /**
   * One rectangular face O + s·U + t·V (s∈[0,lu], t∈[0,lv]), subdivided so the baked light has vertices to live
   * on (cell size `cs`; extra cut lines `cuts` along V). Colour = baked light × tint.
   */
  private face(cell: Cell, mat: Mat, O: V3, U: V3, V: V3, lu: number, lv: number, n: V3, tint: V3, mode: UVMode = 'world', cs = 1.6, cuts: number[] = [], alpha = 1, lightCell?: Cell) {
    if (lu < 0.005 || lv < 0.005) return;
    const a = this.A(cell, mat), lc = lightCell ?? cell;
    const nu = Math.max(1, Math.ceil(lu / cs));
    const vs = new Set<number>([0, lv]);
    for (let k = 1; k < Math.ceil(lv / cs); k++) vs.add((lv * k) / Math.ceil(lv / cs));
    for (const c of cuts) if (c > 0.02 && c < lv - 0.02) vs.add(c);
    const vl = [...vs].sort((x, y) => x - y);
    const cache = new Map<string, { p: V3; uv: [number, number]; c: number[] }>();
    const vert = (s: number, t: number) => {
      const key = s + ',' + t; let v = cache.get(key);
      if (!v) {
        const p = add(O, add(mul(U, s), mul(V, t)));
        const L = this.light(p, n, lc);
        v = { p, uv: this.uvOf(mode, mat, p, n, O, U, V, lu, lv), c: [L[0] * tint[0], L[1] * tint[1], L[2] * tint[2], alpha] };
        cache.set(key, v);
      }
      return v;
    };
    for (let iu = 0; iu < nu; iu++) for (let iv = 0; iv < vl.length - 1; iv++) {
      const s0 = (lu * iu) / nu, s1 = (lu * (iu + 1)) / nu, t0 = vl[iv], t1 = vl[iv + 1];
      const q = [vert(s0, t0), vert(s1, t0), vert(s1, t1), vert(s0, t1)];
      this.quad(a, q.map((x) => x.p), n, q.map((x) => x.uv), q.map((x) => x.c));
    }
  }
  /** All six faces of a small solid (props, frames): no subdivision, optional bottom face. */
  private solid(cell: Cell, mat: Mat, mn: V3, mx: V3, tint: V3, mode: UVMode = 'world', bottom = false, cs = 99, top = true) {
    for (const f of this.boxFaces(mn, mx)) {
      if (!top && f.n[1] > 0.5) continue; // pressed against the ceiling: never seen
      if (f.n[1] < -0.5 && !bottom && mn[1] < 0.05) continue; // only things standing on the floor may skip their underside
      if (this.againstWall(f)) continue; // back faces pressed against a wall: never seen
      this.face(cell, mat, f.O, f.U, f.V, f.lu, f.lv, f.n, tint, mode, cs);
    }
  }
  private boxFaces(mn: V3, mx: V3) {
    const [x0, y0, z0] = mn, [x1, y1, z1] = mx, dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    return [
      { n: [1, 0, 0] as V3, O: [x1, y0, z0] as V3, U: [0, 0, 1] as V3, V: [0, 1, 0] as V3, lu: dz, lv: dy },
      { n: [-1, 0, 0] as V3, O: [x0, y0, z0] as V3, U: [0, 0, 1] as V3, V: [0, 1, 0] as V3, lu: dz, lv: dy },
      { n: [0, 0, 1] as V3, O: [x0, y0, z1] as V3, U: [1, 0, 0] as V3, V: [0, 1, 0] as V3, lu: dx, lv: dy },
      { n: [0, 0, -1] as V3, O: [x0, y0, z0] as V3, U: [1, 0, 0] as V3, V: [0, 1, 0] as V3, lu: dx, lv: dy },
      { n: [0, 1, 0] as V3, O: [x0, y1, z0] as V3, U: [1, 0, 0] as V3, V: [0, 0, 1] as V3, lu: dx, lv: dz },
      { n: [0, -1, 0] as V3, O: [x0, y0, z0] as V3, U: [1, 0, 0] as V3, V: [0, 0, 1] as V3, lu: dx, lv: dz },
    ];
  }
  private inWall(p: V3) { for (const b of this.owned) if (b.kind === 'building' && inBox(b, p)) return true; return false; }
  /** The whole face lies flat against a wall/roof (sample points 1 cm outside it are inside the wall). */
  private againstWall(f: { O: V3; U: V3; V: V3; lu: number; lv: number; n: V3 }) {
    for (const [a, c] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9], [0.5, 0.5]]) {
      const p = add(add(add(f.O, mul(f.U, f.lu * a)), mul(f.V, f.lv * c)), mul(f.n, 0.01));
      let inWall = false;
      for (const b of this.owned) if ((b.kind === 'building' || b.kind === 'roof') && inBox(b, p)) { inWall = true; break; }
      if (!inWall) return false;
    }
    return true;
  }
  /** Is a point inside any warehouse collision box other than `self`? (hidden-face removal) */
  private covered(p: V3, self: Box | null) {
    for (const b of this.owned) if (b !== self && b.kind !== 'hidden' && b.kind !== 'container' && inBox(b, p)) return true;
    return false;
  }
  private cellAt(p: V3, n: V3): Cell { const q = add(p, mul(n, 0.35)); return this.cells.cellOf({ x: q[0], y: q[1], z: q[2] }); }

  // ---------------------------------------------------------------- decals + instances
  /** Flat decal quad: centre c, half extents along u (hu·U) and v (hv·V), atlas tile t (repeated `rep` times along U). */
  private decal(cell: Cell, t: number, c: V3, U: V3, V: V3, hu: number, hv: number, n: V3, col: number[], rep = 1, lit = true, mat: Mat = 'decal') {
    const a = this.A(cell, mat), [u0, v0, u1, v1] = decalRect(t), o = add(c, mul(n, mat === 'halo' ? 0.0 : 0.012));
    const L = lit ? this.light(c, n, cell) : [1, 1, 1];
    const cc = [col[0] * L[0], col[1] * L[1], col[2] * L[2], col[3]];
    for (let k = 0; k < rep; k++) {
      const s0 = -hu + (2 * hu * k) / rep, s1 = -hu + (2 * hu * (k + 1)) / rep;
      const P = [add(o, add(mul(U, s0), mul(V, -hv))), add(o, add(mul(U, s1), mul(V, -hv))), add(o, add(mul(U, s1), mul(V, hv))), add(o, add(mul(U, s0), mul(V, hv)))];
      this.quad(a, P, n, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [cc, cc, cc, cc]);
    }
  }
  private floorDecal(cell: Cell, t: number, x: number, z: number, hx: number, hz: number, col: number[], rep = 1, alongZ = false, y = 0.02) {
    if (y < 0.1 && cell !== 'out') { // on the floor: clip to the room it belongs to
      const r = this.roomRect(cell, x, z);
      if (r) {
        const x0 = Math.max(x - hx, r[0]), x1 = Math.min(x + hx, r[2]), z0 = Math.max(z - hz, r[1]), z1 = Math.min(z + hz, r[3]);
        if (x1 <= x0 || z1 <= z0) return;
        if (x0 > x - hx + 1e-4 || x1 < x + hx - 1e-4 || z0 > z - hz + 1e-4 || z1 < z + hz - 1e-4) {
          const [u0, v0, u1, v1] = decalRect(t), a = this.A(cell, 'decal'), L = t !== DECAL.SHADOW ? this.light([x, y, z], [0, 1, 0], cell) : [1, 1, 1];
          const cc = [col[0] * L[0], col[1] * L[1], col[2] * L[2], col[3]], yy = y + 0.017;
          const fu = (px: number, pz: number): [number, number] => alongZ
            ? [u0 + (u1 - u0) * ((pz - (z - hz)) / (2 * hz)), v0 + (v1 - v0) * (((x + hx) - px) / (2 * hx))]
            : [u0 + (u1 - u0) * ((px - (x - hx)) / (2 * hx)), v0 + (v1 - v0) * ((pz - (z - hz)) / (2 * hz))];
          if (rep === 1) { const P: V3[] = [[x0, yy, z0], [x1, yy, z0], [x1, yy, z1], [x0, yy, z1]]; this.quad(a, P, [0, 1, 0], P.map((p) => fu(p[0], p[2])), [cc, cc, cc, cc]); return; }
          // repeated strips: emit each tile and drop the ones outside the room
          const n = rep, len = alongZ ? 2 * hz : 2 * hx;
          for (let k = 0; k < n; k++) {
            const s0 = -len / 2 + (len * k) / n, s1 = s0 + len / n;
            const cx = alongZ ? x : x + (s0 + s1) / 2, cz = alongZ ? z + (s0 + s1) / 2 : z;
            if (cx < r[0] || cx > r[2] || cz < r[1] || cz > r[3]) continue;
            this.floorDecal(cell, t, cx, cz, alongZ ? hx : (s1 - s0) / 2, alongZ ? (s1 - s0) / 2 : hz, col, 1, alongZ, y);
          }
          return;
        }
      }
    }
    const U: V3 = alongZ ? [0, 0, 1] : [1, 0, 0], V: V3 = alongZ ? [-1, 0, 0] : [0, 0, 1];
    this.decal(cell, t, [x, y + 0.005, z], U, V, alongZ ? hz : hx, alongZ ? hx : hz, [0, 1, 0], col, rep, t !== DECAL.SHADOW);
  }
  /** Floor rectangle (x0, z0, x1, z1) of the room part that contains (x, z). */
  private roomRect(cell: Cell, x: number, z: number): [number, number, number, number] | null {
    const { ix0, ix1, iz0, iz1, DIV, CHX, CHZ } = this;
    const rects: Record<string, [number, number, number, number][]> = {
      shop: [[ix0, iz0, ix1, DIV - 0.15]], storage: [[ix0, DIV + 0.15, CHX - 0.15, iz1], [CHX - 0.15, DIV + 0.15, ix1, CHZ - 0.15]],
      chamber: [[CHX + 0.15, CHZ + 0.15, ix1, iz1]], tunnel: [[17.73, 2.15, 19.87, 8.35], [11, 6.21, 17.73, 8.35]], ramp: [[CHX + 0.15, CHZ + 0.15, ix1, iz1]],
    };
    return (rects[cell] ?? []).find((r) => x >= r[0] - 0.01 && x <= r[2] + 0.01 && z >= r[1] - 0.01 && z <= r[3] + 0.01) ?? null;
  }
  private shadow(cell: Cell, b: { min: { x: number; z: number }; max: { x: number; z: number } }, spread = 0.35, a = 0.55) {
    this.floorDecal(cell, DECAL.SHADOW, (b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2, (b.max.x - b.min.x) / 2 + spread, (b.max.z - b.min.z) / 2 + spread, [0, 0, 0, a], 1, false, 0.018);
  }
  private I(cell: Cell, kind: string) { const k = cell + '|' + kind; let v = this.inst.get(k); if (!v) this.inst.set(k, (v = { kind, m: [], c: [] })); return v; }
  private put(cell: Cell, kind: string, pos: V3, scale: V3, yaw: number, col: V3, lit = true) {
    const BB = BABYLON, v = this.I(cell, kind);
    const m = BB.Matrix.Compose(new BB.Vector3(...scale), BB.Quaternion.RotationYawPitchRoll(yaw, 0, 0), new BB.Vector3(...pos));
    const L = lit ? this.light(add(pos, [0, scale[1] * 0.5, 0]), [0, 1, 0], cell) : [1, 1, 1];
    v.m.push(...m.asArray()); v.c.push(col[0] * L[0], col[1] * L[1], col[2] * L[2], 1);
  }

  // ================================================================ building the warehouse
  private build() {
    const { ix0, ix1, iz0, iz1, DIV, CHX, CHZ, W } = this;
    const Z = this.Z;
    this.tg = 'floors/ceil';
    // ---- floors (per room, subdivided for the baked light) + ceilings + beams
    const tunnelRects: [number, number, number, number][] = [[17.73, 1.75, 19.87, 8.35], [11, 6.21, 17.73, 8.35]]; // starts 10 cm over the storage floor (1.2 cm higher, not coplanar): no gap at the tunnel mouth
    const roomRects: [Cell, number, number, number, number][] = [
      ['shop', ix0, iz0, ix1, DIV - 0.15], ['storage', ix0, DIV + 0.15, CHX - 0.15, iz1], ['storage', CHX - 0.15, DIV + 0.15, ix1, CHZ - 0.15], ['chamber', CHX + 0.15, CHZ + 0.15, ix1, iz1],
    ];
    const floorTint: Record<string, V3> = { shop: [1.02, 1, 0.97], storage: [0.95, 0.95, 0.97], chamber: [0.78, 0.7, 0.68] };
    for (const [cell, x0, z0, x1, z1] of roomRects) {
      // floor: 1 m grid, skipping cells covered by the tunnel (it has its own floor)
      const nx = Math.ceil((x1 - x0) / 1.0), nz = Math.ceil((z1 - z0) / 1.0);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx, c = z0 + ((z1 - z0) * j) / nz, d = z0 + ((z1 - z0) * (j + 1)) / nz;
        const ym = 0.5, tuck = (x: number, z: number) => (this.inWall([x, ym, z]) ? 0.12 : 0); // only where a wall stands
        const e0 = i === 0 ? tuck(a - 0.06, (c + d) / 2) : 0, e1 = i === nx - 1 ? tuck(b + 0.06, (c + d) / 2) : 0, f0 = j === 0 ? tuck((a + b) / 2, c - 0.06) : 0, f1 = j === nz - 1 ? tuck((a + b) / 2, d + 0.06) : 0;
        this.face(cell, 'floor', [a - e0, 0.02, c - f0], [1, 0, 0], [0, 0, 1], b - a + e0 + e1, d - c + f0 + f1, [0, 1, 0], floorTint[cell], 'world', 99);
      }
      // ceiling + beams (I-beams every ~6 m) + purlins
      const ct: V3 = cell === 'chamber' ? [0.5, 0.44, 0.42] : cell === 'shop' ? [0.72, 0.72, 0.74] : [0.6, 0.62, 0.66];
      // tuck the ceiling 12 cm into a wall only where the WHOLE edge runs along a wall (part of an edge can border the
      // room's other ceiling rectangle — tucking there doubled the ceiling)
      const inOther = (x: number, z: number) => roomRects.some(([, a, b2, c, d]) => !(a === x0 && b2 === z0 && c === x1 && d === z1) && x > a - 0.01 && x < c + 0.01 && z > b2 - 0.01 && z < d + 0.01);
      const edgeWall = (xa: number, za: number, xb: number, zb: number) => [0.02, 0.25, 0.5, 0.75, 0.98].every((t) => { const x = xa + (xb - xa) * t, z = za + (zb - za) * t; return this.inWall([x, 6.5, z]) && !inOther(x, z); });
      const cx0 = edgeWall(x0 - 0.06, z0, x0 - 0.06, z1) ? 0.12 : 0, cx1 = edgeWall(x1 + 0.06, z0, x1 + 0.06, z1) ? 0.12 : 0;
      const cz0 = edgeWall(x0, z0 - 0.06, x1, z0 - 0.06) ? 0.12 : 0, cz1 = edgeWall(x0, z1 + 0.06, x1, z1 + 0.06) ? 0.12 : 0;
      this.face(cell, 'metal', [x0 - cx0, 7, z0 - cz0], [1, 0, 0], [0, 0, 1], x1 - x0 + cx0 + cx1, z1 - z0 + cz0 + cz1, [0, -1, 0], ct, 'world', 3);
      // edges that border a wall only in part: a 12 cm strip into the wall along just those parts (no hairline crack)
      const strips: [number, number, number, number, boolean, number][] = [[x0, z0, x0, z1, cx0 > 0, -1], [x1, z0, x1, z1, cx1 > 0, 1], [x0, z0, x1, z0, cz0 > 0, -1], [x0, z1, x1, z1, cz1 > 0, 1]];
      for (const [xa, za, xb, zb, done, sd] of strips) {
        if (done) continue;
        const alongX = za === zb, L = alongX ? xb - xa : zb - za, n = Math.max(1, Math.round(L / 0.25));
        let run = -1;
        for (let i = 0; i <= n; i++) {
          const t = (i + 0.5) / n, x = alongX ? xa + L * t : xa + sd * 0.06, z = alongX ? za + sd * 0.06 : za + L * t;
          const wall = i < n && this.inWall([x, 6.5, z]) && !inOther(x, z);
          if (wall && run < 0) run = i;
          if (!wall && run >= 0) {
            let a = (L * run) / n, b2 = (L * i) / n;
            if (!alongX) { // trim z-strip ends until they are 12 cm clear of another ceiling rectangle (corner squares)
              const px = xa + sd * 0.06; // the strip itself (it runs inside the wall)
              while (a < b2 && (inOther(px, za + a - 0.12) || inOther(px, za + a))) a += 0.01;
              while (b2 > a && (inOther(px, za + b2 + 0.12) || inOther(px, za + b2))) b2 -= 0.01;
            }
            if (alongX) this.face(cell, 'metal', [xa + a, 7, sd < 0 ? za - 0.12 : za], [1, 0, 0], [0, 0, 1], b2 - a, 0.12, [0, -1, 0], ct, 'world', 3);
            else this.face(cell, 'metal', [sd < 0 ? xa - 0.12 : xa, 7, za + a], [1, 0, 0], [0, 0, 1], 0.12, b2 - a, [0, -1, 0], ct, 'world', 3);
            run = -1;
          }
        }
      } // tucked 12 cm into the walls (no cracks)
      const bt: V3 = cell === 'chamber' ? [0.55, 0.42, 0.38] : [0.62, 0.66, 0.74];
      for (let z = z0 + 2.5; z < z1 - 1; z += 6) {
        this.solid(cell, 'metal', [x0, 6.55, z - 0.04], [x1, 7, z + 0.04], bt, 'world', false, 3, false);
        this.solid(cell, 'metal', [x0, 6.5, z - 0.14], [x1, 6.56, z + 0.14], bt, 'world', true, 3);
      }
      for (let x = x0 + 3; x < x1 - 1; x += 6) this.solid(cell, 'metal', [x - 0.05, 6.78, z0], [x + 0.05, 7, z1], bt, 'world', true, 3, false);
    }
    for (const [x0, z0, x1, z1] of tunnelRects) this.face('tunnel', 'metal', [x0, 0.032, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, [0, 1, 0], [0.62, 0.55, 0.5], 'world', 1);

    // ---- every collision box of the building
    let ci = 0;
    for (const b of this.owned) {
      const k = b.kind; if (DEBUG_TAGS) this.tg = k + '@' + [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => v.toFixed(2)).join(',');
      if (k === 'hidden' || k === 'container' || k === 'scaffold' || this.toonOwned.has(b)) continue;
      if (k === 'shipping') { const thin = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) < 0.5 || b.min.y > 0.1; if (thin) this.tunnelPiece(b); else this.container(b, ci++); continue; }
      if (k === 'building') { this.wall(b); continue; }
      if (k === 'roof') { this.roof(b); continue; }
      if (k === 'shelf') { this.shelf(b); continue; }
      if (k === 'crate') { this.crate(b); continue; }
      if (k === 'pallet') { this.pallet(b); continue; }
      if (k === 'counter') { this.counter(b); continue; }
      if (k === 'berm') { this.pillar(b); continue; }
      if (k === 'barrier') { this.barrier(b); continue; }
      if (k === 'stairs' || k === 'platform') { this.steel(b, k === 'stairs' ? [1.55, 1.15, 0.28] : [0.85, 0.87, 0.9]); continue; }
      this.generic(b, 'metal', [0.8, 0.8, 0.8]);
    }
    // the four outer corners: the wall boxes leave a 20 × 20 cm notch outside each corner — close it
    this.tg = 'corners';
    for (const x of [W.min.x - 0.2, W.max.x]) for (const z of [W.min.z - 0.2, W.max.z]) {
      this.solid('out', 'concrete', [x, 0, z], [x + 0.2, 1.2, z + 0.2], [0.92, 0.9, 0.86]);
      this.solid('out', 'metal', [x, 1.2, z], [x + 0.2, 7, z + 0.2], [1.12, 1.02, 0.76], 'big', false, 1.6);
    }
    for (const c of this.map.containers) { const cell = this.cells.cellOf({ x: c.pos.x, z: c.pos.z }); if (this.owned.has(c.box)) this.shadow(cell, c.box, 0.25, 0.5); }
    this.tg = 'this.ramp();'; this.ramp();
    this.tg = 'this.ducts();'; this.ducts();
    this.tg = 'this.frames();'; this.frames();
    this.tg = 'this.lampsAndLights();'; this.lampsAndLights();
    this.tg = 'this.markings();'; this.markings();
  }

  /** Box faces with the hidden-face test, room assignment and a per-face material choice. */
  private emitBox(b: Box, pick: (f: { n: V3; cell: Cell; outer: boolean }) => { mat: Mat; tint: V3; mode?: UVMode; band?: [number, Mat, V3] } | null, cs = 1.6) {
    for (const F0 of this.boxFaces([b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z])) {
      if (F0.n[1] < -0.5 && b.min.y < 0.05) continue; // bottom on the floor
      // Overlapping collision boxes give coplanar faces facing the same way (wall joins, container roofs on their
      // walls): draw each bit of surface once — the part a bigger coplanar face already covers is cut away.
      for (const F of this.uncovered(F0, b))
      // A long face can run through several rooms (e.g. the outer east wall: shop, storage, chamber). Split it where
      // the room changes so every piece is switched on/off with the room it faces.
      for (const [s0, s1, cell] of this.roomSpans(F)) {
        const f = { ...F, O: add(F.O, mul(F.U, s0)), lu: s1 - s0 };
        const y0 = f.O[1], y1 = y0 + (Math.abs(f.V[1]) > 0.5 ? f.lv : 0); // this piece's own height range
        if (this.allCovered(f, b)) continue; // hidden only if the WHOLE piece is inside other geometry
        const s = pick({ n: f.n, cell, outer: cell === 'out' });
        if (!s) continue;
        const vertical = Math.abs(f.n[1]) < 0.5;
        const cuts = vertical ? [0.35, 1.1, 2.2, 3.0, 4.5, 6.0].map((y) => y - y0) : [];
        if (s.band && vertical && y0 >= s.band[0]) this.face(cell, s.band[1], f.O, f.U, f.V, f.lu, f.lv, f.n, s.band[2], 'big', cs, cuts);
        else if (s.band && vertical && y0 < s.band[0] && y1 > s.band[0]) {
          const h0 = s.band[0] - y0;
          this.face(cell, s.mat, f.O, f.U, f.V, f.lu, h0, f.n, s.tint, s.mode, cs, cuts);
          this.face(cell, s.band[1], add(f.O, mul(f.V, h0)), f.U, f.V, f.lu, f.lv - h0, f.n, s.band[2], 'big', cs, cuts.map((c) => c - h0));
          if (f.lu > 0.5) {
            const [g0, g1] = aabb(add(add(f.O, mul(f.U, 0.15)), mul(f.V, h0 - 0.06)), add(add(add(f.O, mul(f.U, f.lu - 0.15)), mul(f.V, h0 + 0.06)), mul(f.n, 0.07)));
            this.solid(cell, 'metal', g0, g1, [0.5, 0.52, 0.56]); // steel girt where the concrete meets the cladding
          }
        } else this.face(cell, s.mat, f.O, f.U, f.V, f.lu, f.lv, f.n, s.tint, s.mode, cs, cuts);
        // dirt along the base of interior walls
        if (vertical && y0 < 0.05 && cell !== 'out' && f.lu > 0.25 && (b.kind === 'building' || b.kind === 'shipping')) {
          const c: V3 = add(add(f.O, mul(f.U, f.lu / 2)), [0, 0.38, 0]);
          this.decal(cell, DECAL.GRIME, c, f.U, [0, 1, 0], f.lu / 2, 0.38, f.n, [1, 1, 1, 0.85], Math.max(1, Math.round(f.lu / 2.5)), false);
        }
      }
    }
  }
  /** Boxes drawn through emitBox (their faces may overlap each other where collision boxes overlap). */
  private emitted: Box[] | null = null;
  private emitsBox(b: Box) {
    const k = b.kind;
    if (this.toonOwned.has(b)) return false;
    if (k === 'shipping') return Math.min(b.max.x - b.min.x, b.max.z - b.min.z) < 0.5 || b.min.y > 0.1;
    return !['hidden', 'container', 'scaffold', 'shelf', 'crate', 'pallet', 'counter', 'berm', 'barrier'].includes(k);
  }
  /** Parts of face F (of box b) not already drawn by a bigger coplanar, same-facing face of another emitted box. */
  private uncovered(F: { O: V3; U: V3; V: V3; lu: number; lv: number; n: V3 }, b: Box) {
    this.emitted ??= [...this.owned].filter((x) => this.emitsBox(x));
    const ax = Math.abs(F.n[0]) > 0.5 ? 0 : Math.abs(F.n[1]) > 0.5 ? 1 : 2, plane = F.O[ax], hi = F.n[ax] > 0;
    const ua = F.U.findIndex((v) => Math.abs(v) > 0.5), va = F.V.findIndex((v) => Math.abs(v) > 0.5);
    const lo = (c: Box) => [c.min.x, c.min.y, c.min.z], up = (c: Box) => [c.max.x, c.max.y, c.max.z];
    let rects: [number, number, number, number][] = [[0, F.lu, 0, F.lv]]; // s0, s1, t0, t1 in face coordinates
    const area = F.lu * F.lv, idx = this.emitted.indexOf(b);
    for (const [ci, c] of this.emitted.entries()) {
      if (c === b) continue;
      const cp = hi ? up(c)[ax] : lo(c)[ax];
      if (Math.abs(cp - plane) > 0.002) continue;
      const cu0 = lo(c)[ua] - F.O[ua], cu1 = up(c)[ua] - F.O[ua], cv0 = lo(c)[va] - F.O[va], cv1 = up(c)[va] - F.O[va];
      const cArea = (cu1 - cu0) * (cv1 - cv0);
      if (cArea < area - 1e-6 || (Math.abs(cArea - area) < 1e-6 && ci > idx)) continue; // the bigger face (or the first one) keeps the overlap
      const next: typeof rects = [];
      for (const [s0, s1, t0, t1] of rects) {
        const a0 = Math.max(s0, cu0), a1 = Math.min(s1, cu1), b0 = Math.max(t0, cv0), b1 = Math.min(t1, cv1);
        if (a1 - a0 < 0.003 || b1 - b0 < 0.003) { next.push([s0, s1, t0, t1]); continue; }
        if (t0 < b0) next.push([s0, s1, t0, b0]); // below
        if (b1 < t1) next.push([s0, s1, b1, t1]); // above
        if (s0 < a0) next.push([s0, a0, b0, b1]); // left
        if (a1 < s1) next.push([a1, s1, b0, b1]); // right
      }
      rects = next.filter(([s0, s1, t0, t1]) => s1 - s0 > 0.004 && t1 - t0 > 0.004);
    }
    return rects.map(([s0, s1, t0, t1]) => ({ ...F, O: add(F.O, add(mul(F.U, s0), mul(F.V, t0))), lu: s1 - s0, lv: t1 - t0 }));
  }
  /** Pieces [s0, s1, room] of a face along its U axis where the room in front of it stays the same. */
  private roomSpans(f: { O: V3; U: V3; V: V3; lu: number; lv: number; n: V3 }): [number, number, Cell][] {
    const out: [number, number, Cell][] = [], step = 0.1, mid = mul(f.V, f.lv / 2);
    let start = 0, cur = this.cellAt(add(add(f.O, mid), mul(f.U, Math.min(step / 2, f.lu / 2))), f.n);
    for (let s = step; s < f.lu; s += step) {
      const c = this.cellAt(add(add(f.O, mid), mul(f.U, Math.min(s + step / 2, f.lu))), f.n);
      if (c !== cur) {
        // refine the boundary to 1 cm
        let lo = s - step, hi = s + step / 2;
        for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (this.cellAt(add(add(f.O, mid), mul(f.U, m)), f.n) === cur) lo = m; else hi = m; }
        const cut = Math.round(((lo + hi) / 2) * 100) / 100;
        if (cut > start + 0.005) out.push([start, cut, cur]);
        start = cut; cur = c;
      }
    }
    out.push([start, f.lu, cur]);
    return out;
  }
  /** Every sample point of the face (5 × 5 grid, nudged 3 cm out) lies inside some other collision box. */
  private allCovered(f: { O: V3; U: V3; V: V3; lu: number; lv: number; n: V3 }, self: Box) {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const p = add(add(add(f.O, mul(f.U, f.lu * (0.04 + 0.23 * i))), mul(f.V, f.lv * (0.04 + 0.23 * j))), mul(f.n, 0.03));
      if (!this.covered(p, self)) return false;
    }
    return true;
  }

  private wall(b: Box) {
    const W = this.W;
    const th = Math.min(b.max.x - b.min.x, b.max.z - b.min.z);
    const outer = th > 0.35 && th < 0.45 && (Math.abs((b.min.x + b.max.x) / 2 - W.min.x) < 0.05 || Math.abs((b.min.x + b.max.x) / 2 - W.max.x) < 0.05
      || Math.abs((b.min.z + b.max.z) / 2 - W.min.z) < 0.05 || Math.abs((b.min.z + b.max.z) / 2 - W.max.z) < 0.05);
    const conc: Record<Cell, V3> = { out: [1, 1, 1], shop: [1.02, 1, 0.97], storage: [0.95, 0.95, 0.98], tunnel: [0.8, 0.8, 0.8], chamber: [0.7, 0.62, 0.6], ramp: [0.8, 0.8, 0.8] };
    const band: Record<Cell, V3> = { out: [1.3, 1.02, 0.42], shop: [1.32, 1.04, 0.42], storage: [0.6, 0.92, 1.12], tunnel: [0.8, 0.8, 0.8], chamber: [1.12, 0.56, 0.46], ramp: [0.8, 0.8, 0.8] }; // cartoon paint: yellow cladding, sky-blue storage, red chamber
    this.emitBox(b, ({ n, cell }) => {
      if (Math.abs(n[1]) > 0.5) return { mat: 'concrete', tint: conc[cell] };
      if (!outer) return { mat: 'concrete', tint: conc[cell] };
      if (cell === 'out') return { mat: 'concrete', tint: [0.92, 0.9, 0.86], band: [1.2, 'metal', band.out] };
      return { mat: 'concrete', tint: conc[cell], band: [3.0, 'metal', band[cell]] };
    });
    // wall damage, cracks and water streaks on the long interior faces
    for (const f of this.boxFaces([b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z])) {
      if (Math.abs(f.n[1]) > 0.5 || f.lu < 3.5 || b.min.y > 0.1) continue;
      const ctr = add(f.O, add(mul(f.U, f.lu / 2), mul(f.V, f.lv / 2)));
      if (this.allCovered(f, b) || this.cellAt(ctr, f.n) === 'out') continue;
      const seed = Math.round((ctr[0] * 13.1 + ctr[2] * 7.7) * 10), dmg = this.cellAt(ctr, f.n) === 'chamber' ? 2 : 1;
      for (let k = 0; k < Math.min(3, Math.floor(f.lu / 6) + dmg); k++) {
        const h = hash(seed + k * 17), s = 1 + h * (f.lu - 2), t = 0.55 + hash(seed + k * 31) * Math.max(0, Math.min(1.4, f.lv - 1.6));
        const kind = hash(seed + k * 7) < 0.45 ? DECAL.DAMAGE : hash(seed + k * 7) < 0.75 ? DECAL.CRACK : DECAL.DIRT;
        const size = kind === DECAL.DAMAGE ? 0.55 + hash(seed + k) * 0.5 : 0.7 + hash(seed + k) * 0.6;
        const p = add(f.O, add(mul(f.U, s), mul(f.V, t))), cell = this.cellAt(p, f.n);
        if (this.covered(add(p, mul(f.n, 0.03)), b) || cell === 'out') continue;
        this.decal(cell, kind, p, f.U, f.V, size, size * 0.85, f.n, [1, 1, 1, 0.92]);
      }
      if (b.max.y > 6) {
        const p = add(f.O, add(mul(f.U, 1 + hash(seed + 99) * (f.lu - 2)), [0, 5.6, 0])), cell = this.cellAt(p, f.n);
        if (cell !== 'out' && !this.covered(add(p, mul(f.n, 0.03)), b)) this.decal(cell, DECAL.STREAKS, p, f.U, f.V, 1.2, 1.3, f.n, [1, 1, 1, 0.7]);
      }
    }
  }

  private roof(b: Box) {
    this.emitBox(b, ({ n }) => (n[1] < -0.5 ? null : { mat: 'metal', tint: [0.62, 0.64, 0.68] }), 4); // underside = room ceilings + the eaves strips below
    // underside of the eaves: the ring between the roof edge and the outside face of the outer walls
    const W = this.W, y = b.min.y, ox0 = W.min.x - 0.2, ox1 = W.max.x + 0.2, oz0 = W.min.z - 0.2, oz1 = W.max.z + 0.2;
    if (b.min.x < ox0 - 0.05 && b.max.x > ox1 + 0.05 && b.min.z < oz0 - 0.05 && b.max.z > oz1 + 0.05) {
      const strip = (x0: number, z0: number, x1: number, z1: number) => this.face('out', 'metal', [x0, y, z0], [1, 0, 0], [0, 0, 1], x1 - x0, z1 - z0, [0, -1, 0], [0.5, 0.52, 0.56], 'world', 4);
      strip(b.min.x, b.min.z, b.max.x, oz0); strip(b.min.x, oz1, b.max.x, b.max.z);
      strip(b.min.x, oz0, ox0, oz1); strip(ox1, oz0, b.max.x, oz1);
    }
  }
  private generic(b: Box, mat: Mat, tint: V3) { this.emitBox(b, () => ({ mat, tint })); }
  private steel(b: Box, tint: V3) { this.emitBox(b, () => ({ mat: 'metal', tint }), 1.2); }

  /** Shipping container used as a solid block: inset corrugated walls, painted steel frame, door end with bars. */
  private container(b: Box, idx: number) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    const tints: V3[] = [[1, 1, 1], [0.78, 0.72, 0.72], [1.12, 0.92, 0.78], [0.92, 0.82, 0.76]];
    const tint = tints[idx % tints.length], ft: V3 = [tint[0] * 0.9, tint[1] * 0.38, tint[2] * 0.34];
    const e = 0.045, h = b.max.y;
    const mn: V3 = [b.min.x + e, 0, b.min.z + e], mx: V3 = [b.max.x - e, h - 0.03, b.max.z - e];
    for (const f of this.boxFaces(mn, mx)) {
      if (f.n[1] < -0.5) continue;
      const ctr = add(f.O, add(mul(f.U, f.lu / 2), mul(f.V, f.lv / 2)));
      if (this.covered(add(ctr, mul(f.n, e + 0.03)), b)) continue;
      this.face(cell, 'container', f.O, f.U, f.V, f.lu, f.lv, f.n, tint, 'container', 1.3, [0.3, 1.3, 2.3]);
    }
    const alongX = b.max.x - b.min.x >= b.max.z - b.min.z, p = 0.15;
    // corner posts + top/bottom rails
    for (const [x, z] of [[b.min.x, b.min.z], [b.max.x - p, b.min.z], [b.min.x, b.max.z - p], [b.max.x - p, b.max.z - p]]) this.solid(cell, 'metal', [x, 0, z], [x + p, h, z + p], ft);
    for (const y of [0, h - 0.14]) {
      this.solid(cell, 'metal', [b.min.x + p, y, b.min.z], [b.max.x - p, y + 0.14, b.min.z + 0.08], ft, 'world', y > 0, 2.5);
      this.solid(cell, 'metal', [b.min.x + p, y, b.max.z - 0.08], [b.max.x - p, y + 0.14, b.max.z], ft, 'world', y > 0, 2.5);
      this.solid(cell, 'metal', [b.min.x, y, b.min.z + p], [b.min.x + 0.08, y + 0.14, b.max.z - p], ft, 'world', y > 0, 2.5);
      this.solid(cell, 'metal', [b.max.x - 0.08, y, b.min.z + p], [b.max.x, y + 0.14, b.max.z - p], ft, 'world', y > 0, 2.5);
    }
    // door end (the +x or +z end): seam, four locking bars, handles
    const bar = (s: number) => {
      if (alongX) { const z = b.min.z + (b.max.z - b.min.z) * s; this.solid(cell, 'metal', [b.max.x - e, 0.2, z - 0.025], [b.max.x - 0.005, h - 0.2, z + 0.025], [0.55, 0.55, 0.58]); this.solid(cell, 'metal', [b.max.x - e + 0.012, 1.1, z + 0.026], [b.max.x - 0.001, 1.16, z + 0.16], [0.5, 0.5, 0.52]); }
      else { const x = b.min.x + (b.max.x - b.min.x) * s; this.solid(cell, 'metal', [x - 0.025, 0.2, b.max.z - e], [x + 0.025, h - 0.2, b.max.z - 0.005], [0.55, 0.55, 0.58]); this.solid(cell, 'metal', [x + 0.026, 1.1, b.max.z - e + 0.012], [x + 0.16, 1.16, b.max.z - 0.001], [0.5, 0.5, 0.52]); }
    };
    const endFree = alongX ? !this.covered([b.max.x + 0.1, 1.2, (b.min.z + b.max.z) / 2], b) : !this.covered([(b.min.x + b.max.x) / 2, 1.2, b.max.z + 0.1], b);
    if (endFree) for (const s of [0.2, 0.38, 0.62, 0.8]) bar(s);
    this.shadow(cell, b, 0.5, 0.6);
  }
  /** Thin container walls/roofs of the entrance tunnel: corrugated steel on both sides. */
  private tunnelPiece(b: Box) {
    this.emitBox(b, ({ cell }) => ({ mat: 'container', tint: cell === 'tunnel' ? [0.75, 0.68, 0.66] : [0.92, 0.82, 0.78], mode: 'container' }), 1.2);
  }

  private shelf(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    const st: V3 = [0.62, 0.66, 0.72], dark: V3 = [0.46, 0.48, 0.52];
    if (b.max.y <= 0.4) { this.solid(cell, 'shelf', [b.min.x, 0, b.min.z], [b.max.x, b.max.y, b.max.z], dark, 'world', false, 2); this.shadow(cell, b, 0.3, 0.5); return; }
    if (b.min.y > 0.5) { this.solid(cell, 'shelf', [b.min.x, b.min.y, b.min.z], [b.max.x, b.max.y, b.max.z], st, 'world', true, 2); return; }
    // gondola upright (solid 0.7 m × 2.2 m): pegboard spine, end frames, shelf levels and stock in both halves
    const cx = (b.min.x + b.max.x) / 2, z0 = b.min.z, z1 = b.max.z, H = b.max.y, hw = (b.max.x - b.min.x) / 2;
    this.solid(cell, 'shelf', [cx - 0.03, 0.35, z0 + 0.05], [cx + 0.03, H - 0.06, z1 - 0.05], dark, 'world', false, 2);
    for (const z of [z0 - 0.004, z1 - 0.056]) this.solid(cell, 'shelf', [cx - hw, 0, z], [cx + hw, H, z + 0.06], st); // 4 mm proud of the base + board ends (no z-fighting)
    this.solid(cell, 'shelf', [cx - hw + 0.005, H - 0.06, z0 + 0.056], [cx + hw - 0.005, H - 0.005, z1 - 0.056], st, 'world', true, 2);
    const levels: [number, number][] = [[0.35, 1.0], [1.08, 1.62], [1.66, H - 0.08]];
    for (const [y0] of levels.slice(2)) this.solid(cell, 'shelf', [cx - hw, y0 - 0.04, z0 + 0.06], [cx + hw, y0, z1 - 0.06], st, 'world', true, 2);
    let seed = Math.round(cx * 31 + z0 * 7);
    for (const side of [-1, 1]) for (const [y0, y1] of levels) {
      let z = z0 + 0.1;
      while (z < z1 - 0.25) {
        const r = hash(seed++), len = 0.3 + r * 0.35;
        if (z + len > z1 - 0.08) break;
        if (hash(seed++) < 0.28) { z += len; continue; } // looted gap
        const hgt = (y1 - y0) * (0.55 + hash(seed++) * 0.42), dep = hw - 0.05 - hash(seed++) * 0.06;
        const x = cx + side * (0.04 + dep / 2), tone = 0.85 + hash(seed++) * 0.25;
        this.put(cell, 'cardbox', [x, y0 + hgt / 2, z + len / 2], [dep, hgt, len - 0.02], 0, [tone, tone * 0.97, tone * 0.93]);
        z += len + 0.01;
      }
    }
    this.shadow(cell, b, 0.4, 0.55);
  }

  private crate(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    const t = 0.85 + hash(b.min.x * 3 + b.min.z) * 0.3;
    this.emitBox(b, () => ({ mat: 'crate', tint: [t, t * 0.97, t * 0.92], mode: 'fit' }), 99);
    this.shadow(cell, b, 0.3, 0.6);
  }

  /** Pallet of goods: wooden pallet + stacked cardboard boxes filling the collision volume (never outside it). */
  private pallet(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    const w = b.max.x - b.min.x, d = b.max.z - b.min.z, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
    this.put(cell, 'pallet', [cx, 0, cz], [w, 1, d], 0, [1, 1, 1]);
    const top = b.max.y, y0 = 0.15, nx = Math.max(1, Math.round(w / 0.62)), nz = Math.max(1, Math.round(d / 0.62)), ny = Math.max(1, Math.round((top - y0) / 0.45));
    let s = Math.round(cx * 17 + cz * 5);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) for (let k = 0; k < ny; k++) {
      const bw = w / nx, bd = d / nz, bh = (top - y0) / ny, ins = 0.01 + hash(s++) * 0.035;
      const tone = 0.66 + hash(s++) * 0.24; // stacked goods catch less light than the top suggests
      this.put(cell, 'cardbox', [b.min.x + (i + 0.5) * bw, y0 + (k + 0.5) * bh - (k === ny - 1 ? ins / 2 : 0), b.min.z + (j + 0.5) * bd], [bw - ins * 2, bh - (k === ny - 1 ? ins : 0.004), bd - ins * 2], hash(s++) < 0.5 ? 0 : Math.PI, [tone, tone * 0.96, tone * 0.9]);
    }
    this.shadow(cell, b, 0.35, 0.6);
  }

  private counter(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    this.solid(cell, 'shelf', [b.min.x, 0, b.min.z], [b.max.x, b.max.y - 0.08, b.max.z], [0.78, 0.78, 0.8], 'world', false, 1.5);
    this.solid(cell, 'metal', [b.min.x, b.max.y - 0.08, b.min.z], [b.max.x, b.max.y, b.max.z], [0.3, 0.3, 0.32], 'world', false, 1.5);
    this.solid(cell, 'shelf', [b.min.x - 0.006, 0, b.min.z - 0.006], [b.max.x + 0.006, 0.12, b.max.z + 0.006], [0.3, 0.3, 0.32]); // 6 mm proud (no z-fighting)
    this.shadow(cell, b, 0.3, 0.55);
  }

  private pillar(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    this.emitBox(b, () => ({ mat: 'pillar', tint: cell === 'chamber' ? [0.82, 0.74, 0.72] : [1, 1, 1], mode: 'pillar' }), 1.5);
    // hazard band around the base
    for (const f of this.boxFaces([b.min.x, 0, b.min.z], [b.max.x, 1, b.max.z])) {
      if (Math.abs(f.n[1]) > 0.5) continue;
      this.decal(cell, DECAL.HAZARD, add(f.O, add(mul(f.U, f.lu / 2), mul(f.V, 0.45))), f.U, f.V, f.lu / 2, 0.3, f.n, [1, 1, 1, 0.95], 2);
    }
    this.shadow(cell, b, 0.5, 0.6);
  }

  /** Low cover in the chamber: one heavy steel machine block, one concrete barrier. */
  private barrier(b: Box) {
    const cell = this.cells.cellOf({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 });
    const big = (b.max.x - b.min.x) > 2;
    if (big) {
      this.emitBox(b, ({ n }) => ({ mat: 'metal', tint: n[1] > 0.5 ? [0.55, 0.52, 0.5] : [0.85, 0.72, 0.38] }), 1.2);
      for (const f of this.boxFaces([b.min.x, 0, b.min.z], [b.max.x, b.max.y, b.max.z])) if (Math.abs(f.n[1]) < 0.5 && f.lu > 1) this.decal(cell, DECAL.HAZARD, add(f.O, add(mul(f.U, f.lu / 2), mul(f.V, 0.15))), f.U, f.V, f.lu / 2, 0.1, f.n, [1, 1, 1, 0.9], 4);
    } else this.emitBox(b, () => ({ mat: 'pillar', tint: [0.8, 0.76, 0.74], mode: 'pillar' }), 1.2);
    this.shadow(cell, b, 0.35, 0.6);
  }

  /** The inclined exit container: corrugated walls + roof, metal floor, steel end frames, open ends, steel wedge under it. */
  private ramp() {
    const r = this.map.ramps[0];
    if (!r) return;
    const L = Math.hypot(r.z1 - r.z0, r.y1 - r.y0), a = Math.atan2(r.y1 - r.y0, r.z1 - r.z0), Wd = r.x1 - r.x0, H = r.h, T = 0.1;
    const mid: V3 = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, (r.z0 + r.z1) / 2];
    const up: V3 = [0, Math.cos(a), -Math.sin(a)], fw: V3 = [0, Math.sin(a), Math.cos(a)], rt: V3 = [1, 0, 0];
    const W = (x: number, y: number, z: number): V3 => add(mid, add(mul(rt, x), add(mul(up, y), mul(fw, z - L / 2))));
    const cell: Cell = 'ramp';
    // local box → world faces (each face of the local box, transformed)
    const lbox = (mn: V3, mx: V3, mat: Mat, tint: V3, skip: string[] = []) => {
      const faces: [string, V3, V3, V3, V3][] = [ // name, normal(local), origin(local), U(local), V(local)
        ['+x', [1, 0, 0], [mx[0], mn[1], mn[2]], [0, 0, 1], [0, 1, 0]], ['-x', [-1, 0, 0], [mn[0], mn[1], mn[2]], [0, 0, 1], [0, 1, 0]],
        ['+y', [0, 1, 0], [mn[0], mx[1], mn[2]], [1, 0, 0], [0, 0, 1]], ['-y', [0, -1, 0], [mn[0], mn[1], mn[2]], [1, 0, 0], [0, 0, 1]],
        ['+z', [0, 0, 1], [mn[0], mn[1], mx[2]], [1, 0, 0], [0, 1, 0]], ['-z', [0, 0, -1], [mn[0], mn[1], mn[2]], [1, 0, 0], [0, 1, 0]],
      ];
      for (const [nm, n, o, u, v] of faces) {
        if (skip.includes(nm)) continue;
        const ext = (ax: V3) => Math.abs(dot(ax, sub(mx, mn)));
        const lu = ext(u), lv = ext(v), nw = add(add(mul(rt, n[0]), mul(up, n[1])), mul(fw, n[2]));
        const O = W(...o), U = add(add(mul(rt, u[0]), mul(up, u[1])), mul(fw, u[2])), V = add(add(mul(rt, v[0]), mul(up, v[1])), mul(fw, v[2]));
        // container UVs in local space: along the length / up the wall
        const acc = this.A(cell, mat), nu = Math.max(1, Math.ceil(lu / 1.4)), nv = Math.max(1, Math.ceil(lv / 1.4));
        const [tu, tv] = TILE[mat] ?? [1, 1];
        for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
          const pts: V3[] = [], uvs: [number, number][] = [], cols: number[][] = [];
          for (const [di, dj] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            const s = (lu * (i + di)) / nu, t = (lv * (j + dj)) / nv;
            const lp = add(o, add(mul(u, s), mul(v, t)));
            const wp = add(O, add(mul(U, s), mul(V, t)));
            pts.push(wp);
            uvs.push(Math.abs(n[1]) > 0.5 ? [lp[0] / tu, lp[2] / tu] : Math.abs(n[0]) > 0.5 ? [lp[2] / tu, lp[1] / tv] : [lp[0] / tu, lp[1] / tv]);
            const Lc = this.light(wp, nw, lp[2] > L - 2.5 ? 'storage' : cell);
            cols.push([Lc[0] * tint[0], Lc[1] * tint[1], Lc[2] * tint[2], 1]);
          }
          this.quad(acc, pts, nw, uvs, cols);
        }
      }
    };
    const red: V3 = [0.95, 0.9, 0.88], frame: V3 = [0.86, 0.34, 0.3];
    lbox([-Wd / 2, 0, 0], [Wd / 2, 0.12, L], 'metal', [0.5, 0.48, 0.46], ['-z', '+z']); // floor
    lbox([-Wd / 2, H - T, 0], [Wd / 2, H, L], 'container', red, ['-z', '+z']); // roof
    lbox([-Wd / 2, 0.12, 0], [-Wd / 2 + T, H - T, L], 'container', red, ['-z', '+z']);
    lbox([Wd / 2 - T, 0.12, 0], [Wd / 2, H - T, L], 'container', red, ['-z', '+z']);
    for (const z of [0, L - 0.16]) { // end frames: posts, header, sill
      lbox([-Wd / 2 - 0.03, 0, z], [-Wd / 2 + 0.14, H + 0.03, z + 0.16], 'metal', frame);
      lbox([Wd / 2 - 0.14, 0, z], [Wd / 2 + 0.03, H + 0.03, z + 0.16], 'metal', frame);
      // header + sill run between the posts (full width they shared a plane with the container's sides)
      lbox([-Wd / 2 + 0.14, H - 0.18, z], [Wd / 2 - 0.14, H + 0.03, z + 0.16], 'metal', frame);
      lbox([-Wd / 2 + 0.14, -0.03, z], [Wd / 2 - 0.14, 0.16, z + 0.16], 'metal', frame);
    }
    for (let z = 2; z < L - 1; z += 2.4) { lbox([-Wd / 2 - 0.02, H - 0.08, z], [Wd / 2 + 0.02, H + 0.02, z + 0.08], 'metal', frame, ['-y']); }
    // steel wedge under the container (matches the solid collision steps under it)
    const acc = this.A('chamber', 'metal'), steps = 10;
    for (const sx of [-1, 1]) {
      const x = sx > 0 ? r.x1 - 0.02 : r.x0 + 0.02, n: V3 = [sx, 0, 0]; // 2 cm inside the container's sides: never coplanar with them
      for (let i = 0; i < steps; i++) {
        const za = r.z0 + ((r.z1 - r.z0) * i) / steps, zb = r.z0 + ((r.z1 - r.z0) * (i + 1)) / steps;
        const ya = r.y0 + ((r.y1 - r.y0) * i) / steps, yb = r.y0 + ((r.y1 - r.y0) * (i + 1)) / steps;
        const P: V3[] = [[x, 0, za], [x, 0, zb], [x, yb, zb], [x, ya, za]];
        const cols = P.map((p) => { const Lc = this.light(p, n, 'chamber'); return [Lc[0] * 0.62, Lc[1] * 0.6, Lc[2] * 0.58, 1]; });
        this.quad(acc, P, n, P.map((p) => [p[2] / 2, p[1] / 2] as [number, number]), cols);
      }
      this.decal('chamber', DECAL.HAZARD, [x, 0.18, (r.z0 + r.z1) / 2], [0, 0, 1], [0, 1, 0], (r.z1 - r.z0) / 2 - 0.2, 0.14, n, [1, 1, 1, 0.9], 8);
    }
    this.shadow('chamber', { min: { x: r.x0, z: r.z0 }, max: { x: r.x1, z: r.z1 } }, 0.45, 0.55);
    // markings in front of the low end: hazard strip + arrow pointing up the ramp
    this.floorDecal('chamber', DECAL.HAZARD, (r.x0 + r.x1) / 2, r.z0 - 0.35, Wd / 2, 0.22, [1, 1, 1, 0.9], 3);
    this.floorDecal('chamber', DECAL.ARROW, (r.x0 + r.x1) / 2, r.z0 - 1.6, 0.55, 0.75, [1, 1, 1, 0.75]);
  }

  /** Steel frames around the ground-floor doors and the shop↔storage window (both wall faces, outside the gap). */
  private frames() {
    const Z = this.Z, fr: V3 = [0.42, 0.44, 0.48], w = 0.14, d = 0.06;
    for (const k of ['doorS', 'doorW', 'doorE', 'window']) {
      const r = Z[k]; if (!r) continue;
      const alongX = r.max.x - r.min.x > r.max.z - r.min.z, y0 = r.min.y, y1 = r.max.y;
      const c = alongX ? (r.min.z + r.max.z) / 2 : (r.min.x + r.max.x) / 2, half = k === 'window' ? 0.15 : 0.2;
      const lo = alongX ? r.min.x : r.min.z, hi = alongX ? r.max.x : r.max.z;
      for (const sd of [-1, 1]) {
        const f0 = c + sd * half, f1 = f0 + sd * d, n: V3 = alongX ? [0, 0, sd] : [sd, 0, 0];
        const cell = this.cellAt([alongX ? (lo + hi) / 2 : f0, 1.5, alongX ? f0 : (lo + hi) / 2], n);
        const bx = (a0: number, a1: number, b0: number, b1: number) => {
          const p: V3 = alongX ? [a0, b0, Math.min(f0, f1)] : [Math.min(f0, f1), b0, a0], q: V3 = alongX ? [a1, b1, Math.max(f0, f1)] : [Math.max(f0, f1), b1, a1];
          const mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
          if (this.inWall(mid)) return; // e.g. the window post next to the outer wall would sit inside it
          this.solid(cell, 'metal', p, q, fr);
        };
        bx(lo - w, lo, y0, y1); bx(hi, hi + w, y0, y1); bx(lo - w, hi + w, y1, y1 + w); // posts end under the lintel (no doubled faces)
        if (k === 'window') bx(lo - w, hi + w, y0 - w - 0.012, y0 - 0.012); // sill just below the platform top (not coplanar)
        else { // hazard stripes on the door posts
          for (const x of [lo - w / 2, hi + w / 2]) {
            const ctr: V3 = alongX ? [x, 0.6, f1] : [f1, 0.6, x];
            this.decal(cell, DECAL.HAZARD, ctr, [0, 1, 0], alongX ? [1, 0, 0] : [0, 0, 1], 0.55, w / 2, n, [1, 1, 1, 0.9], 1);
          }
        }
      }
    }
  }

  /** Ventilation ducts + cable bundles along the upper walls (visual only, above every opening). */
  private ducts() {
    const { ix0, ix1, iz0, iz1, DIV, CHX, CHZ } = this;
    const run = (cell: Cell, a: V3, b: V3, side: V3, rusty = false) => {
      const along = sub(b, a), len = Math.hypot(along[0], along[2]), dir = mul(along, 1 / len);
      const tint: V3 = rusty ? [0.8, 0.62, 0.5] : [0.98, 1.0, 1.04];
      const o0 = add(a, mul(side, 0.06)), o1 = add(b, mul(side, 0.64));
      const mn: V3 = [Math.min(o0[0], o1[0]), 6.02, Math.min(o0[2], o1[2])], mx: V3 = [Math.max(o0[0], o1[0]), 6.48, Math.max(o0[2], o1[2])];
      this.solid(cell, 'metal', mn, mx, tint, 'world', true, 2);
      for (let s = 0.8; s < len - 0.4; s += 1.6) { // flange rings + hangers
        const p = add(a, mul(dir, s)), w = 0.05;
        const r0 = add(p, mul(side, 0.03)), r1 = add(add(p, mul(side, 0.68)), mul(dir, w));
        this.solid(cell, 'metal', [Math.min(r0[0], r1[0]), 5.98, Math.min(r0[2], r1[2])], [Math.max(r0[0], r1[0]), 6.52, Math.max(r0[2], r1[2])], [tint[0] * 0.85, tint[1] * 0.85, tint[2] * 0.85]);
        const h0 = add(p, mul(side, 0.33));
        this.solid(cell, 'metal', [h0[0] - 0.02, 6.48, h0[2] - 0.02], [h0[0] + 0.02, 7, h0[2] + 0.02], [0.4, 0.4, 0.42]);
      }
      // cable bundle under the duct
      for (let k = 0; k < 3; k++) {
        const off = 0.05 + k * 0.05, c0 = add(a, mul(side, off)), c1 = add(b, mul(side, off + 0.035));
        this.solid(cell, 'metal', [Math.min(c0[0], c1[0]), 5.8 - k * 0.04, Math.min(c0[2], c1[2])], [Math.max(c0[0], c1[0]), 5.835 - k * 0.04, Math.max(c0[2], c1[2])], [0.16, 0.16, 0.17], 'world', true, 4);
      }
    };
    run('shop', [ix0, 0, iz0 + 0.8], [ix1, 0, iz0 + 0.8], [0, 0, -1]);
    run('shop', [ix0 + 0.8, 0, iz0 + 1.5], [ix0 + 0.8, 0, DIV - 0.3], [-1, 0, 0]);
    run('shop', [ix1 - 0.8, 0, iz0 + 1.5], [ix1 - 0.8, 0, DIV - 0.3], [1, 0, 0]);
    run('storage', [ix0 + 0.8, 0, DIV + 0.3], [ix0 + 0.8, 0, iz1 - 0.2], [-1, 0, 0]);
    run('storage', [ix0 + 1.5, 0, iz1 - 0.8], [CHX - 0.5, 0, iz1 - 0.8], [0, 0, 1]);
    run('storage', [CHX + 0.5, 0, DIV + 0.9], [ix1 - 0.3, 0, DIV + 0.9], [0, 0, -1]);
    run('chamber', [ix1 - 0.8, 0, CHZ + 0.6], [ix1 - 0.8, 0, iz1 - 0.6], [1, 0, 0], true);
    // electrical boxes + conduits on a few walls (≤ 12 cm deep, flush with the wall)
    const ebox = (cell: Cell, x: number, z: number, n: V3, w = 0.6, h = 0.8) => {
      const t: V3 = [n[2] !== 0 ? 1 : 0, 0, n[0] !== 0 ? 1 : 0], c: V3 = [x, 1.5, z];
      const p0 = add(add(c, mul(t, -w / 2)), [0, -h / 2, 0]), p1 = add(add(add(c, mul(t, w / 2)), [0, h / 2, 0]), mul(n, 0.12));
      this.solid(cell, 'metal', [Math.min(p0[0], p1[0]), p0[1], Math.min(p0[2], p1[2])], [Math.max(p0[0], p1[0]), p1[1], Math.max(p0[2], p1[2])], [0.72, 0.74, 0.7]);
      const q0 = add(c, [0, h / 2, 0]);
      this.solid(cell, 'metal', [q0[0] - 0.025 + n[0] * 0.03, q0[1], q0[2] - 0.025 + n[2] * 0.03], [q0[0] + 0.025 + n[0] * 0.06, 5.8, q0[2] + 0.025 + n[2] * 0.06], [0.35, 0.36, 0.38]);
    };
    ebox('shop', ix1 + 0, -20, [-1, 0, 0]); ebox('storage', ix0, -3.5, [1, 0, 0]); ebox('chamber', ix1, 15.5, [-1, 0, 0], 0.9, 1.1); ebox('chamber', 21, iz1, [0, 0, -1]);
  }

  /** Pendant lamps (instances), bulbs, glow halos, skylights, high windows, red beacons, meat hooks. */
  private lampsAndLights() {
    const { ix0, ix1, iz0, DIV, CHX } = this;
    for (const l of this.lamps) {
      const [x, y, z] = l.p;
      if (y < 5 || y > 6) continue; // only pendant lamps
      const cell = this.cells.cellOf({ x, z }), dead = this.deadLamp(x, z) || (cell === 'storage' && x === -10 && z === -2);
      this.put(cell, 'lamp', [x, y, z], [1, 1, 1], 0, cell === 'chamber' ? [0.6, 0.5, 0.46] : [0.55, 0.68, 0.6], false);
      this.put(cell, 'bulb', [x, y - 0.06, z], [1, 1, 1], 0, dead ? [0.15, 0.14, 0.13] : [l.c[0] * 1.6, l.c[1] * 1.6, l.c[2] * 1.6], false);
      if (!dead) this.put(cell, 'halo', [x, y - 0.1, z], [0.95, 1, 0.95], 0, [l.c[0] * 0.5, l.c[1] * 0.46, l.c[2] * 0.38], false);
    }
    // dead lamps get no light at all
    this.lamps = this.lamps.filter((l) => !(l.p[1] > 5 && l.p[1] < 6 && this.deadLamp(l.p[0], l.p[2])));
    // tunnel bulb
    this.put('tunnel', 'bulb', [18.8, 2.3, 5.2], [0.8, 0.8, 0.8], 0, [1.6, 1.25, 0.8], false);
    this.put('tunnel', 'beaconGlass', [13.5, 2.33, 7.3], [0.8, 0.6, 0.8], 0, [1.8, 0.3, 0.2], false);
    this.solid('tunnel', 'metal', [18.7, 2.36, 5.1], [18.9, 2.45, 5.3], [0.3, 0.3, 0.3]);
    // skylights (shop ceiling) + high windows on the south wall
    const glow = (cell: Cell, P: V3[], n: V3, col: number[]) => this.quad(this.A(cell, 'glow'), P, n, [[0, 0], [1, 0], [1, 1], [0, 1]], [col, col, col, col]);
    for (const x of [-12, 0, 12]) for (const z of [-21, -11.5]) {
      glow('shop', [[x - 1.6, 6.97, z - 0.8], [x + 1.6, 6.97, z - 0.8], [x + 1.6, 6.97, z + 0.8], [x - 1.6, 6.97, z + 0.8]], [0, -1, 0], [0.62, 0.7, 0.78, 1]);
      this.solid('shop', 'metal', [x - 1.65, 6.93, z - 0.03], [x + 1.65, 6.97, z + 0.03], [0.3, 0.3, 0.32], 'world', true);
      this.solid('shop', 'metal', [x - 0.03, 6.93, z - 0.85], [x + 0.03, 6.97, z + 0.85], [0.3, 0.3, 0.32], 'world', true);
    }
    for (const x of [-18, -12, -6, 6, 12, 18]) {
      const zi = iz0 + 0.01, zo = this.W.min.z - 0.21;
      glow('shop', [[x - 1.6, 4.4, zi], [x + 1.6, 4.4, zi], [x + 1.6, 5.7, zi], [x - 1.6, 5.7, zi]], [0, 0, 1], [0.58, 0.66, 0.74, 1]);
      glow('out', [[x - 1.6, 4.4, zo], [x + 1.6, 4.4, zo], [x + 1.6, 5.7, zo], [x - 1.6, 5.7, zo]], [0, 0, -1], [0.2, 0.24, 0.28, 1]);
      for (const zz of [zi, zo]) {
        const s = zz === zi ? 1 : -1;
        this.solid(zz === zi ? 'shop' : 'out', 'metal', [x - 1.68, 4.32, Math.min(zz, zz + s * 0.06)], [x + 1.68, 4.4, Math.max(zz, zz + s * 0.06)], [0.32, 0.33, 0.35]);
        this.solid(zz === zi ? 'shop' : 'out', 'metal', [x - 1.68, 5.7, Math.min(zz, zz + s * 0.06)], [x + 1.68, 5.78, Math.max(zz, zz + s * 0.06)], [0.32, 0.33, 0.35]);
        for (const mx of [-1.64, -0.55, 0.55, 1.64]) this.solid(zz === zi ? 'shop' : 'out', 'metal', [x + mx - 0.04, 4.4, Math.min(zz, zz + s * 0.05)], [x + mx + 0.04, 5.7, Math.max(zz, zz + s * 0.05)], [0.32, 0.33, 0.35]);
      }
    }
    // red emergency beacons (rotating light beams are animated)
    for (const b of this.beaconSpots()) {
      const t: V3 = [Math.abs(b.n[2]), 0, Math.abs(b.n[0])], p = b.p;
      const q0 = add(add(p, mul(t, -0.12)), [0, -0.12, 0]), q1 = add(add(add(p, mul(t, 0.12)), [0, -0.04, 0]), mul(b.n, 0.3));
      this.solid('chamber', 'metal', [Math.min(q0[0], q1[0]), q0[1], Math.min(q0[2], q1[2])], [Math.max(q0[0], q1[0]), q1[1], Math.max(q0[2], q1[2])], [0.3, 0.3, 0.32]);
      const c = add(p, mul(b.n, 0.18));
      this.put('chamber', 'beaconGlass', [c[0], c[1] + 0.06, c[2]], [1, 1, 1], 0, [1.8, 0.25, 0.15], false);
      const g = add(p, mul(b.n, 1.3));
      this.put('chamber', 'halo', [g[0], 0.03, g[2]], [2.4, 1, 2.4], 0, [0.35, 0.03, 0.02], false);
      this.beacons.push({ node: c, speed: 1.6 + this.beacons.length * 0.3, n: b.n });
    }
    // chamber: pipe manifold high on the east + north walls, flush fuse cabinets, broken boards on the floor
    {
      const ch = this.Z.chamber, rust: V3 = [0.78, 0.5, 0.4], dark: V3 = [0.42, 0.4, 0.4];
      for (const [y, d] of [[3.15, 0.22], [3.55, 0.16]] as [number, number][]) {
        this.solid('chamber', 'metal', [ch.max.x - d - 0.04, y, ch.min.z + 0.4], [ch.max.x - 0.04, y + d, ch.max.z - 0.3], rust, 'world', true, 2);
        this.solid('chamber', 'metal', [ch.min.x + 4.2, y, ch.max.z - d - 0.04], [ch.max.x - 0.3, y + d, ch.max.z - 0.04], rust, 'world', true, 2);
        for (let z = ch.min.z + 1.5; z < ch.max.z - 1; z += 2.5) this.solid('chamber', 'metal', [ch.max.x - d - 0.08, y - 0.04, z], [ch.max.x - 0.02, y + d + 0.04, z + 0.08], dark);
      }
      for (const z of [6.5, 9.5]) { // vertical drops into a valve block (flush, 12 cm)
        this.solid('chamber', 'metal', [ch.max.x - 0.13, 0.9, z - 0.06], [ch.max.x - 0.02, 3.15, z + 0.06], rust);
        this.solid('chamber', 'metal', [ch.max.x - 0.12, 0.7, z - 0.25], [ch.max.x - 0.01, 1.2, z + 0.25], [0.5, 0.2, 0.16]);
      }
      for (const [x, w] of [[10.5, 1.2], [12.2, 0.8]] as [number, number][]) {
        this.solid('chamber', 'metal', [x - w / 2, 0.8, ch.max.z - 0.12], [x + w / 2, 2.3, ch.max.z - 0.01], [0.55, 0.56, 0.52]);
        this.solid('chamber', 'metal', [x - w / 2 + 0.06, 0.86, ch.max.z - 0.13], [x + w / 2 - 0.06, 0.9, ch.max.z - 0.12], [0.25, 0.25, 0.25]);
      }
      this.decal('chamber', DECAL.HAZARD, [11.3, 2.42, ch.max.z - 0.01], [1, 0, 0], [0, 1, 0], 1.1, 0.07, [0, 0, -1], [1, 1, 1, 0.9], 4);
      let s = 7;
      for (const [x, z] of [[21, 4.6], [9.6, 18], [21, 13.5], [14, 4.4]] as [number, number][]) for (let k = 0; k < 3; k++) { // ≥ 1.3 m from every wall
        const L = 0.8 + hash(s++) * 0.7;
        this.put('chamber', 'board', [x + (hash(s++) - 0.5) * 0.8, 0.02 + k * 0.025, z + (hash(s++) - 0.5) * 0.8], [L, 1, 1], hash(s++) * 6.28, [0.8, 0.72, 0.65]);
      }
    }
    // meat-hook rails across the chamber ceiling (The Butcher)
    for (const [x0, x1, z] of [[8.5, 22.5, 16.8], [9, 16, 12.2]] as [number, number, number][]) {
      this.solid('chamber', 'metal', [x0, 6.2, z - 0.06], [x1, 6.34, z + 0.06], [0.42, 0.36, 0.34], 'world', true, 3);
      for (let x = x0 + 0.8; x < x1 - 0.4; x += 1.4) {
        this.solid('chamber', 'metal', [x - 0.02, 6.34, z - 0.02], [x + 0.02, 7, z + 0.02], [0.3, 0.3, 0.3]);
        const drop = 0.7 + hash(x * 3 + z) * 0.9;
        this.put('chamber', 'hook', [x + 0.25, 6.2 - drop, z], [1, drop / 1.0, 1], hash(x + z) * 6.28, [0.55, 0.42, 0.38]);
      }
    }
    void ix0; void ix1; void DIV; void CHX;
  }

  /** Floor + wall markings, stains and dirt. */
  private markings() {
    const { ix0, ix1, iz0, DIV, CHX, CHZ } = this;
    const Y = [0.92, 0.76, 0.22, 0.9];
    // shop: walkway lines from the main door, aisle boxes around the gondolas, arrows
    const dc = (this.W.min.x + this.W.max.x) / 2;
    for (const x of [dc - 3.6, dc + 3.6]) this.floorDecal('shop', DECAL.LINE, x, -26.1, 0.07, 1.5, Y, 2, true);
    for (const z of [-22.8, -12.2]) this.floorDecal('shop', DECAL.LINE, 0, z, 15.6, 0.07, Y, 26);
    for (const x of [-15.6, 15.6]) this.floorDecal('shop', DECAL.LINE, x, -17.5, 0.07, 5.3, Y, 9, true);
    this.floorDecal('shop', DECAL.ARROW, dc, -26.2, 0.45, 0.6, [1, 1, 1, 0.55]);
    // broken stairs: nosings, gaps, platform edges
    for (let k = 1; k <= 9; k++) {
      const xa = -19.6 + (9 - k) * 1.1;
      if (k === 3 || k === 6) { this.floorDecal('shop', DECAL.HAZARD, xa + 0.55, -7.375, 0.5, 1.15, [1, 1, 1, 0.85], 2, true); continue; }
      this.floorDecal('shop', DECAL.HAZARD, xa + 1.0, -7.375, 0.09, 1.2, [1, 1, 1, 0.9], 4, true, (3.2 / 10) * k);
    }
    this.floorDecal('shop', DECAL.HAZARD, (ix0 + -19.6) / 2, -9.25, (-19.6 - ix0) / 2, 0.14, [1, 1, 1, 0.9], 7, false, 3.2);
    this.floorDecal('shop', DECAL.HAZARD, (ix0 + -19.6) / 2, -6.32, (-19.6 - ix0) / 2, 0.12, [1, 1, 1, 0.9], 7, false, 3.2);
    this.floorDecal('shop', DECAL.HAZARD, (ix0 + -19.6) / 2, -9.75, (-19.6 - ix0) / 2, 0.3, [1, 1, 1, 0.7], 6);
    // divider signs (shop side) + storage side
    this.decal('shop', DECAL.NO_ENTRY, [-9, 2.6, DIV - 0.15], wallU([0, 0, -1]), [0, 1, 0], 1.3, 1.3, [0, 0, -1], [1, 1, 1, 0.95]);
    this.decal('shop', DECAL.HAZARD, [0, 0.25, DIV - 0.15], [-1, 0, 0], [0, 1, 0], ix1 - 0.5, 0.2, [0, 0, -1], [1, 1, 1, 0.7], 40);
    this.decal('storage', DECAL.STORAGE, [-15.15, 3.2, 2.5], wallU([-1, 0, 0]), [0, 1, 0], 1.6, 1.6, [-1, 0, 0], [1, 1, 1, 0.75]);
    this.decal('storage', DECAL.STORAGE, [-4.85, 3.0, 16.5], wallU([1, 0, 0]), [0, 1, 0], 1.5, 1.5, [1, 0, 0], [1, 1, 1, 0.7]);
    // storage corridor lines + stains
    this.floorDecal('storage', DECAL.LINE, -17.1, 2.5, 0.07, 8, Y, 13, true);
    this.floorDecal('storage', DECAL.LINE, 2, -4.9, 14, 0.07, Y, 22);
    for (const [x, z, t, s] of [[-12, 2.5, DECAL.OIL, 1.2], [-20, 9, DECAL.DIRT, 1.6], [-3, 15, DECAL.OIL, 0.9], [8, -3, DECAL.DIRT, 1.8], [-8, -1, DECAL.DIRT, 1.4], [-12, 15, DECAL.DIRT, 1.5], [19, -1.5, DECAL.OIL, 1.1], [-21, -3, DECAL.CRACK, 1.2], [0, 9, DECAL.CRACK, 1.1]] as [number, number, number, number][])
      this.floorDecal('storage', t, x, z, s, s, [1, 1, 1, 0.9]);
    for (const [x, z, t, s] of [[-14, -20, DECAL.DIRT, 1.8], [10, -25, DECAL.OIL, 1.1], [-6, -16, DECAL.CRACK, 1.3], [20, -14, DECAL.DIRT, 1.6], [6, -8, DECAL.DIRT, 1.3], [-20, -12, DECAL.OIL, 0.9]] as [number, number, number, number][])
      this.floorDecal('shop', t, x, z, s, s, [1, 1, 1, 0.85]);
    // v1.154.0: painted arrows lead from the landing spot round the long containers to the tunnel
    for (const [x, z, az] of [[-17.1, -1.2, 0], [-13, 2.6, 1], [-8.5, 2.6, 1], [-2.2, 1.6, 1], [5.5, -2.4, 1], [10.6, -2.4, 1]] as [number, number, number][])
      this.floorDecal('storage', DECAL.ARROW, x, z, az ? 0.95 : 0.7, az ? 0.7 : 0.95, [1.25, 1.05, 0.3, 1], 1, !!az);
    this.decal('storage', DECAL.DANGER, [-4.85, 2.4, 13.8], wallU([1, 0, 0]), [0, 1, 0], 0.9, 0.9, [1, 0, 0], [1, 1, 1, 0.9]);
    // tunnel entrance from the storage strip: hazard + DANGER sign
    this.floorDecal('storage', DECAL.HAZARD, 18.8, CHZ - 0.45, 1.05, 0.22, [1, 1, 1, 0.9], 3);
    this.decal('storage', DECAL.DANGER, [15.6, 1.7, CHZ - 0.16], wallU([0, 0, -1]), [0, 1, 0], 1.1, 1.1, [0, 0, -1], [1, 1, 1, 0.95]);
    // chamber: stains, oil, drain, DANGER stencils
    for (const [x, z, t, s] of [[12.8, 11.2, DECAL.STAIN, 1.4], [15.5, 15.5, DECAL.GRATE, 0.5], [20, 16, DECAL.STAIN, 1.1], [10, 8, DECAL.OIL, 1.2], [21, 9, DECAL.DIRT, 1.8], [16.5, 12.5, DECAL.STAIN, 0.8], [8.5, 13.5, DECAL.DIRT, 1.6], [13, 17.5, DECAL.OIL, 0.9]] as [number, number, number, number][])
      this.floorDecal('chamber', t, x, z, s, s, [1, 1, 1, 0.9]);
    this.decal('chamber', DECAL.DANGER, [ix1 - 0.01, 2.0, 6.5], wallU([-1, 0, 0]), [0, 1, 0], 1.2, 1.2, [-1, 0, 0], [1, 1, 1, 0.9]);
    this.decal('chamber', DECAL.STAIN, [ix1 - 0.012, 0.9, 13], [0, 0, -1], [0, 1, 0], 1.3, 0.9, [-1, 0, 0], [1, 1, 1, 0.7]);
    void CHX; void iz0;
  }

  // ================================================================ GPU objects
  private material(m: Mat) {
    let mt = this.mats.get(m);
    if (mt) return mt;
    const BB = BABYLON, sc = this.scene;
    mt = new BB.StandardMaterial('wh_' + m, sc);
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
    const t = TEX[m];
    if (t) mt.diffuseTexture = envTexture(sc, t, this.q);
    if (m === 'decal' || m === 'halo') {
      mt.diffuseTexture.hasAlpha = true; mt.useAlphaFromDiffuseTexture = true; mt.disableDepthWrite = true;
      mt.backFaceCulling = true;
      // decals lie on a surface: a small depth bias keeps them above it. Halos float in the air and get NO bias
      // (a bias grows with distance and let them shine through 30 cm walls).
      mt.zOffset = m === 'decal' ? -1 : 0;
      if (m === 'halo') { mt.alphaMode = BB.Engine.ALPHA_ADD; mt.backFaceCulling = false; }
    }
    if (m === 'glow') mt.fogEnabled = false;
    this.mats.set(m, mt);
    return mt;
  }

  private template(kind: string) {
    const BB = BABYLON, sc = this.scene;
    const G = BB.MeshBuilder;
    switch (kind) {
      case 'cardbox': { const m = G.CreateBox('t_box', { size: 1 }, sc); return [m, 'cardboard']; }
      case 'pallet': {
        const parts: any[] = [];
        const bx = (w: number, h: number, d: number, x: number, y: number, z: number) => { const p = G.CreateBox('pp', { width: w, height: h, depth: d }, sc); p.position.set(x, y, z); parts.push(p); };
        for (let i = 0; i < 5; i++) bx(1, 0.025, 0.14, 0, 0.1375, -0.43 + i * 0.215); // top deck boards
        for (const x of [-0.45, 0, 0.45]) bx(0.1, 0.1, 1, x, 0.075, 0); // stringers / blocks
        for (const z of [-0.43, 0, 0.43]) bx(1, 0.022, 0.14, 0, 0.011, z); // bottom boards
        return [BB.Mesh.MergeMeshes(parts, true, true), 'crate'];
      }
      case 'lamp': {
        const shade = G.CreateCylinder('t_shade', { height: 0.3, diameterTop: 0.16, diameterBottom: 0.64, tessellation: 14, cap: BB.Mesh.NO_CAP, sideOrientation: BB.Mesh.DOUBLESIDE }, sc);
        shade.position.y = 0.15;
        const cap = G.CreateCylinder('t_cap', { height: 0.08, diameter: 0.18, tessellation: 10 }, sc); cap.position.y = 0.33;
        const cable = G.CreateBox('t_cable', { width: 0.02, depth: 0.02, height: 7 - 5.3 - 0.37 }, sc); cable.position.y = 0.37 + (7 - 5.3 - 0.37) / 2;
        return [BB.Mesh.MergeMeshes([shade, cap, cable], true, true), 'metal'];
      }
      case 'bulb': { const m = G.CreateSphere('t_bulb', { diameter: 0.2, segments: 5 }, sc); return [m, 'glow']; }
      case 'beaconGlass': { const m = G.CreateCylinder('t_bg', { height: 0.2, diameter: 0.16, tessellation: 10 }, sc); return [m, 'glow']; }
      case 'halo': {
        const [u0, v0, u1, v1] = decalRect(DECAL.GLOW);
        const m = G.CreatePlane('t_halo', { size: 1, frontUVs: new BB.Vector4(u0, v0, u1, v1), backUVs: new BB.Vector4(u0, v0, u1, v1), sideOrientation: BB.Mesh.DOUBLESIDE }, sc);
        m.rotation.x = Math.PI / 2; m.bakeCurrentTransformIntoVertices();
        return [m, 'halo'];
      }
      case 'board': { const m = G.CreateBox('t_board', { width: 1, height: 0.025, depth: 0.16 }, sc); m.position.y = 0.0125; m.bakeCurrentTransformIntoVertices(); return [m, 'crate']; }
      case 'hook': {
        const parts = [G.CreateBox('c', { width: 0.03, height: 1, depth: 0.05 }, sc)]; parts[0].position.y = 0.5;
        const a = G.CreateBox('h1', { width: 0.03, height: 0.22, depth: 0.03 }, sc); a.position.set(0, -0.09, 0); parts.push(a);
        const b = G.CreateBox('h2', { width: 0.03, height: 0.03, depth: 0.14 }, sc); b.position.set(0, -0.2, 0.055); parts.push(b);
        const c = G.CreateBox('h3', { width: 0.03, height: 0.1, depth: 0.03 }, sc); c.position.set(0, -0.15, 0.11); parts.push(c);
        const m = BB.Mesh.MergeMeshes(parts, true, true); m.position.y = 0; return [m, 'metal'];
      }
    }
    throw new Error('unknown template ' + kind);
  }

  private finish() {
    const BB = BABYLON, sc = this.scene;
    for (const [key, a] of this.acc) {
      if (!a.i.length) continue;
      const [cell, mat] = key.split('|') as [Cell, Mat];
      const m = new BB.Mesh(`wh_${cell}_${mat}`, sc);
      const vd = new BB.VertexData();
      vd.positions = a.p; vd.normals = a.n; vd.uvs = a.uv; vd.colors = a.c; vd.indices = a.i;
      vd.applyToMesh(m, false);
      if (DEBUG_TAGS) m.metadata = { tags: a.t };
      m.material = this.material(mat);
      if (mat === 'decal' || mat === 'halo') m.hasVertexAlpha = true;
      this.track(cell, m, mat);
      this.stats.vertices += a.p.length / 3; this.stats.triangles += a.i.length / 3;
    }
    for (const [key, v] of this.inst) {
      const [cell] = key.split('|') as [Cell];
      const [m, mat] = this.template(v.kind);
      m.name = `wh_${cell}_${v.kind}`;
      m.material = this.material(mat);
      m.thinInstanceSetBuffer('matrix', new Float32Array(v.m), 16, true);
      m.thinInstanceSetBuffer('color', new Float32Array(v.c), 4, true);
      m.thinInstanceRefreshBoundingInfo(false);
      this.track(cell, m, mat);
      this.stats.instances += v.c.length / 4;
    }
    this.acc.clear(); this.inst.clear();
    for (const mt of this.mats.values()) mt.freeze();
    // animated beams for the red beacons (2 crossed additive quads each, rotated every frame while visible)
    const [u0, v0, u1, v1] = decalRect(DECAL.GLOW);
    this.beacons = this.beacons.map((b, i) => {
      // one beam (two crossed quads) from the lamp outwards along +x; it sweeps ±65° around the wall normal,
      // so it never reaches through the wall into the next room
      const beam = BB.MeshBuilder.CreatePlane('beam' + i, { width: 2.2, height: 0.45, frontUVs: new BB.Vector4(u0, v0, (u0 + u1) / 2, v1), backUVs: new BB.Vector4(u0, v0, (u0 + u1) / 2, v1), sideOrientation: BB.Mesh.DOUBLESIDE }, sc);
      beam.position.x = 1.1; beam.bakeCurrentTransformIntoVertices();
      const b2 = beam.clone('beam2_' + i); b2.rotation.x = Math.PI / 2; b2.bakeCurrentTransformIntoVertices();
      const m = BB.Mesh.MergeMeshes([beam, b2], true, true);
      m.material = this.beamMat(); m.position.set(b.node[0], b.node[1] + 0.06, b.node[2]); m.isPickable = false;
      const n = b.n ?? [1, 0, 0], base = Math.atan2(-n[2], n[0]); // rotation.y that points local +x along the wall normal
      m.rotation.y = base;
      this.meshes.chamber.push(m);
      return { node: m, speed: b.speed, base, t: i * 1.7 };
    });
    this.stats.meshes = CELLS.reduce((s, c) => s + this.meshes[c].length, 0);
  }
  private beamMat() {
    const BB = BABYLON;
    let m = this.mats.get('beam' as Mat);
    if (m) return m;
    m = new BB.StandardMaterial('wh_beam', this.scene);
    m.disableLighting = true; m.diffuseColor = BB.Color3.Black(); m.specularColor = BB.Color3.Black(); m.emissiveColor = new BB.Color3(1, 0.12, 0.07).scale(0.55);
    m.diffuseTexture = envTexture(this.scene, 'decals', this.q); m.diffuseTexture.hasAlpha = true; m.useAlphaFromDiffuseTexture = true;
    m.alphaMode = BB.Engine.ALPHA_ADD; m.disableDepthWrite = true; m.backFaceCulling = false; m.fogEnabled = false;
    this.mats.set('beam' as Mat, m);
    return m;
  }
  /** Racks + crates in the cartoon kit, lit by the same baked room/lamp light as the rest of the building. */
  private toonProps() {
    const P = this.map.whProps; if (!P) return;
    const byCell = new Map<Cell, ReturnType<typeof makeKit>>();
    const kitFor = (cell: Cell) => {
      let k = byCell.get(cell);
      if (!k) byCell.set(cell, (k = makeKit((n, at) => { const L = this.light(at as V3, n as V3, cell); return [L[0] * 1.14, L[1] * 1.14, L[2] * 1.14]; }, 7654321)));
      return k;
    };
    for (const r of P.racks) kitFor(this.cells.cellOf({ x: (r[0] + r[2]) / 2, z: (r[1] + r[3]) / 2 })).rack(r, WH_RACK);
    for (const [ci, c] of P.crates.entries()) { const cell = this.cells.cellOf({ x: c.x, z: c.z }); kitFor(cell).crate(c, ci, cell === 'out' ? WH_CRATES_OUT : WH_CRATES); }
    // v1.185.0: the wall units of the two roof routes (outside the walls = cell 'out'): painted body + 2 brackets to the wall
    const UC: Record<string, [number, number, number]> = { ac: [0.86, 0.9, 0.92], vent: [0.42, 0.72, 0.78], box: [0.95, 0.68, 0.3], cab: [0.6, 0.64, 0.7] };
    for (const u of P.units ?? []) {
      const k = kitFor('out'), col = UC[u.kind], dk: [number, number, number] = [0.28, 0.3, 0.33];
      k.bbox('flat', u.x0, u.y0, u.z0, u.x1, u.y1, u.z1, col, 0.05, false);
      const fx = u.dir < 0 ? u.x0 - 0.012 : u.x1 + 0.012, gx = u.dir < 0 ? u.x0 - 0.02 : u.x1; // grille / door on the outer face
      if (u.kind === 'ac') k.band('flat', (u.x0 + u.x1) / 2, (u.z0 + u.z1) / 2, u.y1, 0.26, u.y1 + 0.03, 0.26, 10, [0.3, 0.32, 0.36]);
      k.bbox('flat', Math.min(fx, gx), u.y0 + 0.12, u.z0 + 0.14, Math.max(fx, gx) + 0.02, u.y1 - 0.12, u.z1 - 0.14, u.kind === 'box' ? [1, 0.82, 0.4] : dk, 0.01, false);
      for (const z of [u.z0 + 0.16, u.z1 - 0.24]) { // L-brackets: arm under the unit + strut back to the wall
        const w0 = u.wall, w1 = u.dir < 0 ? u.x0 + 0.08 : u.x1 - 0.08;
        k.bbox('flat', Math.min(w0, w1), u.y0 - 0.07, z, Math.max(w0, w1), u.y0 - 0.005, z + 0.08, dk, 0.012);
        k.beam('flat', [u.wall, u.y0 - 0.62, z + 0.04], [(u.wall + w1) / 2, u.y0 - 0.07, z + 0.04], 0.06, 0.06, dk, [0, 0, 1]);
      }
    }
    for (const [cell, k] of byCell) for (const m of toonMeshes(this.scene, k.bufs, this.q, undefined, `wh_${cell}_toon_`)) {
      m.isPickable = false; this.meshes[cell].push(m); this.stats.triangles += m.getTotalIndices() / 3;
    }
  }

  private track(cell: Cell, m: any, mat: Mat) {
    m.isPickable = false; m.doNotSyncBoundingInfo = true; m.freezeWorldMatrix();
    if (mat === 'decal') m.renderingGroupId = 0;
    m.alphaIndex = mat === 'halo' ? 2 : mat === 'decal' ? 1 : 0;
    this.meshes[cell].push(m);
  }

  /** Called every frame with the camera position: switches rooms on/off (only when the room changes) + beacons. */
  update(cam: { x: number; y: number; z: number }, dt: number): Cell {
    const c = this.cells.cellOf(cam), north = c === 'out' && this.cells.northOf(cam), key = north ? 'outN' : c;
    if (key !== this.camCell) {
      this.camCell = key;
      const vis = this.cells.staticVisible(c, north);
      for (const k of CELLS) for (const m of this.meshes[k]) m.setEnabled(vis[k]);
    }
    if (c === 'chamber' || c === 'tunnel' || c === 'ramp') for (const b of this.beacons) { b.t = (b.t ?? 0) + dt * b.speed; b.node.rotation.y = (b.base ?? 0) + Math.sin(b.t) * 1.13; }
    return c;
  }
}
