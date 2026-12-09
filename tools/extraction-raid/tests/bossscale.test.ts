// v1.234.0: boss health from the balance sheet + grows with the players fighting it (100/175/250/325 %), locked per fight.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { BOSS_TUNING, BOSS_SCALE } from '../src/sim/ai/enemyConfig';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
ok(BOSS_TUNING.foreman.hp === 660 && BOSS_TUNING.scrapking.hp === 490 && BOSS_TUNING.butcher.hp === 820, 'boss health from the sheet');
for (const n of [1, 2, 3, 4]) {
  const w = new World(buildRaidMap(), 11 + n);
  const boss = w.ai.enemies.find((e) => e.tag === 'mechanic')!;
  const base = boss.maxHp;
  const ps = [];
  for (let i = 1; i <= n; i++) { const p = w.addPlayer(i, i - 1); p.pos = { x: boss.pos.x + 5 + i, y: boss.pos.y, z: boss.pos.z } as any; ps.push(p); }
  w.ai.damage(boss, ps[0], 10, 'body', 'bullet');
  ok(boss.maxHp === Math.round(base * BOSS_SCALE.mul[n]), `${n} player(s): ${base} → ${boss.maxHp}`);
  // locked: more players arriving later change nothing
  const mh = boss.maxHp;
  if (n < 4) { const p5 = w.addPlayer(9, n); p5.pos = { ...ps[0].pos } as any; w.ai.damage(boss, p5, 10, 'body', 'bullet'); }
  ok(boss.maxHp === mh, `${n}: count locked for the fight`);
}
// players far away don't count
{
  const w = new World(buildRaidMap(), 5);
  const boss = w.ai.enemies.find((e) => e.tag === 'mechanic')!, base = boss.maxHp;
  const a = w.addPlayer(1, 0); a.pos = { x: boss.pos.x + 4, y: boss.pos.y, z: boss.pos.z } as any;
  w.addPlayer(2, 1); w.addPlayer(3, 2);
  w.ai.damage(boss, a, 10, 'body', 'bullet');
  ok(boss.maxHp === base, 'friends far away (building the base) do not make the boss stronger');
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
