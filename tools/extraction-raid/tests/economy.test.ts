import { ECON } from '../src/meta/economy'; ECON.noStash = false; // the old stash path (v1.220.0 switched it off in the game)
import { newProfile, startRaid, settleRaid, lobbyAction, ownedUnits, addInstanceToStash, stripCurrency, stashOver, isCommonGear, scrapCount, type Profile } from '../src/meta/economy';
import { newStack } from '../src/sim/items';
import { ECONOMY } from '../src/sim/config';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

let p: Profile = newProfile();
ok(!('money' in p) && p.loadout.equip.melee?.def === 'axe' && !!p.loadout.equip.melee.uid && p.loadout.equip.melee.rarity === 'common', 'new player: no currency, rolled Common axe');
ok(Object.keys(p.stats).join() === 'raids,extracted,died,mia', 'stats have no money fields');
const old = stripCurrency({ ...clone(p), money: 4321, stats: { ...p.stats, earned: 9, bestRaid: 8, spent: 7 } });
ok(!('money' in old) && !('earned' in old.stats) && !('spent' in old.stats) && old.loadout.equip.melee?.uid === p.loadout.equip.melee!.uid, 'old saves: money and earnings stats are removed, gear kept');

// Gear found in earlier raids (no shop: put test items straight into the stash)
for (const [def, seed] of [['akr47', 1], ['leather_armor', 2], ['arx4', 3]] as const) addInstanceToStash(p.stash, rollItem(def, 'common', makeRng(seed)));
const boughtBow = p.stash.find((s) => s?.def === 'akr47')!;
ok(!!boughtBow.uid && boughtBow.rarity === 'common' && !!boughtBow.stats?.damage, 'stash bow is a Common instance with stats');
const uids = p.stash.filter(Boolean).map((s) => s!.uid);
ok(new Set(uids).size === uids.length, 'every item has its own uid');

// Stash ↔ loadout
const bi = p.stash.findIndex((s) => s?.def === 'akr47');
r = lobbyAction(p, { type: 'equip', from: { kind: 'st', i: bi } }); ok(r.ok && r.profile.loadout.equip.primary?.uid === boughtBow.uid, 'equip bow from stash (same instance)');
p = r.profile;
p = lobbyAction(p, { type: 'equip', from: { kind: 'st', i: p.stash.findIndex((s) => s?.def === 'leather_armor') } }).profile;
ok(p.loadout.equip.armor?.def === 'leather_armor', 'equip leather armour from stash');
p = lobbyAction(p, { type: 'pack', from: { kind: 'st', i: p.stash.findIndex((s) => s?.def === 'arx4') } }).profile;
ok(p.loadout.backpack.some((s) => s?.def === 'arx4') || p.loadout.equip.secondary?.def === 'arx4', 'pack ARX-4');
ok(!lobbyAction(p, { type: 'unequip', from: { kind: 'eq', slot: 'backpack' } }).ok, 'starter backpack stays equipped');
const before = JSON.stringify(ownedUnits(p));
const beforeIds = JSON.stringify([...p.stash, ...p.loadout.backpack, ...Object.values(p.loadout.equip)].filter((s) => s?.uid).map((s) => s!.uid).sort());
let q = p;
for (let i = 0; i < 30; i++) {
  const a = [{ type: 'unequip', from: { kind: 'eq', slot: 'primary' } }, { type: 'equip', from: { kind: 'st', i: q.stash.findIndex((s) => s?.def === 'akr47') } },
    { type: 'unequip', from: { kind: 'eq', slot: 'armor' } }, { type: 'equip', from: { kind: 'st', i: q.stash.findIndex((s) => s?.def === 'leather_armor') } },
    { type: 'move', from: { kind: 'st', i: 0 }, to: { kind: 'st', i: 59 } }][i % 5] as any;
  const rr = lobbyAction(q, a); if (rr.ok) q = rr.profile;
}
const afterIds = JSON.stringify([...q.stash, ...q.loadout.backpack, ...Object.values(q.loadout.equip)].filter((s) => s?.uid).map((s) => s!.uid).sort());
ok(JSON.stringify(ownedUnits(q)) === before && afterIds === beforeIds, 'shuffling items around never changes totals or ids (no duplication)');
const bowAfter = [...q.stash, ...Object.values(q.loadout.equip)].find((s) => s?.uid === boughtBow.uid)!;
ok(JSON.stringify(bowAfter.stats) === JSON.stringify(boughtBow.stats), 'stats unchanged after moving between stash and loadout');

