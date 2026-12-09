// PARTY (v1.200.0; PRIVATE since v1.203.0 — Dainis: "Fallscar is PvE co-op with friends, no random players").
// Everyone in the camp sits in one presence channel `ext-lobby`, but presence carries NO names: only a hashed
// account name (`u`, matched against YOUR joyjoy.gg friend list), your status and your private party code (`c`).
// So you see only your friends who are online — strangers are never listed. A friend without an account (or anyone
// you want) joins with your 5-letter party code / invite link (?party=CODE): they "knock", and the leader's game
// lets them in while there is room. Max PARTY_MAX players; the LEADER starts the raid and the members follow it
// into the raid room (`mm` message with the room code).
import { type OnlineRoom, trackSafe, newCode, cleanCode } from './Online';

export const PARTY_MAX = 4;
export type PSt = 'camp' | 'search' | 'raid';
/** A friend who is in the camp right now (only friends are ever listed). */
export interface LobbyPlayer { key: string; n: string; lv: number; st: PSt; pl: string; ps: number }
export interface PMember { key: string; n: string; lv: number }
export interface Invite { from: string; n: string; lv: number; at: number }
/** What the leader is doing (mirrored on the members' screens). */
export interface MmMirror { st: 'idle' | 'host'; code: string }

const INVITE_MS = 25000;

