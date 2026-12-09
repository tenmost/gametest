import type { Box } from './mapData';
import type { V3 } from './math';

const EPS = 1e-4;

function overlaps(p: V3, r: number, h: number, b: Box) {
  return b.kind !== 'foliage' && p.x + r > b.min.x && p.x - r < b.max.x &&
    p.y + h > b.min.y && p.y < b.max.y &&
    p.z + r > b.min.z && p.z - r < b.max.z;
}

/** Move a vertical box collider (feet at p.y) one axis at a time. Returns true if blocked. */
function axisMove(p: V3, r: number, h: number, axis: 'x' | 'y' | 'z', d: number, boxes: Box[]): boolean {
  if (d === 0) return false;
  p[axis] += d;
  let hit = false;
  for (const b of boxes) {
    if (!overlaps(p, r, h, b)) continue;
    hit = true;
    if (axis === 'y') p.y = d > 0 ? b.min.y - h - EPS : b.max.y + EPS;
    else if (axis === 'x') p.x = d > 0 ? b.min.x - r - EPS : b.max.x + r + EPS;
    else p.z = d > 0 ? b.min.z - r - EPS : b.max.z + r + EPS;
  }
  return hit;
}

export interface MoveResult { grounded: boolean; hitCeiling: boolean; hitX: boolean; hitZ: boolean }

export function moveBody(p: V3, r: number, h: number, delta: V3, boxes: Box[]): MoveResult {
  const yHit = axisMove(p, r, h, 'y', delta.y, boxes);
  const hitX = axisMove(p, r, h, 'x', delta.x, boxes);
  const hitZ = axisMove(p, r, h, 'z', delta.z, boxes);
  return { grounded: yHit && delta.y < 0, hitCeiling: yHit && delta.y > 0, hitX, hitZ };
}

export function isFree(p: V3, r: number, h: number, boxes: Box[]) {
  for (const b of boxes) if (overlaps(p, r, h, b)) return false;
  return true;
}

/** Uniform grid over the XZ plane so collision checks only look at nearby boxes. */
export class BoxGrid {
  private cells = new Map<number, Box[]>();
  private stamp = new Map<Box, number>();
  private q = 0;
  constructor(boxes: Box[], private cell = 8) {
    for (const b of boxes) {
      for (let cx = this.c(b.min.x); cx <= this.c(b.max.x); cx++) for (let cz = this.c(b.min.z); cz <= this.c(b.max.z); cz++) {
        const k = this.key(cx, cz);
        (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b);
      }
    }
  }
  /** Put a box in (a piece someone built). */
  add(b: Box) {
    for (let cx = this.c(b.min.x); cx <= this.c(b.max.x); cx++) for (let cz = this.c(b.min.z); cz <= this.c(b.max.z); cz++) {
      const k = this.key(cx, cz);
      (this.cells.get(k) ?? this.cells.set(k, []).get(k)!).push(b);
    }
  }
  /** Take a box out (a crate/barrel that broke). */
  remove(b: Box) {
    for (let cx = this.c(b.min.x); cx <= this.c(b.max.x); cx++) for (let cz = this.c(b.min.z); cz <= this.c(b.max.z); cz++) {
      const list = this.cells.get(this.key(cx, cz)); if (!list) continue;
      const i = list.indexOf(b); if (i >= 0) list.splice(i, 1);
    }
  }
  private c(v: number) { return Math.floor(v / this.cell); }
  private key(cx: number, cz: number) { return (cx + 512) * 1024 + (cz + 512); }
  /** Boxes overlapping the XZ rectangle (deduplicated). */
  near(x0: number, z0: number, x1: number, z1: number): Box[] {
    const out: Box[] = [];
    const q = ++this.q;
    for (let cx = this.c(Math.min(x0, x1)); cx <= this.c(Math.max(x0, x1)); cx++) for (let cz = this.c(Math.min(z0, z1)); cz <= this.c(Math.max(z0, z1)); cz++) {
      const list = this.cells.get(this.key(cx, cz));
      if (!list) continue;
      for (const b of list) if (this.stamp.get(b) !== q) { this.stamp.set(b, q); out.push(b); }
    }
    return out;
  }
}
