-- 0486: the hound game (sigmasteve/hound-game; Steve, Dec 2026: "everything
-- should lead to a leaderboard", "I want to build out hound-game during the
-- next 3-4 days", "They can absolutely create a sign up in the game without
-- Hound"). A separate app that signs in with the same Hound account. Its
-- server side lives here: its tables in a schema of their own that the API
-- doesn't serve, reached only through these functions:
--
--   hg_hello(version)     after every sign-in or open: notes the player, and
--                         whether their account was made in the game. Returns
--                         the hound's name and whether to ask for one (the
--                         game names it with 0483's hound_intro_name).
--   hg_levels(day)        the levels that are on, each with the seed to deal
--                         today, the same for everyone.
--   hg_submit_score(...)  a finished puzzle. Refused past what the level
--                         allows; the same run sent twice counts once.
--   hg_board(...)         Top (100) or Friends, for a day or all time, names by
--                         Hound's rule (board_name), test accounts left out.
--   hg_friends()          friends by the name they chose to show.
--   admin_hg_overview(), admin_hg_set_level(...)
--                         Admin -> Overview -> Games -> The hound game. A new
--                         level is added there, with no migration.
--
-- Nothing here pays Bones, reads Health or touches the Hound streak. The
-- score is the phone's word inside the level's limits; a replay of the moves
-- (as Pup Up's) can come later.
--
-- Run this once, after 0485, in the SQL Editor.

create schema if not exists game;
revoke all on schema game from public, anon, authenticated;

create table if not exists game.players (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  version text,
  -- The account was made by signing in to the game, not in Hound.
  made_here boolean not null default false
);
alter table game.players enable row level security;

create table if not exists game.levels (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  name text not null check (char_length(name) between 1 and 60),
  sort int not null default 0,
  -- A fixed deal, or null for a new one each day.
  seed bigint check (seed is null or seed between 1 and 4294967295),
  moves int not null check (moves between 1 and 1000),
  max_score int not null check (max_score between 1 and 10000000),
  min_seconds int not null default 5 check (min_seconds between 0 and 3600),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table game.levels enable row level security;

-- The first puzzle (src/match/rules.ts's BRIDGE). 1,500 deals played for the
-- most points topped out at 15,240, half of them under 4,600.
insert into game.levels (id, name, sort, seed, moves, max_score, min_seconds)
values ('bridge', 'The bridge', 1, null, 18, 25000, 8)
on conflict (id) do nothing;

create table if not exists game.scores (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The phone's own id for this run, so a retry counts once.
  run_id uuid not null,
  level_id text not null references game.levels (id) on delete cascade,
  day date not null,
  seed bigint not null,
  score int not null check (score >= 0),
  moves_left int not null check (moves_left >= 0),
  seconds int not null check (seconds >= 0),
  won boolean not null,
  at timestamptz not null default now(),
  unique (user_id, run_id)
);
create index if not exists game_scores_board on game.scores (level_id, day, score desc);
create index if not exists game_scores_user on game.scores (user_id, at);
alter table game.scores enable row level security;

revoke all on all tables in schema game from public, anon, authenticated;
revoke all on all sequences in schema game from public, anon, authenticated;

-- The deal for a level on a day: its own seed, else one from the day.
create or replace function public.hg_seed(p_level text, p_day date)
returns bigint
language sql
stable
security definer set search_path = public
as $$
  select coalesce(l.seed, (('x' || left(md5(l.id || ':' || to_char(p_day, 'YYYY-MM-DD')), 7))::bit(28)::int % 100000) + 1)::bigint
  from game.levels l where l.id = p_level;
$$;
revoke execute on function public.hg_seed(text, date) from public, anon, authenticated;

-- The phone's own day, within a day of the server's.
create or replace function public.hg_day(p_day date)
returns date
language plpgsql
stable
security definer set search_path = public
as $$
declare
  utc_today date := (now() at time zone 'utc')::date;
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if p_day is null or p_day < utc_today - 1 or p_day > utc_today + 1 then
    raise exception 'Invalid date.';
  end if;
  return p_day;
end;
$$;
revoke execute on function public.hg_day(date) from public, anon, authenticated;

create or replace function public.hg_hello(p_version text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_name text;
  v_made boolean;
  v_named boolean;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  -- Made here: a new account the Hound app has never opened with.
  insert into game.players as g (user_id, version, made_here)
  select p.id, left(p_version, 40), p.created_at > now() - interval '1 hour' and p.last_active_at is null
  from public.profiles p where p.id = me
  on conflict (user_id) do update set last_at = now(), version = coalesce(excluded.version, g.version)
  returning g.made_here into v_made;
  select k.name into v_name from public.kennels k where k.user_id = me;
  v_named := exists (select 1 from public.hound_intros i where i.user_id = me and i.named_at is not null);
  return jsonb_build_object(
    'made_here', coalesce(v_made, false),
    'hound', coalesce(v_name, 'Scout'),
    -- Still the name every hound starts with, and never asked.
    'ask_name', coalesce(v_name, 'Scout') = 'Scout' and not v_named);
end;
$$;
revoke execute on function public.hg_hello(text) from public, anon;
grant execute on function public.hg_hello(text) to authenticated;

create or replace function public.hg_levels(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  d date := public.hg_day(p_day);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'seed', public.hg_seed(l.id, d),
        'daily', l.seed is null, 'moves', l.moves,
        'best', (select max(s.score) from game.scores s where s.user_id = auth.uid() and s.level_id = l.id and s.day = d),
        'best_ever', (select max(s.score) from game.scores s where s.user_id = auth.uid() and s.level_id = l.id))
      order by l.sort, l.id)
    from game.levels l where l.enabled), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_levels(date) from public, anon;
grant execute on function public.hg_levels(date) to authenticated;

create or replace function public.hg_submit_score(
  p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  l game.levels%rowtype;
  v_before int;
  v_best int;
  v_place int;
begin
  if p_run is null then
    raise exception 'That score has no run.';
  end if;
  select * into l from game.levels x where x.id = p_level and x.enabled;
  if not found then
    raise exception 'That level isn''t open.';
  end if;
  if p_seed is distinct from public.hg_seed(l.id, d) then
    raise exception 'That isn''t today''s deal.';
  end if;
  if p_score is null or p_score < 0 or p_score > l.max_score
     or p_moves_left is null or p_moves_left < 0 or p_moves_left >= l.moves
     or p_seconds is null or p_seconds < l.min_seconds or p_seconds > 86400
     or p_won is null then
    raise exception 'That score doesn''t add up.';
  end if;
  -- One at a time a person, so the day's limit and the best hold.
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  select max(s.score) into v_before from game.scores s where s.user_id = me and s.level_id = l.id and s.day = d and s.run_id <> p_run;
  if not exists (select 1 from game.scores s where s.user_id = me and s.run_id = p_run) then
    if (select count(*) from game.scores s where s.user_id = me and s.at > now() - interval '1 day') >= 200 then
      raise exception 'That''s plenty for one day. Come back tomorrow.';
    end if;
    insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
    values (me, p_run, l.id, d, p_seed, p_score, p_moves_left, p_seconds, p_won);
  end if;
  select max(s.score) into v_best from game.scores s where s.user_id = me and s.level_id = l.id and s.day = d;
  if not public.is_test_account(me) then
    select 1 + count(*) into v_place from (
      select s.user_id from game.scores s
      where s.level_id = l.id and s.day = d and s.user_id <> me and not public.is_test_account(s.user_id)
      group by s.user_id having max(s.score) > v_best) o;
  end if;
  return jsonb_build_object('best', v_best, 'new_best', v_best > coalesce(v_before, -1), 'place', v_place);
end;
$$;
revoke execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean) from public, anon;
grant execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean) to authenticated;

-- p_scope 'top' or 'friends'; p_period 'day' or 'all'. Each person's best run;
-- level on points share a place. A test account sees the board, not itself.
create or replace function public.hg_board(p_level text, p_day date, p_scope text default 'top', p_period text default 'day')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
begin
  if p_scope not in ('top', 'friends') or p_period not in ('day', 'all') then
    raise exception 'No such board.';
  end if;
  return (
    with best as (
      select distinct on (s.user_id) s.user_id, s.score, s.moves_left, s.seconds, s.day, s.at
      from game.scores s
      where s.level_id = p_level and (p_period = 'all' or s.day = d)
        and not public.is_test_account(s.user_id)
        and (p_scope = 'top' or s.user_id = me or public.board_are_friends(me, s.user_id))
        and not public.social_blocked(me, s.user_id)
      order by s.user_id, s.score desc, s.at
    ),
    ranked as (
      select b.*, rank() over (order by b.score desc) as place,
        row_number() over (order by b.score desc, b.at, b.user_id) as n
      from best b
    )
    select jsonb_build_object(
      'players', (select count(*) from ranked),
      'rows', coalesce((select jsonb_agg(public.hg_row(me, r.user_id, r.place, r.score, r.moves_left, r.seconds, r.day) order by r.n)
        from ranked r where r.n <= 100), '[]'::jsonb),
      'you', (select public.hg_row(me, r.user_id, r.place, r.score, r.moves_left, r.seconds, r.day) from ranked r where r.user_id = me))
  );
end;
$$;

create or replace function public.hg_row(p_me uuid, p_user uuid, p_place bigint, p_score int, p_moves int, p_seconds int, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  -- No id for someone who isn't a friend.
  select jsonb_build_object('place', p_place, 'name', public.board_name(p_me, p_user), 'you', p_me = p_user,
    'friend', public.board_are_friends(p_me, p_user),
    'id', case when p_me = p_user or public.board_are_friends(p_me, p_user) then p_user end,
    'score', p_score, 'moves_left', p_moves, 'seconds', p_seconds, 'day', p_day);
$$;
revoke execute on function public.hg_row(uuid, uuid, bigint, int, int, int, date) from public, anon, authenticated;
revoke execute on function public.hg_board(text, date, text, text) from public, anon;
grant execute on function public.hg_board(text, date, text, text) to authenticated;

create or replace function public.hg_friends()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.uid, 'name', public.board_name(me, f.uid),
        'plays', exists (select 1 from game.players g where g.user_id = f.uid)) order by public.board_name(me, f.uid), f.uid)
    from (select case when x.requester_id = me then x.recipient_id else x.requester_id end as uid
          from public.friendships x where x.status = 'accepted' and me in (x.requester_id, x.recipient_id)) f
    where not public.social_blocked(me, f.uid)), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_friends() from public, anon;
