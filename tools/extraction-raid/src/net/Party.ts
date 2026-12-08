// PARTY (v1.200.0, Dainis: "invite a friend — or a random player — into a party and play together"):
// everyone in the camp sits in one presence channel `ext-lobby` (name, level, status, party). Invites, answers
// and the party list go as broadcasts on the same channel. The party LEADER searches for the whole party: the
// matchmaker counts the party as one unit, and the leader tells the members which raid room to join (`mm`
// message with the room code) — they follow its countdown and start the same raid. Max PARTY_MAX players (one
// side of the map). No codes, no typing: tap a name → Invite, the other player taps ✓ Join.
import type { OnlineRoom } from './Online';

export const PARTY_MAX = 3;
export type PSt = 'camp' | 'search' | 'raid';
export interface LobbyPlayer { key: string; n: string; lv: number; acc: boolean; st: PSt; pl: string; ps: number }
export interface PMember { key: string; n: string; lv: number }
export interface Invite { from: string; n: string; lv: number; at: number }
/** What the leader's matchmaker is doing (mirrored on the members' screens). */
export interface MmMirror { st: 'idle' | 'search' | 'host' | 'match'; since: number; left: number; n: number; low: boolean; code: string }

const INVITE_MS = 25000;

export class Party {
  /** Other players in the camp (not me). */
  players: LobbyPlayer[] = [];
  /** Party list incl. me (leader first); empty = no party. */
  members: PMember[] = [];
  leader = '';
  invites: Invite[] = [];
  /** Invites I sent (key → time), shown as "invited…" for a while. */
  sent = new Map<string, number>();
  /** Members: the leader's matchmaking, mirrored. */
  mirror: MmMirror | null = null;
  status: PSt = 'camp';
  connected = false;
  onUpdate: () => void = () => {};
  onNote: (text: string) => void = () => {};
  /** Member: the leader joined raid room `code` ('' = left it). */
  onFollow: (code: string) => void = () => {};
  /** Leader: what to mirror to the members right now. */
  mmState: () => MmMirror = () => ({ st: 'idle', since: 0, left: 0, n: 0, low: false, code: '' });
  private ch: any = null;
  private timer = 0;
  private leaderSeen = 0;
  private lastPty = 0;

  constructor(private room: OnlineRoom) {}

  get me() { return this.room.key; }
  get inParty() { return this.members.length > 1; }
  get isLeader() { return !this.inParty || this.leader === this.me; }
  /** Other members' keys (leader only; for the matchmaker). */
  others() { return this.isLeader ? this.members.map((m) => m.key).filter((k) => k !== this.me) : []; }
  leaderName() { return this.members.find((m) => m.key === this.leader)?.n ?? 'the leader'; }

