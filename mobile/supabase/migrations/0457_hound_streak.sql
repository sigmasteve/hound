-- Hound: one Hound streak (Steve, Dec 2026: Back5 on the design canvas, built
-- out as HS1-HS7; "I like what is mocked up, including a turn in any game.
-- Retire goal and login streak, and migrate it to new Hound streak. Have to
-- explain what a freeze is, but I think every 7 days to start and
-- admin-configurable. I also think it should be 50,000 move points").
--
--   A streak day   any ONE of: `move_floor` Move points (steps + Move points,
--                  move_board_totals, 2,000 to start), finishing a fast at
--                  least the shortest plan long, or a play in any game (a
--                  turn, a ball, a shot, a run, the Daily Sniff, Fetch Trail,
--                  Bone Pile, Pup Up). Each person's own calendar day.
--                  Opening Hound or feeding your hound doesn't count.
--   Freezes        earned, never bought: one every `freeze_days` days kept
--                  (7) and one every `freeze_move` Move points (50,000),
--                  holding `freeze_max` (2). A missed day uses one by itself:
--                  it holds the number, it doesn't add to it.
--   Stops          `stops` (3, 7, 14, 30, 50, 100, 200, 365 days), then every
--                  `stop_every` (100), pay Bones once each, ever.
--
-- Days are marked as they happen, by triggers on move_board_totals, fasts and
-- the games' play tables (hound_streak_days; the first way in wins), and
-- settled when the person's day is over (hound_streak_settle: run as the state
-- is read and by the half-hourly push job). hound_streaks.streak counts the
-- days through settled_through (yesterday); today adds one once it's kept.
--
-- It replaces the goal streak (0099, the 🔥 on Your day, and its Streak
-- Shields, which carry over as freezes) and the daily bonus's login streak
-- (0070): a person's first read counts back up to `backfill_days` (90) from
-- what Hound already has, and starts at the longest of that, a goal streak
-- still alive and a login streak still alive, so nobody who was on one starts
-- at 0. Their streak Bones (the goal streak's 7th day, the daily bonus's 7th
-- day) become the day's ordinary amount here; the Hound streak's stops take
-- their place. The login streak still counts for its achievements.
--
-- Run this once, after 0001-0456, in the SQL Editor, before publishing the
-- app update that goes with it.

create table if not exists public.hound_streak_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  move_floor int not null default 2000 check (move_floor between 100 and 100000),
  freeze_days int not null default 7 check (freeze_days between 0 and 60),
  freeze_move int not null default 50000 check (freeze_move between 0 and 10000000),
  freeze_max int not null default 2 check (freeze_max between 0 and 10),
  stops jsonb not null default '{"3": 10, "7": 50, "14": 75, "30": 200, "50": 300, "100": 500, "200": 750, "365": 1500}'::jsonb,
  stop_every int not null default 100 check (stop_every between 10 and 1000),
  stop_every_bones int not null default 500 check (stop_every_bones between 0 and 100000),
  -- From this hour (their time), a streak not kept today is the action under
  -- the yard and first in Needs you.
  risk_hour int not null default 18 check (risk_hour between 0 and 23),
  push_enabled boolean not null default true,
  push_hour int not null default 19 check (push_hour between 12 and 22),
  backfill_days int not null default 90 check (backfill_days between 0 and 365),
  -- Accounts made before this see the "one streak now" moment once.
  launched_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.hound_streak_config (id) values (true) on conflict (id) do nothing;
alter table public.hound_streak_config enable row level security;
revoke all on public.hound_streak_config from anon, authenticated;

