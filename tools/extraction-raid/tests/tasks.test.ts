import { ECON } from '../src/meta/economy'; ECON.noStash = false; // the old stash path (v1.220.0 switched it off in the game)
// Task system + reward crates (v1.158.0).
import { claimTask, lobbyAction, newProfile, openCrate, ownedUnits, settleRaid, startRaid, stripCurrency, type Profile } from '../src/meta/economy';
import { xpOf, levelOf, levelInfo, xpForLevel, taskXp, STASH_MAX, PACK_MAX, applyLive } from '../src/meta/tasks';
import { AREAS, MINIBOSSES, RaidTracker, STASH_START, TASKS, activeTask, areaAt, claimable, foundItems, type RaidFacts } from '../src/meta/tasks';
import { CRATES } from '../src/meta/crates';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { ITEMS, type ItemStack } from '../src/sim/items';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

let id = 0;
/** One raid: start, put `found` items in the backpack, settle with the facts. */
function raid(p: Profile, outcome: 'extracted' | 'dead', f: Partial<RaidFacts> = {}, found: ItemStack[] = []) {
  const rid = `r${++id}`;
  const s = startRaid(p, rid); if (!s.ok) throw new Error(s.error);
  const inv = clone(s.kit);
  const brought = [...inv.backpack, ...Object.values(inv.equip)].filter((x) => x?.uid).map((x) => x!.uid!);
  for (const it of found) inv.backpack[inv.backpack.indexOf(null)] = it;
  const r = settleRaid(s.profile, { raidId: rid, outcome, inventory: inv, time: 300, extract: outcome === 'extracted' ? 'B' : null,
    facts: { visited: [], kills: [], broughtIn: brought, ...f } });
  if (!r.ok) throw new Error(r.error);
  return r;
}
const claim = (p: Profile, tid: string) => { const r = claimTask(p, tid); ok(r.ok, `claim ${tid}`); return r.ok ? r.profile : p; };

// ---- new player (v1.219.0: Chapter One = building your home + the three break-ins)
let p = newProfile();
ok(p.stash.length === 20 && STASH_START === 20 && p.loadout.backpack.length === 6, 'level 1: 20-slot stash, 6-slot starter bag');
ok(activeTask(p.tasks)?.id === 'h_foundation' && TASKS.filter((t) => t.chapter === 1 && t.line === 'story').length === 8, 'chapter one: 8 home tasks, Ground to Build On is active');
ok(TASKS.filter((t) => t.line === 'story').every((t) => t.chapter >= 1 && t.chapter <= 3) && TASKS.every((t) => t.objectives.length > 0), 'every task has objectives');
const live = (ev: string, n = 1) => { p = { ...p, tasks: applyLive(p.tasks, ev, n).state }; };

// ---- dying gives nothing
let r = raid(p, 'dead');
ok(r.profile.tasks.done.length === 0 && !r.receipt.tasks, 'dying: no task progress');
p = r.profile;

