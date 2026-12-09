import { ENEMY_SPAWN } from '../src/sim/ai/enemyConfig';
// Outdoor district (Dec 2026): only the main warehouse + the edge of the map; road from the tunnel round the
// warehouse to the city street; car park in front of the main entrance with vehicles, props and street lights.
// Checks: nothing else is left outside, enemies/loot only inside the warehouse, every prop has collision and
// doesn't cut into other things, paths stay open, the geometry is small.
import { buildRaidMap, type Box, openLocks } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { vehicleBoxes, VEH, WALK_H } from '../src/sim/district';
import { buildDistrictGeo, DMATS } from '../src/render/district/layout';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = openLocks(buildRaidMap()), D = map.district, Z = map.zones, w = Z.warehouse;
const inWH = (p: { x: number; z: number }, m = 0) => p.x > w.min.x - 0.2 - m && p.x < w.max.x + 0.2 + m && p.z > w.min.z - 0.2 - m && p.z < w.max.z + 0.2 + m;
const hit = (a: Box, b: Box, m = 0) => a.min.x < b.max.x + m && a.max.x > b.min.x - m && a.min.z < b.max.z + m && a.max.z > b.min.z - m && a.min.y < b.max.y && a.max.y > b.min.y;
const doorX = (Z.doorS.min.x + Z.doorS.max.x) / 2;
// UFO crash site (petrol station + FBI camp): its own loot, evidence cases and scavengers are allowed there.
const C = map.crash, inCrash0 = (p: { x: number; z: number }) => p.x > C.area.min.x - 2 && p.x < C.area.max.x + 2 && p.z > C.area.min.z - 2 && p.z < C.area.max.z + 2;
// Repair garage (area 4, across the road): its own yard, loot, tool chests and scavengers too.
const G = map.garage, inGar = (p: { x: number; z: number }) => p.x > G.area.min.x - 1 && p.x < G.area.max.x + 1 && p.z > G.area.min.z - 1 && p.z < G.area.max.z + 1;
// Military outpost (north-west corner): its own loot, boxes, guards and sentries.
const MI = map.military, inMil = (p: { x: number; z: number }) => p.x > MI.area.min.x - 3 && p.x < MI.area.max.x + 3 && p.z > MI.area.min.z - 6 && p.z < MI.area.max.z + 4;
// Warehouse 1 + 2 (cartoon depots): breakable crates/barrels + ammo inside their fences (v1.122.0).
const inDep = (p: { x: number; z: number }) => [map.depot, map.depot2].some((d) => p.x > d.yard[0] && p.x < d.yard[2] && p.z > d.yard[1] && p.z < d.yard[3]);
const KS = map.construction, inCon = (p: { x: number; z: number }) => p.x > KS.area.min.x - 1 && p.x < KS.area.max.x + 8 && p.z > KS.area.min.z - 1 && p.z < KS.area.max.z + 1;
const HE = map.heli!, inHeli = (p: { x: number; z: number }) => p.x > HE.area.min.x - 1 && p.x < HE.area.max.x + 1 && p.z > HE.area.min.z - 1 && p.z < HE.area.max.z + 1; // crashed helicopter (v1.148.0)
const inHut = (p: { x: number; z: number }) => map.vegetation.huts.some((h) => p.x > h.x0 - 0.5 && p.x < h.x1 + 0.5 && p.z > h.z0 - 0.5 && p.z < h.z1 + 0.5); // spawn-wall huts (v1.154.0)
const inCrash = (p: { x: number; z: number }) => inCrash0(p) || inGar(p) || inMil(p) || inDep(p) || inCon(p) || inHeli(p) || inHut(p);

