-- 0302: Steps in the 30-day history too (Steve, Dec 2026: "we should have
-- Steps History, Move Points History, Total History (unless Move Points
-- includes Steps by default)". It doesn't: Move points are workouts and
-- activities only, a workout's own steps taken off, and a Move points
-- challenge counts steps + Move points. So the card has three tabs: Steps,
-- Move points and Total, the two added.)
--
-- Each day now has `steps`: what the phone saved for it (daily_step_totals,
-- null on a day it never synced). Your own card uses the phone's Health
-- numbers for steps and falls back to these; Admin's page for a person
-- uses these.
--
-- Run this once, after 0301, in the SQL Editor.

create or replace function public.move_history_json(p_user uuid, p_today date, p_days int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with d as (
    select g::date as day,
      (select coalesce(sum(i.pts), 0)::int from public.move_day_items(p_user, g::date) i) as pts,
      (select count(*)::int from public.move_day_items(p_user, g::date) i
        where i.kind not in ('dup', 'covered') and coalesce(i.pts, 0) > 0) as workouts,
      (select coalesce(sum(i.minutes), 0)::int from public.move_day_items(p_user, g::date) i
        where i.kind not in ('dup', 'covered') and coalesce(i.pts, 0) > 0) as minutes,
      (select t.steps from public.daily_step_totals t where t.user_id = p_user and t.day = g::date) as steps
    from generate_series(p_today - (greatest(1, least(90, p_days)) - 1), p_today, interval '1 day') g
  )
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'pts', d.pts, 'workouts', d.workouts, 'minutes', d.minutes, 'steps', d.steps) order by d.day) from d), '[]'::jsonb),
    'total', (select coalesce(sum(d.pts), 0) from d),
    'avg', (select coalesce(round(avg(d.pts)), 0) from d where d.day < p_today),
    'best', (select jsonb_build_object('day', d.day, 'pts', d.pts) from d where d.pts > 0 order by d.pts desc, d.day desc limit 1),
    'active_days', (select count(*) from d where d.pts > 0));
$$;
revoke execute on function public.move_history_json(uuid, date, int) from public, anon, authenticated;
