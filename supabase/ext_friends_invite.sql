-- v1.226.0 Fallscar: invite friends without codes (Dainis: "share the game, the friend who comes is your friend
-- automatically; invite a friend into a world from the world's window; 5 worlds").
-- Friend list = the joyjoy.gg one (sd_friends, the same as RPS Rivals).

create table if not exists public.ext_invite_codes (
  code text primary key,
  owner uuid not null unique,
  created_at timestamptz not null default now()
);
alter table public.ext_invite_codes enable row level security;
revoke all on public.ext_invite_codes from public, anon, authenticated;

-- my personal share code (made once, the same forever)
create or replace function public.ext_invite_code()
returns text language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); c text; abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'Not logged in'; end if;
  select code into c from public.ext_invite_codes where owner = me;
  if c is not null then return c; end if;
  loop
    c := '';
    for i in 1..7 loop c := c || substr(abc, 1 + floor(random() * length(abc))::int, 1); end loop;
    begin
      insert into public.ext_invite_codes(code, owner) values (c, me);
      return c;
    exception when unique_violation then
      select code into c from public.ext_invite_codes where owner = me;
      if c is not null then return c; end if;
    end;
  end loop;
end $$;

-- who shared this code (anyone may ask: shown as "X invited you")
create or replace function public.ext_invite_owner(p_code text)
returns text language sql stable security definer set search_path = public as $$
  select public.ext_world_name_of(owner) from public.ext_invite_codes where code = upper(btrim(coalesce(p_code, '')))
$$;

-- I came through a friend's link: we are friends now (accepted at once); a link for one of their worlds also puts
-- me into that world (v1.226.0: "come play in my world")
drop function if exists public.ext_invite_use(text);
create or replace function public.ext_invite_use(p_code text, p_world uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid; r public.sd_friends; w public.ext_worlds; wj jsonb := null;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select owner into them from public.ext_invite_codes where code = upper(btrim(coalesce(p_code, '')));
  if them is null then raise exception 'Invite not found'; end if;
  if them = me then return jsonb_build_object('ok', false, 'self', true); end if;
  if not exists (select 1 from public.sd_player_profiles where id = me) then raise exception 'Profile missing'; end if;
  if not exists (select 1 from public.sd_player_profiles where id = them) then raise exception 'Invite not found'; end if;
  select * into r from public.sd_friends
   where least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them) for update;
  if found then
    if r.status <> 'accepted' then update public.sd_friends set status = 'accepted', accepted_at = now() where id = r.id; end if;
  else
    if (select count(*) from public.sd_friends where (requester = me or addressee = me) and status = 'accepted') >= 200 then raise exception 'Friend list full'; end if;
    insert into public.sd_friends(requester, addressee, status, accepted_at) values (them, me, 'accepted', now());
  end if;
  if p_world is not null then
    select * into w from public.ext_worlds where id = p_world for update;
    if found and them = any(w.members) then
      if not (me = any(w.members)) and cardinality(w.members) < 4 then
        update public.ext_worlds set members = members || me,
          data = jsonb_set(data, '{coop}', 'true'::jsonb) || jsonb_build_object('inv', coalesce(data->'inv', '{}'::jsonb) || jsonb_build_object(me::text, them::text))
         where id = p_world;
      end if;
      if me = any(w.members) or cardinality(w.members) < 4 then wj := jsonb_build_object('id', w.id, 'name', w.name); end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'name', public.ext_world_name_of(them), 'world', wj);
end $$;

-- 5 worlds each now, and a world can be made as co-op from the start
create or replace function public.ext_world_slots() returns int language sql immutable as $$ select 5 $$;
drop function if exists public.ext_world_create(text);
create or replace function public.ext_world_create(p_name text, p_coop boolean default false)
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
  insert into public.ext_worlds(owner, name, members, data)
    values (me, n, array[me], case when p_coop then '{"coop":true}'::jsonb else '{}'::jsonb end) returning * into r;
  return jsonb_build_object('id', r.id, 'name', r.name);
end $$;

-- invite one of my joyjoy.gg friends into a world: they become a member (it shows in their world list)
create or replace function public.ext_world_invite(p_id uuid, p_friend text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); them uuid; r public.ext_worlds;
begin
  if me is null then raise exception 'Not logged in'; end if;
  select id into them from public.sd_player_profiles where lower(username) = lower(btrim(coalesce(p_friend, '')));
  if them is null then raise exception 'Player not found'; end if;
  if not exists (select 1 from public.sd_friends where status = 'accepted'
     and least(requester, addressee) = least(me, them) and greatest(requester, addressee) = greatest(me, them)) then
    raise exception 'Only friends can be invited';
  end if;
  select * into r from public.ext_worlds where id = p_id for update;
  if not found or not (me = any(r.members)) then raise exception 'World not found'; end if;
  if them = any(r.members) then return jsonb_build_object('ok', true, 'already', true); end if;
  if cardinality(r.members) >= 4 then raise exception 'This world is full (4 players)'; end if;
  update public.ext_worlds set members = members || them,
    data = jsonb_set(data, '{coop}', 'true'::jsonb) || jsonb_build_object('inv', coalesce(data->'inv', '{}'::jsonb) || jsonb_build_object(them::text, me::text))
   where id = p_id;
  return jsonb_build_object('ok', true);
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
      'live', public.ext_world_live_of(w, me),
      'coop', coalesce((w.data->>'coop')::boolean, false) or cardinality(w.members) > 1,
      'invited_by', case when w.data->'inv' ? me::text then public.ext_world_name_of((w.data->'inv'->>me::text)::uuid) else null end
    ) order by w.updated_at desc)
    from public.ext_worlds w where me = any(w.members)), '[]'::jsonb));
end $$;

revoke all on function public.ext_invite_code() from public, anon;
grant execute on function public.ext_invite_code() to authenticated;
revoke all on function public.ext_invite_owner(text) from public;
grant execute on function public.ext_invite_owner(text) to anon, authenticated;
revoke all on function public.ext_invite_use(text, uuid) from public, anon;
grant execute on function public.ext_invite_use(text, uuid) to authenticated;
revoke all on function public.ext_world_create(text, boolean) from public, anon;
grant execute on function public.ext_world_create(text, boolean) to authenticated;
revoke all on function public.ext_world_invite(uuid, text) from public, anon;
grant execute on function public.ext_world_invite(uuid, text) to authenticated;
