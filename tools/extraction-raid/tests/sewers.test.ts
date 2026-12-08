// Second dungeon — Abandoned Sewers (v1.165.0): Sewer Access Note (independent of the factory note), the hidden manhole
// on the front road, the sewer cross (protected spawn, enemies in every tunnel, The Drainkeeper in his chamber,
// walkways + water the player can wade through but enemies avoid), the Drainkeeper's set, the full clear.
import { buildRaidMap, MANHOLE } from '../src/sim/mapData';
import { buildSewersMap, sewerSpec, SEWERS, waterRects, WATER_BED } from '../src/sim/sewers';
import { DUNGEONS } from '../src/sim/dungeons';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
import { isFree } from '../src/sim/physics';
import { v3 } from '../src/sim/math';
import { ITEMS } from '../src/sim/items';
import { DRAIN_DROPS, FOREMAN_DROPS, LOOT_SOURCES, STAT_RANGES } from '../src/sim/lootConfig';
import { rollFromSource } from '../src/sim/itemGen';
import { CRATES, rollCrate } from '../src/meta/crates';
import { ENEMY_TYPES } from '../src/sim/ai/enemyConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const D = DUNGEONS.sewers, F = DUNGEONS.factory;
const map = buildRaidMap();
const run = (w: World, sec: number, inp?: () => Map<number, any>) => { const ev: any[] = []; for (let t = 0; t < sec; t += SIM_DT) { w.step(SIM_DT, inp ? inp() : new Map()); ev.push(...w.drainEvents()); } return ev; };
const count = (w: World, def: string) => w.breakables.reduce((a, b) => a + b.items.filter((i) => i.def === def).length, 0) + w.ai.enemies.reduce((a, e) => a + e.loot.filter((i) => i.def === def).length, 0);

// ---- the notes: one each at most, independent streams
{
  let s1 = 0, f1 = 0, extra = 0, crate = 0, enemy = 0, notScav = 0, red = 0, sameSpot = 0;
  for (let s = 1; s <= 160; s++) {
    const w = new World(map, s * 7919);
    const n = count(w, D.clue), nf = count(w, F.clue);
    if (n) s1++; if (nf) f1++; if (n > 1 || nf > 1) extra++;
    const c = w.clues.sewers;
    if (n && !c) extra++;
    if (c?.in === 'crate') { crate++; if (w.breakables.find((b) => b.id === c.id)?.tone === 'red') red++; }
    if (c?.in === 'enemy') { enemy++; if (w.ai.byId(c.id)?.kind !== 'scavenger') notScav++; }
    if (c && w.clues.factory && c.in === w.clues.factory.in && c.id === w.clues.factory.id) sameSpot++;
  }
  ok(extra === 0, 'never more than one Sewer Access Note (or Factory note) per raid');
  ok(s1 > 70 && s1 < 125, `the sewer note is in about ${Math.round(D.clueChance * 100)} % of raids (${s1}/160)`);
  ok(f1 > 100 && f1 < 140, `the factory note still about 75 % (${f1}/160)`);
  ok(crate > 10 && enemy > 10 && red === crate && notScav === enemy, `sewer note only in red crates (${red}/${crate}) or on bandits/elites (${notScav}/${enemy}) — harder to find`);
  ok(sameSpot === 0, 'the two notes never share a crate / enemy');
  // the factory note is placed exactly as before (own stream unchanged)
  const w = new World(map, 99991);
  ok(!!w.clueAt && w.clueAt === w.clues.factory, 'clueAt = the factory note (older tools)');
  ok(!new World(buildSewersMap(), 5).clues.sewers && count(new World(buildSewersMap(), 5), D.clue) === 0, 'no note inside the sewers');
  ok(ITEMS.sewer_note.category === 'key' && ITEMS.sewer_note.shape === 'note' && ITEMS.sewer_note.rarity === 'epic', 'Sewer Access Note: a raid-only key item');
}

