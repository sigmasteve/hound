-- Hound: Punt, Pass & Kick — a Global Hound Challenge of football, with
-- Breakaway (the run) built in (0297 adds the kind, 'football'). Steve,
-- Nov 2026: "Build Punt, Pass & Kick as a Global with Breakaway built into
-- it as well". Mock-up: claude.ai/artifact/3DGA2XaFYW4h1puyXBgLqz.
--
-- Everyone in one game for 3 to 30 days, built like the Hound Shootout
-- (0221): publish_global_challenge takes 'football', football_setup_global
-- (admins) sets the prizes and which events the game uses, football_board
-- reads the leaderboard (top 25, friends, your club), and
-- pay_global_places pays it at the end.
--
--   the day     your own local day (soccer_today), as in the Shootout.
--               Its activity number, points, is game_steps (0291): the
--               phone's steps (sent live as p_steps, through chess_claims
--               like Paw Slots), plus Move points when the challenge counts
--               them (move_counts_kind_ok now takes 'football').
--   events      punt, pass, kick and run (Breakaway); each game uses some
--               or all of them (football_games.events, default all four).
--               The day's score adds the best of each event in use; the
--               total adds the days.
--   tries       3 a day for each of punt, pass and kick, plus a shared pool
--               of extra tries for any of them: one per 2,500 points (up to
--               3), and one for a Breakaway touchdown (once a day). Nothing
--               carries over.
--   a try       football_try(event, choice, power, accuracy): the meter's
--               two stops, power 0-100 and accuracy -100..100 (0 is dead
--               centre). The server decides; a little noise per try comes
--               from hashtext of the challenge, you, the day and the try's
--               number, so a retry can't re-roll. Strength
--               s = 1 + least(0.12, points / 80,000).
--     punt      from your own 35: the sweet spot is power 66. Distance
--               (25 + 35 x quality) x s, +-3; aim past 80 either way shanks
--               it (60%). Into the end zone: a touchback, 45. Down inside
--               the 10: the distance + 10. Otherwise the distance.
--     pass      10, 25 or 40 yards: power on 45 / 62 / 80 within 12 / 9 / 7
--               (x s), and accuracy within 35. Complete: 15 / 38 / 60.
--     kick      a field goal from 30, 40 or 50: power at least 45 / 60 / 75
--               (/ s) and accuracy within 45 / 32 / 22. Good: the distance,
--               +5 down the middle (within 8).
--   Breakaway   a kickoff return through 12 tacklers in 5 lanes, the same
--               field for everyone on a day and run (football_field). The
--               phone plays it live and sends the taps (juke left, juke
--               right, spin, on the yard you were on); the server plays
--               them again with the same rules (football_sim, mirrored by
--               the phone's breakaway.ts) and decides the yards.
--               runs a day      least(4, 2 + points / 5,000)
--               juice           least(70, 15 + points / 200) yards
--               spins           1 + least(2, today's workouts)
--               stiff-arms      least(3, strength days this week)
--               A tackler 3 yards ahead steps one lane toward you, once. A
--               spin breaks tackles for 2 yards; a stiff-arm breaks one.
--               Score: the yards, +20 for a touchdown (70 yards).
--   board       the total, then the longest run, then whoever got there
--               first.
--   prizes      (football_setup_global; defaults) 1st 500, 2nd 300, 3rd
--               200, 4th-10th 100 (a tie shares the places it covers, split
--               evenly), the longest run of the game 150 (ties split).
--               Paid by pay_global_places after settlement, with a push
--               (send-golf-notification's new 'football' kind).
--
-- Run this once, after 0297 (committed on its own), in the SQL Editor.
-- Then redeploy send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.football_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"longest_run":150}'::jsonb,
  events jsonb not null default '["punt","pass","kick","run"]'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.football_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  tries integer not null default 0,
  runs integer not null default 0,
  tds integer not null default 0,
  best_run_yards integer not null default 0,
  best_run_at timestamptz,
  last_score_at timestamptz,
  -- What the end paid, for the results screen.
  place integer,
  place_bones integer not null default 0,
  run_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists football_players_rank on public.football_players (challenge_id, total desc);

create table if not exists public.football_tries (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  n integer not null,
  event text not null check (event in ('punt', 'pass', 'kick')),
  choice integer not null default 0,
  power integer not null check (power between 0 and 100),
  accuracy integer not null check (accuracy between -100 and 100),
  noise numeric not null,
  strength numeric not null,
  extra boolean not null default false,
  score integer not null default 0,
  result jsonb not null,
  tried_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, n)
);
create index if not exists football_tries_at on public.football_tries (tried_at desc);

create table if not exists public.football_runs (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  run_no integer not null check (run_no between 1 and 4),
  inputs jsonb not null,
  juice integer not null,
  spins integer not null,
  stiff_arms integer not null,
  yards integer not null,
  end_reason text not null check (end_reason in ('tackled', 'tired', 'td')),
  score integer not null,
  broken jsonb not null default '[]'::jsonb,
  ran_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, run_no)
);
create index if not exists football_runs_at on public.football_runs (ran_at desc);

alter table public.football_games enable row level security;
alter table public.football_players enable row level security;
alter table public.football_tries enable row level security;
alter table public.football_runs enable row level security;
revoke all on public.football_games, public.football_players, public.football_tries, public.football_runs from anon;
revoke insert, update, delete on public.football_games, public.football_players, public.football_tries, public.football_runs from authenticated;
drop policy if exists "Players see their own football" on public.football_players;
create policy "Players see their own football" on public.football_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own football tries" on public.football_tries;
create policy "Players see their own football tries" on public.football_tries for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own football runs" on public.football_runs;
create policy "Players see their own football runs" on public.football_runs for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their football game's settings" on public.football_games;
create policy "Players see their football game's settings" on public.football_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = football_games.challenge_id and cp.user_id = auth.uid()));


-- ── Move points: Punt, Pass & Kick can count them (0289 / 0291) ──

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;


-- ── The numbers: Punt, Pass & Kick ──