grant execute on function public.hg_friends() to authenticated;

-- ── Admin ──

create or replace function public.admin_hg_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with pl as (select g.*, (p.last_active_at is not null) as opened_hound
                from game.players g join public.profiles p on p.id = g.user_id where not p.is_test),
    sc as (select s.* from game.scores s where not public.is_test_account(s.user_id))
    select jsonb_build_object(
      'players', (select count(*) from pl),
      'today', (select count(*) from pl where last_at > now() - interval '1 day'),
      'week', (select count(*) from pl where last_at > now() - interval '7 days'),
      'made_here', (select count(*) from pl where made_here),
      'made_here_hound', (select count(*) from pl where made_here and opened_hound),
      'scored', (select count(distinct user_id) from sc),
      'runs_7d', (select count(*) from sc where at > now() - interval '7 days'),
      'wins_7d', (select count(*) from sc where at > now() - interval '7 days' and won),
      'came_back_7d', (select count(*) from (select user_id from sc where at > now() - interval '7 days'
                         group by user_id having count(distinct day) > 1) x),
      'levels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'sort', l.sort, 'seed', l.seed,
          'moves', l.moves, 'max_score', l.max_score, 'min_seconds', l.min_seconds, 'enabled', l.enabled,
          'players', (select count(distinct user_id) from sc where level_id = l.id),
          'runs', (select count(*) from sc where level_id = l.id),
          'wins', (select count(*) from sc where level_id = l.id and won),
          'avg', (select round(avg(score)) from sc where level_id = l.id),
          'top', (select max(score) from sc where level_id = l.id)) order by l.sort, l.id) from game.levels l), '[]'::jsonb))
  );
