-- ANTI-BOT vs COMPUTER (v1.33.0, Dainis). A script could call sd_match_play directly every second and farm crystals.
--  • rounds closer than sd_cpu_round_gap() seconds are made to WAIT (pg_sleep) instead of failing — real players never notice,
--    bots are slowed to real-game speed (one active match per player is already enforced by sd_match_start).
--  • only sd_cpu_daily_paid() = 30 matches per UTC day pay crystals; after that wins/losses still count, reward 0, 'capped' = true.
--  • Christmas presents from computer wins only count matches that paid (reward > 0).
create or replace function public.sd_cpu_round_gap() returns numeric language sql immutable as $$ select 2.5 $$;
create or replace function public.sd_cpu_daily_paid() returns int language sql immutable as $$ select 30 $$;

create or replace function public.sd_match_play(p_match uuid, p_move text)
 returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
 m public.sd_cpu_matches%rowtype;
 v_opp text; v_res int; v_done boolean := false; v_won boolean; v_reward int := 0; v_fight_over boolean := false;
 v_gap numeric; v_capped boolean := false;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_move not in ('rock','paper','scissors') then raise exception 'Invalid move'; end if;
 select * into m from public.sd_cpu_matches where id = p_match and user_id = auth.uid() for update;
 if not found or m.status <> 'active' then raise exception 'Match not active'; end if;
 v_gap := extract(epoch from (now() - coalesce(m.last_play_at, m.created_at)));
 if v_gap < public.sd_cpu_round_gap() then perform pg_sleep(least(public.sd_cpu_round_gap() - v_gap, public.sd_cpu_round_gap())); end if;
 v_opp := (array['rock','paper','scissors'])[1 + floor(random() * 3)::int];
 v_res := case when p_move = v_opp then 0
               when (p_move, v_opp) in (('rock','scissors'),('paper','rock'),('scissors','paper')) then 1
               else -1 end;
 if v_res = 1 then m.c_hp := m.c_hp - 1; end if;
 if v_res = -1 then m.p_hp := m.p_hp - 1; m.perfect := false; end if;
 m.rounds := m.rounds + 1;
 if m.p_hp = 0 or m.c_hp = 0 then
  v_fight_over := true;
  if m.c_hp = 0 then m.p_fights := m.p_fights + 1; else m.c_fights := m.c_fights + 1; end if;
  if m.p_fights >= m.fights_to_win or m.c_fights >= m.fights_to_win then
   v_done := true; v_won := m.p_fights >= m.fights_to_win;
   v_reward := case when v_won then (case when m.perfect then 5 else 2 end) else 1 end;
   if (select count(*) from public.sd_cpu_matches c where c.user_id = auth.uid() and coalesce(c.reward,0) > 0
         and c.finished_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC') >= public.sd_cpu_daily_paid() then
     v_reward := 0; v_capped := true; end if;
   m.status := case when v_won then 'won' else 'lost' end;
   m.finished_at := now();
   update public.sd_player_profiles
      set crystals = crystals + v_reward,
          wins = wins + (case when v_won then 1 else 0 end),
          losses = losses + (case when v_won then 0 else 1 end)
    where id = auth.uid();
  else
   m.p_hp := 3; m.c_hp := 3;
  end if;
 end if;
 update public.sd_cpu_matches
    set p_hp = m.p_hp, c_hp = m.c_hp, p_fights = m.p_fights, c_fights = m.c_fights, rounds = m.rounds,
        perfect = m.perfect, status = m.status, reward = v_reward, last_play_at = now(), finished_at = m.finished_at
  where id = m.id;
 return jsonb_build_object('opp', v_opp, 'result', v_res, 'fight_over', v_fight_over, 'match_over', v_done,
   'won', v_won, 'reward', v_reward, 'capped', v_capped, 'p_fights', m.p_fights, 'c_fights', m.c_fights,
   'crystals', (select crystals from public.sd_player_profiles where id = auth.uid()));
end;
$function$;

create or replace function public.sd_event_points(p_event text, p_user uuid)
 returns integer language sql stable security definer set search_path to '' as $function$
  select case when p_event <> 'xmas2026' then 0 else
    (select count(*)::int from public.sd_cpu_matches m where m.user_id = p_user and m.status = 'won' and coalesce(m.reward,0) > 0
       and m.finished_at >= '2026-11-20 00:00+00' and m.finished_at < '2027-01-07 00:00+00')
  + 3 * (select count(*)::int from public.sd_online_reports r where r.user_id = p_user and r.won and r.paired and coalesce(r.reward, 0) > 0
       and r.created_at >= '2026-11-20 00:00+00' and r.created_at < '2027-01-07 00:00+00')
  end
$function$;
