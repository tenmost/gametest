// v1.199.0: rare repair kits (bosses, one per dungeon, 1–2 on the main map), in-raid use, 50-slot stash, sort,
// Legendary only from bosses, the Frost Butcher's Legendary set.
import { World } from '../src/sim/World';
import { buildRaidMap } from '../src/sim/mapData';
import { DUNGEONS } from '../src/sim/dungeons';
import { ITEMS } from '../src/sim/items';
import { rollItem, rollFromSource } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { STASH_MAX, TASKS } from '../src/meta/tasks';
import { sortedStash, RECIPES } from '../src/meta/economy';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const kitsIn = (a: { def: string; qty: number }[]) => a.filter((s) => s.def === 'repair_kit').reduce((n, s) => n + s.qty, 0);
const map = buildRaidMap();
let allOk = true, minC = 9, maxC = 0;
for (let seed = 1; seed <= 25; seed++) {
  const w = new World(map, seed);
  const crate = w.breakables.reduce((n, b) => n + kitsIn(b.items), 0);
  const spots = w.loot.filter((l) => l.def === 'repair_kit').length;
  const bosses = w.ai.enemies.filter((e) => e.type.boss || e.kind === 'miniboss');
  const others = w.ai.enemies.filter((e) => !(e.type.boss || e.kind === 'miniboss'));
  minC = Math.min(minC, crate); maxC = Math.max(maxC, crate);
  if (spots || others.some((e) => kitsIn(e.loot)) || bosses.some((e) => kitsIn(e.loot) !== 1)) allOk = false;
  const leg = w.breakables.some((b) => b.items.some((s) => s.rarity === 'legendary')) || w.loot.some((l) => l.item?.rarity === 'legendary')
    || others.some((e) => e.loot.some((s) => s.rarity === 'legendary') || Object.values(e.armor).some((s) => s?.rarity === 'legendary'));
  if (leg) { allOk = false; console.log('legendary outside bosses, seed', seed); }
}
ok(allOk, 'main map: every boss + mini-boss carries exactly 1 kit, no one else, no loose kits, no Legendary outside bosses');
ok(minC >= 1 && maxC <= 2, `main map crates hold 1–2 kits per raid (${minC}–${maxC})`);
for (const d of Object.values(DUNGEONS)) {
  const w = new World(d.buildMap(), 7);
  const crate = w.breakables.reduce((n, b) => n + kitsIn(b.items), 0);
  ok(crate === 1, `${d.name}: one kit in a crate (${crate}, ${w.breakables.length} crates)`);
}
const fw = new World(DUNGEONS.freezer.buildMap(), 3);
const fb = fw.ai.enemies.find((e) => e.kind === 'miniboss')!;
ok(fb.armor.helmet?.rarity === 'legendary' && fb.armor.armor?.rarity === 'legendary' && fb.weapon?.rarity === 'legendary', 'Frost Butcher: Legendary helmet, armour, cleaver');
ok(fb.dropChance!.helmet === 1 || fb.dropChance!.armor === 1, 'Frost Butcher: one Legendary armour piece always drops');
const r = makeRng(4);
let crLeg = 0;
for (let i = 0; i < 5000; i++) for (const s of ['low', 'mid', 'high', 'cargo', 'elite']) if (rollFromSource(s, r).rarity === 'legendary') crLeg++;
ok(crLeg === 0, 'crate / spot / elite sources never roll Legendary');
ok(STASH_MAX === 50, `stash tops out at ${STASH_MAX}`);
ok(TASKS.filter((t) => t.reward.crates?.includes('repair_kit')).length > 15, `${TASKS.filter((t) => t.reward.crates?.includes('repair_kit')).length} tasks pay repair kits instead of stash slots`);
ok((RECIPES.find((x) => x.id === 'repair_kit')?.cost ?? 0) >= 50, 'workbench repair kit is very expensive');
// in-raid use
const w = new World(map, 5);
const p = w.addPlayer(1, 0)!;
const arm = rollItem('leather_armor', 'rare', r); arm.dur = 5; p.inv.equip.armor = arm;
const hel = rollItem('wood_helmet', 'rare', r); hel.dur = Math.round(hel.stats!.durability * 0.9); p.inv.equip.helmet = hel;
p.inv.backpack[0] = { def: 'repair_kit', qty: 1 };
w.inventoryAction(1, { type: 'use', from: { kind: 'bp', i: 0 } } as never);
ok(arm.dur === arm.stats!.durability && hel.dur! < hel.stats!.durability && !p.inv.backpack[0], 'in a raid: the most worn piece goes to 100 %, the kit is used up');
// sort
const st = sortedStash([{ def: 'scrap', qty: 30 }, null, { def: 'bandage', qty: 2 }, rollItem('axe', 'common', r), { def: 'scrap', qty: 90 }, rollItem('bow', 'epic', r), { def: 'crate_rare', qty: 1 }, null]);
ok(st.length === 8 && st[0]!.def === 'crate_rare' && st[1]!.def === 'bow' && st.filter((s) => s?.def === 'scrap').map((s) => s!.qty).join() === '99,21' && !st[7], `sort: ${st.map((s) => s ? `${s.def}${s.qty > 1 ? 'x' + s.qty : ''}` : '-').join(' ')}`);
