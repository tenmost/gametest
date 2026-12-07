// SOUND DIRECTOR (v1.126.0, Dainis: footsteps, weapon sounds, hits, enemy voices). Pure logic, no WebAudio: every
// frame it compares the world with the last frame (positions, swings, attacks, arrows, health, AI states, crates)
// and tells a SoundSink what to play and where. Because it only READS the world, it works the same on the host
// and on an online guest's mirror world. render/… never needs to know about sound; audio/Sound.ts is the WebAudio sink.
import type { World } from '../sim/World';
import type { MapData } from '../sim/mapData';
import type { SimEvent } from '../sim/protocol';
import type { Enemy } from '../sim/ai/EnemySystem';
import type { EnemyKind } from '../sim/ai/enemyConfig';
import { LINES, VOICE_STYLE, type VoiceCat } from './lines';

export type Surface = 'hard' | 'grass' | 'dirt' | 'wood';
export type SfxName =
  | 'step' | 'land' | 'jump' | 'swing' | 'heavySwing' | 'slam' | 'roar'
  | 'fireArrow' | 'fireStone' | 'whiz' | 'thunk' | 'clack'
  | 'fleshHit' | 'armourHit' | 'headshot' | 'hitConfirm' | 'kill' | 'death' | 'hurt' | 'playerDown'
  | 'woodKnock' | 'woodBreak' | 'pickup' | 'bandage' | 'healed' | 'error'
  | 'extractStart' | 'extractCancel' | 'extracted' | 'raidLost';
/** Where a sound comes from: null = in your head (your own UI / body). */
export interface SoundAt { x: number; y: number; z: number }
export interface SfxOpts { at?: SoundAt | null; vol?: number; surface?: Surface; heavy?: number; range?: number }
export interface SoundSink {
  listener(x: number, y: number, z: number, yaw: number): void;
  play(name: SfxName, o: SfxOpts): void;
  /** One spoken line; returns false when the voice channel is busy and the line was not said. */
  say(kind: EnemyKind, who: string, text: string, at: SoundAt, vol: number, prio: number): boolean;
  speaking(): boolean;
}

