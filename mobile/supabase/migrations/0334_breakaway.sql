-- Hound: Breakaway, a Global Hound Challenge of its own (0333 adds the
-- kind, 'breakaway'). Steve, Dec 2026: "The other games people love are
-- the Punt/Pass, but especially Breakthrough" ... "Let's build Breakaway
-- next as a standalone challenge". Mock-up: claude.ai/artifact/
-- Av7NHCQxbgz9gkB9XC9AE9 (the Breakaway 3D board).
--
-- Punt, Pass & Kick's kickoff return (0298) on its own, with two new moves
-- from the mock-up and juice you can earn on the field. Everyone in one
-- game for 3 to 30 days, built like Putt-Putt (0331): publish_global_
-- challenge takes 'breakaway', breakaway_setup_global (admins) sets the
-- prizes, breakaway_board reads the leaderboard, and pay_global_places pays
-- it at the end. Punt, Pass & Kick's own Breakaway stays as it was.
--
--   the field   70 yards, 5 lanes, 12 tacklers between yards 6 and 66,
--               about a third of them diving low, and 5 water bottles,
--               seeded per challenge, day and run (the same for everyone).
--               Two blockers in gold lead you out in lanes 1 and 3 (0-4).
--   a run       the phone plays it live and sends the moves; the server
--               plays them again with breakaway_sim (the app's
--               challenges/breakawayRun.ts is the same, line for line;
--               change them together). Moves: L / R juke a lane, S spins
--               (beats anything met in the next 2 yards), H hurdles (clears
--               a diving tackler met in the next yard).
--   beating     a tackler met in your lane: a blocker in that lane still
--               fresh takes it, else a spin, else a hurdle (a diver), else
--               a stiff-arm (one standing: a diver's at your ankles), else
--               you're down.
--   juice       how far you can run. Steve: "we need to have a way where
--               someone with less move points, still have an option to get
--               a good score". You start with juice_base (30) yards plus 1
--               a juice_per (250) Move points, up to 70, the whole field;
--               every water bottle you run through adds bottle_yards (8)
--               and every tackler you beat beat_yards (4). So with no Move
--               points a run that takes every bottle still scores.
--   the day     your own local day (soccer_today). runs_free (2) runs, 1
--               more every runs_per (5,000) Move points, up to runs_max (4).
--               The kit for every run: spins 1 + 1 a 1,000 cardio Move
--               points, stiff-arms 1 a 1,000 strength Move points, hurdles
--               1 + 1 a 4,000 Move points, each up to 3.
--   score       a run is its yards, +20 for a touchdown. A day counts its
--               best run; the board adds the days, then touchdowns, then
--               whoever got there first.
--   prizes      (breakaway_setup_global; defaults) 1st 500, 2nd 300, 3rd
--               200, 4th-10th 100 (a tie shares the places it covers, split
--               evenly), 10 a touchdown. Paid by pay_global_places after
--               settlement, with a push (send-golf-notification's new
--               'breakaway' kind).
--   numbers     Admin → Overview → Games → Breakaway sets breakaway_config
--               (admin_set_breakaway_config); each run keeps the numbers it
--               was played with.
--
-- Run this once, after 0333, in the SQL Editor. Then redeploy
-- send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.breakaway_config (
  id integer primary key default 1 check (id = 1),
  juice_base integer not null default 30 check (juice_base between 5 and 70),
  juice_per integer not null default 250 check (juice_per between 25 and 10000),
  bottle_yards integer not null default 8 check (bottle_yards between 0 and 30),
  beat_yards integer not null default 4 check (beat_yards between 0 and 20),
  runs_free integer not null default 2 check (runs_free between 1 and 10),
  runs_per integer not null default 5000 check (runs_per between 100 and 50000),
  runs_max integer not null default 4 check (runs_max between 1 and 10),
  updated_at timestamptz not null default now(),
  check (runs_max >= runs_free)
);
insert into public.breakaway_config (id) values (1) on conflict do nothing;

create table if not exists public.breakaway_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"td":10}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.breakaway_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  runs integer not null default 0,
  tds integer not null default 0,
  bottles integer not null default 0,
  best_yards integer not null default 0,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  td_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists breakaway_players_rank on public.breakaway_players (challenge_id, total desc);

