import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn, InputCmd } from '../src/sim/protocol';
import * as Inv from '../src/sim/inventory';
let seq = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const w = new World(buildRaidMap(), 99);
const p = w.addPlayer(1);
const cmd = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: 0, buttons: 0, weapon: p.active, ...o });
const run = (n: number, c: Partial<InputCmd> = {}) => { for (let i = 0; i < n; i++) w.step(SIM_DT, new Map([[1, cmd(c)]])); };
const act = (a: Inv.InvAction) => w.inventoryAction(1, a);
const bp = (i: number): Inv.SlotRef => ({ kind: 'bp', i });
const eq = (slot: any): Inv.SlotRef => ({ kind: 'eq', slot });
const worldUnits = () => w.loot.reduce((a, l) => a + l.qty, 0);
w.loot.length = 0; w.containers.length = 0; run(20);
// v1.220.0: the bag sets the size — these checks use the biggest bag (20 slots)
p.inv.equip.backpack = { def: 'backpack_military', qty: 1 }; p.inv.backpack = Array(20).fill(null);
const pickupAt = (def: string, qty: number) => {
  for (const l of w.loot) if (Math.hypot(l.pos.x - p.pos.x, l.pos.z - p.pos.z) < 3) l.pos.x += 8; // move earlier leftovers aside
  w.loot.push({ id: 90000 + seq, def, qty, pos: { x: p.pos.x + 0.3, y: p.pos.y, z: p.pos.z } });
  run(1, { buttons: Btn.Interact, pitch: 1.3 }); run(1);
};

// Stacking
pickupAt('arrows', 25); pickupAt('arrows', 10);
ok(Inv.count(p.inv, 'arrows') === 35 && p.inv.backpack.filter(Boolean).length === 2, 'arrows stack to 30 (35 → 2 slots)');
pickupAt('bandage', 3);
// Fill backpack
for (let i = 0; i < 30; i++) pickupAt('water', 1);
const used = p.inv.backpack.filter(Boolean).length;
ok(used === 20, `backpack holds 20 slots (${used})`);
const before = worldUnits();
pickupAt('water', 1);
ok(worldUnits() === before + 1 && w.drainEvents().some((e) => e.type === 'invFail'), 'full backpack refuses pickup, item stays in world');
// Partial stack pickup: room for 0 new slots but arrow stack has 25 room? first stack 30, second 5 → 25 room
pickupAt('arrows', 30);
ok(Inv.count(p.inv, 'arrows') === 60 && w.loot.some((l) => l.def === 'arrows' && l.qty === 5), 'partial pickup: takes what fits, leaves the rest (no duplication)');

// Drop and re-collect: units conserved
const total = () => Inv.totalUnits(p.inv) + worldUnits();
const t0 = total();
const wi = p.inv.backpack.findIndex((s) => s?.def === 'water');
ok(act({ type: 'drop', from: bp(wi) }) && !p.inv.backpack[wi], 'drop removes from backpack');
ok(total() === t0, 'drop conserves items (no loss/dupe)');
const dropped = w.loot[w.loot.length - 1];
ok(Math.abs(dropped.pos.y - p.pos.y) < 0.01, 'dropped item lies on the floor');
run(1, { buttons: Btn.Interact, pitch: 1.3, yaw: p.yaw }); run(1);
ok(total() === t0, 'drop → pick up again conserves count');

// Equip / unequip / swap
// make room
for (let i = 0; i < 6; i++) { const k = p.inv.backpack.findIndex((s) => s?.def === 'water'); act({ type: 'drop', from: bp(k) }); }
w.loot = w.loot.filter((l) => l.def !== 'water');
pickupAt('bow', 1);
ok(p.inv.equip.primary?.def === 'bow', 'bow goes to empty primary slot');
pickupAt('axe', 1);
ok(p.inv.equip.secondary?.def === 'axe', 'second axe fills secondary slot');
pickupAt('axe', 1);
ok(p.inv.backpack.some((s) => s?.def === 'axe'), 'third weapon goes to backpack when weapon slots are full');
ok(!act({ type: 'move', from: bp(p.inv.backpack.findIndex((s) => s?.def === 'bandage')), to: eq('primary') }), 'bandage cannot go into a weapon slot');
ok(!act({ type: 'drop', from: eq('backpack') }) && !act({ type: 'unequip', from: eq('backpack') }), 'starter backpack cannot be dropped or unequipped');
ok(act({ type: 'unequip', from: eq('primary') }) && !p.inv.equip.primary, 'unequip bow to backpack');
run(2, { weapon: 0 });
ok(w.activeWeapon(p) === 'axe' && p.active === 2, 'cannot select empty primary; melee axe stays in hand');
const bowI = p.inv.backpack.findIndex((s) => s?.def === 'bow');
ok(act({ type: 'equip', from: bp(bowI) }) && p.inv.equip.primary?.def === 'bow', 're-equip bow');
run(2, { weapon: 0 }); ok(w.activeWeapon(p) === 'bow', 'switch to bow (key 1)');
ok(act({ type: 'move', from: eq('primary'), to: eq('secondary') }) && p.inv.equip.secondary?.def === 'bow' && p.inv.equip.primary?.def === 'axe', 'swap weapon slots');
ok(!act({ type: 'move', from: eq('secondary'), to: eq('melee') }), 'bow cannot go into the melee slot');
act({ type: 'drop', from: eq(Inv.WEAPON_SLOTS[p.active]) });
ok(w.activeWeapon(p) !== null, 'dropping weapon in hand switches to another one');
w.loot = w.loot.filter((l) => l.def !== 'bow'); pickupAt('bow', 1);