end;
$$;
revoke execute on function public.admin_hg_overview() from public, anon;
grant execute on function public.admin_hg_overview() to authenticated;

-- Add a level or change one (its id decides). p_seed null deals a new one a day.
create or replace function public.admin_hg_set_level(p_id text, p_name text, p_sort int, p_seed bigint, p_moves int,
  p_max_score int, p_min_seconds int, p_enabled boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  insert into game.levels (id, name, sort, seed, moves, max_score, min_seconds, enabled)
  values (lower(trim(p_id)), trim(p_name), coalesce(p_sort, 0), p_seed, p_moves, p_max_score, coalesce(p_min_seconds, 5), coalesce(p_enabled, true))
  on conflict (id) do update set name = excluded.name, sort = excluded.sort, seed = excluded.seed, moves = excluded.moves,
    max_score = excluded.max_score, min_seconds = excluded.min_seconds, enabled = excluded.enabled, updated_at = now();
exception when check_violation or not_null_violation then
  raise exception 'Check the level: an id of letters, numbers and dashes, a name, its moves and its highest score.';
end;
$$;
revoke execute on function public.admin_hg_set_level(text, text, int, bigint, int, int, int, boolean) from public, anon;
grant execute on function public.admin_hg_set_level(text, text, int, bigint, int, int, int, boolean) to authenticated;
