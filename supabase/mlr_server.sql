-- MOON LADDER RACE — online referee (v1.201.0). Own prefix mlr_* — never mixed with RPS Rivals' sd_* or other games' data.
-- The SERVER owns every online race: it makes the questions from a secret seed, checks every answer, moves the players,
-- decides the winner and the start time. Browsers only send (match code, their secret token, question number, answer).
-- No account needed (like the other small games). Logged-in players' joyjoy.gg name is only used as the display name.
-- Tables have RLS on and NO policies = no direct client access; everything goes through the security-definer RPCs below.

create table if not exists public.mlr_matches(
  code        text primary key,                    -- 5–8 chars, made by the host's browser (also the Realtime channel name)
  seed        bigint not null,                     -- secret: questions come from it, never sent to a browser
  goal        smallint not null default 30,        -- steps to the Moon
  created_at  timestamptz not null default now(),
  start_at    timestamptz,                         -- set when the 2nd player joins (now + countdown)
  finished_at timestamptz,
  winner      smallint,                            -- 1 / 2
  end_reason  text                                 -- moon / left / timeout
);
alter table public.mlr_matches enable row level security;

create table if not exists public.mlr_players(
  code       text not null references public.mlr_matches(code) on delete cascade,
  side       smallint not null check (side in (1,2)),
  token      text not null,                        -- secret per player, returned only to that browser
  name       text not null,
  dev        text not null default '',             -- random browser id: the same browser can't play itself
  step       smallint not null default 0,
  qi         int not null default 0,               -- index of the question this player must answer next
  correct    int not null default 0,
  wrong      int not null default 0,
  last_at    timestamptz,                          -- last answer (anti-bot gap)
  seen_at    timestamptz not null default now(),   -- last call of any kind (disconnect detection)
  done_at    timestamptz,                          -- reached the Moon
  primary key(code, side)
);
alter table public.mlr_players enable row level security;
create index if not exists mlr_matches_created on public.mlr_matches(created_at);

-- deterministic random 0..n-1 for (seed, question, slot)
create or replace function public.mlr_r(p_seed bigint, p_i int, p_k int, p_n int)
returns int language sql immutable as $$
  select (abs(hashtext(p_seed::text||':'||p_i||':'||p_k)::bigint) % greatest(p_n,1))::int
$$;
revoke all on function public.mlr_r(bigint,int,int,int) from public, anon, authenticated;

-- question number i of a race → text + answer. Gets harder with i: small + / − → bigger + / − → × → ÷ → mixed harder.
-- KEEP IN STEP with makeQ() in moon-ladder-race/game.html (solo uses the same tiers in the browser).
create or replace function public.mlr_q(p_seed bigint, p_i int, out q text, out a int)
language plpgsql immutable as $$
declare t int; k int; x int; y int; z int;
begin
  t := case when p_i < 6 then 0 when p_i < 12 then 1 when p_i < 18 then 2 when p_i < 24 then 3 else 4 end;
  k := mlr_r(p_seed,p_i,0,4);
  if t = 0 then
    if k < 2 then x := 1+mlr_r(p_seed,p_i,1,10); y := 1+mlr_r(p_seed,p_i,2,10); q := x||' + '||y; a := x+y;
    else x := 5+mlr_r(p_seed,p_i,1,15); y := 1+mlr_r(p_seed,p_i,2,x); q := x||' − '||y; a := x-y; end if;
  elsif t = 1 then
    if k < 2 then x := 10+mlr_r(p_seed,p_i,1,60); y := 10+mlr_r(p_seed,p_i,2,39); q := x||' + '||y; a := x+y;
    else x := 30+mlr_r(p_seed,p_i,1,70); y := 10+mlr_r(p_seed,p_i,2,x-9); q := x||' − '||y; a := x-y; end if;
  elsif t = 2 then
    x := 2+mlr_r(p_seed,p_i,1,9); y := 2+mlr_r(p_seed,p_i,2,9); q := x||' × '||y; a := x*y;
  elsif t = 3 then
    y := 2+mlr_r(p_seed,p_i,1,9); z := 2+mlr_r(p_seed,p_i,2,10); q := (y*z)||' ÷ '||y; a := z;
  else
    if k = 0 then x := 11+mlr_r(p_seed,p_i,1,15); y := 3+mlr_r(p_seed,p_i,2,7); q := x||' × '||y; a := x*y;
    elsif k = 1 then y := 3+mlr_r(p_seed,p_i,1,10); z := 6+mlr_r(p_seed,p_i,2,15); q := (y*z)||' ÷ '||y; a := z;
    elsif k = 2 then x := 2+mlr_r(p_seed,p_i,1,8); y := 2+mlr_r(p_seed,p_i,2,8); z := 1+mlr_r(p_seed,p_i,3,20); q := x||' × '||y||' + '||z; a := x*y+z;
    else x := 100+mlr_r(p_seed,p_i,1,400); y := 50+mlr_r(p_seed,p_i,2,300);
      if mlr_r(p_seed,p_i,3,2)=0 then q := x||' + '||y; a := x+y; else q := (x+y)||' − '||x; a := y; end if;
    end if;
  end if;
