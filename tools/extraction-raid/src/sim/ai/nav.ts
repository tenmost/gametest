// Navigation grid (1 m cells) + A* for AI. Built once per map and cached.
// Cells inside extraction zones (plus a margin) are forbidden for AI so enemies never enter them.
import type { MapData } from '../mapData';
import { type V3, v3 } from '../math';
import { type BoxGrid, isFree } from '../physics';

const DIRS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

export class NavGrid {
  readonly cell = 1;
  readonly nx: number; readonly nz: number;
  private ox: number; private oz: number;
  /** 1 = walkable for AI. */
  readonly walk: Uint8Array;
  // A* scratch (reused between searches; 'stamp' avoids clearing arrays).
  private g: Float32Array; private from: Int32Array; private seen: Uint32Array; private closed: Uint32Array; private stamp = 0;
  expansions = 0; // stats for tests

  private map!: MapData; private margin = 0;
  constructor(map: MapData, grid: BoxGrid, extractMargin: number) {
    this.map = map; this.margin = extractMargin;
    this.ox = -map.size.w / 2; this.oz = -map.size.d / 2;
    this.nx = Math.ceil(map.size.w / this.cell); this.nz = Math.ceil(map.size.d / this.cell);
    const n = this.nx * this.nz;
    this.walk = new Uint8Array(n);
    this.g = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.closed = new Uint32Array(n);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) this.walk[j * this.nx + i] = this.cellOk(i, j, grid) ? 1 : 0;
  }
  /** One cell: free for a standing AI body. Player-built foundations (low 'build' boxes) count as floor: they step up. */
  private cellOk(i: number, j: number, grid: BoxGrid) {
    const x = this.ox + (i + 0.5) * this.cell, z = this.oz + (j + 0.5) * this.cell, map = this.map, m = this.margin;
    const near = grid.near(x - 1, z - 1, x + 1, z + 1).filter((b) => !(b.kind === 'build' && b.max.y <= 0.46));
    let ok = isFree(v3(x, 0.02, z), 0.42, 1.8, near.map((b) => (b.kind === 'build' && b.min.y < 0.46 ? { ...b, min: { ...b.min, y: Math.max(b.min.y, 0.03) } } : b)));
    if (ok) for (const e of map.extracts) if (x > e.min.x - m && x < e.max.x + m && z > e.min.z - m && z < e.max.z + m) { ok = false; break; }
    if (ok) for (const b of map.aiBlock ?? []) if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z) { ok = false; break; }
    return ok;
  }
  /** v1.214.0: something was built / broken / a door moved in this area: recompute those cells. */
  refresh(x0: number, z0: number, x1: number, z1: number, grid: BoxGrid) {
    const i0 = Math.max(0, Math.floor((x0 - this.ox) / this.cell) - 1), i1 = Math.min(this.nx - 1, Math.floor((x1 - this.ox) / this.cell) + 1);
    const j0 = Math.max(0, Math.floor((z0 - this.oz) / this.cell) - 1), j1 = Math.min(this.nz - 1, Math.floor((z1 - this.oz) / this.cell) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.walk[j * this.nx + i] = this.cellOk(i, j, grid) ? 1 : 0;
    this.comp = null;
  }
  /** A private copy (the grid is shared between raids on the same map until someone builds). */
  clone(): NavGrid {
    const c = Object.create(NavGrid.prototype) as NavGrid;
    Object.assign(c, this);
    (c as any).walk = new Uint8Array(this.walk); c.comp = null;
    (c as any).g = new Float32Array(this.g.length); (c as any).from = new Int32Array(this.from.length); (c as any).seen = new Uint32Array(this.seen.length); (c as any).closed = new Uint32Array(this.closed.length); (c as any).stamp = 0;
    return c;
  }

  idx(x: number, z: number) {
    const i = Math.floor((x - this.ox) / this.cell), j = Math.floor((z - this.oz) / this.cell);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  center(k: number): V3 { return v3(this.ox + ((k % this.nx) + 0.5) * this.cell, 0, this.oz + (Math.floor(k / this.nx) + 0.5) * this.cell); }
  walkableAt(x: number, z: number) { const k = this.idx(x, z); return k >= 0 && this.walk[k] === 1; }

  /** Nearest walkable cell centre within r cells (spiral search), or null. */
  nearestWalkable(x: number, z: number, r = 6): V3 | null {
    const k0 = this.idx(x, z);
    if (k0 >= 0 && this.walk[k0]) return v3(x, 0, z);
    const i0 = Math.floor((x - this.ox) / this.cell), j0 = Math.floor((z - this.oz) / this.cell);
    for (let d = 1; d <= r; d++) for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== d) continue;
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
      const k = j * this.nx + i;
      if (this.walk[k]) return this.center(k);
    }
    return null;
  }

  private comp: Int32Array | null = null;
  /** True if an AI can walk from a to b at all (same connected area of the grid). */
  connected(a: V3, b: V3) {
    if (!this.comp) {
      const c = (this.comp = new Int32Array(this.walk.length).fill(-1)), q: number[] = [];
      let id = 0;
      for (let s = 0; s < c.length; s++) {
        if (!this.walk[s] || c[s] >= 0) continue;
        c[s] = id; q.push(s);
        while (q.length) {
          const k = q.pop()!, i = k % this.nx, j = (k / this.nx) | 0;
          for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = i + di, nj = j + dj;
            if (ni < 0 || nj < 0 || ni >= this.nx || nj >= this.nz) continue;
            const nk = nj * this.nx + ni;
            if (this.walk[nk] && c[nk] < 0) { c[nk] = id; q.push(nk); }
          }
        }
        id++;
      }
    }
    const ka = this.idx(a.x, a.z), kb = this.idx(b.x, b.z);
    return ka >= 0 && kb >= 0 && this.comp[ka] >= 0 && this.comp[ka] === this.comp[kb];
  }

  /** Can an AI walk straight from a to b (sampled every 0.5 m)? */
  lineWalkable(a: V3, b: V3) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 0.5));
    for (let s = 1; s <= n; s++) if (!this.walkableAt(a.x + (dx * s) / n, a.z + (dz * s) / n)) return false;
    return true;
  }

  /** A* path from a to b (8-directional, no corner cutting), smoothed. null if none within the budget. */
  /** raw = every cell centre, no string-pulling (for big bodies that got stuck on a corner). */
  findPath(a: V3, b: V3, maxExpand = 5000, raw = false): V3[] | null {
    const sa = this.nearestWalkable(a.x, a.z, 3), sb = this.nearestWalkable(b.x, b.z, 4);
    if (!sa || !sb) return null;
    const start = this.idx(sa.x, sa.z), goal = this.idx(sb.x, sb.z);
    if (start === goal) return [v3(sb.x, 0, sb.z)];
    const st = ++this.stamp;
    const gx = goal % this.nx, gz = Math.floor(goal / this.nx);
    const h = (k: number) => { const dx = Math.abs((k % this.nx) - gx), dz = Math.abs(Math.floor(k / this.nx) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
    // Binary heap of [f, k].
    const heapF: number[] = [], heapK: number[] = [];
    const push = (f: number, k: number) => {
      let i = heapF.length; heapF.push(f); heapK.push(k);
      while (i > 0) { const p = (i - 1) >> 1; if (heapF[p] <= f) break; heapF[i] = heapF[p]; heapK[i] = heapK[p]; i = p; }
      heapF[i] = f; heapK[i] = k;
    };
    const pop = () => {
      const k = heapK[0], lf = heapF.pop()!, lk = heapK.pop()!;
      if (heapF.length) {
        let i = 0; const n = heapF.length;
        for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; let mf = lf;
          if (l < n && heapF[l] < mf) { m = l; mf = heapF[l]; } if (r < n && heapF[r] < mf) { m = r; mf = heapF[r]; }
          if (m === i) break; heapF[i] = heapF[m]; heapK[i] = heapK[m]; i = m; }
        heapF[i] = lf; heapK[i] = lk;
      }
      return k;
    };
    this.g[start] = 0; this.seen[start] = st; this.from[start] = -1; push(h(start), start);
    let expanded = 0, found = false;
    while (heapF.length) {
      const k = pop();
      if (this.closed[k] === st) continue;
      this.closed[k] = st;
      if (k === goal) { found = true; break; }
      if (++expanded > maxExpand) break;
      const i = k % this.nx, j = Math.floor(k / this.nx);
      for (const [di, dj, c] of DIRS) {
        const ni = i + di, nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= this.nx || nj >= this.nz) continue;
        const nk = nj * this.nx + ni;
        if (!this.walk[nk] || this.closed[nk] === st) continue;
        if (di && dj && (!this.walk[j * this.nx + ni] || !this.walk[nj * this.nx + i])) continue; // no corner cutting
        const ng = this.g[k] + c;
        if (this.seen[nk] !== st || ng < this.g[nk]) { this.seen[nk] = st; this.g[nk] = ng; this.from[nk] = k; push(ng + h(nk), nk); }
      }
    }
    this.expansions += expanded;
    if (!found) return null;
    const cells: V3[] = [];
    for (let k = goal; k !== -1; k = this.from[k]) cells.push(this.center(k));
    cells.reverse();
    if (raw) return cells;
    // String-pulling: skip waypoints while the straight line stays walkable.
    const out: V3[] = [];
    let anchor = v3(a.x, 0, a.z);
    for (let i = 0; i < cells.length; i++) {
      const next = cells[i + 1];
      if (next && this.lineWalkable(anchor, next)) continue;
      out.push(cells[i]); anchor = cells[i];
    }
    if (!out.length || out[out.length - 1] !== cells[cells.length - 1]) out.push(cells[cells.length - 1]);
    return out;
  }
}

const cache = new Map<string, NavGrid>();
export function navFor(map: MapData, grid: BoxGrid, extractMargin: number) {
  const key = `${map.name}:${map.boxes.length}:${extractMargin}`;
  let n = cache.get(key);
  if (!n) { n = new NavGrid(map, grid, extractMargin); cache.set(key, n); }
  return n;
}
