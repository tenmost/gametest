// v1.243.0: raid levels by base size + nobody is raided while nobody plays (paused / hidden tab / gone / all in a dungeon).
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { cellX, cellZ, hpOf, toWire, type Piece } from '../src/sim/building';
import { PURGE } from '../src/sim/purge';
import { LocalSession } from '../src/net/Session';
import { HostSession } from '../src/net/Online';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };
let id = 1; const P = (k: Piece['k'], i: number, j: number, o: Partial<Piece> = {}): Piece => ({ id: id++, k, m: 'wood', i, j, l: 0, hp: hpOf(k, 'wood'), max: hpOf(k, 'wood'), ...o });
const cmd = () => ({ moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }) as any, none = () => {};
const base = (w: World) => { w.build.applyWire([P('found', 14, 6), P('matbox', 14, 6, { q: 0, s: 0, r: 0, items: [{ def: 'planks', qty: 60 }, null, null, null, null, null, null, null] as any })].map(toWire)); const p = w.players.get(1)!; p.pos = { x: cellX(14) + 2, y: 0.4, z: cellZ(6) + 2 }; };
const state = (w: World) => JSON.stringify([w.elapsed, w.purge.meter, w.build.wire(), w.ai.enemies.filter((e) => e.raider).map((e) => [e.pos, e.hp])]);

// levels
{
  let last = 0;
  PURGE.levels.forEach((L, i) => {
    const w = new World(buildRaidMap(), 5); w.addPlayer(1);
    const ps: Piece[] = [];
    for (let k = 0; ps.length < Math.max(1, L.size); k++) ps.push(P('found', 2 + (k % 20), 1 + Math.floor(k / 20)));
    w.build.applyWire(ps.map(toWire));
    const real = w.purge.size(); // (cells outside the build area may not count)
    w.purge.meter = 99.999; w.drainEvents(); w.step(1 / 60, new Map());
    const r = w.ai.enemies.filter((e) => e.raider), ev: any = w.drainEvents().find((e) => e.type === 'purge');
    const power = r.reduce((a, e) => a + e.maxHp, 0);
    ok(w.purge.level() === i + 1 && ev?.level === i + 1 && r.length === L.n && w.purge.alive() === L.n && r.filter((e) => e.kind === 'elite').length === L.elites, `size ${real}: level ${w.purge.level()}, ${r.length} raiders (${L.elites} elite), total health ${power}`);
    ok(power > last, '  harder than the level before'); last = power;
    ok(100 / w.purge.rate() >= 299, `  next raid not before ${(100 / w.purge.rate() / 60).toFixed(1)} min`);
  });
}
// solo: paused during an attack, then for a long time
{
  const s = new LocalSession(buildRaidMap(), null); base(s.world); s.world.purge.meter = 99.999;
  for (let t = 0; t < 120; t++) s.update(1 / 60, cmd, none);
  ok(s.world.purge.alive() === 3, 'solo: a raid is on');
  const a = state(s.world); s.away = true;
  for (let t = 0; t < 60 * 120; t++) s.update(1 / 60, cmd, none);
  ok(state(s.world) === a, 'solo, paused 2 minutes in the middle of a raid: nothing moved, nothing broken');
  s.away = false; for (let t = 0; t < 60; t++) s.update(1 / 60, cmd, none);
  ok(state(s.world) !== a, 'back: the raid goes on');
}
// co-op host
{
  let clock = 1000; (performance as any).now = () => clock;
  const sent: any[] = [];
  const room: any = { key: 'h', name: 'H', level: 1, acc: true, onRaid: null, onLeave: null, send: (m: any) => sent.push(m), sendTo: (_k: string, m: any) => sent.push(m), connectPeer() {} };
  const map = buildRaidMap(), sl = map.spawns.map((x) => x.slot);
  const h = new HostSession(room, map, null, { t: 'go', raid: 'x', seed: 5, dur: 900, host: 'h', seats: { h: { id: 1, slot: sl[0] }, g: { id: 2, slot: sl[1] } }, pl: {} } as any);
  base(h.world);
  const run = (secs: number, each?: () => void) => { for (let t = 0; t < secs * 20; t++) { clock += 50; each?.(); h.update(0.05, cmd, none); } };
  h.away = true; let a = state(h.world); run(60);
  ok(state(h.world) === a, 'co-op world, host alone in a hidden tab: stands still');
  room.onRaid({ t: 'join', id: 2, k: 'g', n: 'G', kit: null });
  ok(h.world.players.has(2), 'a friend can still drop in');
  let n = 0; const play = (aw = 0) => () => room.onRaid({ t: 'in', id: 2, k: 'g', n: ++n, c: cmd(), ...(aw ? { aw } : {}) });
  run(5, play()); ok(state(h.world) !== a, 'friend is playing: the world runs again');
  run(1, play(1)); a = state(h.world); sent.length = 0; run(30, play(1));
  ok(state(h.world) === a && sent.some((m) => m.t === 's'), 'both paused: stands still, the link stays alive');
  run(2, play()); room.onLeave('g'); a = state(h.world); run(60);
  ok(state(h.world) === a && h.guestsInRaid() === 0, 'friend lost the connection: no raid on the empty base, and he is let go after the grace time');
  h.away = false; run(1); ok(state(h.world) !== a, 'host is back: runs');
  h.world.players.get(1)!.status = 'dungeon'; const m = h.world.purge.meter; run(20);
  ok(h.world.purge.meter === m, 'everyone in a dungeon: the raid timer waits');
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