// ---- only the warehouse + the edge of the map
ok(map.areas.length === 1 && map.areas[0].name === 'Main market', 'only one building on the map (the main warehouse)');
const banned = map.boxes.filter((b) => ['crate', 'barrier', 'house', 'pallet', 'car', 'counter', 'rack', 'bed'].includes(b.kind) && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }) && !inCrash({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }));
ok(banned.length === 0, `no leftover boxes / barriers / furniture outside the warehouse (${banned.length})`);
const extNear = (b: Box) => map.extracts.some((e) => b.max.x > e.min.x - 16 && b.min.x < e.max.x + 16 && b.max.z > e.min.z - 16 && b.min.z < e.max.z + 16);
const stray = map.boxes.filter((b) => b.kind === 'shipping' && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }) && !extNear(b));
ok(stray.length === 0, `shipping containers outside only as extraction cover (${stray.length} stray)`);
const berms = map.boxes.filter((b) => b.kind === 'berm' && !inWH({ x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }));
ok(berms.every((b) => Math.abs((b.min.z + b.max.z) / 2) > 70), `outside berms are only the spawn shields/dividers at the map ends (${berms.length})`);
const onTable = (p: { x: number; z: number }) => map.park.loot.some((l) => Math.hypot(l.pos.x - p.x, l.pos.z - p.z) < 0.01);
ok(map.lootPoints.every((l) => inWH(l.pos) || inCrash(l.pos) || onTable(l.pos)) , `all loose loot inside the warehouse, a site or on the park's picnic table (${map.lootPoints.length} spots)`);
// v1.154.0: loot crates/barrels are dotted round the open map too — never on a road, pavement or the car park
{ const onHard = (p: { x: number; z: number }) => [...D.road.rects, ...D.walks, D.lot].some((q) => p.x > q[0] - 0.4 && p.x < q[2] + 0.4 && p.z > q[1] - 0.4 && p.z < q[3] + 0.4);
  const out = map.containers.filter((c) => !inWH(c.pos) && !inCrash(c.pos)); ok(out.every((c) => !onHard(c.pos)), `${out.length} loot boxes outside the warehouse + crash site, none on a road, pavement or the car park`); }

// ---- enemies: only those inside the warehouse
for (const seed of [1, 2, 3]) {
  const W = new World(map, seed), es = W.ai.enemies;
  const c = (k: string) => es.filter((e) => e.kind === k).length;
  const crash = es.filter((e) => e.area === 'crash'), gar = es.filter((e) => e.area === 'garage');
  const gk = (k: string) => gar.filter((e) => e.kind === k).length;
  ok(gar.length === 5 && gk('scavenger') === 2 && gk('bandit') === 2 && gk('miniboss') === 1 && gar.every((e) => inGar(e.pos)) && gar.find((e) => e.kind === 'miniboss')!.name === 'The Mechanic',
    `seed ${seed}: repair garage = The Mechanic (mini-boss) + 2 guards + 2 scavengers (${gar.map((e) => e.kind).join(', ')})`);
  ok(es.filter((e) => e.area === 'construction').every((e) => e.kind === 'scavenger' && inCon(e.pos)) && es.filter((e) => e.area === 'construction').length === 3, `seed ${seed}: 3 scavengers at the construction site`);
  ok(es.filter((e) => e.area !== 'crash' && e.area !== 'garage' && e.area !== 'military' && e.area !== 'construction' && e.area !== 'road').every((e) => inWH(e.pos)) && crash.length === ENEMY_SPAWN.crashScavengers && crash.every((e) => e.kind === 'scavenger' && inCrash0(e.pos)) && c('miniboss') === 2 && c('elite') === 4 && c('boss') === 1 && es.filter((e) => e.kind === 'bandit').every((e) => e.area === 'storage' || e.area === 'garage' || (e.area === 'military' && inMil(e.pos)) || e.area === 'road'),
    `seed ${seed}: ${es.length} enemies, inside the warehouse + crash-site scavengers + road patrols (${c('bandit')} storage bandits, ${c('elite')} elites, ${c('boss')} boss)`);
}

