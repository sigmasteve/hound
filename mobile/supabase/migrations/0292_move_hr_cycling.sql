-- 0292: Move points for a ride by heart rate (Steve, Nov 2026: "why is
-- cycling so high"). Cycling earned 195 a minute and a spin class 245, the
-- same for an easy recovery ride as a hard class, and more a minute than a
-- run's own steps. Now a ride from a watch or Health (Cycling, Spin class)
-- is scored minute by minute from heart rate, as a workout with no type is
-- since 0280, on its own levels (move_config.hr_cardio_bands, Admin →
-- Bones → Move points), because on a bike the heart rate follows the
-- effort the way it does walking:
--   under 20 bpm above resting 0 a minute, 20+ 50, 40+ 100 (a brisk
--   walk's heart rate earns a brisk walk's steps), 60+ 150, 80+ 200,
--   100+ 240.
-- A minute with walking steps still earns nothing more (its steps count),
-- and a minute with no heart rate the activity's rate. The phone already
-- sends the heart-rate summary (workout_history.effort) for every recent
-- workout but walks, runs and hikes, so recent rides are re-scored when
-- it next syncs. With no heart rate at all (no watch or strap, or Android
-- until a build adds Health Connect's heart rate) a ride keeps the flat
-- rate. Admin: admin_move_hr_overview (rides, how many by heart rate, and
-- points a minute each way).
--
-- Run this once, after 0291, in the SQL Editor.

alter table public.move_config
  add column if not exists hr_cardio_bands jsonb not null default
    '[{"from": 20, "per_min": 50}, {"from": 40, "per_min": 100}, {"from": 60, "per_min": 150}, {"from": 80, "per_min": 200}, {"from": 100, "per_min": 240}]'::jsonb;

-- The activities scored on those levels.
create or replace function public.move_hr_cardio(p_activity text)
returns boolean
language sql
immutable
as $$
  select p_activity in ('cycling', 'spin');
$$;
revoke execute on function public.move_hr_cardio(text) from public, anon, authenticated;

-- Points a minute this many bpm above resting, on the given levels.
create or replace function public.move_hr_rate(p_above int, p_bands jsonb)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select (b ->> 'per_min')::int
    from jsonb_array_elements(coalesce(p_bands, '[]'::jsonb)) b
    where (b ->> 'from')::int <= p_above
    order by (b ->> 'from')::int desc
    limit 1), 0);
$$;
revoke execute on function public.move_hr_rate(int, jsonb) from public, anon, authenticated;

create or replace function public.move_effort_pts(p_effort jsonb, p_rate int, p_bands jsonb)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(0,
    coalesce((select sum(greatest(0, round((e.value)::numeric))::int * public.move_hr_rate(e.key::int, p_bands))
              from jsonb_each_text(coalesce(p_effort -> 'idle', '{}'::jsonb)) e
              where e.key ~ '^[0-9]+$' and e.value ~ '^[0-9.]+$'), 0)
    + greatest(0, coalesce((p_effort ->> 'nohr')::numeric, 0))::int * p_rate)::int;
$$;
revoke execute on function public.move_effort_pts(jsonb, int, jsonb) from public, anon, authenticated;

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
      c := m;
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
    kind := case when w.source = 'manual' then 'hand' when w.source = 'hound' then case when covered then 'covered' else 'hound' end else 'device' end;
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

