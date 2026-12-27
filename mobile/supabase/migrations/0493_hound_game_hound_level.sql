-- 0493: the hound game reads the player's Hound level (Steve, Dec 2026, in
-- the game's project: Tracker, level 5, opens moving the doghouse; the rest of
-- the game's ladder is its own).
--
--   hg_hello(p_version) (0486) also returns
--     hound_level   the Hound level, from XP as Hound shows it (level_for_xp)
--     rank          the rank's id, as the app's ranks.ts: 'pup' (0-4),
--                   'tracker' (5), 'hunter' (10), 'alpha' (15), 'legend' (20).
--                   Never null: below Tracker is 'pup'.
--
-- Only the picture of the park depends on it, so nothing on the server checks
-- what's built against it.
--
-- Run this once, after 0492, in the SQL Editor.

create or replace function public.hg_rank(p_level int)
returns text
language sql
immutable
as $$
  select case when p_level >= 20 then 'legend' when p_level >= 15 then 'alpha'
              when p_level >= 10 then 'hunter' when p_level >= 5 then 'tracker' else 'pup' end;
$$;
revoke execute on function public.hg_rank(int) from public, anon, authenticated;

create or replace function public.hg_hello(p_version text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_name text;
  v_made boolean;
  v_named boolean;
  v_level int;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  -- Made here: a new account the Hound app has never opened with.
  insert into game.players as g (user_id, version, made_here)
  select p.id, left(p_version, 40), p.created_at > now() - interval '1 hour' and p.last_active_at is null
  from public.profiles p where p.id = me
  on conflict (user_id) do update set last_at = now(), version = coalesce(excluded.version, g.version)
  returning g.made_here into v_made;
  select k.name into v_name from public.kennels k where k.user_id = me;
  v_level := public.level_for_xp(coalesce((select p.xp_total from public.profiles p where p.id = me), 0));
  v_named := exists (select 1 from public.hound_intros i where i.user_id = me and i.named_at is not null);
  return jsonb_build_object(
    'made_here', coalesce(v_made, false),
    'hound', coalesce(v_name, 'Scout'),
    -- Still the name every hound starts with, and never asked.
    'ask_name', coalesce(v_name, 'Scout') = 'Scout' and not v_named,
    'hound_level', v_level,
    'rank', public.hg_rank(v_level));
end;
$$;
revoke execute on function public.hg_hello(text) from public, anon;
grant execute on function public.hg_hello(text) to authenticated;
