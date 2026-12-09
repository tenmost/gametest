import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { cellX, cellZ, hpOf, toWire, type Piece } from '../src/sim/building';
const w = new World(buildRaidMap(), 7);
const p = w.addPlayer(1, 0, null);
const P = (id: number, k: Piece['k'], i: number, j: number, o: Partial<Piece> = {}): Piece => ({ id, k, m: 'wood', i, j, l: 0, hp: hpOf(k, 'wood'), max: hpOf(k, 'wood'), ...o });
// a base where the player spawned
const i = Math.floor((p.pos.x + 38) / 4), j = Math.floor((p.pos.z - 56) / 4);
console.log('player', p.pos, 'cell', i, j);
w.build.applyWire([P(1, 'found', i, j), P(2, 'found', i + 1, j), P(3, 'bench', i, j, { q: 0, s: 0, r: 0 })].map(toWire));
const home = { x: cellX(i) + 2, y: 0.4, z: cellZ(j) + 2 };
for (let wave = 0; wave < 3; wave++) {
  w.purge.meter = 99.99; const n0 = w.ai.enemies.length;
  w.step(1 / 60, new Map());
  const rs = w.ai.enemies.slice(n0);
  console.log(`wave ${wave + 1}: ${rs.length} raiders`, rs.map((e) => `${e.kind}@${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join(' '));
  for (let t = 0; t < 60 * 90; t++) {
    p.hp = 100; p.pos = { ...home }; p.prevPos = { ...home };
    w.step(1 / 60, new Map());
    if (t % (60 * 15) === 0) console.log(`  t${t / 60}s`, rs.map((e) => `${e.state}${e.hp <= 0 ? 'X' : ''} d${Math.hypot(e.pos.x - home.x, e.pos.z - home.z).toFixed(0)}`).join(' '), 'meter', w.purge.meter.toFixed(1), 'raiders', w.purge.raiders.size);
  }
  const hits = w.drainEvents().filter((e: any) => e.type === 'playerHit' || e.type === 'buildHit').length;
  console.log('  hits on player/base', hits);
}
