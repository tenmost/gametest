-- CRYSTAL WHEEL (v1.30.0, Dainis). Watch an ad → one spin → a prize. Replaces the plain "watch ad → 10 blue" box.
-- Everything on the SERVER: spins left (sd_wheel_limit() per sd_wheel_hours() rolling window), the ad really ran
-- (≥ sd_ad_min_seconds()), the prize (weighted random here, the client only animates to the slot it gets), payment.
-- Same switch as ad_rewards.sql: until sd_ad_enabled() is true only ADMINS can spin (placeholder ad).
-- Slots in wheel order (keep in sync with WHEEL in index.html):
--   0 = 5 blue (30) · 1 = 10 blue (14) · 2 = 15 blue (18) · 3 = 1 pink (3) · 4 = 25 blue (10) · 5 = 50 blue JACKPOT (3)
--   6 = RANKED BOOST +50 % for 60 min (8) · 7 = 10 blue (14)        (weights in brackets, total 100)
alter table public.sd_ad_views add column if not exists kind text not null default 'ad';
alter table public.sd_ad_views add column if not exists slot int;
alter table public.sd_player_profiles add column if not exists rank_boost_until timestamptz;

create or replace function public.sd_wheel_limit() returns int language sql immutable as $$ select 10 $$;
create or replace function public.sd_wheel_hours() returns int language sql immutable as $$ select 12 $$;
create or replace function public.sd_wheel_boost_minutes() returns int language sql immutable as $$ select 60 $$;
create or replace function public.sd_wheel_boost_pct() returns int language sql immutable as $$ select 50 $$;

create or replace function public.sd_wheel_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int:=0; oldest timestamptz; on_ boolean; b timestamptz; w interval:=make_interval(hours=>public.sd_wheel_hours());
begin
  on_ := public.sd_ad_enabled() or (auth.uid() is not null and public.sd_is_admin());
  if auth.uid() is not null then
    select count(*), min(claimed_at) into n, oldest from public.sd_ad_views
      where user_id=auth.uid() and kind='wheel' and claimed_at is not null and claimed_at>now()-w;
    select rank_boost_until into b from public.sd_player_profiles where id=auth.uid();
  end if;
  return jsonb_build_object('enabled',on_,'test',not public.sd_ad_enabled(),'signed',auth.uid() is not null,
    'limit',public.sd_wheel_limit(),'hours',public.sd_wheel_hours(),'used',n,'left',greatest(public.sd_wheel_limit()-n,0),
    'seconds',public.sd_ad_min_seconds(),
    'next_in',case when oldest is null then 0 else greatest(0,extract(epoch from (oldest+w-now()))::int) end,
    'boost_pct',public.sd_wheel_boost_pct(),'boost_min',public.sd_wheel_boost_minutes(),
    'boost_left',case when b is null or b<=now() then 0 else extract(epoch from (b-now()))::int end);
end $$;

create or replace function public.sd_wheel_start() returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid; st jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.sd_player_profiles where id=auth.uid()) then raise exception 'Profile missing'; end if;
  st:=public.sd_wheel_state();
  if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
  if (st->>'left')::int<=0 then raise exception 'No spins left — they come back soon!'; end if;
  if exists(select 1 from public.sd_ad_views where user_id=auth.uid() and kind='wheel' and claimed_at is null and started_at>now()-interval '20 seconds') then
    raise exception 'Please wait a moment'; end if;
  insert into public.sd_ad_views(user_id,kind) values(auth.uid(),'wheel') returning id into v_id;
  delete from public.sd_ad_views where started_at<now()-interval '60 days';
  return v_id;
end $$;

