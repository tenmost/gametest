// ONLINE PLAY (test): friends in the same raid over Supabase Realtime (broadcast + presence, no tables).
// Room channel `ext-g-<CODE>` (?join=CODE links). The HOST's browser runs the real World (enemies, loot,
// arrows, damage, extraction) and broadcasts snapshots ~12 times a second. GUESTS keep a mirror World built
// from the same seed (same map, same enemy / loot ids), overwrite it with the snapshots and draw it; they move
// their own body locally (no input lag) and send it with their input; the host sanity-checks it.
import { SB_KEY, SB_LIB, SB_URL } from '../meta/account';
import { BOW, SIM_DT } from '../sim/config';
import type { Inventory, InvAction } from '../sim/inventory';
import type { MapData } from '../sim/mapData';
import type { InputCmd, SimEvent } from '../sim/protocol';
import { World, type PlayerState, type LootState, type ContainerState, type ArrowState } from '../sim/World';
import { copy, v3, type V3 } from '../sim/math';
import { isFree } from '../sim/physics';
import { PLAYER } from '../sim/config';
import type { Session } from './Session';

export const MAX_ONLINE = 6;
const SNAP_HZ = 12, IN_HZ = 15, FULL_EVERY = 2; // seconds between full loot / container / inventory resends
const r2 = (n: number) => Math.round(n * 100) / 100;
const vv = (v: V3): [number, number, number] => [r2(v.x), r2(v.y), r2(v.z)];
const toV = (a: number[]) => v3(a[0], a[1], a[2]);
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 5 }, () => CODE_CH[Math.floor(Math.random() * CODE_CH.length)]).join('');
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);


// v1.201.1 PRESENCE LIMITER (Dainis: lag + "the host left" in party raids). Supabase Realtime CLOSES a channel when one
// browser sends more than 5 presence updates in 30 s (log: ClientPresenceRateLimitReached); after that our messages go
// through the slow REST fallback and nothing comes in. The matchmaker re-tracked every 0.5 s during its countdown.
// Every presence update of Fallscar (raid room, matchmaking, party) goes through trackSafe(): identical data is never
// re-sent, at most PRES_MAX per channel and PRES_ALL in total per 30 s; extra updates wait (only the newest is kept,
// the raid room first).
const PRES_WIN = 30000, PRES_MAX = 3, PRES_ALL = 5;
const presAll: number[] = [];
const presCh = new WeakMap<any, number[]>();
const presLast = new WeakMap<any, string>();
const presWait = new Map<any, { data: any; prio: boolean }>();
let presTimer = 0;
const presTrim = (a: number[], now: number) => { while (a.length && now - a[0] > PRES_WIN) a.shift(); };
function presFlush() {
  const now = Date.now();
  presTrim(presAll, now);
  const list = [...presWait.entries()].sort((a, b) => Number(b[1].prio) - Number(a[1].prio));
  let next = Infinity;
  for (const [ch, w] of list) {
    const s = JSON.stringify(w.data);
    if (presLast.get(ch) === s) { presWait.delete(ch); continue; }
    const mine = presCh.get(ch) ?? []; presTrim(mine, now); presCh.set(ch, mine);
    const allFull = !w.prio && presAll.length >= PRES_ALL; // the raid room only counts against its own channel
    if (mine.length >= PRES_MAX || allFull) {
      const free = Math.max(mine.length >= PRES_MAX ? mine[0] : 0, allFull ? presAll[0] : 0) + PRES_WIN + 60;
      next = Math.min(next, free); continue;
    }
    presWait.delete(ch); presLast.set(ch, s); mine.push(now); presAll.push(now);
    try { const r = ch.track(w.data); r?.catch?.(() => {}); } catch { /* ignore */ }
  }
  if (next < Infinity && !presTimer) presTimer = window.setTimeout(() => { presTimer = 0; presFlush(); }, Math.max(100, next - Date.now()));
}
/** Presence update that never trips Supabase's rate limit (see above). `prio` = the raid room. */
export function trackSafe(ch: any, data: any, prio = false) {
  if (!ch) return;
  presWait.set(ch, { data, prio });
  presFlush();
}

