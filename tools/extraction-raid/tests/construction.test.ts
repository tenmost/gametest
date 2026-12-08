// Construction site (v1.123.0, south-west corner where extraction C was) + roads to every area.
// Checks: C and the plain block walls are gone; the site touches nothing else; hoarding solid (no jumping it);
// in through the gate and the fallen panel; up the sand mound from outside, look in over the hoarding, down inside;
// up the stairs and up the fallen crane's jib onto the first floor; enemies + loot inside; every area has a road.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { sandH } from '../src/sim/construction';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), K = map.construction, D = map.district;
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
const run = (w: World, secs: number, f: (t: number) => ReturnType<typeof cmd>) => { for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, f(t)]])); };
const yawTo = (dx: number, dz: number) => Math.atan2(dx, dz);
const quiet = (seed = 3) => { const w = new World(map, seed); w.ai.enemies.length = 0; return w; };
const walkTo = (w: World, p: any, tx: number, tz: number, secs: number, jump = false) =>
  run(w, secs, (t) => cmd(yawTo(tx - p.pos.x, tz - p.pos.z), Math.hypot(tx - p.pos.x, tz - p.pos.z) > 0.25 ? 1 : 0, jump && Math.round(t / SIM_DT) % 2 ? 2 : 0));
const at = (x: number, z: number) => { const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(x, 0, z); p.prevPos = { ...p.pos }; return { w, p }; };
const hit = (a: any, b: any) => a.max.x > b.min.x + 0.01 && a.min.x < b.max.x - 0.01 && a.max.z > b.min.z + 0.01 && a.min.z < b.max.z - 0.01 && a.max.y > b.min.y + 0.01 && a.min.y < b.max.y - 0.01;

// ---- C is deleted, and the block walls / roofs / red cover blocks around the exits are gone
ok(!map.extracts.some((e) => e.id === 'C') && map.extracts.filter((e) => e.type === 'bunker').length === 2, 'extraction C is deleted (B, D left at the tunnel, need a key; E is the free east-road exit)');
ok(!map.boxes.some((b) => b.kind === 'extractWall' || b.kind === 'bunker'), 'no extraction walls or bunker roofs');
ok(!map.boxes.some((b) => b.kind === 'shipping' && (Math.abs(b.min.z) > 40 || Math.abs(b.min.x) > 30)), 'no red cover blocks outside the warehouse');

// ---- the site touches nothing else and stays in the corner
const mine = new Set(K.boxes);
const others = map.boxes.filter((b) => !mine.has(b) && b.kind !== 'floor' && !(b.kind === 'hidden' && b.max.y > 25) && b.kind !== 'container');
const clash = K.boxes.filter((b) => others.some((o) => hit(b, o)));
ok(clash.length === 0, `the construction site (${K.boxes.length} boxes) touches nothing else (${clash.length})`);
{ // inside the site nothing solid cuts into anything else (sand terraces may bury things; the jib rests on the slab)
  const fenceB = (b: any) => Math.abs(b.max.y - 2.4) < 1e-6 && b.min.y === 0 && Math.min(b.max.x - b.min.x, b.max.z - b.min.z) < 0.25; // hoarding runs meet at the corners
  const solidK = K.boxes.filter((b) => b.kind !== 'hidden'), jibTop = (b: any) => Math.abs(b.min.x - (K.crane.jib.x - K.crane.jib.w / 2)) < 1e-6;
  const pairs: string[] = [];
  for (let i = 0; i < solidK.length; i++) for (let j = i + 1; j < solidK.length; j++) if (hit(solidK[i], solidK[j]) && !jibTop(solidK[i]) && !jibTop(solidK[j]) && !(fenceB(solidK[i]) && fenceB(solidK[j])))
    pairs.push(`[${[solidK[i].min.x, solidK[i].min.z, solidK[i].min.y].map((x) => x.toFixed(1))}]×[${[solidK[j].min.x, solidK[j].min.z, solidK[j].min.y].map((x) => x.toFixed(1))}]`);
  ok(pairs.length === 0, `no two solid things in the site overlap (${pairs.length}) ${pairs.slice(0, 6).join(' ')}`);
  const cs = map.containers.filter((c) => c.pos.x < -30 && c.pos.z < -46 && c.pos.z > -77);
  ok(cs.every((c) => !K.boxes.some((b) => hit(c.box, b))), 'crates and barrels stand free'); }