create table if not exists public.breakaway_runs (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  run_no integer not null check (run_no between 1 and 10),
  inputs jsonb not null,
  -- The kit and the numbers it was played with.
  juice integer not null,
  spins integer not null,
  stiff_arms integer not null,
  hurdles integer not null,
  bottle_yards integer not null,
  beat_yards integer not null,
  yards integer not null,
  end_reason text not null check (end_reason in ('tackled', 'tired', 'td')),
  score integer not null,
  broken jsonb not null default '[]'::jsonb,
  bottles integer not null default 0,
  ran_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, run_no)
);
create index if not exists breakaway_runs_at on public.breakaway_runs (ran_at desc);

alter table public.breakaway_config enable row level security;
alter table public.breakaway_games enable row level security;
alter table public.breakaway_players enable row level security;
alter table public.breakaway_runs enable row level security;
revoke all on public.breakaway_config, public.breakaway_games, public.breakaway_players, public.breakaway_runs from anon;
revoke insert, update, delete on public.breakaway_config, public.breakaway_games, public.breakaway_players, public.breakaway_runs from authenticated;
revoke select on public.breakaway_config from authenticated;
drop policy if exists "Players see their own breakaway" on public.breakaway_players;
create policy "Players see their own breakaway" on public.breakaway_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own breakaway runs" on public.breakaway_runs;
create policy "Players see their own breakaway runs" on public.breakaway_runs for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their breakaway game's settings" on public.breakaway_games;
create policy "Players see their breakaway game's settings" on public.breakaway_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = breakaway_games.challenge_id and cp.user_id = auth.uid()));


-- ── Move points: Breakaway counts them ──

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;


-- ── The field and a run ──

-- {tacklers: [{y, lane, dive}], bottles: [{y, lane}]}: 12 tacklers on
-- yards 6-66, 5 bottles on yards 5-65 where no tackler is, seeded per
-- challenge, day and run.
create or replace function public.breakaway_field(p_challenge uuid, p_day date, p_run_no int)
returns jsonb
language sql
immutable
as $$
  with seed as (select md5('breakaway:' || p_challenge::text || ':' || p_day::text || ':' || p_run_no::text) as s),
  t as (
    select y,
      ('x' || substr(md5(seed.s || ':lane:' || y), 1, 7))::bit(28)::int % 5 as lane,
      ('x' || substr(md5(seed.s || ':dive:' || y), 1, 7))::bit(28)::int % 3 = 0 as dive
    from seed, generate_series(6, 66) y
    order by md5(seed.s || ':y:' || y)
    limit 12
  ),
  b as (
    select y, ('x' || substr(md5(seed.s || ':blane:' || y), 1, 7))::bit(28)::int % 5 as lane
    from seed, generate_series(5, 65) y
    where y not in (select t.y from t)
    order by md5(seed.s || ':b:' || y)
    limit 5
  )
  select jsonb_build_object(
    'tacklers', (select jsonb_agg(jsonb_build_object('y', t.y, 'lane', t.lane, 'dive', t.dive) order by t.y) from t),
    'bottles', (select jsonb_agg(jsonb_build_object('y', b.y, 'lane', b.lane) order by b.y) from b));
$$;

-- A run, played from the field and the moves: {yards, end, broken,
-- bottles, juice}. The phone's breakawayRun.ts is the same, line for line;
-- change them together.
--   lane = 2; blockers fresh in lanes 1 and 3; spinUntil = hurdleUntil = -1
--   for y in 0..69:
--     each move on yard y, in order: L / R a lane (0..4); S spins (one
--       left, the last over) until y + 2; H hurdles (likewise) until y + 1
--     ny = y + 1; past the juice: tired, at y
--     a bottle on ny in your lane: + bottle_yards of juice
--     a tackler 3 yards ahead (once): a lane toward you
--     a tackler on ny in your lane: the lane's blocker, a spin, a hurdle
--       (a diver), a stiff-arm (one standing), each + beat_yards; else
--       tackled at ny
--     ny = 70: touchdown
create or replace function public.breakaway_sim(p_field jsonb, p_inputs jsonb, p_juice int, p_spins int, p_stiff int, p_hurdles int,
                                                p_bottle_yards int, p_beat_yards int)
