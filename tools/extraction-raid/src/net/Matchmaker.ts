// FIND MATCH ONLINE: automatic matchmaking, no codes. Everyone searching sits in one presence channel
// `ext-mm`. When at least 2 are searching, the one who has searched longest becomes the host: he opens a
// raid room (OnlineRoom, random code nobody has to type) and starts a countdown, broadcast every half
// second with the list of players taken (max 6). v1.188.0 (Dainis): the countdown is MATCH_WAIT 30 s and
// starts again from 30 every time another player joins, but never runs past MATCH_MAX 90 s after the match
// was found; a full raid starts FULL_START 5 s later. At 0 the host starts the raid with everyone who made
// it into the room (2 is enough); the guests follow its `go`.
import { MAX_ONLINE, OnlineRoom, newCode, trackSafe } from './Online';

export const MATCH_WAIT = 30;
export const MATCH_MAX = 90;
export const FULL_START = 5;
/** Fewer players than this in matchmaking = show the 'few players online' warning. */
export const LOW_PLAYERS = MAX_ONLINE;
type St = 'idle' | 'search' | 'host' | 'match';
interface Pres { key: string; n: string; st: St; t: number; c: number; pm: string[] }

export class Matchmaker {
  state: St = 'idle';
  since = 0;
  /** Seconds left on the countdown (host and taken players). */
  left = 0;
  /** Players taken into the coming match (keys), host first. */
  members: string[] = [];
  /** Players in the matchmaking channel right now (searching or matched). */
  online = 0;
  error = '';
  onUpdate: () => void = () => {};
  /** Host: countdown over → start the raid with these players. */
  onStartHost: (members: string[], units: string[][]) => void = () => {};
  /** v1.200.0: my party (other members' keys) when I lead one — they come with me as one unit. */
  party: () => string[] = () => [];
  /** Host: the parties taken (each unit = leader first), for seating. */
  units: string[][] = [];
  /** v1.201.0: true from the end of the countdown until the raid starts loading — the party must keep
   *  following the room (the search is already stopped then, so state is 'idle'). */
  launching = false;
  private ch: any = null;
  private timer = 0;
  private end = 0;
  private found = 0;
  private hostKey = '';
  private hostSeen = 0;
  private joining = false;
  private pres: Pres[] = [];

  constructor(private room: OnlineRoom) {}

  get active() { return this.state !== 'idle'; }
  /** Few players in matchmaking right now (the raid may start with only 2). */
  get low() { return this.online < LOW_PLAYERS; }

