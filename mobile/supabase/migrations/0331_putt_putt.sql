-- Hound: Putt-Putt, a Global Hound Challenge on an 18-hole mini golf course
-- in 3D (0330 adds the kind, 'puttputt'). Steve, Dec 2026: "Let's build a
-- Putt-putt global game for 7 days - 18 holes (3 holes a day - switch for
-- unlimited)" ... "I want this to be the incentive to upgrade to 1.3.0".
-- Mock-up: claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9 (the Putt-Putt board).
--
-- Everyone in one game for 6 to 30 days (7 by default), built like Ramp
-- Roll (0314): publish_global_challenge takes 'puttputt', putt_setup_global
-- (admins) sets the switch and the prizes, putt_board reads the leaderboard
-- (top 25, friends, your club), and pay_global_places pays it at the end.
--
--   the course  18 holes in six themes of three: the Backyard, the Park,
--               the Beach, Snow, the Farm and the Kennel at night
--               (putt_course(); the app draws whatever it's sent, so the
--               course lives here only). Par 51. Played in order.
--   the day     your own local day (soccer_today). Starting a hole uses
--               one of the day's holes; a hole started yesterday can be
--               finished today without using another.
--   Move points Every new game runs on Move points (CLAUDE.md): setup sets
--               the challenge to count them (game_steps). The first hole
--               each day is free; every 2,000 Move points (per_hole, set at
--               setup) opens another. 3 holes a day at most, or, with
--               Unlimited on, as many as your Move points open (Steve: "for
--               unlimited switch = on, every 2K move points unlock a hole").
--   a putt      putt_stroke(angle, power, phase): the way the ball goes
--               (radians, 0 = up the course, +z) and how hard (0-100, up to
--               13 m/s). The server rolls it (putt_sim) from where the ball
--               lies and sends back its path; the app only plays it back.
--               phase is where the windmill's blades were when you putted
--               (0-1 of a turn, what the app showed); the blades turn 1.6
--               rad/s and shut the way in while one hangs across it.
--     the roll  120 steps a second for up to 12 s: slopes push it, the felt
--               slows it (0.9 + 0.35 v m/s², 3.5 times that in sand or mud),
--               rails and bumpers bounce it (0.75 and 1.05 of the speed
--               into them back), a tunnel takes it in at one end and out at
--               the other, water costs a stroke and puts it back where it
--               was hit from. The cup takes it under 2.8 m/s; faster, it
--               lips past.
--   a hole      6 is the most on a hole: the sixth putt that doesn't drop
--               picks it up for 6. Back to the tee (putt_drop) is +1.
--   board       to par over the holes finished, then more holes, then
--               whoever got there first. At the end every hole not
--               finished counts 6, so the final board is over all 18.
--   prizes      (putt_setup_global; defaults) 1st 500, 2nd 300, 3rd 200,
--               4th-10th 100 (a tie shares the places it covers, split
--               evenly), 25 a hole in one. Paid by pay_global_places after
--               settlement, with a push (send-golf-notification's new
--               'puttputt' kind).
--
-- Run this once, after 0330, in the SQL Editor. Then redeploy
-- send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.putt_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  unlimited boolean not null default false,
  per_hole integer not null default 2000 check (per_hole between 100 and 50000),
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"ace":25}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.putt_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  holes_done integer not null default 0,
  strokes integer not null default 0,
  par_done integer not null default 0,
  aces integer not null default 0,
  putts integer not null default 0,
  last_score_at timestamptz,
  place integer,
  final_strokes integer,
  place_bones integer not null default 0,
  ace_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

-- A person's card: one row a hole once it's started. x, z is where the ball
-- lies; strokes counts penalties too.
create table if not exists public.putt_cards (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  hole_no integer not null check (hole_no between 1 and 18),
  day date not null,
  strokes integer not null default 0,
  x numeric not null,
  z numeric not null,
  done boolean not null default false,
  picked_up boolean not null default false,
  started_at timestamptz not null default now(),
  done_at timestamptz,
  primary key (challenge_id, user_id, hole_no)
);

create table if not exists public.putt_strokes (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  hole_no integer not null check (hole_no between 1 and 18),
  stroke_no integer not null,
  day date not null,
  kind text not null default 'putt' check (kind in ('putt', 'drop')),
  x0 numeric not null,
  z0 numeric not null,
  angle numeric,
  power integer check (power between 0 and 100),
  phase numeric,
  outcome text not null check (outcome in ('holed', 'stopped', 'water', 'drop')),
  x1 numeric not null,
  z1 numeric not null,
  at timestamptz not null default now()
);
create index if not exists putt_strokes_who on public.putt_strokes (challenge_id, user_id, hole_no);
create index if not exists putt_strokes_at on public.putt_strokes (at desc);

alter table public.putt_games enable row level security;
alter table public.putt_players enable row level security;
alter table public.putt_cards enable row level security;
alter table public.putt_strokes enable row level security;
revoke all on public.putt_games, public.putt_players, public.putt_cards, public.putt_strokes from anon;
revoke insert, update, delete on public.putt_games, public.putt_players, public.putt_cards, public.putt_strokes from authenticated;
drop policy if exists "Players see their own putt-putt" on public.putt_players;
create policy "Players see their own putt-putt" on public.putt_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own putt-putt card" on public.putt_cards;
create policy "Players see their own putt-putt card" on public.putt_cards for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own putts" on public.putt_strokes;
create policy "Players see their own putts" on public.putt_strokes for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their putt-putt game's settings" on public.putt_games;
create policy "Players see their putt-putt game's settings" on public.putt_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = putt_games.challenge_id and cp.user_id = auth.uid()));


-- ── Move points: Putt-Putt counts them ──

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;


-- ── The course ──

