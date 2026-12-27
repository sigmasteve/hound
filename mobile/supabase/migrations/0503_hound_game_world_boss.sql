-- 0503: Hound Game's world boss (the game's project, Dec 2026; Steve there:
-- "Yes, the small version", then "I dont want it to just be a New Year's
-- Boss... This is the first world boss and should be repeatable"). Each row of
-- game.boss_events is one visit, started from Admin; New Year's weekend
-- (thunder-20261231) is the first. For a few days a neighbor, Old Thunder the
-- elk, stands in the park; players run rings round him with a
-- string of lights, and every ring by anyone comes off one bar. Empty, he sits
-- down for everyone who helped. The fight is on the phone; Hound keeps the one
-- count. The reward is the game's own (its save, once an event id): Hound pays
-- nothing (no Bones, Paw Coins, Valley points or board).
--
--   hg_boss(p_day) -> the event on now, else the latest that ended in the last
--     14 days, else null:
--     { id, boss, starts_at, ends_at, now, left, beaten_at, players,
--       mine: { rings, today, today_max }, friends: [{ id, rings }] }
--     left: the share of him left, 0..1, 0 once beaten. friends: real friends
--     (hg_are_friends: accepted, not automatic, not blocked) with a ring, most
--     first, 10 at most. An event that's off is null; one with testers_only on
--     is null for everyone but admins and test accounts.
--   hg_boss_rings(p_event, p_run, p_rings, p_seconds, p_day) -> hg_boss's
--     answer plus counted (and over: true once he's gone home).
--     - p_run: a batch's own id. Sent again it counts once and answers the
--       same counted, whenever it comes back.
--     - Refused (an error): no such event (or one this caller can't see), not
--       started yet, p_rings under 1 or over 60, more rings than
--       floor(p_seconds / seconds_per_ring) + 2 (the visit's pace, 2 to start).
--     - Counted is the smaller of what was sent and what's left of the day
--       (per_day by hg_day, and twice that in any 24 hours). The rest was play
--       for fun: counted 0, not an error. Beaten already: counted 0.
--     - Late: a batch arriving up to 10 minutes after ends_at still counts (a
--       retry of the last seconds); after that it's counted 0 with over: true,
--       not an error, so the game can drop it.
--     - A test account's rings count only while testers_only is on.
--     - Strength = greatest(floor, per_player * players), a player being
--       someone with a counted ring. beaten_at is set under one lock on the
--       event's row when total reaches it, and never clears (bar a test wipe).
--
-- Testers: while testers_only is on, admins and test accounts can play before
-- starts_at (up to ends_at), so staging can be tried without moving the dates.
-- Every batch sent while testers_only is on is marked test. Turning testers_only
-- off deletes the test batches only, rebuilds boss_rings and the totals from
-- what's left and clears beaten_at unless what's left still beats him. Turned
-- on and off again during the real weekend, real players' rings stay.
--
-- Visits: admin_hg_new_boss_visit(boss, start, end, per_player, floor) makes
-- one, off and testers only, its id <boss>-<start yyyymmdd> (New York), -2 and
-- on if taken; an id is never reused or changed (the game rewards once an id).
-- Every visit has its own total, players, rings and beaten_at; past ones are
-- kept. Two visits switched on can't overlap (refused); one starting within 14
-- days of another's end is allowed with a warning (hg_boss answers the visit
-- that's on, so someone who skipped the last would miss its reward). End now
-- sets ends_at to now. An ended visit's rings are never wiped.
--
-- Admin: admin_hg_boss_overview(), admin_hg_set_boss(...). Lowering the
-- strength to or below the total beats him at once; raising it after he's
-- beaten changes nothing. Raising it, or a new player joining, can make the bar
-- go back up a little while he's standing.
--
-- Run this once, after 0502, in the SQL Editor (it adds New Year's visit
-- switched off).

create table if not exists game.boss_events (
  id text primary key,
  boss text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  enabled boolean not null default false,
  testers_only boolean not null default true,
  per_player int not null default 60 check (per_player >= 1),
  floor int not null default 300 check (floor >= 1),
  per_day int not null default 60 check (per_day >= 1),
  -- The pace: a batch can't have more rings than its seconds allow.
  seconds_per_ring numeric not null default 2 check (seconds_per_ring > 0),
  total int not null default 0,
  players int not null default 0,
  beaten_at timestamptz,
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
alter table game.boss_events enable row level security;

create table if not exists game.boss_rings (
  event_id text not null references game.boss_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  rings int not null default 0,
  primary key (event_id, user_id, day)
);
alter table game.boss_rings enable row level security;

create table if not exists game.boss_runs (
  event_id text not null references game.boss_events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  run uuid not null,
  day date not null,
  rings int not null,
  counted int not null default 0,
  test boolean not null default false,
  at timestamptz not null default now(),
  unique (user_id, run)
);
create index if not exists game_boss_runs_event on game.boss_runs (event_id, user_id, at);
alter table game.boss_runs enable row level security;

revoke all on game.boss_events, game.boss_rings, game.boss_runs from public, anon, authenticated;

-- The first visit, New Year's: Dec 31 to Jan 3, midnight to midnight in New
-- York. Off to start.
insert into game.boss_events (id, boss, starts_at, ends_at)
values ('thunder-20261231', 'thunder', '2026-12-31 05:00+00', '2027-01-04 05:00+00')
on conflict (id) do nothing;

-- The bosses Admin can start a visit for. A new boss joins this list (and the
-- game learns it first).
create or replace function public.hg_boss_kinds()
returns text[]
language sql
immutable
as $$
  select array['thunder'];
$$;
revoke execute on function public.hg_boss_kinds() from public, anon, authenticated;

create or replace function public.hg_boss_tester(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select p.is_admin or p.is_test from public.profiles p where p.id = p_user), false);
$$;
revoke execute on function public.hg_boss_tester(uuid) from public, anon, authenticated;

create or replace function public.hg_boss_strength(e game.boss_events)
returns int
language sql
immutable
as $$
  select greatest(e.floor, e.per_player * e.players);
$$;
revoke execute on function public.hg_boss_strength(game.boss_events) from public, anon, authenticated;

-- Whether this person can see the event, and whether it's on for them now.
create or replace function public.hg_boss_visible(e game.boss_events, p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select e.enabled and (not e.testers_only or public.hg_boss_tester(p_user));
$$;
revoke execute on function public.hg_boss_visible(game.boss_events, uuid) from public, anon, authenticated;

create or replace function public.hg_boss_started(e game.boss_events, p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select now() >= e.starts_at or (e.testers_only and public.hg_boss_tester(p_user));
$$;
revoke execute on function public.hg_boss_started(game.boss_events, uuid) from public, anon, authenticated;

create or replace function public.hg_boss_json(p_event text, p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', e.id,
    'boss', e.boss,
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'now', now(),
    'left', case when e.beaten_at is not null then 0
                 else round(greatest(0, 1 - e.total::numeric / public.hg_boss_strength(e)), 4) end,
    'beaten_at', e.beaten_at,
    'players', e.players,
    'mine', jsonb_build_object(
      'rings', (select coalesce(sum(r.rings), 0) from game.boss_rings r where r.event_id = e.id and r.user_id = p_user),
      'today', (select coalesce(sum(r.rings), 0) from game.boss_rings r
                where r.event_id = e.id and r.user_id = p_user and r.day = p_day),
      'today_max', e.per_day),
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.user_id, 'rings', f.rings) order by f.rings desc, f.user_id)
      from (select r.user_id, sum(r.rings)::int as rings from game.boss_rings r
            where r.event_id = e.id and r.user_id <> p_user and public.hg_are_friends(p_user, r.user_id)
            group by r.user_id having sum(r.rings) > 0
            order by sum(r.rings) desc, r.user_id limit 10) f), '[]'::jsonb))
  from game.boss_events e where e.id = p_event;
$$;
revoke execute on function public.hg_boss_json(text, uuid, date) from public, anon, authenticated;

create or replace function public.hg_boss(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_id text;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  select e.id into v_id from game.boss_events e
   where public.hg_boss_visible(e, me) and public.hg_boss_started(e, me) and now() < e.ends_at
   order by (now() >= e.starts_at) desc, e.starts_at limit 1;
  if v_id is null then
    select e.id into v_id from game.boss_events e
     where public.hg_boss_visible(e, me) and e.ends_at <= now() and e.ends_at > now() - interval '14 days'
     order by e.ends_at desc limit 1;
  end if;
  if v_id is null then
    return null;
  end if;
  return public.hg_boss_json(v_id, me, d);
end;
$$;
revoke execute on function public.hg_boss(date) from public, anon;
grant execute on function public.hg_boss(date) to authenticated;

create or replace function public.hg_boss_rings(p_event text, p_run uuid, p_rings int, p_seconds int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  e game.boss_events;
  prior game.boss_runs;
  v_test boolean;
  v_over boolean;
  v_day int;
  v_24h int;
  v_counted int := 0;
  v_new boolean;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null then
    raise exception 'A batch needs its own id.';
  end if;
  -- One lock on the event's row: two phones finishing together give one beaten_at.
  select * into e from game.boss_events where id = p_event for update;
  if e.id is null then
    raise exception 'No such event.';
  end if;
  -- Sent before: the same answer, whenever it comes back.
  select * into prior from game.boss_runs r where r.user_id = me and r.run = p_run and r.event_id = e.id;
  if prior.run is not null then
    return public.hg_boss_json(e.id, me, d) || jsonb_build_object('counted', prior.counted);
  end if;
  if not public.hg_boss_visible(e, me) then
    raise exception 'No such event.';
  end if;
  if not public.hg_boss_started(e, me) then
    raise exception 'He isn''t here yet.';
  end if;
  if p_rings is null or p_rings < 1 or p_rings > 60 then
    raise exception 'A batch is 1 to 60 rings.';
  end if;
  if p_seconds is null or p_seconds < 0 or p_rings > floor(p_seconds / e.seconds_per_ring) + 2 then
    raise exception 'Too many rings for the time.';
  end if;

  v_test := e.testers_only;
  v_over := now() > e.ends_at + interval '10 minutes';
  if not v_over and e.beaten_at is null
     and (e.testers_only or not coalesce((select p.is_test from public.profiles p where p.id = me), false)) then
    select coalesce(sum(r.counted), 0) into v_day from game.boss_runs r
     where r.event_id = e.id and r.user_id = me and r.day = d;
    select coalesce(sum(r.counted), 0) into v_24h from game.boss_runs r
     where r.event_id = e.id and r.user_id = me and r.at > now() - interval '24 hours';
    v_counted := greatest(0, least(p_rings, e.per_day - v_day, 2 * e.per_day - v_24h));
  end if;

  insert into game.boss_runs (event_id, user_id, run, day, rings, counted, test)
  values (e.id, me, p_run, d, p_rings, v_counted, v_test);

  if v_counted > 0 then
    v_new := not exists (select 1 from game.boss_rings r where r.event_id = e.id and r.user_id = me and r.rings > 0);
    insert into game.boss_rings as r (event_id, user_id, day, rings)
    values (e.id, me, d, v_counted)
    on conflict (event_id, user_id, day) do update set rings = r.rings + excluded.rings;
    update game.boss_events b
       set total = b.total + v_counted,
           players = b.players + case when v_new then 1 else 0 end
     where b.id = e.id
     returning * into e;
    if e.total >= public.hg_boss_strength(e) then
      update game.boss_events set beaten_at = now() where id = e.id and beaten_at is null;
    end if;
  end if;

  return public.hg_boss_json(e.id, me, d)
    || jsonb_build_object('counted', v_counted)
    || case when v_over then jsonb_build_object('over', true) else '{}'::jsonb end;
end;
$$;
revoke execute on function public.hg_boss_rings(text, uuid, int, int, date) from public, anon;
grant execute on function public.hg_boss_rings(text, uuid, int, int, date) to authenticated;

-- ── Admin ── (Overview → Hound Game → World boss)

-- A visit that starts within 14 days of another's end: a word for Admin.
create or replace function public.hg_boss_warning(p_id text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select 'Starts ' || greatest(0, extract(day from (e.starts_at - o.ends_at)))::int
         || ' days after ' || o.id || ' ends: anyone who missed that one won''t see its reward once this one is on.'
  from game.boss_events e
  join game.boss_events o on o.id <> e.id and o.ends_at <= e.starts_at
       and o.ends_at > e.starts_at - interval '14 days'
  where e.id = p_id
  order by o.ends_at desc limit 1;
$$;
revoke execute on function public.hg_boss_warning(text) from public, anon, authenticated;

-- Two visits switched on can't overlap.
create or replace function public.hg_boss_check_overlap(e game.boss_events)
returns void
language plpgsql
stable
security definer set search_path = public
as $$
declare
  other text;
begin
  if not e.enabled then
    return;
  end if;
  select o.id into other from game.boss_events o
   where o.id <> e.id and o.enabled and o.starts_at < e.ends_at and e.starts_at < o.ends_at
   limit 1;
  if other is not null then
    raise exception 'That overlaps %, which is on. Move the dates or switch it off first.', other;
  end if;
end;
$$;
revoke execute on function public.hg_boss_check_overlap(game.boss_events) from public, anon, authenticated;

create or replace function public.admin_hg_boss_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object('bosses', to_jsonb(public.hg_boss_kinds()), 'events', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id, 'boss', e.boss, 'starts_at', e.starts_at, 'ends_at', e.ends_at,
      'enabled', e.enabled, 'testers_only', e.testers_only,
      'per_player', e.per_player, 'floor', e.floor, 'per_day', e.per_day,
      'seconds_per_ring', e.seconds_per_ring,
      'ended', now() >= e.ends_at,
      'warning', public.hg_boss_warning(e.id),
      'total', e.total, 'players', e.players, 'beaten_at', e.beaten_at,
      'strength', public.hg_boss_strength(e),
      'left', case when e.beaten_at is not null then 0
                   else round(greatest(0, 1 - e.total::numeric / public.hg_boss_strength(e)), 4) end,
      'on_now', e.enabled and now() >= e.starts_at and now() < e.ends_at,
      'test_rings', (select coalesce(sum(r.counted), 0) from game.boss_runs r where r.event_id = e.id and r.test),
      'played_today', (select count(distinct r.user_id) from game.boss_runs r
                       where r.event_id = e.id
                         and r.at >= ((now() at time zone 'America/New_York')::date::timestamp at time zone 'America/New_York')),
      'batches', (select count(*) from game.boss_runs r where r.event_id = e.id),
      'for_fun', (select coalesce(sum(r.rings - r.counted), 0) from game.boss_runs r where r.event_id = e.id))
      order by e.starts_at desc)
    from game.boss_events e), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_hg_boss_overview() from public, anon;
grant execute on function public.admin_hg_boss_overview() to authenticated;

-- Any argument left null keeps what's there.
create or replace function public.admin_hg_set_boss(
  p_id text,
  p_enabled boolean default null,
  p_testers_only boolean default null,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_per_player int default null,
  p_floor int default null,
  p_end_now boolean default false)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  e game.boss_events;
  was_testers boolean;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into e from game.boss_events where id = p_id for update;
  if e.id is null then
    raise exception 'No such event.';
  end if;
  if p_per_player is not null and p_per_player < 1 then
    raise exception 'Strength a player is 1 or more.';
  end if;
  if p_floor is not null and p_floor < 1 then
    raise exception 'The lowest strength is 1 or more.';
  end if;
  if coalesce(p_ends_at, e.ends_at) <= coalesce(p_starts_at, e.starts_at) then
    raise exception 'The end comes after the start.';
  end if;
  was_testers := e.testers_only;

  if coalesce(p_end_now, false) and now() < e.starts_at then
    raise exception 'It hasn''t started: switch it off instead.';
  end if;

  update game.boss_events b set
    enabled = coalesce(p_enabled, b.enabled),
    testers_only = coalesce(p_testers_only, b.testers_only),
    starts_at = coalesce(p_starts_at, b.starts_at),
    ends_at = case when coalesce(p_end_now, false) then least(b.ends_at, now()) else coalesce(p_ends_at, b.ends_at) end,
    per_player = coalesce(p_per_player, b.per_player),
    floor = coalesce(p_floor, b.floor),
    updated_at = now()
  where b.id = e.id
  returning * into e;

  perform public.hg_boss_check_overlap(e);

  -- Testers only off: the test batches go, real ones stay. Never on a visit
  -- that's over: its rings are kept.
  if was_testers and not e.testers_only and now() < e.ends_at then
    delete from game.boss_runs r where r.event_id = e.id and r.test;
    delete from game.boss_rings r where r.event_id = e.id;
    insert into game.boss_rings (event_id, user_id, day, rings)
    select r.event_id, r.user_id, r.day, sum(r.counted)::int from game.boss_runs r
     where r.event_id = e.id and r.counted > 0
     group by r.event_id, r.user_id, r.day;
    update game.boss_events b set
      total = (select coalesce(sum(r.rings), 0) from game.boss_rings r where r.event_id = b.id),
      players = (select count(distinct r.user_id) from game.boss_rings r where r.event_id = b.id and r.rings > 0)
    where b.id = e.id
    returning * into e;
    if e.beaten_at is not null and e.total < public.hg_boss_strength(e) then
      update game.boss_events set beaten_at = null where id = e.id returning * into e;
    end if;
  end if;

  -- A strength lowered to the total beats him now; beaten never clears here.
  if e.beaten_at is null and e.total > 0 and e.total >= public.hg_boss_strength(e) then
    update game.boss_events set beaten_at = now() where id = e.id;
  end if;

  return public.admin_hg_boss_overview();
end;
$$;
revoke execute on function public.admin_hg_set_boss(text, boolean, boolean, timestamptz, timestamptz, int, int, boolean) from public, anon;
grant execute on function public.admin_hg_set_boss(text, boolean, boolean, timestamptz, timestamptz, int, int, boolean) to authenticated;

-- A new visit: off and testers only, its own count from nothing.
create or replace function public.admin_hg_new_boss_visit(
  p_boss text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_per_player int default 60,
  p_floor int default 300)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_boss text := lower(trim(p_boss));
  base text;
  v_id text;
  n int := 1;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if v_boss is null or not (v_boss = any (public.hg_boss_kinds())) then
    raise exception 'No such boss.';
  end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'The end comes after the start.';
  end if;
  if coalesce(p_per_player, 0) < 1 or coalesce(p_floor, 0) < 1 then
    raise exception 'Strengths are 1 or more.';
  end if;
  -- One at a time, so two Admins making one at once get -2.
  perform pg_advisory_xact_lock(hashtext('hg_boss_new'));
  base := v_boss || '-' || to_char(p_starts_at at time zone 'America/New_York', 'YYYYMMDD');
  v_id := base;
  while exists (select 1 from game.boss_events e where e.id = v_id) loop
    n := n + 1;
    v_id := base || '-' || n;
  end loop;
  insert into game.boss_events (id, boss, starts_at, ends_at, per_player, floor)
  values (v_id, v_boss, p_starts_at, p_ends_at, p_per_player, p_floor);
  return public.admin_hg_boss_overview() || jsonb_build_object('made', v_id);
end;
$$;
revoke execute on function public.admin_hg_new_boss_visit(text, timestamptz, timestamptz, int, int) from public, anon;
grant execute on function public.admin_hg_new_boss_visit(text, timestamptz, timestamptz, int, int) to authenticated;