export interface Member { key: string; name: string; host: boolean; busy: boolean }
/** What the host tells everyone when a raid starts. */
export interface GoMsg { t: 'go'; raid: string; seed: number; dur: number; host: string; seats: Record<string, { id: number; slot: number }>;
  /** v1.200.0: party leader of every seated player (a solo player = itself). Missing = old host: all start by the host. */
  pl?: Record<string, string> }

// ------------------------------------------------------------------ room (lobby + transport)
export class OnlineRoom {
  code = '';
  host = false;
  readonly key = Math.random().toString(36).slice(2, 10);
  members: Member[] = [];
  connected = false;
  busy = false; // in a raid (shown to the others)
  onChange: () => void = () => {};
  onGo: (g: GoMsg) => void = () => {};
  /** Raid traffic (snapshots, inputs …) goes to the active session. */
  onRaid: ((m: any) => void) | null = null;
  onLeave: ((key: string) => void) | null = null;
  /** v1.200.0: party quick-chat lines in a raid (`pc`). */
  onChat: ((m: any) => void) | null = null;
  private ch: any = null;
  private client: any = null;
  private lastGo: GoMsg | null = null;
  private joinedAt = 0;
  private reopenT = 0;

  /** Player level (from story tasks) + logged in to joyjoy.gg — shown on the killer card. */
  level = 1;
  acc = false;
  constructor(public name: string) {}

  async lib() {
    if (this.client) return this.client;
    const url = SB_LIB;
    const mod: any = await import(/* @vite-ignore */ url);
    this.client = mod.createClient(SB_URL, SB_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'ext-net' },
      realtime: { params: { eventsPerSecond: 40 } },
    });
    return this.client;
  }

  /** Join (or create, when host) a room. Resolves with an error text or null. */
  async join(code: string, host: boolean): Promise<string | null> {
    await this.leave();
    this.code = cleanCode(code); this.host = host;
    if (this.code.length !== 5) return 'The code has 5 letters';
    let client: any;
    try { client = await this.lib(); } catch { return 'Could not reach the online service. Check your connection.'; }
    this.joinedAt = Date.now();
    const ch = this.open(client);
    const ok = await new Promise<boolean>((res) => {
      const to = setTimeout(() => res(false), 9000);
      this.subscribe(ch, (st) => { if (st === 'SUBSCRIBED') { clearTimeout(to); res(true); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { clearTimeout(to); res(false); } });
    });
    if (!ok || this.ch !== ch) { await this.leave(); return 'Could not connect. Try again.'; }
    this.connected = true;
    await this.track();
    if (!host) {
      // A guest only stays if there is a host and the room is not full.
      await new Promise((r) => setTimeout(r, 1800));
      if (this.ch !== ch) return 'Left';
      const others = this.members.filter((m) => m.key !== this.key);
      if (!others.some((m) => m.host)) { await this.leave(); return `No raid with code ${this.code}. Check the code with your friend.`; }
      if (this.members.length > MAX_ONLINE) { await this.leave(); return `That raid is full (max ${MAX_ONLINE} players).`; }
    }
    this.onChange();
    return null;
  }

  async track() { if (this.ch && this.connected) trackSafe(this.ch, { n: this.name, lv: this.level, a: this.acc ? 1 : 0, h: this.host ? 1 : 0, b: this.busy ? 1 : 0, t: this.joinedAt }, true); }
  private open(client: any) {
    const ch = client.channel(`ext-g-${this.code}`, { config: { broadcast: { self: false }, presence: { key: this.key } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => this.sync());
    ch.on('presence', { event: 'leave' }, ({ key }: any) => { this.onLeave?.(key); });
    ch.on('broadcast', { event: 'm' }, ({ payload }: any) => this.msg(payload));
    return ch;
  }
  /** v1.201.1: if Supabase closes the room channel while we are in it, join it again (same code) instead of going silent. */
  private subscribe(ch: any, first: (st: string) => void) {
    let up = false;
    ch.subscribe((st: string) => {
      if (st === 'SUBSCRIBED') up = true;
      first(st);
      if (up && this.ch === ch && this.connected && (st === 'CLOSED' || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT')) this.reopen(ch);
    });
  }
  private reopen(old: any) {
    if (this.reopenT) return;
    this.reopenT = window.setTimeout(async () => {
      this.reopenT = 0;
      if (this.ch !== old || !this.connected || !this.client) return;
      try { await this.client.removeChannel(old); } catch { /* ignore */ }
      if (this.ch !== old || !this.connected) return;
      const ch = this.open(this.client);
      this.subscribe(ch, (st) => { if (st === 'SUBSCRIBED' && this.ch === ch) this.track(); });
    }, 800);
  }
  setBusy(b: boolean) { if (this.busy !== b) { this.busy = b; this.track(); } }

  async leave() {
    const ch = this.ch;
    this.ch = null; this.connected = false; this.members = []; this.lastGo = null;
    if (this.reopenT) { clearTimeout(this.reopenT); this.reopenT = 0; }
    if (ch) { try { await ch.untrack(); } catch { /* ignore */ } try { await this.client.removeChannel(ch); } catch { /* ignore */ } }
    this.onChange();
  }

  send(payload: any) { if (this.ch && this.connected) this.ch.send({ type: 'broadcast', event: 'm', payload }).catch?.(() => {}); }

  private sync() {
    if (!this.ch) return;
    const st = this.ch.presenceState() as Record<string, any[]>;
    const list: Member[] = [];
    for (const [key, metas] of Object.entries(st)) {
      const m = metas[metas.length - 1];
      list.push({ key, name: String(m.n ?? 'Player').slice(0, 24), host: !!m.h, busy: !!m.b });
    }
    list.sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0) || a.name.localeCompare(b.name));
    this.members = list;
    this.onChange();
  }

  private msg(m: any) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'go') {
      if (this.host || !m.seats?.[this.key]) return;
      if (this.lastGo && this.lastGo.raid === m.raid) return; // repeats of the same start
      this.lastGo = m; this.onGo(m);
      return;
    }
    if (m.t === 'pc') { this.onChat?.(m); return; }
    this.onRaid?.(m);
  }
}

