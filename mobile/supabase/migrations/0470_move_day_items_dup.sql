-- 0470: Hound and by-hand sessions earning 0 after a watch copy.
-- Steve, Dec 2026: a 30-minute Just stretch said +0, its row "✓ Timed" at
-- 40 a minute. move_day_items (since 0293) set `dup` only for watch and
-- Health workouts and never cleared it, so a Hound session or a hand log that
-- came right after a copy counted once ("Same session as Peloton's") took
-- that row's dup and was zeroed. `dup` is cleared for every row now.
--   - A watch or Health workout over part of a Hound session takes off only
--     the minutes it covers (it was all of it, on a minute's overlap).
--   - move_session_finish returns `why` when a session earned 0 or less than
--     its minutes: 'covered' (by which app), 'rate' (0 a minute), 'steps'.
--   - Stored points are counted again for the last 14 days: each Hound
--     session's pts, and the days of Move points challenges still running.
--     Challenges that have ended are left as they were.
-- Safe to run before 0469 (Breathe): neither touches the other's functions.

create or replace function public.move_hound_overlap_min(p_user uuid, p_at timestamptz, p_min int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(round(sum(extract(epoch from (upper(r) - lower(r)))) / 60.0)::int, 0)
  from unnest((
    select range_agg(tstzrange(d.occurred_at, d.occurred_at + make_interval(mins => greatest(coalesce(d.duration_min, 0), 1))))
           * tstzmultirange(tstzrange(p_at, p_at + make_interval(mins => greatest(p_min, 1))))
    from public.workout_history d
    where d.user_id = p_user and d.source not in ('manual', 'hound')
      and d.occurred_at < p_at + make_interval(mins => greatest(p_min, 1))
      and d.occurred_at + make_interval(mins => greatest(coalesce(d.duration_min, 0), 1)) > p_at)) r;
$$;
revoke execute on function public.move_hound_overlap_min(uuid, timestamptz, int) from public, anon, authenticated;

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
  v_at timestamptz;
  it record;
  why jsonb;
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
  -- 0468: Just stretch, an open session, counts its first open_max_min
  -- minutes (60): long enough for a show, not a night left running.
  if s.kind = 'routine' and s.ref = 'stretch_open' then
    m := least(m, coalesce((select c.open_max_min from public.stretch_config c where c.id), 60));
  end if;
  -- A stretch routine (ref 'stretch…') is stretching; any other routine,
  -- or a strength log, is strength (heavy if you said it was hard).
  act := case when s.kind = 'routine' and s.ref like 'stretch%' then 'stretching'
              when s.kind = 'strength' and coalesce(p_hard, false) then 'strength_heavy'
              else 'strength_light' end;
  v_name := case when act = 'stretching' then 'Flexibility'
                 when s.kind = 'routine' then 'Functional Strength Training'
                 else 'Traditional Strength Training' end;
  sid := 'hound:' || s.id::text;
  v_at := now() - make_interval(mins => m);

  insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, logged_min, move_activity, move_rate)
    values (me, sid, v_name, v_at, 'hound', m, m, act, public.move_rate_of(act));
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

  -- The workout is on the day it started (occurred_at, v_at), so look there:
  -- a session across midnight read today's and got 0 (0390, as 0329).
  select i.* into it from public.move_day_items(me, (v_at at time zone public.workout_log_tz(me))::date) i where i.source_id = sid;
  got := it.pts;
  -- 0470: say why when it earned nothing, or less than its minutes: a watch
  -- workout over the same time, a rate of 0, or its steps already counted.
  if it.source_id is not null and (coalesce(it.pts, 0) = 0 or it.counted_min < it.minutes) then
    why := case
      when it.counted_min < it.minutes then jsonb_build_object('why', 'covered', 'counted_min', it.counted_min,
        'by', (select coalesce(d.app, d.name) from public.workout_history d
               where d.user_id = me and d.source not in ('manual', 'hound')
                 and d.occurred_at < it.occurred_at + make_interval(mins => greatest(it.minutes, 1))
                 and d.occurred_at + make_interval(mins => greatest(coalesce(d.duration_min, 0), 1)) > it.occurred_at
               order by d.duration_min desc nulls last limit 1))
      when coalesce(it.rate, 0) = 0 and s.ref is distinct from 'reps' then jsonb_build_object('why', 'rate')
      when coalesce(it.steps, 0) > 0 then jsonb_build_object('why', 'steps', 'steps', it.steps)
      end;
  end if;
  update public.move_sessions set finished_at = now(), minutes = m, activity = act, source_id = sid, pts = coalesce(got, 0) where id = s.id;
  return jsonb_build_object(
    'minutes', m, 'pts', coalesce(got, 0), 'activity', act, 'prs', prs, 'why', why,
    'today', public.move_points_day(me, (now() at time zone public.workout_log_tz(me))::date),
    'strength', public.move_strength_json(me, coalesce(p_local_date, (now() at time zone public.workout_log_tz(me))::date)));
end;
$$;

revoke execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) from public, anon;
grant execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) to authenticated;

-- Stored points for the last 14 days: each finished Hound session's pts,
-- and each day with a Hound or by-hand workout in a Move points challenge
-- that hasn't ended (move_refresh_day's upsert, so its triggers count it).
do $$
declare
  r record;
begin
  update public.move_sessions s set pts = coalesce(i.pts, 0)
  from public.workout_history w,
       lateral public.move_day_items(w.user_id, (w.occurred_at at time zone public.workout_log_tz(w.user_id))::date) i
  where s.finished_at > now() - interval '14 days' and s.source_id is not null
    and w.user_id = s.user_id and w.source_id = s.source_id and i.source_id = s.source_id
    and s.pts is distinct from coalesce(i.pts, 0);
  for r in
    select distinct w.user_id, (w.occurred_at at time zone public.workout_log_tz(w.user_id))::date as day
    from public.workout_history w
    where w.source in ('hound', 'manual') and w.occurred_at > now() - interval '14 days'
  loop
    insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
    select c.id, r.user_id, r.day, 0, 0
    from public.challenges c
    join public.challenge_participants cp on cp.challenge_id = c.id and cp.user_id = r.user_id
    where c.counts = 'move' and c.ends_at > now()
      and r.day >= (c.starts_at at time zone public.workout_log_tz(r.user_id))::date
      and r.day <= ((c.ends_at - interval '1 second') at time zone public.workout_log_tz(r.user_id))::date
    on conflict (challenge_id, user_id, day) do update set move_pts = public.progress_snapshots.move_pts;
  end loop;
end;
$$;
