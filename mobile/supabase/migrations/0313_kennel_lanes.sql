-- Hound: Kennel Lanes, a Global Hound Challenge of bowling (0312 adds the
-- kind, 'bowling'). Steve, Dec 2026: "Build Kennel Lanes with the
-- recommendations. Make the week score every day or give option for best
-- x out of 7." Mock-up: claude.ai/artifact/KdfLgnk6bWy1kgGo7Ru5nY.
--
-- Everyone in one game for 3 to 30 days, built like Punt, Pass & Kick
-- (0298): publish_global_challenge takes 'bowling', lanes_setup_global
-- (admins) sets the prizes and how the week is scored, lanes_board reads
-- the leaderboard (top 25, friends, your club), and pay_global_places pays
-- it at the end.
--
--   the day     your own local day (soccer_today). A game a day: 10 frames,
--               scored like real bowling (strikes and spares carry the
--               next balls; the 10th frame gets its bonus balls).
--   Move points Every new game runs on Move points (CLAUDE.md): setup sets
--               the challenge to count them, so the day's points are
--               game_steps: the phone's steps plus every activity's Move
--               points. 3 frames are open from the start and every 1,000
--               points opens another (all 10 at 7,000).
--   perks       1,500 strength Move points today: the heavy ball (more pin
--               carry, less deflection). 1,500 cardio Move points (every
--               other activity): a steady hand (half the wobble).
--   a ball      lanes_roll(board, aim, speed, hook, mode): where you stand
--               (board 5-35, 20 is the middle), the line (-100..100), the
--               speed (0-100, 12 to 22 mph) and the hook (-100..100). The
--               phone gets them from a swipe (its direction, how fast, how
--               it curves) or from the meters; the server decides. A little
--               wobble per ball comes from hashtext of the challenge, you,
--               the day and the ball, so a retry can't re-roll.
--     the lane  72 ft (720 in) to the head pin, lane x in inches (+ is
--               right). The ball skids straight from the board you stand
--               on, then past the breakpoint (half way, later when it's
--               faster) hooks: x(y) = x0 + s y - h k (y - yb)^2 / 2. Past
--               19.5 in either way it's in the gutter.
--     the pins  a small physics run of the pin deck (lanes_deck): the ball
--               and the pins as discs, the ball 14 lb (the heavy ball 16),
--               the pins 3.4 lb; every hit along the line of centers, pins
--               knock pins, bounce off the side walls, slide to a stop. The
--               pocket (1-3, about 3 in right of the head pin, coming in at
--               an angle) carries best; straight on the nose leaves splits.
--   the week    each day's game, added up; or, if the admin picks a number
--               (best_days), only that many best days count.
--   board       the total, then the best game, then whoever got there
--               first. The frames board over the lanes shows whoever's
--               leading and their game today (lanes_state's leader).
--   sponsor     a Global's sponsor (Admin, 0203) is on the sign over the
--               pins, painted on the lane and on the frames board.
--   prizes      (lanes_setup_global; defaults) 1st 500, 2nd 300, 3rd 200,
--               4th-10th 100 (a tie shares the places it covers, split
--               evenly), the high game of the week 150 (ties split). Paid by
--               pay_global_places after settlement, with a push
--               (send-golf-notification's new 'bowling' kind).
--
-- Run this once, after 0312 (committed on its own), in the SQL Editor.
-- Then redeploy send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.lanes_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"high_game":150}'::jsonb,
  -- Null: every day counts. Otherwise only this many best days.
  best_days integer check (best_days between 1 and 30),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.lanes_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  balls integer not null default 0,
  strikes integer not null default 0,
  spares integer not null default 0,
  best_game integer not null default 0,
  best_game_at timestamptz,
  last_score_at timestamptz,
  -- What the end paid, for the results screen.
  place integer,
  place_bones integer not null default 0,
  high_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists lanes_players_rank on public.lanes_players (challenge_id, total desc);

create table if not exists public.lanes_balls (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  n integer not null check (n between 1 and 21),
  frame integer not null check (frame between 1 and 10),
  ball integer not null check (ball between 1 and 3),
  board integer not null check (board between 5 and 35),
  aim integer not null check (aim between -100 and 100),
  speed integer not null check (speed between 0 and 100),
  hook integer not null check (hook between -100 and 100),
  mode text not null default 'swipe' check (mode in ('swipe', 'meters')),
  noise1 numeric not null,
  noise2 numeric not null,
  heavy boolean not null default false,
  steady boolean not null default false,
  -- Pins as bits: pin 1 is 1, pin 10 is 512; 1023 is a full rack.
  standing integer not null check (standing between 1 and 1023),
  knocked integer not null check (knocked between 0 and 1023),
  count integer not null check (count between 0 and 10),
  result jsonb not null,
  rolled_at timestamptz not null default now(),
  unique (challenge_id, user_id, day, n)
);
create index if not exists lanes_balls_at on public.lanes_balls (rolled_at desc);

alter table public.lanes_games enable row level security;
alter table public.lanes_players enable row level security;
alter table public.lanes_balls enable row level security;
revoke all on public.lanes_games, public.lanes_players, public.lanes_balls from anon;
revoke insert, update, delete on public.lanes_games, public.lanes_players, public.lanes_balls from authenticated;
drop policy if exists "Players see their own lanes" on public.lanes_players;
create policy "Players see their own lanes" on public.lanes_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own balls" on public.lanes_balls;
create policy "Players see their own balls" on public.lanes_balls for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their lanes game's settings" on public.lanes_games;
create policy "Players see their lanes game's settings" on public.lanes_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = lanes_games.challenge_id and cp.user_id = auth.uid()));


