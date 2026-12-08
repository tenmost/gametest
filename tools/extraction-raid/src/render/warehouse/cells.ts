// Room-based visibility for the main warehouse (pure logic, no Babylon — unit-tested in tests/cells.test.ts).
// The building is split into CELLS. Each frame the camera's cell decides which cells' static chunks and which
// dynamic objects (enemies, loot, loot boxes) are drawn. Rules are conservative: a cell is only skipped when the
// walls make it impossible to see (tests/warehouse.test.ts proves the sealed parts have no sightlines in).
import type { MapData, Rect } from '../../sim/mapData';

export type Cell = 'out' | 'shop' | 'storage' | 'tunnel' | 'chamber' | 'ramp';
export const CELLS: Cell[] = ['out', 'shop', 'storage', 'tunnel', 'chamber', 'ramp'];

interface P { x: number; y?: number; z: number }
const inR = (r: Rect, p: P, m = 0) => p.x >= r.min.x - m && p.x <= r.max.x + m && p.z >= r.min.z - m && p.z <= r.max.z + m;

/** Height (camera y) above which you can look over the 3.2 m window sill between the shop and the storage. */
export const OVER_SILL = 2.8;

export class WarehouseCells {
  private inner: Rect; private Z: MapData['zones'];
  readonly doors: Rect[];
  constructor(map: MapData) {
    const Z = (this.Z = map.zones), w = Z.warehouse;
    this.inner = { min: { x: w.min.x + 0.2, y: 0, z: w.min.z + 0.2 }, max: { x: w.max.x - 0.2, y: w.max.y, z: w.max.z - 0.2 } };
    this.doors = [Z.doorS, Z.doorW, Z.doorE].filter(Boolean);
  }

  /** Cell of a point (wall thickness, doorways and everything outside the building = 'out'). */
  cellOf(p: P): Cell {
    const Z = this.Z;
    if (!inR(this.inner, p)) return 'out';
    if (((p as { y?: number }).y ?? 0) > Z.warehouse.max.y + 0.2) return 'out'; // up on the roof
    if (p.z < Z.shop.max.z + 0.15) return 'shop';
    if (inR(Z.ramp, p, 0.05)) return 'ramp';
    if (inR(Z.tunnel, p)) return 'tunnel';
    if (inR(Z.chamber, p)) return 'chamber';
    return 'storage';
  }

  /** Static chunks of each cell that can be seen from `cam` (cell 'out' chunk = the building's outside skin). */
  /** True when an outside camera is north of the building, where the hole above the exit ramp shows a bit of the chamber (its lamp + roof steel). */
  northOf(p: P) { return p.z > this.Z.warehouse.max.z - 0.5; }
  staticVisible(cam: Cell, north = false): Record<Cell, boolean> {
    const v = { out: true, shop: false, storage: false, tunnel: false, chamber: false, ramp: false };
    switch (cam) {
      case 'out': v.shop = true; v.storage = true; v.ramp = true; v.chamber = north; break; // shop through the doors (+ storage ceiling through the shop window), the ramp tube through the hole in the north wall
      case 'shop': v.shop = true; v.storage = true; break; // storage ceiling/upper walls through the window
      case 'storage': v.storage = true; v.shop = true; v.tunnel = true; break;
      case 'tunnel': v.tunnel = true; v.storage = true; v.chamber = true; v.shop = true; v.ramp = true; break; // the tunnel's bounding rect also covers open chamber floor, where the exit ramp is in view
      case 'chamber': v.chamber = true; v.tunnel = true; v.ramp = true; break;
      case 'ramp': v.ramp = true; v.chamber = true; v.tunnel = true; break;
    }
    return v;
  }

  /** Can an object at `o` (in cell `oc`) be seen from the camera at `c` (in cell `cc`)? Conservative. */
  dynamicVisible(cc: Cell, c: P, oc: Cell, o: P): boolean {
    if (cc === oc) return true;
    const high = (c.y ?? 0) > OVER_SILL;
    switch (cc) {
      case 'out': return oc === 'shop' ? this.throughDoor(c, o) : oc === 'ramp';
      case 'shop': return oc === 'out' ? this.throughDoor(c, o) : oc === 'storage' ? high : false;
      case 'storage': return oc === 'tunnel' || (oc === 'shop' && high);
      case 'tunnel': return oc === 'storage' || oc === 'chamber' || oc === 'ramp';
      case 'chamber': return oc === 'tunnel' || oc === 'ramp';
      case 'ramp': return oc === 'chamber' || oc === 'out' || oc === 'tunnel';
    }
    return true;
  }

  /** Does the straight line camera → object pass through one of the ground-floor doors (with a margin)? */
  throughDoor(a: P, b: P, margin = 0.9): boolean {
    for (const d of this.doors) {
      const thinX = d.max.x - d.min.x < d.max.z - d.min.z;
      const pa = thinX ? a.x : a.z, pb = thinX ? b.x : b.z, plane = thinX ? (d.min.x + d.max.x) / 2 : (d.min.z + d.max.z) / 2;
      if ((pa - plane) * (pb - plane) > 0) continue; // both on the same side
      const t = Math.abs(pb - pa) < 1e-6 ? 0 : (plane - pa) / (pb - pa);
      const q = thinX ? a.z + (b.z - a.z) * t : a.x + (b.x - a.x) * t;
      const lo = thinX ? d.min.z : d.min.x, hi = thinX ? d.max.z : d.max.x;
      if (q < lo - margin || q > hi + margin) continue;
      const y = (a.y ?? 1.6) + ((b.y ?? 1) - (a.y ?? 1.6)) * t;
      if (y < d.max.y + 1.2) return true; // generous: characters are ~2 m tall
    }
    return false;
  }
}
