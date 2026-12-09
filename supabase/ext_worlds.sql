-- FALLSCAR SAVED WORLDS (v1.223.0, Dainis: "saved games — a few per player, co-op games show the same on both players,
-- the newest one loads; delete after 7 days without playing"). Own prefix ext_* (never sd_*).
-- One row = one world (named by the player who made it). data = {wire (built pieces + box contents), meter (purge),
-- ppl: {<user id>: {x,y,z,yaw,hp,inv,tools,at}}}. members = the accounts that may open it (the owner + co-op friends
-- who joined a raid in it, max 4). Whoever opens it hosts it; saves merge so each player only writes its own entry.
-- Expiry: a world nobody saved for 7 days is deleted (done whenever anybody lists / opens worlds).
-- No direct client access: only the RPCs below. NOTE: test game, the browser writes the world (nothing paid).

create table if not exists public.ext_worlds (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null,
  members uuid[] not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ext_worlds_members on public.ext_worlds using gin (members);
alter table public.ext_worlds enable row level security;
revoke all on public.ext_worlds from anon, authenticated;

create or replace function public.ext_world_slots() returns int language sql immutable as $$ select 2 $$;
create or replace function public.ext_world_days() returns int language sql immutable as $$ select 7 $$;

create or replace function public.ext_world_clean() returns void language sql security definer set search_path = public as $$
  delete from public.ext_worlds where updated_at < now() - make_interval(days => public.ext_world_days());
$$;

-- display name of an account (game name, else the joyjoy.gg name)
create or replace function public.ext_world_name_of(p uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select username from public.sd_player_profiles where id = p),
                  (select raw_user_meta_data->>'username' from auth.users where id = p), 'Player')
$$;

create or replace function public.ext_world_list()
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not logged in'; end if;
  perform public.ext_world_clean();
  return jsonb_build_object('slots', public.ext_world_slots(), 'days', public.ext_world_days(), 'worlds', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'name', w.name, 'mine', w.owner = me, 'owner', public.ext_world_name_of(w.owner),
      'members', (select jsonb_agg(public.ext_world_name_of(m)) from unnest(w.members) m),
      'pieces', coalesce(jsonb_array_length(w.data->'wire'), 0),
      'updated_at', w.updated_at,
      'expires_at', w.updated_at + make_interval(days => public.ext_world_days())
    ) order by w.updated_at desc)
    from public.ext_worlds w where me = any(w.members)), '[]'::jsonb));
end $$;

create or replace function public.ext_world_create(p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); n text := btrim(coalesce(p_name, '')); r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  perform public.ext_world_clean();
  if length(n) < 1 then n := 'My world'; end if;
  n := left(regexp_replace(n, '[<>]', '', 'g'), 28);
  if (select count(*) from public.ext_worlds where owner = me) >= public.ext_world_slots() then
    raise exception 'You already have % saved worlds. Delete one first.', public.ext_world_slots();
  end if;
  insert into public.ext_worlds(owner, name, members, data) values (me, n, array[me], '{}'::jsonb) returning * into r;
  return jsonb_build_object('id', r.id, 'name', r.name);
end $$;

create or replace function public.ext_world_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  perform public.ext_world_clean();
  select * into r from public.ext_worlds where id = p_id;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'mine', r.owner = me, 'data', r.data, 'me', r.data->'ppl'->(me::text), 'updated_at', r.updated_at);
end $$;

-- a friend joined a raid in this world: they may open it too from now on (max 4 members)
create or replace function public.ext_world_join(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found then raise exception 'World not found'; end if;
  if not (me = any(r.members)) then
    if cardinality(r.members) >= 4 then raise exception 'This world is full'; end if;
    update public.ext_worlds set members = members || me where id = p_id;
  end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'me', r.data->'ppl'->(me::text));
end $$;

-- the host's save: the built world (+ the host's own entry). Other players' entries stay as they are.
create or replace function public.ext_world_save(p_id uuid, p_wire jsonb, p_meter numeric, p_me jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds; d jsonb;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  if p_wire is not null and jsonb_typeof(p_wire) <> 'array' then raise exception 'Bad world'; end if;
  d := r.data;
  if p_wire is not null then d := jsonb_set(d, '{wire}', p_wire); end if;
  if p_meter is not null then d := jsonb_set(d, '{meter}', to_jsonb(greatest(0, least(99, p_meter)))); end if;
  d := jsonb_set(d, '{ppl}', coalesce(d->'ppl', '{}'::jsonb));
  if p_me is null or p_me = 'null'::jsonb then d := d #- array['ppl', me::text];
  else d := jsonb_set(d, array['ppl', me::text], p_me); end if;
  if pg_column_size(d) > 400000 then raise exception 'World too big'; end if;
  update public.ext_worlds set data = d, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true, 'updated_at', now());
end $$;

-- a guest's save: only its own entry (where it stands, what it carries)
create or replace function public.ext_world_save_me(p_id uuid, p_me jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  return public.ext_world_save(p_id, null, null, p_me);
end $$;

-- the owner deletes the world; a member only leaves it
create or replace function public.ext_world_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found or not (me = any(r.members)) then return jsonb_build_object('ok', true); end if;
  if r.owner = me then delete from public.ext_worlds where id = p_id;
  else update public.ext_worlds set members = array_remove(members, me), data = data #- array['ppl', me::text] where id = p_id; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.ext_world_clean() from public, anon, authenticated;
revoke all on function public.ext_world_name_of(uuid) from public, anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['ext_world_list()', 'ext_world_create(text)', 'ext_world_get(uuid)', 'ext_world_join(uuid)',
    'ext_world_save(uuid, jsonb, numeric, jsonb)', 'ext_world_save_me(uuid, jsonb)', 'ext_world_delete(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
