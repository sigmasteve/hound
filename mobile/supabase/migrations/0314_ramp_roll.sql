-- Hound: Ramp Roll, a Global Hound Challenge on an arcade lane (0312 adds
-- the kind, 'ramproll'). Steve, Dec 2026: "Build ramp roll with the
-- recommendation". Mock-up: claude.ai/artifact/9bFaqE6QDJKftRY3WNshcq.
--
-- Everyone in one game for 3 to 30 days, built like Kennel Lanes (0313):
-- publish_global_challenge takes 'ramproll', ramp_setup_global (admins)
-- sets the prizes, ramp_board reads the leaderboard (top 25, friends, your
-- club), and pay_global_places pays it at the end.
--
--   the day     your own local day (soccer_today). A game is 9 balls; the
--               day's best game counts, and the week adds the days.
--   Move points Every new game runs on Move points (CLAUDE.md): setup sets
--               the challenge to count them (game_steps: the phone's steps
--               plus every activity's Move points). One game is free each
--               day, and every 1,500 points opens another, up to 3.
--   perks       1,500 cardio Move points today: one hot ball a game (its
--               points count twice). 1,500 strength Move points: one big
--               ball a game (less wobble, and the rings and pockets
--               catch it more easily). You pick the ball you use them on.
--   a ball      ramp_roll(angle, speed, perk, mode): the angle (-100..100,
--               0 straight up) and the speed (0-100), from a flick (its
--               direction and how fast) or from the meters. The server
--               decides where it lands, with a little wobble per ball from
--               hashtext of the challenge, you, the day, the game and the
--               ball, so a retry can't re-roll.
--     landing   on the target, u across (-1..1) and v up it (0..1):
--               u = 1.05 angle/100, v = 0.08 + 0.95 speed/100, plus the
--               wobble. Under speed 22 it doesn't clear the hop (0). Past
--               the top (v > 1) it bounces down into the 10. The rings,
--               innermost first, are ellipses stacked up the target:
--               50 at v 0.60, 40, 30, 20, the big 10 at v 0.33; a 100
--               pocket in each top corner (u +-0.81, v 0.87). Anything else
--               rolls off the rings: 0.
--   Paw Coins   every ball pays its points / 10 in Paw Coins, straight into
--               the Prize Counter's wallet (0243: the same wallet Paw Slots
--               pays into), so the "tickets" buy the counter's Kennel items.
--               Nothing takes Bones or money in.
--   board       the total, then the best game, then whoever got there
--               first.
--   prizes      (ramp_setup_global; defaults) 1st 500, 2nd 300, 3rd 200,
--               4th-10th 100 (a tie shares the places it covers, split
--               evenly), the high game of the week 150 (ties split). Paid by
--               pay_global_places after settlement, with a push
--               (send-golf-notification's new 'ramproll' kind).
--
-- Run this once, after 0313, in the SQL Editor. Then redeploy
-- send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.ramp_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"high_game":150}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ramp_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  balls integer not null default 0,
  hundreds integer not null default 0,
  coins integer not null default 0,
  best_game integer not null default 0,
  best_game_at timestamptz,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  high_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists ramp_players_rank on public.ramp_players (challenge_id, total desc);

create table if not exists public.ramp_balls (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  game_no integer not null check (game_no between 1 and 3),
  ball_no integer not null check (ball_no between 1 and 9),
  angle integer not null check (angle between -100 and 100),
  speed integer not null check (speed between 0 and 100),
  mode text not null default 'flick' check (mode in ('flick', 'meters')),
  perk text check (perk in ('hot', 'big')),
  noise1 numeric not null,
  noise2 numeric not null,
  ring integer not null check (ring in (0, 10, 20, 30, 40, 50, 100)),
  points integer not null,
  coins integer not null default 0,
  result jsonb not null,
  rolled_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, game_no, ball_no)
);
create index if not exists ramp_balls_at on public.ramp_balls (rolled_at desc);

