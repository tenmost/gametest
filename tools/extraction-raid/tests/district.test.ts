// Outdoor district (Dec 2026): only the main warehouse + the edge of the map; road from the tunnel round the
// warehouse to the city street; car park in front of the main entrance with vehicles, props and street lights.
// Checks: nothing else is left outside, enemies/loot only inside the warehouse, every prop has collision and
// doesn't cut into other things, paths stay open, the geometry is small.
import { buildRaidMap, type Box } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { vehicleBoxes, VEH, WALK_H } from '../src/sim/district';
import { buildDistrictGeo, DMATS } from '../src/render/district/layout';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), D = map.district, Z = map.zones, w = Z.warehouse;
const inWH = (p: { x: number; z: number }, m = 0) => p.x > w.min.x - 0.2 - m && p.x < w.max.x + 0.2 + m && p.z > w.min.z - 0.2 - m && p.z < w.max.z + 0.2 + m;
const hit = (a: Box, b: Box, m = 0) => a.min.x < b.max.x + m && a.max.x > b.min.x - m && a.min.z < b.max.z + m && a.max.z > b.min.z - m && a.min.y < b.max.y && a.max.y > b.min.y;
const doorX = (Z.doorS.min.x + Z.doorS.max.x) / 2;

// ---- only the warehouse + the edge of the map
ok(map.areas.length === 1 && map.areas[0].name === 'Main market', 'only one building on the map (the main warehouse)');
const banned = map.boxes.filter((b) => ['crate', 'container', 'barrier', 'house', 'pallet', 'car', 'counter', 'rack', 'bed'].includes(b.kind) && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }));
ok(banned.length === 0, `no leftover boxes / barriers / furniture outside the warehouse (${banned.length})`);
const extNear = (b: Box) => map.extracts.some((e) => b.max.x > e.min.x - 16 && b.min.x < e.max.x + 16 && b.max.z > e.min.z - 16 && b.min.z < e.max.z + 16);
const stray = map.boxes.filter((b) => b.kind === 'shipping' && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }) && !extNear(b));
ok(stray.length === 0, `shipping containers outside only as extraction cover (${stray.length} stray)`);
const berms = map.boxes.filter((b) => b.kind === 'berm' && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }));
ok(berms.every((b) => Math.abs((b.min.z + b.max.z) / 2) > 70), `outside berms are only the spawn shields/dividers at the map ends (${berms.length})`);
ok(map.lootPoints.every((l) => inWH(l.pos)) && map.containers.every((c) => inWH(c.pos)), `all loot + loot boxes inside the warehouse (${map.lootPoints.length} spots, ${map.containers.length} boxes)`);

// ---- enemies: only those inside the warehouse
for (const seed of [1, 2, 3]) {
  const W = new World(map, seed), es = W.ai.enemies;
  const c = (k: string) => es.filter((e) => e.kind === k).length;
  ok(es.every((e) => inWH(e.pos)) && c('scavenger') === 0 && c('miniboss') === 0 && c('elite') === 4 && c('boss') === 1 && es.filter((e) => e.kind === 'bandit').every((e) => e.area === 'storage'),
    `seed ${seed}: ${es.length} enemies, all inside the warehouse (${c('bandit')} storage bandits, ${c('elite')} elites, ${c('boss')} boss)`);
}