/** Friends start next to the host (same side of the map = same exits), not 30-60 m apart. Same result on every browser. */
export function groupSpawn(w: World, p: PlayerState, go: GoMsg) {
  // v1.200.0: with party info a player starts next to ITS party leader (a solo player at its own spawn).
  const myKey = Object.keys(go.seats).find((k) => go.seats[k].id === p.id);
  const leadKey = go.pl ? (myKey ? go.pl[myKey] ?? myKey : '') : go.host;
  const lead = go.seats[leadKey];
  if (!lead) return;
  const sp = w.map.spawns[lead.slot];
  if (!sp || p.id === lead.id || w.map.spawns[p.slot]?.side !== sp.side) return;
  const i = p.id - 1, hw = w.map.size.w / 2 - 1.5, hd = w.map.size.d / 2 - 1.5;
  const cand: [number, number][] = [];
  for (let r = 1; r <= 4; r++) cand.push([i * 1.7 * r, 0], [-i * 1.7 * r, 0], [0, i * 1.7 * r], [0, -i * 1.7 * r]);
  for (const [dx, dz] of cand) {
    const q = v3(sp.pos.x + dx, sp.pos.y, sp.pos.z + dz);
    if (Math.abs(q.x) > hw || Math.abs(q.z) > hd) continue;
    if (!isFree(q, PLAYER.radius + 0.1, PLAYER.height, w.grid.near(q.x - 1, q.z - 1, q.x + 1, q.z + 1))) continue;
    p.pos = q; p.prevPos = copy(q); p.yaw = sp.yaw;
    return;
  }
}

