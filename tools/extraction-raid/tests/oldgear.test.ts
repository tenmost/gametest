// v1.240.0: the bow / stone shooter and arrows / stones are gone — old saves get rifles + rounds, nothing generates them.
import { stripCurrency, newProfile } from '../src/meta/economy';
import { rollItem, upgradeInventory } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { ITEMS, isGeneratable } from '../src/sim/items';
import { LOOT_SOURCES } from '../src/sim/lootConfig';
import { ENEMY_TYPES } from '../src/sim/ai/enemyConfig';
import { CRATES } from '../src/meta/crates';
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const OLD = ['bow', 'stone_shooter', 'arrows', 'stones'];
ok(OLD.every((d) => !isGeneratable(d)), 'old weapons + ammo are never generated');
ok(Object.values(LOOT_SOURCES).every((s) => s.types.every(([d]) => !OLD.includes(d))), 'no loot source has them');
ok(Object.values(ENEMY_TYPES).every((t) => t.weapons.every(([d]) => !OLD.includes(d))), 'no enemy type carries them');
ok(Object.values(CRATES).every((r) => r.every((x) => x.types.every((d) => !OLD.includes(d)))), 'no reward crate holds them');
const p: any = newProfile();
p.loadout.equip.primary = rollItem('bow', 'epic', makeRng(1));
p.loadout.backpack[0] = { def: 'arrows', qty: 30 }; p.loadout.backpack[1] = { def: 'stones', qty: 10 };
p.stash.push(rollItem('stone_shooter', 'rare', makeRng(2)));
const q = stripCurrency(JSON.parse(JSON.stringify(p)));
ok(q.loadout.equip.primary?.def === 'akr47' && q.loadout.equip.primary.rarity === 'epic', 'an old Epic Arrow Thrower becomes an Epic AKR-47');
ok(q.loadout.backpack[0]?.def === 'rounds_hp' && q.loadout.backpack[0].qty === 10 && q.loadout.backpack[1]?.qty === 3, '3 arrows / stones → 1 HP round');
ok(q.stash.some((s: any) => s?.def === 'akr47' && s.rarity === 'rare'), 'old supplies are converted too');
// a saved world's inventory
const inv: any = { equip: { primary: rollItem('bow', 'common', makeRng(3)) }, backpack: [{ def: 'stones', qty: 2 }], quick: ['arrows', 'bandage'] };
upgradeInventory(inv);
ok(inv.equip.primary.def === 'akr47' && inv.backpack[0].def === 'rounds_hp' && inv.backpack[0].qty === 1 && inv.quick[0] === null, 'saved-world bags are converted when you join');
// a raid: no arrows / stones anywhere
let bad = 0;
for (let s = 1; s <= 6; s++) {
  const w = new World(buildRaidMap(), s);
  for (const l of w.loot) if (OLD.includes(l.def)) bad++;
  for (const b of w.breakables) for (const it of b.items) if (OLD.includes(it.def)) bad++;
  for (const e of w.ai.enemies) { if (OLD.includes(e.weapon.def)) bad++; for (const it of e.loot) if (OLD.includes(it.def)) bad++; }
}
ok(bad === 0, `no old weapon or ammo in 6 raids (${bad})`);
ok(!!ITEMS.akr47.gun, 'rifles exist');
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
