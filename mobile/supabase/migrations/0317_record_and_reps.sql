-- Hound: record a walk, run, hike or ride, and count reps (Steve, Dec 2026;
-- mock-up claude.ai/artifact/We2rZ5xVdk5St2d8Yd7wSp).
--
-- A walk, run, hike or ride started in Hound is a Move session like a
-- guided routine (0270): move_record_start opens it, the phone follows the
-- GPS (in the background too) and move_record_finish saves it as a 'hound'
-- workout with its distance, climb and steps, and its route. Walking,
-- running and hiking earn nothing on top (their steps count, as always); a
-- ride earns Cycling's rate. A watch or Health workout covering the same
-- time counts instead, as for every Hound session, so a walk Hound also
-- saved to Health counts once.
--
-- Counting reps (by the camera or the phone's motion) times a strength
-- session the usual way (move_session_start 'strength' 'reps', then
-- move_session_finish with the sets, which pays the Move points and finds
-- the bests). note_rep_counts keeps how each set was counted, and
-- note_rep_event what went wrong (the pose model didn't load, the camera was
-- refused), for Admin.
--
--   rep_config            the camera's pose model (MoveNet), Admin's to change
--   admin_record_reps_overview   Admin → Overview → Fitness → Record & reps
--
-- Run this once, after 0316, in the SQL Editor.

alter table public.move_sessions drop constraint if exists move_sessions_kind_check;
alter table public.move_sessions add constraint move_sessions_kind_check
  check (kind in ('routine', 'strength', 'walk', 'run', 'hike', 'ride'));

create table if not exists public.move_routes (
  session_id uuid primary key references public.move_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('walk', 'run', 'hike', 'ride')),
  distance_mi numeric(7, 2) not null check (distance_mi >= 0),
  climb_ft int check (climb_ft is null or climb_ft >= 0),
  steps int check (steps is null or steps >= 0),
  -- [[lat, lng], ...], thinned on the phone (500 at most).
  points jsonb not null default '[]'::jsonb,
  health_saved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists move_routes_user on public.move_routes (user_id, created_at desc);
alter table public.move_routes enable row level security;
revoke all on public.move_routes from anon;
revoke insert, update, delete on public.move_routes from authenticated;
drop policy if exists "Owners can view their routes" on public.move_routes;
create policy "Owners can view their routes" on public.move_routes for select to authenticated using (user_id = auth.uid());

create table if not exists public.rep_counts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.move_sessions (id) on delete cascade,
  exercise text not null check (length(exercise) between 1 and 60),
  method text not null check (method in ('camera', 'motion')),
  reps int not null check (reps between 0 and 500),
  -- What the −1 / +1 buttons changed (the count's misses, for tuning).
  adjusted int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists rep_counts_user on public.rep_counts (user_id, created_at desc);
create index if not exists rep_counts_created on public.rep_counts (created_at desc);
alter table public.rep_counts enable row level security;
revoke all on public.rep_counts from anon, authenticated;

create table if not exists public.rep_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  event text not null check (event in ('model_failed', 'camera_denied', 'no_pose', 'motion_unavailable')),
  detail text check (detail is null or length(detail) <= 300),
  created_at timestamptz not null default now()
);
create index if not exists rep_events_created on public.rep_events (created_at desc);
alter table public.rep_events enable row level security;
revoke all on public.rep_events from anon, authenticated;

create table if not exists public.rep_config (
  id boolean primary key default true check (id),
  -- MoveNet SinglePose Lightning (TFLite, 192 × 192 in, 17 points out):
  -- downloaded by the phone the first time it counts with the camera.
  pose_model_url text not null default 'https://tfhub.dev/google/lite-model/movenet/singlepose/lightning/tflite/int8/4?lite-format=tflite',
  camera_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.rep_config (id) values (true) on conflict (id) do nothing;
alter table public.rep_config enable row level security;
revoke all on public.rep_config from anon, authenticated;


-- ── Recording ──

-- A routine or strength log (0270) no longer closes a walk being recorded:
-- counting reps halfway round keeps the walk going.
create or replace function public.move_session_start(p_kind text, p_ref text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.move_sessions;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_kind not in ('routine', 'strength') then
    raise exception 'A routine or a strength log.';
  end if;
  if p_ref is null or length(trim(p_ref)) not between 1 and 40 then
    raise exception 'Pick a routine or a template.';
  end if;
  update public.move_sessions set cancelled = true
    where user_id = me and finished_at is null and not cancelled and kind in ('routine', 'strength');
  insert into public.move_sessions (user_id, kind, ref) values (me, p_kind, trim(p_ref)) returning * into s;
  return jsonb_build_object('id', s.id, 'started_at', s.started_at);
end;
$$;
revoke execute on function public.move_session_start(text, text) from public, anon;
grant execute on function public.move_session_start(text, text) to authenticated;

create or replace function public.move_record_start(p_kind text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.move_sessions;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_kind is null or p_kind not in ('walk', 'run', 'hike', 'ride') then
    raise exception 'A walk, run, hike or ride.';
  end if;
  -- One recording at a time; a routine or strength log open meanwhile stays.
  update public.move_sessions set cancelled = true
    where user_id = me and finished_at is null and not cancelled and kind in ('walk', 'run', 'hike', 'ride');
  insert into public.move_sessions (user_id, kind, ref) values (me, p_kind, p_kind) returning * into s;
  return jsonb_build_object('id', s.id, 'started_at', s.started_at);
end;
$$;
revoke execute on function public.move_record_start(text) from public, anon;
grant execute on function public.move_record_start(text) to authenticated;

-- Save it: p_minutes moving (pauses left out), the miles, the climb, the
-- phone's steps over it, the route ([[lat, lng], ...]) and whether it was
-- also saved to Health.
create or replace function public.move_record_finish(
  p_id uuid, p_minutes int, p_distance_mi numeric, p_climb_ft int, p_steps int,
  p_route jsonb, p_health_saved boolean, p_local_date date)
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
  v_name text;
  sid text;
  mi numeric;
  top_mph numeric;
  got int;
  pts_steps int;
begin
  select * into s from public.move_sessions x where x.id = p_id and x.user_id = me for update;
  if s.id is null then
    raise exception 'That recording isn''t yours.';
  end if;
  if s.kind not in ('walk', 'run', 'hike', 'ride') then
    raise exception 'That isn''t a recording.';
  end if;
  if s.finished_at is not null or s.cancelled then
    raise exception 'That recording is closed.';
  end if;
  elapsed := ceil(extract(epoch from (now() - s.started_at)) / 60.0)::int;
  if elapsed > 720 then
    update public.move_sessions set cancelled = true where id = s.id;
    raise exception 'That recording ran over 12 hours, so it wasn''t saved.';
  end if;
  m := least(greatest(coalesce(p_minutes, elapsed), 1), greatest(elapsed, 1));
  -- Miles no faster than the activity allows over the moving time (a GPS
  -- jump can't win a challenge).
  top_mph := case s.kind when 'walk' then 6 when 'hike' then 6 when 'run' then 15 else 35 end;
  mi := round(least(greatest(coalesce(p_distance_mi, 0), 0), top_mph * m / 60.0)::numeric, 2);
  act := case when s.kind = 'ride' then 'cycling' else 'steps' end;
  v_name := case s.kind when 'walk' then 'Walking' when 'run' then 'Running' when 'hike' then 'Hiking' else 'Cycling' end;
  sid := 'hound:' || s.id::text;

  insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, logged_min, distance_mi, move_activity, move_rate, steps_during, app)
    values (me, sid, v_name, s.started_at, 'hound', m, m, mi, act, public.move_rate_of(act),
            case when s.kind = 'ride' then null else greatest(coalesce(p_steps, 0), 0) end, 'Hound');

  insert into public.move_routes (session_id, user_id, kind, distance_mi, climb_ft, steps, points, health_saved)
    values (s.id, me, s.kind, mi, greatest(coalesce(p_climb_ft, 0), 0),
            case when s.kind = 'ride' then null else greatest(coalesce(p_steps, 0), 0) end,
            case when jsonb_typeof(p_route) = 'array' and jsonb_array_length(p_route) <= 500 then p_route else '[]'::jsonb end,
            coalesce(p_health_saved, false));

  select i.pts into got from public.move_day_items(me, (now() at time zone public.workout_log_tz(me))::date) i where i.source_id = sid;
  update public.move_sessions set finished_at = now(), minutes = m, activity = act, source_id = sid, pts = coalesce(got, 0) where id = s.id;
  -- A walk, run or hike's Move points are its steps (1 a step).
  pts_steps := case when s.kind = 'ride' then coalesce(got, 0) else greatest(coalesce(p_steps, 0), 0) end;
  return jsonb_build_object(
    'minutes', m, 'distance_mi', mi, 'pts', pts_steps, 'activity', act,
    'today', public.move_points_day(me, (now() at time zone public.workout_log_tz(me))::date));
end;
$$;
revoke execute on function public.move_record_finish(uuid, int, numeric, int, int, jsonb, boolean, date) from public, anon;
grant execute on function public.move_record_finish(uuid, int, numeric, int, int, jsonb, boolean, date) to authenticated;


-- ── Counting reps ──

-- How each set was counted: [{exercise, method, reps, adjusted}].
create or replace function public.note_rep_counts(p_session uuid, p_sets jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  st jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_session is not null and not exists (select 1 from public.move_sessions x where x.id = p_session and x.user_id = me) then
    raise exception 'That session isn''t yours.';
  end if;
  if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets) > 40 then
    raise exception 'Up to 40 sets.';
  end if;
  for st in select x from jsonb_array_elements(p_sets) x loop
    continue when coalesce(st ->> 'method', '') not in ('camera', 'motion') or length(trim(coalesce(st ->> 'exercise', ''))) not between 1 and 60;
    insert into public.rep_counts (user_id, session_id, exercise, method, reps, adjusted)
      values (me, p_session, trim(st ->> 'exercise'), st ->> 'method',
              greatest(0, least(500, coalesce((st ->> 'reps')::int, 0))),
              greatest(-500, least(500, coalesce((st ->> 'adjusted')::int, 0))));
  end loop;
end;
$$;
revoke execute on function public.note_rep_counts(uuid, jsonb) from public, anon;
grant execute on function public.note_rep_counts(uuid, jsonb) to authenticated;

create or replace function public.note_rep_event(p_event text, p_detail text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_event not in ('model_failed', 'camera_denied', 'no_pose', 'motion_unavailable') then
    return;
  end if;
  -- One of each a day per person is enough to see it.
  if exists (select 1 from public.rep_events e where e.user_id = auth.uid() and e.event = p_event and e.created_at > now() - interval '1 day') then
    return;
  end if;
  insert into public.rep_events (user_id, event, detail) values (auth.uid(), p_event, left(p_detail, 300));
end;
$$;
revoke execute on function public.note_rep_event(text, text) from public, anon;
grant execute on function public.note_rep_event(text, text) to authenticated;

create or replace function public.my_rep_config()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('pose_model_url', c.pose_model_url, 'camera_enabled', c.camera_enabled)
  from public.rep_config c where c.id;
$$;
revoke execute on function public.my_rep_config() from public, anon;
grant execute on function public.my_rep_config() to authenticated;


-- ── Admin → Overview → Fitness → Record & reps ──

create or replace function public.admin_set_rep_config(p_url text, p_camera boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_url is not null and (p_url !~ '^https://' or length(p_url) > 500) then
    raise exception 'The model needs an https address.';
  end if;
  update public.rep_config set pose_model_url = coalesce(p_url, pose_model_url),
    camera_enabled = coalesce(p_camera, camera_enabled), updated_at = now() where id;
  return public.my_rep_config();
end;
$$;
revoke execute on function public.admin_set_rep_config(text, boolean) from public, anon;
grant execute on function public.admin_set_rep_config(text, boolean) to authenticated;

create or replace function public.admin_record_reps_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'record', jsonb_build_object(
      'tried', (select count(distinct r.user_id) from public.move_routes r),
      'people_7d', (select count(distinct r.user_id) from public.move_routes r where r.created_at >= since),
      'started_7d', (select count(*) from public.move_sessions s where s.kind in ('walk', 'run', 'hike', 'ride') and s.started_at >= since),
      'cancelled_7d', (select count(*) from public.move_sessions s where s.kind in ('walk', 'run', 'hike', 'ride') and s.started_at >= since and s.cancelled),
      'health_saved_7d', (select count(*) from public.move_routes r where r.created_at >= since and r.health_saved),
      'by_kind', coalesce((
        select jsonb_object_agg(k.kind, jsonb_build_object('count', k.n, 'people', k.people, 'miles', k.miles, 'minutes', k.minutes))
        from (
          select r.kind, count(*) as n, count(distinct r.user_id) as people, round(sum(r.distance_mi), 1) as miles,
                 coalesce(sum(s.minutes), 0) as minutes
          from public.move_routes r join public.move_sessions s on s.id = r.session_id
          where r.created_at >= since group by r.kind) k), '{}'::jsonb)),
    'reps', jsonb_build_object(
      'tried', (select count(distinct c.user_id) from public.rep_counts c),
      'people_7d', (select count(distinct c.user_id) from public.rep_counts c where c.created_at >= since),
      'sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since),
      'reps_7d', (select coalesce(sum(c.reps), 0) from public.rep_counts c where c.created_at >= since),
      'camera_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.method = 'camera'),
      'motion_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.method = 'motion'),
      'adjusted_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.adjusted <> 0),
      'exercises_7d', coalesce((
        select jsonb_agg(jsonb_build_object('exercise', e.exercise, 'sets', e.n, 'reps', e.reps) order by e.n desc)
        from (select c.exercise, count(*) as n, sum(c.reps) as reps from public.rep_counts c
              where c.created_at >= since group by c.exercise order by count(*) desc limit 8) e), '[]'::jsonb),
      'events_7d', coalesce((
        select jsonb_object_agg(e.event, e.n)
        from (select v.event, count(*) as n from public.rep_events v where v.created_at >= since group by v.event) e), '{}'::jsonb)),
    'config', public.my_rep_config());
end;
$$;
revoke execute on function public.admin_record_reps_overview() from public, anon;
grant execute on function public.admin_record_reps_overview() to authenticated;
