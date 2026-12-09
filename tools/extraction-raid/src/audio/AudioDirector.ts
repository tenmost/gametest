// SOUND DIRECTOR (v1.126.0; v1.134.0 Dainis: recorded footsteps per surface, boss growls, an NPC laugh now and
// then — every other sound effect removed; kept: axe swing + axe hits, crate knocks, the two shooters). Pure logic,
// no WebAudio: every frame it compares the world with the last frame (positions, swings, attacks, arrows, health,
// AI states, crates) and tells a SoundSink what to play and where. Because it only READS the world, it works the
// same on the host and on an online guest's mirror world. audio/Sound.ts is the WebAudio sink.
import type { World } from '../sim/World';
import { waterRects } from '../sim/sewers';
import type { MapData } from '../sim/mapData';
import type { SimEvent } from '../sim/protocol';
import type { Enemy } from '../sim/ai/EnemySystem';
import { footfall } from '../sim/gait';
import { hqSteps } from '../sim/military';

/** Footstep surfaces = the folders of the footstep pack used in the game (+ 'heavy' = the boss's stomps). */
export const SURFACES = ['grass', 'dirt', 'leaves', 'woodtwigs', 'concrete', 'rock', 'stone', 'wood', 'woodstairs', 'steel', 'metalgrate', 'tile', 'sand', 'mud', 'puddle', 'carpet'] as const;
export type Surface = typeof SURFACES[number];
export type Gait = 'walk' | 'run' | 'scuff';
export type SfxName =
  | 'step' | 'scuff' | 'swing' | 'heavySwing' | 'fireArrow' | 'fireStone' | 'fireRifle' | 'fireSniper' | 'magOut' | 'magIn' | 'dryClick'
  | 'fleshHit' | 'armourHit' | 'woodKnock' | 'woodBreak' | 'growl' | 'laugh';
/** Where a sound comes from: null = in your head (your own body). */
export interface SoundAt { x: number; y: number; z: number }
export interface SfxOpts { at?: SoundAt | null; vol?: number; surface?: Surface; heavy?: number; range?: number; run?: boolean; rate?: number }
/** Volume per gait (Dainis's spec): walk .35, run .5, scuff .25 — distance fade comes on top for other characters. */
export const STEP_VOL = { walk: 0.14, run: 0.38, scuff: 0.25, crouch: 0.08 }; // v1.145.6 Dainis: walking much quieter than running
/** Players: a footstep is a RUN step from this speed (walk 4.2 → walk, sprint 6.8 → run). Enemies: faster than their walk. */
export const RUN_FROM = 5.2;
export interface SoundSink {
  listener(x: number, y: number, z: number, yaw: number): void;
  play(name: SfxName, o: SfxOpts): void;
  /** Background wind, 0–1 + indoors (muffled). Optional (test sinks don't need it). */
  wind?(level: number, muffle: boolean): void;
  /** looping dungeon room tone (v1.167.0): 'factory' | 'sewers' | 'freezer' (v1.175.0) | null */
  ambience?(name: string | null): void;
  ambienceAt?(level: number, muffle: boolean, mega?: number): void;
}
/** Wind (v1.137.0): quiet everywhere, louder in the forest and in a few gusty spots (new spots every raid). */
/** Main-map ambience: level inside halls (garage, Warehouse 1/2, shops); `windLoop` = also play the old wind loop. */
/** Main warehouse ambience blend distances (m): starts MEGA.out outside the wall, full MEGA.in inside. */
export const MEGA = { out: 2, in: 6 };
export const OUTDOOR = { inside: 0.45, windLoop: false };
export const WIND = { base: 0.16, forest: 0.42, spot: 0.38, spotR: 24, spots: 6, indoors: 0.3 };
const INDOOR: Surface[] = ['tile', 'stone', 'wood', 'carpet', 'steel', 'metalgrate', 'woodstairs'];

