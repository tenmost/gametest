-- v1.225.0 Fallscar: ONE live game per saved co-op world.
-- The player who is playing a world sends a heartbeat with its room code every ~15 s.
-- A friend who presses PLAY on the same world gets that code and joins the running game
-- instead of opening a second copy. Only world members see the code.

alter table public.ext_worlds add column if not exists live_code text;
alter table public.ext_worlds add column if not exists live_by uuid;
alter table public.ext_worlds add column if not exists live_at timestamptz;

create or replace function public.ext_world_live_secs() returns int language sql immutable as $$ select 40 $$;

-- live game of a world row as seen by `me` (null when nobody else is playing it right now)
create or replace function public.ext_world_live_of(r public.ext_worlds, me uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when r.live_code is not null and r.live_by is not null and r.live_by <> me
              and r.live_at > now() - make_interval(secs => public.ext_world_live_secs())
    then jsonb_build_object('code', r.live_code, 'by', public.ext_world_name_of(r.live_by)) else null end
$$;

-- claim / keep / end the live game. p_code null = I stopped playing.
-- If someone ELSE is already playing it (fresh heartbeat), nothing changes and their game is returned:
-- the caller must join that one instead of hosting.
create or replace function public.ext_world_live(p_id uuid, p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds; c text := upper(btrim(coalesce(p_code, '')));
begin
  if me is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  if public.ext_world_live_of(r, me) is not null then
    return jsonb_build_object('ok', false, 'live', public.ext_world_live_of(r, me));
  end if;
  if c = '' then
    if r.live_by = me then update public.ext_worlds set live_code = null, live_by = null, live_at = null where id = p_id; end if;
    return jsonb_build_object('ok', true);
  end if;
  if c !~ '^[A-Z0-9]{5}$' then raise exception 'Bad code'; end if;
  update public.ext_worlds set live_code = c, live_by = me, live_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ext_world_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  perform public.ext_world_clean();
  select * into r from public.ext_worlds where id = p_id;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'mine', r.owner = me, 'data', r.data, 'me', r.data->'ppl'->(me::text),
    'updated_at', r.updated_at, 'members', cardinality(r.members), 'live', public.ext_world_live_of(r, me));
end $$;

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
      'expires_at', w.updated_at + make_interval(days => public.ext_world_days()),
      'live', public.ext_world_live_of(w, me)
    ) order by w.updated_at desc)
    from public.ext_worlds w where me = any(w.members)), '[]'::jsonb));
end $$;

revoke all on function public.ext_world_live_of(public.ext_worlds, uuid) from public, anon, authenticated;
revoke all on function public.ext_world_live(uuid, text) from public, anon;
grant execute on function public.ext_world_live(uuid, text) to authenticated;

-- the host left but friends still play in its game (the game keeps running in the host's tab):
-- save only the built world, never touch anyone's own entry
create or replace function public.ext_world_save_base(p_id uuid, p_wire jsonb, p_meter numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.ext_worlds; d jsonb;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  if jsonb_typeof(p_wire) <> 'array' then raise exception 'Bad world'; end if;
  d := jsonb_set(r.data, '{wire}', p_wire);
  d := jsonb_set(d, '{meter}', to_jsonb(greatest(0, least(99, coalesce(p_meter, 0)))));
  if pg_column_size(d) > 400000 then raise exception 'World too big'; end if;
  update public.ext_worlds set data = d, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ext_world_save_base(uuid, jsonb, numeric) from public, anon;
grant execute on function public.ext_world_save_base(uuid, jsonb, numeric) to authenticated;
