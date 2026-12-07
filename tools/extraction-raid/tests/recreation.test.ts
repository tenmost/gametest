// Southern recreation area (v1.130.0, Dainis's plan area C): basketball court with two hoops, fenced playground
// (swings, slide, climbing frame) with three gates, a covered picnic shelter, open picnic tables, low walls, paths
// to every part, the south spawns and the pavement. Checks: the parts exist and are reachable on foot and by AI;
// fences + posts are solid, the playground gates are open; exit D and the south spawns stay clear; not crowded.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { PATHS } from '../src/sim/vegetation';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), R = map.rec, D = map.district, V = map.vegetation;
ok(R.hoops.length === 2 && R.tables.length >= 4 && R.fence.length >= 6, `court with ${R.hoops.length} hoops, ${R.tables.length} picnic tables, ${R.fence.length} fence runs`);
const inArea = (x: number, z: number) => z < -58.5 && z > -92;
ok(V.benches.filter((b) => inArea(b.x, b.z)).length >= 4 && V.trees.filter((t) => inArea(t.x, t.z)).length >= 10, 'benches + trees round the recreation area');
const walk = (x0: number, z0: number, yaw: number, secs: number) => {
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!; p.pos = v3(x0, 0, z0); p.prevPos = { ...p.pos };
  let seq = 1; for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 1, yaw, pitch: 0, buttons: 0, weapon: 0 }]]));
  return p.pos;
};
const P = R.playground;
ok(walk(-14.2, -60, Math.PI, 1.6).z < P.z1 - 1, 'walk into the playground through the north gate');
ok(walk(-4, -70, -Math.PI / 2, 1.4).x < P.x1 - 1, '…through the east gate');
ok(walk(-24, -73, Math.PI / 2, 1.4).x > P.x0 + 1, '…through the west gate');
ok(walk(-11, -60, Math.PI, 2).z > P.z1 - 0.2, 'the picket fence stops you elsewhere');
const C = R.court;
ok(isFree(v3((C.x0 + C.x1) / 2, 0.05, (C.z0 + C.z1) / 2), 2, 1.8, map.boxes), 'the court is open ground');
ok(R.hoops.every((h) => !isFree(v3(h.x, 1, h.z), 0.05, 0.3, map.boxes)), 'hoop poles are solid');
const S = R.shelter;
ok(walk(S.x - 0.6, S.z + S.hz + 2.5, Math.PI, 1).z < S.z + S.hz - 0.3, 'walk under the picnic shelter roof');
ok(!isFree(v3(S.x, S.eave + 0.05, S.z), 0.3, 0.3, map.boxes), 'the shelter roof is solid');
// clear spawns + exit
const parts = R.boxes;
const nearSpawn = parts.filter((b) => map.spawns.some((s) => Math.hypot(Math.max(b.min.x - s.pos.x, 0, s.pos.x - b.max.x), Math.max(b.min.z - s.pos.z, 0, s.pos.z - b.max.z)) < 8));
ok(nearSpawn.length === 0, `nothing of it within 8 m of a spawn (${nearSpawn.length})`);
const inExit = parts.filter((b) => map.extracts.some((e) => b.max.x > e.min.x - 3 && b.min.x < e.max.x + 3 && b.max.z > e.min.z - 3 && b.min.z < e.max.z + 3));
ok(inExit.length === 0, `nothing of it next to exit D (${inExit.length})`);
// paths: south spawns + pavement linked
const recPaths = PATHS.filter((p) => p.pts.every(([, z]) => z < -55));
const onWalk = (x: number, z: number) => D.walks.some((r) => x > r[0] - 0.3 && x < r[2] + 0.3 && z > r[1] - 0.3 && z < r[3] + 0.3);
ok(recPaths.filter((p) => p.pts.some(([x, z]) => onWalk(x, z))).length >= 4, 'four paths come down from the pavement');
ok(map.spawns.filter((s) => s.side === 'south').every((s) => recPaths.some((p) => Math.hypot(p.pts[0][0] - s.pos.x, p.pts[0][1] - s.pos.z) < 9)), 'every south spawn has a path');
{
  const w = new World(map, 3), nav: any = (w.ai as any).nav, goal = v3(0, 0, -57.3);
  const spots = [[-14.8, -70], [15, -70.5], [S.x, S.z + S.hz + 1.2], [-4, -82]].filter(([x, z]) => !nav.connected(v3(x, 0, z), goal));
  ok(spots.length === 0, `AI reaches the playground, the court, the shelter and S2 (${spots.length} cut off)`);
}
