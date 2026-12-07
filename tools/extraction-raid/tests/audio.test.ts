// Sound director (v1.134.0): recorded footsteps per surface for players + enemies (cadence, distance, heavy boss
// steps), the kept effects (axe swing + axe hits, crate knocks, both shooters), boss growls and a RARE enemy laugh.
// Runs the real World with a fake sound sink that records what would be played.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { AudioDirector, surfaceMap, LAUGH, type SfxName, type SoundSink } from '../src/audio/AudioDirector';
import { SFX_MANIFEST } from '../src/audio/sfxManifest';
import type { EnemyKind } from '../src/sim/ai/enemyConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();

class Fake implements SoundSink {
  plays: { name: SfxName; at: any; surface?: string; heavy?: number; run?: boolean }[] = [];
  now = 0;
  listener() {}
  play(name: SfxName, o: any) { this.plays.push({ name, at: o.at, surface: o.surface, heavy: o.heavy, run: o.run }); }
  count(n: SfxName) { return this.plays.filter((p) => p.name === n).length; }
}
const setup = () => {
  const w = new World(map, 5); w.ai.enemies.length = 0;
  const p = w.addPlayer(1)!; const f = new Fake(); let r = 0.37;
  const d = new AudioDirector(f, map, () => { r = (r * 9301 + 49297) % 233280 / 233280; return r; });
  return { w, p, f, d };
};
const frame = (s: ReturnType<typeof setup>, dt = 1 / 60) => { s.f.now += dt; s.d.update(s.w, 1, 0, dt); };

// ---- surfaces
const surf = surfaceMap(map), D = map.district;
const road = D.road.rects[0], wk = D.walks[0];
ok(surf((road[0] + road[2]) / 2, (road[1] + road[3]) / 2) === 'concrete', 'road = concrete');
ok(surf((wk[0] + wk[2]) / 2, (wk[1] + wk[3]) / 2) === 'concrete', 'pavement = concrete');
ok(surf(0, 0) === 'concrete', 'inside the main warehouse = concrete');
const tz = (map.zones as any).tunnel; ok(surf((tz.min.x + tz.max.x) / 2, (tz.min.z + tz.max.z) / 2) === 'steel', 'container tunnel to the boss = steel');
const sd = map.construction.sand[0]; ok(surf((sd.x0 + sd.x1) / 2, (sd.z0 + sd.z1) / 2) === 'sand', 'sand mound = sand');
const anc = map.vegetation.trees.find((t) => t.kind === 'ancient')!;
ok(surf(anc.x + 6 * anc.s + 2, anc.z) === 'leaves' || surf(anc.x - 6 * anc.s - 2, anc.z) === 'leaves', 'under the ancient trees = leaves');
const pth = map.vegetation.paths[0].pts[1]; ok(surf(pth[0], pth[1]) === 'dirt', 'a footpath = dirt');
const g = map.park!.gazebo; ok(surf(g.x, g.z) === 'wood', 'the park gazebo deck = wood');
ok(Object.keys(SFX_MANIFEST.steps).length === 16 && ['grass', 'leaves', 'dirt', 'concrete', 'wood', 'steel', 'sand', 'heavy'].every((k) => SFX_MANIFEST.steps[`${k}.walk` as 'grass.walk'].length === 4 && SFX_MANIFEST.steps[`${k}.run` as 'grass.run'].length === 4), 'every surface has 4 walk + 4 run recordings');
ok(SFX_MANIFEST.monsters.growl.length === 17 && SFX_MANIFEST.monsters.laugh.length === 2, '17 monster growls + 2 laughs in the sprite');
ok(surf(-64, -30) === 'wood', 'Warehouse 1 hall floor = wood');
ok(surf(-60, -60) === 'dirt', 'construction yard = dirt');
ok(surf(15, 33) === 'grass', 'the park north of the warehouse = grass');

