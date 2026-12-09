// AKR-47 test (Dec 2026): lies by the planks with a full magazine; full-auto while held; HP rounds from the backpack
// reload it; bullets hurt enemies, vanish on walls (nothing to pick up), never stuff crates.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { Btn, type InputCmd } from '../src/sim/protocol';
import { ITEMS } from '../src/sim/items';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
ok((map.testGuns ?? []).length === 4, `4 test rifles on the map (${map.testGuns?.length})`);
const w = new World(map, 4321);
const guns = w.loot.filter((l) => l.def === 'akr47');
ok(guns.length === 4 && guns.every((g) => g.item?.mag === 30 && !!g.item?.stats?.damage), 'rifles lie with a full magazine + rolled stats');
ok(w.loot.filter((l) => l.def === 'rounds_hp').length === 5, 'HP rounds next to them');
const p = w.addPlayer(1, 2);
// hand it the road rifle + 90 rounds
const g = guns.find((l) => l.item?.rarity === 'legendary')!;
p.inv.equip.primary = g.item!; w.addItem(p, 'rounds_hp', 90);
let seq = 0;
const c = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, ...o });
const run = (n: number, o: Partial<InputCmd>) => { for (let i = 0; i < n; i++) w.step(1 / 60, new Map([[1, c(o)]])); };
run(3, {});
ok(p.active === 0 && w.activeWeapon(p) === 'shooter' && !!w.gunOf(p), 'rifle in hand');
// hold fire 1 s at a scavenger right in front
const en = w.ai.spawnAt('scavenger', { x: p.pos.x, y: p.pos.y, z: p.pos.z + 6 } as any);
let hits = 0;
for (let i = 0; i < 60; i++) { en.pos = { x: p.pos.x, y: p.pos.y, z: p.pos.z + 6 } as any; en.hp = en.maxHp; w.step(1 / 60, new Map([[1, c({ buttons: Btn.Fire, pitch: 0.12 })]])); for (const e of w.drainEvents()) if (e.type === 'hit' && e.damage > 0) hits++; }
const fired = 30 - (p.inv.equip.primary!.mag ?? 0);
ok(fired >= 8 && fired <= 12, `full-auto: ${fired} shots in 1 s`);
ok(hits >= 5, `bullets hit the enemy (${hits} hits)`);
ok(w.count(p, 'rounds_hp') === 90, 'shooting uses the magazine, not the backpack');
run(30, {});
ok(!w.arrows.some((a) => a.ammo === 'rounds_hp' && a.stuck), 'no bullets stick around to be picked up');
// R reloads after 2.4 s
w.step(1 / 60, new Map([[1, c({ buttons: Btn.Reload })]]));
ok((p.reloadT ?? -1) >= 0, 'R starts a reload');
run(Math.ceil(ITEMS.akr47.gun!.reload * 60) + 2, {});
ok(p.inv.equip.primary!.mag === 30 && w.count(p, 'rounds_hp') === 90 - fired, `magazine full again, ${w.count(p, 'rounds_hp')} rounds left`);
// empty the magazine, then the trigger reloads by itself
p.inv.equip.primary!.mag = 0; run(20, {});
w.step(1 / 60, new Map([[1, c({ buttons: Btn.Fire })]]));
ok((p.reloadT ?? -1) >= 0, 'empty trigger starts a reload');
run(200, {});
// no rounds at all: click
p.inv.equip.primary!.mag = 0; w.removeItem(p, 'rounds_hp', w.count(p, 'rounds_hp')); run(20, {});
w.step(1 / 60, new Map([[1, c({ buttons: Btn.Fire })]]));
ok(w.drainEvents().some((e) => e.type === 'dryFire'), 'no rounds = empty click');
// switching weapon cancels a reload
p.inv.equip.primary!.mag = 5; w.addItem(p, 'rounds_hp', 30); w.step(1 / 60, new Map([[1, c({ buttons: Btn.Reload })]]));
run(10, { weapon: 2 }); ok((p.reloadT ?? -1) < 0 && p.inv.equip.primary!.mag === 5, 'weapon switch cancels the reload');
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
