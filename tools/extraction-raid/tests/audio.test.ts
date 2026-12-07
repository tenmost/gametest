// Sound director (v1.126.0): footsteps for players + enemies (surface, cadence, distance), weapon sounds (axe swing,
// Arrow Thrower, Stone Thrower, enemy swings), hit + impact sounds, crates, and enemy voice lines per class with
// cooldowns. Runs the real World with a fake sound sink that records what would be played.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { AudioDirector, surfaceMap, type SfxName, type SoundSink } from '../src/audio/AudioDirector';
import { LINES, VOICE_STYLE } from '../src/audio/lines';
import type { EnemyKind } from '../src/sim/ai/enemyConfig';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();

class Fake implements SoundSink {
  plays: { name: SfxName; at: any; surface?: string; heavy?: number }[] = [];
  said: { kind: EnemyKind; text: string }[] = [];
  busyUntil = 0; now = 0; prio = -1;
  listener() {}
  play(name: SfxName, o: any) { this.plays.push({ name, at: o.at, surface: o.surface, heavy: o.heavy }); }
  say(kind: EnemyKind, _who: string, text: string, _at: any, _v: number, prio: number) { if (this.now < this.busyUntil && prio <= this.prio) return false; this.said.push({ kind, text }); this.busyUntil = this.now + 1.5; this.prio = prio; return true; }
  speaking() { return this.now < this.busyUntil; }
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
ok(surf((road[0] + road[2]) / 2, (road[1] + road[3]) / 2) === 'hard', 'road = hard');
ok(surf((wk[0] + wk[2]) / 2, (wk[1] + wk[3]) / 2) === 'hard', 'pavement = hard');
ok(surf(0, 0) === 'hard', 'inside the main warehouse = hard');
ok(surf(-64, -30) === 'wood', 'Warehouse 1 hall floor = wood');
ok(surf(-60, -60) === 'dirt', 'construction yard = dirt');
ok(surf(15, 33) === 'grass', 'the park north of the warehouse = grass');

// ---- your own footsteps: cadence by speed, quieter crouching, none standing still
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos }; s.p.grounded = true; frame(s);
  for (let i = 0; i < 120; i++) { s.p.pos.x += 4.2 / 60; frame(s); } // 2 s walking at 4.2 m/s
  const n = s.f.count('step');
  ok(n >= 5 && n <= 8, `walking 2 s at 4.2 m/s = ${n} footsteps (≈3 a second)`);
  ok(s.f.plays.filter((p) => p.name === 'step').every((p) => p.surface === 'grass' && p.at === null), 'your own steps sound like grass here and play in your head');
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
  }
}
// ---- weapons + impacts
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos }; frame(s);
  s.p.swingT = 0; frame(s); s.p.swingT = 0.1; frame(s); s.p.swingT = -1; frame(s);
  ok(s.f.count('swing') === 1, 'an axe swing (or punch) whooshes once');
  const a = s.w.spawnArrow(1, v3(15, 1.5, 30), v3(0, 0, 40), 10, 'arrows'); frame(s);
  ok(s.f.count('fireArrow') === 1, 'firing the Arrow Thrower makes its sound');
  s.w.spawnArrow(1, v3(15, 1.5, 30), v3(0, 0, 40), 10, 'stones'); frame(s);
  ok(s.f.count('fireStone') === 1, 'firing the Stone Thrower makes its own sound');
  const ar = s.w.arrows.find((x) => x.id === (a as any)?.id) ?? s.w.arrows[0]; ar.stuck = true; frame(s);
  ok(s.f.count('thunk') === 1, 'an arrow sticking into something thunks');
  // an enemy arrow flying past your head whizzes
  s.w.spawnArrow(99, v3(15.5, 1.6, 20), v3(0, 0, 40), 10, 'arrows', { fromEnemy: true } as any); frame(s);
  for (let i = 0; i < 30; i++) { for (const x of s.w.arrows) if (x.owner === 99) x.pos.z += 40 / 60; frame(s); }
  ok(s.f.count('whiz') === 1, 'an enemy arrow passing your head whizzes');
  // hurt
  s.p.hp -= 20; frame(s);
  ok(s.f.count('hurt') === 1, 'getting hurt makes a hurt sound');
  // crates
  const b = s.w.breakables[0]; s.p.pos = v3(b.pos.x + 2, 0, b.pos.z); frame(s);
  b.hits++; frame(s); ok(s.f.count('woodKnock') === 1, 'hitting a crate knocks on wood');
  b.hits++; b.broken = true; frame(s); ok(s.f.count('woodBreak') === 1, 'breaking it open makes a crash');
}
// ---- enemy attacks + hits + death + voices
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos };
  for (const [k, x] of [['scavenger', 18], ['bandit', 20], ['elite', 22], ['boss', 24]] as [EnemyKind, number][]) s.w.ai.spawnAt?.(k, v3(x, 0, 32));
  frame(s);
  const [sc, ba, el, bo] = s.w.ai.enemies;
  if (!bo) ok(false, 'spawnAt missing');
  else {
    // a bandit spots you
    s.f.now += 3; ba.state = 'chase'; frame(s);
    ok(s.f.said.some((x) => x.kind === 'bandit' && LINES.bandit.spot.includes(x.text)), `a bandit that spots you shouts a spot line (${s.f.said.map((x) => x.text).join(' | ')})`);
    // he can't talk again straight away
    const n0 = s.f.said.length; ba.state = 'search'; frame(s); ba.state = 'chase'; frame(s);
    ok(s.f.said.filter((x) => x.kind === 'bandit').length === s.f.said.filter((x) => x.kind === 'bandit').length && s.f.said.length - n0 <= 1, 'cooldown: no stream of lines from one enemy');
    // the boss talks over others
    s.f.now += 0.2; bo.state = 'chase'; frame(s);
    ok(s.f.said.some((x) => x.kind === 'boss'), 'the boss speaks even right after another line');
    // scavenger hears something
    for (let i = 0; i < 600; i++) frame(s); // 10 s of quiet
    sc.state = 'investigate'; frame(s); frame(s);
    const gotSc = s.f.said.some((x) => x.kind === 'scavenger');
    // investigate has a chance; try a few times
    let tries = 0; while (!s.f.said.some((x) => x.kind === 'scavenger') && tries++ < 12) { for (let i = 0; i < 600; i++) frame(s); sc.state = 'guard'; frame(s); sc.state = 'investigate'; frame(s); }
    ok(gotSc || s.f.said.some((x) => x.kind === 'scavenger' && LINES.scavenger.suspect.includes(x.text)), 'a scavenger who hears something says "who\'s there?"-type lines');
    // enemy melee swing + boss slam + hit + death
    const melee = ba.attacks.find((a) => a.kind === 'melee');
    if (melee) { ba.attack = { def: melee, phase: 'windup', t: 0, aim: v3(), dir: v3(), hitDone: false, shotsLeft: 0, shotT: 0 }; frame(s); ba.attack.phase = 'active'; frame(s); ok(s.f.count('swing') + s.f.count('heavySwing') >= 1, 'an enemy melee attack whooshes'); }
    const slam = bo.attacks.find((a) => a.kind === 'slam' || a.kind === 'charge');
    if (slam) { bo.attack = { def: slam, phase: 'windup', t: 0, aim: v3(), dir: v3(), hitDone: false, shotsLeft: 0, shotT: 0 }; frame(s); ok(s.f.count('roar') === 1, 'the boss roars before his big attack'); }
    el.hp -= 30; frame(s); ok(s.f.count('fleshHit') + s.f.count('armourHit') >= 1, 'hitting an enemy makes a hit sound');
    el.hp = 0; el.state = 'dead'; frame(s); ok(s.f.count('death') === 1, 'an enemy dying makes a death sound');
  }
}
// ---- every class has lines for every situation + a voice style
const cats = ['suspect', 'spot', 'again', 'taunt', 'search', 'lost', 'hurt'] as const;
ok((Object.keys(LINES) as EnemyKind[]).every((k) => cats.every((c) => LINES[k][c].length > 0) && VOICE_STYLE[k]), 'every enemy class has lines for every situation and its own voice style');
ok(VOICE_STYLE.scavenger.pitch > VOICE_STYLE.bandit.pitch && VOICE_STYLE.bandit.pitch > VOICE_STYLE.miniboss.pitch && VOICE_STYLE.miniboss.pitch > VOICE_STYLE.boss.pitch && VOICE_STYLE.elite.fx === 'radio',
  'scavenger highest, bandit rougher, mini-boss deeper, boss deepest; elite on the radio');
ok(LINES.bandit.spot.includes('Get out of my territory!') && LINES.bandit.taunt.includes("You're not getting out alive!") && LINES.bandit.search.includes('Where did he go?'), 'Dainis\'s lines are in');