-- 18 holes. x across, z from the tee end, in metres (the ball is 0.22).
-- outline: the felt's edge, a rail all round. walls: rails inside it.
-- bumpers [x, z, r]. sand / water: [x0, z0, x1, z1]. slopes: {r, a: [ax,
-- az]} (m/s²). tunnels: {in, out, dir} (dir: the way it comes out, radians,
-- 0 = +z). windmill: {x, z, w, rot}: its gate runs w either side of x, z
-- along the house's front (rot turns the house, as three.js's rotation.y).
-- props are for drawing only; path is where the app's ball view looks first
-- (a corner) before the cup.
create or replace function public.putt_course()
returns jsonb
language sql
immutable
as $$
  select $course$
  [
    {"n":1,"name":"First Fetch","theme":"yard","par":2,"tee":[0,1.5],"cup":[1,13.5],"outline":[[-2,0],[2,0],[2,16],[-2,16]],"bumpers":[[0.5,7.6,0.45]],"props":[{"k":"ball_toy","x":-3.4,"z":9}]},
    {"n":2,"name":"The Doghouse","theme":"yard","par":3,"tee":[0,1.5],"cup":[-12.4,10],"outline":[[-2,0],[2,0],[2,12],[-14,12],[-14,8],[-2,8]],"walls":[[[2,9.4],[-0.6,12]],[[-6.4,12],[-6.4,10.6]],[[-6.4,9.4],[-6.4,8]],[[-7.6,12],[-7.6,10.6]],[[-7.6,9.4],[-7.6,8]],[[-6.4,10.6],[-7.6,10.6]],[[-6.4,9.4],[-7.6,9.4]]],"bumpers":[[-10.5,8.9,0.32]],"props":[{"k":"doghouse","x":-7,"z":10,"rot":1.5708}],"path":[[-0.4,10]]},
    {"n":3,"name":"Sprinkler","theme":"yard","par":3,"tee":[0,1.5],"cup":[1.5,15.5],"outline":[[-3,0],[3,0],[3,18],[-3,18]],"walls":[[[-3,6],[1,6]],[[-1,12],[3,12]]],"bumpers":[[-1,9,0.45]],"props":[{"k":"sprinkler","x":-1,"z":9}],"path":[[2,6],[-2,12]]},
    {"n":4,"name":"The Windmill","theme":"park","par":2,"tee":[0,1.5],"cup":[1,18.4],"outline":[[-2,0],[2,0],[2,20],[-2,20]],"walls":[[[-2,9.3],[-0.55,9.3]],[[0.55,9.3],[2,9.3]],[[-2,10.7],[-0.55,10.7]],[[0.55,10.7],[2,10.7]],[[-0.55,9.3],[-0.55,10.7]],[[0.55,9.3],[0.55,10.7]]],"bumpers":[[-1.1,5.2,0.38],[1.1,14.6,0.38]],"windmill":{"x":0,"z":9.3,"w":0.55,"rot":0}},
    {"n":5,"name":"Duck Pond","theme":"park","par":3,"tee":[0,1.5],"cup":[0,15.5],"outline":[[-4,0],[4,0],[4,18],[-4,18]],"water":[[-2.2,6,2.2,11]],"props":[{"k":"duck","x":-0.8,"z":8},{"k":"duck","x":1,"z":9.4}],"path":[[3,8.5]]},
    {"n":6,"name":"Hollow Log","theme":"park","par":3,"tee":[0,1.5],"cup":[0.8,16],"outline":[[-2,0],[2,0],[2,18],[-2,18]],"walls":[[[-2,9],[2,9]],[[-2,5.5],[0.7,8.6]]],"bumpers":[[-0.6,13,0.35]],"tunnels":[{"in":[1.3,8.3],"out":[-1.2,9.8],"dir":0.35}],"props":[{"k":"log","x":0.05,"z":9,"rot":-1.2}],"path":[[1.3,8.3]]},
    {"n":7,"name":"Sandcastle","theme":"beach","par":3,"tee":[0,1.5],"cup":[10.5,12],"outline":[[-2,0],[2,0],[2,10],[12,10],[12,14],[-2,14]],"walls":[[[-2,11.4],[0.6,14]]],"sand":[[4,10,7,11.4]],"bumpers":[[8,12.8,0.6]],"props":[{"k":"castle","x":8,"z":12.8}],"path":[[0,12]]},
    {"n":8,"name":"Boardwalk","theme":"beach","par":3,"tee":[0,1.5],"cup":[0,20.5],"outline":[[-1.5,0],[1.5,0],[1.5,22],[-1.5,22]],"bumpers":[[-0.45,6,0.35],[0.45,10,0.35],[-0.45,14,0.35],[0.45,18,0.35]],"props":[{"k":"umbrella","x":-3,"z":11}]},
    {"n":9,"name":"Lighthouse","theme":"beach","par":3,"tee":[0,1.5],"cup":[6,15.5],"outline":[[-2,0],[2,0],[2,7],[8,7],[8,17],[4,17],[4,11],[-2,11]],"walls":[[[-2,8.6],[0.4,11]],[[5.6,7],[8,9.4]]],"bumpers":[[5,9,0.45]],"props":[{"k":"lighthouse","x":10.5,"z":14}],"path":[[0,9],[6,9]]},
    {"n":10,"name":"Ski Hill","theme":"snow","par":2,"tee":[0,1.5],"cup":[1,15],"outline":[[-2,0],[2,0],[2,18],[-2,18]],"bumpers":[[0.85,13,0.3]],"slopes":[{"r":[-2,6,2,10],"a":[0,-1.5]},{"r":[-2,10,2,12],"a":[0,0.8]}],"props":[{"k":"skis","x":3.2,"z":8}]},
    {"n":11,"name":"Igloo","theme":"snow","par":2,"tee":[0,1.5],"cup":[1.2,15.8],"outline":[[-2,0],[2,0],[2,18],[-2,18]],"walls":[[[-2,8.2],[-0.45,8.2]],[[0.45,8.2],[2,8.2]],[[-2,9.8],[-0.45,9.8]],[[0.45,9.8],[2,9.8]],[[-0.45,8.2],[-0.45,9.8]],[[0.45,8.2],[0.45,9.8]]],"bumpers":[[-1.2,5,0.35],[1.2,5,0.35]],"props":[{"k":"igloo","x":0,"z":9}]},
    {"n":12,"name":"Snowman Slalom","theme":"snow","par":3,"tee":[0,1.5],"cup":[0,18.2],"outline":[[-2.5,0],[2.5,0],[2.5,20],[-2.5,20]],"bumpers":[[-1.3,6,0.45],[1.3,6,0.45],[0,10,0.5],[-1.5,14,0.45],[1.5,14,0.45]],"props":[{"k":"snowmen"}]},
    {"n":13,"name":"Hay Loop","theme":"farm","par":3,"tee":[2,1.5],"cup":[-4,6],"outline":[[0,0],[4,0],[4,16],[-6,16],[-6,4],[-2,4],[-2,12],[0,12]],"walls":[[[4,13.6],[1.6,16]],[[-3.6,16],[-6,13.6]]],"props":[{"k":"hay","x":-1,"z":8}],"path":[[2,14],[-4,14]]},
    {"n":14,"name":"The Big Windmill","theme":"farm","par":3,"tee":[0,1.5],"cup":[-9,12],"outline":[[-2,0],[2,0],[2,14],[-10,14],[-10,10],[-2,10]],"walls":[[[2,11.4],[-0.6,14]],[[-6,10],[-6,11.45]],[[-6,12.55],[-6,14]],[[-7.4,10],[-7.4,11.45]],[[-7.4,12.55],[-7.4,14]],[[-6,11.45],[-7.4,11.45]],[[-6,12.55],[-7.4,12.55]]],"windmill":{"x":-6,"z":12,"w":0.55,"rot":-1.5708},"path":[[-0.4,12]]},
    {"n":15,"name":"Mud Puddle","theme":"farm","par":3,"tee":[0,1.5],"cup":[1,15.5],"outline":[[-3,0],[3,0],[3,18],[-3,18]],"sand":[[-3,7,1,11]],"bumpers":[[2,9,0.4],[-1.5,13.5,0.5]],"props":[{"k":"pig","x":-1.5,"z":13.5}],"mud":true},
    {"n":16,"name":"Bone Yard","theme":"kennel","par":3,"tee":[0,1.5],"cup":[0,16],"outline":[[-3.5,0],[3.5,0],[3.5,18],[-3.5,18]],"bumpers":[[-1.8,6,0.28],[-1.2,6,0.28],[1.2,9,0.28],[1.8,9,0.28],[-0.3,12,0.28],[0.3,12,0.28]],"props":[{"k":"bones"}]},
    {"n":17,"name":"Squirrel Run","theme":"kennel","par":4,"tee":[0,1.5],"cup":[8,18],"outline":[[-2,0],[2,0],[2,8],[10,8],[10,20],[6,20],[6,12],[-2,12]],"walls":[[[-2,9.6],[0.4,12]],[[7.6,8],[10,10.4]]],"bumpers":[[4,10,0.35]],"props":[{"k":"tree","x":4,"z":15}],"path":[[0,10],[8,10]]},
    {"n":18,"name":"The Big Kennel","theme":"kennel","par":3,"tee":[0,1.5],"cup":[1.3,19.2],"outline":[[-2.5,0],[2.5,0],[2.5,21],[-2.5,21]],"walls":[[[-2.5,15],[-0.5,15]],[[0.5,15],[2.5,15]],[[-0.5,15],[-0.5,16.4]],[[0.5,15],[0.5,16.4]]],"bumpers":[[-1.4,5,0.4],[1.4,5,0.4]],"slopes":[{"r":[-2.5,8,2.5,12],"a":[0,-1.2]}],"props":[{"k":"kennel","x":0,"z":15.7}]}
  ]
  $course$::jsonb;