// ---- the home chapter: live events count at once
live('built:found');
ok(!p.tasks.done.includes('h_foundation'), 'a foundation alone is not enough (planks first)');
live('pickup:planks');
ok(p.tasks.done.includes('h_foundation') && activeTask(p.tasks)?.id === 'h_walls', 'planks + foundation → done, Four Walls is next');
p = claim(p, 'h_foundation');
ok(p.stash.length === 25 && p.loadout.backpack.length === 6, 'claim: +5 stash slots (the bag stays 6 — bigger bags are found)');
ok(!claimTask(p, 'h_foundation').ok, 'a reward cannot be claimed twice');
live('built:wall', 2); live('built:doorway'); live('built:door');
ok(!p.tasks.done.includes('h_walls'), '2 of 3 walls: not done');
live('built:wall'); ok(p.tasks.done.includes('h_walls'), 'third wall → Four Walls done'); p = claim(p, 'h_walls');
live('built:bench'); live('built:matbox'); p = claim(p, 'h_bench');
live('built:bed'); ok(p.tasks.done.includes('h_bed'), 'v1.224.0: the mat alone finishes Somewhere to Sleep (no camp to get back to)');
r = raid(p, 'extracted'); p = r.profile; ok(p.tasks.done.includes('h_bed'), 'extracted → Somewhere to Sleep done'); p = claim(p, 'h_bed');
live('open:petrol'); r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'scrapking' }] }); p = r.profile;
ok(p.tasks.done.includes('h_breakin'), 'Break In: barricade + Scrap King + extract');
p = claim(p, 'h_breakin'); ok(p.unlocks?.includes('recipe:crowbar'), 'Break In teaches the crowbar recipe');
live('made:crowbar'); live('open:depot1'); live('builtmat:brick'); r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'mason' }] }); p = r.profile;
ok(p.tasks.done.includes('h_crowbar'), 'The Crowbar done'); p = claim(p, 'h_crowbar'); ok(p.unlocks?.includes('recipe:metal_cutter'), 'metal cutter recipe');
live('made:metal_cutter'); live('open:garage'); live('builtmat:metal'); r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'mechanic' }] }); p = r.profile;
ok(p.tasks.done.includes('h_cutter'), 'Cut Through done'); p = claim(p, 'h_cutter'); ok(p.unlocks?.includes('recipe:sentry'), 'sentry recipe');
live('built:spikes', 2); live('built:barricade'); live('built:sentry'); live('purge:held');
ok(p.tasks.done.includes('h_defend') && activeTask(p.tasks)?.id === 'c1_territory', 'Hold the Line done → Chapter Two starts'); p = claim(p, 'h_defend');
r = raid(p, 'extracted', { visited: ['megamart', 'petrol'] }); p = r.profile;
ok(p.tasks.progress['c1_territory.visit_megamart'] === 1 && p.tasks.progress['c1_territory.visit_petrol'] === 1, 'Know Your Territory: 2 of 5 areas');

// ---- 2. Territory: visits only confirmed on extraction
r = raid(p, 'dead', { visited: ['garage', 'military', 'construction'] });
p = r.profile;
ok(!p.tasks.progress['c1_territory.visit_garage'], 'areas visited in a lost raid do not count');
r = raid(p, 'extracted', { visited: ['garage', 'military'] }); p = r.profile;
ok(activeTask(p.tasks)?.id === 'c1_territory', 'still 1 area missing');
r = raid(p, 'extracted', { visited: ['construction'] }); p = r.profile;
ok(p.tasks.done.includes('c1_territory'), 'all 5 areas over three raids → done (earlier progress kept)');
p = claim(p, 'c1_territory');

// ---- 3. 5 regular kills, across raids; boss kills don't count as "regular"
r = raid(p, 'extracted', { kills: [{ kind: 'scavenger' }, { kind: 'bandit' }, { kind: 'miniboss', tag: 'mechanic' }] }); p = r.profile;
ok(p.tasks.progress['c1_survive.kills'] === 2, 'regular kills counted (mini-boss not)');
r = raid(p, 'dead', { kills: [{ kind: 'scavenger' }, { kind: 'scavenger' }, { kind: 'scavenger' }] }); p = r.profile;
ok(p.tasks.progress['c1_survive.kills'] === 2, 'kills in a lost raid are thrown away, earlier kills stay');
r = raid(p, 'extracted', { kills: [{ kind: 'elite' }, { kind: 'scavenger' }, { kind: 'bandit' }, { kind: 'bandit' }] }); p = r.profile;
ok(p.tasks.done.includes('c1_survive') && r.receipt.tasks!.completed.includes('Learning to Survive'), '5 / 5 → done');
// claim with a full stash: refused, nothing lost
const full = clone(p);
for (let i = 0; i < full.stash.length; i++) if (!full.stash[i]) full.stash[i] = rollItem('axe', 'common', makeRng(i + 50));
const refused = claimTask(full, 'c1_survive');
ok(!refused.ok && /room/i.test(refused.ok ? '' : refused.error), 'full stash: crate reward is refused with a message');
ok(claimable(full.tasks).some((t) => t.id === 'c1_survive'), '... and stays claimable (not lost)');
p = claim(p, 'c1_survive');
const ci = p.stash.findIndex((s) => s?.def === 'crate_common');
ok(ci >= 0, 'Common Equipment Crate is in the stash');
ok(!lobbyAction(p, { type: 'pack', from: { kind: 'st', i: ci } }).ok, 'a crate cannot go into the backpack');