-- The try's noise, -1..1, fixed by who, which game, which day and which try.
create or replace function public.football_noise(p_challenge uuid, p_user uuid, p_day date, p_n int)
returns numeric
language sql
immutable
as $$
  select round(hashtext(p_challenge::text || ':' || p_user::text || ':' || p_day::text || ':' || p_n::text)::numeric / 2147483648, 6);
$$;

-- Strength from the day's points: 1 to 1.12.
create or replace function public.football_strength(p_points int)
returns numeric
language sql
immutable
as $$
  select 1 + least(0.12, greatest(coalesce(p_points, 0), 0) / 80000.0);
$$;

-- A punt from your own 35. {score, result}.
create or replace function public.football_punt(p_power int, p_accuracy int, s numeric, n numeric)
returns jsonb
language plpgsql
immutable
as $$
declare
  p numeric := p_power / 100.0;
  a numeric := p_accuracy / 100.0;
  q numeric;
  dist int;
  shank boolean;
  landing int;
  score int;
  outcome text;
begin
  q := greatest(0, 1 - abs(p - 0.66) * 2.2);
  dist := round((25 + 35 * q) * s + 3 * n);
  shank := abs(a) > 0.8;
  if shank then
    dist := round(dist * 0.6);
  end if;
  landing := 35 + dist;
  if landing >= 100 then
    score := 45;
    outcome := 'touchback';
  elsif landing >= 90 then
    score := dist + 10;
    outcome := 'inside10';
  else
    score := dist;
    outcome := case when shank then 'shank' else 'punt' end;
  end if;
  return jsonb_build_object('score', score, 'result', jsonb_build_object(
    'distance', dist, 'landing', landing, 'lateral', round(a * 20)::int, 'outcome', outcome));
end;
$$;

-- A pass 10, 25 or 40 yards downfield. {score, result}.
create or replace function public.football_pass(p_depth int, p_power int, p_accuracy int, s numeric, n numeric)
returns jsonb
language plpgsql
immutable
as $$
declare
  p numeric := p_power / 100.0;
  a numeric := p_accuracy / 100.0;
  pt numeric := case p_depth when 10 then 0.45 when 25 then 0.62 else 0.80 end;
  tol numeric := (case p_depth when 10 then 0.12 when 25 then 0.09 else 0.07 end) * s;
  complete boolean;
begin
  complete := abs(p - pt) <= tol and abs(a + 0.08 * n) <= 0.35;
  return jsonb_build_object('score', case when complete then round(p_depth * 1.5)::int else 0 end,
    'result', jsonb_build_object('depth', p_depth, 'complete', complete, 'outcome', case
      when complete then 'complete'
      when p > pt + tol then 'overthrown'
      when p < pt - tol then 'short'
      else 'wide' end));
end;
$$;

-- A field goal from 30, 40 or 50. {score, result}.
create or replace function public.football_kick(p_distance int, p_power int, p_accuracy int, s numeric, n numeric)
returns jsonb
language plpgsql
immutable
as $$
declare
  p numeric := p_power / 100.0;
  a numeric := p_accuracy / 100.0;
  need numeric := (case p_distance when 30 then 0.45 when 40 then 0.60 else 0.75 end) / s;
  tolk numeric := case p_distance when 30 then 0.45 when 40 then 0.32 else 0.22 end;
  made boolean;
  middle boolean;
begin
  made := p >= need and abs(a + 0.05 * n) <= tolk;
  middle := made and abs(a) < 0.08;
  return jsonb_build_object('score', case when middle then p_distance + 5 when made then p_distance else 0 end,
    'result', jsonb_build_object('distance', p_distance, 'made', made, 'outcome', case
      when middle then 'middle'
      when made then 'good'
      when p < need then 'short'
      when a + 0.05 * n < 0 then 'wide_left'
      else 'wide_right' end));
end;
$$;

revoke execute on function public.football_noise(uuid, uuid, date, int) from public, anon, authenticated;
revoke execute on function public.football_strength(int) from public, anon, authenticated;
revoke execute on function public.football_punt(int, int, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.football_pass(int, int, int, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.football_kick(int, int, int, numeric, numeric) from public, anon, authenticated;


-- ── The numbers: Breakaway ──

-- The field for a day's run: 12 tacklers [{y, lane}], y distinct from 6 to
-- 66, lanes 0-4, nearest first. The same for everyone in the challenge.
create or replace function public.football_field(p_challenge uuid, p_day date, p_run_no int)
returns jsonb
language sql
immutable
as $$
  with seed as (select md5(p_challenge::text || ':' || p_day::text || ':' || p_run_no::text) as s),
  pick as (
    select y, ('x' || substr(md5(seed.s || ':lane:' || y), 1, 7))::bit(28)::int % 5 as lane
    from seed, generate_series(6, 66) y
    order by md5(seed.s || ':y:' || y)
    limit 12
  )
  select jsonb_agg(jsonb_build_object('y', pick.y, 'lane', pick.lane) order by pick.y) from pick;
$$;

-- A run, played from the field and the taps: {yards, end, broken}. The
-- phone's breakaway.ts is the same, line for line; change them together.
--   lane = 2; spinUntil = -1; spinsLeft = spins; stiffLeft = stiffArms
--   for y in 0..69:
--     each tap on yard y, in order: L / R move a lane (0..4); S spins
--       (if one's left and the last is over) until y + 2
--     ny = y + 1; past the juice: tired, at y
--     a tackler 3 yards ahead (once): a lane toward you
--     a tackler on ny in your lane: spun out of it, stiff-armed, or tackled
--     ny = 70: touchdown
create or replace function public.football_sim(p_field jsonb, p_inputs jsonb, p_juice int, p_spins int, p_stiff int)
returns jsonb
language plpgsql
immutable
as $$
declare
  ty int[];
  tl int[];
  tr boolean[];
  tb boolean[];
  iy int[];
  ia text[];
  nt int;
  ni int;
  lane int := 2;
  spin_until int := -1;
  spins_left int := coalesce(p_spins, 0);
  stiff_left int := coalesce(p_stiff, 0);
  y int;
  ny int;
  i int;
  k int;
  broken jsonb := '[]'::jsonb;
begin
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg((e ->> 'lane')::int order by o), '{}')
    into ty, tl
    from jsonb_array_elements(coalesce(p_field, '[]'::jsonb)) with ordinality x(e, o);
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg(e ->> 'a' order by o), '{}')
    into iy, ia
    from jsonb_array_elements(coalesce(p_inputs, '[]'::jsonb)) with ordinality x(e, o);
  nt := coalesce(array_length(ty, 1), 0);
  ni := coalesce(array_length(iy, 1), 0);
  tr := array_fill(false, array[nt]);
  tb := array_fill(false, array[nt]);

  for y in 0 .. 69 loop
    for k in 1 .. ni loop
      if iy[k] = y then
        if ia[k] = 'L' then
          lane := greatest(0, lane - 1);
        elsif ia[k] = 'R' then
          lane := least(4, lane + 1);
        elsif ia[k] = 'S' and spins_left > 0 and spin_until < y then
          spins_left := spins_left - 1;
          spin_until := y + 2;
        end if;
      end if;
    end loop;
    ny := y + 1;
    if ny > p_juice then
      return jsonb_build_object('yards', y, 'end', 'tired', 'broken', broken);
    end if;
    for i in 1 .. nt loop
      if not tr[i] and ty[i] - ny = 3 then
        tl[i] := tl[i] + sign(lane - tl[i])::int;
        tr[i] := true;
      end if;
    end loop;
    for i in 1 .. nt loop
      if not tb[i] and ty[i] = ny and tl[i] = lane then
        if ny <= spin_until then
          tb[i] := true;
          broken := broken || jsonb_build_array(jsonb_build_object('y', ny, 'lane', lane, 'how', 'spin'));
        elsif stiff_left > 0 then
          stiff_left := stiff_left - 1;
          tb[i] := true;
          broken := broken || jsonb_build_array(jsonb_build_object('y', ny, 'lane', lane, 'how', 'stiff'));
        else
          return jsonb_build_object('yards', ny, 'end', 'tackled', 'broken', broken);
        end if;
      end if;
    end loop;
    if ny = 70 then
      return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken);
    end if;
  end loop;
  return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken);
