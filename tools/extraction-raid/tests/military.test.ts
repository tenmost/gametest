// Military outpost (north-west corner, Dec 2026): extraction A on the helipad inside, solid fence, controlled gate,
// accessible command building, two guard towers with walkable stairs + a sentry on each that spots and shoots.
import { buildRaidMap, inTerritory } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { ENEMY_SPAWN } from '../src/sim/ai/enemyConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), M = map.military;
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
const run = (w: World, secs: number, f: (t: number) => ReturnType<typeof cmd>) => { for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, f(t)]])); };
const yawTo = (dx: number, dz: number) => Math.atan2(dx, dz);
const quiet = (seed = 3) => { const w = new World(map, seed); w.ai.enemies.length = 0; return w; };
const walkTo = (w: World, p: any, tx: number, tz: number, secs: number) => run(w, secs, () => cmd(yawTo(tx - p.pos.x, tz - p.pos.z), Math.hypot(tx - p.pos.x, tz - p.pos.z) > 0.25 ? 1 : 0));

// extraction A is gone (Dainis, v1.99.1): a two-storey concrete building stands there
ok(!map.extracts.some((e) => e.id === 'A') && !map.boxes.some((b) => b.kind === 'extractWall' && b.min.x < -30 && b.min.z > 50), 'extraction A is deleted, its walls too');

// the fence is solid: too high to jump, blocks sight
{ const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(-70, 0, 11); p.prevPos = { ...p.pos };
  run(w, 4, (t) => cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0));
  ok(p.pos.z < M.yard[1], `can't walk or jump through the fence (z ${p.pos.z.toFixed(2)})`);
  ok(!w.ai.los(v3(-70, 1.6, 10), v3(-70, 1.6, 20)) && !w.ai.los(v3(-35, 1.6, 40), v3(-50, 1.6, 40)), 'the fence blocks line of sight'); }

