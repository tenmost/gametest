// v1.233.0 balance (sheet "Fallscar — gun balance plan"): HP rounds bounce off steel, AP rounds go through it,
// normal armour wears down from bullets, boss armour never breaks, bosses take x1.5 from headshots, jump spread.
import { applyArmor, protectionOf, BULLET_ARMOR } from '../src/sim/armor';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { GUN } from '../src/sim/config';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const rng = makeRng(7);
const steel = () => ({ helmet: rollItem('steel_helmet', 'common', rng), armor: rollItem('steel_armor', 'common', rng) });
const leather = () => ({ helmet: null, armor: rollItem('leather_armor', 'common', rng) });

const s = steel();
const hp = protectionOf(s.armor!, 'bullet'), ap = protectionOf(s.armor!, 'ap');
ok(hp >= BULLET_ARMOR.hp.steel && hp <= BULLET_ARMOR.cap, `steel stops ${Math.round(hp * 100)} % of HP rounds`);
ok(ap < 0.35, `steel stops only ${Math.round(ap * 100)} % of AP rounds`);
const bossAp = protectionOf(s.armor!, 'ap', 0, { unbreakable: true });
ok(bossAp > ap, `boss steel resists AP better (${Math.round(bossAp * 100)} %)`);
// HP better vs no armour, AP better vs steel
const none = { helmet: null, armor: null };
const hpNone = applyArmor(none, 'body', 20).damage, apNone = applyArmor(none, 'body', Math.round(20 * GUN.apDamage)).damage;
ok(hpNone > apNone, `vs no armour HP ${hpNone} > AP ${apNone}`);
const hpSteel = applyArmor(steel(), 'body', 20, 'bullet').damage, apSteel = applyArmor(steel(), 'body', Math.round(20 * GUN.apDamage), 'ap').damage;
ok(apSteel > hpSteel, `vs steel AP ${apSteel} > HP ${hpSteel}`);
// normal armour wears down and breaks from bullets
const n = steel(); let shots = 0;
while ((n.armor!.dur ?? 1) > 0 && shots < 200) { applyArmor(n, 'body', 20, 'bullet'); shots++; }
ok(shots > 5 && shots < 60, `normal steel armour breaks after ${shots} rifle hits`);
const after = applyArmor(n, 'body', 20, 'bullet').damage;
ok(after > hpSteel, `broken armour lets more through (${after} vs ${hpSteel})`);
// boss armour never breaks
const b = steel(); const d0 = b.armor!.dur;
for (let i = 0; i < 300; i++) applyArmor(b, 'body', 20, 'bullet', 0, { unbreakable: true });
ok(b.armor!.dur === d0, 'boss armour never wears down');
const l = leather();
ok(applyArmor(l, 'body', 20, 'bullet').damage > hpSteel, 'leather stops less than steel');
ok(GUN.bossHeadMul === 1.5 && GUN.airMul >= 3, 'boss headshot x1.5, jumping spreads shots');

// in the world: a boss shot in the head takes x1.5, a bandit x2.22; jumping spreads shots wide
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { Btn, type InputCmd } from '../src/sim/protocol';
const w = new World(buildRaidMap(), 99);
const p = w.addPlayer(1, 0);
const gun = rollItem('akr47', 'common', rng); gun.mag = 30; p.inv.equip.primary = gun;
let seq = 0;
const c = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, ...o });
for (let i = 0; i < 3; i++) w.step(1 / 60, new Map([[1, c({})]]));
// spread while grounded vs in the air: measure the angle of fired bullets
const spreadOf = (air: boolean) => {
  let sum = 0, n2 = 0;
  for (let k = 0; k < 40; k++) {
    p.bloom = 0; p.cooldown = 0; gun.mag = 30; p.grounded = !air; p.vel.x = p.vel.z = 0; p.vel.y = air ? 2 : 0;
    const before = w.arrows.length;
    (w as any).shoot(p, 1);
    const a = w.arrows[w.arrows.length - 1];
    if (w.arrows.length > before) { sum += Math.abs(Math.atan2(a.vel.x, a.vel.z)); n2++; }
    w.arrows.length = 0;
  }
  return sum / Math.max(1, n2);
};
const g0 = spreadOf(false), g1 = spreadOf(true);
ok(g1 > g0 * 2.5, `jumping spreads shots (${g1.toFixed(4)} vs ${g0.toFixed(4)} rad)`);
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