/** Short hash of an account name: lets friends find each other without putting names in public presence. */
export async function nameTag(name: string, salt = 'fallscar:'): Promise<string> {
  const n = name.trim().toLowerCase();
  if (!n) return '';
  try {
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}${n}`));
    return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}

/** One code per browser tab session (also survives a reload of the tab). */
function sessionCode() {
  try { let c = sessionStorage.getItem('ext_pcode') || ''; if (c.length !== 5) { c = newCode(); sessionStorage.setItem('ext_pcode', c); } return c; } catch { return newCode(); }
}

export class Party {
  /** My friends who are in the camp right now. */
  players: LobbyPlayer[] = [];
  /** Party list incl. me (leader first); empty = no party. */
  members: PMember[] = [];
  leader = '';
  invites: Invite[] = [];
  /** Invites I sent (key → time), shown as "invited…" for a while. */
  sent = new Map<string, number>();
  /** Members: the leader's raid start, mirrored. */
  mirror: MmMirror | null = null;
  status: PSt = 'camp';
  connected = false;
  /** My private party code (give it to a friend, or share the link). */
  readonly code = sessionCode();
  /** Hashed name tags of my accepted joyjoy.gg friends (tag → friend name). */
  private friendTags = new Map<string, string>();
  private myTag = '';
  /** Everyone in the channel (key → presence), used only to match friends and codes. */
  private all = new Map<string, { u: string; c: string; lv: number; st: PSt; pl: string; ps: number }>();
  /** Knocking with a code (?party=CODE or typed): retried until it finds the leader or times out. */
  private knock: { code: string; tag: string; until: number; last: number } | null = null;
  onUpdate: () => void = () => {};
  onNote: (text: string) => void = () => {};
  /** Member: the leader joined raid room `code` ('' = left it). */
  onFollow: (code: string) => void = () => {};
  /** Leader: what to mirror to the members right now. */
  mmState: () => MmMirror = () => ({ st: 'idle', code: '' });
  private ch: any = null;
  private timer = 0;
  private leaderSeen = 0;
  private lastPty = 0;

  constructor(private room: OnlineRoom) {}

  get me() { return this.room.key; }
  get inParty() { return this.members.length > 1; }
  get isLeader() { return !this.inParty || this.leader === this.me; }
  /** Other members' keys (leader only). */
  others() { return this.isLeader ? this.members.map((m) => m.key).filter((k) => k !== this.me) : []; }
  leaderName() { return this.members.find((m) => m.key === this.leader)?.n ?? 'the leader'; }
  /** Invite link for this party (the leader's code). */
  link() { return `${location.origin}${location.pathname.replace(/game\.html$/, '')}?party=${this.code}`; }
  /** Presence shows only a hash of the code: you must be TOLD the code to use it. */
  private codeTag = '';

  /** My account name + friend names (logged in only): turned into tags so friends can be matched. */
  async setFriends(myName: string | null, friends: string[]) {
    this.myTag = myName ? await nameTag(myName) : '';
    const m = new Map<string, string>();
    for (const f of friends) { const t = await nameTag(f); if (t) m.set(t, f); }
    this.friendTags = m;
    this.track(true); this.read();
  }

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
    this.codeTag = await nameTag(this.code, 'fallscar-party:');
    await this.track();
    this.timer = window.setInterval(() => this.tick(), 1000);
    this.onUpdate();
  }

  private send(payload: any) { if (this.ch && this.connected) this.ch.send({ type: 'broadcast', event: 'p', payload }).catch?.(() => {}); }
  private lastTrack = '';
  async track(force = false) {
    if (!this.ch || !this.connected) return;
    // No names here (v1.203.0): a name tag for friends, the party code, level and status.
    const data = { u: this.myTag, c: this.codeTag, lv: this.room.level, st: this.status, pl: this.inParty ? this.leader : '', ps: Math.max(1, this.members.length) };
    const s = JSON.stringify(data);
    if (!force && s === this.lastTrack) return;
    this.lastTrack = s;
    trackSafe(this.ch, data);
  }
  setStatus(st: PSt) { if (this.status !== st) { this.status = st; this.track(); this.onUpdate(); } }

  private read() {
    if (!this.ch) return;
    const st = this.ch.presenceState() as Record<string, any[]>;
    this.all.clear();
    for (const [key, metas] of Object.entries(st)) {
      if (key === this.me) continue;
      const m = metas[metas.length - 1];
      this.all.set(key, { u: String(m.u ?? ''), c: String(m.c ?? '').slice(0, 16), lv: Math.max(1, Math.min(999, Math.round(+m.lv || 1))), st: (['camp', 'search', 'raid'].includes(m.st) ? m.st : 'camp') as PSt, pl: String(m.pl ?? ''), ps: Math.max(1, +m.ps || 1) });
    }
    // Only FRIENDS are listed (names come from my own friend list, never from presence).
    this.players = [];
    for (const [key, a] of this.all) { const n = a.u && this.friendTags.get(a.u); if (n) this.players.push({ key, n, lv: a.lv, st: a.st, pl: a.pl, ps: a.ps }); }
    for (const pm of this.members) { const a = this.all.get(pm.key); if (a) pm.lv = a.lv; }
    this.onUpdate();
  }

  private tick() {
    if (!this.ch) return;
    const now = Date.now();
    this.invites = this.invites.filter((i) => now - i.at < INVITE_MS && this.all.has(i.from));
    for (const [k, t] of this.sent) if (now - t > INVITE_MS) this.sent.delete(k);
    if (this.knock) {
      if (this.inParty || now > this.knock.until) { if (!this.inParty) this.onNote(`No party with code ${this.knock.code} right now. Check the code with your friend.`); this.knock = null; }
      else if (now - this.knock.last > 2500) this.sendKnock();
    }
    if (this.inParty && this.isLeader) {
      const gone = this.members.filter((m) => m.key !== this.me && !this.all.has(m.key));
      if (gone.length) { this.members = this.members.filter((m) => !gone.includes(m)); for (const g of gone) this.onNote(`${g.n} left the party`); if (!this.inParty) this.solo(); this.pushParty(); this.track(); }
      if (now - this.lastPty > 2500) this.pushParty();
      this.send({ t: 'mm', leader: this.me, ...this.mmState() });
    } else if (this.inParty) {
      if (this.all.has(this.leader)) this.leaderSeen = now;
      else if (now - this.leaderSeen > 8000) { this.onNote(`${this.leaderName()} left — the party is over`); this.solo(); }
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
  private addMember(key: string, n: string, lv: number) {
    if (!this.inParty) { this.members = [{ key: this.me, n: this.room.name, lv: this.room.level }]; this.leader = this.me; }
    if (!this.members.some((x) => x.key === key)) this.members.push({ key, n: n.slice(0, 24) || 'Player', lv });
    this.onNote(`${n.slice(0, 24) || 'A player'} joined your party`);
    this.pushParty(); this.track(); this.onUpdate();
  }
  private room4() { return this.isLeader && this.members.length < PARTY_MAX && this.status !== 'raid'; }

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
  /** Join a friend's party with its code (typed, or from a ?party= link). */
  joinCode(raw: string) {
    const code = cleanCode(raw);
    if (code.length !== 5) { this.onNote('A party code has 5 letters'); return; }
    if (code === this.code) { this.onNote('That is your own party code — give it to a friend'); return; }
    if (this.inParty) this.leave(true);
    nameTag(code, 'fallscar-party:').then((tag) => { this.knock = { code, tag, until: Date.now() + 20000, last: 0 }; this.sendKnock(); this.onUpdate(); });
  }
  get knocking() { return this.knock?.code ?? ''; }
  private sendKnock() {
    if (!this.knock) return;
    this.knock.last = Date.now();
    const to = [...this.all.entries()].find(([, a]) => a.c && a.c === this.knock!.tag)?.[0];
    // Proof of the code bound to MY key: someone reading the channel can't reuse it.
    if (to) { const k = this.knock; nameTag(`${k.code}:${this.me}`, 'fallscar-knock:').then((proof) => this.send({ t: 'knock', to, from: this.me, proof, n: this.room.name, lv: this.room.level })); }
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
      case 'inv': {
        if (m.to !== me || this.status === 'raid' || this.members.some((x) => x.key === m.from)) return;
        // Only friends can invite you (their tag must be on your friend list) — strangers' invites are ignored.
        const a = this.all.get(String(m.from));
        if (!a || !a.u || !this.friendTags.has(a.u)) return;
        this.invites = [...this.invites.filter((i) => i.from !== m.from), { from: String(m.from), n: this.friendTags.get(a.u)!, lv: Math.max(1, Math.round(+m.lv || 1)), at: Date.now() }];
        this.onUpdate(); return;
      }
      case 'acc': {
        if (m.to !== me) return;
        this.sent.delete(m.from);
        if (!this.room4()) { this.send({ t: 'full', to: m.from, n: this.room.name }); return; }
        this.addMember(String(m.from), String(m.n ?? 'Player'), Math.max(1, Math.round(+m.lv || 1)));
        return;
      }
      case 'knock': {
        // Someone with my code: they had it from me (link or told), so they may come in while there is room.
        if (m.to !== me || this.members.some((x) => x.key === m.from)) return;
        nameTag(`${this.code}:${String(m.from)}`, 'fallscar-knock:').then((proof) => {
          if (!proof || proof !== m.proof || this.members.some((x) => x.key === m.from)) return;
          if (!this.room4()) { this.send({ t: 'full', to: m.from, n: this.room.name }); return; }
          this.addMember(String(m.from), String(m.n ?? 'Player'), Math.max(1, Math.round(+m.lv || 1)));
        });
        return;
      }
      case 'dec': if (m.to === me) { this.sent.delete(m.from); this.onNote('Your friend said no'); this.onUpdate(); } return;
      case 'full': if (m.to === me) { this.knock = null; this.onNote(`${String(m.n ?? 'The party').slice(0, 24)}'s party is full or already in a raid`); } return;
      case 'pty': {
        const list = Array.isArray(m.members) ? m.members.slice(0, PARTY_MAX).map((x: any) => ({ key: String(x.key), n: String(x.n ?? 'Player').slice(0, 24), lv: Math.max(1, Math.round(+x.lv || 1)) })) : [];
        const mine = list.some((x: PMember) => x.key === me);
        if (mine && m.leader !== me) {
          const fresh = this.leader !== m.leader;
          this.leader = String(m.leader); this.members = list; this.leaderSeen = Date.now(); this.knock = null;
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
        this.mirror = { st: m.st === 'host' ? 'host' : 'idle', code: cleanCode(String(m.code ?? '')) };
        if (this.mirror.code !== prev) this.onFollow(this.mirror.code);
        this.onUpdate(); return;
      }
    }
  }
}
