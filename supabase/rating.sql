-- RPS Rivals v1.36.0 — RANK RATING (Dainis, Nov 2026, Dota-style MMR). Only touches sd_* objects.
-- Every player has a rating (mmr, starts at 1000). A RANKED match changes both ratings (Elo, K = 50):
-- equal players ±25, beating a stronger player gives more, losing to a weaker one costs more (each change 5–45).
-- The rank NAME comes straight from the number and can go down again (Dainis: "can drop freely", like Dota):
--   BRONZE < 1000 (★1 <800, ★2 800, ★3 850, ★4 900, ★5 950) · SILVER 1000 · GOLD 1250 · PLATINUM 1500 · DIAMOND 1750
--   · MASTER 2000 · GRANDMASTER 2250 (each 5 stars, 50 points per star) · LEGEND 2500+ (no stars — a place number "Legend #N").
-- Keep the table in sync with RANKS in rps-rivals/index.html (LOBBY v3 block + RANK RATING block).
-- Applied by a trigger on sd_online_reports: when the 2nd paired report of a ranked room arrives (written by sd_pvp_finish).

alter table public.sd_player_profiles add column if not exists mmr integer not null default 1000;
alter table public.sd_player_profiles add column if not exists ranked_games integer not null default 0;

create table if not exists public.sd_mmr_log (
 room text primary key,
 a uuid not null, b uuid not null, winner uuid,
 a_before int not null, b_before int not null, a_delta int not null, b_delta int not null,
 created_at timestamptz not null default now()
);
alter table public.sd_mmr_log enable row level security;
revoke all on public.sd_mmr_log from anon, authenticated;

create or replace function public.sd_mmr_apply(p_room text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare ra public.sd_online_reports%rowtype; rb public.sd_online_reports%rowtype; ma int; mb int; ea float8; da int; db int;
begin
 if p_room is null or exists (select 1 from public.sd_mmr_log where room = p_room) then return false; end if;
 if not exists (select 1 from public.sd_ranked_matches where room = p_room) then return false; end if;
 select * into ra from public.sd_online_reports where room = p_room and paired order by id limit 1;
 if not found then return false; end if;
 select * into rb from public.sd_online_reports where room = p_room and paired and user_id = ra.opp_id and opp_id = ra.user_id limit 1;
 if not found or ra.won = rb.won then return false; end if;
 select mmr into ma from public.sd_player_profiles where id = ra.user_id for update;
 select mmr into mb from public.sd_player_profiles where id = rb.user_id for update;
 if ma is null or mb is null then return false; end if;
 ea := 1.0 / (1.0 + power(10.0, (mb - ma) / 400.0));
 if ra.won then da := greatest(5, least(45, round(50 * (1 - ea))::int)); else da := -greatest(5, least(45, round(50 * ea)::int)); end if;
 db := -da;
 insert into public.sd_mmr_log(room, a, b, winner, a_before, b_before, a_delta, b_delta)
 values (p_room, ra.user_id, rb.user_id, case when ra.won then ra.user_id else rb.user_id end, ma, mb, da, db)
 on conflict do nothing;
 if not found then return false; end if;
 update public.sd_player_profiles set mmr = greatest(0, mmr + da), ranked_games = ranked_games + 1 where id = ra.user_id;
 update public.sd_player_profiles set mmr = greatest(0, mmr + db), ranked_games = ranked_games + 1 where id = rb.user_id;
 return true;
end $$;
revoke all on function public.sd_mmr_apply(text) from public, anon, authenticated;

create or replace function public.sd_mmr_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
 begin perform public.sd_mmr_apply(new.room); exception when others then null; end;
 return null;
end $$;
revoke all on function public.sd_mmr_trigger() from public, anon, authenticated;
drop trigger if exists sd_mmr_online on public.sd_online_reports;
create trigger sd_mmr_online after insert or update of paired on public.sd_online_reports
 for each row when (new.paired) execute function public.sd_mmr_trigger();

-- rank name + star from a rating (same table as the game)
create or replace function public.sd_rank_tier(p_mmr integer)
returns jsonb language sql immutable set search_path = '' as $$
 select case
  when p_mmr >= 2500 then jsonb_build_object('tier', 7, 'name', 'LEGEND', 'star', 0)
  when p_mmr < 1000 then jsonb_build_object('tier', 0, 'name', 'BRONZE', 'star', case when p_mmr < 800 then 1 else least(5, (p_mmr - 800) / 50 + 2) end)
  else jsonb_build_object('tier', 1 + (p_mmr - 1000) / 250,
        'name', (array['SILVER','GOLD','PLATINUM','DIAMOND','MASTER','GRANDMASTER'])[1 + (p_mmr - 1000) / 250],
        'star', 1 + ((p_mmr - 1000) % 250) / 50) end;
$$;

-- my rating: number, rank, place among all rated players, Legend place, last change
create or replace function public.sd_my_rating()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); p public.sd_player_profiles%rowtype; v_place int; v_leg int; v_last int; v_players int;
begin
 if uid is null then raise exception 'Sign in required'; end if;
 select * into p from public.sd_player_profiles where id = uid;
 if not found then raise exception 'Profile missing'; end if;
 select count(*) into v_players from public.sd_player_profiles where ranked_games > 0;
 select 1 + count(*) into v_place from public.sd_player_profiles where ranked_games > 0 and (mmr > p.mmr or (mmr = p.mmr and created_at < p.created_at));
 if p.mmr >= 2500 then v_leg := v_place; end if;
 select case when a = uid then a_delta else b_delta end into v_last from public.sd_mmr_log where a = uid or b = uid order by created_at desc limit 1;
 return jsonb_build_object('mmr', p.mmr, 'games', p.ranked_games, 'rank', public.sd_rank_tier(p.mmr),
   'place', case when p.ranked_games > 0 then v_place end, 'players', v_players, 'legend_place', v_leg, 'last', v_last);
