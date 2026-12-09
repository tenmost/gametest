// Bolas (v1.181.0, Dainis): thrown from the hotbar, no damage. A tangled PLAYER stays slow (no sprint, no jump)
// until they press E and spend 2 s cutting it off. A tangled ENEMY is slowed for ~3 s and then shakes it off.
// Some enemies carry one and throw it at you.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { BOLAS, ECONOMY, PLAYER, SIM_DT } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { Btn, type InputCmd } from '../src/sim/protocol';
import { v3 } from '../src/sim/math';
import { BOLAS_ATTACK } from '../src/sim/ai/enemyConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
let seq = 1;

function setup(enemies = false) {
  const w = new World(map, 11); w.friendlyFire = true; // player-vs-player bolas (friendly fire is off in co-op since v1.203.0)
  if (!enemies) { w.ai.enemies = []; (w.ai as any).update = () => {}; }
  const a = w.addPlayer(1, 0)!, b = w.addPlayer(2, 1)!;
  // open field east of Warehouse 2: thrower at z 43 looking north (+z), target 10 m ahead
  a.pos = v3(0, 0, 43); b.pos = v3(0, 0, 53);
  w.drainEvents();
  a.yaw = 0; b.yaw = 0; a.pitch = 0;
  const cmds = new Map<number, Partial<InputCmd>>();
  const step = (n: number) => { for (let i = 0; i < n; i++) {
    const m = new Map<number, InputCmd>();
    for (const id of [1, 2]) m.set(id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2, ...(cmds.get(id) ?? {}) } as InputCmd);
    w.step(SIM_DT, m);
  } };
  const secs = (s: number) => step(Math.round(s / SIM_DT));
  return { w, a, b, cmds, step, secs };
}

// ---------- item basics
ok(ITEMS.bolas.quick === true && ITEMS.bolas.use === 'bolas' && ITEMS.bolas.category === 'throwable', 'bolas = hotbar throwable');
ok(ECONOMY.persistentCategories.includes('throwable'), 'bolas are kept after extraction');

// ---------- player vs player
{
  const { w, a, b, cmds, step, secs } = setup();
  w.addItem(a, 'bolas', 2);
  w.inventoryAction(1, { type: 'assignQuick', index: 1, def: 'bolas' });
  const hp = b.hp;
  ok(w.inventoryAction(1, { type: 'useQuick', index: 1 }), 'throw from the hotbar');
  ok(w.count(a, 'bolas') === 1 && w.arrows.some((x) => x.ammo === 'bolas'), 'one bolas used, it is flying');
  ok(!w.inventoryAction(1, { type: 'useQuick', index: 1 }), 'a second throw right away is refused (throw cooldown)');
  secs(1.2);
  const ev = w.drainEvents();
  ok(b.tangled && ev.some((e) => e.type === 'tangled' && e.player === 2 && e.by === 1), 'the other player 10 m away is tangled');
  ok(b.hp === hp, 'a bolas does no damage');
  // tangled: slow, no sprint, no jump
  const z0 = b.pos.z;
  cmds.set(2, { moveZ: 1, buttons: Btn.Sprint });
  secs(1);
  const moved = b.pos.z - z0;
  ok(moved > 0.5 && moved < PLAYER.walk * BOLAS.slowMul * 1.05, `tangled: only ${moved.toFixed(2)} m in 1 s while sprinting (free walk = ${PLAYER.walk} m)`);
  cmds.set(2, { moveZ: 0, buttons: Btn.Jump }); step(1); cmds.set(2, {}); step(2);
  ok(b.pos.y < 0.05 && b.vel.y <= 0, 'tangled: can\'t jump');
  secs(3);
  ok(b.tangled, 'it stays on until you cut it off');
  // press E → cut, standing still, 2 s
  cmds.set(2, { buttons: Btn.Interact }); step(1);
  ok(b.cutT >= 0, 'E starts cutting it off');
  const z1 = b.pos.z; cmds.set(2, { moveZ: 1 }); secs(1.5);
  ok(b.tangled && Math.abs(b.pos.z - z1) < 0.05, 'while cutting you stand still');
  secs(0.6);
  ok(!b.tangled && w.drainEvents().some((e) => e.type === 'untangled' && e.player === 2), 'after 2 s you are free');
  const z2 = b.pos.z; secs(1);
  ok(b.pos.z - z2 > 3.5, `free again: normal speed (${(b.pos.z - z2).toFixed(2)} m/s)`);
}