// ------------------------------------------------------------------ shared snapshot pieces
/** Public player card: level + whether it is a joyjoy.gg account (can be added as a friend). */
export interface PInfo { lv: number; acc: boolean }
interface PSnap {
  id: number; slot: number; n: string; p: number[]; v: number[]; y: number; pt: number; c: 0 | 1; g: 0 | 1; hp: number; s: PlayerState['status'];
  d: number; dr: 0 | 1; a: number; sw: number; u: number; cd: number; mc: number; ex: PlayerState['extracting']; z: string | null;
  xa: string | null; ea: number; dc: string | null; kb?: number | null; lv?: number; ac?: 0 | 1; /** dungeon entrance countdown (v1.162.0) */ dg?: { id: string; t: number } | null;
  /** bolas (v1.181.0): tangled, cutting seconds, throw cooldown */ tg?: 0 | 1; ct?: number; tc?: number;
}
interface ESnap { id: number; p: number[]; v: number[]; y: number; hp: number; st: string; su: number; tg: number | null; se: 0 | 1; en: 0 | 1; w: 0 | 1; tl?: number; at: [number, string, number, number[]] | null }
interface ASnap { id: number; o: number; p: number[]; v: number[]; s: 0 | 1; m: string; f: 0 | 1; g: number }

function snapPlayer(p: PlayerState, name: string, info?: PInfo): PSnap {
  return {
    id: p.id, slot: p.slot, n: name, p: vv(p.pos), v: vv(p.vel), y: r2(p.yaw), pt: r2(p.pitch), c: p.crouch ? 1 : 0, g: p.grounded ? 1 : 0,
    hp: p.hp, s: p.status, d: r2(p.draw), dr: p.drawing ? 1 : 0, a: p.active, sw: r2(p.swingT), u: r2(p.useT), cd: r2(p.cooldown), mc: r2(p.meleeCd),
    ex: p.extracting ? { id: p.extracting.id, t: r2(p.extracting.t) } : null, z: p.inZone, xa: p.extractedAt, ea: r2(p.endedAt), dc: p.deathCause, kb: p.killedBy, lv: info?.lv ?? 1, ac: info?.acc ? 1 : 0,
    ...(p.portal ? { dg: { id: p.portal.id, t: r2(p.portal.t) } } : {}),
    ...(p.tangled || p.throwCd > 0 ? { tg: p.tangled ? 1 : 0, ct: r2(p.cutT), tc: r2(p.throwCd) } : {}),
  };
}

/** Events the other browsers need (their own HUD messages, hit markers, raid end). */
const NET_EVENTS = new Set(['hit', 'pickup', 'containerOpened', 'breakableHit', 'breakableBroken', 'dropped', 'invFail', 'useStarted', 'useCancelled', 'healed', 'repaired', 'hurt',
  'extractStarted', 'extractCancelled', 'extractBlocked', 'raidEnded', 'playerHit', 'enemyStunned', 'enemyKilled', 'playerKilled',
  'dungeonStart', 'dungeonCancel', 'dungeonEnter', 'tangled', 'untangled', 'enemyTangled', 'arrowFired']); // v1.162.0 (the factory: only the player concerned acts on them)

// ------------------------------------------------------------------ HOST
export class HostSession implements Session {
  readonly world: World;
  readonly localId = 1;
  readonly names = new Map<number, string>();
  readonly info = new Map<number, PInfo>();
  private acc = 0;
  private local: SimEvent[] = [];
  private out: SimEvent[] = [];
  private cmds = new Map<number, { c: InputCmd; at: number }>();
  private keys = new Map<string, number>(); // presence key -> player id
  private sentInv = new Map<number, string>();
  private sentLoot = ''; private sentCont = ''; private sentBrk = '';
  private snapT = 0; private fullT = 0; private goT = 0; private goAge = 0;

  constructor(private room: OnlineRoom, map: MapData, kit: Inventory | null, readonly go: GoMsg) {
    this.world = new World(map, go.seed, go.dur);
    this.world.addPlayer(this.localId, go.seats[room.key].slot, kit);
    this.names.set(this.localId, room.name); this.info.set(this.localId, { lv: room.level, acc: room.acc });
    for (const [k, s] of Object.entries(go.seats)) this.keys.set(k, s.id);
    room.onRaid = (m) => this.recv(m);
    room.onLeave = (key) => { const id = this.keys.get(key); if (id && id !== this.localId) this.world.forfeit(id); };
    room.send(go);
  }

