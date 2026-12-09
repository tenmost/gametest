// Solid bodies (Dec 2026, Dainis: "I can run through players and NPCs"): living enemies and players block each
// other; dead bodies don't; nobody gets shoved into a wall; enemies chasing in a group don't stack on one spot.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { isFree } from '../src/sim/physics';
import { PLAYER } from '../src/sim/config';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
const D = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
let seq = 1;
const walk = (w: World, ids: number[], n: number, mz = 1, yaw = 0) => {
  for (let i = 0; i < n; i++) w.step(1 / 60, new Map(ids.map((id) => [id, { seq: seq++, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons: 0, weapon: 2 }])));
};

// player walks straight into a standing enemy → stops at its body
{
  const w = new World(map, 3); const p = w.addPlayer(1, 0, null)!;
  const e = w.ai.enemies.find((x) => x.area === 'garage' && x.kind === 'bandit')!;
  w.ai.enemies = [e]; (w.ai as any).update = () => {};
  e.pos = { x: 0, y: 0, z: 45 }; e.prevPos = { ...e.pos }; // open ground (spawn spots move with the raid's random draws)
  p.pos = { x: e.pos.x, y: 0, z: e.pos.z - 4 }; p.prevPos = { ...p.pos };
  walk(w, [1], 180);
  ok(D(p.pos, e.pos) > 0.6 && p.pos.z < e.pos.z, `player can't walk through an enemy (gap ${D(p.pos, e.pos).toFixed(2)} m)`);
  // a dead enemy is not solid
  e.state = 'dead' as any;
  walk(w, [1], 120);
  ok(p.pos.z > e.pos.z + 1, 'a dead body does not block');
  // the big mini-boss blocks with his bigger body
  const w2 = new World(map, 3); const p2 = w2.addPlayer(1, 0, null)!;
  const b = w2.ai.enemies.find((x) => x.kind === 'miniboss')!; w2.ai.enemies = [b]; (w2.ai as any).update = () => {};
  p2.pos = { x: b.pos.x - 4, y: 0, z: b.pos.z }; p2.prevPos = { ...p2.pos };
  walk(w2, [1], 180, 1, Math.PI / 2);
  ok(D(p2.pos, b.pos) > PLAYER.radius + 0.38 * b.type.scale - 0.02 && D(p2.pos, b.pos) < PLAYER.radius + 0.38 * b.type.scale + 0.1, `The Mechanic's bigger body blocks too (gap ${D(p2.pos, b.pos).toFixed(2)} m)`);
}
// two players block each other
{
  const w = new World(map, 3); w.ai.enemies = []; (w.ai as any).update = () => {};
  const a = w.addPlayer(1, 0, null)!, b = w.addPlayer(2, 0, null)!;
  a.pos = { x: 60, y: 0, z: -12 }; b.pos = { x: 60, y: 0, z: -9 };
  walk(w, [1], 120);
  ok(D(a.pos, b.pos) >= PLAYER.radius * 2 - 0.01, `players can't walk through each other (${D(a.pos, b.pos).toFixed(2)} m)`);
}
// enemies chase a player together: they keep apart, the player is never inside one, nobody ends up in a wall
{
  const w = new World(map, 7); const p = w.addPlayer(1, 0, null)!;
  const g = w.ai.enemies.filter((e) => e.area === 'garage');
  w.ai.enemies = g;
  p.pos = { x: 62, y: 0, z: -14 }; p.prevPos = { ...p.pos };
  let minPE = 9, minEE = 9, inWall = 0;
  for (let i = 0; i < 60 * 8; i++) {
    w.step(1 / 60, new Map([[1, { seq: seq++, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
    if (p.status !== 'alive') { p.status = 'alive' as any; p.hp = 100; }
    const live = g.filter((e) => e.state !== 'dead');
    for (const e of live) {
      minPE = Math.min(minPE, D(e.pos, p.pos) - (PLAYER.radius + 0.38 * e.type.scale));
      if (!isFree({ x: e.pos.x, y: e.pos.y + 0.1, z: e.pos.z }, 0.3 * e.type.scale, 1.5, w.grid.near(e.pos.x - 2, e.pos.z - 2, e.pos.x + 2, e.pos.z + 2))) inWall++;
      for (const o of live) if (o !== e) minEE = Math.min(minEE, D(e.pos, o.pos) - 0.38 * (e.type.scale + o.type.scale));
    }
  }
  ok(minPE > -0.12, `enemies don't overlap the player (closest ${minPE.toFixed(2)} m)`);
  ok(minEE > -0.25, `enemies don't stack on each other (closest ${minEE.toFixed(2)} m)`);
  ok(inWall === 0, `nobody gets pushed into a wall (${inWall})`);
}
