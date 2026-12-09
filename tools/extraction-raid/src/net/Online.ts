// ONLINE PLAY = PRIVATE CO-OP (v1.203.0): a party of up to 4 friends in one raid. The HOST's browser runs the real
// World (enemies, loot, arrows, damage, extraction); GUESTS keep a mirror World built from the same seed (same map,
// same enemy / loot ids), apply the host's snapshots and draw them; they move their own body locally (no input lag)
// and send it with their input; the host sanity-checks it.
// TRANSPORT: Supabase Realtime is only the meeting point (room presence, the raid start, WebRTC signalling, party
// chat). Raid traffic goes DIRECTLY between the host and each guest over WebRTC data channels: an unreliable,
// unordered channel for snapshots + inputs (a late packet is just dropped, the next one is newer) and a reliable one
// for events, inventories, loot changes and joins. STUN finds the direct path; a TURN relay can be configured
// (window.FALLSCAR_TURN or localStorage ext_turn) for networks that block direct connections; with neither, that
// guest falls back to the old Supabase broadcast path (slower, but it still works).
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

export const MAX_ONLINE = 4;
/** v1.203.0: how long a guest waits for a host whose connection dropped before the raid counts as over. */
export const HOST_GRACE = 30000;
const SNAP_HZ = 15, IN_HZ = 20, FULL_EVERY = 10; // seconds between full loot / container / inventory resends (safety net)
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


// ------------------------------------------------------------------ WebRTC (v1.203.0)
/** Free public STUN (Google). A TURN relay is optional and configured outside the code — never a paid service by default. */
function iceServers(): RTCIceServer[] {
  const list: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  try {
    const t = (window as any).FALLSCAR_TURN ?? JSON.parse(localStorage.getItem('ext_turn') || 'null');
    for (const x of Array.isArray(t) ? t : t ? [t] : []) if (x?.urls) list.push(x);
  } catch { /* no TURN */ }
  return list;
}
const BUF_MAX_UNR = 128 * 1024; // skip a snapshot when the link is this far behind (backpressure)

/** Network numbers for the developer overlay (?net=1). */
export interface NetStats { txB: number; rxB: number; txN: number; rxN: number; rtt: number; path: string; buf: number }

class Peer {
  pc: RTCPeerConnection;
  rel: RTCDataChannel | null = null;
  unr: RTCDataChannel | null = null;
  path = 'connecting';
  private pend: RTCIceCandidateInit[] = [];
  private failT = 0;
  constructor(private room: OnlineRoom, readonly key: string, initiator: boolean) {
    this.pc = new RTCPeerConnection({ iceServers: iceServers() });
    this.pc.onicecandidate = (e) => { if (e.candidate) room.signal(key, { c: e.candidate.toJSON() }); };
    this.pc.onconnectionstatechange = () => {
      const st = this.pc.connectionState;
      if (st === 'connected') this.findPath();
      if (st === 'failed' || st === 'closed') this.path = 'supabase';
    };
    this.pc.ondatachannel = (e) => this.use(e.channel);
    if (initiator) {
      this.use(this.pc.createDataChannel('r', { ordered: true }));
      this.use(this.pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
      this.pc.createOffer().then((o) => this.pc.setLocalDescription(o)).then(() => room.signal(key, { sdp: this.pc.localDescription!.toJSON() })).catch(() => { this.path = 'supabase'; });
    }
    // No direct link within 12 s (strict networks, no TURN): stay on the Supabase path.
    this.failT = window.setTimeout(() => { if (!this.ready) this.path = 'supabase'; }, 12000);
  }
  get ready() { return !!this.rel && this.rel.readyState === 'open'; }
  private use(ch: RTCDataChannel) {
    if (ch.label === 'r') this.rel = ch; else this.unr = ch;
    ch.onmessage = (e) => this.room.fromPeer(this.key, e.data);
    ch.onopen = () => { if (this.ready) this.findPath(); };
  }
  private async findPath() {
    try {
      const st = await this.pc.getStats();
      let pair: any = null;
      st.forEach((r: any) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = st.get(r.selectedCandidatePairId); });
      if (!pair) st.forEach((r: any) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
      const loc = pair ? st.get(pair.localCandidateId) : null;
      this.path = loc?.candidateType === 'relay' ? 'TURN relay' : 'direct';
    } catch { this.path = 'direct'; }
  }
  async signal(d: any) {
    try {
      if (d.sdp) {
        await this.pc.setRemoteDescription(d.sdp);
        for (const c of this.pend.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
        if (d.sdp.type === 'offer') { const a = await this.pc.createAnswer(); await this.pc.setLocalDescription(a); this.room.signal(this.key, { sdp: this.pc.localDescription!.toJSON() }); }
      } else if (d.c) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.c).catch(() => {}); else this.pend.push(d.c);
      }
    } catch { /* bad signal: the Supabase path keeps working */ }
  }
  /** false = not sent over WebRTC (caller falls back to Supabase, or drops an unreliable message). */
  send(text: string, unreliable: boolean): boolean | 'drop' {
    const cs = this.pc.connectionState;
    if (cs === 'disconnected' || cs === 'failed' || cs === 'closed') return false; // dead link: use the Supabase path
    const ch = unreliable && this.unr?.readyState === 'open' ? this.unr : this.ready ? this.rel : null;
    if (!ch) return false;
    if (unreliable && ch.bufferedAmount > BUF_MAX_UNR) return 'drop';
    try { ch.send(text); return true; } catch { return false; }
  }
  get buffered() { return (this.rel?.bufferedAmount ?? 0) + (this.unr?.bufferedAmount ?? 0); }
  close() { clearTimeout(this.failT); try { this.pc.close(); } catch { /* */ } this.path = 'closed'; }
}

export interface Member { key: string; name: string; host: boolean; busy: boolean }
/** What the host tells everyone when a raid starts. */
export interface GoMsg { t: 'go'; raid: string; seed: number; dur: number; host: string; seats: Record<string, { id: number; slot: number; /** v1.203.0: the party's side (a 4th player spawns on a slot of the other side) */ sd?: 'north' | 'south' }>;
  /** v1.200.0: party leader of every seated player (a solo player = itself). Missing = old host: all start by the host. */
  pl?: Record<string, string>;
  /** v1.223.0: the saved world this raid plays in (guests join it so it shows in their Continue list) */
  wid?: string }

