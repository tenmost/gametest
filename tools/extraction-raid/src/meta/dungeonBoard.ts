// DUNGEON SPEED RECORDS (v1.179.0). The SERVER measures every run: ext_dg_start() when a logged-in player arrives in
// a dungeon, ext_dg_finish() when they extract after clearing it (time = server now() - start). The browser never
// sends a number. The board (week top 3 + all-time record per dungeon) is public: guests read it with plain fetch.
import { SB_KEY, SB_URL } from './account';

export type DgId = 'factory' | 'sewers' | 'freezer';
export const DG_IDS: DgId[] = ['factory', 'sewers', 'freezer'];
export interface DgEntry { n: string; ms: number }
export interface DgBoard { week: Record<DgId, DgEntry[]>; record: Record<DgId, DgEntry | null>; at: number }
export interface DgFinish { ok: boolean; ms: number; prevBest: number | null; weekRank: number | null }

export const fmtRun = (ms: number) => {
  const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`;
};

const empty = (): DgBoard => ({ week: { factory: [], sewers: [], freezer: [] }, record: { factory: null, sewers: null, freezer: null }, at: 0 });

/** Parse the server's board JSON (also used by tests). Anything odd becomes an empty slot. */
export function parseBoard(j: any): DgBoard {
  const b = empty(); b.at = Date.now();
  const ok = (e: any): DgEntry | null => e && typeof e.ms === 'number' && e.ms > 0 ? { n: String(e.n ?? 'Player').slice(0, 24), ms: e.ms } : null;
  for (const d of DG_IDS) {
    const x = j?.dungeons?.[d];
    b.week[d] = Array.isArray(x?.week) ? x.week.map(ok).filter(Boolean).slice(0, 3) as DgEntry[] : [];
    b.record[d] = ok(x?.record);
  }
  return b;
}

let cache: DgBoard | null = null;
let inflight: Promise<DgBoard | null> | null = null;

/** Latest board (cached for 60 s). null = server unreachable. */
export function fetchBoard(force = false): Promise<DgBoard | null> {
  if (!force && cache && Date.now() - cache.at < 60000) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`${SB_URL}/rest/v1/rpc/ext_dg_board`, {
        method: 'POST', signal: ctl.signal,
        headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      clearTimeout(t);
      if (!r.ok) return cache;
      cache = parseBoard(await r.json());
      return cache;
    } catch { return cache; } finally { inflight = null; }
  })();
  return inflight;
}

export const cachedBoard = () => cache;

/** One server-timed run. start() at arrival, finish() at extraction; both silently do nothing for guests. */
export class DungeonRun {
  private id: Promise<string | null>;
  constructor(private client: any, readonly dungeon: DgId) {
    this.id = (async () => {
      try { const { data, error } = await client.rpc('ext_dg_start', { p_dungeon: dungeon }); return error ? null : (data as string); }
      catch { return null; }
    })();
  }
  async finish(): Promise<DgFinish | null> {
    const id = await this.id; if (!id) return null;
    try {
      const { data, error } = await this.client.rpc('ext_dg_finish', { p_run: id });
      if (error || !data) return null;
      cache = null; // the board may have changed
      return { ok: !!data.ok, ms: data.ms, prevBest: data.prev_best ?? null, weekRank: data.week_rank ?? null };
    } catch { return null; }
  }
}
