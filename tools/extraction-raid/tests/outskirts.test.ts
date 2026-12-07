// Northern natural outskirts (v1.128.0, Dainis's plan area A): big natural trees in many designs (very thick,
// wide low, tall narrow, half-dead, fallen with the root plate, stumps), rock formations, low grassy mounds and
// winding dirt paths from the north spawns to the pavement + the gap between the military base and Warehouse 2.
// Checks: variety; spawns + exits stay clear; nothing solid on a path; every path is walkable and ends on a
// pavement; big trunks + huge rocks are real cover; a fallen trunk blocks you but can be jumped; a mound can be
// walked up; AI can still walk from the north spawns to the pavement.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { treeBoxes, rockBox, rockRadii, moundY, PATHS } from '../src/sim/vegetation';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), V = map.vegetation, D = map.district;
const nt = V.trees.filter((t) => t.nat), cnt = (k: string) => nt.filter((t) => t.kind === k).length;
ok(['giant', 'wide', 'tall', 'broken', 'fallen', 'stump'].every((k) => cnt(k) >= 3),
  `tree designs: giant ${cnt('giant')}, wide ${cnt('wide')}, tall ${cnt('tall')}, half-dead ${cnt('broken')}, fallen ${cnt('fallen')}, stumps ${cnt('stump')}, curved ${cnt('curved')}, split ${cnt('split')}`);
const huge = V.rocks.filter((r) => r.nat && r.size === 'huge');
ok(huge.length >= 3 && V.rocks.filter((r) => r.nat).length >= 15, `rock formations: ${huge.length} huge rocks, ${V.rocks.filter((r) => r.nat).length} natural rocks`);
ok(V.paths.length >= 5 && V.mounds.length >= 3 && V.patches.length >= 8, `${V.paths.length} footpaths, ${V.mounds.length} mounds, ${V.patches.length} dirt patches`);
ok(V.bushes.filter((b) => b.nat).length >= 40 && V.tufts.filter((b) => b.nat).length >= 120, `undergrowth: ${V.bushes.filter((b) => b.nat).length} bushes, ${V.tufts.filter((b) => b.nat).length} plants`);
const leafs = new Set(nt.filter((t) => t.kind !== 'fallen' && t.kind !== 'stump').map((t) => t.seed));
ok(leafs.size >= 20, `${leafs.size} leafy natural trees`);

// ---- spawns + exits stay clear
type B = { min: { x: number; z: number }; max: { x: number; z: number } };
const solids: { what: string; b: B }[] = [...nt.flatMap((t) => treeBoxes(t).map((b) => ({ what: t.kind + ' ' + t.x + ',' + t.z, b }))),
  ...V.rocks.filter((r) => r.nat).map((r) => ({ what: 'rock ' + r.x + ',' + r.z, b: rockBox(r) })).filter((x) => x.b) as { what: string; b: B }[]];
const near = (b: B, x: number, z: number) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
const bySpawn = solids.filter(({ b }) => map.spawns.some((s) => near(b, s.pos.x, s.pos.z) < 5.5));
ok(bySpawn.length === 0, `nothing solid within 5.5 m of a spawn (${bySpawn.length}) ${bySpawn.slice(0, 3).map((s) => s.what).join('; ')}`);
const byExit = solids.filter(({ b }) => map.extracts.some((e) => b.max.x > e.min.x - 3 && b.min.x < e.max.x + 3 && b.max.z > e.min.z - 3 && b.min.z < e.max.z + 3));
ok(byExit.length === 0, `nothing solid within 3 m of an exit (${byExit.length}) ${byExit.slice(0, 3).map((s) => s.what).join('; ')}`);
const soft = [...V.bushes, ...V.tufts].filter((b) => b.nat && map.extracts.some((e) => b.x > e.min.x - 1 && b.x < e.max.x + 1 && b.z > e.min.z - 1 && b.z < e.max.z + 1));
ok(soft.length === 0, `no plant inside an exit (${soft.length})`);
const flat = [...D.road.rects, ...D.road.entries, ...D.walks, D.lot];
const onRoad = solids.filter(({ b }) => flat.some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3]));
ok(onRoad.length === 0, `no natural trunk / rock on a road or pavement (${onRoad.length})`);
ok(V.mounds.every((m) => !map.spawns.some((s) => Math.hypot(s.pos.x - m.x, s.pos.z - m.z) < Math.max(m.rx, m.rz) + 4)
  && !map.extracts.some((e) => m.x + m.rx > e.min.x - 3 && m.x - m.rx < e.max.x + 3 && m.z + m.rz > e.min.z - 3 && m.z - m.rz < e.max.z + 3)), 'mounds keep away from spawns and exits');