end $$;
revoke all on function public.mlr_q(bigint,int) from public, anon, authenticated;

create or replace function public.mlr_clean_name(p text) returns text language sql immutable as $$
  select coalesce(nullif(left(regexp_replace(coalesce(p,''), '[^[:alnum:] _.\-]', '', 'g'), 24), ''), 'Player')
$$;
revoke all on function public.mlr_clean_name(text) from public, anon, authenticated;

-- the race as one player sees it (both steps, names, stats, winner, server clock). Also: disconnect = the other wins.
create or replace function public.mlr_view(p_code text, p_side smallint)
returns jsonb language plpgsql security definer set search_path=public as $$
declare m mlr_matches; me mlr_players; op mlr_players;
begin
  select * into m from mlr_matches where code=p_code;
  select * into me from mlr_players where code=p_code and side=p_side;
  select * into op from mlr_players where code=p_code and side=3-p_side;
  return jsonb_build_object(
    'now', extract(epoch from clock_timestamp()), 'goal', m.goal, 'side', p_side,
    'start_at', extract(epoch from m.start_at), 'finished_at', extract(epoch from m.finished_at),
    'winner', m.winner, 'reason', m.end_reason,
    'me', jsonb_build_object('name',me.name,'step',me.step,'qi',me.qi,'correct',me.correct,'wrong',me.wrong,'done_at',extract(epoch from me.done_at)),
    'opp', case when op.side is null then null else jsonb_build_object('name',op.name,'step',op.step,'correct',op.correct,'wrong',op.wrong,'done_at',extract(epoch from op.done_at)) end);
end $$;
revoke all on function public.mlr_view(text,smallint) from public, anon, authenticated;

create or replace function public.mlr_auth(p_code text, p_token text) returns smallint
language sql stable security definer set search_path=public as $$
  select side from mlr_players where code=p_code and token=p_token
$$;
revoke all on function public.mlr_auth(text,text) from public, anon, authenticated;

-- host: create a race (side 1). Old races are cleaned up here.
create or replace function public.mlr_create(p_code text, p_name text, p_dev text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
declare tok text := md5(gen_random_uuid()::text || clock_timestamp()::text);
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,8}$' then return jsonb_build_object('err','bad code'); end if;
  delete from mlr_matches where created_at < now() - interval '1 day';
  if exists(select 1 from mlr_matches where code=p_code) then return jsonb_build_object('err','taken'); end if;
  insert into mlr_matches(code, seed) values(p_code, (random()*2000000000)::bigint);
  insert into mlr_players(code, side, token, name, dev) values(p_code, 1, tok, mlr_clean_name(p_name), left(coalesce(p_dev,''),40));
  return jsonb_build_object('token', tok, 'view', mlr_view(p_code, 1::smallint));
end $$;
revoke all on function public.mlr_create(text,text,text) from public;
grant execute on function public.mlr_create(text,text,text) to anon, authenticated;

-- guest: join (side 2) → the countdown starts for both at once (start_at = now + 4.5 s)
create or replace function public.mlr_join(p_code text, p_name text, p_dev text default '')
returns jsonb language plpgsql security definer set search_path=public as $$
declare tok text := md5(gen_random_uuid()::text || clock_timestamp()::text); h mlr_players;
begin
  perform 1 from mlr_matches where code=p_code and created_at > now() - interval '30 minutes' for update;
  if not found then return jsonb_build_object('err','notfound'); end if;
  select * into h from mlr_players where code=p_code and side=1;
  if exists(select 1 from mlr_players where code=p_code and side=2) then return jsonb_build_object('err','full'); end if;
  if coalesce(p_dev,'') <> '' and h.dev = p_dev then return jsonb_build_object('err','self'); end if;
  insert into mlr_players(code, side, token, name, dev) values(p_code, 2, tok, mlr_clean_name(p_name), left(coalesce(p_dev,''),40));
  update mlr_matches set start_at = now() + interval '4.5 seconds' where code=p_code;
  return jsonb_build_object('token', tok, 'view', mlr_view(p_code, 2::smallint));
end $$;
revoke all on function public.mlr_join(text,text,text) from public;
grant execute on function public.mlr_join(text,text,text) to anon, authenticated;

