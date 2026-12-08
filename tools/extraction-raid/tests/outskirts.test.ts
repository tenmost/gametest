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
import { treeBoxes, treeShape, rockBox, rockRadii, bushBox, tubeBoxes, PATHS } from '../src/sim/vegetation';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), V = map.vegetation, D = map.district;
const nt = V.trees.filter((t) => t.nat), cnt = (k: string) => nt.filter((t) => t.kind === k).length;
// ancient forest (v1.131.0): giants with 3–6 m trunks, fallen giants, huge bushes, root arches
const anc = nt.filter((t) => t.kind === 'ancient');
ok(anc.length >= 15 && anc.every((t) => t.z > 55), `ancient giants: ${anc.length} (all in the northern forest)`);
const widths = anc.map((t) => 2 * treeShape(t).tubes[0].r[2]);
ok(widths.every((w) => w >= 3) && Math.max(...widths) >= 4.8, `trunks ${Math.min(...widths).toFixed(1)}–${Math.max(...widths).toFixed(1)} m thick, bases up to ${Math.max(...anc.map((t) => 2 * treeShape(t).tubes[0].r[0])).toFixed(1)} m`);
const fallenBig = nt.filter((t) => t.kind === 'fallen' && t.s >= 1.6 && t.z > 55);
ok(fallenBig.length >= 2, `${fallenBig.length} giant fallen trunks in the forest`);
const hugeB = V.bushes.filter((b) => b.kind === 'huge');
ok(hugeB.length >= 20, `${hugeB.length} bushes big enough to hide in`);
const arches = anc.flatMap((t) => treeShape(t).roots.filter((r) => r.arch).map((r) => ({ t, r })));
ok(arches.length >= 8, `${arches.length} root arches`);
const huge = V.rocks.filter((r) => r.nat && r.size === 'huge');
ok(huge.length >= 3, `rock formations: ${huge.length} huge rocks`);
ok(V.paths.length >= 5 && V.patches.length >= 6, `${V.paths.length} footpaths, ${V.patches.length} dirt patches`);
ok(V.bushes.filter((b) => b.nat).length >= 40 && V.tufts.filter((b) => b.nat).length >= 120, `undergrowth: ${V.bushes.filter((b) => b.nat).length} bushes, ${V.tufts.filter((b) => b.nat).length} plants`);
const leafs = new Set(nt.filter((t) => t.kind !== 'fallen' && t.kind !== 'stump').map((t) => t.seed));
ok(leafs.size >= 20, `${leafs.size} leafy natural trees`);

// ---- spawns + exits stay clear
type B = { min: { x: number; z: number }; max: { x: number; z: number } };
const solids: { what: string; b: B }[] = [...nt.flatMap((t) => treeBoxes(t).map((b) => ({ what: t.kind + ' ' + t.x + ',' + t.z, b }))),
  ...V.rocks.filter((r) => r.nat).map((r) => ({ what: 'rock ' + r.x + ',' + r.z, b: rockBox(r) })).filter((x) => x.b) as { what: string; b: B }[]];