  async connect() {
    if (this.ch) return;
    let client: any;
    try { client = await this.room.lib(); } catch { return; }
    const ch = client.channel('ext-lobby', { config: { broadcast: { self: false }, presence: { key: this.me } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => this.read());
    ch.on('broadcast', { event: 'p' }, ({ payload }: any) => this.msg(payload));
    const ok = await new Promise<boolean>((res) => {
      const to = setTimeout(() => res(false), 9000);
      ch.subscribe((s: string) => { if (s === 'SUBSCRIBED') { clearTimeout(to); res(true); } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(to); res(false); } });
    });
    if (this.ch !== ch) return;
    if (!ok) { this.ch = null; try { client.removeChannel(ch); } catch { /* */ } setTimeout(() => this.connect(), 15000); return; }
    this.connected = true;
    await this.track();
    this.timer = window.setInterval(() => this.tick(), 1000);
    this.onUpdate();
  }

  private send(payload: any) { if (this.ch && this.connected) this.ch.send({ type: 'broadcast', event: 'p', payload }).catch?.(() => {}); }
  private lastTrack = '';
  async track(force = false) {
    if (!this.ch || !this.connected) return;
    const data = { n: this.room.name, lv: this.room.level, a: this.room.acc ? 1 : 0, st: this.status, pl: this.inParty ? this.leader : '', ps: Math.max(1, this.members.length) };
    const s = JSON.stringify(data);
    if (!force && s === this.lastTrack) return;
    this.lastTrack = s;
    try { await this.ch.track(data); } catch { /* ignore */ }
  }
  setStatus(st: PSt) { if (this.status !== st) { this.status = st; this.track(); this.onUpdate(); } }

  private read() {
    if (!this.ch) return;
    const st = this.ch.presenceState() as Record<string, any[]>;
    this.players = Object.entries(st).filter(([k]) => k !== this.me).map(([key, metas]) => {
      const m = metas[metas.length - 1];
      return { key, n: String(m.n ?? 'Player').slice(0, 24), lv: Math.max(1, Math.min(999, Math.round(+m.lv || 1))), acc: !!m.a, st: (['camp', 'search', 'raid'].includes(m.st) ? m.st : 'camp') as PSt, pl: String(m.pl ?? ''), ps: Math.max(1, +m.ps || 1) };
    });
    // Party members' names / levels follow their presence.
    for (const pm of this.members) { const p = this.players.find((x) => x.key === pm.key); if (p) { pm.n = p.n; pm.lv = p.lv; } }
    this.onUpdate();
  }

  private tick() {
    if (!this.ch) return;
    const now = Date.now();
    this.invites = this.invites.filter((i) => now - i.at < INVITE_MS && this.players.some((p) => p.key === i.from));
    for (const [k, t] of this.sent) if (now - t > INVITE_MS) this.sent.delete(k);
    if (this.inParty && this.isLeader) {
      // Members that left the camp are dropped.
      const gone = this.members.filter((m) => m.key !== this.me && !this.players.some((p) => p.key === m.key));
      if (gone.length) { this.members = this.members.filter((m) => !gone.includes(m)); for (const g of gone) this.onNote(`${g.n} left the party`); if (!this.inParty) this.solo(); this.pushParty(); this.track(); }
      if (now - this.lastPty > 2500) this.pushParty();
      this.send({ t: 'mm', leader: this.me, ...this.mmState() });
    } else if (this.inParty) {
      if (this.players.some((p) => p.key === this.leader)) this.leaderSeen = now;
      else if (now - this.leaderSeen > 6000) { this.onNote(`${this.leaderName()} left — the party is over`); this.solo(); }
    }
    this.track();
    this.onUpdate();
  }

  private pushParty() { this.lastPty = Date.now(); this.send({ t: 'pty', leader: this.me, members: this.members }); }
  private solo() {
    const wasMember = this.inParty && !this.isLeader;
    this.members = []; this.leader = ''; this.mirror = null;
    if (wasMember) this.onFollow('');
    this.track(); this.onUpdate();
  }

  // ---- actions ---------------------------------------------------------------------------------
  canInvite(key: string) {
    const p = this.players.find((x) => x.key === key);
    return !!p && p.st !== 'raid' && this.isLeader && this.members.length < PARTY_MAX && !this.members.some((m) => m.key === key);
  }
  invite(key: string) {
    if (!this.canInvite(key)) return;
    this.sent.set(key, Date.now());
    this.send({ t: 'inv', to: key, from: this.me, n: this.room.name, lv: this.room.level });
    this.onUpdate();
  }
  /** Returns true when the answer was sent (the leader adds me if there is still room). */
  accept(from: string) {
    const inv = this.invites.find((i) => i.from === from);
    this.invites = this.invites.filter((i) => i.from !== from);
    if (!inv) return false;
    if (this.inParty) this.leave(true);
    this.send({ t: 'acc', to: from, from: this.me, n: this.room.name, lv: this.room.level });
    this.onUpdate();
    return true;
  }
  decline(from: string) {
    this.invites = this.invites.filter((i) => i.from !== from);
    this.send({ t: 'dec', to: from, from: this.me, n: this.room.name });
    this.onUpdate();
  }
  leave(quiet = false) {
    if (!this.inParty) return;
    if (this.isLeader) this.send({ t: 'dis', leader: this.me });
    else this.send({ t: 'lv', to: this.leader, from: this.me });
    if (!quiet) this.onNote('You left the party');
    this.solo();
  }
  kick(key: string) {
    if (!this.isLeader || key === this.me) return;
    const m = this.members.find((x) => x.key === key);
    this.members = this.members.filter((x) => x.key !== key);
    this.send({ t: 'kick', to: key, leader: this.me });
    if (m) this.onNote(`${m.n} was removed from the party`);
    if (!this.inParty) this.solo(); else { this.pushParty(); this.track(); this.onUpdate(); }
  }

  // ---- messages --------------------------------------------------------------------------------
  private msg(m: any) {
    if (!m || typeof m !== 'object') return;
    const me = this.me;
    switch (m.t) {
      case 'inv':
        if (m.to !== me || this.status === 'raid' || this.members.some((x) => x.key === m.from)) return;
        this.invites = [...this.invites.filter((i) => i.from !== m.from), { from: String(m.from), n: String(m.n ?? 'Player').slice(0, 24), lv: Math.max(1, Math.round(+m.lv || 1)), at: Date.now() }];
        this.onUpdate(); return;
      case 'acc': {
        if (m.to !== me) return;
        this.sent.delete(m.from);
        if (!this.isLeader || this.members.length >= PARTY_MAX || this.status === 'raid') { this.send({ t: 'full', to: m.from, n: this.room.name }); return; }
        if (!this.inParty) { this.members = [{ key: me, n: this.room.name, lv: this.room.level }]; this.leader = me; }
        if (!this.members.some((x) => x.key === m.from)) this.members.push({ key: String(m.from), n: String(m.n ?? 'Player').slice(0, 24), lv: Math.max(1, Math.round(+m.lv || 1)) });
        this.onNote(`${String(m.n ?? 'Player').slice(0, 24)} joined your party`);
        this.pushParty(); this.track(); this.onUpdate(); return;
      }
      case 'dec': if (m.to === me) { this.sent.delete(m.from); this.onNote(`${String(m.n ?? 'Player').slice(0, 24)} said no`); this.onUpdate(); } return;
      case 'full': if (m.to === me) this.onNote(`${String(m.n ?? 'The party').slice(0, 24)}'s party is full or already in a raid`); return;
      case 'pty': {
        const list = Array.isArray(m.members) ? m.members.slice(0, PARTY_MAX).map((x: any) => ({ key: String(x.key), n: String(x.n ?? 'Player').slice(0, 24), lv: Math.max(1, Math.round(+x.lv || 1)) })) : [];
        const mine = list.some((x: PMember) => x.key === me);
        if (mine && m.leader !== me) {
          const fresh = this.leader !== m.leader;
          this.leader = String(m.leader); this.members = list; this.leaderSeen = Date.now();
          if (fresh) this.onNote(`You joined ${this.leaderName()}'s party`);
          this.track(); this.onUpdate();
        } else if (!mine && this.leader === m.leader && m.leader !== me) { this.onNote('You were removed from the party'); this.solo(); }
        return;
      }
      case 'lv': if (m.to === me && this.isLeader) { const g = this.members.find((x) => x.key === m.from); this.members = this.members.filter((x) => x.key !== m.from); if (g) this.onNote(`${g.n} left the party`); if (!this.inParty) this.solo(); else { this.pushParty(); this.track(); this.onUpdate(); } } return;
      case 'kick': if (m.to === me && this.leader === m.leader) { this.onNote('You were removed from the party'); this.solo(); } return;
      case 'dis': if (this.inParty && this.leader === m.leader && m.leader !== me) { this.onNote(`${this.leaderName()} ended the party`); this.solo(); } return;
      case 'mm': {
        if (!this.inParty || this.isLeader || m.leader !== this.leader) return;
        const prev = this.mirror?.code ?? '';
        this.mirror = { st: m.st, since: +m.since || 0, left: +m.left || 0, n: +m.n || 0, low: !!m.low, code: String(m.code ?? '') };
        if (this.mirror.code !== prev) this.onFollow(this.mirror.code);
        this.onUpdate(); return;
      }
    }
  }
}
