import { achFact } from './achievements';
// Where the profile lives. LocalProfileService = browser storage for testing.
// A ServerProfileService would send the same requests to the backend, which runs economy.ts itself
// and returns the new profile; the client never decides items on its own.
import { rollItem } from '../sim/itemGen';
import { type LobbyAction, type Profile, type RaidReport, addInstanceToStash, autoClaim, claimTask, lobbyAction, newProfile, openCrate, settleRaid, startRaid, stripCurrency, takeSupply } from './economy';
import { ITEMS, type ItemStack, newStack } from '../sim/items';
import { isBox } from './boxes';
import { isCrate, rollCrate } from './crates';
import { applyLive, newTaskState } from './tasks';

export interface ProfileService {
  get(): Profile;
  startRaid(raidId: string): { ok: boolean; error?: string; kit?: Profile['loadout']; freeMelee?: boolean };
  settleRaid(report: RaidReport): { ok: boolean; error?: string; receipt?: import('./economy').Receipt };
  lobby(a: LobbyAction): { ok: boolean; error?: string };
  claimTask(id: string): { ok: boolean; error?: string };
  openCrate(i: number): { ok: boolean; error?: string; items?: ItemStack[] };
  takeSupply(i: number): { ok: boolean; error?: string; items?: ItemStack[] };
  saveSettings(s: Profile['settings']): void;
  reset(): void;
}

export const GUEST_KEY = 'extraction-proto.profile.v3';
const OLD_KEY = 'extraction-proto.profile.v2';
/** Device copy of a logged-in account's profile. */
export const accountKey = (uid: string) => `extraction-proto.profile.v3.u.${uid}`;

/** Read a saved profile without changing anything (null if none / unreadable). */
export function peekProfile(key: string): Profile | null {
  try { const raw = localStorage.getItem(key); const p = raw ? JSON.parse(raw) : null; return p && p.version === 3 ? p : null; } catch { return null; }
}

export class LocalProfileService implements ProfileService {
  private p: Profile;
  private key: string;
  /** Called after every save (cloud sync hooks in here). */
  onSave: (p: Profile, important: boolean) => void = () => {};
  /** Shown in the lobby: whose profile this is. */
  owner: { name: string; cloud: boolean } | null = null;
  constructor(opts: { key?: string; initial?: Profile | null } = {}) {
    this.key = opts.key ?? GUEST_KEY;
    this.p = this.load(opts.initial ?? null);
  }

  private load(initial: Profile | null): Profile {
    let p: Profile | null = initial;
    if (!p) try { const raw = localStorage.getItem(this.key); if (raw) p = JSON.parse(raw); } catch { /* storage blocked */ }
    if (!p || p.version !== 3) {
      p = newProfile();
      try {
        // Upgrading from the previous save: items had no rolled stats, so gear restarts with the new
        // starter axe; statistics and settings carry over.
        const old = this.key === GUEST_KEY ? localStorage.getItem(OLD_KEY) : null;
        if (old) {
          const o = JSON.parse(old);
          if (o?.stats) p.stats = { ...p.stats, ...o.stats };
          if (o?.settings) p.settings = { ...p.settings, ...o.settings };
          this.migrated = true;
          localStorage.removeItem(OLD_KEY);
        }
      } catch { /* ignore */ }
    }
    p = stripCurrency(p);
    p = { ...newProfile(), ...p, stats: { ...newProfile().stats, ...p.stats }, settings: { ...newProfile().settings, ...p.settings } };
    // A raid that was still open when the game closed counts as abandoned (gear lost). Prevents
    // "close the tab before dying" duplication.
    // v1.203.0: EXCEPT a party guest whose tab reloaded mid-raid (within the grace time): it may get back in.
    const hint = resumeHint();
    if (p.activeRaid && hint && hint.raidId === p.activeRaid.id) this.resume = hint;
    else if (p.activeRaid) {
      const r = settleRaid(p, { raidId: p.activeRaid.id, outcome: 'abandoned', inventory: p.loadout, time: 0, extract: null });
      if (r.ok) { p = r.profile; this.abandoned = r.receipt; }
    }
    p = autoClaim(p); // v1.220.0
    this.persist(p, true);
    return p;
  }
  /** A party raid this tab may rejoin (v1.203.0). */
  resume: ResumeHint | null = null;
  /** Getting back in failed: the open raid counts as abandoned after all (gear lost, like closing the game). */
  abandonOpen() {
    this.resume = null; clearResume();
    if (!this.p.activeRaid) return;
    const r = settleRaid(this.p, { raidId: this.p.activeRaid.id, outcome: 'abandoned', inventory: this.p.loadout, time: 0, extract: null });
    if (r.ok) { this.persist(r.profile, true); this.abandoned = r.receipt; }
  }
  /** Set when the last session ended mid-raid (shown once in the lobby). */
  abandoned: import('./economy').Receipt | null = null;
  /** True once when an older save was upgraded (gear reset). */
  migrated = false;

