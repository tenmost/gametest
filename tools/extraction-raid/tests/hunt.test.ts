// v1.184.0 (Dainis: "dungeons must be hard"): the boss may sit in his hideout at first, but once one guard goes after you
// the alarm is up — every enemy in the dungeon (boss too) leaves its post and keeps chasing you, wherever you go.
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { buildFactoryMap } from '../src/sim/factory';
import { buildSewersMap } from '../src/sim/sewers';
import { buildFreezerMap } from '../src/sim/freezer';
import { buildRaidMap, inTerritory } from '../src/sim/mapData';
import { v3 } from '../src/sim/math';

let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

for (const [name, build] of [['factory', buildFactoryMap], ['sewers', buildSewersMap], ['freezer', buildFreezerMap]] as const) {
  const w = new World(build(), 7); const p = w.addPlayer(1, 0); p.hp = p.maxHp = 1e9; // can't die, so the hunt goes on
  const ev: any[] = []; const run = (s: number) => { for (let t = 0; t < s; t += SIM_DT) { w.step(SIM_DT, new Map()); ev.push(...w.drainEvents()); } };
  run(2);
  const dg = w.map.dungeon!, boss = w.ai.enemies.find((e) => e.tag === dg.bossTag)!, bossT = boss.territory!;
  ok(boss.state !== 'chase' && w.ai.hunt === null, `${name}: calm at the start, boss at his post`);
  const g = w.ai.enemies.find((e) => e.tag === dg.guardTag)!;
  w.ai.damage(g, p, 1, 'legs'); run(0.3);
  ok(w.ai.hunt === p.id && ev.some((e) => e.type === 'dungeonAlarm'), `${name}: one guard hit → alarm`);
  ok(w.ai.enemies.every((e) => e.state === 'dead' || e.state === 'chase'), `${name}: everyone (boss too) is chasing`);
  const b0 = d2(boss.pos, p.pos);
  run(25);
  ok(!inTerritory(bossT, boss.pos) || d2(boss.pos, p.pos) < 4, `${name}: the boss left his hideout (${d2(boss.pos, p.pos).toFixed(1)} m from you, was ${b0.toFixed(1)})`);
  ok(d2(boss.pos, p.pos) < b0 - 3 || d2(boss.pos, p.pos) < 4, `${name}: the boss came for you`);
  // run away: they keep following
  const far = w.ai.enemies.filter((e) => e.state !== 'dead');
  ok(far.every((e) => e.state === 'chase' || e.state === 'investigate' || (e.attack !== null)), `${name}: nobody gave up (${far.map((e) => e.state).join(',')})`);
}
// from anywhere you can walk to, a hit boss gets to you (big bodies squeeze through the gaps the nav grid says are open)
for (const [name, build] of [['factory', buildFactoryMap], ['freezer', buildFreezerMap]] as const) {
  const w0 = new World(build(), 7); const p0 = w0.addPlayer(1, 0); const nav = (w0.ai as any).nav;
  const spots: [number, number][] = [];
  for (let j = 0; j < nav.nz; j += 5) for (let i = 0; i < nav.nx; i += 5) { const x = nav.ox + i + .5, z = nav.oz + j + .5; if (nav.walkableAt(x, z) && nav.connected(p0.pos, v3(x, 0, z))) spots.push([x, z]); }
  let bad = 0;
  for (const [x, z] of spots) {
    const w = new World(build(), 7); const p = w.addPlayer(1, 0); p.hp = p.maxHp = 1e9; p.pos = v3(x, 0, z); p.prevPos = { ...p.pos };
    const b = w.ai.enemies.find((e) => e.tag === w.map.dungeon!.bossTag)!;
    w.ai.damage(b, p, 1, 'legs');
    for (let t = 0; t < 20; t += SIM_DT) w.step(SIM_DT, new Map());
    if (d2(b.pos, p.pos) > 6) bad++;
  }
  ok(bad === 0, `${name}: hit from any of ${spots.length} spots, the boss reaches you (${bad} not)`);
}
// the main map has no alarm
{
  const w = new World(buildRaidMap(), 3); const p = w.addPlayer(1, 0);
  const e = w.ai.enemies.find((x) => x.state !== 'dead')!; w.ai.damage(e, p, 1, 'legs');
  for (let t = 0; t < 1; t += SIM_DT) w.step(SIM_DT, new Map());
  ok(w.ai.hunt === null, 'main map: no dungeon alarm');
  void v3;
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
