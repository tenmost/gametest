// PURGE (v1.215.0, Dainis: "the more you store, the sooner they come"): once a base exists (a foundation), a meter
// fills up — faster the more materials sit in material boxes and the bigger the base. When it is full a wave of
// raiders spawns out of sight round the base; they always know where the players are and smash their way in
// (EnemySystem siege). Pure simulation; online guests only get the meter (`pg` in the snapshot) and the events.
import { pieceCentre, BUILD } from './building';
import { v3, type V3 } from './math';
import type { World } from './World';
import type { EnemyKind } from './ai/enemyConfig';

export const PURGE = {
  /** meter points per second: base + per stored material + per built piece (meter is full at 100) */
  base: 0.12, perMat: 0.0012, perPiece: 0.004, /** v1.243.0: never sooner than ~5 min (big bases get HARDER raids instead) */ maxRate: 0.33,
  /** raiders in the smallest raid */
  wave: 3,
  /** v1.243.0 RAID LEVELS (Dainis: "the bigger the base, the bigger the purge — make levels"): base size = built pieces +
   *  stored materials / `matPer`; the level is the last row whose `size` is reached. n = raiders, bandits / elites among
   *  them (the rest are scavengers), hp = health multiplier. */
  matPer: 10,
  levels: [
    { size: 0, n: 3, bandits: 1, elites: 0, hp: 1 },
    { size: 20, n: 4, bandits: 2, elites: 0, hp: 1 },
    { size: 45, n: 5, bandits: 2, elites: 1, hp: 1.1 },
    { size: 80, n: 6, bandits: 3, elites: 1, hp: 1.2 },
    { size: 125, n: 8, bandits: 4, elites: 2, hp: 1.35 },
    { size: 180, n: 10, bandits: 5, elites: 3, hp: 1.5 },
  ],
  /** spawn ring round the base (m) and how far from any player they must appear */
  ringMin: 30, ringMax: 44, clearOfPlayers: 22,
  /** no new meter while a wave is still alive (they must be beaten first) */
  holdWhileAlive: true,
  /** v1.221.2: a raider that gets no closer to the base for this long is moved to a new spot nearer the base (stuck on scenery) */
  stuckAfter: 30, nearMin: 18, nearMax: 28, nearClear: 14,
};

export class PurgeSystem {
  meter = 0;
  waves = 0;
  /** ids of raiders still alive */
  raiders = new Set<number>();
  /** v1.221.2 stuck watch: raider id → [closest distance to the base so far, seconds since it last got closer] */
  private prog = new Map<number, [number, number]>();
  constructor(private w: World) {}

  /** v1.223.0 (Dainis: "the timer hits 0 and resets, nobody comes"): raiders must stand somewhere that is joined to the
   *  open map. Before, the spot had to reach the base CENTRE — a base closed in by walls has no way in, so every spot
   *  failed and the meter fell back to 85 for ever. Now the reference is a point on the main road. */
  private hubPt: V3 | null = null;
  private hub(b: V3): V3 {
    if (!this.hubPt) {
      const nav = this.w.ai.nav, road = this.w.map.roads?.[0]?.pts ?? [];
      for (const q of road) { const at = nav.nearestWalkable(q[0], q[1], 6); if (at) { this.hubPt = at; break; } }
    }
    return this.hubPt ?? this.w.ai.nav.nearestWalkable(b.x, b.z, 8) ?? b;
  }

  /** Base centre (average of the foundations) or null when nothing is built. */
  base(): V3 | null {
    let n = 0, x = 0, z = 0;
    for (const pc of this.w.build.pieces.values()) if (pc.k === 'found') { const c = pieceCentre(pc); x += c.x; z += c.z; n++; }
    return n ? v3(x / n, 0, z / n) : null;
  }
  stored() {
    let n = 0;
    for (const pc of this.w.build.pieces.values()) if (pc.k === 'matbox') for (const st of pc.items ?? []) if (st) n += st.qty;
    return n;
  }
  rate() {
    if (!this.base()) return 0;
    const P = PURGE;
    return Math.min(P.maxRate, P.base + this.stored() * P.perMat + this.w.build.pieces.size * P.perPiece);
  }
  /** Base size that decides the raid level. */
  size() { return this.base() ? this.w.build.pieces.size + this.stored() / PURGE.matPer : 0; }
  /** Raid level 1..levels.length (also right on online guests: it only needs the built pieces). */
  level() { const s = this.size(); let l = 1; PURGE.levels.forEach((x, i) => { if (s >= x.size) l = i + 1; }); return l; }
  /** Raiders still alive (online guests have no `raiders` set: counted from the enemies). */
  alive() { let n = 0; for (const e of this.w.ai.enemies) if (e.raider && e.state !== 'dead') n++; return n; }
  /** Seconds until the next wave at the current rate (null = no base / wave still on). */
  eta() { const r = this.rate(); return r > 0 && !this.raiders.size ? (100 - this.meter) / r : null; }

  step(dt: number) {
    if (this.w.map.dungeon) return;
    const had = this.raiders.size;
    for (const id of [...this.raiders]) { const e = this.w.ai.byId(id); if (!e || e.state === 'dead') this.raiders.delete(id); }
    if (had && !this.raiders.size && [...this.w.players.values()].some((p) => p.status === 'alive')) this.w.pushEvent({ type: 'purgeHeld' }); // v1.219.0
    if (this.raiders.size) this.unstick(dt);
    if (PURGE.holdWhileAlive && this.raiders.size) return;
    if (![...this.w.players.values()].some((p) => p.status === 'alive')) return; // v1.243.0: nobody on the map (all in a dungeon / gone) = no raid
    const r = this.rate();
    if (r <= 0) return;
    this.meter = Math.min(100, this.meter + r * dt);
    if (this.meter >= 100) this.wave();
  }

