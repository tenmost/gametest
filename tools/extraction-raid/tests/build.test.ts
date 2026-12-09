// Base building (Dec 2026): placing pieces from the hammer's aim, support + collapse, doors, damage, walking up a ramp.
import { buildRaidMap } from '../src/sim/mapData';
import { World, START_MATS } from '../src/sim/World';
import { BUILD, BUILD_TIME, REPAIR, buildTime, hpOf, cellX, cellZ, levelY, PIECES } from '../src/sim/building';
import { Btn, type InputCmd } from '../src/sim/protocol';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
const w = new World(map, 1234);
const p = w.addPlayer(1, 2);
w.addItem(p, 'planks', 60); w.addItem(p, 'metal_sheet', 60);
const idx = (k: string) => PIECES.findIndex((q) => q.k === k);
let seq = 0;
const cmd = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: p.pitch, buttons: 0, weapon: 3, ...o });
/** stand at (x, z) on y, look at a point, press fire with this setting */
const placeAt = (x: number, y: number, z: number, tx: number, ty: number, tz: number, k: string, mat = 0, rot = 0) => {
  p.pos = { x, y, z }; p.vel = { x: 0, y: 0, z: 0 }; p.meleeCd = 0;
  const e = w.eyePos(p), dx = tx - e.x, dy = ty - e.y, dz = tz - e.z;
  const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
  const n0 = w.build.pieces.size;
  w.step(1 / 60, new Map([[1, cmd({ yaw, pitch, buttons: 0, bs: [idx(k), mat, rot] })]]));
  // v1.209.0: hold the hammer until the piece is up (or it refuses)
  const ev: string[] = [];
  for (let s = 0; s < 60 * 7; s++) {
    p.pos = { x, y, z }; p.vel = { x: 0, y: 0, z: 0 };
    w.step(1 / 60, new Map([[1, cmd({ yaw, pitch, buttons: Btn.Fire, bs: [idx(k), mat, rot] })]]));
    ev.push(...w.drainEvents().filter((e) => e.type === 'invFail').map((e: any) => e.reason));
    if (ev.length || w.build.pieces.size !== n0) break;
  }
  w.step(1 / 60, new Map([[1, cmd({ yaw, pitch, buttons: 0, bs: [idx(k), mat, rot] })]]));
  return { added: w.build.pieces.size - n0, why: ev.join('; ') };
};
// cell (10, 5): x -38+40 = 2..6, z 56+20 = 76..80
const ci = 10, cj = 5, x0 = cellX(ci), z0 = cellZ(cj), C = BUILD.cell;
ok(w.build.pieces.size === 0, 'starts empty');
let r = placeAt(x0 + 2, 0, z0 - 3, x0 + 2, 0, z0 + 2, 'found'); ok(r.added === 1, `foundation on the ground ${r.why}`);
r = placeAt(x0 + 2, 0, z0 - 3, x0 + 2, 1.5, z0 + 1.5, 'wall'); ok(r.added === 1, `wall on its edge ${r.why}`);
const planksLeft = w.count(p, 'planks'); ok(planksLeft === 60 + START_MATS.planks - 8 - 4, `materials used (${planksLeft} planks left)`);
// a wall in the air (no foundation) is refused
r = placeAt(x0 + 2, 0, z0 - 3, x0 + 14, 0, z0 + 2, 'wall'); ok(r.added === 0 && /foundation|build area/i.test(r.why), `no wall without a foundation (${r.why})`);
// more walls round the cell from inside (standing on the foundation)
p.pos = { x: x0 + 2, y: BUILD.found, z: z0 + 2 };
for (const [tx, tz] of [[x0 + 3.9, z0 + 2], [x0 + 0.1, z0 + 2]]) { r = placeAt(x0 + 2, BUILD.found, z0 + 2, tx, BUILD.found, tz, 'wall'); ok(r.added === 1, `wall (${tx.toFixed(1)}) ${r.why}`); }
r = placeAt(x0 + 2, BUILD.found, z0 + 2, x0 + 2, BUILD.found, z0 + 3.9, 'doorway'); ok(r.added === 1, `doorway ${r.why}`);
r = placeAt(x0 + 2, BUILD.found, z0 + 2, x0 + 2, 1.2, z0 + 3.9, 'door'); ok(r.added === 1, `door in the doorway ${r.why}`);
// ceiling from inside (look up at a wall)
r = placeAt(x0 + 2, BUILD.found, z0 + 2, x0 + 3.85, 2.9, z0 + 2, 'floor'); ok(r.added === 1, `ceiling on the walls ${r.why}`);
const ceil = [...w.build.pieces.values()].find((q) => q.k === 'floor');
ok(!!ceil && ceil.l === 1 && ceil.i === ci && ceil.j === cj, 'ceiling is level 1 over the room');
// upper wall on top of the south wall (look at its top part from outside)
r = placeAt(x0 + 2, 0, z0 - 3, x0 + 2, 3.1, z0 + 0.05, 'wall'); ok(r.added === 1, `second-storey wall ${r.why}`);
const upper = [...w.build.pieces.values()].find((q) => q.k === 'wall' && q.l === 1);
ok(!!upper, 'upper wall is level 1');
// door blocks, E opens it
const door = [...w.build.pieces.values()].find((q) => q.k === 'door')!;
p.pos = { x: x0 + 2, y: 0, z: z0 + C + 1.2 }; p.yaw = Math.PI; p.pitch = 0.2;
const it = w.findInteractable(p); ok(it?.type === 'door', `E prompt on the door (${it?.type})`);
w.step(1 / 60, new Map([[1, cmd({ yaw: Math.PI, pitch: 0.2, buttons: Btn.Interact, weapon: 2 })]]));
ok(!!w.build.pieces.get(door.id)?.open, 'E opened the door');
// walking in through the open door
p.pos = { x: x0 + 2, y: 0, z: z0 + C + 1.2 }; p.yaw = Math.PI; p.vel = { x: 0, y: 0, z: 0 };
for (let i = 0; i < 90; i++) w.step(1 / 60, new Map([[1, cmd({ yaw: Math.PI, pitch: 0, moveZ: 1, buttons: 0, weapon: 2 })]]));
ok(p.pos.z < z0 + C - 0.5 && p.pos.y > 0.3, `walked in through the door (z ${p.pos.z.toFixed(2)}, y ${p.pos.y.toFixed(2)})`);
// collapse: smash the lower south wall → the wall on top of it has nothing under it (no floor at that edge's outer cell, but the ceiling holds it)
const south = [...w.build.pieces.values()].find((q) => q.k === 'wall' && q.l === 0 && q.d === 'x' && q.j === cj)!;
w.build.damage(south.id, 99999, 1);
const stillUpper = [...w.build.pieces.values()].some((q) => q.k === 'wall' && q.l === 1);
ok(stillUpper, 'upper wall still stands on the ceiling\'s edge');
// take down the ceiling → the upper wall now hangs in the air → it falls
w.build.damage(ceil!.id, 99999, 1);
ok(![...w.build.pieces.values()].some((q) => q.k === 'wall' && q.l === 1), 'without the ceiling the upper wall collapses');
// remove the foundation → everything falls
const found = [...w.build.pieces.values()].find((q) => q.k === 'found')!;
w.build.damage(found.id, 99999, 1);
ok(w.build.pieces.size === 0, `foundation gone → whole house down (${w.build.pieces.size} left)`);
// melee damage on a piece
r = placeAt(x0 + 2, 0, z0 - 3, x0 + 2, 0, z0 + 2, 'found'); r = placeAt(x0 + 2, 0, z0 - 3, x0 + 2, 1.5, z0 + 0.3, 'wall');
const wall = [...w.build.pieces.values()].find((q) => q.k === 'wall')!;
p.pos = { x: x0 + 2, y: 0, z: z0 - 1.1 }; p.meleeCd = 0; p.swingT = -1;
w.step(1 / 60, new Map([[1, cmd({ yaw: 0, pitch: -0.2, buttons: 0, weapon: 2 })]]));
for (let i = 0; i < 40; i++) w.step(1 / 60, new Map([[1, cmd({ yaw: 0, pitch: -0.2, buttons: i === 0 ? Btn.Fire : 0, weapon: 2 })]]));
ok(wall.hp < wall.max, `axe hit damages the wall (${wall.hp}/${wall.max})`);
// ramp: walk up it onto a floor
w.build.damage([...w.build.pieces.values()].find((q) => q.k === 'found')!.id, 99999, 1);
const rc = 20, rj = 4; // build: foundation + ramp rising north
for (const [i, j] of [[rc, rj]]) { const fx = cellX(i) + 2, fz = cellZ(j) + 2; placeAt(fx, 0, fz - 4, fx, 0, fz, 'found'); }
r = placeAt(cellX(rc) + 2, 0, cellZ(rj) - 2.5, cellX(rc) + 2, BUILD.found, cellZ(rj) + 1, 'ramp'); ok(r.added === 1, `ramp ${r.why}`);
const ramp = [...w.build.pieces.values()].find((q) => q.k === 'ramp');
ok(ramp?.r === 0, `ramp rises away from you (r ${ramp?.r})`);
p.pos = { x: cellX(rc) + 2, y: 0, z: cellZ(rj) - 1.5 }; p.vel = { x: 0, y: 0, z: 0 }; p.grounded = true;
let top = 0;
for (let i = 0; i < 120; i++) { w.step(1 / 60, new Map([[1, cmd({ yaw: 0, pitch: 0, moveZ: 1, buttons: 0, weapon: 2 })]])); top = Math.max(top, p.pos.y); }
ok(top > levelY(1) - 0.5, `walked up the ramp (reached y ${top.toFixed(2)}, top ${levelY(1)})`);
// outside the build area: refused
r = placeAt(0, 0, 40, 0, 0, 44, 'found'); ok(r.added === 0 && /build area/i.test(r.why), `no building outside the area (${r.why})`);
// network wire round trip
const w2 = new World(map, 1234);
w2.build.applyWire(w.build.wire());
ok(w2.build.pieces.size === w.build.pieces.size && w2.grid.near(cellX(rc), cellZ(rj), cellX(rc) + 4, cellZ(rj) + 4).some((b) => b.kind === 'build'), 'guest copy has the same pieces + collision');

