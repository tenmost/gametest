// v1.214.0: enemies walk round player-built pieces, step onto foundations and smash their way in.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { BUILD, cellX, cellZ, hpOf, toWire, type Piece } from '../src/sim/building';
import { v3, copy } from '../src/sim/math';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
const w = new World(map, 77);
w.ai.enemies.length = 0;
const p = w.addPlayer(1);
const ci = 14, cj = 6, X = cellX(ci), Z = cellZ(cj), C = BUILD.cell;
let id = 1;
const P = (k: Piece['k'], i: number, j: number, l: number, o: Partial<Piece> = {}): Piece => ({ id: id++, k, m: 'wood', i, j, l, hp: hpOf(k, 'wood'), max: hpOf(k, 'wood'), ...o });
// open foundation next to a closed hut
const pieces = [P('found', ci, cj, 0), P('wall', ci, cj, 0, { d: 'x' }), P('wall', ci, cj + 1, 0, { d: 'x' }), P('wall', ci, cj, 0, { d: 'z' }), P('wall', ci + 1, cj, 0, { d: 'z' }), P('found', ci - 2, cj, 0)];
w.build.applyWire(pieces.map(toWire));
const inside = v3(X + C / 2, BUILD.found, Z + C / 2), insideCell = w.ai.nav.walkableAt(inside.x, inside.z), outside = v3(X - 4, 0, Z + 2);
ok(insideCell, 'the floor inside the hut is walkable for the AI grid (foundation = floor)');
ok(!w.ai.nav.connected(outside, inside), 'but the closed hut is cut off from outside');
ok(w.ai.nav.walkableAt(cellX(ci - 2) + 2, cellZ(cj) + 2), 'an open foundation is walkable');
// a scavenger hunts the player inside
p.pos = copy(inside); p.prevPos = copy(inside);
const e = w.ai.spawnAt('scavenger', v3(X - 12, 0, Z + 2));
const hp0 = [...w.build.pieces.values()].filter((q) => q.k === 'wall').reduce((a, q) => a + q.hp, 0);
let stepped = false;
for (let t = 0; t < 60 * 60; t++) {
  e.state = 'chase'; e.target = p.id; e.lastSeen = w.elapsed; e.lastKnown = copy(p.pos); e.awareness = 1; p.hp = 100; p.pos = copy(inside);
  w.step(1 / 60, new Map());
  if (e.pos.y > 0.3) stepped = true;
  if ([...w.build.pieces.values()].filter((q) => q.k === "wall").length < 4) { console.log(`  wall broken after ${(t / 60).toFixed(1)} s`); break; }
}
const hp1 = [...w.build.pieces.values()].filter((q) => q.k === 'wall').reduce((a, q) => a + q.hp, 0);
ok(hp1 < hp0, `the scavenger hits the walls (${hp0} → ${hp1})`);
ok([...w.build.pieces.values()].filter((q) => q.k === 'wall').length < 4, 'and breaks one within a minute');
ok(w.ai.nav.connected(outside, inside), 'after that the hut is open on the walk grid');
// stepping onto a foundation
const w2 = new World(map, 78); w2.ai.enemies.length = 0; const p2 = w2.addPlayer(1);
w2.build.applyWire([P('found', ci, cj, 0)].map(toWire));
p2.pos = v3(X + C / 2, BUILD.found, Z + C / 2);
const e2 = w2.ai.spawnAt('scavenger', v3(X - 6, 0, Z + 2));
for (let t = 0; t < 60 * 8; t++) { e2.state = 'chase'; e2.target = p2.id; e2.lastSeen = w2.elapsed; e2.lastKnown = copy(p2.pos); p2.hp = 100; w2.step(1 / 60, new Map()); if (e2.pos.y > 0.3) stepped = true; }
ok(stepped && e2.pos.y > 0.3, `enemies step up onto a foundation (y ${e2.pos.y.toFixed(2)})`);
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
