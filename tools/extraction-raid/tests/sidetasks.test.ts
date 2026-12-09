import { ECON } from '../src/meta/economy'; ECON.noStash = false; // the old stash path (v1.220.0 switched it off in the game)
// v1.196.0: task lines, side objectives, streaks, courier items, loot mix, repair kits.
import { claimTask, lobbyAction, newProfile, settleRaid, startRaid, type Profile } from '../src/meta/economy';
import { applyProgress, newSent, LINES, SIDE, TASKS, QUEST_ITEMS, activeIn, activeTasks, applyRaid, applyLobby, failRaid, killMatches, levelInfo, newTaskState, questSpawns, type RaidFacts } from '../src/meta/tasks';
import { World } from '../src/sim/World';
import { buildRaidMap } from '../src/sim/mapData';
import { ITEMS, newStack, type ItemStack } from '../src/sim/items';
import { areaAt, spotsAt } from '../src/sim/areas';
import { newInventory } from '../src/sim/inventory';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

ok(TASKS.length === 141 && SIDE.length === 118, `141 tasks (23 story + ${SIDE.length} side)`);
ok(new Set(TASKS.map((t) => t.id)).size === TASKS.length, 'task ids are unique');
ok(LINES.every((l) => TASKS.some((t) => t.line === l.id)), 'every line has tasks');
ok(TASKS.every((t) => (t.reward.crates ?? []).every((c) => !!ITEMS[c])), 'every reward item exists');
for (const t of TASKS) for (const o of t.objectives) if (o.kind === 'collect' && o.defs) for (const d of o.defs) if (!ITEMS[d]) ok(false, `${t.id}: unknown item ${d}`);