// ---- crates open into rolled, crate-marked items; full stash keeps the crate
const fullC = clone(p);
for (let i = 0; i < fullC.stash.length; i++) if (!fullC.stash[i]) fullC.stash[i] = rollItem('axe', 'common', makeRng(i + 90));
ok(!openCrate(fullC, ci).ok && fullC.stash[ci]?.def === 'crate_common', 'opening with no room is refused; crate kept');
const o = openCrate(p, ci, makeRng(7));
ok(o.ok && o.items!.length === 2 && o.items!.every((it) => it.crate && it.uid && it.stats) && !o.profile.stash.some((s) => s?.def === 'crate_common'), 'Common crate → 2 rolled items, marked as crate loot');
p = o.ok ? o.profile : p;
let legOk = true;
for (let k = 0; k < 200; k++) {
  const q = newProfile(); q.stash[0] = { def: 'crate_legendary', qty: 1 };
  const x = openCrate(q, 0, makeRng(k));
  if (!x.ok || !x.items!.some((it) => it.rarity === 'legendary')) legOk = false;
}
ok(legOk, 'Legendary crate: 200 / 200 openings hold a Legendary item');
for (const c of Object.keys(CRATES)) { const q = newProfile(); q.stash[0] = { def: c, qty: 1 }; const x = openCrate(q, 0, makeRng(3)); ok(x.ok && x.items!.length === CRATES[c].length, `${ITEMS[c].name} opens`); }
{ const q = newProfile(); q.stash[0] = { def: 'crate_weapon', qty: 1 }; ok(openCrate(q, 0).items!.every((it) => ITEMS[it.def].category === 'weapon'), 'Weapon Crate → a weapon'); }
{ const q = newProfile(); q.stash[0] = { def: 'crate_armor', qty: 1 }; const it = openCrate(q, 0).items!; ok(it.some((x) => ITEMS[x.def].category === 'armor') && it.some((x) => ITEMS[x.def].category === 'helmet'), 'Armor Crate → armour + helmet'); }

// ---- 4. Military Secrets: The Commander
r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'mechanic' }] }); p = r.profile;
ok(activeTask(p.tasks)?.id === 'c1_military', 'killing the Mechanic does not finish Military Secrets');
r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'commander' }] }); p = r.profile;
ok(p.tasks.done.includes('c1_military'), 'The Commander → done');
p = claim(p, 'c1_military');

// ---- 5. collection: found in raid only; crate items and brought-in items do not count
const bowL = rollItem('akr47', 'legendary', makeRng(11)), bowC = rollItem('akr47', 'uncommon', makeRng(12)), bowR = rollItem('akr47', 'epic', makeRng(13));
const crateBow = { ...rollItem('akr47', 'rare', makeRng(14)), crate: true };
r = raid(p, 'extracted', {}, [crateBow]); p = r.profile;
ok(!p.tasks.progress['c1_collector1.bow_rare'], 'a bow from a crate does not count');
// bring a found bow back in (it is now in the stash → loadout) and extract: no new credit
p = lobbyAction(p, { type: 'pack', from: { kind: 'st', i: p.stash.findIndex((s) => s?.uid === crateBow.uid) } }).profile;
r = raid(p, 'extracted'); p = r.profile;
ok(!p.tasks.progress['c1_collector1.bow_rare'], 'items you brought in do not count as found');
r = raid(p, 'dead', {}, [bowL]); p = r.profile;
ok(!p.tasks.progress['c1_collector1.bow_legendary'], 'a Legendary bow found but not extracted does not count');
r = raid(p, 'extracted', {}, [bowC, bowR]); p = r.profile;
ok(p.tasks.progress['c1_collector1.bow_common'] === 1 && p.tasks.progress['c1_collector1.bow_rare'] === 1, 'Uncommon → Common tier, Epic → Rare tier');
r = raid(p, 'extracted', {}, [rollItem('akr47', 'legendary', makeRng(15))]); p = r.profile;
ok(p.tasks.done.includes('c1_collector1'), 'Weapon Collector I done with the Legendary one');
p = claim(p, 'c1_collector1');
ok(p.stash.some((s) => s?.def === 'crate_weapon'), 'Weapon Crate rewarded');

