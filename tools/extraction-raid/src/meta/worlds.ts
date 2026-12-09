// SAVED WORLDS (v1.223.0, Dainis: "saved games, a limit per player, co-op games show the same on both players and the
// newest one loads, deleted after 7 days"). Server = supabase/ext_worlds.sql. Only logged-in players save; guests play
// a world that is gone when they leave.
import type { Inventory } from '../sim/inventory';

/** One player's place in a world: where they stand and what they carry. */
export interface WorldMe { x: number; y: number; z: number; yaw: number; hp: number; inv: Inventory; tools?: Record<string, number>; at: number }
export interface WorldInfo { id: string; name: string; mine: boolean; owner: string; members: string[]; pieces: number; updated_at: string; expires_at: string; /** v1.225.0: a friend is playing it right now */ live?: WorldLive | null; /** v1.226.0 made as co-op / has friends */ coop?: boolean; /** v1.226.0 a friend added me to it */ invited_by?: string | null }
/** v1.225.0: the running game of a world (room code + who hosts it) */
export interface WorldLive { code: string; by: string }
export interface WorldData { wire?: unknown[]; meter?: number; ppl?: Record<string, WorldMe> }
export interface WorldGot { id: string; name: string; mine: boolean; data: WorldData; me: WorldMe | null; members?: number; live?: WorldLive | null; coop?: boolean }
export interface WorldList { slots: number; days: number; worlds: WorldInfo[] }

export class Worlds {
  constructor(private client: any) {}
  private async call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new Error(String(error.message || 'Could not reach the server').replace(/^.*?:\s*(?=You|World|This|Only|Player)/, ''));
    return data as T;
  }
  list() { return this.call<WorldList>('ext_world_list'); }
  create(name: string, coop = false) { return this.call<{ id: string; name: string }>('ext_world_create', { p_name: name, p_coop: coop }); }
  /** v1.226.0: put one of my joyjoy.gg friends into this world (it shows in their list) */
  invite(id: string, friend: string) { return this.call<{ ok: boolean; already?: boolean }>('ext_world_invite', { p_id: id, p_friend: friend }); }
  get(id: string) { return this.call<WorldGot>('ext_world_get', { p_id: id }); }
  /** v1.225.0: claim / keep (heartbeat) / end (code null) the live game. ok false = a friend already plays it: join `live`. */
  live(id: string, code: string | null) { return this.call<{ ok: boolean; live?: WorldLive }>('ext_world_live', { p_id: id, p_code: code }); }
  join(id: string) { return this.call<{ id: string; name: string; me: WorldMe | null }>('ext_world_join', { p_id: id }); }
  /** host / solo: the built world + my own entry (null = I have no place in it: start fresh next time) */
  save(id: string, wire: unknown[], meter: number, me: WorldMe | null) { return this.call('ext_world_save', { p_id: id, p_wire: wire, p_meter: meter, p_me: me }); }
  /** v1.225.0: the host left, friends still play in its game: save only the built world */
  saveBase(id: string, wire: unknown[], meter: number) { return this.call('ext_world_save_base', { p_id: id, p_wire: wire, p_meter: meter }); }
  /** co-op guest: only my own entry */
  saveMe(id: string, me: WorldMe | null) { return this.call('ext_world_save_me', { p_id: id, p_me: me }); }
  remove(id: string) { return this.call('ext_world_delete', { p_id: id }); }
}

/** "3 min ago", "5 h ago", "2 days ago" */
export function ago(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
/** days left before an unplayed world is deleted */
export function daysLeft(iso: string) { return Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000)); }