// Hotbar
ok(act({ type: 'assignQuick', index: 0, def: 'bandage' }) && p.inv.quick[0] === 'bandage', 'assign bandage to hotbar slot 4');
ok(!act({ type: 'assignQuick', index: 1, def: 'watch' }), 'valuables cannot go on the hotbar');
ok(act({ type: 'assignQuick', index: 2, def: 'bandage' }) && p.inv.quick[0] === null && p.inv.quick[2] === 'bandage', 'same item moves rather than duplicates on hotbar');
act({ type: 'assignQuick', index: 0, def: 'bandage' });

// Arrow consumption
run(5, { weapon: Inv.WEAPON_SLOTS.findIndex((sl) => p.inv.equip[sl]?.def === 'bow') });
const a0 = Inv.count(p.inv, 'arrows');
run(40, { weapon: p.active, buttons: Btn.Fire }); run(20, { weapon: p.active });
ok(w.activeWeapon(p) === 'bow' && Inv.count(p.inv, 'arrows') === a0 - 1, `shot consumes one arrow (${a0} → ${Inv.count(p.inv, 'arrows')})`);

// Valuables
pickupAt('watch', 1);
ok(!act({ type: 'use', from: bp(p.inv.backpack.findIndex((s) => s?.def === 'watch')) }), 'gold watch cannot be used in raid');

// Bandage
ok(!act({ type: 'quickHeal' }), 'cannot bandage at full HP');
w.devDamage(1, 60); const b0 = Inv.count(p.inv, 'bandage');
ok(p.hp === 40 && act({ type: 'useQuick', index: 0 }), 'start bandage from hotbar at 40 HP');
run(Math.round(2.9 / SIM_DT)); ok(p.hp === 40, 'no heal before 3 s');
run(10); ok(p.hp === 65 && Inv.count(p.inv, 'bandage') === b0 - 1, `heals 25 after 3 s, uses 1 bandage (hp ${p.hp})`);
act({ type: 'quickHeal' }); run(60); w.devDamage(1, 5); run(200);
ok(p.hp === 60 && Inv.count(p.inv, 'bandage') === b0 - 1, 'taking damage cancels bandage (none used)');
act({ type: 'quickHeal' }); run(60); run(1, { weapon: p.active, buttons: Btn.Fire }); run(200, { weapon: p.active });
ok(p.hp === 60, 'attacking cancels bandage');
w.devDamage(1, 0); p.hp = 90; act({ type: 'quickHeal' }); run(200);
ok(p.hp === 100, 'healing capped at 100');
ok(Inv.count(p.inv, 'bandage') === b0 - 2, 'hotbar quantity source (backpack count) drops as bandages are used');

// ---- v1.220.0 backpacks: the bag you wear sets the slots
{
  const w2 = new World(buildRaidMap(), 9), q = w2.addPlayer(1);
  ok(q.inv.backpack.length === Inv.bagOf('backpack_basic') && Inv.bagOf('backpack_basic') === 6, 'a new player has the 6-slot starter bag');
  const i = q.inv.backpack.indexOf(null); q.inv.backpack[i] = { def: 'backpack_hiking', qty: 1 };
  ok(w2.inventoryAction(1, { type: 'equip', from: { kind: 'bp', i } }) && q.inv.equip.backpack?.def === 'backpack_hiking' && q.inv.backpack.length === 12, 'putting on a hiking backpack → 12 slots');
  ok(!w2.inventoryAction(1, { type: 'unequip', from: { kind: 'eq', slot: 'backpack' } as any }), 'a worn bag cannot be taken off (swap it instead)');
  for (let k = 0; k < 12; k++) if (!q.inv.backpack[k]) q.inv.backpack[k] = { def: 'bandage', qty: 1 };
  q.inv.backpack[11] = { def: 'backpack_basic', qty: 1 } as any;
  ok(!w2.inventoryAction(1, { type: 'equip', from: { kind: 'bp', i: 11 } }) && q.inv.equip.backpack?.def === 'backpack_hiking', 'a smaller bag is refused while your things would not fit');
  q.inv.backpack = q.inv.backpack.map((x, k) => (k < 3 || k === 11 ? x : null)); const n0 = w2.loot.length;
  ok(w2.inventoryAction(1, { type: 'equip', from: { kind: 'bp', i: 11 } }) && q.inv.backpack.length === 6 && q.inv.backpack.filter(Boolean).length === 3 && w2.loot.length === n0 + 1 && w2.loot.some((l) => l.def === 'backpack_hiking'), 'back to a small bag: items re-packed, the hiking pack drops at your feet');
}