type R4 = [number, number, number, number];
const inR = (r: R4, x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
const rr = (a: { min: { x: number; z: number }; max: { x: number; z: number } }): R4 => [a.min.x, a.min.z, a.max.x, a.max.z];

/** What the ground under (x, z, standing height y) sounds like — areas checked from most specific to least. */
export function surfaceMap(map: MapData) {
  const A: [Surface, R4[]][] = [];
  const add = (s: Surface, ...r: R4[]) => { let e = A.find((x) => x[0] === s); if (!e) A.push(e = [s, []]); e[1].push(...r); };
  const z = map.zones as Record<string, { min: { x: number; z: number }; max: { x: number; z: number } }> | undefined;
  // raised things you stand on (y > .25): stairs, grating, steel, carpeted offices, rocks …
  const up: [Surface, R4, number, number][] = []; // surface, rect, y min, y max of the standing height
  for (const b of map.boxes) {
    const r: R4 = [b.min.x, b.min.z, b.max.x, b.max.z];
    if (b.kind === 'stairs' || b.kind === 'platform') up.push(['metalgrate', r, 0.05, 9]); // the warehouse's broken steel stairs
  }
  if (z?.tunnel) add('steel', rr(z.tunnel));
  if (z?.ramp) up.push(['steel', rr(z.ramp), -1, 9]);
  const M = map.military;
  if (M) {
    for (const st of hqSteps(M)) up.push(['woodstairs', [st.x0, st.z0, st.x1, st.z1], 0.05, 9]);
    const h = M.hq; up.push(['carpet', [h.x0, h.z0, h.x1, h.z1], h.slab - 0.3, h.slab + 1]); // offices upstairs
    const c = M.post; add('carpet', [c.x0, c.z0, c.x1, c.z1]); // command building
  }
  const C = map.construction;
  if (C) {
    const j = C.crane.jib; up.push(['steel', [j.x - j.w / 2, Math.min(j.z0, j.z1), j.x + j.w / 2, Math.max(j.z0, j.z1)], 0.2, 9]);
    for (const s of C.sand) add('sand', [s.x0, s.z0, s.x1, s.z1]);
    add('sand', ...C.yard); // the construction site is sandy ground
  }
  const V = map.vegetation;
  for (const r of V?.rocks ?? []) { const k = r.r ? Math.max(r.r[0], r.r[2]) : r.size === 'huge' ? 1.6 : r.size === 'big' ? 0.9 : 0.5; up.push(['rock', [r.x - k, r.z - k, r.x + k, r.z + k], 0.2, 9]); }
  if (map.crash) add('tile', [map.crash.shop.x0, map.crash.shop.z0, map.crash.shop.x1, map.crash.shop.z1]); // petrol station shop
  if (z?.shop) add('tile', rr(z.shop)); // shop floor of the main warehouse
  if (z?.restricted) add('stone', rr(z.restricted)); // storage + the Butcher's chamber: bare stone floor
  if (z?.chamber) add('stone', rr(z.chamber));
  for (const d of [map.depot, map.depot2]) if (d) { const h = d.hall; add('wood', [h.x0, h.z0, h.x1, h.z1]); }
  const g = map.park?.gazebo;
  if (g) add('wood', [g.x - g.half, g.z - g.half, g.x + g.half, g.z + g.half]);
  const D = map.district;
  if (D) add('concrete', ...D.road.rects, ...D.road.entries, ...D.walks, D.lot);
  if (z?.warehouse) add('concrete', rr(z.warehouse));
  if (map.crash) add('concrete', rr(map.crash.area));
  if (map.garage) add('concrete', rr(map.garage.area));
  if (M) add('concrete', rr(M.area));
  for (const d of [map.depot, map.depot2]) if (d) add('dirt', d.yard);
  // forest: fallen trunks + stumps = snapping twigs, dirt patches = mud, trails = dirt, under the giants = leaves
  const trees = V?.trees ?? [];
  const twigs = trees.filter((t) => t.nat && (t.kind === 'fallen' || t.kind === 'stump' || t.kind === 'broken'));
  const forest = trees.filter((t) => t.kind === 'ancient' || (t.nat && t.kind !== 'fallen' && t.z > 56));
  const segD = (x: number, zz: number, ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, k = Math.max(0, Math.min(1, ((x - ax) * dx + (zz - az) * dz) / L2));
    return Math.hypot(x - ax - k * dx, zz - az - k * dz);
  };
  const onPath = (x: number, zz: number) => (V?.paths ?? []).some((p) => p.pts.some((q, i) => i > 0 && segD(x, zz, p.pts[i - 1][0], p.pts[i - 1][1], q[0], q[1]) <= p.w / 2 + 0.3));
  const inMud = (x: number, zz: number) => (V?.patches ?? []).some((q) => Math.hypot(x - q.x, zz - q.z) <= q.r);
  const nearTwigs = (x: number, zz: number) => twigs.some((t) => {
    if (t.kind !== 'fallen') return Math.hypot(x - t.x, zz - t.z) < 2.2 * Math.max(1, t.s);
    const L = (t.len ?? 9 * t.s) / 2 + 1, dx = Math.sin(t.yaw) * L, dz = Math.cos(t.yaw) * L;
    return segD(x, zz, t.x - dx, t.z - dz, t.x + dx, t.z + dz) < 1.6 * Math.max(1, t.s);
  });
  const inForest = (x: number, zz: number) => forest.some((t) => Math.hypot(x - t.x, zz - t.z) < (t.kind === 'ancient' ? 14 * t.s : 6 * t.s));
  if (map.sewers) { const W = waterRects(map.sewers); return (x: number, z: number): Surface => (W.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]) ? 'puddle' : 'concrete'); } // v1.165.0: splashing in the sewer water
  if (map.dungeon) return (): Surface => 'concrete'; // v1.162.0: the factory floor is bare concrete
  return (x: number, zz: number, y = 0): Surface => {
    for (const [s, r, y0, y1] of up) if (y >= y0 && y <= y1 && inR(r, x, zz)) return s;
    if (y > 0.3) return 'concrete'; // any other raised floor (slabs, platforms)
    for (const [s, rs] of A) if (rs.some((r) => inR(r, x, zz))) return s;
    if (inMud(x, zz)) return 'mud';
    if (onPath(x, zz)) return 'dirt';
    if (nearTwigs(x, zz)) return 'woodtwigs';
    if (inForest(x, zz)) return 'leaves';
    return 'grass';
  };
}

