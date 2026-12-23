-- 0468: Recover, the first of stretching, breath work and meditation
-- (Steve, Dec 2026: "I want to add stretching as something I can start
-- within Hound", "Recovery for runners, cyclists, lifters", "make sure I can
-- also just have an open start stretching session. I like to stretch while
-- watching a show or movie"; C1-C11 on the design canvas).
--
-- The stretches are Move's routines (0270): every ref that starts 'stretch'
-- already counts as stretching at its rate, so the library (stretch_run,
-- stretch_ride, stretch_legs ...) needs nothing here. What's new:
--
--   - Just stretch (ref 'stretch_open'): no list, a clock. move_session_finish
--     counts its first stretch_config.open_max_min minutes (60, Admin's).
--   - note_stretch: where a stretch was offered and opened (Move's pick,
--     after a recording, the Move ring) and what an open session stretched.
--   - admin_stretch_overview / admin_set_stretch_config: Admin → Overview →
--     Fitness → Recover.
--
-- Run it once in the SQL Editor; the app's update can go out before or after
-- (before it, Just stretch is uncapped and the counts aren't kept).

create table if not exists public.stretch_config (
  id boolean primary key default true check (id),
  open_max_min int not null default 60 check (open_max_min between 5 and 240),
  updated_at timestamptz not null default now()
);
insert into public.stretch_config (id) values (true) on conflict do nothing;
alter table public.stretch_config enable row level security;
revoke all on public.stretch_config from anon, authenticated;

create table if not exists public.stretch_events (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  what text not null,
  ref text not null default '',
  n int not null default 1,
  primary key (user_id, day, what, ref)
);
alter table public.stretch_events enable row level security;
revoke all on public.stretch_events from anon, authenticated;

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


create or replace function public.note_stretch(p_what text, p_ref text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in ('sheet', 'pick_seen', 'pick_tap', 'record_seen', 'record_tap', 'ring_tap', 'open_areas') then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today from public.profiles p where p.id = me;
  insert into public.stretch_events (user_id, day, what, ref, n)
    values (me, coalesce(today, (now() at time zone 'UTC')::date), p_what, left(coalesce(p_ref, ''), 40), 1)
    on conflict (user_id, day, what, ref) do update set n = public.stretch_events.n + 1;
end;
$$;
revoke execute on function public.note_stretch(text, text) from public, anon;
grant execute on function public.note_stretch(text, text) to authenticated;

create or replace function public.admin_stretch_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cap int;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select c.open_max_min into cap from public.stretch_config c where c.id;
  return (
    with s as (
      select x.user_id, x.ref, x.started_at, x.finished_at, x.minutes, x.cancelled
      from public.move_sessions x
      where x.kind = 'routine' and x.ref like 'stretch%' and not public.is_test_account(x.user_id)
    ), done as (
      select * from s where s.finished_at is not null and not s.cancelled
    )
    select jsonb_build_object(
      'config', jsonb_build_object('open_max_min', coalesce(cap, 60)),
      'tried', (select count(distinct d.user_id) from done d),
      'people_7d', (select count(distinct d.user_id) from done d where d.finished_at >= now() - interval '7 days'),
      'people_30d', (select count(distinct d.user_id) from done d where d.finished_at >= now() - interval '30 days'),
      'sessions_7d', (select count(*) from done d where d.finished_at >= now() - interval '7 days'),
      'minutes_7d', (select coalesce(sum(d.minutes), 0) from done d where d.finished_at >= now() - interval '7 days'),
      -- Started this week and stopped without saving.
      'stopped_7d', (select count(*) from s where s.cancelled and s.started_at >= now() - interval '7 days'),
      'open', (select jsonb_build_object(
          'sessions_30d', count(*),
          'people_30d', count(distinct d.user_id),
          'avg_min', round(avg(d.minutes)::numeric, 1),
          'capped_30d', count(*) filter (where d.minutes >= coalesce(cap, 60)))
        from done d where d.ref = 'stretch_open' and d.finished_at >= now() - interval '30 days'),
      'by_ref', coalesce((select jsonb_agg(jsonb_build_object('ref', r.ref, 'sessions_30d', r.n, 'people_30d', r.p, 'avg_min', r.a) order by r.n desc, r.ref)
        from (select d.ref, count(*) as n, count(distinct d.user_id) as p, round(avg(d.minutes)::numeric, 1) as a
              from done d where d.finished_at >= now() - interval '30 days' group by d.ref) r), '[]'::jsonb),
      'places', coalesce((select jsonb_agg(jsonb_build_object('what', e.what, 'ref', nullif(e.ref, ''), 'n_7d', e.n, 'people_7d', e.p) order by e.what, e.n desc)
        from (select x.what, case when x.what = 'open_areas' then '' else x.ref end as ref, sum(x.n) as n, count(distinct x.user_id) as p
              from public.stretch_events x
              where x.day >= current_date - 7 and not public.is_test_account(x.user_id)
              group by 1, 2) e), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_stretch_overview() from public, anon;
grant execute on function public.admin_stretch_overview() to authenticated;

create or replace function public.admin_set_stretch_config(p_open_max_min int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if p_open_max_min is null or p_open_max_min not between 5 and 240 then
    raise exception 'From 5 to 240 minutes.';
  end if;
  update public.stretch_config set open_max_min = p_open_max_min, updated_at = now() where id;
  return jsonb_build_object('open_max_min', p_open_max_min);
end;
$$;
revoke execute on function public.admin_set_stretch_config(int) from public, anon;
grant execute on function public.admin_set_stretch_config(int) to authenticated;
