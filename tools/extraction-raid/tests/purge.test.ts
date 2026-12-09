// v1.215.0: purge waves drawn by a base.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { cellX, cellZ, hpOf, toWire, type Piece } from '../src/sim/building';
import { PURGE } from '../src/sim/purge';
import { copy } from '../src/sim/math';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const w = new World(buildRaidMap(), 5);
const p = w.addPlayer(1);
ok(w.purge.rate() === 0, 'no base = no purge');
let id = 1; const P = (k: Piece['k'], i: number, j: number, o: Partial<Piece> = {}): Piece => ({ id: id++, k, m: 'wood', i, j, l: 0, hp: hpOf(k, 'wood'), max: hpOf(k, 'wood'), ...o });
w.build.applyWire([P('found', 14, 6), P('found', 15, 6), P('bench', 14, 6, { q: 0, s: 0, r: 0 })].map(toWire));
const r0 = w.purge.rate(); ok(r0 > 0, `a base starts the meter (${r0.toFixed(3)}/s, ~${Math.round(100 / r0 / 60)} min)`);
w.build.applyWire([...w.build.wire(), toWire(P('matbox', 15, 6, { q: 0, s: 0, r: 0, items: [{ def: 'planks', qty: 60 }, { def: 'metal_sheet', qty: 60 }, { def: 'planks', qty: 60 }, null, null, null, null, null] }))]);
const r1 = w.purge.rate(); ok(r1 > r0, `stored materials make it faster (${r1.toFixed(3)}/s, ~${Math.round(100 / r1 / 60)} min)`);
const n0 = w.ai.enemies.length;
p.pos = { x: cellX(14) + 2, y: 0.4, z: cellZ(6) + 2 };
w.purge.meter = 99.999;
w.step(1 / 60, new Map());

const raiders = w.ai.enemies.slice(n0);
const dSpawn = Math.min(...raiders.map((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)));
ok(raiders.length >= PURGE.wave && raiders.every((e) => e.raider), `a wave of ${raiders.length} raiders`);
ok(raiders.every((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) >= PURGE.clearOfPlayers), 'they appear out of sight, away from the player');
for (let t = 0; t < 60 * 3; t++) { p.hp = 100; w.step(1 / 60, new Map()); }
ok(raiders.every((e) => e.state === 'chase' && e.target === p.id), 'they all hunt the player');
const m = w.purge.meter; for (let t = 0; t < 60 * 5; t++) { p.hp = 100; w.step(1 / 60, new Map()); }
ok(w.purge.meter === m, 'no new meter while the wave is alive');
const d0 = Math.min(...raiders.map((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)));
for (let t = 0; t < 60 * 15; t++) { p.hp = 100; p.pos = { x: cellX(14) + 2, y: 0.4, z: cellZ(6) + 2 }; w.step(1 / 60, new Map()); }
const d1 = Math.min(...raiders.map((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z)));
ok(d1 < dSpawn - 10, `they close in (${dSpawn.toFixed(0)} → ${d1.toFixed(0)} m)`); void d0;
for (const e of raiders) { e.hp = 0; e.state = 'dead'; }
for (let t = 0; t < 60; t++) w.step(1 / 60, new Map());
ok(w.purge.raiders.size === 0 && w.purge.meter > 0, 'beaten wave: the meter fills again');
// v1.223.0: a base closed in by walls (no way in) still gets raiders
{
  const w2 = new World(buildRaidMap(), 9), p2 = w2.addPlayer(1);
  let k = 1; const Q = (kk: Piece['k'], i: number, j: number, o: Partial<Piece> = {}): Piece => ({ id: k++, k: kk, m: 'wood', i, j, l: 0, hp: hpOf(kk, 'wood'), max: hpOf(kk, 'wood'), ...o });
  const ps: Piece[] = [Q('found', 14, 6)];
  for (let r = 0; r < 4; r++) ps.push(Q('wall', 14, 6, { r }));
  w2.build.applyWire(ps.map(toWire));
  p2.pos = { x: cellX(14) + 2, y: 0.4, z: cellZ(6) + 2 };
  const n1 = w2.ai.enemies.length;
  w2.purge.meter = 99.999; w2.step(1 / 60, new Map());
  ok(w2.ai.enemies.length - n1 >= PURGE.wave && w2.purge.meter < 5, `walled-in base: a wave of ${w2.ai.enemies.length - n1} still comes (meter ${w2.purge.meter.toFixed(0)})`);
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
