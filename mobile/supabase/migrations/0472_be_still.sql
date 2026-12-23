-- 0472: Be still, the third of stretching, breath work and meditation:
-- winding down and sleep (Steve, Dec 2026: "meditations to wind down or even
-- sleep meditations"; S1-S6 on the design canvas; the voice is the phone's to
-- start, "Phone's voice now, recorded later").
--
-- The sessions are the app's (still/sessions.ts): Wind down (5-10 minutes:
-- Let the day go, Body scan, After a run / ride / lifting) and Sleep (20-40
-- minutes: Body scan to sleep, the night walk, Just sound with a timer). Each
-- start says its voice (spoken, words, off), its sound under it (rain,
-- crickets, fire, brown noise, quiet) and when the sound stops (with the
-- voice, +15, +30, an hour), and how long it plans to play (planned_s).
--
-- No Move points (lying still isn't moving). A session of min_seconds (120)
-- or more counts: calm minutes, the day's first calm session pays
-- breath_config.first_bones (shared with Breathe: one breath_bones row a day,
-- whichever comes first), and the Hound streak ('calm'). Its day is the night
-- it started, so a sleep session past midnight counts for the evening.
--
-- A sleep session often ends with the phone asleep and Hound closed: the
-- phone finishes it the next time it can, and one left open past its plan is
-- closed at its plan's length (still_close_stale, from still_state and
-- still_start).
--
-- Run it once in the SQL Editor before the app's update.

create table if not exists public.still_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  min_seconds int not null default 120 check (min_seconds between 10 and 1800),
  -- The most one session counts, a sound left on all night included.
  max_seconds int not null default 7200 check (max_seconds between 600 and 28800),
  updated_at timestamptz not null default now()
);
insert into public.still_config (id) values (true) on conflict do nothing;
alter table public.still_config enable row level security;
revoke all on public.still_config from anon, authenticated;

create table if not exists public.still_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  session text not null,
  kind text not null check (kind in ('wind', 'sleep')),
  voice text not null default 'words' check (voice in ('spoken', 'words', 'off')),
  sound text not null default 'quiet' check (sound in ('rain', 'crickets', 'fire', 'brown', 'quiet')),
  -- Minutes the sound plays on after the voice: 0, 15, 30, 60 (Just sound:
  -- its whole length).
  timer_min int not null default 0 check (timer_min between 0 and 240),
  planned_s int not null check (planned_s between 60 and 28800),
  place text not null default '',
  started_at timestamptz not null default now(),
  day date not null,
  finished_at timestamptz,
  seconds int,
  -- Seconds it played with the phone locked or Hound in the background.
  locked_s int not null default 0,
  -- How it ended: 'done' (played to the end), 'end' (ended by hand),
  -- 'later' (finished the next time Hound opened), 'stale' (closed by the
  -- server at its plan's length).
  ended text check (ended in ('done', 'end', 'later', 'stale')),
  counted boolean not null default false,
  bones int not null default 0,
  cancelled boolean not null default false
);
create index if not exists still_sessions_user on public.still_sessions (user_id, started_at desc);
alter table public.still_sessions enable row level security;
revoke all on public.still_sessions from anon, authenticated;

