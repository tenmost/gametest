import { buildRaidMap } from '../src/sim/mapData';
import { World, type PlayerState } from '../src/sim/World';
import { SIM_DT, RAID as RAID_X } from '../src/sim/config';
RAID_X.extracts = true; // these tests cover the old exits (off in the game since v1.221.0)
import { applyArmor, protectionOf } from '../src/sim/armor';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { ARMOR_LIMITS } from '../src/sim/lootConfig';
import { newStack, ITEMS } from '../src/sim/items';
import { ENEMY_SPAWN, ENEMY_TYPES, TERRITORY } from '../src/sim/ai/enemyConfig';
ENEMY_SPAWN.outdoors = true;
ENEMY_SPAWN.roadPatrols = []; // v1.180.0 road patrols are tested in patrol.test.ts // outdoor patrols are switched off in the game for now; their AI stays tested here
import type { Enemy } from '../src/sim/ai/EnemySystem';
import { worth } from './lootWorth';
let seq = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
const d2 = (a: any, b: any) => Math.hypot(a.x - b.x, a.z - b.z);
function setup(seed = 1, keep?: (e: Enemy) => boolean) {
  const w = new World(map, seed);
  const p = w.addPlayer(1, 1);
  if (keep) w.ai.enemies = w.ai.enemies.filter(keep);
  const run = (sec: number, c: any = {}, each?: () => void) => {
    for (let i = 0; i < Math.round(sec / SIM_DT); i++) {
      w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0, weapon: p.active, ...c }]]));
      each?.();
    }
  };
  const put = (x: number, z: number) => { p.pos = { x, y: 0, z }; p.prevPos = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 }; };
  return { w, p, run, put };
}
const tp = (e: Enemy, x: number, z: number) => { e.pos = { x, y: 0, z }; e.prevPos = { ...e.pos }; e.home = { ...e.pos }; };

// ---------- Armour ----------
{
  const rng = makeRng(3);
  const slots = { helmet: rollItem('steel_helmet', 'rare', rng), armor: rollItem('leather_armor', 'rare', rng) };
  const pBody = protectionOf(slots.armor, 'projectile', 0), mBody = protectionOf(slots.armor, 'melee', 0);
  const dur0 = slots.armor.dur!;
  const r1 = applyArmor(slots, 'body', 50, 'projectile');
  ok(r1.damage === Math.round(50 * (1 - pBody)) && slots.armor.dur! < dur0, `body armour absorbs ${(pBody * 100).toFixed(0)}% of an arrow (50 → ${r1.damage}), loses durability (${dur0} → ${slots.armor.dur})`);
  ok(mBody !== pBody, `projectile vs melee protection differ (${(pBody * 100).toFixed(0)}% / ${(mBody * 100).toFixed(0)}%)`);
  ok(protectionOf(slots.armor, 'projectile', 0.5) < pBody, 'armour penetration lowers protection');
  ok(applyArmor(slots, 'legs', 50).damage === 50, 'legs are never protected');
  const h = applyArmor(slots, 'head', 40); ok(h.damage < 40, `helmet protects head (40 → ${h.damage})`);
  slots.armor.dur = 1; const br = applyArmor(slots, 'body', 50); ok(br.broke && slots.armor.dur === 0, 'armour breaks when durability runs out');
  const brokenP = protectionOf(slots.armor, 'projectile', 0);
  ok(Math.abs(brokenP - pBody * ARMOR_LIMITS.brokenEfficiency) < 1e-9, `broken armour gives reduced protection (${(brokenP * 100).toFixed(1)}%)`);
  const god = rollItem('steel_armor', 'legendary', rng); god.stats!.reduction = 0.9; god.stats!.projProt = 0.5;
  ok(protectionOf(god, 'projectile', 0) <= ARMOR_LIMITS.maxTotalReduction, 'protection is capped (no invulnerability)');
  ok(ITEMS.heavy_plate.armor!.protection > ITEMS.plate_carrier.armor!.protection && ITEMS.plate_carrier.armor!.protection > ITEMS.vest.armor!.protection, 'heavy > medium > light protection');
}