alter table public.ramp_games enable row level security;
alter table public.ramp_players enable row level security;
alter table public.ramp_balls enable row level security;
revoke all on public.ramp_games, public.ramp_players, public.ramp_balls from anon;
revoke insert, update, delete on public.ramp_games, public.ramp_players, public.ramp_balls from authenticated;
drop policy if exists "Players see their own ramp" on public.ramp_players;
create policy "Players see their own ramp" on public.ramp_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own ramp balls" on public.ramp_balls;
create policy "Players see their own ramp balls" on public.ramp_balls for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their ramp game's settings" on public.ramp_games;
create policy "Players see their ramp game's settings" on public.ramp_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = ramp_games.challenge_id and cp.user_id = auth.uid()));


-- ── Move points: Ramp Roll counts them ──

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;


-- ── The numbers ──

create or replace function public.ramp_noise(p_challenge uuid, p_user uuid, p_day date, p_game int, p_ball int, p_which int)
returns numeric
language sql
immutable
as $$
  select round(hashtext(p_challenge::text || ':' || p_user::text || ':' || p_day::text || ':' || p_game::text || ':' || p_ball::text
                        || ':ramp' || p_which::text)::numeric / 2147483648, 6);
$$;
revoke execute on function public.ramp_noise(uuid, uuid, date, int, int, int) from public, anon, authenticated;

-- Where a ball lands: {u, v, ring, outcome: short | pocket | ring | bounce
-- | over | miss}. A ball that hits the board above the rings drops down it
-- (a quarter of the way) into whatever ring it falls in, like the real
-- thing; one past the top comes down the same way.
create or replace function public.ramp_land(p_angle int, p_speed int, p_n1 float8, p_n2 float8, p_big boolean)
returns jsonb
language plpgsql
immutable
as $$
declare
  w float8 := case when p_big then 0.75 else 1 end;
  f float8 := case when p_big then 1.1 else 1 end;
  fp float8 := case when p_big then 1.2 else 1 end;
  u float8 := p_angle / 100.0 * 1.05 + p_n1 * 0.12 * w;
  v float8 := 0.08 + p_speed / 100.0 * 0.95 + p_n2 * 0.08 * w;
  rings int[] := array[50, 40, 30, 20, 10];
  cv float8[] := array[0.600, 0.541, 0.471, 0.400, 0.329];
  ru float8[] := array[0.165, 0.320, 0.485, 0.660, 0.854];
  rv float8[] := array[0.059, 0.100, 0.159, 0.212, 0.282];
  i int;
  pass int;
  v_outcome text;
  v_ring int := 0;
begin
  if p_speed < 22 then
    return jsonb_build_object('u', round(u::numeric, 3), 'v', 0, 'ring', 0, 'outcome', 'short');
  end if;
  if v > 1.0 then
    v_outcome := 'over';
    v := 0.75;
  end if;
  if v_outcome is null and (((u - 0.806) / (0.107 * fp)) ^ 2 + ((v - 0.871) / (0.065 * fp)) ^ 2 <= 1
                         or ((u + 0.806) / (0.107 * fp)) ^ 2 + ((v - 0.871) / (0.065 * fp)) ^ 2 <= 1) then
    return jsonb_build_object('u', round(u::numeric, 3), 'v', round(v::numeric, 3), 'ring', 100, 'outcome', 'pocket');
  end if;
  for pass in 1 .. 3 loop
    for i in 1 .. 5 loop
      if (u / (ru[i] * f)) ^ 2 + ((v - cv[i]) / (rv[i] * f)) ^ 2 <= 1 then
        v_ring := rings[i];
        exit;
      end if;
    end loop;
    exit when v_ring > 0 or abs(u) > 1 or v < 0.5;
    -- Off the board above the rings: it drops down.
    v := v - 0.25;
    v_outcome := coalesce(v_outcome, 'bounce');
  end loop;
  return jsonb_build_object('u', round(u::numeric, 3), 'v', round(v::numeric, 3), 'ring', v_ring,
    'outcome', case when v_ring = 0 then 'miss' else coalesce(v_outcome, 'ring') end);
end;
$$;
revoke execute on function public.ramp_land(int, int, float8, float8, boolean) from public, anon, authenticated;