// ---- 6-8 collections in one go each
const tiers = (def: string, k: number) => [rollItem(def, 'common', makeRng(k)), rollItem(def, 'rare', makeRng(k + 1)), rollItem(def, 'legendary', makeRng(k + 2))];
for (const [tid, def, k] of [['c1_collector2', 'arx4', 30], ['c1_armor', 'steel_armor', 40], ['c1_helmets', 'wood_helmet', 50]] as const) {
  // make room for 3 found items
  for (let i = 0; i < p.stash.length; i++) if (p.stash[i]?.def === 'axe') p.stash[i] = null;
  r = raid(p, 'extracted', {}, tiers(def, k)); p = r.profile;
  ok(p.tasks.done.includes(tid), `${tid}: all three tiers in one raid`);
  p = claim(p, tid);
  for (let i = 0; i < p.stash.length; i++) if (p.stash[i]?.stats) p.stash[i] = null; // keep room for the next test
}

// ---- 9 every mini-boss (across raids), 10 The Butcher
r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'commander' }] }); p = r.profile;
ok(activeTask(p.tasks)?.id === 'c1_hunter' && p.tasks.progress['c1_hunter.mb_commander'] === 1, 'Hunter: Commander counted');
r = raid(p, 'extracted', { kills: [{ kind: 'miniboss', tag: 'mechanic' }] }); p = r.profile;
ok(p.tasks.done.includes('c1_hunter') && MINIBOSSES.length === 2, 'Hunter: all mini-bosses over two raids');
p = claim(p, 'c1_hunter');
r = raid(p, 'extracted', { kills: [{ kind: 'boss', tag: 'butcher' }] }); p = r.profile;
ok(p.tasks.done.includes('c1_truth') && activeTask(p.tasks)?.id === 'c2_factory_clue', 'The Beginning of the Truth done; Task #11 Factory Clue unlocks next');
const sb = p.stash.length;
p = claim(p, 'c1_truth');
ok(p.stash.length === Math.min(50, sb + 5) && p.stash.some((s) => s?.def === 'crate_legendary'), 'last reward: Legendary crate (+5 slots up to the 50 cap)');
ok(p.stash.length === 50 && STASH_MAX === STASH_START + TASKS.reduce((a, t) => a + (t.reward.stash ?? 0), 0), 'Chapters One + Two stash rewards: 20 → 50 slots (the cap)');
ok(p.stash.some((x) => x?.def === 'backpack_hiking'), 'Somewhere to Sleep gives a hiking backpack');

