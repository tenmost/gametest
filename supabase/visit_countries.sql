-- Countries of players (v1.27.0, Dainis): admin Statistics shows where people play from.
-- Each browser sends one visit per UTC day: a random browser id (no IP is stored) + the country.
-- Country = Cloudflare's cf-ipcountry header on the request (set by the server, can't be faked
-- by the page); only if that header is missing the browser's own guess (language region) is used.
create table if not exists public.sd_visits(
  day date not null default (now() at time zone 'utc')::date,
  vid text not null,
  country text not null,
  src text not null default 'ip',          -- 'ip' = from the header, 'lang' = browser guess
  user_id uuid,                            -- set when the visitor is logged in
  created_at timestamptz not null default now(),
  primary key(day, vid)
);
alter table public.sd_visits enable row level security;  -- no policies: no direct client access
create index if not exists sd_visits_day on public.sd_visits(day);

create or replace function public.sd_visit(p_vid text, p_guess text default null)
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
  insert into sd_visits(vid,country,src,user_id) values(p_vid,c,s,auth.uid())
  on conflict(day,vid) do update set user_id=coalesce(sd_visits.user_id,excluded.user_id),
    country=case when sd_visits.src='lang' and excluded.src='ip' then excluded.country else sd_visits.country end,
    src=case when sd_visits.src='lang' and excluded.src='ip' then 'ip' else sd_visits.src end;
  return c;
end $$;
revoke all on function public.sd_visit(text,text) from public;
grant execute on function public.sd_visit(text,text) to anon, authenticated;

-- Admins: visitors (browsers), logged-in players and visits per country in the last N days.
create or replace function public.sd_admin_countries(days int default 30)
returns json language plpgsql security definer set search_path=public as $$
declare r json; since date:=(now() at time zone 'utc')::date - greatest(coalesce(days,30),1) + 1;
begin
  if not sd_is_admin() then raise exception 'Admins only'; end if;
  delete from sd_visits where day < (now() at time zone 'utc')::date - 400;  -- keep the table small
  select coalesce(json_agg(x order by x.visitors desc, x.country),'[]'::json) into r from (
    select country, count(distinct vid) visitors, count(distinct user_id) players, count(*) visits,
           bool_or(src='lang') guessed
    from sd_visits where day>=since group by country) x;
  return json_build_object('since',since,'countries',r,
    'total',(select count(distinct vid) from sd_visits where day>=since));
end $$;
revoke all on function public.sd_admin_countries(int) from public;
grant execute on function public.sd_admin_countries(int) to authenticated;