  private recv(m: any) {
    const id = Number(m.id), p = this.world.players.get(id);
    if (m.t === 'join') {
      const seat = Object.values(this.go.seats).find((s) => s.id === id);
      if (!seat || this.world.players.has(id)) return;
      try { groupSpawn(this.world, this.world.addPlayer(id, seat.slot, m.kit ?? null), this.go); this.names.set(id, String(m.n ?? 'Player').slice(0, 24)); this.info.set(id, { lv: Math.max(1, Math.min(99, Math.round(+m.lv || 1))), acc: !!m.ac }); this.fullT = 99; } catch { /* full / bad slot */ }
      return;
    }
    if (!p || id === this.localId) return;
    if (m.t === 'in' && m.c) this.cmds.set(id, { c: m.c, at: performance.now() });
    else if (m.t === 'inv' && m.a) this.world.inventoryAction(id, m.a as InvAction);
    else if (m.t === 'leave') this.world.forfeit(id);
  }

  update(dt: number, sample: () => InputCmd, consumed: () => void) {
    this.acc += Math.min(dt, 0.1);
    let steps = 0;
    const now = performance.now();
    while (this.acc >= SIM_DT && steps < 6) {
      const inputs = new Map<number, InputCmd>([[this.localId, sample()]]);
      for (const [id, x] of this.cmds) {
        // A guest that went silent: stop pressing buttons (keeps the body where it was).
        inputs.set(id, now - x.at < 1000 ? x.c : { ...x.c, buttons: 0, moveX: 0, moveZ: 0 });
      }
      this.world.step(SIM_DT, inputs);
      consumed();
      for (const e of this.world.drainEvents()) { this.local.push(e); if (NET_EVENTS.has(e.type)) this.out.push(e); }
      this.acc -= SIM_DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    // Keep repeating the start for friends who haven't arrived yet (first ~20 s).
    this.goAge += dt; this.goT += dt;
    const missing = [...this.keys.values()].some((id) => !this.world.players.has(id));
    if (missing && this.goAge < 20 && this.goT > 1.5) { this.goT = 0; this.room.send(this.go); }
    if ((this.snapT += dt) >= 1 / SNAP_HZ) { this.snapT = 0; this.broadcast(); }
    return this.acc / SIM_DT;
  }

  private broadcast() {
    const w = this.world;
    const full = (this.fullT += 1 / SNAP_HZ) >= FULL_EVERY;
    if (full) this.fullT = 0;
    const msg: any = { t: 's', tl: r2(w.raidTimeLeft), pl: [...w.players.values()].map((p) => snapPlayer(p, this.names.get(p.id) ?? 'Player', this.info.get(p.id))) };
    const inv: Record<number, Inventory> = {};
    for (const p of w.players.values()) {
      const s = JSON.stringify(p.inv);
      if (full || this.sentInv.get(p.id) !== s) { inv[p.id] = p.inv; this.sentInv.set(p.id, s); }
    }
    if (Object.keys(inv).length) msg.inv = inv;
    msg.en = w.ai.enemies.map((e): ESnap => {
      const a = e.attack, ai = a ? e.attacks.indexOf(a.def) : -1;
      return {
        id: e.id, p: vv(e.pos), v: vv(e.vel), y: r2(e.yaw), hp: Math.round(e.hp), st: e.state, su: r2(e.stunT), tg: e.target, se: e.seesTarget ? 1 : 0,
        en: e.engaged ? 1 : 0, w: e.weapon ? 1 : 0, ...((e.tangleT ?? 0) > 0 ? { tl: r2(e.tangleT!) } : {}), at: a && ai >= 0 ? [ai, a.phase, r2(a.t), vv(a.aim)] : null,
      };
    });
    msg.ar = w.arrows.map((a): ASnap => ({ id: a.id, o: a.owner, p: vv(a.pos), v: vv(a.vel), s: a.stuck ? 1 : 0, m: a.ammo ?? 'arrows', f: a.fromEnemy ? 1 : 0, g: a.gravity ?? 1 }));
    const lk = w.loot.map((l) => `${l.id}:${l.qty}`).join(',');
    if (full || lk !== this.sentLoot) { msg.lo = w.loot; this.sentLoot = lk; }
    const ck = w.containers.map((c) => `${c.id}:${c.opened ? 1 : 0}:${c.items.map((i) => `${i.def}${i.qty}`).join('.')}`).join(',');
    if (full || ck !== this.sentCont) { msg.co = w.containers; this.sentCont = ck; }
    const bk = w.breakables.map((b) => `${b.id}:${b.hits}`).join(',');
    if (full || bk !== this.sentBrk) { msg.br = w.breakables.map((b) => [b.id, b.hits, b.broken ? 1 : 0]); this.sentBrk = bk; }
    if (this.out.length) { msg.ev = this.out; this.out = []; }
    this.room.send(msg);
  }

  drainEvents() { const e = this.local; this.local = []; return e; }
  inventoryAction(a: InvAction) { return this.world.inventoryAction(this.localId, a); }
  forfeit() { this.world.forfeit(this.localId); }
  /** Friends still inside the raid (the host must keep the game open for them). */
  /** Loading screen (v1.161.0): every seat has joined (each guest joins only once its own raid has finished loading). */
  allJoined() { return [...this.keys.values()].every((id) => this.world.players.has(id)); }
  /** While the host waits on the loading screen: keep repeating the start for friends who haven't arrived yet. The world does NOT run. */
  waitTick(dt: number) { if ((this.goT += dt) > 1.5) { this.goT = 0; this.room.send(this.go); } }
  guestsInRaid() { return [...this.world.players.values()].filter((p) => p.id !== this.localId && p.status === 'alive').length; }
  dispose() { this.room.send({ t: 'bye' }); this.room.onRaid = null; this.room.onLeave = null; }
}

// ------------------------------------------------------------------ GUEST
interface Smooth { pos: V3; yaw: number; pitch?: number }
const angLerp = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };

export class GuestSession implements Session {
  readonly world: World;
  readonly localId: number;
  readonly names = new Map<number, string>();
  readonly info = new Map<number, PInfo>();
  private acc = 0;
  private prevButtons = 0;
  private pressedSince = 0;
  private lastCmd: InputCmd | null = null;
  private inT = 0;
  private queue: any[] = [];
  private events: SimEvent[] = [];
  private pTarget = new Map<number, Smooth>();
  private eTarget = new Map<number, Smooth>();
  private lastSnap = performance.now();
  private hostGone = false;
  private joinT = 0; private joined = false;
  ended = false;

  /** `deferJoin` (v1.161.0): don't join until ready() — the host only starts once everyone has finished loading. */
  constructor(private room: OnlineRoom, map: MapData, private kit: Inventory | null, readonly go: GoMsg, private deferJoin = false) {
    const seat = go.seats[room.key];
    this.localId = seat.id;
    this.world = new World(map, go.seed, go.dur);
    groupSpawn(this.world, this.world.addPlayer(this.localId, seat.slot, kit), go);
    this.names.set(this.localId, room.name); this.info.set(this.localId, { lv: room.level, acc: room.acc });
    room.onRaid = (m) => {
      if (m.t === 's') {
        this.queue.push(m);
        // Tab in the background (no frames): keep only recent snapshots, but never drop their messages.
        while (this.queue.length > 20) { const o = this.queue.shift(); if (o.ev) this.events.push(...o.ev); }
      }
      else if (m.t === 'bye') this.hostLeft();
    };
    room.onLeave = (key) => { if (key === go.host) this.hostLeft(); };
    if (!deferJoin) this.sendJoin();
  }
  /** Our raid has finished loading: join the host's raid (repeated by update() until the host confirms). */
  ready() { this.deferJoin = false; this.lastSnap = performance.now(); this.sendJoin(); }
  /** The host has us in its raid (its snapshots include our player). */
  get isJoined() { return this.joined; }
  get isHostGone() { return this.hostGone; }

  private sendJoin() { this.room.send({ t: 'join', id: this.localId, n: this.room.name, lv: this.room.level, ac: this.room.acc ? 1 : 0, kit: this.kit }); }

  private hostLeft() {
    if (this.hostGone) return;
    this.hostGone = true;
    const me = this.world.players.get(this.localId);
    if (me && me.status === 'alive') { this.world.forfeit(this.localId); me.deathCause = 'The host left the raid'; }
  }