create or replace function public.sd_wheel_spin(p_view uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.sd_ad_views%rowtype; st jsonb; p public.sd_player_profiles%rowtype; r int; s int; blue int:=0; pink int:=0; boost boolean:=false;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v from public.sd_ad_views where id=p_view and user_id=auth.uid() and kind='wheel' for update;
  if not found then raise exception 'Spin not found'; end if;
  if v.claimed_at is not null then raise exception 'Already spun'; end if;
  perform 1 from public.sd_player_profiles where id=auth.uid() for update;   -- one spin at a time per player
  if now()-v.started_at < make_interval(secs=>public.sd_ad_min_seconds()) then raise exception 'Watch the whole ad first'; end if;
  if now()-v.started_at > interval '15 minutes' then raise exception 'Too late — watch a new ad'; end if;
  st:=public.sd_wheel_state();
  if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
  if (st->>'left')::int<=0 then raise exception 'No spins left — they come back soon!'; end if;
  r:=floor(random()*100)::int;
  s:=case when r<30 then 0 when r<44 then 1 when r<62 then 2 when r<65 then 3 when r<75 then 4 when r<78 then 5 when r<86 then 6 else 7 end;
  case s when 0 then blue:=5; when 1 then blue:=10; when 2 then blue:=15; when 3 then pink:=1; when 4 then blue:=25;
         when 5 then blue:=50; when 6 then boost:=true; else blue:=10; end case;
  update public.sd_ad_views set claimed_at=now(), slot=s, reward=blue where id=v.id;
  update public.sd_player_profiles set crystals=crystals+blue, pink_crystals=coalesce(pink_crystals,0)+pink,
    rank_boost_until=case when boost then greatest(now(),coalesce(rank_boost_until,now()))+make_interval(mins=>public.sd_wheel_boost_minutes()) else rank_boost_until end
    where id=auth.uid() returning * into p;
  return jsonb_build_object('slot',s,'blue',blue,'pink',pink,'boost',boost,'crystals',p.crystals,'pink_crystals',p.pink_crystals) || public.sd_wheel_state();
end $$;

-- the old ad box must not be able to cash a wheel view (and wheel spins don't use its daily quota)
create or replace function public.sd_ad_state() returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'UTC')::date; n int:=0; on_ boolean;
begin
  on_ := public.sd_ad_enabled() or (auth.uid() is not null and public.sd_is_admin());
  if auth.uid() is not null then
    select count(*) into n from public.sd_ad_views where user_id=auth.uid() and kind='ad' and claimed_at is not null
      and (claimed_at at time zone 'UTC')::date = v_today;
  end if;
  return jsonb_build_object('enabled',on_,'test',not public.sd_ad_enabled(),'reward',public.sd_ad_reward(),
    'limit',public.sd_ad_daily_limit(),'used',n,'left',greatest(public.sd_ad_daily_limit()-n,0),
    'seconds',public.sd_ad_min_seconds(),
    'resets_in',extract(epoch from ((v_today+1)::timestamp - (now() at time zone 'UTC')))::int);
end $$;
create or replace function public.sd_ad_claim(p_view uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.sd_ad_views%rowtype; st jsonb; p public.sd_player_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into v from public.sd_ad_views where id=p_view and user_id=auth.uid() and kind='ad' for update;
  if not found then raise exception 'Ad not found'; end if;
  if v.claimed_at is not null then raise exception 'Already collected'; end if;
  perform 1 from public.sd_player_profiles where id=auth.uid() for update;
  if now()-v.started_at < make_interval(secs=>public.sd_ad_min_seconds()) then raise exception 'Watch the whole ad first'; end if;
  if now()-v.started_at > interval '15 minutes' then raise exception 'Too late — start a new ad'; end if;
  st:=public.sd_ad_state();
  if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
  if (st->>'left')::int<=0 then raise exception 'No more ad rewards today — come back tomorrow!'; end if;
  update public.sd_ad_views set claimed_at=now(), reward=public.sd_ad_reward() where id=v.id;
  update public.sd_player_profiles set crystals=crystals+public.sd_ad_reward() where id=auth.uid() returning * into p;
  return jsonb_build_object('blue',public.sd_ad_reward(),'crystals',p.crystals) || public.sd_ad_state();
end $$;

-- RANKED BOOST: ranked crystal pay × (1 + boost_pct/100) while the player's rank_boost_until is in the future
create or replace function public.sd_online_pay(p_report bigint) returns integer
language plpgsql security definer set search_path='' as $$
declare r public.sd_online_reports%rowtype; v_day date; v_amt int; b timestamptz;
begin
 select * into r from public.sd_online_reports where id = p_report for update;
 if not found or not r.paired or r.reward > 0 then return 0; end if;
 v_day := (r.created_at at time zone 'UTC')::date;
 if (select count(*) from public.sd_online_reports where user_id = r.user_id and opp_id = r.opp_id and reward > 0
       and created_at >= v_day::timestamp at time zone 'UTC' and created_at < (v_day + 1)::timestamp at time zone 'UTC') >= 3 then return 0; end if;
 if (select count(*) from public.sd_online_reports where user_id = r.user_id and reward > 0
       and created_at >= v_day::timestamp at time zone 'UTC' and created_at < (v_day + 1)::timestamp at time zone 'UTC') >= 20 then return 0; end if;
 v_amt := public.sd_online_reward_amount(r.won);
 select rank_boost_until into b from public.sd_player_profiles where id = r.user_id;
 if b is not null and b > now() then v_amt := ceil(v_amt * (100 + public.sd_wheel_boost_pct()) / 100.0)::int; end if;
 update public.sd_online_reports set reward = v_amt where id = r.id;
 update public.sd_player_profiles set crystals = crystals + v_amt where id = r.user_id;
 return v_amt;
end $$;

revoke all on function public.sd_wheel_state() from public;
revoke all on function public.sd_wheel_start() from public;
revoke all on function public.sd_wheel_spin(uuid) from public;
grant execute on function public.sd_wheel_state() to anon, authenticated;
grant execute on function public.sd_wheel_start() to authenticated;
grant execute on function public.sd_wheel_spin(uuid) to authenticated;