// ---- Task #11 Factory Clue (v1.162.0): everything counts only when you extract
{
  const t11 = TASKS.find((t) => t.id === 'c2_factory_clue')!;
  ok(TASKS.indexOf(t11) === 17 && t11.chapter === 3 && t11.objectives.length === 6, 'Task #11 is the 11th task, Chapter Two, 6 objectives');
  const all = { events: ['clue:factory', 'entrance:factory', 'enter:factory', 'extract:factory'], kills: [...Array(5)].map(() => ({ kind: 'bandit', tag: 'fguard' })).concat([{ kind: 'miniboss', tag: 'foreman' }]) };
  let q = raid(p, 'dead', all).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_')), 'dying in the factory: no Task #11 progress');
  q = raid(q, 'extracted', { events: ['clue:factory'], kills: [{ kind: 'bandit', tag: 'fguard' }] }).profile;
  ok(q.tasks.progress['c2_factory_clue.note'] === 1 && q.tasks.progress['c2_factory_clue.guards'] === 1 && !q.tasks.done.includes('c2_factory_clue'), 'found the note + 1 guard, extracted from the main map: confirmed, not done');
  // the hammer found in the SAME raid that finishes Task #11 must not count for Task #12
  const pre = rollItem('factory_hammer', 'rare');
  const r2 = raid(q, 'extracted', all, [pre]); q = r2.profile;
  ok(activeTask(q.tasks)?.id === 'c2_heavy_metal' && !Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_heavy_metal')), 'Task #12 unlocks after #11; that raid (and its hammer) gives #12 nothing');
  ok(q.tasks.done.includes('c2_factory_clue') && claimable(q.tasks).some((t) => t.id === 'c2_factory_clue'), 'full factory run extracted: Task #11 complete');
  const sb2 = q.stash.length; q = claim(q, 'c2_factory_clue');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'crate_legendary' ? s.qty : 0), 0) >= 2 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) >= 1, `reward: a repair kit instead of stash slots (stash stays 50) + a Legendary crate`);
  ok(levelInfo(q.tasks).level >= 12 && !levelInfo(q.tasks).max, '11 story tasks done: level 12 or more');
  // ---- Task #12 Heavy Metal: pieces over several factory raids, any rarity, finish last
  const t12 = TASKS.find((t) => t.id === 'c2_heavy_metal')!;
  ok(TASKS.indexOf(t12) === 18 && t12.chapter === 3 && t12.objectives.length === 6 && !t12.objectives.some((o) => o.kind === 'finish'), 'Task #12 Heavy Metal: 12th task, 6 objectives, no extract step');
  const fac = { events: ['clue:factory', 'enter:factory', 'extract:factory'], kills: [{ kind: 'miniboss', tag: 'foreman' }] };
  q = raid(q, 'dead', fac, [rollItem('factory_hammer', 'epic')]).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_heavy_metal')), 'dying with the hammer: no progress');
  q = raid(q, 'extracted', fac, [rollItem('factory_hammer', 'common')]).profile;
  const P = (o: string) => q.tasks.progress[`c2_heavy_metal.${o}`] ?? 0;
  ok(P('note') && P('enter') && P('foreman') && P('hammer') && !P('armor') && !P('helmet') && !P('extract') && !q.tasks.done.includes('c2_heavy_metal'), 'raid 1: note + entry + Foreman + a Common hammer; armour/helmet missing, not finished');
  const crateArmor = rollItem('foreman_armor', 'legendary'); crateArmor.crate = true;
  q = raid(q, 'extracted', {}, [crateArmor]).profile;
  ok(!P('armor'), 'a crate-marked armour does not count');
  q = raid(q, 'extracted', fac, [rollItem('foreman_armor', 'uncommon')]).profile;
  ok(P('armor') && !P('helmet') && !q.tasks.done.includes('c2_heavy_metal'), 'raid 2: armour (any rarity) counts, still waiting for the helmet');
  q = raid(q, 'extracted', fac, [rollItem('foreman_helmet', 'legendary')]).profile;
  ok(q.tasks.done.includes('c2_heavy_metal'), 'raid 3: helmet → set complete → Task #12 done');
  const sb3 = q.stash.length; q = claim(q, 'c2_heavy_metal');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) > 0, 'reward: repair kits instead of stash slots (stash stays 50)');
  ok(levelInfo(q.tasks).level >= 13 && activeTask(q.tasks)?.id === 'c2_sewer_clue', '12 tasks: level 13, Task #13 Sewer Clue unlocks');
  // ---- Task #13 Sewer Clue (v1.165.0)
  const t13 = TASKS.find((t) => t.id === 'c2_sewer_clue')!;
  ok(TASKS.indexOf(t13) === 19 && t13.objectives.length === 6 && t13.objectives.find((o) => o.id === 'guards')!.kind === 'killTag', 'Task #13: 13th task, 6 objectives');
  const nG = (t13.objectives.find((o) => o.id === 'guards') as any).n;
  const sew = { events: ['clue:sewers', 'entrance:sewers', 'enter:sewers', 'extract:sewers'], kills: [...Array(nG)].map(() => ({ kind: 'bandit', tag: 'sguard' })).concat([{ kind: 'miniboss', tag: 'drainkeeper' }]) };
  q = raid(q, 'dead', sew).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_sewer')), 'dying in the sewers: no Task #13 progress');
  q = raid(q, 'extracted', { events: ['clue:factory', 'enter:factory', 'extract:factory'], kills: [{ kind: 'miniboss', tag: 'foreman' }] }).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_sewer')), 'a factory run gives the sewer task nothing');
  const preA = rollItem('drain_armor', 'rare');
  q = raid(q, 'extracted', sew, [preA]).profile;
  ok(q.tasks.done.includes('c2_sewer_clue') && activeTask(q.tasks)?.id === 'c2_beneath_streets' && !Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_beneath')), 'full sewer run: Task #13 done, #14 unlocks; armour from that raid does not count for #14');
  const sb4 = q.stash.length; q = claim(q, 'c2_sewer_clue');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) > 0, 'reward: repair kits instead of stash slots (stash stays 50)');
  // ---- Task #14 Beneath the Streets: armour + helmet over several sewer raids
  const t14 = TASKS.find((t) => t.id === 'c2_beneath_streets')!;
  ok(TASKS.indexOf(t14) === 20 && t14.fresh && t14.objectives.length === 5 && !t14.objectives.some((o) => o.kind === 'finish'), 'Task #14: 14th task, fresh-only, no extract step');
  const sw = { events: ['clue:sewers', 'enter:sewers', 'extract:sewers'], kills: [{ kind: 'miniboss', tag: 'drainkeeper' }] };
  q = raid(q, 'dead', sw, [rollItem('drain_armor', 'epic'), rollItem('drain_helmet', 'epic')]).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_beneath')), 'dying with the set: nothing');
  q = raid(q, 'extracted', sw, [rollItem('drain_helmet', 'common')]).profile;
  const Q = (o: string) => q.tasks.progress[`c2_beneath_streets.${o}`] ?? 0;
  ok(Q('note') && Q('enter') && Q('boss') && Q('helmet') && !Q('armor') && !q.tasks.done.includes('c2_beneath_streets'), 'raid 1: helmet only, not finished');
  q = raid(q, 'extracted', {}, [rollItem('foreman_armor', 'legendary')]).profile;
  ok(!Q('armor'), "the Foreman's armour does not count");
  q = raid(q, 'extracted', sw, [rollItem('drain_armor', 'uncommon')]).profile;
  ok(q.tasks.done.includes('c2_beneath_streets'), 'raid 2: armour → Task #14 done');
  const sb5 = q.stash.length; q = claim(q, 'c2_beneath_streets');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) > 0, 'reward: repair kits instead of stash slots (stash stays 50)');
  ok(levelInfo(q.tasks).level >= 15 && activeTask(q.tasks)?.id === 'c2_frozen_secrets', '14 tasks: level 15, Task #15 Frozen Secrets unlocks');
  // ---- Task #15 Frozen Secrets (v1.176.0): the full freezer loop incl. the Ice Pick
  const t15 = TASKS.find((t) => t.id === 'c2_frozen_secrets')!;
  ok(TASKS.indexOf(t15) === 21 && t15.objectives.length === 7 && (t15.objectives.find((o) => o.id === 'guards') as any).n === 5, 'Task #15: 15th task, 7 objectives, 5 guards');
  const pick = { def: 'ice_pick', qty: 1 } as ItemStack;
  const fz = { events: ['clue:freezer', 'entrance:freezer', 'enter:freezer', 'extract:freezer'], kills: [...Array(5)].map(() => ({ kind: 'bandit', tag: 'zguard' })).concat([{ kind: 'miniboss', tag: 'frost_butcher' }]) };
  q = raid(q, 'dead', fz, [pick]).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_frozen')) && !(q.unlocks ?? []).includes('ice_pick'), 'dying in the freezer: no progress, no Ice Pick');
  q = raid(q, 'extracted', { ...fz, events: fz.events.slice(0, 3) }, [pick]).profile; // got out another way (not "from the Freezer")
  const F = (o: string) => q.tasks.progress[`c2_frozen_secrets.${o}`] ?? 0;
  ok(F('pick') && F('guards') === 5 && F('boss') && !F('extract') && !q.tasks.done.includes('c2_frozen_secrets') && (q.unlocks ?? []).includes('ice_pick'), 'Ice Pick carried out: unlocked + counted; the freezer extraction still missing');
  q = raid(q, 'extracted', fz, [pick, rollItem('frost_armor', 'rare')]).profile; // the pick is already unlocked: another one still counts, no duplicate
  ok(q.tasks.done.includes('c2_frozen_secrets') && q.unlocks!.filter((d) => d === 'ice_pick').length === 1, 'second run (pick already unlocked): Task #15 done, no duplicate unlock');
  ok(activeTask(q.tasks)?.id === 'c2_frozen_warrior' && !Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_frozen_warrior')), 'Task #16 unlocks; armour from that raid does not count (fresh only)');
  const sb6 = q.stash.length; q = claim(q, 'c2_frozen_secrets');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) > 0, 'reward: repair kits instead of stash slots (stash stays 50)');
  // ---- Task #16 Frozen Warrior: the frost set over several raids
  const t16 = TASKS.find((t) => t.id === 'c2_frozen_warrior')!;
  ok(TASKS.indexOf(t16) === 22 && t16.fresh && !t16.objectives.some((o) => o.kind === 'finish') && t16.reward.crates?.[0] === 'crate_rare', 'Task #16: 16th task, fresh-only, no extract step, Rare crate');
  const fw = { events: ['clue:freezer', 'enter:freezer', 'extract:freezer'], kills: [{ kind: 'miniboss', tag: 'frost_butcher' }] };
  q = raid(q, 'dead', fw, [rollItem('frost_armor', 'epic'), rollItem('frost_helmet', 'epic')]).profile;
  ok(!Object.keys(q.tasks.progress).some((k) => k.startsWith('c2_frozen_warrior')), 'dying with the frost set: nothing');
  q = raid(q, 'extracted', fw, [rollItem('frost_armor', 'common')]).profile;
  const W = (o: string) => q.tasks.progress[`c2_frozen_warrior.${o}`] ?? 0;
  ok(W('armor') && !W('helmet') && !q.tasks.done.includes('c2_frozen_warrior'), 'raid 1: armour only');
  q = raid(q, 'extracted', {}, [rollItem('drain_helmet', 'legendary')]).profile;
  ok(!W('helmet'), "the Drainkeeper's helmet does not count");
  q = raid(q, 'extracted', fw, [rollItem('frost_helmet', 'uncommon')]).profile;
  ok(q.tasks.done.includes('c2_frozen_warrior'), 'raid 2: helmet → Task #16 done');
  const sb7 = q.stash.length; q = claim(q, 'c2_frozen_warrior');
  ok(q.stash.length === 50 && q.stash.reduce((a, s) => a + (s?.def === 'repair_kit' ? s.qty : 0), 0) > 0 && q.stash.some((x) => x?.def === 'crate_rare'), 'reward: repair kits instead of stash slots (stash stays 50)');
  ok(levelInfo(q.tasks).level >= 16 && !levelInfo(q.tasks).max, 'all 16 story tasks: level 16+, no top level');
}