// ------------------------------------------------------------------ room (lobby + transport)
export class OnlineRoom {
  code = '';
  host = false;
  /** Same key after a reload of this tab (v1.203.0: lets a guest get back into its raid). */
  readonly key = (() => { try { let k = sessionStorage.getItem('ext_rkey') || ''; if (k.length !== 8) { k = Math.random().toString(36).slice(2, 10).padEnd(8, '0'); sessionStorage.setItem('ext_rkey', k); } return k; } catch { return Math.random().toString(36).slice(2, 10).padEnd(8, '0'); } })();
  private peers = new Map<string, Peer>();
  readonly stats: NetStats = { txB: 0, rxB: 0, txN: 0, rxN: 0, rtt: 0, path: '', buf: 0 };
  private pingT = 0;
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

  /** v1.242.0: extra 'lanes' = another game in the same room (the party's dungeon runs next to the district). */
  readonly lanes = new Map<string, RoomLane>();
  lane(name: string) { let l = this.lanes.get(name); if (!l) { l = new RoomLane(this, name); this.lanes.set(name, l); } return l; }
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
    ch.on('presence', { event: 'leave' }, ({ key }: any) => { this.onLeave?.(key); for (const l of this.lanes.values()) l.onLeave?.(key); });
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
    for (const p of this.peers.values()) p.close();
    this.peers.clear(); clearInterval(this.pingT); this.pingT = 0;
    const ch = this.ch;
    this.ch = null; this.connected = false; this.members = []; this.lastGo = null;
    if (this.reopenT) { clearTimeout(this.reopenT); this.reopenT = 0; }
    if (ch) { try { await ch.untrack(); } catch { /* ignore */ } try { await this.client.removeChannel(ch); } catch { /* ignore */ } }
    this.onChange();
  }

  /** Broadcast to everyone in the room over Supabase (raid start, party chat, fallback). */
  send(payload: any) { if (this.ch && this.connected) { this.ch.send({ type: 'broadcast', event: 'm', payload }).catch?.(() => {}); } }

  // ---- direct links (WebRTC) ----
  /** Host: open a direct link to this guest (again, if an old one died). */
  connectPeer(key: string, force = false) {
    if (key === this.key || typeof RTCPeerConnection === 'undefined') return;
    const old = this.peers.get(key);
    if (old && !force && old.path !== 'supabase' && old.path !== 'closed') return;
    old?.close();
    this.peers.set(key, new Peer(this, key, true));
    if (!this.pingT) this.pingT = window.setInterval(() => this.ping(), 2000);
  }
  /** Signalling goes through the Supabase room (only offer / answer / network candidates, a few messages). */
  signal(to: string, d: any) { this.send({ t: 'sig', to, from: this.key, d }); }
  private gotSignal(m: any) {
    if (m.to !== this.key || typeof m.from !== 'string' || typeof RTCPeerConnection === 'undefined') return;
    let p = this.peers.get(m.from);
    if (m.d?.sdp?.type === 'offer') { p?.close(); p = new Peer(this, m.from, false); this.peers.set(m.from, p); if (!this.pingT) this.pingT = window.setInterval(() => this.ping(), 2000); }
    p?.signal(m.d);
  }
  /** Send to ONE player: direct link when it is up, else Supabase (tagged `to`, the others ignore it). */
  sendTo(key: string, payload: any, unreliable = false) {
    const text = JSON.stringify(payload);
    const p = this.peers.get(key);
    const r = p ? p.send(text, unreliable) : false;
    if (r === 'drop') return;
    this.stats.txB += text.length; this.stats.txN++;
    if (r) return;
    this.send({ ...payload, to: key, k: this.key });
  }
  /** A message that came in over a direct link (`_k` = who sent it; can't be faked). */
  fromPeer(key: string, data: string) {
    this.stats.rxB += data.length; this.stats.rxN++;
    let m: any; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'pi') { this.peers.get(key)?.send(JSON.stringify({ t: 'po', s: m.s }), false); return; }
    if (m.t === 'po') { const rtt = performance.now() - +m.s; if (rtt >= 0 && rtt < 10000) this.stats.rtt = this.stats.rtt ? this.stats.rtt * 0.7 + rtt * 0.3 : rtt; return; }
    m._k = key;
    if (m.ln) { this.lanes.get(m.ln)?.onRaid?.(m); return; }
    this.onRaid?.(m);
  }
  private ping() {
    let buf = 0, path = '';
    for (const p of this.peers.values()) { if (p.ready) p.send(JSON.stringify({ t: 'pi', s: performance.now() }), false); buf += p.buffered; path = path ? `${path}, ${p.path}` : p.path; }
    this.stats.buf = buf; this.stats.path = path;
  }
  /** Does this player have a working direct link? */
  direct(key: string) { return !!this.peers.get(key)?.ready; }
  dropPeer(key: string) { this.peers.get(key)?.close(); this.peers.delete(key); }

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
    if (m.ln) { if (m.to && m.to !== this.key) return; this.lanes.get(m.ln)?.onRaid?.(m); return; } // v1.242.0 a second game in the same room (party dungeon)
    if (m.t === 'go') {
      if (this.host || !m.seats?.[this.key]) return;
      if (this.lastGo && this.lastGo.raid === m.raid) return; // repeats of the same start
      this.lastGo = m; this.onGo(m);
      return;
    }
    if (m.t === 'pc') { this.onChat?.(m); return; }
    if (m.t === 'sig') { this.gotSignal(m); return; }
    if (m.to && m.to !== this.key) return; // a message for another player (Supabase fallback path)
    this.stats.rxN++;
    this.onRaid?.(m);
  }
}

