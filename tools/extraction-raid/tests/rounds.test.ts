// v1.235.0: AP rounds + scarce rounds. R on a full magazine switches HP ⇄ AP (old rounds go back to the bag).
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { Btn, type InputCmd } from '../src/sim/protocol';
import { ITEMS } from '../src/sim/items';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
const w = new World(map, 4242);
const p = w.addPlayer(1, 0);
const gun = rollItem('akr47', 'common', makeRng(3)); gun.mag = 30; p.inv.equip.primary = gun;
w.addItem(p, 'rounds_hp', 20); w.addItem(p, 'rounds_ap', 12);
let seq = 0; const c = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, ...o });
const run = (n: number, o: Partial<InputCmd> = {}) => { for (let i = 0; i < n; i++) w.step(1 / 60, new Map([[1, c(o)]])); };
run(3);
ok(w.gunOf(p)!.ammo === 'rounds_hp', 'starts on HP rounds');
w.step(1 / 60, new Map([[1, c({ buttons: Btn.Reload })]])); run(Math.ceil(ITEMS.akr47.gun!.reload * 60) + 3);
ok(w.gunOf(p)!.ammo === 'rounds_ap' && gun.mag === 12 && w.count(p, 'rounds_hp') === 50 && w.count(p, 'rounds_ap') === 0, `R on a full magazine → AP (${gun.mag} AP loaded, HP back in bag: ${w.count(p, 'rounds_hp')})`);
// fire one AP bullet → its ammo is rounds_ap
p.cooldown = 0; (w as any).shoot(p, 1);
ok(w.arrows.some((a) => a.ammo === 'rounds_ap'), 'AP bullet flies');
w.arrows.length = 0;
w.step(1 / 60, new Map([[1, c({ buttons: Btn.Reload })]])); run(Math.ceil(ITEMS.akr47.gun!.reload * 60) + 3);
ok(w.gunOf(p)!.ammo === 'rounds_hp' && gun.mag === 30 && w.count(p, 'rounds_ap') === 11, `R again → back to HP (${w.count(p, 'rounds_ap')} AP back in bag)`);
// scarcity: count rounds lying on the main map (not the 3 test piles)
let hp = 0, ap = 0, crates = 0;
for (const l of w.loot) if (l.def === 'rounds_hp') hp += l.qty; else if (l.def === 'rounds_ap') ap += l.qty;
for (const b of w.breakables) for (const st of b.items) { if (st.def === 'rounds_hp') { hp += st.qty; crates++; } if (st.def === 'rounds_ap') ap += st.qty; }
console.log(`  main map: ${hp} HP rounds (${crates} crates), ${ap} AP rounds incl. test piles`);
ok(hp < 600 && ap < 120, 'rounds are scarce on the main map');
let bossHp = 0; for (const e of w.ai.enemies) if (e.type.boss || e.kind === 'miniboss') bossHp += e.loot.filter((s) => s.def === 'rounds_hp').length;
ok(bossHp >= 3, `bosses carry HP rounds (${bossHp})`);
// v1.236.0 jams: a fresh gun never jams, a worn one sometimes, a broken one often
const jams = (frac: number) => {
  let j = 0; gun.dur = Math.round(gun.stats!.durability * frac);
  for (let i = 0; i < 400; i++) { gun.mag = 30; p.cooldown = 0; const n = w.arrows.length; (w as any).shoot(p, 1); if (w.arrows.length === n) j++; w.arrows.length = 0; if (frac > 0) gun.dur = Math.round(gun.stats!.durability * frac); }
  w.drainEvents(); return j;
};
const j1 = jams(1), j2 = jams(0.2), j3 = jams(0);
ok(j1 === 0 && j2 > 2 && j2 < 40 && j3 > j2, `jams in 400 shots: new ${j1}, worn ${j2}, broken ${j3}`);
// v1.237.0: SR-98 fires one shot per press (bolt action), the ARX-4 is full-auto; both take HP + AP
{
  const sr = rollItem('sr98', 'common', makeRng(5)); sr.mag = 5; p.inv.equip.primary = sr; p.active = 0; p.cooldown = 0; p.reloadT = -1; w.arrows.length = 0;
  for (let i = 0; i < 120; i++) w.step(1 / 60, new Map([[1, c({ buttons: Btn.Fire })]]));
  ok(5 - (sr.mag ?? 0) === 1, `SR-98 holding fire = one shot (${5 - (sr.mag ?? 0)})`);
  ok(ITEMS.sr98.gun!.scope === true && ITEMS.sr98.gun!.ammos!.includes('rounds_ap'), 'SR-98 has a scope + takes AP');
  const ax = rollItem('arx4', 'common', makeRng(6)); ax.mag = 30; p.inv.equip.primary = ax; p.cooldown = 0;
  for (let i = 0; i < 60; i++) w.step(1 / 60, new Map([[1, c({ buttons: Btn.Fire })]]));
  ok(30 - (ax.mag ?? 0) >= 9, `ARX-4 full-auto (${30 - (ax.mag ?? 0)} shots in 1 s)`);
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
