-- RPS Rivals: RANKED matchmaking on the server (Nov 2026, Dainis).
-- Only RANKED matches give rewards (crystals, leaderboard, hero XP, daily "ranked" mission, event presents).
-- The SERVER picks the opponent, so friends can't choose each other to farm rewards; UNRANKED / friend matches give nothing.
--   sd_ranked_find()   — join / keep the queue (call every ~2 s). Returns {waiting:true,n} or {room,host,map,opp,opp_name}.
--   sd_ranked_cancel() — leave the queue.
--   sd_online_report() — now only accepts rooms the server created in sd_ranked_matches for exactly these two players.
-- Only sd_* objects. Safe to re-run.

create table if not exists public.sd_ranked_queue(
  user_id uuid primary key references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  room text, opp uuid, map text, host boolean, matched_at timestamptz);
alter table public.sd_ranked_queue enable row level security;   -- no policies: no direct client access

create table if not exists public.sd_ranked_matches(
  room text primary key,
  a uuid not null, b uuid not null,
  map text not null,
  created_at timestamptz not null default now());
create index if not exists sd_ranked_matches_pair on public.sd_ranked_matches (a, b, created_at);
alter table public.sd_ranked_matches enable row level security;

create or replace function public.sd_ranked_find()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); me public.sd_ranked_queue%rowtype; c public.sd_ranked_queue%rowtype;
        v_room text; v_map text; v_day timestamptz := ((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC';
        maps text[] := array['temple','city','ice','lava','jungle','factory','nebula','atlantis','desert','pirate','dragon','celestial'];
begin
 if uid is null then raise exception 'Sign in required'; end if;
 if not exists (select 1 from public.sd_player_profiles where id = uid) then raise exception 'Profile required'; end if;
 delete from public.sd_ranked_queue where (room is null and seen_at < now() - interval '15 seconds') or (room is not null and matched_at < now() - interval '2 minutes');
 select * into me from public.sd_ranked_queue where user_id = uid for update;
 if found and me.room is not null then            -- someone found me
   delete from public.sd_ranked_queue where user_id = uid;
   return jsonb_build_object('room', me.room, 'host', me.host, 'map', me.map, 'opp', me.opp,
     'opp_name', (select username from public.sd_player_profiles where id = me.opp));
 end if;
 if found then update public.sd_ranked_queue set seen_at = now() where user_id = uid;
 else insert into public.sd_ranked_queue(user_id) values (uid); end if;
 select q.* into c from public.sd_ranked_queue q
  where q.user_id <> uid and q.room is null and q.seen_at > now() - interval '8 seconds'
    and (select count(*) from public.sd_ranked_matches m
          where ((m.a = uid and m.b = q.user_id) or (m.a = q.user_id and m.b = uid)) and m.created_at >= v_day) < 3
  order by q.joined_at limit 1 for update skip locked;
 if not found then
   return jsonb_build_object('waiting', true, 'n', (select count(*) from public.sd_ranked_queue where user_id <> uid and room is null));
 end if;
 v_room := 'R' || upper(substr(md5(random()::text || clock_timestamp()::text || uid::text), 1, 7));
 v_map := maps[1 + floor(random() * array_length(maps, 1))::int];
 insert into public.sd_ranked_matches(room, a, b, map) values (v_room, c.user_id, uid, v_map);
 update public.sd_ranked_queue set room = v_room, opp = uid, map = v_map, host = true, matched_at = now() where user_id = c.user_id;
 delete from public.sd_ranked_queue where user_id = uid;
 return jsonb_build_object('room', v_room, 'host', false, 'map', v_map, 'opp', c.user_id,
   'opp_name', (select username from public.sd_player_profiles where id = c.user_id));
end;
$$;
revoke all on function public.sd_ranked_find() from public, anon;
grant execute on function public.sd_ranked_find() to authenticated;

create or replace function public.sd_ranked_cancel()
returns void language sql security definer set search_path = '' as $$
 delete from public.sd_ranked_queue where user_id = auth.uid() and room is null;
$$;
revoke all on function public.sd_ranked_cancel() from public, anon;
grant execute on function public.sd_ranked_cancel() to authenticated;

-- results only for server-made ranked matches (everything that pays reads paired sd_online_reports rows)
create or replace function public.sd_online_report(p_room text, p_opp uuid, p_won boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_me bigint; v_other bigint;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_opp is null or p_opp = auth.uid() then raise exception 'Invalid opponent'; end if;
 if p_room is null or char_length(p_room) not between 3 and 16 then raise exception 'Invalid room'; end if;
 if not exists (select 1 from public.sd_ranked_matches m where m.room = upper(p_room)
     and ((m.a = auth.uid() and m.b = p_opp) or (m.a = p_opp and m.b = auth.uid()))
     and m.created_at > now() - interval '30 minutes') then raise exception 'Not a ranked match'; end if;
 if exists (select 1 from public.sd_online_reports where user_id = auth.uid() and room = upper(p_room)) then raise exception 'Already reported'; end if;
 if exists (select 1 from public.sd_online_reports where user_id = auth.uid() and created_at > now() - interval '20 seconds') then raise exception 'Too fast'; end if;
 insert into public.sd_online_reports(user_id, opp_id, room, won) values (auth.uid(), p_opp, upper(p_room), p_won) returning id into v_me;
 select id into v_other from public.sd_online_reports
  where user_id = p_opp and opp_id = auth.uid() and room = upper(p_room) and not paired and won <> p_won
    and created_at > now() - interval '3 minutes'
  order by created_at desc limit 1 for update;
 if v_other is not null then
  update public.sd_online_reports set paired = true where id in (v_me, v_other);
  perform public.sd_online_pay(v_me);
  perform public.sd_online_pay(v_other);
 end if;
 return v_other is not null;
end;
$$;
revoke all on function public.sd_online_report(text, uuid, boolean) from public, anon;
grant execute on function public.sd_online_report(text, uuid, boolean) to authenticated;

-- the social online mission now counts ranked matches (paired reports only come from ranked matches)
create or replace function public.sd_daily_pool()
returns table(id text, title text, goal integer, reward integer, pink integer) language sql immutable set search_path = '' as $$
 values ('play3',   'Play 3 matches vs computer',            3, 3, 0),
        ('win2',    'Win 2 matches',                         2, 5, 0),
        ('perfect1','Win a match without losing any health', 1, 8, 0),
        ('rounds20','Play 20 rounds',                       20, 4, 0),
        ('win4',    'Win 4 matches',                         4, 10, 0),
        ('play5',   'Play 5 matches vs computer',            5, 5, 0),
        ('share3',  '3 friends open your invite link',       3, 5, 1),
        ('online3', 'Play 3 ranked online matches',          3, 8, 1);
$$;
revoke all on function public.sd_daily_pool() from public, anon, authenticated;
