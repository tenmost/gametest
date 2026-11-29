-- WATCH AD → CRYSTALS (v1.29.0, Dainis). Rewarded ads: the player chooses to watch an ad and gets blue crystals.
-- The reward is decided on the SERVER: sd_ad_start() opens a view, sd_ad_claim(id) pays only if
--   • at least sd_ad_min_seconds() passed since the start (the ad really ran), at most 15 min ago,
--   • the view wasn't claimed before, and the player has claimed fewer than sd_ad_daily_limit() today (UTC).
-- SWITCH: sd_ad_enabled() = false until a real ad network is connected. While it is false only ADMINS
-- can use it (for testing) — so nobody can farm crystals from a placeholder "ad".
create table if not exists public.sd_ad_views(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  started_at timestamptz not null default now(),
  claimed_at timestamptz,
  reward int
);
alter table public.sd_ad_views enable row level security;   -- no policies: no direct client access
create index if not exists sd_ad_views_user on public.sd_ad_views(user_id, started_at);

create or replace function public.sd_ad_enabled() returns boolean language sql immutable as $$ select false $$;
create or replace function public.sd_ad_reward() returns int language sql immutable as $$ select 10 $$;
create or replace function public.sd_ad_daily_limit() returns int language sql immutable as $$ select 5 $$;
create or replace function public.sd_ad_min_seconds() returns int language sql immutable as $$ select 15 $$;

create or replace function public.sd_ad_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'UTC')::date; n int:=0; on_ boolean;
begin
  on_ := public.sd_ad_enabled() or (auth.uid() is not null and public.sd_is_admin());
  if auth.uid() is not null then
    select count(*) into n from public.sd_ad_views where user_id=auth.uid() and claimed_at is not null
      and (claimed_at at time zone 'UTC')::date = v_today;
  end if;
  return jsonb_build_object('enabled',on_,'test',not public.sd_ad_enabled(),'reward',public.sd_ad_reward(),
    'limit',public.sd_ad_daily_limit(),'used',n,'left',greatest(public.sd_ad_daily_limit()-n,0),
    'seconds',public.sd_ad_min_seconds(),
    'resets_in',extract(epoch from ((v_today+1)::timestamp - (now() at time zone 'UTC')))::int);
end $$;

create or replace function public.sd_ad_start() returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; st jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.sd_player_profiles where id=auth.uid()) then raise exception 'Profile missing'; end if;
  st:=public.sd_ad_state();
  if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
  if (st->>'left')::int<=0 then raise exception 'No more ad rewards today — come back tomorrow!'; end if;
  -- at most one new view every 20 s (no spamming starts)
  if exists(select 1 from public.sd_ad_views where user_id=auth.uid() and claimed_at is null and started_at>now()-interval '20 seconds') then
    raise exception 'Please wait a moment'; end if;
  insert into public.sd_ad_views(user_id) values(auth.uid()) returning id into v_id;
  delete from public.sd_ad_views where started_at<now()-interval '60 days';
  return v_id;
end $$;

create or replace function public.sd_ad_claim(p_view uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.sd_ad_views%rowtype; st jsonb; p public.sd_player_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v from public.sd_ad_views where id=p_view and user_id=auth.uid() for update;
  if not found then raise exception 'Ad not found'; end if;
  if v.claimed_at is not null then raise exception 'Already collected'; end if;
  perform 1 from public.sd_player_profiles where id=auth.uid() for update;  -- one claim at a time per player (daily limit can't be raced)
  if now()-v.started_at < make_interval(secs=>public.sd_ad_min_seconds()) then raise exception 'Watch the whole ad first'; end if;
  if now()-v.started_at > interval '15 minutes' then raise exception 'Too late — start a new ad'; end if;
  st:=public.sd_ad_state();
  if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
  if (st->>'left')::int<=0 then raise exception 'No more ad rewards today — come back tomorrow!'; end if;
  update public.sd_ad_views set claimed_at=now(), reward=public.sd_ad_reward() where id=v.id;
  update public.sd_player_profiles set crystals=crystals+public.sd_ad_reward() where id=auth.uid() returning * into p;
  return jsonb_build_object('blue',public.sd_ad_reward(),'crystals',p.crystals) || public.sd_ad_state();
end $$;

revoke all on function public.sd_ad_state() from public;
revoke all on function public.sd_ad_start() from public;
revoke all on function public.sd_ad_claim(uuid) from public;
grant execute on function public.sd_ad_state() to anon, authenticated;
grant execute on function public.sd_ad_start() to authenticated;
grant execute on function public.sd_ad_claim(uuid) to authenticated;