$$;
revoke execute on function public.putt_course() from public, anon;
grant execute on function public.putt_course() to authenticated;

create or replace function public.putt_hole(p_no int)
returns jsonb
language sql
immutable
as $$
  select public.putt_course() -> (p_no - 1);
$$;
revoke execute on function public.putt_hole(int) from public, anon;
grant execute on function public.putt_hole(int) to authenticated;

create or replace function public.putt_par()
returns integer
language sql
immutable
as $$
  select sum((h ->> 'par')::int)::int from jsonb_array_elements(public.putt_course()) h;
$$;
revoke execute on function public.putt_par() from public, anon;
grant execute on function public.putt_par() to authenticated;

-- One putt: where it rolls. {path: [[x, z], ...] every 1/20 s, events:
-- [{i, k}] (k: wall, bumper, tunnel, lip; i: the path point it happened
-- at), outcome: holed | stopped | water, end: [x, z], t: seconds}.
create or replace function public.putt_sim(h jsonb, p_x float8, p_z float8, p_angle float8, p_power float8, p_phase float8)
returns jsonb
language plpgsql
immutable
as $$
declare
  r_ball constant float8 := 0.22;
  rail constant float8 := 0.1;
  dt constant float8 := 1.0 / 120;
  wx0 float8[] := '{}'; wz0 float8[] := '{}'; wex float8[] := '{}'; wez float8[] := '{}'; wl2 float8[] := '{}';
  nw int;
  bx float8[] := '{}'; bz float8[] := '{}'; br float8[] := '{}';
  sand float8[] := '{}'; water float8[] := '{}'; slope float8[] := '{}';
  tun float8[] := '{}';
  o jsonb;
  e jsonb;
  i int;
  n int := 0;
  t float8 := 0;
  px float8 := p_x;
  pz float8 := p_z;
  s float8 := 13 * greatest(0, least(100, p_power)) / 100;
  vx float8;
  vz float8;
  fr float8;
  ax float8;
  az float8;
  sp float8;
  ns float8;
  k float8;
  dx float8;
  dz float8;
  d float8;
  nx float8;
  nz float8;
  vn float8;
  a float8;
  shut boolean;
  wet boolean;
  cd float8;
  cupx float8 := (h -> 'cup' ->> 0)::float8;
  cupz float8 := (h -> 'cup' ->> 1)::float8;
  wm jsonb := h -> 'windmill';
  gx0 float8; gz0 float8; gex float8; gez float8; gl2 float8;
  path jsonb;
  ev jsonb := '[]'::jsonb;
  npts int := 1;
  last_k text := '';
  v_outcome text := 'stopped';
  half_pi constant float8 := pi() / 2;
