// Deterministic fixed-step game simulation with no rendering dependencies.
// Designed to run unchanged on a future authoritative server for 6 players.
import { AIM, AXE, meleeSpec, BANDAGE, BOLAS, BANDAGE_LOOT, BOW, BREAKABLE, FIST, RAID, DAMAGE, EXTRACT_TYPES, GUARANTEED_KEYS, INTERACT, MAX_PLAYERS, FRIENDLY_FIRE, GUN, PLAYER, TARGET } from './config';
import { rollFromSource, rollItem, rollRarity, stat, isBroken , upgradeInventory } from './itemGen';
import { BROKEN_WEAPON_DAMAGE, LOOT_MIX, LOOT_SOURCES, STAT_RANGES } from './lootConfig';
import { ITEMS, ItemStack } from './items';
import { applyArmor, durabilityOf, moveMultiplier, type DamageKind, type HitZone } from './armor';
import { EnemySystem } from './ai/EnemySystem';
import { NOISE, BOLAS_ATTACK } from './ai/enemyConfig';
import { ExtractInfo, consumeRequirements, insideZone, requirementsMet } from './extraction';
import * as Inv from './inventory';
import type { InvAction, Inventory, SlotRef } from './inventory';
import { Rng, makeRng } from './rng';
import type { Box, ExtractPoint, LootTier, MapData } from './mapData';
import { V3, clamp, copy, forward, segBox, v3 } from './math';
import { type Lock, type LockPlace, LOCK_PLACES, TOOL_NAME, lockCentre, openKey } from './locks';
import { BoxGrid, isFree, moveBody } from './physics';
import { Btn, InputCmd, PlayerSnapshot, SimEvent } from './protocol';
import { FIRE } from './crashSite';
import { DUNGEONS } from './dungeons';
import { areaAt } from './areas';
import { CORPSE_TIME, PIECE_NAME } from './building';
import { BuildSystem } from './buildSystem';
import { PurgeSystem } from './purge';
import { PIECES } from './building';
/** v1.221.0: 'no clock' on the main map (≈ 31 years) */
const UNTIMED = 1e9;
/** v1.221.1 (Dainis): seconds of 'You died' before you wake up on your sleeping mat */
export const RESPAWN_PAUSE = 3;

export interface PlayerState {
  id: number; slot: number; pos: V3; prevPos: V3; vel: V3; yaw: number; pitch: number;
  crouch: boolean; grounded: boolean; hp: number;
  drawing: boolean; draw: number; cooldown: number; prevButtons: number; lastSeq: number;
  inv: Inventory; // 20-slot backpack + equipment slots
  active: number; // weapon index: 0 primary, 1 secondary, 2 melee
  useT: number; // seconds into bandage use, -1 when idle
  swingT: number; // seconds into axe swing, -1 when idle
  meleeCd: number;
  /** v1.209.0 build hammer: seconds held on the current job, its length, its key, next knock; last time hurt (raid s) */
  buildT?: number; buildDur?: number; buildKey?: string; knockT?: number; hurtAt?: number;
  /** v1.221.1: seconds left of the death pause after a sleeping-mat respawn (frozen, safe, screen shows 'You died') */ downT?: number;
  /** Raid outcome for this player. Anything but 'alive' means they are out of the raid. */
  /** Permanent unlocks brought in from the profile (v1.175.0: 'ice_pick' opens the Mountain climb extraction). */
  perma?: string[];
  /** v1.219.0 permanent tools' wear (tool id → durability left); never lost, repaired at a workbench */
  tools?: Record<string, number>;
  /** v1.203.0: a 4th party member uses a spawn slot of the other side but belongs to its party's side (exits). */
  side?: 'north' | 'south';
  status: 'alive' | 'extracted' | 'dead' | 'mia' | 'dungeon'; // dungeon = left the main raid for a dungeon (v1.162.0)
  /** Extraction in progress (zone id + seconds spent), null when not extracting. */
  extracting: { id: string; t: number } | null;
  /** standing in a hidden dungeon entrance with its clue: seconds so far (v1.162.0) */
  portal: { id: string; t: number; /** v1.242.0 ids of friends still missing */ w?: string } | null;
  inZone: string | null; // extract zone the player is standing in (for "locked"/"key" feedback)
  extractedAt: string | null;
  endedAt: number; // raid seconds when the player's raid ended
  deathCause: string | null;
  /** Id of the player who killed this one (PvP), else null. */
  killedBy: number | null;
  stepAcc: number; // distance walked since the last footstep noise
  /** Bolas (v1.181.0): wrapped round the legs → slow until cut off; cutT = seconds into cutting (-1 = not cutting). */
  tangled: boolean; cutT: number; throwCd: number;
  /** Firearms (Dec 2026): seconds into a reload (-1 = not reloading) and the recoil bloom that grows while firing. */
  reloadT?: number; bloom?: number; /** v1.235.0 round type the running reload loads */ reloadAmmo?: string;
}
/** Loose loot. `item` is the full instance (equipment keeps its uid/stats/durability). */
export interface LootState { id: number; def: string; qty: number; pos: V3; dur?: number; item?: ItemStack; /** raid time it rots away (a dead player's things) */ exp?: number }
export interface ContainerState { id: number; pos: V3; items: ItemStack[]; opened: boolean; kind: 'box' | 'body'; label: string }
/** Breakable crate / barrel (v1.122.0). pos = base centre; it breaks after `max` hits and drops `items`. */
export interface BreakableState {
  id: number; kind: 'crate' | 'barrel'; tone: 'yellow' | 'red'; pos: V3; box: Box;
  hits: number; max: number; items: ItemStack[]; broken: boolean;
}
export type Interactable =
  | { type: 'loot'; id: number; label: string }
  | { type: 'breakable'; id: number; label: string }
  | { type: 'container'; id: number; label: string }
  | { type: 'door'; id: number; label: string }
  | { type: 'storage'; id: number; label: string }
  | { type: 'bed'; id: number; label: string }
  | { type: 'bench'; id: number; label: string }
  | { type: 'lock'; id: number; label: string };
export interface TargetState { id: number; pos: V3; yaw: number; hp: number; dead: boolean; respawnIn: number }
export interface ArrowState {
  id: number; owner: number; pos: V3; vel: V3; age: number; stuck: boolean; dmg: number; fromEnemy: boolean;
  ammo?: string; // 'arrows' | 'stones' (what you pick back up)
  power?: number; origin?: V3; range?: number; crit?: number; critMult?: number; pen?: number; gravity?: number;
}

type Zone = 'head' | 'body' | 'legs';
interface Hitbox { min: V3; max: V3; zone: Zone }

/** Axis-aligned humanoid hitboxes from feet position, scaled by current height. */
export function humanoidHitboxes(p: V3, height: number): Hitbox[] {
  const s = height / PLAYER.height;
  const hb = (y0: number, y1: number, half: number, zone: Zone): Hitbox => ({
    min: v3(p.x - half, p.y + y0 * s, p.z - half), max: v3(p.x + half, p.y + y1 * s, p.z + half), zone,
  });
  return [hb(1.45, 1.8, 0.15, 'head'), hb(0.85, 1.45, 0.26, 'body'), hb(0, 0.85, 0.22, 'legs')];
}

/** Building materials every player gets in the backpack at the start of a main-map raid (v1.208.1). */
export const START_MATS = { planks: 40 }; // v1.219.0: metal only from the locked garage

export class World {
  players = new Map<number, PlayerState>();
  targets: TargetState[] = [];
  arrows: ArrowState[] = [];
  loot: LootState[] = [];
  /** v1.211.0: where each player last died (their things lie there until `exp`) — for the minimap */
  deathSpots = new Map<number, { x: number; z: number; exp: number }>();
  containers: ContainerState[] = [];
  breakables: BreakableState[] = [];
  events: SimEvent[] = [];
  tick = 0;
  /** Seconds left in the raid. At zero every player still inside is lost (MIA). */
  raidTimeLeft: number;
  readonly duration: number;
  /** Players can hurt each other (off in co-op, v1.203.0). */
  friendlyFire = FRIENDLY_FIRE;
  readonly grid: BoxGrid;
  /** Pieces players built (Dec 2026, sim/buildSystem). */
  readonly build: BuildSystem;
  /** v1.215.0: raider waves drawn by your base */
  readonly purge: PurgeSystem;
  ai!: EnemySystem;
  private nextId = 1000;
  private rng: Rng;

  constructor(public map: MapData, public seed = (Math.random() * 2 ** 31) | 0, duration = RAID.duration) {
    this.rng = makeRng(seed);
    // v1.221.0: the main map has no time limit any more (a dungeon keeps its clock)
    if (!map.dungeon && !RAID.extracts) duration = UNTIMED;
    this.duration = this.raidTimeLeft = duration;
    this.grid = new BoxGrid(map.boxes);
    for (const l of map.locks ?? []) this.lockBox.set(l.box, l);
    this.build = new BuildSystem(this);
    this.purge = new PurgeSystem(this);
    const t = map.targetSpawn;
    if (RAID.practiceTarget) this.targets.push({ id: this.nextId++, pos: copy(t.pos), yaw: t.yaw, hp: TARGET.maxHp, dead: false, respawnIn: 0 });
    this.spawnLoot();
    this.ai = new EnemySystem(this, makeRng(seed ^ 0x5eed));
    this.ai.spawnAll(() => this.nextId++);
    this.spawnBandages();
    this.spawnBolas();
    this.spawnClues();
    this.rebalanceLoot();
    this.spawnRounds();
    // building materials lying ready next to the spawns and on the road by Warehouse 2 (Dec 2026)
    for (const m of this.map.materials ?? []) this.loot.push({ id: this.nextId++, def: m.def, qty: m.qty, pos: copy(m.pos), item: { def: m.def, qty: m.qty } });
    // TEST (Dec 2026, Dainis): an AKR-47 with a full magazine + HP rounds lying next to the planks, to try it at once
    const gr = makeRng(seed ^ 0x47a6);
    for (const g of this.map.testGuns ?? []) {
      const it = rollItem(g.def, g.rarity, gr); it.mag = ITEMS[g.def].gun?.mag ?? 0;
      this.loot.push({ id: this.nextId++, def: g.def, qty: 1, pos: copy(g.pos), dur: it.dur, item: it });
    }
  }