/** World metres between two foot contacts — same gait as the walk animation (sim/gait.ts). */
export const stride = footfall;

/** How far away (m) you hear things. */
export const HEAR = { step: 26, bigStep: 40, swing: 22, shot: 60, hit: 32, wood: 30, growl: 55, laugh: 34 };
/** Laugh limits for scavengers / bandits / elites: rare on purpose (Dainis: "don't laugh non-stop"). */
export const LAUGH = { gap: 28, perEnemy: 75, onSpot: 0.35, onTaunt: 0.18, onHitYou: 0.3 };

/** Foot tracker per character: distance since the last contact, smoothed speed, recent top speed (for scuffs). */
interface Feet { acc: number; spd: number; top: number; air: number }
interface Track extends Feet { x: number; z: number; swing: number; hp: number }
interface ETrack extends Feet { x: number; z: number; hp: number; att: string; st: string; dead: boolean; growlCd: number; tauntT: number; laughCd: number }

const BIG = (k: string) => k === 'boss' || k === 'miniboss';

export class AudioDirector {
  private surface: (x: number, z: number, y?: number) => Surface;
  private pl = new Map<number, Track>();
  private en = new Map<number, ETrack>();
  private ar = new Set<number>();
  private br = new Map<number, number>();
  private first = true;
  private laughGap = 0; // seconds until any NPC may laugh again
  /** Growls + laughs on/off (lobby setting). */
  voices = true;
  /** What was played for monsters (tests / debugging). */
  log: { kind: string; what: 'growl' | 'laugh'; why: string }[] = [];

  private windSpots: { x: number; z: number }[] = [];
  private swell = 1; private swellTo = 1; private swellT = 0;
  /** Wind level last frame (tests). */
  windLevel = 0;

