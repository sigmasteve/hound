-- 0293: one workout recorded by two apps counts once (Steve, Nov 2026: a
-- 6:07-7:07 Peloton class reached Health as "Cross Training" from Peloton
-- and "Functional Strength Training" from WHOOP, and Move counted both:
-- 8,235 + 4,035 for one hour). And Peloton's "Cross Training" (its
-- bootcamps, 9.32 mi on the bike) is no longer "Strength, hard": it's its
-- own activity, scored by heart rate on the ride levels (0292).
--
-- Counted once: two watch or Health workouts that overlap for at least
-- 80% of the longer one's time are the same session (a short set inside a
-- long ride isn't). The one that
-- counts is the one scored by heart rate (measured), then the longer, then
-- the lower rate; the other shows in Move's list as counted once (kind
-- 'dup', no points). The phone does the same before it saves workouts
-- (dedupeWorkouts.ts), so new ones aren't sent twice; this catches the
-- ones already saved and older app versions.
--
-- workout_history.app: the app that recorded it (Peloton, WHOOP), from
-- Health, for Move's list. Admin: admin_move_dups_overview.
--
-- Run this once, after 0292, in the SQL Editor.

alter table public.workout_history add column if not exists app text;

-- Cross training: its own activity, before "Strength, hard".
insert into public.move_rates (activity, label, per_min, patterns, sort)
  values ('cross_training', 'Cross training, bootcamp', 170, '{%cross training%}', 52)
  on conflict (activity) do nothing;
update public.move_rates set patterns = array_remove(patterns, '%cross training%'), updated_at = now()
  where activity = 'strength_heavy';

-- Rides and cross training are scored by heart rate on the ride levels.
create or replace function public.move_hr_cardio(p_activity text)
returns boolean
language sql
immutable
as $$
  select p_activity in ('cycling', 'spin', 'cross_training');
$$;
revoke execute on function public.move_hr_cardio(text) from public, anon, authenticated;

-- The last two weeks' cross training moves over (same rate, 170).
update public.workout_history
  set move_activity = 'cross_training'
  where move_activity = 'strength_heavy' and name ilike '%cross training%'
    and source not in ('manual', 'hound') and occurred_at > now() - interval '14 days';

-- The workout that counts instead of this one, when another app recorded
-- the same session; null when this one counts.
create or replace function public.move_dup_of(p_user uuid, p_source_id text)
returns text
language sql
stable
security definer set search_path = public
as $$
  with c as (
    select x.source_id, x.occurred_at,
      greatest(coalesce(x.duration_min, 0), 1) as m,
      coalesce(x.move_rate, public.move_rate_of(coalesce(x.move_activity, public.move_activity_for(x.name)))) as rate,
      (coalesce((x.effort -> 'idle') <> '{}'::jsonb, false)
        and (coalesce(x.move_activity, public.move_activity_for(x.name)) = 'other'
             or public.move_hr_cardio(coalesce(x.move_activity, public.move_activity_for(x.name))))) as hr
    from public.workout_history x
    where x.user_id = p_user and x.source not in ('manual', 'hound')
      and x.occurred_at > (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) - interval '1 day'
      and x.occurred_at < (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) + interval '1 day'
  )
  select d.source_id
  from c w join c d on d.source_id <> w.source_id
  where w.source_id = p_source_id
    and d.occurred_at < w.occurred_at + make_interval(mins => w.m)
    and d.occurred_at + make_interval(mins => d.m) > w.occurred_at
    and extract(epoch from least(w.occurred_at + make_interval(mins => w.m), d.occurred_at + make_interval(mins => d.m))
                           - greatest(w.occurred_at, d.occurred_at)) / 60.0 >= 0.8 * greatest(w.m, d.m)
    and (d.hr, d.m, -d.rate, d.source_id) > (w.hr, w.m, -w.rate, w.source_id)
  order by d.hr desc, d.m desc, d.rate, d.source_id desc
  limit 1;
