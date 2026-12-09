// Enemy AI framework: perception (sight + hearing), state machine, navigation, attacks, territory, loot.
// Pure simulation (no rendering). Runs inside World.step at a fixed rate with distance-based LOD.
import { DEFENCE, isFurn, type Piece, pieceBoxes, pieceCentre } from '../building';
import { LOCK_BOSS } from '../locks';
const RAID_GOALS: string[] = ['bench', 'matbox', 'weapbox', 'armcab', 'ammobox'];
import { type ArmorSlots, applyArmor, type HitZone } from '../armor';
import { ITEMS, type ItemStack, newStack } from '../items';
import { rollFromSource, rollItem, rollRarity } from '../itemGen';
import { LOOT_MIX, ENEMY_DROPS, FOREMAN_DROPS, DRAIN_DROPS, FROST_DROPS, LOOT_SOURCES } from '../lootConfig';
import type { DamageKind } from '../armor';
import { type V3, copy, segBox, v3 } from '../math';
import { moveBody } from '../physics';
import { type Rng, makeRng } from '../rng';
import type { PlayerState, World } from '../World';
import { BOLAS, RAID } from '../config';
import { AI_LOD, type AttackDef, BOLAS_ATTACK, BOSS_AI, BOSS_SCALE, BOSS_TUNING, NPC_GUN, ENEMY_SPAWN, GUARD_GEAR, ENEMY_TYPES, type EnemyKind, type EnemyType, TERRITORY, preferredRange, weaponAttack } from './enemyConfig';
import { navFor, type NavGrid } from './nav';
import { inTerritory, type Territory } from '../mapData';
import { SEWERS } from '../sewers';
import { FREEZER } from '../freezer';

export type AIState = 'guard' | 'patrol' | 'investigate' | 'chase' | 'search' | 'return' | 'retreat' | 'dead';
export interface EnemyAttack { def: AttackDef; phase: 'windup' | 'active' | 'recovery'; t: number; aim: V3; dir: V3; hitDone: boolean; shotsLeft: number; shotT: number }
/** v1.214.0: how hard enemies hit player-built pieces: melee damage × mult (at least min); bosses ×boss. */
export const SIEGE = { mult: 2.5, min: 25, boss: 2 };

export interface Enemy {
  id: number; kind: EnemyKind; type: EnemyType; name: string;
  pos: V3; prevPos: V3; vel: V3; yaw: number;
  hp: number; maxHp: number; armor: ArmorSlots;
  home: V3; homeYaw: number; route: V3[]; routeI: number; pauseT: number;
  territory: Territory | null; area: string;
  state: AIState; stateT: number;
  target: number | null; awareness: number; lastKnown: V3 | null; lastSeen: number; seesTarget: boolean;
  investigate: V3 | null; lookT: number;
  path: V3[]; pathI: number; pathGoal: V3 | null; stuckT: number; lastPos: V3; stuckN?: number;
  /** v1.214.0: the player-built piece it is smashing its way through */
  siege?: number | null;
  /** v1.215.0: sent by the purge (hunts players, no leash) */
  raider?: boolean;
  /** v1.217.0: raider re-thinks which base piece to go for every ~0.75 s. */
  raidT?: number;
  raidOn?: boolean;
  attack: EnemyAttack | null; cds: Record<string, number>;
  stunT: number; lastHurt: number; cover: V3 | null;
  thinkAcc: number; lod: 'near' | 'mid' | 'far';
  loot: ItemStack[]; weapon: ItemStack | null; bodyId: number | null; engaged: boolean; wornDrop: number;
  /** v1.234.0: boss health already scaled to the players in this fight (count locked). */
  scaled?: number;
  /** v1.238.0 rifle gunners: rounds left in the magazine; the first burst of each fight is a warning */
  gunMag?: number; warned?: boolean;
  /** v1.239.0 boss brains (BOSS_AI): who hurt it (time-stamped), rage, guards called, mini-boss rifle */
  hurtLog?: { p: number; d: number; t: number }[]; rage?: boolean; called?: boolean; rifle?: AttackDef; tdT?: number;
  /** Per-slot drop chance of the gear in use (overrides wornDrop) — The Foreman's exclusive set. */
  dropChance?: { weapon: number; helmet: number; armor: number };
  /** Attacks this enemy can make: its weapon's attack first, then category specials. */
  attacks: AttackDef[]; prefRange: [number, number] | null;
  reactUntil: number; // no attacks before this time (reaction after spotting)
  noFireUntil: number; // line of fire was blocked: reposition until this time
  firingSpot: V3 | null; strafeDir: number; strafeT: number;
  /** Sentry on a raised post (guard tower): never moves, only turns and shoots. */
  post?: boolean;
  /** Named enemy for tasks (e.g. 'mechanic', 'commander'). */
  tag?: string;
  /** Bolas (v1.181.0): seconds left tangled (slowed), and how many it still carries to throw. */
  tangleT?: number; bolas?: number;
  /** v1.219.0: standing on a spike trap (seconds left of the slow) */
  spikeT?: number;
  /** v1.196.0 (tasks): the last hit a player gave it (weapon class, head, distance) and how each player hit it. */
  lastHit?: { w?: string; head?: boolean; dist?: number }; hitBy?: Record<number, 'm' | 'r' | 'x'>;
}