create table if not exists public.hound_streaks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  streak int not null default 0,
  best int not null default 0,
  freezes int not null default 0,
  -- The last day settled (the person's yesterday).
  settled_through date not null,
  -- Days kept toward the next freeze, and Move points toward the next one.
  kept_toward int not null default 0,
  move_toward bigint not null default 0,
  -- The highest stop paid (stops pay once each, ever), and one waiting to be
  -- shown as a moment.
  stop_paid int not null default 0,
  moment_stop int,
  moment_bones int,
  -- The streak it started at, for the launch moment (null: none to show).
  launch_from int,
  launch_seen boolean not null default false,
  -- A freeze used since the person last looked (the "saved your streak" line).
  freeze_note date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.hound_streaks enable row level security;
revoke all on public.hound_streaks from anon, authenticated;
create index if not exists hound_streaks_streak on public.hound_streaks (streak) where streak > 0;

create table if not exists public.hound_streak_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  how text not null check (how in ('move', 'game', 'fast', 'freeze')),
  at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.hound_streak_days enable row level security;
revoke all on public.hound_streak_days from anon, authenticated;

-- What happened, for Admin: freezes earned and used, streaks broken, stops,
-- and the app's taps (the sheet, what a freeze is, the moments).
create table if not exists public.hound_streak_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date,
  kind text not null,
  n int,
  at timestamptz not null default now()
);
create index if not exists hound_streak_events_kind on public.hound_streak_events (kind, at);
alter table public.hound_streak_events enable row level security;
revoke all on public.hound_streak_events from anon, authenticated;

alter table public.profiles add column if not exists alert_hound_streak_push_enabled boolean not null default true;

-- ── Retire the old streaks' Bones ──
-- The goal streak paid more on every 7th goal day, the daily bonus on every
-- 7th open; both now pay the day's ordinary amount.
update public.goal_reward_config set streak_bones = day_bones where id;
update public.daily_bonus_config set weekly_bones = daily_bones where id;

-- ── A person's day ──

create or replace function public.hound_streak_today(p_user uuid)
returns date
language sql
stable
security definer set search_path = public
as $$
  select public.board_local_now(p_user)::date;
$$;
revoke execute on function public.hound_streak_today(uuid) from public, anon, authenticated;

-- Marks a day kept. Cheap and never fails the write that called it.
create or replace function public.hound_streak_mark(p_user uuid, p_day date, p_how text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_user is null or p_day is null then return; end if;
  insert into public.hound_streak_days (user_id, day, how) values (p_user, p_day, p_how)
    on conflict (user_id, day) do nothing;
end;
$$;
revoke execute on function public.hound_streak_mark(uuid, date, text) from public, anon, authenticated;

-- Move points: move_board_totals is written all day, so the floor check comes
-- first and a day already past it returns at once.
create or replace function public.hound_streak_on_move()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  floor_pts int;
begin
  select move_floor into floor_pts from public.hound_streak_config where enabled;
  if floor_pts is null or new.total < floor_pts then return new; end if;
  if tg_op = 'UPDATE' and old.total >= floor_pts then return new; end if;
  perform public.hound_streak_mark(new.user_id, new.day, 'move');
  return new;
end;
$$;
revoke execute on function public.hound_streak_on_move() from public, anon, authenticated;
drop trigger if exists hound_streak_move on public.move_board_totals;
create trigger hound_streak_move after insert or update of total on public.move_board_totals
  for each row when (new.total > 0) execute function public.hound_streak_on_move();

-- A fast finished, at least the shortest plan Hound lists (as the fasting streak).
create or replace function public.hound_streak_on_fast()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.ended_at is null or new.local_day is null then return new; end if;
  if tg_op = 'UPDATE' and old.ended_at is not null and old.local_day is not distinct from new.local_day
     and old.hours is not distinct from new.hours then return new; end if;
  if not exists (select 1 from public.hound_streak_config where enabled) then return new; end if;
  if coalesce(new.hours, 0) >= public.fasting_shortest_plan() or coalesce(new.on_plan, false) then
    perform public.hound_streak_mark(new.user_id, new.local_day, 'fast');
  end if;
  return new;
end;
$$;
revoke execute on function public.hound_streak_on_fast() from public, anon, authenticated;
drop trigger if exists hound_streak_fast on public.fasts;
create trigger hound_streak_fast after insert or update of ended_at, hours, local_day on public.fasts
  for each row execute function public.hound_streak_on_fast();

-- A play in a game: one trigger for every game's play table, reading the
-- player (user_id, or chess's by_user) and the game's day (else today).
create or replace function public.hound_streak_on_play()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v jsonb := to_jsonb(new);
  u uuid := coalesce(v ->> 'user_id', v ->> 'by_user')::uuid;
  d date := (v ->> 'day')::date;
begin
  if u is null then return new; end if;
  if not exists (select 1 from public.hound_streak_config where enabled) then return new; end if;
  perform public.hound_streak_mark(u, coalesce(d, public.hound_streak_today(u)), 'game');
  return new;
end;
$$;
revoke execute on function public.hound_streak_on_play() from public, anon, authenticated;

-- The games' play tables: every row is something a person did.
do $$
declare
  t text;
begin
  foreach t in array array[
    'bone_runs', 'bout_punches', 'breakaway_runs', 'bullseye_shots', 'chess_moves', 'craps_rolls',
    'cricket_hand_balls', 'derby_swings', 'dunk_attempts', 'fetch_runs', 'football_tries', 'football_runs',
    'golf_shots', 'horse_shots', 'houndopoly_turns', 'lanes_balls', 'longshot_shots', 'nets_balls',
    'pinball_balls', 'pup_runs', 'putt_strokes', 'ramp_balls', 'range_balls', 'roulette_spins',
    'shootout_kicks', 'slots_spins', 'sniff_runs', 'threept_rounds', 'tb_punches', 'hoops_live_shots']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists hound_streak_play on public.%I', t);
      execute format('create trigger hound_streak_play after insert on public.%I for each row execute function public.hound_streak_on_play()', t);
    end if;
  end loop;
end $$;

-- Kept on that day? The marks, plus Move points and fasts read live, so a
-- floor Admin lowers counts at once.
create or replace function public.hound_streak_kept(p_user uuid, p_day date)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select d.how from public.hound_streak_days d where d.user_id = p_user and d.day = p_day and d.how <> 'freeze'),
    (select 'move' from public.move_board_totals t, public.hound_streak_config c
      where t.user_id = p_user and t.day = p_day and t.total >= c.move_floor),
    (select 'fast' from public.fasts f where f.user_id = p_user and f.local_day = p_day and f.ended_at is not null
      and (f.on_plan or f.hours >= public.fasting_shortest_plan()) limit 1));