  private indoorMap: boolean;
  constructor(private sink: SoundSink, private map: MapData, private rnd: () => number = Math.random) {
    this.indoorMap = !!map.dungeon;
    this.surface = surfaceMap(map);
    for (let i = 0; i < 400 && this.windSpots.length < WIND.spots; i++) {
      const x = (this.rnd() - 0.5) * (map.size.w - 20), z = (this.rnd() - 0.5) * (map.size.d - 20);
      if (!INDOOR.includes(this.surface(x, z)) && this.surface(x, z) !== 'concrete') this.windSpots.push({ x, z });
    }
  }
  /** v1.169.0: 0 outside → 1 well inside the main warehouse (Mega Mart): smooth over MEGA.out m outside the wall … MEGA.in m inside. */
  megaAt(x: number, z: number): number {
    const r = (this.map.zones as Record<string, { min: { x: number; z: number }; max: { x: number; z: number } }> | undefined)?.warehouse;
    if (!r || this.indoorMap) return 0;
    const d = Math.min(x - r.min.x, r.max.x - x, z - r.min.z, r.max.z - z); // + inside, − outside
    const t = Math.max(0, Math.min(1, (d + MEGA.out) / (MEGA.in + MEGA.out)));
    return t * t * (3 - 2 * t);
  }
  /** How loud the wind is where you stand (before the slow random swell). */
  windAt(x: number, z: number, y = 0): { level: number; muffle: boolean } {
    if (this.indoorMap) return { level: 0, muffle: true }; // dungeons are roofed: no wind (v1.162.0)
    const s = this.surface(x, z, y);
    let lv = WIND.base;
    if (s === 'leaves' || s === 'woodtwigs' || s === 'mud') lv = WIND.forest;
    for (const p of this.windSpots) { const d = Math.hypot(p.x - x, p.z - z); if (d < WIND.spotR) lv += WIND.spot * (1 - d / WIND.spotR) ** 1.5; }
    const muffle = INDOOR.includes(s);
    return { level: Math.min(1, muffle ? lv * WIND.indoors : lv), muffle };
  }

  /** Local events for this player only (main.ts loop): your own axe / fist hits. */
  event(e: SimEvent, me: number, w: World) {
    // building (Dec 2026): a hammer knock when you place a piece, a crash when one breaks / falls / is taken down
    if (e.type === 'built') { this.sink.play('woodKnock', { at: null, vol: 1 }); return; }
    if (e.type === 'salvaged') { this.sink.play('woodBreak', { at: null, vol: 0.6 }); return; }
    if (e.type === 'knock') { this.sink.play('woodKnock', { at: e.player === me ? null : { x: e.x, y: e.y, z: e.z }, vol: e.player === me ? 0.45 : 0.6 }); return; }
    if (e.type === 'buildHit') { if (e.by === me) this.sink.play('woodKnock', { at: null, vol: 0.7 }); return; }
    if (e.type === 'buildGone') { this.sink.play('woodBreak', { at: { x: e.x, y: e.y, z: e.z }, vol: 1 }); return; }
    if (e.type === 'doorToggled') { this.sink.play('woodKnock', { at: null, vol: 0.5 }); return; }
    if (e.type === 'gunReload' && e.player === me) { this.sink.play(e.done ? 'magIn' : 'magOut', { at: null, vol: 0.8 }); return; }
    if (e.type === 'enemyReload') { const en = w.ai.enemies.find((x) => x.id === e.enemy), pl = w.players.get(me); if (en && (!pl || Math.hypot(en.pos.x - pl.pos.x, en.pos.z - pl.pos.z) < 40)) this.sink.play('magOut', { at: { x: en.pos.x, y: en.pos.y, z: en.pos.z }, vol: 1 }); return; }
    if (e.type === 'dryFire' && e.player === me) { this.sink.play('dryClick', { at: null, vol: 0.8 }); return; }
    if (e.type === 'gunJam' && e.player === me) { this.sink.play('dryClick', { at: null, vol: 1 }); this.sink.play('magOut', { at: null, vol: 0.5 }); return; }
    if (e.type !== 'hit' || e.owner !== me) return;
    if (e.weapon !== 'axe') return; // only axe / fist hits make a hit sound (shots don't)
    const en = w.ai.byId(e.victim), at = en ? { x: en.pos.x, y: en.pos.y + 1.2, z: en.pos.z } : null;
    this.sink.play(e.absorbed ? 'armourHit' : 'fleshHit', { at, vol: 1, heavy: 1 });
  }

