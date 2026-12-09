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
  base: 0.12, perMat: 0.0012, perPiece: 0.004, maxRate: 0.6,
  /** raiders per wave: base + 1 per `matStep` stored + 1 per `pieceStep` pieces, at most `max` */
  wave: 3, matStep: 80, pieceStep: 25, max: 8,
  /** spawn ring round the base (m) and how far from any player they must appear */
  ringMin: 30, ringMax: 44, clearOfPlayers: 22,
  /** no new meter while a wave is still alive (they must be beaten first) */
  holdWhileAlive: true,
};

export class PurgeSystem {
  meter = 0;
  waves = 0;
  /** ids of raiders still alive */
  raiders = new Set<number>();
  constructor(private w: World) {}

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
  /** Seconds until the next wave at the current rate (null = no base / wave still on). */
  eta() { const r = this.rate(); return r > 0 && !this.raiders.size ? (100 - this.meter) / r : null; }

  step(dt: number) {
    if (this.w.map.dungeon) return;
    const had = this.raiders.size;
    for (const id of [...this.raiders]) { const e = this.w.ai.byId(id); if (!e || e.state === 'dead') this.raiders.delete(id); }
    if (had && !this.raiders.size && [...this.w.players.values()].some((p) => p.status === 'alive')) this.w.pushEvent({ type: 'purgeHeld' }); // v1.219.0
    if (PURGE.holdWhileAlive && this.raiders.size) return;
    const r = this.rate();
    if (r <= 0) return;
    this.meter = Math.min(100, this.meter + r * dt);
    if (this.meter >= 100) this.wave();
  }

  /** Send the raiders now. */
  wave() {
    const b = this.base();
    if (!b) return;
    this.meter = 0; this.waves++;
    const P = PURGE, pieces = this.w.build.pieces.size;
    const n = Math.min(P.max, P.wave + Math.floor(this.stored() / P.matStep) + Math.floor(pieces / P.pieceStep) + Math.floor(this.waves / 3));
    const kinds: EnemyKind[] = [];
    for (let i = 0; i < n; i++) kinds.push(i === n - 1 && n >= 6 ? 'elite' : i % 3 === 2 ? 'bandit' : 'scavenger');
    const alive = [...this.w.players.values()].filter((p) => p.status === 'alive');
    const nav = this.w.ai.nav;
    let made = 0;
    for (let k = 0; k < kinds.length; k++) {
      for (let tries = 0; tries < 40; tries++) {
        const a = (k / kinds.length) * Math.PI * 2 + (tries * 2.39996), rr = P.ringMin + ((tries * 7 + k * 3) % 10) / 10 * (P.ringMax - P.ringMin);
        const at = v3(b.x + Math.cos(a) * rr, 0, b.z + Math.sin(a) * rr);
        const hw = this.w.map.size.w / 2 - 3, hd = this.w.map.size.d / 2 - 3;
        if (Math.abs(at.x) > hw || Math.abs(at.z) > hd) continue;
        if (!nav.walkableAt(at.x, at.z) || !nav.connected(at, nav.nearestWalkable(b.x, b.z, 8) ?? b)) continue;
        if (alive.some((p) => Math.hypot(p.pos.x - at.x, p.pos.z - at.z) < P.clearOfPlayers)) continue;
        const e = this.w.ai.spawnRaider(kinds[k], at);
        this.raiders.add(e.id); made++;
        break;
      }
    }
    this.w.pushEvent({ type: 'purge', count: made, x: b.x, z: b.z, wave: this.waves });
  }
}
void BUILD;