// ---- old saves shrink to the level's size, but never lose an item
const old: any = clone(newProfile()); delete old.tasks; old.stash = Array(60).fill(null); old.loadout.backpack = Array(20).fill(null);
old.stash[55] = rollItem('axe', 'rare', makeRng(7)); old.loadout.backpack[18] = { def: 'bandage', qty: 2 };
const m = stripCurrency(old);
ok(m.stash.length === 20 && m.loadout.backpack.length === 6 && activeTask(m.tasks)?.id === 'h_foundation', 'old 60-slot save → 20 stash / 6-slot bag');
ok(m.stash.some((x) => x?.def === 'axe') && m.loadout.backpack.some((x) => x?.def === 'bandage'), 'items from removed slots moved into open slots');
const big: any = clone(newProfile()); delete big.tasks; big.stash = Array(60).fill(null).map((_, i) => i < 34 ? rollItem('axe', 'common', makeRng(200 + i)) : null);
const mb = stripCurrency(big);
ok(mb.stash.length === 34 && mb.stash.every(Boolean), 'more items than slots: the stash keeps them all (34) until some are moved out');
const units = ownedUnits(big as any).axe;
ok(ownedUnits(mb).axe === units, 'no item lost when shrinking');
{ const after = lobbyAction(mb, { type: 'pack', from: { kind: 'st', i: 0 } }); ok(after.ok && after.profile.stash.length === 33, 'emptying an extra slot removes it'); }

