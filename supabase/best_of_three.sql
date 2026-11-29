-- LOBBY v5 (v1.28.0): every match is best of 3 (arenas now rotate per fight, so one arena can't decide the match length).
-- Replaces map_rules.sql's sd_match_start2: fights_to_win is always 2. Only sd_* objects. Safe to re-run.
create or replace function public.sd_match_start2(p_map text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_fw smallint := 2;
begin
 v_id := public.sd_match_start();   -- same checks + closes any active match (counts as a loss if rounds were played)
 update public.sd_cpu_matches set map = left(p_map, 20), fights_to_win = v_fw where id = v_id;
 return jsonb_build_object('id', v_id, 'fw', v_fw);
end;
$$;