begin
  vx := sin(p_angle) * s;
  vz := cos(p_angle) * s;
  -- The rails: the outline's edges, then the walls inside it.
  o := h -> 'outline';
  for i in 0 .. jsonb_array_length(o) - 1 loop
    wx0 := wx0 || (o -> i ->> 0)::float8;
    wz0 := wz0 || (o -> i ->> 1)::float8;
    wex := wex || ((o -> ((i + 1) % jsonb_array_length(o)) ->> 0)::float8 - (o -> i ->> 0)::float8);
    wez := wez || ((o -> ((i + 1) % jsonb_array_length(o)) ->> 1)::float8 - (o -> i ->> 1)::float8);
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'walls', '[]')) x loop
    wx0 := wx0 || (e -> 0 ->> 0)::float8;
    wz0 := wz0 || (e -> 0 ->> 1)::float8;
    wex := wex || ((e -> 1 ->> 0)::float8 - (e -> 0 ->> 0)::float8);
    wez := wez || ((e -> 1 ->> 1)::float8 - (e -> 0 ->> 1)::float8);
  end loop;
  nw := coalesce(array_length(wx0, 1), 0);
  for i in 1 .. nw loop
    wl2 := wl2 || (wex[i] * wex[i] + wez[i] * wez[i]);
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'bumpers', '[]')) x loop
    bx := bx || (e ->> 0)::float8; bz := bz || (e ->> 1)::float8; br := br || (e ->> 2)::float8;
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'sand', '[]')) x loop
    sand := sand || array[(e ->> 0)::float8, (e ->> 1)::float8, (e ->> 2)::float8, (e ->> 3)::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'water', '[]')) x loop
    water := water || array[(e ->> 0)::float8, (e ->> 1)::float8, (e ->> 2)::float8, (e ->> 3)::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'slopes', '[]')) x loop
    slope := slope || array[(e -> 'r' ->> 0)::float8, (e -> 'r' ->> 1)::float8, (e -> 'r' ->> 2)::float8, (e -> 'r' ->> 3)::float8,
                            (e -> 'a' ->> 0)::float8, (e -> 'a' ->> 1)::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'tunnels', '[]')) x loop
    tun := tun || array[(e -> 'in' ->> 0)::float8, (e -> 'in' ->> 1)::float8, (e -> 'out' ->> 0)::float8, (e -> 'out' ->> 1)::float8,
                        (e ->> 'dir')::float8];
  end loop;
  if wm is not null then
    gx0 := (wm ->> 'x')::float8 - (wm ->> 'w')::float8 * cos((wm ->> 'rot')::float8);
    gz0 := (wm ->> 'z')::float8 + (wm ->> 'w')::float8 * sin((wm ->> 'rot')::float8);
    gex := 2 * (wm ->> 'w')::float8 * cos((wm ->> 'rot')::float8);
    gez := -2 * (wm ->> 'w')::float8 * sin((wm ->> 'rot')::float8);
    gl2 := gex * gex + gez * gez;
  end if;
  path := jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));

  while t < 12 loop
    n := n + 1;
    t := n * dt;
    fr := 1; ax := 0; az := 0;
    for i in 0 .. coalesce(array_length(sand, 1), 0) / 4 - 1 loop
      if px >= sand[i * 4 + 1] and px <= sand[i * 4 + 3] and pz >= sand[i * 4 + 2] and pz <= sand[i * 4 + 4] then fr := 3.5; end if;
    end loop;
    for i in 0 .. coalesce(array_length(slope, 1), 0) / 6 - 1 loop
      if px >= slope[i * 6 + 1] and px <= slope[i * 6 + 3] and pz >= slope[i * 6 + 2] and pz <= slope[i * 6 + 4] then
        ax := ax + slope[i * 6 + 5]; az := az + slope[i * 6 + 6];
      end if;
    end loop;
    vx := vx + ax * dt; vz := vz + az * dt;
    px := px + vx * dt; pz := pz + vz * dt;
    sp := sqrt(vx * vx + vz * vz);
    ns := greatest(0, sp - (0.9 + sp * 0.35) * fr * dt);
    if sp > 0 then vx := vx * ns / sp; vz := vz * ns / sp; end if;

    -- The windmill's gate is shut while a blade hangs across it.
    shut := false;
    if wm is not null then
      a := p_phase * 2 * pi() + 1.6 * t;
      a := a - floor(a / half_pi) * half_pi;
      shut := a < 0.32 or a > half_pi - 0.32;
    end if;
    for i in 1 .. nw + case when shut then 1 else 0 end loop
      if i <= nw then
        k := greatest(0, least(1, ((px - wx0[i]) * wex[i] + (pz - wz0[i]) * wez[i]) / wl2[i]));
        dx := px - (wx0[i] + wex[i] * k); dz := pz - (wz0[i] + wez[i] * k);
      else
        k := greatest(0, least(1, ((px - gx0) * gex + (pz - gz0) * gez) / gl2));
        dx := px - (gx0 + gex * k); dz := pz - (gz0 + gez * k);
      end if;
      d := sqrt(dx * dx + dz * dz);
      if d < r_ball + rail and d > 0 then
        nx := dx / d; nz := dz / d;
        px := px + nx * (r_ball + rail - d); pz := pz + nz * (r_ball + rail - d);
        vn := vx * nx + vz * nz;
        if vn < 0 then
          vx := vx - 1.75 * vn * nx; vz := vz - 1.75 * vn * nz;
          if vn < -1 then ev := ev || jsonb_build_object('i', npts, 'k', 'wall'); last_k := 'wall'; end if;
        end if;
      end if;
    end loop;
    for i in 1 .. coalesce(array_length(bx, 1), 0) loop
      dx := px - bx[i]; dz := pz - bz[i]; d := sqrt(dx * dx + dz * dz);
      if d < br[i] + r_ball and d > 0 then
        nx := dx / d; nz := dz / d;
        px := bx[i] + nx * (br[i] + r_ball); pz := bz[i] + nz * (br[i] + r_ball);
        vn := vx * nx + vz * nz;
        if vn < 0 then
          vx := vx - 2.05 * vn * nx; vz := vz - 2.05 * vn * nz;
          if vn < -1 then ev := ev || jsonb_build_object('i', npts, 'k', 'bumper'); last_k := 'bumper'; end if;
        end if;
      end if;
    end loop;
    for i in 0 .. coalesce(array_length(tun, 1), 0) / 5 - 1 loop
      if sqrt((px - tun[i * 5 + 1]) ^ 2 + (pz - tun[i * 5 + 2]) ^ 2) < 0.42 then
        sp := greatest(2.5, sqrt(vx * vx + vz * vz) * 0.9);
        px := tun[i * 5 + 3]; pz := tun[i * 5 + 4];
        vx := sin(tun[i * 5 + 5]) * sp; vz := cos(tun[i * 5 + 5]) * sp;
        ev := ev || jsonb_build_object('i', npts, 'k', 'tunnel'); last_k := 'tunnel';
      end if;
    end loop;
    wet := false;
    for i in 0 .. coalesce(array_length(water, 1), 0) / 4 - 1 loop
      if px >= water[i * 4 + 1] and px <= water[i * 4 + 3] and pz >= water[i * 4 + 2] and pz <= water[i * 4 + 4] then wet := true; end if;
    end loop;
    if wet then
      v_outcome := 'water';
      exit;
    end if;
    cd := sqrt((px - cupx) ^ 2 + (pz - cupz) ^ 2);
    sp := sqrt(vx * vx + vz * vz);
    if cd < 0.32 and sp < 2.8 then
      v_outcome := 'holed';
      px := cupx; pz := cupz;
      exit;
    end if;
    if cd < 0.32 then
      vx := vx * 0.85; vz := vz * 0.85;
      if last_k <> 'lip' then ev := ev || jsonb_build_object('i', npts, 'k', 'lip'); last_k := 'lip'; end if;
    end if;
    if sp < 0.06 and sqrt(ax * ax + az * az) <= 0.9 * fr then
      exit;
    end if;
    if n % 6 = 0 then
      path := path || jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));
      npts := npts + 1;
    end if;
  end loop;
  path := path || jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));
  return jsonb_build_object('path', path, 'events', ev, 'outcome', v_outcome,
    'end', jsonb_build_array(round(px::numeric, 3), round(pz::numeric, 3)), 't', round(t::numeric, 2));
