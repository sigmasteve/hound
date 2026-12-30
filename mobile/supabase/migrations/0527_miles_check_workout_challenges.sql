-- 0526's miles check cut real miles (Steve, Dec 30 2026: enerJeanne in
-- December 100 Mile Target, Dec 4-10 cut to 0 with "0 steps"). A miles
-- challenge that counts logged workouts (a miles Distance or Tag, a Journey,
-- a workout Hunt, unless it counts every mile, distance_source 'all') takes
-- its miles from the phone's Health workouts and writes steps 0
-- (deviceSync.ts), and Hound's workout_history only has the workouts synced
-- since someone joined, so steps + saved workouts explained nothing. The
-- check now applies only where the phone sends the day's steps with its
-- miles (distance_source 'all': the phone's daily distance, where Google
-- Review's miles came from), and every cut day in the others is put back.
-- And a day with no steps on file is never cut: it counts what was sent and
-- goes on Admin's list as 'nosteps' for Steve to decide (his rule after this:
-- missing data is flagged, never treated as fake).

alter table public.miles_flags drop constraint if exists miles_flags_kind_check;
alter table public.miles_flags add constraint miles_flags_kind_check check (kind in ('cut', 'big', 'nosteps'));

-- Whether a challenge's saved miles come with the day's steps.
create or replace function public.miles_check_applies(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select coalesce(c.distance_source, '') = 'all'
        or not (
          (c.kind::text = 'hunt' and c.scoring_method::text in ('gps_distance', 'any_workout'))
          or (c.kind::text in ('distance', 'tag') and c.distance_goal_unit = 'miles')
          or c.kind::text = 'journey')
      from public.challenges c where c.id = p_challenge), true);
$$;
revoke execute on function public.miles_check_applies(uuid) from public, anon, authenticated;

create or replace function public.progress_snapshots_miles_check()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  cfg public.miles_check_config%rowtype;
  hand numeric := coalesce(new.hand_mi, 0);
  phone numeric := greatest(0, coalesce(new.distance_mi, 0) - coalesce(new.hand_mi, 0));
  old_phone numeric;
  forced boolean := coalesce(current_setting('hound.miles_recheck', true), '') = '1';
  sent numeric;
  steps_n integer;
  steps_mi numeric;
  work_mi numeric := 0;
  counted numeric;
begin
  -- An upsert whose day is already saved: its update does the work.
  if tg_op = 'INSERT' and exists (
    select 1 from public.progress_snapshots p
    where p.challenge_id = new.challenge_id and p.user_id = new.user_id and p.day = new.day
  ) then
    return new;
  end if;

  if tg_op = 'UPDATE' and not forced then
    old_phone := greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0));
    -- Steps, hand miles or a touch: the phone's miles didn't change.
    if phone = old_phone then
      return new;
    end if;
    -- The phone sending the miles it sent before: the day stays as checked.
    if old.sent_mi is not null and phone = old.sent_mi then
      new.raw_distance_mi := old_phone;
      new.distance_mi := least(150, old_phone + hand);
      return new;
    end if;
  end if;

  select * into cfg from public.miles_check_config;
  sent := case when forced and tg_op = 'UPDATE' then coalesce(old.sent_mi, phone) else phone end;
  -- A challenge whose miles are the phone's workouts sends no steps
  -- (deviceSync.ts writes steps 0), so steps can't explain them: counted
  -- as sent, as before 0526.
  if not public.miles_check_applies(new.challenge_id) then
    new.sent_mi := sent;
    new.raw_distance_mi := sent;
    new.distance_mi := least(150, sent + hand);
    return new;
  end if;
  if not coalesce(cfg.enabled, false) or sent = 0 then
    new.sent_mi := sent;
    return new;
  end if;

  steps_n := coalesce(new.raw_steps, new.steps, 0);
  steps_mi := steps_n::numeric / cfg.steps_per_mile;
  if new.miles_rule = 'all' or sent <= steps_mi or (steps_n = 0 and new.miles_rule is null) then
    counted := sent;
  elsif new.miles_rule = 'steps' then
    counted := round(steps_mi, 2);
  else
    work_mi := public.miles_workout_mi(new.user_id, new.day);
    counted := round(least(sent, steps_mi + work_mi), 2);
  end if;

  new.sent_mi := sent;
  new.raw_distance_mi := counted;
  new.distance_mi := least(150, counted + hand);

  if new.miles_rule is null and (counted < sent - 0.05 or counted > cfg.flag_mi or steps_n = 0) then
    insert into public.miles_flags as f (challenge_id, user_id, day, kind, sent_mi, steps, steps_mi, workout_mi, counted_mi)
      values (new.challenge_id, new.user_id, new.day, case when counted < sent - 0.05 then 'cut' when steps_n = 0 then 'nosteps' else 'big' end,
              sent, steps_n, round(steps_mi, 2), round(work_mi, 2), counted)
    on conflict (challenge_id, user_id, day) do update
      set kind = excluded.kind, sent_mi = excluded.sent_mi, steps = excluded.steps, steps_mi = excluded.steps_mi,
          workout_mi = excluded.workout_mi, counted_mi = excluded.counted_mi, updated_at = now(),
          decided = null, decided_by = null, decided_at = null
      where (f.kind, f.sent_mi, f.steps, f.counted_mi, f.decided) is distinct from
            (excluded.kind, excluded.sent_mi, excluded.steps, excluded.counted_mi, null::text);
  elsif new.miles_rule is null and tg_op = 'UPDATE'
        and (coalesce(old.sent_mi, 0) > greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0)) + 0.05
             or greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0)) > cfg.flag_mi) then
    -- It was on the list and no longer needs to be (a workout arrived).
    delete from public.miles_flags f
      where f.challenge_id = new.challenge_id and f.user_id = new.user_id and f.day = new.day and f.decided is null;
  end if;
  return new;
end;
$$;
revoke execute on function public.progress_snapshots_miles_check() from public, anon, authenticated;

-- Put back every day cut in a challenge the check no longer applies to,
-- and take its days off Admin's list (a decision made there too).
do $$
begin
  perform set_config('hound.miles_recheck', '1', true);
  update public.progress_snapshots ps set miles_rule = null
    where ps.sent_mi is not null
      and (ps.sent_mi > coalesce(ps.raw_distance_mi, 0) + 0.005 or ps.miles_rule is not null)
      and not public.miles_check_applies(ps.challenge_id);
  -- Days cut with no steps on file: counted as sent and listed as 'nosteps'
  -- (a decision Admin already made on one stays).
  update public.progress_snapshots ps set sent_mi = ps.sent_mi
    where ps.sent_mi is not null and ps.miles_rule is null
      and ps.sent_mi > coalesce(ps.raw_distance_mi, 0) + 0.005
      and coalesce(ps.raw_steps, ps.steps, 0) = 0;
  perform set_config('hound.miles_recheck', '', true);
  delete from public.miles_flags f where not public.miles_check_applies(f.challenge_id);
end $$;