-- ── Move points: Kennel Lanes counts them (0289 / 0291) ──

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;


-- ── The numbers ──

-- A ball's wobble, -1..1, fixed by who, which game, which day, which ball
-- and which wobble (1: the line, 2: the hook).
create or replace function public.lanes_noise(p_challenge uuid, p_user uuid, p_day date, p_n int, p_which int)
returns numeric
language sql
immutable
as $$
  select round(hashtext(p_challenge::text || ':' || p_user::text || ':' || p_day::text || ':' || p_n::text || ':lanes' || p_which::text)::numeric / 2147483648, 6);
$$;
revoke execute on function public.lanes_noise(uuid, uuid, date, int, int) from public, anon, authenticated;

-- Pins standing in a mask, 0 to 10.
create or replace function public.lanes_pins(p_mask int)
returns integer
language sql
immutable
as $$
  select count(*)::int from generate_series(0, 9) i where (p_mask >> i) & 1 = 1;
$$;
revoke execute on function public.lanes_pins(int) from public, anon, authenticated;

-- Down the lane: {x0, s, h, k, yb, mph, gutter_y (null on the lane), xe,
-- ae (the slope at the pins)}.
create or replace function public.lanes_lane(p_board int, p_aim int, p_speed int, p_hook int, p_n1 float8, p_n2 float8, p_steady boolean)
returns jsonb
language plpgsql
immutable
as $$
declare
  w float8 := case when p_steady then 0.5 else 1 end;
  x0 float8 := (20 - p_board) * 1.064;
  s float8 := p_aim / 100.0 * 0.06 + p_n1 * 0.0012 * w;
  h float8 := p_hook / 100.0 + p_n2 * 0.03 * w;
  yb float8 := 720 * (0.50 + (p_speed - 50) / 400.0);
  k float8 := 3.0e-4 * (1.25 - p_speed / 200.0);
  y float8;
  x float8;
  g float8;
  i int;
begin
  for i in 0 .. 30 loop
    y := i * 24;
    x := x0 + s * y - 0.5 * h * k * greatest(0, y - yb) ^ 2;
    if abs(x) > 19.5 then
      g := y;
      exit;
    end if;
  end loop;
  return jsonb_build_object(
    'x0', round(x0::numeric, 3), 's', round(s::numeric, 6), 'h', round(h::numeric, 4), 'k', round(k::numeric, 8),
    'yb', round(yb::numeric, 1), 'mph', round((12 + p_speed * 0.1)::numeric, 1),
    'gutter_y', g,
    'xe', round((x0 + s * 720 - 0.5 * h * k * greatest(0, 720 - yb) ^ 2)::numeric, 3),
    'ae', round((s - h * k * greatest(0, 720 - yb))::numeric, 5));
end;
$$;
revoke execute on function public.lanes_lane(int, int, int, int, float8, float8, boolean) from public, anon, authenticated;

