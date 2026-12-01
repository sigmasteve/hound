-- 0308: what Health knows about a workout, beyond its name, miles and
-- minutes (Steve, Dec 2026: is there a way to tell a Peloton tread
-- bootcamp from a bike one? Both come to Health as "Cross Training" with
-- miles, and the steps during it depend on whether a watch was on).
--
-- A diagnostic. For the last 3 days' workouts with miles, and the mixed
-- kinds (Cross Training, HIIT, Other), the phone saves what Health has
-- (health/workoutSignals.ts) in workout_history.signals:
--   iPhone:  type / type_name, app, bundle, device, minutes,
--            total_distance, total_energy, stats {Type: {sum, avg, max}}
--            (only the types Hound may read), metadata, activities, events
--   Android: type, title, notes, origin, minutes, segments [{type, min}]
--            (Health Connect's segment types include treadmill running and
--            stationary biking), laps, route
-- Nothing in Hound reads it yet. Only its owner and admins can see it
-- (workout_history's policies). Under 16 KB a workout.
--
-- To compare (the SQL Editor):
--   select w.occurred_at, w.name, w.app, w.distance_mi, w.duration_min,
--          w.signals -> 'total_distance' as total_distance,
--          w.signals -> 'stats' as stats,
--          w.signals -> 'metadata' as metadata,
--          w.signals -> 'activities' as activities,
--          w.signals -> 'segments' as segments
--   from public.workout_history w
--   join public.profiles p on p.id = w.user_id
--   where p.username ilike 'nicknack71' and w.signals is not null
--   order by w.occurred_at desc;
--
-- Run this once, after 0307, in the SQL Editor.

alter table public.workout_history add column if not exists signals jsonb;
alter table public.workout_history drop constraint if exists workout_history_signals_size;
alter table public.workout_history add constraint workout_history_signals_size
  check (signals is null or (jsonb_typeof(signals) = 'object' and pg_column_size(signals) < 16384));
