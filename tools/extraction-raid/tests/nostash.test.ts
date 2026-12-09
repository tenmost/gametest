// v1.220.0 (Dainis): no stash — what you carry out stays in your bag; bags you find set the backpack size; the main
// map is for materials (weapons + armour only in dungeons / on bosses); finished tasks pay out by themselves.
import { ECON, autoClaim, newProfile, settleRaid, startRaid, takeSupply, type Profile } from '../src/meta/economy';
import { applyLive, activeTask } from '../src/meta/tasks';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { ITEMS } from '../src/sim/items';
import { DUNGEONS } from '../src/sim/dungeons';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
ok(ECON.noStash, 'the game runs without a stash');

// ---- profile: starter bag, bandages in it
let p: Profile = newProfile();
ok(p.loadout.backpack.length === 6 && p.loadout.equip.backpack?.def === 'backpack_basic', 'new player: 6-slot starter bag');
ok(p.loadout.backpack.some((x) => x?.def === 'bandage') && !p.stash.some(Boolean), 'the starter bandages are in the bag, nothing in the supplies');

// ---- extracting keeps the bag's contents (no stash)
let rid = 1;
const raid = (q: Profile, outcome: 'extracted' | 'dead', put: any[] = []) => {
  const s = startRaid(q, `r${rid++}`); if (!s.ok) throw new Error(s.error);
  const inv = clone(s.kit);
  for (const it of put) inv.backpack[inv.backpack.indexOf(null)] = it;
  const r = settleRaid(s.profile, { raidId: s.profile.activeRaid!.id, outcome, inventory: inv, time: 300, extract: outcome === 'extracted' ? 'E' : null, facts: { visited: [], kills: [], broughtIn: [] } });
  if (!r.ok) throw new Error(r.error); return r;
};
const bow = rollItem('akr47', 'rare', makeRng(3));
let r = raid(p, 'extracted', [bow, { def: 'scrap', qty: 3 }, { def: 'planks', qty: 20 }]); p = r.profile;
ok(p.loadout.backpack.some((x) => x?.uid === bow.uid) && p.loadout.backpack.some((x) => x?.def === 'scrap'), 'extracted: the bow and scrap stay in your bag');
ok(!p.loadout.backpack.some((x) => x?.def === 'planks') && !p.stash.some(Boolean), 'building materials are not kept; nothing goes to a stash');
r = raid(p, 'dead'); p = r.profile;
ok(!p.loadout.backpack.some((x) => x?.uid === bow.uid) && p.loadout.backpack.length === 6 && p.loadout.backpack.some((x) => x?.def === 'bandage') && !!p.loadout.equip.melee, 'dead: bag lost — you start over with the axe, the starter bag and bandages');

// ---- a hiking pack carried out stays worn (12 slots next raid)
const pk = newProfile(); pk.loadout.equip.backpack = { def: 'backpack_hiking', qty: 1 };
r = raid(pk, 'extracted'); ok(r.profile.loadout.equip.backpack?.def === 'backpack_hiking' && r.profile.loadout.backpack.length === 12, 'a hiking backpack you wear out stays — 12 slots next raid');