const facts = (f: Partial<RaidFacts> = {}): RaidFacts => ({ visited: [], kills: [], broughtIn: [], events: [], damage: 5, shots: 1, counts: {}, ...f });
const inv = newInventory(10);
// all lines start together
let s = newTaskState();
ok(activeTasks(s).length === LINES.length, 'every line has an active task at the start');
// one raid moves several lines at once
let r = applyRaid(s, facts({ kills: [{ kind: 'scavenger', w: 'axe' }, { kind: 'bandit', w: 'bow' }], visited: ['petrol', 'garage'] }), inv);
ok(!r.state.done.includes('h_foundation'), 'story: building tasks only move from live events, not from a raid');
ok(r.state.done.includes('explore_open_road'), 'explorer: Open Road (petrol station + garage) done');
ok(r.state.done.includes('melee_axe1'), 'primitive warrior: axe kill done');
ok(r.state.progress['scav_k5.kills'] === 1 && r.state.progress['bandit_k3.kills'] === 1, 'hunters count their own kind');
ok(r.state.streak === 1, 'streak 1');
s = r.state;
// streak: lost raid resets
s = failRaid(s); ok(s.streak === 0, 'dying resets the streak');
s.done.push('survive_patched');
s.progress['survive_breathing.min'] = 30; s.done.push('survive_breathing');
ok(!applyProgress(s, facts({ time: 2000 }), inv, newSent()).state.done.includes('survive_streak3'), '33 min alive: not yet Lucky Streak');
ok(applyProgress(s, facts({ time: 2700 }), inv, newSent()).state.done.includes('survive_streak3'), '45 min alive in one go → Lucky Streak');
// one-raid kills keep the best raid
let q = newTaskState(); q.done.push('scav_k5'); q.progress['scav_k5.kills'] = 5;
q = applyRaid(q, facts({ kills: Array(3).fill({ kind: 'scavenger' }) }), inv).state;
ok(q.progress['scav_r5.kills'] === 3, 'Clean Sweep: best raid 3/5');
q = applyRaid(q, facts({ kills: Array(2).fill({ kind: 'scavenger' }) }), inv).state;
ok(q.progress['scav_r5.kills'] === 3, 'a worse raid does not add up');
q = applyRaid(q, facts({ kills: Array(5).fill({ kind: 'scavenger' }) }), inv).state;
ok(q.done.includes('scav_r5'), '5 in one raid → done');
// filters
ok(killMatches({ kind: 'boss', tag: 'butcher', w: 'axe', pure: true }, { tags: ['butcher'], pureMelee: true }), 'boss melee only matches');
ok(!killMatches({ kind: 'boss', tag: 'butcher', w: 'axe' }, { tags: ['butcher'], pureMelee: true }), 'a boss you also shot does not count as melee only');
ok(!killMatches({ kind: 'miniboss', tag: 'mechanic' }, { kinds: ['bandit', 'scavenger', 'elite'] }), 'bosses are not counted as regular enemies');
ok(killMatches({ kind: 'elite', w: 'bow', dist: 44 }, { weapons: ['bow', 'shooter'], minDist: 40 }) && !killMatches({ kind: 'elite', w: 'bow', dist: 30 }, { minDist: 40 }), 'long shot needs 40 m');
// no-damage needs a known zero
let u = newTaskState(); for (const id of ['survive_breathing', 'survive_patched', 'survive_streak3']) u.done.push(id);
ok(!applyProgress(u, facts({ damage: 3, hurtAt: 100, time: 650 }), inv, newSent()).state.done.includes('survive_untouched'), 'hit at 100 s, now 650 s: not Untouched');
ok(applyProgress(u, facts({ damage: 3, hurtAt: 100, time: 710 }), inv, newSent()).state.done.includes('survive_untouched'), '10 min since the last hit: Untouched');
ok(applyProgress(u, facts({ damage: 0, time: 600 }), inv, newSent()).state.done.includes('survive_untouched'), '10 min with no damage: Untouched');
// v1.224.0 live progress: counting the same life twice never counts twice
{
  let L = newTaskState(); let sent = newSent();
  const f1 = facts({ kills: [{ kind: 'scavenger', t: 5 }, { kind: 'scavenger', t: 6 }], time: 10 });
  let a = applyProgress(L, f1, inv, sent); L = a.state; sent = a.sent;
  const c1 = L.progress['scav_k5.kills'];
  a = applyProgress(L, f1, inv, sent); L = a.state; sent = a.sent;
  ok(c1 === 2 && L.progress['scav_k5.kills'] === 2, 'the same kills counted at two autosaves: still 2');
  f1.kills.push({ kind: 'scavenger', t: 12 }); f1.time = 20;
  a = applyProgress(L, f1, inv, sent); L = a.state;
  ok(L.progress['scav_k5.kills'] === 3, 'a new kill after the save: 3');
}
// lobby: scrapping counts
let c = newTaskState(); for (const id of ['collect_helm5', 'collect_armor5', 'collect_weap5']) c.done.push(id);
c = applyLobby(c, 'scrap', 12); ok(c.progress['collect_scrap20.scrap'] === 12, 'scrapping counts for Scrap Dealer');
c = applyLobby(c, 'scrap', 9); ok(c.done.includes('collect_scrap20'), '20 parts → done');
// courier: items only while the task is active
let k = newTaskState();
ok(questSpawns(k).length === 1 && questSpawns(k)[0].def === 'q_receipt', 'first courier task: the receipt roll is placed');
const map = buildRaidMap();
const kit = newInventory(10); kit.equip.backpack = { def: 'backpack_basic', qty: 1 }; kit.quests = questSpawns(k);
const w = new World(map, 4242); const before = w.loot.filter((l) => l.def === 'q_receipt').length;
w.addPlayer(1, 0, kit);
const placed = w.loot.filter((l) => l.def === 'q_receipt');
ok(before === 0 && placed.length === 1 && areaAt(map, placed[0].pos.x, placed[0].pos.z) === 'megamart', 'receipt placed in the Mega Mart only for the player with the task');
const w2 = new World(map, 4242); w2.addPlayer(1, 0, null);
ok(!w2.loot.some((l) => ITEMS[l.def].category === 'quest'), 'no task items without the task');
for (const [d, q] of Object.entries(QUEST_ITEMS)) if (!d.startsWith('q_') || !ITEMS[d]) ok(false, `quest item ${d}`);
k.done.push(...SIDE.filter((t) => t.line === 'courier').slice(0, 12).map((t) => t.id));
const radio = questSpawns(k).find((x) => x.def === 'q_radio')!;
const kit2 = clone(kit); kit2.quests = [radio]; const w3 = new World(map, 99); w3.addPlayer(1, 0, kit2);
const rp = w3.loot.filter((l) => l.def === 'q_radio');
ok(rp.length === 5 && new Set(rp.map((l) => areaAt(map, l.pos.x, l.pos.z))).size === 5, 'radio parts: 5 in 5 different places');
// courier: carried out → done
let cs = newTaskState();
const got = applyRaid(cs, facts(), { ...inv, backpack: [{ def: 'q_receipt', qty: 1 }, ...inv.backpack.slice(1)] });
ok(got.state.done.includes('courier_receipt'), 'receipt carried out → Receipt Run done');
// loot mix: repair kits + scrap appear, fewer armour pieces in crates
let kits = 0, scrap = 0, armor = 0, n = 0;
for (let sd = 1; sd <= 20; sd++) { const ww = new World(map, sd * 31); for (const b of ww.breakables) { n++; for (const it of b.items) { if (it.def === 'repair_kit') kits++; if (it.def === 'scrap') scrap++; if (['armor', 'helmet'].includes(ITEMS[it.def].category)) armor++; } } }
ok(kits > 0 && scrap > n * 0.4 && armor < n * 0.6, `crates: ${kits} repair kits, ${scrap} scrap stacks, ${armor} armour pieces in ${n} crates`);
// spots
ok(spotsAt(map, { x: map.zones.restricted.min.x + 1, y: 0, z: map.zones.restricted.min.z + 1 }).includes('storage'), 'storage spot');
ok(spotsAt(map, { x: (map.zones.warehouse.min.x + map.zones.warehouse.max.x) / 2, y: 7.4, z: (map.zones.warehouse.min.z + map.zones.warehouse.max.z) / 2 }).includes('roof:megamart'), 'Mega Mart roof spot');
// repair kit in the stash
let p: Profile = newProfile();
const armorPiece = newStack('leather_armor', 1); armorPiece.stats = { ...(armorPiece.stats ?? {}), durability: 80 } as any; armorPiece.dur = 20;
p.stash[0] = armorPiece; p.stash[1] = { def: 'repair_kit', qty: 2 };
let rp2 = lobbyAction(p, { type: 'repair', from: { kind: 'st', i: 0 } });
ok(rp2.ok && rp2.profile.stash[0]!.dur === 80 && rp2.profile.stash[1]!.qty === 1, 'repair kit: armour back to full, one kit used');
ok(!lobbyAction(rp2.profile, { type: 'repair', from: { kind: 'st', i: 0 } }).ok, 'nothing to repair on a new piece');
// settle: dying resets the streak, extracting adds raid XP
p = newProfile();
const st = startRaid(p, 'a'); const dd = settleRaid(st.profile, { raidId: 'a', outcome: 'dead', inventory: st.kit, time: 10, extract: null, facts: facts() });
ok(dd.ok && dd.profile.tasks.streak === 0, 'a lost raid: streak 0');
const st2 = startRaid(dd.profile, 'b'); const ee = settleRaid(st2.profile, { raidId: 'b', outcome: 'extracted', inventory: st2.kit, time: 10, extract: 'E', facts: facts({ kills: [{ kind: 'scavenger' }] }) });
ok(ee.ok && ee.profile.tasks.raidXp === 30 && levelInfo(ee.profile.tasks).xp >= 30, 'raid XP: +25 extract +5 kill');
ok(!!st2.kit.quests?.length, 'the raid kit carries the courier items to place');
ok(!ee.profile.loadout.backpack.some((x) => x && ITEMS[x.def].category === 'quest'), 'task items are not kept after the raid');
// kill events carry how the enemy died
{
  const ww = new World(map, 7); ww.addPlayer(1, 0, null);
  const en = ww.ai.enemies.find((e) => e.kind === 'bandit')!;
  (ww as any).damage(1, en.id, 10, 'body', 'axe', { kind: 'melee', w: 'axe' });
  (ww as any).damage(1, en.id, 9999, 'head', 'axe', { kind: 'melee', w: 'axe' });
  const ev = ww.drainEvents().find((e) => e.type === 'enemyKilled') as any;
  ok(ev && ev.killer === 1 && ev.w === 'axe' && ev.head === true && ev.pure === true, 'enemyKilled: weapon, head hit, melee only');
  const en2 = ww.ai.enemies.find((e) => e.kind === 'bandit' && e.state !== 'dead')!;
  (ww as any).damage(1, en2.id, 10, 'body', 'bow', { kind: 'projectile', w: 'bow', dist: 12 });
  (ww as any).damage(1, en2.id, 9999, 'body', 'axe', { kind: 'melee', w: 'axe' });
  const ev2 = ww.drainEvents().find((e) => e.type === 'enemyKilled') as any;
  ok(ev2 && !ev2.pure, 'shot first, then axe: not melee only');
}