$$;
revoke execute on function public.hound_streak_kept(uuid, date) from public, anon, authenticated;

-- The Bones for reaching a stop (0 when it isn't one).
create or replace function public.hound_streak_stop_bones(p_days int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((c.stops ->> p_days::text)::int,
    case when p_days > (select coalesce(max(k::int), 0) from jsonb_object_keys(c.stops) k)
              and p_days % c.stop_every = 0 then c.stop_every_bones else 0 end)
  from public.hound_streak_config c;
$$;
revoke execute on function public.hound_streak_stop_bones(int) from public, anon, authenticated;

-- The next stop after a number of days.
create or replace function public.hound_streak_next_stop(p_days int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select min(k::int) from public.hound_streak_config c, jsonb_object_keys(c.stops) k where k::int > p_days),
    (select (p_days / c.stop_every + 1) * c.stop_every from public.hound_streak_config c));
$$;
revoke execute on function public.hound_streak_next_stop(int) from public, anon, authenticated;

-- First read: count back from what Hound has, and carry over the old streaks.
create or replace function public.hound_streak_start(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.hound_streak_config;
  today date := public.hound_streak_today(p_user);
  since date;
  n int := 0;
  d date;
  goal_n int;
  login_n int;
  shields int;
  start_n int;
  is_new boolean;
begin
  select * into c from public.hound_streak_config;
  since := today - c.backfill_days;
  if c.backfill_days > 0 then
    insert into public.hound_streak_days (user_id, day, how)
      select p_user, x.day, 'game' from (
        select day from public.bone_runs where user_id = p_user and day >= since
        union select day from public.fetch_runs where user_id = p_user and day >= since
        union select day from public.pup_runs where user_id = p_user and day >= since
        union select day from public.sniff_runs where user_id = p_user and day >= since
        union select day from public.golf_shots where user_id = p_user and day >= since
        union select day from public.lanes_balls where user_id = p_user and day >= since
        union select day from public.putt_strokes where user_id = p_user and day >= since
        union select day from public.pinball_balls where user_id = p_user and day >= since
        union select day from public.range_balls where user_id = p_user and day >= since
        union select day from public.ramp_balls where user_id = p_user and day >= since
        union select day from public.shootout_kicks where user_id = p_user and day >= since
        union select day from public.horse_shots where user_id = p_user and day >= since
        union select day from public.derby_swings where user_id = p_user and day >= since
        union select day from public.craps_rolls where user_id = p_user and day >= since
        union select day from public.dunk_attempts where user_id = p_user and day >= since
        union select day from public.threept_rounds where user_id = p_user and day >= since
        union select day from public.breakaway_runs where user_id = p_user and day >= since
        union select day from public.slots_spins where user_id = p_user and day >= since
        union select day from public.football_tries where user_id = p_user and day >= since
        union select (created_at at time zone 'UTC')::date from public.chess_moves where by_user = p_user and created_at >= since
      ) x
      where x.day is not null and x.day <= today
      on conflict (user_id, day) do nothing;
  end if;
  -- Days in a row up to yesterday.
  d := today - 1;
  while d >= since and public.hound_streak_kept(p_user, d) is not null loop
    n := n + 1;
    d := d - 1;
  end loop;
  -- The goal streak and the login streak, where they're still alive.
  select case when g.last_hit_on >= today - 1 then g.streak else 0 end, coalesce(g.shields, 0)
    into goal_n, shields from public.goal_streaks g where g.user_id = p_user;
  select case when p.daily_bonus_last_claimed_on >= today - 1 then p.daily_bonus_streak else 0 end,
         p.created_at < c.launched_at
    into login_n, is_new from public.profiles p where p.id = p_user;
  -- A streak "alive" through today only counts the days before it.
  start_n := greatest(n, coalesce(goal_n, 0) - case when exists (select 1 from public.goal_streaks g where g.user_id = p_user and g.last_hit_on = today) then 1 else 0 end,
                      coalesce(login_n, 0) - case when (select daily_bonus_last_claimed_on from public.profiles where id = p_user) = today then 1 else 0 end, 0);
  insert into public.hound_streaks (user_id, streak, best, freezes, settled_through, stop_paid, launch_from)
    values (p_user, start_n, start_n, least(c.freeze_max, coalesce(shields, 0)), today - 1,
            coalesce((select max(k::int) from jsonb_object_keys(c.stops) k where k::int <= start_n), 0),
            case when coalesce(is_new, false) then start_n end)
    on conflict (user_id) do nothing;
  if found and coalesce(shields, 0) > 0 then
    update public.goal_streaks set shields = 0 where user_id = p_user;
  end if;
end;
$$;
revoke execute on function public.hound_streak_start(uuid) from public, anon, authenticated;

-- Settle every day that's over: kept (it grows, and counts toward a freeze),
-- missed with a freeze (it holds), or missed (back to 0).
create or replace function public.hound_streak_settle(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.hound_streak_config;
  s public.hound_streaks;
  today date := public.hound_streak_today(p_user);
  d date;
  pts bigint;
begin
  select * into c from public.hound_streak_config;
  select * into s from public.hound_streaks where user_id = p_user for update;
  if not found or s.settled_through >= today - 1 then return; end if;
  d := s.settled_through + 1;
  -- Away for months: the streak is long gone; settle the last 120 days.
  if today - d > 120 then
    if s.streak > 0 then
      insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, d, 'broke', s.streak);
    end if;
    s.streak := 0;
    s.kept_toward := 0;
    d := today - 120;
  end if;
  while d <= today - 1 loop
    if public.hound_streak_kept(p_user, d) is not null then
      s.streak := s.streak + 1;
      s.best := greatest(s.best, s.streak);
      if c.freeze_days > 0 then
        s.kept_toward := s.kept_toward + 1;
        if s.kept_toward >= c.freeze_days then
          s.kept_toward := 0;
          if s.freezes < c.freeze_max then
            s.freezes := s.freezes + 1;
            insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, d, 'freeze_earned', 0);
          end if;
        end if;
      end if;
    elsif s.streak > 0 and s.freezes > 0 then
      s.freezes := s.freezes - 1;
      s.freeze_note := d;
      insert into public.hound_streak_days (user_id, day, how) values (p_user, d, 'freeze')
        on conflict (user_id, day) do update set how = 'freeze';
      insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, d, 'freeze_used', s.streak);
    else
      if s.streak > 0 then
        insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, d, 'broke', s.streak);
      end if;
      s.streak := 0;
      s.kept_toward := 0;
    end if;
    -- Move points toward a freeze, kept or not.
    if c.freeze_move > 0 then
      select coalesce(t.total, 0) into pts from public.move_board_totals t where t.user_id = p_user and t.day = d;
      s.move_toward := s.move_toward + coalesce(pts, 0);
      while s.move_toward >= c.freeze_move loop
        s.move_toward := s.move_toward - c.freeze_move;
        if s.freezes < c.freeze_max then
          s.freezes := s.freezes + 1;
          insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, d, 'freeze_earned', 1);
        end if;
      end loop;
    end if;
    d := d + 1;
  end loop;
  update public.hound_streaks set streak = s.streak, best = s.best, freezes = s.freezes, kept_toward = s.kept_toward,
    move_toward = s.move_toward, settled_through = today - 1, freeze_note = s.freeze_note, updated_at = now()
    where user_id = p_user;