ok(K.boxes.every((b) => b.min.x > -map.size.w / 2 && b.max.z < -45.5 && b.min.z > -77), 'inside the map, south of Warehouse 1, north of the S1 spawn');
ok(!K.boxes.some((b) => [...D.road.rects, ...D.walks].some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3])), 'nothing on the road or the pavements');
ok(map.spawns.every((s) => isFree(s.pos, 0.3, 1.8, map.boxes)), 'spawns still free');

// ---- hoarding: solid, can't be jumped; gate + fallen panel open
{ const { w, p } = at(-62, -46.3); run(w, 4, (t) => cmd(Math.PI, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0));
  ok(p.pos.z > -47.5, `can't walk or jump over the north hoarding (z ${p.pos.z.toFixed(2)})`); }
{ const { w, p } = at(-55, -77.8); run(w, 4, (t) => cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0));
  ok(p.pos.z < -75.5, `... nor the south one (z ${p.pos.z.toFixed(2)})`); }
{ const { w, p } = at(-45.5, -53.5); walkTo(w, p, -52, -53.5, 4);
  ok(p.pos.x < -50, `in through the gate from the road corner (x ${p.pos.x.toFixed(1)})`); }
{ const { w, p } = at(-63.2, -78.5); walkTo(w, p, -63.2, -72.5, 4);
  ok(p.pos.z > -73.5, `in over the blown-over panel on the south side (z ${p.pos.z.toFixed(1)})`); }

// ---- sand mound: walk up from outside, see in over the hoarding, walk down inside
{ const { w, p } = at(-21, -68); let top = 0;
  run(w, 9, () => { top = Math.max(top, p.pos.y); return cmd(yawTo(-1, 0), 1); });
  ok(top > 2.3, `walked up the sand mound from outside (top y ${top.toFixed(2)})`);
  ok(p.pos.x < -36 && p.pos.y < 0.5, `... and down into the site (x ${p.pos.x.toFixed(1)}, y ${p.pos.y.toFixed(2)})`);
  const eye = v3(-30.5, sandH(K.mound, -30.5, -68) + 1.6, -68);
  ok(w.ai.los(eye, v3(-50, 1.2, -60)) && w.ai.los(eye, v3(-40, 1.2, -70)) && !w.ai.los(v3(-27, 1.6, -60.5), v3(-45, 1.2, -60.5)), 'from the top you see into the site; from the ground the hoarding hides it'); }

// ---- the unfinished building: stairs to the first floor; the fallen crane's jib is a ramp up too
const F1 = K.building.floor1;
{ const { w, p } = at(-63.2, -72.3); walkTo(w, p, -64.6, -72.25, 2); walkTo(w, p, -70.2, -72.25, 7);
  ok(Math.abs(p.pos.y - F1) < 0.05, `up the stairs to the first floor (y ${p.pos.y.toFixed(2)})`);
  walkTo(w, p, -70, -66.5, 4); ok(Math.abs(p.pos.y - F1) < 0.05, `walk round the first floor (y ${p.pos.y.toFixed(2)})`);
  const red = map.containers.find((c) => c.tier === 'high' && Math.abs(c.box.min.y - F1) < 0.01 && c.pos.x < K.building.x1 && c.pos.x > K.building.x0);
  ok(!!red, 'a red crate waits on the first floor'); }
{ const j = K.crane.jib, { w, p } = at(j.x, j.z0 + 1.2); let top = 0;
  run(w, 10, () => { top = Math.max(top, p.pos.y); return cmd(yawTo(0, -1), p.pos.z > j.z1 - 1.5 ? 1 : 0); });
  ok(Math.abs(top - F1) < 0.05 && p.pos.z < j.z1, `up the fallen crane's jib onto the first floor (y ${top.toFixed(2)}, z ${p.pos.z.toFixed(1)})`);
  ok(isFree(v3(j.x, 0.02, (j.z0 + j.z1) / 2 - 3), 0.3, 1.75, map.boxes), '... and you can walk under its high end'); }
