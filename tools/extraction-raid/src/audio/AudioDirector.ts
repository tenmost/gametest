// SOUND DIRECTOR (v1.126.0; v1.134.0 Dainis: recorded footsteps per surface, boss growls, an NPC laugh now and
// then — every other sound effect removed; kept: axe swing + axe hits, crate knocks, the two shooters). Pure logic,
// no WebAudio: every frame it compares the world with the last frame (positions, swings, attacks, arrows, health,
// AI states, crates) and tells a SoundSink what to play and where. Because it only READS the world, it works the
// same on the host and on an online guest's mirror world. audio/Sound.ts is the WebAudio sink.
import type { World } from '../sim/World';
import type { MapData } from '../sim/mapData';
import type { SimEvent } from '../sim/protocol';
import type { Enemy } from '../sim/ai/EnemySystem';

export type Surface = 'grass' | 'leaves' | 'dirt' | 'concrete' | 'wood' | 'steel' | 'sand';
export type SfxName =
  | 'step' | 'swing' | 'heavySwing' | 'fireArrow' | 'fireStone'
  | 'fleshHit' | 'armourHit' | 'woodKnock' | 'woodBreak' | 'growl' | 'laugh';
/** Where a sound comes from: null = in your head (your own body). */
export interface SoundAt { x: number; y: number; z: number }
export interface SfxOpts { at?: SoundAt | null; vol?: number; surface?: Surface; heavy?: number; range?: number; run?: boolean; rate?: number }
export interface SoundSink {
  listener(x: number, y: number, z: number, yaw: number): void;
  play(name: SfxName, o: SfxOpts): void;
}

type R4 = [number, number, number, number];
const inR = (r: R4, x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
const rr = (a: { min: { x: number; z: number }; max: { x: number; z: number } }): R4 => [a.min.x, a.min.z, a.max.x, a.max.z];

/** What the ground under (x, z) sounds like. */
export function surfaceMap(map: MapData) {
  const hard: R4[] = [], dirt: R4[] = [], wood: R4[] = [], steel: R4[] = [], sand: R4[] = [];
  const D = map.district;
  if (D) hard.push(...D.road.rects, ...D.road.entries, ...D.walks, D.lot);
  const z = map.zones as any;
  if (z?.tunnel) steel.push(rr(z.tunnel));
  if (z?.ramp) steel.push(rr(z.ramp));
  if (z?.warehouse) hard.push(rr(z.warehouse));
  if (map.crash) hard.push(rr(map.crash.area));
  if (map.garage) hard.push(rr(map.garage.area));
  if (map.military) hard.push(rr(map.military.area));
  for (const d of [map.depot, map.depot2]) if (d) { const h = d.hall; wood.push([h.x0, h.z0, h.x1, h.z1]); dirt.push(d.yard); }
  const C = map.construction;
  if (C) { dirt.push(...C.yard); for (const s of C.sand) sand.push([s.x0, s.z0, s.x1, s.z1]); }
  const g = map.park?.gazebo;
  if (g) wood.push([g.x - g.half, g.z - g.half, g.x + g.half, g.z + g.half]);
  const V = map.vegetation;
  // the ancient forest = within reach of its big trees; footpaths + dirt patches are dirt
  const forest = (V?.trees ?? []).filter((t) => t.kind === 'ancient' || (t.nat && t.kind !== 'fallen' && t.z > 56)); // north forest only, not the park
  const fr = (t: { kind: string; s: number }) => (t.kind === 'ancient' ? 14 * t.s : 6 * t.s);
  const onPath = (x: number, zz: number) => (V?.paths ?? []).some((p) => {
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (zz - az) * dz) / L2));
      if (Math.hypot(x - ax - k * dx, zz - az - k * dz) <= p.w / 2 + 0.3) return true;
    }
    return false;
  }) || (V?.patches ?? []).some((q) => Math.hypot(x - q.x, zz - q.z) <= q.r);
  return (x: number, zz: number, y = 0): Surface => {
    if (steel.some((r) => inR(r, x, zz))) return 'steel';
    if (wood.some((r) => inR(r, x, zz))) return 'wood';
    if (sand.some((r) => inR(r, x, zz))) return 'sand';
    if (y > 0.3 || hard.some((r) => inR(r, x, zz))) return 'concrete';
    if (dirt.some((r) => inR(r, x, zz)) || onPath(x, zz)) return 'dirt';
    if (forest.some((t) => Math.hypot(x - t.x, zz - t.z) < fr(t))) return 'leaves';
    return 'grass';
  };
}

/** Distance a foot travels per step at a given speed (m/s): ~0.8 m walking, ~1.5 m running. */
export const stride = (speed: number) => 0.45 + 0.22 * speed;
/** How far away (m) you hear things. */
export const HEAR = { step: 26, bigStep: 40, swing: 22, shot: 60, hit: 32, wood: 30, growl: 55, laugh: 34 };
/** Laugh limits for scavengers / bandits / elites: rare on purpose (Dainis: "don't laugh non-stop"). */
export const LAUGH = { gap: 28, perEnemy: 75, onSpot: 0.35, onTaunt: 0.18, onHitYou: 0.3 };

