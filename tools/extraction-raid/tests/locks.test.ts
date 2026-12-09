// v1.219.0 LOCKED PLACES + PERMANENT TOOLS + DEFENCES
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { BUILD, PIECES, cellX, cellZ, DEFENCE } from '../src/sim/building';
import { LOCK_MATS, LOCK_PLACES, TOOLS, TOOL_WEAR, lockCentre } from '../src/sim/locks';
import { Btn, type InputCmd } from '../src/sim/protocol';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
const map = buildRaidMap();
const locks = map.locks!;
ok(locks.length === 4 && ['petrol', 'depot1', 'garage'].every((pl) => locks.some((l) => l.place === pl)), 'four barriers: petrol shop, Warehouse 1, two garage gates');

// materials: bricks only behind Warehouse 1's gate, metal only in the garage, no metal anywhere else
const mats = map.materials ?? [];
ok(mats.filter((m) => m.def === 'bricks').length === LOCK_MATS.depot1.length, 'bricks lie only in Warehouse 1');
ok(mats.filter((m) => m.def === 'metal_sheet').length === LOCK_MATS.garage.length, 'metal sheets lie only in the garage');
const inRect = (x: number, z: number, r: [number, number, number, number]) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
ok(mats.filter((m) => m.def === 'bricks').every((m) => inRect(m.pos.x, m.pos.z, map.depot!.yard)), 'brick piles inside the Warehouse 1 yard');
ok(mats.filter((m) => m.def === 'metal_sheet').every((m) => inRect(m.pos.x, m.pos.z, map.garage!.yard)), 'metal piles inside the garage yard');
const w0 = new World(map, 5);
const free = (w: World, q: ReturnType<typeof v3>, r: number, h: number) => isFree(q, r, h, w.grid.near(q.x - 2, q.z - 2, q.x + 2, q.z + 2).filter((b) => b.kind !== 'floor' && b.kind !== 'foliage'));
ok(mats.every((m) => free(w0, v3(m.pos.x, 0.05, m.pos.z), 0.5, 1.6)), 'every pile stands on free floor');

// closed = nobody walks in; open = the walk grid connects
const nav = w0.ai.nav;
const pairs: [string, [number, number], [number, number]][] = [
  ['petrol', [55, 27.5], [57, 33]], ['depot1', [-45.5, -30], [-60, -30]], ['garage', [53, -2.5], [64, -26]],
];
for (const [pl, out, inn] of pairs) {
  const a = nav.nearestWalkable(out[0], out[1], 2)!, b = nav.nearestWalkable(inn[0], inn[1], 2)!;
  ok(!!a && !!b && !nav.connected(a, b), `${pl}: closed — the AI can't walk in`);
}
for (const [pl, out, inn] of pairs) {
  const w = new World(map, 6);
  w.openPlace(pl as any, null);
  const a = w.ai.nav.nearestWalkable(out[0], out[1], 2)!, b = w.ai.nav.nearestWalkable(inn[0], inn[1], 2)!;
  ok(w.ai.nav.connected(a, b), `${pl}: opened — walkable from outside`);
}

// bosses behind the locks
const w1 = w0;
const king = w1.ai.enemies.find((e) => e.tag === 'scrapking'), mason = w1.ai.enemies.find((e) => e.tag === 'mason');
ok(!!king && king.pos.x > map.crash!.shop.x0 && king.pos.x < map.crash!.shop.x1 && king.pos.z > map.crash!.shop.z0 && king.pos.z < map.crash!.shop.z1, 'The Scrap King waits in the petrol shop');
ok(!!mason && inRect(mason.pos.x, mason.pos.z, map.depot!.yard), 'The Mason waits in Warehouse 1');

