-- 0502: a win in a deeper room of a battle puzzle pays battle points (the
-- game's project, Dec 2026; Steve: "yes" to rooms 2 and 3 below Old Bristle
-- earning battle points within the same 60 a day).
--
-- After the first room of a battle puzzle, a player can go down to rooms 2
-- and 3. The round's score stays the first room's, so a deeper win is no
-- round of its own and never reached Hound. Now the game sends it:
--
--   hg_deeper(p_level, p_run, p_room, p_day) -> hg_valley(p_day)
--
-- p_level a puzzle with the battle switch on, p_run the deeper win's own id
-- (sent twice, it counts once), p_room 2 or 3, p_day as hg_submit_score's.
-- It pays battle points as a won round does (0499's hg_valley_award 'battle':
-- battle_pts while the day's battle points are under battle_cap, then
-- battle_after), in the same daily limit and with the same Hound XP (under
-- battle_xp). No score, no board, no Paw Coins. Its row is kind 'battle' with
-- ref 'deep:<level>:<room>:<run>', so nothing else changes and the cap sums
-- it with the rounds.
--
-- Refused, with "Send the won round first.", until the player has a won round
-- of that puzzle that day (today's or Free play), and a room counts once a
-- won round: the third room 2 of a day needs a third won round. A phone can
-- go down before it has sent the first room's win, so the game sends the
-- deeper win again later; a refusal keeps nothing, so the run counts then.
--
-- hg_valley's battle block gains deeper: true (the game adds no deeper
-- points and calls nothing without it). Admin's Valley part counts deeper
-- wins this week apart from the rounds.
--
-- Run this once, after 0501, in the SQL Editor.

create or replace function public.hg_deeper(p_level text, p_run uuid, p_room int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_level text := lower(trim(p_level));
  wins int;
  done int;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null then
    raise exception 'A deeper win needs its own id.';
  end if;
  if p_room is null or p_room not in (2, 3) then
    raise exception 'Only rooms 2 and 3 are deeper.';
  end if;
  if not exists (select 1 from game.levels l where l.id = v_level and l.battle and l.enabled) then
    raise exception 'That puzzle isn''t a battle.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
  -- Already counted: answer as before.
  if exists (select 1 from game.valley_points v
             where v.user_id = me and v.kind = 'battle'
               and v.ref = 'deep:' || v_level || ':' || p_room || ':' || p_run::text) then
    return public.hg_valley_json(me, d);
  end if;
  select count(*)::int into wins from game.scores s
   where s.user_id = me and s.level_id = v_level and s.day = d and s.won;
  select count(*)::int into done from game.valley_points v
   where v.user_id = me and v.kind = 'battle' and v.day = d
     and v.ref like 'deep:' || v_level || ':' || p_room || ':%';
  if wins <= done then
    raise exception 'Send the won round first.';
  end if;
  perform public.hg_valley_award(me, 'battle', 'deep:' || v_level || ':' || p_room || ':' || p_run::text, d);
  return public.hg_valley_json(me, d);
end;
$$;
revoke execute on function public.hg_deeper(text, uuid, int, date) from public, anon;
grant execute on function public.hg_deeper(text, uuid, int, date) to authenticated;

-- hg_valley_json (0499) with deeper in the battle block.
create or replace function public.hg_valley_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with c as (select * from game.valley_config),
       p as (select public.hg_valley_points(p_user) as pts, public.hg_valley_lift(p_user) as lift),
       l as (select public.hg_valley_level_for(p.pts + p.lift) as lvl from p)
  select jsonb_build_object(
    'curve', 2,
    'level', l.lvl,
    'points', p.pts,
    'lift', p.lift,
    'level_at', public.hg_valley_at(l.lvl),
    'next_at', public.hg_valley_at(l.lvl + 1),
    'today', jsonb_build_object(
      'daily', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('keepsake', 'daily_win', 'free_win')),
      'daily_cap', c.daily_cap,
      'marks', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build')),
      'marks_cap', c.marks_cap,
      'battle', (select coalesce(sum(v.pts), 0) from game.valley_points v
                 where v.user_id = p_user and v.day = p_day and v.kind = 'battle')),
    'battle', jsonb_build_object(
      'pts', c.battle_pts,
      'cap', c.battle_cap,
      'after', c.battle_after,
      'deeper', true,
      'ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g
              where g.battle and g.enabled)),
    'xp_on', c.xp_enabled,
    'xp_per_level', c.xp_per_level,
    'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  from c, p, l;
$$;
revoke execute on function public.hg_valley_json(uuid, date) from public, anon, authenticated;

-- admin_hg_valley_overview (0499): battle rounds without the deeper wins, and
-- the deeper wins (and the people who won them) this week.
create or replace function public.admin_hg_valley_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         lv as (select v.user_id, max(v.level) as level from game.valley_levels v join real r on r.id = v.user_id group by v.user_id),
         bt as (select v.*, v.ref like 'deep:%' as deep from game.valley_points v join real r on r.id = v.user_id
                where v.kind = 'battle' and v.at > now() - interval '7 days')
    select to_jsonb(c) - 'id' - 'updated_at' - 'lifted_at' || jsonb_build_object(
      'curve', 2,
      'players_with_level', (select count(*) from lv),
      'top_level', (select coalesce(max(lv.level), 0) from lv),
      'avg_level', (select round(coalesce(avg(lv.level), 0), 1) from lv),
      'lifted', (select count(*) from game.valley_lift l join real r on r.id = l.user_id),
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id),
      'xp_sent_7d', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id
                     where v.at > now() - interval '7 days'),
      'people_sent_7d', (select count(distinct v.user_id) from game.valley_levels v join real r on r.id = v.user_id
                         where v.xp > 0 and v.at > now() - interval '7 days'),
      'held_levels', (select count(*) from game.valley_levels v join real r on r.id = v.user_id where v.by_battle),
      'battle_7d', (select coalesce(sum(bt.pts), 0) from bt),
      'battle_rounds_7d', (select count(*) from bt where not bt.deep),
      'battle_people_7d', (select count(distinct bt.user_id) from bt),
      'deeper_7d', (select count(*) from bt where bt.deep),
      'deeper_room3_7d', (select count(*) from bt where bt.deep and bt.ref like 'deep:%:3:%'),
      'deeper_pts_7d', (select coalesce(sum(bt.pts), 0) from bt where bt.deep),
      'deeper_people_7d', (select count(distinct bt.user_id) from bt where bt.deep),
      'battle_ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g where g.battle),
      'points_7d', (select coalesce(jsonb_object_agg(k.kind, k.pts), '{}'::jsonb)
                    from (select v.kind, sum(v.pts) as pts from game.valley_points v join real r on r.id = v.user_id
                          where v.at > now() - interval '7 days' group by v.kind) k),
      'ids', (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'id', i.id, 'enabled', i.enabled) order by i.kind, i.id), '[]'::jsonb)
              from game.valley_ids i))
    from game.valley_config c);
end;
$$;
revoke execute on function public.admin_hg_valley_overview() from public, anon;
grant execute on function public.admin_hg_valley_overview() to authenticated;
