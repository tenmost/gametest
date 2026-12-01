-- SEA BATTLE statistics for the joyjoy.gg admin (v1.59.0, Dainis).
-- Own prefix sea_* — never mixed with RPS Rivals' sd_* or Four in a Row's fiar_* data. moves = shots fired. No accounts: a random browser id (vid),
-- no IP stored. Country = Cloudflare's cf-ipcountry header (browser language region only if missing).

create table if not exists public.sea_games(
  id bigserial primary key,
  created_at timestamptz not null default now(),
  day date not null default (now() at time zone 'utc')::date,
  vid text not null,
  mode text not null check (mode in ('ai','2p','online')),
  level smallint not null default 0,          -- 1 easy / 2 normal / 3 hard (vs computer), else 0
  pow boolean not null default true,
  result text not null check (result in ('win','lose','draw','p1','p2')),  -- ai/online: the logging player's view; 2p: who won
  moves smallint not null default 0,
  secs int not null default 0,
  ch1 text, ch2 text,                         -- characters (you / rival)
  bombs smallint not null default 0, radars smallint not null default 0, extras smallint not null default 0
);
alter table public.sea_games enable row level security;   -- no policies: no direct client access
create index if not exists sea_games_day on public.sea_games(day);
create index if not exists sea_games_vid on public.sea_games(vid, created_at);

create table if not exists public.sea_visits(
  day date not null default (now() at time zone 'utc')::date,
  vid text not null,
  country text not null,
  src text not null default 'ip',
  created_at timestamptz not null default now(),
  primary key(day, vid)
);
alter table public.sea_visits enable row level security;
create index if not exists sea_visits_day on public.sea_visits(day);

-- once per UTC day per browser
create or replace function public.sea_visit(p_vid text, p_guess text default null)
returns text language plpgsql security definer set search_path=public as $$
declare h json; c text; s text:='ip';
begin
  if p_vid is null or p_vid !~ '^[A-Za-z0-9_-]{8,40}$' then return null; end if;
  begin h:=current_setting('request.headers', true)::json; exception when others then h:=null; end;
  c:=upper(coalesce(h->>'cf-ipcountry',''));
  if c !~ '^[A-Z]{2}$' or c in ('XX','T1') then
    c:=upper(coalesce(p_guess,'')); s:='lang';
    if c !~ '^[A-Z]{2}$' then c:='??'; end if;
  end if;
  insert into sea_visits(vid,country,src) values(p_vid,c,s) on conflict(day,vid) do nothing;
  return c;
end $$;
revoke all on function public.sea_visit(text,text) from public;
grant execute on function public.sea_visit(text,text) to anon, authenticated;

-- one row per finished game (online: only the host logs, so a game counts once)
create or replace function public.sea_log_game(p jsonb)
returns boolean language plpgsql security definer set search_path=public as $$
declare v text:=p->>'vid'; m text:=p->>'mode'; r text:=p->>'result';
  lv int:=coalesce((p->>'level')::int,0); mv int:=coalesce((p->>'moves')::int,0); sc int:=coalesce((p->>'secs')::int,0);
  c1 text:=p->>'ch1'; c2 text:=p->>'ch2';
begin
  if v is null or v !~ '^[A-Za-z0-9_-]{8,40}$' then return false; end if;
  if m not in ('ai','2p','online') or r not in ('win','lose','draw','p1','p2') then return false; end if;
  if lv<0 or lv>3 or mv<1 or mv>200 or sc<0 or sc>7200 then return false; end if;
  if c1 is not null and c1 !~ '^[a-z]{2,12}$' then c1:=null; end if;
  if c2 is not null and c2 !~ '^[a-z]{2,12}$' then c2:=null; end if;
  -- spam guards: one game per 4 s per browser, max 400 a day
  if exists(select 1 from sea_games where vid=v and created_at>now()-interval '4 seconds') then return false; end if;
  if (select count(*) from sea_games where vid=v and day=(now() at time zone 'utc')::date)>=400 then return false; end if;
  insert into sea_games(vid,mode,level,pow,result,moves,secs,ch1,ch2,bombs,radars,extras)
  values(v,m,case when m='ai' then lv else 0 end,coalesce((p->>'pow')::boolean,true),r,mv,sc,c1,c2,
    least(greatest(coalesce((p->>'bombs')::int,0),0),50),least(greatest(coalesce((p->>'radars')::int,0),0),50),
    least(greatest(coalesce((p->>'extras')::int,0),0),50));
  return true;
end $$;
revoke all on function public.sea_log_game(jsonb) from public;
grant execute on function public.sea_log_game(jsonb) to anon, authenticated;

-- admin statistics (sd_is_admin() = the shared joyjoy.gg admin list; read only)
create or replace function public.sea_admin_stats(days int default 30)
returns json language plpgsql security definer set search_path=public as $$
declare since date:=(now() at time zone 'utc')::date - greatest(coalesce(days,30),1) + 1;
begin
  if not sd_is_admin() then raise exception 'Admins only'; end if;
  delete from sea_visits where day < (now() at time zone 'utc')::date - 400;
  delete from sea_games  where day < (now() at time zone 'utc')::date - 400;
  return json_build_object(
    'since', since,
    'games', (select count(*) from sea_games where day>=since),
    'players', (select count(distinct vid) from sea_games where day>=since),
    'visitors', (select count(distinct vid) from sea_visits where day>=since),
    'avg_moves', (select round(avg(moves)::numeric,1) from sea_games where day>=since),
    'avg_secs', (select round(avg(secs)) from sea_games where day>=since),
    'pow_on', (select count(*) from sea_games where day>=since and pow),
    'by_mode', (select coalesce(json_object_agg(mode,n),'{}'::json) from (select mode,count(*) n from sea_games where day>=since group by mode) x),
    'levels', (select coalesce(json_agg(x order by x.level),'[]'::json) from (
        select level, count(*) games, count(*) filter(where result='win') wins, count(*) filter(where result='lose') losses,
               count(*) filter(where result='draw') draws
        from sea_games where day>=since and mode='ai' group by level) x),
    'two_p', (select json_build_object('p1',count(*) filter(where result='p1'),'p2',count(*) filter(where result='p2'),'draw',count(*) filter(where result='draw'))
        from sea_games where day>=since and mode='2p'),
    'powers', (select json_build_object('bomb',coalesce(sum(bombs),0),'radar',coalesce(sum(radars),0),'extra',coalesce(sum(extras),0))
        from sea_games where day>=since and pow),
    'chars', (select coalesce(json_agg(x order by x.games desc),'[]'::json) from (
        select ch1 ch, count(*) games, count(*) filter(where result in ('win','p1')) wins
        from sea_games where day>=since and ch1 is not null group by ch1) x),
    'daily', (select coalesce(json_agg(x order by x.day),'[]'::json) from (
        select d::date as day, (select count(*) from sea_games g where g.day=d::date) games
        from generate_series(greatest(since,(now() at time zone 'utc')::date-89),(now() at time zone 'utc')::date,interval '1 day') d) x),
    'countries', (select coalesce(json_agg(x order by x.visitors desc, x.country),'[]'::json) from (
        select country, count(distinct vid) visitors, bool_or(src='lang') guessed from sea_visits where day>=since group by country) x)
  );
end $$;
revoke all on function public.sea_admin_stats(int) from public;
grant execute on function public.sea_admin_stats(int) to authenticated;
