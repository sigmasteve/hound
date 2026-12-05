-- 0320: Hound's own recordings on Move (Steve, Dec 2026: "If I do a workout
-- using Hound, it should at least appear in the Move section", and "it
-- should look different"). Move's list leaves out walks, runs and hikes
-- that earned nothing on top of their steps, so a walk recorded in Hound
-- didn't show at all. my_recordings gives the day's finished recordings
-- (0317) with their route, so Move shows each as its own card: the map,
-- the miles, the time and pace, the steps, and whether it went to Health.
--
-- Run this once, after 0319, in the SQL Editor.

create or replace function public.my_recordings(p_local_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  tz text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  tz := public.workout_log_tz(me);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'source_id', s.source_id,
      'kind', r.kind,
      'started_at', s.started_at,
      'finished_at', s.finished_at,
      'minutes', s.minutes,
      'distance_mi', r.distance_mi,
      'climb_ft', r.climb_ft,
      'steps', r.steps,
      'pts', s.pts,
      'health_saved', r.health_saved,
      'points', r.points
    ) order by s.started_at desc)
    from public.move_sessions s
    join public.move_routes r on r.session_id = s.id
    where s.user_id = me and s.finished_at is not null and not s.cancelled
      and (s.started_at at time zone tz)::date = coalesce(p_local_date, (now() at time zone tz)::date)
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.my_recordings(date) from public, anon;
grant execute on function public.my_recordings(date) to authenticated;

-- To undo: drop function public.my_recordings(date);