// ---- collision: every vehicle / prop / post is solid, nothing cuts into walls or each other
const crashSet = new Set([...C.boxes, ...G.boxes, ...MI.boxes, ...KS.boxes, ...map.depot.boxes, ...map.depot2.boxes, ...map.whProps.boxes, ...map.vegetation.boxes, ...map.park.boxes, ...map.rec.boxes, ...map.clutter.boxes, ...(map.occupied?.boxes ?? []), ...HE.boxes]);
const props = map.boxes.filter((b) => b.kind === 'prop' && !crashSet.has(b) && !(b.min.z > 99 && b.min.x > 38 && b.max.x < 51)); // minus the Mountain climb's crate + sign (v1.175.0)
ok(props.length === D.boxes.length && props.length > 30, `${props.length} collision boxes for vehicles, trolleys, bins, barriers, posts`);
const solid = map.boxes.filter((b) => b.kind !== 'prop' && b.kind !== 'floor' && !(b.kind === 'hidden' && b.max.y > 25) && !crashSet.has(b));
const cut = props.filter((p) => solid.some((s) => hit(p, s)));
ok(cut.length === 0, `no prop cuts into a wall / extraction / spawn shield (${cut.length})`);
const garCut = G.boxes.filter((b) => solid.some((s) => hit(b, s)) || props.some((s) => hit(b, s)) || C.boxes.some((s) => hit(b, s)));
ok(garCut.length === 0, `the repair garage (${G.boxes.length} boxes) touches nothing else on the map (${garCut.length})`);
ok(G.boxes.every((b) => b.max.x < map.size.w / 2 - 1 && b.min.z > -map.size.d / 2 + 5) && !G.boxes.some((b) => map.extracts.some((e) => e.type === 'bunker' && b.max.x > e.min.x - 6 && b.min.x < e.max.x + 6 && b.max.z > e.min.z - 6 && b.min.z < e.max.z + 6)), 'the garage stays inside the map and away from the extraction');
ok(!G.boxes.some((b) => [...D.road.rects, ...D.walks].some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3])), 'the garage does not touch the road or the pavements');
const crashCut = C.boxes.filter((b) => solid.some((s) => hit(b, s)) || props.some((s) => hit(b, s)));
ok(crashCut.length === 0, `the UFO crash site (${C.boxes.length} boxes) touches nothing else on the map (${crashCut.length})`);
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
// v1.153.0: the door apron stays clear (6 m out), and a lorry stands across the line further out as cover from the road
const lane: Box = { min: { x: doorX - 3, y: 0, z: w.min.z - 6 } as any, max: { x: doorX + 3, y: 3, z: w.min.z } as any, kind: 'prop' };
ok(!props.some((p) => hit(p, lane)), 'nothing stands right in front of the main door (6 × 6 m apron)');
const cover = D.vehicles.find((v) => v.kind === 'lorry');
ok(!!cover && Math.abs(cover.x - doorX) < 3 && w.min.z - cover.z > 7 && w.min.z - cover.z < 14, 'a lorry covers the main door from the road');

// ---- on-foot connectivity (AI nav grid): spawns ↔ main door ↔ both road ends
const W = new World(map, 5), nav = W.ai.nav;
const door = { x: doorX, y: 0, z: w.min.z - 3 };
const spots: [string, { x: number; y: number; z: number }][] = [
  ...map.spawns.map((s) => [s.name, nav.nearestWalkable(s.pos.x, s.pos.z, 6)!] as [string, any]),
  ['west road', nav.nearestWalkable(-map.size.w / 2 + 20, 2.3, 6)!] /* the exit B zone + AI margin covers the road end */, ['east road', nav.nearestWalkable(map.size.w / 2 - 20, 2.3, 6)!] /* exit E + AI margin covers the east road end (v1.174.0) */,
  ['car park', nav.nearestWalkable(doorX - 20, (D.lot[1] + D.lot[3]) / 2, 6)!],
];
const bad = spots.filter(([, p]) => !p || !nav.connected(door, p)).map(([n]) => n);
ok(bad.length === 0, `main door reachable on foot from every spawn, both road ends and the car park${bad.length ? ' — not: ' + bad.join(', ') : ''}`);