// Raid start: ranged weapons get raid ammo
const s1 = startRaid(p, 'raid-1');
ok(s1.ok && !!s1.profile.activeRaid, 'start raid locks loadout');
ok(!s1.kit!.backpack.some((s) => s?.def === 'rounds_hp'), 'no free rounds for a rifle (v1.240.0: rounds are found)');
ok(!lobbyAction(s1.profile, { type: 'store', from: { kind: 'bp', i: 0 } }).ok, 'no stash changes while gear is in a raid');

// Raid: extract with looted gear, leftover ammo and legacy valuables
const kit = clone(s1.kit!);
const looted = rollItem('steel_helmet', 'epic', makeRng(7));
looted.dur = 33; // damaged in the raid
const free = (k: typeof kit) => k.backpack.findIndex((s) => !s);
kit.backpack[free(kit)] = looted;
kit.backpack[free(kit)] = { def: 'watch', qty: 1 };
kit.equip.primary!.dur = (kit.equip.primary!.dur ?? 0) - 9; // the bow was used
const st = settleRaid(s1.profile, { raidId: 'raid-1', outcome: 'extracted', inventory: kit, time: 300, extract: 'A' });
ok(st.ok && !('earnings' in st.receipt!) && !('sold' in st.receipt!) && !('money' in st.profile), 'extracted: no currency, no selling');
const inStash = st.profile.stash.find((s) => s?.uid === looted.uid);
ok(!!inStash && inStash.dur === 33 && inStash.rarity === 'epic' && JSON.stringify(inStash.stats) === JSON.stringify(looted.stats), 'looted helmet in stash with exact stats, rarity and durability');
ok(st.profile.loadout.equip.primary?.uid === boughtBow.uid && st.profile.loadout.equip.primary!.dur === kit.equip.primary!.dur, 'equipped bow stays equipped with its worn durability');
ok(!ownedUnits(st.profile).arrows && !ownedUnits(st.profile).watch, 'ammo and valuables are not kept');
ok(st.receipt!.kept.some((s) => s.uid === looted.uid) && st.receipt!.kept.some((s) => s.uid === boughtBow.uid), 'results list the extracted items');
const again = settleRaid(st.profile, { raidId: 'raid-1', outcome: 'extracted', inventory: kit, time: 300, extract: 'A' });
ok(!again.ok && st.profile.stash.filter((s) => s?.uid === looted.uid).length === 1, 'same raid cannot be settled twice (no duplication)');
p = st.profile;

// Persistence round trip: JSON (localStorage) keeps every stat exactly
const reloaded: Profile = JSON.parse(JSON.stringify(p));
ok(JSON.stringify(reloaded.stash.find((s) => s?.uid === looted.uid)) === JSON.stringify(inStash), 'stats survive save/reload');

// Raid: death loses loadout only
const stashBefore = clone(p.stash);
const s2 = startRaid(p, 'raid-2');
const d = settleRaid(s2.profile, { raidId: 'raid-2', outcome: 'dead', inventory: s2.kit!, time: 120, extract: null });
ok(d.ok && !d.profile.loadout.equip.primary && !d.profile.loadout.equip.armor, 'death: loadout lost');
ok(JSON.stringify(d.profile.stash) === JSON.stringify(stashBefore), 'death: stash untouched');
ok(d.receipt!.lost.some((x) => x.uid === boughtBow.uid), 'death receipt lists lost gear');
p = d.profile;

// Broke player with no weapons still gets a free melee weapon
const broke = clone(p); broke.stash = broke.stash.map(() => null);
const s3 = startRaid(broke, 'raid-3');
ok(s3.ok && s3.kit!.equip.melee?.def === ECONOMY.freeMelee && s3.freeMelee, 'no gear: free melee weapon to enter raid');
// Abandoned raid (game closed mid-raid) counts as a loss
const ab = settleRaid(s3.profile, { raidId: 'raid-3', outcome: 'abandoned', inventory: s3.profile.loadout, time: 0, extract: null });
ok(ab.ok && !ab.profile.activeRaid && ab.profile.stats.mia === p.stats.mia + 1, 'abandoned raid settles as a loss');
ok(!settleRaid(p, { raidId: 'nope', outcome: 'extracted', inventory: p.loadout, time: 1, extract: 'A' }).ok, 'cannot settle a raid that was never started');