end;
$$;
revoke execute on function public.putt_sim(jsonb, float8, float8, float8, float8, float8) from public, anon, authenticated;


-- ── A person's day ──

-- How many holes may be started today: the first is free, every per_hole
-- Move points opens another; 3 at most unless the game is Unlimited.
create or replace function public.putt_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, per_hole int, unlimited boolean, started_today int, open_today int, next_hole_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  g public.putt_games%rowtype;
begin
  select * into g from public.putt_games x where x.challenge_id = p_challenge;
  points := public.game_steps(p_challenge, p_user, p_day);
  per_hole := coalesce(g.per_hole, 2000);
  unlimited := coalesce(g.unlimited, false);
  select count(*)::int into started_today from public.putt_cards c
    where c.challenge_id = p_challenge and c.user_id = p_user and c.day = p_day;
  open_today := 1 + points / per_hole;
  if not unlimited then
    open_today := least(3, open_today);
  end if;
  next_hole_at := case when unlimited or open_today < 3 then open_today * per_hole end;
  return next;
end;
$$;
revoke execute on function public.putt_allow(uuid, uuid, date) from public, anon, authenticated;

-- The hole being played: the started one not finished, else the next to
-- start (null when all 18 are done).
create or replace function public.putt_current(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select min(c.hole_no) from public.putt_cards c where c.challenge_id = p_challenge and c.user_id = p_user and not c.done),
    (select case when count(*) >= 18 then null else count(*)::int + 1 end from public.putt_cards c
      where c.challenge_id = p_challenge and c.user_id = p_user and c.done));
$$;
revoke execute on function public.putt_current(uuid, uuid) from public, anon, authenticated;

create or replace function public.putt_over(c public.challenges)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select c.score_settled_at is not null or now() >= c.ends_at;
$$;
revoke execute on function public.putt_over(public.challenges) from public, anon, authenticated;

create or replace function public.putt_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_done int;
  v_strokes int;
  v_par int;
  v_aces int;
  v_old int;