// ---- foundItems
ok(foundItems({ backpack: [bowL, crateBow, { def: 'arrows', qty: 5 }], equip: { primary: bowC, secondary: null, melee: null, helmet: null, armor: null, backpack: null }, quick: [] } as any, [bowC.uid!]).map((x) => x.uid).join() === bowL.uid, 'found = not brought in, not from a crate, equipment only');

// ---- map: the five areas, the Commander spawns, kill events carry the killer
const map = buildRaidMap();
const hits = Object.fromEntries(AREAS.map((a) => [a.id, 0]));
for (let x = -80; x <= 80; x += 2) for (let z = -80; z <= 100; z += 2) { const a = areaAt(map, x, z); if (a) hits[a]++; }
ok(AREAS.every((a) => hits[a.id] > 10), `every area can be entered (${AREAS.map((a) => `${a.id} ${hits[a.id]}`).join(', ')})`);
const w = new (World as any)(map, 5);
const tags = w.ai.enemies.map((e: any) => e.tag).filter(Boolean).sort().join();
ok(tags === 'butcher,commander,mason,mechanic,scrapking', `named enemies spawn every raid (${tags})`);
w.addPlayer(1); const pl = w.players.get(1);
const cmd = w.ai.enemies.find((e: any) => e.tag === 'commander');
w.ai.damage(cmd, pl, 9999, 'body');
const ev = w.drainEvents().find((e: any) => e.type === 'enemyKilled');
ok(ev && ev.killer === pl.id && ev.tag === 'commander' && ev.kind === 'miniboss', 'kill event names the killer and the tag');