end;
$$;
revoke execute on function public.hound_streak_settle(uuid) from public, anon, authenticated;

-- Pays the stops reached, once each, and leaves the highest as a moment.
create or replace function public.hound_streak_pay(p_user uuid, p_now int)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  s public.hound_streaks;
  k int;
  amt int;
  total int := 0;
  top int;
begin
  select * into s from public.hound_streaks where user_id = p_user for update;
  if not found or p_now <= s.stop_paid then return; end if;
  for k in s.stop_paid + 1 .. p_now loop
    amt := public.hound_streak_stop_bones(k);
    if amt > 0 or k = public.hound_streak_next_stop(k - 1) then
      top := k;
      total := total + amt;
      insert into public.hound_streak_events (user_id, day, kind, n) values (p_user, public.hound_streak_today(p_user), 'stop', k);
    end if;
  end loop;
  update public.hound_streaks set stop_paid = p_now,
    moment_stop = coalesce(top, moment_stop), moment_bones = case when top is not null then total else moment_bones end
    where user_id = p_user;
  if total > 0 and not public.is_test_account(p_user) then
    update public.profiles set bones_balance = bones_balance + total where id = p_user;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      values (p_user, 'hound_streak_stop', 0, 0, total);
  end if;
end;
$$;
revoke execute on function public.hound_streak_pay(uuid, int) from public, anon, authenticated;

