// The Foreman's exclusive set (v1.164.0): Heavy Industrial Hammer (always drops, longer reach, bigger + slower hits)
// and Foreman's Steel Armour / Helmet (steel stats exactly, dropped by chance). Never anywhere else.
import { buildRaidMap } from '../src/sim/mapData';
import { buildFactoryMap } from '../src/sim/factory';
import { World } from '../src/sim/World';
import { AXE, HAMMER, SIM_DT, meleeSpec } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
import { rollItem, rollFromSource, stat } from '../src/sim/itemGen';
import { ITEMS } from '../src/sim/items';
import { FOREMAN_DROPS, LOOT_SOURCES, STAT_RANGES } from '../src/sim/lootConfig';
import { CRATES, rollCrate } from '../src/meta/crates';
import { ENEMY_TYPES, weaponAttack } from '../src/sim/ai/enemyConfig';
import { v3 } from '../src/sim/math';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const EX = ['factory_hammer', 'foreman_armor', 'foreman_helmet'];

// ---- item definitions
ok(EX.every((d) => ITEMS[d] && ITEMS[d].equipment && ITEMS[d].exclusive === 'foreman'), 'three exclusive items, rolled like other equipment');
ok(ITEMS.factory_hammer.weapon === 'axe' && ITEMS.factory_hammer.equip!.includes('melee'), 'the hammer is a melee weapon (melee / primary / secondary slots)');
ok(STAT_RANGES.foreman_armor === STAT_RANGES.steel_armor && STAT_RANGES.foreman_helmet === STAT_RANGES.steel_helmet
  && ITEMS.foreman_armor.material === 'steel' && ITEMS.foreman_helmet.material === 'steel', 'Foreman armour/helmet use exactly the steel stat ranges + material (no extra advantage)');
const H = STAT_RANGES.factory_hammer.core, A = STAT_RANGES.axe.core;
ok(H.damage![0] > A.damage![1] * 1.05, `hammer damage ${H.damage} > axe ${A.damage}`);
ok(HAMMER.range > AXE.range + 0.5 && HAMMER.swingTime > AXE.swingTime * 1.5 && HAMMER.cooldown > AXE.cooldown * 1.5 && HAMMER.hitTime > AXE.hitTime * 2, 'hammer: longer reach, slower swing, later hit, longer recovery');
ok(meleeSpec('factory_hammer') === HAMMER && meleeSpec('axe') === AXE && meleeSpec(undefined) === AXE, 'meleeSpec picks the hammer timing only for the hammer');

// ---- never generated anywhere else
ok(Object.values(LOOT_SOURCES).every((s) => s.types.every(([d]) => !EX.includes(d))), 'no loot table lists them');
ok(Object.values(CRATES).every((c) => c.every((r) => r.types.every((d) => !EX.includes(d)))), 'no reward crate holds them');
ok(Object.values(ENEMY_TYPES).every((t) => t.wear.every(([d]) => !EX.includes(d)) && t.weapons.every(([d]) => !EX.includes(d))), 'no enemy type wears / carries them by default');
{
  const rng = { s: 7, next() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; } };
  let bad = 0;
  for (const src of Object.keys(LOOT_SOURCES)) for (let i = 0; i < 400; i++) if (EX.includes(rollFromSource(src, rng).def)) bad++;
  for (const c of Object.keys(CRATES)) for (let i = 0; i < 200; i++) for (const it of rollCrate(c, rng)) if (EX.includes(it.def)) bad++;
  ok(bad === 0, `9,600 loot rolls + 1,000 crates: none exclusive (${bad})`);
}
{
  const map = buildRaidMap(); let bad = 0;
  for (let s = 1; s <= 12; s++) {
    const w = new World(map, s * 131);
    const all = [...w.breakables.flatMap((b) => b.items), ...w.loot.map((l: any) => l.item ?? l.stack ?? l), ...w.ai.enemies.flatMap((e) => [...e.loot, e.weapon, e.armor.helmet, e.armor.armor])];
    bad += all.filter((it: any) => it && EX.includes(it.def)).length;
  }
  ok(bad === 0, 'main raid (12 seeds): nobody and nothing has the Foreman set');
}