// ---- paths: nothing solid on them, walkable, ending on a pavement
const samples: [number, number, number][] = [];
PATHS.forEach((p, pi) => { for (let i = 0; i < p.pts.length - 1; i++) {
  const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
  for (let d = 0; d < L; d += 0.5) samples.push([ax + ((bx - ax) * d) / L, az + ((bz - az) * d) / L, pi]);
} });
const onPath = solids.filter(({ b }) => samples.some(([x, z, pi]) => near(b, x, z) < PATHS[pi].w / 2 - 0.05));
ok(onPath.length === 0, `no trunk / rock / log on a footpath (${onPath.length}) ${onPath.slice(0, 3).map((s) => s.what).join('; ')}`);
const blocked = samples.filter(([x, z]) => !isFree(v3(x, 0.05, z), 0.35, 1.8, map.boxes));
ok(blocked.length === 0, `every footpath is walkable (${samples.length} spots, ${blocked.length} blocked) ${blocked.slice(0, 3).map((b) => b.slice(0, 2).map((v) => v.toFixed(1)).join(',')).join('; ')}`);
const onWalk = (x: number, z: number) => D.walks.some((r) => x > r[0] - 0.6 && x < r[2] + 0.6 && z > r[1] - 0.6 && z < r[3] + 0.6);
const ends = [0, 1, 2, 3].map((i) => PATHS[i].pts[PATHS[i].pts.length - 1]);
ok(ends.every(([x, z]) => onWalk(x, z)), `the spawn paths + the gap path end on a pavement (${ends.map((e) => e.join(',')).join(' · ')})`);
const starts = [0, 1, 2].map((i) => PATHS[i].pts[0]);
ok(starts.every(([x, z], i) => Math.hypot(x - map.spawns.filter((s) => s.side === 'north')[i].pos.x, z - map.spawns.filter((s) => s.side === 'north')[i].pos.z) < 9), 'each north spawn has a path starting next to it');
const PAV = 0.12;
const patchOnRoad = V.patches.filter((p) => flat.some((r) => p.x + p.r > r[0] && p.x - p.r < r[2] && p.z + p.r > r[1] && p.z - p.r < r[3]));
ok(patchOnRoad.length === 0 && PAV > 0, `dirt patches stay off the roads and pavements (${patchOnRoad.length})`);

