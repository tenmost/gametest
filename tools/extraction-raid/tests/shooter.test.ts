// Arrow Thrower + Stone Shooter fire rate (Dec 2026, Dainis): no draw bar — a tap fires at once, one shot per tap (never full-auto),
// then the rolled "time between shots" (1.0 s weak … 0.7 s best) must pass before the next tap fires.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
import { rollItem, stat, compareStats, summary } from '../src/sim/itemGen';
import { RARITIES } from '../src/sim/lootConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
let seq = 1;
const rng = { s: 7, next() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; } };

const w = new World(map, 5); w.ai.enemies = []; (w.ai as any).update = () => {};
const p = w.addPlayer(1, 4)!;
const gun = rollItem('stone_shooter', 'common', rng); gun.stats!.fireDelay = 0.8;
p.inv.equip.primary = gun; w.addItem(p, 'stones', 20);
const step = (n: number, buttons = 0) => { for (let i = 0; i < n; i++) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons, weapon: 0 }]])); };
const shots = () => w.drainEvents().filter((e) => e.type === 'arrowFired') as any[];
step(5); shots();

step(1, Btn.Fire);
let s = shots();
ok(s.length === 1 && s[0].power === 1 && p.draw === 0 && !p.drawing, 'one tap fires at once at full power, no draw bar');
step(Math.round(2 / SIM_DT), Btn.Fire);
ok(shots().length === 0, 'holding the button does not keep firing (not full-auto)');
step(1);
step(1, Btn.Fire); step(1);
ok(shots().length === 1, 'a new tap after the delay fires again');
step(Math.round(0.5 / SIM_DT)); step(1, Btn.Fire); step(1);
ok(shots().length === 0, 'a tap before the time between shots is over does nothing');
step(Math.round(0.35 / SIM_DT)); step(1, Btn.Fire); step(1);
ok(shots().length === 1, 'after 0.8 s the next tap fires');
ok(w.count(p, 'stones') === 17, 'each shot uses one stone');

// rolled time between shots: worse rarity = slower; always between 0.7 and 1.0 s
const avg = RARITIES.map((r) => { let t = 0; for (let i = 0; i < 4000; i++) t += stat(rollItem('stone_shooter', r, rng), 'fireDelay'); return t / 4000; });
ok(avg.every((v, i) => i === 0 || v < avg[i - 1]) && avg[0] <= 1 && avg[4] >= 0.7, `time between shots by rarity: ${avg.map((v) => v.toFixed(2)).join(' / ')} s`);
let lo = 9, hi = 0; for (let i = 0; i < 20000; i++) { const v = stat(rollItem('stone_shooter', RARITIES[i % 5], rng), 'fireDelay'); lo = Math.min(lo, v); hi = Math.max(hi, v); }
ok(lo >= 0.7 && hi <= 1.0, `always 0.70–1.00 s (rolled ${lo.toFixed(2)}–${hi.toFixed(2)})`);
// shown in the weapon's stats; an old shooter (attack speed) converts
const line = compareStats(gun, null).find((l) => l.key === 'fireDelay');
ok(!!line && line.label === 'Time between shots' && line.value === '0.80 s' && summary(gun).includes('0.80 s/shot'), `stats show "${line?.label}: ${line?.value}"`);
const old = { def: 'stone_shooter', qty: 1, uid: 'old', rarity: 'rare' as const, stats: { damage: 30, speed: 1.4, velocity: 50, accuracy: 0.9, range: 40, durability: 100 }, dur: 100 };
ok(stat(old, 'fireDelay') === 0.7 && !compareStats(old, null).some((l) => l.key === 'speed'), 'old shooters: their best attack speed becomes 0.70 s, "attack speed" is no longer shown');
// faster shooter wins against slower in the comparison
const slow = { ...gun, stats: { ...gun.stats!, fireDelay: 0.95 } };
ok(compareStats(gun, slow).find((l) => l.key === 'fireDelay')!.delta > 0, 'a shorter time between shots is marked better');

// Arrow Thrower (item id 'bow'): same tap-to-fire, 1.1 s → 0.8 s, renamed, no "draw"
{
  const w2 = new World(map, 5); w2.ai.enemies = []; (w2.ai as any).update = () => {};
  const q = w2.addPlayer(1, 4)!;
  const at = rollItem('bow', 'common', rng); at.stats!.fireDelay = 1.0; q.inv.equip.primary = at; w2.addItem(q, 'arrows', 10);
  const st2 = (n: number, buttons = 0) => { for (let i = 0; i < n; i++) w2.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons, weapon: 0 }]])); };
  const fired = () => w2.drainEvents().filter((e) => e.type === 'arrowFired').length;
  st2(5); fired();
  st2(1, Btn.Fire); ok(fired() === 1 && q.draw === 0, 'Arrow Thrower: one tap shoots an arrow at once');
  st2(Math.round(2 / SIM_DT), Btn.Fire); ok(fired() === 0, 'Arrow Thrower: holding does not keep firing');
  st2(1); st2(1, Btn.Fire); ok(fired() === 1 && w2.count(q, 'arrows') === 8, 'Arrow Thrower: next tap after the delay fires, uses arrows');
  let lo2 = 9, hi2 = 0; for (let i = 0; i < 20000; i++) { const v = stat(rollItem('bow', RARITIES[i % 5], rng), 'fireDelay'); lo2 = Math.min(lo2, v); hi2 = Math.max(hi2, v); }
  ok(lo2 >= 0.8 && hi2 <= 1.1, `Arrow Thrower time between shots 0.80–1.10 s (rolled ${lo2.toFixed(2)}–${hi2.toFixed(2)})`);
  const oldBow = { def: 'bow', qty: 1, uid: 'ob', rarity: 'epic' as const, stats: { damage: 40, speed: 0.9, velocity: 50, accuracy: 0.9, range: 40, durability: 100, recovery: 1.2 }, dur: 100 };
  ok(stat(oldBow, 'fireDelay') === 1.1 && !compareStats(oldBow, null).some((l) => l.key === 'speed' || l.key === 'recovery'), 'old bows: slowest draw → 1.10 s, old draw/recovery stats hidden');
}