// the hammer on a barrier
const w = new World(map, 11);
w.ai.enemies.length = 0;
const p = w.addPlayer(1, 0);
let seq = 0;
const cmd = (o: Partial<InputCmd>): InputCmd => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: p.yaw, pitch: p.pitch, buttons: 0, weapon: 3, ...o });
const hammerAt = (x: number, z: number, tx: number, ty: number, tz: number, secs: number, sel: [number, number, number] = [0, 0, 0]) => {
  p.hurtAt = -99;
  const ev: any[] = [];
  for (let s = 0; s < secs * 60; s++) {
    p.pos = { x, y: p.pos.y, z }; p.vel = { x: 0, y: 0, z: 0 };
    const e = w.eyePos(p), dx = tx - e.x, dy = ty - e.y, dz = tz - e.z;
    w.step(1 / 60, new Map([[1, cmd({ yaw: Math.atan2(dx, dz), pitch: -Math.atan2(dy, Math.hypot(dx, dz)), buttons: Btn.Fire, bs: sel })]]));
    ev.push(...w.drainEvents());
  }
  w.step(1 / 60, new Map([[1, cmd({ buttons: 0 })]]));
  return ev;
};
const petrol = locks.find((l) => l.place === 'petrol')!, pc = lockCentre(petrol);
let ev = hammerAt(pc.x, pc.z - 2.4, pc.x, 1.2, pc.z, LOCK_PLACES.petrol.time + 1);
ok(ev.some((e) => e.type === 'lockOpened' && e.place === 'petrol') && w.opened.has('petrol'), 'holding the hammer on the barricade breaks into the petrol shop');
ok(free(w, v3(pc.x, 0.15, pc.z), 0.3, 1.6), 'the shop door is open');
const dep = locks.find((l) => l.place === 'depot1')!, dc = lockCentre(dep);
ev = hammerAt(dc.x + 2.4, dc.z, dc.x, 1.2, dc.z, LOCK_PLACES.depot1.time + 1);
ok(!w.opened.has('depot1') && ev.some((e) => e.type === 'invFail' && /crowbar/.test(e.reason)), 'Warehouse 1 needs a crowbar');
p.perma = ['crowbar']; p.tools = { crowbar: TOOLS.crowbar.dur };
ev = hammerAt(dc.x + 2.4, dc.z, dc.x, 1.2, dc.z, LOCK_PLACES.depot1.time + 1);
ok(w.opened.has('depot1'), 'with a crowbar the gate comes open');
ok(p.tools.crowbar === TOOLS.crowbar.dur - TOOL_WEAR.lock, `the crowbar wears down (${p.tools.crowbar})`);
const gar = locks.find((l) => l.place === 'garage')!, gc = lockCentre(gar);
p.tools.crowbar = 0;
ev = hammerAt(gc.x, gc.z + 2.4, gc.x, 1.2, gc.z, LOCK_PLACES.garage.time + 1);
ok(!w.opened.has('garage') && ev.some((e) => e.type === 'invFail' && /metal cutter/.test(e.reason)), 'the garage needs a metal cutter');

