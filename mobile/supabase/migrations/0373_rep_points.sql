-- 0373: Count reps earns Move points by the rep, not the minute (Steve,
-- Dec 2026: "1200 is WAY too many for 45 squats ... with the phone locking
-- and other details, it should be based on reps not time").
--
-- A Count reps session (move_sessions kind 'strength', ref 'reps') was a
-- strength session like any other: its minutes at the strength rate (100 a
-- minute), so 12 minutes with the rests and a locked screen paid 1,200 for 45
-- squats. Now:
--
--   rep_config.per_rep      Move points a rep for each exercise (by the
--                           name the phone sends), and 'other'; Admin's
--   rep_points(sets, min)   a session's reps and points: each set's reps at
--                           its exercise's rate, at most a rep a second of
--                           the session (so −1 / +1 can't run it up)
--   workout_history.rep_pts / reps   kept with the session's workout;
--                           move_day_items pays rep_pts instead of minutes
--                           × rate (a watch workout covering the same time
--                           still counts instead)
--   my_move items' 'reps'   so Move's row says "45 reps"
--   admin_set_rep_config(..., p_per_rep)   the numbers, from Admin's card
--
-- Earlier Count reps sessions are scored again the same way (from the sets
-- they kept). The strength goal counts them as before.
--
-- Run this once, after 0372, in the SQL Editor.

alter table public.rep_config add column if not exists per_rep jsonb not null
  default '{"Squats": 8, "Push-ups": 8, "Lunges": 8, "Sit-ups": 5, "Shoulder press": 5, "Jumping jacks": 4, "Dumbbell curls": 4, "other": 5}'::jsonb;
alter table public.workout_history add column if not exists rep_pts int;
alter table public.workout_history add column if not exists reps int;

-- An exercise's points a rep (its name as the phone sends it, any case).
create or replace function public.rep_rate(p_exercise text)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select (e.value)::int from public.rep_config c, jsonb_each_text(c.per_rep) e
      where c.id and lower(e.key) = lower(trim(p_exercise)) and e.value ~ '^[0-9]+$' limit 1),
    (select (c.per_rep ->> 'other')::int from public.rep_config c where c.id),
    5);
$$;
revoke execute on function public.rep_rate(text) from public, anon, authenticated;

-- A session's reps and points from its sets ([{exercise, reps}]): at most a
-- rep a second of the session, the excess taken off the last sets.
create or replace function public.rep_points(p_sets jsonb, p_minutes int, out pts int, out reps int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  st jsonb;
  n int;
  room int := greatest(coalesce(p_minutes, 1), 1) * 60;
begin
  pts := 0;
  reps := 0;
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' then return; end if;
  for st in select * from jsonb_array_elements(p_sets) loop
    n := least(greatest(coalesce((st ->> 'reps')::int, 0), 0), 500, room - reps);
    continue when n <= 0;
    reps := reps + n;
    pts := pts + n * public.rep_rate(st ->> 'exercise');
  end loop;
end;
$$;
revoke execute on function public.rep_points(jsonb, int) from public, anon, authenticated;

create or replace function public.move_session_finish(p_id uuid, p_minutes int, p_hard boolean, p_sets jsonb, p_local_date date)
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
  sid text;
  st jsonb;
  ex text;
  wt numeric;
  rp int;
  best_w numeric;
  best_r int;
  prs jsonb := '[]'::jsonb;
  is_pr boolean;
  v_name text;
  got int;
  rp_pts int;
  rp_n int;
begin
  select * into s from public.move_sessions x where x.id = p_id and x.user_id = me for update;
  if s.id is null then
    raise exception 'That session isn''t yours.';
  end if;
  if s.finished_at is not null or s.cancelled then
    raise exception 'That session is closed.';
  end if;
  elapsed := ceil(extract(epoch from (now() - s.started_at)) / 60.0)::int;
  if elapsed > 240 then
    update public.move_sessions set cancelled = true where id = s.id;
    raise exception 'That session ran over 4 hours, so it wasn''t saved. Log it by hand instead.';
  end if;
  m := least(greatest(coalesce(p_minutes, elapsed), 1), greatest(elapsed, 1));
  -- A stretch routine (ref 'stretch…') is stretching; any other routine,
  -- or a strength log, is strength (heavy if you said it was hard).
  act := case when s.kind = 'routine' and s.ref like 'stretch%' then 'stretching'
              when s.kind = 'strength' and coalesce(p_hard, false) then 'strength_heavy'
              else 'strength_light' end;
  v_name := case when act = 'stretching' then 'Flexibility'
                 when s.kind = 'routine' then 'Functional Strength Training'
                 else 'Traditional Strength Training' end;
  sid := 'hound:' || s.id::text;

  insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, logged_min, move_activity, move_rate)
    values (me, sid, v_name, now() - make_interval(mins => m), 'hound', m, m, act, public.move_rate_of(act));
  -- 0373: Count reps is scored by its reps, not its minutes.
  if s.kind = 'strength' and s.ref = 'reps' then
    select r.pts, r.reps into rp_pts, rp_n from public.rep_points(p_sets, elapsed) r;
    update public.workout_history set rep_pts = rp_pts, reps = rp_n where user_id = me and source_id = sid;
  end if;

  if s.kind = 'strength' and p_sets is not null and jsonb_typeof(p_sets) = 'array' then
    if jsonb_array_length(p_sets) > 80 then
      raise exception 'That''s a lot of sets. 80 at most.';
    end if;
    for st in select * from jsonb_array_elements(p_sets) loop
      ex := trim(coalesce(st ->> 'exercise', ''));
      continue when ex = '' or (st ->> 'reps') is null;
      wt := nullif((st ->> 'weight_lb')::numeric, 0);
      rp := (st ->> 'reps')::int;
      select max(x.weight_lb) into best_w from public.move_sets x where x.user_id = me and lower(x.exercise) = lower(ex);
      select max(x.reps) into best_r from public.move_sets x
        where x.user_id = me and lower(x.exercise) = lower(ex) and x.weight_lb is not distinct from coalesce(best_w, wt);
      is_pr := exists (select 1 from public.move_sets x where x.user_id = me and lower(x.exercise) = lower(ex))
        and ((wt is not null and (best_w is null or wt > best_w))
          or (wt is not distinct from best_w and rp > coalesce(best_r, 0)));
      insert into public.move_sets (session_id, user_id, exercise, set_no, weight_lb, reps, is_pr)
        values (s.id, me, ex, coalesce((st ->> 'set_no')::int, 1), wt, rp, is_pr);
      if is_pr then
        prs := prs || jsonb_build_object('exercise', ex, 'weight_lb', wt, 'reps', rp, 'prev_weight_lb', best_w, 'prev_reps', best_r);
      end if;
    end loop;
  end if;

  select i.pts into got from public.move_day_items(me, (now() at time zone public.workout_log_tz(me))::date) i where i.source_id = sid;
  update public.move_sessions set finished_at = now(), minutes = m, activity = act, source_id = sid, pts = coalesce(got, 0) where id = s.id;
  return jsonb_build_object(
    'minutes', m, 'pts', coalesce(got, 0), 'activity', act, 'prs', prs,
    'today', public.move_points_day(me, (now() at time zone public.workout_log_tz(me))::date),
    'strength', public.move_strength_json(me, coalesce(p_local_date, (now() at time zone public.workout_log_tz(me))::date)));
