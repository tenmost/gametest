// Account profile: newest copy wins, guest progress moves into the account, cloud saves use the revision lock.
// The server is replaced by an in-memory copy of ext_profile_get / ext_profile_save (same rules as supabase/ext_profiles.sql).
const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => (k in store ? store[k] : null), setItem: (k: string, v: string) => { store[k] = String(v); },
  removeItem: (k: string) => { delete store[k]; }, key: (i: number) => Object.keys(store)[i] ?? null, get length() { return Object.keys(store).length; },
};
const { CloudSync, LocalProfileService, accountKey, chooseProfile, GUEST_KEY } = await import('../src/meta/ProfileService');
const { newProfile } = await import('../src/meta/economy');
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** In-memory server with the same rules as the SQL functions. */
function server() {
  const db = { rev: 0, data: null as any, saves: 0 };
  const client = (online = { on: true }) => ({
    rpc: async (fn: string, a: any) => {
      if (!online.on) throw new Error('offline');
      if (fn === 'ext_profile_get') return { data: { rev: db.rev, data: db.data } };
      if (fn === 'ext_profile_save') {
        if (a.p_rev !== db.rev) return { data: { ok: false, rev: db.rev, data: db.data } };
        db.rev++; db.data = JSON.parse(JSON.stringify(a.p_data)); db.saves++;
        return { data: { ok: true, rev: db.rev } };
      }
      return { error: { code: 'PGRST202', message: 'Could not find the function' } };
    },
  });
  return { db, client };
}

// ---------- Choosing the starting profile ----------
{
  const a = { ...newProfile(), money: 100, savedAt: 1000 }, b = { ...newProfile(), money: 200, savedAt: 2000 };
  ok(chooseProfile(a, b, null).profile?.money === 200, 'cloud copy newer → cloud wins');
  ok(chooseProfile(b, a, null).profile?.money === 200, 'device copy newer → device wins');
  const guest = { ...newProfile(), money: 777, stats: { ...newProfile().stats, raids: 3 } };
  const g = chooseProfile(null, null, guest);
  ok(g.profile?.money === 777 && g.adoptedGuest, 'first login: guest progress moves into the account');
  ok(chooseProfile(null, null, newProfile()).profile === null, 'an untouched guest profile is not carried over');
  ok(chooseProfile(null, a, guest).profile?.money === 100 && !chooseProfile(null, a, guest).adoptedGuest, 'an account that already has a cloud save keeps it (guest not merged in)');
}

// ---------- Cloud saving ----------
{
  const S = server();
  const svc = new LocalProfileService({ key: accountKey('u1') });
  const cloud = new CloudSync(S.client(), svc);
  const f = await cloud.fetch();
  ok(f !== 'missing' && f !== 'error' && f.rev === 0 && f.data === null, 'new account: empty cloud profile');
  svc.onSave = (_p, imp) => cloud.schedule(imp);
  svc.buy('bow');
  await sleep(1700);
  ok(S.db.rev === 1 && S.db.data.stash.some((s: any) => s?.def === 'bow'), 'buying saves to the cloud (rev 1)');
  ok(!!localStorage.getItem(accountKey('u1')) && !localStorage.getItem(GUEST_KEY), 'device copy kept under the account key, guest save untouched');
  const s1 = svc.startRaid('r1');
  await sleep(50);
  ok(s1.ok && S.db.data.activeRaid?.id === 'r1', 'raid start is sent at once (no 1.5 s wait) — closing the tab mid-raid still counts as lost');
  const kit = svc.get().loadout;
  svc.settleRaid({ raidId: 'r1', outcome: 'extracted', inventory: kit, time: 100, extract: 'A' });
  await sleep(50);
  ok(!S.db.data.activeRaid && S.db.data.stats.extracted === 1, 'extraction result saved at once');

  // A second device loads the same account and sees the same profile.
  const svc2 = new LocalProfileService({ key: accountKey('u1') + '-dev2', initial: null });
  const cloud2 = new CloudSync(S.client(), svc2);
  const f2 = await cloud2.fetch() as any;
  const pick = chooseProfile(null, f2.data, null).profile!;
  ok(JSON.stringify(pick.stash) === JSON.stringify(svc.get().stash) && pick.stats.extracted === 1, 'second device: same stash and statistics');

  // Device 2 saves something newer; device 1 (stale revision) must not overwrite it.
  const dev2 = new LocalProfileService({ key: 'dev2', initial: pick });
  cloud2.svc = dev2; dev2.onSave = (_p, imp) => cloud2.schedule(imp);
  dev2.buy('steel_helmet'); await sleep(1700);
  const revAfter2 = S.db.rev;
  // device 1 still has the old rev; its next save is refused and it takes the newer copy instead
  let remote = 0; cloud.onRemote = () => remote++;
  (svc as any).p = { ...svc.get(), savedAt: 1 }; // device 1's copy is older
  await cloud.push();
  ok(S.db.rev === revAfter2 && remote === 1 && svc.get().stash.some((s) => s?.def === 'steel_helmet'), 'stale device does not overwrite a newer save; it takes the newer copy');
  // device 1 now makes a fresh change on top of the right revision
  svc.buy('wood_armor'); await sleep(1800);
  ok(S.db.rev === revAfter2 + 1 && S.db.data.stash.some((s: any) => s?.def === 'wood_armor') && S.db.data.stash.some((s: any) => s?.def === 'steel_helmet'), 'its next change saves on top (both purchases kept)');
}

// ---------- Offline / server without the cloud functions ----------
{
  const S = server(); const net = { on: false };
  const svc = new LocalProfileService({ key: accountKey('u2') });
  const cloud = new CloudSync(S.client(net), svc);
  ok(await cloud.fetch() === 'error', 'offline: fetch fails softly');
  svc.onSave = (_p, imp) => cloud.schedule(imp);
  svc.buy('axe'); await sleep(1700);
  ok(S.db.saves === 0 && JSON.parse(localStorage.getItem(accountKey('u2'))!).stash.some((s: any) => s?.def === 'axe'), 'offline: progress kept on the device');
  net.on = true; await cloud.push();
  ok(S.db.saves === 1 && S.db.data.stash.some((s: any) => s?.def === 'axe'), 'back online: the next save uploads it');
  const missing = new CloudSync({ rpc: async () => ({ error: { code: 'PGRST202', message: 'Could not find the function public.ext_profile_get' } }) }, svc);
  ok(await missing.fetch() === 'missing' && !missing.available, 'server without the cloud table: game falls back to the device copy');
}