/** What a raid session needs from the room (the room itself, or one of its lanes). */
export type RoomLike = Pick<OnlineRoom, 'key' | 'name' | 'level' | 'acc' | 'send' | 'sendTo' | 'connectPeer'> & { onRaid: ((m: any) => void) | null; onLeave: ((key: string) => void) | null };
/** v1.242.0: a second game over the same room + direct links: every message carries `ln`, the room hands it here. */
export class RoomLane implements RoomLike {
  onRaid: ((m: any) => void) | null = null;
  onLeave: ((key: string) => void) | null = null;
  constructor(private room: OnlineRoom, readonly ln: string) {}
  get key() { return this.room.key; }
  get name() { return this.room.name; }
  get level() { return this.room.level; }
  get acc() { return this.room.acc; }
  send(payload: any) { this.room.send({ ...payload, ln: this.ln }); }
  sendTo(key: string, payload: any, unreliable = false) { return this.room.sendTo(key, { ...payload, ln: this.ln }, unreliable); }
  connectPeer(key: string) { if (!this.room.direct(key)) this.room.connectPeer(key); }
  close() { this.onRaid = null; this.onLeave = null; this.room.lanes.delete(this.ln); }
}

/** Friends start next to the host (same side of the map = same exits), not 30-60 m apart. Same result on every browser. */
export function groupSpawn(w: World, p: PlayerState, go: GoMsg) {
  // v1.200.0: with party info a player starts next to ITS party leader (a solo player at its own spawn).
  const myKey = Object.keys(go.seats).find((k) => go.seats[k].id === p.id);
  const leadKey = go.pl ? (myKey ? go.pl[myKey] ?? myKey : '') : go.host;
  const lead = go.seats[leadKey];
  if (!lead) return;
  const sp = w.map.spawns[lead.slot];
  const mySeat = myKey ? go.seats[myKey] : undefined;
  if (mySeat?.sd) p.side = mySeat.sd;
  if (!sp || p.id === lead.id || (p.side ?? w.map.spawns[p.slot]?.side) !== (lead.sd ?? sp.side)) return;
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
  xa: string | null; ea: number; dc: string | null; kb?: number | null; lv?: number; ac?: 0 | 1; /** v1.219.0 permanent unlocks + tool wear (once a second) */ pm?: string[]; to?: Record<string, number>; /** dungeon entrance countdown (v1.162.0) */ dg?: { id: string; t: number } | null;
  /** firearms: seconds into a reload */ rl?: number;
  /** bolas (v1.181.0): tangled, cutting seconds, throw cooldown */ tg?: 0 | 1; ct?: number; tc?: number;
  /** build hammer progress (v1.209.0): seconds held, job length */ bt?: number; bd?: number;
  /** v1.221.1 death pause seconds */ dn?: number;
}
interface ESnap { /** v1.215.0 purge raider kind (guests create it) */ rk?: string; /** v1.234.0 scaled boss max health */ mh?: number; id: number; p: number[]; v: number[]; y: number; hp: number; st: string; su: number; tg: number | null; se: 0 | 1; en: 0 | 1; w: 0 | 1; tl?: number; at: [number, string, number, number[]] | null }
interface ASnap { id: number; o: number; p: number[]; v: number[]; s: 0 | 1; m: string; f: 0 | 1; g: number }

function snapPlayer(p: PlayerState, name: string, info?: PInfo): PSnap {
  return {
    id: p.id, slot: p.slot, n: name, p: vv(p.pos), v: vv(p.vel), y: r2(p.yaw), pt: r2(p.pitch), c: p.crouch ? 1 : 0, g: p.grounded ? 1 : 0,
    hp: p.hp, s: p.status, d: r2(p.draw), dr: p.drawing ? 1 : 0, a: p.active, sw: r2(p.swingT), u: r2(p.useT), cd: r2(p.cooldown), mc: r2(p.meleeCd),
    ex: p.extracting ? { id: p.extracting.id, t: r2(p.extracting.t) } : null, z: p.inZone, xa: p.extractedAt, ea: r2(p.endedAt), dc: p.deathCause, kb: p.killedBy, lv: info?.lv ?? 1, ac: info?.acc ? 1 : 0,
    ...(p.portal ? { dg: { id: p.portal.id, t: r2(p.portal.t) } } : {}),
    ...((p.downT ?? 0) > 0 ? { dn: r2(p.downT!) } : {}),
    ...(p.tangled || p.throwCd > 0 ? { tg: p.tangled ? 1 : 0, ct: r2(p.cutT), tc: r2(p.throwCd) } : {}),
    ...(p.buildDur ? { bt: r2(p.buildT ?? 0), bd: r2(p.buildDur) } : {}),
    pm: p.perma ?? [], to: p.tools ?? {},
    ...((p.reloadT ?? -1) >= 0 ? { rl: r2(p.reloadT!) } : {}),
  };
}

/** Events the other browsers need (their own HUD messages, hit markers, raid end). */
const NET_EVENTS = new Set(['purgeHeld', 'lockOpened', 'toolMade', 'toolRepaired', 'toolWorn', 'purge', 'knock', 'respawned', 'bedSet', 'salvaged', 'buildHit', 'built', 'buildGone', 'doorToggled', 'hit', 'pickup', 'containerOpened', 'breakableHit', 'breakableBroken', 'dropped', 'invFail', 'useStarted', 'useCancelled', 'healed', 'repaired', 'hurt',
  'extractStarted', 'extractCancelled', 'extractBlocked', 'raidEnded', 'playerHit', 'enemyStunned', 'enemyKilled', 'playerKilled',
  'dungeonStart', 'dungeonCancel', 'dungeonEnter', 'dungeonReturn', 'tangled', 'untangled', 'enemyTangled', 'arrowFired', 'gunReload', 'dryFire', 'gunJam', 'bulletHit', 'dungeonWait', 'bossRage', 'bossCall', 'bossFocus', 'enemyReload', 'dungeonCleared', 'dungeonAlarm']); // v1.162.0 (the factory: only the player concerned acts on them)