  update(dt: number, sample: () => InputCmd, consumed: () => void) {
    const w = this.world, me = w.players.get(this.localId)!;
    for (const m of this.queue) this.apply(m);
    this.queue = [];
    // Own body: moved here every tick (same physics as the host) so it reacts instantly.
    this.acc += Math.min(dt, 0.1);
    let steps = 0;
    while (this.acc >= SIM_DT && steps < 6) {
      const c = sample();
      const held = c.buttons, pressed = held & ~this.prevButtons;
      this.prevButtons = held; this.pressedSince |= pressed;
      me.prevPos = copy(me.pos);
      if (me.status === 'alive') {
        me.yaw = c.yaw; me.pitch = Math.max(-1.5, Math.min(1.5, c.pitch));
        w.movePlayer(me, held, pressed, c, SIM_DT);
      }
      this.lastCmd = c;
      consumed();
      this.acc -= SIM_DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    // Input to the host (~15 / s). Short taps (interact, reload …) are kept until they were sent once.
    if ((this.inT += dt) >= 1 / IN_HZ && this.lastCmd && me.status === 'alive' && !this.hostGone) {
      this.inT = 0;
      const c = { ...this.lastCmd, buttons: this.lastCmd.buttons | this.pressedSince, own: { p: vv(me.pos), v: vv(me.vel), c: me.crouch ? 1 : 0, g: me.grounded ? 1 : 0 } as InputCmd['own'] };
      this.pressedSince = 0;
      this.room.send({ t: 'in', id: this.localId, c });
    }
    if (!this.joined && !this.deferJoin && (this.joinT += dt) > 1.5) { this.joinT = 0; this.sendJoin(); }
    // Everyone else: glide towards the latest snapshot.
    const k = Math.min(1, dt * 14);
    for (const p of w.players.values()) {
      if (p.id === this.localId) continue;
      const t = this.pTarget.get(p.id);
      p.prevPos = p.pos;
      if (t) { p.pos = v3(p.pos.x + (t.pos.x - p.pos.x) * k, p.pos.y + (t.pos.y - p.pos.y) * k, p.pos.z + (t.pos.z - p.pos.z) * k); p.yaw = angLerp(p.yaw, t.yaw, k); p.pitch += ((t.pitch ?? 0) - p.pitch) * k; }
      p.prevPos = p.pos;
    }
    for (const e of w.ai.enemies) {
      const t = this.eTarget.get(e.id);
      if (t) { e.pos = v3(e.pos.x + (t.pos.x - e.pos.x) * k, e.pos.y + (t.pos.y - e.pos.y) * k, e.pos.z + (t.pos.z - e.pos.z) * k); e.yaw = angLerp(e.yaw, t.yaw, k); }
      e.prevPos = e.pos;
      if (e.attack) e.attack.t += dt;
      if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
    }
    // Arrows fly on between snapshots.
    for (const a of w.arrows) if (!a.stuck) { a.vel.y -= BOW.gravity * (a.gravity ?? 1) * dt; a.pos.x += a.vel.x * dt; a.pos.y += a.vel.y * dt; a.pos.z += a.vel.z * dt; }
    w.raidTimeLeft = Math.max(0, w.raidTimeLeft - dt);
    // No word from the host for a long time = the raid is gone.
    // (Before the host has us in, it may still be waiting for slower friends to load: give it longer.)
    if (!this.hostGone && performance.now() - this.lastSnap > (this.joined ? 10000 : 40000)) this.hostLeft();
    return this.acc / SIM_DT;
  }

  private apply(m: any) {
    const w = this.world;
    this.lastSnap = performance.now();
    w.raidTimeLeft = m.tl;
    if (m.inv) for (const [id, inv] of Object.entries(m.inv as Record<string, Inventory>)) { const p = w.players.get(+id); if (p) p.inv = inv; }
    for (const s of m.pl as PSnap[]) {
      let p = w.players.get(s.id);
      if (!p) {
        try { p = w.addPlayer(s.id, s.slot, null); w.events = w.events.filter((e) => !(e.type === 'spawned' && e.player === s.id)); } catch { continue; }
        const inv = m.inv?.[s.id]; if (inv) p.inv = inv;
        p.pos = toV(s.p); p.prevPos = copy(p.pos);
      }
      this.names.set(s.id, s.n);
      if (s.lv) this.info.set(s.id, { lv: s.lv, acc: !!s.ac });
      const mine = s.id === this.localId;
      if (mine) this.joined = true;
      if (!mine || s.s !== 'alive' || p.status !== 'alive') {
        if (mine) { p.pos = toV(s.p); p.vel = toV(s.v); p.crouch = !!s.c; p.grounded = !!s.g; }
        else { this.pTarget.set(s.id, { pos: toV(s.p), yaw: s.y, pitch: s.pt }); p.vel = toV(s.v); p.crouch = !!s.c; p.grounded = !!s.g; }
      }
      p.hp = s.hp; p.draw = s.d; p.drawing = !!s.dr; p.active = s.a; p.swingT = s.sw; p.useT = s.u; p.cooldown = s.cd; p.meleeCd = s.mc;
      p.extracting = s.ex; p.portal = s.dg ?? null; p.inZone = s.z; p.extractedAt = s.xa; p.endedAt = s.ea;
      if (!(mine && p.status !== 'alive')) { p.status = s.s; p.deathCause = s.dc; }
      if (s.kb !== undefined) p.killedBy = s.kb;
      p.tangled = !!s.tg; p.cutT = s.ct ?? -1; p.throwCd = s.tc ?? 0;
    }
    for (const s of m.en as ESnap[]) {
      const e = w.ai.byId(s.id);
      if (!e) continue;
      this.eTarget.set(s.id, { pos: toV(s.p), yaw: s.y });
      e.vel = toV(s.v); e.hp = s.hp; e.state = s.st as any; e.stunT = s.su; e.target = s.tg; e.seesTarget = !!s.se; e.engaged = !!s.en; e.tangleT = s.tl ?? 0;
      if (!s.w && e.weapon) e.weapon = null;
      if (s.at && e.attacks[s.at[0]]) {
        const def = e.attacks[s.at[0]];
        const a = e.attack && e.attack.def === def ? e.attack : { def, phase: 'windup', t: 0, aim: v3(), dir: v3(), hitDone: false, shotsLeft: 0, shotT: 0 } as any;
        a.phase = s.at[1]; a.t = s.at[2]; a.aim = toV(s.at[3]);
        e.attack = a;
      } else e.attack = null;
    }
    w.arrows = (m.ar as ASnap[]).map((s): ArrowState => ({ id: s.id, owner: s.o, pos: toV(s.p), vel: toV(s.v), age: 0, stuck: !!s.s, dmg: 0, fromEnemy: !!s.f, ammo: s.m, gravity: s.g }));
    if (m.lo) w.loot = m.lo as LootState[];
    if (m.co) w.containers = m.co as ContainerState[];
    if (m.br) for (const [id, hits, broken] of m.br as [number, number, number][]) {
      const b = w.breakables.find((x) => x.id === id);
      if (!b) continue;
      b.hits = hits;
      if (broken) w.breakOpen(b);
    }
    if (m.ev) for (const e of m.ev as SimEvent[]) this.events.push(e);
  }

  drainEvents() {
    const own = this.world.drainEvents().filter((e) => e.type === 'raidEnded' || (e.type === 'spawned' && e.player === this.localId)); // local leave / host gone / own spawn
    const e = [...this.events, ...own]; this.events = [];
    return e;
  }
  inventoryAction(a: InvAction) {
    this.room.send({ t: 'inv', id: this.localId, a });
    // Instant feedback: do it on the mirror too (the host's answer replaces it a moment later).
    const ok = this.world.inventoryAction(this.localId, a);
    this.world.events = this.world.events.filter((e) => e.type === 'raidEnded' || e.type === 'spawned'); // the host sends the real messages
    return ok;
  }
  forfeit() { this.room.send({ t: 'leave', id: this.localId }); this.world.forfeit(this.localId); }
  hostWentAway() { return this.hostGone; }
  dispose() { this.room.send({ t: 'leave', id: this.localId }); this.room.onRaid = null; this.room.onLeave = null; }
}
