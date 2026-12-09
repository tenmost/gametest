// Friends (v1.159.0): the SAME joyjoy.gg friend list as RPS Rivals (one account, one friend list on the site) —
// server RPCs sd_friend_request / sd_friend_respond / sd_friend_remove / sd_friends_list (supabase/friends_and_streaks.sql).
// Every check (who, limits, duplicates) happens on the server; the game only asks.
export interface Friend { id: string; status: 'pending' | 'accepted'; incoming: boolean; name: string }

const nice = (m: string) => /Profile missing/i.test(m) ? 'Your account needs a player name first: set one on joyjoy.gg (open RPS Rivals once).'
  : /Player not found/i.test(m) ? 'No joyjoy.gg player with that name.'
  : /Sign in|Not logged/i.test(m) ? 'Log in to add friends.' : /Invite not found/i.test(m) ? 'That invite link does not work any more.' : m;

export class Friends {
  constructor(private client: any, readonly myName: string) {}
  private async rpc(fn: string, args?: any) {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new Error(nice(error.message || 'Something went wrong'));
    return data;
  }
  async list(): Promise<Friend[]> {
    const rows = (await this.rpc('sd_friends_list')) as any[] | null;
    return (rows ?? []).map((r) => ({ id: r.id, status: r.status, incoming: !!r.incoming, name: String(r.username ?? '') }));
  }
  /** 'sent' or 'accepted' (they had already asked you). */
  async request(name: string): Promise<string> {
    const n = name.trim();
    if (!n) throw new Error('Type a player name');
    if (n.toLowerCase() === this.myName.toLowerCase()) throw new Error('That is you');
    return String(await this.rpc('sd_friend_request', { p_username: n }));
  }
  async respond(id: string, accept: boolean) { await this.rpc('sd_friend_respond', { p_id: id, p_accept: accept }); }
  async remove(id: string) { await this.rpc('sd_friend_remove', { p_id: id }); }
  /** v1.226.0: make sure this joyjoy.gg account has a player name for the friend list (first game on the site) */
  async ensureProfile() { try { await this.client.rpc('sd_init_player_profile', { p_username: this.myName }); } catch { /* name taken / invalid: friends stay off */ } }
  /** my personal invite code (the share link) */
  async inviteCode(): Promise<string> { return String(await this.rpc('ext_invite_code')); }
  /** I opened a friend's share link: we are friends now (and in their world, if the link was for one).
   *  name '' = it was my own link. */
  async useInvite(code: string, world?: string): Promise<{ name: string; world: { id: string; name: string } | null }> {
    const r: any = await this.rpc('ext_invite_use', { p_code: code, p_world: world || null });
    return { name: r?.self ? '' : String(r?.name ?? ''), world: r?.world ?? null };
  }
}