// ---- the manhole entrance on the front road
const E = map.entrances!.find((e) => e.dungeon === 'sewers')!;
const mid = v3(MANHOLE.x, 0, MANHOLE.z);
{
  ok(!!E && E.look === 'manhole' && map.entrances!.length >= 2, 'hidden entrances include factory + a manhole for the sewers');
  const onRoad = map.district.road.rects.some((r) => mid.x > r[0] + 1.4 && mid.x < r[2] - 1.4 && mid.z > r[1] + 1.4 && mid.z < r[3] - 1.4);
  ok(onRoad, 'the manhole is in the road (front road)');
  ok(isFree(v3(mid.x, 0.02, mid.z), 0.6, 1.8, map.boxes), 'free to stand on (no vehicle / prop there)');
  ok(!map.boxes.some((b) => b.kind !== 'hidden' && b.kind !== 'floor' && b.min.y < 2 && b.max.y > 0.05 && b.max.x > E.min.x - 1 && b.min.x < E.max.x + 1 && b.max.z > E.min.z - 1 && b.min.z < E.max.z + 1), 'no solid box within 1 m of the trigger');
  const sp = map.spawns.map((s) => Math.hypot(s.pos.x - mid.x, s.pos.z - mid.z));
  ok(Math.min(...sp) > 30, `not near a player spawn (${Math.min(...sp).toFixed(0)} m)`);
}
const atManhole = (w: World, id: number) => { const p = w.players.get(id)!; p.pos = { ...mid }; p.prevPos = { ...mid }; return p; };
{
  const w = new World(map, 41); w.addPlayer(1, 0); atManhole(w, 1); w.drainEvents();
  const ev = run(w, 8);
  ok(!ev.some((e) => String(e.type).startsWith('dungeon')), 'without the note: nothing at the manhole');
  const w2 = new World(map, 41); const p2 = w2.addPlayer(1, 0); w2.addItem(p2, F.clue, 1); atManhole(w2, 1); w2.drainEvents();
  ok(!run(w2, 8).some((e) => String(e.type).startsWith('dungeon')), 'the factory note does not open the manhole');
}
{
  const w = new World(map, 42); const p = w.addPlayer(1, 0); w.addItem(p, D.clue, 1);
  atManhole(w, 1); w.drainEvents();
  const e1 = run(w, 2);
  ok(e1.some((e) => e.type === 'dungeonStart' && e.dungeon === 'sewers' && e.duration === 5), 'with the note: 5-second countdown');
  const e2 = run(w, 3.2);
  ok(e2.some((e) => e.type === 'dungeonEnter' && e.dungeon === 'sewers') && p.status === 'dungeon' && w.usedDungeons.has('sewers'), 'after 5 s: into the sewers');
  // a second player can still use the FACTORY this raid (independent), but not the sewers
  const q = w.addPlayer(2, 1); w.addItem(q, D.clue, 1); atManhole(w, 2); w.drainEvents();
  ok(!run(w, 7).some((e) => e.type === 'dungeonEnter') && q.status === 'alive', 'only one player per raid enters the sewers');
  const fe = map.entrances!.find((e) => e.dungeon === 'factory')!;
  const r = w.addPlayer(3, 2); w.addItem(r, F.clue, 1);
  r.pos = v3((fe.min.x + fe.max.x) / 2, map.construction.building.floor1, (fe.min.z + fe.max.z) / 2); r.prevPos = { ...r.pos }; w.drainEvents();
  ok(run(w, 6).some((e) => e.type === 'dungeonEnter' && e.dungeon === 'factory' && e.player === 3), 'the factory is still open to someone else (dungeons are independent)');
}

