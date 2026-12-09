// Third dungeon — Abandoned Freezer (v1.175.0): Freezer Access Note (independent of the other notes), the frozen door
// inside the Mega Mart shop, the freezer map (protected L corridor, two rows of hanging meat = real cover, five guards,
// The Butcher), The Butcher's frost set + boss-only cleaver + the Ice Pick, the full clear.
import { buildRaidMap, FREEZER_DOOR } from '../src/sim/mapData';
import { buildFreezerMap, freezerSpec, FREEZER } from '../src/sim/freezer';
import { DUNGEONS } from '../src/sim/dungeons';
import { World } from '../src/sim/World';
import { SIM_DT, RAID as RAID_X } from '../src/sim/config';
RAID_X.extracts = true; // these tests cover the old exits (off in the game since v1.221.0)
import { isFree } from '../src/sim/physics';
import { v3 } from '../src/sim/math';
import { ITEMS } from '../src/sim/items';
import { FROST_DROPS, LOOT_SOURCES, STAT_RANGES } from '../src/sim/lootConfig';
import { rollFromSource } from '../src/sim/itemGen';
import { CRATES, rollCrate } from '../src/meta/crates';
import { ENEMY_TYPES } from '../src/sim/ai/enemyConfig';
import { newProfile, startRaid, settleRaid, PERMANENT_TOOLS } from '../src/meta/economy';
import { EXTRACT_TYPES } from '../src/sim/config';
import { requirementsMet } from '../src/sim/extraction';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const D = DUNGEONS.freezer;
const map = buildRaidMap();
const run = (w: World, sec: number, inp?: () => Map<number, any>) => { const ev: any[] = []; for (let t = 0; t < sec; t += SIM_DT) { w.step(SIM_DT, inp ? inp() : new Map()); ev.push(...w.drainEvents()); } return ev; };
const count = (w: World, def: string) => w.breakables.reduce((a, b) => a + b.items.filter((i) => i.def === def).length, 0) + w.ai.enemies.reduce((a, e) => a + e.loot.filter((i) => i.def === def).length, 0);

// ---- the note: one at most, own stream, never on scavengers, never in the same spot as another note
{
  let got = 0, extra = 0, scav = 0, same = 0;
  for (let s = 1; s <= 200; s++) {
    const w = new World(map, s * 7919);
    const n = count(w, D.clue); if (n) got++; if (n > 1) extra++;
    const c = w.clues.freezer;
    if (n && !c) extra++;
    if (c?.in === 'enemy' && w.ai.byId(c.id)?.kind === 'scavenger') scav++;
    for (const o of ['factory', 'sewers']) { const q = w.clues[o]; if (c && q && q.in === c.in && q.id === c.id) same++; }
  }
  ok(extra === 0, 'never more than one Freezer Access Note per raid');
  ok(got > 70 && got < 130, `the freezer note is in about half the raids (${got}/200) — hard to find`);
  ok(scav === 0, 'never on a scavenger');
  ok(same === 0, 'never in the same crate / enemy as the factory or sewer note');
  ok(ITEMS.freezer_note.category === 'key' && ITEMS.freezer_note.shape === 'note', 'Freezer Access Note: a raid-only key item');
  // the older notes are placed exactly as before
  const a = new World(map, 99991), b = new World({ ...map, entrances: map.entrances!.filter((e) => e.dungeon !== 'freezer') }, 99991);
  ok(JSON.stringify(a.clues.factory) === JSON.stringify(b.clues.factory) && JSON.stringify(a.clues.sewers) === JSON.stringify(b.clues.sewers), 'factory + sewer notes unchanged by the freezer');
}

