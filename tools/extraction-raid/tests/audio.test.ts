import { ENEMY_SPAWN } from '../src/sim/ai/enemyConfig';
ENEMY_SPAWN.roadPatrols = []; // keep road patrols out of the footstep scenarios
// Sound director (v1.134.0): recorded footsteps per surface for players + enemies (cadence, distance, heavy boss
// steps), the kept effects (axe swing + axe hits, crate knocks, both shooters), boss growls and a RARE enemy laugh.
// Runs the real World with a fake sound sink that records what would be played.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { AudioDirector, surfaceMap, LAUGH, SURFACES, type SfxName, type SoundSink } from '../src/audio/AudioDirector';
import { SFX_MANIFEST } from '../src/audio/sfxManifest';
import { hqSteps } from '../src/sim/military';
import { Btn } from '../src/sim/protocol';
import { stepInterval } from '../src/sim/gait';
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
ok(surf(0, -20) === 'tile', 'main warehouse shop floor = tile');
const zr = (map.zones as any).restricted; ok(surf((zr.min.x + zr.max.x) / 2, zr.max.z - 2) === 'stone', 'storage / boss chamber = stone');
const tz = (map.zones as any).tunnel; ok(surf((tz.min.x + tz.max.x) / 2, (tz.min.z + tz.max.z) / 2) === 'steel', 'container tunnel to the boss = steel');
const sd = map.construction.sand[0]; ok(surf((sd.x0 + sd.x1) / 2, (sd.z0 + sd.z1) / 2) === 'sand', 'sand mound = sand');
const anc = map.vegetation.trees.find((t) => t.kind === 'ancient')!;
ok(surf(anc.x + 6 * anc.s + 2, anc.z) === 'leaves' || surf(anc.x - 6 * anc.s - 2, anc.z) === 'leaves', 'under the ancient trees = leaves');
const pth = map.vegetation.paths[0].pts[1]; ok(surf(pth[0], pth[1]) === 'dirt', 'a footpath = dirt');
const g = map.park!.gazebo; ok(surf(g.x, g.z) === 'wood', 'the park gazebo deck = wood');
ok([...SURFACES, 'heavy'].every((k) => (SFX_MANIFEST.steps as any)[`${k}.walk`]?.length === 6 && (SFX_MANIFEST.steps as any)[`${k}.run`]?.length === 6), 'all 16 surfaces (+ boss stomps) have 6 walk + 6 run recordings');
ok(SURFACES.every((k) => (SFX_MANIFEST.scuffs as any)[`${k}.scuff`]?.length === 6) && !('heavy.scuff' in SFX_MANIFEST.scuffs), 'every surface has 6 scuffs');
ok(!Object.keys(SFX_MANIFEST.steps).some((k) => /monster|dino|golem|zombie|creature|mecha|beast|insect/.test(k)), 'no creature footsteps for people');
{ const st = map.boxes.find((b) => b.kind === 'stairs')!; ok(surf((st.min.x + st.max.x) / 2, (st.min.z + st.max.z) / 2, st.max.y) === 'metalgrate', 'warehouse broken stairs = metal grating'); }
{ const st = hqSteps(map.military!)[5]; ok(surf((st.x0 + st.x1) / 2, (st.z0 + st.z1) / 2, st.top) === 'woodstairs', 'military HQ stairs = wooden stairs');
  const h = map.military!.hq; ok(surf((h.x0 + h.x1) / 2, h.z1 - 1, h.slab) === 'carpet', 'HQ offices upstairs = carpet'); }
{ const c = map.crash!.shop; ok(surf((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2) === 'tile', 'petrol station shop = tile'); }
{ const pa = map.vegetation.patches[0]; if (pa) ok(surf(pa.x, pa.z) === 'mud', 'forest dirt patch = mud'); }
{ const f = map.vegetation.trees.find((t) => t.nat && t.kind === 'fallen'); if (f) ok(surf(f.x + 0.9, f.z + 0.9) === 'woodtwigs' || surf(f.x - 0.9, f.z - 0.9) === 'woodtwigs', 'next to a fallen trunk = twigs'); }
{ const r = map.vegetation.rocks.find((r) => r.size === 'huge'); if (r) ok(surf(r.x, r.z, 1.5) === 'rock', 'standing on a big rock = rock'); }
ok(SFX_MANIFEST.monsters.growl.length === 17 && SFX_MANIFEST.monsters.laugh.length === 2, '17 monster growls + 2 laughs in the sprite');
ok(surf(-64, -30) === 'wood', 'Warehouse 1 hall floor = wood');
ok(surf(-60, -60) === 'sand', 'construction yard = sand');
ok(surf(15, 33) === 'grass', 'the park north of the warehouse = grass');

// ---- your own footsteps: cadence by speed, quieter crouching, none standing still
{
  const s = setup(); s.p.pos = v3(15, 0, 30); s.p.prevPos = { ...s.p.pos }; s.p.grounded = true; frame(s);
  for (let i = 0; i < 120; i++) { s.p.pos.x += 4.2 / 60; frame(s); } // 2 s walking at 4.2 m/s
  const n = s.f.count('step');
  ok(n >= 5 && n <= 6, `walking 2 s at 4.2 m/s = ${n} footsteps (one every ${stepInterval(4.2).toFixed(2)} s)`);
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
    for (let i = 0; i < 60; i++) { e.pos.x += (e.type.walk + 2) / 60; frame(s); }
    ok(s.f.plays.some((p) => p.name === 'step' && p.run), 'a running enemy uses the run recordings');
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

// ---- the real simulation: cadence matches the gait, walk vs run, start/stop, airborne, surface changes, fps
{
  const run = (buttons: number, secs: number, fps: number, at = v3(0, 0, -45)) => {
    const w = new World(map, 5); w.ai.enemies.length = 0; const p = w.addPlayer(1)!; p.pos = at; p.prevPos = { ...p.pos };
    const out: { t: number; run?: boolean; surface?: string; name: string }[] = []; let t = 0;
    const d = new AudioDirector({ listener() {}, play(name: any, o: any) { if (name === 'step' || name === 'scuff') out.push({ t, name, run: o.run, surface: o.surface }); } } as any, map);
    let acc = 0;
    for (let f = 0; f < secs * fps; f++) {
      acc += 1 / fps;
      while (acc >= SIM_DT) { w.step(SIM_DT, new Map([[1, { seq: f, moveX: 0, moveZ: buttons < 0 ? 0 : 1, yaw: 0, pitch: 0, buttons: Math.max(0, buttons), weapon: 2 }]])); acc -= SIM_DT; }
      t += 1 / fps; d.update(w, 1, 0, 1 / fps);
    }
    return { out, p, w, d };
  };
  const walk = run(0, 4, 60).out.filter((x) => x.name === 'step'), gaps = walk.slice(2).map((x, i) => x.t - walk[i + 1].t);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  ok(Math.abs(avg - stepInterval(4.2)) < 0.03 && walk.every((x) => !x.run), `walking: a step every ${avg.toFixed(3)} s (gait ${stepInterval(4.2).toFixed(2)} s), walk recordings`);
  const spr = run(Btn.Sprint, 4, 60).out.filter((x) => x.name === 'step'), g2 = spr.slice(3).map((x, i) => x.t - spr[i + 2].t), a2 = g2.reduce((a, b) => a + b, 0) / g2.length;
  ok(Math.abs(a2 - stepInterval(6.8)) < 0.03 && spr.slice(3).every((x) => x.run), `sprinting: a step every ${a2.toFixed(3)} s (gait ${stepInterval(6.8).toFixed(2)} s), run recordings`);
  const crouch = run(Btn.Crouch, 4, 60).out.filter((x) => x.name === 'step'); const g3 = crouch.slice(2).map((x, i) => x.t - crouch[i + 1].t), a3 = g3.reduce((a, b) => a + b, 0) / g3.length;
  ok(Math.abs(a3 - stepInterval(2)) < 0.05, `crouch-walking: a step every ${a3.toFixed(3)} s`);
  const f30 = run(0, 4, 30).out.length, f144 = run(0, 4, 144).out.length;
  ok(Math.abs(f30 - f144) <= 1 && Math.abs(f30 - walk.length) <= 1, `same number of steps at 30 / 60 / 144 fps (${f30} / ${walk.length} / ${f144})`);
  ok(walk[0].t < 0.12, `the first step sounds at once when you start walking (${walk[0].t.toFixed(2)} s)`);
  ok(run(-1, 3, 60).out.length === 0, 'standing still: no footsteps');
  // stop suddenly from a sprint → one scuff, then silence
  { const r = run(Btn.Sprint, 2, 60); const n = r.out.length; const p = r.p; let t2 = 0; const o2: string[] = [];
    const d2 = r.d as any; d2.sink = { listener() {}, play(name: string) { o2.push(name); } };
    for (let f = 0; f < 90; f++) { r.w.step(SIM_DT, new Map([[1, { seq: 999 + f, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); t2 += SIM_DT; r.d.update(r.w, 1, 0, SIM_DT); }
    ok(n > 0 && o2.filter((x) => x === 'scuff').length === 1 && o2.filter((x) => x === 'step').length <= 1, `a sudden stop from a sprint scuffs once (${o2.join(',')}); then nothing (pos ${p.pos.z.toFixed(1)})`); }
  // airborne: no steps while in the air, one on landing
  { const r = run(0, 1, 60); const o3: string[] = []; (r.d as any).sink = { listener() {}, play(name: string) { o3.push(name); } };
    let air = 0; for (let f = 0; f < 70; f++) { r.w.step(SIM_DT, new Map([[1, { seq: 2000 + f, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: f === 0 ? Btn.Jump : 0, weapon: 2 }]])); if (!r.p.grounded) { air++; if (o3.length) o3.push('AIR'); } r.d.update(r.w, 1, 0, SIM_DT); if (!r.p.grounded && o3.length && o3[o3.length - 1] === 'step') o3.push('X'); }
    ok(air > 10 && !o3.includes('X'), `no footsteps while airborne (${air} frames in the air, sounds: ${o3.filter((x) => x !== 'AIR').join(',')})`); }
  // surface change: walking from the grass onto the road switches at once
  { const r = run(0, 0.1, 60, v3(0, 0, -36)); const o4: string[] = []; (r.d as any).sink = { listener() {}, play(name: string, o: any) { if (name === 'step') o4.push(o.surface); } };
    for (let f = 0; f < 240; f++) { r.w.step(SIM_DT, new Map([[1, { seq: 3000 + f, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]])); r.d.update(r.w, 1, 0, SIM_DT); }
    const sm = surfaceMap(map); const kinds = [...new Set(o4)];
    ok(kinds.length >= 2 && o4.includes('tile'), `walking north into the shop changes the step sound as the ground changes (${o4.join(' ')})`); }
}

// ---------------------------------------------------------------- wind (v1.137.0)
{
  const map = buildRaidMap(7); let sd = 7; const d = new AudioDirector({ listener() {}, play() {} }, map, () => ((sd = (sd * 16807) % 2147483647) / 2147483647));
  const open = d.windAt(-20, -62), forest = d.windAt(0, 80), shop = d.windAt(0, -20);
  ok(forest.level > open.level + 0.1, `wind is louder in the forest (${forest.level.toFixed(2)}) than on the road (${open.level.toFixed(2)})`);
  ok(shop.muffle && shop.level < open.level, `indoors the wind is quiet and muffled (${shop.level.toFixed(2)})`);
  let mx = 0; for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) mx = Math.max(mx, d.windAt(x, z).level);
  ok(mx > forest.level && mx <= 1, `a few gusty spots are louder still (max ${mx.toFixed(2)})`);
  // v1.168.0: the main map plays the recorded outdoor ambience instead of the wind loop; inside a hall it is quieter + muffled
  const names: (string | null)[] = [], at: [number, boolean][] = []; const w = new World(map); w.addPlayer(1);
  const d2 = new AudioDirector({ listener() {}, play() {}, wind() { at.push([-1, false]); }, ambience(n: string | null) { names.push(n); }, ambienceAt(l: number, m: boolean) { at.push([l, m]); } }, map);
  d2.update(w, 1, 0, 1 / 60); const pl = w.players.get(1)!; pl.pos.x = 52; pl.pos.z = 34; d2.update(w, 1, 0, 1 / 60);
  ok(names[0] === 'outdoor' && at.length === 2 && at[0][0] === 1 && !at[0][1], `outside: outdoor ambience at full level, no wind loop (${JSON.stringify(at[0])})`);
  ok(at[1][0] < 1 && at[1][1], `inside a hall it is quieter and muffled (${JSON.stringify(at[1])})`);
  // v1.169.0: the main warehouse has its own loop, cross-faded in from just outside the wall
  const wz = (map.zones as any).warehouse, cx = (wz.min.x + wz.max.x) / 2;
  const mOut = d2.megaAt(cx, wz.min.z - 3), mDoor = d2.megaAt(cx, wz.min.z), mIn = d2.megaAt(cx, wz.min.z + 7), mMid = d2.megaAt(cx, (wz.min.z + wz.max.z) / 2);
  ok(mOut === 0 && mDoor > 0 && mDoor < 1 && mIn === 1 && mMid === 1, `Mega Mart sound fades in through the doorway (out ${mOut}, door ${mDoor.toFixed(2)}, inside ${mIn}, middle ${mMid})`);
}