returns jsonb
language plpgsql
immutable
as $$
declare
  ty int[];
  tl int[];
  td boolean[];
  tr boolean[];
  tb boolean[];
  by_ int[];
  bl int[];
  bt boolean[];
  iy int[];
  ia text[];
  nt int;
  nb int;
  ni int;
  lane int := 2;
  block1 boolean := true;
  block3 boolean := true;
  spin_until int := -1;
  hurdle_until int := -1;
  spins_left int := coalesce(p_spins, 0);
  stiff_left int := coalesce(p_stiff, 0);
  hurdles_left int := coalesce(p_hurdles, 0);
  juice int := coalesce(p_juice, 0);
  got int := 0;
  how text;
  y int;
  ny int;
  i int;
  k int;
  broken jsonb := '[]'::jsonb;
begin
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg((e ->> 'lane')::int order by o), '{}'),
         coalesce(array_agg(coalesce((e ->> 'dive')::boolean, false) order by o), '{}')
    into ty, tl, td
    from jsonb_array_elements(coalesce(p_field -> 'tacklers', '[]'::jsonb)) with ordinality x(e, o);
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg((e ->> 'lane')::int order by o), '{}')
    into by_, bl
    from jsonb_array_elements(coalesce(p_field -> 'bottles', '[]'::jsonb)) with ordinality x(e, o);
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg(e ->> 'a' order by o), '{}')
    into iy, ia
    from jsonb_array_elements(coalesce(p_inputs, '[]'::jsonb)) with ordinality x(e, o);
  nt := coalesce(array_length(ty, 1), 0);
  nb := coalesce(array_length(by_, 1), 0);
  ni := coalesce(array_length(iy, 1), 0);
  tr := array_fill(false, array[nt]);
  tb := array_fill(false, array[nt]);
  bt := array_fill(false, array[nb]);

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
        elsif ia[k] = 'H' and hurdles_left > 0 and hurdle_until < y then
          hurdles_left := hurdles_left - 1;
          hurdle_until := y + 1;
        end if;
      end if;
    end loop;
    ny := y + 1;
    if ny > juice then
      return jsonb_build_object('yards', y, 'end', 'tired', 'broken', broken, 'bottles', got, 'juice', juice);
    end if;
    for i in 1 .. nb loop
      if not bt[i] and by_[i] = ny and bl[i] = lane then
        bt[i] := true;
        got := got + 1;
        juice := juice + coalesce(p_bottle_yards, 0);
      end if;
    end loop;
    for i in 1 .. nt loop
      if not tr[i] and ty[i] - ny = 3 then
        tl[i] := tl[i] + sign(lane - tl[i])::int;
        tr[i] := true;
      end if;
    end loop;
    for i in 1 .. nt loop
      if not tb[i] and ty[i] = ny and tl[i] = lane then
        how := null;
        if lane = 1 and block1 then
          block1 := false;
          how := 'block';
        elsif lane = 3 and block3 then
          block3 := false;
          how := 'block';
        elsif ny <= spin_until then
          how := 'spin';
        elsif td[i] and ny <= hurdle_until then
          how := 'hurdle';
        elsif not td[i] and stiff_left > 0 then
          stiff_left := stiff_left - 1;
          how := 'stiff';
        end if;
        if how is null then
          return jsonb_build_object('yards', ny, 'end', 'tackled', 'broken', broken, 'bottles', got, 'juice', juice);
        end if;
        tb[i] := true;
        juice := juice + coalesce(p_beat_yards, 0);
        broken := broken || jsonb_build_array(jsonb_build_object('y', ny, 'lane', lane, 'how', how));
      end if;
    end loop;
    if ny = 70 then
      return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken, 'bottles', got, 'juice', juice);
    end if;
  end loop;
  return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken, 'bottles', got, 'juice', juice);
end;
$$;

revoke execute on function public.breakaway_field(uuid, date, int) from public, anon, authenticated;
revoke execute on function public.breakaway_sim(jsonb, jsonb, int, int, int, int, int, int) from public, anon, authenticated;


-- ── A person's day ──

-- What a person has on a day: Move points, runs, and every run's kit.
create or replace function public.breakaway_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, runs_total int, runs_used int, juice int,
               spins int, stiff_arms int, hurdles int, bottle_yards int, beat_yards int, next_run_at int, td_today boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.breakaway_config%rowtype;