end;
$$;

revoke execute on function public.football_field(uuid, date, int) from public, anon, authenticated;
revoke execute on function public.football_sim(jsonb, jsonb, int, int, int) from public, anon, authenticated;

-- The events' names, for messages.
create or replace function public.football_label(p_event text)
returns text
language sql
immutable
as $$
  select case p_event when 'punt' then 'Punt' when 'pass' then 'Pass' when 'kick' then 'Kick' when 'run' then 'Breakaway' else p_event end;
$$;
revoke execute on function public.football_label(text) from public, anon, authenticated;


-- ── A person's day ──

-- What a person has on a day: points, tries and extras, runs and what a
-- run has (juice, spins, stiff-arms).
create or replace function public.football_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, strength numeric, extra_steps int, td_today boolean, extra_total int, extra_used int,
               used_punt int, used_pass int, used_kick int, runs_total int, runs_used int,
               juice int, spins int, stiff_arms int, next_extra_at int)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  points := public.game_steps(p_challenge, p_user, p_day);
  strength := public.football_strength(points);
  extra_steps := least(3, points / 2500);
  td_today := exists (select 1 from public.football_runs r
                      where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day and r.end_reason = 'td');
  extra_total := extra_steps + case when td_today then 1 else 0 end;
  select count(*) filter (where t.extra), count(*) filter (where t.event = 'punt' and not t.extra),
         count(*) filter (where t.event = 'pass' and not t.extra), count(*) filter (where t.event = 'kick' and not t.extra)
    into extra_used, used_punt, used_pass, used_kick
    from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day;
  runs_total := least(4, 2 + points / 5000);
  select count(*) into runs_used from public.football_runs r
    where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  juice := least(70, 15 + points / 200);
  -- Today's workouts, each session once (not another app's copy of it).
  spins := 1 + least(2, (select count(*) from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered')))::int;
  stiff_arms := least(3, public.move_strength_days(p_user, date_trunc('week', p_day)::date));
  next_extra_at := case when extra_steps < 3 then (extra_steps + 1) * 2500 end;
  return next;
end;
$$;
revoke execute on function public.football_allow(uuid, uuid, date) from public, anon, authenticated;

-- Today's best per event: {punt, pass, kick, run}, null where none.
create or replace function public.football_day_best(p_challenge uuid, p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'punt', (select max(t.score) from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day and t.event = 'punt'),
    'pass', (select max(t.score) from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day and t.event = 'pass'),
    'kick', (select max(t.score) from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user and t.day = p_day and t.event = 'kick'),
    'run', (select max(r.score) from public.football_runs r where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day));
$$;
revoke execute on function public.football_day_best(uuid, uuid, date) from public, anon, authenticated;

-- A day's score: the best of each event the game uses, added up.
create or replace function public.football_day_score(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(b.value::int), 0)::int
  from jsonb_each_text(public.football_day_best(p_challenge, p_user, p_day)) b
  where b.value is not null
    and (select g.events from public.football_games g where g.challenge_id = p_challenge) ? b.key;
$$;
revoke execute on function public.football_day_score(uuid, uuid, date) from public, anon, authenticated;

-- The whole game: every day's score.
create or replace function public.football_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  with ev as (select g.events from public.football_games g where g.challenge_id = p_challenge)
  select coalesce(sum(m), 0)::int from (
    select max(t.score) as m from public.football_tries t, ev
    where t.challenge_id = p_challenge and t.user_id = p_user and ev.events ? t.event
    group by t.day, t.event
    union all
    select max(r.score) from public.football_runs r, ev
    where r.challenge_id = p_challenge and r.user_id = p_user and ev.events ? 'run'
    group by r.day
  ) z;
$$;
revoke execute on function public.football_total(uuid, uuid) from public, anon, authenticated;

-- After a try or a run: the player's totals again.
create or replace function public.football_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
  v_best int;
begin
  select p.total into old_total from public.football_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.football_total(p_challenge, p_user);
  select coalesce(max(r.yards), 0) into v_best from public.football_runs r where r.challenge_id = p_challenge and r.user_id = p_user;
  update public.football_players p set
      total = new_total,
      tries = (select count(*) from public.football_tries t where t.challenge_id = p_challenge and t.user_id = p_user),
      runs = (select count(*) from public.football_runs r where r.challenge_id = p_challenge and r.user_id = p_user),
      tds = (select count(*) from public.football_runs r where r.challenge_id = p_challenge and r.user_id = p_user and r.end_reason = 'td'),
      best_run_yards = v_best,
      best_run_at = (select min(r.ran_at) from public.football_runs r
                     where r.challenge_id = p_challenge and r.user_id = p_user and r.yards = v_best and v_best > 0),
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.football_refresh(uuid, uuid) from public, anon, authenticated;

-- Where everyone who's played stands: the total, then the longest run,
-- then whoever got there first. pos ties; idx is unique.
create or replace function public.football_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, best_run_yards integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.best_run_yards
  from (
    select p.user_id,
      (rank() over (order by p.total desc, p.best_run_yards desc))::int as pos,
      (row_number() over (order by p.total desc, p.best_run_yards desc, p.last_score_at asc nulls last, p.user_id))::int as idx,
      p.total, p.best_run_yards
    from public.football_players p
    where p.challenge_id = p_challenge and p.tries + p.runs > 0
  ) z;
$$;
revoke execute on function public.football_positions(uuid) from public, anon, authenticated;

-- Why you can't play now (null = you can).
create or replace function public.football_reason(p_challenge uuid, p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  today date;
  first_day date;
begin
  select * into c from public.challenges where id = p_challenge;
  if not exists (select 1 from public.football_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Punt, Pass & Kick to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Punt, Pass & Kick hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Punt, Pass & Kick is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.football_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.football_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('football', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.football_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Publishing: the live definition, with Punt, Pass & Kick ──

CREATE OR REPLACE FUNCTION public.publish_global_challenge(p_name text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ends timestamptz;
  new_id uuid;
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can publish a global challenge.';
  end if;
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye or Punt, Pass & Kick.';
  end if;
  if p_duration_days is null or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'A global challenge runs between 1 and 365 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' then
    raise exception 'Pick a start date from today on.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
  end if;
  if p_kind = 'packs' and (p_duration_days < 7 or p_duration_days > 30) then
    raise exception 'Pack Wars runs 7 to 30 days.';
  end if;
  if p_kind = 'doors' and (p_duration_days < 3 or p_duration_days > 60) then
    raise exception 'Daily Doors runs 3 to 60 days, a door a day.';
  end if;
  if p_kind::text = 'golf' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'A Global Golf runs 3 to 30 days.';
  end if;
  if p_kind::text = 'derby' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Home Run Derby runs 3 to 30 days.';
  end if;
  if p_kind::text = 'shootout' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Hound Shootout runs 3 to 30 days.';
  end if;
  -- 0298: Punt, Pass & Kick.
  if p_kind::text = 'football' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Punt, Pass & Kick runs 3 to 30 days.';
  end if;
  if p_kind::text = 'bullseye' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Bullseye runs 3 to 14 days.';
  end if;
  if p_kind::text = 'longshot' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Long Shot runs 3 to 14 days.';
  end if;
  if p_kind::text = 'slots' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Paw Slots runs 3 to 30 days.';
  end if;
  if p_kind::text = 'titlebout' and p_duration_days <> 7 then
    raise exception 'The Title Bout runs 7 days: 5 on the ladder, then the title fight.';
  end if;
  -- Joining closes after day 3 of the Title Bout at the latest.
  if p_kind::text = 'titlebout' and p_join_closes_at > p_starts_at + interval '3 days' then
    raise exception 'Joining the Title Bout closes by the end of day 3.';
  end if;
  if p_kind = 'streak' and coalesce(p_daily_goal_steps, 0) <= 0 then
    raise exception 'A Daily Streak needs a daily step goal.';
  end if;
  if p_kind = 'distance' and not (
    (p_distance_goal_unit = 'miles' and coalesce(p_distance_goal_mi, 0) > 0)
    or (p_distance_goal_unit = 'steps' and coalesce(p_distance_goal_steps, 0) > 0)
  ) then
    raise exception 'A Distance challenge needs a group target.';
  end if;
  if p_kind = 'journey' and (p_course_id is null or coalesce(p_distance_goal_mi, 0) <= 0) then
    raise exception 'A Journey needs a course.';
  end if;
  if p_distance_source is not null and p_distance_source not in ('workouts', 'all') then
    raise exception 'Miles count from logged workouts or every mile.';
  end if;

  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at
  ) values (
    trim(p_name), p_kind, auth.uid(), p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    true, p_join_closes_at
  )
  returning id into new_id;

  return new_id;
end;
$function$;
revoke execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) from public, anon;
grant execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) to authenticated;

-- Right after publishing, an admin sets the prizes and the events.
-- p_prizes: {"places":[1st,2nd,3rd],"top10":n,"longest_run":n}; p_events:
-- any of ["punt","pass","kick","run"]. Null = the defaults (all four).
create or replace function public.football_setup_global(p_challenge uuid, p_prizes jsonb default null, p_events jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100,"longest_run":150}'::jsonb);
  ev jsonb;
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Punt, Pass & Kick.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'football' or not c.is_global then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  if exists (select 1 from public.football_games g where g.challenge_id = p_challenge) then
    raise exception 'This Punt, Pass & Kick is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x
    union all select pz -> 'top10' union all select pz -> 'longest_run' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  if p_events is null then
    ev := '["punt","pass","kick","run"]'::jsonb;
  else
    if jsonb_typeof(p_events) <> 'array'
       or exists (select 1 from jsonb_array_elements(p_events) e
                  where jsonb_typeof(e) <> 'string' or (e #>> '{}') not in ('punt', 'pass', 'kick', 'run')) then
      raise exception 'The events are punt, pass, kick and run.';
    end if;
    -- In the usual order, each once.
    select coalesce(jsonb_agg(to_jsonb(x.e) order by x.o), '[]'::jsonb) into ev
      from unnest(array['punt', 'pass', 'kick', 'run']) with ordinality x(e, o)
      where p_events ? x.e;
    if jsonb_array_length(ev) = 0 then
      raise exception 'Pick at least one of Punt, Pass, Kick and Run.';
    end if;
  end if;
  insert into public.football_games (challenge_id, prizes, events) values (p_challenge, pz, ev);
end;
$$;
revoke execute on function public.football_setup_global(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.football_setup_global(uuid, jsonb, jsonb) to authenticated;


-- ── Joining: set up first; your days count from the day you join ──

create or replace function public.football_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'football')
     and not exists (select 1 from public.football_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Punt, Pass & Kick isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.football_before_join() from public, anon, authenticated;

drop trigger if exists football_before_join on public.challenge_participants;
create trigger football_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.football_before_join();

create or replace function public.football_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'football' then
    insert into public.football_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.football_after_join() from public, anon, authenticated;

drop trigger if exists football_after_join on public.challenge_participants;
create trigger football_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.football_after_join();

-- 0222's sweep for new accounts: Punt, Pass & Kick takes nobody until it's
-- set up, Leave clears its rows, and its tries and runs count as playing.
CREATE OR REPLACE FUNCTION public.auto_join_open_globals()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  p public.profiles%rowtype;
  c record;
  n int := 0;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into p from public.profiles where id = caller for update;
  if p.id is null or p.globals_auto_joined_at is not null then
    return public.auto_join_card();
  end if;
  update public.profiles set globals_auto_joined_at = now() where id = caller;
  -- New accounts only.
  if p.created_at < now() - interval '7 days' then
    return public.auto_join_card();
  end if;

  for c in
    select x.* from public.challenges x
    where x.is_global and not coalesce(x.community, false)
      and x.kind::text not in ('seventyfive', 'checklist')
      and now() < x.ends_at
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = caller)
      -- The Derby and the Shootout take nobody until they're set up.
      and (x.kind::text <> 'derby' or exists (select 1 from public.derby_games g where g.challenge_id = x.id))
      and (x.kind::text <> 'shootout' or exists (select 1 from public.shootout_games g where g.challenge_id = x.id))
      -- 0298: nor does Punt, Pass & Kick.
      and (x.kind::text <> 'football' or exists (select 1 from public.football_games g where g.challenge_id = x.id))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
  loop
    exit when n >= 3;
    begin
      insert into public.challenge_participants (challenge_id, user_id) values (c.id, caller);
      insert into public.global_auto_joins (user_id, challenge_id, late)
        values (caller, c.id, now() >= c.join_closes_at)
        on conflict do nothing;
      n := n + 1;
    exception when others then
      -- A challenge that won't take them (a kind's own rule): skip it.
      null;
    end;
  end loop;
  return public.auto_join_card();
end;
$function$;
revoke execute on function public.auto_join_open_globals() from public, anon;
grant execute on function public.auto_join_open_globals() to authenticated;

CREATE OR REPLACE FUNCTION public.auto_join_leave(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  t text;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.global_auto_joins j where j.user_id = caller and j.challenge_id = p_challenge_id) then
    raise exception 'You can only leave a challenge you were put in.';
  end if;
  foreach t in array array['bingo_progress', 'bingo_cards', 'golf_shots', 'golf_players', 'houndopoly_events', 'houndopoly_turns',
    'houndopoly_players', 'pack_votes', 'pack_members', 'derby_swings', 'derby_days', 'derby_players', 'shootout_kicks',
    'shootout_players', 'football_tries', 'football_runs', 'football_players', 'door_opens', 'progress_snapshots'] loop
    if to_regclass('public.' || t) is not null then
      execute format('delete from public.%I where challenge_id = $1 and user_id = $2', t) using p_challenge_id, caller;
    end if;
  end loop;
  delete from public.challenge_participants where challenge_id = p_challenge_id and user_id = caller;
  update public.global_auto_joins set left_at = now() where user_id = caller and challenge_id = p_challenge_id;
  return public.auto_join_card();
end;
$function$;
revoke execute on function public.auto_join_leave(uuid) from public, anon;
grant execute on function public.auto_join_leave(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.auto_join_played(j global_auto_joins)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.progress_snapshots ps
                 where ps.challenge_id = j.challenge_id and ps.user_id = j.user_id and ps.steps > 0
                   and ps.day <= (j.joined_at + interval '3 days')::date)
      or exists (select 1 from public.shootout_kicks k
                 where k.challenge_id = j.challenge_id and k.user_id = j.user_id and k.kicked_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.derby_swings s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.swung_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.golf_shots g
                 where g.challenge_id = j.challenge_id and g.user_id = j.user_id and g.created_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_tries t
                 where t.challenge_id = j.challenge_id and t.user_id = j.user_id and t.tried_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days');
$function$;
revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;


-- ── The state of play for the caller ──

create or replace function public.football_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  p public.football_players%rowtype;
  a record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  v_rank int;
  v_reason text;
  can_run boolean;
  extras_left int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'football' then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  select * into g from public.football_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Punt, Pass & Kick isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  today := public.soccer_today(me);
  -- The phone's live steps, as in Paw Slots.
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.football_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.football_allow(p_challenge, me, today);
  select x.pos into v_rank from public.football_positions(p_challenge) x where x.user_id = me;
  v_reason := public.football_reason(p_challenge, me);
  can_run := started and not over and g.events ? 'run' and a.runs_used < a.runs_total;
  extras_left := greatest(0, a.extra_total - a.extra_used);

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'events', g.events,
    'strength', round(a.strength, 2),
    'tries', jsonb_build_object(
      'per_event', 3,
      -- Each event's own tries used today (the extras are counted apart).
      'used', jsonb_build_object('punt', a.used_punt, 'pass', a.used_pass, 'kick', a.used_kick),
      -- What's left for each event: its own, plus the shared extras.
      'left', jsonb_build_object(
        'punt', case when g.events ? 'punt' then 3 - a.used_punt + extras_left else 0 end,
        'pass', case when g.events ? 'pass' then 3 - a.used_pass + extras_left else 0 end,
        'kick', case when g.events ? 'kick' then 3 - a.used_kick + extras_left else 0 end),
      'extra_total', a.extra_total, 'extra_used', a.extra_used, 'next_extra_at', a.next_extra_at),
    'best', public.football_day_best(p_challenge, me, today),
    'today_score', public.football_day_score(p_challenge, me, today),
    'total', coalesce(p.total, 0),
    'rank', v_rank,
    'players', (select count(*) from public.football_players x where x.challenge_id = p_challenge),
    'today', (select coalesce(jsonb_agg(jsonb_build_object('n', t.n, 'event', t.event, 'choice', t.choice, 'power', t.power,
                'accuracy', t.accuracy, 'score', t.score, 'result', t.result, 'extra', t.extra, 'at', t.tried_at) order by t.n), '[]'::jsonb)
              from public.football_tries t where t.challenge_id = p_challenge and t.user_id = me and t.day = today),
    'run', jsonb_build_object(
      'runs_total', a.runs_total, 'runs_used', a.runs_used,
      'juice', a.juice, 'spins', a.spins, 'stiff_arms', a.stiff_arms,
      'field', case when can_run then public.football_field(p_challenge, today, a.runs_used + 1) end,
      'run_no', case when can_run then a.runs_used + 1 end,
      'best_yards', (select max(r.yards) from public.football_runs r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
      'td_today', a.td_today,
      'next_run_at', case when a.runs_total < 4 then (a.runs_total - 1) * 5000 end),
    'prizes', g.prizes,
    'reason', v_reason);
end;
$$;
revoke execute on function public.football_state(uuid, int) from public, anon;
grant execute on function public.football_state(uuid, int) to authenticated;


-- ── A try: punt, pass or kick ──

create or replace function public.football_try(p_challenge uuid, p_event text, p_choice int, p_power int, p_accuracy int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  a record;
  today date;
  v_reason text;
  v_choice int;
  pw int;
  acc int;
  is_extra boolean;
  used int;
  n int;
  v_noise numeric;
  r jsonb;
  v_score int;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.football_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'football' or g.challenge_id is null then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  if p_event is null or p_event not in ('punt', 'pass', 'kick') then
    raise exception 'Pick Punt, Pass or Kick.';
  end if;
  if not g.events ? p_event then
    raise exception 'This game doesn''t have the %.', public.football_label(p_event);
  end if;
  if p_event = 'pass' and (p_choice is null or p_choice not in (10, 25, 40)) then
    raise exception 'A pass goes 10, 25 or 40 yards.';
  end if;
  if p_event = 'kick' and (p_choice is null or p_choice not in (30, 40, 50)) then
    raise exception 'A field goal is from 30, 40 or 50 yards.';
  end if;
  if p_event = 'punt' and coalesce(p_choice, 0) <> 0 then
    raise exception 'A punt has no distance to pick.';
  end if;
  v_choice := coalesce(p_choice, 0);
  pw := greatest(0, least(100, coalesce(p_power, 0)));
  acc := greatest(-100, least(100, coalesce(p_accuracy, 0)));

  perform 1 from public.football_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.football_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into a from public.football_allow(p_challenge, me, today);
  used := case p_event when 'punt' then a.used_punt when 'pass' then a.used_pass else a.used_kick end;
  if used < 3 then
    is_extra := false;
  elsif a.extra_used < a.extra_total then
    is_extra := true;
  else
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'No % tries left today.%', public.football_label(p_event),
      case when a.next_extra_at is not null
        then ' Your next extra try comes at ' || to_char(a.next_extra_at, 'FM999,999') || v_word || '.'
        else ' Back tomorrow.' end;
  end if;

  select count(*) + 1 into n from public.football_tries t where t.challenge_id = p_challenge and t.user_id = me and t.day = today;
  v_noise := public.football_noise(p_challenge, me, today, n);
  r := case p_event
    when 'punt' then public.football_punt(pw, acc, a.strength, v_noise)
    when 'pass' then public.football_pass(v_choice, pw, acc, a.strength, v_noise)
    else public.football_kick(v_choice, pw, acc, a.strength, v_noise) end;
  v_score := (r ->> 'score')::int;

  insert into public.football_tries (challenge_id, user_id, day, n, event, choice, power, accuracy, noise, strength, extra, score, result)
    values (p_challenge, me, today, n, p_event, v_choice, pw, acc, v_noise, a.strength, is_extra, v_score, r -> 'result');
  perform public.football_refresh(p_challenge, me);

  return jsonb_build_object('score', v_score, 'result', r -> 'result', 'n', n, 'extra', is_extra,
    'state', public.football_state(p_challenge, null));
end;
$$;
revoke execute on function public.football_try(uuid, text, int, int, int) from public, anon;
grant execute on function public.football_try(uuid, text, int, int, int) to authenticated;


-- ── A run: Breakaway ──

create or replace function public.football_run(p_challenge uuid, p_inputs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  a record;
  today date;
  v_reason text;
  ins jsonb := coalesce(p_inputs, '[]'::jsonb);
  v_run_no int;
  sim jsonb;
  v_yards int;
  v_end text;
  v_score int;
  v_bonus boolean;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.football_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'football' or g.challenge_id is null then
    raise exception 'That isn''t a Punt, Pass & Kick game.';
  end if;
  if not g.events ? 'run' then
    raise exception 'This game doesn''t have the Breakaway.';
  end if;
  if jsonb_typeof(ins) <> 'array' then
    raise exception 'A run is a list of moves.';
  end if;
  if jsonb_array_length(ins) > 200 then
    raise exception 'A run has at most 200 moves.';
  end if;
  if exists (select 1 from jsonb_array_elements(ins) e
             where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'y') is distinct from 'number'
                or (e ->> 'y')::numeric <> floor((e ->> 'y')::numeric) or (e ->> 'y')::numeric not between 0 and 69
                or coalesce(e ->> 'a', '') not in ('L', 'R', 'S')) then
    raise exception 'Each move is a juke left, a juke right or a spin, on a yard from 0 to 69.';
  end if;
  if exists (select 1 from jsonb_array_elements(ins) e group by (e ->> 'y')::int having count(*) > 3) then
    raise exception 'At most 3 moves a yard.';
  end if;

  perform 1 from public.football_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.football_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into a from public.football_allow(p_challenge, me, today);
  if a.runs_used >= a.runs_total then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'No runs left today.%',
      case when a.runs_total < 4
        then ' Your next run comes at ' || to_char((a.runs_total - 1) * 5000, 'FM999,999') || v_word || '.'
        else ' Back tomorrow.' end;
  end if;
  v_run_no := a.runs_used + 1;
  sim := public.football_sim(public.football_field(p_challenge, today, v_run_no), ins, a.juice, a.spins, a.stiff_arms);
  v_yards := (sim ->> 'yards')::int;
  v_end := sim ->> 'end';
  v_score := v_yards + case when v_end = 'td' then 20 else 0 end;
  v_bonus := v_end = 'td' and not a.td_today;

  insert into public.football_runs (challenge_id, user_id, day, run_no, inputs, juice, spins, stiff_arms, yards, end_reason, score, broken)
    values (p_challenge, me, today, v_run_no, ins, a.juice, a.spins, a.stiff_arms, v_yards, v_end, v_score, sim -> 'broken');
  perform public.football_refresh(p_challenge, me);

  return jsonb_build_object('yards', v_yards, 'end', v_end, 'score', v_score, 'broken', sim -> 'broken',
    'td_bonus_try', v_bonus, 'run_no', v_run_no,
    'state', public.football_state(p_challenge, null));
end;
$$;
revoke execute on function public.football_run(uuid, jsonb) from public, anon;
grant execute on function public.football_run(uuid, jsonb) to authenticated;


-- ── The leaderboard ──

create or replace function public.football_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  me_row public.football_players%rowtype;
  mine record;
  today date;
  v_status text;
  v_field int;
  v_played int;
  v_club uuid;
  v_club_json jsonb;
  v_rows jsonb;
  v_more int;
  v_me jsonb;
  v_longest jsonb;
  v_podium jsonb;
  v_longest_won jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.football_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'football' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.football_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.football_positions(p_challenge);

  select * into me_row from public.football_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.football_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'today', public.football_day_score(p_challenge, caller, today),
      'best_run', me_row.best_run_yards, 'tds', me_row.tds, 'tries', me_row.tries, 'runs', me_row.runs);
  end if;

  -- My club: the one with the most members in this game, then the oldest.
  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.football_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.football_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.football_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.best_run_yards, p.tds, p.tries, p.runs, o.pos, o.idx, o.tied
    from public.football_players p
    left join ord o on o.user_id = p.user_id
    where p.challenge_id = p_challenge
      and case p_tab
        when 'top' then o.idx <= 25 or p.user_id = caller
        when 'friends' then p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        else p.user_id = caller or (v_club is not null and exists (
          select 1 from public.club_members m where m.club_id = v_club and m.user_id = p.user_id))
      end
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'pos', b.pos, 'tied', coalesce(b.tied, false), 'user_id', b.user_id, 'name', public.golf_name(b.user_id), 'initials', pr.initials,
      'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id, 'background_id', pr.equipped_background_id,
      'total', b.total, 'today', public.football_day_score(p_challenge, b.user_id, public.soccer_today(b.user_id)),
      'best_run', b.best_run_yards, 'tds', b.tds, 'tries', b.tries, 'runs', b.runs,
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.football_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  select jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id), 'yards', p.best_run_yards) into v_longest
  from public.football_players p
  where p.challenge_id = p_challenge and p.best_run_yards > 0
  order by p.best_run_yards desc, p.best_run_at limit 1;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'best_run', x.best_run_yards,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.football_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.football_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3 and x.total > 0;
    select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id),
        'yards', p.best_run_yards, 'bones', p.run_bones) order by p.best_run_at), '[]'::jsonb)
      into v_longest_won
    from public.football_players p
    where p.challenge_id = p_challenge and p.best_run_yards > 0
      and p.best_run_yards = (select max(q.best_run_yards) from public.football_players q where q.challenge_id = p_challenge);
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'run_bones', me_row.run_bones,
        'total', me_row.place_bones + me_row.run_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'events', g.events,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'sponsor', case when c.sponsor_name is null then null else jsonb_build_object(
      'name', c.sponsor_name, 'logo_url', c.sponsor_logo_url, 'color', c.sponsor_color) end,
    'longest_run', v_longest,
    'tds_total', (select coalesce(sum(p.tds), 0) from public.football_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'longest_run_winner', v_longest_won, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.football_board(uuid, text) from public, anon;
grant execute on function public.football_board(uuid, text) to authenticated;


-- ── Paying it ──

-- Places 1-3 and 4-10 for a total above 0 (a tie shares the places it
-- covers, split evenly), and the longest run of the game (ties split).
create or replace function public.football_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.football_games%rowtype;
  v_best int;
  v_best_n int;
  r record;
  v_total int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.football_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.football_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.football_positions(p_challenge) x where x.total > 0
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.football_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  select max(p.best_run_yards) into v_best from public.football_players p where p.challenge_id = p_challenge;
  if coalesce(v_best, 0) > 0 then
    select count(*) into v_best_n from public.football_players p where p.challenge_id = p_challenge and p.best_run_yards = v_best;
    update public.football_players p set run_bones = coalesce((g.prizes ->> 'longest_run')::int, 0) / v_best_n
      where p.challenge_id = p_challenge and p.best_run_yards = v_best;
  end if;

  for r in
    select p.* from public.football_players p where p.challenge_id = p_challenge and p.tries + p.runs > 0
  loop
    v_total := r.place_bones + r.run_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.football_notify(p_challenge, r.user_id, c.name,
      'Punt, Pass & Kick is over: ' || case when r.place is null then 'you scored ' || r.total else '#' || r.place || ' with ' || r.total end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.football_pay(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pay_global_places(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges;
begin
  select * into c from public.challenges x where x.id = p_challenge_id for update;
  if not found or not c.is_global or c.places_paid_at is not null or c.score_settled_at is null then
    return;
  end if;
  update public.challenges x set places_paid_at = now() where x.id = p_challenge_id;
  -- 0211: the Derby pays its own prizes.
  if c.kind::text = 'derby' then
    perform public.derby_pay(p_challenge_id);
    return;
  end if;
  -- 0221: so does the Shootout.
  if c.kind::text = 'shootout' then
    perform public.shootout_pay(p_challenge_id);
    return;
  end if;
  -- 0227: and the Title Bout (places, KOs, five days, and the picks).
  if c.kind::text = 'titlebout' then
    perform public.tb_pay(p_challenge_id);
    return;
  end if;
  -- 0298: and Punt, Pass & Kick (places and the longest run).
  if c.kind::text = 'football' then
    perform public.football_pay(p_challenge_id);
    return;
  end if;
  if c.kind::text in ('seventyfive', 'checklist') or c.prize_bones is null then
    return;
  end if;

  -- Golf: fewest strokes first among everyone who swung. A tie covering
  -- places p to p + n - 1 shares those places' Bones (the ones in the top
  -- three), split evenly.
  if c.kind::text = 'golf' then
    with s as (
      select p.user_id, public.golf_total(p.scores) as total
      from public.golf_players p
      where p.challenge_id = p_challenge_id and p.joined
        and exists (select 1 from public.golf_shots sh where sh.challenge_id = p_challenge_id and sh.user_id = p.user_id)
    ),
    placed as (
      select s.user_id, rank() over (order by s.total) as place, count(*) over (partition by s.total) as n
      from s
    ),
    prizes as (
      select z.user_id,
        (select coalesce(sum(c.prize_bones[k]), 0) from generate_series(z.place::int, least(z.place + z.n - 1, 3)::int) k
         where k <= 3 and c.prize_bones[k] is not null)::int / z.n as bones
      from placed z
      where z.place <= 3
    ),
    paid as (
      update public.profiles p
        set bones_balance = p.bones_balance + z.bones,
            bones_earned_total = p.bones_earned_total + z.bones
        from prizes z
        where p.id = z.user_id and z.bones > 0
        returning p.id, z.bones
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
      select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
    return;
  end if;

  with scores as (
    select cp.user_id,
      -- What decides the order first.
      case
        -- Hound Bingo: a BINGO beats any number of squares, and an
        -- earlier one beats a later one.
        when c.kind::text = 'bingo' and c.bingo_card_type = 'hound' then coalesce((
          select case
            when bc.bingo_at is not null then 1e12 - extract(epoch from bc.bingo_at)
            else (select count(*) from public.bingo_progress bp
                  where bp.challenge_id = p_challenge_id and bp.user_id = cp.user_id and bp.category = any (bc.squares))
          end
          from public.bingo_cards bc where bc.challenge_id = p_challenge_id and bc.user_id = cp.user_id), 0)
        when c.kind::text in ('streak', 'bingo') then coalesce((
          select max(a.score_points) from public.activity_events a
          where a.challenge_id = p_challenge_id and a.user_id = cp.user_id and a.kind in ('streak_result', 'bingo_result')), 0)
        when c.kind::text = 'houndopoly' then public.houndopoly_net_worth(p_challenge_id, cp.user_id)
        when c.kind::text = 'journey' then coalesce(sum(ps.distance_mi), 0)
        when c.kind::text = 'distance' and c.distance_goal_unit = 'miles' then coalesce(sum(ps.distance_mi), 0)
        else coalesce(sum(ps.steps), 0)
      end as main,
      coalesce(sum(ps.steps), 0) as steps
    from public.challenge_participants cp
    left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id
    group by cp.user_id
  ),
  placed as (
    select user_id, rank() over (order by main desc, steps desc) as place
    from scores
    where main > 0 or steps > 0
  ),
  prizes as (
    select user_id, c.prize_bones[place::int] as bones
    from placed
    where place <= 3 and c.prize_bones[place::int] > 0
  ),
  paid as (
    update public.profiles p
      set bones_balance = p.bones_balance + z.bones,
          bones_earned_total = p.bones_earned_total + z.bones
      from prizes z
      where p.id = z.user_id
      returning p.id, z.bones
  )
  insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
end;
$function$;
revoke execute on function public.pay_global_places(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Punt, Pass & Kick ──

create or replace function public.admin_football_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_best record;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select r.yards, r.end_reason, public.golf_name(r.user_id) as name into v_best
    from public.football_runs r where r.ran_at > now() - interval '7 days'
    order by r.yards desc, r.score desc, r.ran_at limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.football_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.football_games),
    'players', (select count(*) from public.football_players),
    'played_ever', (select count(*) from public.football_players p where p.tries + p.runs > 0),
    'players_7d', (select count(distinct u) from (
        select t.user_id as u from public.football_tries t where t.tried_at > now() - interval '7 days'
        union select r.user_id from public.football_runs r where r.ran_at > now() - interval '7 days') z),
    'tries_7d', (select jsonb_build_object(
        'punt', count(*) filter (where t.event = 'punt'),
        'pass', count(*) filter (where t.event = 'pass'),
        'kick', count(*) filter (where t.event = 'kick'))
      from public.football_tries t where t.tried_at > now() - interval '7 days'),
    'extra_tries_7d', (select count(*) from public.football_tries t where t.tried_at > now() - interval '7 days' and t.extra),
    'runs_7d', (select count(*) from public.football_runs r where r.ran_at > now() - interval '7 days'),
    'tds_7d', (select count(*) from public.football_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'),
    -- A day someone played in the last 7 days: its score, on average.
    'avg_day_score_7d', (select round(avg(public.football_day_score(d.challenge_id, d.user_id, d.day)), 1) from (
        select t.challenge_id, t.user_id, t.day from public.football_tries t where t.tried_at > now() - interval '7 days'
        union select r.challenge_id, r.user_id, r.day from public.football_runs r where r.ran_at > now() - interval '7 days') d),
    'best_run_7d', v_best.yards,
    'best_run_7d_name', v_best.name,
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.run_bones), 0) from public.football_players p));
end;
$$;
revoke execute on function public.admin_football_overview() from public, anon;
grant execute on function public.admin_football_overview() to authenticated;
