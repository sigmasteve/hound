-- 0390 (the file 03901: Bone Pile is 0390 too, and staging's `supabase db
-- push` keys a migration by its number, so the second 0390 stopped every
-- deploy; 03901 sorts after 0390 and before 0391): a routine, strength log or Count reps session that crosses midnight
-- keeps its Move points.
--
-- move_session_finish (0373) saves the workout from when it started
-- (workout_history.occurred_at = now() less its minutes) but looked its
-- points up under today's date, so a session started before midnight and
-- finished after came back with 0 (and its session kept 0), though the
-- workout itself still counted on its first day: the same bug 0329 fixed
-- for move_record_finish. Found by test 243 running just after midnight UTC
-- (Dec 2026). The lookup now uses the day the workout is on, and sessions
-- already saved that way get their points back.
--
-- Run this once, after 0389, in the SQL Editor.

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
  select i.pts into got from public.move_day_items(me, (v_at at time zone public.workout_log_tz(me))::date) i where i.source_id = sid;
  update public.move_sessions set finished_at = now(), minutes = m, activity = act, source_id = sid, pts = coalesce(got, 0) where id = s.id;
  return jsonb_build_object(
    'minutes', m, 'pts', coalesce(got, 0), 'activity', act, 'prs', prs,
    'today', public.move_points_day(me, (now() at time zone public.workout_log_tz(me))::date),
    'strength', public.move_strength_json(me, coalesce(p_local_date, (now() at time zone public.workout_log_tz(me))::date)));
end;
$$;
revoke execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) from public, anon;
grant execute on function public.move_session_finish(uuid, int, boolean, jsonb, date) to authenticated;

-- Sessions already finished across midnight with 0: their points from the
-- day their workout is on.
update public.move_sessions s set pts = i.pts
from public.workout_history w
cross join lateral public.move_day_items(w.user_id, (w.occurred_at at time zone public.workout_log_tz(w.user_id))::date) i
where s.kind in ('routine', 'strength') and s.finished_at is not null and not s.cancelled
  and not s.offline and coalesce(s.pts, 0) = 0 and s.source_id is not null
  and w.user_id = s.user_id and w.source_id = s.source_id
  and (w.occurred_at at time zone public.workout_log_tz(w.user_id))::date
      <> (s.finished_at at time zone public.workout_log_tz(w.user_id))::date
  and i.source_id = s.source_id and i.pts > 0;