// ---- v1.171.0: throw items away + an old over-full stash (60 items, room for 20) ----
{
  const sc = stripCurrency;
  const rng = makeRng(77);
  let q: any = newProfile();
  q.stash = Array.from({ length: 60 }, (_, i) => rollItem(i % 3 ? 'axe' : 'wood_helmet', i % 2 ? 'common' : 'rare', rng));
  q = sc(q);
  ok(q.stash.length === 60 && stashOver(q) === 40, `old 60-item save keeps every item, 40 over the 20-slot limit (${q.stash.length}, over ${stashOver(q)})`);
  const r1 = lobbyAction(q, { type: 'discard', from: { kind: 'st', i: 0 } });
  ok(r1.ok && r1.profile.stash.filter(Boolean).length === 59, 'Throw away removes exactly one item');
  const eqTry = lobbyAction(r1.profile, { type: 'discard', from: { kind: 'eq', slot: 'backpack' } });
  ok(!eqTry.ok, 'equipped items can\'t be thrown away from the equip slot');
  const nCommon = r1.profile.stash.filter((x: any) => x && isCommonGear(x)).length;
  const r2 = lobbyAction(r1.profile, { type: 'discardCommon' });
  ok(r2.ok && r2.profile.stash.filter(Boolean).length === 59 - nCommon && !r2.profile.stash.some((x: any) => x && isCommonGear(x)), `throw away all Common removes ${nCommon} common pieces, keeps the rest`);
  ok(r2.profile.stash.length >= 20 && (stashOver(r2.profile) === 0) === (r2.profile.stash.length === 20), `stash shrinks back toward its real size once items are gone (${r2.profile.stash.length} slots, over ${stashOver(r2.profile)})`);
}

// ---- v1.172.0: scrap gear into parts, spend parts at the workbench ----
{
  const rng = makeRng(5);
  let q: any = newProfile();
  q.stash[0] = rollItem('axe', 'rare', rng); q.stash[1] = rollItem('wood_helmet', 'common', rng); q.stash[2] = rollItem('wood_armor', 'common', rng);
  q = stripCurrency(q);
  const a = lobbyAction(q, { type: 'scrap', from: { kind: 'st', i: 0 } } as any);
  ok(a.ok && scrapCount(a.profile) === 4 && !a.profile.stash.some((x: any) => x?.def === 'axe'), `scrapping a Rare axe gives 4 parts (${a.ok && scrapCount(a.profile)})`);
  const b = lobbyAction(a.profile, { type: 'scrapCommon' } as any);
  ok(b.ok && scrapCount(b.profile) === 6, `scrap all Common adds 1 part per piece (${b.ok && scrapCount(b.profile)})`);
  const c = lobbyAction(b.profile, { type: 'craft', recipe: 'bandage' } as any);
  const band = (pp: any) => pp.stash.reduce((n: number, x: any) => n + (x?.def === 'bandage' ? x.qty : 0), 0);
  ok(c.ok && scrapCount(c.profile) === 3 && band(c.profile) === band(b.profile) + 1, 'a bandage costs 3 parts');
  ok(!lobbyAction(c.profile, { type: 'craft', recipe: 'arrows' } as any).ok, 'no arrows recipe any more (v1.240.0)');
  const d = { profile: c.profile }; d.profile.stash = d.profile.stash.map((x: any) => (x?.def === 'scrap' ? { ...x, qty: 1 } : x));
  ok(!lobbyAction(d.profile, { type: 'craft', recipe: 'bandage' } as any).ok, 'not enough parts → refused, nothing lost');
  ok(!lobbyAction(d.profile, { type: 'scrap', from: { kind: 'eq', slot: 'backpack' } } as any).ok, 'equipped gear and the backpack can\'t be scrapped');
}

