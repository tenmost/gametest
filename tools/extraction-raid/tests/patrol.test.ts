// v1.180.0: road patrols walk the roads; area enemies chase a sniper off their area a little way; the crash-site
// tape stops walking but not arrows or eyes.
import { buildRaidMap, openLocks } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { ENEMY_SPAWN } from '../src/sim/ai/enemyConfig';
import { segBox } from '../src/sim/math';
import { moveBody } from '../src/sim/physics';

const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = openLocks(buildRaidMap()); // the garage yard is broken open here
const d2 = (a: any, b: any) => Math.hypot(a.x - b.x, a.z - b.z);
let seq = 0;
function setup(seed: number) {
  const w = new World(map, seed);
  const p = w.addPlayer(1, 1);
  const run = (sec: number, each?: () => void) => {
    for (let i = 0; i < Math.round(sec / SIM_DT); i++) {
      w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0, weapon: p.active }]]));
      each?.();
    }
  };
  const put = (x: number, z: number) => { p.pos = { x, y: 0, z }; p.prevPos = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 }; };
  return { w, p, run, put };
}

// ---- patrols spawn, stay off spawns, and walk their road
for (const seed of [1, 2, 5]) {
  const { w, run, put } = setup(seed);
  put(0, 90); // far north, out of sight
  const road = w.ai.enemies.filter((e) => e.area === 'road');
  ok(road.length === ENEMY_SPAWN.roadPatrols.length * 2, `seed ${seed}: ${road.length} road patrol enemies (${ENEMY_SPAWN.roadPatrols.length} pairs)`);
  ok(road.every((e) => map.spawns.every((s) => d2(s.pos, e.pos) >= ENEMY_SPAWN.minDistFromPlayerSpawn)), `seed ${seed}: none within ${ENEMY_SPAWN.minDistFromPlayerSpawn} m of a player spawn`);
  const start = road.map((e) => ({ ...e.pos }));
  let far = road.map(() => 0);
  run(90, () => road.forEach((e, i) => { far[i] = Math.max(far[i], d2(e.pos, start[i])); }));
  ok(far.every((f) => f > 15), `seed ${seed}: every patrol walks its road (moved ${far.map((f) => f.toFixed(0)).join(', ')} m in 90 s)`);
  ok(w.ai.enemies.length <= 32, `seed ${seed}: ${w.ai.enemies.length} enemies on the map (phones: keep ≤ 32)`);
}

// ---- garage: hit from the road → they come out after you, and give up far away
{
  const { w, p, run, put } = setup(1);
  const g = w.ai.enemies.filter((e) => e.area === 'garage' && e.kind === 'scavenger')[0];
  put(41, g.pos.z); p.yaw = Math.atan2(g.pos.x - 41, 0);
  w.ai.damage(g, p, 5, 'body');
  let minD = d2(g.pos, p.pos), chased = false;
  run(20, () => { minD = Math.min(minD, d2(g.pos, p.pos)); if (g.state === 'chase') chased = true; });
  ok(chased && minD < 12, `a garage scavenger shot from the road comes after you (closest ${minD.toFixed(1)} m)`);
  // the player runs far away → it gives up and goes home
  put(-10, -40); run(25);
  ok(g.state !== 'chase' || d2(g.pos, p.pos) > 30, `it gives up when you are far away (state ${g.state})`);
}

// ---- The Mechanic also comes out when sniped from the road
{
  const { w, p, run, put } = setup(2);
  const m = w.ai.enemies.find((e) => e.tag === 'mechanic')!;
  put(41, -28); w.ai.damage(m, p, 5, 'body');
  let minX = m.pos.x; run(14, () => { minX = Math.min(minX, m.pos.x); });
  ok(m.state !== 'retreat' && minX < 56, `The Mechanic charges out at a sniper on the road (state ${m.state}, x ${minX.toFixed(1)})`);
}

// ---- The Commander is in the military base
for (const seed of [1, 2, 3]) {
  const w = new World(map, seed);
  const c = w.ai.enemies.find((e) => e.tag === 'commander');
  ok(!!c && c.pos.x < -42 && c.pos.z > 14, `seed ${seed}: The Commander stands in the military yard (${c?.pos.x.toFixed(0)}, ${c?.pos.z.toFixed(0)})`);
}

// ---- crash-site tape: solid for walking, see-through for arrows and enemy eyes
{
  const tape = map.boxes.filter((b) => b.kind === 'tape');
  ok(tape.length > 10, `${tape.length} tape boxes`);
  const t = tape[Math.floor(tape.length / 2)];
  const mid = { x: (t.min.x + t.max.x) / 2, z: (t.min.z + t.max.z) / 2 };
  const alongX = t.max.x - t.min.x > t.max.z - t.min.z;
  const a = alongX ? { x: mid.x, y: 1.5, z: mid.z - 3 } : { x: mid.x - 3, y: 1.5, z: mid.z };
  const b = alongX ? { x: mid.x, y: 1.5, z: mid.z + 3 } : { x: mid.x + 3, y: 1.5, z: mid.z };
  const w = new World(map, 1);
  const others = map.boxes.some((q) => q.kind !== 'tape' && q.kind !== 'floor' && (() => { const tt = segBox(a as any, { x: b.x - a.x, y: 0, z: b.z - a.z } as any, q.min, q.max); return tt >= 0 && tt <= 1; })());
  ok(others || w.ai.los(a as any, b as any), 'enemies see through the tape');
  // walking (and jumping) into it is blocked
  const start = alongX ? { x: mid.x, y: 0, z: mid.z - 1 } : { x: mid.x - 1, y: 0, z: mid.z };
  const step = alongX ? { x: 0, y: 0, z: 0.1 } : { x: 0.1, y: 0, z: 0 };
  const walk = (p: any) => { for (let k = 0; k < 20; k++) moveBody(p, 0.3, 1.8, step, [t]); return alongX ? p.z < t.min.z : p.x < t.min.x; };
  const blocked = walk({ ...start }), jumped = walk({ ...start, y: 1.1 });
  ok(blocked && jumped, 'walking or jumping through the tape is still blocked');
}
