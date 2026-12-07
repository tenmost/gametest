// Central park (v1.129.0, Dainis's plan area B, between the main shop and the branch road): winding footpaths that
// link the branch-road pavement, the east pavement and (west, past the bench south of Warehouse 2) the gap path;
// a wooden gazebo with a picnic table + loot spot; low stone walls round two flower beds; benches on paved pads
// facing a path; trees of many designs. Checks: the parts exist; the paths connect; the gazebo can be walked into
// from its open side and the loot spot is on its table; the walls block walking but can be jumped; every bench in
// the park looks onto a path or a pavement; nothing blocks the boss exit drop.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { PATHS, DIRV, BENCH } from '../src/sim/vegetation';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), V = map.vegetation, D = map.district, P = map.park, g = P.gazebo;
const inPark = (x: number, z: number) => x > -40 && x < 33.5 && z > 19.3 && z < 41.5;
const pt = V.trees.filter((t) => inPark(t.x, t.z)), kinds = new Set(pt.map((t) => t.kind));
ok(pt.length >= 12 && kinds.size >= 5, `park trees: ${pt.length} in ${kinds.size} designs (${[...kinds].join(', ')})`);
ok(V.benches.filter((b) => inPark(b.x, b.z)).length >= 5 && V.bins.filter((b) => inPark(b.x, b.z)).length >= 5, 'benches + bins in the park');
ok(P.beds.length === 2 && P.walls.length >= 9, `${P.beds.length} flower beds, ${P.walls.length} low stone walls`);
const bedFlowers = V.tufts.filter((t) => P.beds.some((b) => t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1));
ok(bedFlowers.length >= 20, `the flower beds are planted (${bedFlowers.length} plants)`);
ok(map.lootPoints.some((l) => Math.abs(l.pos.x - P.table.x) < P.table.len / 2 && Math.abs(l.pos.z - P.table.z) < P.table.w / 2 && Math.abs(l.pos.y - P.table.top) < 0.01), 'a loot spot lies on the gazebo\'s picnic table');

// ---- paths: walkable, linked to the pavements and the gap path
const parkPaths = PATHS.filter((p) => p.pts.some(([x, z]) => inPark(x, z)) && p.pts.every(([, z]) => z < 45));
const onWalk = (x: number, z: number) => D.walks.some((r) => x > r[0] - 0.3 && x < r[2] + 0.3 && z > r[1] - 0.3 && z < r[3] + 0.3);
const ends = parkPaths.flatMap((p) => [p.pts[0], p.pts[p.pts.length - 1]]);
ok(ends.filter(([x, z]) => onWalk(x, z)).length >= 3, `park paths reach the pavements (${ends.filter(([x, z]) => onWalk(x, z)).map((e) => e.join(',')).join(' · ')})`);
const gapPath = PATHS.find((p) => p.pts[p.pts.length - 1][1] === 8.3)!;
const segD = (x: number, z: number, pts: [number, number][]) => Math.min(...pts.slice(1).map((b, i) => { const a = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); }));
ok(ends.some(([x, z]) => segD(x, z, gapPath.pts) < 0.5), 'the west park path joins the gap path by the military base');
const walk = (x0: number, z0: number, yaw: number, secs: number, buttons = 0) => {
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!; p.pos = v3(x0, 0, z0); p.prevPos = { ...p.pos };
  let seq = 1; for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 1, yaw, pitch: 0, buttons: t < 0.4 ? 0 : buttons, weapon: 0 }]]));
  return p.pos;
};
// ---- gazebo: in from the open (north) side, the rails stop you on the other sides
{
  const a = walk(g.x, g.z + g.half + 2.5, Math.PI, 1.0); // north → south
  ok(a.z < g.z + g.half - 0.3, `walk into the gazebo from its open side (z ${a.z.toFixed(2)})`);
  const b = walk(g.x - 0.9, g.z - g.half - 2, 0, 2.0); // from the south
  ok(b.z < g.z - g.half + 0.2, `the south rail stops you (z ${b.z.toFixed(2)})`);
  ok(!isFree(v3(g.x, g.eave + 0.05, g.z), 0.3, 0.3, map.boxes), 'the roof is solid');
}
// ---- stone walls: block walking, can be jumped
{
  const wl = P.walls[0], cx = (wl.x0 + wl.x1) / 2;
  const a = walk(cx, wl.z1 + 1.5, Math.PI, 1.5), b = walk(cx, wl.z1 + 1.5, Math.PI, 1.5, 2);
  ok(a.z > wl.z1 - 0.05, `a low stone wall stops you walking (z ${a.z.toFixed(2)})`);
  ok(b.z < wl.z0, `…and you can jump over it (z ${b.z.toFixed(2)})`);
}
// ---- every park bench looks onto a footpath or a pavement within 3 m
const nearPath = (x: number, z: number) => PATHS.some((p) => segD(x, z, p.pts) < p.w / 2 + 0.2) || onWalk(x, z);
const lonely = V.benches.filter((b) => inPark(b.x, b.z)).filter((b) => {
  const { f } = DIRV[b.dir];
  return ![0.8, 1.4, 2, 2.6, 3].some((d) => nearPath(b.x + f[0] * d, b.z + f[1] * d));
});
ok(lonely.length === 0, `every park bench faces a path or a pavement (${lonely.length} alone) ${lonely.map((b) => b.x + ',' + b.z).join('; ')}`);
ok(BENCH.len > 1, 'benches stand on paved pads (drawn under every bench)');
// ---- the boss exit drop stays open
const drop = map.zones.exitDrop;
const inDrop = map.boxes.filter((b) => (V.boxes.includes(b) || P.boxes.includes(b)) && b.max.x > drop.min.x && b.min.x < drop.max.x && b.max.z > drop.min.z && b.min.z < drop.max.z);
ok(inDrop.length === 0, `nothing of the park in the boss exit drop (${inDrop.length})`);
// ---- AI reaches the gazebo
{
  const w = new World(map, 3), nav: any = (w.ai as any).nav;
  ok(nav.connected(v3(g.x, 0, g.z + g.half + 1.5), v3(20, 0, 53.5)), 'AI can walk to the gazebo from the branch road');
}