interface Track { x: number; z: number; acc: number; swing: number; hp: number }
interface ETrack { x: number; z: number; acc: number; hp: number; att: string; st: string; dead: boolean; growlCd: number; tauntT: number; laughCd: number }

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

  constructor(private sink: SoundSink, map: MapData, private rnd: () => number = Math.random) {
    this.surface = surfaceMap(map);
  }

  /** Local events for this player only (main.ts loop): your own axe / fist hits. */
  event(e: SimEvent, me: number, w: World) {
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
    const far = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - L.x, p.z - L.z) > r;
    const quiet = this.first; // first frame: just remember everything
    this.laughGap = Math.max(0, this.laughGap - dt);
    let youHurt = false;

    // ---------------------------------------------------------------- players (you + online friends)
    for (const p of w.players.values()) {
      let t = this.pl.get(p.id);
      const own = p.id === meId;
      if (!t) { t = { x: p.pos.x, z: p.pos.z, acc: 0, swing: p.swingT, hp: p.hp }; this.pl.set(p.id, t); }
      const at = own ? null : { x: p.pos.x, y: p.pos.y, z: p.pos.z };
      if (p.status === 'alive' && !quiet) {
        const d = Math.hypot(p.pos.x - t.x, p.pos.z - t.z), speed = dt > 0 ? d / dt : 0;
        // footsteps (only while walking on something; teleports are ignored)
        if (p.grounded && d < 3 && speed > 0.6) {
          t.acc += d;
          if (t.acc >= stride(speed)) {
            t.acc = 0;
            if (own || !far(p.pos, HEAR.step)) S.play('step', { at, surface: this.surface(p.pos.x, p.pos.z, p.pos.y), run: speed > 5, vol: (p.crouch ? 0.35 : speed > 5 ? 1 : 0.75) * (own ? 0.6 : 1) });
          }
        } else if (!p.grounded) t.acc = 0.35 * stride(4); // so the first step after landing comes quickly
        // axe swing / punch
        if (p.swingT >= 0 && (t.swing < 0 || p.swingT < t.swing)) if (own || !far(p.pos, HEAR.swing)) S.play('swing', { at, vol: own ? 0.75 : 1 });
        if (own && p.hp < t.hp - 0.5) youHurt = true;
      }
      t.x = p.pos.x; t.z = p.pos.z; t.swing = p.swingT; t.hp = p.hp;
    }

    // ---------------------------------------------------------------- enemies
    for (const e of w.ai.enemies) {
      let t = this.en.get(e.id);
      if (!t) { t = { x: e.pos.x, z: e.pos.z, acc: 0, hp: e.hp, att: '', st: e.state, dead: e.state === 'dead', growlCd: 0, tauntT: 6 + this.rnd() * 6, laughCd: 0 }; this.en.set(e.id, t); }
      t.growlCd = Math.max(0, t.growlCd - dt); t.laughCd = Math.max(0, t.laughCd - dt);
      const dist = Math.hypot(e.pos.x - L.x, e.pos.z - L.z), big = BIG(e.kind);
      const at = { x: e.pos.x, y: e.pos.y + 1.4 * e.type.scale, z: e.pos.z };
      const att = e.attack ? `${e.attack.def.id}:${e.attack.phase}` : '';
      if (!quiet && e.state !== 'dead') {
        const d = Math.hypot(e.pos.x - t.x, e.pos.z - t.z), speed = dt > 0 ? d / dt : 0;
        if (d < 3 && speed > 0.5) {
          t.acc += d;
          if (t.acc >= stride(speed) * (big ? 1.2 : 1)) {
            t.acc = 0;
            if (dist < (big ? HEAR.bigStep : HEAR.step)) S.play('step', { at: { x: e.pos.x, y: e.pos.y, z: e.pos.z }, surface: this.surface(e.pos.x, e.pos.z, e.pos.y), run: speed > e.type.walk + 0.6, vol: speed > e.type.walk + 0.6 ? 1 : 0.75, heavy: big ? 1 : 0 });
          }
        }
        // melee swings whoosh when they become active; bosses growl on the wind-up of their big attacks
        if (att !== t.att && e.attack) {
          const k = e.attack.def.kind, ph = e.attack.phase;
          if (big && (k === 'slam' || k === 'charge') && ph === 'windup') this.growl(e, t, dist, 'attack', true);
          if (ph === 'active' && dist < HEAR.swing + 8 && (k === 'melee' || k === 'charge')) S.play(big ? 'heavySwing' : 'swing', { at, vol: 1, heavy: big ? 1 : 0 });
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
      if (own || !far(a.pos, HEAR.shot)) S.play((a.ammo ?? 'arrows') === 'stones' ? 'fireStone' : 'fireArrow', { at: own ? null : { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: own ? 0.8 : 1 });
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