-- poll: state + keep-alive. If the race runs and the rival has been silent for 15 s, you win (they left / lost connection).
create or replace function public.mlr_state(p_code text, p_token text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s smallint := mlr_auth(p_code, p_token); m mlr_matches; op mlr_players;
begin
  if s is null then return jsonb_build_object('err','auth'); end if;
  update mlr_players set seen_at = now() where code=p_code and side=s;
  select * into m from mlr_matches where code=p_code;
  if m.winner is null and m.start_at is not null and now() > m.start_at then
    select * into op from mlr_players where code=p_code and side=3-s;
    if op.seen_at < now() - interval '15 seconds' then
      update mlr_matches set winner=s, finished_at=now(), end_reason='left' where code=p_code and winner is null;
    elsif now() > m.start_at + interval '20 minutes' then
      update mlr_matches set winner=(select side from mlr_players where code=p_code order by step desc, correct desc, side limit 1),
        finished_at=now(), end_reason='timeout' where code=p_code and winner is null;
    end if;
  end if;
  return mlr_view(p_code, s);
end $$;
revoke all on function public.mlr_state(text,text) from public;
grant execute on function public.mlr_state(text,text) to anon, authenticated;

-- the question this player must answer now (only from 5 s before the start; the text only — never the answer)
create or replace function public.mlr_question(p_code text, p_token text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s smallint := mlr_auth(p_code, p_token); m mlr_matches; p mlr_players; r record;
begin
  if s is null then return jsonb_build_object('err','auth'); end if;
  select * into m from mlr_matches where code=p_code;
  if m.start_at is null or now() < m.start_at - interval '5 seconds' then return jsonb_build_object('err','notyet'); end if;
  select * into p from mlr_players where code=p_code and side=s;
  select * into r from mlr_q(m.seed, p.qi);
  return jsonb_build_object('qi', p.qi, 'q', r.q);
end $$;
revoke all on function public.mlr_question(text,text) from public;
grant execute on function public.mlr_question(text,text) to anon, authenticated;

-- answer question p_qi. The server checks it, moves the player 1 up (right) or 1 down (wrong, never below 0),
-- the first to reach the goal wins (atomic). Returns the result, the right answer when wrong, and the next question.
create or replace function public.mlr_answer(p_code text, p_token text, p_qi int, p_ans int)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s smallint := mlr_auth(p_code, p_token); m mlr_matches; p mlr_players; r record; ok boolean; nx record;
begin
  if s is null then return jsonb_build_object('err','auth'); end if;
  select * into m from mlr_matches where code=p_code for update;
  if m.start_at is null or clock_timestamp() < m.start_at then return jsonb_build_object('err','notstarted'); end if;
  select * into p from mlr_players where code=p_code and side=s for update;
  if m.winner is not null then return jsonb_build_object('err','over', 'view', mlr_view(p_code, s)); end if;
  if p_qi <> p.qi then return jsonb_build_object('err','qi', 'qi', p.qi, 'view', mlr_view(p_code, s)); end if;
  if p.last_at is not null and clock_timestamp() < p.last_at + interval '250 milliseconds' then
    return jsonb_build_object('err','fast'); end if;
  select * into r from mlr_q(m.seed, p.qi);
  ok := (p_ans = r.a);
  update mlr_players set
      step = case when ok then least(step+1, m.goal) else greatest(step-1, 0) end,
      qi = qi + 1, correct = correct + ok::int, wrong = wrong + (not ok)::int,
      last_at = clock_timestamp(), seen_at = clock_timestamp()
    where code=p_code and side=s returning * into p;
  if p.step >= m.goal then
    update mlr_players set done_at = clock_timestamp() where code=p_code and side=s;
    update mlr_matches set winner=s, finished_at=clock_timestamp(), end_reason='moon' where code=p_code and winner is null;
  end if;
  select * into nx from mlr_q(m.seed, p.qi);
  return jsonb_build_object('ok', ok, 'right', case when ok then null else r.a end,
    'next', jsonb_build_object('qi', p.qi, 'q', nx.q), 'view', mlr_view(p_code, s));
end $$;
revoke all on function public.mlr_answer(text,text,int,int) from public;
grant execute on function public.mlr_answer(text,text,int,int) to anon, authenticated;

-- leaving a running race = the rival wins at once
create or replace function public.mlr_leave(p_code text, p_token text)
returns boolean language plpgsql security definer set search_path=public as $$
declare s smallint := mlr_auth(p_code, p_token);
begin
  if s is null then return false; end if;
  update mlr_matches set winner = 3-s, finished_at=now(), end_reason='left'
    where code=p_code and winner is null and start_at is not null and exists(select 1 from mlr_players where code=p_code and side=2);
  update mlr_players set seen_at = now() - interval '1 hour' where code=p_code and side=s;
  return true;
end $$;
revoke all on function public.mlr_leave(text,text) from public;
grant execute on function public.mlr_leave(text,text) to anon, authenticated;

-- v1.202.0: belt and braces — RLS already blocks reads; also no table grants for browsers (the seed must stay secret)
revoke all on table public.mlr_matches from anon, authenticated;
revoke all on table public.mlr_players from anon, authenticated;