// ---- The Foreman wears + uses it, and drops it
{
  const fm = buildFactoryMap();
  let n = 0, armor = 0, helmet = 0, hammer = 0, sameUid = 0; const rar = new Set<string>(), dmg: number[] = [];
  for (let s = 1; s <= 120; s++) {
    const w = new World(fm, s * 977);
    const f = w.ai.enemies.find((e) => e.tag === 'foreman')!;
    if (s === 1) {
      ok(f.weapon?.def === 'factory_hammer' && f.armor.armor?.def === 'foreman_armor' && f.armor.helmet?.def === 'foreman_helmet', 'The Foreman carries the hammer and wears the Foreman armour + helmet');
      const atk = f.attacks[0], axeAtk = weaponAttack(f.type, rollItem('axe', 'rare'));
      ok(atk.kind === 'melee' && atk.label === 'Hammer smash' && atk.range > axeAtk.range && atk.windup > axeAtk.windup && atk.cooldown > axeAtk.cooldown, `his weapon attack is the hammer: range ${atk.range.toFixed(2)} vs axe ${axeAtk.range.toFixed(2)}, windup ${atk.windup.toFixed(2)} vs ${axeAtk.windup.toFixed(2)}`);
      ok(w.ai.enemies.filter((e) => e !== f).every((e) => !EX.includes(e.weapon?.def ?? '') && !EX.includes(e.armor.armor?.def ?? '') && !EX.includes(e.armor.helmet?.def ?? '')), 'the factory guards do not have the set');
    }
    const uid = f.weapon!.uid; rar.add(f.weapon!.rarity!); dmg.push(stat(f.weapon, 'damage'));
    w.ai.damage(f, undefined, 99999, 'body');
    const body = w.containers.find((c: any) => c.id === f.bodyId) as any;
    const items = (body?.items ?? []) as any[];
    n++;
    if (items.some((i) => i.def === 'factory_hammer')) hammer++;
    if (items.some((i) => i.def === 'factory_hammer' && i.uid === uid)) sameUid++;
    if (items.some((i) => i.def === 'foreman_armor')) armor++;
    if (items.some((i) => i.def === 'foreman_helmet')) helmet++;
  }
  ok(hammer === n && sameUid === n, `hammer drops every time (${hammer}/${n}), the same item he fought with`);
  const lo = FOREMAN_DROPS.armor - 0.13, hi = FOREMAN_DROPS.armor + 0.13;
  ok(armor / n > lo && armor / n < hi && helmet / n > lo && helmet / n < hi, `armour ${armor}/${n}, helmet ${helmet}/${n} ≈ ${FOREMAN_DROPS.armor * 100}% (configurable)`);
  ok(rar.size >= 3 && Math.max(...dmg) - Math.min(...dmg) > 6, `rarity + stats are random (${[...rar].join(', ')}; damage ${Math.min(...dmg)}–${Math.max(...dmg)})`);
}

// ---- in the player's hands: reach + slower swing
{
  const map = buildRaidMap();
  const hitAt = (def: string, dist: number) => {
    const w = new World(map, 5); w.ai.enemies = []; (w.ai as any).update = () => {};
    const p = w.addPlayer(1, 4)!;
    const e = w.ai.spawnAt('miniboss', v3(0, 0, 50)); (w.ai as any).update = () => {};
    e.armor = { helmet: null, armor: null };
    p.pos = { x: 0, y: 0, z: 50 - dist }; p.vel = { x: 0, y: 0, z: 0 };
    p.inv.equip.melee = rollItem(def, 'rare'); p.active = 2;
    let seq = 1; const hp0 = e.hp; let hitAtT = -1, t = 0, cdAfter = 0;
    const st = (b: number) => { w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: -0.12, buttons: b, weapon: 2 }]])); t += SIM_DT; if (hitAtT < 0 && e.hp < hp0) hitAtT = t; };
    st(Btn.Fire); cdAfter = p.meleeCd;
    for (let i = 0; i < Math.round(1.5 / SIM_DT); i++) st(0);
    return { dmg: hp0 - e.hp, hitAtT, cd: cdAfter };
  };
  const ax = hitAt('axe', 1.4), hm = hitAt('factory_hammer', 1.4), ax2 = hitAt('axe', 2.35), hm2 = hitAt('factory_hammer', 2.35);
  ok(ax.dmg > 0 && hm.dmg > ax.dmg, `close: hammer hits harder (${hm.dmg} vs axe ${ax.dmg})`);
  ok(ax2.dmg === 0 && hm2.dmg > 0, `2.35 m: axe misses, hammer still hits (${hm2.dmg})`);
  ok(hm.hitAtT > ax.hitAtT * 1.6 && hm.cd > ax.cd * 1.4, `hammer lands later (${hm.hitAtT.toFixed(2)} s vs ${ax.hitAtT.toFixed(2)} s) and recovers longer (${hm.cd.toFixed(2)} s vs ${ax.cd.toFixed(2)} s)`);
}