// ---- the sewer map
const sm = buildSewersMap(), S = sewerSpec();
{
  const w = new World(sm, 7); const p = w.addPlayer(1, 0, null);
  const guards = w.ai.enemies.filter((e) => e.tag === 'sguard'), boss = w.ai.enemies.filter((e) => e.tag === 'drainkeeper');
  ok(guards.length === SEWERS.guards && boss.length === 1, `${SEWERS.guards} enemies + The Drainkeeper (${guards.length} + ${boss.length})`);
  ok(guards.length > 5, 'more enemies than the factory (slightly harder)');
  const b = boss[0];
  ok(b.name === 'The Drainkeeper' && b.kind === 'miniboss' && b.maxHp === SEWERS.bossHp && b.hp === SEWERS.bossHp && SEWERS.bossHp > ENEMY_TYPES.miniboss.hp, `The Drainkeeper: mini-boss with ${b.maxHp} HP (Foreman ${ENEMY_TYPES.miniboss.hp})`);
  ok(b.weapon.def === 'factory_hammer' && b.armor.armor?.def === 'drain_armor' && b.armor.helmet?.def === 'drain_helmet', 'he fights with the Heavy Industrial Hammer and wears his own set');
  ok(b.dropChance?.weapon === DRAIN_DROPS.hammer && b.dropChance?.armor === DRAIN_DROPS.armor && b.dropChance?.helmet === DRAIN_DROPS.helmet && FOREMAN_DROPS.hammer === 1, 'drop chances from DRAIN_DROPS (The Foreman still always drops the hammer)');
  ok(sm.extracts.length === 0 && !sm.entrances, 'no extraction zones, no entrances');
  ok(Math.hypot(p.pos.x - S.spawn.x, p.pos.z - S.spawn.z) < 0.01, 'you arrive in the maintenance pocket');
  const eye = (q: { x: number; z: number }) => v3(q.x, 1.6, q.z);
  const seen = w.ai.enemies.filter((e) => w.ai.los(eye(p.pos), eye(e.pos)));
  ok(seen.length === 0, `no enemy sees the spawn at the start (${seen.map((e) => e.name).join(',')})`);
  ok(w.ai.enemies.every((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 9), 'every enemy starts at least 9 m away');
  // the middle is dangerous: enemies in at least 3 arms + the hub
  const arm = (e: { pos: { x: number; z: number } }) => (Math.abs(e.pos.x) < 7 && Math.abs(e.pos.z) < 7 ? 'hub' : e.pos.x < -7 ? 'W' : e.pos.x > 7 ? 'E' : e.pos.z < -7 ? 'S' : 'N');
  const arms = new Set(guards.map(arm));
  ok(arms.size >= 4 && arms.has('hub'), `enemies in the intersection and the tunnels (${[...arms].join(',')})`);
  // nav: everything reachable on foot from the spawn; no enemy ever stands in the water
  const nav = w.ai.nav, sp = p.pos, water = waterRects(S);
  const unreach = [...w.ai.enemies.map((e) => [e.name, e.pos] as const), ...w.breakables.map((c) => ['crate', { x: c.pos.x + 0.9, y: 0, z: c.pos.z }] as const), ...sm.lootPoints.map((l) => ['loot', l.pos] as const)]
    .filter(([, q]) => { const s = nav.nearestWalkable(q.x, q.z, 2); return !s || !nav.connected(sp, s); });
  ok(unreach.length === 0, `every enemy, crate and loot spot reachable from the spawn${unreach.length ? ': ' + unreach.map((u) => u[0]).join(',') : ''}`);
  const inWater = (x: number, z: number) => water.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  let wet = 0;
  for (let j = 0; j < nav.nz; j++) for (let i = 0; i < nav.nx; i++) if (nav.walk[j * nav.nx + i]) { const x = nav.ox + i + 0.5, z = nav.oz + j + 0.5; if (inWater(x, z)) wet++; }
  ok(wet === 0, 'AI nav: no walkable cell in the water (enemies keep to the walkways)');
  // both walkways of every arm are joined by a bridge
  for (const [a, bb] of [[[-20, -2.8], [-20, 2.8]], [[22, -2.8], [22, 2.8]], [[-2.8, -24], [2.8, -24]], [[-2.8, 10], [2.8, 10]]] as const)
    ok(nav.connected(v3(a[0], 0, a[1]), v3(bb[0], 0, bb[1])), `walkways ${a} ↔ ${bb} joined (bridge)`);
  // v1.184.0: once he spots you the dungeon alarm is up and he leaves his chamber to hunt you
  const ch = sm.territories.drainkeeper.rect!;
  ok(b.pos.z > ch.min.z && b.pos.z < ch.max.z, 'The Drainkeeper starts in the cistern chamber');
  p.pos = v3(0, 0, 14); p.prevPos = { ...p.pos }; p.hp = p.maxHp = 1e9;
  w.ai.damage(b, p, 1, 'legs');
  run(w, 12);
  ok(Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < 4 && w.ai.hunt === p.id && b.state === 'chase', `hit: the alarm is up and he comes out after you (z ${b.pos.z.toFixed(1)})`);
  ok(w.breakables.length === 7 && w.breakables.filter((c) => c.tone === 'red').length === 3, '7 loot crates/barrels (3 red)');
}
// ---- player physics: wading into the water and back out; arrows hit the walls / ceiling
{
  const w = new World(sm, 9); const p = w.addPlayer(1, 0, null);
  p.pos = v3(-20, 0, 2.6); p.prevPos = { ...p.pos }; p.yaw = Math.PI; // face south (−z) into the channel
  let sq = 0; const fwd = () => new Map([[1, { seq: ++sq, moveX: 0, moveZ: 1, yaw: Math.PI, pitch: 0, buttons: 0, weapon: p.active } as any]]);
  run(w, 0.7, fwd);
  ok(p.pos.y < -0.2 && p.pos.z < 1.1, `walks down into the water (y ${p.pos.y.toFixed(2)}, z ${p.pos.z.toFixed(2)})`);
  run(w, 1.6, fwd);
  ok(p.pos.y > -0.05 && p.pos.z < -1.2, `and steps back up onto the other walkway (y ${p.pos.y.toFixed(2)}, z ${p.pos.z.toFixed(2)})`);
  ok(sm.boxes.some((bx) => bx.kind === 'floor' && Math.abs(bx.max.y - WATER_BED) < 1e-6), 'channel bed 0.35 m lower than the walkways');
  // walls: you can't walk out of the tunnel
  const q = w.players.get(1)!; q.pos = v3(-20, 0, -3.5); q.prevPos = { ...q.pos };
  run(w, 1.5, fwd);
  ok(q.pos.z > -4.5, `the tunnel wall stops you (z ${q.pos.z.toFixed(2)})`);
  // jumping in the tunnel: the ceiling stops you (no climbing out on top)
  const h = sm.boxes.filter((bx) => bx.kind === 'hidden' && bx.min.y > 2).length;
  ok(h >= S.floors.length, 'every room has a ceiling');
  ok(!isFree(v3(-20, 0.02, -5.2), 0.3, 1.8, sm.boxes) && !isFree(v3(0, 0.02, 41), 0.3, 1.8, sm.boxes), 'solid walls outside the tunnels and behind the chamber');
  void Btn;
}
// ---- the clear
{
  const w = new World(sm, 7); const p = w.addPlayer(1, 0, null);
  const foes = w.ai.enemies.filter((e) => e.tag === 'sguard' || e.tag === 'drainkeeper');
  for (const e of foes.slice(0, -1)) w.ai.damage(e, p, 9999, 'body');
  let ev = run(w, 0.2);
  ok(!w.clear && w.dungeonTally()!.guards === SEWERS.guards && w.dungeonTally()!.boss === 0, 'enemies down, boss alive: not cleared');
  w.ai.damage(foes[foes.length - 1], p, 99999, 'body');
  ev = run(w, 0.2);
  ok(ev.some((e) => e.type === 'dungeonCleared' && e.countdown === 0), 'all down → SEWERS CLEARED, no automatic exit');
  const t = w.raidTimeLeft; run(w, 4);
  ok(w.raidTimeLeft === t && p.status === 'alive', 'timer stopped, still looting');
  ev = run(w, 120);
  ok(p.status === 'alive', 'two minutes later: still there, nothing leaves on its own');
  ok(w.leaveDungeon(p.id) && p.status === 'extracted' && p.extractedAt === 'Abandoned Sewers', 'LEAVE NOW: extracted when the player chooses');
}
{
  const w = new World(sm, 8); const p = w.addPlayer(1, 0, null); w.raidTimeLeft = 0.5; run(w, 1);
  ok(p.status === 'mia', 'timer out = MIA (failed raid)');
}
// ---- drops over many kills: hammer sometimes, armour/helmet by chance, nothing else ever carries them
{
  let hammer = 0, armor = 0, helmet = 0; const N = 300;
  for (let s = 1; s <= N; s++) {
    const w = new World(sm, s * 31); const p = w.addPlayer(1, 0, null);
    const b = w.ai.enemies.find((e) => e.tag === 'drainkeeper')!;
    w.ai.damage(b, p, 99999, 'body'); run(w, 0.05);
    const body = w.containers.find((c: any) => c.id === b.bodyId) as any;
    const items: any[] = body?.items ?? [];
    if (items.some((i) => i.def === 'factory_hammer')) hammer++;
    if (items.some((i) => i.def === 'drain_armor')) armor++;
    if (items.some((i) => i.def === 'drain_helmet')) helmet++;
  }
  const near = (n: number, pr: number) => Math.abs(n / N - pr) < 0.09;
  ok(near(hammer, DRAIN_DROPS.hammer) && near(armor, DRAIN_DROPS.armor) && near(helmet, DRAIN_DROPS.helmet), `drops: hammer ${hammer}, armour ${armor}, helmet ${helmet} of ${N}`);
  const EX = ['drain_armor', 'drain_helmet'];
  ok(EX.every((d) => ITEMS[d].material === 'steel' && ITEMS[d].look === 'drain' && ITEMS[d].exclusive === 'drainkeeper'), 'drain set = steel, own look, exclusive');
  ok(STAT_RANGES.drain_armor === STAT_RANGES.steel_armor && STAT_RANGES.drain_helmet === STAT_RANGES.steel_helmet, 'exactly the steel stats');
  const rng = { s: 7, next() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; } };
  let bad = 0;
  for (const src of Object.keys(LOOT_SOURCES)) for (let i = 0; i < 400; i++) if (EX.includes(rollFromSource(src, rng).def)) bad++;
  for (const c of Object.keys(CRATES)) for (let i = 0; i < 200; i++) for (const it of rollCrate(c, rng)) if (EX.includes(it.def)) bad++;
  ok(bad === 0 && Object.values(ENEMY_TYPES).every((t) => t.wear.every(([d]) => !EX.includes(d))), 'no loot table, crate or enemy type gives them');
}