  async start() {
    if (this.active) return;
    this.launching = false;
    this.state = 'search'; this.since = Date.now(); this.error = ''; this.members = []; this.left = 0;
    this.onUpdate();
    let client: any;
    try { client = await this.room.lib(); } catch { this.fail('Could not reach the online service. Check your connection.'); return; }
    if (this.state !== 'search') return; // cancelled meanwhile
    const ch = client.channel('ext-mm', { config: { broadcast: { self: false }, presence: { key: this.room.key } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => this.readPresence());
    ch.on('broadcast', { event: 'cd' }, ({ payload }: any) => this.onCd(payload));
    const ok = await new Promise<boolean>((res) => {
      const to = setTimeout(() => res(false), 9000);
      ch.subscribe((s: string) => { if (s === 'SUBSCRIBED') { clearTimeout(to); res(true); } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT') { clearTimeout(to); res(false); } });
    });
    if (this.ch !== ch) return;
    if (!ok) { this.fail('Could not connect. Try again.'); return; }
    await this.track();
    this.timer = window.setInterval(() => this.tick(), 500);
  }

  /** Stop searching (button / offline raid / the raid started). Leaves the room only if no raid started. */
  async stop(leaveRoom = true) {
    const ch = this.ch;
    this.ch = null; clearInterval(this.timer);
    const was = this.state;
    this.state = 'idle'; this.members = []; this.left = 0; this.online = 0;
    if (ch) { try { await ch.untrack(); } catch { /* ignore */ } try { await (await this.room.lib()).removeChannel(ch); } catch { /* ignore */ } }
    if (leaveRoom && (was === 'host' || was === 'match') && this.room.connected) await this.room.leave();
    this.onUpdate();
  }

  private fail(msg: string) { this.stop(); this.error = msg; this.onUpdate(); }

  private track() {
    if (this.ch) trackSafe(this.ch, { n: this.room.name, st: this.state, t: this.since, c: this.members.length, pm: this.party() }); // v1.201.1: limited
    return Promise.resolve();
  }

  private readPresence() {
    if (!this.ch) return;
    const st = this.ch.presenceState() as Record<string, any[]>;
    this.pres = Object.entries(st).map(([key, metas]) => { const m = metas[metas.length - 1]; return { key, n: String(m.n ?? ''), st: m.st, t: +m.t || 0, c: +m.c || 0, pm: Array.isArray(m.pm) ? m.pm.map(String).slice(0, 5) : [] }; });
    this.online = this.pres.reduce((n, p) => n + 1 + p.pm.length, 0);
  }

  private async backToSearch() {
    if (this.room.connected) await this.room.leave();
    if (this.state === 'idle') return;
    this.state = 'search'; this.members = []; this.units = []; this.left = 0; this.hostKey = '';
    await this.track(); this.onUpdate();
  }

  private async tick() {
    if (!this.ch) return;
    this.readPresence();
    const me = this.room.key, now = Date.now();
    if (this.state === 'search' && !this.joining) {
      // A countdown with free places is already running: wait to be taken into it.
      const mine = 1 + this.party().length;
      const open = this.pres.some((p) => p.st === 'host' && p.c + mine <= MAX_ONLINE && p.key !== me);
      const searching = this.pres.filter((p) => p.st === 'search').sort((a, b) => a.t - b.t || a.key.localeCompare(b.key));
      const people = searching.reduce((n, p) => n + 1 + p.pm.length, 0); // a party counts as all its players
      if (!open && people >= 2 && searching[0].key === me) {
        // Longest searcher hosts: open the raid room, then start the countdown.
        this.joining = true;
        const err = await this.room.join(newCode(), true);
        this.joining = false;
        if (this.state !== 'search') return;
        if (err) { this.error = err; this.onUpdate(); return; }
        this.state = 'host'; this.units = [[me, ...this.party()]]; this.members = this.units[0].slice(); this.found = now; this.end = now + MATCH_WAIT * 1000;
        await this.track();
      }
    }
    if (this.state === 'host') {
      // Drop players who left matchmaking; take new searchers while there is room.
      // Units (a party, or one player) whose leader left matchmaking are dropped; my own unit follows my party.
      this.units = this.units.filter((u) => u[0] === me || this.pres.some((p) => p.key === u[0]));
      this.units[0] = [me, ...this.party()];
      const before = this.units.reduce((n, u) => n + u.length, 0);
      let count = before;
      for (const p of this.pres.filter((p) => p.st === 'search').sort((a, b) => a.t - b.t)) {
        if (this.units.some((u) => u.includes(p.key))) continue;
        const unit = [p.key, ...p.pm];
        if (count + unit.length > MAX_ONLINE) continue;
        this.units.push(unit); count += unit.length;
      }
      this.members = this.units.flat();
      const t = Date.now();
      if (this.members.length > before && before >= 2) this.end = Math.max(this.end, Math.min(t + MATCH_WAIT * 1000, this.found + MATCH_MAX * 1000));
      if (this.members.length >= MAX_ONLINE) this.end = Math.min(this.end, t + FULL_START * 1000); // full raid: go soon
      if (this.members.length < 2) { await this.backToSearch(); return; } // everybody else left
      this.left = Math.max(0, (this.end - Date.now()) / 1000);
      this.ch.send({ type: 'broadcast', event: 'cd', payload: { host: me, code: this.room.code, members: this.members, left: this.left } }).catch?.(() => {});
      this.track();
      if (this.left <= 0) {
        const members = this.members.slice(), units = this.units.map((u) => u.slice());
        this.launching = true;
        await this.stop(false);
        try { this.onStartHost(members, units); } finally { this.launching = false; }
        return;
      }
    }
    if (this.state === 'match') {
      if (this.pres.some((p) => p.key === this.hostKey)) this.hostSeen = now;
      else if (now - this.hostSeen > 3000) { await this.backToSearch(); return; }
      this.left = Math.max(0, this.left - 0.5);
    }
    this.onUpdate();
  }

  private async onCd(m: any) {
    if (!m || !Array.isArray(m.members)) return;
    const me = this.room.key;
    if (this.state === 'search' && m.members.includes(me) && !this.joining) {
      this.state = 'match'; this.hostKey = m.host; this.hostSeen = Date.now(); this.left = m.left; this.members = m.members;
      await this.track(); this.onUpdate();
      this.joining = true;
      const err = await this.room.join(m.code, false);
      this.joining = false;
      if (err && this.state === 'match') await this.backToSearch();
      return;
    }
    if (this.state === 'match' && m.host === this.hostKey) {
      this.left = m.left; this.members = m.members;
      if (!m.members.includes(me)) { await this.backToSearch(); return; }
      this.onUpdate();
    }
  }
}
