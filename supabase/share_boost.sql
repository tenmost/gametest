-- RPS Rivals v1.35.0 — SHARE BOOST (Dainis, Nov 2026): more rewards for sharing the game, all decided by the server.
-- Only touches sd_* objects. Everything that pays checks the data on the server; the browser never sends an amount.
--
-- 1. INVITES: a new player who joins with a link gets +25 blue at once. The INVITER is paid (+10 blue +1 pink) only when the
--    friend has really played (3 paid matches vs computer OR 1 ranked match) and the friend's network is not one the inviter
--    uses (stops "make a second account yourself"). Max 3 paid invites per inviter per day.
-- 2. INVITE MILESTONES: 3 active friends → Galaxy avatar, 5 → Prism card skin, 10 → Celestial Palace arena (already owned → crystals).
-- 3. CHRISTMAS EVENT: +2 🎁 for every real visit to your link (max 5 a day) and +10 🎁 for every active invited friend.
-- 4. DAILY: new "1 friend opens your invite link" (+10 blue) every day next to the 3-visits task; "Watch 3 ads" only once ads are on.
-- 5. TOP INVITERS of the week (real visits, max 5 a day, + 5 per active friend). Last week's #1 claims +50 blue +5 pink (needs ≥ 3 points).
-- 6. CRYSTAL WHEEL: +1 spin for every real visit to your link in the wheel's 12 h window (max 3 extra).
-- 7. DOUBLE CRYSTALS: watch an ad after a paid match → its crystals again (max 5 a day). Same ad switch as the wheel.

-- ---------- 0. the sharer's own networks: remembered on every visit, so their own visits / second accounts never count ----------
create or replace function public.sd_share_seen()
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null or not exists (select 1 from public.sd_player_profiles where id = auth.uid()) then return; end if;
 if public.sd_request_ip() = md5('unknown') then return; end if;
 insert into public.sd_share_owner_ips(user_id, ip) values (auth.uid(), public.sd_request_ip())
 on conflict (user_id, ip) do update set seen_at = now();
end $$;
revoke all on function public.sd_share_seen() from public, anon;
grant execute on function public.sd_share_seen() to authenticated;

-- ---------- 1. invites ----------
create table if not exists public.sd_referrals (
 invitee uuid primary key references public.sd_player_profiles(id) on delete cascade,
 inviter uuid not null references public.sd_player_profiles(id) on delete cascade,
 ip text not null,                       -- md5 of the new player's network when they joined
 blocked boolean not null default false, -- same network as the inviter → never pays the inviter
 created_at timestamptz not null default now(),
 paid_at timestamptz
);
create index if not exists sd_referrals_inviter on public.sd_referrals(inviter);
alter table public.sd_referrals enable row level security;
revoke all on public.sd_referrals from anon, authenticated;