end;
$$;
revoke execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) from public, anon;
grant execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) to authenticated;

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
    elsif w.source = 'hound' and w.rep_pts is not null then
      -- 0373: counted reps earn by the rep, not the minute.
      pts := case when covered then 0 else greatest(0, w.rep_pts - steps) end;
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
        'ref', (select ms.ref from public.move_sessions ms where ms.source_id = i.source_id),
        -- 0373: counted reps (Count reps), scored by the rep.
        'reps', (select wh.reps from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id))
        order by i.occurred_at)
      from public.move_day_items(me, p_local_date) i), '[]'::jsonb),
    'strength', public.move_strength_json(me, p_local_date));
end;
$function$;

revoke execute on function public.my_move(date) from public, anon;
grant execute on function public.my_move(date) to authenticated;

-- Earlier Count reps sessions, scored by their reps.
update public.workout_history w set rep_pts = r.pts, reps = r.reps
from (
  select s.source_id, s.user_id, (public.rep_points(
           coalesce(jsonb_agg(jsonb_build_object('exercise', x.exercise, 'reps', x.reps) order by x.set_no), '[]'::jsonb),
           greatest(coalesce(s.minutes, 1), 1))).*
  from public.move_sessions s join public.move_sets x on x.session_id = s.id
  where s.kind = 'strength' and s.ref = 'reps' and s.finished_at is not null and s.source_id is not null
  group by s.id, s.source_id, s.user_id, s.minutes
) r
where w.user_id = r.user_id and w.source_id = r.source_id;
update public.move_sessions s set pts = coalesce(w.rep_pts, s.pts)
from public.workout_history w
where s.kind = 'strength' and s.ref = 'reps' and w.user_id = s.user_id and w.source_id = s.source_id and w.rep_pts is not null;

-- The phone and Admin read the numbers.
create or replace function public.my_rep_config()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('pose_model_url', c.pose_model_url, 'camera_enabled', c.camera_enabled, 'per_rep', c.per_rep)
  from public.rep_config c where c.id;
$$;
revoke execute on function public.my_rep_config() from public, anon;
grant execute on function public.my_rep_config() to authenticated;

drop function if exists public.admin_set_rep_config(text, boolean);
create or replace function public.admin_set_rep_config(p_url text default null, p_camera boolean default null, p_per_rep jsonb default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_url is not null and (p_url !~ '^https://' or length(p_url) > 500) then
    raise exception 'The model needs an https address.';
  end if;
  if p_per_rep is not null then
    if jsonb_typeof(p_per_rep) <> 'object' then raise exception 'Points a rep: one number per exercise.'; end if;
    for k in select jsonb_object_keys(p_per_rep) loop
      if jsonb_typeof(p_per_rep -> k) <> 'number' or (p_per_rep ->> k)::numeric not between 0 and 100
         or (p_per_rep ->> k)::numeric <> floor((p_per_rep ->> k)::numeric) or length(k) > 60 then
        raise exception 'Points a rep are whole numbers from 0 to 100.';
      end if;
    end loop;
  end if;
  update public.rep_config set pose_model_url = coalesce(p_url, pose_model_url),
    camera_enabled = coalesce(p_camera, camera_enabled),
    per_rep = case when p_per_rep is null then per_rep else per_rep || p_per_rep end,
    updated_at = now() where id;
  return public.my_rep_config();
end;
$$;
revoke execute on function public.admin_set_rep_config(text, boolean, jsonb) from public, anon;
grant execute on function public.admin_set_rep_config(text, boolean, jsonb) to authenticated;