// ---- tasks pay out by themselves: recipes, and crates / bags into the supplies
let q = newProfile();
for (const ev of ['pickup:planks', 'built:found', 'built:wall', 'built:wall', 'built:wall', 'built:doorway', 'built:door', 'built:bench', 'built:matbox', 'built:bed']) q = { ...q, tasks: applyLive(q.tasks, ev).state };
q = autoClaim(q);
ok(q.tasks.claimed.includes('h_foundation') && q.tasks.claimed.includes('h_bench'), 'finished home tasks are claimed by themselves');
r = raid(q, 'extracted'); q = autoClaim(r.profile);
const si = q.stash.findIndex((x) => x?.def === 'backpack_hiking');
ok(q.tasks.claimed.includes('h_bed') && si >= 0 && activeTask(q.tasks)?.id === 'h_breakin', 'Somewhere to Sleep → a hiking backpack waits in your supplies');
const t1 = takeSupply(q, si);
ok(t1.ok && (t1.profile.loadout.equip.backpack?.def === 'backpack_hiking' || t1.profile.loadout.backpack.some((x) => x?.def === 'backpack_hiking')) && !t1.profile.stash[si], 'taking it puts it in your bag');
const full = clone(q); full.loadout.backpack = full.loadout.backpack.map(() => ({ def: 'bandage', qty: 1 }));
full.stash[0] = { def: 'crate_common', qty: 1 };
ok(!takeSupply(full, 0).ok && full.stash[0]?.def === 'crate_common', 'a crate with no room in your bag stays in the supplies');
const roomy = clone(q); roomy.stash[0] = { def: 'crate_common', qty: 1 };
const t2 = takeSupply(roomy, 0, makeRng(4));
ok(t2.ok && (t2.items?.length ?? 0) >= 1 && !t2.profile.stash[0], 'a reward crate opens straight into your bag');
// v1.221.2: weapons + armour from the supplies go straight on you (swap: the old one goes back to the supplies)
{ const g = clone(q); g.stash[0] = rollItem('akr47', 'rare', makeRng(8)); g.stash[1] = rollItem('steel_armor' in ITEMS ? 'steel_armor' : 'leather_armor', 'common', makeRng(9));
  const a1 = takeSupply(g, 0); const eq = a1.ok ? Object.values(a1.profile.loadout.equip).find((x) => x?.def === 'akr47') : null;
  ok(a1.ok && !!eq && !a1.profile.stash[0], 'a weapon from the supplies goes on you');
  const g2 = clone(a1.profile!); g2.stash[0] = rollItem('akr47', 'common', makeRng(10)); g2.stash[2] = rollItem('akr47', 'common', makeRng(11));
  const a2 = takeSupply(takeSupply(g2, 0).profile!, 2);
  ok(a2.ok && a2.profile.stash.some((x) => x?.def === 'akr47'), 'when every slot is full it swaps, and the old one goes back to the supplies');
  const a3 = takeSupply(g, 1); ok(a3.ok && !!a3.profile.loadout.equip.armor, 'armour goes on you'); }

// ---- loot: the main map has materials, the dungeons gear + bigger bags
const map = buildRaidMap();
let gear = 0, mats = 0, hiking = 0, regGear = 0;
for (let s = 0; s < 8; s++) {
  const w = new World(map, 500 + s);
  for (const b of w.breakables) for (const it of b.items) { if (it.uid && !ITEMS[it.def].exclusive) gear++; if (['planks', 'scrap', 'bricks', 'metal_sheet'].includes(it.def)) mats++; if (it.def === 'backpack_hiking') hiking++; }
  for (const l of w.loot) if (l.item?.uid && !ITEMS[l.def].gun) gear++; // the AKR-47 test rifles by the planks are on purpose (Dec 2026)
  for (const e of w.ai.enemies) if (!e.type.boss && e.kind !== 'miniboss') { if (e.loot.some((x) => x.uid) || e.wornDrop > 0) regGear++; }
}
ok(gear === 0 && mats > 100, `main map crates + loose spots: no weapons / armour, ${mats} material stacks in 8 raids`);
ok(hiking > 0, `hiking backpacks turn up in main-map red crates (${hiking} in 8 raids)`);
ok(regGear === 0, 'regular enemies on the main map drop no gear');
const bossGear = new World(map, 77).ai.enemies.filter((e) => e.kind === 'miniboss' || e.type.boss).some((e) => e.loot.some((x) => x.uid) || e.wornDrop > 0);
ok(bossGear, 'bosses and mini-bosses still carry gear');
let dg = 0, dgBag = 0;
for (const d of Object.values(DUNGEONS)) for (let s = 0; s < 6; s++) {
  const w = new World(d.buildMap(), 900 + s);
  for (const b of w.breakables) for (const it of b.items) { if (it.uid) dg++; if (it.def === 'backpack_military' || it.def === 'backpack_hiking') dgBag++; }
  for (const e of w.ai.enemies) for (const it of e.loot) if (it.def === 'backpack_military') dgBag++;
}
ok(dg > 0 && dgBag > 0, `dungeons keep their gear (${dg}) and hide bigger backpacks (${dgBag})`);

console.log(fails ? `${fails} failed` : 'all ok');
if (fails) process.exitCode = 1;