// ---- geometry
for (const q of [0, 1, 2] as const) {
  const g = buildDistrictGeo(D, map.size, [w.min.x - 0.2, w.min.z - 0.2, w.max.x + 0.2, w.max.z + 0.2], q);
  const used = DMATS.filter((m) => g.bufs.get(m)!.i.length).length;
  ok(used <= 9 && g.stats.triangles < 45000, `Q${q}: ${used} materials (= draw calls; glow = cartoon street lamps, vatlas = vehicles), ${g.stats.triangles} triangles, ${g.stats.vertices} vertices`);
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

// ---- UFO crash site: openings, cordon, fire, loot
{
  const W2 = new World(map, 4), nav = W2.ai.nav;
  const pad = nav.nearestWalkable(60, 25.5, 3)!, road = nav.nearestWalkable(62, 5, 3)!, west = nav.nearestWalkable(40, 26, 3)!;
  ok(!!pad && nav.connected(road, pad) && nav.connected(west, pad), 'crash site: the forecourt is reachable through the south and west openings');
  // walking straight at the tape (not at an opening) never gets through
  const p = W2.addPlayer(1, 0, null); W2.ai.enemies = [];
  p.pos = { x: 56, y: 0, z: 5 }; p.yaw = 0;
  for (let i = 0; i < 300; i++) W2.step(1 / 60, new Map([[1, { seq: i, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
  ok(p.pos.z < 10.3, `crash site: the DO NOT CROSS tape blocks the way (stopped at z ${p.pos.z.toFixed(2)})`);
  p.pos = { x: 62.5, y: 0, z: 5 };
  for (let i = 0; i < 300; i++) W2.step(1 / 60, new Map([[1, { seq: 400 + i, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
  ok(p.pos.z > 11, `crash site: the south opening lets you walk in (z ${p.pos.z.toFixed(2)})`);
  const f = C.fires[0]; p.pos = { x: f.x, y: 0.12, z: f.z }; const hp0 = p.hp;
  for (let i = 0; i < 120; i++) W2.step(1 / 60, new Map());
  ok(p.hp < hp0 && p.hp >= hp0 - 40, `crash site: standing in a fire hurts (${hp0} → ${p.hp} HP in 2 s)`);
  // the petrol station shop: walk in through its door, loot inside
  p.pos = { x: 55, y: 0.12, z: 27 }; p.hp = 100;
  for (let i = 0; i < 400; i++) W2.step(1 / 60, new Map([[1, { seq: 800 + i, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
  const sh = C.shop, inShop = (q: { x: number; z: number }) => q.x > sh.x0 && q.x < sh.x1 && q.z > sh.z0 && q.z < sh.z1;
  ok(inShop(p.pos), `crash site: you can walk into the petrol station through its door (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
  const a = nav.nearestWalkable(56.5, 36.3, 1.5), dd = nav.nearestWalkable(55, 29, 2);
  ok(!!a && !!dd && nav.connected(dd, a), 'crash site: enemies can walk in and out of the shop too');
  ok(map.lootPoints.filter((l) => inShop(l.pos)).length >= 4 && map.containers.some((c) => inShop(c.pos)), 'crash site: loot + a storage box inside the shop');
  // the FBI tent: open on the south side, walk in up to the table
  const T = C.tent; p.pos = { x: 60.4, y: 0.12, z: 12.2 }; p.hp = 100;
  for (let i = 0; i < 300; i++) W2.step(1 / 60, new Map([[1, { seq: 1300 + i, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
  const inTent = (q: { x: number; z: number }) => Math.abs(q.x - T.x) < T.w / 2 && Math.abs(q.z - T.z) < T.l / 2;
  ok(inTent(p.pos), `crash site: you can walk into the FBI tent (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
  const tin = nav.nearestWalkable(T.x, T.z - 0.6, 1), tout = nav.nearestWalkable(T.x, T.z - 3.2, 1);
  ok(!!tin && !!tout && nav.connected(tout, tin), 'crash site: enemies can walk into the tent');
  ok(map.lootPoints.some((l) => inTent(l.pos) && l.pos.y > 0.5), 'crash site: loot on the tent table');
  const inC = map.lootPoints.filter((l) => inCrash(l.pos)).length + map.containers.filter((c) => inCrash(c.pos)).length;
  ok(inC >= 5, `crash site: loot spots + evidence cases (${inC})`);
}

// ---- Repair garage (area 4): entrances, hall doors, office, fence, loot
{
  const W3 = new World(map, 5), nav = W3.ai.nav;
  const P = (x: number, z: number) => nav.nearestWalkable(x, z, 1.5)!;
  const road = P(60, 0), front = P(62, -10), hall = P(64, -25), office = P(76, -20), back = P(65, -44), west = P(51, -29), east = P(76, -40), lift = P(59.2, -24.2);
  ok([road, front, hall, office, back, west, east, lift].every(Boolean) && [front, hall, office, back, west, east, lift].every((q) => nav.connected(road, q)), 'garage: yard, hall (under the lift too), office, back yard and side yards are all reachable');
  const p = W3.addPlayer(1, 0, null); W3.ai.enemies = [];
  let seq = 2000;
  const walk = (x: number, z: number, mx: number, mz: number, n = 300) => { p.pos = { x, y: 0, z }; p.vel = { x: 0, y: 0, z: 0 } as any; p.yaw = 0; for (let i = 0; i < n; i++) W3.step(1 / 60, new Map([[1, { seq: seq++, moveX: mx, moveZ: mz, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); return p.pos; };
  const H = G.hall, inHall = (q: { x: number; z: number }) => q.x > H.x0 && q.x < H.x1 && q.z > H.z0 && q.z < H.z1;
  let q = walk(52.8, -1, 0, -1, 240); ok(q.z < -8, `garage: walk in from the road through the west driveway (z ${q.z.toFixed(1)})`);
  q = walk(66.5, -1, 0, -1, 240); ok(q.z > -6.4, `garage: v1.219.0 the old bay gate is fenced off (stopped at z ${q.z.toFixed(1)})`);
  q = walk(60.5, -9, 0, 1, 200); ok(q.z < -6.2, `garage: the chain-link fence blocks the way (stopped at z ${q.z.toFixed(1)})`);
  q = walk(68.8, -13.5, 0, -1, 140); ok(inHall(q), `garage: walk into the hall through bay 2 (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
  q = walk(59.2, -19, 0, -1, 160); ok(q.z < -27, `garage: walk under the pickup on the lift (z ${q.z.toFixed(1)})`);
  q = walk(64.5, -40, 0, 1, 160); ok(inHall(q), `garage: in through the back door (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
  const s1 = walk(51, -26.3, 1, 0, 160), s2 = walk(51, -26.3, -1, 0, 160);
  ok(inHall(s1) || inHall(s2), `garage: in through the side door (${s1.x.toFixed(1)} / ${s2.x.toFixed(1)})`);
  const inG = map.lootPoints.filter((l) => inGar(l.pos)).length, cg = map.containers.filter((c) => inGar(c.pos)).length;
  ok(inG >= 5 && cg >= 2 && map.lootPoints.some((l) => inHall(l.pos) && l.pos.y > 0.5), `garage: loot spots (${inG}) + tool chests (${cg}), some on the workbench`);
  // cover: plenty of solid things in the yard + hall to fight around
  ok(G.boxes.filter((b) => b.max.y >= 0.85).length > 40, `garage: plenty of cover (${G.boxes.length} solid pieces)`);
}

// ---- The Mechanic (garage mini-boss) fights inside the garage and stays there
{
  const W4 = new World(map, 6), p = W4.addPlayer(1, 0, null);
  const boss = W4.ai.enemies.find((e) => e.area === 'garage' && e.kind === 'miniboss')!;
  W4.ai.enemies = W4.ai.enemies.filter((e) => e === boss);
  // stand 4 m in front of him (where he looks), on a free spot
  const spots = [0, 0.5, -0.5, 1, -1].map((d) => ({ x: boss.pos.x + Math.sin(boss.yaw + d) * 4, y: 0, z: boss.pos.z + Math.cos(boss.yaw + d) * 4 }));
  p.pos = spots.find((s) => W4.ai.nav.walkableAt(s.x, s.z)) ?? spots[0]; p.prevPos = { ...p.pos };
  let seq = 9000, out = 0;
  for (let i = 0; i < 60 * 12; i++) { W4.step(1 / 60, new Map([[1, { seq: seq++, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); if (!inGar(boss.pos)) out++; if (p.hp <= 0) break; }
  ok(p.hp < 100 && out === 0, `garage: The Mechanic attacks a player in the hall and stays in the garage (player hp ${p.hp.toFixed(0)})`);
}
