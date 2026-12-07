// joyjoy.gg ACCOUNT: the game uses the SAME login as the website (Supabase Auth, saved by the site in
// localStorage as sb-<project>-auth-token). No login form in the game: the website's /account/ page logs in.
// Logged in → the profile belongs to the account (cloud save via ext_profile_get / ext_profile_save when the
// server has them; otherwise a per-account copy on this device). Guest → a device-only profile.

export const SB_URL = 'https://mrrqfrmgblbgrvkbrwvt.supabase.co';
export const SB_KEY = 'sb_publishable_DBNsVK-qmr0ojTpgZEP9ZQ_0bYg_Omw';
export const SB_LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export interface Account { uid: string; name: string; client: any }

/** True if the website has a saved login in this browser (cheap check, no network). */
export function hasSavedLogin(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (/^sb-.*-auth-token$/.test(k)) { const j = JSON.parse(localStorage.getItem(k) || 'null'); if (j && (j.user || j.refresh_token)) return true; }
    }
  } catch { /* storage blocked */ }
  return false;
}

const withTimeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** Resolve the logged-in joyjoy.gg account (or null for guests / offline / no library). */
export async function getAccount(timeoutMs = 6000): Promise<Account | null> {
  if (!hasSavedLogin()) return null;
  try {
    const url = SB_LIB; // non-literal: loaded at runtime from the CDN, not bundled
    const mod: any = await withTimeout(import(/* @vite-ignore */ url), timeoutMs);
    const client = mod.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
    const { data } = await withTimeout(client.auth.getSession(), timeoutMs) as any;
    const u = data?.session?.user;
    if (!u) return null;
    let name = (u.user_metadata?.username || (u.email || 'Player').split('@')[0]).toString();
    // Same player name as the rest of joyjoy.gg (RPS Rivals' profile name, if this account has one).
    try { const r = await withTimeout(client.from('sd_player_profiles').select('username').eq('id', u.id).maybeSingle(), 3000) as any; if (r?.data?.username) name = r.data.username; } catch { /* keep */ }
    name = name.slice(0, 24);
    return { uid: u.id, name, client };
  } catch { return null; }
}

/** Open the website's account page in the whole tab (the game runs inside the site's frame). */
export function openAccountPage(tab: 'login' | 'register' = 'login') {
  const url = `/account/${tab === 'register' ? '?tab=register' : ''}`;
  try { (window.top || window).location.href = url; } catch { location.href = url; }
}