const ZONE_MUL: Record<HitZone, number> = { head: 2.2, body: 1, legs: 0.65 };
const EYE = 1.6;
const d2 = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const angleTo = (from: V3, to: V3) => Math.atan2(to.x - from.x, to.z - from.z);
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export class EnemySystem {
  enemies: Enemy[] = [];
  nav: NavGrid;
  private pathsThisTick = 0;
  /** v1.184.0 (Dainis: "dungeons must be hard"): once one dungeon enemy goes after a player, the alarm is up — every
   *  enemy there (boss too) leaves its post and hunts that player down, always knowing where they are. */
  hunt: number | null = null;
  stats = { thinks: 0, losChecks: 0, paths: 0 };

  constructor(private w: World, private rng: Rng) {
    this.nav = navFor(w.map, w.grid, ENEMY_SPAWN.extractMargin);
  }

  byId(id: number) { return this.enemies.find((e) => e.id === id); }
  isEnemy(id: number) { return this.enemies.some((e) => e.id === id); }
  scaleOf(e: Enemy) { return e.type.scale; }
  height(e: Enemy) { return 1.8 * e.type.scale; }

  // ------------------------------------------------------------------ spawning
  spawnAll(newId: () => number) { this.spawnInner(newId); this.toughen(); this.armGunners(); }
  private spawnInner(newId: () => number) {
    const m = this.w.map, r = this.rng;
    if (m.dungeon && m.factory) return this.spawnFactory(newId);
    if (m.dungeon && m.sewers) return this.spawnSewers(newId);
    if (m.dungeon && m.freezer) return this.spawnFreezer(newId);
    const spawns = m.spawns.map((s) => s.pos);
    const okSpot = (p: V3) => spawns.every((s) => d2(s, p) >= ENEMY_SPAWN.minDistFromPlayerSpawn) && this.nav.walkableAt(p.x, p.z);
    // A spot must be reachable on foot from the anchor (walls between them = different room) and pass `extra`.
    const place = (anchor: V3, jitter: number, extra: (p: V3) => boolean = () => true): V3 | null => {
      const home = this.nav.nearestWalkable(anchor.x, anchor.z, 8);
      if (!home) return null;
      const ok = (c: V3 | null): c is V3 => !!c && okSpot(c) && extra(c) && this.nav.connected(home, c);
      for (let t = 0; t < 12; t++) {
        const a = r.next() * Math.PI * 2, rr = r.next() * jitter;
        const c = this.nav.nearestWalkable(anchor.x + Math.sin(a) * rr, anchor.z + Math.cos(a) * rr, 5);
        if (ok(c)) return c;
      }
      return ok(home) ? home : null;
    };
    const market = m.territories.market;
    const inChamber = (p: V3) => inTerritory(market, p);
    const of = (k: string) => m.aiAnchors.filter((a) => a.kind === k);
    // Scavengers: spread over the map, each patrolling between its anchor and two others.
    // Fill the wanted count, cycling through the (shuffled) anchors if a random spot doesn't work out.
    const fill = (anchors: typeof m.aiAnchors, want: number, jitter: number, make: (a: (typeof m.aiAnchors)[0], p: V3) => void) => {
      let made = 0;
      for (let t = 0; t < anchors.length * 3 && made < want; t++) {
        const a = anchors[t % anchors.length];
        const p = place(a.pos, t < anchors.length ? jitter : jitter * 1.6);
        if (!p || this.enemies.some((e) => d2(e.pos, p) < 2)) continue;
        make(a, p); made++;
      }
    };
    const out = ENEMY_SPAWN.outdoors;
    const scav = out ? r.shuffle(of('scavenger').filter((a) => a.area !== 'crash' && a.area !== 'garage' && a.area !== 'military' && a.area !== 'construction')) : [];
    fill(scav, ENEMY_SPAWN.scavengers, 7, (a, p) => {
      const others = r.shuffle(scav.filter((b) => b !== a && d2(b.pos, a.pos) < 70).slice()).slice(0, 2).map((b) => this.nav.nearestWalkable(b.pos.x, b.pos.z, 6)).filter(Boolean) as V3[];
      this.add(newId(), 'scavenger', p, a.area, [p, ...others], null);
    });
    // Bandits: around side buildings, short loops near their building.
    const bandit = (a: (typeof m.aiAnchors)[0], p: V3) => {
      const loop = [0, 1, 2].map(() => place(a.pos, 9, (q) => !inChamber(q))).filter(Boolean) as V3[];
      this.add(newId(), 'bandit', p, a.area, [p, ...loop], null);
    };
    if (out) fill(r.shuffle(of('bandit').filter((a) => a.area !== 'storage' && a.area !== 'garage' && a.area !== 'military' && a.area !== 'tower')), ENEMY_SPAWN.bandits, 5, bandit);
    // Elite guards: inside the sealed boss chamber, bound to it.
    r.shuffle(of('elite').slice()).slice(0, ENEMY_SPAWN.elites).forEach((a) => {
      const p = place(a.pos, 2.5, inChamber); if (!p) return;
      this.add(newId(), 'elite', p, 'market', [], market);
    });
    for (const a of out ? of('miniboss') : []) {
      const chance = (ENEMY_SPAWN.minibossChance as Record<string, number>)[a.area] ?? 0;
      if (r.next() >= chance) continue;
      const t = m.territories[a.area];
      const p = place(a.pos, 2, (q) => inTerritory(t, q)); if (!p) continue;
      this.add(newId(), 'miniboss', p, a.area, [], { center: t.center, radius: TERRITORY.minibossRadius });
    }
    for (const a of of('boss')) {
      if (r.next() >= ENEMY_SPAWN.bossChance) continue;
      const p = place(a.pos, 1.5, inChamber); if (!p) continue;
      this.add(newId(), 'boss', p, 'market', [], market).tag = 'butcher';
    }
    // Warehouse restricted storage: its own bandits (spawned last so the rest of the raid's random layout is unchanged).
    fill(of('bandit').filter((a) => a.area === 'storage'), ENEMY_SPAWN.storageBandits, 3, bandit);
    // UFO crash site: scavengers picking through the FBI camp, staying inside the cordon (spawned last too).
    const ct = m.territories.crash, crash = of('scavenger').filter((a) => a.area === 'crash');
    if (ct) fill(crash, ENEMY_SPAWN.crashScavengers, 2.5, (a, p) => {
      const others = crash.filter((b) => b !== a).map((b) => this.nav.nearestWalkable(b.pos.x, b.pos.z, 4)).filter(Boolean) as V3[];
      this.add(newId(), 'scavenger', p, 'crash', [p, ...r.shuffle(others).slice(0, 2)], ct);
    });
    // Repair garage (area 4): scavengers in the hall and the yard (spawned last too).
    const gt = m.territories.garage, gar = of('scavenger').filter((a) => a.area === 'garage');
    if (gt) fill(gar, ENEMY_SPAWN.garageScavengers, 2, (a, p) => {
      const others = gar.filter((b) => b !== a).map((b) => this.nav.nearestWalkable(b.pos.x, b.pos.z, 4)).filter(Boolean) as V3[];
      this.add(newId(), 'scavenger', p, 'garage', [p, ...r.shuffle(others).slice(0, 2)], gt);
    });
    // ... its boss, The Mechanic (a Brute: wide sweeps + charges), and a few guards standing watch.
    if (gt && ENEMY_SPAWN.garageBoss) for (const a of of('miniboss').filter((x) => x.area === 'garage')) {
      const p = place(a.pos, 1.5, (q) => inTerritory(gt, q)); if (!p) continue;
      const e = this.add(newId(), 'miniboss', p, 'garage', [], gt); e.name = 'The Mechanic'; e.tag = 'mechanic';
    }
    if (gt) fill(of('bandit').filter((a) => a.area === 'garage'), ENEMY_SPAWN.garageGuards, 1.5, (a, p) => { this.add(newId(), 'bandit', p, 'garage', [], gt); });
    // Military outpost (north-west corner): armed guards patrolling the yard + a sentry on each tower platform who
    // holds his spot and shoots (always a ranged weapon). Spawned last so the rest of the raid's layout is unchanged.
    const mt = m.territories.military;
    if (mt) fill(of('bandit').filter((a) => a.area === 'military'), ENEMY_SPAWN.militaryGuards, 2, (a, p) => {
      const loop = [0, 1].map(() => place(a.pos, 8, (q) => inTerritory(mt, q))).filter(Boolean) as V3[];
      this.add(newId(), 'bandit', p, 'military', [p, ...loop], mt);
    });
    if (mt) for (const a of of('bandit').filter((x) => x.area === 'tower').slice(0, ENEMY_SPAWN.militarySentries)) {
      const e = this.add(newId(), 'bandit', copy(a.pos), 'military', [], null);
      e.post = true; e.name = 'Tower sentry';
      { r.next(); const w = rollItem(NPC_GUN.sentry.def, NPC_GUN.sentry.rarity, r); w.mag = ITEMS[w.def].gun!.mag; w.dur = Math.round(w.stats!.durability * 0.8); this.equipWeapon(e, w); e.loot.push({ def: 'rounds_hp', qty: r.int(4, 8) }); } // v1.240.0 sniper
    }
    // Construction site (v1.123.0): scavengers picking through the yard and the unfinished building (spawned last).
    const kt = m.territories.construction, con = of('scavenger').filter((a) => a.area === 'construction');
    if (kt) fill(con, ENEMY_SPAWN.constructionScavengers, 2, (a, p) => {
      const others = con.filter((b) => b !== a).map((b) => this.nav.nearestWalkable(b.pos.x, b.pos.z, 4)).filter(Boolean) as V3[];
      this.add(newId(), 'scavenger', p, 'construction', [p, ...r.shuffle(others).slice(0, 2)], kt);
    });
    // Military base mini-boss, The Commander (v1.158.0, tasks): spawned last so the rest of the raid's layout is unchanged.
    if (mt && ENEMY_SPAWN.militaryBoss) for (const a of of('miniboss').filter((x) => x.area === 'military')) {
      const p = place(a.pos, 1.5, (q) => inTerritory(mt, q)); if (!p) continue;
      const e = this.add(newId(), 'miniboss', p, 'military', [], mt); e.name = 'The Commander'; e.tag = 'commander';
    }
    this.spawnPatrols(newId);
    this.spawnLocked(newId);
  }

  /** v1.219.0 LOCKED PLACES: a mini-boss behind each locked barrier (the garage keeps The Mechanic) + guards.
   *  Spawned last, with no random draws, so every earlier spot stays the same. */
  private spawnLocked(newId: () => number) {
    const m = this.w.map;
    for (const [place, b] of Object.entries(LOCK_BOSS) as [keyof typeof LOCK_BOSS, (typeof LOCK_BOSS)[keyof typeof LOCK_BOSS]][]) {
      const t = m.territories[place === 'petrol' ? 'petrolshop' : 'depot1'];
      if (!t) continue;
      const p = this.nav.nearestWalkable(b.x, b.z, 2); if (!p) continue;
      const e = this.add(newId(), 'miniboss', p, place, [], t); e.name = b.name; e.tag = b.tag;
      for (const [gx, gz] of b.guards) { const q = this.nav.nearestWalkable(gx, gz, 2); if (q) this.add(newId(), 'bandit', q, place, [], t); }
    }
  }

  /** v1.180.0 ROAD PATROLS: pairs walking along the district roads (there and back), chasing you a little way off
   *  the road (Territory.pursue). Spawned last so every earlier spot stays the same. */
  private spawnPatrols(newId: () => number) {
    const m = this.w.map, rd = m.district?.road;
    if (!rd || !ENEMY_SPAWN.roadPatrols.length) return;
    const W = rd.centre[1][0], E = rd.centre[3][0], F = rd.centre[2][1], N = rd.centre[0][1];
    const NB = rd.branches[0] ?? [[E, N], [E, 48], [-7.4, 48]];
    const nz = NB[1][1], nx = NB[2][0] + 8;
    // there-and-back routes (1.6 m off the centre line, on the right-hand lane)
    const routes: [number, number][][] = [
      [[-30, F - 1.6], [-12, F - 1.6], [10, F - 1.6], [30, F - 1.6], [10, F + 1.6], [-12, F + 1.6]], // front road
      [[E + 1.6, F + 12], [E + 1.6, -20], [E + 1.6, N + 8], [E + 1.6, 30], [E - 1.6, nz - 1.6], [20, nz - 1.6], [nx, nz + 1.6], [20, nz + 1.6], [E - 1.6, 30], [E - 1.6, -20]], // east road + north branch
      [[W - 1.6, F + 12], [W - 1.6, -25], [W - 1.6, N - 6], [W - 18, N - 1.6], [W - 18, N + 1.6], [W + 1.6, N + 1.6], [W + 1.6, -25]], // west road
    ];
    const r = this.rng, spawns = m.spawns.map((s) => s.pos);
    ENEMY_SPAWN.roadPatrols.slice(0, routes.length).forEach((kinds, i) => {
      const pts = routes[i].map(([x, z]) => this.nav.nearestWalkable(x, z, 4)).filter(Boolean) as V3[];
      if (pts.length < 2) return;
      // start at the waypoint farthest from every player spawn
      let s0 = 0, best = -1;
      pts.forEach((p, k) => { const d = Math.min(...spawns.map((s) => d2(s, p))); if (d > best) { best = d; s0 = k; } });
      if (best < ENEMY_SPAWN.minDistFromPlayerSpawn) return;
      const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z), pad = 6;
      const rect = { min: v3(Math.min(...xs) - pad, 0, Math.min(...zs) - pad), max: v3(Math.max(...xs) + pad, 0, Math.max(...zs) + pad) };
      const terr: Territory = { center: v3((rect.min.x + rect.max.x) / 2, 0, (rect.min.z + rect.max.z) / 2), radius: Math.hypot(rect.max.x - rect.min.x, rect.max.z - rect.min.z) / 2, rect, pursue: ENEMY_SPAWN.patrolPursue };
      // join the waypoints with real paths once (round road blocks), so walking a leg never needs a long search
      const rot = [...pts.slice(s0), ...pts.slice(0, s0)], route: V3[] = [];
      for (let k = 0; k < rot.length; k++) {
        const a = rot[k], b = rot[(k + 1) % rot.length];
        route.push(a);
        if (this.nav.lineWalkable(a, b)) continue;
        const path = this.nav.findPath(a, b, 40000);
        if (path) for (let q = 0; q < path.length - 1; q++) route.push(Object.assign(copy(path[q]), { pass: true })); // walk-through points: no pause
      }
      kinds.forEach((k, j) => {
        const p = j === 0 ? route[0] : this.nav.nearestWalkable(route[0].x + 1.4, route[0].z + 1.4, 3) ?? route[0];
        const e = this.add(newId(), k, copy(p), 'road', route, terr);
        e.name = k === 'bandit' ? 'Road bandit' : 'Road scavenger';
        if (j > 0) e.pauseT = 1.2 + r.next(); // the second one trails a little behind
      });
    });
  }

  /** The Abandoned Factory (v1.162.0): five guards on their rounds + The Foreman in his furnace room. */
  private spawnFactory(newId: () => number) {
    const m = this.w.map, f = m.factory!, dg = m.dungeon!;
    const hall = m.territories.factory, boss = m.territories.foreman;
    const at = (x: number, z: number) => this.nav.nearestWalkable(x, z, 4) ?? v3(x, 0, z);
    for (const g of f.guards) {
      const p = at(g.x, g.z), route = g.route.map(([x, z]) => at(x, z));
      const e = this.add(newId(), g.kind, p, 'factory', route.length > 1 ? route : [p], hall);
      e.tag = dg.guardTag; e.name = g.kind === 'bandit' ? 'Factory guard' : 'Factory worker';
    }
    const e = this.add(newId(), 'miniboss', at(f.boss.x, f.boss.z), 'factory', [], hall); void boss;
    e.name = 'The Foreman'; e.tag = dg.bossTag;
    // v1.164.0: his own exclusive set — he fights with the hammer and wears the armour + helmet; the SAME rolled
    // items drop (hammer always, armour/helmet by FOREMAN_DROPS chance). Nothing else ever generates them.
    const r = this.rng, rar = () => rollRarity(FOREMAN_DROPS.rarity, r);
    for (const [slot, def] of [['helmet', 'foreman_helmet'], ['armor', 'foreman_armor']] as const) {
      const st = rollItem(def, rar(), r);
      st.dur = Math.round(st.stats!.durability * (ENEMY_SPAWN.wornArmorDurability[0] + r.next() * (ENEMY_SPAWN.wornArmorDurability[1] - ENEMY_SPAWN.wornArmorDurability[0])));
      e.armor[slot] = st;
    }
    const hammer = rollItem('factory_hammer', rar(), r);
    hammer.dur = Math.round(hammer.stats!.durability * (0.6 + r.next() * 0.4));
    this.equipWeapon(e, hammer);
    e.dropChance = { weapon: FOREMAN_DROPS.hammer, helmet: FOREMAN_DROPS.helmet, armor: FOREMAN_DROPS.armor };
  }

  /** The Abandoned Sewers (v1.165.0): guards in every tunnel + The Drainkeeper (The Foreman's brother) in the
   *  cistern chamber. Counts / health come from SEWERS (balancing knobs). */
  private spawnSewers(newId: () => number) {
    const m = this.w.map, s = m.sewers!, dg = m.dungeon!;
    const tun = m.territories.sewers, boss = m.territories.drainkeeper;
    const at = (x: number, z: number) => this.nav.nearestWalkable(x, z, 4) ?? v3(x, 0, z);
    const NAME = { scavenger: 'Sewer rat', bandit: 'Sewer thug', elite: 'Drain warden' } as const;
    for (const g of s.guards.slice(0, Math.max(0, Math.min(s.guards.length, SEWERS.guards)))) {
      const p = at(g.x, g.z), route = g.route.map(([x, z]) => at(x, z));
      const e = this.add(newId(), g.kind, p, 'sewers', route.length > 1 ? route : [p], tun);
      e.tag = dg.guardTag; e.name = NAME[g.kind];
      e.hp = e.maxHp = Math.round(e.maxHp * SEWERS.guardHp);
    }
    const e = this.add(newId(), 'miniboss', at(s.boss.x, s.boss.z), 'sewers', [], boss);
    e.name = 'The Drainkeeper'; e.tag = dg.bossTag;
    e.hp = e.maxHp = SEWERS.bossHp;
    // His own exclusive armour + helmet and his brother's hammer (same rolled items drop, by DRAIN_DROPS chance).
    const r = this.rng, rar = () => rollRarity(DRAIN_DROPS.rarity, r);
    for (const [slot, def] of [['helmet', 'drain_helmet'], ['armor', 'drain_armor']] as const) {
      const st = rollItem(def, rar(), r);
      st.dur = Math.round(st.stats!.durability * (ENEMY_SPAWN.wornArmorDurability[0] + r.next() * (ENEMY_SPAWN.wornArmorDurability[1] - ENEMY_SPAWN.wornArmorDurability[0])));
      e.armor[slot] = st;
    }
    const hammer = rollItem('factory_hammer', rar(), r);
    hammer.dur = Math.round(hammer.stats!.durability * (0.6 + r.next() * 0.4));
    this.equipWeapon(e, hammer);
    e.dropChance = { weapon: DRAIN_DROPS.hammer, helmet: DRAIN_DROPS.helmet, armor: DRAIN_DROPS.armor };
  }

  /** The Abandoned Freezer (v1.175.0): five guards behind / between the meat rows + The Butcher at the back.
   *  He is a bigger, heavier, slower Brute with his own type (size / health / speed / damage from FREEZER). */
  private spawnFreezer(newId: () => number) {
    const m = this.w.map, f = m.freezer!, dg = m.dungeon!;
    const room = m.territories.freezer, bossT = m.territories.butcher;
    const at = (x: number, z: number) => this.nav.nearestWalkable(x, z, 3) ?? v3(x, 0, z);
    const NAME = { scavenger: 'Freezer scavenger', bandit: 'Freezer guard', elite: 'Cold-room warden' } as const;
    for (const g of f.guards.slice(0, Math.max(0, Math.min(f.guards.length, FREEZER.guards)))) {
      const p = at(g.x, g.z), route = g.route.map(([x, z]) => at(x, z));
      const e = this.add(newId(), g.kind, p, 'freezer', route.length > 1 ? route : [p], room);
      e.tag = dg.guardTag; e.name = NAME[g.kind];
      e.hp = e.maxHp = Math.round(e.maxHp * FREEZER.guardHp);
      e.yaw = e.homeYaw = Math.PI; // facing the way you come in (south)
    }
    const e = this.add(newId(), 'miniboss', at(f.boss.x, f.boss.z), 'freezer', [], bossT);
    const base = ENEMY_TYPES.miniboss, slam = ENEMY_TYPES.boss.special.find((a) => a.id === 'slam')!;
    const K = FREEZER.bossDamage;
    e.type = {
      ...base, name: FREEZER.bossName, hp: FREEZER.bossHp, scale: FREEZER.bossScale, walk: FREEZER.bossWalk, run: FREEZER.bossRun, leash: 22,
      combat: { ...base.combat, meleeDmg: base.combat.meleeDmg * K, windupMul: base.combat.windupMul * 1.15 },
      special: [
        { ...base.special[0], label: 'Cleaver sweep', damage: Math.round(base.special[0].damage * K), windup: 0.7, range: 2.9 },
        { ...slam, label: 'Frozen stomp', damage: Math.round(slam.damage * K * 0.9), windup: 1.05, cooldown: 4.2 },
      ],
    };
    e.name = FREEZER.bossName; e.tag = dg.bossTag;
    e.hp = e.maxHp = FREEZER.bossHp;
    e.yaw = e.homeYaw = Math.PI;
    // His exclusive frost armour + helmet (same rolled items drop by FROST_DROPS chance), the boss-only cleaver
    // (never drops) and the Ice Pick in his loot (always).
    const r = this.rng, rar = () => { const x = rollRarity(FROST_DROPS.rarity, r); return FROST_DROPS.legendary ? 'legendary' as const : x; };
    for (const [slot, def] of [['helmet', 'frost_helmet'], ['armor', 'frost_armor']] as const) {
      const st = rollItem(def, rar(), r);
      st.dur = Math.round(st.stats!.durability * (ENEMY_SPAWN.wornArmorDurability[0] + r.next() * (ENEMY_SPAWN.wornArmorDurability[1] - ENEMY_SPAWN.wornArmorDurability[0])));
      e.armor[slot] = st;
    }
    const cleaver = rollItem('butcher_cleaver', rar(), r);
    cleaver.dur = Math.round(cleaver.stats!.durability * (0.7 + r.next() * 0.3));
    this.equipWeapon(e, cleaver);
    e.dropChance = { weapon: FROST_DROPS.cleaver, helmet: FROST_DROPS.helmet, armor: FROST_DROPS.armor };
    // v1.199.0: one of the two Legendary pieces always drops (the other by chance).
    if (FROST_DROPS.legendary) e.dropChance[r.next() < 0.5 ? 'helmet' : 'armor'] = 1;
    if (r.next() < FROST_DROPS.icePick) e.loot.push(newStack('ice_pick'));
  }

  /** v1.198.0: a named boss gets its own health and speed (BOSS_TUNING). */
  private tuneBoss(e: Enemy) {
    const t = e.tag ? BOSS_TUNING[e.tag] : undefined;
    if (!t) return;
    e.type = { ...e.type, ...(t.walk ? { walk: t.walk } : {}), ...(t.run ? { run: t.run } : {}) };
    if (t.hp) e.hp = e.maxHp = t.hp;
  }
  /** v1.198.0: guards near bosses / in dungeons wear good armour (GUARD_GEAR). Own random stream (layout unchanged). */
  private armUp(e: Enemy, r: Rng) {
    for (const slot of ['helmet', 'armor'] as const) {
      const cur = e.armor[slot];
      const better = (q: ItemStack | null) => !q || ['common', 'uncommon'].includes(q.rarity ?? 'common') || ITEMS[q.def].material === 'wood';
      if (!better(cur)) continue;
      const def = `${r.next() < GUARD_GEAR.steel ? 'steel' : 'leather'}_${slot === 'helmet' ? 'helmet' : 'armor'}`;
      const st = rollItem(def, rollRarity(GUARD_GEAR.rarity, r), r);
      st.dur = Math.round(st.stats!.durability * (0.75 + r.next() * 0.25));
      e.armor[slot] = st;
    }
  }
  /** v1.238.0: rifles for every elite, the military yard's bandits and 1 in 5 other bandits (NPC_GUN.arm). Own random
   *  stream so the rest of the raid stays the same; they carry a few rounds and sometimes drop the rifle. */
  private armGunners() {
    const r = makeRng((this.w.seed ^ 0x6a2e) >>> 0);
    for (const e of this.enemies) {
      if (e.kind === 'miniboss' && !e.raider) { // only used when it can't reach you
        const g = rollItem(BOSS_AI.rifle.def, BOSS_AI.rifle.rarity, r); g.mag = ITEMS[g.def].gun!.mag;
        e.rifle = { ...weaponAttack(e.type, g, 'miniboss'), id: 'rifle', cooldown: BOSS_AI.rifle.cooldown };
        continue;
      }
      if (e.raider || e.post || (e.kind !== 'bandit' && e.kind !== 'elite')) continue;
      const ch = e.kind === 'elite' ? NPC_GUN.arm.elite : e.area === 'military' ? NPC_GUN.arm.militaryBandit : NPC_GUN.arm.bandit;
      if (r.next() >= ch) continue;
      const list = NPC_GUN.guns[e.kind];
      let x = r.next() * list.reduce((t, g) => t + g[1], 0);
      const def = (list.find((g) => (x -= g[1]) <= 0) ?? list[0])[0];
      const gun = rollItem(def, rollRarity(NPC_GUN.rarity[e.kind], r), r);
      gun.mag = ITEMS[def].gun!.mag;
      this.equipWeapon(e, gun);
      const [a, b] = NPC_GUN.rounds[e.kind];
      e.loot = e.loot.filter((st) => st.def !== 'arrows' && st.def !== 'stones');
      e.loot.push({ def: 'rounds_hp', qty: r.int(a, b) });
      if (r.next() < NPC_GUN.gunDrop[e.kind] && this.w.map.dungeon) e.loot.push(gun); // main map: weapons only in dungeons (v1.220.0)
    }
  }
  /** After spawning: boss health/speed + guard armour (+ dungeon guard health). */
  private toughen() {
    const r = makeRng((this.w.seed ^ 0x6a4d) >>> 0), dg = this.w.map.dungeon;
    const guardAreas = new Set(['market', 'storage', 'garage', 'military']);
    for (const e of this.enemies) {
      if (e.tag && BOSS_TUNING[e.tag]) this.tuneBoss(e);
      const boss = !!e.type.boss || e.kind === 'miniboss';
      if (boss) continue;
      if (dg) {
        this.armUp(e, r);
        const k = GUARD_GEAR.dungeonHp[dg.id] ?? 1;
        e.hp = e.maxHp = Math.round(e.maxHp * k);
      } else if (guardAreas.has(e.area) && e.kind !== 'scavenger') this.armUp(e, r);
    }
  }

  /** v1.215.0 purge raider: no territory, never gives up, always knows where the nearest player is. */
  spawnRaider(kind: EnemyKind, pos: V3, id = 7000 + this.enemies.length): Enemy {
    const e = this.add(id, kind, pos, 'purge', [pos], null);
    e.raider = true; e.name = 'Raider'; e.awareness = 1.2;
    if (!this.w.map.dungeon && LOOT_MIX.mapMaterialsOnly) { e.loot = e.loot.filter((st) => !st.uid); e.wornDrop = 0; } // v1.220.0 no gear on the main map
    return e;
  }
  /** Tests / tools: put one enemy of a kind at a spot (standing guard there). */
  spawnAt(kind: EnemyKind, pos: V3): Enemy { return this.add(5000 + this.enemies.length, kind, pos, 'test', [pos], null); }

  private add(id: number, kind: EnemyKind, pos: V3, area: string, route: V3[], territory: Enemy['territory']): Enemy {
    const type = ENEMY_TYPES[kind], r = this.rng;
    const source = LOOT_SOURCES[kind] ? kind : 'boss';
    const drops = ENEMY_DROPS[source] ?? ENEMY_DROPS.boss;
    // Worn armour: real rolled items (rarity from this enemy's source). They protect the enemy and drop on death.
    const armor: ArmorSlots = { helmet: null, armor: null };
    for (const [def, ch] of type.wear) {
      const slot = ITEMS[def].category === 'helmet' ? 'helmet' : 'armor';
      if (armor[slot] || r.next() >= ch) continue;
      const st = rollItem(def, rollRarity(LOOT_SOURCES[source].rarity, r), r);
      st.dur = Math.round((st.stats!.durability) * (ENEMY_SPAWN.wornArmorDurability[0] + r.next() * (ENEMY_SPAWN.wornArmorDurability[1] - ENEMY_SPAWN.wornArmorDurability[0])));
      armor[slot] = st;
    }
    // Weapon they carry (shown on the model, dropped on death).
    const wt = type.weapons.reduce((acc, w) => acc + w[1], 0);
    let x = r.next() * wt, wdef = type.weapons[0][0];
    for (const [d, w] of type.weapons) if ((x -= w) <= 0) { wdef = d; break; }
    const weapon = rollItem(wdef, rollRarity(LOOT_SOURCES[source].rarity, r), r);
    weapon.dur = Math.round(weapon.stats!.durability * (0.6 + r.next() * 0.4)); // used, not brand new
    // Body loot rolled now: extra gear rolls, ammo and bonus items. The weapon and worn armour are the
    // exact items used in the fight and are added on death (see kill), never re-rolled.
    const loot: ItemStack[] = [];
    for (let i = 0, n = r.int(drops.rolls[0], drops.rolls[1]); i < n; i++) loot.push(rollFromSource(source, r));
    const ammo = ITEMS[wdef].ammo;
    if (ammo) loot.push({ def: ammo, qty: r.int(4, 10) });
    for (const [def, ch] of type.bonusLoot ?? []) if (r.next() < ch && (def !== 'bunker_key' || RAID.extracts)) loot.push(newStack(def)); // v1.221.0: no exits, no keys
    const wornDrop = drops.wornDropChance;
    const yaw = r.next() * Math.PI * 2;
    this.enemies.push({
      id, kind, type, name: type.name, pos: copy(pos), prevPos: copy(pos), vel: v3(), yaw,
      hp: type.hp, maxHp: type.hp, armor,
      home: copy(pos), homeYaw: yaw, route, routeI: 0, pauseT: r.next() * 3,
      territory, area, state: route.length > 1 ? 'patrol' : 'guard', stateT: 0,
      target: null, awareness: 0, lastKnown: null, lastSeen: -99, seesTarget: false, investigate: null, lookT: 0,
      path: [], pathI: 0, pathGoal: null, stuckT: 0, lastPos: copy(pos),
      attack: null, cds: {}, stunT: 0, lastHurt: -99, cover: null, thinkAcc: r.next() * 0.5, lod: 'far',
      loot: loot.filter((st) => !ITEMS[st.def].legacy), weapon, bodyId: null, engaged: false, wornDrop,
      attacks: [weaponAttack(type, weapon, kind), ...type.special], prefRange: preferredRange(type, weapon),
      reactUntil: 0, noFireUntil: 0, firingSpot: null, strafeDir: r.next() < 0.5 ? 1 : -1, strafeT: 0,
    });
    return this.enemies[this.enemies.length - 1];
  }

  /** Give an enemy a different weapon (tests / dev tools); its attacks follow the weapon. */
  equipWeapon(e: Enemy, weapon: ItemStack) {
    e.weapon = weapon;
    e.attacks = [weaponAttack(e.type, weapon, e.kind), ...e.type.special, ...((e.bolas ?? 0) > 0 ? [BOLAS_ATTACK] : [])];
    if (ITEMS[weapon.def].gun) e.gunMag = NPC_GUN.mag;
    e.prefRange = preferredRange(e.type, weapon);
    e.attack = null; e.cds = {};
  }
  isRanged(e: Enemy) { return e.attacks[0]?.kind === 'ranged'; }

  // ------------------------------------------------------------------ perception
  /** Line of sight between two points (blocked by any solid box). */
  los(a: V3, b: V3): boolean {
    this.stats.losChecks++;
    const d = v3(b.x - a.x, b.y - a.y, b.z - a.z);
    const L = Math.hypot(d.x, d.z);
    const steps = Math.max(1, Math.ceil(L / 8));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      const x0 = a.x + d.x * t0, z0 = a.z + d.z * t0, x1 = a.x + d.x * t1, z1 = a.z + d.z * t1;
      for (const bx of this.w.grid.near(x0, z0, x1, z1)) {
        if (bx.kind === 'floor' || bx.kind === 'tape') continue; // see-through cordon tape
        const t = segBox(a, d, bx.min, bx.max);
        if (t >= 0 && t <= 1) return false;
      }
    }
    return true;
  }

  private canSee(e: Enemy, p: PlayerState): boolean {
    const dist = d2(e.pos, p.pos);
    const stance = p.crouch ? 0.6 : 1;
    if (dist > e.type.sight * stance) return false;
    // They feel someone right next to them; alerted enemies (hunting you) scan around and spot you closer by.
    const close = dist < 2.2 || ((e.state === 'chase' || e.state === 'search') && dist < 8);
    if (!close) {
      const dy = wrap(angleTo(e.pos, p.pos) - e.yaw);
      if (Math.abs(dy) > (e.type.fov * Math.PI) / 360) return false;
    }
    const eye = v3(e.pos.x, e.pos.y + EYE * e.type.scale, e.pos.z);
    const h = this.w.height(p);
    return this.los(eye, v3(p.pos.x, p.pos.y + h - 0.15, p.pos.z)) || this.los(eye, v3(p.pos.x, p.pos.y + h * 0.6, p.pos.z));
  }

  /** A noise was made. Enemies within earshot investigate it (they don't learn who made it). */
  hear(pos: V3, radius: number, source: number | null) {
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dist = d2(e.pos, pos);
      let r = radius * e.type.hearing;
      if (dist > r) continue;
      if (!this.los(v3(e.pos.x, EYE, e.pos.z), v3(pos.x, Math.max(0.5, pos.y), pos.z))) r *= 0.6; // walls muffle
      if (dist > r) continue;
      if (e.state === 'chase') {
        if (source !== null && source === e.target && !e.seesTarget) e.lastKnown = this.fuzz(pos, 2);
        continue;
      }
      e.awareness = Math.max(e.awareness, 0.45);
      e.investigate = this.fuzz(pos, 2);
      this.setState(e, 'investigate');
    }
  }
  private fuzz(p: V3, r: number) {
    const a = this.rng.next() * Math.PI * 2, d = this.rng.next() * r;
    const q = this.nav.nearestWalkable(p.x + Math.sin(a) * d, p.z + Math.cos(a) * d, 4);
    return q ?? copy(p);
  }

  // ------------------------------------------------------------------ update
  update(dt: number) {
    this.pathsThisTick = 0;
    const players = [...this.w.players.values()].filter((p) => p.status === 'alive' && !((p.downT ?? 0) > 0)); // (v1.221.1: not during the death pause)
    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      e.prevPos = copy(e.pos);
      const nearest = players.reduce((m, p) => Math.min(m, d2(p.pos, e.pos)), Infinity);
      e.lod = nearest < AI_LOD.near ? 'near' : nearest < AI_LOD.mid ? 'mid' : 'far';
      const hz = e.lod === 'near' ? AI_LOD.nearHz : e.lod === 'mid' ? AI_LOD.midHz : AI_LOD.farHz;
      e.thinkAcc += dt;
      if (e.thinkAcc >= 1 / hz) { this.think(e, e.thinkAcc, players); e.thinkAcc = 0; }
      // Far, calm enemies don't move at all (saves CPU on phones).
      const calm = e.state === 'guard' || e.state === 'patrol';
      if (e.lod === 'far' && calm && e.area !== 'road') continue; // road patrols keep walking (v1.180.0)
      if ((e.tangleT ?? 0) > 0 && (e.tangleT! -= dt) <= 0) { e.tangleT = 0; this.w.dropItemAt('bolas', 1, e.pos); } // shook it off
      this.act(e, dt);
      if ((e.tangleT ?? 0) > 0) { e.vel.x *= BOLAS.npcSlow; e.vel.z *= BOLAS.npcSlow; }
    }
  }

  private setState(e: Enemy, s: AIState) {
    if (e.state === s) return;
    e.state = s; e.stateT = 0; e.path = []; e.pathGoal = null; e.lookT = 0;
    if (s === 'chase') { this.scaleBoss(e); e.engaged = true; e.reactUntil = Math.max(e.reactUntil, this.w.elapsed + e.type.combat.reaction + (e.gunMag !== undefined ? NPC_GUN.react[e.kind] ?? 1 : 0)); if (e.target !== null) this.raiseAlarm(e.target); }
    if (s === 'return' || s === 'guard' || s === 'patrol') { e.engaged = false; e.warned = false; }
  }

  /** v1.234.0: when a boss's fight starts, count the players alive near it and grow its health (locked for the fight). */
  scaleBoss(e: Enemy) {
    if (e.scaled || !(e.type.boss || e.kind === 'miniboss') || e.raider) return;
    let n = 0;
    for (const p of this.w.players.values()) if (p.status === 'alive' && d2(p.pos, e.pos) <= BOSS_SCALE.range) n++;
    n = Math.max(1, Math.min(4, n));
    const m = BOSS_SCALE.mul[n] ?? 1;
    e.scaled = n;
    if (m === 1) return;
    const f = e.hp / e.maxHp;
    e.maxHp = Math.round(e.maxHp * m); e.hp = Math.round(e.maxHp * f);
  }

  /** Dungeon alarm: everyone hunts this player (no territories, no leash, no giving up). */
  private raiseAlarm(pid: number) {
    if (!this.w.map.dungeon || this.hunt !== null) return;
    const p = this.w.players.get(pid);
    if (!p || p.status !== 'alive') return;
    this.hunt = pid;
    this.w.pushEvent({ type: 'dungeonAlarm', player: pid });
    const now = this.w.elapsed;
    for (const o of this.enemies) {
      if (o.state === 'dead') continue;
      o.target = pid; o.awareness = 1.2; o.lastKnown = copy(p.pos); o.lastSeen = now; o.cover = null;
      this.setState(o, 'chase');
    }
  }
  private inTerritory(e: Enemy, p: V3, margin = 0) {
    return !e.territory || inTerritory(e.territory, p, margin);
  }
  private leashOk(e: Enemy, p: V3) {
    if (this.hunt !== null || e.raider) return true; // dungeon alarm / purge raiders: they follow you anywhere
    // v1.180.0: an area's enemies may chase a little way out of it (Territory.pursue) — no more safe sniping from the road
    return e.territory ? this.inTerritory(e, p, e.territory.pursue ?? 0) : d2(p, e.home) <= e.type.leash;
  }

  private think(e: Enemy, dt: number, players: PlayerState[]) {
    this.stats.thinks++;
    e.stateT += dt;
    const now = this.w.elapsed;
    // Out-of-combat regeneration (bosses): makes poking them from safety pointless.
    if (e.type.regen && now - e.lastHurt > e.type.regen.delay && !e.seesTarget) e.hp = Math.min(e.maxHp, e.hp + e.type.regen.perSec * dt);

    // ---- Sight: awareness builds up over time while a player is visible.
    let best: PlayerState | null = null, bestD = Infinity;
    for (const p of players) {
      if (!this.canSee(e, p)) continue;
      const dist = d2(e.pos, p.pos);
      if (dist < bestD) { best = p; bestD = dist; }
    }
    e.seesTarget = false;
    if (best) {
      const proximity = 1 - Math.min(1, bestD / e.type.sight);
      const moving = Math.hypot(best.vel.x, best.vel.z) > 0.5 ? 1 : 0.55;
      const stance = best.crouch ? 0.55 : 1;
      e.awareness = Math.min(1.2, e.awareness + e.type.awareness * dt * (0.25 + proximity * 1.5) * moving * stance);
      if (e.awareness >= 1 || e.state === 'chase') {
        e.target = best.id; e.lastKnown = copy(best.pos); e.lastSeen = now; e.seesTarget = true;
      } else if (e.awareness > 0.35 && e.state !== 'investigate') {
        e.investigate = copy(best.pos); this.setState(e, 'investigate');
      }
    } else if (e.state !== 'chase') e.awareness = Math.max(0, e.awareness - dt * 0.15);

    if (this.hunt !== null) { // dungeon alarm: they always know where you are and keep coming
      const h = this.w.players.get(this.hunt);
      if (!h || h.status !== 'alive') this.hunt = null;
      else {
        e.target = h.id; e.lastKnown = copy(h.pos); e.lastSeen = now; e.awareness = 1.2;
        if (e.state !== 'chase') this.setState(e, 'chase');
      }
    }
    if (e.raider) { // purge: always knows where the nearest living player is
      let best: PlayerState | null = null, bd = Infinity;
      for (const p of this.w.players.values()) if (p.status === 'alive') { const d = d2(p.pos, e.pos); if (d < bd) { bd = d; best = p; } }
      if (best) { e.target = best.id; e.lastKnown = copy(best.pos); e.lastSeen = now; e.awareness = 1.2; if (e.state !== 'chase') this.setState(e, 'chase'); }
    }
    if ((e.kind === 'boss' || e.kind === 'miniboss') && e.state !== 'dead') this.bossBrain(e, now);
    const target = e.target !== null ? this.w.players.get(e.target) : undefined;
    if (target && target.status !== 'alive') { e.target = null; this.setState(e, 'return'); }

    if (e.seesTarget && target && e.state !== 'retreat') {
      // Territory: bosses and guards never leave their area, others have a leash.
      if (!this.leashOk(e, target.pos)) {
        const canShoot = e.attacks.some((a) => a.kind === 'ranged' && d2(e.pos, target.pos) <= a.range);
        if (canShoot && this.inTerritory(e, e.pos)) this.setState(e, 'chase');
        else { e.target = null; e.awareness = 0.3; this.setState(e, 'return'); }
      } else this.setState(e, 'chase');
    }

    switch (e.state) {
      case 'chase': {
        if (!target) { this.setState(e, 'return'); break; }
        if (!e.seesTarget && now - e.lastSeen > e.type.memory) { this.setState(e, 'search'); break; }
        if (!e.seesTarget && !this.leashOk(e, e.lastKnown ?? target.pos)) { e.target = null; this.setState(e, 'return'); break; }
        if (!e.attack && e.stunT <= 0) this.chooseAttack(e, target);
        break;
      }
      case 'search':
        if (e.lastKnown && d2(e.pos, e.lastKnown) < 1.5) { e.lookT += dt; if (e.lookT > 3.5) { e.target = null; e.awareness = 0.2; this.setState(e, 'return'); } }
        if (e.stateT > 14) this.setState(e, 'return');
        break;
      case 'investigate':
        if (!e.investigate || d2(e.pos, e.investigate) < 1.5 || e.stateT > 15) {
          e.lookT += dt;
          if (e.lookT > 3 || e.stateT > 15) { e.investigate = null; this.setState(e, 'return'); }
        }
        if (e.investigate && !this.leashOk(e, e.investigate)) { e.investigate = null; this.setState(e, 'return'); }
        break;
      case 'retreat':
        if (now - e.lastHurt > 6 || e.stateT > 20) { e.cover = null; this.setState(e, 'return'); }
        break;
      case 'return':
        if (d2(e.pos, e.home) < 1.2) { e.yaw = e.homeYaw; this.setState(e, e.route.length > 1 ? 'patrol' : 'guard'); }
        break;
      case 'guard':
        e.lookT += dt;
        e.yaw = e.post ? e.homeYaw + e.lookT * 0.45 : e.homeYaw + Math.sin(e.lookT * 0.5) * 0.9; // look around (tower sentries sweep all round)
        break;
      case 'patrol':
        break;
    }
  }

  // ------------------------------------------------------------------ player-built bases (v1.214.0)
  private navOwn = false;
  /** Something was built / smashed / a door moved: the walk grid follows (a private copy from the first change). */
  buildChanged(x0: number, z0: number, x1: number, z1: number) {
    if (!this.navOwn) { this.nav = this.nav.clone(); this.navOwn = true; }
    this.nav.refresh(x0, z0, x1, z1, this.w.grid);
    for (const e of this.enemies) if (e.state !== 'dead') { e.pathGoal = null; e.path = []; }
  }
  /** Can't walk to the target (walled in): pick the built piece to smash — the one nearest to the enemy among those
   *  round the target (walls, doors, windows, ramps; not floors / foundations). */
  private pickSiege(e: Enemy, target: PlayerState): number | null {
    let best: number | null = null, bd = Infinity;
    for (const pc of this.w.build.pieces.values()) {
      if (pc.k === 'found' || pc.k === 'floor' || pc.l > 0 && pc.k !== 'ramp') continue;
      const c = pieceCentre(pc);
      if (Math.hypot(c.x - target.pos.x, c.z - target.pos.z) > 14) continue;
      const d = Math.hypot(c.x - e.pos.x, c.z - e.pos.z) + (pc.k === 'door' || pc.k === 'window' ? -2 : 0); // doors + windows first (weaker)
      if (d < bd) { bd = d; best = pc.id; }
    }
    return best;
  }
  /** v1.217.0 raiders come for the base's boxes (storage + workbench). A box on the ground: smash it (or what walls it
   *  in). A box upstairs: knock out the ground floor under / round it until the support rule brings it down. A player
   *  close by and reachable wins over the boxes (they fight back). No boxes → null (old player siege). */
  private raidTarget(e: Enemy, target: PlayerState | undefined): number | null {
    const B = this.w.build;
    if (target && target.status === 'alive' && d2(e.pos, target.pos) < 7) {
      const tc = this.nav.nearestWalkable(target.pos.x, target.pos.z, 2);
      if (tc && this.nav.connected(e.pos, tc)) return null;
    }
    let box: Piece | null = null, bd = Infinity;
    for (const pc of B.pieces.values()) {
      if (!RAID_GOALS.includes(pc.k)) continue; // storage + workbench (not mats or defences)
      const c = pieceCentre(pc), d = Math.hypot(c.x - e.pos.x, c.z - e.pos.z) + pc.l * 6; // ground boxes first
      if (d < bd) { bd = d; box = pc; }
    }
    if (!box) return null;
    const bc = pieceCentre(box);
    if (box.l === 0 && this.approach(e, bc)) return box.id;
    // walled in or upstairs: the nearest ground piece round it (reachable first; foundations only for upstairs boxes)
    let best: number | null = null, sc = Infinity;
    for (const pc of B.pieces.values()) {
      if (pc.l > 0 || (isFurn(pc.k) && pc.k !== 'barricade' && pc.k !== 'sentry') || pc.k === 'floor') continue;
      if (pc.k === 'found' && box.l === 0) continue;
      const c = pieceCentre(pc), r = Math.hypot(c.x - bc.x, c.z - bc.z);
      if (r > 9) continue;
      const reach = this.approach(e, c) ? 0 : 20;
      const s = r + reach + (pc.k === 'door' || pc.k === 'window' ? -1.5 : 0) + (pc.k === 'found' ? 1 : 0);
      if (s < sc) { sc = s; best = pc.id; }
    }
    return best;
  }
  /** A walkable spot next to `c` that this enemy can actually reach (not the other side of the wall). */
  private approach(e: Enemy, c: V3): V3 | null {
    let best: V3 | null = null, bd = Infinity;
    for (let dz = -3; dz <= 3; dz += 0.5) for (let dx = -3; dx <= 3; dx += 0.5) {
      const q = v3(c.x + dx, 0, c.z + dz), d = Math.hypot(dx, dz);
      if (d >= bd || !this.nav.walkableAt(q.x, q.z) || !this.nav.connected(e.pos, q)) continue;
      bd = d; best = q;
    }
    return best;
  }
  /** Horizontal distance from the enemy to a piece's nearest box. */
  private pieceDist(e: Enemy, id: number) {
    let best = Infinity;
    for (const b of pieceBoxes(this.w.build.pieces.get(id)!)) {
      const dx = Math.max(b.min.x - e.pos.x, 0, e.pos.x - b.max.x), dz = Math.max(b.min.z - e.pos.z, 0, e.pos.z - b.max.z);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return best;
  }

  private chooseAttack(e: Enemy, t: PlayerState) {
    const dist = d2(e.pos, t.pos);
    const now = this.w.elapsed;
    if (now < e.reactUntil) return; // still reacting
    let blocked = false;
    const options = e.attacks.filter((a) => {
      if ((e.cds[a.id] ?? -99) > now) return false;
      if (dist > a.range || dist < (a.minRange ?? 0)) return false;
      if (a.kind !== 'slam' && !e.seesTarget) return false;
      if (a.kind === 'charge' && ((e.tangleT ?? 0) > 0 || !this.nav.lineWalkable(e.pos, t.pos))) return false;
      if (a.ammo === 'bolas' && (!(e.bolas ?? 0) || t.tangled)) return false; // one bolas each; never at someone already tangled
      // Never shoot into cover: the projectile path from the weapon to the target must be clear.
      if (a.kind === 'ranged' && !this.lineOfFire(e, t)) { blocked = true; return false; }
      return true;
    });
    if (e.rifle && e.seesTarget && (e.cds.rifle ?? -99) <= now && dist <= e.rifle.range && !this.canReach(e, t) && this.lineOfFire(e, t)) options.push(e.rifle);
    if (blocked) this.requestReposition(e);
    if (!options.length) return;
    let x = this.rng.next() * options.reduce((s, a) => s + a.weight, 0);
    const def = options.find((a) => (x -= a.weight) <= 0) ?? options[0];
    e.attack = { def: e.rage ? { ...def, windup: def.windup * BOSS_AI.rage.windup } : def, phase: 'windup', t: 0, aim: copy(t.pos), dir: v3(), hitDone: false, shotsLeft: def.projectiles ?? 1, shotT: 0 };
    this.w.pushEvent({ type: 'enemyWindup', enemy: e.id, attack: def.id, windup: e.attack.def.windup });
  }
  /** v1.239.0: can this boss walk up to the target? (not on a roof, not behind a fence or wall, inside its area) */
  private canReach(e: Enemy, t: PlayerState) {
    if (t.pos.y - e.pos.y > BOSS_AI.rifle.climb) return false;
    if (!this.leashOk(e, t.pos)) return false;
    const c = this.nav.nearestWalkable(t.pos.x, t.pos.z, 1.2);
    return !!c && this.nav.connected(e.pos, c);
  }
  /** v1.239.0 boss brains, every think: chase the top damager, call the guards. */
  private bossBrain(e: Enemy, now: number) {
    if (e.raider) return;
    if (e.hurtLog?.length) {
      e.hurtLog = e.hurtLog.filter((h) => now - h.t < BOSS_AI.topDamager.window);
      if (now >= (e.tdT ?? 0) && e.state === 'chase') {
        e.tdT = now + BOSS_AI.topDamager.every;
        const sum = new Map<number, number>();
        for (const h of e.hurtLog) sum.set(h.p, (sum.get(h.p) ?? 0) + h.d);
        let top = -1, td = 0;
        for (const [p, d] of sum) { const pl = this.w.players.get(p); if (pl && pl.status === 'alive' && this.leashOk(e, pl.pos) && d > td) { td = d; top = p; } }
        const cur = e.target !== null ? sum.get(e.target) ?? 0 : 0;
        if (top >= 0 && top !== e.target && td > cur * BOSS_AI.topDamager.margin) {
          const pl = this.w.players.get(top)!;
          e.target = top; e.lastKnown = copy(pl.pos); e.lastSeen = now;
          this.w.pushEvent({ type: 'bossFocus', enemy: e.id, player: top });
        }
      }
    }
    if (!e.called && e.state === 'chase' && e.target !== null) {
      e.called = true;
      const t = this.w.players.get(e.target);
      let n = 0;
      if (t) for (const g of this.enemies) {
        if (g === e || g.state === 'dead' || g.raider || g.kind === 'boss' || g.kind === 'miniboss') continue;
        if (d2(g.pos, e.pos) > BOSS_AI.call.range || (e.area && g.area !== e.area && d2(g.pos, e.pos) > 18)) continue;
        g.target = t.id; g.awareness = 1.2; g.lastKnown = copy(t.pos); g.lastSeen = now;
        if (g.state !== 'chase' && g.state !== 'retreat') this.setState(g, 'chase');
        n++;
      }
      if (n) this.w.pushEvent({ type: 'bossCall', enemy: e.id, n });
    }
  }

  // ------------------------------------------------------------------ movement + attacks (every tick when active)
  private act(e: Enemy, dt: number) {
    if (e.stunT > 0) { e.stunT -= dt; return; }
    const target = e.target !== null ? this.w.players.get(e.target) : undefined;
    if (e.attack) { this.updateAttack(e, dt, target); return; }
    if (e.post) { // sentry: hold the spot, face the target
      e.vel = v3();
      if (e.state === 'chase' && target) e.yaw = this.turn(e.yaw, angleTo(e.pos, target.pos), dt * 6);
      return;
    }

    let goal: V3 | null = null, run = false, face: V3 | null = null;
    switch (e.state) {
      case 'patrol': {
        const wp = e.route[e.routeI % e.route.length];
        // v1.180.0: caught on a small thing (lamp post, cover) for 3 s → give up on this waypoint, take the next
        if ((e.stuckN ?? 0) >= 3) { e.stuckN = 0; e.routeI++; e.pauseT = 0.5; break; }
        if (d2(e.pos, wp) < 1.2) {
          e.pauseT -= dt;
          if (e.pauseT <= 0 || (wp as V3 & { pass?: boolean }).pass) { e.routeI++; e.pauseT = 2 + this.rng.next() * 3; }
        } else goal = wp;
        break;
      }
      case 'investigate': goal = e.investigate; run = e.awareness > 0.6; break;
      case 'search': goal = e.lastKnown; run = true; break;
      case 'return': goal = e.home; break;
      case 'retreat': {
        if (!e.cover) e.cover = this.findCover(e, target);
        goal = e.cover; run = true;
        break;
      }
      case 'chase': {
        if (!target) break;
        face = target.pos;
        const dist = d2(e.pos, target.pos);
        const pref = e.prefRange;
        const now = this.w.elapsed;
        if (pref && now < e.noFireUntil) {
          // Line of fire blocked: move to a spot that can see the target (or close in if none).
          if (!e.firingSpot || d2(e.pos, e.firingSpot) < 0.8) e.firingSpot = this.findFiringSpot(e, target);
          goal = e.firingSpot ?? target.pos;
          if (e.firingSpot && d2(e.pos, e.firingSpot) < 0.8 && this.lineOfFire(e, target)) { e.noFireUntil = 0; e.firingSpot = null; }
        } else if (pref && e.seesTarget) {
          if (dist > pref[1]) goal = target.pos;
          else if (dist < pref[0]) goal = this.backOff(e, target.pos);
          else { goal = null; if (e.type.combat.strafe > 0) { this.strafe(e, target, dt); e.yaw = this.turn(e.yaw, angleTo(e.pos, target.pos), dt * 6); return; } }
        } else goal = e.seesTarget ? target.pos : e.lastKnown;
        // v1.239.0: a mini-boss that can't reach you (roof, fence) stops where it can shoot you with its rifle
        if (e.rifle && !this.canReach(e, target) && d2(e.pos, target.pos) < e.rifle.range + 6) {
          if (this.lineOfFire(e, target)) { e.vel = v3(); e.firingSpot = null; e.yaw = this.turn(e.yaw, angleTo(e.pos, target.pos), dt * 6); return; }
          if (!e.firingSpot || d2(e.pos, e.firingSpot) < 0.8 || !this.lineOfFire(e, target, e.firingSpot)) e.firingSpot = this.findFiringSpot(e, target);
          if (e.firingSpot) goal = e.firingSpot;
        }
        // v1.239.0: a boss closing in on someone with a ranged weapon weaves side to side
        if (goal && !pref && (e.kind === 'boss' || e.kind === 'miniboss') && !e.raider && e.seesTarget && dist > BOSS_AI.weave.from && this.w.activeWeapon(target) !== 'axe' && this.w.activeWeapon(target) !== null) {
          const a = angleTo(e.pos, target.pos) + Math.PI / 2, o = Math.sin(now * BOSS_AI.weave.freq + e.id) * BOSS_AI.weave.amp;
          const wv = { x: target.pos.x + Math.sin(a) * o, y: target.pos.y, z: target.pos.z + Math.cos(a) * o };
          if (this.nav.walkableAt(wv.x, wv.z) && this.nav.lineWalkable(e.pos, wv)) goal = wv;
        }
        run = true;
        if (goal && !this.leashOk(e, goal)) goal = this.clampToTerritory(e, goal);
        // v1.214.0: walled in behind something a player built → smash through it
        if (this.w.build.pieces.size) {
          if (e.siege != null && !this.w.build.pieces.has(e.siege)) e.siege = null;
          let raid = false;
          if (e.raider) {
            e.raidT = (e.raidT ?? 0) - dt;
            if (e.raidT <= 0 || (e.raidOn && e.siege == null)) {
              e.raidT = 0.75; const r = this.raidTarget(e, target);
              if (r != null) e.siege = r; else if (e.raidOn) e.siege = null;
              e.raidOn = r != null;
            }
            raid = !!e.raidOn;
          }
          if (!raid) {
            const tc = this.nav.nearestWalkable(target.pos.x, target.pos.z, 2);
            const shut = !tc || !this.nav.connected(e.pos, tc) || (e.stuckN ?? 0) >= 2 && this.w.build.pieces.size > 0;
            if (shut && e.siege == null) e.siege = this.pickSiege(e, target);
            if (!shut && e.siege != null && (e.stuckN ?? 0) === 0) e.siege = null;
          }
          if (e.siege != null) {
            const pc = this.w.build.pieces.get(e.siege)!, c = pieceCentre(pc), melee = e.attacks.find((a) => a.kind === 'melee');
            if (this.pieceDist(e, e.siege) < (melee ? melee.range + 0.3 : 1.6)) {
              e.vel = v3(); e.yaw = this.turn(e.yaw, angleTo(e.pos, c), dt * 8);
              if (melee && !e.attack && (e.cds[melee.id] ?? -99) <= this.w.elapsed) {
                e.attack = { def: melee, phase: 'windup', t: 0, aim: copy(c), dir: v3(), hitDone: false, shotsLeft: 1, shotT: 0 };
                this.w.pushEvent({ type: 'enemyWindup', enemy: e.id, attack: melee.id, windup: melee.windup });
              }
              return;
            }
            goal = this.approach(e, c) ?? goal; face = c;
          }
        }
        break;
      }
    }
    if (goal) this.moveTo(e, goal, (run ? e.type.run : e.type.walk) * (e.rage ? BOSS_AI.rage.speed : 1), dt);
    else e.vel = v3();
    if (face) e.yaw = this.turn(e.yaw, angleTo(e.pos, face), dt * 6);
  }

  /** Clear projectile path from this enemy's weapon to the target's chest (no walls, crates, shelves). */
  lineOfFire(e: Enemy, t: PlayerState, from: V3 = e.pos): boolean {
    const eye = v3(from.x, from.y + EYE * e.type.scale, from.z);
    const h = this.w.height(t);
    return this.los(eye, v3(t.pos.x, t.pos.y + h * 0.62, t.pos.z)) || this.los(eye, v3(t.pos.x, t.pos.y + h - 0.15, t.pos.z));
  }
  private requestReposition(e: Enemy) {
    if (this.w.elapsed < e.noFireUntil) return;
    e.noFireUntil = this.w.elapsed + 2.5; e.firingSpot = null;
  }
  /** Nearby reachable spot (inside territory / leash) with a clear shot at the target. */
  private findFiringSpot(e: Enemy, t: PlayerState): V3 | null {
    const toT = angleTo(e.pos, t.pos);
    let best: V3 | null = null, bestScore = Infinity;
    for (const r of [2.5, 4.5, 7]) {
      for (let i = 0; i < 8; i++) {
        const a = toT + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 4.5);
        const c = this.nav.nearestWalkable(e.pos.x + Math.sin(a) * r, e.pos.z + Math.cos(a) * r, 1.5);
        if (!c || !this.leashOk(e, c)) continue;
        const dt = d2(c, t.pos);
        if (e.prefRange && dt < e.prefRange[0] * 0.6) continue;
        if (!this.lineOfFire(e, t, c)) continue;
        const score = d2(e.pos, c) + Math.abs(dt - (e.prefRange ? (e.prefRange[0] + e.prefRange[1]) / 2 : dt)) * 0.3;
        if (score < bestScore) { bestScore = score; best = c; }
      }
      if (best) break;
    }
    return best;
  }
  /** Side-step while holding a firing position (harder to hit); turns back at walls or lost sight lines. */
  private strafe(e: Enemy, t: PlayerState, dt: number) {
    e.strafeT -= dt;
    if (e.strafeT <= 0) { e.strafeDir = -e.strafeDir; e.strafeT = 1.2 + this.rng.next() * 1.4; }
    const a = angleTo(e.pos, t.pos) + (Math.PI / 2) * e.strafeDir;
    const sp = e.type.combat.strafe * dt;
    const nx = e.pos.x + Math.sin(a) * sp * 4, nz = e.pos.z + Math.cos(a) * sp * 4;
    if (!this.nav.walkableAt(nx, nz) || !this.leashOk(e, v3(nx, 0, nz))) { e.strafeDir = -e.strafeDir; e.strafeT = 1.5; e.vel = v3(); return; }
    const blocked = this.step(e, Math.sin(a) * sp, Math.cos(a) * sp);
    if (blocked) { e.strafeDir = -e.strafeDir; e.strafeT = 1.5; }
    e.vel = v3(Math.sin(a) * e.type.combat.strafe, 0, Math.cos(a) * e.type.combat.strafe);
  }

  private backOff(e: Enemy, from: V3): V3 | null {
    const a = angleTo(from, e.pos);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2]) {
      const p = v3(e.pos.x + Math.sin(a + off) * 4, 0, e.pos.z + Math.cos(a + off) * 4);
      if (this.nav.walkableAt(p.x, p.z) && this.leashOk(e, p)) return p;
    }
    return null;
  }
  private clampToTerritory(e: Enemy, p: V3): V3 {
    const t = e.territory;
    if (t?.rect) {
      if (inTerritory(t, p)) return p;
      const q = v3(Math.min(t.rect.max.x - 1, Math.max(t.rect.min.x + 1, p.x)), 0, Math.min(t.rect.max.z - 1, Math.max(t.rect.min.z + 1, p.z)));
      const c = this.nav.nearestWalkable(q.x, q.z, 4);
      return c && inTerritory(t, c) ? c : e.home;
    }
    const c = t ? t.center : e.home, r = t ? t.radius - 1 : e.type.leash;
    const d = d2(p, c);
    if (d <= r) return p;
    const q = v3(c.x + ((p.x - c.x) / d) * r, 0, c.z + ((p.z - c.z) / d) * r);
    return this.nav.nearestWalkable(q.x, q.z, 4) ?? e.home;
  }
  /** Cover inside the territory that the attacker can't see. */
  private findCover(e: Enemy, attacker?: PlayerState): V3 | null {
    const from = attacker ? v3(attacker.pos.x, attacker.pos.y + 1.5, attacker.pos.z) : null;
    let best: V3 | null = null, bestD = Infinity;
    for (const c of this.w.map.coverPoints) {
      if (!this.inTerritory(e, c, -1) || !this.nav.walkableAt(c.x, c.z)) continue;
      if (from && this.los(from, v3(c.x, 1.2 * e.type.scale, c.z))) continue;
      const d = d2(e.pos, c);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best ?? e.home;
  }

  private turn(cur: number, want: number, maxStep: number) {
    const d = wrap(want - cur);
    return cur + Math.max(-maxStep, Math.min(maxStep, d));
  }

  private moveTo(e: Enemy, goal: V3, speed: number, dt: number) {
    // Re-plan when the goal moved or the path is used up (budgeted per tick).
    const needPath = !e.pathGoal || d2(e.pathGoal, goal) > 2.5 || e.pathI >= e.path.length;
    if (needPath) {
      const stuck = (e.stuckN ?? 0) >= 1; // caught on a corner: follow the cells exactly
      if (!stuck && this.nav.lineWalkable(e.pos, goal)) { e.path = [copy(goal)]; e.pathI = 0; e.pathGoal = copy(goal); }
      else if (this.pathsThisTick < AI_LOD.maxPathsPerTick) {
        this.pathsThisTick++; this.stats.paths++;
        const p = this.nav.findPath(e.pos, goal, e.lod === 'near' ? 6000 : 3000, stuck);
        e.path = p ?? []; e.pathI = 0; e.pathGoal = copy(goal);
        if (!p) { e.vel = v3(); if (e.state !== 'chase') this.setState(e, 'return'); return; }
      } else if (!e.path.length) return; // wait for a path next tick
    }
    let wp = e.path[e.pathI];
    while (wp && d2(e.pos, wp) < 0.6 && e.pathI < e.path.length - 1) wp = e.path[++e.pathI];
    if (!wp) return;
    const dx = wp.x - e.pos.x, dz = wp.z - e.pos.z, L = Math.hypot(dx, dz);
    if (L < 0.15) { e.vel = v3(); return; }
    const vx = (dx / L) * speed, vz = (dz / L) * speed;
    e.yaw = this.turn(e.yaw, Math.atan2(dx, dz), dt * 8);
    this.step(e, vx * dt, vz * dt);
    e.vel = v3(vx, 0, vz);
    // Stuck detection: if barely moving for a while, force a re-plan.
    e.stuckT += dt;
    if (e.stuckT > 1) { if (d2(e.pos, e.lastPos) < 0.3) { e.pathGoal = null; e.path = []; e.stuckN = (e.stuckN ?? 0) + 1; } else e.stuckN = 0; e.stuckT = 0; e.lastPos = copy(e.pos); }
  }

  /** Physical move with wall collision; returns true if blocked. */
  private step(e: Enemy, dx: number, dz: number): boolean {
    if (e.post) return false;
    if ((e.tangleT ?? 0) > 0) { dx *= BOLAS.npcSlow; dz *= BOLAS.npcSlow; } // bolas round the legs
    if ((e.spikeT ?? 0) > 0) { e.spikeT! -= 1 / 60; dx *= DEFENCE.spikes.slow; dz *= DEFENCE.spikes.slow; } // v1.219.0 spike trap
    // a big body that keeps getting stuck squeezes through at the nav grid's own size (gaps the nav says are open)
    const r = Math.min(0.38 * e.type.scale, (e.stuckN ?? 0) >= 2 ? 0.42 : 9), h = this.height(e);
    const near = this.w.grid.near(e.pos.x - 2, e.pos.z - 2, e.pos.x + 2, e.pos.z + 2);
    const p0 = copy(e.pos);
    const res = moveBody(e.pos, r, h, v3(dx, -0.05, dz), near);
    // v1.214.0: step up onto low things (player-built foundations, 0.4 m) like the player does
    if ((res.hitX || res.hitZ) && this.w.build.pieces.size) {
      const t = copy(p0);
      moveBody(t, r, h, v3(0, 0.46, 0), near); moveBody(t, r, h, v3(dx, 0, dz), near); moveBody(t, r, h, v3(0, -0.5, 0), near);
      if (t.y - p0.y <= 0.47 && Math.hypot(t.x - p0.x, t.z - p0.z) > Math.hypot(e.pos.x - p0.x, e.pos.z - p0.z) + 1e-3) { e.pos.x = t.x; e.pos.y = t.y; e.pos.z = t.z; return false; }
    }
    // Keep enemies out of extraction zones even if pushed.
    if (!this.nav.walkableAt(e.pos.x, e.pos.z) && this.nav.walkableAt(e.prevPos.x, e.prevPos.z)) { e.pos.x = e.prevPos.x; e.pos.z = e.prevPos.z; return true; }
    // Bodies are solid: players can't be walked through (full push), other enemies share the push.
    // The push goes through the wall collision too, so nobody is shoved into a wall.
    let px = 0, pz = 0;
    const sep = (x: number, z: number, y: number, hh: number, min: number, share: number) => {
      if (y > e.pos.y + h - 0.1 || e.pos.y > y + hh - 0.1) return; // one stands on top of the other
      const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz);
      if (d >= min) return;
      if (d < 1e-3) { px += Math.sin(e.id) * (min - d) * share; pz += Math.cos(e.id) * (min - d) * share; return; }
      px += (dx / d) * (min - d) * share; pz += (dz / d) * (min - d) * share;
    };
    for (const p of this.w.players.values()) if (p.status === 'alive') sep(p.pos.x, p.pos.z, p.pos.y, this.w.height(p), r + 0.3 + 0.02, 1);
    for (const o of this.enemies) if (o !== e && o.state !== 'dead' && Math.abs(o.pos.x - e.pos.x) < 2 && Math.abs(o.pos.z - e.pos.z) < 2) sep(o.pos.x, o.pos.z, o.pos.y, this.height(o), r + 0.38 * o.type.scale, 0.5);
    if (px || pz) {
      const bx = e.pos.x, bz = e.pos.z;
      moveBody(e.pos, r, h, v3(px, 0, pz), near);
      if (!this.nav.walkableAt(e.pos.x, e.pos.z) && this.nav.walkableAt(bx, bz)) { e.pos.x = bx; e.pos.z = bz; }
    }
    return res.hitX || res.hitZ;
  }

  private updateAttack(e: Enemy, dt: number, target?: PlayerState) {
    const a = e.attack!, def = a.def;
    a.t += dt;
    if (a.phase === 'windup') {
      // Track the target for most of the windup, then lock the aim (so it can be dodged).
      if (target && a.t < def.windup * 0.7) { a.aim = copy(target.pos); e.yaw = this.turn(e.yaw, angleTo(e.pos, target.pos), dt * 5); }
      if (a.t >= def.windup) { a.phase = 'active'; a.t = 0; this.strike(e, a, target); }
      return;
    }
    if (a.phase === 'active') {
      if (def.kind === 'charge') {
        const step = def.chargeSpeed! * dt;
        const blocked = this.step(e, a.dir.x * step, a.dir.z * step);
        for (const p of this.w.players.values()) {
          if (!a.hitDone && p.status === 'alive' && d2(p.pos, e.pos) < 1.2 * e.type.scale) { a.hitDone = true; this.hitPlayer(e, p, def.damage, 'body', 'melee'); }
        }
        if (blocked && !a.hitDone) { e.stunT = def.stunOnWall ?? 1.5; this.w.pushEvent({ type: 'enemyStunned', enemy: e.id, time: e.stunT }); this.endAttack(e); return; }
        if (a.t >= def.chargeTime! || a.hitDone) { a.phase = 'recovery'; a.t = 0; }
        return;
      }
      if (def.kind === 'ranged' && a.shotsLeft > 0) {
        a.shotT -= dt;
        if (a.shotT <= 0) this.fire(e, a, target);
        if (a.shotsLeft > 0) return;
      }
      a.phase = 'recovery'; a.t = 0;
      return;
    }
    if (a.phase === 'recovery' && a.t >= def.recovery) this.endAttack(e);
  }
  private endAttack(e: Enemy) {
    if (e.attack) {
      const d = e.attack.def, extra = d.gun ? this.rng.next() * (NPC_GUN.cooldown[1] - NPC_GUN.cooldown[0]) : 0;
      e.cds[d.id] = Math.max(e.cds[d.id] ?? -99, this.w.elapsed + (d.cooldown + extra) * (e.rage ? BOSS_AI.rage.cooldown : 1));
    }
    e.attack = null;
  }

  private strike(e: Enemy, a: EnemyAttack, target?: PlayerState) {
    const def = a.def;
    if (def.kind === 'melee') {
      for (const p of this.w.players.values()) {
        if (p.status !== 'alive') continue;
        const dist = d2(e.pos, p.pos);
        const off = Math.abs(wrap(angleTo(e.pos, p.pos) - e.yaw)) * 180 / Math.PI;
        if (dist <= def.range + 0.35 && off <= (def.arc ?? 70) / 2 && this.los(v3(e.pos.x, 1.2, e.pos.z), v3(p.pos.x, 1.2, p.pos.z))) {
          const crit = !!def.critChance && this.rng.next() < def.critChance;
          const zone: HitZone = this.rng.next() < 0.2 ? 'head' : 'body';
          const dmg = Math.round(def.damage * (zone === 'head' ? 1.4 : 1) * (crit ? def.critMult ?? 1.5 : 1));
          this.hitPlayer(e, p, dmg, zone, 'melee', def.pen ?? 0, crit);
        }
      }
      if (e.siege != null && this.w.build.pieces.has(e.siege) && this.pieceDist(e, e.siege) <= def.range + 0.6) {
        const pc = this.w.build.pieces.get(e.siege)!;
        this.w.build.damage(pc.id, Math.round(Math.max(SIEGE.min, def.damage * SIEGE.mult) * (e.type.boss ? SIEGE.boss : 1)), e.id);
        this.w.noise(e.pos, 16, e.id);
      }
      if (def.fromWeapon) this.wearWeapon(e);
      a.phase = 'recovery'; a.t = 0;
    } else if (def.kind === 'slam') {
      for (const p of this.w.players.values()) if (p.status === 'alive' && d2(e.pos, p.pos) <= def.radius! && Math.abs(p.pos.y - e.pos.y) < 1.5) this.hitPlayer(e, p, def.damage, 'body', 'melee');
      this.w.noise(e.pos, 18, e.id);
      a.phase = 'recovery'; a.t = 0;
    } else if (def.kind === 'charge') {
      const ang = angleTo(e.pos, a.aim);
      a.dir = v3(Math.sin(ang), 0, Math.cos(ang)); e.yaw = ang;
    } else if (def.kind === 'ranged') {
      a.shotT = 0;
      this.fire(e, a, target);
    }
  }

  private fire(e: Enemy, a: EnemyAttack, target?: PlayerState) {
    const def = a.def, c = e.type.combat;
    a.shotsLeft--; a.shotT = def.burstGap ?? 0.16;
    const eye = v3(e.pos.x, e.pos.y + EYE * e.type.scale, e.pos.z);
    const alive = target && target.status === 'alive';
    // Final check at release: don't loose a shot into a wall / crate; go find a clear line instead.
    if (alive && !this.lineOfFire(e, target!)) { a.shotsLeft = 0; this.requestReposition(e); return; }
    const aim = alive ? target!.pos : a.aim;
    const s = def.projSpeed!, g = 9.81 * (def.gravity ?? 1);
    // Aim at the chest, leading a moving target as well as this category can.
    const dist = d2(e.pos, aim), tt = dist / s;
    const tv = alive ? target!.vel : v3();
    const tx = aim.x + tv.x * tt * c.lead, tz = aim.z + tv.z * tt * c.lead, ty = aim.y + 1.25;
    let spread = def.spread!;
    if (def.gun) { // v1.238.0: fair gunners — first burst of a fight goes wide; a moving / jumping target is harder to hit
      if (!e.warned) spread *= NPC_GUN.warnSpread;
      if (alive) { const sp = Math.hypot(target!.vel.x, target!.vel.z); spread *= !target!.grounded ? NPC_GUN.moveMul.air : sp > 5 ? NPC_GUN.moveMul.sprint : sp > 1.2 ? NPC_GUN.moveMul.walk : 1; }
    }
    const yaw = Math.atan2(tx - eye.x, tz - eye.z) + (this.rng.next() - 0.5) * 2 * spread;
    const horiz = Math.hypot(tx - eye.x, tz - eye.z);
    let pitch = Math.atan2(ty - eye.y, horiz) + (this.rng.next() - 0.5) * spread;
    pitch += Math.atan((g * horiz) / (2 * s * s)); // compensate projectile drop
    e.yaw = yaw;
    const ammo = def.ammo ?? (e.weapon?.def === 'stone_shooter' ? 'stones' : 'arrows');
    this.w.spawnArrow(e.id, v3(eye.x + Math.sin(yaw) * 0.6, eye.y, eye.z + Math.cos(yaw) * 0.6),
      v3(Math.sin(yaw) * Math.cos(pitch) * s, Math.sin(pitch) * s, Math.cos(yaw) * Math.cos(pitch) * s), def.damage, ammo,
      { origin: copy(eye), range: def.effRange, crit: def.critChance, critMult: def.critMult, pen: def.pen, gravity: def.gravity });
    if (def.fromWeapon) this.wearWeapon(e);
    if (ammo === 'bolas') e.bolas = Math.max(0, (e.bolas ?? 0) - 1);
    if (def.gun) { // magazine: out of rounds = a reload pause you can rush them in
      if (a.shotsLeft <= 0) e.warned = true;
      e.gunMag = (e.gunMag ?? NPC_GUN.mag) - 1;
      if (e.gunMag <= 0) { a.shotsLeft = 0; e.gunMag = NPC_GUN.mag; e.cds[def.id] = this.w.elapsed + NPC_GUN.reload; this.w.pushEvent({ type: 'enemyReload', enemy: e.id }); }
      this.w.noise(e.pos, 40, e.id);
      return;
    }
    this.w.noise(e.pos, 14, e.id);
  }

  /** Using the weapon wears it, exactly like the player's. A weapon that breaks hits for half. */
  private wearWeapon(e: Enemy) {
    const w = e.weapon;
    if (!w || w.dur === undefined || w.dur <= 0) return;
    w.dur = Math.max(0, w.dur - 1);
    if (w.dur === 0) e.attacks[0] = { ...weaponAttack(e.type, w, e.kind) };
  }

  private hitPlayer(e: Enemy, p: PlayerState, dmg: number, zone: HitZone, kind: DamageKind, pen = 0, crit = false) {
    this.w.damagePlayer(p, dmg, zone, e.id, e.name, kind, pen, crit);
  }

  // ------------------------------------------------------------------ damage taken
  /** Player hit this enemy. Returns damage dealt after armour. */
  damage(e: Enemy, attacker: PlayerState | undefined, dmg: number, zone: HitZone, kind: DamageKind = 'projectile', pen = 0): { dealt: number; absorbed: number; killed: boolean } {
    if (e.state === 'dead') return { dealt: 0, absorbed: 0, killed: false };
    if (attacker) this.scaleBoss(e); // a sneak attack also starts the fight
    if (e.stunT > 0) dmg = Math.round(dmg * 1.3); // punished while stunned
    const ar = applyArmor(e.armor, zone, dmg, kind, pen, { unbreakable: !!e.type.boss || e.kind === 'miniboss' }); // v1.233.0: boss armour never breaks
    e.hp = Math.max(0, e.hp - ar.damage);
    const now = this.w.elapsed;
    e.lastHurt = now;
    if (e.hp === 0) { this.kill(e, attacker?.id); return { dealt: ar.damage, absorbed: ar.absorbed, killed: true }; }
    const big = (e.kind === 'boss' || e.kind === 'miniboss') && !e.raider;
    if (big && attacker) (e.hurtLog ??= []).push({ p: attacker.id, d: ar.damage, t: now });
    if (big && !e.rage && e.hp < e.maxHp * BOSS_AI.rage.below) { e.rage = true; this.w.pushEvent({ type: 'bossRage', enemy: e.id }); }
    if (attacker) {
      e.awareness = 1.2;
      if (!big || e.target === null || e.state !== 'chase') e.target = attacker.id; // bosses keep their top damager (bossBrain)
      this.raiseAlarm(attacker.id); // dungeon: one hit and everyone comes
      const sees = this.canSee(e, attacker);
      e.lastKnown = sees ? copy(attacker.pos) : this.fuzz(attacker.pos, 3);
      e.lastSeen = now;
      // Anti-cheese: hit from outside its territory and can't hit back → fall back to cover and heal.
      if (this.hunt === null && e.territory && !this.inTerritory(e, attacker.pos, 1 + (e.territory.pursue ?? 0))) {
        const canShoot = e.attacks.some((a) => a.kind === 'ranged' && d2(e.pos, attacker.pos) <= a.range) && sees;
        if (!canShoot && e.state !== 'retreat') { e.cover = null; e.attack = null; this.setState(e, 'retreat'); return { dealt: ar.damage, absorbed: ar.absorbed, killed: false }; }
      }
      // Cowardly categories run for cover when badly hurt.
      const flee = e.type.combat.fleeHp;
      if (flee && this.hunt === null && !e.raider && e.hp < e.maxHp * flee && e.state !== 'retreat') { e.cover = null; e.attack = null; this.setState(e, 'retreat'); return { dealt: ar.damage, absorbed: ar.absorbed, killed: false }; }
      if (e.state !== 'retreat') this.setState(e, 'chase');
    }
    return { dealt: ar.damage, absorbed: ar.absorbed, killed: false };
  }

  private kill(e: Enemy, killer?: number) {
    e.state = 'dead'; e.attack = null; e.vel = v3(); e.engaged = false;
    // Body becomes a searchable container: rolled loot + worn armour (with its remaining durability).
    const items = [...e.loot];
    // The weapon and worn armour used in the fight drop as the SAME item instances: same uid, rarity,
    // stats and whatever durability is left. Nothing is re-rolled on death.
    const dc = e.dropChance;
    for (const [st, ch] of [[e.weapon, dc?.weapon], [e.armor.helmet, dc?.helmet], [e.armor.armor, dc?.armor]] as const) if (st && !ITEMS[st.def].legacy && this.rng.next() < (ch ?? e.wornDrop)) items.push(st);
    const tangled = (e.tangleT ?? 0) > 0;
    for (let n = (e.bolas ?? 0) + (tangled ? 1 : 0); n > 0; n--) items.push({ def: 'bolas', qty: 1 }); // unthrown + the one round its legs
    e.tangleT = 0;
    // v1.212.0: building materials in their pockets (main map only)
    if (!this.w.map.dungeon) {
      const MD: Partial<Record<string, [string, number, number, number]>> = { scavenger: ['planks', 0.4, 3, 6], bandit: ['scrap', 0.35, 1, 3], elite: ['planks', 0.35, 4, 8] };
      const md = MD[e.kind];
      if (md && (e.raider || this.rng.next() < md[1])) items.push({ def: md[0], qty: (md[2] + Math.floor(this.rng.next() * (md[3] - md[2] + 1))) * (e.raider ? 2 : 1) }); // raiders always carry some (double)
    }
    e.bodyId = this.w.addBody(e.pos, `${e.name} body`, items);
    this.w.noise(e.pos, 12, null);
    this.w.pushEvent({ type: 'enemyKilled', enemy: e.id, name: e.name, boss: !!e.type.boss, kind: e.kind, ...(e.tag ? { tag: e.tag } : {}), ...(killer !== undefined ? { killer } : {}),
      // v1.196.0: how it died (for tasks)
      ...(killer !== undefined && e.lastHit ? { w: e.lastHit.w, head: e.lastHit.head, dist: e.lastHit.dist } : {}),
      ...(tangled ? { tangled } : {}), ...(e.area === 'road' ? { patrol: true } : {}), ...(killer !== undefined && e.hitBy?.[killer] === 'm' ? { pure: true } : {}) });
  }

  /** Hitboxes for projectile / melee checks (scaled for big enemies). */
  hitboxes(e: Enemy) {
    const s = e.type.scale, p = e.pos;
    const hb = (y0: number, y1: number, half: number, zone: HitZone) => ({ min: v3(p.x - half * s, p.y + y0 * s, p.z - half * s), max: v3(p.x + half * s, p.y + y1 * s, p.z + half * s), zone });
    return [hb(1.45, 1.8, 0.15, 'head'), hb(0.85, 1.45, 0.26, 'body'), hb(0, 0.85, 0.22, 'legs')];
  }
  zoneMul(z: HitZone) { return ZONE_MUL[z]; }
}