// ---- v1.209.0: building takes time, a hit stops it + locks building, repair, bricks
{
  const ci2 = 20, cj2 = 7, fx = cellX(ci2) + 2, fz = cellZ(cj2) + 2;
  const hold = (n: number, k = 'found', mat = 0) => {
    const e = w.eyePos({ ...p, pos: { x: fx, y: 0, z: fz - 4 } } as any), dx = fx - e.x, dy = 0 - e.y, dz = fz - e.z;
    const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    for (let s = 0; s < n; s++) { p.pos = { x: fx, y: 0, z: fz - 4 }; p.vel = { x: 0, y: 0, z: 0 }; w.step(1 / 60, new Map([[1, cmd({ yaw, pitch, buttons: Btn.Fire, bs: [idx(k), mat, 0] })]])); }
  };
  const n0 = w.build.pieces.size; w.drainEvents();
  hold(60); ok(w.build.pieces.size === n0, 'a foundation is not up after 1 s of hammering');
  w.damagePlayer(p, 5, 'body', -1, 'test');
  ok((p.buildT ?? 0) === 0, 'a hit stops the hammer');
  hold(60 * 4); const fail = w.drainEvents().filter((e) => e.type === 'invFail').map((e: any) => e.reason).join(';');
  ok(w.build.pieces.size === n0, `hurt = no new pieces for a while (${fail || 'no message'})`);
  p.hurtAt = -99; w.step(1 / 60, new Map([[1, cmd({ buttons: 0 })]]));
  hold(Math.ceil(60 * BUILD_TIME.wood * 1.5) + 4); ok(w.build.pieces.size === n0 + 1, 'foundation goes up after holding the full time');
  const pc = [...w.build.pieces.values()].find((q) => q.i === ci2 && q.j === cj2 && q.k === 'found')!;
  pc.hp = pc.max * 0.4; const before = pc.hp, pl = w.count(p, 'planks');
  hold(Math.ceil(60 * REPAIR.time) + 4);
  ok(pc.hp > before && w.count(p, 'planks') < pl, `holding on a hurt piece repairs it (${Math.round(before)} → ${Math.round(pc.hp)})`);
  ok(hpOf('wall', 'brick') === 4 * hpOf('wall', 'wood'), 'brick is four times as strong as wood');
  ok(buildTime('wall', 'brick') > buildTime('wall', 'metal') && buildTime('wall', 'metal') > buildTime('wall', 'wood'), 'brick is the slowest to build');
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