-- A friend's streak as they'd see it now (no settling: what's saved, plus
-- today once kept, or 0 when a day was missed since).
create or replace function public.hound_streak_peek(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case
    when s.settled_through < public.hound_streak_today(p_user) - 1
      and public.hound_streak_kept(p_user, s.settled_through + 1) is null and s.freezes = 0 then 0
    else s.streak + case when public.hound_streak_kept(p_user, public.hound_streak_today(p_user)) is not null then 1 else 0 end
  end
  from public.hound_streaks s where s.user_id = p_user;
$$;
revoke execute on function public.hound_streak_peek(uuid) from public, anon, authenticated;

-- What the app reads: the top bar's number, the sheet, the moments.
create or replace function public.hound_streak_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.hound_streak_config;
  s public.hound_streaks;
  today date;
  how_today text;
  now_n int;
  move_today bigint;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.hound_streak_config;
  if not c.enabled then return jsonb_build_object('enabled', false); end if;
  today := public.hound_streak_today(me);
  if not exists (select 1 from public.hound_streaks where user_id = me) then
    perform public.hound_streak_start(me);
  end if;
  perform public.hound_streak_settle(me);
  how_today := public.hound_streak_kept(me, today);
  select * into s from public.hound_streaks where user_id = me;
  now_n := s.streak + case when how_today is not null then 1 else 0 end;
  perform public.hound_streak_pay(me, now_n);
  select * into s from public.hound_streaks where user_id = me;
  if s.best < now_n then
    update public.hound_streaks set best = now_n where user_id = me;
    s.best := now_n;
  end if;
  select coalesce(t.total, 0) into move_today from public.move_board_totals t where t.user_id = me and t.day = today;
  move_today := coalesce(move_today, 0);
  return jsonb_build_object(
    'enabled', true,
    'streak', now_n,
    'best', s.best,
    'today', today,
    'kept_today', how_today is not null,
    'how_today', how_today,
    'at_risk', how_today is null and s.streak > 0,
    'risk_hour', c.risk_hour,
    'freezes', s.freezes,
    'freeze_max', c.freeze_max,
    'freeze_days', c.freeze_days,
    'freeze_move', c.freeze_move,
    'days_to_freeze', case when c.freeze_days > 0 then c.freeze_days - s.kept_toward - case when how_today is not null then 1 else 0 end end,
    'move_to_freeze', case when c.freeze_move > 0 then greatest(0, c.freeze_move - s.move_toward - move_today) end,
    'move_floor', c.move_floor,
    'move_today', move_today,
    'move_left', greatest(0, c.move_floor - move_today),
    'walk', public.board_walk(greatest(0, c.move_floor - move_today)),
    'week', (select jsonb_agg(jsonb_build_object('day', g.day,
               'state', case when g.day = today then case when how_today is not null then 'kept' else 'today' end
                             when d.how = 'freeze' then 'freeze'
                             when public.hound_streak_kept(me, g.day::date) is not null then 'kept'
                             else 'missed' end) order by g.day)
             from generate_series(today - 6, today, interval '1 day') g(day)
             left join public.hound_streak_days d on d.user_id = me and d.day = g.day::date),
    'next_stop', jsonb_build_object('days', public.hound_streak_next_stop(now_n),
                                    'bones', public.hound_streak_stop_bones(public.hound_streak_next_stop(now_n))),
    'moment', case when s.moment_stop is not null then jsonb_build_object('stop', s.moment_stop, 'bones', coalesce(s.moment_bones, 0)) end,
    'launch', case when s.launch_from is not null and not s.launch_seen
                   then jsonb_build_object('from', s.launch_from, 'since', today - s.launch_from,
                                           'freezes', s.freezes) end,
    'freeze_saved', case when s.freeze_note is not null then s.freeze_note end,
    'push', coalesce((select p.alert_hound_streak_push_enabled from public.profiles p where p.id = me), true),
    'friends', coalesce((
      select jsonb_agg(f order by (f ->> 'streak')::int desc) from (
        select jsonb_build_object('id', o.id,
                 'name', coalesce(nullif(split_part(btrim(pr.name), ' ', 1), ''), pr.username, 'Friend'),
                 'streak', public.hound_streak_peek(o.id)) f
        from (select case when fr.requester_id = me then fr.recipient_id else fr.requester_id end id
              from public.friendships fr where fr.status = 'accepted' and (fr.requester_id = me or fr.recipient_id = me)) o
        join public.profiles pr on pr.id = o.id
        join public.hound_streaks hs on hs.user_id = o.id
        where not public.is_test_account(o.id)
        order by hs.streak desc limit 8) x
      where (f ->> 'streak')::int > 0), '[]'::jsonb));
end;
$$;
revoke execute on function public.hound_streak_state() from public, anon;
grant execute on function public.hound_streak_state() to authenticated;

-- The app's notes: a moment seen, the sheet or the freeze card opened.
create or replace function public.note_hound_streak(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then return; end if;
  if p_what not in ('sheet', 'freeze_info', 'moment', 'launch', 'freeze_saved', 'share', 'action', 'needs', 'push_on', 'push_off') then
    raise exception 'Unknown streak note.';
  end if;
  if p_what = 'moment' then
    update public.hound_streaks set moment_stop = null, moment_bones = null where user_id = me;
  elsif p_what = 'launch' then
    update public.hound_streaks set launch_seen = true where user_id = me;
  elsif p_what = 'freeze_saved' then
    update public.hound_streaks set freeze_note = null where user_id = me;
  elsif p_what in ('push_on', 'push_off') then
    update public.profiles set alert_hound_streak_push_enabled = (p_what = 'push_on') where id = me;
  end if;
  insert into public.hound_streak_events (user_id, day, kind) values (me, public.hound_streak_today(me), 'tap_' || p_what);
end;
$$;
revoke execute on function public.note_hound_streak(text) from public, anon;
grant execute on function public.note_hound_streak(text) to authenticated;

-- ── The one push ──
-- Every 30 minutes: from push_hour to 9 PM their time, a streak of 3+ not kept
-- today gets "your streak ends at midnight", once a day. Not when a pair
-- streak's "ends tonight" already went today (one push, not two).
create or replace function public.hound_streak_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.hound_streak_config;
  r record;
  n int := 0;
  hr int;
  today date;
  left_pts bigint;
  title text;
  v_streak int;
  v_freezes int;
begin
  select * into c from public.hound_streak_config;
  if not c.enabled or not c.push_enabled then return 0; end if;
  for r in
    select s.user_id from public.hound_streaks s
    join public.profiles p on p.id = s.user_id
    where s.streak >= 2 and p.alert_hound_streak_push_enabled and not coalesce(p.is_test, false)
  loop
    hr := extract(hour from public.board_local_now(r.user_id));
    if hr < c.push_hour or hr >= 21 then continue; end if;
    today := public.hound_streak_today(r.user_id);
    perform public.hound_streak_settle(r.user_id);
    if public.hound_streak_kept(r.user_id, today) is not null then continue; end if;
    if exists (select 1 from public.daily_push_log l where l.user_id = r.user_id and l.day = today and l.kind in ('hound_streak', 'pair_risk')) then
      continue;
    end if;
    select s.streak, s.freezes into v_streak, v_freezes from public.hound_streaks s where s.user_id = r.user_id;
    if v_streak < 3 then continue; end if;
    select greatest(0, c.move_floor - coalesce((select t.total from public.move_board_totals t where t.user_id = r.user_id and t.day = today), 0)) into left_pts;
    title := 'Your ' || v_streak || '-day streak ends at midnight';
    insert into public.daily_push_log (user_id, day, kind, title) values (r.user_id, today, 'hound_streak', title)
      on conflict (user_id, day, kind) do nothing;
    if not found then continue; end if;
    begin
      perform net.http_post(
        url := public.edge_function_url('send-board-push'),
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'),
        body := jsonb_build_object('recipient_id', r.user_id,
          'title', case when v_freezes > 0 then 'Keep your ' || v_streak || '-day streak going' else title end,
          'body', case when v_freezes > 0 then 'A freeze will cover today if you miss it, but ' || lower(left(public.board_walk(left_pts), 1)) || substr(public.board_walk(left_pts), 2) || ' keeps it growing 🐾'
                       else public.board_walk(left_pts) || ' Or play a turn. Either keeps it 🐾' end,
          'data', jsonb_build_object('type', 'hound_streak', 'kind', 'hound_streak', 'day', today)));
    exception when others then
      null;
    end;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.hound_streak_tick() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('hound-streak');
exception when others then null;
end $$;
select cron.schedule('hound-streak', '22,52 * * * *', $$ select public.hound_streak_tick(); $$);

-- ── Admin ──

create or replace function public.admin_hound_streak_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.hound_streak_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.hound_streak_config;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'people', (select count(*) from public.hound_streaks s where not public.is_test_account(s.user_id)),
    'streaks', (select jsonb_build_object(
        'on', count(*) filter (where streak >= 1),
        'd3', count(*) filter (where streak >= 3),
        'd7', count(*) filter (where streak >= 7),
        'd30', count(*) filter (where streak >= 30),
        'd100', count(*) filter (where streak >= 100),
        'longest', coalesce(max(streak), 0),
        'best_ever', coalesce(max(best), 0))
      from public.hound_streaks s where not public.is_test_account(s.user_id)),
    'kept_today', (select count(*) from public.hound_streaks s
                   where not public.is_test_account(s.user_id)
                     and exists (select 1 from public.hound_streak_days d where d.user_id = s.user_id
                                 and d.day = public.hound_streak_today(s.user_id) and d.how <> 'freeze')),
    'how_7', (select coalesce(jsonb_object_agg(how, n), '{}'::jsonb) from
              (select how, count(*) n from public.hound_streak_days d
               where d.day > current_date - 7 and not public.is_test_account(d.user_id) group by how) h),
    'events_7', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from
                 (select kind, count(*) n from public.hound_streak_events e
                  where e.at > now() - interval '7 days' and not public.is_test_account(e.user_id) group by kind) k),
    'broke_no_freeze_7', (select count(*) from public.hound_streak_events e where e.kind = 'broke' and e.at > now() - interval '7 days'),
    'freezes_held', (select coalesce(sum(freezes), 0) from public.hound_streaks),
    'launch', (select jsonb_build_object('started', count(*) filter (where launch_from > 0),
                                         'average', coalesce(round(avg(launch_from) filter (where launch_from > 0), 1), 0),
                                         'seen', count(*) filter (where launch_seen))
               from public.hound_streaks),
    'pushes_7', (select jsonb_build_object('sent', count(*), 'opened', count(opened_at),
                   'kept', count(*) filter (where exists (select 1 from public.hound_streak_days d
                                                          where d.user_id = l.user_id and d.day = l.day and d.how <> 'freeze')))
                 from public.daily_push_log l where l.kind = 'hound_streak' and l.day > current_date - 7),
    'push_off', (select count(*) from public.profiles where not alert_hound_streak_push_enabled),
    'bones_7', (select coalesce(sum(bones_points), 0) from public.activity_events where kind = 'hound_streak_stop' and created_at > now() - interval '7 days'),
    'bones_all', (select coalesce(sum(bones_points), 0) from public.activity_events where kind = 'hound_streak_stop'));