  /** v1.221.2 (Dainis: "the raiders never came"): a raider that hasn't got closer to the base for a while is caught on
   *  scenery somewhere — put it on a free spot nearer the base (still out of the players' sight). */
  private unstick(dt: number) {
    const b = this.base();
    if (!b) return;
    for (const id of this.raiders) {
      const e = this.w.ai.byId(id);
      if (!e || e.state === 'dead') { this.prog.delete(id); continue; }
      const d = Math.hypot(e.pos.x - b.x, e.pos.z - b.z), pr = this.prog.get(id) ?? [d, 0];
      if (d < pr[0] - 1) { pr[0] = d; pr[1] = 0; } else pr[1] += dt;
      this.prog.set(id, pr);
      if (pr[1] < PURGE.stuckAfter || d < 12) continue;
      const at = this.spot(b, PURGE.nearMin, PURGE.nearMax, PURGE.nearClear, id);
      if (at) { e.pos = at; e.prevPos = { ...at } as any; e.vel = v3(); (e as any).path = null; this.prog.set(id, [Math.hypot(at.x - b.x, at.z - b.z), 0]); }
      else pr[1] = PURGE.stuckAfter * 0.5; // nowhere free right now: try again a bit later
    }
  }
  /** A free walkable spot on a ring round the base, connected to it and away from every player. */
  private spot(b: V3, r0: number, r1: number, clear: number, seed: number): V3 | null {
    const nav = this.w.ai.nav, alive = [...this.w.players.values()].filter((p) => p.status === 'alive');
    const hw = this.w.map.size.w / 2 - 3, hd = this.w.map.size.d / 2 - 3, goal = this.hub(b);
    for (let t = 0; t < 40; t++) {
      const a = seed * 1.7 + t * 2.39996, r = r0 + ((t * 7 + seed) % 10) / 10 * (r1 - r0);
      const at = v3(b.x + Math.cos(a) * r, 0, b.z + Math.sin(a) * r);
      if (Math.abs(at.x) > hw || Math.abs(at.z) > hd) continue;
      if (!nav.walkableAt(at.x, at.z) || !nav.connected(at, goal)) continue;
      if (alive.some((p) => Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < clear)) continue;
      return at;
    }
    return null;
  }

  /** Send the raiders now. */
  wave() {
    const b = this.base();
    if (!b) return;
    this.meter = 0; this.waves++;
    const P = PURGE, level = this.level(), L = P.levels[level - 1];
    const kinds: EnemyKind[] = [];
    for (let i = 0; i < L.n; i++) kinds.push(i < L.elites ? 'elite' : i < L.elites + L.bandits ? 'bandit' : 'scavenger');
    const send = (k: number, at: V3) => { const e = this.w.ai.spawnRaider(kinds[k], at); e.hp = e.maxHp = Math.round(e.maxHp * L.hp); this.raiders.add(e.id); made++; };
    const alive = [...this.w.players.values()].filter((p) => p.status === 'alive');
    const nav = this.w.ai.nav;
    let made = 0;
    const goal = this.hub(b), hw = this.w.map.size.w / 2 - 3, hd = this.w.map.size.d / 2 - 3;
    // first the normal ring; if that finds nobody a spot, a wider ring with a smaller gap to the players
    for (const [r0, r1, clear] of [[P.ringMin, P.ringMax, P.clearOfPlayers], [P.ringMin, P.ringMax + 30, 16]] as const) {
      for (let k = made; k < kinds.length; k++) {
        for (let tries = 0; tries < 60; tries++) {
          const a = (k / kinds.length) * Math.PI * 2 + (tries * 2.39996), rr = r0 + ((tries * 7 + k * 3) % 10) / 10 * (r1 - r0);
          const at = v3(b.x + Math.cos(a) * rr, 0, b.z + Math.sin(a) * rr);
          if (Math.abs(at.x) > hw || Math.abs(at.z) > hd) continue;
          if (!nav.walkableAt(at.x, at.z) || !nav.connected(at, goal)) continue;
          if (alive.some((p) => Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < clear)) continue;
          send(k, at);
          break;
        }
      }
      if (made) break;
    }
    // last resort: points along the roads, out of the players' sight, joined to the open map
    if (!made) {
      const pts = (this.w.map.roads ?? []).flatMap((r) => r.pts).sort((p1, p2) => Math.hypot(p1[0] - b.x, p1[1] - b.z) - Math.hypot(p2[0] - b.x, p2[1] - b.z));
      for (const q of pts) {
        if (made >= kinds.length) break;
        const at = nav.nearestWalkable(q[0], q[1], 6);
        if (!at || !nav.connected(at, goal)) continue;
        if (alive.some((p) => Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < 25)) continue;
        for (let k = made; k < kinds.length && made < kinds.length; k++) {
          send(k, v3(at.x + (k % 3) * 1.2, 0, at.z + Math.floor(k / 3) * 1.2));
        }
      }
    }
    if (!made) { console.warn('[purge] no spot for raiders round', b); this.meter = 85; this.waves--; return; } // v1.221.2: nowhere to send them from right now: try again soon, no false alarm
    this.w.pushEvent({ type: 'purge', count: made, x: b.x, z: b.z, wave: this.waves, level });
  }
}
void BUILD;
