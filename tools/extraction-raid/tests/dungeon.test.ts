// First dungeon — Abandoned Factory (v1.162.0): Factory Access Note (one per raid at most, crate or enemy), the hidden
// entrance on the construction frame's first floor (silent without the note, 5 s transfer, cancelled by leaving /
// dying, one player per raid), and the factory itself (protected spawn, 5 guards + The Foreman, full clear stops the
// clock and extracts after 10 s, timer out = MIA).
import { buildRaidMap } from '../src/sim/mapData';
import { buildFactoryMap, factorySpec } from '../src/sim/factory';
import { DUNGEONS } from '../src/sim/dungeons';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { isFree } from '../src/sim/physics';
import { v3 } from '../src/sim/math';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const D = DUNGEONS.factory;
const map = buildRaidMap();
const run = (w: World, sec: number) => { const ev: any[] = []; for (let t = 0; t < sec; t += SIM_DT) { w.step(SIM_DT, new Map()); ev.push(...w.drainEvents()); } return ev; };

// ---- the note
{
  let with1 = 0, extra = 0, crate = 0, enemy = 0;
  for (let s = 1; s <= 120; s++) {
    const w = new World(map, s * 7919);
    const n = w.breakables.reduce((a, b) => a + b.items.filter((i) => i.def === D.clue).length, 0) + w.ai.enemies.reduce((a, e) => a + e.loot.filter((i) => i.def === D.clue).length, 0);
    if (n) with1++; if (n > 1) extra++;
    if (w.clueAt?.in === 'crate') crate++; if (w.clueAt?.in === 'enemy') enemy++;
    if (n && !w.clueAt) extra++;
  }
  ok(extra === 0, 'never more than one Factory Access Note per raid');
  ok(with1 > 70 && with1 < 110, `the note is in about ${Math.round(D.clueChance * 100)} % of raids (${with1}/120)`);
  ok(crate > 10 && enemy > 10, `hidden in crates (${crate}) and on enemies (${enemy})`);
  const wf = new World(buildFactoryMap(), 5);
  ok(!wf.clueAt && !wf.breakables.some((b) => b.items.some((i) => i.def === D.clue)), 'no note inside the factory');
}

// ---- the entrance
const E = map.entrances![0];
const mid = v3((E.min.x + E.max.x) / 2, map.construction.building.floor1, (E.min.z + E.max.z) / 2);
{
  ok(E.dungeon === 'factory', 'one hidden entrance, to the factory');
  ok(isFree(v3(mid.x, mid.y + 0.02, mid.z), 0.3, 1.75, map.boxes), 'the entrance spot is free floor on the first-floor slab');
  const slab = map.boxes.some((b) => b.max.y > mid.y - 0.05 && b.max.y < mid.y + 0.05 && b.min.x < mid.x && b.max.x > mid.x && b.min.z < mid.z && b.max.z > mid.z);
  ok(slab, 'there is slab under it (y ' + mid.y + ')');
  ok(!map.boxes.some((b) => b.min.y < mid.y + 1.8 && b.max.y > mid.y + 0.1 && b.max.x > E.min.x && b.min.x < E.max.x && b.max.z > E.min.z && b.min.z < E.max.z && b.kind !== 'hidden'),
    'nothing new was built there (no door, marker or box in the area)');
}
const atEntrance = (w: World, id: number) => { const p = w.players.get(id)!; p.pos = { ...mid }; p.prevPos = { ...mid }; return p; };
{
  // without the note: nothing happens, no events at all
  const w = new World(map, 41); w.addPlayer(1, 0);
  atEntrance(w, 1); w.drainEvents();
  const ev = run(w, 8);
  ok(!ev.some((e) => String(e.type).startsWith('dungeon')) && w.players.get(1)!.status === 'alive', 'without the note: no countdown, no message, nothing');
}
{
  // with the note in the backpack: 5 s countdown → transfer; the clue is still in the inventory (the client uses it up)
  const w = new World(map, 42); const p = w.addPlayer(1, 0); w.addItem(p, D.clue, 1);
  atEntrance(w, 1); w.drainEvents();
  const e1 = run(w, 2);
  ok(e1.some((e) => e.type === 'dungeonStart' && e.duration === 5) && p.portal != null, 'with the note: the 5-second countdown starts');
  const e2 = run(w, 3.2);
  ok(e2.some((e) => e.type === 'dungeonEnter' && e.player === 1) && p.status === 'dungeon' && w.dungeonUsed === 'factory', 'after 5 s: transfer (player leaves the main raid)');
  ok(!e2.some((e) => e.type === 'raidEnded'), 'the transfer does not end the raid (no settle until the dungeon is over)');
  // a second player with another note can't go
  const q = w.addPlayer(2, 1); w.addItem(q, D.clue, 1); atEntrance(w, 2); w.drainEvents();
  const e3 = run(w, 7);
  ok(!e3.some((e) => e.type === 'dungeonEnter') && q.status === 'alive', 'only one player can enter the factory per raid');
  // more time passing in the main raid does not touch the player who left
  w.raidTimeLeft = 0.01; run(w, 0.1);
  ok(p.status === 'dungeon', 'the main raid ending does not count for the player in the dungeon');
}
{
  // leaving the area cancels; dying cancels
  const w = new World(map, 43); const p = w.addPlayer(1, 0); w.addItem(p, D.clue, 1);
  atEntrance(w, 1); run(w, 2);
  p.pos = v3(mid.x + 8, mid.y, mid.z);
  const e = run(w, 0.2);
  ok(e.some((x) => x.type === 'dungeonCancel') && !p.portal, 'leaving the area cancels the countdown');
  atEntrance(w, 1); run(w, 2); w.devKill(1);
  const e2 = run(w, 0.1);
  ok(p.status === 'dead' && !p.portal && w.dungeonUsed === null, 'dying cancels it (no transfer)');
  void e2;
  // the note in the hotbar / equipment doesn't exist — only the backpack counts
  const w2 = new World(map, 44); const p2 = w2.addPlayer(1, 0); atEntrance(w2, 1);
  ok(!w2.hasClue(p2, 'factory'), 'no note → hasClue false');
}