// ---- collision: every vehicle / prop / post is solid, nothing cuts into walls or each other
const props = map.boxes.filter((b) => b.kind === 'prop');
ok(props.length === D.boxes.length && props.length > 30, `${props.length} collision boxes for vehicles, trolleys, bins, barriers, posts`);
const solid = map.boxes.filter((b) => b.kind !== 'prop' && b.kind !== 'floor' && !(b.kind === 'hidden' && b.max.y > 25));
const cut = props.filter((p) => solid.some((s) => hit(p, s)));
ok(cut.length === 0, `no prop cuts into a wall / extraction / spawn shield (${cut.length})`);
ok(props.every((p) => !inWH({ x: (p.min.x + p.max.x) / 2, z: (p.min.z + p.max.z) / 2 }, 0.3)), 'no prop inside the warehouse');
// vehicles: a player (0.64 m wide) fits between any two of them
let tight = '';
D.vehicles.forEach((a, i) => D.vehicles.forEach((b, j) => {
  if (j <= i) return;
  const A = vehicleBoxes(a), B = vehicleBoxes(b);
  if (A.some((x) => B.some((y) => hit(x, y, 1.6)))) tight += ` ${a.kind}${i}/${b.kind}${j}`;
}));
ok(!tight, `≥ 1.6 m between every two vehicles${tight ? ':' + tight : ''}`);
// vehicles stand on asphalt (road, car park, driveways) or at most touch a kerb
const onAsp = (x: number, z: number) => [...D.road.rects, ...D.road.entries, D.lot].some((r) => x >= r[0] - 0.6 && x <= r[2] + 0.6 && z >= r[1] - 0.6 && z <= r[3] + 0.6);
ok(D.vehicles.every((v) => onAsp(v.x, v.z)), 'every vehicle stands on the road or in the car park');
// the main entrance stays clear and visible: no prop between the door and the road
const lane: Box = { min: { x: doorX - 3, y: 0, z: D.road.crossing[1] } as any, max: { x: doorX + 3, y: 3, z: w.min.z } as any, kind: 'prop' };
ok(!props.some((p) => hit(p, lane)), 'nothing stands between the main door and the road (6 m wide lane)');

// ---- on-foot connectivity (AI nav grid): spawns ↔ main door ↔ both road ends
const W = new World(map, 5), nav = W.ai.nav;
const door = { x: doorX, y: 0, z: w.min.z - 3 };
const spots: [string, { x: number; y: number; z: number }][] = [
  ...map.spawns.map((s) => [s.name, nav.nearestWalkable(s.pos.x, s.pos.z, 6)!] as [string, any]),
  ['west road', nav.nearestWalkable(-map.size.w / 2 + 4, 2.3, 6)!], ['east road', nav.nearestWalkable(map.size.w / 2 - 4, 2.3, 6)!],
  ['car park', nav.nearestWalkable(doorX - 20, (D.lot[1] + D.lot[3]) / 2, 6)!],
];
const bad = spots.filter(([, p]) => !p || !nav.connected(door, p)).map(([n]) => n);
ok(bad.length === 0, `main door reachable on foot from every spawn, both road ends and the car park${bad.length ? ' — not: ' + bad.join(', ') : ''}`);

// ---- geometry
for (const q of [0, 1, 2] as const) {
  const g = buildDistrictGeo(D, map.size, [w.min.x - 0.2, w.min.z - 0.2, w.max.x + 0.2, w.max.z + 0.2], q);
  const used = DMATS.filter((m) => g.bufs.get(m)!.i.length).length;
  ok(used <= 7 && g.stats.triangles < 45000, `Q${q}: ${used} materials (= draw calls), ${g.stats.triangles} triangles, ${g.stats.vertices} vertices`);
  let nan = 0, inside = 0, out = 0;
  for (const [m, b] of g.bufs) for (let k = 0; k < b.p.length; k += 3) {
    const x = b.p[k], y = b.p[k + 1], z = b.p[k + 2];
    if (![x, y, z].every(Number.isFinite)) nan++;
    if (m !== 'ground' && inWH({ x, z }, -0.35)) inside++;
    if (Math.abs(x) > map.size.w / 2 + 2.01 || Math.abs(z) > map.size.d / 2 + 2.01) out++;
  }
  ok(nan === 0 && inside === 0 && out === 0, `Q${q}: vertex data finite (${nan}), nothing inside the warehouse (${inside}), nothing past the map edge + 2 m (${out})`);
}
ok(WALK_H > 0.08 && WALK_H < 0.2, `pavements are raised ${WALK_H * 100} cm (visual kerb, walkable without a step)`);
ok(D.vehicles.filter((v) => v.kind === 'van').length >= 2 && D.vehicles.filter((v) => v.kind === 'car').length >= 2 && D.vehicles.filter((v) => v.kind === 'lorry').length === 1,
  `vehicles: ${D.vehicles.map((v) => v.kind).join(', ')}`);
ok(D.vehicles.filter((v) => Math.abs(Math.sin(2 * v.yaw)) > 0.2).length >= 3, 'several vehicles left at an angle (evacuation)');
void VEH;
