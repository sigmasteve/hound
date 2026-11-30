-- 0294: a bootcamp counts toward the strength goal (Steve, Nov 2026: his
-- Peloton bootcamp had over 25 minutes of weights). Cross Training
-- (Peloton's bootcamps, 0293) joins strength light and heavy in the
-- week's strength days. A day counts once, so the same session from two
-- apps (0293) still makes one strength day.
--
-- Run this once, after 0293, in the SQL Editor.

create or replace function public.move_strength_days(p_user uuid, p_monday date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(distinct (w.occurred_at at time zone public.workout_log_tz(p_user))::date)::int
  from public.workout_history w
  where w.user_id = p_user
    and coalesce(w.move_activity, public.move_activity_for(w.name)) in ('strength_light', 'strength_heavy', 'cross_training')
    and (w.occurred_at at time zone public.workout_log_tz(p_user))::date between p_monday and p_monday + 6;
$$;
revoke execute on function public.move_strength_days(uuid, date) from public, anon, authenticated;

-- To undo: move_strength_days as in 0270 (without 'cross_training').
