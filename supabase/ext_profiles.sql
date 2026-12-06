-- EXTRACTION (test game) — cloud profile per joyjoy.gg account.
-- Own prefix ext_* (never sd_*). One row per account: the whole game profile (money, stash, loadout, stats, settings).
-- No direct client access: only the two RPCs below, which act on auth.uid()'s own row.
-- rev = optimistic lock: a device may only save on top of the revision it loaded, so an older tab/device
-- can't silently overwrite a newer save (it gets the current profile back instead).
-- NOTE: this is a TEST game with nothing paid; the profile is written by the browser. Before any real reward,
-- shop money or multiplayer, the economy must move to server-side RPCs (like RPS Rivals' sd_* functions).

create table if not exists public.ext_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  rev integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ext_profiles enable row level security;
revoke all on public.ext_profiles from anon, authenticated;

create or replace function public.ext_profile_get()
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ext_profiles;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_profiles where user_id = auth.uid();
  if not found then return jsonb_build_object('rev', 0, 'data', null); end if;
  return jsonb_build_object('rev', r.rev, 'data', r.data, 'updated_at', r.updated_at);
end $$;

create or replace function public.ext_profile_save(p_data jsonb, p_rev integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ext_profiles;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then raise exception 'Bad profile'; end if;
  if pg_column_size(p_data) > 262144 then raise exception 'Profile too big'; end if;
  select * into r from public.ext_profiles where user_id = auth.uid() for update;
  if not found then
    if p_rev <> 0 then return jsonb_build_object('ok', false, 'rev', 0, 'data', null); end if;
    insert into public.ext_profiles(user_id, data, rev) values (auth.uid(), p_data, 1);
    return jsonb_build_object('ok', true, 'rev', 1);
  end if;
  if r.rev <> p_rev then
    return jsonb_build_object('ok', false, 'rev', r.rev, 'data', r.data);
  end if;
  update public.ext_profiles set data = p_data, rev = r.rev + 1, updated_at = now() where user_id = auth.uid();
  return jsonb_build_object('ok', true, 'rev', r.rev + 1);
end $$;

revoke all on function public.ext_profile_get() from public, anon;
revoke all on function public.ext_profile_save(jsonb, integer) from public, anon;
grant execute on function public.ext_profile_get() to authenticated;
grant execute on function public.ext_profile_save(jsonb, integer) to authenticated;