// in through the main gate, to the command building door and inside; out through the back gap
{ const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(-59, 0, 4); p.prevPos = { ...p.pos };
  walkTo(w, p, -56.8, 8.2, 3); walkTo(w, p, -57.4, 12.4, 3); walkTo(w, p, -59, 20, 4); ok(p.pos.z > 18, `in through the main gate (z ${p.pos.z.toFixed(1)})`);
  walkTo(w, p, -51.2, 40, 9); walkTo(w, p, -51.2, 46, 4); ok(p.pos.z > 45 && p.pos.x > -52.3 && p.pos.x < -50.1, `into the command building (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
  const w2 = quiet(); const q = w2.addPlayer(1)!; q.pos = v3(-57, 0, 66); q.prevPos = { ...q.pos };
  run(w2, 4, (t) => cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0)); ok(q.pos.z < M.yard[3], `the back side is closed now (z ${q.pos.z.toFixed(1)})`);
  // the closed boom over the west part of the gate: can't walk, jump or duck through it
  const w3 = quiet(); const b = w3.addPlayer(1)!; b.pos = v3(-60.6, 0, 9); b.prevPos = { ...b.pos };
  run(w3, 4, (t) => cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0)); ok(b.pos.z < M.gate.z, `the closed boom blocks (z ${b.pos.z.toFixed(2)})`);
  const w4 = quiet(); const c = w4.addPlayer(1)!; c.pos = v3(-60.6, 0, 9); c.prevPos = { ...c.pos };
  run(w4, 4, () => cmd(0, 1, 4)); ok(c.pos.z < M.gate.z, `... crouching under it doesn't work either (z ${c.pos.z.toFixed(2)})`); }
ok(M.towers.length === 3 && M.towers.filter((t) => t.crew).length === 2, 'three towers, the north one has no sentry');

// towers: no stairs any more — you can't get up; you can walk under them
for (const t of M.towers) {
  const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(t.x + (t.x < -60 ? 3 : -3), 0, t.z + (t.z < 40 ? 3 : -3)); p.prevPos = { ...p.pos }; // start on the yard side
  run(w, 6, (tt) => cmd(yawTo(t.x - p.pos.x, t.z - p.pos.z), 1, Math.round(tt / SIM_DT) % 2 ? 2 : 0));
  ok(p.pos.y < 1.2, `tower (${t.x}, ${t.z}): no stairs, can't get up (y ${p.pos.y.toFixed(2)})`);
  ok(isFree(v3(t.x, 0.02, t.z), 0.3, 1.8, map.boxes), '... and you can walk under it');
}
// the concrete building: in through the garage bay, past the minibus, up the stairs, onto the balcony
{ const H = M.hq, w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(-65, 0, 49); p.prevPos = { ...p.pos };
  walkTo(w, p, -65, 55.5, 4); ok(p.pos.z > 54.5, `in through the garage bay (z ${p.pos.z.toFixed(1)})`);
  ok(map.boxes.some((b) => b.min.x < H.van.x && b.max.x > H.van.x && b.min.z < H.van.z && b.max.z > H.van.z), 'a minibus is parked inside');
  walkTo(w, p, -72.5, 57.6, 5); walkTo(w, p, -74.1, 57.9, 3); walkTo(w, p, -74.1, 66.0, 6);
  ok(Math.abs(p.pos.y - H.slab) < 0.05, `up the stairs to the first floor (y ${p.pos.y.toFixed(2)})`);
  walkTo(w, p, -70, 65.5, 3); walkTo(w, p, -67.6, 56, 6); walkTo(w, p, -67.6, 52.4, 3);
  ok(Math.abs(p.pos.y - H.slab) < 0.05 && p.pos.z < H.z0, `out onto the balcony (${p.pos.z.toFixed(1)}, y ${p.pos.y.toFixed(2)})`);
  walkTo(w, p, -67.6, 49, 2); ok(p.pos.z > H.balcony[1] - 0.1 && p.pos.y > 4, '... the balcony railing holds you');
  ok(map.containers.filter((c) => c.pos.x > H.x0 && c.pos.x < H.x1 && c.pos.z > H.z0 && c.pos.z < H.z1).length >= 3
    && map.lootPoints.some((l) => l.pos.y > H.slab - 0.01 && l.pos.x > H.x0 && l.pos.x < H.x1 && l.pos.z > H.z0 && l.pos.z < H.z1 && l.tier === 'high'), 'loot boxes by the minibus + high-tier loot upstairs');
  const w2 = quiet(); const q = w2.addPlayer(1)!; q.pos = v3(-58, 0, 64.7); q.prevPos = { ...q.pos }; walkTo(w2, q, -62, 64.7, 3);
  ok(q.pos.x < -60, `side door on the east wall (x ${q.pos.x.toFixed(1)})`);
}
ok(M.trucks.length === 2, 'two military trucks in the yard');
// enemies: ground guards in the yard + one sentry per tower platform with a ranged weapon
for (const seed of [1, 2, 3]) {
  const w = new World(map, seed), es = w.ai.enemies.filter((e) => e.area === 'military');
  const sentries = es.filter((e) => e.post), ground = es.filter((e) => !e.post && e.kind !== 'miniboss');
  const cmd = es.filter((e) => e.kind === 'miniboss');
  ok(sentries.length === ENEMY_SPAWN.militarySentries && ground.length === ENEMY_SPAWN.militaryGuards && sentries.every((e) => M.towers.some((t) => Math.abs(e.pos.y - t.deck) < 0.01 && Math.hypot(e.pos.x - t.x, e.pos.z - t.z) < 0.1) && w.ai.isRanged(e))
    && ground.every((e) => inTerritory(map.territories.military, e.pos)) && cmd.length === 1 && cmd[0].name === 'The Commander' && inTerritory(map.territories.military, cmd[0].pos),
    `seed ${seed}: ${ground.length} guards in the yard + ${sentries.length} armed tower sentries + The Commander`);
}
// a sentry spots a player in the yard and shoots; he never leaves his platform
{ const w = new World(map, 5); const s = w.ai.enemies.find((e) => e.post)!; w.ai.enemies = [s];
  const p = w.addPlayer(1)!; p.pos = v3(-57, 0, 22); p.prevPos = { ...p.pos };
  let shots = 0; const start = { ...s.pos };
  run(w, 10, () => { for (const ev of w.events) if (ev.type === 'enemyWindup') shots++; if (p.hp < 40) p.hp = 100; return cmd(0, 0); });
  ok(shots > 0 && Math.hypot(s.pos.x - start.x, s.pos.z - start.z) < 0.01 && Math.abs(s.pos.y - start.y) < 0.01, `tower sentry shoots at a player in the yard (${shots} attacks) and stays on his platform`);
  // a player on the platform can hit him (arrow from the yard reaches his hitbox)
  ok(w.ai.hitboxes(s)[1].min.y > 4.4, 'his hitboxes are up on the platform');
}
// the command building holds the best loot
ok(map.containers.filter((c) => c.tier === 'high' && c.pos.x > M.post.x0 && c.pos.x < M.post.x1 && c.pos.z > M.post.z0 && c.pos.z < M.post.z1).length >= 2
  && map.lootPoints.filter((l) => l.tier === 'high' && l.pos.x > M.post.x0 && l.pos.x < M.post.x1 && l.pos.z > M.post.z0 && l.pos.z < M.post.z1).length >= 3, 'high-tier loot + 2 high-tier boxes in the command building');
// nothing of the outpost leaks outside its corner (roads, other areas untouched)
ok(M.boxes.every((b) => b.min.x >= -82 && b.max.x <= -38 && b.min.z >= 7 && b.max.z <= 76), 'everything stays in the north-west corner');
// guards can walk around the yard (nav)
{ const w = new World(map, 3); const bad = [[-59, 33], [-66.5, 47.5], [-48.5, 41], [-65.5, 50], [-51.2, 48], [-65, 56]].filter(([x, z]) => !w.ai.nav.findPath(v3(-59, 0, 20), v3(x, 0, z), 6000));
  ok(!bad.length, JSON.stringify(bad) + ' AI can path from the gate to the yard, the concrete building garage and the command building'); }