-- ── A person's day ──

create or replace function public.ramp_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, games_open int, next_game_at int, strength_pts int, cardio_pts int, hot boolean, big boolean)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  points := public.game_steps(p_challenge, p_user, p_day);
  games_open := least(3, 1 + points / 1500);
  next_game_at := case when games_open < 3 then games_open * 1500 end;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  hot := cardio_pts >= 1500;
  big := strength_pts >= 1500;
  return next;
end;
$$;
revoke execute on function public.ramp_allow(uuid, uuid, date) from public, anon, authenticated;

-- The next ball of a person's day.
create or replace function public.ramp_next(p_challenge uuid, p_user uuid, p_day date)
returns table (game_no int, ball_no int, done boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  l public.ramp_balls%rowtype;
begin
  select * into l from public.ramp_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day order by b.game_no desc, b.ball_no desc limit 1;
  done := false;
  if l.id is null then
    game_no := 1; ball_no := 1;
  elsif l.ball_no < 9 then
    game_no := l.game_no; ball_no := l.ball_no + 1;
  elsif l.game_no < 3 then
    game_no := l.game_no + 1; ball_no := 1;
  else
    done := true;
  end if;
  return next;
end;
$$;
revoke execute on function public.ramp_next(uuid, uuid, date) from public, anon, authenticated;

-- A day's best game.
create or replace function public.ramp_day_score(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(max(s), 0)::int from (
    select sum(b.points) as s from public.ramp_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day group by b.game_no) z;
$$;
revoke execute on function public.ramp_day_score(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.ramp_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(public.ramp_day_score(p_challenge, p_user, d.day)), 0)::int
  from (select distinct b.day from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = p_user) d;
$$;
revoke execute on function public.ramp_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.ramp_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
  v_best int;
begin
  select p.total into old_total from public.ramp_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.ramp_total(p_challenge, p_user);
  select coalesce(max(s), 0) into v_best from (
    select sum(b.points) as s from public.ramp_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user group by b.day, b.game_no) z;
  update public.ramp_players p set
      total = new_total,
      balls = (select count(*) from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      hundreds = (select count(*) from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = p_user and b.ring = 100),
      coins = (select coalesce(sum(b.coins), 0) from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      best_game_at = case when v_best > p.best_game then now() else p.best_game_at end,
      best_game = v_best,
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.ramp_refresh(uuid, uuid) from public, anon, authenticated;

create or replace function public.ramp_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, best_game integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.best_game
  from (
    select p.user_id,
      (rank() over (order by p.total desc, p.best_game desc))::int as pos,
      (row_number() over (order by p.total desc, p.best_game desc, p.last_score_at asc nulls last, p.user_id))::int as idx,
      p.total, p.best_game
    from public.ramp_players p
    where p.challenge_id = p_challenge and p.balls > 0
  ) z;
$$;
revoke execute on function public.ramp_positions(uuid) from public, anon, authenticated;

create or replace function public.ramp_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.ramp_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Ramp Roll to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Ramp Roll hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Ramp Roll is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.ramp_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.ramp_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('ramproll', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.ramp_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing, an admin sets the prizes:
-- {"places":[1st,2nd,3rd],"top10":n,"high_game":n}. It also sets the game
-- to count Move points (every new game does).
create or replace function public.ramp_setup_global(p_challenge uuid, p_prizes jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100,"high_game":150}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Ramp Roll.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'ramproll' or not c.is_global then
    raise exception 'That isn''t a Ramp Roll game.';
  end if;
  if exists (select 1 from public.ramp_games g where g.challenge_id = p_challenge) then
    raise exception 'This Ramp Roll is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x
    union all select pz -> 'top10' union all select pz -> 'high_game' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.ramp_games (challenge_id, prizes) values (p_challenge, pz);
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.ramp_setup_global(uuid, jsonb) from public, anon;
grant execute on function public.ramp_setup_global(uuid, jsonb) to authenticated;

create or replace function public.ramp_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'ramproll')
     and not exists (select 1 from public.ramp_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Ramp Roll isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.ramp_before_join() from public, anon, authenticated;

drop trigger if exists ramp_before_join on public.challenge_participants;
create trigger ramp_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.ramp_before_join();

create or replace function public.ramp_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'ramproll' then
    insert into public.ramp_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.ramp_after_join() from public, anon, authenticated;

drop trigger if exists ramp_after_join on public.challenge_participants;
create trigger ramp_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.ramp_after_join();


-- ── The state of play for the caller ──

create or replace function public.ramp_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.ramp_games%rowtype;
  p public.ramp_players%rowtype;
  a record;
  nx record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  v_rank int;
  used jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'ramproll' then
    raise exception 'That isn''t a Ramp Roll game.';
  end if;
  select * into g from public.ramp_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Ramp Roll isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.ramp_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.ramp_allow(p_challenge, me, today);
  select * into nx from public.ramp_next(p_challenge, me, today);
  select x.pos into v_rank from public.ramp_positions(p_challenge) x where x.user_id = me;
  -- Perks already used in the game being played.
  select jsonb_build_object(
      'hot', exists (select 1 from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today
                     and b.game_no = nx.game_no and b.perk = 'hot'),
      'big', exists (select 1 from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today
                     and b.game_no = nx.game_no and b.perk = 'big'))
    into used;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'games_open', a.games_open,
    'next_game_at', a.next_game_at,
    'perks', jsonb_build_object(
      'hot', a.hot and not nx.done and not (used ->> 'hot')::boolean,
      'big', a.big and not nx.done and not (used ->> 'big')::boolean,
      'hot_earned', a.hot, 'big_earned', a.big,
      'cardio_pts', a.cardio_pts, 'strength_pts', a.strength_pts, 'need', 1500),
    'next', jsonb_build_object('game', nx.game_no, 'ball', nx.ball_no, 'done', nx.done),
    'games', (select coalesce(jsonb_agg(jsonb_build_object('game', z.game_no, 'score', z.score, 'balls', z.balls) order by z.game_no), '[]'::jsonb)
              from (select b.game_no, sum(b.points)::int as score,
                           jsonb_agg(jsonb_build_object('ball', b.ball_no, 'ring', b.ring, 'points', b.points, 'perk', b.perk) order by b.ball_no) as balls
                    from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today
                    group by b.game_no) z),
    'today_score', public.ramp_day_score(p_challenge, me, today),
    'coins_today', (select coalesce(sum(b.coins), 0) from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'wallet', coalesce((select w.balance from public.paw_wallets w where w.user_id = me), 0),
    'total', coalesce(p.total, 0),
    'best_game', coalesce(p.best_game, 0),
    'hundreds', coalesce(p.hundreds, 0),
    'rank', v_rank,
    'players', (select count(*) from public.ramp_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'reason', public.ramp_reason(p_challenge, me));
end;
$$;
revoke execute on function public.ramp_state(uuid, int) from public, anon;
grant execute on function public.ramp_state(uuid, int) to authenticated;


-- ── A ball ──

create or replace function public.ramp_roll(p_challenge uuid, p_angle int, p_speed int, p_perk text default null, p_mode text default 'flick')
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.ramp_games%rowtype;
  a record;
  nx record;
  today date;
  v_reason text;
  v_angle int := greatest(-100, least(100, coalesce(p_angle, 0)));
  v_speed int := greatest(0, least(100, coalesce(p_speed, 50)));
  v_mode text := case when p_mode = 'meters' then 'meters' else 'flick' end;
  v_word text;
  n1 numeric;
  n2 numeric;
  r jsonb;
  v_ring int;
  v_points int;
  v_coins int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.ramp_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'ramproll' or g.challenge_id is null then
    raise exception 'That isn''t a Ramp Roll game.';
  end if;
  if p_perk is not null and p_perk not in ('hot', 'big') then
    raise exception 'A ball is the hot ball, the big ball or an ordinary one.';
  end if;

  perform 1 from public.ramp_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.ramp_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into nx from public.ramp_next(p_challenge, me, today);
  if nx.done then
    raise exception 'That''s all three games today. Back tomorrow.';
  end if;
  select * into a from public.ramp_allow(p_challenge, me, today);
  if nx.game_no > a.games_open then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'Game % opens at %.', nx.game_no, to_char((nx.game_no - 1) * 1500, 'FM999,999') || v_word;
  end if;
  if p_perk = 'hot' and not a.hot then
    raise exception 'The hot ball comes with 1,500 cardio Move points today.';
  end if;
  if p_perk = 'big' and not a.big then
    raise exception 'The big ball comes with 1,500 strength Move points today.';
  end if;
  if p_perk is not null and exists (select 1 from public.ramp_balls b where b.challenge_id = p_challenge and b.user_id = me
                                    and b.day = today and b.game_no = nx.game_no and b.perk = p_perk) then
    raise exception 'You''ve used the % ball this game.', p_perk;
  end if;

  n1 := public.ramp_noise(p_challenge, me, today, nx.game_no, nx.ball_no, 1);
  n2 := public.ramp_noise(p_challenge, me, today, nx.game_no, nx.ball_no, 2);
  r := public.ramp_land(v_angle, v_speed, n1, n2, p_perk = 'big');
  v_ring := (r ->> 'ring')::int;
  v_points := v_ring * case when p_perk = 'hot' then 2 else 1 end;
  v_coins := v_points / 10;

  insert into public.ramp_balls (challenge_id, user_id, day, game_no, ball_no, angle, speed, mode, perk, noise1, noise2, ring, points, coins, result)
    values (p_challenge, me, today, nx.game_no, nx.ball_no, v_angle, v_speed, v_mode, p_perk, n1, n2, v_ring, v_points, v_coins, r);
  -- The tickets: Paw Coins, into the Prize Counter's wallet (0243), one
  -- running credit a challenge.
  if v_coins > 0 then
    insert into public.paw_wallet_log (user_id, challenge_id, amount) values (me, p_challenge, v_coins)
      on conflict (user_id, challenge_id) where challenge_id is not null
      do update set amount = public.paw_wallet_log.amount + excluded.amount, created_at = now();
    insert into public.paw_wallets (user_id, balance, earned) values (me, v_coins, v_coins)
      on conflict (user_id) do update set balance = public.paw_wallets.balance + excluded.balance,
                                          earned = public.paw_wallets.earned + excluded.earned, updated_at = now();
  end if;
  perform public.ramp_refresh(p_challenge, me);

  return jsonb_build_object('game', nx.game_no, 'ball', nx.ball_no, 'ring', v_ring, 'points', v_points, 'coins', v_coins,
    'perk', p_perk, 'result', r, 'state', public.ramp_state(p_challenge, null));
end;
$$;
revoke execute on function public.ramp_roll(uuid, int, int, text, text) from public, anon;
grant execute on function public.ramp_roll(uuid, int, int, text, text) to authenticated;


-- ── The leaderboard ──

create or replace function public.ramp_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.ramp_games%rowtype;
  me_row public.ramp_players%rowtype;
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
  v_high jsonb;
  v_podium jsonb;
  v_high_won jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.ramp_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'ramproll' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.ramp_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.ramp_positions(p_challenge);

  select * into me_row from public.ramp_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.ramp_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'today', public.ramp_day_score(p_challenge, caller, today),
      'best_game', me_row.best_game, 'hundreds', me_row.hundreds, 'balls', me_row.balls);
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.ramp_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.ramp_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.ramp_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.best_game, p.hundreds, p.balls, o.pos, o.idx, o.tied
    from public.ramp_players p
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
      'total', b.total, 'today', public.ramp_day_score(p_challenge, b.user_id, public.soccer_today(b.user_id)),
      'best_game', b.best_game, 'hundreds', b.hundreds, 'balls', b.balls,
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.ramp_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  select jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id), 'score', p.best_game) into v_high
  from public.ramp_players p
  where p.challenge_id = p_challenge and p.best_game > 0
  order by p.best_game desc, p.best_game_at limit 1;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'best_game', x.best_game,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.ramp_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.ramp_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3 and x.total > 0;
    select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id),
        'score', p.best_game, 'bones', p.high_bones) order by p.best_game_at), '[]'::jsonb)
      into v_high_won
    from public.ramp_players p
    where p.challenge_id = p_challenge and p.best_game > 0
      and p.best_game = (select max(q.best_game) from public.ramp_players q where q.challenge_id = p_challenge);
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'high_bones', me_row.high_bones,
        'total', me_row.place_bones + me_row.high_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'high_game', v_high,
    'hundreds_total', (select coalesce(sum(p.hundreds), 0) from public.ramp_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'high_game_winner', v_high_won, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.ramp_board(uuid, text) from public, anon;
grant execute on function public.ramp_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.ramp_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.ramp_games%rowtype;
  v_best int;
  v_best_n int;
  r record;
  v_total int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.ramp_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.ramp_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.ramp_positions(p_challenge) x where x.total > 0
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.ramp_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  select max(p.best_game) into v_best from public.ramp_players p where p.challenge_id = p_challenge;
  if coalesce(v_best, 0) > 0 then
    select count(*) into v_best_n from public.ramp_players p where p.challenge_id = p_challenge and p.best_game = v_best;
    update public.ramp_players p set high_bones = coalesce((g.prizes ->> 'high_game')::int, 0) / v_best_n
      where p.challenge_id = p_challenge and p.best_game = v_best;
  end if;

  for r in
    select p.* from public.ramp_players p where p.challenge_id = p_challenge and p.balls > 0
  loop
    v_total := r.place_bones + r.high_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.ramp_notify(p_challenge, r.user_id, c.name,
      'Ramp Roll is over: ' || case when r.place is null then 'you scored ' || r.total else '#' || r.place || ' with ' || r.total end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.ramp_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Ramp Roll ──

create or replace function public.admin_ramp_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_high record;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select sum(b.points)::int as score, public.golf_name(b.user_id) as name into v_high
    from public.ramp_balls b where b.rolled_at > now() - interval '7 days'
    group by b.challenge_id, b.user_id, b.day, b.game_no
    order by sum(b.points) desc limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.ramp_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.ramp_games),
    'players', (select count(*) from public.ramp_players),
    'played_ever', (select count(*) from public.ramp_players p where p.balls > 0),
    'players_7d', (select count(distinct b.user_id) from public.ramp_balls b where b.rolled_at > now() - interval '7 days'),
    'balls_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days'),
    'full_games_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days' and b.ball_no = 9),
    'rings_7d', (select jsonb_build_object(
        '0', count(*) filter (where b.ring = 0), '10', count(*) filter (where b.ring = 10), '20', count(*) filter (where b.ring = 20),
        '30', count(*) filter (where b.ring = 30), '40', count(*) filter (where b.ring = 40), '50', count(*) filter (where b.ring = 50),
        '100', count(*) filter (where b.ring = 100))
      from public.ramp_balls b where b.rolled_at > now() - interval '7 days'),
    'flicks_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days' and b.mode = 'flick'),
    'meters_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days' and b.mode = 'meters'),
    'hot_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days' and b.perk = 'hot'),
    'big_7d', (select count(*) from public.ramp_balls b where b.rolled_at > now() - interval '7 days' and b.perk = 'big'),
    'coins_7d', (select coalesce(sum(b.coins), 0) from public.ramp_balls b where b.rolled_at > now() - interval '7 days'),
    'avg_game_7d', (select round(avg(s), 1) from (
        select sum(b.points) as s from public.ramp_balls b where b.rolled_at > now() - interval '7 days'
        group by b.challenge_id, b.user_id, b.day, b.game_no having count(*) = 9) z),
    'high_game_7d', v_high.score,
    'high_game_7d_name', v_high.name,
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.high_bones), 0) from public.ramp_players p));
end;
$$;
revoke execute on function public.admin_ramp_overview() from public, anon;
grant execute on function public.admin_ramp_overview() to authenticated;


-- ── The shared definitions again, now with Ramp Roll ──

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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes or Ramp Roll.';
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
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days');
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