CREATE OR REPLACE FUNCTION public.admin_set_move_config(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k text;
  b jsonb;
  prev int := -1;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p ? 'hand_cap_min' then
    if jsonb_typeof(p -> 'hand_cap_min') <> 'number' or (p ->> 'hand_cap_min')::numeric not between 0 and 1440
       or (p ->> 'hand_cap_min')::numeric <> floor((p ->> 'hand_cap_min')::numeric) then
      raise exception 'Enter whole minutes from 0 to 1,440.';
    end if;
    update public.move_config set hand_cap_min = (p ->> 'hand_cap_min')::int, updated_at = now() where id;
  end if;
  if p ? 'hr_walk_spm' then
    if jsonb_typeof(p -> 'hr_walk_spm') <> 'number' or (p ->> 'hr_walk_spm')::numeric not between 20 and 200
       or (p ->> 'hr_walk_spm')::numeric <> floor((p ->> 'hr_walk_spm')::numeric) then
      raise exception 'Steps a minute for walking: a whole number from 20 to 200.';
    end if;
    update public.move_config set hr_walk_spm = (p ->> 'hr_walk_spm')::int, updated_at = now() where id;
  end if;
  if p ? 'hr_bands' then
    if jsonb_typeof(p -> 'hr_bands') <> 'array' or jsonb_array_length(p -> 'hr_bands') not between 1 and 6 then
      raise exception 'Heart-rate levels: 1 to 6 of them.';
    end if;
    for b in select * from jsonb_array_elements(p -> 'hr_bands') loop
      if jsonb_typeof(b -> 'from') <> 'number' or jsonb_typeof(b -> 'per_min') <> 'number'
         or (b ->> 'from')::numeric not between 0 and 150 or (b ->> 'per_min')::numeric not between 0 and 1000
         or (b ->> 'from')::numeric <> floor((b ->> 'from')::numeric) or (b ->> 'per_min')::numeric <> floor((b ->> 'per_min')::numeric) then
        raise exception 'Each heart-rate level: whole bpm above resting (0 to 150) and points a minute (0 to 1,000).';
      end if;
      if (b ->> 'from')::int <= prev then
        raise exception 'Heart-rate levels go up: each starts above the one before.';
      end if;
      prev := (b ->> 'from')::int;
    end loop;
    update public.move_config set hr_bands = p -> 'hr_bands', updated_at = now() where id;
  end if;
  -- 0292: the cycling levels.
  if p ? 'hr_cardio_bands' then
    prev := -1;
    if jsonb_typeof(p -> 'hr_cardio_bands') <> 'array' or jsonb_array_length(p -> 'hr_cardio_bands') not between 1 and 6 then
      raise exception 'Cycling heart-rate levels: 1 to 6 of them.';
    end if;
    for b in select * from jsonb_array_elements(p -> 'hr_cardio_bands') loop
      if jsonb_typeof(b -> 'from') <> 'number' or jsonb_typeof(b -> 'per_min') <> 'number'
         or (b ->> 'from')::numeric not between 0 and 150 or (b ->> 'per_min')::numeric not between 0 and 1000
         or (b ->> 'from')::numeric <> floor((b ->> 'from')::numeric) or (b ->> 'per_min')::numeric <> floor((b ->> 'per_min')::numeric) then
        raise exception 'Each cycling heart-rate level: whole bpm above resting (0 to 150) and points a minute (0 to 1,000).';
      end if;
      if (b ->> 'from')::int <= prev then
        raise exception 'Cycling heart-rate levels go up: each starts above the one before.';
      end if;
      prev := (b ->> 'from')::int;
    end loop;
    update public.move_config set hr_cardio_bands = p -> 'hr_cardio_bands', updated_at = now() where id;
  end if;
  if p ? 'rates' then
    for k in select jsonb_object_keys(p -> 'rates') loop
      if not exists (select 1 from public.move_rates r where r.activity = k) then
        raise exception 'Unknown activity %.', k;
      end if;
      if jsonb_typeof(p -> 'rates' -> k) <> 'number' or (p -> 'rates' ->> k)::numeric not between 0 and 1000
         or (p -> 'rates' ->> k)::numeric <> floor((p -> 'rates' ->> k)::numeric) then
        raise exception 'Enter whole points a minute from 0 to 1,000.';
      end if;
      update public.move_rates set per_min = (p -> 'rates' ->> k)::int, updated_at = now() where activity = k;
    end loop;
  end if;
end;
$function$;

revoke execute on function public.admin_set_move_config(jsonb) from public, anon;
grant execute on function public.admin_set_move_config(jsonb) to authenticated;

-- Admin → Bones → Move points: rides in the last 7 days, how many were
-- scored by heart rate, and points a minute each way.
create or replace function public.admin_move_hr_overview()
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
    with days as (
      select distinct w.user_id, (w.occurred_at at time zone public.workout_log_tz(w.user_id))::date as d
      from public.workout_history w
      where w.occurred_at > now() - interval '7 days' and w.source not in ('manual', 'hound')
        and public.move_hr_cardio(coalesce(w.move_activity, public.move_activity_for(w.name)))
    ), rides as (
      select dd.user_id, i.pts, i.counted_min, (wh.effort is not null and coalesce((wh.effort -> 'idle') <> '{}'::jsonb, false)) as by_hr
      from days dd
      cross join lateral public.move_day_items(dd.user_id, dd.d) i
      join public.workout_history wh on wh.user_id = dd.user_id and wh.source_id = i.source_id
      where public.move_hr_cardio(i.activity) and i.kind = 'device' and i.occurred_at > now() - interval '7 days'
    )
    select jsonb_build_object(
      'rides_7d', count(*),
      'by_hr_7d', count(*) filter (where by_hr),
      'people_7d', count(distinct user_id),
      'pts_min_hr', round(sum(pts) filter (where by_hr)::numeric / nullif(sum(counted_min) filter (where by_hr), 0)),
      'pts_min_flat', round(sum(pts) filter (where not by_hr)::numeric / nullif(sum(counted_min) filter (where not by_hr), 0)))
    from rides);
end;
$$;
revoke execute on function public.admin_move_hr_overview() from public, anon;
grant execute on function public.admin_move_hr_overview() to authenticated;

-- To undo:
--   move_day_items, my_move and admin_set_move_config as in 0280;
--   drop function public.admin_move_hr_overview();
--   drop function public.move_effort_pts(jsonb, int, jsonb);
--   drop function public.move_hr_rate(int, jsonb);
--   drop function public.move_hr_cardio(text);
--   alter table public.move_config drop column hr_cardio_bands;
