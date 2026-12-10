-- Hound: a short workout scored by heart rate earns a brisk walk's points
-- a minute at most (Steve, Dec 2026: a 5-minute Peloton cooldown after a
-- 45-minute Power Zone ride scored 750, "I don't believe a 5 min cycle is
-- worth 750 steps. When walking will take more than 5 min for most
-- people"). A heart rate still up from the ride put the cooldown on the
-- 150-a-minute level. Now any workout scored by heart rate (a ride, Cross
-- Training, a workout with no type; 0280/0292/0293) that's shorter than
-- move_config.short_min (10) earns at most move_config.short_cap (100, a
-- brisk walk's steps) a minute: that cooldown is 500. Longer ones are
-- scored as before. Both numbers are Admin's (Bones → Move points), and
-- like the heart-rate levels they apply to every day worked out again,
-- recent days included.
--
--   move_day_items          the cap, after the heart-rate points.
--   admin_set_move_config   takes short_min and short_cap.
--
-- Run this once, after 0361, in the SQL Editor.

alter table public.move_config
  add column if not exists short_min int not null default 10 check (short_min between 0 and 60),
  add column if not exists short_cap int not null default 100 check (short_cap between 0 and 1000);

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
      -- 0362: a short one (a cooldown after a hard ride, whose heart rate
      -- is still up from the ride) earns a brisk walk's points a minute at
      -- most.
      if m < short_min then
        pts := least(pts, m * short_cap);
      end if;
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
  -- 0362: short workouts scored by heart rate.
  if p ? 'short_min' then
    if jsonb_typeof(p -> 'short_min') <> 'number' or (p ->> 'short_min')::numeric not between 0 and 60
       or (p ->> 'short_min')::numeric <> floor((p ->> 'short_min')::numeric) then
      raise exception 'Short workouts: whole minutes from 0 to 60.';
    end if;
    update public.move_config set short_min = (p ->> 'short_min')::int, updated_at = now() where id;
  end if;
  if p ? 'short_cap' then
    if jsonb_typeof(p -> 'short_cap') <> 'number' or (p ->> 'short_cap')::numeric not between 0 and 1000
       or (p ->> 'short_cap')::numeric <> floor((p ->> 'short_cap')::numeric) then
      raise exception 'A short workout''s most a minute: a whole number from 0 to 1,000.';
    end if;
    update public.move_config set short_cap = (p ->> 'short_cap')::int, updated_at = now() where id;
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
