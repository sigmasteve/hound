-- 0469: Breathe, the second of stretching, breath work and meditation
-- (Steve, Dec 2026: "breath work (multiple levels)", "breathwork for
-- improving cardio fitness (so I do want longer holds, and we can just add a
-- disclaimer)"; C3, C4, C6-C9 on the design canvas).
--
-- Two tracks of five levels, each opening after breath_config.unlock_after
-- (5) sessions of the one before:
--   Calm:   1 Calm (in 4, out 6), 2 Box, 3 Sigh it out, 4 Wind down (4-7-8),
--           5 Steady. The phone paces them.
--   Cardio: 1 Nose only (an easy run or ride recorded in Hound with the nose
--           cue, breath_nose_done), 2 Exhale holds, 3 Walking holds, 4 Long
--           holds, 5 Hold ladder. A hold counts up and the person ends it; the
--           phone stops it at the level's cap (cap_exhale ... cap_ladder).
--           Every hold comes after easy breathing, never fast breathing.
--           Levels 2+ need the safety sheet ticked (18 and over), and 4 and 5
--           their own tick; anyone who told Fasting they're under 16 gets
--           Nose only.
-- No Move points (sitting still isn't moving). A session of min_seconds (60)
-- or more counts: calm minutes, the day's first pays first_bones (25), and it
-- keeps the Hound streak (hound_streak_days.how 'calm'). Best holds are the
-- person's own: no board.
--
-- Run it once in the SQL Editor before the app's update.

create table if not exists public.breath_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  first_bones int not null default 25 check (first_bones between 0 and 500),
  unlock_after int not null default 5 check (unlock_after between 1 and 50),
  min_seconds int not null default 60 check (min_seconds between 10 and 600),
  cap_exhale int not null default 60 check (cap_exhale between 10 and 180),
  cap_walk int not null default 45 check (cap_walk between 10 and 180),
  cap_long int not null default 90 check (cap_long between 10 and 180),
  cap_ladder int not null default 120 check (cap_ladder between 10 and 180),
  nose_min int not null default 10 check (nose_min between 1 and 120),
  updated_at timestamptz not null default now()
);
insert into public.breath_config (id) values (true) on conflict do nothing;
alter table public.breath_config enable row level security;
revoke all on public.breath_config from anon, authenticated;

create table if not exists public.breath_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  track text not null check (track in ('calm', 'cardio')),
  level int not null check (level between 1 and 5),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  seconds int,
  day date,
  -- Cardio's holds, in seconds, and the longest.
  holds int[],
  best_hold_s int,
  -- Where it was started: the list, Move, the Move ring, Fasting.
  place text not null default '',
  -- Nose only: the recording it was.
  record_id uuid unique,
  counted boolean not null default false,
  bones int not null default 0,
  cancelled boolean not null default false
);
create index if not exists breath_sessions_user on public.breath_sessions (user_id, started_at desc);
alter table public.breath_sessions enable row level security;
revoke all on public.breath_sessions from anon, authenticated;

-- The safety sheet's ticks: level 2 (the Cardio track), and 4 and 5 again.
create table if not exists public.breath_safety (
  user_id uuid not null references public.profiles(id) on delete cascade,
  level int not null check (level in (2, 4, 5)),
  ticked_at timestamptz not null default now(),
  primary key (user_id, level)
);
alter table public.breath_safety enable row level security;
revoke all on public.breath_safety from anon, authenticated;

-- One first-of-the-day payout.
create table if not exists public.breath_bones (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  bones int not null,
  primary key (user_id, day)
);
alter table public.breath_bones enable row level security;
revoke all on public.breath_bones from anon, authenticated;

-- The Hound streak takes a breath session too.
alter table public.hound_streak_days drop constraint if exists hound_streak_days_how_check;
alter table public.hound_streak_days add constraint hound_streak_days_how_check
  check (how in ('move', 'game', 'fast', 'freeze', 'calm'));

create or replace function public.breath_under16(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.fasting_profiles f where f.user_id = p_user and f.age = 'under');
$$;
revoke execute on function public.breath_under16(uuid) from public, anon, authenticated;