begin
  select count(*), coalesce(sum(c.strokes), 0), coalesce(sum((public.putt_hole(c.hole_no) ->> 'par')::int), 0),
         count(*) filter (where c.strokes = 1 and not c.picked_up)
    into v_done, v_strokes, v_par, v_aces
    from public.putt_cards c where c.challenge_id = p_challenge and c.user_id = p_user and c.done;
  select p.holes_done into v_old from public.putt_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  update public.putt_players p set
      holes_done = v_done, strokes = v_strokes, par_done = v_par, aces = v_aces,
      putts = (select count(*) from public.putt_strokes s where s.challenge_id = p_challenge and s.user_id = p_user),
      final_strokes = v_strokes + 6 * (18 - v_done),
      last_score_at = case when v_done > coalesce(v_old, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.putt_refresh(uuid, uuid) from public, anon, authenticated;

-- The order: to par over the holes finished, then more holes, then who got
-- there first. Once it's over, every hole not finished counts 6, so it's
-- to par over all 18.
create or replace function public.putt_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, to_par integer, holes integer)
language sql
stable
security definer set search_path = public
as $$
  with c as (select x.* from public.challenges x where x.id = p_challenge),
  s as (
    select p.user_id, p.holes_done, p.last_score_at,
      case when public.putt_over(c) then p.final_strokes - public.putt_par() else p.strokes - p.par_done end as to_par,
      case when public.putt_over(c) then 0 else -p.holes_done end as more
    from public.putt_players p, c
    where p.challenge_id = p_challenge and p.holes_done > 0
  )
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.to_par, z.holes_done
  from (
    select s.user_id, s.to_par, s.holes_done,
      (rank() over (order by s.to_par, s.more))::int as pos,
      (row_number() over (order by s.to_par, s.more, s.last_score_at asc nulls last, s.user_id))::int as idx
    from s
  ) z;
$$;
revoke execute on function public.putt_positions(uuid) from public, anon, authenticated;

create or replace function public.putt_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.putt_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Putt-Putt to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Putt-Putt hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Putt-Putt is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.putt_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.putt_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('puttputt', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.putt_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing, an admin sets Unlimited (off: 3 holes a day),
-- the Move points a hole (2,000) and the prizes:
-- {"places":[1st,2nd,3rd],"top10":n,"ace":n}. It also sets the game to
-- count Move points (every new game does).
create or replace function public.putt_setup_global(p_challenge uuid, p_unlimited boolean default false, p_prizes jsonb default null,
                                                    p_per_hole int default 2000)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100,"ace":25}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Putt-Putt.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'puttputt' or not c.is_global then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  if exists (select 1 from public.putt_games g where g.challenge_id = p_challenge) then
    raise exception 'This Putt-Putt is already set up.';
  end if;
  if not coalesce(p_unlimited, false) and c.duration_days < 6 then
    raise exception 'At 3 holes a day, the 18 holes take 6 days: make it longer or turn on Unlimited.';
  end if;
  if p_per_hole is null or p_per_hole not between 100 and 50000 then
    raise exception 'A hole opens every 100 to 50,000 Move points.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x
    union all select pz -> 'top10' union all select pz -> 'ace' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.putt_games (challenge_id, unlimited, per_hole, prizes) values (p_challenge, coalesce(p_unlimited, false), p_per_hole, pz);
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.putt_setup_global(uuid, boolean, jsonb, int) from public, anon;
grant execute on function public.putt_setup_global(uuid, boolean, jsonb, int) to authenticated;

create or replace function public.putt_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'puttputt')
     and not exists (select 1 from public.putt_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Putt-Putt isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.putt_before_join() from public, anon, authenticated;

drop trigger if exists putt_before_join on public.challenge_participants;
create trigger putt_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.putt_before_join();

create or replace function public.putt_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'puttputt' then
    insert into public.putt_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.putt_after_join() from public, anon, authenticated;

drop trigger if exists putt_after_join on public.challenge_participants;
create trigger putt_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.putt_after_join();


-- ── The state of play for the caller ──

-- The hole being played comes whole (its outline, rails, bumpers...), so
-- the app draws whatever the server has; the card lists all 18.
create or replace function public.putt_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.putt_games%rowtype;
  p public.putt_players%rowtype;
  a record;
  cur int;
  card public.putt_cards%rowtype;
  h jsonb;
  today date;
  raw_day int;
  v_rank int;
  v_can boolean;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'puttputt' then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  select * into g from public.putt_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Putt-Putt isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.putt_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  select * into a from public.putt_allow(p_challenge, me, today);
  cur := public.putt_current(p_challenge, me);
  if cur is not null then
    select * into card from public.putt_cards x where x.challenge_id = p_challenge and x.user_id = me and x.hole_no = cur;
    h := public.putt_hole(cur);
  end if;
  -- The hole can be played now: it's started, or one of today's is left.
  v_can := cur is not null and (card.hole_no is not null or a.started_today < a.open_today);
  select x.pos into v_rank from public.putt_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', now() >= c.starts_at and raw_day >= 1,
    'over', c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days,
    'counts', c.counts,
    'unlimited', a.unlimited,
    'per_hole', a.per_hole,
    'points', a.points,
    'started_today', a.started_today,
    'open_today', a.open_today,
    'next_hole_at', a.next_hole_at,
    'current', cur,
    'can_play', v_can,
    'hole', h,
    'ball', case when cur is null then null
                 when card.hole_no is not null then jsonb_build_array(card.x, card.z) else h -> 'tee' end,
    'strokes', coalesce(card.strokes, 0),
    'card', (select jsonb_agg(jsonb_build_object(
                'n', (hh ->> 'n')::int, 'name', hh ->> 'name', 'par', (hh ->> 'par')::int, 'theme', hh ->> 'theme',
                'strokes', k.strokes, 'done', coalesce(k.done, false), 'picked_up', coalesce(k.picked_up, false))
              order by (hh ->> 'n')::int)
             from jsonb_array_elements(public.putt_course()) hh
             left join public.putt_cards k on k.challenge_id = p_challenge and k.user_id = me and k.hole_no = (hh ->> 'n')::int),
    'par', public.putt_par(),
    'holes_done', coalesce(p.holes_done, 0),
    'total', coalesce(p.strokes, 0),
    'to_par', coalesce(p.strokes - p.par_done, 0),
    'aces', coalesce(p.aces, 0),
    'rank', v_rank,
    'players', (select count(*) from public.putt_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'reason', public.putt_reason(p_challenge, me));
end;
$$;
revoke execute on function public.putt_state(uuid, int) from public, anon;
grant execute on function public.putt_state(uuid, int) to authenticated;


-- ── A putt ──

-- Starts the hole if it isn't started (using one of today's), rolls the
-- ball and scores it.
create or replace function public.putt_take(p_challenge uuid, p_me uuid, out v_hole int, out v_card public.putt_cards)
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  a record;
  today date;
  v_reason text;
  v_word text;
  h jsonb;
