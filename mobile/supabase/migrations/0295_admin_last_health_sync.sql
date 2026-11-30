-- 0295: Admin's "Last health sync" is the last time the phone sent Health
-- data at all (Steve, Nov 2026: an early tester with no running challenge
-- showed "6w ago" though his steps and Peloton workouts were coming in
-- every day). It was only the last day synced into a challenge; now it's
-- the latest of today's steps saved (daily_step_totals), a workout saved
-- (workout_history, not hand logs or Hound's own sessions) and a
-- challenge's day (progress_snapshots).
--
-- daily_step_totals.updated_at was only set when a day's row was first
-- written; it now moves with every save.
--
-- Run this once, after 0294, in the SQL Editor.

create or replace function public.daily_step_totals_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.daily_step_totals_touch() from public, anon, authenticated;

drop trigger if exists daily_step_totals_touch on public.daily_step_totals;
create trigger daily_step_totals_touch
  before update on public.daily_step_totals
  for each row execute procedure public.daily_step_totals_touch();

create or replace function public.admin_user_overview(target_user_id uuid)
returns table (active_challenges_count bigint, last_health_sync_at timestamptz, banned_until timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;

  return query
  select
    (
      select count(*)
      from public.challenge_participants cp
      join public.challenges c on c.id = cp.challenge_id
      where cp.user_id = target_user_id and c.ends_at > now()
    ),
    greatest(
      (select max(ps.recorded_at) from public.progress_snapshots ps where ps.user_id = target_user_id),
      (select max(d.updated_at) from public.daily_step_totals d where d.user_id = target_user_id),
      (select max(w.synced_at) from public.workout_history w
        where w.user_id = target_user_id and w.source not in ('manual', 'hound'))
    ),
    (
      select u.banned_until from auth.users u where u.id = target_user_id
    );
end;
$$;

-- To undo: admin_user_overview as in 0032 (progress_snapshots only);
--   drop trigger daily_step_totals_touch on public.daily_step_totals;
--   drop function public.daily_step_totals_touch();