-- Counts a finished session: calm minutes, the day's Bones (shared with
-- Breathe), the streak.
create or replace function public.still_count(p_id uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  s public.still_sessions;
  bones int;
  got int;
  paid int := 0;
begin
  select * into s from public.still_sessions where id = p_id;
  if s.seconds < (select min_seconds from public.still_config where id) then
    return 0;
  end if;
  update public.still_sessions set counted = true where id = p_id;
  select first_bones into bones from public.breath_config where id;
  if coalesce(bones, 0) > 0 then
    insert into public.breath_bones (user_id, day, bones) values (s.user_id, s.day, bones)
      on conflict do nothing;
    get diagnostics got = row_count;
    if got > 0 then
      paid := bones;
      update public.profiles set bones_balance = bones_balance + paid where id = s.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (s.user_id, 'be_still', 0, 0, paid);
      update public.still_sessions set bones = paid where id = p_id;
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
revoke execute on function public.still_count(uuid) from public, anon, authenticated;

-- Closes the person's sessions left open past their plan (and an hour), at
-- the plan's length: the phone that started it went to sleep with it.
create or replace function public.still_close_stale(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  mx int;
begin
  select max_seconds into mx from public.still_config where id;
  for r in
    select s.id, s.planned_s from public.still_sessions s
    where s.user_id = p_user and s.finished_at is null and not s.cancelled
      and s.started_at + make_interval(secs => s.planned_s) + interval '1 hour' < now()
  loop
    update public.still_sessions set finished_at = now(), seconds = least(r.planned_s, mx), ended = 'stale'
      where id = r.id;
    perform public.still_count(r.id);
  end loop;
end;
$$;
revoke execute on function public.still_close_stale(uuid) from public, anon, authenticated;

create or replace function public.still_calm_min_week(p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(round(sum(x.seconds) / 60.0)::int, 0) from (
    select b.seconds from public.breath_sessions b where b.user_id = p_user and b.counted and b.day > p_day - 7
    union all
    select s.seconds from public.still_sessions s where s.user_id = p_user and s.counted and s.day > p_day - 7
  ) x;
$$;
revoke execute on function public.still_calm_min_week(uuid, date) from public, anon, authenticated;

-- Be still's page (S1, S5): open or not, today's Bones, this month's nights,
-- calm minutes this week, the last sessions, and the one just finished that
-- the phone hasn't shown yet.
create or replace function public.still_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.still_config;
  today date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  perform public.still_close_stale(me);
  select * into c from public.still_config where id;
  today := public.hound_streak_today(me);
  return jsonb_build_object(
    'enabled', c.enabled,
    'min_seconds', c.min_seconds,
    'first_bones', (select first_bones from public.breath_config where id),
    'bones_today', exists (select 1 from public.breath_bones b where b.user_id = me and b.day = today),
    'calm_min_week', public.still_calm_min_week(me, today),
    'nights_month', (select count(distinct s.day) from public.still_sessions s
                     where s.user_id = me and s.counted and s.kind = 'sleep'
                       and date_trunc('month', s.day) = date_trunc('month', today)),
    'sessions', (select count(*) from public.still_sessions s where s.user_id = me and s.counted),
    'recent', coalesce((select jsonb_agg(x order by x.at desc) from (
        select jsonb_build_object('id', s.id, 'session', s.session, 'kind', s.kind, 'day', s.day,
                 'seconds', s.seconds, 'sound', s.sound, 'bones', s.bones, 'ended', s.ended) as x, s.finished_at as at
        from public.still_sessions s where s.user_id = me and s.counted
        order by s.finished_at desc limit 10) x), '[]'::jsonb),
    'open', (select jsonb_build_object('id', s.id, 'session', s.session, 'started_at', s.started_at, 'planned_s', s.planned_s)
             from public.still_sessions s where s.user_id = me and s.finished_at is null and not s.cancelled
             order by s.started_at desc limit 1)
  );
end;
$$;
revoke execute on function public.still_state() from public, anon;
grant execute on function public.still_state() to authenticated;

create or replace function public.still_start(p_session text, p_kind text, p_planned_s int,
  p_voice text default 'words', p_sound text default 'quiet', p_timer_min int default 0, p_place text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  sid uuid;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.still_config where id and enabled) then
    raise exception 'Be still is resting for now.';
  end if;
  if p_kind not in ('wind', 'sleep') or coalesce(p_session, '') !~ '^[a-z_]{2,20}$' then
    raise exception 'Not a Be still session.';
  end if;
  if p_voice not in ('spoken', 'words', 'off') or p_sound not in ('rain', 'crickets', 'fire', 'brown', 'quiet') then
    raise exception 'Not a voice or a sound Hound has.';
  end if;
  if coalesce(p_planned_s, 0) not between 60 and 28800 or coalesce(p_timer_min, 0) not between 0 and 240 then
    raise exception 'Not a length Hound plays.';
  end if;
  -- One going at a time: an older one still open is finished where it got to.
  update public.still_sessions s set finished_at = now(), ended = 'later',
      seconds = least(s.planned_s, extract(epoch from now() - s.started_at)::int, (select max_seconds from public.still_config where id))
    where s.user_id = me and s.finished_at is null and not s.cancelled
    returning s.id into sid;
  if sid is not null then
    perform public.still_count(sid);
  end if;
  insert into public.still_sessions (user_id, session, kind, voice, sound, timer_min, planned_s, place, day)
    values (me, p_session, p_kind, p_voice, p_sound, coalesce(p_timer_min, 0), p_planned_s,
            left(coalesce(p_place, ''), 20), public.hound_streak_today(me))
    returning id into sid;
  return jsonb_build_object('id', sid);
end;
$$;
revoke execute on function public.still_start(text, text, int, text, text, int, text) from public, anon;
grant execute on function public.still_start(text, text, int, text, text, int, text) to authenticated;

create or replace function public.still_finish(p_id uuid, p_seconds int, p_locked_s int default 0, p_ended text default 'done')
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  s public.still_sessions;
  secs int;
  paid int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into s from public.still_sessions where id = p_id and user_id = me for update;
  if s.id is null or s.cancelled then
    raise exception 'That session isn''t going.';
  end if;
  if s.finished_at is null then
    -- No more than the time since it started, the plan, or the most one counts.
    secs := greatest(0, least(coalesce(p_seconds, 0), extract(epoch from now() - s.started_at)::int + 5,
                              s.planned_s + 60, (select max_seconds from public.still_config where id)));
    update public.still_sessions set finished_at = now(), seconds = secs,
        locked_s = greatest(0, least(coalesce(p_locked_s, 0), secs)),
        ended = case when p_ended in ('done', 'end', 'later') then p_ended else 'done' end
      where id = p_id;
    paid := public.still_count(p_id);
  else
    paid := s.bones;
  end if;
  select * into s from public.still_sessions where id = p_id;
  return jsonb_build_object(
    'seconds', s.seconds, 'counted', s.counted, 'bones', paid, 'kind', s.kind, 'session', s.session,
    'calm_min_week', public.still_calm_min_week(me, s.day),
    'nights_month', (select count(distinct x.day) from public.still_sessions x
                     where x.user_id = me and x.counted and x.kind = 'sleep'
                       and date_trunc('month', x.day) = date_trunc('month', s.day)));
end;
$$;
revoke execute on function public.still_finish(uuid, int, int, text) from public, anon;
grant execute on function public.still_finish(uuid, int, int, text) to authenticated;

create or replace function public.still_cancel(p_id uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.still_sessions set cancelled = true
  where id = p_id and user_id = auth.uid() and finished_at is null;
$$;
revoke execute on function public.still_cancel(uuid) from public, anon;
grant execute on function public.still_cancel(uuid) to authenticated;

-- Admin → Overview → Fitness → Be still (S6).
create or replace function public.admin_still_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.still_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.still_config where id;
  return (
    with s as (
      select x.* from public.still_sessions x where not public.is_test_account(x.user_id)
    ), w as (
      select * from s where s.started_at >= now() - interval '7 days'
    ), done as (
      select * from s where s.counted
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'min_seconds', c.min_seconds, 'max_seconds', c.max_seconds),
      'tried', (select count(distinct d.user_id) from done d),
      'people_7d', (select count(distinct d.user_id) from done d where d.started_at >= now() - interval '7 days'),
      'people_30d', (select count(distinct d.user_id) from done d where d.started_at >= now() - interval '30 days'),
      'started_7d', (select count(*) from w),
      'counted_7d', (select count(*) from w where w.counted),
      'played_out_7d', (select count(*) from w where w.ended in ('done', 'stale')),
      'ended_7d', (select count(*) from w where w.ended in ('end', 'later') or w.cancelled),
      'minutes_7d', (select coalesce(round(sum(w.seconds) / 60.0), 0)::int from w where w.counted),
      'locked_7d', (select count(*) from w where w.locked_s >= 60),
      'bones_7d', (select coalesce(sum(w.bones), 0) from w),
      'voice', coalesce((select jsonb_object_agg(v.voice, v.n) from (select w.voice, count(*) n from w group by 1) v), '{}'::jsonb),
      'sound', coalesce((select jsonb_object_agg(v.sound, v.n) from (select w.sound, count(*) n from w group by 1) v), '{}'::jsonb),
      'timer', coalesce((select jsonb_object_agg(v.t, v.n) from (select w.timer_min::text t, count(*) n from w where w.kind = 'sleep' group by 1) v), '{}'::jsonb),
      'sessions', coalesce((select jsonb_agg(jsonb_build_object('session', x.session, 'kind', x.kind, 'n', x.n, 'people', x.people, 'avg_min', x.avg_min)
                              order by x.n desc) from (
          select d.session, d.kind, count(*) n, count(distinct d.user_id) people, round(avg(d.seconds) / 60.0, 1) avg_min
          from done d where d.started_at >= now() - interval '30 days' group by 1, 2) x), '[]'::jsonb),
      'places', coalesce((select jsonb_object_agg(p.place, p.n) from
        (select d.place, count(*) n from done d where d.started_at >= now() - interval '30 days' and d.place <> '' group by 1) p), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_still_overview() from public, anon;
grant execute on function public.admin_still_overview() to authenticated;

create or replace function public.admin_set_still_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles x where x.id = auth.uid() and x.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.still_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    min_seconds = coalesce((p ->> 'min_seconds')::int, min_seconds),
    max_seconds = coalesce((p ->> 'max_seconds')::int, max_seconds),
    updated_at = now()
  where id;
  return public.admin_still_overview() -> 'config';
end;
$$;
revoke execute on function public.admin_set_still_config(jsonb) from public, anon;
grant execute on function public.admin_set_still_config(jsonb) to authenticated;