ok(!isFree(v3(-66, 0.02, -50.1), 0.3, 1.0, map.boxes) && !isFree(v3(-42.5, 0.02, -68.6), 0.3, 1.0, map.boxes) && !isFree(v3(-56.5, 0.02, -72.2), 0.3, 1.0, map.boxes),
  'the fallen mast and both lorries are solid');

// ---- enemies + loot
const nav = new World(map, 5).ai.nav;
const home = nav.nearestWalkable(-52, -53.5, 2)!;
ok(!!home && nav.connected(v3(-44, 0, -53.5), home), 'AI nav: the gate leads in from the road');
for (const seed of [1, 2, 3]) {
  const es = new World(map, seed).ai.enemies.filter((e) => e.area === 'construction');
  ok(es.length === 3 && es.every((e) => e.kind === 'scavenger' && map.spawns.every((s) => Math.hypot(s.pos.x - e.pos.x, s.pos.z - e.pos.z) >= 35)), `seed ${seed}: 3 scavengers in the site, none near a spawn`);
}
const inSite = (x: number, z: number) => x > -80.4 && x < -30 && z > -75.5 && z < -47.5 && !(x > -47.5 && z > -59.5);
ok(map.containers.filter((c) => inSite(c.pos.x, c.pos.z)).length === 5 && map.lootPoints.filter((l) => inSite(l.pos.x, l.pos.z)).length === 5, '5 crates/barrels + 5 ammo spots in the site');

// ---- roads: every area has asphalt up to its gate, pavements never lie on asphalt, the network is connected
const asphalt = [...D.road.rects, ...D.road.entries, D.lot];
const onAsphalt = (x: number, z: number) => asphalt.some((r) => x >= r[0] - 0.01 && x <= r[2] + 0.01 && z >= r[1] - 0.01 && z <= r[3] + 0.01);
for (const [name, x, z] of [['garage north drive', 53, -5.9], ['garage bay gate', 66.5, -5.9], ['garage west gate', 47.9, -27.5], ['Warehouse 1 gate', -48.9, -30],
  ['Warehouse 2 gate', -7.35, 48], ['military gate', -57.5, 13.9], ['crash site west gap', 45.9, 26], ['crash site south gap', 62.5, 10.9], ['construction site gate', -47.4, -53.5]] as [string, number, number][])
  ok(onAsphalt(x, z), `road reaches the ${name}`);
const over = D.walks.filter((w) => asphalt.some((r) => w[0] < r[2] - 0.01 && w[2] > r[0] + 0.01 && w[1] < r[3] - 0.01 && w[3] > r[1] + 0.01));
ok(over.length === 0, `no pavement lies on a road or a driveway (${over.length})`);
{ const seen = new Set([0]), q = [0], touch = (a: number[], b: number[]) => a[0] <= b[2] + 0.01 && b[0] <= a[2] + 0.01 && a[1] <= b[3] + 0.01 && b[1] <= a[3] + 0.01;
  while (q.length) { const i = q.pop()!; asphalt.forEach((r, j) => { if (!seen.has(j) && touch(asphalt[i], r)) { seen.add(j); q.push(j); } }); }
  ok(seen.size === asphalt.length, `all ${asphalt.length} road / driveway pieces join up (${seen.size})`); }