-- How many counted sessions of a level.
create or replace function public.breath_done(p_user uuid, p_track text, p_level int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(*)::int from public.breath_sessions s
  where s.user_id = p_user and s.track = p_track and s.level = p_level and s.counted;
$$;
revoke execute on function public.breath_done(uuid, text, int) from public, anon, authenticated;

create or replace function public.breath_cap(p_level int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case p_level when 2 then c.cap_exhale when 3 then c.cap_walk when 4 then c.cap_long when 5 then c.cap_ladder end
  from public.breath_config c where c.id;
$$;
revoke execute on function public.breath_cap(int) from public, anon, authenticated;

-- Open for this person? null when it is, else why not.
create or replace function public.breath_why_locked(p_user uuid, p_track text, p_level int)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.breath_config;
begin
  select * into c from public.breath_config where id;
  if p_track = 'cardio' and p_level >= 2 and public.breath_under16(p_user) then
    return 'under16';
  end if;
  if p_level > 1 and public.breath_done(p_user, p_track, p_level - 1) < c.unlock_after then
    return 'locked';
  end if;
  if p_track = 'cardio' and p_level >= 2 then
    if not exists (select 1 from public.breath_safety b where b.user_id = p_user and b.level = 2) then
      return 'safety';
    end if;
    if p_level >= 4 and not exists (select 1 from public.breath_safety b where b.user_id = p_user and b.level = p_level) then
      return 'safety';
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.breath_why_locked(uuid, text, int) from public, anon, authenticated;

-- What the Breathe screen shows.
create or replace function public.breath_state()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.breath_config;
  today date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.breath_config where id;
  today := public.hound_streak_today(me);
  return jsonb_build_object(
    'enabled', c.enabled,
    'unlock_after', c.unlock_after,
    'min_seconds', c.min_seconds,
    'first_bones', c.first_bones,
    'bones_today', exists (select 1 from public.breath_bones b where b.user_id = me and b.day = today),
    'under16', public.breath_under16(me),
    'nose_min', c.nose_min,
    'caps', jsonb_build_object('2', c.cap_exhale, '3', c.cap_walk, '4', c.cap_long, '5', c.cap_ladder),
    'safety', coalesce((select jsonb_agg(b.level order by b.level) from public.breath_safety b where b.user_id = me), '[]'::jsonb),
    'calm_min_week', coalesce((select round(sum(s.seconds) / 60.0)::int from public.breath_sessions s
                               where s.user_id = me and s.counted and s.day > today - 7), 0),
    'levels', (select jsonb_agg(jsonb_build_object(
                  'track', t.track, 'level', l.level,
                  'done', public.breath_done(me, t.track, l.level),
                  'best_hold', (select max(s.best_hold_s) from public.breath_sessions s
                                where s.user_id = me and s.track = t.track and s.level = l.level and s.counted),
                  'locked', public.breath_why_locked(me, t.track, l.level))
                order by t.track, l.level)
               from (values ('calm'), ('cardio')) t(track), generate_series(1, 5) l(level))
  );
end;
$$;
revoke execute on function public.breath_state() from public, anon;
grant execute on function public.breath_state() to authenticated;

-- The safety sheet ticked (C9).
create or replace function public.breath_tick_safety(p_level int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_level not in (2, 4, 5) then
    raise exception 'Not a level with a safety sheet.';
  end if;
  if public.breath_under16(me) then
    raise exception 'Breath holds are for 18 and over.';
  end if;
  insert into public.breath_safety (user_id, level) values (me, p_level) on conflict do nothing;
  if p_level >= 4 then
    insert into public.breath_safety (user_id, level) values (me, 2) on conflict do nothing;
  end if;
  return public.breath_state();
end;
$$;
revoke execute on function public.breath_tick_safety(int) from public, anon;
grant execute on function public.breath_tick_safety(int) to authenticated;

create or replace function public.breath_start(p_track text, p_level int, p_place text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  why text;
  sid uuid;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.breath_config where id and enabled) then
    raise exception 'Breathe is resting for now.';
  end if;
  if p_track not in ('calm', 'cardio') or p_level not between 1 and 5 then
    raise exception 'Not a Breathe level.';
  end if;
  if p_track = 'cardio' and p_level = 1 then
    raise exception 'Nose only is on a run or ride: record one with the nose cue.';
  end if;
  why := public.breath_why_locked(me, p_track, p_level);
  if why = 'under16' then
    raise exception 'Breath holds are for 18 and over.';
  elsif why = 'safety' then
    raise exception 'Read the safety sheet first.';
  elsif why = 'locked' then
    raise exception 'Open the level before it first.';
  end if;
  -- One going at a time: an older one left open is closed.
  update public.breath_sessions set cancelled = true
    where user_id = me and finished_at is null and not cancelled;
  insert into public.breath_sessions (user_id, track, level, place)
    values (me, p_track, p_level, left(coalesce(p_place, ''), 20))
    returning id into sid;
  return jsonb_build_object('id', sid, 'cap', public.breath_cap(p_level));
end;
$$;
revoke execute on function public.breath_start(text, int, text) from public, anon;
grant execute on function public.breath_start(text, int, text) to authenticated;

-- Counts a finished session: calm minutes, the day's Bones, the streak.
create or replace function public.breath_count(p_id uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  s public.breath_sessions;
  c public.breath_config;
  got int;
  paid int := 0;
begin
  select * into s from public.breath_sessions where id = p_id;
  select * into c from public.breath_config where id;
  if s.seconds < c.min_seconds then
    return 0;
  end if;
  update public.breath_sessions set counted = true where id = p_id;
  if c.first_bones > 0 then
    insert into public.breath_bones (user_id, day, bones) values (s.user_id, s.day, c.first_bones)
      on conflict do nothing;
    get diagnostics got = row_count;
    if got > 0 then
      paid := c.first_bones;
      update public.profiles set bones_balance = bones_balance + paid where id = s.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (s.user_id, 'breathe', 0, 0, paid);
      update public.breath_sessions set bones = paid where id = p_id;
    end if;
  end if;
  begin
    if exists (select 1 from public.hound_streak_config where enabled) then
      perform public.hound_streak_mark(s.user_id, s.day, 'calm');
    end if;
  exception when others then
    null;
  end;
  return paid;
end;
$$;
revoke execute on function public.breath_count(uuid) from public, anon, authenticated;

create or replace function public.breath_finish(p_id uuid, p_seconds int, p_holds int[] default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.breath_sessions;
  cap int;
  secs int;
  hs int[];
  paid int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into s from public.breath_sessions where id = p_id and user_id = me for update;
  if s.id is null or s.cancelled then
    raise exception 'That session isn''t going.';
  end if;
  if s.finished_at is not null then
    return jsonb_build_object('seconds', s.seconds, 'counted', s.counted, 'bones', s.bones, 'best_hold', s.best_hold_s);
  end if;
  -- No more than the time since it started, and an hour at most.
  secs := greatest(0, least(coalesce(p_seconds, 0), extract(epoch from now() - s.started_at)::int + 5, 3600));
  if s.track = 'cardio' and p_holds is not null then
    cap := public.breath_cap(s.level);
    select array_agg(least(greatest(h, 0), cap + 2) order by o) into hs
      from unnest(p_holds[1:12]) with ordinality as x(h, o);
  end if;
  update public.breath_sessions set finished_at = now(), seconds = secs, day = public.hound_streak_today(me),
    holds = hs, best_hold_s = (select max(h) from unnest(hs) h)
    where id = p_id;
  paid := public.breath_count(p_id);
  select * into s from public.breath_sessions where id = p_id;
  return jsonb_build_object(
    'seconds', s.seconds, 'counted', s.counted, 'bones', paid, 'best_hold', s.best_hold_s,
    'calm_min_week', coalesce((select round(sum(x.seconds) / 60.0)::int from public.breath_sessions x
                               where x.user_id = me and x.counted and x.day > s.day - 7), 0),
    'opened', case when s.counted and s.level < 5 and public.breath_done(me, s.track, s.level) = (select unlock_after from public.breath_config where id)
                   then s.level + 1 end);
end;
$$;
revoke execute on function public.breath_finish(uuid, int, int[]) from public, anon;
grant execute on function public.breath_finish(uuid, int, int[]) to authenticated;

create or replace function public.breath_cancel(p_id uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.breath_sessions set cancelled = true
  where id = p_id and user_id = auth.uid() and finished_at is null;
$$;
revoke execute on function public.breath_cancel(uuid) from public, anon;
grant execute on function public.breath_cancel(uuid) to authenticated;

-- Nose only: an easy run, walk, hike or ride recorded in Hound with the nose
-- cue on, nose_min minutes or more, counts as a Cardio level 1 session, once.
create or replace function public.breath_nose_done(p_record uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r public.move_sessions;
  c public.breath_config;
  sid uuid;
  paid int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.breath_config where id;
  select * into r from public.move_sessions where id = p_record and user_id = me;
  if r.id is null or r.kind not in ('walk', 'run', 'hike', 'ride') or r.finished_at is null or r.cancelled then
    raise exception 'Not a finished recording.';
  end if;
  if exists (select 1 from public.breath_sessions where record_id = p_record) then
    return jsonb_build_object('counted', true, 'bones', 0, 'again', true);
  end if;
  if coalesce(r.minutes, 0) < c.nose_min then
    return jsonb_build_object('counted', false, 'bones', 0, 'short', true, 'nose_min', c.nose_min);
  end if;
  insert into public.breath_sessions (user_id, track, level, started_at, finished_at, seconds, day, place, record_id)
    values (me, 'cardio', 1, r.started_at, r.finished_at, least(r.minutes, 60) * 60, public.hound_streak_today(me), 'record', p_record)
    returning id into sid;
  paid := public.breath_count(sid);
  return jsonb_build_object('counted', true, 'bones', paid,
    'done', public.breath_done(me, 'cardio', 1));
end;
$$;
revoke execute on function public.breath_nose_done(uuid) from public, anon;
grant execute on function public.breath_nose_done(uuid) to authenticated;

create or replace function public.admin_breath_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.breath_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.breath_config where id;
  return (
    with s as (
      select x.* from public.breath_sessions x where not public.is_test_account(x.user_id)
    ), done as (
      select * from s where s.counted
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'first_bones', c.first_bones, 'unlock_after', c.unlock_after,
        'min_seconds', c.min_seconds, 'cap_exhale', c.cap_exhale, 'cap_walk', c.cap_walk, 'cap_long', c.cap_long,
        'cap_ladder', c.cap_ladder, 'nose_min', c.nose_min),
      'tried', (select count(distinct d.user_id) from done d),
      'people_7d', (select count(distinct d.user_id) from done d where d.finished_at >= now() - interval '7 days'),
      'people_30d', (select count(distinct d.user_id) from done d where d.finished_at >= now() - interval '30 days'),
      'sessions_7d', (select count(*) from done d where d.finished_at >= now() - interval '7 days'),
      'minutes_7d', (select coalesce(round(sum(d.seconds) / 60.0), 0)::int from done d where d.finished_at >= now() - interval '7 days'),
      'stopped_7d', (select count(*) from s where (s.cancelled or (s.finished_at is not null and not s.counted)) and s.started_at >= now() - interval '7 days'),
      'bones_7d', (select coalesce(sum(d.bones), 0) from done d where d.finished_at >= now() - interval '7 days'),
      'cardio_people', (select count(distinct d.user_id) from done d where d.track = 'cardio'),
      'safety', jsonb_build_object(
        '2', (select count(*) from public.breath_safety b where b.level = 2 and not public.is_test_account(b.user_id)),
        '4', (select count(*) from public.breath_safety b where b.level = 4 and not public.is_test_account(b.user_id)),
        '5', (select count(*) from public.breath_safety b where b.level = 5 and not public.is_test_account(b.user_id))),
      'levels', (select jsonb_agg(jsonb_build_object(
          'track', t.track, 'level', l.level,
          'sessions_30d', (select count(*) from done d where d.track = t.track and d.level = l.level and d.finished_at >= now() - interval '30 days'),
          'people', (select count(distinct d.user_id) from done d where d.track = t.track and d.level = l.level),
          'avg_min', (select round(avg(d.seconds) / 60.0, 1) from done d where d.track = t.track and d.level = l.level and d.finished_at >= now() - interval '30 days'),
          'avg_best_hold', (select round(avg(d.best_hold_s)) from done d where d.track = t.track and d.level = l.level and d.best_hold_s is not null and d.finished_at >= now() - interval '30 days'),
          'at_cap', (select count(*) from done d where d.track = 'cardio' and d.level = l.level and l.level >= 2
                     and d.best_hold_s >= public.breath_cap(l.level) and d.finished_at >= now() - interval '30 days'))
        order by t.track, l.level)
        from (values ('calm'), ('cardio')) t(track), generate_series(1, 5) l(level)),
      'places', coalesce((select jsonb_object_agg(p.place, p.n) from
        (select nullif(d.place, '') as place, count(*) n from done d where d.finished_at >= now() - interval '30 days' and d.place <> '' group by 1) p), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_breath_overview() from public, anon;
grant execute on function public.admin_breath_overview() to authenticated;

create or replace function public.admin_set_breath_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles x where x.id = auth.uid() and x.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.breath_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    first_bones = coalesce((p ->> 'first_bones')::int, first_bones),
    unlock_after = coalesce((p ->> 'unlock_after')::int, unlock_after),
    min_seconds = coalesce((p ->> 'min_seconds')::int, min_seconds),
    cap_exhale = coalesce((p ->> 'cap_exhale')::int, cap_exhale),
    cap_walk = coalesce((p ->> 'cap_walk')::int, cap_walk),
    cap_long = coalesce((p ->> 'cap_long')::int, cap_long),
    cap_ladder = coalesce((p ->> 'cap_ladder')::int, cap_ladder),
    nose_min = coalesce((p ->> 'nose_min')::int, nose_min),
    updated_at = now()
  where id;
  return public.admin_breath_overview() -> 'config';
end;
$$;
revoke execute on function public.admin_set_breath_config(jsonb) from public, anon;
grant execute on function public.admin_set_breath_config(jsonb) to authenticated;