// ---------- a miss falls on the ground and can be picked up again
{
  const { w, a, b, secs } = setup();
  b.pos = v3(30, 0, 30); // nobody in front
  w.addItem(a, 'bolas', 1); w.inventoryAction(1, { type: 'assignQuick', index: 0, def: 'bolas' });
  const before = new Set(w.loot.map((x) => x.id));
  w.inventoryAction(1, { type: 'useQuick', index: 0 }); secs(3);
  const l = w.loot.find((x) => x.def === 'bolas' && !before.has(x.id));
  ok(!!l && !w.arrows.some((x) => x.ammo === 'bolas'), `a miss lands on the floor as loot (${l ? `${(l.pos.z - 43).toFixed(1)} m away, y ${l.pos.y.toFixed(2)}` : 'none'})`);
  ok(!!l && l.pos.z - 43 > 10 && l.pos.z - 43 < 28 && l.pos.y < 0.3, 'it flies about 10–26 m and lies on the ground');
  a.pos = v3(l!.pos.x, 0, l!.pos.z - 0.6); a.inv.quick = [null, null, null, null];
  (w as any).interact(a);
  ok(w.count(a, 'bolas') === 1 && a.inv.quick.includes('bolas'), 'picked up again and put on the hotbar by itself');
}

// ---------- player vs enemy
{
  const { w, a, b, secs } = setup(true);
  w.ai.enemies = [];
  b.pos = v3(40, 0, -40);
  const e = w.ai.spawnAt('bandit', v3(0, 0, 52));
  e.state = 'guard'; e.yaw = 0; e.homeYaw = 0; // back turned
  w.addItem(a, 'bolas', 1); w.inventoryAction(1, { type: 'assignQuick', index: 0, def: 'bolas' });
  const hp = e.hp;
  const before = new Set(w.loot.map((x) => x.id));
  w.inventoryAction(1, { type: 'useQuick', index: 0 }); secs(0.8);
  ok((e.tangleT ?? 0) > 2 && e.hp === hp, `the enemy is tangled for ${(e.tangleT ?? 0).toFixed(1)} s, no damage`);
  ok(e.target === 1, 'it knows who threw it');
  const x0 = e.pos; const start = { x: x0.x, z: x0.z };
  secs(1);
  const d = Math.hypot(e.pos.x - start.x, e.pos.z - start.z);
  ok(d < e.type.run * BOLAS.npcSlow * 1.1 + 0.05, `tangled enemy only moves ${d.toFixed(2)} m in 1 s (runs ${e.type.run} m/s free)`);
  let freeAt = { x: e.pos.x, z: e.pos.z };
  for (let k = 0; k < 40 && (e.tangleT ?? 0) > 0; k++) { freeAt = { x: e.pos.x, z: e.pos.z }; secs(0.1); } // where it shook it off (an axe bandit then runs at you)
  ok((e.tangleT ?? 0) === 0 && w.loot.some((l) => l.def === 'bolas' && !before.has(l.id) && Math.hypot(l.pos.x - freeAt.x, l.pos.z - freeAt.z) < 1.2), 'after ~3 s it shakes it off; the bolas lies at its feet');
}

// ---------- enemies that carry one throw it at you
{
  let tangledBy = 0, tries = 0;
  for (const seed of [3, 4, 5, 6, 7, 8]) {
    const w = new World(map, seed);
    const keep = w.ai.enemies.find((x) => x.kind === 'bandit')!;
    w.ai.enemies = [keep];
    const p = w.addPlayer(1, 0)!;
    keep.pos = v3(0, 0, 53); keep.prevPos = v3(0, 0, 53); keep.home = v3(0, 0, 53); keep.route = [v3(0, 0, 53)]; keep.territory = null;
    keep.bolas = 1; if (!keep.attacks.includes(BOLAS_ATTACK)) keep.attacks.push(BOLAS_ATTACK);
    keep.attacks = keep.attacks.filter((x) => x.id === 'bolas' || x.id === 'kick'); // only the throw is in range
    keep.state = 'guard'; keep.yaw = Math.PI; keep.homeYaw = Math.PI; // facing the player
    p.pos = v3(0, 0, 44); w.drainEvents(); tries++;
    for (let i = 0; i < 8 / SIM_DT && !p.tangled; i++) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
    if (p.tangled) { tangledBy++; ok(p.hp === 100 && keep.bolas === 0, `seed ${seed}: the bandit threw its bolas — you are tangled, no damage`); break; }
  }
  ok(tangledBy === 1, `a bandit carrying a bolas throws it at you (${tries} tries)`);
}

// ---------- some enemies carry one per raid; loot has a few
{
  const w = new World(map, 21);
  const carry = w.ai.enemies.filter((e) => (e.bolas ?? 0) > 0);
  const inLoot = w.loot.filter((l) => l.def === 'bolas').length + w.breakables.reduce((n, b) => n + b.items.filter((i) => i.def === 'bolas').length, 0);
  ok(carry.length >= 2 && carry.every((e) => ['scavenger', 'bandit', 'elite'].includes(e.kind) && e.attacks.some((a) => a.id === 'bolas')), `${carry.length} enemies carry a bolas (no bosses)`);
  ok(inLoot >= 3, `${inLoot} bolas lying in loot spots / crates`);
  // same raid seed → the same enemies carry one (online mirrors agree)
  const w2 = new World(map, 21);
  ok(w2.ai.enemies.filter((e) => (e.bolas ?? 0) > 0).map((e) => e.id).join() === carry.map((e) => e.id).join(), 'same seed, same carriers (online mirror matches)');
}