  private persist(p: Profile, important = false) {
    p = { ...p, savedAt: Date.now() };
    this.p = p;
    try { localStorage.setItem(this.key, JSON.stringify(p)); } catch { /* storage blocked: memory copy still works this session */ }
    this.onSave(p, important);
  }
  /** Replace the profile with a newer copy from another device (cloud). */
  adopt(p: Profile) {
    p = stripCurrency(p);
    this.p = p;
    try { localStorage.setItem(this.key, JSON.stringify(p)); } catch { /* ignore */ }
  }
  get() { return this.p; }
  startRaid(raidId: string) {
    const r = startRaid(this.p, raidId);
    if (!r.ok) return { ok: false, error: r.error };
    this.persist(r.profile, true);
    return { ok: true, kit: r.kit, freeMelee: r.freeMelee };
  }
  settleRaid(report: RaidReport) {
    const r = settleRaid(this.p, report);
    if (!r.ok) return { ok: false, error: r.error };
    this.persist(autoClaim(r.profile), true); // v1.220.0: finished tasks pay out by themselves
    return { ok: true, receipt: r.receipt };
  }
  lobby(a: LobbyAction) {
    const r = lobbyAction(this.p, a);
    if (r.ok) this.persist(r.profile);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  claimTask(id: string) {
    const r = claimTask(this.p, id);
    if (r.ok) this.persist(r.profile, true);
    return r.ok ? { ok: true } : { ok: false, error: r.error };
  }
  openCrate(i: number) {
    const r = openCrate(this.p, i);
    if (!r.ok) return { ok: false, error: r.error };
    this.persist(r.profile, true);
    return { ok: true, items: r.items };
  }
  /** v1.220.0: take one supply (old stash item / reward crate) into the backpack. */
  takeSupply(i: number) {
    const r = takeSupply(this.p, i);
    if (!r.ok) return { ok: false, error: r.error };
    this.persist(r.profile, true);
    return { ok: true, items: r.items };
  }
  saveSettings(s: Profile['settings']) { this.persist({ ...this.p, settings: s }); }
  /** v1.219.0: a permanent unlock earned during a raid (a place opened, a tool made). Saved at once. */
  /** v1.221.2: remember the base you built (saved often during a raid, and at its end). */
  saveBase(b: { wire: unknown[]; meter: number } | null) {
    this.persist({ ...this.p, base: b ? { ...b, at: Date.now() } : undefined });
  }
  /** v1.223.0: no camp any more — task rewards waiting in your supplies are handed out in the world (crates opened). */
  claimSupplies(): ItemStack[] {
    const out: ItemStack[] = [];
    for (const st of this.p.stash) {
      if (!st) continue;
      if (isCrate(st.def)) { for (let i = 0; i < st.qty; i++) out.push(...rollCrate(st.def)); }
      else if (isBox(st.def)) out.push(...((st.box ?? []).filter(Boolean) as ItemStack[]));
      else out.push({ ...st });
    }
    if (out.length || this.p.stash.some(Boolean)) this.persist({ ...this.p, stash: this.p.stash.map(() => null) }, true);
    return out;
  }
  addUnlock(key: string) {
    if (this.p.unlocks?.includes(key)) return false;
    this.persist({ ...this.p, unlocks: [...(this.p.unlocks ?? []), key] }, true);
    return true;
  }
  /** v1.219.0: a 'live' task step done in a raid (building, breaking in) — counts straight away. */
  /** v1.224.0: task progress counted while playing (autosave / Save & exit / death); finished tasks pay out at once */
  setTasks(t: import('./tasks').TaskState) {
    if (JSON.stringify(t) === JSON.stringify(this.p.tasks)) return;
    this.persist(autoClaim({ ...this.p, tasks: t }), true);
  }
  live(event: string, n = 1) {
    const r = applyLive(this.p.tasks ?? newTaskState(), event, n);
    if (r.news.lines.length) this.persist({ ...this.p, tasks: r.state }, true);
    return r.news;
  }
  /** v1.228.0: an achievement fact (boss down, base built…) — returns what it unlocked, saved at once */
  achieve(f: import('./achievements').AchFact) {
    const r = achFact(this.p.ach, f);
    if (r.got.length || JSON.stringify(r.state.n) !== JSON.stringify(this.p.ach?.n)) this.persist({ ...this.p, ach: r.state }, r.got.length > 0);
    return r.got;
  }
  reset() { this.persist(newProfile(), true); }
  /** Developer-only: put freshly rolled Common test gear into the stash (there is no shop). */
  devGive(defs: string[]) {
    if (this.p.activeRaid) return;
    const p: Profile = JSON.parse(JSON.stringify(this.p));
    for (const d of defs) addInstanceToStash(p.stash, isBox(d) || !ITEMS[d]?.equip ? newStack(d, 1) : rollItem(d, 'common'));
    this.persist(p);
  }
}

/** v1.203.0 RECONNECT: while a GUEST is in a party raid, this tab remembers how to get back in (sessionStorage =
 *  this tab only). A reload within RESUME_MS rejoins the same raid; otherwise the raid counts as abandoned. */
export interface ResumeHint { raidId: string; code: string; go: any; at: number }
export const RESUME_MS = 45000;
export function saveResume(h: Omit<ResumeHint, 'at'>) { try { sessionStorage.setItem('ext_resume', JSON.stringify({ ...h, at: Date.now() })); } catch { /* ignore */ } }
export function clearResume() { try { sessionStorage.removeItem('ext_resume'); } catch { /* ignore */ } }
export function resumeHint(): ResumeHint | null {
  try {
    const h = JSON.parse(sessionStorage.getItem('ext_resume') || 'null');
    if (h && typeof h.raidId === 'string' && typeof h.code === 'string' && h.go && Date.now() - +h.at < RESUME_MS) return h;
  } catch { /* ignore */ }
  clearResume();
  return null;
}

/**
 * Keeps a logged-in account's profile in the cloud (ext_profile_get / ext_profile_save).
 * rev = the server revision this device last saw; a save on top of an older revision is refused and the
 * newer copy wins (by savedAt). Saves are batched (1.5 s); raid start/end are sent at once.
 */
export class CloudSync {
  rev = 0;
  available = true;
  private timer: any = null;
  private busy = false;
  private again = false;
  /** Called when a newer copy from another device replaced ours. */
  onRemote: () => void = () => {};
  constructor(private client: any, public svc: LocalProfileService) {}

