-- SERVER REFEREE FOR RANKED (v1.33.0, Dainis). The server decides every ranked round, the health, the fights and the
-- winner, and pays at the end — the browsers only animate what it says. Before this the two browsers told the server
-- "I won / I lost" and it paid when the stories matched (two accounts could agree on fake results; a cheater could
-- block the honest winner's reward).
-- Flow per round: each player calls sd_pvp_move(room, round, move). The move is SECRET (no client can read the table);
-- when both are in, the server resolves the round and returns both moves. A waiting player polls sd_pvp_state(room, round).
-- Leaving: sd_pvp_forfeit(room) = loss; sd_pvp_claim(room) = win if the rival has been silent for 60 s;
-- a player who sent a move and waits > 45 s for the rival wins by forfeit (sd_pvp_state).
-- Payment = sd_online_reports rows written by the SERVER (paired) + sd_online_pay (same caps: 3 per pair / 20 per day,
-- ranked boost). sd_online_report from browsers no longer pays anything.
create table if not exists public.sd_pvp_matches(
  room text primary key, a uuid not null, b uuid not null, fw int not null default 2,
  round int not null default 1, a_hp int not null default 3, b_hp int not null default 3,
  a_f int not null default 0, b_f int not null default 0,
  a_move text, b_move text, a_at timestamptz, b_at timestamptz, a_seen timestamptz, b_seen timestamptz,
  last jsonb, status text not null default 'active', winner uuid, how text,
  created_at timestamptz not null default now(), finished_at timestamptz);
alter table public.sd_pvp_matches enable row level security;   -- no policies: no client access at all

create or replace function public.sd_pvp_finish(p_room text, p_winner uuid, p_how text) returns void
language plpgsql security definer set search_path='' as $$
declare m public.sd_pvp_matches%rowtype; ra bigint; rb bigint;
begin
  select * into m from public.sd_pvp_matches where room=p_room for update;
  if not found or m.status<>'active' then return; end if;
  update public.sd_pvp_matches set status='done', winner=p_winner, how=p_how, finished_at=now() where room=p_room;
  if exists(select 1 from public.sd_online_reports where room=p_room) then return; end if;
  insert into public.sd_online_reports(user_id,opp_id,room,won,paired) values (m.a,m.b,p_room,p_winner=m.a,true) returning id into ra;
  insert into public.sd_online_reports(user_id,opp_id,room,won,paired) values (m.b,m.a,p_room,p_winner=m.b,true) returning id into rb;
  perform public.sd_online_pay(ra); perform public.sd_online_pay(rb);
end $$;

create or replace function public.sd_pvp_row(p_room text) returns public.sd_pvp_matches
language plpgsql security definer set search_path='' as $$
declare r text:=upper(coalesce(p_room,'')); m public.sd_pvp_matches%rowtype; k public.sd_ranked_matches%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select * into m from public.sd_pvp_matches where room=r for update;
  if found then
    if auth.uid() not in (m.a,m.b) then raise exception 'Not your match'; end if;
    return m; end if;
  select * into k from public.sd_ranked_matches where room=r and auth.uid() in (a,b) and created_at>now()-interval '30 minutes' order by created_at desc limit 1;
  if not found then raise exception 'Not a ranked match'; end if;
  insert into public.sd_pvp_matches(room,a,b) values (r,k.a,k.b) on conflict (room) do nothing;
  select * into m from public.sd_pvp_matches where room=r for update;
  return m;
end $$;

-- what one player may see: never the rival's move for an unresolved round
create or replace function public.sd_pvp_view(m public.sd_pvp_matches, me uuid) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('round',m.round,'status',m.status,'how',m.how,
    'won',case when m.status='done' then m.winner=me end,
    'my_hp',case when me=m.a then m.a_hp else m.b_hp end,'opp_hp',case when me=m.a then m.b_hp else m.a_hp end,
    'my_f',case when me=m.a then m.a_f else m.b_f end,'opp_f',case when me=m.a then m.b_f else m.a_f end,
    'last',case when m.last is null then null else jsonb_build_object('round',(m.last->>'round')::int,
       'me',case when me=m.a then m.last->>'a' else m.last->>'b' end,'opp',case when me=m.a then m.last->>'b' else m.last->>'a' end) end)
$$;

create or replace function public.sd_pvp_move(p_room text, p_round int, p_move text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.sd_pvp_matches%rowtype; isA boolean; res int; over_ boolean:=false;
begin
  if p_move not in ('rock','paper','scissors') then raise exception 'Invalid move'; end if;
  m:=public.sd_pvp_row(p_room); isA:=auth.uid()=m.a;
  if isA then update public.sd_pvp_matches set a_seen=now() where room=m.room; else update public.sd_pvp_matches set b_seen=now() where room=m.room; end if;
  if m.status<>'active' then return public.sd_pvp_view(m,auth.uid()); end if;
  if p_round<>m.round then
    if p_round=m.round-1 then return public.sd_pvp_view(m,auth.uid()); end if;
    raise exception 'Wrong round (server is at %)', m.round; end if;
  if (isA and m.a_move is not null) or (not isA and m.b_move is not null) then return public.sd_pvp_view(m,auth.uid()); end if;
  if isA then m.a_move:=p_move; m.a_at:=now(); else m.b_move:=p_move; m.b_at:=now(); end if;
  if m.a_move is not null and m.b_move is not null then
    res:=case when m.a_move=m.b_move then 0 when (m.a_move,m.b_move) in (('rock','scissors'),('paper','rock'),('scissors','paper')) then 1 else -1 end;
    if res=1 then m.b_hp:=m.b_hp-1; elsif res=-1 then m.a_hp:=m.a_hp-1; end if;
    m.last:=jsonb_build_object('round',m.round,'a',m.a_move,'b',m.b_move);
    m.round:=m.round+1; m.a_move:=null; m.b_move:=null; m.a_at:=null; m.b_at:=null;
    if m.a_hp=0 or m.b_hp=0 then
      if m.b_hp=0 then m.a_f:=m.a_f+1; else m.b_f:=m.b_f+1; end if;
      m.a_hp:=3; m.b_hp:=3;
      over_:= m.a_f>=m.fw or m.b_f>=m.fw;
    end if;
  end if;
  update public.sd_pvp_matches set round=m.round,a_hp=m.a_hp,b_hp=m.b_hp,a_f=m.a_f,b_f=m.b_f,a_move=m.a_move,b_move=m.b_move,
    a_at=m.a_at,b_at=m.b_at,last=m.last where room=m.room;
  if over_ then perform public.sd_pvp_finish(m.room, case when m.a_f>=m.fw then m.a else m.b end, 'play'); end if;
  select * into m from public.sd_pvp_matches where room=m.room;
  return public.sd_pvp_view(m,auth.uid());
end $$;

create or replace function public.sd_pvp_state(p_room text, p_round int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.sd_pvp_matches%rowtype; isA boolean; mine timestamptz; theirs text;
begin
  m:=public.sd_pvp_row(p_room); isA:=auth.uid()=m.a;
  if isA then update public.sd_pvp_matches set a_seen=now() where room=m.room; else update public.sd_pvp_matches set b_seen=now() where room=m.room; end if;
  mine:=case when isA then m.a_at else m.b_at end; theirs:=case when isA then m.b_move else m.a_move end;
  if m.status='active' and m.round=p_round and mine is not null and theirs is null and now()-mine>interval '45 seconds' then
    perform public.sd_pvp_finish(m.room, auth.uid(), 'timeout');
    select * into m from public.sd_pvp_matches where room=m.room;
  end if;
  return public.sd_pvp_view(m,auth.uid());
end $$;

create or replace function public.sd_pvp_claim(p_room text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.sd_pvp_matches%rowtype; isA boolean; seen timestamptz;
begin
  m:=public.sd_pvp_row(p_room); isA:=auth.uid()=m.a;
  if isA then update public.sd_pvp_matches set a_seen=now() where room=m.room; else update public.sd_pvp_matches set b_seen=now() where room=m.room; end if;
  seen:=coalesce(case when isA then m.b_seen else m.a_seen end, m.created_at);
  if m.status='active' and now()-seen>interval '60 seconds' then
    perform public.sd_pvp_finish(m.room, auth.uid(), 'left');
    select * into m from public.sd_pvp_matches where room=m.room;
  end if;
  return public.sd_pvp_view(m,auth.uid());
end $$;

create or replace function public.sd_pvp_forfeit(p_room text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.sd_pvp_matches%rowtype;
begin
  m:=public.sd_pvp_row(p_room);
  if m.status='active' then perform public.sd_pvp_finish(m.room, case when auth.uid()=m.a then m.b else m.a end, 'forfeit');
    select * into m from public.sd_pvp_matches where room=m.room; end if;
  return public.sd_pvp_view(m,auth.uid());
end $$;

-- the browser's own "I won / I lost" no longer pays: it only tells the browser whether the server has finished the match
create or replace function public.sd_online_report(p_room text, p_opp uuid, p_won boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if not exists(select 1 from public.sd_pvp_matches where room=upper(coalesce(p_room,'')) and auth.uid() in (a,b)) then
    raise exception 'Please reload the game to get the newest version'; end if;
  return exists(select 1 from public.sd_pvp_matches where room=upper(p_room) and status='done' and auth.uid() in (a,b));
end $$;

revoke all on function public.sd_pvp_finish(text,uuid,text) from public, anon, authenticated;
revoke all on function public.sd_pvp_row(text) from public, anon, authenticated;
revoke all on function public.sd_pvp_view(public.sd_pvp_matches,uuid) from public, anon, authenticated;
revoke all on function public.sd_online_pay(bigint) from public, anon, authenticated;
revoke all on function public.sd_pvp_move(text,int,text) from public, anon;
revoke all on function public.sd_pvp_state(text,int) from public, anon;
revoke all on function public.sd_pvp_claim(text) from public, anon;
revoke all on function public.sd_pvp_forfeit(text) from public, anon;
grant execute on function public.sd_pvp_move(text,int,text) to authenticated;
grant execute on function public.sd_pvp_state(text,int) to authenticated;
grant execute on function public.sd_pvp_claim(text) to authenticated;
grant execute on function public.sd_pvp_forfeit(text) to authenticated;
