-- 0427: Record on the Apple Watch (1.4.1; Steve, Dec 2026: "can my workouts
-- initiated from Hound, show up on my watch?").
--
-- A walk, run, hike or ride started on the watch is a watch workout saved to
-- Health by Hound's watch app (targets/watch/WorkoutRecorder.swift). The
-- phone reads it from Health like any other and labels it by the app's
-- bundle (`appLabel` in src/health/dedupeWorkouts.ts), so it arrives in
-- workout_history with app 'Hound on Apple Watch' and counts as every watch
-- workout does. Nothing new is stored; this is only Admin's read.
--
--   admin_watch_record_overview()   Admin → Fitness → Record & reps.

create or replace function public.admin_watch_record_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with w as (
      select h.user_id, h.name, h.occurred_at, h.distance_mi, h.duration_min
      from public.workout_history h
      where h.app = 'Hound on Apple Watch'
        and not public.is_test_account(h.user_id)
    )
    select jsonb_build_object(
      'workouts_7d', (select count(*) from w where w.occurred_at >= since),
      'people_7d', (select count(distinct w.user_id) from w where w.occurred_at >= since),
      'miles_7d', (select coalesce(round(sum(w.distance_mi), 1), 0) from w where w.occurred_at >= since),
      'minutes_7d', (select coalesce(sum(w.duration_min), 0) from w where w.occurred_at >= since),
      'workouts', (select count(*) from w),
      'people', (select count(distinct w.user_id) from w),
      'by_kind_7d', coalesce((
        select jsonb_object_agg(k.name, k.n)
        from (select w.name, count(*) as n from w where w.occurred_at >= since group by w.name) k), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_watch_record_overview() from public, anon;
grant execute on function public.admin_watch_record_overview() to authenticated;