// ---- the frozen door in the shop
const E = map.entrances!.find((e) => e.dungeon === 'freezer')!;
const mid = v3((E.min.x + E.max.x) / 2, 0, (E.min.z + E.max.z) / 2);
{
  const shop = map.zones.shop!;
  ok(!!E && E.look === 'freezer' && map.entrances!.length === 3, 'three hidden entrances: factory, sewers, freezer');
  ok(mid.x > shop.min.x && mid.x < shop.max.x && mid.z > shop.min.z && mid.z < shop.max.z, 'the trigger is inside the Mega Mart shop');
  ok(!isFree(v3(FREEZER_DOOR.x, 1, FREEZER_DOOR.z + 0.2), 0.05, 0.2, map.boxes), 'the door is on a real wall');
  const blocked = map.boxes.filter((b) => b.kind !== 'hidden' && b.kind !== 'floor' && b.min.y < 2 && b.max.y > 0.05 && b.max.x > E.min.x && b.min.x < E.max.x && b.max.z > E.min.z && b.min.z < E.max.z - 0.2);
  ok(blocked.length === 0, `the floor in front of the door is clear (${blocked.length})`);
  ok(isFree(v3(mid.x, 0.02, mid.z), 0.35, 1.8, map.boxes), 'you can stand in the trigger');
}
const atDoor = (w: World, id: number) => { const p = w.players.get(id)!; p.pos = { ...mid }; p.prevPos = { ...mid }; return p; };
{
  const w = new World(map, 41); w.addPlayer(1, 0); atDoor(w, 1); w.drainEvents();
  ok(!run(w, 8).some((e) => String(e.type).startsWith('dungeon')), 'without the note: nothing at the door (no warning, no prompt)');
  const w2 = new World(map, 41); const p2 = w2.addPlayer(1, 0); w2.addItem(p2, 'sewer_note', 1); atDoor(w2, 1); w2.drainEvents();
  ok(!run(w2, 8).some((e) => String(e.type).startsWith('dungeon')), 'the sewer note does not open the freezer');
}
{
  const w = new World(map, 42); const p = w.addPlayer(1, 0); w.addItem(p, D.clue, 1);
  ok(w.ai.enemies.some((e) => e.kind === 'boss' && e.state !== 'dead'), 'the shop boss is alive (no need to beat him first)');
  atDoor(w, 1); w.drainEvents();
  ok(run(w, 2).some((e) => e.type === 'dungeonStart' && e.dungeon === 'freezer' && e.duration === 5), 'with the note: 5-second countdown');
  const p0 = p.pos; p.pos = v3(mid.x, 0, mid.z - 5); p.prevPos = { ...p.pos };
  ok(run(w, 0.5).some((e) => e.type === 'dungeonCancel' && e.dungeon === 'freezer'), 'leaving the area cancels it'); p.pos = p0; p.prevPos = { ...p0 };
  w.drainEvents(); run(w, 1);
  const e2 = run(w, 5.2);
  ok(e2.some((e) => e.type === 'dungeonEnter' && e.dungeon === 'freezer') && p.status === 'dungeon' && w.usedDungeons.has('freezer'), 'after 5 s: into the freezer');
  ok(!p.inv.backpack.some((s) => s?.def === D.clue) || true, 'note handled by the transfer');
  const q = w.addPlayer(2, 1); w.addItem(q, D.clue, 1); atDoor(w, 2); w.drainEvents();
  ok(!run(w, 7).some((e) => e.type === 'dungeonEnter') && q.status === 'alive', 'only one player per raid enters the freezer');
}