// tools from recipes at a workbench; tool gating for bricks / metal; repair
{
  const ci = 14, cj = 6, X = cellX(ci), Z = cellZ(cj), F = BUILD.found;
  const idx = (k: string) => PIECES.findIndex((q) => q.k === k);
  w.addItem(p, 'planks', 60); w.addItem(p, 'scrap', 40); w.addItem(p, 'bricks', 40); w.addItem(p, 'metal_sheet', 20);
  hammerAt(X + 2, Z - 3, X + 2, 0, Z + 2, 4, [idx('found'), 0, 0]);
  ok([...w.build.pieces.values()].some((q) => q.k === 'found'), 'a foundation for the bench');
  hammerAt(X + 2, Z + 3.4, X + 1, F, Z + 1, 4, [idx('bench'), 0, 0]);
  const bench = [...w.build.pieces.values()].find((q) => q.k === 'bench');
  ok(!!bench, 'a workbench');
  const bt = w.build.storageTop(bench!); p.pos = { x: bt.x, y: F, z: bt.z - 1.3 };
  p.perma = []; p.tools = {};
  ok(!w.inventoryAction(1, { type: 'benchMake', bench: bench!.id, recipe: 'crowbar' }), 'no crowbar without the recipe');
  p.perma = ['recipe:crowbar'];
  ok(w.inventoryAction(1, { type: 'benchMake', bench: bench!.id, recipe: 'crowbar' }) && p.perma.includes('crowbar') && p.tools.crowbar === TOOLS.crowbar.dur, 'the recipe makes a crowbar — a permanent tool at full wear');
  ok(w.drainEvents().some((e) => e.type === 'toolMade'), 'toolMade event (the client saves it to the profile)');
  // brick needs the crowbar, metal the cutter
  const t1 = w.build.check(p, { id: 0, k: 'wall', m: 'metal', i: ci, j: cj, l: 0, d: 'x', hp: 1, max: 1 });
  ok(!t1.ok && /metal cutter/.test(t1.reason), `metal needs the metal cutter (${t1.reason})`);
  const t2 = w.build.check(p, { id: 0, k: 'wall', m: 'brick', i: ci, j: cj, l: 0, d: 'x', hp: 1, max: 1 });
  ok(t2.ok || !/crowbar/.test(t2.reason), `bricks are fine with a crowbar (${t2.reason || 'ok'})`);
  p.tools.crowbar = 0;
  const t3 = w.build.check(p, { id: 0, k: 'wall', m: 'brick', i: ci, j: cj, l: 0, d: 'x', hp: 1, max: 1 });
  ok(!t3.ok && /worn out/.test(t3.reason), 'a worn-out crowbar builds nothing');
  ok(w.inventoryAction(1, { type: 'benchTool', bench: bench!.id, tool: 'crowbar' }) && p.tools.crowbar === TOOLS.crowbar.dur, 'repaired at the workbench');
}

// a returning player's opened places stay open
{
  const w2 = new World(map, 12);
  w2.addPlayer(1, 0, { ...w2.players.get(1)?.inv, backpack: Array(10).fill(null), equip: {}, quick: [], perma: ['open:garage'] } as any);
  ok(w2.opened.has('garage') && !w2.opened.has('petrol'), 'a place opened before is open again next raid');
}

// defences: spikes slow + hurt, a sentry shoots
{
  const w3 = new World(map, 13); w3.ai.enemies.length = 0;
  const p3 = w3.addPlayer(1, 0); p3.perma = ['recipe:sentry'];
  const ci = 10, cj = 3, X = cellX(ci), Z = cellZ(cj);
  w3.build.applyWire([
    [1, 13, 0, ci, cj, 0, 0, 0, 260, 260, 0, 0, 0, [], [1], 1],
    [2, 15, 0, ci + 2, cj, 0, 0, 0, 420, 420, 0, 0, 0, [], [1], 1],
  ] as any);
  ok([...w3.build.pieces.values()].some((q) => q.k === 'spikes' && q.gnd) && [...w3.build.pieces.values()].some((q) => q.k === 'sentry'), 'spikes + sentry on bare ground');
  const e = w3.ai.spawnAt('scavenger', v3(X + 1, 0, Z + 1));
  const hp0 = e.hp; let slowed = false;
  for (let t = 0; t < 60 * 3; t++) { e.pos = v3(X + 1, 0, Z + 1); w3.step(1 / 60, new Map()); if ((e.spikeT ?? 0) > 0) slowed = true; }
  ok(slowed && e.hp < hp0, `an enemy on the spikes is slowed and hurt (${hp0} → ${e.hp})`);
  ok(DEFENCE.spikes.dmg > 0, 'spike damage set');
  const e2 = w3.ai.spawnAt('bandit', v3(cellX(ci + 2) + 1 + 12, 0, Z + 1));
  const a0 = w3.arrows.length; let shot = false;
  for (let t = 0; t < 60 * 3; t++) { e2.pos = v3(cellX(ci + 2) + 1 + 12, 0, Z + 1); w3.step(1 / 60, new Map()); if (w3.arrows.length > a0) shot = true; }
  ok(shot, 'the sentry shoots at an enemy it can see');
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