$$;
revoke execute on function public.move_dup_of(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.move_day_items(p_user uuid, p_day date)
 RETURNS TABLE(source_id text, name text, source text, activity text, occurred_at timestamp with time zone, minutes integer, counted_min integer, rate integer, pts integer, kind text, steps integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz text := public.workout_log_tz(p_user);
  cap int := coalesce((select c.hand_cap_min from public.move_config c where c.id), 120);
  used int := 0;
  w record;
  m int;
  c int;
  s int;
  covered boolean;
  dup text;
begin
  for w in
    select x.* from public.workout_history x
    where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
    order by x.occurred_at, x.source_id
  loop
    m := greatest(coalesce(case when w.source = 'manual' then w.logged_min end, w.duration_min, 0), 0);
    covered := false;
    if w.source = 'manual' then
      c := least(m, greatest(cap - used, 0));
      used := used + m;
    elsif w.source = 'hound' then
      covered := exists (
        select 1 from public.workout_history d
        where d.user_id = p_user and d.source not in ('manual', 'hound')
          and d.occurred_at < w.occurred_at + make_interval(mins => greatest(m, 1))
          and d.occurred_at + make_interval(mins => greatest(coalesce(d.duration_min, 0), 1)) > w.occurred_at);
      c := case when covered then 0 else m end;
    else
      -- 0293: the same session from another app counts once.
      dup := public.move_dup_of(p_user, w.source_id);
      c := case when dup is null then m else 0 end;
    end if;
    source_id := w.source_id;
    name := w.name;
    source := w.source;
    activity := coalesce(w.move_activity, public.move_activity_for(w.name));
    occurred_at := w.occurred_at;
    minutes := m;
    counted_min := c;
    rate := coalesce(w.move_rate, public.move_rate_of(activity));
    -- Its own steps are already in the day's steps: take them off, in
    -- proportion to the minutes that count, never below 0 (0277).
    s := coalesce(w.steps_during, (select e.phone_steps from public.workout_log_entries e where e.source_id = w.source_id), 0);
    steps := case when m > 0 then round(greatest(s, 0) * c::numeric / m)::int else 0 end;
    if w.source not in ('manual', 'hound') and (activity = 'other' or public.move_hr_cardio(activity)) and w.effort is not null and m > 0 then
      -- 0280: a workout with no type, scored minute by minute from the
      -- phone's summary: walking minutes earn nothing more (their steps
      -- count), the rest by heart rate above resting, minutes with no
      -- heart rate at the rate.
      -- 0292: a ride the same way, on the cycling levels.
      pts := case when activity = 'other' then public.move_effort_pts(w.effort, rate)
                  else public.move_effort_pts(w.effort, rate, (select c.hr_cardio_bands from public.move_config c where c.id)) end;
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

CREATE OR REPLACE FUNCTION public.my_move(p_local_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  cap int := (select c.hand_cap_min from public.move_config c where c.id);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  return jsonb_build_object(
    'day', p_local_date,
    'pts', public.move_points_day(me, p_local_date),
    'hand_cap_min', cap,
    'hand_min', (select coalesce(sum(i.minutes), 0) from public.move_day_items(me, p_local_date) i where i.kind = 'hand'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_id', i.source_id, 'name', i.name, 'activity', i.activity, 'kind', i.kind,
        'occurred_at', i.occurred_at, 'minutes', i.minutes, 'counted_min', i.counted_min, 'rate', i.rate, 'pts', i.pts, 'steps', i.steps,
        -- 0280: scored by heart rate: its walking minutes and the rest.
        'effort', (select case when (i.activity = 'other' or public.move_hr_cardio(i.activity)) and i.kind = 'device' then
                     jsonb_build_object('walk', coalesce((wh.effort ->> 'walk')::int, 0),
                       'hr', coalesce((select sum(e.value::numeric)::int from jsonb_each_text(coalesce(wh.effort -> 'idle', '{}'::jsonb)) e where e.value ~ '^[0-9.]+$'), 0))
                     end
                   from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id and wh.effort is not null),
        -- 0293: the app that recorded it, and for one counted once, the
        -- one that counts.
        'app', (select wh.app from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id),
        'counted_as', (select case when i.kind = 'dup' then coalesce(wd.app, wd.name) end
                       from public.workout_history wd where wd.user_id = me and wd.source_id = public.move_dup_of(me, i.source_id)),
        'prs', (select count(*) from public.move_sets x join public.move_sessions ms on ms.id = x.session_id
                where ms.source_id = i.source_id and x.is_pr),
        'ref', (select ms.ref from public.move_sessions ms where ms.source_id = i.source_id))
        order by i.occurred_at)
      from public.move_day_items(me, p_local_date) i), '[]'::jsonb),
    'strength', public.move_strength_json(me, p_local_date));
end;
$function$;

revoke execute on function public.my_move(date) from public, anon;
grant execute on function public.my_move(date) to authenticated;

-- Admin → Bones → Move points: workouts in the last 7 days that another
-- app had already recorded, counted once.
create or replace function public.admin_move_dups_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Admins only.';
  end if;
  return (
    select jsonb_build_object('dups_7d', count(*), 'people_7d', count(distinct w.user_id))
    from public.workout_history w
    where w.occurred_at > now() - interval '7 days' and w.source not in ('manual', 'hound')
      and public.move_dup_of(w.user_id, w.source_id) is not null);
end;
$$;
revoke execute on function public.admin_move_dups_overview() from public, anon;
grant execute on function public.admin_move_dups_overview() to authenticated;

-- To undo:
--   move_day_items and my_move as in 0292, move_hr_cardio as in 0292;
--   drop function public.admin_move_dups_overview();
--   drop function public.move_dup_of(uuid, text);
--   update public.workout_history set move_activity = 'strength_heavy' where move_activity = 'cross_training';
--   update public.move_rates set patterns = patterns || '{%cross training%}' where activity = 'strength_heavy';
--   delete from public.move_rates where activity = 'cross_training';
--   alter table public.workout_history drop column app;
