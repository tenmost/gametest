// v1.239.0: boss brains — top damager, rage, calling guards, mini-boss rifle only when it can't reach you.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { BOSS_AI } from '../src/sim/ai/enemyConfig';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
let seq = 0;
const run = (w: World, sec: number) => { for (let i = 0; i < Math.round(sec / SIM_DT); i++) w.step(SIM_DT, new Map([...w.players.values()].map((p) => [p.id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: p.active }]))); };

// top damager
{
  const w = new World(map, 21);
  const b = w.ai.enemies.find((e) => e.tag === 'mechanic')!;
  const a = w.addPlayer(1, 0), c = w.addPlayer(2, 1);
  a.pos = { x: b.pos.x + 4, y: 0, z: b.pos.z } as any; c.pos = { x: b.pos.x - 4, y: 0, z: b.pos.z } as any;
  w.ai.damage(b, a, 10, 'body', 'bullet');
  for (let i = 0; i < 5; i++) w.ai.damage(b, c, 30, 'body', 'bullet');
  w.ai.damage(b, a, 5, 'body', 'bullet'); // last hit from the weak one
  run(w, 2);
  ok(b.target === c.id, 'the boss goes for whoever hurt it most, not the last hit');
}
// call guards
{
  const w = new World(map, 22);
  const b = w.ai.enemies.find((e) => e.tag === 'mechanic')!;
  const guards = w.ai.enemies.filter((e) => e.area === 'garage' && e !== b);
  const a = w.addPlayer(1, 0); a.pos = { x: b.pos.x + 5, y: 0, z: b.pos.z } as any;
  w.ai.damage(b, a, 5, 'body', 'bullet');
  run(w, 0.6);
  ok(guards.length > 0 && guards.every((g) => g.state === 'chase' && g.target === a.id), `the boss calls its guards (${guards.filter((g) => g.state === 'chase').length}/${guards.length})`);
}
// rage
{
  const w = new World(map, 23);
  const b = w.ai.enemies.find((e) => e.tag === 'commander')!;
  const a = w.addPlayer(1, 0); a.pos = { x: b.pos.x + 5, y: 0, z: b.pos.z } as any;
  w.ai.damage(b, a, 10, 'body', 'bullet');
  ok(!b.rage, 'no rage at full health');
  b.hp = b.maxHp * 0.31; w.ai.damage(b, a, 20, 'body', 'ap');
  ok(!!b.rage, `ENRAGED under 30 % (${Math.round(b.hp)}/${b.maxHp})`);
}
// mini-boss rifle: only when you can't be reached
{
  const w = new World(map, 24);
  const b = w.ai.enemies.find((e) => e.tag === 'mechanic')!;
  ok(!!b.rifle && !b.attacks.some((x) => x.id === 'rifle'), 'mini-bosses carry a rifle (not a normal attack)');
  const boss = w.ai.enemies.find((e) => e.kind === 'boss');
  ok(!boss || !boss.rifle, 'the Butcher has no rifle');
  // up on the garage hall roof
  const gr = (map as any).garage.roofs;
  const a = w.addPlayer(1, 0);
  w.ai.enemies = w.ai.enemies.filter((e) => e === b);
  let fired = 0;
  const roofP = { x: 76.5, y: 3.5, z: -21 }; // the office roof
  b.pos = { x: 69, y: 0, z: -11 }; b.prevPos = { ...b.pos };
  a.pos = { ...roofP } as any;
  w.ai.damage(b, a, 1, 'body', 'bullet');
  for (let i = 0; i < Math.round(8 / SIM_DT); i++) {
    w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: a.active }]]));
    a.pos = { ...roofP } as any; a.vel = { x: 0, y: 0, z: 0 }; a.hp = 100;
    if (b.attack?.def.id === 'rifle') fired++;
  }
  ok(fired > 0 && a.hp > 0, `up on a roof it can't reach, it uses the rifle (${fired} ticks)`);
  // on the floor next to him: melee only
  const w2 = new World(map, 25);
  const b2 = w2.ai.enemies.find((e) => e.tag === 'mechanic')!;
  w2.ai.enemies = [b2];
  const p2 = w2.addPlayer(1, 0); const fp = { x: b2.pos.x + 3, y: 0, z: b2.pos.z };
  p2.pos = { ...fp } as any; w2.ai.damage(b2, p2, 1, 'body', 'bullet');
  let rifle2 = 0;
  for (let i = 0; i < Math.round(6 / SIM_DT); i++) { w2.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: p2.active }]])); p2.pos = { ...fp } as any; p2.hp = 100; if (b2.attack?.def.id === 'rifle') rifle2++; }
  ok(rifle2 === 0, 'never the rifle when it can walk up to you');
  ok(BOSS_AI.rage.below === 0.3, 'rage at 30 %');
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