begin
  select * into c from public.challenges where id = p_challenge;
  perform 1 from public.putt_players x where x.challenge_id = p_challenge and x.user_id = p_me for update;
  v_reason := public.putt_reason(p_challenge, p_me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  v_hole := public.putt_current(p_challenge, p_me);
  if v_hole is null then
    raise exception 'That''s all 18 holes.';
  end if;
  select * into v_card from public.putt_cards x where x.challenge_id = p_challenge and x.user_id = p_me and x.hole_no = v_hole;
  if v_card.hole_no is null then
    today := public.soccer_today(p_me);
    select * into a from public.putt_allow(p_challenge, p_me, today);
    if a.started_today >= a.open_today then
      if not a.unlimited and a.open_today >= 3 then
        raise exception 'That''s 3 holes today. Hole % is tomorrow.', v_hole;
      end if;
      v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
      raise exception 'Hole % opens at %.', v_hole, to_char(a.open_today * a.per_hole, 'FM999,999') || v_word;
    end if;
    h := public.putt_hole(v_hole);
    insert into public.putt_cards (challenge_id, user_id, hole_no, day, x, z)
      values (p_challenge, p_me, v_hole, today, (h -> 'tee' ->> 0)::numeric, (h -> 'tee' ->> 1)::numeric)
      returning * into v_card;
  end if;
end;
$$;
revoke execute on function public.putt_take(uuid, uuid) from public, anon, authenticated;

create or replace function public.putt_stroke(p_challenge uuid, p_angle numeric, p_power int, p_phase numeric default 0)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  g public.putt_games%rowtype;
  t record;
  h jsonb;
  r jsonb;
  v_power int := greatest(1, least(100, coalesce(p_power, 50)));
  v_angle float8 := coalesce(p_angle, 0)::float8;
  v_phase float8 := greatest(0, least(1, coalesce(p_phase, 0)))::float8;
  v_out text;
  v_strokes int;
  v_done boolean;
  v_picked boolean := false;
  nx numeric;
  nz numeric;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into g from public.putt_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  if v_angle not between -10 and 10 then
    raise exception 'Aim somewhere on the course.';
  end if;
  select * into t from public.putt_take(p_challenge, me);
  h := public.putt_hole(t.v_hole);
  r := public.putt_sim(h, (t.v_card).x::float8, (t.v_card).z::float8, v_angle, v_power, v_phase);
  v_out := r ->> 'outcome';
  -- Water: a stroke for the putt and one more, and the ball goes back.
  v_strokes := (t.v_card).strokes + case when v_out = 'water' then 2 else 1 end;
  if v_out = 'water' then
    nx := (t.v_card).x; nz := (t.v_card).z;
  else
    nx := (r -> 'end' ->> 0)::numeric; nz := (r -> 'end' ->> 1)::numeric;
  end if;
  v_done := v_out = 'holed';
  -- Six is the most on a hole.
  if not v_done and v_strokes >= 6 then
    v_done := true; v_picked := true; v_strokes := 6;
  end if;
  if v_out = 'holed' then
    v_strokes := least(v_strokes, 6);
  end if;
  insert into public.putt_strokes (challenge_id, user_id, hole_no, stroke_no, day, kind, x0, z0, angle, power, phase, outcome, x1, z1)
    values (p_challenge, me, t.v_hole, (t.v_card).strokes + 1, public.soccer_today(me), 'putt', (t.v_card).x, (t.v_card).z,
            round(v_angle::numeric, 4), v_power, round(v_phase::numeric, 4), v_out, nx, nz);
  update public.putt_cards k set strokes = v_strokes, x = nx, z = nz, done = v_done, picked_up = v_picked,
      done_at = case when v_done then now() end
    where k.challenge_id = p_challenge and k.user_id = me and k.hole_no = t.v_hole;
  perform public.putt_refresh(p_challenge, me);

  return jsonb_build_object('hole', t.v_hole, 'stroke', (t.v_card).strokes + 1, 'strokes', v_strokes,
    'outcome', v_out, 'done', v_done, 'picked_up', v_picked, 'ace', v_out = 'holed' and v_strokes = 1,
    'par', (h ->> 'par')::int, 'ball', jsonb_build_array(nx, nz),
    'path', r -> 'path', 'events', r -> 'events', 't', r -> 't',
    'state', public.putt_state(p_challenge, null));
end;
$$;
revoke execute on function public.putt_stroke(uuid, numeric, int, numeric) from public, anon;
grant execute on function public.putt_stroke(uuid, numeric, int, numeric) to authenticated;

-- Back to the tee: +1, for a ball in a spot you can't putt out of.
create or replace function public.putt_drop(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  t record;
  h jsonb;
  v_strokes int;
  v_picked boolean;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.putt_games g where g.challenge_id = p_challenge) then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  select * into t from public.putt_take(p_challenge, me);
  if (t.v_card).strokes = 0 then
    raise exception 'The ball is on the tee.';
  end if;
  h := public.putt_hole(t.v_hole);
  v_strokes := least(6, (t.v_card).strokes + 1);
  v_picked := v_strokes >= 6;
  insert into public.putt_strokes (challenge_id, user_id, hole_no, stroke_no, day, kind, x0, z0, outcome, x1, z1)
    values (p_challenge, me, t.v_hole, (t.v_card).strokes + 1, public.soccer_today(me), 'drop', (t.v_card).x, (t.v_card).z, 'drop',
            (h -> 'tee' ->> 0)::numeric, (h -> 'tee' ->> 1)::numeric);
  update public.putt_cards k set strokes = v_strokes, x = (h -> 'tee' ->> 0)::numeric, z = (h -> 'tee' ->> 1)::numeric,
      done = v_picked, picked_up = v_picked, done_at = case when v_picked then now() end
    where k.challenge_id = p_challenge and k.user_id = me and k.hole_no = t.v_hole;
  perform public.putt_refresh(p_challenge, me);
  return jsonb_build_object('hole', t.v_hole, 'strokes', v_strokes, 'done', v_picked, 'picked_up', v_picked,
    'state', public.putt_state(p_challenge, null));
end;
$$;
revoke execute on function public.putt_drop(uuid) from public, anon;
grant execute on function public.putt_drop(uuid) to authenticated;


-- ── The leaderboard ──

create or replace function public.putt_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.putt_games%rowtype;
  me_row public.putt_players%rowtype;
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
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.putt_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'puttputt' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when public.putt_over(c) or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.putt_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.putt_positions(p_challenge);

  select * into me_row from public.putt_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.putt_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'to_par', coalesce(mine.to_par, 0),
      'holes', me_row.holes_done, 'strokes', me_row.strokes, 'aces', me_row.aces);
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.putt_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.putt_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.putt_positions(p_challenge)),
  base as (
    select p.user_id, p.holes_done, p.strokes, p.aces, o.pos, o.idx, o.tied, o.to_par
    from public.putt_players p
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
      'to_par', b.to_par, 'holes', b.holes_done, 'strokes', b.strokes, 'aces', b.aces,
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.putt_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'to_par', x.to_par, 'holes', x.holes,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.putt_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.putt_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'ace_bones', me_row.ace_bones,
        'total', me_row.place_bones + me_row.ace_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'unlimited', g.unlimited, 'per_hole', g.per_hole, 'par', public.putt_par(),
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'aces_total', (select coalesce(sum(p.aces), 0) from public.putt_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.putt_board(uuid, text) from public, anon;
grant execute on function public.putt_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.putt_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.putt_games%rowtype;
  r record;
  v_total int;
  v_ace int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.putt_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.putt_games set paid_at = now() where challenge_id = p_challenge;
  v_ace := coalesce((g.prizes ->> 'ace')::int, 0);

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.putt_positions(p_challenge) x
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.putt_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;
  update public.putt_players p set ace_bones = p.aces * v_ace where p.challenge_id = p_challenge;

  for r in
    select p.* from public.putt_players p where p.challenge_id = p_challenge and p.holes_done > 0
  loop
    v_total := r.place_bones + r.ace_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.putt_notify(p_challenge, r.user_id, c.name,
      'Putt-Putt is over: ' || case when r.place is null then 'you shot ' || r.final_strokes else '#' || r.place || ', ' || r.final_strokes || ' strokes' end
      || case when r.aces > 0 then ' and ' || r.aces || case when r.aces = 1 then ' hole in one' else ' holes in one' end else '' end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.putt_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Putt-Putt ──

-- How many tried it and play now, and how: holes, putts, aces, water,
-- back to the tee, picked up, holes opened with Move points, and each
-- hole's average against its par (the hardest stands out).
create or replace function public.admin_putt_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'games_live', (select count(*) from public.putt_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.putt_games),
    'unlimited_games', (select count(*) from public.putt_games g where g.unlimited),
    'players', (select count(*) from public.putt_players),
    'played_ever', (select count(*) from public.putt_players p where p.putts > 0),
    'players_7d', (select count(distinct s.user_id) from public.putt_strokes s where s.at > now() - interval '7 days'),
    'putts_7d', (select count(*) from public.putt_strokes s where s.at > now() - interval '7 days' and s.kind = 'putt'),
    'holes_7d', (select count(*) from public.putt_cards k where k.done_at > now() - interval '7 days'),
    'all18', (select count(*) from public.putt_players p where p.holes_done = 18),
    'aces_7d', (select count(*) from public.putt_cards k where k.done_at > now() - interval '7 days' and k.strokes = 1 and not k.picked_up),
    'water_7d', (select count(*) from public.putt_strokes s where s.at > now() - interval '7 days' and s.outcome = 'water'),
    'drops_7d', (select count(*) from public.putt_strokes s where s.at > now() - interval '7 days' and s.kind = 'drop'),
    'picked_up_7d', (select count(*) from public.putt_cards k where k.done_at > now() - interval '7 days' and k.picked_up),
    -- Holes past the day's first: opened by Move points.
    'move_holes_7d', (select count(*) from (
        select k.hole_no, row_number() over (partition by k.challenge_id, k.user_id, k.day order by k.started_at) as nth
        from public.putt_cards k where k.started_at > now() - interval '7 days') z where z.nth > 1),
    'holes', (select coalesce(jsonb_agg(jsonb_build_object(
        'n', (hh ->> 'n')::int, 'name', hh ->> 'name', 'par', (hh ->> 'par')::int,
        'played', (select count(*) from public.putt_cards k where k.hole_no = (hh ->> 'n')::int and k.done),
        'avg', (select round(avg(k.strokes), 2) from public.putt_cards k where k.hole_no = (hh ->> 'n')::int and k.done),
        'aces', (select count(*) from public.putt_cards k where k.hole_no = (hh ->> 'n')::int and k.done and k.strokes = 1 and not k.picked_up))
      order by (hh ->> 'n')::int), '[]'::jsonb) from jsonb_array_elements(public.putt_course()) hh),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.ace_bones), 0) from public.putt_players p));
end;
$$;
revoke execute on function public.admin_putt_overview() from public, anon;
grant execute on function public.admin_putt_overview() to authenticated;


-- ── The shared definitions again, now with Putt-Putt ──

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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll or Putt-Putt.';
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
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.at <= j.joined_at + interval '3 days');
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
