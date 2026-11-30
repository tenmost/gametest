-- v1.52.0 (Dainis, Nov 2026): the six old code-built arenas (nebula, atlantis, desert, pirate, dragon, celestial)
-- were removed from the game. Only the six painted arenas remain. Checked before: nobody owned a removed arena
-- and nobody had claimed invite reward tier 3 (which used to give the Celestial Palace arena).

-- 1) ranked matchmaking picks a random arena from the six only
create or replace function public.sd_ranked_find()
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid(); me public.sd_ranked_queue%rowtype; c public.sd_ranked_queue%rowtype;
        v_room text; v_map text; v_day timestamptz := ((now() at time zone 'UTC')::date)::timestamp at time zone 'UTC';
        maps text[] := array['temple','city','ice','lava','jungle','factory'];
begin
 if uid is null then raise exception 'Sign in required'; end if;
 if not exists (select 1 from public.sd_player_profiles where id = uid) then raise exception 'Profile required'; end if;
 delete from public.sd_ranked_queue where (room is null and seen_at < now() - interval '15 seconds') or (room is not null and matched_at < now() - interval '2 minutes');
 select * into me from public.sd_ranked_queue where user_id = uid for update;
 if found and me.room is not null then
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
$function$;

-- 2) only the six arenas can be unlocked (all paid with blue crystals)
create or replace function public.sd_unlock_map(p_map text)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_price int; v_prof public.sd_player_profiles%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 v_price := case p_map when 'temple' then 0 when 'city' then 0 when 'ice' then 0 when 'jungle' then 35
                       when 'lava' then 75 when 'factory' then 100 else null end;
 if v_price is null then raise exception 'Unknown arena'; end if;
 select * into v_prof from public.sd_player_profiles where id = auth.uid() for update;
 if not found then raise exception 'Profile missing'; end if;
 if not (p_map = any(v_prof.unlocked_maps)) then
   if v_prof.crystals < v_price then raise exception 'Not enough crystals'; end if;
   update public.sd_player_profiles set crystals = crystals - v_price, unlocked_maps = array_append(unlocked_maps, p_map)
    where id = auth.uid() returning * into v_prof;
 end if;
 return jsonb_build_object('crystals', v_prof.crystals, 'pink_crystals', v_prof.pink_crystals, 'unlocked_maps', v_prof.unlocked_maps);
end;
$function$;

-- 3) invite reward tier 3 (10 friends): 12 pink crystals instead of the removed Celestial Palace arena
create or replace function public.sd_invite_tiers()
 returns table(tier smallint, need integer, kind text, item text, alt_blue integer, alt_pink integer)
 language sql immutable set search_path to ''
as $function$
 values (1::smallint, 3, 'avatar', 'galaxy', 300, 0), (2::smallint, 5, 'skin', 'prism', 0, 15), (3::smallint, 10, 'pink', 'p12', 0, 12);
$function$;

create or replace function public.sd_invite_claim(p_tier integer)
 returns jsonb language plpgsql security definer set search_path to ''
as $function$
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
 -- 'pink' rewards are plain crystals: paid through the alt_* amounts
 v_owned := case t.kind when 'avatar' then t.item = any (coalesce(p.unlocked_avatars, '{}'))
                        when 'skin' then t.item = any (coalesce(p.unlocked_card_skins, '{}'))
                        when 'pink' then true
                        else t.item = any (coalesce(p.unlocked_maps, '{}')) end;
 if v_owned then
   update public.sd_player_profiles set crystals = crystals + t.alt_blue, pink_crystals = coalesce(pink_crystals, 0) + t.alt_pink where id = uid;
 elsif t.kind = 'avatar' then update public.sd_player_profiles set unlocked_avatars = array_append(coalesce(unlocked_avatars, '{}'), t.item) where id = uid;
 elsif t.kind = 'skin' then update public.sd_player_profiles set unlocked_card_skins = array_append(coalesce(unlocked_card_skins, '{}'), t.item) where id = uid;
 else update public.sd_player_profiles set unlocked_maps = array_append(coalesce(unlocked_maps, '{}'), t.item) where id = uid;
 end if;
 return public.sd_my_invites() || jsonb_build_object('got', t.kind, 'item', t.item, 'owned', v_owned, 'blue', case when v_owned then t.alt_blue else 0 end, 'pink', case when v_owned then t.alt_pink else 0 end);
end $function$;
