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

// extraction A is inside the compound, on the helipad
{ const A = map.extracts.find((e) => e.id === 'A')!;
  ok(A.type === 'standard' && A.min.x >= M.pad[0] && A.max.x <= M.pad[2] && A.min.z >= M.pad[1] && A.max.z <= M.pad[3], 'extraction A sits on the helipad inside the outpost');
  ok(!map.boxes.some((b) => b.kind === 'extractWall' && b.min.x < -30 && b.min.z > 50), "A's old walls are gone"); }

// the fence is solid: too high to jump, blocks sight
{ const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(-70, 0, 11); p.prevPos = { ...p.pos };
  run(w, 4, (t) => cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 1 << 2 : 0));
  ok(p.pos.z < M.yard[1], `can't walk or jump through the fence (z ${p.pos.z.toFixed(2)})`);
  ok(!w.ai.los(v3(-70, 1.6, 10), v3(-70, 1.6, 20)) && !w.ai.los(v3(-35, 1.6, 40), v3(-50, 1.6, 40)), 'the fence blocks line of sight'); }

// in through the main gate, to the command building door and inside; out through the back gap
{ const w = quiet(); const p = w.addPlayer(1)!; p.pos = v3(-59, 0, 4); p.prevPos = { ...p.pos };
  walkTo(w, p, -56.8, 8.2, 3); walkTo(w, p, -57.4, 12.4, 3); walkTo(w, p, -59, 20, 4); ok(p.pos.z > 18, `in through the main gate (z ${p.pos.z.toFixed(1)})`);
  walkTo(w, p, -51.2, 40, 9); walkTo(w, p, -51.2, 46, 4); ok(p.pos.z > 45 && p.pos.x > -52.3 && p.pos.x < -50.1, `into the command building (${p.pos.x.toFixed(1)}, ${p.pos.z.toFixed(1)})`);
  const w2 = quiet(); const q = w2.addPlayer(1)!; q.pos = v3(-57, 0, 66); q.prevPos = { ...q.pos };
  walkTo(w2, q, -56.4, 68.6, 3); walkTo(w2, q, -56.5, 70.6, 2); walkTo(w2, q, -57, 76, 3); ok(q.pos.z > 73.5, `out through the narrow back gap (z ${q.pos.z.toFixed(1)})`); }

// both towers: climb the stairs onto the platform; you can walk under the platform; the railing stops you walking off
for (const t of M.towers) {
  const w = quiet(); const p = w.addPlayer(1)!;
  const far = t.half + t.stair.n * t.stair.tread + 1.2;
  p.pos = v3(t.x + t.stair.dx * far, 0, t.z + t.stair.dz * far); p.prevPos = { ...p.pos };
  walkTo(w, p, t.x, t.z, 8);
  ok(Math.abs(p.pos.y - t.deck) < 0.05 && Math.hypot(p.pos.x - t.x, p.pos.z - t.z) < 0.6, `tower (${t.x}, ${t.z}): up the stairs onto the platform (y ${p.pos.y.toFixed(2)})`);
  walkTo(w, p, t.x - t.stair.dx * 5, t.z - t.stair.dz * 5, 3);
  ok(Math.abs(p.pos.y - t.deck) < 0.05, `... the railing keeps you on the platform (y ${p.pos.y.toFixed(2)})`);
  ok(isFree(v3(t.x, 0.02, t.z), 0.3, 1.8, map.boxes), '... and you can walk under it');
}

// enemies: ground guards in the yard + one sentry per tower platform with a ranged weapon
for (const seed of [1, 2, 3]) {
  const w = new World(map, seed), es = w.ai.enemies.filter((e) => e.area === 'military');
  const sentries = es.filter((e) => e.post), ground = es.filter((e) => !e.post);
  ok(sentries.length === ENEMY_SPAWN.militarySentries && ground.length === ENEMY_SPAWN.militaryGuards && sentries.every((e) => M.towers.some((t) => Math.abs(e.pos.y - t.deck) < 0.01 && Math.hypot(e.pos.x - t.x, e.pos.z - t.z) < 0.1) && w.ai.isRanged(e))
    && ground.every((e) => inTerritory(map.territories.military, e.pos)), `seed ${seed}: ${ground.length} guards in the yard + ${sentries.length} armed tower sentries`);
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
{ const w = new World(map, 3); const bad = [[-59, 33], [-66.5, 47.5], [-48.5, 41], [-65.5, 50], [-51.2, 48]].filter(([x, z]) => !w.ai.nav.findPath(v3(-59, 0, 20), v3(x, 0, z), 6000));
  ok(!bad.length, JSON.stringify(bad) + ' AI can path from the gate to the yard, next to the helipad and into the command building'); }