-- The pin deck: the ball comes in at xe (inches from the middle, + right)
-- with slope ae, the head pin at y 0, rows 10.39 in apart, pins 12 in
-- apart. {knocked (mask), pins: [{p, t, x, y}] where each knocked pin was
-- hit (s) and came to rest, ball: [[x, y], ...]}.
create or replace function public.lanes_deck(p_xe float8, p_ae float8, p_mph float8, p_standing int, p_heavy boolean)
returns jsonb
language plpgsql
immutable
as $$
declare
  px float8[] := array[0, -6, 6, -12, 0, 12, -18, -6, 6, 18];
  py float8[] := array[0, 10.39, 10.39, 20.78, 20.78, 20.78, 31.18, 31.18, 31.18, 31.18];
  vx float8[] := array[0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  vy float8[] := array[0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  up boolean[] := array[false, false, false, false, false, false, false, false, false, false];
  dn boolean[] := array[false, false, false, false, false, false, false, false, false, false];
  mv boolean[] := array[false, false, false, false, false, false, false, false, false, false];
  ht float8[] := array[null, null, null, null, null, null, null, null, null, null]::float8[];
  bm float8 := case when p_heavy then 16 else 14 end;
  pm float8 := 3.4;
  v float8 := p_mph * 17.6;
  len float8 := sqrt(p_ae * p_ae + 1);
  bx float8 := p_xe;
  by_ float8 := -8;
  bvx float8 := v * p_ae / len;
  bvy float8 := v / len;
  dt float8 := 0.001;
  fr float8 := exp(-0.001 * 2.5);
  t float8 := 0;
  ball_in boolean := true;
  any_mv boolean;
  step int;
  i int;
  j int;
  dx float8;
  dy float8;
  d float8;
  nx float8;
  ny float8;
  vn float8;
  path jsonb := '[]'::jsonb;
  pins jsonb := '[]'::jsonb;
  knocked int := 0;
begin
  for i in 1 .. 10 loop
    up[i] := (p_standing >> (i - 1)) & 1 = 1;
  end loop;
  path := path || jsonb_build_array(jsonb_build_array(round(bx::numeric, 1), round(by_::numeric, 1)));
  for step in 1 .. 900 loop
    t := t + dt;
    if ball_in then
      bx := bx + bvx * dt;
      by_ := by_ + bvy * dt;
      for i in 1 .. 10 loop
        continue when not up[i] or dn[i];
        dx := px[i] - bx;
        dy := py[i] - by_;
        d := sqrt(dx * dx + dy * dy);
        if d < 6.7 then
          nx := dx / d;
          ny := dy / d;
          vn := bvx * nx + bvy * ny;
          if vn > 0 then
            bvx := bvx - nx * vn * 2 * pm / (bm + pm);
            bvy := bvy - ny * vn * 2 * pm / (bm + pm);
            vx[i] := nx * vn * 2 * bm / (bm + pm) * 0.85;
            vy[i] := ny * vn * 2 * bm / (bm + pm) * 0.85;
            dn[i] := true;
            mv[i] := true;
            ht[i] := t;
          end if;
        end if;
      end loop;
      if step % 15 = 0 then
        path := path || jsonb_build_array(jsonb_build_array(round(bx::numeric, 1), round(by_::numeric, 1)));
      end if;
      if by_ > 60 or (abs(bx) > 21 and by_ > 0) then
        ball_in := false;
        path := path || jsonb_build_array(jsonb_build_array(round(bx::numeric, 1), round(by_::numeric, 1)));
      end if;
    end if;
    any_mv := false;
    for i in 1 .. 10 loop
      continue when not mv[i];
      px[i] := px[i] + vx[i] * dt;
      py[i] := py[i] + vy[i] * dt;
      vx[i] := vx[i] * fr;
      vy[i] := vy[i] * fr;
      if abs(px[i]) > 24 then
        px[i] := sign(px[i]) * 24;
        vx[i] := -vx[i] * 0.55;
      end if;
      if py[i] > 48 or sqrt(vx[i] * vx[i] + vy[i] * vy[i]) < 35 then
        mv[i] := false;
        continue;
      end if;
      any_mv := true;
      for j in 1 .. 10 loop
        continue when j = i or not up[j] or dn[j];
        dx := px[j] - px[i];
        dy := py[j] - py[i];
        d := sqrt(dx * dx + dy * dy);
        if d < 4.8 then
          nx := dx / d;
          ny := dy / d;
          vn := vx[i] * nx + vy[i] * ny;
          if vn > 0 then
            vx[i] := vx[i] - nx * vn;
            vy[i] := vy[i] - ny * vn;
            vx[j] := nx * vn * 0.9;
            vy[j] := ny * vn * 0.9;
            dn[j] := true;
            mv[j] := true;
            ht[j] := t;
          end if;
        end if;
      end loop;
    end loop;
    exit when not ball_in and not any_mv;
  end loop;
  if ball_in then
    path := path || jsonb_build_array(jsonb_build_array(round(bx::numeric, 1), round(by_::numeric, 1)));
  end if;
  for i in 1 .. 10 loop
    if up[i] and dn[i] then
      knocked := knocked | (1 << (i - 1));
      pins := pins || jsonb_build_array(jsonb_build_object('p', i, 't', round(ht[i]::numeric, 3),
        'x', round(greatest(-24, least(24, px[i]))::numeric, 1), 'y', round(least(48, py[i])::numeric, 1)));
    end if;
  end loop;
  return jsonb_build_object('knocked', knocked, 'pins', pins, 'ball', path);
end;
$$;
revoke execute on function public.lanes_deck(float8, float8, float8, int, boolean) from public, anon, authenticated;

-- A whole ball: the lane, then the deck (unless it's in the gutter).
-- {lane, gutter, knocked, count, pins, ball}.
create or replace function public.lanes_sim(p_board int, p_aim int, p_speed int, p_hook int, p_n1 float8, p_n2 float8,
                                            p_steady boolean, p_heavy boolean, p_standing int)
returns jsonb
language plpgsql
immutable
as $$
declare
  ln jsonb := public.lanes_lane(p_board, p_aim, p_speed, p_hook, p_n1, p_n2, p_steady);
  w float8 := case when p_steady then 0.5 else 1 end;
  x0 float8 := (20 - p_board) * 1.064;
  s float8 := p_aim / 100.0 * 0.06 + p_n1 * 0.0012 * w;
  h float8 := p_hook / 100.0 + p_n2 * 0.03 * w;
  yb float8 := 720 * (0.50 + (p_speed - 50) / 400.0);
  k float8 := 3.0e-4 * (1.25 - p_speed / 200.0);
  dk jsonb;
begin
  if ln ->> 'gutter_y' is not null then
    return jsonb_build_object('lane', ln, 'gutter', true, 'knocked', 0, 'count', 0, 'pins', '[]'::jsonb, 'ball', '[]'::jsonb);
  end if;
  dk := public.lanes_deck(x0 + s * 720 - 0.5 * h * k * greatest(0, 720 - yb) ^ 2, s - h * k * greatest(0, 720 - yb),
                          12 + p_speed * 0.1, p_standing, p_heavy);
  return jsonb_build_object('lane', ln, 'gutter', false, 'knocked', (dk ->> 'knocked')::int,
    'count', public.lanes_pins((dk ->> 'knocked')::int), 'pins', dk -> 'pins', 'ball', dk -> 'ball');
end;
$$;
revoke execute on function public.lanes_sim(int, int, int, int, float8, float8, boolean, boolean, int) from public, anon, authenticated;


-- ── A person's day ──

-- What a person has on a day: the points, the frames open, the perks.
create or replace function public.lanes_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, frames_open int, next_frame_at int, strength_pts int, cardio_pts int, heavy boolean, steady boolean)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  points := public.game_steps(p_challenge, p_user, p_day);
  frames_open := least(10, 3 + points / 1000);
  next_frame_at := case when frames_open < 10 then (frames_open - 2) * 1000 end;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  heavy := strength_pts >= 1500;
  steady := cardio_pts >= 1500;
  return next;
end;
$$;
revoke execute on function public.lanes_allow(uuid, uuid, date) from public, anon, authenticated;

-- The next ball of a person's day: its frame, which ball, the pins
-- standing, and whether the game is done.
create or replace function public.lanes_next(p_challenge uuid, p_user uuid, p_day date)
returns table (n int, frame int, ball int, standing int, done boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  l public.lanes_balls%rowtype;
  first_count int;
  rem int;
begin
  select * into l from public.lanes_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day order by b.n desc limit 1;
  done := false;
  if l.id is null then
    n := 1; frame := 1; ball := 1; standing := 1023;
    return next;
    return;
  end if;
  n := l.n + 1;
  rem := l.standing & ~l.knocked;
  if l.frame < 10 then
    if l.ball = 1 and rem <> 0 then
      frame := l.frame; ball := 2; standing := rem;
    else
      frame := l.frame + 1; ball := 1; standing := 1023;
    end if;
  elsif l.ball = 1 then
    frame := 10; ball := 2; standing := case when rem = 0 then 1023 else rem end;
  elsif l.ball = 2 then
    select b.count into first_count from public.lanes_balls b
      where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day and b.frame = 10 and b.ball = 1;
    if first_count = 10 then
      frame := 10; ball := 3; standing := case when rem = 0 then 1023 else rem end;
    elsif rem = 0 then
      frame := 10; ball := 3; standing := 1023;
    else
      done := true;
    end if;
  else
    done := true;
  end if;
  if done then
    frame := null; ball := null; standing := null;
  end if;
  return next;
end;
$$;
revoke execute on function public.lanes_next(uuid, uuid, date) from public, anon, authenticated;

-- A day's game, frame by frame: {score, done, strikes, spares, frames:
-- [{f, marks: ["X"] / ["7", "/"] / ["9", "-"], cum (null while a strike or
-- spare waits on its next balls)}]}. Unfinished bonuses count what's in.
create or replace function public.lanes_game(p_challenge uuid, p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  fr int[];
  bl int[];
  ct int[];
  sd int[];
  nb int;
  i int := 1;
  f int;
  c1 int;
  c2 int;
  c3 int;
  fs int;
  resolved boolean;
  all_resolved boolean := true;
  total int := 0;
  marks jsonb;
  frames jsonb := '[]'::jsonb;
  strikes int := 0;
  spares int := 0;
  j int;
  prev_rem int;
  m text;
begin
  select coalesce(array_agg(b.frame order by b.n), '{}'), coalesce(array_agg(b.ball order by b.n), '{}'),
         coalesce(array_agg(b.count order by b.n), '{}'), coalesce(array_agg(b.standing order by b.n), '{}')
    into fr, bl, ct, sd
    from public.lanes_balls b where b.challenge_id = p_challenge and b.user_id = p_user and b.day = p_day;
  nb := coalesce(array_length(ct, 1), 0);
  for f in 1 .. 10 loop
    exit when i > nb or fr[i] <> f;
    if f < 10 then
      c1 := ct[i];
      if c1 = 10 then
        strikes := strikes + 1;
        marks := '["X"]'::jsonb;
        fs := 10 + coalesce(ct[i + 1], 0) + coalesce(ct[i + 2], 0);
        resolved := i + 2 <= nb;
        i := i + 1;
      elsif i + 1 <= nb and fr[i + 1] = f then
        c2 := ct[i + 1];
        if c1 + c2 = 10 then
          spares := spares + 1;
          marks := jsonb_build_array(case when c1 = 0 then '-' else c1::text end, '/');
          fs := 10 + coalesce(ct[i + 2], 0);
          resolved := i + 2 <= nb;
        else
          marks := jsonb_build_array(case when c1 = 0 then '-' else c1::text end, case when c2 = 0 then '-' else c2::text end);
          fs := c1 + c2;
          resolved := true;
        end if;
        i := i + 2;
      else
        marks := jsonb_build_array(case when c1 = 0 then '-' else c1::text end);
        fs := c1;
        resolved := false;
        i := i + 1;
      end if;
    else
      -- The 10th: every ball in it, marked against what was standing.
      marks := '[]'::jsonb;
      fs := 0;
      prev_rem := 0;
      j := 0;
      while i <= nb loop
        j := j + 1;
        fs := fs + ct[i];
        if sd[i] = 1023 and ct[i] = 10 then
          m := 'X';
          strikes := strikes + 1;
        elsif sd[i] <> 1023 and ct[i] = public.lanes_pins(sd[i]) and ct[i] > 0 then
          m := '/';
          spares := spares + 1;
        else
          m := case when ct[i] = 0 then '-' else ct[i]::text end;
        end if;
        marks := marks || to_jsonb(m);
        i := i + 1;
      end loop;
      resolved := (select x.done from public.lanes_next(p_challenge, p_user, p_day) x);
    end if;
    total := total + fs;
    all_resolved := all_resolved and resolved;
    frames := frames || jsonb_build_object('f', f, 'marks', marks, 'cum', case when all_resolved then total end);
  end loop;
  return jsonb_build_object('score', total, 'done', coalesce((select x.done from public.lanes_next(p_challenge, p_user, p_day) x), false),
    'strikes', strikes, 'spares', spares, 'frames', frames);
end;
$$;
revoke execute on function public.lanes_game(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.lanes_day_score(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select (public.lanes_game(p_challenge, p_user, p_day) ->> 'score')::int;
$$;
revoke execute on function public.lanes_day_score(uuid, uuid, date) from public, anon, authenticated;

-- Each day bowled, its score, and whether it counts toward the total
-- (every day, or the best best_days of them).
create or replace function public.lanes_days(p_challenge uuid, p_user uuid)
returns table (day date, score int, counted boolean)
language sql
stable
security definer set search_path = public
as $$
  with d as (
    select x.day, public.lanes_day_score(p_challenge, p_user, x.day) as score
    from (select distinct b.day from public.lanes_balls b where b.challenge_id = p_challenge and b.user_id = p_user) x
  ),
  r as (select d.*, row_number() over (order by d.score desc, d.day) as rn from d)
  select r.day, r.score,
    r.rn <= coalesce((select g.best_days from public.lanes_games g where g.challenge_id = p_challenge), 1000)
  from r order by r.day;
$$;
revoke execute on function public.lanes_days(uuid, uuid) from public, anon, authenticated;

create or replace function public.lanes_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(d.score) filter (where d.counted), 0)::int from public.lanes_days(p_challenge, p_user) d;
$$;
revoke execute on function public.lanes_total(uuid, uuid) from public, anon, authenticated;

-- After a ball: the player's totals again.
create or replace function public.lanes_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
  v_best int;
  v_best_day date;
  g jsonb;
  v_strikes int := 0;
  v_spares int := 0;
  d record;
begin
  select p.total into old_total from public.lanes_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.lanes_total(p_challenge, p_user);
  for d in select distinct b.day from public.lanes_balls b where b.challenge_id = p_challenge and b.user_id = p_user loop
    g := public.lanes_game(p_challenge, p_user, d.day);
    v_strikes := v_strikes + (g ->> 'strikes')::int;
    v_spares := v_spares + (g ->> 'spares')::int;
  end loop;
  select x.score, x.day into v_best, v_best_day from public.lanes_days(p_challenge, p_user) x order by x.score desc, x.day limit 1;
  update public.lanes_players p set
      total = new_total,
      balls = (select count(*) from public.lanes_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      strikes = v_strikes,
      spares = v_spares,
      best_game_at = case when coalesce(v_best, 0) > p.best_game then now() else p.best_game_at end,
      best_game = coalesce(v_best, 0),
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.lanes_refresh(uuid, uuid) from public, anon, authenticated;

-- Where everyone who's bowled stands: the total, then the best game, then
-- whoever got there first. pos ties; idx is unique.
create or replace function public.lanes_positions(p_challenge uuid)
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
    from public.lanes_players p
    where p.challenge_id = p_challenge and p.balls > 0
  ) z;
$$;
revoke execute on function public.lanes_positions(uuid) from public, anon, authenticated;

-- Why you can't bowl now (null = you can).
create or replace function public.lanes_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.lanes_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Kennel Lanes to bowl.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Kennel Lanes hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Kennel Lanes is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.lanes_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.lanes_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('bowling', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.lanes_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Publishing: the live definition, with Kennel Lanes ──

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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick or Kennel Lanes.';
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

-- Right after publishing, an admin sets the prizes and how the week is
-- scored. p_prizes: {"places":[1st,2nd,3rd],"top10":n,"high_game":n};
-- p_best_days: null (every day counts) or how many best days count.
-- It also sets the game to count Move points (every new game does).
create or replace function public.lanes_setup_global(p_challenge uuid, p_prizes jsonb default null, p_best_days int default null)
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
    raise exception 'Only an admin can set up Kennel Lanes.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'bowling' or not c.is_global then
    raise exception 'That isn''t a Kennel Lanes game.';
  end if;
  if exists (select 1 from public.lanes_games g where g.challenge_id = p_challenge) then
    raise exception 'This Kennel Lanes is already set up.';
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
  if p_best_days is not null and (p_best_days < 1 or p_best_days > c.duration_days) then
    raise exception 'Count the best 1 to % days, or every day.', c.duration_days;
  end if;
  insert into public.lanes_games (challenge_id, prizes, best_days)
    values (p_challenge, pz, case when p_best_days = c.duration_days then null else p_best_days end);
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.lanes_setup_global(uuid, jsonb, int) from public, anon;
grant execute on function public.lanes_setup_global(uuid, jsonb, int) to authenticated;


-- ── Joining: set up first; your days count from the day you join ──

create or replace function public.lanes_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'bowling')
     and not exists (select 1 from public.lanes_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Kennel Lanes isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.lanes_before_join() from public, anon, authenticated;

drop trigger if exists lanes_before_join on public.challenge_participants;
create trigger lanes_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.lanes_before_join();

create or replace function public.lanes_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'bowling' then
    insert into public.lanes_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.lanes_after_join() from public, anon, authenticated;

drop trigger if exists lanes_after_join on public.challenge_participants;
create trigger lanes_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.lanes_after_join();

-- 0222's sweep for new accounts: Kennel Lanes takes nobody until it's set
-- up, Leave clears its rows, and its balls count as playing.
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
    'shootout_players', 'football_tries', 'football_runs', 'football_players', 'lanes_balls', 'lanes_players',
    'ramp_balls', 'ramp_players', 'door_opens', 'progress_snapshots'] loop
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
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.lanes_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days');
$function$;
revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;


-- ── The state of play for the caller ──

create or replace function public.lanes_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.lanes_games%rowtype;
  p public.lanes_players%rowtype;
  a record;
  nx record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  v_rank int;
  v_leader jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'bowling' then
    raise exception 'That isn''t a Kennel Lanes game.';
  end if;
  select * into g from public.lanes_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Kennel Lanes isn''t set up yet.';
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
  select * into p from public.lanes_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.lanes_allow(p_challenge, me, today);
  select * into nx from public.lanes_next(p_challenge, me, today);
  select x.pos into v_rank from public.lanes_positions(p_challenge) x where x.user_id = me;
  -- The frames board over the lanes: whoever's leading, and their game today.
  select jsonb_build_object('user_id', x.user_id, 'name', public.golf_name(x.user_id), 'total', x.total, 'is_me', x.user_id = me,
           'game', public.lanes_game(p_challenge, x.user_id, public.soccer_today(x.user_id)))
    into v_leader
    from public.lanes_positions(p_challenge) x where x.idx = 1;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'frames_open', a.frames_open,
    'next_frame_at', a.next_frame_at,
    'perks', jsonb_build_object('heavy', a.heavy, 'steady', a.steady, 'strength_pts', a.strength_pts, 'cardio_pts', a.cardio_pts, 'need', 1500),
    'next', jsonb_build_object('frame', nx.frame, 'ball', nx.ball, 'standing', nx.standing, 'done', nx.done),
    'game', public.lanes_game(p_challenge, me, today),
    'balls', (select coalesce(jsonb_agg(jsonb_build_object('n', b.n, 'frame', b.frame, 'ball', b.ball, 'standing', b.standing,
                'knocked', b.knocked, 'count', b.count, 'at', b.rolled_at) order by b.n), '[]'::jsonb)
              from public.lanes_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'total', coalesce(p.total, 0),
    'best_game', coalesce(p.best_game, 0),
    'best_days', g.best_days,
    'days_bowled', (select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'score', d.score, 'counted', d.counted) order by d.day), '[]'::jsonb)
                    from public.lanes_days(p_challenge, me) d),
    'rank', v_rank,
    'players', (select count(*) from public.lanes_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'leader', v_leader,
    -- The sponsor's name goes on the sign over the pins, the lane and the board.
    'sponsor', case when c.sponsor_name is null then null else jsonb_build_object(
      'name', c.sponsor_name, 'logo_url', c.sponsor_logo_url, 'color', c.sponsor_color) end,
    'reason', public.lanes_reason(p_challenge, me));
end;
$$;
revoke execute on function public.lanes_state(uuid, int) from public, anon;
grant execute on function public.lanes_state(uuid, int) to authenticated;


-- ── A ball ──

create or replace function public.lanes_roll(p_challenge uuid, p_board int, p_aim int, p_speed int, p_hook int, p_mode text default 'swipe')
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.lanes_games%rowtype;
  a record;
  nx record;
  today date;
  v_reason text;
  v_board int := greatest(5, least(35, coalesce(p_board, 20)));
  v_aim int := greatest(-100, least(100, coalesce(p_aim, 0)));
  v_speed int := greatest(0, least(100, coalesce(p_speed, 50)));
  v_hook int := greatest(-100, least(100, coalesce(p_hook, 0)));
  v_mode text := case when p_mode = 'meters' then 'meters' else 'swipe' end;
  n1 numeric;
  n2 numeric;
  r jsonb;
  v_count int;
  v_word text;
  v_strike boolean;
  v_spare boolean;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.lanes_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'bowling' or g.challenge_id is null then
    raise exception 'That isn''t a Kennel Lanes game.';
  end if;

  perform 1 from public.lanes_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.lanes_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into nx from public.lanes_next(p_challenge, me, today);
  if nx.done then
    raise exception 'Today''s game is done. Back tomorrow for the next one.';
  end if;
  select * into a from public.lanes_allow(p_challenge, me, today);
  if nx.frame > a.frames_open then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'Frame % opens at %.', nx.frame, to_char((nx.frame - 3) * 1000, 'FM999,999') || v_word;
  end if;

  n1 := public.lanes_noise(p_challenge, me, today, nx.n, 1);
  n2 := public.lanes_noise(p_challenge, me, today, nx.n, 2);
  r := public.lanes_sim(v_board, v_aim, v_speed, v_hook, n1, n2, a.steady, a.heavy, nx.standing);
  v_count := (r ->> 'count')::int;
  v_strike := nx.standing = 1023 and v_count = 10;
  v_spare := nx.standing <> 1023 and v_count = public.lanes_pins(nx.standing) and v_count > 0;

  insert into public.lanes_balls (challenge_id, user_id, day, n, frame, ball, board, aim, speed, hook, mode,
                                  noise1, noise2, heavy, steady, standing, knocked, count, result)
    values (p_challenge, me, today, nx.n, nx.frame, nx.ball, v_board, v_aim, v_speed, v_hook, v_mode,
            n1, n2, a.heavy, a.steady, nx.standing, (r ->> 'knocked')::int, v_count, r);
  perform public.lanes_refresh(p_challenge, me);

  return jsonb_build_object('n', nx.n, 'frame', nx.frame, 'ball', nx.ball, 'standing', nx.standing,
    'knocked', (r ->> 'knocked')::int, 'count', v_count, 'strike', v_strike, 'spare', v_spare,
    'heavy', a.heavy, 'steady', a.steady, 'result', r,
    'state', public.lanes_state(p_challenge, null));
end;
$$;
revoke execute on function public.lanes_roll(uuid, int, int, int, int, text) from public, anon;
grant execute on function public.lanes_roll(uuid, int, int, int, int, text) to authenticated;


-- ── The leaderboard ──

create or replace function public.lanes_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.lanes_games%rowtype;
  me_row public.lanes_players%rowtype;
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
  select * into g from public.lanes_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'bowling' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.lanes_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.lanes_positions(p_challenge);

  select * into me_row from public.lanes_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.lanes_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'today', public.lanes_day_score(p_challenge, caller, today),
      'best_game', me_row.best_game, 'strikes', me_row.strikes, 'spares', me_row.spares, 'balls', me_row.balls);
  end if;

  -- My club: the one with the most members in this game, then the oldest.
  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.lanes_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.lanes_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.lanes_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.best_game, p.strikes, p.balls, o.pos, o.idx, o.tied
    from public.lanes_players p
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
      'total', b.total, 'today', public.lanes_day_score(p_challenge, b.user_id, public.soccer_today(b.user_id)),
      'best_game', b.best_game, 'strikes', b.strikes, 'balls', b.balls,
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.lanes_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  select jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id), 'score', p.best_game) into v_high
  from public.lanes_players p
  where p.challenge_id = p_challenge and p.best_game > 0
  order by p.best_game desc, p.best_game_at limit 1;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'best_game', x.best_game,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.lanes_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.lanes_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3 and x.total > 0;
    select coalesce(jsonb_agg(jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id),
        'score', p.best_game, 'bones', p.high_bones) order by p.best_game_at), '[]'::jsonb)
      into v_high_won
    from public.lanes_players p
    where p.challenge_id = p_challenge and p.best_game > 0
      and p.best_game = (select max(q.best_game) from public.lanes_players q where q.challenge_id = p_challenge);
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
    'best_days', g.best_days,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'high_game', v_high,
    'strikes_total', (select coalesce(sum(p.strikes), 0) from public.lanes_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'high_game_winner', v_high_won, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.lanes_board(uuid, text) from public, anon;
grant execute on function public.lanes_board(uuid, text) to authenticated;


-- ── Paying it ──

-- Places 1-3 and 4-10 for a total above 0 (a tie shares the places it
-- covers, split evenly), and the high game of the week (ties split).
create or replace function public.lanes_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.lanes_games%rowtype;
  v_best int;
  v_best_n int;
  r record;
  v_total int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.lanes_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.lanes_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.lanes_positions(p_challenge) x where x.total > 0
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.lanes_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  select max(p.best_game) into v_best from public.lanes_players p where p.challenge_id = p_challenge;
  if coalesce(v_best, 0) > 0 then
    select count(*) into v_best_n from public.lanes_players p where p.challenge_id = p_challenge and p.best_game = v_best;
    update public.lanes_players p set high_bones = coalesce((g.prizes ->> 'high_game')::int, 0) / v_best_n
      where p.challenge_id = p_challenge and p.best_game = v_best;
  end if;

  for r in
    select p.* from public.lanes_players p where p.challenge_id = p_challenge and p.balls > 0
  loop
    v_total := r.place_bones + r.high_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.lanes_notify(p_challenge, r.user_id, c.name,
      'Kennel Lanes is over: ' || case when r.place is null then 'you scored ' || r.total else '#' || r.place || ' with ' || r.total end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.lanes_pay(uuid) from public, anon, authenticated;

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


-- ── Admin → Overview → Games → Kennel Lanes ──

create or replace function public.admin_lanes_overview()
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
  select d.score, public.golf_name(d.user_id) as name into v_high
    from (select x.challenge_id, x.user_id, x.day, public.lanes_day_score(x.challenge_id, x.user_id, x.day) as score
          from (select distinct b.challenge_id, b.user_id, b.day from public.lanes_balls b where b.rolled_at > now() - interval '7 days') x) d
    order by d.score desc limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.lanes_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.lanes_games),
    'players', (select count(*) from public.lanes_players),
    'played_ever', (select count(*) from public.lanes_players p where p.balls > 0),
    'players_7d', (select count(distinct b.user_id) from public.lanes_balls b where b.rolled_at > now() - interval '7 days'),
    'days_7d', (select count(*) from (select distinct b.challenge_id, b.user_id, b.day from public.lanes_balls b
                                      where b.rolled_at > now() - interval '7 days') x),
    'full_games_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days'
                        and b.frame = 10 and not exists (
                          select 1 from public.lanes_balls b2 where b2.challenge_id = b.challenge_id and b2.user_id = b.user_id
                            and b2.day = b.day and b2.n > b.n)
                        and (select x.done from public.lanes_next(b.challenge_id, b.user_id, b.day) x)),
    'balls_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days'),
    'strikes_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and b.standing = 1023 and b.count = 10),
    'gutters_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and (b.result ->> 'gutter')::boolean),
    'swipes_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and b.mode = 'swipe'),
    'meters_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and b.mode = 'meters'),
    'heavy_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and b.heavy),
    'steady_7d', (select count(*) from public.lanes_balls b where b.rolled_at > now() - interval '7 days' and b.steady),
    'high_game_7d', v_high.score,
    'high_game_7d_name', v_high.name,
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.high_bones), 0) from public.lanes_players p));
end;
$$;
revoke execute on function public.admin_lanes_overview() from public, anon;
grant execute on function public.admin_lanes_overview() to authenticated;
