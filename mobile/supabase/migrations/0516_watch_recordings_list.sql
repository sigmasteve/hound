-- 0516: Watch recordings in Your walks & rides (1.4.1; Steve, Dec 2026:
-- "Recorded on my watch 0.11 miles but it's not in my app").
--
-- A walk, run, hike or ride recorded on Hound's Apple Watch app is saved to
-- Apple Health only. The phone reads it back like any watch workout
-- (workout_history, app 'Hound on Apple Watch'), and Move counts it from
-- there. Your walks & rides (0320/0321) and the friends' feed (0433) read
-- move_sessions + move_routes, which only the phone's own recordings wrote,
-- so the Watch's never showed. The phone now copies each one in
-- (record/watchRecordings.ts) with its route from Health:
--
--   watch_recording_save(...)   upserts the session and route for one of the
--                               caller's Watch workouts. It writes no
--                               workout_history row, so it counts for nothing
--                               itself: the steps and Move points stay the
--                               watch workout's own, shown on the card.
--
-- Run this once, after 0515, in the SQL Editor.

alter table public.move_sessions add column if not exists via text check (via in ('watch'));
create unique index if not exists move_sessions_watch_source on public.move_sessions (user_id, source_id) where via = 'watch';

create or replace function public.watch_recording_save(
  p_source text,
  p_kind text,
  p_started timestamptz,
  p_finished timestamptz,
  p_minutes int,
  p_distance_mi numeric,
  p_climb_ft int,
  p_route jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.workout_history;
  sid uuid;
  m int;
  mi numeric;
  top_mph numeric;
  got int;
  route jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_kind not in ('walk', 'run', 'hike', 'ride') then
    raise exception 'That isn''t a recording.';
  end if;
  -- Only a workout Hound's Watch app recorded, already synced from Health.
  select * into w from public.workout_history h
  where h.user_id = me and h.source_id = p_source and h.app = 'Hound on Apple Watch';
  if w.user_id is null then
    raise exception 'That workout isn''t one of yours from the watch.';
  end if;
  m := greatest(coalesce(w.duration_min, p_minutes, 1), 1);
  top_mph := case p_kind when 'walk' then 6 when 'hike' then 6 when 'run' then 15 else 35 end;
  mi := round(least(greatest(coalesce(nullif(w.distance_mi, 0), p_distance_mi, 0), 0), top_mph * m / 60.0)::numeric, 2);
  route := case when jsonb_typeof(p_route) = 'array' and jsonb_array_length(p_route) <= 500 then p_route else '[]'::jsonb end;
  select i.pts into got from public.move_day_items(me, (w.occurred_at at time zone public.workout_log_tz(me))::date) i
  where i.source_id = p_source;

  insert into public.move_sessions (user_id, kind, ref, started_at, finished_at, minutes, activity, source_id, pts, via)
  values (me, p_kind, p_kind, w.occurred_at,
          coalesce(p_finished, w.occurred_at + make_interval(mins => m)), m,
          case when p_kind = 'ride' then 'cycling' else 'steps' end, p_source, coalesce(got, 0), 'watch')
  on conflict (user_id, source_id) where via = 'watch' do update
    set minutes = excluded.minutes, finished_at = excluded.finished_at, pts = excluded.pts
  returning id into sid;

  insert into public.move_routes (session_id, user_id, kind, distance_mi, climb_ft, steps, points, health_saved)
  values (sid, me, p_kind, mi, case when p_climb_ft >= 0 then p_climb_ft end,
          case when p_kind = 'ride' then null else w.steps_during end, route, true)
  on conflict (session_id) do update
    set distance_mi = excluded.distance_mi, steps = excluded.steps,
        points = case when jsonb_array_length(excluded.points) >= jsonb_array_length(public.move_routes.points)
                      then excluded.points else public.move_routes.points end;
  return sid;
end;
$$;
revoke execute on function public.watch_recording_save(text, text, timestamptz, timestamptz, int, numeric, int, jsonb) from public, anon;
grant execute on function public.watch_recording_save(text, text, timestamptz, timestamptz, int, numeric, int, jsonb) to authenticated;

-- To undo: drop function public.watch_recording_save(text, text, timestamptz, timestamptz, int, numeric, int, jsonb);
--          drop index public.move_sessions_watch_source; alter table public.move_sessions drop column via;
