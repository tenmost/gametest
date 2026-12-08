// Named places of the raid map (v1.196.0; moved from meta/tasks.areaAt): used by tasks (visits, roofs) and for
// placing courier items. Pure; works on any map (dungeon maps simply have none of these).
import type { MapData } from './mapData';

type R = { min: { x: number; z: number }; max: { x: number; z: number } } | undefined;
const inR = (r: R, x: number, z: number) => !!r && x >= r.min.x && x <= r.max.x && z >= r.min.z && z <= r.max.z;
const r4 = (a: [number, number, number, number] | undefined, pad = 0): R => (a ? { min: { x: a[0] - pad, z: a[1] - pad }, max: { x: a[2] + pad, z: a[3] + pad } } : undefined);
/** Hand-measured rects for places without one of their own (see CLAUDE.md: Central Park, Recreation Area). */
const PARK: R = { min: { x: -24, z: 19.3 }, max: { x: 33.5, z: 41.5 } };
const REC: R = { min: { x: -22, z: -77 }, max: { x: 66, z: -56.5 } };

/** Which area (if any) a position is in. */
export function areaAt(map: MapData, x: number, z: number): string | null {
  if (inR(map.zones?.warehouse, x, z)) return 'megamart';
  if (inR(map.crash?.area, x, z)) return 'petrol';
  if (inR(map.garage?.area, x, z)) return 'garage';
  if (inR(map.military?.area, x, z)) return 'military';
  if (map.construction && inR(map.construction.area, x, z) && !inR(map.construction.areaCut, x, z)) return 'construction';
  if (inR(r4(map.depot?.yard as any), x, z)) return 'depot1';
  if (inR(r4(map.depot2?.yard as any), x, z)) return 'depot2';
  if (inR(map.heli?.area, x, z)) return 'heli';
  if (map.park && inR(PARK, x, z)) return 'park';
  if (map.rec && inR(REC, x, z)) return 'rec';
  return null;
}

/** Special spots the Explorer tasks ask for: the Mega Mart storage (only reachable through the window) and roofs. */
export function spotsAt(map: MapData, p: { x: number; y: number; z: number }): string[] {
  const out: string[] = [];
  if (inR(map.zones?.restricted, p.x, p.z) && p.y < 1) out.push('storage');
  if (inR(map.zones?.warehouse, p.x, p.z) && p.y > 6.8) out.push('roof:megamart');
  const sh = map.crash?.shop;
  if (sh && p.x >= sh.x0 && p.x <= sh.x1 && p.z >= sh.z0 && p.z <= sh.z1 && p.y > 4.2) out.push('roof:petrol');
  if (inR(map.garage?.area, p.x, p.z) && p.y > 3.3) out.push('roof:garage');
  return out;
}
