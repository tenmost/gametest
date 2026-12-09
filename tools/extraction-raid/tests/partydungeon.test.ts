// v1.241.0: a dungeon entrance takes the WHOLE party — every living friend must stand in it, then all go in together.
import { buildRaidMap } from '../src/sim/mapData';
import { DUNGEONS } from '../src/sim/dungeons';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const D = DUNGEONS.factory;
const map = buildRaidMap();
const ent = map.entrances!.find((e) => e.dungeon === 'factory')!;
const mid = { x: (ent.min.x + ent.max.x) / 2, y: ent.min.y + 0.05, z: (ent.min.z + ent.max.z) / 2 };
let seq = 0;
const w = new World(map, 4242);
w.ai.enemies = [];
const a = w.addPlayer(1, 0), b = w.addPlayer(2, 1), c = w.addPlayer(3, 2);
const hold = (p: any, at: any) => { p.pos = { ...at }; p.prevPos = { ...at }; p.vel = { x: 0, y: 0, z: 0 }; };
w.addItem(a, D.clue, 1);
const run = (sec: number, each: () => void) => { const ev: any[] = []; for (let t = 0; t < sec; t += SIM_DT) { each(); w.step(SIM_DT, new Map([1, 2, 3].map((id) => [id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]))); ev.push(...w.drainEvents()); } return ev; };
const far = { x: 0, y: 0, z: 45 };
// the carrier waits for friends
let ev = run(D.transfer + 2, () => { hold(a, mid); hold(b, far); hold(c, far); });
const wait = ev.find((e) => e.type === 'dungeonWait');
ok(!!wait && wait.waiting.includes(2) && wait.waiting.includes(3), 'carrier in the entrance: the party is told who is missing');
ok(a.status === 'alive' && !ev.some((e) => e.type === 'dungeonEnter'), 'nobody goes in while friends are missing');
// one friend comes, the other still away
ev = run(D.transfer + 1, () => { hold(a, mid); hold(b, { ...mid, x: mid.x + 0.6 }); hold(c, far); });
ok(a.status === 'alive' && b.status === 'alive', 'still waiting for the third');
// everyone there → all go in together, after the full transfer time
ev = run(D.transfer + 0.5, () => { hold(a, mid); hold(b, { ...mid, x: mid.x + 0.6 }); hold(c, { ...mid, z: mid.z + 0.6 }); });
const en = ev.filter((e) => e.type === 'dungeonEnter');
ok(en.length === 3 && en.every((e) => e.party.length === 3 && e.carrier === 1), `all three go in together (${en.length})`);
ok([a, b, c].every((p) => p.status === 'dungeon'), 'all three are in the dungeon');
// a dead friend doesn't block the entrance
{
  const w2 = new World(map, 4243); w2.ai.enemies = [];
  const p1 = w2.addPlayer(1, 0), p2 = w2.addPlayer(2, 1);
  w2.addItem(p1, D.clue, 1); p2.status = 'dead';
  let e2: any[] = [];
  for (let t = 0; t < D.transfer + 0.5; t += SIM_DT) { p1.pos = { ...mid }; p1.prevPos = { ...mid }; w2.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); e2.push(...w2.drainEvents()); }
  ok(p1.status === 'dungeon', 'a fallen friend does not hold the party back');
}
// solo still works
{
  const w3 = new World(map, 4244); w3.ai.enemies = [];
  const p1 = w3.addPlayer(1, 0); w3.addItem(p1, D.clue, 1);
  for (let t = 0; t < D.transfer + 0.5; t += SIM_DT) { p1.pos = { ...mid }; p1.prevPos = { ...mid }; w3.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); w3.drainEvents(); }
  ok(p1.status === 'dungeon', 'alone: in after the normal transfer');
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