end;
$$;
revoke execute on function public.admin_hound_streak_overview() from public, anon;
grant execute on function public.admin_hound_streak_overview() to authenticated;

create or replace function public.admin_set_hound_streak_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.hound_streak_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    move_floor = coalesce((p ->> 'move_floor')::int, move_floor),
    freeze_days = coalesce((p ->> 'freeze_days')::int, freeze_days),
    freeze_move = coalesce((p ->> 'freeze_move')::int, freeze_move),
    freeze_max = coalesce((p ->> 'freeze_max')::int, freeze_max),
    stops = coalesce(p -> 'stops', stops),
    stop_every = coalesce((p ->> 'stop_every')::int, stop_every),
    stop_every_bones = coalesce((p ->> 'stop_every_bones')::int, stop_every_bones),
    risk_hour = coalesce((p ->> 'risk_hour')::int, risk_hour),
    push_enabled = coalesce((p ->> 'push_enabled')::boolean, push_enabled),
    push_hour = coalesce((p ->> 'push_hour')::int, push_hour),
    updated_at = now()
  where id;
  return public.admin_hound_streak_overview();
end;
$$;
revoke execute on function public.admin_set_hound_streak_config(jsonb) from public, anon;
grant execute on function public.admin_set_hound_streak_config(jsonb) to authenticated;