begin
  select * into cfg from public.breakaway_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  runs_total := least(cfg.runs_max, cfg.runs_free + points / cfg.runs_per);
  select count(*)::int into runs_used from public.breakaway_runs r
    where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  juice := least(70, cfg.juice_base + points / cfg.juice_per);
  spins := 1 + least(2, cardio_pts / 1000);
  stiff_arms := least(3, strength_pts / 1000);
  hurdles := 1 + least(2, points / 4000);
  bottle_yards := cfg.bottle_yards;
  beat_yards := cfg.beat_yards;
  next_run_at := case when runs_total < cfg.runs_max then (runs_total - cfg.runs_free + 1) * cfg.runs_per end;
  td_today := exists (select 1 from public.breakaway_runs r
                      where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day and r.end_reason = 'td');
  return next;
end;
$$;
revoke execute on function public.breakaway_allow(uuid, uuid, date) from public, anon, authenticated;

-- The whole game: every day's best run.
create or replace function public.breakaway_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(m), 0)::int from (
    select max(r.score) as m from public.breakaway_runs r
    where r.challenge_id = p_challenge and r.user_id = p_user
    group by r.day) z;
$$;
revoke execute on function public.breakaway_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.breakaway_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
begin
  select p.total into old_total from public.breakaway_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.breakaway_total(p_challenge, p_user);
  update public.breakaway_players p set
      total = new_total,
      runs = (select count(*) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = p_user),
      tds = (select count(*) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = p_user and r.end_reason = 'td'),
      bottles = (select coalesce(sum(r.bottles), 0) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = p_user),
      best_yards = (select coalesce(max(r.yards), 0) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = p_user),
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.breakaway_refresh(uuid, uuid) from public, anon, authenticated;

-- Where everyone who's run stands: the total, then touchdowns, then
-- whoever got there first. pos ties; idx is unique.
create or replace function public.breakaway_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, tds integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.tds
  from (
    select p.user_id, p.total, p.tds,
      (rank() over (order by p.total desc, p.tds desc))::int as pos,
      (row_number() over (order by p.total desc, p.tds desc, p.last_score_at asc nulls last, p.user_id))::int as idx
    from public.breakaway_players p
    where p.challenge_id = p_challenge and p.runs > 0
  ) z;
$$;
revoke execute on function public.breakaway_positions(uuid) from public, anon, authenticated;