// ---- tracker: provisional notifications
const tr = new RaidTracker(newProfile().tasks, []);
ok(tr.check(newProfile().loadout).length === 0, 'tracker: nothing to report at the start (extract objective is not announced)');
const HOME = TASKS.filter((t) => t.id.startsWith('h_')).map((t) => t.id);
const t2 = { ...newProfile().tasks, done: HOME, claimed: HOME };
const tr2 = new RaidTracker(t2, []);
tr2.visit('megamart');
const msg = tr2.check(newProfile().loadout);
ok(msg.length === 1 && /Mega Mart/.test(msg[0]), `tracker: area discovered → "${msg[0]}"`);
ok(tr2.check(newProfile().loadout).length === 0, 'tracker: each step is announced once');

// ---- v1.159.0: levels (XP from tasks only) + PvP kill info
{
  let q = newProfile();
  ok(levelInfo(q.tasks).level === 1 && xpOf(q.tasks) === 0, 'new player is level 1 with 0 XP');
  ok(levelOf(0).level === 1 && levelOf(99).level === 1 && levelOf(100).level === 2 && levelOf(225).level === 3 && levelOf(224).level === 2, 'level curve: 100, then +125, +150 … XP');
  ok(levelOf(100).need === 125 && levelOf(100).into === 0 && levelOf(260).into === 35, 'level bar: XP into the level / XP the level needs');
  const all = TASKS.reduce((a, t) => a + taskXp(t), 0);
  ok(all > 26000 && levelOf(all).level > 40 && xpForLevel(levelOf(all).level + 1) > all, `every task = ${all} XP = level ${levelOf(all).level}`);
  ok(levelOf(1e6).level > 100, 'no top level');
  q = { ...q, tasks: applyLive(applyLive(q.tasks, 'pickup:planks').state, 'built:found').state };
  const r1 = raid(q, 'extracted', { visited: [] });
  ok(!!r1.receipt?.tasks?.xp && r1.receipt.tasks.xp[1] > r1.receipt.tasks.xp[0], 'extracting on task 1 gives XP shown on results');
  ok(levelInfo(r1.profile.tasks).level >= 2, 'first task done = level 2+');
  const st0 = q.stats;
  ok(JSON.stringify(st0) === JSON.stringify(newProfile().stats), 'levels do not touch stats');
}
{
  const map = buildRaidMap(1);
  const w = new World(map, 7);
  w.addPlayer(1); w.addPlayer(2);
  (w as any).damage(2, 1, 9999, 'body', 'axe');
  ok(w.players.get(1)!.hp > 0 && !w.events.some((e: any) => e.type === 'playerKilled'), 'co-op: friendly fire is off by default');
  w.friendlyFire = true;
  (w as any).damage(2, 1, 9999, 'body', 'axe');
  const ev = w.events.find((e: any) => e.type === 'playerKilled') as any;
  ok(!!ev && ev.victim === 1 && ev.killer === 2, 'player kills player → playerKilled event with killer id');
  ok(w.players.get(1)!.killedBy === 2 && w.players.get(1)!.status === 'dead', 'victim remembers who killed it');
}