create or replace function public.sd_claim_referral(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.sd_player_profiles%rowtype; v_ref uuid; v_ip text := public.sd_request_ip(); v_block boolean;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_code is null or p_code !~ '^[0-9a-f]{8}$' then raise exception 'Invalid invite code'; end if;
 select * into me from public.sd_player_profiles where id = auth.uid() for update;
 if not found then raise exception 'Profile missing'; end if;
 if me.referred_by is not null or exists (select 1 from public.sd_referrals where invitee = auth.uid()) then raise exception 'Invite already used'; end if;
 if me.created_at < now() - interval '2 days' then raise exception 'Invites only work for new accounts'; end if;
 select id into v_ref from public.sd_player_profiles where id::text like p_code || '%' and id <> auth.uid() limit 1;
 if v_ref is null then raise exception 'Invite code not found'; end if;
 v_block := v_ip = md5('unknown') or exists (select 1 from public.sd_share_owner_ips where user_id = v_ref and ip = v_ip);
 insert into public.sd_referrals(invitee, inviter, ip, blocked) values (auth.uid(), v_ref, v_ip, v_block);
 update public.sd_player_profiles set referred_by = v_ref, crystals = crystals + 25 where id = auth.uid();
 return jsonb_build_object('ok', true, 'welcome_crystals', 25);
end $$;
revoke all on function public.sd_claim_referral(text) from public, anon;
grant execute on function public.sd_claim_referral(text) to authenticated;

-- has the invited friend really played?
create or replace function public.sd_ref_active(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
 select (select count(*) from public.sd_cpu_matches m where m.user_id = p_user and m.finished_at is not null and coalesce(m.reward, 0) > 0) >= 3
     or exists (select 1 from public.sd_online_reports r where r.user_id = p_user and r.paired and coalesce(r.reward, 0) > 0);
$$;
revoke all on function public.sd_ref_active(uuid) from public, anon, authenticated;

-- pay the inviter once the friend is active (called by triggers and when the inviter looks at their invites)
create or replace function public.sd_ref_settle(p_invitee uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.sd_referrals%rowtype;
begin
 select * into r from public.sd_referrals where invitee = p_invitee and paid_at is null and not blocked for update skip locked;
 if not found or not public.sd_ref_active(p_invitee) then return false; end if;
 -- the friend must not have played from one of the inviter's networks
 if exists (select 1 from public.sd_share_owner_ips o join public.sd_share_owner_ips f on f.ip = o.ip
            where o.user_id = r.inviter and f.user_id = p_invitee) then
   update public.sd_referrals set blocked = true where invitee = p_invitee; return false; end if;
 if (select count(*) from public.sd_referrals where inviter = r.inviter and paid_at >= now() - interval '1 day') >= 3 then return false; end if;
 update public.sd_referrals set paid_at = now() where invitee = p_invitee;
 update public.sd_player_profiles set crystals = crystals + 10, pink_crystals = coalesce(pink_crystals, 0) + 1 where id = r.inviter;
 return true;
end $$;
revoke all on function public.sd_ref_settle(uuid) from public, anon, authenticated;

create or replace function public.sd_ref_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if exists (select 1 from public.sd_referrals where invitee = new.user_id and paid_at is null and not blocked) then
   begin perform public.sd_ref_settle(new.user_id); exception when others then null; end;
 end if;
 return null;
end $$;
revoke all on function public.sd_ref_trigger() from public, anon, authenticated;
drop trigger if exists sd_ref_cpu on public.sd_cpu_matches;
create trigger sd_ref_cpu after update of finished_at on public.sd_cpu_matches
 for each row when (new.finished_at is not null and old.finished_at is null) execute function public.sd_ref_trigger();
drop trigger if exists sd_ref_online on public.sd_online_reports;
create trigger sd_ref_online after insert or update of paired, reward on public.sd_online_reports
 for each row when (new.paired) execute function public.sd_ref_trigger();

-- ---------- 2. invite milestones ----------
create table if not exists public.sd_invite_claims (
 user_id uuid not null references public.sd_player_profiles(id) on delete cascade,
 tier smallint not null,
 claimed_at timestamptz not null default now(),
 primary key (user_id, tier)
);
alter table public.sd_invite_claims enable row level security;
revoke all on public.sd_invite_claims from anon, authenticated;

create or replace function public.sd_invite_tiers()
returns table(tier smallint, need integer, kind text, item text, alt_blue integer, alt_pink integer) language sql immutable set search_path = '' as $$
 values (1::smallint, 3, 'avatar', 'galaxy', 300, 0), (2::smallint, 5, 'skin', 'prism', 0, 15), (3::smallint, 10, 'map', 'celestial', 0, 12);
$$;
revoke all on function public.sd_invite_tiers() from public, anon, authenticated;

drop function if exists public.sd_my_invites();
create function public.sd_my_invites()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r record; v_active int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 perform public.sd_share_seen();
 for r in select invitee from public.sd_referrals where inviter = uid and paid_at is null and not blocked loop
   perform public.sd_ref_settle(r.invitee);
 end loop;
 select count(*) into v_active from public.sd_referrals where inviter = uid and paid_at is not null;
 return jsonb_build_object('code', left(uid::text, 8),
   'joined', (select count(*) from public.sd_player_profiles where referred_by = uid),
   'active', v_active,
   'pending', (select count(*) from public.sd_referrals where inviter = uid and paid_at is null and not blocked),
   'visits_today', coalesce((select shares from public.sd_daily_shares where user_id = uid and day = (now() at time zone 'UTC')::date), 0),
   'tiers', (select jsonb_agg(jsonb_build_object('tier', t.tier, 'need', t.need, 'kind', t.kind, 'item', t.item,
       'claimed', exists (select 1 from public.sd_invite_claims c where c.user_id = uid and c.tier = t.tier)) order by t.tier)
     from public.sd_invite_tiers() t));
end $$;
revoke all on function public.sd_my_invites() from public, anon;
grant execute on function public.sd_my_invites() to authenticated;

create or replace function public.sd_invite_claim(p_tier integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); t record; p public.sd_player_profiles%rowtype; v_active int; v_owned boolean;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 select * into t from public.sd_invite_tiers() x where x.tier = p_tier;
 if not found then raise exception 'Unknown reward'; end if;
 select * into p from public.sd_player_profiles where id = uid for update;
 if not found then raise exception 'Profile missing'; end if;
 select count(*) into v_active from public.sd_referrals where inviter = uid and paid_at is not null;
 if v_active < t.need then raise exception 'You need % friends who play (you have %)', t.need, v_active; end if;
 insert into public.sd_invite_claims(user_id, tier) values (uid, p_tier) on conflict do nothing;
 if not found then raise exception 'Already claimed'; end if;
 v_owned := case t.kind when 'avatar' then t.item = any (coalesce(p.unlocked_avatars, '{}'))
                        when 'skin' then t.item = any (coalesce(p.unlocked_card_skins, '{}'))
                        else t.item = any (coalesce(p.unlocked_maps, '{}')) end;
 if v_owned then
   update public.sd_player_profiles set crystals = crystals + t.alt_blue, pink_crystals = coalesce(pink_crystals, 0) + t.alt_pink where id = uid;
 elsif t.kind = 'avatar' then update public.sd_player_profiles set unlocked_avatars = array_append(coalesce(unlocked_avatars, '{}'), t.item) where id = uid;
 elsif t.kind = 'skin' then update public.sd_player_profiles set unlocked_card_skins = array_append(coalesce(unlocked_card_skins, '{}'), t.item) where id = uid;
 else update public.sd_player_profiles set unlocked_maps = array_append(coalesce(unlocked_maps, '{}'), t.item) where id = uid;
 end if;
 return public.sd_my_invites() || jsonb_build_object('got', t.kind, 'item', t.item, 'owned', v_owned, 'blue', case when v_owned then t.alt_blue else 0 end, 'pink', case when v_owned then t.alt_pink else 0 end);
end $$;
revoke all on function public.sd_invite_claim(integer) from public, anon;
grant execute on function public.sd_invite_claim(integer) to authenticated;

-- ---------- 3. Christmas event: presents for sharing ----------
create or replace function public.sd_event_points(p_event text, p_user uuid)
returns integer language sql stable security definer set search_path = '' as $$
 select case when p_event <> 'xmas2026' then 0 else
   (select count(*)::int from public.sd_cpu_matches m where m.user_id = p_user and m.status = 'won' and coalesce(m.reward,0) > 0
      and m.finished_at >= '2026-11-20 00:00+00' and m.finished_at < '2027-01-07 00:00+00')
 + 3 * (select count(*)::int from public.sd_online_reports r where r.user_id = p_user and r.won and r.paired and coalesce(r.reward, 0) > 0
      and r.created_at >= '2026-11-20 00:00+00' and r.created_at < '2027-01-07 00:00+00')
 + 2 * coalesce((select sum(least(5, n))::int from (select count(*) n from public.sd_share_visits v where v.sharer = p_user
      and v.day >= date '2026-11-20' and v.day < date '2027-01-07' group by v.day) d), 0)
 + 10 * (select count(*)::int from public.sd_referrals f where f.inviter = p_user and f.paid_at >= '2026-11-20 00:00+00' and f.paid_at < '2027-01-07 00:00+00')
 end
$$;

-- ---------- 4. daily tasks ----------
create or replace function public.sd_daily_pool()
returns table(id text, title text, goal integer, reward integer, pink integer) language sql immutable set search_path = '' as $$
 values ('play3',   'Play 3 matches vs computer',            3, 3, 0),
        ('win2',    'Win 2 matches',                         2, 5, 0),
        ('perfect1','Win a match without losing any health', 1, 8, 0),
        ('rounds20','Play 20 rounds',                       20, 4, 0),
        ('win4',    'Win 4 matches',                         4, 10, 0),
        ('play5',   'Play 5 matches vs computer',            5, 5, 0),
        ('share1',  '1 friend opens your invite link',       1, 10, 0),
        ('share3',  '3 friends open your invite link',       3, 5, 1),
        ('online3', 'Play 3 ranked online matches',          3, 8, 1),
        ('ads3',    'Watch 3 ads',                           3, 15, 0);
$$;
revoke all on function public.sd_daily_pool() from public, anon, authenticated;

create or replace function public.sd_daily_set(p_day date)
returns text[] language sql immutable set search_path = '' as $$
 select array(select (array['play3','win2','perfect1','rounds20','win4','play5'])[1 + ((i + (p_day - date '2026-01-01') * 2) % 6)]
               from generate_series(0, 2) i order by i) || array['share1','share3','online3']
        || case when public.sd_ad_enabled() then array['ads3'] else '{}'::text[] end;
$$;

create or replace function public.sd_daily_progress(p_user uuid, p_day date)
returns table(id text, title text, goal integer, reward integer, pink integer, progress integer, claimed boolean)
language sql stable security definer set search_path = '' as $$
 with m as (
  select status, perfect, rounds from public.sd_cpu_matches
   where user_id = p_user and finished_at >= p_day::timestamp at time zone 'UTC'
     and finished_at < (p_day + 1)::timestamp at time zone 'UTC'
     and (status = 'won' or (status = 'lost' and reward > 0))),
 s as (
  select count(*)::int as played, count(*) filter (where status = 'won')::int as won,
         count(*) filter (where status = 'won' and perfect)::int as perfect, coalesce(sum(rounds),0)::int as rounds from m),
 x as (
  select coalesce((select shares from public.sd_daily_shares where user_id = p_user and day = p_day), 0) as shares,
         (select count(*)::int from public.sd_online_reports where user_id = p_user and paired
            and created_at >= p_day::timestamp at time zone 'UTC' and created_at < (p_day + 1)::timestamp at time zone 'UTC') as online,
         (select count(*)::int from public.sd_ad_views where user_id = p_user and claimed_at is not null
            and claimed_at >= p_day::timestamp at time zone 'UTC' and claimed_at < (p_day + 1)::timestamp at time zone 'UTC') as ads)
 select p.id, p.title, p.goal, p.reward, p.pink,
        least(p.goal, case p.id when 'play3' then s.played when 'play5' then s.played when 'win2' then s.won
                               when 'win4' then s.won when 'perfect1' then s.perfect when 'rounds20' then s.rounds
                               when 'share1' then x.shares when 'share3' then x.shares when 'online3' then x.online
                               when 'ads3' then x.ads else 0 end),
        exists (select 1 from public.sd_daily_claims c where c.user_id = p_user and c.day = p_day and c.mission = p.id)
  from public.sd_daily_pool() p, s, x
 where p.id = any (public.sd_daily_set(p_day))
 order by array_position(public.sd_daily_set(p_day), p.id);
$$;

-- ---------- 5. top inviters of the week ----------
create table if not exists public.sd_inviter_prizes (
 user_id uuid not null references public.sd_player_profiles(id) on delete cascade,
 week_start date primary key,           -- only one winner per week
 blue int not null, pink int not null,
 claimed_at timestamptz not null default now()
);
alter table public.sd_inviter_prizes enable row level security;
revoke all on public.sd_inviter_prizes from anon, authenticated;

create or replace function public.sd_inviter_ranking(p_week date)
returns table(user_id uuid, score integer, reached timestamptz) language sql stable security definer set search_path = '' as $$
 with v as (select sharer u, least(5, count(*))::int n, max(created_at) t from public.sd_share_visits
             where day >= p_week and day < p_week + 7 group by sharer, day),
      f as (select inviter u, 5 * count(*)::int n, max(paid_at) t from public.sd_referrals
             where paid_at >= p_week::timestamp at time zone 'UTC' and paid_at < (p_week + 7)::timestamp at time zone 'UTC' group by inviter),
      a as (select u, n, t from v union all select u, n, t from f)
 select u, sum(n)::int, max(t) from a group by u having sum(n) > 0 order by sum(n) desc, max(t) asc;
$$;
revoke all on function public.sd_inviter_ranking(date) from public, anon, authenticated;

-- uses the existing public.sd_week_start(p_ts default now()) from leaderboard_weekly.sql (Monday 00:00 UTC).
-- (A zero-argument sd_week_start() was created by mistake on the live DB and renamed to sd_week_start_unused.)

create or replace function public.sd_top_inviters()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); wk date := public.sd_week_start(); lw date := public.sd_week_start() - 7; w_user uuid; w_score int; v_me int; v_rank int;
begin
 select r.user_id, r.score into w_user, w_score from public.sd_inviter_ranking(lw) r limit 1;
 if uid is not null then
   select x.score, x.rn into v_me, v_rank from (select r.user_id, r.score, row_number() over (order by r.score desc, r.reached asc) rn from public.sd_inviter_ranking(wk) r) x where x.user_id = uid;
 end if;
 return jsonb_build_object('week', wk,
   'top', coalesce((select jsonb_agg(jsonb_build_object('name', p.username, 'avatar', p.avatar, 'score', r.score) order by r.score desc, r.reached asc)
      from (select * from public.sd_inviter_ranking(wk) limit 5) r join public.sd_player_profiles p on p.id = r.user_id), '[]'::jsonb),
   'me', coalesce(v_me, 0), 'my_rank', v_rank,
   'prize', jsonb_build_object('blue', 50, 'pink', 5, 'min', 3,
      'mine', uid is not null and w_user = uid and coalesce(w_score, 0) >= 3,
      'claimed', exists (select 1 from public.sd_inviter_prizes where week_start = lw)));
end $$;
revoke all on function public.sd_top_inviters() from public;
grant execute on function public.sd_top_inviters() to anon, authenticated;

create or replace function public.sd_inviter_prize_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); lw date := public.sd_week_start() - 7; w_user uuid; w_score int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 select r.user_id, r.score into w_user, w_score from public.sd_inviter_ranking(lw) r limit 1;
 if w_user is distinct from uid or coalesce(w_score, 0) < 3 then raise exception 'Only last week''s top inviter can collect this'; end if;
 insert into public.sd_inviter_prizes(user_id, week_start, blue, pink) values (uid, lw, 50, 5) on conflict do nothing;
 if not found then raise exception 'Already collected'; end if;
 update public.sd_player_profiles set crystals = crystals + 50, pink_crystals = coalesce(pink_crystals, 0) + 5 where id = uid;
 return public.sd_top_inviters() || jsonb_build_object('blue', 50, 'pink', 5);
end $$;
revoke all on function public.sd_inviter_prize_claim() from public, anon;
grant execute on function public.sd_inviter_prize_claim() to authenticated;

-- ---------- 6. wheel: +1 spin per real link visit in the window (max 3) ----------
create or replace function public.sd_wheel_state()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n int:=0; oldest timestamptz; on_ boolean; b timestamptz; w interval:=make_interval(hours=>public.sd_wheel_hours()); bonus int:=0; lim int;
begin
  on_ := public.sd_ad_enabled() or (auth.uid() is not null and public.sd_is_admin());
  if auth.uid() is not null then
    select count(*), min(claimed_at) into n, oldest from public.sd_ad_views
      where user_id=auth.uid() and kind='wheel' and claimed_at is not null and claimed_at>now()-w;
    select rank_boost_until into b from public.sd_player_profiles where id=auth.uid();
    select least(3, count(*))::int into bonus from public.sd_share_visits where sharer=auth.uid() and created_at>now()-w;
  end if;
  lim := public.sd_wheel_limit() + bonus;
  return jsonb_build_object('enabled',on_,'test',not public.sd_ad_enabled(),'signed',auth.uid() is not null,
    'limit',lim,'share_bonus',bonus,'hours',public.sd_wheel_hours(),'used',n,'left',greatest(lim-n,0),
    'seconds',public.sd_ad_min_seconds(),
    'next_in',case when oldest is null then 0 else greatest(0,extract(epoch from (oldest+w-now()))::int) end,
    'boost_pct',public.sd_wheel_boost_pct(),'boost_min',public.sd_wheel_boost_minutes(),
    'boost_left',case when b is null or b<=now() then 0 else extract(epoch from (b-now()))::int end);
end $$;

-- ---------- 7. double crystals after a match (ad) ----------
alter table public.sd_ad_views add column if not exists ref text;
create unique index if not exists sd_ad_views_double_once on public.sd_ad_views(user_id, ref) where kind = 'double' and claimed_at is not null;

create or replace function public.sd_double_reward(p_ref text)
returns integer language sql stable security definer set search_path = '' as $$
 select coalesce(
   case when p_ref ~ '^cpu:[0-9a-f-]{36}$' then
     (select m.reward from public.sd_cpu_matches m where m.id = substr(p_ref, 5)::uuid and m.user_id = auth.uid()
        and m.finished_at > now() - interval '10 minutes' and coalesce(m.reward, 0) > 0)
   when p_ref ~ '^pvp:[A-Za-z0-9_-]{1,40}$' then
     (select r.reward from public.sd_online_reports r where r.room = substr(p_ref, 5) and r.user_id = auth.uid() and r.paired
        and r.created_at > now() - interval '10 minutes' and coalesce(r.reward, 0) > 0 order by r.created_at desc limit 1)
   end, 0);
$$;
revoke all on function public.sd_double_reward(text) from public, anon, authenticated;

create or replace function public.sd_double_state(p_ref text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare used int := 0;
begin
 if auth.uid() is null then return jsonb_build_object('enabled', false); end if;
 select count(*) into used from public.sd_ad_views where user_id = auth.uid() and kind = 'double' and claimed_at > now() - interval '1 day';
 return jsonb_build_object('enabled', public.sd_ad_enabled() or public.sd_is_admin(), 'test', not public.sd_ad_enabled(),
   'reward', public.sd_double_reward(p_ref), 'left', greatest(0, 5 - used), 'seconds', public.sd_ad_min_seconds(),
   'done', exists (select 1 from public.sd_ad_views where user_id = auth.uid() and kind = 'double' and ref = p_ref and claimed_at is not null));
end $$;
revoke all on function public.sd_double_state(text) from public, anon;
grant execute on function public.sd_double_state(text) to authenticated;

create or replace function public.sd_double_start(p_ref text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare st jsonb := public.sd_double_state(p_ref); v_id uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
 if (st->>'done')::boolean then raise exception 'Already doubled'; end if;
 if (st->>'reward')::int <= 0 then raise exception 'Nothing to double for this match'; end if;
 if (st->>'left')::int <= 0 then raise exception 'No more doubles today — come back tomorrow!'; end if;
 if exists (select 1 from public.sd_ad_views where user_id = auth.uid() and kind = 'double' and claimed_at is null and started_at > now() - interval '20 seconds') then
   raise exception 'Please wait a moment'; end if;
 insert into public.sd_ad_views(user_id, kind, ref) values (auth.uid(), 'double', p_ref) returning id into v_id;
 return v_id;
end $$;
revoke all on function public.sd_double_start(text) from public, anon;
grant execute on function public.sd_double_start(text) to authenticated;

create or replace function public.sd_double_claim(p_view uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.sd_ad_views%rowtype; st jsonb; amt int; p public.sd_player_profiles%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v from public.sd_ad_views where id = p_view and user_id = auth.uid() and kind = 'double' for update;
 if not found then raise exception 'Ad not found'; end if;
 if v.claimed_at is not null then raise exception 'Already collected'; end if;
 perform 1 from public.sd_player_profiles where id = auth.uid() for update;
 if now() - v.started_at < make_interval(secs => public.sd_ad_min_seconds()) then raise exception 'Watch the whole ad first'; end if;
 if now() - v.started_at > interval '15 minutes' then raise exception 'Too late — start a new ad'; end if;
 st := public.sd_double_state(v.ref);
 if not (st->>'enabled')::boolean then raise exception 'Not available yet'; end if;
 if (st->>'done')::boolean then raise exception 'Already doubled'; end if;
 amt := least(50, public.sd_double_reward(v.ref));
 if amt <= 0 then raise exception 'Nothing to double for this match'; end if;
 update public.sd_ad_views set claimed_at = now(), reward = amt where id = v.id;
 update public.sd_player_profiles set crystals = crystals + amt where id = auth.uid() returning * into p;
 return jsonb_build_object('blue', amt, 'crystals', p.crystals);
end $$;
revoke all on function public.sd_double_claim(uuid) from public, anon;
grant execute on function public.sd_double_claim(uuid) to authenticated;

-- ---------- 8. how many OTHER players are searching for a ranked match right now (only a number — no names, no ids) ----------
create or replace function public.sd_ranked_searching()
returns integer language sql stable security definer set search_path = '' as $$
 select count(*)::int from public.sd_ranked_queue
  where matched_at is null and seen_at > now() - interval '12 seconds'
    and user_id is distinct from auth.uid();
$$;
revoke all on function public.sd_ranked_searching() from public;
grant execute on function public.sd_ranked_searching() to anon, authenticated;