// ------------------------------------------------------------------ HOST
/** v1.203.0: a guest whose connection dropped keeps its body in the raid this long (it can come back). */
export const GUEST_GRACE = 45000;
const fin = (n: any, lo: number, hi: number, d = 0) => { const v = +n; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
/** Cleans a guest's input: numbers in range, no NaN, own body position only as a hint the host checks. */
function cleanCmd(c: any): InputCmd | null {
  if (!c || typeof c !== 'object') return null;
  const out: InputCmd = { seq: Math.round(fin(c.seq, 0, 1e9)), moveX: fin(c.moveX, -1, 1), moveZ: fin(c.moveZ, -1, 1), yaw: fin(c.yaw, -1e4, 1e4), pitch: fin(c.pitch, -1.6, 1.6), buttons: Math.round(fin(c.buttons, 0, 255)), weapon: Math.round(fin(c.weapon, 0, 3)) };
  if (Array.isArray(c.bs) && c.bs.length === 3) out.bs = [Math.round(fin(c.bs[0], 0, 20)), Math.round(fin(c.bs[1], 0, 2)), Math.round(fin(c.bs[2], 0, 3))]; // build hammer setting
  const o = c.own;
  if (o && Array.isArray(o.p) && Array.isArray(o.v)) out.own = { p: [fin(o.p[0], -1e3, 1e3), fin(o.p[1], -50, 200), fin(o.p[2], -1e3, 1e3)], v: [fin(o.v[0], -40, 40), fin(o.v[1], -60, 60), fin(o.v[2], -40, 40)], c: o.c ? 1 : 0, g: o.g ? 1 : 0 };
  return out;
}

export class HostSession implements Session {
  away = false;
  readonly world: World;
  readonly localId = 1;
  readonly names = new Map<number, string>();
  readonly info = new Map<number, PInfo>();
  private acc = 0;
  private local: SimEvent[] = [];
  private out: SimEvent[] = [];
  private cmds = new Map<number, { c: InputCmd; at: number; n: number; aw: boolean }>();
  private keys = new Map<string, number>(); // presence key -> player id
  private sentInv = new Map<number, string>();
  private sentLoot = new Map<number, string>(); private sentCont = ''; private sentBrk = ''; private sentBuild = -1; private sentLocks = '';
  private snapT = 0; private fullT = 0; private goT = 0; private goAge = 0; private q = 0;
  /** Guests whose connection dropped (id → since when). */
  private gone = new Map<number, number>();
  /** Inventory requests per guest in the current second (rate limit). */
  private invN = new Map<number, number>(); private invT = 0;
  private relink = new Map<number, number>();

  constructor(private room: RoomLike, map: MapData, kit: Inventory | null, readonly go: GoMsg) {
    this.world = new World(map, go.seed, go.dur);
    groupSpawn(this.world, this.world.addPlayer(this.localId, go.seats[room.key].slot, kit), go);
    this.names.set(this.localId, room.name); this.info.set(this.localId, { lv: room.level, acc: room.acc });
    for (const [k, s] of Object.entries(go.seats)) this.keys.set(k, s.id);
    room.onRaid = (m) => this.recv(m);
    room.onLeave = (key) => { const id = this.keys.get(key); if (id && id !== this.localId && this.world.players.get(id)?.status === 'alive') this.gone.set(id, performance.now()); };
    room.send(go);
    for (const k of this.keys.keys()) room.connectPeer(k); // direct links to every friend (WebRTC)
  }

  /** v1.225.0 DROP-IN: a friend opened the same saved world while we are playing it — give it a seat in THIS game.
   *  Returns false when the game is full. The friend gets the (updated) start message and joins like everyone else. */
  addSeat(key: string): boolean {
    if (this.keys.has(key)) return true;
    const used = Object.values(this.go.seats);
    if (used.length >= MAX_ONLINE) return false;
    const id = Math.max(...used.map((x) => x.id)) + 1;
    const host = this.go.seats[this.room.key], spawns = this.world.map.spawns;
    const taken = new Set(used.map((x) => x.slot));
    const free = [...spawns.filter((x) => x.side === host?.sd), ...spawns.filter((x) => x.side !== host?.sd)].find((x) => !taken.has(x.slot));
    if (!free) return false;
    this.go.seats[key] = { id, slot: free.slot, sd: host?.sd };
    if (this.go.pl) this.go.pl[key] = this.room.key;
    this.keys.set(key, id);
    this.goAge = 0; this.goT = 99; // repeat the start message until it arrives
    this.room.connectPeer(key);
    return true;
  }
  /** Players with a seat in this game (presence keys). */
  hasSeat(key: string) { return this.keys.has(key); }

  private recv(m: any) {
    // Who sent it: the direct link says so for sure (_k); over Supabase the guest tags it (k).
    const k = typeof m._k === 'string' ? m._k : typeof m.k === 'string' ? m.k : '';
    const id = Number(m.id);
    if (!k || this.keys.get(k) !== id || id === this.localId) return; // only seated players, only about themselves
    const p = this.world.players.get(id);
    if (m.t === 'join') {
      const seat = Object.values(this.go.seats).find((s) => s.id === id);
      if (!seat) return;
      if (this.world.players.has(id)) { // came back after a reload / dropped connection
        // (a join for a body we already have = that page reloaded: its old direct link is dead, open a new one)
        this.gone.delete(id); this.fullT = 99; this.sentInv.delete(id); this.cmds.delete(id);
        if (performance.now() - (this.relink.get(id) ?? -1e9) > 5000) { this.relink.set(id, performance.now()); this.room.connectPeer(k, true); }
        return;
      }
      try {
        const at = m.kit?.at; if (m.kit) delete m.kit.at;
        const hp0 = m.kit?.hp; if (m.kit) delete m.kit.hp; // v1.242.0 party dungeon: same health as at the entrance
        const np = this.world.addPlayer(id, seat.slot, m.kit ?? null);
        groupSpawn(this.world, np, this.go);
        if (Number.isFinite(+hp0) && +hp0 > 0) np.hp = Math.max(1, Math.min(100, +hp0));
        // v1.223.0: a friend coming back into a saved co-op world stands where it saved
        if (at && Number.isFinite(+at.x) && Number.isFinite(+at.z) && Math.abs(+at.x) < 400 && Math.abs(+at.z) < 400) {
          np.pos = { x: +at.x, y: Math.max(0, Math.min(30, +at.y || 0)) + 0.05, z: +at.z }; np.prevPos = { ...np.pos };
          if (Number.isFinite(+at.yaw)) np.yaw = +at.yaw;
          if (Number.isFinite(+at.hp)) np.hp = Math.max(1, Math.min(100, +at.hp));
        }
        this.names.set(id, String(m.n ?? 'Player').slice(0, 24)); this.info.set(id, { lv: Math.max(1, Math.min(99, Math.round(+m.lv || 1))), acc: !!m.ac }); this.fullT = 99; } catch { /* full / bad slot */ }
      return;
    }
    if (!p) return;
    this.gone.delete(id);
    if (m.t === 'in') {
      const c = cleanCmd(m.c), n = Math.round(+m.n || 0), old = this.cmds.get(id);
      if (c && (!old || n > old.n || n < old.n - 100000)) this.cmds.set(id, { c, at: performance.now(), n, aw: !!m.aw }); // newest only (unordered channel)
    } else if (m.t === 'inv' && m.a && typeof m.a === 'object') {
      const n = (this.invN.get(id) ?? 0) + 1; this.invN.set(id, n);
      if (n <= 15) this.world.inventoryAction(id, m.a as InvAction); // max 15 bag actions a second
    } else if (m.t === 'leave') this.world.forfeit(id);
    else if (m.t === 'dgl') this.world.leaveDungeon(id); // v1.242.0 a friend leaves the cleared party dungeon
    else if (m.t === 'camp') this.world.leaveToCamp(id, true); // v1.221.0 (the guest checked for a fight itself)
    else if (m.t === 'dgback' && m.inv && typeof m.inv === 'object' && Array.isArray(m.inv.backpack) && m.inv.equip) {
      // v1.221.0: back out of a cleared dungeon (the guest's dungeon ran on its own device)
      const to = m.to && typeof m.to === 'object' ? Object.fromEntries(Object.entries(m.to).map(([k, v]) => [k, Math.max(0, Math.min(999, +(v as any) || 0))])) : undefined;
      if (this.world.returnFromDungeon(id, String(m.dg ?? ''), m.inv as Inventory, +m.hp || 1, to)) { this.sentInv.delete(id); this.fullT = 99; }
    }
  }

  /** v1.243.0: is anybody really playing on this map? (me, or a connected friend who isn't paused / in a hidden tab) */
  someoneHere(now = performance.now()) {
    if (!this.away) return true;
    for (const [id, x] of this.cmds) if (!x.aw && now - x.at < 3000 && !this.gone.has(id) && this.world.players.get(id)?.status === 'alive') return true;
    return false;
  }

  update(dt: number, sample: () => InputCmd, consumed: () => void) {
    const here = this.someoneHere();
    if (here) this.acc += Math.min(dt, 0.1); // nobody here: the world stands still (messages + snapshots go on)
    let steps = 0;
    const now = performance.now();
    if ((this.invT += dt) >= 1) { this.invT = 0; this.invN.clear(); }
    // A guest gone for too long (closed the game, lost the network): lost in the raid.
    for (const [id, t] of this.gone) if (now - t > GUEST_GRACE) {
      this.gone.delete(id);
      const p = this.world.players.get(id);
      if (p?.status === 'alive') { this.world.forfeit(id); p.deathCause = 'Lost connection'; }
    }
    while (this.acc >= SIM_DT && steps < 6) {
      const inputs = new Map<number, InputCmd>([[this.localId, sample()]]);
      for (const [id, x] of this.cmds) {
        // A guest that went silent: stop pressing buttons (keeps the body where it was).
        inputs.set(id, now - x.at < 1000 ? x.c : { ...x.c, buttons: 0, moveX: 0, moveZ: 0, own: undefined });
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

  /** v1.203.0 traffic: per friend, a small unreliable SNAPSHOT (players, the enemies and arrows near THAT friend) and,
   *  only when something changed, a reliable STATE message (events, bags, loot added/removed, containers, crates). */
  private broadcast() {
    const w = this.world, q = ++this.q;
    const full = (this.fullT += 1 / SNAP_HZ) >= FULL_EVERY;
    if (full) this.fullT = 0;
    const r: any = { t: 'r' };
    const inv: Record<number, Inventory> = {};
    for (const p of w.players.values()) {
      const s = JSON.stringify(p.inv);
      if (full || this.sentInv.get(p.id) !== s) { inv[p.id] = p.inv; this.sentInv.set(p.id, s); }
    }
    if (Object.keys(inv).length) r.inv = inv;
    if (full) { r.lo = w.loot; this.sentLoot = new Map(w.loot.map((l) => [l.id, `${l.qty}|${l.def}`])); }
    else {
      const add: LootState[] = [], cur = new Set<number>();
      for (const l of w.loot) { cur.add(l.id); const k = `${l.qty}|${l.def}`; if (this.sentLoot.get(l.id) !== k) { add.push(l); this.sentLoot.set(l.id, k); } }
      const del = [...this.sentLoot.keys()].filter((id) => !cur.has(id));
      for (const id of del) this.sentLoot.delete(id);
      if (add.length) r.la = add;
      if (del.length) r.ld = del;
    }
    const ck = w.containers.map((c) => `${c.id}:${c.opened ? 1 : 0}:${c.items.map((i) => `${i.def}${i.qty}`).join('.')}`).join(',');
    if (full || ck !== this.sentCont) { r.co = w.containers; this.sentCont = ck; }
    const bk = w.breakables.map((b) => `${b.id}:${b.hits}`).join(',');
    if (full || bk !== this.sentBrk) { r.br = w.breakables.map((b) => [b.id, b.hits, b.broken ? 1 : 0]); this.sentBrk = bk; }
    const lk = [...w.opened].join(',');
    if (full || lk !== this.sentLocks) { r.lk = [...w.opened]; this.sentLocks = lk; }
    if (full || w.build.rev !== this.sentBuild) { r.bd = w.build.wire(); this.sentBuild = w.build.rev; } // what players built (Dec 2026)
    if (this.out.length) { r.ev = this.out; this.out = []; }
    const hasR = Object.keys(r).length > 1;
    const pl = [...w.players.values()].map((p) => { const x = snapPlayer(p, this.names.get(p.id) ?? 'Player', this.info.get(p.id)); if (q % 15 && !full) { delete (x as any).n; delete x.lv; delete x.ac; delete x.pm; delete x.to; } return x; }); // names + levels once a second
    const tl = r2(w.raidTimeLeft), e = r2(w.elapsed);
    for (const [key, id] of this.keys) {
      if (id === this.localId) continue;
      const g = w.players.get(id);
      if (!g) continue;
      if (hasR) this.room.sendTo(key, r, false);
      const en: ESnap[] = [];
      for (const x of w.ai.enemies) {
        const d = Math.hypot(x.pos.x - g.pos.x, x.pos.z - g.pos.z);
        // near (< 40 m): every snapshot (15/s) · < 80 m: 7.5/s · < 150 m: 3/s · further: every 2 s (staggered by id)
        // · the ones fighting this friend always
        if (d < 40 || x.target === id || (d < 80 && (q + x.id) % 2 === 0) || (d < 150 && (q + x.id) % 5 === 0) || (q + x.id) % 30 === 0) en.push(snapEnemy(x));
      }
      const ar = w.arrows.filter((a) => Math.hypot(a.pos.x - g.pos.x, a.pos.z - g.pos.z) < 130)
        .map((a): ASnap => ({ id: a.id, o: a.owner, p: vv(a.pos), v: vv(a.vel), s: a.stuck ? 1 : 0, m: a.ammo ?? 'arrows', f: a.fromEnemy ? 1 : 0, g: a.gravity ?? 1 }));
      this.room.sendTo(key, { t: 's', q, e, tl, pg: r2(w.purge.meter), pl, en, ar }, true);
    }
  }

  drainEvents() { const e = this.local; this.local = []; return e; }
  inventoryAction(a: InvAction) { return this.world.inventoryAction(this.localId, a); }
  forfeit() { this.world.forfeit(this.localId); }
  leaveToCamp() { return this.world.leaveToCamp(this.localId); }
  returnFromDungeon(dungeon: string, inv: Inventory, hp: number, tools?: Record<string, number>) { return this.world.returnFromDungeon(this.localId, dungeon, inv, hp, tools); }
  /** Loading screen (v1.161.0): every seat has joined (each guest joins only once its own raid has finished loading). */
  allJoined() { return [...this.keys.values()].every((id) => this.world.players.has(id)); }
  /** While the host waits on the loading screen: keep repeating the start for friends who haven't arrived yet. The world does NOT run. */
  waitTick(dt: number) { if ((this.goT += dt) > 1.5) { this.goT = 0; this.room.send(this.go); } }
  /** Friends still inside the raid (the host must keep the game open for them). */
  guestsInRaid() { return [...this.world.players.values()].filter((p) => p.id !== this.localId && (p.status === 'alive' || p.status === 'dungeon')).length; }
  dispose() {
    for (const k of this.keys.keys()) if (k !== this.room.key) this.room.sendTo(k, { t: 'bye' });
    this.room.send({ t: 'bye' });
    this.room.onRaid = null; this.room.onLeave = null;
  }
}

function snapEnemy(e: any): ESnap {
  const a = e.attack, ai = a ? e.attacks.indexOf(a.def) : -1;
  return {
    ...(e.raider ? { rk: e.kind } : {}), ...(e.scaled || e.raider ? { mh: e.maxHp } : {}), id: e.id, p: vv(e.pos), v: vv(e.vel), y: r2(e.yaw), hp: Math.round(e.hp), st: e.state, su: r2(e.stunT), tg: e.target, se: e.seesTarget ? 1 : 0,
    en: e.engaged ? 1 : 0, w: e.weapon ? 1 : 0, ...((e.tangleT ?? 0) > 0 ? { tl: r2(e.tangleT!) } : {}), at: a && ai >= 0 ? [ai, a.phase, r2(a.t), vv(a.aim)] : null,
  };
}

// ------------------------------------------------------------------ GUEST
/** v1.203.0 smooth movement: others are drawn a little in the past, between two real snapshots (no guessing). */
const DELAY_P = 0.12, DELAY_E = 0.2;
interface Smp { t: number; x: number; y: number; z: number; yaw: number; pitch: number }
const angLerp = (a: number, b: number, k: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
function pushSmp(m: Map<number, Smp[]>, id: number, s: Smp) {
  let a = m.get(id); if (!a) { a = []; m.set(id, a); }
  if (a.length && s.t <= a[a.length - 1].t) return;
  a.push(s); if (a.length > 16) a.shift();
}
function sampleAt(a: Smp[] | undefined, t: number): Smp | null {
  if (!a || !a.length) return null;
  if (t <= a[0].t) return a[0];
  for (let i = a.length - 1; i > 0; i--) {
    const p = a[i - 1], n = a[i];
    if (t >= p.t && t <= n.t) {
      const k = n.t > p.t ? (t - p.t) / (n.t - p.t) : 1;
      return { t, x: p.x + (n.x - p.x) * k, y: p.y + (n.y - p.y) * k, z: p.z + (n.z - p.z) * k, yaw: angLerp(p.yaw, n.yaw, k), pitch: p.pitch + (n.pitch - p.pitch) * k };
    }
  }
  return a[a.length - 1]; // newer than everything we have: hold the newest
}

export class GuestSession implements Session {
  away = false;
  readonly world: World;
  readonly localId: number;
  readonly names = new Map<number, string>();
  readonly info = new Map<number, PInfo>();
  private acc = 0;
  private prevButtons = 0;
  private pressedSince = 0;
  private lastCmd: InputCmd | null = null;
  private inT = 0; private inN = 0;
  private queue: any[] = [];
  private events: SimEvent[] = [];
  private pBuf = new Map<number, Smp[]>();
  private eBuf = new Map<number, Smp[]>();
  private lastQ = 0; private latestT = 0; private rt: number | null = null;
  private lastSnap = performance.now();
  private hostGone = false;
  private joinT = 0; private joined = false;
  ended = false;

  /** `deferJoin` (v1.161.0): don't join until ready() — the host only starts once everyone has finished loading. */
  constructor(private room: RoomLike, map: MapData, private kit: Inventory | null, readonly go: GoMsg, private deferJoin = false) {
    const seat = go.seats[room.key];
    this.localId = seat.id;
    this.world = new World(map, go.seed, go.dur);
    groupSpawn(this.world, this.world.addPlayer(this.localId, seat.slot, kit), go);
    this.names.set(this.localId, room.name); this.info.set(this.localId, { lv: room.level, acc: room.acc });
    room.onRaid = (m) => {
      if (m.t === 's') {
        if (+m.q <= this.lastQ) return; // late / repeated snapshot (unordered channel): a newer one was already used
        this.lastQ = +m.q;
        this.queue.push(m);
      } else if (m.t === 'r') this.queue.push(m);
      else if (m.t === 'bye') this.hostLeft();
      // Tab in the background (no frames): keep the queue short, but never lose state messages.
      if (this.queue.length > 60) this.queue = this.queue.filter((x, i) => x.t === 'r' || i > this.queue.length - 20);
    };
    // The host's presence left: it may only blink (network); if the snapshots stop too, the host has really gone.
    room.onLeave = (key) => { if (key === go.host) this.hostPresGone = performance.now(); };
    if (!deferJoin) this.sendJoin();
  }
  /** Our raid has finished loading: join the host's raid (repeated by update() until the host confirms). */
  ready() { this.deferJoin = false; this.lastSnap = performance.now(); this.sendJoin(); }
  /** The host has us in its raid (its snapshots include our player). */
  get isJoined() { return this.joined; }
  get isHostGone() { return this.hostGone; }
  /** Milliseconds since the last word from the host (connection trouble when this grows). */
  silentMs() { return this.joined && !this.hostGone ? performance.now() - this.lastSnap : 0; }

  /** v1.242.0: leave the cleared party dungeon (the host decides) */
  leaveDungeon() { this.toHost({ t: 'dgl', id: this.localId }); }
  private toHost(m: any, unreliable = false) { this.room.sendTo(this.go.host, { ...m, k: this.room.key }, unreliable); }
  private sendJoin() { this.toHost({ t: 'join', id: this.localId, n: this.room.name, lv: this.room.level, ac: this.room.acc ? 1 : 0, kit: this.kit }); }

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
      if (me.status === 'alive' && !((me.downT ?? 0) > 0)) {
        me.yaw = c.yaw; me.pitch = Math.max(-1.5, Math.min(1.5, c.pitch));
        w.movePlayer(me, held, pressed, c, SIM_DT);
      }
      this.lastCmd = c;
      consumed();
      this.acc -= SIM_DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    // Input to the host (~20 / s, unreliable + numbered). Short taps (interact, reload …) are repeated in the next
    // few messages so one lost packet can't swallow them.
    if ((this.inT += dt) >= 1 / IN_HZ && this.lastCmd && me.status === 'alive' && !this.hostGone) {
      this.inT = 0;
      if (this.pressedSince) { this.tapHold |= this.pressedSince; this.pressedSince = 0; this.tapLeft = 3; }
      const c = { ...this.lastCmd, buttons: this.lastCmd.buttons | this.tapHold, own: { p: vv(me.pos), v: vv(me.vel), c: me.crouch ? 1 : 0, g: me.grounded ? 1 : 0 } as InputCmd['own'] };
      if (this.tapLeft > 0 && --this.tapLeft === 0) this.tapHold = 0;
      this.toHost({ t: 'in', id: this.localId, n: ++this.inN, c, ...(this.away ? { aw: 1 } : {}) }, true);
    }
    if (!this.joined && !this.deferJoin && (this.joinT += dt) > 1.5) { this.joinT = 0; this.sendJoin(); }
    // Everyone else: drawn between the two snapshots around (newest host time − a small delay).
    if (this.latestT > 0) {
      if (this.rt === null) this.rt = this.latestT - DELAY_P;
      this.rt += dt;
      const err = this.latestT - DELAY_P - this.rt;
      if (Math.abs(err) > 0.6) this.rt += err; else this.rt += err * Math.min(1, dt * 3);
    }
    const rt = this.rt ?? 0;
    for (const p of w.players.values()) {
      if (p.id === this.localId) continue;
      const s = sampleAt(this.pBuf.get(p.id), rt);
      if (s) { p.pos = v3(s.x, s.y, s.z); p.yaw = s.yaw; p.pitch = s.pitch; }
      p.prevPos = p.pos;
    }
    for (const e of w.ai.enemies) {
      const s = sampleAt(this.eBuf.get(e.id), rt - (DELAY_E - DELAY_P));
      if (s) { e.pos = v3(s.x, s.y, s.z); e.yaw = s.yaw; }
      e.prevPos = e.pos;
      if (e.attack) e.attack.t += dt;
      if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
    }
    // Arrows fly on between snapshots.
    for (const a of w.arrows) if (!a.stuck) { a.vel.y -= BOW.gravity * (a.gravity ?? 1) * dt; a.pos.x += a.vel.x * dt; a.pos.y += a.vel.y * dt; a.pos.z += a.vel.z * dt; }
    w.raidTimeLeft = Math.max(0, w.raidTimeLeft - dt);
    // No word from the host for a long time = the raid is gone.
    // (Before the host has us in, it may still be waiting for slower friends to load: give it longer.)
    const silent = performance.now() - this.lastSnap;
    if (!this.hostGone && silent > (this.joined ? HOST_GRACE : 40000)) this.hostLeft();
    if (!this.hostGone && this.joined && this.hostPresGone && silent > 8000 && this.hostPresGone > this.lastSnap - 8000) this.hostLeft();
    if (this.hostPresGone && silent < 1000) this.hostPresGone = 0; // it came back
    return this.acc / SIM_DT;
  }
  private tapHold = 0; private tapLeft = 0; private hostPresGone = 0;

  private apply(m: any) {
    if (m.t === 'r') { this.applyState(m); return; }
    const w = this.world;
    this.lastSnap = performance.now();
    w.raidTimeLeft = m.tl;
    if (typeof m.pg === 'number') w.purge.meter = m.pg;
    const ht = +m.e || 0;
    this.latestT = Math.max(this.latestT, ht);
    for (const s of m.pl as PSnap[]) {
      let p = w.players.get(s.id);
      if (!p) {
        try { p = w.addPlayer(s.id, s.slot, null); w.events = w.events.filter((e) => !(e.type === 'spawned' && e.player === s.id)); } catch { continue; }
        const seat = Object.values(this.go.seats).find((x) => x.id === s.id); if (seat?.sd) p.side = seat.sd;
        p.pos = toV(s.p); p.prevPos = copy(p.pos);
      }
      if (s.n) this.names.set(s.id, s.n);
      if (s.lv) this.info.set(s.id, { lv: s.lv, acc: !!s.ac });
      const mine = s.id === this.localId;
      if (mine) {
        const first = !this.joined;
        this.joined = true;
        const hp = toV(s.p);
        // The host is the referee: when it put our body somewhere else (rejected move, after a reconnect) we follow.
        if (first || s.s !== 'alive' || p.status !== 'alive' || Math.hypot(hp.x - p.pos.x, hp.y - p.pos.y, hp.z - p.pos.z) > 3.5) { p.pos = hp; p.prevPos = copy(hp); p.vel = toV(s.v); p.crouch = !!s.c; p.grounded = !!s.g; }
      } else {
        pushSmp(this.pBuf, s.id, { t: ht, x: s.p[0], y: s.p[1], z: s.p[2], yaw: s.y, pitch: s.pt });
        p.vel = toV(s.v); p.crouch = !!s.c; p.grounded = !!s.g;
      }
      p.hp = s.hp; p.reloadT = s.rl ?? -1; p.draw = s.d; p.drawing = !!s.dr; p.active = s.a; p.swingT = s.sw; p.useT = s.u; p.cooldown = s.cd; p.meleeCd = s.mc;
      p.extracting = s.ex; p.portal = s.dg ?? null; p.inZone = s.z; p.extractedAt = s.xa; p.endedAt = s.ea;
      if (!(mine && p.status !== 'alive')) { p.status = s.s; p.deathCause = s.dc; }
      if (s.kb !== undefined) p.killedBy = s.kb;
      if (s.pm) p.perma = s.pm; if (s.to) p.tools = s.to;
      p.downT = s.dn ?? 0; p.tangled = !!s.tg; p.cutT = s.ct ?? -1; p.throwCd = s.tc ?? 0; p.buildT = s.bt ?? 0; p.buildDur = s.bd ?? 0;
    }
    for (const s of m.en as ESnap[]) {
      const e = w.ai.byId(s.id) ?? (s.rk ? w.ai.spawnRaider(s.rk as any, toV(s.p), s.id) : undefined);
      if (!e) continue;
      pushSmp(this.eBuf, s.id, { t: ht, x: s.p[0], y: s.p[1], z: s.p[2], yaw: s.y, pitch: 0 });
      e.vel = toV(s.v); if (s.mh) e.maxHp = s.mh; e.hp = s.hp; e.state = s.st as any; e.stunT = s.su; e.target = s.tg; e.seesTarget = !!s.se; e.engaged = !!s.en; e.tangleT = s.tl ?? 0;
      if (!s.w && e.weapon) e.weapon = null;
      if (s.at && e.attacks[s.at[0]]) {
        const def = e.attacks[s.at[0]];
        const a = e.attack && e.attack.def === def ? e.attack : { def, phase: 'windup', t: 0, aim: v3(), dir: v3(), hitDone: false, shotsLeft: 0, shotT: 0 } as any;
        a.phase = s.at[1]; a.t = s.at[2]; a.aim = toV(s.at[3]);
        e.attack = a;
      } else e.attack = null;
    }
    w.arrows = (m.ar as ASnap[]).map((s): ArrowState => ({ id: s.id, owner: s.o, pos: toV(s.p), vel: toV(s.v), age: 0, stuck: !!s.s, dmg: 0, fromEnemy: !!s.f, ammo: s.m, gravity: s.g }));
  }

  /** Reliable state: bags, loot changes, containers, crates, events (in order, never dropped). */
  private applyState(m: any) {
    const w = this.world;
    this.lastSnap = performance.now();
    if (m.inv) for (const [id, inv] of Object.entries(m.inv as Record<string, Inventory>)) { const p = w.players.get(+id); if (p) p.inv = inv; }
    if (m.lo) w.loot = m.lo as LootState[];
    if (m.la || m.ld) {
      const del = new Set<number>(m.ld ?? []), add = new Map<number, LootState>((m.la ?? []).map((l: LootState) => [l.id, l]));
      w.loot = w.loot.filter((l) => !del.has(l.id) && !add.has(l.id)).concat([...add.values()]);
    }
    if (m.co) w.containers = m.co as ContainerState[];
    if (m.br) for (const [id, hits, broken] of m.br as [number, number, number][]) {
      const b = w.breakables.find((x) => x.id === id);
      if (!b) continue;
      b.hits = hits;
      if (broken) w.breakOpen(b);
    }
    if (Array.isArray(m.lk)) for (const pl of m.lk) w.openPlace(pl, null);
    if (Array.isArray(m.bd)) w.build.applyWire(m.bd);
    if (m.ev) for (const e of m.ev as SimEvent[]) { this.events.push(e); if (e.type === 'dungeonCleared' && !w.clear) w.clear = { t: e.countdown }; } // v1.242.0 party dungeon: the clear lets you leave
  }

  drainEvents() {
    const own = this.world.drainEvents().filter((e) => e.type === 'raidEnded' || (e.type === 'spawned' && e.player === this.localId)); // local leave / host gone / own spawn
    const e = [...this.events, ...own]; this.events = [];
    return e;
  }
  inventoryAction(a: InvAction) {
    this.toHost({ t: 'inv', id: this.localId, a });
    // Instant feedback: do it on the mirror too (the host's answer replaces it a moment later).
    const ok = this.world.inventoryAction(this.localId, a);
    this.world.events = this.world.events.filter((e) => e.type === 'raidEnded' || e.type === 'spawned'); // the host sends the real messages
    return ok;
  }
  forfeit() { this.toHost({ t: 'leave', id: this.localId }); this.world.forfeit(this.localId); }
  leaveToCamp() {
    const why = this.world.leaveToCamp(this.localId);
    if (!why) this.toHost({ t: 'camp', id: this.localId });
    return why;
  }
  returnFromDungeon(dungeon: string, inv: Inventory, hp: number, tools?: Record<string, number>) {
    if (this.hostGone) return false;
    const ok = this.world.returnFromDungeon(this.localId, dungeon, JSON.parse(JSON.stringify(inv)), hp, tools);
    if (ok) this.toHost({ t: 'dgback', id: this.localId, dg: dungeon, inv, hp, to: tools });
    return ok;
  }
  hostWentAway() { return this.hostGone; }
  dispose() { this.toHost({ t: 'leave', id: this.localId }); this.room.onRaid = null; this.room.onLeave = null; }
}