/** Local test stand-in for the server (only on localhost with ?mockworlds=1): same rules, kept in localStorage. */
export class MemWorlds extends Worlds {
  private db: { worlds: (WorldInfo & { data: WorldData; uid: string })[] };
  constructor(private uid = 'me') {
    super(null);
    try { this.db = JSON.parse(localStorage.getItem('ext_mockworlds') || '') ; } catch { this.db = { worlds: [] }; }
    if (!this.db?.worlds) this.db = { worlds: [] };
  }
  private put() { localStorage.setItem('ext_mockworlds', JSON.stringify(this.db)); }
  private one(id: string) { const w = this.db.worlds.find((x) => x.id === id); if (!w) throw new Error('World not found'); return w; }
  async list() {
    return { slots: 5, days: 7, worlds: this.db.worlds.map(({ data, uid, ...w }) => ({ ...w, live: this.liveOf(w.id), coop: !!w.coop || w.members.length > 1, pieces: data.wire?.length ?? 0, expires_at: new Date(Date.parse(w.updated_at) + 7 * 864e5).toISOString() })) };
  }
  async invite(id: string, friend: string) { const w = this.one(id); if (!w.members.includes(friend)) { if (w.members.length >= 4) throw new Error('This world is full (4 players)'); w.members.push(friend); } w.coop = true; this.put(); return { ok: true }; }
  async create(name: string, coop = false) {
    if (this.db.worlds.length >= 5) throw new Error('You already have 5 saved worlds. Delete one first.');
    const now = new Date().toISOString(), id = Math.random().toString(36).slice(2);
    this.db.worlds.unshift({ id, name: name.slice(0, 28) || 'My world', mine: true, owner: 'You', members: ['You'], pieces: 0, updated_at: now, expires_at: now, data: {}, uid: this.uid, coop });
    this.put(); return { id, name };
  }
  private tab = (() => { try { let t = sessionStorage.getItem('ext_mocktab'); if (!t) { t = Math.random().toString(36).slice(2, 8); sessionStorage.setItem('ext_mocktab', t); } return t; } catch { return 'tab'; } })();
  private liveOf(id: string): WorldLive | null {
    let L: any = {}; try { L = JSON.parse(localStorage.getItem('ext_mocklive') || '{}'); } catch { /* */ }
    const x = L[id]; return x && x.tab !== this.tab && Date.now() - x.at < 40000 ? { code: x.code, by: x.by } : null;
  }
  async live(id: string, code: string | null) {
    const other = this.liveOf(id); if (other) return { ok: false, live: other };
    let L: any = {}; try { L = JSON.parse(localStorage.getItem('ext_mocklive') || '{}'); } catch { /* */ }
    if (code) L[id] = { code, by: 'Friend', at: Date.now(), tab: this.tab }; else if (L[id]?.tab === this.tab) delete L[id];
    localStorage.setItem('ext_mocklive', JSON.stringify(L)); return { ok: true };
  }
  async get(id: string) { const w = this.one(id); return { id, name: w.name, mine: true, data: w.data, me: w.data.ppl?.[this.uid] ?? null, members: w.members.length, live: this.liveOf(id), coop: !!w.coop || w.members.length > 1 }; }
  async join(id: string) { const w = this.one(id); return { id, name: w.name, me: w.data.ppl?.[this.uid] ?? null }; }
  async save(id: string, wire: unknown[], meter: number, me: WorldMe | null) {
    const w = this.one(id); w.data = { ...w.data, wire, meter, ppl: { ...(w.data.ppl ?? {}) } };
    if (me) w.data.ppl![this.uid] = me; else delete w.data.ppl![this.uid];
    w.updated_at = new Date().toISOString(); this.put(); return { ok: true };
  }
  async saveBase(id: string, wire: unknown[], meter: number) { const w = this.one(id); w.data = { ...w.data, wire, meter }; w.updated_at = new Date().toISOString(); this.put(); return { ok: true }; }
  async saveMe(id: string, me: WorldMe | null) { const w = this.one(id); return this.save(id, w.data.wire ?? [], w.data.meter ?? 0, me); }
  async remove(id: string) { this.db.worlds = this.db.worlds.filter((x) => x.id !== id); this.put(); return { ok: true }; }
}
