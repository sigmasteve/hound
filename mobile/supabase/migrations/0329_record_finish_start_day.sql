-- 0329: a recording that crosses midnight keeps its Move points.
--
-- move_record_finish (0317) saves the workout on the day it started
-- (workout_history.occurred_at = the session's start) but looked its points
-- up under today's date, so a ride started before midnight and finished
-- after came back with 0 (and its session kept 0), though the ride itself
-- still counted on its first day. Found by test 194 running just after
-- midnight UTC (Dec 2026). The lookup now uses the day it started.
--
-- Run this once, after 0328, in the SQL Editor.

create or replace function public.move_record_finish(
  p_id uuid, p_minutes int, p_distance_mi numeric, p_climb_ft int, p_steps int,
  p_route jsonb, p_health_saved boolean, p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.move_sessions;
  elapsed int;
  m int;
  act text;
  v_name text;
  sid text;
  mi numeric;
  top_mph numeric;
  got int;
  pts_steps int;
begin
  select * into s from public.move_sessions x where x.id = p_id and x.user_id = me for update;
  if s.id is null then
    raise exception 'That recording isn''t yours.';
  end if;
  if s.kind not in ('walk', 'run', 'hike', 'ride') then
    raise exception 'That isn''t a recording.';
  end if;
  if s.finished_at is not null or s.cancelled then
    raise exception 'That recording is closed.';
  end if;
  elapsed := ceil(extract(epoch from (now() - s.started_at)) / 60.0)::int;
  if elapsed > 720 then
    update public.move_sessions set cancelled = true where id = s.id;
    raise exception 'That recording ran over 12 hours, so it wasn''t saved.';
  end if;
  m := least(greatest(coalesce(p_minutes, elapsed), 1), greatest(elapsed, 1));
  -- Miles no faster than the activity allows over the moving time (a GPS
  -- jump can't win a challenge).
  top_mph := case s.kind when 'walk' then 6 when 'hike' then 6 when 'run' then 15 else 35 end;
  mi := round(least(greatest(coalesce(p_distance_mi, 0), 0), top_mph * m / 60.0)::numeric, 2);
  act := case when s.kind = 'ride' then 'cycling' else 'steps' end;
  v_name := case s.kind when 'walk' then 'Walking' when 'run' then 'Running' when 'hike' then 'Hiking' else 'Cycling' end;
  sid := 'hound:' || s.id::text;

  insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, logged_min, distance_mi, move_activity, move_rate, steps_during, app)
    values (me, sid, v_name, s.started_at, 'hound', m, m, mi, act, public.move_rate_of(act),
            case when s.kind = 'ride' then null else greatest(coalesce(p_steps, 0), 0) end, 'Hound');

  insert into public.move_routes (session_id, user_id, kind, distance_mi, climb_ft, steps, points, health_saved)
    values (s.id, me, s.kind, mi, greatest(coalesce(p_climb_ft, 0), 0),
            case when s.kind = 'ride' then null else greatest(coalesce(p_steps, 0), 0) end,
            case when jsonb_typeof(p_route) = 'array' and jsonb_array_length(p_route) <= 500 then p_route else '[]'::jsonb end,
            coalesce(p_health_saved, false));

  -- The workout is the day it started (occurred_at), so look there: a ride
  -- across midnight read today's and got 0 (0329).
  select i.pts into got from public.move_day_items(me, (s.started_at at time zone public.workout_log_tz(me))::date) i where i.source_id = sid;
  update public.move_sessions set finished_at = now(), minutes = m, activity = act, source_id = sid, pts = coalesce(got, 0) where id = s.id;
  -- A walk, run or hike's Move points are its steps (1 a step).
  pts_steps := case when s.kind = 'ride' then coalesce(got, 0) else greatest(coalesce(p_steps, 0), 0) end;
  return jsonb_build_object(
    'minutes', m, 'distance_mi', mi, 'pts', pts_steps, 'activity', act,
    'today', public.move_points_day(me, (now() at time zone public.workout_log_tz(me))::date));
end;
$$;
revoke execute on function public.move_record_finish(uuid, int, numeric, int, int, jsonb, boolean, date) from public, anon;
grant execute on function public.move_record_finish(uuid, int, numeric, int, int, jsonb, boolean, date) to authenticated;
