import { newProfile, startRaid, settleRaid, purchase, lobbyAction, ownedUnits, type Profile } from '../src/meta/economy';
import { ECONOMY, SHOP } from '../src/sim/config';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));

let p: Profile = newProfile();
ok(p.money === ECONOMY.startingMoney && p.loadout.equip.melee?.def === 'axe' && !!p.loadout.equip.melee.uid && p.loadout.equip.melee.rarity === 'common', `new player: $${p.money}, rolled Common axe`);

// Shop: every purchase is a unique Common instance with rolled stats
const bow = SHOP.find((o) => o.id === 'bow')!;
let r: any = purchase(p, 'bow'); ok(r.ok && r.profile.money === p.money - bow.price && ownedUnits(r.profile).bow === 1, 'buy bow → stash, money deducted');
p = r.profile;
const boughtBow = p.stash.find((s) => s?.def === 'bow')!;
ok(!!boughtBow.uid && boughtBow.rarity === 'common' && !!boughtBow.stats?.damage && boughtBow.dur === boughtBow.stats.durability, 'bought bow is a Common instance with stats and full durability');
const poor = { ...clone(p), money: 10 };
ok(!purchase(poor, 'bow').ok && purchase(poor, 'bow').profile.money === 10, 'cannot buy without enough money');
const full = clone(p); full.stash = full.stash.map(() => ({ def: 'stones', qty: 1 }));
ok(purchase(full, 'axe').error === 'Stash is full', 'cannot buy into a full stash');
p = purchase(p, 'leather_armor').profile; p = purchase(p, 'stone_shooter').profile;
const uids = p.stash.filter(Boolean).map((s) => s!.uid);
ok(new Set(uids).size === uids.length, 'every bought item has its own uid');

// Stash ↔ loadout
const bi = p.stash.findIndex((s) => s?.def === 'bow');
r = lobbyAction(p, { type: 'equip', from: { kind: 'st', i: bi } }); ok(r.ok && r.profile.loadout.equip.primary?.uid === boughtBow.uid, 'equip bow from stash (same instance)');
p = r.profile;
p = lobbyAction(p, { type: 'equip', from: { kind: 'st', i: p.stash.findIndex((s) => s?.def === 'leather_armor') } }).profile;
ok(p.loadout.equip.armor?.def === 'leather_armor', 'equip leather armour from stash');
p = lobbyAction(p, { type: 'pack', from: { kind: 'st', i: p.stash.findIndex((s) => s?.def === 'stone_shooter') } }).profile;
ok(p.loadout.backpack.some((s) => s?.def === 'stone_shooter') || p.loadout.equip.secondary?.def === 'stone_shooter', 'pack stone shooter');
ok(!lobbyAction(p, { type: 'unequip', from: { kind: 'eq', slot: 'backpack' } }).ok, 'starter backpack stays equipped');
const before = JSON.stringify(ownedUnits(p));
const beforeIds = JSON.stringify([...p.stash, ...p.loadout.backpack, ...Object.values(p.loadout.equip)].filter((s) => s?.uid).map((s) => s!.uid).sort());
let q = p;
for (let i = 0; i < 30; i++) {
  const a = [{ type: 'unequip', from: { kind: 'eq', slot: 'primary' } }, { type: 'equip', from: { kind: 'st', i: q.stash.findIndex((s) => s?.def === 'bow') } },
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
ok(s1.kit!.backpack.some((s) => s?.def === 'arrows'), 'raid ammo issued for the bow');
ok(!lobbyAction(s1.profile, { type: 'store', from: { kind: 'bp', i: 0 } }).ok && !purchase(s1.profile, 'axe').ok, 'no stash/shop changes while gear is in a raid');

// Raid: extract with looted gear, leftover ammo and legacy valuables
const kit = clone(s1.kit!);
const looted = rollItem('steel_helmet', 'epic', makeRng(7));
looted.dur = 33; // damaged in the raid
const free = (k: typeof kit) => k.backpack.findIndex((s) => !s);
kit.backpack[free(kit)] = looted;
kit.backpack[free(kit)] = { def: 'watch', qty: 1 };
kit.equip.primary!.dur = (kit.equip.primary!.dur ?? 0) - 9; // the bow was used
const st = settleRaid(s1.profile, { raidId: 'raid-1', outcome: 'extracted', inventory: kit, time: 300, extract: 'A' });
ok(st.ok && st.receipt!.earnings === 0 && st.profile.money === s1.profile.money, 'extracted: no money rewards (moneyRewards off)');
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
ok(d.ok && !d.profile.loadout.equip.primary && !d.profile.loadout.equip.armor && d.profile.money === p.money, 'death: loadout lost, money unchanged');
ok(JSON.stringify(d.profile.stash) === JSON.stringify(stashBefore), 'death: stash untouched');
ok(d.receipt!.lost.some((x) => x.uid === boughtBow.uid) && d.receipt!.earnings === 0, 'death receipt lists lost gear, $0');
p = d.profile;

// Broke player with no weapons still gets a free melee weapon
const broke = clone(p); broke.money = 0; broke.stash = broke.stash.map(() => null);
const s3 = startRaid(broke, 'raid-3');
ok(s3.ok && s3.kit!.equip.melee?.def === ECONOMY.freeMelee && s3.freeMelee, 'no gear + no money: free melee weapon to enter raid');
// Abandoned raid (game closed mid-raid) counts as a loss
const ab = settleRaid(s3.profile, { raidId: 'raid-3', outcome: 'abandoned', inventory: s3.profile.loadout, time: 0, extract: null });
ok(ab.ok && !ab.profile.activeRaid && ab.profile.stats.mia === p.stats.mia + 1, 'abandoned raid settles as a loss');
ok(!settleRaid(p, { raidId: 'nope', outcome: 'extracted', inventory: p.loadout, time: 1, extract: 'A' }).ok, 'cannot settle a raid that was never started');
