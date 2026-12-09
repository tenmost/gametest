// v1.238.0: fair NPC gunners — who carries a rifle, short bursts, reaction + warning burst, reloads, low damage per bullet.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { rollItem } from '../src/sim/itemGen';
import { makeRng } from '../src/sim/rng';
import { ENEMY_SPAWN, NPC_GUN } from '../src/sim/ai/enemyConfig';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
ENEMY_SPAWN.outdoors = true;
const map = buildRaidMap();
let el = 0, elG = 0, ba = 0, baG = 0, mil = 0, milG = 0, sc = 0;
for (let s = 1; s <= 12; s++) {
  const w = new World(map, s);
  for (const e of w.ai.enemies) {
    const gun = !!ITEMS[e.weapon.def].gun;
    if (e.kind === 'scavenger' && gun) sc++;
    if (e.kind === 'elite' && !e.post) { el++; if (gun) elG++; }
    if (e.kind === 'bandit' && !e.post && !e.raider) { if (e.area === 'military') { mil++; if (gun) milG++; } else { ba++; if (gun) baG++; } }
    if (gun) { if (!e.attacks[0].gun || !e.loot.some((l) => l.def === 'rounds_hp')) { ok(false, 'gunner has a burst attack + rounds'); break; } }
  }
}
ok(elG === el && el > 0, `every elite has a rifle (${elG}/${el})`);
ok(milG === mil && mil > 0, `military yard bandits have rifles (${milG}/${mil})`);
ok(baG > 0 && baG < ba * 0.45, `about 1 in 5 other bandits (${baG}/${ba})`);
ok(sc === 0, 'no scavenger has a rifle');
// same seed = same gunners (guest mirror)
{ const a = new World(map, 7), b = new World(map, 7); ok(a.ai.enemies.map((e) => e.weapon.def).join() === b.ai.enemies.map((e) => e.weapon.def).join(), 'same raid = same gunners'); }

// a fight: one elite with an AKR-47 vs a player standing 22 m away in the open
function fight(sec: number) {
  const w = new World(map, 3);
  const p = w.addPlayer(1, 1);
  const e = w.ai.enemies.find((x) => x.kind === 'elite')!;
  w.ai.enemies = [e];
  e.bolas = 0;
  e.pos = { x: 0, y: 0, z: 45 }; e.prevPos = { ...e.pos }; e.home = { ...e.pos }; e.territory = { center: { ...e.pos }, radius: 40 };
  const g = rollItem('akr47', 'rare', makeRng(4)); g.mag = 30; w.ai.equipWeapon(e, g); e.attacks = e.attacks.filter((a) => a.id !== 'bolas');
  let spot = null as any;
  for (let i = 0; i < 64 && !spot; i++) { const a = i / 64 * Math.PI * 2, q = { x: Math.sin(a) * 22, y: 0, z: 45 + Math.cos(a) * 22 }; if (w.ai.nav.walkableAt(q.x, q.z) && w.ai.los({ x: 0, y: 1.6, z: 45 }, { x: q.x, y: 1.1, z: q.z })) spot = q; }
  p.pos = { ...spot }; p.prevPos = { ...spot };
  let first = -1, hits = 0, maxHit = 0, reloads = 0, shots = 0, seq = 0, hp = p.hp;
  for (let i = 0; i < Math.round(sec / SIM_DT); i++) {
    w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: p.active }]]));
    for (const ev of (w as any).events ?? []) { if (ev.type === 'enemyReload') reloads++; }
    shots = (w as any).arrows ? Math.max(shots, 0) : shots;
    if (p.hp < hp && process.env.DBG) console.log("hit", hp - p.hp, w.elapsed.toFixed(2), e.attack?.def.id, e.weapon.def, JSON.stringify((w as any).events.filter((x: any) => x.type === "playerHit")));
    if (p.hp < hp) { if (first < 0) first = w.elapsed; hits++; for (const ev of (w as any).events) if (ev.type === 'playerHit' && ev.zone !== 'head') maxHit = Math.max(maxHit, ev.damage); }
    p.hp = 100; hp = 100; p.pos = { ...spot }; p.vel = { x: 0, y: 0, z: 0 };
    if (p.status !== 'alive') break;
  }
  return { first, hits, maxHit, e };
}
const f = fight(20);
console.log('  first hit after', f.first.toFixed(2), 's · hits', f.hits, '· biggest hit', f.maxHit);
ok(f.first > 1.2, 'needs time to react before the first hit');
ok(f.hits > 0, 'the gunner does hit you');
ok(f.maxHit <= 22, 'no body hit does more than ~22 (a headshot ×2.2 is still far from a one-shot)');
ok(f.hits < 40, 'bursts with pauses, not a non-stop hose');
ok(NPC_GUN.dmg.bandit === 0.6 && NPC_GUN.dmg.elite === 0.7, 'damage multipliers from the sheet');
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