end $$;
revoke all on function public.sd_my_rating() from public, anon;
grant execute on function public.sd_my_rating() to authenticated;

-- leaderboard rows also carry each player's rating (for their rank badge)
create or replace function public.sd_leaderboard(p_limit integer default 10, p_period text default 'week')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_lim int := least(greatest(coalesce(p_limit, 10), 1), 50); v_week date := public.sd_week_start(); r jsonb;
begin
 if p_period = 'all' then
  with ranked as (select w.*, p.username, p.avatar, p.mmr from public.sd_pvp_ranking('-infinity', 'infinity') w join public.sd_player_profiles p on p.id = w.user_id)
  select jsonb_build_object('period', 'all',
   'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', username, 'avatar', avatar, 'wins', wins, 'losses', losses, 'mmr', mmr,
                      'me', user_id = auth.uid()) order by rank) from ranked where rank <= v_lim), '[]'::jsonb),
   'me', (select jsonb_build_object('rank', rank, 'wins', wins, 'losses', losses, 'name', username, 'avatar', avatar, 'mmr', mmr) from ranked where user_id = auth.uid()),
   'players', (select count(*) from ranked)) into r;
  return r;
 end if;
 with ranked as (select w.*, p.username, p.avatar, p.mmr from public.sd_pvp_ranking(v_week::timestamp at time zone 'UTC', (v_week + 7)::timestamp at time zone 'UTC') w join public.sd_player_profiles p on p.id = w.user_id)
 select jsonb_build_object('period', 'week', 'week_start', v_week,
  'ends_in', extract(epoch from ((v_week + 7)::timestamp at time zone 'UTC') - now())::int,
  'prizes', (select jsonb_agg(jsonb_build_object('rank', k, 'blue', a.blue, 'pink', a.pink) order by k) from generate_series(1,3) k, public.sd_weekly_prize_amount(k) a),
  'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', username, 'avatar', avatar, 'wins', wins, 'losses', losses, 'mmr', mmr,
                     'me', user_id = auth.uid()) order by rank) from ranked where rank <= v_lim), '[]'::jsonb),
  'me', (select jsonb_build_object('rank', rank, 'wins', wins, 'losses', losses, 'name', username, 'avatar', avatar, 'mmr', mmr) from ranked where user_id = auth.uid()),
  'players', (select count(*) from ranked)) into r;
 return r;
end $$;

-- replay the ranked matches already played (in order), so nobody loses what they won before
do $$ declare x record; begin
 for x in select m.room from public.sd_ranked_matches m
          where exists (select 1 from public.sd_online_reports r where r.room = m.room and r.paired) order by m.created_at loop
   perform public.sd_mmr_apply(x.room);
 end loop;
end $$;

-- v1.37.0: another player's PUBLIC rank info for the match HUD (rating, ranked games, member since, Legend place). No crystals, no email.
create or replace function public.sd_public_rating(p_uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.sd_player_profiles%rowtype; v_leg int;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into p from public.sd_player_profiles where id = p_uid;
 if not found then return null; end if;
 if p.mmr >= 2500 then
   select 1 + count(*) into v_leg from public.sd_player_profiles where ranked_games > 0 and (mmr > p.mmr or (mmr = p.mmr and created_at < p.created_at));
 end if;
 return jsonb_build_object('mmr', p.mmr, 'games', p.ranked_games, 'since', p.created_at, 'legend_place', v_leg, 'rank', public.sd_rank_tier(p.mmr));
end $$;
revoke all on function public.sd_public_rating(uuid) from public, anon;
grant execute on function public.sd_public_rating(uuid) to authenticated;