type R4 = [number, number, number, number];
const inR = (r: R4, x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
const rr = (a: { min: { x: number; z: number }; max: { x: number; z: number } }): R4 => [a.min.x, a.min.z, a.max.x, a.max.z];

/** What the ground under (x, z) sounds like. */
export function surfaceMap(map: MapData) {
  const hard: R4[] = [], dirt: R4[] = [], wood: R4[] = [];
  const D = map.district;
  if (D) hard.push(...D.road.rects, ...D.road.entries, ...D.walks, D.lot);
  if (map.zones?.warehouse) hard.push(rr(map.zones.warehouse));
  if (map.crash) hard.push(rr(map.crash.area));
  if (map.garage) hard.push(rr(map.garage.area));
  if (map.military) hard.push(rr(map.military.area));
  for (const d of [map.depot, map.depot2]) if (d) { const h = d.hall; wood.push([h.x0, h.z0, h.x1, h.z1]); dirt.push(d.yard); }
  if (map.construction) dirt.push(...map.construction.yard);
  return (x: number, z: number, y = 0): Surface => {
    if (wood.some((r) => inR(r, x, z))) return 'wood';
    if (y > 0.3 || hard.some((r) => inR(r, x, z))) return 'hard';
    if (dirt.some((r) => inR(r, x, z))) return 'dirt';
    return 'grass';
  };
}

/** Distance a foot travels per step at a given speed (m/s): ~0.8 m walking, ~1.5 m running. */
export const stride = (speed: number) => 0.45 + 0.22 * speed;
/** How far away (m) you hear things. */
export const HEAR = { step: 26, bigStep: 40, swing: 22, shot: 60, hit: 32, wood: 30, voice: 34 };

interface Track { x: number; z: number; y: number; acc: number; swing: number; hp: number; att: string; st: string; dead: boolean; grounded: boolean; vy: number }
interface ETrack { x: number; z: number; acc: number; hp: number; att: string; st: string; dead: boolean; voiceCd: number; tauntT: number }

export class AudioDirector {
  private surface: (x: number, z: number, y?: number) => Surface;
  private pl = new Map<number, Track>();
  private en = new Map<number, ETrack>();
  private ar = new Map<number, { x: number; y: number; z: number; stuck: boolean; whiz: boolean; ammo: string; enemy: boolean; owner: number }>();
  private br = new Map<number, number>();
  private first = true;
  private voiceGap = 0; // seconds until any enemy may speak again
  private ownHit = new Set<number>(); // enemies hit by YOU this frame (the hit event already made the sound)
  voices = true;
  private lineIx = new Map<string, number>();
  /** Lines spoken (tests / debugging). */
  log: { kind: EnemyKind; cat: VoiceCat; text: string }[] = [];

  constructor(private sink: SoundSink, map: MapData, private rnd: () => number = Math.random) {
    this.surface = surfaceMap(map);
  }

  /** Local events for this player only (main.ts loop): UI-ish sounds and nicer hit confirmation. */
  event(e: SimEvent, me: number, w: World) {
    const S = this.sink;
    switch (e.type) {
      case 'hit': {
        if (e.owner !== me) return;
        this.ownHit.add(e.victim);
        const en = w.ai.byId(e.victim), at = en ? { x: en.pos.x, y: en.pos.y + 1.2, z: en.pos.z } : null;
        S.play(e.absorbed ? 'armourHit' : 'fleshHit', { at, vol: e.weapon === 'axe' ? 1 : 0.85, heavy: e.weapon === 'axe' ? 1 : 0 });
        if (e.zone === 'head' || e.crit) S.play('headshot', { at: null, vol: 0.7 });
        S.play(e.killed ? 'kill' : 'hitConfirm', { at: null, vol: 0.55 });
        return;
      }
      case 'pickup': S.play('pickup', { at: null, vol: 0.6 }); return;
      case 'useStarted': S.play('bandage', { at: null, vol: 0.8 }); return;
      case 'healed': S.play('healed', { at: null, vol: 0.5 }); return;
      case 'invFail': S.play('error', { at: null, vol: 0.4 }); return;
      case 'extractStarted': S.play('extractStart', { at: null, vol: 0.8 }); return;
      case 'extractCancelled': S.play('extractCancel', { at: null, vol: 0.6 }); return;
      case 'raidEnded': S.play(e.outcome === 'extracted' ? 'extracted' : 'raidLost', { at: null, vol: 0.9 }); return;
      default: return;
    }
  }

  /** Call once per rendered frame after the simulation step. */
  update(w: World, meId: number, yaw: number, dt: number) {
    const S = this.sink, me = w.players.get(meId);
    if (!me) return;
    const L = { x: me.pos.x, y: me.pos.y + 1.6, z: me.pos.z };
    S.listener(L.x, L.y, L.z, yaw);
    const far = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - L.x, p.z - L.z) > r;
    const quiet = this.first; // first frame: just remember everything
    this.voiceGap = Math.max(0, this.voiceGap - dt);

    // ---------------------------------------------------------------- players (you + online friends)
    for (const p of w.players.values()) {
      let t = this.pl.get(p.id);
      const own = p.id === meId;
      if (!t) { t = { x: p.pos.x, z: p.pos.z, y: p.pos.y, acc: 0, swing: p.swingT, hp: p.hp, att: '', st: p.status, dead: p.status !== 'alive', grounded: p.grounded, vy: p.vel.y }; this.pl.set(p.id, t); }
      const at = own ? null : { x: p.pos.x, y: p.pos.y + 1, z: p.pos.z };
      const alive = p.status === 'alive';
      if (alive && !quiet) {
        const d = Math.hypot(p.pos.x - t.x, p.pos.z - t.z), speed = dt > 0 ? d / dt : 0;
        // footsteps (only while walking on something; teleports are ignored)
        if (p.grounded && d < 3 && speed > 0.6) {
          t.acc += d;
          if (t.acc >= stride(speed)) {
            t.acc = 0;
            if (own || !far(p.pos, HEAR.step)) S.play('step', { at, surface: this.surface(p.pos.x, p.pos.z, p.pos.y), vol: (p.crouch ? 0.32 : speed > 5 ? 1 : 0.7) * (own ? 0.55 : 1), heavy: 0.2 });
          }
        } else if (!p.grounded) t.acc = 0.35 * stride(4); // so the first step after landing comes quickly
        if (p.grounded && !t.grounded && t.vy < -3) S.play('land', { at, surface: this.surface(p.pos.x, p.pos.z, p.pos.y), vol: Math.min(1, -t.vy / 9) * (own ? 0.7 : 1) });
        if (!p.grounded && t.grounded && p.vel.y > 2) S.play('jump', { at, vol: own ? 0.45 : 0.7 });
        // axe swing / punch
        if (p.swingT >= 0 && (t.swing < 0 || p.swingT < t.swing)) if (own || !far(p.pos, HEAR.swing)) S.play('swing', { at, vol: own ? 0.75 : 1 });
        // got hurt
        if (p.hp < t.hp - 0.5) {
          if (own) S.play('hurt', { at: null, vol: Math.min(1, 0.45 + (t.hp - p.hp) / 40) });
          else if (!far(p.pos, HEAR.hit)) S.play('fleshHit', { at, vol: 0.9 });
        }
      }
      if (!quiet && t.st === 'alive' && p.status === 'dead') S.play(own ? 'playerDown' : 'death', { at, vol: 1 });
      t.x = p.pos.x; t.z = p.pos.z; t.y = p.pos.y; t.swing = p.swingT; t.hp = p.hp; t.st = p.status; t.grounded = p.grounded; t.vy = p.vel.y;
    }

    // ---------------------------------------------------------------- enemies
    for (const e of w.ai.enemies) {
      let t = this.en.get(e.id);
      if (!t) { t = { x: e.pos.x, z: e.pos.z, acc: 0, hp: e.hp, att: '', st: e.state, dead: e.state === 'dead', voiceCd: 0, tauntT: 6 + this.rnd() * 6 }; this.en.set(e.id, t); }
      t.voiceCd = Math.max(0, t.voiceCd - dt);
      const dist = Math.hypot(e.pos.x - L.x, e.pos.z - L.z), heavy = e.kind === 'boss' ? 1 : e.kind === 'miniboss' ? 0.75 : e.kind === 'elite' ? 0.35 : 0.15;
      const at = { x: e.pos.x, y: e.pos.y + 1.2 * e.type.scale, z: e.pos.z };
      const att = e.attack ? `${e.attack.def.id}:${e.attack.phase}` : '';
      if (!quiet && e.state !== 'dead') {
        const d = Math.hypot(e.pos.x - t.x, e.pos.z - t.z), speed = dt > 0 ? d / dt : 0;
        if (d < 3 && speed > 0.5) {
          t.acc += d;
          if (t.acc >= stride(speed) * (0.9 + heavy * 0.3)) {
            t.acc = 0;
            if (dist < (heavy > 0.5 ? HEAR.bigStep : HEAR.step)) S.play('step', { at: { x: e.pos.x, y: e.pos.y, z: e.pos.z }, surface: this.surface(e.pos.x, e.pos.z, e.pos.y), vol: speed > e.type.walk + 0.6 ? 1 : 0.7, heavy });
          }
        }
        // attacks: melee swings whoosh when they become active; big ones roar on the wind-up and boom on the hit
        if (att !== t.att && e.attack) {
          const k = e.attack.def.kind, ph = e.attack.phase;
          if ((k === 'slam' || k === 'charge') && ph === 'windup' && dist < HEAR.shot) S.play('roar', { at, vol: 1, heavy });
          if (ph === 'active' && dist < HEAR.shot) {
            if (k === 'melee') S.play(heavy > 0.5 ? 'heavySwing' : 'swing', { at, vol: 1, heavy });
            else if (k === 'slam') S.play('slam', { at: { x: e.pos.x, y: e.pos.y, z: e.pos.z }, vol: 1, heavy });
            else if (k === 'charge') S.play('heavySwing', { at, vol: 1, heavy });
          }
        }
        // hurt (your own hits already played their sound from the hit event)
        if (e.hp < t.hp - 0.5) {
          if (!this.ownHit.has(e.id) && dist < HEAR.hit) S.play(e.armor && Object.values(e.armor).some(Boolean) && this.rnd() < 0.5 ? 'armourHit' : 'fleshHit', { at, vol: 0.9 });
          if (e.hp > 0) this.voice(e, t, 'hurt', dist, 0.3);
        }
        // voices on AI state changes, + a taunt now and then while fighting
        if (e.state !== t.st) {
          const s = e.state, was = t.st;
          if (s === 'investigate' && (was === 'guard' || was === 'patrol' || was === 'return')) this.voice(e, t, 'suspect', dist, 0.85);
          else if (s === 'chase' && was === 'search') this.voice(e, t, 'again', dist, 0.9);
          else if (s === 'chase' && was !== 'retreat') this.voice(e, t, 'spot', dist, 1);
          else if (s === 'search') this.voice(e, t, 'search', dist, 0.9);
          else if (s === 'return' && (was === 'search' || was === 'investigate')) this.voice(e, t, 'lost', dist, 0.7);
          if (s === 'chase') t.tauntT = 7 + this.rnd() * 8;
        } else if (e.state === 'chase') {
          t.tauntT -= dt;
          if (t.tauntT <= 0) { t.tauntT = 9 + this.rnd() * 9; this.voice(e, t, 'taunt', dist, 0.6); }
        }
      }
      if (!quiet && !t.dead && e.state === 'dead' && dist < HEAR.shot) S.play('death', { at, vol: 1, heavy });
      t.x = e.pos.x; t.z = e.pos.z; t.hp = e.hp; t.att = att; t.st = e.state; t.dead = e.state === 'dead';
    }
    this.ownHit.clear();

    // ---------------------------------------------------------------- arrows + stones
    const seen = new Set<number>();
    for (const a of w.arrows) {
      seen.add(a.id);
      let t = this.ar.get(a.id);
      const ammo = a.ammo ?? 'arrows';
      if (!t) {
        t = { x: a.pos.x, y: a.pos.y, z: a.pos.z, stuck: a.stuck, whiz: false, ammo, enemy: a.fromEnemy, owner: a.owner };
        this.ar.set(a.id, t);
        if (!quiet && !a.stuck) {
          const own = a.owner === meId;
          if (own || !far(a.pos, HEAR.shot)) S.play(ammo === 'stones' ? 'fireStone' : 'fireArrow', { at: own ? null : { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: own ? 0.8 : 1 });
        }
        continue;
      }
      // flew past your head
      if (!a.stuck && !t.whiz && a.owner !== meId) {
        const dx = a.pos.x - L.x, dy = a.pos.y - L.y, dz = a.pos.z - L.z;
        if (Math.hypot(dx, dy, dz) < 2.6) { t.whiz = true; S.play('whiz', { at: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: 0.9 }); }
      }
      if (a.stuck && !t.stuck && !far(a.pos, HEAR.hit)) S.play(ammo === 'stones' ? 'clack' : 'thunk', { at: { x: a.pos.x, y: a.pos.y, z: a.pos.z }, vol: 0.9 });
      t.x = a.pos.x; t.y = a.pos.y; t.z = a.pos.z; t.stuck = a.stuck;
    }
    for (const id of [...this.ar.keys()]) if (!seen.has(id)) this.ar.delete(id); // picked up / hit someone (the hit made its own sound)

    // ---------------------------------------------------------------- breakable crates + barrels
    for (const b of w.breakables) {
      const was = this.br.get(b.id);
      if (was === undefined) { this.br.set(b.id, b.hits); continue; }
      if (!quiet && b.hits > was && !far(b.pos, HEAR.wood)) {
        const at = { x: b.pos.x, y: b.pos.y + 0.5, z: b.pos.z };
        S.play(b.broken ? 'woodBreak' : 'woodKnock', { at, vol: 1 });
      }
      this.br.set(b.id, b.hits);
    }
    this.first = false;
  }

  /** Say a line of category `cat` for enemy e (cooldowns: per enemy, global gap, one voice at a time). */
  private voice(e: Enemy, t: ETrack, cat: VoiceCat, dist: number, chance: number) {
    if (!this.voices) return;
    const st = VOICE_STYLE[e.kind];
    if (dist > st.range || t.voiceCd > 0 || this.rnd() > chance) return;
    const prio = (e.kind === 'boss' ? 3 : e.kind === 'miniboss' ? 2 : 0) + (cat === 'spot' ? 1 : 0);
    if (this.voiceGap > 0 && prio < 3) return;
    const list = LINES[e.kind][cat];
    // walk through each list in a shuffled-ish order so the same line doesn't come twice in a row
    const key = `${e.kind}:${cat}`, i = ((this.lineIx.get(key) ?? Math.floor(this.rnd() * list.length)) + 1) % list.length;
    const text = list[i];
    const vol = Math.max(0.15, 1 - dist / st.range) ;
    if (!this.sink.say(e.kind, e.name, text, { x: e.pos.x, y: e.pos.y + 1.7 * e.type.scale, z: e.pos.z }, vol, prio)) return;
    this.lineIx.set(key, i);
    t.voiceCd = cat === 'hurt' ? 6 : 8;
    this.voiceGap = 1.6;
    this.log.push({ kind: e.kind, cat, text });
  }
}
