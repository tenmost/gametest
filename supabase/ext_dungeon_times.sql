-- FALLSCAR (Extraction Raid test game) — dungeon speed records (v1.179.0).
-- The SERVER measures the time: ext_dg_start() is called when the player arrives in a dungeon, ext_dg_finish()
-- when they extract after clearing it; the time is now() - started_at, the browser never sends a number.
-- Own prefix ext_* (never sd_*). No direct client access to the table.
-- Board = per dungeon: this week's top 3 (best run per player, week starts Monday 00:00 UTC) + all-time #1.

create table if not exists public.ext_dungeon_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  dungeon text not null check (dungeon in ('factory', 'sewers', 'freezer')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ms integer,
  name text
);
create index if not exists ext_dungeon_runs_best on public.ext_dungeon_runs (dungeon, ms) where ms is not null;
create index if not exists ext_dungeon_runs_user on public.ext_dungeon_runs (user_id, started_at desc);
alter table public.ext_dungeon_runs enable row level security;
revoke all on public.ext_dungeon_runs from anon, authenticated;

-- Shortest believable clear per dungeon (seconds) and the longest run that still counts (dungeon timer 10 min + slack).
create or replace function public.ext_dg_min_seconds(p_dungeon text)
returns integer language sql immutable as $$
  select case p_dungeon when 'factory' then 25 when 'sewers' then 30 when 'freezer' then 25 else 30 end
$$;

create or replace function public.ext_dg_name(p_uid uuid)
returns text language sql stable security definer set search_path = public as $$
  select left(coalesce(
    (select username from public.sd_player_profiles where id = p_uid),
    (select nullif(raw_user_meta_data->>'username', '') from auth.users where id = p_uid),
    'Player'), 24)
$$;

create or replace function public.ext_dg_start(p_dungeon text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  if p_dungeon not in ('factory', 'sewers', 'freezer') then raise exception 'Unknown dungeon'; end if;
  if (select count(*) from public.ext_dungeon_runs where user_id = auth.uid() and started_at > now() - interval '1 day') >= 60 then
    raise exception 'Too many runs today';
  end if;
  insert into public.ext_dungeon_runs(user_id, dungeon) values (auth.uid(), p_dungeon) returning id into v;
  return v;
end $$;

create or replace function public.ext_dg_finish(p_run uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ext_dungeon_runs; v_ms integer; v_best integer; v_rank integer; v_ws timestamptz := public.sd_week_start(now());
begin
  if auth.uid() is null then raise exception 'Not logged in'; end if;
  select * into r from public.ext_dungeon_runs where id = p_run and user_id = auth.uid() for update;
  if not found then raise exception 'Unknown run'; end if;
  if r.finished_at is not null then raise exception 'Already finished'; end if;
  v_ms := (extract(epoch from (now() - r.started_at)) * 1000)::integer;
  update public.ext_dungeon_runs set finished_at = now() where id = p_run;
  if v_ms < public.ext_dg_min_seconds(r.dungeon) * 1000 or v_ms > 660000 then
    return jsonb_build_object('ok', false, 'ms', v_ms);
  end if;
  update public.ext_dungeon_runs set ms = v_ms, name = public.ext_dg_name(auth.uid()) where id = p_run;
  select min(ms) into v_best from public.ext_dungeon_runs where user_id = auth.uid() and dungeon = r.dungeon and ms is not null and id <> p_run;
  -- this week's place of this player's best run
  select 1 + count(*) into v_rank from (
    select user_id, min(ms) m from public.ext_dungeon_runs
    where dungeon = r.dungeon and ms is not null and started_at >= v_ws group by user_id
  ) b where b.user_id <> auth.uid() and b.m < (select min(ms) from public.ext_dungeon_runs where user_id = auth.uid() and dungeon = r.dungeon and ms is not null and started_at >= v_ws);
  return jsonb_build_object('ok', true, 'ms', v_ms, 'prev_best', v_best, 'week_rank', v_rank);
end $$;

-- Public board (guests can read it too): names + times only.
create or replace function public.ext_dg_board()
returns jsonb language sql stable security definer set search_path = public as $$
  with ws as (select public.sd_week_start(now()) t),
  week as (
    select dungeon, user_id, min(ms) m from public.ext_dungeon_runs, ws
    where ms is not null and started_at >= ws.t group by dungeon, user_id
  ),
  wk as (
    select dungeon, jsonb_agg(jsonb_build_object('n', public.ext_dg_name(user_id), 'ms', m) order by m) l
    from (select *, row_number() over (partition by dungeon order by m) rn from week) x where rn <= 3 group by dungeon
  ),
  rec as (
    select distinct on (dungeon) dungeon, jsonb_build_object('n', coalesce(name, 'Player'), 'ms', ms) r
    from public.ext_dungeon_runs where ms is not null order by dungeon, ms
  )
  select jsonb_build_object('week_start', (select t from ws), 'dungeons', coalesce((
    select jsonb_object_agg(d, jsonb_build_object('week', coalesce(wk.l, '[]'::jsonb), 'record', rec.r))
    from unnest(array['factory', 'sewers', 'freezer']) d
    left join wk on wk.dungeon = d left join rec on rec.dungeon = d), '{}'::jsonb))
$$;

revoke all on function public.ext_dg_start(text) from public, anon;
revoke all on function public.ext_dg_finish(uuid) from public, anon;
revoke all on function public.ext_dg_name(uuid) from public, anon, authenticated;
grant execute on function public.ext_dg_start(text) to authenticated;
grant execute on function public.ext_dg_finish(uuid) to authenticated;
grant execute on function public.ext_dg_board() to anon, authenticated;