-- An older app can still offer a Streak Shield; with the Hound streak on it
-- would buy nothing, so it's refused.
create or replace function public.buy_streak_shield()
returns table (shields integer, bones_balance integer)
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  price integer;
  balance integer;
  held integer;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  -- Retired with the goal streak (0457): the Hound streak earns its freezes.
  if coalesce((select c.enabled from public.hound_streak_config c where c.id), false) then
    raise exception 'Streak Shields are retired: your Hound streak earns freezes on its own. Update Hound to see it.';
  end if;
  select coalesce((select c.shield_bones from public.goal_reward_config c where c.id), 50) into price;

  insert into public.goal_streaks (user_id) values (caller) on conflict (user_id) do nothing;
  select g.shields into held from public.goal_streaks g where g.user_id = caller for update;
  if held >= 2 then
    raise exception 'You already have 2 shields, the most you can hold.';
  end if;

  select p.bones_balance into balance from public.profiles p where p.id = caller for update;
  if coalesce(balance, 0) < price then
    raise exception 'Not enough Bones: a shield costs %.', price;
  end if;

  update public.profiles p set bones_balance = p.bones_balance - price where p.id = caller;
  update public.goal_streaks g set shields = g.shields + 1, updated_at = now() where g.user_id = caller;
  insert into public.streak_shield_purchases (user_id, bones) values (caller, price);

  return query select held + 1, balance - price;
end;
$$;

revoke execute on function public.buy_streak_shield() from public, anon;
grant execute on function public.buy_streak_shield() to authenticated;