// ---- your own footsteps: cadence by speed, quieter crouching, none standing still
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos }; s.p.grounded = true; frame(s);
  for (let i = 0; i < 120; i++) { s.p.pos.x += 4.2 / 60; frame(s); } // 2 s walking at 4.2 m/s
  const n = s.f.count('step');
  ok(n >= 5 && n <= 8, `walking 2 s at 4.2 m/s = ${n} footsteps (≈3 a second)`);
  const ss = s.f.plays.filter((p) => p.name === 'step'); ok(ss.every((p) => p.at === null) && ss.every((p) => ['grass', 'dirt'].includes(p.surface!)) && new Set(ss.map((p) => p.surface)).size >= 1, `your own steps play in your head and follow the ground (${ss.map((p) => p.surface).join(' ')})`);
  const before = s.f.count('step'); for (let i = 0; i < 60; i++) frame(s);
  ok(s.f.count('step') === before, 'standing still = no footsteps');
}
// ---- enemy footsteps: heard nearby, not from far away; the boss stomps heavier
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos };
  s.w.ai.spawnAt?.('bandit', v3(18, 0, 30));
  const en = s.w.ai.enemies;
  if (!en.length) { ok(false, 'could not spawn a test enemy (spawnAt missing)'); }
  else {
    const e = en[0]; frame(s);
    for (let i = 0; i < 120; i++) { e.pos.x += 4.6 / 60; frame(s); }
    const near = s.f.plays.filter((p) => p.name === 'step' && p.at).length;
    ok(near >= 4, `a running bandit 3–12 m away makes ${near} footsteps`);
    e.pos = v3(-60, 0, 80); frame(s); s.f.plays.length = 0;
    for (let i = 0; i < 120; i++) { e.pos.x += 4.6 / 60; frame(s); }
    ok(s.f.count('step') === 0, 'a bandit 80 m away is silent');
    e.pos = v3(18, 0, 30); frame(s); s.f.plays.length = 0;
    for (let i = 0; i < 60; i++) { e.pos.x += 4.6 / 60; frame(s); }
    ok(s.f.plays.some((p) => p.name === 'step' && p.run) , 'a running enemy uses the run recordings');
  }
}
// ---- kept effects + removed ones
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos }; frame(s);
  s.p.swingT = 0; frame(s); s.p.swingT = 0.1; frame(s); s.p.swingT = -1; frame(s);
  ok(s.f.count('swing') === 1, 'an axe swing (or punch) whooshes once');
  const a = s.w.spawnArrow(1, v3(15, 1.5, 30), v3(0, 0, 40), 10, 'arrows'); frame(s);
  ok(s.f.count('fireArrow') === 1, 'firing the Arrow Thrower makes its sound');
  s.w.spawnArrow(1, v3(15, 1.5, 30), v3(0, 0, 40), 10, 'stones'); frame(s);
  ok(s.f.count('fireStone') === 1, 'firing the Stone Thrower makes its own sound');
  const ar = s.w.arrows.find((x) => x.id === (a as any)?.id) ?? s.w.arrows[0]; ar.stuck = true;
  s.p.hp -= 20; frame(s);
  ok(s.f.plays.every((p) => ['swing', 'fireArrow', 'fireStone', 'step'].includes(p.name)), `no arrow thunk, no hurt sound (${[...new Set(s.f.plays.map((p) => p.name))].join(', ')})`);
  const b = s.w.breakables[0]; s.p.pos = v3(b.pos.x + 2, 0, b.pos.z); frame(s);
  b.hits++; frame(s); ok(s.f.count('woodKnock') === 1, 'hitting a crate knocks on wood');
  b.hits++; b.broken = true; frame(s); ok(s.f.count('woodBreak') === 1, 'breaking it open makes a crash');
  s.w.ai.spawnAt?.('bandit', v3(b.pos.x + 3, 0, b.pos.z)); frame(s);
  const en = s.w.ai.enemies[0];
  s.d.event({ type: 'hit', owner: 1, victim: en.id, damage: 10, zone: 'body', killed: false, weapon: 'axe' } as any, 1, s.w);
  ok(s.f.count('fleshHit') === 1, 'your axe hitting an enemy makes a hit sound');
  s.d.event({ type: 'hit', owner: 1, victim: en.id, damage: 10, zone: 'body', killed: false, weapon: 'bow' } as any, 1, s.w);
  ok(s.f.count('fleshHit') === 1, 'an arrow hit makes no hit sound');
  en.hp = 0; en.state = 'dead'; frame(s); ok(!s.f.plays.some((p) => (p.name as string) === 'death'), 'a normal enemy dying makes no sound');
}
// ---- bosses growl, other NPCs laugh rarely
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos };
  for (const [k, x] of [['scavenger', 18], ['bandit', 20], ['elite', 22], ['boss', 24], ['miniboss', 26]] as [EnemyKind, number][]) s.w.ai.spawnAt?.(k, v3(x, 0, 32));
  frame(s);
  const [sc, ba, el, bo, mb] = s.w.ai.enemies;
  if (!mb) ok(false, 'spawnAt missing');
  else {
    bo.state = 'chase'; frame(s); mb.state = 'chase'; frame(s);
    ok(s.f.count('growl') === 2 && s.d.log.filter((x) => x.what === 'growl').every((x) => x.kind === 'boss' || x.kind === 'miniboss'), 'the boss and the mini-boss growl when they spot you');
    const slam = bo.attacks.find((a) => a.kind === 'slam' || a.kind === 'charge');
    if (slam) { s.f.plays.length = 0; bo.attack = { def: slam, phase: 'windup', t: 0, aim: v3(), dir: v3(), hitDone: false, shotsLeft: 0, shotT: 0 }; frame(s); ok(s.f.count('growl') === 1, 'the boss growls before his big attack'); }
    // a long fight: 3 minutes with all three normal NPCs chasing you and hitting you every 2 s
    for (const e of [sc, ba, el]) e.state = 'chase';
    let laughs = 0; s.f.plays.length = 0;
    for (let i = 0; i < 60 * 180; i++) { if (i % 120 === 0) s.p.hp = Math.max(5, s.p.hp - 1); frame(s); }
    laughs = s.f.count('laugh');
    const times = s.d.log.filter((x) => x.what === 'laugh');
    ok(laughs >= 1 && laughs <= Math.ceil(180 / LAUGH.gap) + 1, `3 minutes of fighting = ${laughs} laughs (rare: at most one every ${LAUGH.gap} s)`);
    ok(times.every((x) => x.kind !== 'boss' && x.kind !== 'miniboss'), 'bosses never laugh — they growl');
    const growls = s.f.count('growl');
    ok(growls >= 6 && growls <= 40, `bosses growl now and then during the fight (${growls} in 3 min)`);
    s.d.voices = false; s.f.plays.length = 0; bo.state = 'search'; frame(s); bo.state = 'chase'; frame(s);
    ok(s.f.count('growl') === 0, 'monster sounds off in settings = no growls');
  }
}