// ---- walking: cover, logs, mounds
const quiet = () => { const w = new World(map, 3); w.ai.enemies.length = 0; return w; };
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
const walk = (x0: number, z0: number, yaw: number, secs: number, buttons = 0) => {
  const w = quiet(), p = w.addPlayer(1)!; p.pos = v3(x0, 0, z0); p.prevPos = { ...p.pos };
  let top = 0;
  for (let t = 0; t < secs; t += SIM_DT) { w.step(SIM_DT, new Map([[1, cmd(yaw, 1, t < 0.5 ? 0 : buttons)]])); top = Math.max(top, p.pos.y); }
  return { p, top };
};
const giant = nt.find((t) => t.kind === 'giant')!, gbx = treeBoxes(giant).filter((b) => b.min.x < giant.x && b.max.x > giant.x && b.min.z < giant.z && b.max.z > giant.z && b.min.y < 1.8); // the trunk up to head height
const gw = Math.min(...gbx.map((b) => b.max.x - b.min.x)), gh = Math.max(...gbx.map((b) => b.max.y));
ok(gh >= 2 && gw >= 1.3, `a giant trunk is full cover (at least ${gw.toFixed(2)} m wide, solid up to ${gh.toFixed(2)} m)`);
{
  // shoot from the side with open ground
  const a = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => k * Math.PI / 4).find((a) => [3, 4.5, 6, 7].every((d) => isFree(v3(giant.x + Math.sin(a) * d, 0.05, giant.z + Math.cos(a) * d), 0.3, 1.8, map.boxes)))!;
  const w = quiet(), sx = giant.x + Math.sin(a) * 7, sz = giant.z + Math.cos(a) * 7, dir = v3(-Math.sin(a), 0, -Math.cos(a));
  w.spawnArrow(99, v3(sx, 1.4, sz), v3(dir.x * 40, 0, dir.z * 40), 10);
  let most = 0;
  for (let t = 0; t < 1; t += SIM_DT) { w.step(SIM_DT, new Map()); for (const ar of w.arrows) most = Math.max(most, (ar.pos.x - sx) * dir.x + (ar.pos.z - sz) * dir.z); }
  ok(most > 4 && most < 6.4, `an arrow at a giant trunk stops at its bark (${most.toFixed(2)} of 7 m)`);
}
ok(huge.every((r) => rockRadii(r)[1] * 0.92 >= 1.8), `huge rocks hide a standing player (${huge.map((r) => (rockRadii(r)[1] * 0.92).toFixed(2)).join(', ')} m)`);
{
  // a fallen trunk: walking into it stops you, jumping takes you over it
  const f = nt.find((t) => t.kind === 'fallen' && Math.abs(Math.sin(t.yaw)) < 0.4)!; // lying roughly along z → cross it along x
  const bx = treeBoxes(f), mid = bx[Math.floor(bx.length / 2)], cz = (mid.min.z + mid.max.z) / 2, cx = (mid.min.x + mid.max.x) / 2;
  const top = Math.max(...bx.map((b) => b.max.y));
  const a = walk(cx - 3, cz, Math.PI / 2, 2.5), b = walk(cx - 3, cz, Math.PI / 2, 2.5, 2);
  ok(top < 1.05 && a.p.pos.x < mid.min.x, `a fallen trunk (${top.toFixed(2)} m) stops you (x ${a.p.pos.x.toFixed(2)} < ${mid.min.x.toFixed(2)})`);
  ok(b.p.pos.x > mid.max.x, `…and you can jump over it (x ${b.p.pos.x.toFixed(2)} > ${mid.max.x.toFixed(2)})`);
}
{
  const m = V.mounds[0], r = walk(m.x - m.rx - 2, m.z, Math.PI / 2, (m.rx + 2) / 4.2);
  ok(r.top > m.h - 0.2 && r.top <= moundY(m, m.x, m.z) + 0.01, `you walk up a mound (${r.top.toFixed(2)} m of ${m.h} m)`);
}

// ---- AI: from every north spawn to the pavement on foot
{
  const w = quiet(), nav: any = (w.ai as any).nav;
  const goal = v3(20, 0, 53.5);
  const bad = map.spawns.filter((s) => s.side === 'north').filter((s) => !nav.connected(v3(s.pos.x, 0, s.pos.z - 9), goal));
  ok(bad.length === 0, `AI can walk from every north spawn to the pavement (${bad.length} cut off)`);
  const gap = [[-40.3, 60], [-40.3, 36], [-40.2, 20]].filter(([x, z]) => !nav.walkableAt(x, z));
  ok(gap.length <= 1, `the gap path between the military base and Warehouse 2 stays open for AI (${gap.length} closed cells)`);
}
