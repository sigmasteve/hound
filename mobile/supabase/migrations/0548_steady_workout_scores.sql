-- 0548: a finished workout's score stays put (Steve, Jan 2027: a resting heart
-- rate that went from 53 to 54 in the evening took 250 points off two
-- workouts he'd finished, and 5 minutes whose heart rate reached the phone
-- late took off 550). For everyone; the average is for new workouts only.
--   a_workout_history_rest_lock   a workout keeps the resting heart rate it was
--                            first scored against: a later score against another
--                            one is left out (a phone on an older Hound, or a
--                            second phone). Late heart rate against the same
--                            one still counts.
--   move_config.hr_fill_from      from when minutes with no heart rate earn the
--                            workout's own average, not its flat rate, once at
--                            least half of its minutes that weren't walking have
--                            readings. Null turns it off.
--   move_effort_missing_rate(...)   what those minutes earn
--   move_day_items           uses it
-- Run this once, after 0547. Safe before or after the app update.

create or replace function public.workout_history_rest_lock()
returns trigger
language plpgsql
as $$
begin
  -- A number there already (not one out of range, which scored nothing real).
  if jsonb_typeof(old.effort -> 'rest') = 'number' and (old.effort ->> 'rest')::numeric between 30 and 120
     and new.effort is not null and new.effort -> 'rest' is distinct from old.effort -> 'rest' then
    new.effort := old.effort;
  end if;
  return new;
end;
$$;
revoke execute on function public.workout_history_rest_lock() from public, anon, authenticated;
-- Named to run before a_workout_history_unchanged (0408), so a row this puts
-- back as it was writes nothing.
drop trigger if exists a_workout_history_rest_lock on public.workout_history;
create trigger a_workout_history_rest_lock before update on public.workout_history
  for each row when (new.effort is distinct from old.effort)
  execute function public.workout_history_rest_lock();

-- Workouts that start from now on.
alter table public.move_config add column if not exists hr_fill_from timestamptz default now();

-- What a minute with no heart rate earns: the average of the workout's
-- minutes that have one, when they're at least as many; else the flat rate.
create or replace function public.move_effort_missing_rate(p_effort jsonb, p_rate int, p_bands jsonb)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when x.n > 0 and x.n >= coalesce((p_effort ->> 'nohr')::numeric, 0) then round(x.pts / x.n)::int else p_rate end
  from (
    select coalesce(sum(greatest(0, round(e.value::numeric))), 0) as n,
           coalesce(sum(greatest(0, round(e.value::numeric)) * public.move_hr_rate(e.key::int, p_bands)), 0) as pts
    from jsonb_each_text(coalesce(p_effort -> 'idle', '{}'::jsonb)) e
    where e.key ~ '^[0-9]+$' and e.value ~ '^[0-9.]+$'
  ) x;
$$;
revoke execute on function public.move_effort_missing_rate(jsonb, int, jsonb) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.move_day_items(p_user uuid, p_day date)
 RETURNS TABLE(source_id text, name text, source text, activity text, occurred_at timestamp with time zone, minutes integer, counted_min integer, rate integer, pts integer, kind text, steps integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz text := public.workout_log_tz(p_user);
  cap int := coalesce((select c.hand_cap_min from public.move_config c where c.id), 120);
  short_min int := coalesce((select c.short_min from public.move_config c where c.id), 10);
  short_cap int := coalesce((select c.short_cap from public.move_config c where c.id), 100);
  used int := 0;
  w record;
  m int;
  c int;
  s int;
  covered boolean;
  dup text;
  base text;
  fill_from timestamptz := (select c.hr_fill_from from public.move_config c where c.id);
  hr_bands jsonb := (select c.hr_bands from public.move_config c where c.id);
  hr_cardio jsonb := (select c.hr_cardio_bands from public.move_config c where c.id);
  bands jsonb;
begin
  for w in
    select x.*, public.workout_kind_activity(l.kind) as label_activity
    from public.workout_history x
    left join public.workout_labels l on l.user_id = x.user_id and l.source_id = x.source_id
    where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
    order by x.occurred_at, x.source_id
  loop
    m := greatest(coalesce(case when w.source = 'manual' then w.logged_min end, w.duration_min, 0), 0);
    covered := false;
    dup := null;
    if w.source = 'manual' then
      c := least(m, greatest(cap - used, 0));
      used := used + m;
    elsif w.source = 'hound' then
      -- 0470: only the minutes a watch or Health workout covers come off
      -- (it was all of it on a minute's overlap); covered is all of it.
      c := greatest(m - public.move_hound_overlap_min(p_user, w.occurred_at, m), 0);
      covered := m > 0 and c = 0;
    else
      -- 0293: the same session from another app counts once.
      dup := public.move_dup_of(p_user, w.source_id);
      c := case when dup is null then m else 0 end;
    end if;
    source_id := w.source_id;
    name := w.name;
    source := w.source;
    -- 0547: an Other's points come from what Health sent (base); what the
    -- person says it was only changes the activity it's listed under.
    base := coalesce(w.move_activity, public.move_activity_for(w.name));
    activity := case when base = 'other' and w.source not in ('manual', 'hound') then coalesce(w.label_activity, base) else base end;
    occurred_at := w.occurred_at;
    minutes := m;
    counted_min := c;
    rate := coalesce(w.move_rate, public.move_rate_of(base));
    -- Its own steps are already in the day's steps: take them off, in
    -- proportion to the minutes that count, never below 0 (0277).
    s := coalesce(w.steps_during, (select e.phone_steps from public.workout_log_entries e where e.source_id = w.source_id), 0);
    steps := case when m > 0 then round(greatest(s, 0) * c::numeric / m)::int else 0 end;
    if w.source not in ('manual', 'hound') and (base = 'other' or public.move_hr_cardio(base)) and w.effort is not null and m > 0 then
      -- 0280: a workout with no type, scored minute by minute from the
      -- phone's summary: walking minutes earn nothing more (their steps
      -- count), the rest by heart rate above resting, minutes with no
      -- heart rate at the rate.
      -- 0292: a ride the same way, on the cycling levels.
      -- 0548: on workouts from fill_from on, those minutes earn the
      -- workout's own average instead, once at least as many have readings.
      bands := case when base = 'other' then hr_bands else hr_cardio end;
      pts := public.move_effort_pts(w.effort,
        case when w.occurred_at >= fill_from then public.move_effort_missing_rate(w.effort, rate, bands) else rate end, bands);
      -- 0362: a short one (a cooldown after a hard ride, whose heart rate
      -- is still up from the ride) earns a brisk walk's points a minute at
      -- most.
      if m < short_min then
        pts := least(pts, m * short_cap);
      end if;
    elsif w.source = 'hound' and w.rep_pts is not null then
      -- 0373: counted reps earn by the rep, not the minute.
      pts := case when covered or m <= 0 then 0 else greatest(0, round(w.rep_pts * c::numeric / m)::int - steps) end;
    else
      pts := greatest(0, c * rate - steps);
    end if;
    kind := case when w.source = 'manual' then 'hand' when w.source = 'hound' then case when covered then 'covered' else 'hound' end
                 when dup is not null then 'dup' else 'device' end;
    if dup is not null then
      pts := 0;
    end if;
    return next;
  end loop;
end;
$function$;
revoke execute on function public.move_day_items(uuid, date) from public, anon, authenticated;

-- Undo: drop trigger a_workout_history_rest_lock on public.workout_history;
--   drop function public.workout_history_rest_lock(); then move_day_items from
--   0547, drop function public.move_effort_missing_rate(jsonb, int, jsonb) and
--   alter table public.move_config drop column hr_fill_from;