  /** Call once per rendered frame after the simulation step. */
  update(w: World, meId: number, yaw: number, dt: number) {
    const S = this.sink, me = w.players.get(meId);
    if (!me) return;
    const L = { x: me.pos.x, y: me.pos.y + 1.6, z: me.pos.z };
    S.listener(L.x, L.y, L.z, yaw);
    if (S.ambience) S.ambience(w.map.sewers ? 'sewers' : w.map.freezer ? 'freezer' : w.map.factory ? 'factory' : 'outdoor'); // dungeon room tone / main-map birds + wind (no-op when unchanged)
    if (!this.indoorMap && S.ambienceAt) { // main map (v1.168.0, Dainis's recording replaces the synth wind loop): quieter + muffled inside halls
      const mega = this.megaAt(me.pos.x, me.pos.z);
      const inside = mega < 0.5 && INDOOR.includes(this.surface(me.pos.x, me.pos.z, me.pos.y));
      S.ambienceAt(inside ? OUTDOOR.inside : 1, inside, mega);
    }
    if (S.wind && OUTDOOR.windLoop) {
      this.swellT -= dt;
      if (this.swellT <= 0) { this.swellT = 5 + this.rnd() * 9; this.swellTo = 0.55 + this.rnd() * 0.9; }
      this.swell += (this.swellTo - this.swell) * (1 - Math.exp(-dt * 0.4));
      const wa = this.windAt(me.pos.x, me.pos.z, me.pos.y);
      this.windLevel = wa.level * this.swell;
      S.wind(this.windLevel, wa.muffle);
    }
    const far = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - L.x, p.z - L.z) > r;
    const quiet = this.first; // first frame: just remember everything
    this.laughGap = Math.max(0, this.laughGap - dt);
    let youHurt = false;