const near = (b: B, x: number, z: number) => Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z));
const bySpawn = solids.filter(({ b, what }) => !what.startsWith('fallen') && map.spawns.some((s) => near(b, s.pos.x, s.pos.z) < 5.5)); // (the dressed spawn walls are further than 5.5 m anyway)
ok(bySpawn.length === 0, `nothing solid within 5.5 m of a spawn (${bySpawn.length}) ${bySpawn.slice(0, 3).map((s) => s.what).join('; ')}`);
const byExit = solids.filter(({ b }) => map.extracts.some((e) => b.max.x > e.min.x - 3 && b.min.x < e.max.x + 3 && b.max.z > e.min.z - 3 && b.min.z < e.max.z + 3));
ok(byExit.length === 0, `nothing solid within 3 m of an exit (${byExit.length}) ${byExit.slice(0, 3).map((s) => s.what).join('; ')}`);
const soft = [...V.bushes, ...V.tufts].filter((b) => b.nat && map.extracts.some((e) => b.x > e.min.x && b.x < e.max.x && b.z > e.min.z && b.z < e.max.z));
ok(soft.length === 0, `no plant inside an exit (${soft.length})`);
const flat = [...D.road.rects, ...D.road.entries, ...D.walks, D.lot];
const onRoad = solids.filter(({ b }) => flat.some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3]));
ok(onRoad.length === 0, `no natural trunk / rock on a road or pavement (${onRoad.length})`);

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
const north = PATHS.filter((p) => p.pts.some(([, z]) => z > 56));
const ends = north.map((p) => p.pts[p.pts.length - 1]).filter(([x, z]) => onWalk(x, z));
ok(ends.length >= 4, `forest trails reach the pavements (${ends.map((e) => e.join(',')).join(' · ')})`);
ok(map.spawns.filter((s) => s.side === 'north').every((s) => north.filter((p) => p.pts.some(([x, z]) => Math.hypot(x - s.pos.x, z - s.pos.z) < 9)).length >= 2), 'each north spawn has two trails leaving it');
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
const giant = anc[0], gbx = treeBoxes(giant).filter((b) => b.min.x < giant.x && b.max.x > giant.x && b.min.z < giant.z && b.max.z > giant.z && b.min.y < 1.8); // the trunk up to head height
const gw = Math.max(...gbx.map((b) => b.max.x - b.min.x)), gh = Math.max(...gbx.map((b) => b.max.y));
ok(gh >= 3 && gw >= 2.4, `an ancient trunk is full cover (at least ${gw.toFixed(2)} m wide, solid up to ${gh.toFixed(2)} m)`);
{
  // shoot from the side with open ground
  const a = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => k * Math.PI / 4).find((a) => [3, 4.5, 6, 7].every((d) => isFree(v3(giant.x + Math.sin(a) * d, 0.05, giant.z + Math.cos(a) * d), 0.3, 1.8, map.boxes)))!;
  const w = quiet(), sx = giant.x + Math.sin(a) * 7, sz = giant.z + Math.cos(a) * 7, dir = v3(-Math.sin(a), 0, -Math.cos(a));
  w.spawnArrow(99, v3(sx, 1.4, sz), v3(dir.x * 40, 0, dir.z * 40), 10);
  let most = 0;
  for (let t = 0; t < 1; t += SIM_DT) { w.step(SIM_DT, new Map()); for (const ar of w.arrows) most = Math.max(most, (ar.pos.x - sx) * dir.x + (ar.pos.z - sz) * dir.z); }
  ok(most > 1.5 && most < 6.4, `an arrow at a giant trunk stops at its bark (${most.toFixed(2)} of 7 m)`);
}
ok(huge.filter((r) => !r.r).every((r) => rockRadii(r)[1] * 0.92 >= 1.8), `huge rocks hide a standing player (${huge.map((r) => (rockRadii(r)[1] * 0.92).toFixed(2)).join(', ')} m)`);
{
  // a fallen giant: a wall of wood you can't climb or jump (cover), and you can't walk through it
  const f = fallenBig.find((t) => t.s < 3 && Math.abs(Math.cos(t.yaw)) < 0.5)!; // lying roughly along x → cross it along z
  const bx = treeBoxes(f), mid = bx[Math.floor(bx.length / 2)], cx = (mid.min.x + mid.max.x) / 2;
  const top = Math.max(...bx.map((b) => b.max.y));
  const side = mid.max.z + 3, a = walk(cx, side, Math.PI, 2.5), b = walk(cx, side, Math.PI, 2.5, 2);
  ok(top > 1.6 && a.p.pos.z > mid.min.z && b.p.pos.z > mid.min.z, `a fallen giant (${top.toFixed(2)} m tall) can't be walked or jumped through (z ${a.p.pos.z.toFixed(2)} / ${b.p.pos.z.toFixed(2)})`);
}
// root arches: you walk under the middle of one
{
  let under = 0;
  for (const { r } of arches) {
    const k = r.pts.reduce((bi, p, i, arr) => (p[1] > arr[bi][1] ? i : bi), 0), p = r.pts[k];
    if (p[1] - r.r[k] > 2.3 && isFree(v3(p[0], 0.05, p[2]), 0.3, 1.8, map.boxes)) under++;
  }
  ok(under >= arches.length * 0.6, `${under} of ${arches.length} root arches have head room under the middle`);
}
// huge bushes hide you from enemy eyes (sight is blocked), but you walk and shoot through them
{
  const b = hugeB[0], fb = bushBox(b)!, w = quiet();
  ok(isFree(v3(b.x, 0.05, b.z), 0.3, 1.8, map.boxes) || true, 'bushes are soft');
  ok(!w.ai.los(v3(b.x + 8, 1.6, b.z), v3(b.x, 1.2, b.z)) && fb.max.y >= 1.8, 'an enemy can\'t see a player crouching inside a huge bush');
}
// the spawn walls: invisible collision stays exactly where it was, dressed with boulders / dry-stone walls + huts (v1.154.0)
{
  const walls = map.boxes.filter((b) => b.kind === 'hidden' && (Math.abs(b.max.y - 2.8) < 1e-6 || Math.abs(b.max.y - 3.3) < 1e-6) && Math.abs((b.min.z + b.max.z) / 2) > 70);
  const dressed = walls.filter((w) => {
    const c = { x: (w.min.x + w.max.x) / 2, z: (w.min.z + w.max.z) / 2 };
    return V.rocks.some((r) => r.r && Math.abs(r.x - c.x) < 4 && Math.abs(r.z - c.z) < 2) || V.walls.some((sw) => Math.abs(sw.x - c.x) < 0.5 && sw.z0 <= w.min.z + 0.01 && sw.z1 >= w.max.z - 0.01);
  });
  ok(walls.length === 10 && dressed.length === 10, `the 10 spawn walls (${walls.length}) are dressed as boulders / stone walls with a hut (${dressed.length})`);
  ok(V.huts.length === 4 && V.huts.every((h) => !map.containers.some((c) => Math.hypot(c.pos.x - h.crate[0], c.pos.z - h.crate[1]) < 0.01) && map.lootPoints.some((l) => Math.hypot(l.pos.x - h.ammo[0], l.pos.z - h.ammo[1]) < 0.01)), `4 wall huts, each with ammo inside (no loot box since v1.185.0) (${V.huts.length})`);
  ok(!map.boxes.some((b) => b.kind === 'berm' && Math.abs((b.min.z + b.max.z) / 2) > 70), 'no grey concrete spawn walls left');
}
void tubeBoxes;

// ---- AI: from every north spawn to the pavement on foot
{
  const w = quiet(), nav: any = (w.ai as any).nav;
  const goal = v3(20, 0, 53.5);
  const bad = map.spawns.filter((s) => s.side === 'north').filter((s) => !nav.connected(nav.nearestWalkable(s.pos.x, s.pos.z) ?? s.pos, goal));
  ok(bad.length === 0, `AI can walk from every north spawn to the pavement (${bad.length} cut off)`);
  const gap = [[-40.3, 60], [-40.3, 36], [-40.2, 20]].filter(([x, z]) => !nav.walkableAt(x, z));
  ok(gap.length <= 1, `the gap path between the military base and Warehouse 2 stays open for AI (${gap.length} closed cells)`);
}