  /** Fetch the cloud copy. 'missing' = the server doesn't have the cloud-save functions (yet). */
  async fetch(): Promise<{ rev: number; data: Profile | null } | 'missing' | 'error'> {
    try {
      const { data, error } = await this.client.rpc('ext_profile_get');
      if (error) { if (/function|not find|schema cache|404/i.test(error.message || '') || error.code === 'PGRST202') { this.available = false; return 'missing'; } return 'error'; }
      this.rev = data?.rev ?? 0;
      return { rev: this.rev, data: (data?.data as Profile) ?? null };
    } catch { return 'error'; }
  }
  schedule(important: boolean) {
    if (!this.available) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; this.push(); }, important ? 0 : 1500);
  }
  /** v1.161.0: resolves once nothing is waiting to be saved (or after `maxMs`) — the "Returning to Stash" screen waits for it. */
  async waitIdle(maxMs = 4000) {
    const t0 = Date.now();
    while ((this.busy || this.timer || this.again) && this.available && Date.now() - t0 < maxMs) await new Promise((r) => setTimeout(r, 80));
  }
  async push() {
    if (!this.available) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      const mine = this.svc.get();
      const { data, error } = await this.client.rpc('ext_profile_save', { p_data: mine, p_rev: this.rev });
      if (error) { if (error.code === 'PGRST202') this.available = false; return; }
      if (data?.ok) { this.rev = data.rev; return; }
      // Someone else saved first: keep the newer copy.
      this.rev = data?.rev ?? this.rev;
      const theirs = data?.data as Profile | null;
      if (theirs && (theirs.savedAt ?? 0) > (mine.savedAt ?? 0)) { this.svc.adopt(theirs); this.onRemote(); }
      else this.again = true; // ours is newer: save again on top of their revision
    } catch { /* offline: the device copy is kept, next save retries */ }
    finally {
      this.busy = false;
      if (this.again) { this.again = false; this.timer = setTimeout(() => { this.timer = null; this.push(); }, 300); }
    }
  }
}

/**
 * Which profile a logged-in player starts with: the newest of the cloud copy and this device's account copy;
 * with neither, the guest progress on this device moves into the account (if there is any).
 */
export function chooseProfile(local: Profile | null, remote: Profile | null, guest: Profile | null): { profile: Profile | null; adoptedGuest: boolean } {
  if (remote && (!local || (remote.savedAt ?? 0) >= (local.savedAt ?? 0))) return { profile: remote, adoptedGuest: false };
  if (local) return { profile: local, adoptedGuest: false };
  if (guest && (guest.stats.raids > 0 || guest.stash.some((s) => !!s && s.def !== 'bandage'))) return { profile: guest, adoptedGuest: true };
  return { profile: null, adoptedGuest: false };
}