create or replace function public.breakaway_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.breakaway_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Breakaway to run.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Breakaway hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Breakaway is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.breakaway_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.breakaway_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('breakaway', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.breakaway_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing, an admin sets the prizes:
-- {"places":[1st,2nd,3rd],"top10":n,"td":n}. It also sets the game to count
-- Move points (every new game does).
create or replace function public.breakaway_setup_global(p_challenge uuid, p_prizes jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100,"td":10}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Breakaway.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'breakaway' or not c.is_global then
    raise exception 'That isn''t a Breakaway game.';
  end if;
  if exists (select 1 from public.breakaway_games g where g.challenge_id = p_challenge) then
    raise exception 'This Breakaway is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x
    union all select pz -> 'top10' union all select pz -> 'td' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.breakaway_games (challenge_id, prizes) values (p_challenge, pz);
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.breakaway_setup_global(uuid, jsonb) from public, anon;
grant execute on function public.breakaway_setup_global(uuid, jsonb) to authenticated;

create or replace function public.breakaway_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'breakaway')
     and not exists (select 1 from public.breakaway_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Breakaway isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.breakaway_before_join() from public, anon, authenticated;

drop trigger if exists breakaway_before_join on public.challenge_participants;
create trigger breakaway_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.breakaway_before_join();

create or replace function public.breakaway_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'breakaway' then
    insert into public.breakaway_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.breakaway_after_join() from public, anon, authenticated;

drop trigger if exists breakaway_after_join on public.challenge_participants;
create trigger breakaway_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.breakaway_after_join();


-- ── The state of play for the caller ──

create or replace function public.breakaway_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  p public.breakaway_players%rowtype;
  cfg public.breakaway_config%rowtype;
  a record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  can_run boolean;
  v_rank int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'breakaway' then
    raise exception 'That isn''t a Breakaway game.';
  end if;
  select * into g from public.breakaway_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Breakaway isn''t set up yet.';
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
  select * into cfg from public.breakaway_config where id = 1;
  select * into p from public.breakaway_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.breakaway_allow(p_challenge, me, today);
  can_run := p.user_id is not null and started and not over and a.runs_used < a.runs_total;
  select x.pos into v_rank from public.breakaway_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'cardio_pts', a.cardio_pts,
    'strength_pts', a.strength_pts,
    'runs_total', a.runs_total,
    'runs_used', a.runs_used,
    'runs_free', cfg.runs_free,
    'runs_max', cfg.runs_max,
    'runs_per', cfg.runs_per,
    'next_run_at', a.next_run_at,
    'kit', jsonb_build_object('juice', a.juice, 'spins', a.spins, 'stiff_arms', a.stiff_arms, 'hurdles', a.hurdles,
                              'bottle_yards', a.bottle_yards, 'beat_yards', a.beat_yards),
    'juice_base', cfg.juice_base,
    'juice_per', cfg.juice_per,
    'field', case when can_run then public.breakaway_field(p_challenge, today, a.runs_used + 1) end,
    'run_no', case when can_run then a.runs_used + 1 end,
    'can_run', can_run,
    'today', (select coalesce(jsonb_agg(jsonb_build_object('n', r.run_no, 'yards', r.yards, 'end', r.end_reason, 'score', r.score,
                'bottles', r.bottles, 'broken', jsonb_array_length(r.broken), 'at', r.ran_at) order by r.run_no), '[]'::jsonb)
              from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'today_best', (select max(r.score) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'td_today', a.td_today,
    'total', coalesce(p.total, 0),
    'tds', coalesce(p.tds, 0),
    'best_yards', coalesce(p.best_yards, 0),
    'rank', v_rank,
    'players', (select count(*) from public.breakaway_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'reason', public.breakaway_reason(p_challenge, me));
end;
$$;
revoke execute on function public.breakaway_state(uuid, int) from public, anon;
grant execute on function public.breakaway_state(uuid, int) to authenticated;


-- ── A run ──

create or replace function public.breakaway_run(p_challenge uuid, p_inputs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  a record;
  today date;
  v_reason text;
  ins jsonb := coalesce(p_inputs, '[]'::jsonb);
  v_run_no int;
  sim jsonb;
  v_yards int;
  v_end text;
  v_score int;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.breakaway_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'breakaway' or g.challenge_id is null then
    raise exception 'That isn''t a Breakaway game.';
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
                or coalesce(e ->> 'a', '') not in ('L', 'R', 'S', 'H')) then
    raise exception 'Each move is a juke left, a juke right, a spin or a hurdle, on a yard from 0 to 69.';
  end if;
  if exists (select 1 from jsonb_array_elements(ins) e group by (e ->> 'y')::int having count(*) > 3) then
    raise exception 'At most 3 moves a yard.';
  end if;

  perform 1 from public.breakaway_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.breakaway_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into a from public.breakaway_allow(p_challenge, me, today);
  if a.runs_used >= a.runs_total then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'No runs left today.%',
      case when a.next_run_at is not null
        then ' Your next run comes at ' || to_char(a.next_run_at, 'FM999,999') || v_word || '.'
        else ' Back tomorrow.' end;
  end if;
  v_run_no := a.runs_used + 1;
  sim := public.breakaway_sim(public.breakaway_field(p_challenge, today, v_run_no), ins, a.juice, a.spins, a.stiff_arms, a.hurdles,
                              a.bottle_yards, a.beat_yards);
  v_yards := (sim ->> 'yards')::int;
  v_end := sim ->> 'end';
  v_score := v_yards + case when v_end = 'td' then 20 else 0 end;

  insert into public.breakaway_runs (challenge_id, user_id, day, run_no, inputs, juice, spins, stiff_arms, hurdles,
                                     bottle_yards, beat_yards, yards, end_reason, score, broken, bottles)
    values (p_challenge, me, today, v_run_no, ins, a.juice, a.spins, a.stiff_arms, a.hurdles,
            a.bottle_yards, a.beat_yards, v_yards, v_end, v_score, sim -> 'broken', (sim ->> 'bottles')::int);
  perform public.breakaway_refresh(p_challenge, me);

  return jsonb_build_object('yards', v_yards, 'end', v_end, 'score', v_score, 'broken', sim -> 'broken',
    'bottles', (sim ->> 'bottles')::int, 'run_no', v_run_no,
    'state', public.breakaway_state(p_challenge, null));
end;
$$;
revoke execute on function public.breakaway_run(uuid, jsonb) from public, anon;
grant execute on function public.breakaway_run(uuid, jsonb) to authenticated;


-- ── The leaderboard ──

create or replace function public.breakaway_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  me_row public.breakaway_players%rowtype;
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
  v_podium jsonb;
  v_mine_paid jsonb;
  v_over boolean;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.breakaway_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'breakaway' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_over := c.score_settled_at is not null or now() >= c.ends_at;
  v_status := case when v_over or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.breakaway_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.breakaway_positions(p_challenge);

  select * into me_row from public.breakaway_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.breakaway_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total, 'tds', me_row.tds,
      'runs', me_row.runs, 'best_yards', me_row.best_yards,
      'today', (select max(r.score) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = caller and r.day = today));
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.breakaway_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.breakaway_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.breakaway_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.tds, p.runs, p.best_yards, o.pos, o.idx, o.tied
    from public.breakaway_players p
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
      'total', b.total, 'tds', b.tds, 'runs', b.runs, 'best_yards', b.best_yards,
      'today', (select max(r.score) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = b.user_id and r.day = today),
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.breakaway_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'tds', x.tds,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.breakaway_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.breakaway_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'td_bones', me_row.td_bones,
        'total', me_row.place_bones + me_row.td_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'tds_total', (select coalesce(sum(p.tds), 0) from public.breakaway_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.breakaway_board(uuid, text) from public, anon;
grant execute on function public.breakaway_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.breakaway_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  r record;
  v_total int;
  v_td int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.breakaway_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.breakaway_games set paid_at = now() where challenge_id = p_challenge;
  v_td := coalesce((g.prizes ->> 'td')::int, 0);

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.breakaway_positions(p_challenge) x
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.breakaway_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;
  update public.breakaway_players p set td_bones = p.tds * v_td where p.challenge_id = p_challenge;

  for r in
    select p.* from public.breakaway_players p where p.challenge_id = p_challenge and p.runs > 0
  loop
    v_total := r.place_bones + r.td_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.breakaway_notify(p_challenge, r.user_id, c.name,
      'Breakaway is over: ' || case when r.place is null then to_char(r.total, 'FM999,999') || ' points'
                                    else '#' || r.place || ' with ' || to_char(r.total, 'FM999,999') || ' points' end
      || case when r.tds > 0 then ' and ' || r.tds || case when r.tds = 1 then ' touchdown' else ' touchdowns' end else '' end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.breakaway_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Breakaway ──

-- How many tried it and play now, and how: runs, how they ended, how far,
-- the moves that beat tacklers, bottles, runs opened by Move points, and
-- the numbers (breakaway_config) to change.
create or replace function public.admin_breakaway_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.breakaway_config%rowtype;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.breakaway_config where id = 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.breakaway_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.breakaway_games),
    'players', (select count(*) from public.breakaway_players),
    'played_ever', (select count(*) from public.breakaway_players p where p.runs > 0),
    'players_7d', (select count(distinct r.user_id) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'runs_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'tds_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'),
    'tackled_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'tackled'),
    'tired_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'tired'),
    'avg_yards_7d', (select round(avg(r.yards), 1) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'avg_juice_7d', (select round(avg(r.juice), 1) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'bottles_7d', (select coalesce(sum(r.bottles), 0) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    -- The moves that beat a tackler.
    'beaten_7d', (select coalesce(jsonb_object_agg(z.how, z.n), '{}'::jsonb) from (
        select b ->> 'how' as how, count(*) as n
        from public.breakaway_runs r, jsonb_array_elements(r.broken) b
        where r.ran_at > now() - interval '7 days' group by 1) z),
    -- Runs past the day's free ones: opened by Move points.
    'move_runs_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.run_no > cfg.runs_free),
    -- Under 2,000 Move points that day, and a touchdown anyway.
    'low_point_tds_7d', (select count(*) from public.breakaway_runs r
                         where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'
                           and r.juice < cfg.juice_base + 2000 / cfg.juice_per),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.td_bones), 0) from public.breakaway_players p),
    'config', jsonb_build_object('juice_base', cfg.juice_base, 'juice_per', cfg.juice_per, 'bottle_yards', cfg.bottle_yards,
                                 'beat_yards', cfg.beat_yards, 'runs_free', cfg.runs_free, 'runs_per', cfg.runs_per,
                                 'runs_max', cfg.runs_max, 'updated_at', cfg.updated_at));
end;
$$;
revoke execute on function public.admin_breakaway_overview() from public, anon;
grant execute on function public.admin_breakaway_overview() to authenticated;

-- Admin sets the numbers; null keeps one as it is.
create or replace function public.admin_set_breakaway_config(p_juice_base int default null, p_juice_per int default null,
                                                             p_bottle_yards int default null, p_beat_yards int default null,
                                                             p_runs_free int default null, p_runs_per int default null,
                                                             p_runs_max int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.breakaway_config set
      juice_base = coalesce(p_juice_base, juice_base),
      juice_per = coalesce(p_juice_per, juice_per),
      bottle_yards = coalesce(p_bottle_yards, bottle_yards),
      beat_yards = coalesce(p_beat_yards, beat_yards),
      runs_free = coalesce(p_runs_free, runs_free),
      runs_per = coalesce(p_runs_per, runs_per),
      runs_max = coalesce(p_runs_max, runs_max),
      updated_at = now()
    where id = 1;
  return public.admin_breakaway_overview() -> 'config';
end;
$$;
revoke execute on function public.admin_set_breakaway_config(int, int, int, int, int, int, int) from public, anon;
grant execute on function public.admin_set_breakaway_config(int, int, int, int, int, int, int) to authenticated;


-- ── The shared definitions again, now with Breakaway ──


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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt or Breakaway.';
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
  if p_kind::text = 'football' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Punt, Pass & Kick runs 3 to 30 days.';
  end if;
  -- 0313: Kennel Lanes.
  if p_kind::text = 'bowling' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Kennel Lanes runs 3 to 30 days.';
  end if;
  -- 0314: Ramp Roll.
  if p_kind::text = 'ramproll' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Ramp Roll runs 3 to 30 days.';
  end if;
  -- 0331: Putt-Putt (18 holes, at most 3 a day unless it's set to Unlimited).
  if p_kind::text = 'puttputt' and (p_duration_days < 6 or p_duration_days > 30) then
    raise exception 'Putt-Putt runs 6 to 30 days.';
  end if;
  -- 0334: Breakaway.
  if p_kind::text = 'breakaway' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Breakaway runs 3 to 30 days.';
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
      -- 0313: nor Kennel Lanes.
      and (x.kind::text <> 'bowling' or exists (select 1 from public.lanes_games g where g.challenge_id = x.id))
      -- 0314: nor Ramp Roll.
      and (x.kind::text <> 'ramproll' or exists (select 1 from public.ramp_games g where g.challenge_id = x.id))
      -- 0331: nor Putt-Putt.
      and (x.kind::text <> 'puttputt' or exists (select 1 from public.putt_games g where g.challenge_id = x.id))
      -- 0334: nor Breakaway.
      and (x.kind::text <> 'breakaway' or exists (select 1 from public.breakaway_games g where g.challenge_id = x.id))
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
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.lanes_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.ramp_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.putt_strokes s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.breakaway_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days');
$function$;
revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;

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
  -- 0313: and Kennel Lanes (places and the high game).
  if c.kind::text = 'bowling' then
    perform public.lanes_pay(p_challenge_id);
    return;
  end if;
  -- 0314: and Ramp Roll (places and the high game).
  if c.kind::text = 'ramproll' then
    perform public.ramp_pay(p_challenge_id);
    return;
  end if;
  -- 0331: and Putt-Putt (places and the holes in one).
  if c.kind::text = 'puttputt' then
    perform public.putt_pay(p_challenge_id);
    return;
  end if;
  -- 0334: and Breakaway (places and the touchdowns).
  if c.kind::text = 'breakaway' then
    perform public.breakaway_pay(p_challenge_id);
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