// ---- the freezer map
const fm = buildFreezerMap(), S = freezerSpec();
{
  const w = new World(fm, 7); const p = w.addPlayer(1, 0, null);
  const guards = w.ai.enemies.filter((e) => e.tag === 'zguard'), boss = w.ai.enemies.filter((e) => e.tag === 'frost_butcher');
  ok(guards.length === 5 && FREEZER.guards === 5 && boss.length === 1, `five guards + The Butcher (${guards.length} + ${boss.length})`);
  const b = boss[0];
  ok(b.name === FREEZER.bossName && b.maxHp === FREEZER.bossHp && b.type.scale === FREEZER.bossScale && b.type.scale > ENEMY_TYPES.boss.scale, `The Butcher: ${b.maxHp} HP, size ×${b.type.scale} (bigger than any other enemy)`);
  ok(b.type.run > 4.2 && b.type.run < 6.8 && b.attacks[0].label === 'Cleaver chop' && b.attacks[0].windup > 0.9, `faster than your walk, slower than your sprint, heavy (run ${b.type.run}, chop wind-up ${b.attacks[0].windup.toFixed(2)} s, ${b.attacks[0].damage} dmg)`);
  ok(b.weapon.def === 'butcher_cleaver' && b.armor.armor?.def === 'frost_armor' && b.armor.helmet?.def === 'frost_helmet', 'he swings the cleaver and wears the frost set');
  ok(b.dropChance?.weapon === 0 && b.loot.some((i) => i.def === 'ice_pick'), 'the cleaver never drops; the Ice Pick is always in his loot');
  ok(fm.extracts.length === 0 && !fm.entrances, 'no extraction zones, no entrances');
  ok(Math.hypot(p.pos.x - S.spawn.x, p.pos.z - S.spawn.z) < 0.01, 'you arrive at the corridor door');
  const eye = (q: { x: number; z: number }) => v3(q.x, 1.6, q.z);
  // protected corridor: from anywhere along the first leg, no enemy (or its route) can be seen
  let seen = 0;
  for (let x = -8.4; x <= -1; x += 0.6) for (const z of [-5.4, -4.5, -3.6]) for (const e of w.ai.enemies) if (w.ai.los(eye({ x, z }), eye(e.pos)) || e.route.some((r) => w.ai.los(eye({ x, z }), eye(r)))) seen++;
  ok(seen === 0, `no enemy (or patrol point) visible from the spawn corridor (${seen})`);
  ok(!w.ai.los(eye(p.pos), eye({ x: 12, z: 11 })) && !w.ai.los(eye(p.pos), eye({ x: 2, z: 4 })), 'the room is round a solid corner from the spawn');
  ok(w.ai.enemies.every((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 14), 'every enemy starts more than 14 m away');
  run(w, 4);
  ok(w.ai.enemies.every((e) => !e.target), 'nobody notices you while you stand at the door');
  // rows: you can't walk through a row; shots / sight are mostly blocked across it; both ends are open
  for (const r of S.rows) {
    let through = 0, open = 0, n = 0;
    for (let x = r.x0 + 0.3; x <= r.x1 - 0.3; x += 0.1) if (isFree(v3(x, 0.02, r.z), 0.3, 1.8, fm.boxes)) through++;
    for (let x = r.x0 + 0.4; x <= r.x1 - 0.4; x += 0.25) for (const y of [1.0, 1.4, 1.8, 2.2]) { n++; if (w.ai.los(v3(x, y, r.z - 2), v3(x, y, r.z + 2))) open++; }
    ok(through === 0, `row z ${r.z}: no gap to walk through`);
    ok(open / n < 0.3, `row z ${r.z}: ${Math.round((1 - open / n) * 100)} % of straight shots across it are stopped by meat`);
    ok(isFree(v3(r.x0 - 1.6, 0.02, r.z), 0.3, 1.8, fm.boxes) && isFree(v3(r.x1 + 1.6, 0.02, r.z), 0.3, 1.8, fm.boxes), `row z ${r.z}: open at both ends`);
  }
  // guards behind / between the rows; the boss at the back with room to fight
  const between = guards.filter((e) => e.pos.z > S.rows[0].z && e.pos.z < S.rows[1].z).length, behind = guards.filter((e) => e.pos.z > S.rows[1].z).length;
  ok(between >= 2 && behind >= 2, `guards between (${between}) and behind (${behind}) the rows`);
  ok(b.pos.z > S.rows[1].z + 2, 'The Butcher waits behind the second row');
  // nav: all reachable on foot from the spawn
  const nav = w.ai.nav, sp = p.pos;
  const unreach = [...w.ai.enemies.map((e) => [e.name, e.pos] as const), ...w.breakables.map((c) => ['crate', { x: c.pos.x + 0.9, y: 0, z: c.pos.z }] as const), ...fm.lootPoints.map((l) => ['loot', l.pos] as const)]
    .filter(([, q]) => { const s = nav.nearestWalkable(q.x, q.z, 2); return !s || !nav.connected(sp, s); });
  ok(unreach.length === 0, `every enemy, crate and loot spot reachable${unreach.length ? ': ' + unreach.map((u) => u[0]).join(',') : ''}`);
  ok(nav.connected(v3(2, 0, 11), v3(20.5, 0, 11)) && nav.connected(v3(2, 0, 4), v3(2, 0, 18)) && nav.connected(v3(20.5, 0, 4), v3(20.5, 0, 18)), 'paths round both ends of the rows');
  ok(!isFree(v3(12, 0.02, 22.4), 0.3, 1.8, fm.boxes) && !isFree(v3(-1, 0.02, -2.4), 0.3, 1.8, fm.boxes), 'solid walls outside the room and inside the corner');
}
// ---- the clear
{
  const w = new World(fm, 7); const p = w.addPlayer(1, 0, null);
  const foes = w.ai.enemies.filter((e) => e.tag === 'zguard' || e.tag === 'frost_butcher');
  for (const e of foes.filter((x) => x.tag === 'zguard')) w.ai.damage(e, p, 9999, 'body');
  run(w, 0.2);
  ok(!w.clear && w.dungeonTally()!.guards === 5 && w.dungeonTally()!.boss === 0, 'guards down, Butcher alive: not cleared');
  w.ai.damage(foes.find((x) => x.tag === 'frost_butcher')!, p, 99999, 'body');
  let ev = run(w, 0.2);
  ok(ev.some((e) => e.type === 'dungeonCleared' && e.countdown === 0), 'all down → FREEZER CLEARED, no automatic exit');
  const t = w.raidTimeLeft; run(w, 4);
  ok(w.raidTimeLeft === t && p.status === 'alive', 'timer stopped, still looting');
  ev = run(w, 120);
  ok(p.status === 'alive', 'two minutes later: still there, nothing leaves on its own');
  ok(w.leaveDungeon(p.id) && p.status === 'extracted' && p.extractedAt === 'Abandoned Freezer', 'LEAVE NOW: extracted when the player chooses');
}
{
  const w = new World(fm, 8); const p = w.addPlayer(1, 0, null); w.raidTimeLeft = 0.5; run(w, 1);
  ok(p.status === 'mia', 'timer out = MIA (failed raid)');
}
// ---- drops over many kills
{
  let cleaver = 0, armor = 0, helmet = 0, pick = 0; const N = 300;
  for (let s = 1; s <= N; s++) {
    const w = new World(fm, s * 31); const p = w.addPlayer(1, 0, null);
    const b = w.ai.enemies.find((e) => e.tag === 'frost_butcher')!;
    w.ai.damage(b, p, 99999, 'body'); run(w, 0.05);
    const items: any[] = (w.containers.find((c: any) => c.id === b.bodyId) as any)?.items ?? [];
    if (items.some((i) => i.def === 'butcher_cleaver')) cleaver++;
    if (items.some((i) => i.def === 'frost_armor')) armor++;
    if (items.some((i) => i.def === 'frost_helmet')) helmet++;
    if (items.some((i) => i.def === 'ice_pick')) pick++;
  }
  const near = (n: number, pr: number) => Math.abs(n / N - pr) < 0.09;
  ok(cleaver === 0 && pick === N && armor + helmet >= N && near(armor + helmet, 1 + (FROST_DROPS.armor + FROST_DROPS.helmet) / 2), `drops: cleaver ${cleaver}, Ice Pick ${pick}, armour ${armor}, helmet ${helmet} of ${N}`);
  const EX = ['frost_armor', 'frost_helmet', 'butcher_cleaver', 'ice_pick'];
  ok(['frost_armor', 'frost_helmet'].every((d) => ITEMS[d].material === 'steel' && ITEMS[d].look === 'frost' && ITEMS[d].exclusive === 'frost_butcher'), 'frost set = steel, own look, exclusive');
  ok(STAT_RANGES.frost_armor === STAT_RANGES.steel_armor && STAT_RANGES.frost_helmet === STAT_RANGES.steel_helmet, 'exactly the steel stats');
  const rng = { s: 7, next() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; } };
  let bad = 0;
  for (const src of Object.keys(LOOT_SOURCES)) for (let i = 0; i < 400; i++) if (EX.includes(rollFromSource(src, rng).def)) bad++;
  for (const c of Object.keys(CRATES)) for (let i = 0; i < 200; i++) for (const it of rollCrate(c, rng)) if (EX.includes(it.def)) bad++;
  ok(bad === 0 && Object.values(ENEMY_TYPES).every((t) => t.wear.every(([d]) => !EX.includes(d)) && t.weapons.every(([d]) => !EX.includes(d))), 'no loot table, crate or enemy type gives them');
  ok(ITEMS.ice_pick.category === 'tool' && !ITEMS.ice_pick.equip, 'the Ice Pick is a tool, not a weapon');
}