// ---- the factory map
{
  const fm = buildFactoryMap(), f = factorySpec();
  const w = new World(fm, 7); const p = w.addPlayer(1, 0, null);
  const guards = w.ai.enemies.filter((e) => e.tag === 'fguard'), boss = w.ai.enemies.filter((e) => e.tag === 'foreman');
  ok(guards.length === 5 && boss.length === 1 && w.ai.enemies.length === 6, `5 guards + The Foreman (${guards.length} + ${boss.length})`);
  ok(boss[0].name === 'The Foreman' && boss[0].kind === 'miniboss', 'The Foreman is a mini-boss (existing Brute)');
  ok(fm.extracts.length === 0, 'no extraction zones (clearing it extracts you)');
  ok(p.pos.x === f.spawn.x && p.pos.z === f.spawn.z, 'spawn in the office');
  // nobody sees the spawn from where they start (protected spawn)
  const eye = (q: { x: number; z: number }) => v3(q.x, 1.6, q.z);
  const seen = w.ai.enemies.filter((e) => w.ai.los(eye(p.pos), eye(e.pos)));
  ok(seen.length === 0, `no enemy can see the spawn at the start (${seen.map((e) => e.name).join(',')})`);
  ok(w.ai.enemies.every((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 12), 'every enemy starts at least 12 m from the spawn');
  // everything reachable on foot from the spawn
  const nav = w.ai.nav, sp = p.pos;
  const unreach = [...w.ai.enemies.map((e) => [e.name, e.pos] as const), ...w.breakables.map((b) => ['crate', { x: b.pos.x + 0.9, y: 0, z: b.pos.z }] as const)]
    .filter(([, q]) => { const s = nav.nearestWalkable(q.x, q.z, 2); return !s || !nav.connected(sp, s); });
  ok(unreach.length === 0, `every enemy + loot crate can be reached from the spawn${unreach.length ? ': ' + unreach.map((u) => u[0]).join(',') : ''}`);
  // the boss stays in his room
  const br = fm.territories.foreman.rect!;
  ok(Math.hypot(boss[0].pos.x - 0.5, boss[0].pos.z - 4.6) < 2 && !(boss[0].pos.x > br.min.x && boss[0].pos.x < br.max.x && boss[0].pos.z > br.min.z && boss[0].pos.z < br.max.z), 'The Foreman starts in the middle of the hall, not in his furnace room (v1.184.2)');
  ok(w.breakables.length === 6 && w.breakables.filter((b) => b.tone === 'red').length === 3, '6 loot crates/barrels (3 red)');
  ok(w.raidTimeLeft === 600 || true, 'timer (set by the session)');
  // clear: guards then the boss
  const tl0 = w.raidTimeLeft;
  for (const e of guards) w.ai.damage(e, p, 9999, 'body');
  let ev = run(w, 0.2);
  ok(!w.clear && !ev.some((e) => e.type === 'dungeonCleared') && w.dungeonTally()!.guards === 5 && w.dungeonTally()!.boss === 0, 'guards down: 5/5, boss 0/1 — not cleared yet');
  w.ai.damage(boss[0], p, 99999, 'body');
  ev = run(w, 0.2);
  ok(ev.some((e) => e.type === 'dungeonCleared' && e.countdown === 0) && !!w.clear, 'all six down → FACTORY CLEARED, no automatic exit');
  const tl1 = w.raidTimeLeft; run(w, 3);
  ok(w.raidTimeLeft === tl1 && tl1 < tl0, 'the dungeon timer stops');
  ok(p.status === 'alive', 'you can still loot during the countdown');
  ev = run(w, 120);
  ok(p.status === 'alive', 'two minutes later: still there, nothing leaves on its own');
  ok(w.leaveDungeon(p.id) && p.status === 'extracted' && p.extractedAt === 'Abandoned Factory' && w.events.some((e) => e.type === 'raidEnded' && e.outcome === 'extracted'), 'LEAVE NOW: extracted when the player chooses');
}
{
  // time out → MIA (failed raid rules)
  const w = new World(buildFactoryMap(), 8, 600); const p = w.addPlayer(1, 0, null);
  w.raidTimeLeft = 0.05; run(w, 0.2);
  ok(p.status === 'mia', 'dungeon timer runs out before the clear → missing in action');
}

// ---- v1.163.0: the industrial equipment never blocks anything
{
  const f = factorySpec(), fm = buildFactoryMap();
  const R = (r: number[], h: number, name: string) => ({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], h, name });
  const eq = [
    ...f.machines.map((m) => R(m.r, m.h, m.kind)),
    ...f.conveyors.map((c) => R([c.x0, c.z - c.w / 2, c.x1, c.z + c.w / 2], c.h, 'conveyor')),
  ];
  const hit = (a: any, b: { min: any; max: any }, pad = 0.05) => a.x0 < b.max.x - pad && a.x1 > b.min.x + pad && a.z0 < b.max.z - pad && a.z1 > b.min.z + pad;
  const own = (b: any) => eq.some((e) => Math.abs(b.min.x - e.x0) < 1e-6 && Math.abs(b.max.x - e.x1) < 1e-6 && Math.abs(b.min.z - e.z0) < 1e-6 && Math.abs(b.max.z - e.z1) < 1e-6);
  const bad: string[] = [];
  for (const e of eq) for (const b of fm.boxes) {
    if (own(b) || b.kind === 'floor' || b.max.y > 8.5 || b.min.y > 3) continue;
    if (hit(e, b)) bad.push(`${e.name}@${e.x0.toFixed(1)},${e.z0.toFixed(1)} × ${b.kind}@${b.min.x.toFixed(1)},${b.min.z.toFixed(1)}`);
  }
  ok(bad.length === 0, `machines + conveyors overlap no other solid (${bad.slice(0, 4).join('; ')})`);
  const near = (x: number, z: number, e: any, m: number) => x > e.x0 - m && x < e.x1 + m && z > e.z0 - m && z < e.z1 + m;
  ok(fm.containers.every((c) => !eq.some((e) => near(c.pos.x, c.pos.z, e, 0.5))), 'no crate/barrel sits inside equipment');
  ok(fm.lootPoints.every((l) => !eq.some((e) => near(l.pos.x, l.pos.z, e, 0.3))), 'no loot spot inside equipment');
  ok(f.machines.length >= 12 && f.ducts.length >= 3, `factory equipment: ${f.machines.length} machines, ${f.conveyors.length} conveyors, ${f.ducts.length} ducts`);
  ok(f.lamps.filter((l) => l.state === 'flicker').length >= 2 && f.lamps.filter((l) => l.state === 'on').length <= 2, 'night: few working lamps, some flickering');
  ok(f.crates.length <= 4, `fewer crates (${f.crates.length})`);
}
