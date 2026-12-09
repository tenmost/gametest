// v1.230.1: the starter / respawn axe must hurt enemies (a bare {def:'axe'} had no damage stat = 0 damage),
// also after taking the build hammer out and putting it away.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { Btn, type InputCmd } from '../src/sim/protocol';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const w = new World(buildRaidMap(), 1234);
const p = w.addPlayer(1, 2);
const en = w.ai.spawnAt('scavenger', { ...p.pos, z: p.pos.z + 1.4 } as any);
let seq = 0;
const c = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0.15, buttons: 0, weapon: 2, ...o });
const run = (n: number, o: Partial<InputCmd>) => { for (let i = 0; i < n; i++) { en.pos = { x: p.pos.x, y: p.pos.y, z: p.pos.z + 1.4 } as any; w.step(1 / 60, new Map([[1, c(o)]])); } };
const swing = () => { en.hp = en.maxHp; run(1, { buttons: Btn.Fire }); run(50, {}); return en.maxHp - en.hp; };
ok(((p.inv.equip.melee?.stats?.damage) ?? 0) > 0, 'starter axe has a damage stat');
ok(swing() > 0, 'starter axe hurts an enemy');
run(10, { weapon: 3 }); run(90, { weapon: 3, buttons: Btn.Fire, bs: [1, 0, 0] }); run(10, { weapon: 3 });
ok(p.active === 3, 'hammer out');
run(5, {});
ok(p.active === 2 && swing() > 0, 'axe hurts again after the hammer');
p.inv.equip.melee = { def: 'axe', qty: 1 }; // an old stat-less axe from a save
ok(swing() > 0, 'an old axe without stats still hurts');
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