// ---------- Spawning ----------
for (const seed of [1, 2, 3]) {
  const w = new World(map, seed);
  const c = (k: string) => w.ai.enemies.filter((e) => e.kind === k).length;
  const spawnOk = w.ai.enemies.filter((e) => e.area !== 'petrol' && e.area !== 'depot1').every((e) => map.spawns.every((s) => d2(s.pos, e.pos) >= ENEMY_SPAWN.minDistFromPlayerSpawn));
  const extractOk = w.ai.enemies.every((e) => map.extracts.every((x) => !(e.pos.x > x.min.x - 6 && e.pos.x < x.max.x + 6 && e.pos.z > x.min.z - 6 && e.pos.z < x.max.z + 6)));
  ok(c('scavenger') === 10 + ENEMY_SPAWN.crashScavengers + ENEMY_SPAWN.garageScavengers + ENEMY_SPAWN.constructionScavengers && c('bandit') === ENEMY_SPAWN.bandits + ENEMY_SPAWN.storageBandits + ENEMY_SPAWN.garageGuards + ENEMY_SPAWN.militaryGuards + ENEMY_SPAWN.militarySentries && c('elite') === 4 && c('boss') === 1 && c('miniboss') <= 5, `seed ${seed}: 10 scav + ${ENEMY_SPAWN.crashScavengers} at the crash site, ${ENEMY_SPAWN.bandits}+${ENEMY_SPAWN.storageBandits} bandits, 4 elites, boss, ${c('miniboss')} mini-boss(es)`);
  ok(spawnOk && extractOk, `seed ${seed}: no enemy within 35 m of a player spawn or in an extraction zone`);
}
{
  const a = new World(map, 11).ai.enemies.filter((e) => e.kind === 'scavenger').map((e) => `${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join();
  const b = new World(map, 12).ai.enemies.filter((e) => e.kind === 'scavenger').map((e) => `${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join();
  ok(a !== b, 'regular enemy positions differ between raids');
  let minis = 0; for (let s = 0; s < 40; s++) minis += new World(map, 100 + s).ai.enemies.filter((e) => e.kind === 'miniboss').length;
  const gm = (s: number) => new World(map, 100 + s).ai.enemies.filter((e) => e.kind === 'miniboss');
  ok(minis === 160 && [0, 1, 2].every((s) => gm(s).map((e) => `${e.area}:${e.name}`).sort().join() === 'depot1:The Mason,garage:The Mechanic,military:The Commander,petrol:The Scrap King'),
    `four mini-bosses every raid: The Mechanic, The Commander, The Scrap King (petrol shop) + The Mason (Warehouse 1) (${minis} in 40 raids)`);
  const boss = new World(map, 5).ai.enemies.find((e) => e.kind === 'boss')!;
  ok(d2(boss.pos, map.territories.market.center) < 5, 'main boss spawns in the boss chamber');
}

// ---------- Sight: walls block, awareness takes time ----------
{
  const { w, p, run, put } = setup(1, (e) => e.kind === 'scavenger');
  const e = w.ai.enemies[0];
  tp(e, 0, 40); e.yaw = Math.PI; e.state = 'guard'; e.homeYaw = Math.PI; // facing south
  put(0, 25); // 15 m in front, open ground?
  const openLos = w.ai.los({ x: 0, y: 1.6, z: 40 }, { x: 0, y: 1.6, z: 25 });
  run(0.15);
  ok(openLos && e.state !== 'chase', 'player in view is not detected instantly');
  run(2.5);
  ok(e.state === 'chase' && e.target === 1, `detected after a short time in plain view (${e.state})`);
}
{
  const { w } = setup(1);
  const m = map.areas.find((a) => a.name === 'Main market')!;
  const inside = { x: 0, y: 1.6, z: 2 }, outside = { x: 0, y: 1.6, z: m.max.z + 6 };
  ok(!w.ai.los(inside, { x: m.min.x - 6, y: 1.6, z: 2 + 7 }) || !w.ai.los(inside, outside), 'walls block line of sight');
}
{
  // Player hidden behind a wall right next to an enemy is not seen.
  const { w, p, run, put } = setup(2, (e) => e.kind === 'scavenger');
  const e = w.ai.enemies[0];
  const wh = map.areas.find((a) => a.name === 'Main market')!;
  tp(e, wh.min.x - 3, (wh.min.z + wh.max.z) / 2 + 3); e.state = 'guard'; e.yaw = Math.PI / 2; e.homeYaw = e.yaw; // facing the wall (east)
  put(wh.min.x + 3, (wh.min.z + wh.max.z) / 2 + 3); // inside the warehouse, 6 m away through the wall
  run(4, { crouch: 0 });
  ok(e.state !== 'chase', `enemy does not see through walls (state ${e.state})`);
}

// ---------- Hearing ---------- (open field east of Warehouse 2)
{
  const { w, p, run, put } = setup(3, (e) => e.kind === 'scavenger');
  const e = w.ai.enemies[0];
  tp(e, 0, 53); e.state = 'guard'; e.yaw = 0; e.homeYaw = 0; // facing north
  put(0, 43); // 10 m behind it
  run(1.5, { moveZ: 1, moveX: 0.01, buttons: 8, yaw: Math.PI / 2 }); // sprint sideways (east) behind it
  ok((e.state === 'investigate' && !!e.investigate) || e.state === 'chase', `sprinting behind an enemy makes it react — investigate, or chase once it turns and sees you in the open (${e.state})`);
  const { w: w2, p: p2, run: run2, put: put2 } = setup(3, (x) => x.kind === 'scavenger');
  const e2 = w2.ai.enemies[0];
  tp(e2, 0, 53); e2.state = 'guard'; e2.yaw = 0; e2.homeYaw = 0;
  put2(0, 43);
  run2(1.5, { moveZ: 1, crouch: 1, buttons: 4, yaw: Math.PI / 2 });
  ok(e2.state === 'guard', 'crouch-walking behind it stays silent');
  // Arrow impact distraction: the enemy goes to where the arrow lands, not to the shooter.
  w2.noise({ x: 6, y: 0, z: 59 }, 11, 1);
  ok(e2.state === 'investigate' && d2(e2.investigate!, { x: 6, z: 59 }) < 3, 'enemy investigates the sound position (arrow impact), not the player');
}

// ---------- Chase, attack, armour on the player ----------
{
  const { w, p, run, put } = setup(4, (e) => e.kind === 'scavenger');
  const e = w.ai.enemies[0];
  w.ai.equipWeapon(e, rollItem('axe', 'common', makeRng(1)));
  tp(e, 0, 53); e.state = 'guard'; e.yaw = Math.PI; e.homeYaw = Math.PI;
  put(0, 45);
  let hits = 0; const hp0 = p.hp;
  run(8, {}, () => { for (const ev of w.events) if (ev.type === 'playerHit') hits++; w.events = w.events.filter((x) => x.type !== 'playerHit'); });
  ok(hits > 0 && p.hp < hp0, `scavenger chases and hits the player (${hits} hits, HP ${p.hp})`);
  // Same with body armour: less damage.
  const a = setup(4, (x) => x.kind === 'scavenger');
  a.p.inv.equip.armor = rollItem('steel_armor', 'rare', makeRng(2));
  const ea = a.w.ai.enemies[0]; a.w.ai.equipWeapon(ea, rollItem('axe', 'common', makeRng(1))); tp(ea, 0, 53); ea.state = 'guard'; ea.yaw = Math.PI; ea.homeYaw = Math.PI;
  a.put(0, 45);
  let absorbed = 0; a.run(8, {}, () => { for (const ev of a.w.events) if (ev.type === 'playerHit') absorbed += ev.absorbed; a.w.events = []; });
  ok(absorbed > 0 && a.p.inv.equip.armor!.dur! < a.p.inv.equip.armor!.stats!.durability, `player armour absorbs enemy hits (${absorbed} absorbed, durability ${a.p.inv.equip.armor!.dur!.toFixed(0)} / ${a.p.inv.equip.armor!.stats!.durability})`);
}
{
  // Bandit shoots arrows from range.
  const { w, p, run, put } = setup(5, (e) => e.kind === 'bandit');
  const e = w.ai.enemies[0]; tp(e, 0, 45); e.state = 'guard'; e.yaw = Math.PI; e.homeYaw = Math.PI; e.route = [];
  w.ai.equipWeapon(e, rollItem('bow', 'common', makeRng(1)));
  put(0, 28);
  let fired = 0; run(8, {}, () => { fired = Math.max(fired, w.arrows.filter((a) => a.owner === e.id).length); });
  ok(fired > 0 && p.hp < 100, `bandit shoots from range (HP ${p.hp})`);
  ok(d2(e.pos, p.pos) > 6, `bandit keeps its distance (${d2(e.pos, p.pos).toFixed(1)} m)`);
}

// ---------- Losing track and returning ----------
{
  const { w, p, run, put } = setup(6, (e) => e.kind === 'scavenger');
  const e = w.ai.enemies[0]; w.ai.equipWeapon(e, rollItem('axe', 'common', makeRng(1))); tp(e, 0, 40); e.state = 'guard'; e.yaw = Math.PI; e.homeYaw = Math.PI; e.route = [];
  put(0, 30); run(3);
  ok(e.state === 'chase', 'chasing');
  put(0, -17); // vanish far away inside the main warehouse's shop
  run(35);
  ok(e.state === 'guard' && d2(e.pos, e.home) < 2, `loses track, searches, returns to its post (${e.state}, ${d2(e.pos, e.home).toFixed(1)} m from home)`);
}

// ---------- Boss territory ----------
{
  const { w, p, run, put } = setup(7, (e) => e.kind === 'boss');
  const b = w.ai.enemies[0], c = map.territories.market.center;
  tp(b, 12.8, 11.2); // his anchor (the random spawn spot moves when the raid's random draws change)
  put(b.pos.x + 5, b.pos.z); b.yaw = Math.PI / 2; b.homeYaw = b.yaw; b.state = 'guard'; run(3);
  ok(b.state === 'chase', 'boss engages a player in his chamber');
  let maxOut = 0;
  // Player runs far south out of the market.
  for (let i = 0; i < 40; i++) { put(c.x + 2, c.z - 18 - i * 1.5); run(0.25, {}, () => { maxOut = Math.max(maxOut, d2(b.pos, c)); }); if (p.status !== 'alive') break; }
  p.hp = 100; p.status = 'alive';
  run(15, {}, () => { maxOut = Math.max(maxOut, d2(b.pos, c)); });
  ok(maxOut <= TERRITORY.bossRadius + 1, `boss never leaves its territory (max ${maxOut.toFixed(1)} m of ${TERRITORY.bossRadius})`);
  ok(b.state !== 'chase', `boss disengages when the player escapes (${b.state})`);
}
{
  // Anti-cheese: hit from beyond its reach → retreats to cover and heals.
  const { w, p, run, put } = setup(8, (e) => e.kind === 'boss');
  const b = w.ai.enemies[0], c = map.territories.market.center;
  put(c.x, c.z - 45); // outside territory, beyond crossbow range
  (w as any).damage(1, b.id, 60, 'legs', 'bow');
  ok(b.state === 'retreat', `boss hit from outside its territory falls back (${b.state})`);
  const hpAfter = b.hp;
  run(12);
  ok(b.hp > hpAfter, `boss regenerates out of combat (${hpAfter} → ${b.hp.toFixed(0)})`);
}

// ---------- Telegraphed boss attacks ----------
{
  const { w, p, run, put } = setup(9, (e) => e.kind === 'boss');
  const b = w.ai.enemies[0];
  b.state = 'chase'; b.target = 1; b.seesTarget = true; b.awareness = 1.2; b.lastSeen = 0; b.yaw = Math.PI / 2;
  put(b.pos.x + 2.5, b.pos.z); b.lastKnown = { ...p.pos };
  b.cds = { volley: 1e9, charge: 1e9, weapon: 1e9 }; // force the slam (whatever weapon this raid's boss carries)
  let waited = 0; while (!b.attack && waited < 1.5) { run(0.05); waited += 0.05; }
  const slam = b.attack?.def.id === 'slam';
  ok(slam && p.hp === 100 && b.attack!.def.windup >= 0.9, `slam has a visible ${b.attack?.def.windup}s windup before damage`);
  put(b.pos.x + 9, b.pos.z); run(1.2); // step out of the ring during the windup
  ok(p.hp === 100, 'moving out of the ring during the windup avoids the slam');
}
{
  // Pick a raid where the boss has an open 10 m lane (the chamber's crates block some directions).
  let S: ReturnType<typeof setup> | null = null, dirs: number[][] = [];
  for (let seed = 10; seed < 40 && !dirs.length; seed++) {
    S = setup(seed, (e) => e.kind === 'boss'); const bb = S.w.ai.enemies[0], nv = (S.w.ai as any).nav;
    dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => nv.lineWalkable(bb.pos, { x: bb.pos.x + dx * 10, y: 0, z: bb.pos.z + dz * 10 }));
  }
  const { w, p, run, put } = S!;
  const b = w.ai.enemies[0];
  const [dx, dz] = dirs[0];
  b.state = 'chase'; b.target = 1; b.seesTarget = true; b.awareness = 1.2; b.cds = { volley: 1e9, slam: 1e9, weapon: 1e9 }; b.lastSeen = 0; b.yaw = Math.atan2(dx, dz);
  put(b.pos.x + dx * 10, b.pos.z + dz * 10);
  let waited = 0; while (!b.attack && waited < 1.5) { run(0.05); waited += 0.05; }
  const charging = b.attack?.def.id === 'charge';
  run(0.5); // aim locks at 70% of the windup
  put(b.pos.x + dx * 10 + dz * 6, b.pos.z + dz * 10 + dx * 6); // sidestep after the lock
  let stunned = false; run(3, {}, () => { if (b.stunT > 0) stunned = true; });
  ok(charging, 'boss starts a charge at mid range');
  ok(p.hp === 100 || stunned, `sidestepping the charge avoids it${stunned ? ' (boss hit a wall and is stunned)' : ''}`);
}

// ---------- Extraction zones off-limits ----------
{
  const { w, p, run, put } = setup(11, (e) => e.kind === 'scavenger' || e.kind === 'bandit');
  const ex = w.allowedExtracts(p)[0];
  for (const e of w.ai.enemies.slice(0, 4)) { tp(e, ex.max.x + 10, ex.min.z - 6); e.state = 'chase'; e.target = 1; e.awareness = 1.2; e.lastSeen = 0; }
  put((ex.min.x + ex.max.x) / 2, (ex.min.z + ex.max.z) / 2);
  let inside = false;
  run(10, {}, () => { for (const e of w.ai.enemies) if (e.pos.x > ex.min.x && e.pos.x < ex.max.x && e.pos.z > ex.min.z && e.pos.z < ex.max.z) inside = true; });
  ok(!inside, 'enemies never enter extraction zones');
}

// ---------- Bodies and loot ----------
{
  const { w, p } = setup(12);
  const kinds = ['scavenger', 'bandit', 'elite', 'boss'];
  const value = (items: any[]) => items.reduce((a, s) => a + worth(s.def) * s.qty, 0);
  const avg: Record<string, number> = {};
  for (const k of kinds) {
    let tot = 0, n = 0;
    for (let s = 0; s < 30; s++) { const ww = new World(map, 500 + s); for (const e of ww.ai.enemies.filter((x) => x.kind === k)) { tot += value(e.loot); n++; } }
    avg[k] = tot / Math.max(1, n);
  }
  ok(avg.scavenger < avg.bandit && avg.bandit < avg.elite && avg.elite < avg.boss, `loot value rises with enemy tier: ${kinds.map((k) => `${k} $${avg[k].toFixed(0)}`).join(', ')}`);
  let keys = 0; for (let s = 0; s < 40; s++) keys += new World(map, 900 + s).ai.enemies.find((e) => e.kind === 'boss')!.loot.filter((i) => i.def === 'bunker_key').length;
  ok(keys > 8 && keys < 32, `boss sometimes carries an extraction key (${keys}/40 raids)`);
  const e = w.ai.enemies.find((x) => x.kind === 'elite')!;
  e.wornDrop = 1; // force worn-gear drop for this check
  const worn = e.armor.armor ?? e.armor.helmet!;
  for (let i = 0; i < 20 && e.state !== 'dead'; i++) (w as any).damage(1, e.id, 40, 'legs', 'axe');
  const body = w.containers.find((c) => c.kind === 'body');
  ok(e.state === 'dead' && !!body && body.items.some((i) => i.uid === worn.uid && i.dur === worn.dur && i.dur! > 0), 'dead enemy leaves a searchable body with its worn armour (durability kept)');
  put2(w, p, body!.pos.x + 0.6, body!.pos.z);
  const n0 = w.loot.length;
  w.inventoryAction; // (interaction goes through the normal Interact button)
  for (let i = 0; i < 3; i++) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: -Math.PI / 2, pitch: 0.6, buttons: 16, weapon: p.active }]]));
  ok(body!.opened && w.loot.length > n0, 'searching the body spills its loot');
}
function put2(w: World, p: PlayerState, x: number, z: number) { p.pos = { x, y: 0, z }; p.prevPos = { ...p.pos }; }

// ---------- Performance / LOD ----------
{
  const { w, p, run, put } = setup(13);
  put(map.spawns[1].pos.x, map.spawns[1].pos.z);
  const t0 = performance.now(); w.ai.stats.thinks = 0;
  run(20);
  const ms = (performance.now() - t0) / (20 / SIM_DT);
  const per = w.ai.stats.thinks / w.ai.enemies.length / 20;
  ok(ms < 2, `simulation with ${w.ai.enemies.length} enemies: ${ms.toFixed(3)} ms per tick`);
  ok(per < 3, `distant enemies think rarely (avg ${per.toFixed(2)} thinks/s per enemy, near ones 10/s)`);
}
