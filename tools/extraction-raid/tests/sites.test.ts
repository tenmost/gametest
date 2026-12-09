// v1.149.0: scrap yard round the repair garage + FBI camp round the UFO crash — solid cover, no overlaps, no
// unreachable pockets, entrances open, red/yellow only on breakables.
import { buildRaidMap, openLocks } from '../src/sim/mapData';
import { World } from '../src/sim/World';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = openLocks(buildRaidMap()), G = map.garage, C = map.crash;
const hit = (a: any, b: any) => a.max.x > b.min.x + 0.01 && a.min.x < b.max.x - 0.01 && a.max.z > b.min.z + 0.01 && a.min.z < b.max.z - 0.01 && a.max.y > b.min.y + 0.01 && a.min.y < b.max.y - 0.01;
for (const [name, own, area] of [['scrap yard', G.scrap.boxes, G.area], ['FBI camp', C.camp.boxes, C.area]] as const) {
  ok(own.every((b) => b.min.x >= area.min.x - 0.5 && b.max.x <= area.max.x + 0.5 && b.min.z >= area.min.z - 0.5 && b.max.z <= area.max.z + 0.5), `${name}: all ${own.length} boxes inside its area`);
  const set = new Set(own), bad = own.flatMap((o) => map.boxes.filter((b) => !set.has(b) && b.kind !== 'floor' && b.kind !== 'hidden' && b.kind !== 'foliage' && hit(o, b)));
  ok(bad.length === 0, `${name}: touches nothing else (${bad.length})`);
}
ok(G.scrap.stacks.some((s) => s.n >= 3) && G.scrap.piles.some((p) => p.h > 2), 'scrap yard: full-height cover (3-high car stacks, a 2.3 m scrap pile)');
ok(C.camp.frags.some((f) => f.h > 2) && C.camp.barriers.length >= 4, 'FBI camp: full-height fragments + water barriers breaking the long strips');
ok(G.barrels.every((b) => !(b.col[0] > 0.5 && b.col[1] < 0.3)), 'no red barrels in the garage (red/yellow = breakable)');
ok(C.vehicles.filter((v) => v.kind === 'suv').length === 2 && C.vehicles.filter((v) => v.fbi).length === 3, 'two new FBI SUVs + the black FBI sedan');
const W = new World(map, 4), nav = W.ai.nav, road = nav.nearestWalkable(60, 0, 1.5)!;
for (const [name, x0, z0, x1, z1] of [['garage yard', 48.5, -49.5, 79, -6.5], ['crash forecourt', 46, 10.8, 79, 42.2]] as const) {
  let n = 0, bad = 0; for (let z = z0; z <= z1; z += 1) for (let x = x0; x <= x1; x += 1) { const k = nav.idx(x + 0.01, z + 0.01); if (k < 0 || !nav.walk[k]) continue; n++; if (!nav.connected(road, nav.center(k))) bad++; }
  ok(bad <= 12, `${name}: ${n} walkable cells, ${bad} not reachable from the road`);
}
