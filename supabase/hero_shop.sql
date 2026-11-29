-- RPS Rivals: HERO SHOP (v1.24.0). The six original heroes are free; new heroes are bought with EITHER blue OR pink crystals.
--   ironclad 600 blue or 10 pink · skyforge 650 blue or 12 pink · voidwalker 750 blue or 15 pink
-- Price + balance are checked here, never in the browser. Owned heroes are stored in sd_player_profiles.unlocked_characters (already existed).
-- Keep keys/prices in sync with HERO_SHOP in index.html. Only sd_* objects. Safe to re-run.

create or replace function public.sd_hero_price(p_hero text)
returns table(blue int, pink int) language sql immutable set search_path = '' as $$
 select v.blue, v.pink from (values ('ironclad',600,10),('skyforge',650,12),('voidwalker',750,15)) as v(k, blue, pink) where v.k = p_hero;
$$;
revoke all on function public.sd_hero_price(text) from public, anon, authenticated;

create or replace function public.sd_unlock_hero(p_hero text, p_pink boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v record; p public.sd_player_profiles%rowtype;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into v from public.sd_hero_price(p_hero);
 if not found then raise exception 'Unknown hero'; end if;
 select * into p from public.sd_player_profiles where id = auth.uid() for update;
 if not found then raise exception 'Profile missing'; end if;
 if not (p_hero = any(p.unlocked_characters)) then
  if p_pink then
   if p.pink_crystals < v.pink then raise exception 'Not enough pink crystals'; end if;
   update public.sd_player_profiles set pink_crystals = pink_crystals - v.pink where id = auth.uid();
  else
   if p.crystals < v.blue then raise exception 'Not enough crystals'; end if;
   update public.sd_player_profiles set crystals = crystals - v.blue where id = auth.uid();
  end if;
  update public.sd_player_profiles set unlocked_characters = array_append(unlocked_characters, p_hero) where id = auth.uid();
 end if;
 select * into p from public.sd_player_profiles where id = auth.uid();
 return jsonb_build_object('unlocked_characters', p.unlocked_characters, 'crystals', p.crystals, 'pink_crystals', p.pink_crystals);
end;
$$;
revoke all on function public.sd_unlock_hero(text, boolean) from public, anon;
grant execute on function public.sd_unlock_hero(text, boolean) to authenticated;