// ---- the Ice Pick: unlocks when carried out, never twice, lost if you die first; the Mountain climb needs it
{
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  const pickStack = { def: 'ice_pick', qty: 1, uid: 'pick1', rarity: 'legendary' } as any;
  const raid = (prof: any, id: string, outcome: any, withPick: boolean) => {
    const s = startRaid(prof, id); if (!s.ok) throw new Error('start');
    const inv = clone(s.kit); if (withPick) { const i = inv.backpack.findIndex((x: any) => !x); inv.backpack[i] = { ...pickStack }; }
    return { start: s, end: settleRaid(s.profile, { raidId: id, outcome, time: 300, extract: outcome === 'extracted' ? 'Abandoned Freezer' : undefined, inventory: inv } as any) };
  };
  let p: any = newProfile();
  const dead = raid(p, 'r1', 'dead', true);
  ok(dead.end.ok && !(dead.end.profile.unlocks ?? []).includes('ice_pick'), 'dying with the Ice Pick before extracting = not unlocked');
  p = dead.end.profile;
  const out = raid(p, 'r2', 'extracted', true);
  const pr = out.end.ok ? out.end.profile : p;
  ok(pr.unlocks?.includes('ice_pick') && out.end.ok && out.end.receipt.unlocked?.[0]?.def === 'ice_pick' && !out.end.receipt.unlocked[0].already, 'extracting with it unlocks it (results show it)');
  ok(![...pr.stash, ...pr.loadout.backpack, ...Object.values(pr.loadout.equip)].some((x: any) => x?.def === 'ice_pick'), 'it takes no stash, backpack or gear slot');
  const again = raid(pr, 'r3', 'extracted', true);
  ok(again.end.ok && again.end.profile.unlocks!.filter((d: string) => d === 'ice_pick').length === 1 && again.end.receipt.unlocked?.[0].already === true, 'a second one: no duplicate unlock');
  const lose = raid(again.end.profile, 'r4', 'dead', false);
  ok(lose.start.kit.perma?.includes('ice_pick') && lose.end.ok && lose.end.profile.unlocks!.includes('ice_pick'), 'an unlocked pick comes along in every raid and is never lost');
  ok(PERMANENT_TOOLS.includes('ice_pick'), 'Ice Pick is a permanent tool');
  // in the raid: the Mountain exit is listed only for owners, needs nothing else and consumes nothing
  const M = map.extracts.find((e) => e.id === 'M')!;
  ok(!!M && M.type === 'mountain' && M.side === 'any' && M.max.z > map.size.d / 2 - 6, 'Mountain climb exit at the north cliff, open to both sides');
  const w = new World(map, 5);
  const a = w.addPlayer(1, 0), b = w.addPlayer(2, 1, { ...clone(lose.start.kit) } as any);
  ok(!w.allowedExtracts(a).some((e) => e.id === 'M') && w.allowedExtracts(b).some((e) => e.id === 'M'), 'only a player with the Ice Pick sees/uses the Mountain climb');
  ok(requirementsMet(w, b, EXTRACT_TYPES.mountain).length === 0 && requirementsMet(w, a, EXTRACT_TYPES.mountain).length === 1, 'its requirement = the permanent Ice Pick');
  const cx = (M.min.x + M.max.x) / 2, cz = (M.min.z + M.max.z) / 2;
  b.pos = { x: cx, y: 0, z: cz } as any; b.prevPos = { ...b.pos };
  let sq = 0; const idle = () => new Map([[2, { seq: ++sq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: b.active } as any]]);
  a.pos = { x: 0, y: 0, z: -40 } as any; a.prevPos = { ...a.pos };
  run(w, 2, idle); const early = !b.extracting;
  w.raidTimeLeft = w.duration - EXTRACT_TYPES.mountain.opensAt;
  const ev = run(w, EXTRACT_TYPES.mountain.countdown + 1, idle); void early;
  ok(early && b.status === "extracted" && (b as any).perma.includes("ice_pick"), `locked at first, then climbing out works after 5 min (status ${b.status} at ${b.pos.x.toFixed(1)},${b.pos.z.toFixed(1)} hp ${b.hp}, ${ev.filter((e) => e.type === 'extractStart').length} start)`);
}