    // ---------------------------------------------------------------- players (you + online friends)
    for (const p of w.players.values()) {
      let t = this.pl.get(p.id);
      const own = p.id === meId;
      if (!t) { t = { x: p.pos.x, z: p.pos.z, acc: -1, spd: 0, top: 0, air: 0, swing: p.swingT, hp: p.hp }; this.pl.set(p.id, t); }
      const at = own ? null : { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      if (p.status === 'alive' && !quiet) {
        const d = Math.hypot(p.pos.x - t.x, p.pos.z - t.z);
        this.feet(t, d, dt, p.grounded, 1, RUN_FROM, (g) => {
          if (own || !far(p.pos, HEAR.step)) S.play(g === 'scuff' ? 'scuff' : 'step', { at, surface: this.surface(p.pos.x, p.pos.z, p.pos.y), run: g === 'run',
            vol: g === 'scuff' ? STEP_VOL.scuff : p.crouch ? STEP_VOL.crouch : STEP_VOL[g] });
        });
        // axe swing / punch
        if (p.swingT >= 0 && (t.swing < 0 || p.swingT < t.swing)) if (own || !far(p.pos, HEAR.swing)) S.play('swing', { at, vol: own ? 0.75 : 1 });
        if (own && p.hp < t.hp - 0.5) youHurt = true;
      }
      t.x = p.pos.x; t.z = p.pos.z; t.swing = p.swingT; t.hp = p.hp;
    }

    // ---------------------------------------------------------------- enemies
    for (const e of w.ai.enemies) {
      let t = this.en.get(e.id);
      if (!t) { t = { x: e.pos.x, z: e.pos.z, acc: -1, spd: 0, top: 0, air: 0, hp: e.hp, att: '', st: e.state, dead: e.state === 'dead', growlCd: 0, tauntT: 6 + this.rnd() * 6, laughCd: 0 }; this.en.set(e.id, t); }
      t.growlCd = Math.max(0, t.growlCd - dt); t.laughCd = Math.max(0, t.laughCd - dt);
      const dist = Math.hypot(e.pos.x - L.x, e.pos.z - L.z), big = BIG(e.kind);
      const at = { x: e.pos.x, y: e.pos.y + 1.4 * e.type.scale, z: e.pos.z };
      const att = e.attack ? `${e.attack.def.id}:${e.attack.phase}` : '';
      if (!quiet && e.state !== 'dead') {
        const d = Math.hypot(e.pos.x - t.x, e.pos.z - t.z);
        // only the Butcher (boss) has the big stomping steps; everyone else steps on the ground under them
        const stomp = e.kind === 'boss';
        this.feet(t, d, dt, true, e.type.scale, e.type.walk + 0.6, (g) => {
          if (dist < (big ? HEAR.bigStep : HEAR.step)) S.play(g === 'scuff' ? 'scuff' : 'step', { at: { x: e.pos.x, y: e.pos.y, z: e.pos.z }, surface: this.surface(e.pos.x, e.pos.z, e.pos.y),
            run: g === 'run', vol: g === 'scuff' ? STEP_VOL.scuff : STEP_VOL[g] * (stomp ? 1.6 : 1), heavy: stomp && g !== 'scuff' ? 1 : 0 });
        });
        // melee swings whoosh when they become active; bosses growl on the wind-up of their big attacks
        if (att !== t.att && e.attack) {
          const k = e.attack.def.kind, ph = e.attack.phase;
          if (big && (k === 'slam' || k === 'charge') && ph === 'windup') this.growl(e, t, dist, 'attack', true);
          if (ph === 'active' && dist < HEAR.swing + 8 && (k === 'melee' || k === 'charge')) S.play(big ? 'heavySwing' : 'swing', { at, vol: 1, heavy: big ? 1 : 0 });
          // v1.238.0: you HEAR a rifle gunner get ready (a bolt being worked) before the burst
          if (e.attack.def.gun && ph === 'windup' && dist < 45) S.play('magIn', { at, vol: 1 });
        }
        if (big) {
          if (e.hp < t.hp - 0.5 && e.hp > 0 && this.rnd() < 0.35) this.growl(e, t, dist, 'hurt');
          if (e.state !== t.st && e.state === 'chase') { this.growl(e, t, dist, 'spot', true); t.tauntT = 7 + this.rnd() * 8; }
          else if (e.state === 'chase') { t.tauntT -= dt; if (t.tauntT <= 0) { t.tauntT = 9 + this.rnd() * 9; this.growl(e, t, dist, 'taunt'); } }
        } else {
          // the other NPCs: a laugh now and then — rare (global gap + long per-enemy cooldown)
          if (e.state !== t.st && e.state === 'chase' && t.st !== 'search') this.laugh(e, t, dist, LAUGH.onSpot, 'spot');
          if (e.state === 'chase') { t.tauntT -= dt; if (t.tauntT <= 0) { t.tauntT = 12 + this.rnd() * 10; this.laugh(e, t, dist, LAUGH.onTaunt, 'taunt'); } }
          if (youHurt && dist < 6 && e.state === 'chase') this.laugh(e, t, dist, LAUGH.onHitYou, 'hit');
        }
      }
      if (!quiet && !t.dead && e.state === 'dead' && big) { t.growlCd = 0; this.growl(e, t, dist, 'death', true, 0.7); }
      t.x = e.pos.x; t.z = e.pos.z; t.hp = e.hp; t.att = att; t.st = e.state; t.dead = e.state === 'dead';
    }

    // ---------------------------------------------------------------- shots (Arrow Thrower + Stone Thrower)
    const seen = new Set<number>();
    for (const a of w.arrows) {
      seen.add(a.id);
      if (this.ar.has(a.id)) continue;
      this.ar.add(a.id);
      if (quiet || a.stuck) continue;
      const own = a.owner === meId;
      if (a.ammo === 'bolas') { if (own || !far(a.pos, 25)) S.play('swing', { at: own ? null : { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: own ? 0.9 : 1 }); continue; } // v1.181.0: a whirling throw, no shot
      if (own || !far(a.pos, a.ammo?.startsWith('rounds_') ? HEAR.shot * 2.2 : HEAR.shot)) S.play(a.ammo?.startsWith('rounds_') ? (Math.hypot(a.vel.x, a.vel.y, a.vel.z) > 380 ? 'fireSniper' : 'fireRifle') : (a.ammo ?? 'arrows') === 'stones' ? 'fireStone' : 'fireArrow', { at: own ? null : { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: own ? 0.8 : 1 });
    }
    for (const id of [...this.ar]) if (!seen.has(id)) this.ar.delete(id);

    // ---------------------------------------------------------------- breakable crates + barrels (axe hits)
    for (const b of w.breakables) {
      const was = this.br.get(b.id);
      if (was === undefined) { this.br.set(b.id, b.hits); continue; }
      if (!quiet && b.hits > was && !far(b.pos, HEAR.wood)) S.play(b.broken ? 'woodBreak' : 'woodKnock', { at: { x: b.pos.x, y: b.pos.y + 0.5, z: b.pos.z }, vol: 1 });
      this.br.set(b.id, b.hits);
    }
    this.first = false;
  }

  /** Footsteps for one character: one sound per foot contact. Distance walked is measured from the real position
   *  change and divided into strides of the same length the walk animation uses, so the timing does not depend on
   *  the frame rate. No steps standing still or in the air; a fast stop from a run gives one scuff. */
  private feet(t: Feet, d: number, dt: number, grounded: boolean, scale: number, runFrom: number, play: (g: Gait) => void) {
    if (dt <= 0) return;
    if (d > 3) { t.acc = -1; return; } // teleport / respawn
    const k = 1 - Math.exp(-dt * 10);
    t.spd += (d / dt - t.spd) * k;
    t.top = Math.max(t.spd, t.top - dt * 2.5); // recent top speed (decays slowly)
    if (!grounded) { t.air += dt; t.acc = -1; return; }
    if (t.air > 0.25 && t.spd > 0.4) { t.air = 0; t.acc = 0; play(t.spd > runFrom ? 'run' : 'walk'); return; } // landing = a foot contact
    t.air = 0;
    if (t.top > runFrom && t.spd < 1.6 && t.acc >= 0) { play('scuff'); t.top = 0; t.acc = 0; return; } // stopped suddenly from a run
    if (t.spd < 0.5 || d === 0 && t.spd < 1.2) {
      if (t.spd < 0.5) t.acc = -1;
      return;
    }
    const len = footfall(t.spd, scale);
    if (t.acc < 0) t.acc = len; // v1.137.0: the first step sounds AT ONCE when you start moving
    t.acc += d;
    if (t.acc >= len) { t.acc -= len; if (t.acc > len) t.acc = 0; play(t.spd > runFrom ? 'run' : 'walk'); }
  }

  /** Boss / mini-boss growl (recorded monster sounds, lower for the boss). */
  private growl(e: Enemy, t: ETrack, dist: number, why: string, force = false, rate = 1) {
    if (!this.voices || dist > HEAR.growl || (!force && t.growlCd > 0)) return;
    this.sink.play('growl', { at: { x: e.pos.x, y: e.pos.y + 1.7 * e.type.scale, z: e.pos.z }, vol: 1, rate: rate * (e.kind === 'boss' ? 0.72 : 0.88), heavy: 1 });
    t.growlCd = 2.5;
    this.log.push({ kind: e.kind, what: 'growl', why });
  }
  /** Scavenger / bandit / elite laugh — never often. */
  private laugh(e: Enemy, t: ETrack, dist: number, chance: number, why: string) {
    if (!this.voices || dist > HEAR.laugh || this.laughGap > 0 || t.laughCd > 0) return;
    if (this.rnd() > chance) { t.laughCd = 6; return; } // didn't laugh this time; don't re-roll every frame
    const rate = e.kind === 'scavenger' ? 1.18 : e.kind === 'bandit' ? 0.9 : 1;
    this.sink.play('laugh', { at: { x: e.pos.x, y: e.pos.y + 1.7 * e.type.scale, z: e.pos.z }, vol: 0.9, rate });
    this.laughGap = LAUGH.gap; t.laughCd = LAUGH.perEnemy;
    this.log.push({ kind: e.kind, what: 'laugh', why });
  }
}