  /** v1.196.0: less armour, more scrap / ammo / repair kits (LOOT_MIX). Own random stream: the raid layout stays the same. */
  private rebalanceLoot() {
    const r = makeRng(this.seed ^ 0x10a7b1), M = LOOT_MIX;
    const isArmor = (st: ItemStack) => ['armor', 'helmet'].includes(ITEMS[st.def].category) && !ITEMS[st.def].exclusive;
    for (const b of this.breakables) {
      b.items = b.items.map((st) => (isArmor(st) && r.next() < M.crateArmorCut ? { def: 'scrap', qty: r.int(1, 3) } : st));
      if (r.next() < M.crateScrap) b.items.push({ def: 'scrap', qty: r.int(1, 3) });
      if (r.next() < M.crateAmmo) b.items.push(r.next() < 0.5 ? { def: 'bandage', qty: r.int(1, 2) } : { def: 'scrap', qty: r.int(1, 3) });
    }
    // v1.220.0 MATERIALS ONLY on the main map: gear in crates + loose spots → building materials; bigger bags
    const dg = !!this.map.dungeon;
    if (!dg && M.mapMaterialsOnly) {
      const matFor = (x: number, z: number): ItemStack => {
        const a = areaAt(this.map, x, z);
        if (a === 'depot1') return { def: 'bricks', qty: r.int(6, 12) };
        if (a === 'garage') return { def: 'metal_sheet', qty: r.int(3, 6) };
        return r.next() < 0.65 ? { def: 'planks', qty: r.int(5, 12) } : { def: 'scrap', qty: r.int(1, 3) };
      };
      for (const b of this.breakables) {
        b.items = b.items.map((st) => (st.uid && !ITEMS[st.def].exclusive ? matFor(b.pos.x, b.pos.z) : st));
        if (b.tone === 'red' && r.next() < M.mapHiking) b.items.push({ def: 'backpack_hiking', qty: 1 });
      }
      for (const l of this.loot) if (l.item?.uid) { const m = matFor(l.pos.x, l.pos.z); l.def = m.def; l.qty = m.qty; l.item = m; }
      for (const e of this.ai.enemies) if (!e.type.boss && e.kind !== 'miniboss') {
        e.loot = e.loot.filter((st) => !st.uid); e.wornDrop = 0;
        if (e.kind === 'scavenger' && r.next() < 0.5) e.loot.push({ def: 'planks', qty: r.int(2, 5) });
      }
    }
    if (dg) for (const b of this.breakables) {
      if (r.next() < M.dungeonHiking) b.items.push({ def: 'backpack_hiking', qty: 1 });
      else if (b.tone === 'red' && r.next() < M.dungeonMilitary) b.items.push({ def: 'backpack_military', qty: 1 });
    }
    if (dg) for (const e of this.ai.enemies) if (e.kind === 'miniboss' && r.next() < M.dungeonBossMilitary) e.loot.push({ def: 'backpack_military', qty: 1 });
    // Repair kits (v1.199.0): rare on purpose — one per boss, one per dungeon, 1–2 on the whole main map.
    const kitCrates = r.shuffle(this.breakables.filter((c) => !c.broken));
    const nMap = this.map.dungeon ? M.dungeonRepair : r.int(M.mapRepair[0], M.mapRepair[1]);
    for (const c of kitCrates.slice(0, nMap)) c.items.push({ def: 'repair_kit', qty: 1 });
    for (const l of this.map.lootPoints) if (r.next() < M.spotScrap) {
      const st: ItemStack = { def: 'scrap', qty: r.int(1, 2) };
      this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: { x: l.pos.x, y: l.pos.y, z: l.pos.z + 0.3 }, item: st });
    }
    for (const e of this.ai.enemies) {
      const boss = !!e.type.boss || e.kind === 'miniboss';
      let gear = 0;
      e.loot = e.loot.filter((st) => {
        if (!st.uid) return true;
        gear++;
        if (boss) return gear === 1 || r.next() >= M.bossExtraCut;
        return !isArmor(st) || r.next() >= M.enemyArmorCut;
      });
      if (boss) e.loot.push({ def: 'repair_kit', qty: M.bossRepair });
    }
  }

  /** v1.235.0: rifle rounds (LOOT_MIX.rounds) — own random stream so the rest of the raid's layout never moves. */
  private spawnRounds() {
    const r = makeRng((this.seed ^ 0xa770) >>> 0), R = LOOT_MIX.rounds as Record<string, [number, number, number]>;
    const dg = !!this.map.dungeon, mil = (x: number, z: number) => !dg && areaAt(this.map, x, z) === 'military' ? (LOOT_MIX.rounds.militaryMul as number) : 1;
    const roll = (k: string, m = 1): number => { const [c, a, b] = R[k]; return r.next() < c * m ? r.int(a, b) : 0; };
    for (const b of this.breakables) {
      const m = mil(b.pos.x, b.pos.z);
      const hp = dg ? roll('dungeonHp') : b.tone === 'red' ? roll('redHp', m) : roll('crateHp', m);
      const ap = dg ? roll('dungeonAp') : b.tone === 'red' ? roll('redAp', m) : 0;
      if (hp) b.items.push({ def: 'rounds_hp', qty: hp });
      if (ap) b.items.push({ def: 'rounds_ap', qty: ap });
    }
    if (!dg) for (const l of this.map.lootPoints) {
      const q = roll('spotHp', mil(l.pos.x, l.pos.z));
      if (q) { const st: ItemStack = { def: 'rounds_hp', qty: q }; this.loot.push({ id: this.nextId++, def: st.def, qty: q, pos: { x: l.pos.x + 0.3, y: l.pos.y, z: l.pos.z }, item: st }); }
    }
    for (const e of this.ai.enemies) if (e.type.boss || e.kind === 'miniboss') {
      const hp = roll('bossHp'), ap = roll('bossAp');
      if (hp) e.loot.push({ def: 'rounds_hp', qty: hp });
      if (ap) e.loot.push({ def: 'rounds_ap', qty: ap });
    }
  }

  /** v1.196.0: courier task items for one player (only while their task is active). Placed at loot spots of the right
   *  area (spread = each in another area); own random stream per player. */
  private spawnQuests(pid: number, list: NonNullable<Inventory['quests']>) {
    const r = makeRng(this.seed ^ 0x9e57 ^ (pid * 7919));
    const dg = this.map.dungeon?.id;
    const at = (where: string) => this.map.lootPoints.filter((l) => where === 'any' ? !dg : where.startsWith('dungeon:') ? where === `dungeon:${dg}` : !dg && areaAt(this.map, l.pos.x, l.pos.z) === where);
    for (const q of list) {
      const areas = q.spread ? r.shuffle([...q.where]) : q.where;
      const spots: { pos: V3 }[] = [];
      if (q.spread) { for (const a of areas) { if (spots.length >= q.n) break; const c = at(a); if (c.length) spots.push(r.pick(c)); } }
      else { const c = r.shuffle(areas.flatMap(at)); spots.push(...c.slice(0, q.n)); }
      spots.forEach((l, k) => {
        const st: ItemStack = { def: q.def, qty: 1 };
        this.loot.push({ id: this.nextId++, def: q.def, qty: 1, pos: { x: l.pos.x - 0.25 + k * 0.05, y: l.pos.y, z: l.pos.z + 0.35 }, item: st });
      });
    }
  }

  // ---- Dungeons (v1.162.0) --------------------------------------------------------------------
  /** Dungeons already entered from this raid (one player per dungeon per raid; v1.165.0: each dungeon on its own). */
  usedDungeons = new Set<string>();
  /** First dungeon entered (older tests / tools). */
  get dungeonUsed(): string | null { return this.usedDungeons.values().next().value ?? null; }
  /** Where each dungeon's clue was put this raid (tests / dev): breakable id or enemy id. */
  clues: Record<string, { dungeon: string; in: 'crate' | 'enemy'; id: number }> = {};
  get clueAt() { return this.clues.factory ?? null; }
  /** Dungeon map: all guards + the boss down → `t` seconds to the automatic extraction (the timer stops). */
  clear: { t: number } | null = null;
  /** Each dungeon with an entrance on this map hides at most one clue per raid, in a breakable crate/barrel or
   *  on an enemy, from its own random stream (so the dungeons never change each other's clues). */
  private spawnClues() {
    const ids = [...new Set((this.map.entrances ?? []).map((e) => e.dungeon))];
    const taken = new Set<string>();
    for (const id of ids) {
      const d = DUNGEONS[id];
      if (!d) continue;
      const r = makeRng(this.seed ^ d.clueSeed);
      if (r.next() >= d.clueChance) continue;
      const crates = this.breakables.filter((b) => (!d.clueRedOnly || b.tone === 'red') && !taken.has('b' + b.id));
      const foes = this.ai.enemies.filter((e) => !e.type.boss && e.kind !== 'miniboss' && !(d.clueNoScav && e.kind === 'scavenger') && !taken.has('e' + e.id));
      const onEnemy = foes.length && (!crates.length || r.next() < d.clueOnEnemy);
      if (onEnemy) { const e = r.pick(foes); e.loot.push({ def: d.clue, qty: 1 }); this.clues[id] = { dungeon: id, in: 'enemy', id: e.id }; taken.add('e' + e.id); }
      else if (crates.length) { const b = r.pick(crates); b.items.push({ def: d.clue, qty: 1 }); this.clues[id] = { dungeon: id, in: 'crate', id: b.id }; taken.add('b' + b.id); }
    }
  }
  /** Carries this dungeon's clue in the backpack. */
  hasClue(p: PlayerState, dungeon: string) { const c = DUNGEONS[dungeon]?.clue; return !!c && p.inv.backpack.some((s) => s?.def === c); }
  private updatePortal(p: PlayerState, dt: number) {
    const ents = this.map.entrances;
    if (!ents?.length) return;
    const e = ents.find((x) => p.pos.x >= x.min.x && p.pos.x <= x.max.x && p.pos.z >= x.min.z && p.pos.z <= x.max.z && p.pos.y >= x.min.y && p.pos.y <= x.max.y && this.hasClue(p, x.dungeon));
    const taken = !!e && this.usedDungeons.has(e.dungeon);
    if (!e || taken || (p.portal && p.portal.id !== e.dungeon)) {
      if (p.portal) { this.events.push({ type: 'dungeonCancel', player: p.id, dungeon: p.portal.id, reason: taken ? 'Someone else got there first' : 'Left the area' }); p.portal = null; }
      return;
    }
    const d = DUNGEONS[e.dungeon];
    if (!p.portal) { p.portal = { id: d.id, t: 0 }; this.events.push({ type: 'dungeonStart', player: p.id, dungeon: d.id, duration: d.transfer }); return; }
    // v1.242.0 (Tarkov-like): the WHOLE party goes in together — every living friend must stand in the entrance too
    const inE = (q: PlayerState) => q.pos.x >= e.min.x && q.pos.x <= e.max.x && q.pos.z >= e.min.z && q.pos.z <= e.max.z && q.pos.y >= e.min.y - 0.5 && q.pos.y <= e.max.y;
    const party = [...this.players.values()].filter((q) => q.status === 'alive');
    const waiting = party.filter((q) => !inE(q)).map((q) => q.id);
    const wk = waiting.join(',');
    if (wk !== (p.portal.w ?? '')) { p.portal.w = wk; this.events.push({ type: 'dungeonWait', player: p.id, dungeon: d.id, waiting }); }
    if (waiting.length) { p.portal.t = 0; return; } // the clock starts again once everyone is there
    p.portal.t += dt;
    if (p.portal.t >= d.transfer) {
      this.usedDungeons.add(d.id);
      const ids = party.map((q) => q.id);
      for (const q of party) {
        q.status = 'dungeon'; q.portal = null; q.extracting = null; q.useT = -1; q.vel = v3(); q.endedAt = this.elapsed;
        this.events.push({ type: 'dungeonEnter', player: q.id, dungeon: d.id, party: ids, carrier: p.id });
      }
    }
  }
  /** Dungeon map: watch for the full clear, then count down to the automatic extraction. */
  private updateClear(dt: number) {
    const dg = this.map.dungeon;
    if (!dg) return;
    if (!this.clear) {
      const foes = this.ai.enemies.filter((e) => e.tag === dg.guardTag || e.tag === dg.bossTag);
      if (foes.length && foes.every((e) => e.state === 'dead')) {
        this.clear = { t: DUNGEONS[dg.id]?.clearCountdown ?? 0 };
        this.events.push({ type: 'dungeonCleared', countdown: this.clear.t });
      }
      return;
    }
    if (!(DUNGEONS[dg.id]?.clearCountdown > 0)) return; // no timer: take your time, leave when you want
    this.clear.t = Math.max(0, this.clear.t - dt);
    if (this.clear.t === 0) for (const p of this.players.values()) if (p.status === 'alive') this.leaveDungeon(p.id);
  }
  /** v1.184.0: after the clear the player loots in peace and leaves when they want (X / LEAVE NOW). */
  leaveDungeon(id: number) {
    const dg = this.map.dungeon, p = this.players.get(id);
    if (!dg || !this.clear || !p || p.status !== 'alive') return false;
    p.extractedAt = DUNGEONS[dg.id]?.name ?? 'Dungeon'; this.endRaid(p, 'extracted');
    return true;
  }
  /** Does this map run on a clock? (dungeons yes; the main map only in the old extraction mode) */
  get timed() { return this.duration < UNTIMED; }
  /** v1.221.0: back to camp with everything you carry — only out of a fight (not hurt for 10 s, nobody hunting you
   *  nearby). Returns '' when it worked, else why not. */
  leaveToCamp(id: number, force = false): string {
    const p = this.players.get(id);
    if (!p || p.status !== 'alive') return 'You are not in the raid';
    if (this.map.dungeon) return 'Finish the dungeon first';
    const lock = force ? 0 : this.build.combatLock(p);
    if (lock > 0) return `You can't leave during a fight (${Math.ceil(lock)} s)`;
    p.extractedAt = 'Camp'; this.endRaid(p, 'extracted');
    return '';
  }
  /** v1.221.0: a player comes back out of a cleared dungeon: standing at its entrance, with what they carried out of it. */
  returnFromDungeon(id: number, dungeon: string, inv: Inventory, hp: number, tools?: Record<string, number>): boolean {
    const p = this.players.get(id);
    if (!p || p.status !== 'dungeon') return false;
    const en = (this.map.entrances ?? []).find((e) => e.dungeon === dungeon);
    const x = en ? (en.min.x + en.max.x) / 2 : p.pos.x, z = en ? (en.min.z + en.max.z) / 2 : p.pos.z;
    const top = en ? en.max.y : p.pos.y + 1;
    p.inv = inv;
    { const n = Inv.bagSize(inv); if (inv.backpack.length !== n) inv.backpack = Inv.repack(inv.backpack, Math.max(n, inv.backpack.filter(Boolean).length))!; }
    if (tools) p.tools = { ...tools };
    p.hp = Math.max(1, Math.min(PLAYER.maxHp, hp));
    p.pos = v3(x, this.groundAt(x, top, z), z); p.prevPos = copy(p.pos); p.vel = v3();
    p.status = 'alive'; p.portal = null; p.extracting = null; p.inZone = null; p.useT = -1; p.endedAt = 0;
    p.hurtAt = this.elapsed; // a moment to look round before building
    this.events.push({ type: 'dungeonReturn', player: id, dungeon });
    return true;
  }
  /** Dungeon guards / boss still standing: [guards down, guards, boss down, bosses]. */
  dungeonTally() {
    const dg = this.map.dungeon;
    if (!dg) return null;
    const g = this.ai.enemies.filter((e) => e.tag === dg.guardTag), b = this.ai.enemies.filter((e) => e.tag === dg.bossTag);
    return { guards: g.filter((e) => e.state === 'dead').length, guardsAll: g.length, boss: b.filter((e) => e.state === 'dead').length, bossAll: b.length };
  }

  /** Raid seconds elapsed. */
  get elapsed() { return this.duration - this.raidTimeLeft; }

  /** Raid-start loot (v1.122.0): loose spots hold ammo (and now and then an axe); weapons + armour are only
   *  inside breakable crates/barrels (rarity by area: the boss chamber + storage are best). */
  private spawnLoot() {
    // v1.240.0: arrows + stones are gone — a loose spot now and then has a few HP rounds, else planks
    const dg = !!this.map.dungeon; // dungeons: more rounds, bandages instead of planks
    const ammo = (): ItemStack => (this.rng.next() < (dg ? 0.5 : 0.3) ? { def: 'rounds_hp', qty: this.rng.int(2, 6) } : dg ? { def: 'bandage', qty: this.rng.int(1, 2) } : { def: 'planks', qty: this.rng.int(3, 6) });
    for (const l of this.map.lootPoints) {
      if (this.rng.next() > 0.55) continue; // not every spot is filled
      const st = this.rng.next() < BREAKABLE.axeChance ? rollItem('axe', rollRarity(LOOT_SOURCES[l.tier].rarity, this.rng), this.rng) : ammo();
      this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: copy(l.pos), item: st });
    }
    for (const c of this.map.containers) {
      const tone = c.tier === 'high' ? 'red' : 'yellow';
      const items: ItemStack[] = [];
      for (let i = 0, n = this.rng.int(1, 2) + (tone === 'red' && this.rng.next() < 0.35 ? 1 : 0); i < n; i++) items.push(rollFromSource(c.source ?? c.tier, this.rng));
      if (this.rng.next() < 0.5) items.push(ammo());
      const b = c.box;
      this.breakables.push({ id: this.nextId++, kind: c.kind ?? 'crate', tone, pos: v3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2), box: b,
        hits: 0, max: BREAKABLE.hits[tone], items, broken: false });
    }
    // Bunker keys (extraction tool, not a reward): a few per raid in mid/high crates.
    let keys = 0;
    const good = this.rng.shuffle(this.breakables.filter((_, i) => this.map.containers[i].tier !== 'low'));
    for (const c of good) { if (keys >= (RAID.extracts ? GUARANTEED_KEYS : 0)) break; c.items.push({ def: 'bunker_key', qty: 1 }); keys++; } // v1.221.0: no exits, no keys
  }

  /** Bandages: in some loot spots, storage boxes and on enemies. Own random stream (raid layout unchanged). */
  private spawnBandages() {
    const r = makeRng(this.seed ^ 0xb4d6e);
    for (const l of this.map.lootPoints) if (r.next() < BANDAGE_LOOT.spot) {
      const st: ItemStack = { def: 'bandage', qty: r.int(1, 2) };
      this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: { x: l.pos.x + 0.3, y: l.pos.y, z: l.pos.z + 0.15 }, item: st });
    }
    for (const c of this.breakables) if (r.next() < BANDAGE_LOOT.box) c.items.push({ def: 'bandage', qty: r.int(1, 2) });
    for (const e of this.ai.enemies) { const ch = BANDAGE_LOOT.enemy[e.kind] ?? 0; if (r.next() < ch) e.loot.push({ def: 'bandage', qty: e.type.boss || e.kind === 'miniboss' ? 2 : 1 }); }
  }

  /** Bolas (v1.181.0): a few in loot spots and crates, and some enemies carry one (they throw it at you).
   *  Own random stream, so nothing else in the raid moves. */
  private spawnBolas() {
    const r = makeRng(this.seed ^ 0xb01a5);
    for (const l of this.map.lootPoints) if (r.next() < BOLAS.loot.spot) {
      const st: ItemStack = { def: 'bolas', qty: 1 };
      this.loot.push({ id: this.nextId++, def: st.def, qty: 1, pos: { x: l.pos.x - 0.3, y: l.pos.y, z: l.pos.z - 0.15 }, item: st });
    }
    for (const c of this.breakables) if (r.next() < BOLAS.loot.box) c.items.push({ def: 'bolas', qty: 1 });
    for (const e of this.ai.enemies) if (r.next() < (BOLAS.carry[e.kind] ?? 0)) { e.bolas = 1; e.attacks.push(BOLAS_ATTACK); }
  }

  /** Unique spawn per player: up to MAX_PLAYERS (6) players over the map's spawn points (6). */
  freeSlots() {
    const taken = new Set([...this.players.values()].map((p) => p.slot));
    return this.map.spawns.map((s) => s.slot).filter((s) => !taken.has(s));
  }

  spawnOf(p: PlayerState) { return this.map.spawns[p.slot]; }
  /** Players spawning north may only extract south, and vice versa. */
  allowedExtracts(p: PlayerState): ExtractPoint[] {
    if (!RAID.extracts) return []; // v1.221.0: exits don't work any more (their props stay on the map)
    const side = p.side ?? this.spawnOf(p).side;
    // v1.175.0: an exit that needs a permanent unlock (the Mountain climb) only exists for players who have it
    return this.map.extracts.filter((e) => e.side !== side && (!e.needs || (p.perma ?? []).includes(e.needs)));
  }

  /** Extraction status for one zone, as this player sees it. */
  extractInfo(p: PlayerState, e: ExtractPoint): ExtractInfo {
    const type = EXTRACT_TYPES[e.type];
    const opensIn = Math.max(0, type.opensAt - this.elapsed);
    const missing = requirementsMet(this, p, type);
    const ex = p.extracting && p.extracting.id === e.id ? p.extracting : null;
    const status = ex ? 'extracting' : opensIn > 0 ? 'locked' : missing.length ? 'requirement' : 'available';
    return { point: e, type, status, opensIn, missing, progress: ex ? ex.t / type.countdown : 0, remaining: ex ? type.countdown - ex.t : type.countdown };
  }

  addPlayer(id: number, slot?: number, kit?: Inventory | null): PlayerState {
    let free = this.freeSlots();
    if (!free.length && this.map.dungeon) free = this.map.spawns.map((x) => x.slot); // v1.242.0 a party shares the dungeon's one way in
    if (!free.length || this.players.size >= MAX_PLAYERS) throw new Error('Raid is full');
    if (slot === undefined || !free.includes(slot)) slot = this.rng.pick(free);
    const sp = this.map.spawns[slot];
    const p: PlayerState = {
      id, slot, pos: copy(sp.pos), prevPos: copy(sp.pos), vel: v3(), yaw: sp.yaw, pitch: 0,
      crouch: false, grounded: false, hp: PLAYER.maxHp,
      drawing: false, draw: 0, cooldown: 0, prevButtons: 0, lastSeq: 0,
      inv: Inv.newInventory(Inv.bagOf('backpack_basic')), active: 2, useT: -1, swingT: -1, meleeCd: 0,
      status: 'alive', extracting: null, portal: null, inZone: null, extractedAt: null, endedAt: 0, deathCause: null, killedBy: null, stepAcc: 0,
      tangled: false, cutT: -1, throwCd: 0,
    };
    if (kit) {
      // Gear brought in from the previous raid (extracted). Deep copy so the profile is never shared.
      p.inv = JSON.parse(JSON.stringify(kit));
      upgradeInventory(p.inv); // v1.240.0 old bows / arrows from saved worlds
      p.perma = [...(kit.perma ?? [])]; delete p.inv.perma; // permanent unlocks (v1.175.0) live on the player, not in the bag
      p.tools = { ...((kit as any).tools ?? {}) }; delete (p.inv as any).tools; // v1.219.0 permanent tools' wear
      if (kit.quests?.length) this.spawnQuests(id, kit.quests); // v1.196.0
      delete p.inv.quests;
      if (!p.inv.equip.backpack) p.inv.equip.backpack = { def: 'backpack_basic', qty: 1 };
      { const n = Inv.bagSize(p.inv); if (p.inv.backpack.length !== n) p.inv.backpack = Inv.repack(p.inv.backpack, Math.max(n, p.inv.backpack.filter(Boolean).length))!; } // v1.220.0 the bag sets the size
      p.active = [0, 1, 2].find((i) => this.weaponIn(p, i)) ?? 2;
      if (this.count(p, 'bolas')) this.autoQuick(p, 'bolas');
    } else {
      // Fresh starter kit: axe in the melee slot + empty basic backpack.
      p.inv.equip.melee = this.starterAxe(p.id); // v1.230.1: a real Common axe (a bare {def:'axe'} had no damage stat = 0 damage)
      p.inv.equip.backpack = { def: 'backpack_basic', qty: 1 };
    }
    // v1.208.1: on the main map everyone starts with enough to try the build hammer (B) at once
    if (this.map.materials?.length) Inv.add(p.inv, 'planks', START_MATS.planks);
    this.players.set(id, p);
    // v1.219.0: places this player has opened before stay open (for the whole party in co-op)
    for (const l of this.map.locks ?? []) if (p.perma?.includes(openKey(l.place))) this.openPlace(l.place, null);
    this.events.push({ type: 'spawned', player: id, slot });
    return p;
  }

  // ---- Items -----------------------------------------------------------
  /** A throwable that isn't on the hotbar yet goes into the first free quick slot (v1.181.0: the bolas). */
  private autoQuick(p: PlayerState, def: string) {
    if (ITEMS[def]?.use !== 'bolas' || p.inv.quick.includes(def)) return;
    const i = p.inv.quick.indexOf(null);
    if (i >= 0) p.inv.quick[i] = def;
  }
  count(p: PlayerState, def: string) { return Inv.count(p.inv, def); }
  addItem(p: PlayerState, def: string, qty: number, dur?: number): number {
    // Equipment always exists as a unique rolled instance (Common when granted directly, e.g. dev tools / tests).
    if (ITEMS[def]?.equipment && STAT_RANGES[def]) {
      let n = 0;
      for (let i = 0; i < qty; i++) n += Inv.addStack(p.inv, rollItem(def, 'common', this.rng));
      return n;
    }
    return Inv.add(p.inv, def, qty, dur);
  }
  /** Add an exact item instance (keeps uid/stats/durability). */
  addStack(p: PlayerState, st: ItemStack): number { return Inv.addStack(p.inv, st); }
  removeItem(p: PlayerState, def: string, qty: number): boolean { return Inv.remove(p.inv, def, qty); }
  /** v1.230.1: the axe you get at the start / after waking on your mat = a Common axe with real stats (own rng stream). */
  private starterAxe(pid: number) { return rollItem('axe', 'common', makeRng(this.seed ^ 0xa4e ^ (pid * 7919) ^ Math.round(this.elapsed * 1000))); }
  weaponIn(p: PlayerState, slot: number) { const s = Inv.WEAPON_SLOTS[slot]; return s ? p.inv.equip[s] : null; }

  /** Apply a validated inventory request (future: received from the client over the network). */
  inventoryAction(id: number, a: InvAction): boolean {
    const p = this.players.get(id);
    if (!p || p.status !== 'alive') return false;
    let ok = false;
    switch (a.type) {
      case 'move':
        // v1.220.0: the bag slot sets the backpack size — wearing a new bag goes through swapBag, taking one off is refused
        if (a.to.kind === 'eq' && a.to.slot === 'backpack' && a.from.kind === 'bp') { ok = this.swapBag(p, a.from.i); break; }
        if (a.from.kind === 'eq' && a.from.slot === 'backpack') { this.events.push({ type: 'invFail', player: id, reason: 'Put on another backpack to swap it' }); return false; }
        ok = Inv.move(p.inv, a.from, a.to); break;
      case 'equip': ok = this.equip(p, a.from); break;
      case 'unequip': {
        if (a.from.kind !== 'eq') break;
        if (a.from.slot === 'backpack') { this.events.push({ type: 'invFail', player: id, reason: 'Put on another backpack to swap it' }); return false; }
        const i = Inv.firstEmpty(p.inv);
        if (i < 0) { this.events.push({ type: 'invFail', player: id, reason: 'Backpack is full' }); return false; }
        ok = Inv.move(p.inv, a.from, { kind: 'bp', i });
        break;
      }
      case 'use': ok = this.useItem(p, a.from); break;
      case 'quickHeal': ok = this.startBandage(p); break;
      case 'assignQuick': {
        if (!Number.isInteger(a.index) || a.index < 0 || a.index >= Inv.QUICK_SLOTS) break;
        if (a.def !== null && !ITEMS[a.def]?.quick) { this.events.push({ type: 'invFail', player: id, reason: "Only consumables go on the hotbar" }); break; }
        if (a.def) p.inv.quick = p.inv.quick.map((d) => (d === a.def ? null : d)); // one slot per item type
        p.inv.quick[a.index] = a.def; ok = true;
        break;
      }
      case 'useQuick': {
        const def = p.inv.quick[a.index];
        if (!def) break;
        if (this.count(p, def) <= 0) { this.events.push({ type: 'invFail', player: id, reason: `No ${ITEMS[def].name.toLowerCase()} left` }); break; }
        const i = p.inv.backpack.findIndex((s) => s?.def === def);
        ok = this.useItem(p, { kind: 'bp', i });
        break;
      }
      case 'drop': if (a.from.kind === 'eq' && a.from.slot === 'backpack') { this.events.push({ type: 'invFail', player: id, reason: 'Put on another backpack to swap it' }); return false; } ok = this.drop(p, a.from); break;
      case 'boxPut': ok = this.build.boxPut(p, a.box, a.from); break;
      case 'boxTake': ok = this.build.boxTake(p, a.box, a.i); break;
      case 'benchRepair': ok = this.build.benchRepair(p, a.bench, a.from); break;
      case 'benchMake': ok = this.build.benchMake(p, a.bench, a.recipe); break;
      case 'benchTool': ok = this.build.benchRepairTool(p, a.bench, a.tool as any); break;
    }
    if (ok) this.fixActiveWeapon(p);
    return ok;
  }

  private equip(p: PlayerState, from: SlotRef): boolean {
    const s = Inv.validRef(from, p.inv) ? Inv.get(p.inv, from) : null;
    if (!s || from.kind !== 'bp') return false;
    const slots = ITEMS[s.def].equip;
    if (!slots) { this.events.push({ type: 'invFail', player: p.id, reason: `${ITEMS[s.def].name} can't be equipped` }); return false; }
    // Prefer an empty slot, otherwise replace the weapon currently in hand.
    const activeSlot = Inv.WEAPON_SLOTS[p.active];
    const target = slots.find((sl) => !p.inv.equip[sl]) ?? (slots.includes(activeSlot) ? activeSlot : slots[0]);
    if (target === 'backpack') return this.swapBag(p, from.i);
    return Inv.move(p.inv, from, { kind: 'eq', slot: target });
  }
  /** v1.220.0: put on a backpack from your bag: the backpack re-packs to the new size; the old bag (unless it's the
   *  starter bag) drops at your feet. Refused if your things don't fit in a smaller bag. */
  private swapBag(p: PlayerState, i: number): boolean {
    const bag = p.inv.backpack[i];
    if (!bag) return false;
    const rest = p.inv.backpack.map((s, k) => (k === i ? null : s));
    const old = p.inv.equip.backpack, n = Inv.bagOf(bag.def), packed = Inv.repack(rest, n);
    if (!packed) { this.events.push({ type: 'invFail', player: p.id, reason: `Your things don't fit in a ${n}-slot bag` }); return false; }
    p.inv.backpack = packed; p.inv.equip.backpack = bag;
    if (old && !ITEMS[old.def].fixed) this.dropStackAt(old, p.pos);
    this.events.push({ type: 'pickup', player: p.id, def: bag.def, qty: 1 });
    return true;
  }

  private useItem(p: PlayerState, from: SlotRef): boolean {
    const s = Inv.validRef(from, p.inv) ? Inv.get(p.inv, from) : null;
    if (!s) return false;
    const d = ITEMS[s.def];
    if (d.use === 'bandage') {
      if (from.kind !== 'bp') return false;
      return this.startBandage(p);
    }
    if (d.use === 'bolas') return from.kind === 'bp' && this.throwBolas(p);
    if (d.use === 'repair') return from.kind === 'bp' && this.useRepairKit(p);
    if (d.weapon) return from.kind === 'bp' ? this.equip(p, from) : false;
    const reason = d.category === 'valuable' ? `${d.name} has no use in a raid.` : `${d.name} can't be used yet.`;
    this.events.push({ type: 'invFail', player: p.id, reason });
    return false;
  }

  private startBandage(p: PlayerState): boolean {
    const fail = (reason: string) => { this.events.push({ type: 'invFail', player: p.id, reason }); return false; };
    if (p.useT >= 0) return fail('Already bandaging');
    if (this.count(p, 'bandage') <= 0) return fail('No bandages');
    if (p.hp >= PLAYER.maxHp) return fail('Health is already full');
    p.useT = 0; p.drawing = false; p.draw = 0;
    this.events.push({ type: 'useStarted', player: p.id, def: 'bandage', duration: BANDAGE.duration });
    return true;
  }

  /** v1.199.0: a repair kit in a raid = the most worn equipped piece (armour, helmet, weapon) back to full; kit used up. */
  private useRepairKit(p: PlayerState): boolean {
    const fail = (reason: string) => { this.events.push({ type: 'invFail', player: p.id, reason }); return false; };
    let best: ItemStack | null = null, worst = 1;
    for (const st of Object.values(p.inv.equip)) {
      const du = st ? durabilityOf(st) : null;
      if (!st || !du || du.cur >= du.max) continue;
      const f = du.cur / du.max;
      if (f < worst) { worst = f; best = st; }
    }
    if (!best) return fail('Nothing you wear or carry is worn');
    if (!this.removeItem(p, 'repair_kit', 1)) return fail('No repair kit');
    best.dur = durabilityOf(best)!.max;
    this.events.push({ type: 'repaired', player: p.id, def: best.def });
    return true;
  }

  /** Throw a bolas where you look (no damage; it wraps round the legs of whoever it hits). */
  private throwBolas(p: PlayerState): boolean {
    const fail = (reason: string) => { this.events.push({ type: 'invFail', player: p.id, reason }); return false; };
    if (p.cutT >= 0) return fail('Cutting yourself free');
    if (p.throwCd > 0) return fail('Not ready to throw yet');
    if (this.count(p, 'bolas') <= 0) return fail('No bolas left');
    this.cancelUse(p, 'Threw a bolas');
    const f = forward(p.yaw, Math.max(-1.2, p.pitch - BOLAS.lift)) /* lift = aim a touch higher (positive pitch looks down) */, e = this.eyePos(p), sp = BOLAS.speed;
    const a: ArrowState = {
      id: this.nextId++, owner: p.id, age: 0, stuck: false, fromEnemy: false, ammo: 'bolas', dmg: 0, power: 1,
      origin: copy(e), gravity: BOLAS.gravity, pos: v3(e.x + f.x * 0.5, e.y - 0.15 + f.y * 0.5, e.z + f.z * 0.5), vel: v3(f.x * sp, f.y * sp, f.z * sp),
    };
    this.arrows.push(a);
    this.removeItem(p, 'bolas', 1);
    p.throwCd = BOLAS.throwCd;
    this.noise(p.pos, NOISE.meleeSwing, p.id);
    this.events.push({ type: 'bolasThrown', owner: p.id, arrow: a.id });
    return true;
  }

  /** Highest floor under a point (box tops; 0 when there is none). */
  groundAt(x: number, y: number, z: number) {
    let g = -Infinity;
    for (const b of this.grid.near(x, z, x, z)) {
      if (b.kind === 'foliage' || b.kind === 'tape' || x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z || b.max.y > y + 0.15) continue;
      if (b.max.y > g) g = b.max.y;
    }
    return g === -Infinity ? 0 : g;
  }
  /** Drop an item on the floor under a point (a missed / shaken-off bolas). */
  /** A whole stack (keeps its stats / uid) dropped on the floor here (v1.210.0: smashed storage boxes). */
  dropStackAt(st: ItemStack, at: V3) {
    this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: v3(at.x, this.groundAt(at.x, at.y + 0.5, at.z), at.z), dur: st.dur, item: st });
  }
  dropItemAt(def: string, qty: number, at: V3) {
    const st: ItemStack = { def, qty };
    this.loot.push({ id: this.nextId++, def, qty, pos: v3(at.x, this.groundAt(at.x, at.y + 0.5, at.z), at.z), item: st });
  }
  /** A bolas caught someone. Returns false when it couldn't (already tangled) → it falls to the floor. */
  private tangle(id: number, owner: number): boolean {
    const p = this.players.get(id);
    if (p) {
      if (p.status !== 'alive' || p.tangled) return false;
      p.tangled = true; p.cutT = -1;
      this.cancelUse(p, 'Tangled');
      this.events.push({ type: 'tangled', player: id, by: owner });
      return true;
    }
    const en = this.ai.byId(id);
    if (!en || en.state === 'dead' || (en.tangleT ?? 0) > 0) return false;
    en.tangleT = BOLAS.npc[en.kind] ?? 2;
    if (en.attack?.def.kind === 'charge') en.attack = null;
    const att = this.players.get(owner);
    if (att) this.ai.damage(en, att, 0, 'legs', 'projectile'); // no damage, but now it knows who threw it
    this.events.push({ type: 'enemyTangled', enemy: id, time: en.tangleT, by: owner });
    return true;
  }

  private cancelUse(p: PlayerState, reason: string) {
    if (p.useT < 0) return;
    p.useT = -1;
    this.events.push({ type: 'useCancelled', player: p.id, reason });
  }

  private drop(p: PlayerState, from: SlotRef): boolean {
    const st = Inv.take(p.inv, from);
    if (!st) return false;
    // Place it on the floor just in front of the player (or at their feet if a wall is there).
    const f = forward(p.yaw, 0);
    let pos = v3(p.pos.x + f.x * 0.7, p.pos.y, p.pos.z + f.z * 0.7);
    if (!isFree(v3(pos.x, pos.y + 0.02, pos.z), 0.1, 0.2, this.grid.near(pos.x, pos.z, pos.x, pos.z))) pos = v3(p.pos.x, p.pos.y, p.pos.z);
    this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos, dur: st.dur, item: st });
    if (p.useT >= 0 && this.count(p, 'bandage') === 0) this.cancelUse(p, 'No bandages left');
    this.events.push({ type: 'dropped', player: p.id, def: st.def, qty: st.qty });
    return true;
  }

  /** If the weapon in hand was removed, switch to the other weapon slot. */
  private fixActiveWeapon(p: PlayerState) {
    if (p.active !== 3 && !this.weaponIn(p, p.active)) {
      const next = [0, 1, 2].find((i) => this.weaponIn(p, i));
      if (next !== undefined) { p.active = next; p.drawing = false; p.draw = 0; }
    }
    if (p.useT >= 0 && this.count(p, 'bandage') === 0) this.cancelUse(p, 'No bandages left');
  }

  /** Reload hook. The bow nocks arrows automatically and the axe needs none, so nothing reloads yet;
   *  weapons with magazines (e.g. a future crossbow) will implement it here. */
  /** Firearms (Dec 2026): the gun in hand (its stack + rules), or null. */
  gunOf(p: PlayerState) { const w = this.weaponItem(p), g = w ? ITEMS[w.def].gun : undefined; return w && g ? { w, g, ammo: w.magAmmo ?? ITEMS[w.def].ammo! } : null; }
  /** rounds in the gun's magazine */
  magOf(p: PlayerState) { const gn = this.gunOf(p); return gn ? gn.w.mag ?? 0 : 0; }
  /** v1.235.0: which round type R would load — the same type while the magazine isn't full, otherwise (or when
   *  that type ran out) the next type you carry = R on a full magazine switches HP ⇄ AP. */
  private reloadAmmo(p: PlayerState) {
    const gn = this.gunOf(p);
    if (!gn) return null;
    const list = gn.g.ammos ?? [gn.ammo];
    if ((gn.w.mag ?? 0) < gn.g.mag && this.count(p, gn.ammo) > 0) return gn.ammo;
    const i = list.indexOf(gn.ammo);
    for (let k = 1; k < list.length; k++) { const t = list[(i + k) % list.length]; if (this.count(p, t) > 0) return t; }
    return null;
  }
  canReload(p: PlayerState) { return !!this.gunOf(p) && (p.reloadT ?? -1) < 0 && !!this.reloadAmmo(p); }
  private reload(p: PlayerState) {
    if (!this.canReload(p)) return;
    p.reloadT = 0; p.reloadAmmo = this.reloadAmmo(p)!; this.cancelUse(p, 'Reloading');
    this.events.push({ type: 'gunReload', player: p.id, done: false });
  }
  /** Ticks a reload; when it's done the magazine is filled from the backpack's rounds (switching type puts the old
   *  rounds back in the backpack first). */
  private stepReload(p: PlayerState, dt: number) {
    if ((p.reloadT ?? -1) < 0) return;
    const gn = this.gunOf(p);
    if (!gn) { p.reloadT = -1; return; }
    p.reloadT! += dt;
    if (p.reloadT! < gn.g.reload) return;
    const t = p.reloadAmmo ?? gn.ammo;
    if (t !== gn.ammo) { const back = gn.w.mag ?? 0; gn.w.mag = 0; if (back > 0) { const left = back - this.addItem(p, gn.ammo, back); if (left > 0) this.dropItemAt(gn.ammo, left, p.pos); } }
    gn.w.magAmmo = t === ITEMS[gn.w.def].ammo ? undefined : t;
    const want = gn.g.mag - (gn.w.mag ?? 0), got = Math.min(want, this.count(p, t));
    if (got > 0) { this.removeItem(p, t, got); gn.w.mag = (gn.w.mag ?? 0) + got; }
    p.reloadT = -1; p.reloadAmmo = undefined;
    this.events.push({ type: 'gunReload', player: p.id, done: true });
  }

  // ---- Hooks used by the AI ----------------------------------------------------------------
  pushEvent(e: SimEvent) { this.events.push(e); }
  /** Make a noise: enemies within earshot investigate the spot. */
  noise(pos: V3, radius: number, source: number | null) { if (radius > 0) this.ai.hear(pos, radius, source); }
  spawnArrow(owner: number, pos: V3, vel: V3, dmg: number, ammo = 'arrows', extra: Partial<ArrowState> = {}) {
    this.arrows.push({ id: this.nextId++, owner, pos, vel, age: 0, stuck: false, dmg, ammo, fromEnemy: this.ai?.isEnemy(owner) ?? false, ...extra });
  }
  /** Searchable body left by a dead enemy. */
  addBody(pos: V3, label: string, items: ItemStack[]) {
    const id = this.nextId++;
    this.containers.push({ id, pos: v3(pos.x, 0.5, pos.z), items, opened: false, kind: 'body', label });
    return id;
  }
  /** Damage to a player from any source; armour on the hit zone absorbs part of it. */
  damagePlayer(p: PlayerState, dmg: number, zone: HitZone, from: number, fromName: string, kind: DamageKind = 'projectile', pen = 0, crit = false) {
    if (p.status !== 'alive' || (p.downT ?? 0) > 0) return;
    const ar = applyArmor(p.inv.equip, zone, dmg, kind, pen);
    p.hp = Math.max(0, p.hp - ar.damage);
    this.cancelUse(p, 'Took damage');
    if (ar.damage > 0) { p.hurtAt = this.elapsed; p.buildT = 0; p.buildKey = ''; } // v1.209.0: a hit stops the hammer + locks building
    const src = this.ai.byId(from);
    this.events.push({ type: 'playerHit', player: p.id, damage: ar.damage, absorbed: ar.absorbed, zone, from: src ? copy(src.pos) : null, broke: ar.broke ? ar.piece : null, kind, crit });
    if (p.hp === 0) { p.deathCause = fromName; this.endRaid(p, 'dead'); }
  }
  /** The weapon item in hand (stats are read from the item instance). */
  weaponItem(p: PlayerState) { return this.weaponIn(p, p.active); }
  /** Legacy helper: speed/recovery of the weapon in hand. */
  weaponStats(p: PlayerState) {
    const w = this.weaponItem(p);
    return { speed: stat(w, 'speed') || 1, recovery: stat(w, 'recovery') || 1 };
  }
  /** Ammo item the weapon in hand uses (null for melee). */
  ammoFor(p: PlayerState) { const w = this.weaponItem(p); return w ? ITEMS[w.def].ammo ?? null : null; }
  /** Wear one point of durability from the weapon in hand. */
  private wearWeapon(p: PlayerState) {
    const w = this.weaponItem(p);
    if (w && w.stats && (w.dur ?? 0) > 0) { w.dur = Math.max(0, (w.dur ?? 0) - 1); if (w.dur === 0) this.events.push({ type: 'invFail', player: p.id, reason: `${ITEMS[w.def].name} broke: damage halved` }); }
  }

  /** Countdown runs only while the player stays inside an open zone they are allowed to use. */
  private updateExtraction(p: PlayerState, dt: number) {
    if (!RAID.extracts) return;
    const zone = this.allowedExtracts(p).find((e) => insideZone(p, e)) ?? null;
    if (zone?.id !== p.inZone) {
      p.inZone = zone?.id ?? null;
      if (zone) {
        const info = this.extractInfo(p, zone);
        if (info.status === 'locked') this.events.push({ type: 'extractBlocked', player: p.id, extract: zone.id, reason: `opens in ${Math.ceil(info.opensIn)}s` });
        else if (info.status === 'requirement') this.events.push({ type: 'extractBlocked', player: p.id, extract: zone.id, reason: `needs ${info.missing.join(', ')}` });
      }
    }
    if (p.extracting) {
      const e = this.map.extracts.find((x) => x.id === p.extracting!.id)!;
      if (!zone || zone.id !== e.id) { p.extracting = null; this.events.push({ type: 'extractCancelled', player: p.id, extract: e.id, reason: 'Left the zone' }); return; }
      const t = EXTRACT_TYPES[e.type];
      if (requirementsMet(this, p, t).length) { p.extracting = null; this.events.push({ type: 'extractCancelled', player: p.id, extract: e.id, reason: 'Requirement lost' }); return; }
      p.extracting.t += dt;
      if (p.extracting.t >= t.countdown) {
        consumeRequirements(this, p, t); // e.g. the bunker key is used up only now
        p.extractedAt = e.id;
        this.endRaid(p, 'extracted');
      }
      return;
    }
    if (zone && this.extractInfo(p, zone).status === 'available') {
      p.extracting = { id: zone.id, t: 0 };
      // Only sent to this player (never broadcast to others once networking exists).
      this.events.push({ type: 'extractStarted', player: p.id, extract: zone.id, duration: EXTRACT_TYPES[zone.type].countdown });
    }
  }

  private endRaid(p: PlayerState, outcome: 'extracted' | 'dead' | 'mia') {
    if (p.status !== 'alive') return;
    if (outcome === 'dead' && !this.map.dungeon && this.respawn(p)) return; // v1.211.0: a sleeping mat = wake up there
    if (p.portal) { this.events.push({ type: 'dungeonCancel', player: p.id, dungeon: p.portal.id, reason: outcome === 'dead' ? 'You died' : 'Raid over' }); p.portal = null; }
    p.status = outcome; p.extracting = null; p.useT = -1; p.tangled = false; p.cutT = -1; p.drawing = false; p.draw = 0; p.vel = v3();
    p.endedAt = this.elapsed;
    this.events.push({ type: 'raidEnded', player: p.id, outcome });
  }

  /** v1.211.0: died on the main map with a sleeping mat: everything you carried drops where you fell (anyone can take it,
   *  it rots away after CORPSE_TIME), you wake up on your mat with a fresh axe and an empty backpack. */
  private respawn(p: PlayerState): boolean {
    const bed = this.build.bedOf(p.id);
    if (!bed) return false;
    const stacks: ItemStack[] = [];
    for (const st of p.inv.backpack) if (st) stacks.push(st);
    for (const st of Object.values(p.inv.equip)) if (st && !ITEMS[st.def]?.fixed) stacks.push(st);
    const exp = this.elapsed + CORPSE_TIME, at = copy(p.pos);
    stacks.forEach((st, k) => {
      const a = k * 2.4, r = 0.35 + 0.12 * k;
      this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: v3(at.x + Math.cos(a) * r, this.groundAt(at.x + Math.cos(a) * r, at.y + 0.5, at.z + Math.sin(a) * r), at.z + Math.sin(a) * r), dur: st.dur, item: st, exp });
    });
    if (p.portal) { this.events.push({ type: 'dungeonCancel', player: p.id, dungeon: p.portal.id, reason: 'You died' }); p.portal = null; }
    p.inv = Inv.newInventory(Inv.bagOf('backpack_basic'));
    p.inv.equip.melee = this.starterAxe(p.id); p.inv.equip.backpack = { def: 'backpack_basic', qty: 1 };
    const top = this.build.storageTop(bed);
    p.pos = v3(top.x, top.y + 0.1, top.z); p.prevPos = copy(p.pos); p.vel = v3();
    p.hp = PLAYER.maxHp; p.active = 2; p.extracting = null; p.useT = -1; p.tangled = false; p.cutT = -1; p.drawing = false; p.draw = 0;
    p.buildT = 0; p.buildKey = ''; p.hurtAt = this.elapsed;
    p.downT = RESPAWN_PAUSE; // v1.221.1: a short 'You died' pause before you wake up (no instant teleport)
    const cause = p.deathCause ?? 'Killed'; p.deathCause = null;
    if (stacks.length) this.deathSpots.set(p.id, { x: at.x, z: at.z, exp });
    this.events.push({ type: 'respawned', player: p.id, x: at.x, y: at.y, z: at.z, cause });
    return true;
  }

  /** Player chose to leave the raid (counts as a failed raid: gear lost). */
  forfeit(id: number) {
    const p = this.players.get(id);
    if (!p || p.status !== 'alive') return;
    p.deathCause = 'Left the raid';
    this.endRaid(p, 'mia');
  }

  /** Developer-only: kill the player (to test death loss). */
  devKill(id: number) {
    const p = this.players.get(id);
    if (!p || p.status !== 'alive') return;
    p.hp = 0; p.deathCause = 'Developer kill';
    this.endRaid(p, 'dead');
  }
  /** Developer-only: jump the raid clock forward. */
  devSkipTime(sec: number) { this.raidTimeLeft = Math.max(0.05, this.raidTimeLeft - sec); }

  /** Developer-only test damage. Leaves at least 1 HP (death arrives with Stage C). */
  devDamage(id: number, amount: number) {
    const p = this.players.get(id);
    if (!p || p.status !== 'alive') return;
    p.hp = Math.max(1, p.hp - amount);
    this.cancelUse(p, 'Took damage');
    this.events.push({ type: 'hurt', player: id, damage: amount });
  }

  activeWeapon(p: PlayerState): 'axe' | 'bow' | 'shooter' | null {
    const s = this.weaponIn(p, p.active);
    return s ? ITEMS[s.def].weapon ?? null : null;
  }

  // ---------------------------------------------------------------- v1.219.0 locked places
  /** lock collision box → its lock */
  lockBox = new Map<Box, Lock>();
  /** places opened in this raid (ids of LOCK_PLACES) */
  opened = new Set<LockPlace>();
  isOpen(l: Lock) { return this.opened.has(l.place); }
  /** Open every barrier of a place for good: collision out, the enemies' walk grid follows. `by` = the player who
   *  broke in (null = already open from a profile, no event). */
  openPlace(place: LockPlace, by: number | null) {
    if (this.opened.has(place)) return;
    this.opened.add(place);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const l of this.map.locks ?? []) if (l.place === place) {
      this.grid.remove(l.box);
      x0 = Math.min(x0, l.box.min.x); z0 = Math.min(z0, l.box.min.z); x1 = Math.max(x1, l.box.max.x); z1 = Math.max(z1, l.box.max.z);
    }
    if (this.ai && x0 < x1) this.ai.buildChanged(x0 - 1, z0 - 1, x1 + 1, z1 + 1);
    if (by !== null) this.events.push({ type: 'lockOpened', player: by, place });
  }
  /** Can this player work on this lock? '' = yes, else why not. */
  lockBlock(p: PlayerState, l: Lock): string {
    const tool = LOCK_PLACES[l.place].tool;
    if (!tool) return '';
    if (!p.perma?.includes(tool)) return `Locked tight. You need a ${TOOL_NAME[tool]}`;
    if ((p.tools?.[tool] ?? 0) <= 0) return `Your ${TOOL_NAME[tool]} is worn out. Repair it at a workbench`;
    return '';
  }

  /** What the player is looking at and can use. Same rule on client (prompt) and server (action). */
  findInteractable(p: PlayerState): Interactable | null {
    const e = this.eyePos(p), f = forward(p.yaw, p.pitch);
    let best: Interactable | null = null, bestScore = -Infinity;
    const consider = (pos: V3, make: () => Interactable) => {
      const dx = pos.x - e.x, dy = pos.y + 0.1 - e.y, dz = pos.z - e.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > INTERACT.range) return;
      const dot = d > 0.01 ? (dx * f.x + dy * f.y + dz * f.z) / d : 1;
      const flat = Math.hypot(dx, dz) < 1.0; // standing on it counts even when not looking
      if (dot < 0.6 && !flat) return;
      const score = dot * 2 - d;
      if (score > bestScore) { bestScore = score; best = make(); }
    };
    for (const l of this.loot) consider(l.pos, () => ({ type: 'loot', id: l.id, label: `${ITEMS[l.def].name}${l.qty > 1 ? ` ×${l.qty}` : ''}` }));
    for (const c of this.containers) if (!c.opened) consider(c.pos, () => ({ type: 'container', id: c.id, label: c.label }));
    for (const d of this.build.doors()) consider(this.build.doorPos(d), () => ({ type: 'door', id: d.id, label: d.open ? 'Close the door' : 'Open the door' }));
    for (const b of this.build.benches()) consider(this.build.storageTop(b), () => ({ type: 'bench', id: b.id, label: 'Use the workbench (repair, make)' }));
    for (const l of this.map.locks ?? []) if (!this.isOpen(l)) consider(lockCentre(l), () => {
      const why = this.lockBlock(p, l), tool = LOCK_PLACES[l.place].tool;
      return { type: 'lock', id: l.id, label: why || (tool ? `Locked. Hold the build hammer (B) on it to open it with your ${TOOL_NAME[tool]}` : 'Barricaded. Hold the build hammer (B) on it to break in') };
    });
    for (const b of this.build.beds()) consider(this.build.storageTop(b), () => ({ type: 'bed', id: b.id, label: b.own?.includes(p.id) ? 'Your sleeping mat (you wake up here)' : 'Sleep here (make it your respawn point)' }));
    for (const b of this.build.storages()) { const c = this.build.storageTop(b); consider(c, () => ({ type: 'storage', id: b.id, label: `Open the ${PIECE_NAME[b.k].toLowerCase()} (${b.items!.filter(Boolean).length}/${b.items!.length})` })); }
    for (const b of this.breakables) if (!b.broken) consider(v3(b.pos.x, b.box.max.y, b.pos.z), () => ({ type: 'breakable', id: b.id,
      label: `${b.tone === 'red' ? 'Red' : 'Yellow'} ${b.kind} · ${b.max - b.hits} hit${b.max - b.hits > 1 ? 's' : ''} to break` }));
    return best;
  }

  private interact(p: PlayerState) {
    const it = this.findInteractable(p);
    if (!it) return;
    if (it.type === 'breakable') { this.events.push({ type: 'invFail', player: p.id, reason: 'Hit it to break it open' }); return; }
    if (it.type === 'door') { this.build.toggleDoor(p, it.id); return; }
    if (it.type === 'storage') return; // the client opens the box window (StorageUI)
    if (it.type === 'bed') { this.build.claimBed(p, it.id); return; }
    if (it.type === 'bench') return; // the client opens the bench window
    if (it.type === 'lock') { this.events.push({ type: 'invFail', player: p.id, reason: it.label }); return; }
    if (it.type === 'loot') {
      const i = this.loot.findIndex((l) => l.id === it.id);
      const l = this.loot[i];
      const got = l.item && l.item.uid ? this.addStack(p, l.item) : this.addItem(p, l.def, l.qty, l.dur); // only what fits; the rest stays on the floor
      if (!got) { this.events.push({ type: 'invFail', player: p.id, reason: 'Backpack is full' }); return; }
      l.qty -= got;
      if (!l.qty) this.loot.splice(i, 1);
      this.autoQuick(p, l.def);
      this.events.push({ type: 'pickup', player: p.id, def: l.def, qty: got });
    } else {
      const c = this.containers.find((x) => x.id === it.id)!;
      c.opened = true;
      // Stage A: contents pop out on top of the box as loose loot. Stage B shows them in "Nearby loot".
      c.items.forEach((st, k) => {
        const off = (k - (c.items.length - 1) / 2) * 0.35;
        this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: v3(c.pos.x + off, c.pos.y, c.pos.z), dur: st.dur, item: st });
      });
      this.events.push({ type: 'containerOpened', player: p.id, container: c.id, count: c.items.length });
      this.noise(c.pos, NOISE.container, p.id);
      c.items = [];
    }
  }

  removePlayer(id: number) { this.players.delete(id); }

  step(dt: number, inputs: Map<number, InputCmd>) {
    this.tick++;
    if (this.ai) { this.purge.step(dt); this.build.stepDefences(dt); }
    if (this.tick % 60 === 0 && this.loot.some((l) => l.exp !== undefined && l.exp < this.elapsed)) this.loot = this.loot.filter((l) => l.exp === undefined || l.exp >= this.elapsed); // dead players' things rot away
    if (!this.clear) this.raidTimeLeft = Math.max(0, this.raidTimeLeft - dt); // a cleared dungeon stops the clock
    if (this.raidTimeLeft === 0 && this.timed) {
      // Raid over: anyone still inside is missing in action and loses everything they carry.
      for (const p of this.players.values()) if (p.status === 'alive') this.endRaid(p, 'mia');
    }
    for (const p of this.players.values()) {
      p.prevPos = copy(p.pos);
      if (p.status !== 'alive') continue;
      if ((p.downT ?? 0) > 0) { p.downT = Math.max(0, p.downT! - dt); p.vel = v3(); continue; } // v1.221.1 death pause: frozen, safe
      const cmd = inputs.get(p.id);
      if (cmd) this.applyInput(p, cmd, dt);
      this.burn(p, dt);
      this.updateExtraction(p, dt);
      if (p.status === 'alive') this.updatePortal(p, dt);
    }
    this.ai.update(dt);
    this.updateClear(dt);
    this.stepArrows(dt);
    for (const t of this.targets) {
      if (t.dead && (t.respawnIn -= dt) <= 0) {
        t.dead = false; t.hp = TARGET.maxHp;
        this.events.push({ type: 'respawn', id: t.id });
      }
    }
  }

  /** Fires at the UFO crash site: standing in one hurts every FIRE.tick seconds (legs, armour doesn't help). */
  private fireT = new Map<number, number>();
  inFire(pos: V3) { return [...(this.map.crash?.fires ?? []), ...(this.map.heli?.fires.filter((f) => !f.noBurn) ?? [])].some((f) => Math.hypot(pos.x - f.x, pos.z - f.z) < f.r && pos.y < 1.2); }
  private burn(p: PlayerState, dt: number) {
    if (p.status !== 'alive' || !this.inFire(p.pos)) { this.fireT.set(p.id, FIRE.tick * 0.6); return; } // first touch burns quickly
    const t = (this.fireT.get(p.id) ?? 0) + dt;
    if (t >= FIRE.tick) { this.fireT.set(p.id, t - FIRE.tick); this.damagePlayer(p, FIRE.damage, 'legs', -1, 'Fire', 'melee'); }
    else this.fireT.set(p.id, t);
  }

  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }

  height(p: PlayerState) { return p.crouch ? PLAYER.crouchHeight : PLAYER.height; }

  /** Movement only (crouch, walk, jump, collisions, footsteps). Online guests run this locally for their own body. */
  movePlayer(p: PlayerState, held: number, pressed: number, cmd: InputCmd, dt: number) {
    const reach = 1.5; // max move per tick is far smaller; grid query around the player
    const boxes = this.grid.near(p.pos.x - reach, p.pos.z - reach, p.pos.x + reach, p.pos.z + reach);
    // Crouch: stand up only if there is head room.
    const wantCrouch = (held & Btn.Crouch) !== 0;
    if (wantCrouch) p.crouch = true;
    else if (p.crouch && isFree(p.pos, PLAYER.radius, PLAYER.height, boxes)) p.crouch = false;

    // Horizontal movement.
    let mx = clamp(cmd.moveX, -1, 1), mz = clamp(cmd.moveZ, -1, 1);
    const m = Math.hypot(mx, mz);
    if (m > 1) { mx /= m; mz /= m; }
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const wx = cy * mx + sy * mz, wz = -sy * mx + cy * mz;
    let speed = PLAYER.walk;
    if (p.crouch) speed = PLAYER.crouchSpeed;
    else if ((held & Btn.Sprint) && mz > 0.3 && !p.drawing) speed = PLAYER.sprint;
    speed *= moveMultiplier(p.inv.equip);
    if (p.drawing) speed = Math.min(speed, PLAYER.walk * PLAYER.drawingSpeedMul);
    if (held & Btn.Aim) speed = Math.min(speed, PLAYER.walk * AIM.speedMul);
    if (p.tangled) speed = p.cutT >= 0 ? 0 : Math.min(speed, PLAYER.walk * BOLAS.slowMul); // bolas round the legs
    const accel = (p.grounded ? PLAYER.accelGround : PLAYER.accelAir) * dt;
    const dvx = wx * speed - p.vel.x, dvz = wz * speed - p.vel.z;
    const dl = Math.hypot(dvx, dvz);
    const k = dl > accel ? accel / dl : 1;
    p.vel.x += dvx * k; p.vel.z += dvz * k;

    // Jump + gravity.
    if ((pressed & Btn.Jump) && p.grounded && !p.crouch && !p.tangled) { p.vel.y = PLAYER.jumpVel; p.grounded = false; }
    p.vel.y -= PLAYER.gravity * dt;
    const start = copy(p.pos), wasGrounded = p.grounded, H = this.height(p);
    let r = moveBody(p.pos, PLAYER.radius, H, v3(p.vel.x * dt, p.vel.y * dt, p.vel.z * dt), boxes);
    // Step-up: walking into a low ledge (stairs, ramp steps) lifts you onto it (only from the ground,
    // so it never adds to jump height).
    if (wasGrounded && (r.hitX || r.hitZ)) {
      const alt = copy(start);
      const up = moveBody(alt, PLAYER.radius, H, v3(0, PLAYER.stepUp, 0), boxes);
      if (!up.hitCeiling) {
        const hr = moveBody(alt, PLAYER.radius, H, v3(p.vel.x * dt, 0, p.vel.z * dt), boxes);
        const down = moveBody(alt, PLAYER.radius, H, v3(0, -PLAYER.stepUp - 0.02, 0), boxes);
        const gain = (q: V3) => Math.hypot(q.x - start.x, q.z - start.z);
        if (down.grounded && gain(alt) > gain(p.pos) + 0.001) { p.pos = alt; r = { grounded: true, hitCeiling: false, hitX: hr.hitX, hitZ: hr.hitZ }; }
      }
    }
    p.grounded = r.grounded;
    if (r.grounded && p.vel.y < 0) p.vel.y = 0;
    if (r.hitCeiling && p.vel.y > 0) p.vel.y = 0;
    if (r.hitX) p.vel.x = 0;
    if (r.hitZ) p.vel.z = 0;
    this.bodyBlock(p, H, boxes);
    this.footsteps(p, held, cmd.moveZ);
  }

  /** Living enemies and other players are solid: walking into one pushes you back out (through the wall
   *  collision, so never into a wall). Runs on the online guest's own body too, so it bumps the same way. */
  bodyBlock(p: PlayerState, H: number, boxes: Box[]) {
    let px = 0, pz = 0;
    const sep = (x: number, z: number, y: number, hh: number, min: number) => {
      if (p.pos.y > y + hh - 0.15 || y > p.pos.y + H - 0.1) return; // standing on top / passing over
      const dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
      if (d >= min) return;
      if (d < 1e-3) { px -= Math.sin(p.yaw) * (min - d); pz -= Math.cos(p.yaw) * (min - d); return; }
      px += (dx / d) * (min - d); pz += (dz / d) * (min - d);
    };
    for (const e of this.ai?.enemies ?? []) {
      if (e.state === 'dead' || Math.abs(e.pos.x - p.pos.x) > 2.5 || Math.abs(e.pos.z - p.pos.z) > 2.5) continue;
      sep(e.pos.x, e.pos.z, e.pos.y, 1.8 * e.type.scale, PLAYER.radius + 0.38 * e.type.scale);
    }
    for (const o of this.players.values()) if (o !== p && o.status === 'alive') sep(o.pos.x, o.pos.z, o.pos.y, this.height(o), PLAYER.radius * 2);
    if (!px && !pz) return;
    moveBody(p.pos, PLAYER.radius, H, v3(px, 0, pz), boxes);
    // stop pushing into the body you bumped (no sliding speed build-up)
    const L = Math.hypot(px, pz), nx = px / L, nz = pz / L, into = p.vel.x * nx + p.vel.z * nz;
    if (into < 0) { p.vel.x -= into * nx; p.vel.z -= into * nz; }
  }

  private footsteps(p: PlayerState, held: number, mz: number) {
    // Footsteps are noise: sprinting is loud, walking quiet, crouching silent.
    const moved = Math.hypot(p.pos.x - p.prevPos.x, p.pos.z - p.prevPos.z);
    if (p.grounded && moved > 0.001) {
      p.stepAcc += moved;
      if (p.stepAcc > 2.2) {
        p.stepAcc = 0;
        const sprinting = (held & Btn.Sprint) && mz > 0.3 && !p.crouch;
        this.noise(p.pos, p.crouch ? 0 : sprinting ? NOISE.sprint : NOISE.walk, p.id);
      }
    }
  }

  private applyInput(p: PlayerState, cmd: InputCmd, dt: number) {
    const held = cmd.buttons, pressed = held & ~p.prevButtons;
    p.prevButtons = held; p.lastSeq = cmd.seq;
    p.yaw = cmd.yaw; p.pitch = clamp(cmd.pitch, -1.5, 1.5);
    const own = cmd.own;
    if (own && Math.hypot(own.p[0] - p.pos.x, own.p[2] - p.pos.z) < 4 && Math.abs(own.p[1] - p.pos.y) < 4) {
      // Online guest: the guest's own browser moved the body (prediction), we take its position (sanity-checked).
      p.pos = v3(own.p[0], own.p[1], own.p[2]); p.vel = v3(own.v[0], own.v[1], own.v[2]);
      p.crouch = !!own.c; p.grounded = !!own.g;
      this.footsteps(p, held, cmd.moveZ);
    } else this.movePlayer(p, held, pressed, cmd, dt);

    // Weapon selection (only slots that hold a weapon).
    const want = cmd.weapon === 1 || cmd.weapon === 2 || cmd.weapon === 3 ? cmd.weapon : 0;
    if (want !== p.active && (want === 3 || this.weaponIn(p, want)) && p.swingT < 0) {
      p.active = want; p.drawing = false; p.draw = 0; p.reloadT = -1;
    }
    p.throwCd = Math.max(0, p.throwCd - dt);
    if (p.tangled) {
      // E starts cutting the bolas off: stand still, hands busy, done after BOLAS.cutTime seconds.
      if ((pressed & Btn.Interact) && p.cutT < 0) { p.cutT = 0; this.cancelUse(p, 'Cutting the bolas'); this.events.push({ type: 'useStarted', player: p.id, def: 'bolas', duration: BOLAS.cutTime }); }
      if (p.cutT >= 0 && (p.cutT += dt) >= BOLAS.cutTime) { p.tangled = false; p.cutT = -1; this.events.push({ type: 'untangled', player: p.id }); }
      if (p.cutT >= 0) { p.prevButtons = held; p.cooldown = Math.max(0, p.cooldown - dt); p.meleeCd = Math.max(0, p.meleeCd - dt); return; }
    } else if (pressed & Btn.Interact) this.interact(p);
    if (pressed & Btn.Reload) this.reload(p);

    // BUILD HAMMER (weapon 3): fire = place the piece you aimed at (or take one down); nothing else
    if (p.active === 3) {
      p.cooldown = Math.max(0, p.cooldown - dt); p.meleeCd = Math.max(0, p.meleeCd - dt);
      p.drawing = false; p.draw = 0;
      if (p.useT >= 0) this.applyBandage(p, dt);
      const sel = cmd.bs && cmd.bs.every((v) => Number.isInteger(v)) ? [Math.max(0, Math.min(PIECES.length - 1, cmd.bs[0])), Math.max(0, Math.min(2, cmd.bs[1])), cmd.bs[2] & 3] as [number, number, number] : [1, 0, 0] as [number, number, number];
      this.build.work(p, sel, (held & Btn.Fire) !== 0 && p.useT < 0, (pressed & Btn.Fire) !== 0, dt);
      return;
    }
    const weapon = this.activeWeapon(p);
    const fire = (held & Btn.Fire) !== 0;
    if ((pressed & Btn.Fire) && weapon) this.cancelUse(p, 'Attacked');
    if (p.useT >= 0) this.applyBandage(p, dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.meleeCd = Math.max(0, p.meleeCd - dt);

    // Axe: press to swing; damage lands part-way through the swing.
    if (p.swingT >= 0) {
      const before = p.swingT;
      const ms = meleeSpec(this.weaponItem(p)?.def);
      p.swingT += dt * this.weaponStats(p).speed;
      if (before < ms.hitTime && p.swingT >= ms.hitTime) this.meleeHit(p);
      if (p.swingT >= ms.swingTime) p.swingT = -1;
    }
    if ((weapon === 'axe' || !weapon) && (pressed & Btn.Fire) && p.meleeCd === 0 && p.swingT < 0 && p.useT < 0) {
      const ws = this.weaponStats(p);
      p.swingT = 0; p.meleeCd = weapon ? meleeSpec(this.weaponItem(p)?.def).cooldown / ((ws.speed + ws.recovery) / 2) : FIST.cooldown; // no weapon = punch
      this.events.push({ type: 'melee', owner: p.id });
      this.noise(p.pos, NOISE.meleeSwing, p.id);
    }

    // Arrow Thrower + Stone Shooter: fire the moment you press (one shot per tap, no draw bar, never
    // full-auto), then wait the weapon's rolled "time between shots".
    const ammoDef = this.ammoFor(p);
    p.drawing = false; p.draw = 0;
    const gn = this.gunOf(p);
    p.bloom = Math.max(0, (p.bloom ?? 0) - dt * GUN.bloomDecay);
    if (gn) { // Firearms (Dec 2026): magazine, full-auto while held, R / empty trigger = reload
      this.stepReload(p, dt);
      const trig = gn.g.auto ? (held & Btn.Fire) !== 0 : (pressed & Btn.Fire) !== 0;
      if ((p.reloadT ?? -1) < 0 && trig && p.cooldown === 0 && p.useT < 0) {
        if ((gn.w.mag ?? 0) > 0) this.shoot(p, 1);
        else if (pressed & Btn.Fire) { if (this.canReload(p)) this.reload(p); else { this.events.push({ type: 'dryFire', player: p.id }); p.cooldown = 0.25; } }
      }
    } else if (ammoDef && (pressed & Btn.Fire) && p.cooldown === 0 && this.count(p, ammoDef) > 0) this.shoot(p, 1);

    // Pick up stuck arrows by walking over them.
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      const ad = a.ammo ?? 'arrows';
      if (!a.stuck || a.fromEnemy || Inv.roomFor(p.inv, ad) <= 0) continue;
      const dx = a.pos.x - p.pos.x, dz = a.pos.z - p.pos.z, dy = a.pos.y - (p.pos.y + 0.9);
      if (dx * dx + dz * dz < BOW.pickupRadius ** 2 && Math.abs(dy) < 1.6) {
        this.arrows.splice(i, 1); this.addItem(p, ad, 1);
        this.events.push({ type: 'pickup', player: p.id, def: ad, qty: 1 });
      }
    }
  }

  private applyBandage(p: PlayerState, dt: number) {
    p.useT += dt;
    if (p.useT >= BANDAGE.duration) {
      p.useT = -1;
      if (this.removeItem(p, 'bandage', 1)) {
        const before = p.hp;
        p.hp = Math.min(PLAYER.maxHp, p.hp + BANDAGE.heal);
        this.events.push({ type: 'healed', player: p.id, amount: p.hp - before });
      }
    }
  }

  eyePos(p: PlayerState): V3 {
    return v3(p.pos.x, p.pos.y + (p.crouch ? PLAYER.crouchEye : PLAYER.eye), p.pos.z);
  }

  private shoot(p: PlayerState, drawn = p.draw) {
    const w = this.weaponItem(p)!, gun = ITEMS[w.def].gun, ammoDef = gun ? w.magAmmo ?? ITEMS[w.def].ammo! : ITEMS[w.def].ammo!;
    if (gun && w.stats?.durability) { // v1.236.0: worn guns jam
      const f = (w.dur ?? w.stats.durability) / w.stats.durability;
      const ch = f <= 0 ? GUN.brokenJam : f < GUN.jamBelow ? GUN.jamChance : 0;
      if (ch && this.rng.next() < ch) { p.cooldown = GUN.jamClear; this.events.push({ type: 'gunJam', player: p.id }); return; }
    }
    // Accuracy: random spread cone (perfect accuracy = no spread). Guns add recoil bloom (less when aiming / crouched).
    let spread = (1 - stat(w, 'accuracy')) * 0.08;
    if (gun) {
      const aim = (p.prevButtons & Btn.Aim) ? GUN.aimMul : 1, cr = p.crouch ? GUN.crouchMul : 1;
      const sp = Math.hypot(p.vel.x, p.vel.z);
      const mv = !p.grounded ? GUN.airMul : sp > PLAYER.walk + 0.4 ? GUN.sprintMul : sp > 1.2 ? GUN.moveMul : 1;
      spread = (spread + (p.bloom ?? 0)) * aim * cr * mv;
      p.bloom = Math.min(GUN.bloomMax * Math.max(1, (gun.kick ?? 1) / 3), (p.bloom ?? 0) + GUN.bloomPerShot * (gun.kick ?? 1));
    }
    const yaw = p.yaw + (this.rng.next() - 0.5) * 2 * spread, pitch = p.pitch + (this.rng.next() - 0.5) * spread;
    const f = forward(yaw, pitch);
    const power = 0.35 + 0.65 * drawn * drawn;
    const speed = stat(w, 'velocity') * power;
    const e = this.eyePos(p);
    this.noise(p.pos, NOISE.bowShot, p.id);
    const a: ArrowState = {
      id: this.nextId++, owner: p.id, age: 0, stuck: false, fromEnemy: false, ammo: ammoDef,
      dmg: stat(w, 'damage') * (isBroken(w) ? BROKEN_WEAPON_DAMAGE : 1), power, origin: copy(e), range: stat(w, 'range'),
      crit: stat(w, 'critChance'), critMult: stat(w, 'critMult'), pen: stat(w, 'armorPen'), gravity: gun ? GUN.gravity : ammoDef === 'stones' ? 1.15 : 1,
      pos: v3(e.x + f.x * 0.4, e.y + f.y * 0.4, e.z + f.z * 0.4),
      vel: v3(f.x * speed, f.y * speed, f.z * speed),
    };
    this.arrows.push(a);
    if (gun) { w.mag = Math.max(0, (w.mag ?? 0) - 1); this.noise(p.pos, GUN.noise, p.id); }
    else this.removeItem(p, ammoDef, 1);
    p.cooldown = stat(w, 'fireDelay');
    this.wearWeapon(p);
    this.events.push({ type: 'arrowFired', owner: p.id, arrow: a.id, power: drawn });
  }

  private stepArrows(dt: number) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;
      if (a.stuck) { if (a.age > BOW.stuckLife) this.arrows.splice(i, 1); continue; }
      if (a.age > BOW.arrowLife) { this.arrows.splice(i, 1); continue; }
      a.vel.y -= BOW.gravity * (a.gravity ?? 1) * dt;
      const d = v3(a.vel.x * dt, a.vel.y * dt, a.vel.z * dt);

      const bolas = a.ammo === 'bolas';
      if (bolas && a.origin && Math.hypot(a.pos.x - a.origin.x, a.pos.z - a.origin.z) > 26) { this.dropItemAt('bolas', 1, a.pos); this.arrows.splice(i, 1); continue; }
      const gr = bolas ? BOLAS.hitGrow : 0;
      const seg = (hb: Hitbox) => segBox(a.pos, d, gr ? v3(hb.min.x - gr, hb.min.y - gr, hb.min.z - gr) : hb.min, gr ? v3(hb.max.x + gr, hb.max.y + gr, hb.max.z + gr) : hb.max);
      let bestT = 2, victim: { id: number; zone: Zone } | null = null;
      for (const t of this.targets) {
        if (t.dead) continue;
        for (const hb of humanoidHitboxes(t.pos, PLAYER.height)) {
          const tt = seg(hb);
          if (tt >= 0 && tt < bestT) { bestT = tt; victim = { id: t.id, zone: hb.zone }; }
        }
      }
      for (const p of this.players.values()) {
        if (p.id === a.owner || p.status !== 'alive') continue;
        if (!this.friendlyFire && !a.fromEnemy && this.players.has(a.owner)) continue; // co-op: shots fly through friends
        for (const hb of humanoidHitboxes(p.pos, this.height(p))) {
          const tt = seg(hb);
          if (tt >= 0 && tt < bestT) { bestT = tt; victim = { id: p.id, zone: hb.zone }; }
        }
      }
      if (!a.fromEnemy) for (const en of this.ai.enemies) {
        if (en.state === 'dead') continue;
        for (const hb of this.ai.hitboxes(en)) {
          const tt = seg(hb);
          if (tt >= 0 && tt < bestT) { bestT = tt; victim = { id: en.id, zone: hb.zone }; }
        }
      }
      let worldT = 2, worldBox: Box | null = null;
      for (const b of this.grid.near(a.pos.x, a.pos.z, a.pos.x + d.x, a.pos.z + d.z)) {
        if (b.kind === 'foliage' || b.kind === 'tape') continue; // shots go through bushes + cordon tape
        let tt = segBox(a.pos, d, b.min, b.max);
        if (tt >= 0 && b.shot) { tt = -1; for (const q of b.shot) { const t2 = segBox(a.pos, d, q.min, q.max); if (t2 >= 0 && (tt < 0 || t2 < tt)) tt = t2; } } // open racks: only the drawn parts
        if (tt >= 0 && tt < worldT) { worldT = tt; worldBox = b; }
      }
      // a player's arrow / stone hitting a crate or barrel = one hit; the shot falls inside and pops out when it breaks
      const brk = !a.fromEnemy && !bolas && worldT <= 1 && (!victim || bestT > worldT) && worldBox?.kind === 'container' ? this.breakables.find((b) => b.box === worldBox && !b.broken) : undefined;
      // a shot into something somebody built: it takes a little damage (arrows and stones are weak against walls)
      if (worldT <= 1 && (!victim || bestT > worldT) && worldBox?.kind === 'build' && !bolas) {
        const pc = this.build.pieceOfBox(worldBox);
        if (pc) this.build.damage(pc.id, Math.max(1, Math.round(a.dmg * 0.25)), a.owner);
      }
      const bullet = !!a.ammo?.startsWith('rounds_');
      if (brk) {
        if (!bullet) brk.items.push({ def: a.ammo ?? 'arrows', qty: 1 });
        this.hitBreakable(brk, a.owner);
        this.arrows.splice(i, 1);
        continue;
      }

      if (bolas && victim && bestT <= worldT) {
        const hitAt = v3(a.pos.x + d.x * bestT, a.pos.y + d.y * bestT, a.pos.z + d.z * bestT);
        if (!this.tangle(victim.id, a.owner)) this.dropItemAt('bolas', 1, hitAt);
        this.arrows.splice(i, 1);
        continue;
      }
      if (bolas && worldT <= 1) { // hit a wall / the floor: falls down where it hit
        this.dropItemAt('bolas', 1, v3(a.pos.x + d.x * worldT - Math.sign(d.x) * 0.25, a.pos.y + d.y * worldT, a.pos.z + d.z * worldT - Math.sign(d.z) * 0.25));
        this.arrows.splice(i, 1);
        continue;
      }
      if (victim && bestT <= worldT) {
        const ven = this.ai.byId(victim.id), vboss = !!ven && (!!ven.type.boss || ven.kind === 'miniboss');
        const zoneMul = victim.zone === 'head' && vboss ? GUN.bossHeadMul : DAMAGE[victim.zone] / DAMAGE.body;
        const ap = a.ammo === 'rounds_ap';
        let dmg = a.dmg * zoneMul * (a.fromEnemy ? 1 : a.power ?? 1) * (ap ? GUN.apDamage : 1);
        // Beyond the weapon's effective range damage falls off (down to half).
        if (a.origin && a.range) { const dist = Math.hypot(a.pos.x - a.origin.x, a.pos.z - a.origin.z); if (dist > a.range) dmg *= Math.max(0.5, 1 - (dist - a.range) / a.range); }
        const crit = !!a.crit && this.rng.next() < a.crit;
        if (crit) dmg *= a.critMult ?? 1.5;
        this.damage(a.owner, victim.id, Math.round(dmg), victim.zone, 'bow', { pen: a.pen ?? 0, crit, kind: bullet ? (ap ? 'ap' : 'bullet') : 'projectile', w: a.ammo === 'stones' || bullet ? 'shooter' : 'bow', dist: a.origin ? Math.round(Math.hypot(a.pos.x - a.origin.x, a.pos.z - a.origin.z)) : undefined });
        this.arrows.splice(i, 1);
      } else if (worldT <= 1 && bullet) { // a bullet hitting the world: sparks + dust, then it's gone (nothing to pick up)
        this.events.push({ type: 'bulletHit', owner: a.owner, x: a.pos.x + d.x * worldT, y: a.pos.y + d.y * worldT, z: a.pos.z + d.z * worldT });
        if (!a.fromEnemy) this.noise(a.pos, NOISE.arrowImpact, a.owner);
        this.arrows.splice(i, 1);
      } else if (worldT <= 1) {
        const dl = Math.hypot(d.x, d.y, d.z) || 1;
        const t = worldT + 0.12 / dl; // embed the tip slightly
        a.pos = v3(a.pos.x + d.x * t, a.pos.y + d.y * t, a.pos.z + d.z * t);
        a.stuck = true; a.age = 0;
        if (!a.fromEnemy) this.noise(a.pos, NOISE.arrowImpact, a.owner); // the impact is heard where it lands
        this.events.push({ type: 'arrowStuck', arrow: a.id });
      } else {
        a.pos.x += d.x; a.pos.y += d.y; a.pos.z += d.z;
        if (a.pos.y < -5) this.arrows.splice(i, 1);
      }
    }
  }

  private meleeHit(p: PlayerState) {
    const e = this.eyePos(p), f = forward(p.yaw, p.pitch);
    const w = this.weaponItem(p), fist = !w || ITEMS[w.def].weapon !== 'axe', range = fist ? FIST.range : meleeSpec(w?.def).range;
    const d = v3(f.x * range, f.y * range, f.z * range);
    let bestT = 2, victim: { id: number; zone: Zone } | null = null;
    const test = (id: number, hbs: Hitbox[]) => {
      for (const hb of hbs) {
        // Slightly enlarged boxes make melee forgiving.
        const g = 0.08;
        const tt = segBox(e, d, v3(hb.min.x - g, hb.min.y - g, hb.min.z - g), v3(hb.max.x + g, hb.max.y + g, hb.max.z + g));
        if (tt >= 0 && tt < bestT) { bestT = tt; victim = { id, zone: hb.zone }; }
      }
    };
    for (const t of this.targets) if (!t.dead) test(t.id, humanoidHitboxes(t.pos, PLAYER.height));
    for (const en of this.ai.enemies) if (en.state !== 'dead') test(en.id, this.ai.hitboxes(en));
    if (this.friendlyFire) for (const o of this.players.values()) if (o.id !== p.id && o.status === 'alive') test(o.id, humanoidHitboxes(o.pos, this.height(o)));
    // crates / barrels in reach (closer than the person you aimed at = the crate takes the hit)
    let brk: BreakableState | null = null, brkT = 2;
    for (const b of this.breakables) if (!b.broken) { const tt = segBox(e, d, b.box.min, b.box.max); if (tt >= 0 && tt < brkT) { brkT = tt; brk = b; } }
    let wallT = 2, wallBox: Box | null = null;
    for (const b of this.grid.near(e.x, e.z, e.x + d.x, e.z + d.z)) if (b.kind !== 'container' && b.kind !== 'foliage' && b.kind !== 'tape') { const tt = segBox(e, d, b.min, b.max); if (tt >= 0 && tt < wallT) { wallT = tt; wallBox = b; } }
    // hitting something somebody built (closer than the person / crate): it takes the hit
    if (wallBox?.kind === 'build' && wallT < bestT && wallT < brkT) {
      const pc = this.build.pieceOfBox(wallBox);
      if (pc) {
        const dmg = fist ? FIST.damage.body : (stat(w, 'damage') || AXE.damage.body) * (w && isBroken(w) ? BROKEN_WEAPON_DAMAGE : 1);
        this.build.damage(pc.id, Math.round(dmg * (pc.m === 'metal' ? 0.6 : 1)), p.id);
        if (w && !fist) this.wearWeapon(p);
        this.noise(p.pos, NOISE.meleeHit, p.id);
        return;
      }
    }
    if (brk && brkT < bestT && brkT < wallT) {
      this.hitBreakable(brk, p.id);
      if (w && !fist) this.wearWeapon(p);
      return;
    }
    if (!victim || wallT < bestT) return;
    const v = victim as { id: number; zone: Zone };
    if (fist) {
      this.damage(p.id, v.id, FIST.damage[v.zone], v.zone, 'axe', { kind: 'melee', w: 'fist' });
      this.noise(p.pos, NOISE.meleeHit, p.id);
      return;
    }
    const zoneMul = AXE.damage[v.zone] / AXE.damage.body;
    let dmg = (stat(w, 'damage') || AXE.damage.body) * zoneMul * (w && isBroken(w) ? BROKEN_WEAPON_DAMAGE : 1); // stat-less (old) weapon = a plain axe
    const crit = this.rng.next() < stat(w, 'critChance');
    if (crit) dmg *= stat(w, 'critMult');
    this.damage(p.id, v.id, Math.round(dmg), v.zone, 'axe', { pen: stat(w, 'armorPen'), crit, kind: 'melee', w: w && (w.def === 'factory_hammer' || w.def === 'butcher_cleaver' || w.def === 'sledgehammer') ? 'hammer' : 'axe' });
    this.wearWeapon(p);
    this.noise(p.pos, NOISE.meleeHit, p.id);
  }

  /** One hit on a crate / barrel; the last hit breaks it: collision goes, everything inside drops around it. */
  private hitBreakable(b: BreakableState, owner: number) {
    if (b.broken) return;
    b.hits++;
    this.events.push({ type: 'breakableHit', player: owner, id: b.id, hits: b.hits, max: b.max });
    this.noise(b.pos, NOISE.meleeHit, owner);
    if (b.hits < b.max) return;
    this.breakOpen(b);
    const n = b.items.length;
    b.items.forEach((st, k) => {
      const a = (k / Math.max(1, n)) * Math.PI * 2 + b.id, r = n > 1 ? 0.42 : 0;
      this.loot.push({ id: this.nextId++, def: st.def, qty: st.qty, pos: v3(b.pos.x + Math.cos(a) * r, b.pos.y, b.pos.z + Math.sin(a) * r), dur: st.dur, item: st });
    });
    b.items = [];
    this.events.push({ type: 'breakableBroken', player: owner, id: b.id, count: n });
    this.noise(b.pos, NOISE.container, owner);
  }
  /** Mark broken + take its collision out (also used by online mirrors when the host says it broke). */
  breakOpen(b: BreakableState) {
    if (b.broken) return;
    b.broken = true; b.hits = b.max;
    this.grid.remove(b.box);
  }

  private damage(owner: number, id: number, dmg: number, zone: Zone, weapon: 'axe' | 'bow', opt: { pen?: number; crit?: boolean; kind?: DamageKind; w?: string; dist?: number } = {}) {
    const kind = opt.kind ?? (weapon === 'axe' ? 'melee' : 'projectile');
    const en = this.ai.byId(id);
    if (en) {
      if (this.players.has(owner)) { // v1.196.0: how players hit it (tasks: weapon, headshot, distance, melee only)
        en.lastHit = { w: opt.w, head: zone === 'head', dist: opt.dist };
        const m = kind === 'melee' ? 'm' : 'r', hb = (en.hitBy ??= {});
        hb[owner] = hb[owner] && hb[owner] !== m ? 'x' : m;
      }
      const r = this.ai.damage(en, this.players.get(owner), dmg, zone, kind, opt.pen ?? 0);
      this.events.push({ type: 'hit', owner, victim: id, damage: r.dealt, zone, killed: r.killed, weapon, absorbed: r.absorbed, crit: !!opt.crit });
      return;
    }
    if (this.ai.isEnemy(owner)) {
      const p = this.players.get(id);
      if (p) { const e = this.ai.byId(owner)!; this.damagePlayer(p, dmg, zone, owner, e.name, kind, opt.pen ?? 0, !!opt.crit); }
      return;
    }
    const t = this.targets.find((x) => x.id === id);
    let killed = false;
    if (t) {
      t.hp = Math.max(0, t.hp - dmg);
      if (t.hp === 0) { t.dead = true; t.respawnIn = TARGET.respawn; killed = true; }
    } else {
      const p = this.players.get(id);
      if (!p) return;
      if (p.status !== 'alive') return;
      if (!this.friendlyFire && owner !== id && this.players.has(owner)) return; // co-op: no friendly fire
      // Worn armour absorbs part of the damage to its zone and wears down.
      const ar = applyArmor(p.inv.equip, zone, dmg, kind, opt.pen ?? 0);
      dmg = ar.damage;
      p.hp = Math.max(0, p.hp - dmg);
      killed = p.hp === 0;
      this.cancelUse(p, 'Took damage');
      if (killed) {
        p.deathCause = weapon === 'bow' ? 'Arrow' : 'Axe';
        if (owner !== id && this.players.has(owner)) { p.killedBy = owner; this.events.push({ type: 'playerKilled', victim: id, killer: owner, weapon }); }
        this.endRaid(p, 'dead');
      }
    }
    this.events.push({ type: 'hit', owner, victim: id, damage: dmg, zone, killed, weapon, crit: !!opt.crit });
  }

  snapshot(p: PlayerState): PlayerSnapshot {
    return {
      id: p.id, slot: p.slot, pos: copy(p.pos), vel: copy(p.vel), yaw: p.yaw, pitch: p.pitch,
      crouch: p.crouch, hp: p.hp, draw: p.draw, lastSeq: p.lastSeq, active: p.active,
    };
  }
}