// ---- Storage boxes (v1.193.0) ----
{

  const rng = makeRng(77);
  let q: any = stripCurrency(newProfile());
  q.stash[0] = newStack('box_armor'); q.stash[1] = newStack('box_ammo'); q.stash[2] = newStack('box_scrap');
  q.stash[3] = rollItem('leather_armor', 'rare', rng); q.stash[4] = rollItem('steel_helmet', 'common', rng); q.stash[5] = rollItem('akr47', 'common', rng);
  q.stash[6] = newStack('rounds_hp', 20);
  const units = (x: any) => JSON.stringify(Object.entries(ownedUnits(x)).sort());
  const units0 = units(q);
  const armUid = q.stash[3].uid;
  let a = lobbyAction(q, { type: 'boxIn', from: { kind: 'st', i: 3 } } as any);
  ok(a.ok && !a.profile.stash[3] && a.profile.stash[0]!.box![0]?.uid === armUid, 'armour goes into the armour box (same item)');
  a = lobbyAction(a.profile, { type: 'boxIn', from: { kind: 'st', i: 4 } } as any);
  ok(a.ok && a.profile.stash[0]!.box!.filter(Boolean).length === 2, 'a helmet goes into the armour box too');
  ok(!lobbyAction(a.profile, { type: 'boxIn', from: { kind: 'st', i: 5 } } as any).ok, 'a weapon has no box → refused');
  ok(!lobbyAction(a.profile, { type: 'boxIn', from: { kind: 'st', i: 5 }, box: 0 } as any).ok, 'a weapon can\'t go into the armour box');
  a = lobbyAction(a.profile, { type: 'boxIn', from: { kind: 'st', i: 6 } } as any);
  ok(a.ok && a.profile.stash[1]!.box![0]?.qty === 20, 'rounds go into the ammo box');
  ok(units(a.profile) === units0, 'boxing items never adds or removes anything');
  ok(!lobbyAction(a.profile, { type: 'move', from: { kind: 'st', i: 5 }, to: { kind: 'bx', b: 0, i: 5 } } as any).ok, 'dragging a weapon into an armour-box slot is refused');
  ok(!lobbyAction(a.profile, { type: 'pack', from: { kind: 'st', i: 0 } } as any).ok, 'a box can\'t go into the backpack');
  ok(!lobbyAction(a.profile, { type: 'discard', from: { kind: 'st', i: 0 } } as any).ok, 'a box with things inside can\'t be thrown away');
  ok(!lobbyAction(a.profile, { type: 'move', from: { kind: 'st', i: 0 }, to: { kind: 'bx', b: 1, i: 3 } } as any).ok, 'a box can\'t go inside another box');
  let e = lobbyAction(a.profile, { type: 'equip', from: { kind: 'bx', b: 0, i: 0 } } as any);
  ok(e.ok && e.profile.loadout.equip.armor?.uid === armUid, 'equip armour straight out of the box');
  e = lobbyAction(e.profile, { type: 'pack', from: { kind: 'bx', b: 1, i: 0 } } as any);
  ok(e.ok && e.profile.loadout.backpack.some((x: any) => x?.def === 'rounds_hp' && x.qty === 20), 'rounds from the box into the backpack');
  ok(units(e.profile) === units0, 'equip / pack from a box keep every item');
  // moving the box keeps its contents
  const m = lobbyAction(e.profile, { type: 'move', from: { kind: 'st', i: 0 }, to: { kind: 'st', i: 12 } } as any);
  ok(m.ok && m.profile.stash[12]?.def === 'box_armor' && m.profile.stash[12]!.box!.filter(Boolean).length === 1, 'moving a box in the stash keeps what is inside');
  // scrap parts land in the scrap box and the workbench uses them
  let s2 = lobbyAction(m.profile, { type: 'scrap', from: { kind: 'st', i: 5 } } as any);
  ok(s2.ok && s2.profile.stash[2]!.box![0]?.def === 'scrap' && scrapCount(s2.profile) === 1, 'scrap parts go into the scrap box');
  // after a raid, found gear goes straight into a box that takes it
  const st = startRaid(s2.profile, 'rbox');
  const inv = clone(st.kit);
  inv.backpack[0] = rollItem('wood_armor', 'uncommon', rng); inv.backpack[1] = { def: 'bandage', qty: 2 };
  const done = settleRaid(st.profile, { raidId: 'rbox', outcome: 'extracted', inventory: inv, time: 60, extract: 'E' });
  ok(done.ok && done.profile.stash[12]!.box!.some((x: any) => x?.def === 'wood_armor'), 'armour found in a raid goes into the armour box');
  ok(done.ok && done.profile.stash.some((x: any) => x?.def === 'bandage'), 'things with no box still go to the stash');
  // a full box: the rest goes to free stash slots
  let f: any = stripCurrency(newProfile()); f.stash[0] = newStack('box_weapon');
  for (let i = 0; i < 11; i++) f.stash[i + 1] = rollItem('axe', 'common', rng);
  for (let i = 1; i <= 11; i++) { const r2 = lobbyAction(f, { type: 'boxIn', from: { kind: 'st', i } } as any); if (r2.ok) f = r2.profile; else { ok(i === 11 && r2.error === 'The box is full', 'the 11th weapon: box full, item stays'); } }
  ok(f.stash[0].box.filter(Boolean).length === 10 && f.stash[11]?.def === 'axe', 'a weapon box holds exactly 10');
}
