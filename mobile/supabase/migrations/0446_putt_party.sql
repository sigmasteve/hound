-- Hound: Putt-Putt's Party course (Steve, Dec 2026: "I like how Putt-shack
-- does its holes, where there is mini games or something special within a
-- hole"; then "Party course should be the option like Extreme and half the
-- holes should be novelty items ... A tube ace should pay the same", "For
-- global, sponsors should be on each hole. With maybe do-over by clicking
-- their link (twice in an 18 hole)", "Let's keep it 18 holes only", "One
-- sponsor does all"; mock-up PS1-PS7 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
--   the course    Create's Course: Classic or Party (putt_games.party, set by
--                 putt_set_party right after it's made, before anyone else
--                 putts). Party swaps every other hole (2, 4 ... 18) for a
--                 novelty hole of the same theme and par, so it's still par
--                 51 and the board is unchanged: putt_party_course(),
--                 read through putt_course_of / putt_hole_of.
--   the novelties (each checked with a search over aims and strengths: every
--                 one can be holed in its par, most can be aced)
--                 2  Doghouse Doors: three doghouse doors through a wall, each
--                    a tunnel out to a different spot, one near the cup.
--                 4  The Goalie: a hound slides across in front of the cup
--                    and back (movers), timed like the windmill.
--                 6  Hydrant: a spray across the felt, on half the time
--                    (a slope with duty and off).
--                 8  Water Bowls: up the ramp (a jump) over the pool into dog
--                    bowls; the bowl you land in is your score: the back row
--                    1, the middle 2, the front 3 (bowls, add).
--                 10 Ski Jump: off the jump over the creek.
--                 12 Bone Tube: a tube in the rail; roll it in gently
--                    (under 2.6 m/s) and it drops: a hole in one.
--                 14 Leash Belt: a belt carries the ball sideways (a slope).
--                 16 Pin Alley: through the pins to the cup.
--                 18 Pinball Alley: kicker bumpers (a 4th number, more bounce
--                    than a post) and a secret passage (a tunnel).
--   the clock     The windmill's phase (0-1 of its 3.93 s turn, sent with the
--                 putt) is the hole's clock: the goalie and the hydrant run on
--                 the same turn, so the server sees what the phone showed.
--   a do-over     In a Global with a sponsor link: after a putt that didn't
--                 drop, visit the sponsor and take it again (putt_redo): the
--                 ball goes back and the stroke (and water's penalty) come
--                 off. 2 a course (putt_config.redos), never after the putt
--                 that picks it up at 6. The phone shows the sponsor on every
--                 hole (putt_state's sponsor) and counts the tap.
--   old phones    A Party game's putt needs this build's app (putt_stroke's
--                 p_v 2), which draws the new pieces.
--
-- Run this once, after 0445, in the SQL Editor.

alter table public.putt_games add column if not exists party boolean not null default false;
alter table public.putt_players add column if not exists redos integer not null default 0;
alter table public.putt_strokes add column if not exists via text;
alter table public.putt_strokes add column if not exists jumped boolean not null default false;
alter table public.putt_strokes add column if not exists redone boolean not null default false;

create table if not exists public.putt_config (
  id boolean primary key default true check (id),
  redos integer not null default 2 check (redos between 0 and 18),
  updated_at timestamptz not null default now()
);
insert into public.putt_config (id) values (true) on conflict do nothing;
alter table public.putt_config enable row level security;
revoke all on public.putt_config from anon, authenticated;


-- ── The Party course ──

-- The nine novelty holes, as the Classic course's, plus: movers [{a, b, r,
-- off}] (slides from a to b and back each turn), slopes' duty and off (on
-- for that share of each turn), tubes [{at, hi}], bowls [{x, z, r, add}]
-- (in a bowl the hole is over: add more strokes; a bowl hole has no cup to
-- drop in, its cup is only where the flag stands), jumps [{r, min}] (at min
-- m/s or more, the ball flies 0.11 s for each m/s), a bumper's 4th number
-- (how much it kicks back: a post is 2.05), and novelty (what the app shows).
create or replace function public.putt_party_holes()
returns jsonb
language sql
immutable
as $$
  select $party$
  [
    {"n":2,"name":"Doghouse Doors","theme":"yard","par":3,"novelty":"doors","tee":[0,1.5],"cup":[1.6,15.6],"outline":[[-4,0],[4,0],[4,18],[-4,18]],"walls":[[[-4,9],[4,9]]],"tunnels":[{"in":[-2.6,8.35],"out":[0.6,12.4],"dir":0.55},{"in":[0,8.35],"out":[-3,10.2],"dir":-0.3},{"in":[2.6,8.35],"out":[3.2,10.2],"dir":0.15}],"props":[{"k":"door","x":-2.6,"z":9},{"k":"door","x":0,"z":9},{"k":"door","x":2.6,"z":9}],"path":[[0,8]]},
    {"n":4,"name":"The Goalie","theme":"park","par":2,"novelty":"goalie","tee":[0,1.5],"cup":[0.8,16.2],"outline":[[-2,0],[2,0],[2,18],[-2,18]],"movers":[{"a":[-1.3,13.4],"b":[1.3,13.4],"r":0.42,"off":0}],"bumpers":[[-1.1,6,0.34]],"props":[{"k":"net","x":0.8,"z":17.3}]},
    {"n":6,"name":"Hydrant","theme":"park","par":3,"novelty":"hydrant","tee":[0,1.5],"cup":[-1.2,17.6],"outline":[[-2.5,0],[2.5,0],[2.5,20],[-2.5,20]],"slopes":[{"r":[-2.5,8,2.5,11],"a":[3.4,0],"duty":0.5,"off":0}],"bumpers":[[1.1,14.2,0.38]],"props":[{"k":"hydrant","x":-3.1,"z":9.5}]},
    {"n":8,"name":"Water Bowls","theme":"beach","par":3,"novelty":"bowls","tee":[0,1.5],"cup":[0,16.2],"outline":[[-3.5,0],[3.5,0],[3.5,18],[-3.5,18]],"jumps":[{"r":[-1.2,7.4,1.2,8.4],"min":4}],"water":[[-3.5,8.4,3.5,10.8]],"bowls":[{"x":-1.5,"z":16.2,"r":0.5,"add":0},{"x":0,"z":16.2,"r":0.5,"add":0},{"x":1.5,"z":16.2,"r":0.5,"add":0},{"x":-1.6,"z":14.2,"r":0.5,"add":1},{"x":0,"z":14.2,"r":0.5,"add":1},{"x":1.6,"z":14.2,"r":0.5,"add":1},{"x":-0.8,"z":12.4,"r":0.5,"add":2},{"x":0.8,"z":12.4,"r":0.5,"add":2}],"props":[{"k":"ramp","x":0,"z":7.9}],"path":[[0,8]]},
    {"n":10,"name":"Ski Jump","theme":"snow","par":2,"novelty":"jump","tee":[0,1.5],"cup":[0.8,16.4],"outline":[[-2,0],[2,0],[2,20],[-2,20]],"jumps":[{"r":[-2,7,2,8],"min":5}],"water":[[-2,8,2,11]],"props":[{"k":"ramp","x":0,"z":7.5}]},
    {"n":12,"name":"Bone Tube","theme":"snow","par":3,"novelty":"tube","tee":[0,1.5],"cup":[-1.2,18.2],"outline":[[-2.5,0],[2.5,0],[2.5,20],[-2.5,20]],"tubes":[{"at":[2.05,11],"hi":2.6}],"bumpers":[[-0.4,13.5,0.45],[-1.9,15.4,0.4],[0.2,16.6,0.4]],"props":[{"k":"tube","x":2.05,"z":11},{"k":"snowmen"}]},
    {"n":14,"name":"Leash Belt","theme":"farm","par":3,"novelty":"belt","tee":[0,1.5],"cup":[2,15.6],"outline":[[-3,0],[3,0],[3,18],[-3,18]],"slopes":[{"r":[-3,7,3,10],"a":[-2.6,0],"belt":true}],"bumpers":[[0.6,12.8,0.4]],"props":[{"k":"belt","x":0,"z":8.5}]},
    {"n":16,"name":"Pin Alley","theme":"kennel","par":3,"novelty":"pins","tee":[0,1.5],"cup":[0.6,18],"outline":[[-2.5,0],[2.5,0],[2.5,20],[-2.5,20]],"bumpers":[[0,12,0.18],[-0.45,12.8,0.18],[0.45,12.8,0.18],[-0.9,13.6,0.18],[0,13.6,0.18],[0.9,13.6,0.18],[-1.35,14.4,0.18],[-0.45,14.4,0.18],[0.45,14.4,0.18],[1.35,14.4,0.18]],"props":[{"k":"pins"}]},
    {"n":18,"name":"Pinball Alley","theme":"kennel","par":3,"novelty":"pinball","tee":[0,1.5],"cup":[0.8,19.6],"outline":[[-3,0],[3,0],[3,22],[-3,22]],"walls":[[[1.9,3],[1.9,7]]],"bumpers":[[-1.2,8.4,0.4,2.6],[1.2,8.4,0.4,2.6],[0,11.2,0.4,2.6],[-1.5,14,0.4,2.6],[1.5,14,0.4,2.6]],"tunnels":[{"in":[2.45,6.4],"out":[-0.6,17.2],"dir":0.45}],"props":[{"k":"pinball"}],"path":[[0,10]]}
  ]

  $party$::jsonb;
$$;
revoke execute on function public.putt_party_holes() from public, anon;
grant execute on function public.putt_party_holes() to authenticated;

create or replace function public.putt_party_course()
returns jsonb
language sql
immutable
as $$
  select jsonb_agg(coalesce(
      (select p from jsonb_array_elements(public.putt_party_holes()) p where (p ->> 'n')::int = (h ->> 'n')::int), h)
    order by (h ->> 'n')::int)
  from jsonb_array_elements(public.putt_course()) h;
$$;
revoke execute on function public.putt_party_course() from public, anon;
grant execute on function public.putt_party_course() to authenticated;

create or replace function public.putt_course_of(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when coalesce((select g.party from public.putt_games g where g.challenge_id = p_challenge), false)
              then public.putt_party_course() else public.putt_course() end;
$$;
revoke execute on function public.putt_course_of(uuid) from public, anon, authenticated;

create or replace function public.putt_hole_of(p_challenge uuid, p_no int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select public.putt_course_of(p_challenge) -> (p_no - 1);
$$;
revoke execute on function public.putt_hole_of(uuid, int) from public, anon, authenticated;

-- Right after it's made: Party or Classic. An admin for a Global, else
-- whoever made it; before anyone else has putted (a Global: anyone).
create or replace function public.putt_set_party(p_challenge uuid, p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  me uuid := auth.uid();
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'puttputt' then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  if c.is_global then
    if not exists (select 1 from public.profiles p where p.id = me and p.is_admin) then
      raise exception 'Only an admin can change a Global''s course.';
    end if;
    if exists (select 1 from public.putt_strokes s where s.challenge_id = p_challenge) then
      raise exception 'Someone has already putted: it''s too late to change the course.';
    end if;
  else
    if c.created_by is distinct from me then
      raise exception 'Only whoever made this Putt-Putt can change its course.';
    end if;
    if exists (select 1 from public.putt_strokes s where s.challenge_id = p_challenge and s.user_id <> c.created_by) then
      raise exception 'Someone has already putted: it''s too late to change the course.';
    end if;
  end if;
  if not exists (select 1 from public.putt_games g where g.challenge_id = p_challenge) then
    raise exception 'This Putt-Putt isn''t set up yet.';
  end if;
  update public.putt_games set party = coalesce(p_on, false) where challenge_id = p_challenge;
end;
$$;
revoke execute on function public.putt_set_party(uuid, boolean) from public, anon;
grant execute on function public.putt_set_party(uuid, boolean) to authenticated;


-- ── How a putt rolls, with the novelties ──

-- 0331's, unchanged for every Classic hole (test 206 holds it), plus the
-- pieces above. Its answer adds via ('tube' or 'bowl' when it dropped that
-- way), add (a bowl's extra strokes) and jumped. Events add tube, tube_out,
-- bowl, bowl_out, jump, land, goalie and kick.
create or replace function public.putt_sim(h jsonb, p_x float8, p_z float8, p_angle float8, p_power float8, p_phase float8)
returns jsonb
language plpgsql
immutable
as $$
declare
  r_ball constant float8 := 0.22;
  rail constant float8 := 0.1;
  dt constant float8 := 1.0 / 120;
  cycle constant float8 := 2 * pi() / 1.6;
  wx0 float8[] := '{}'; wz0 float8[] := '{}'; wex float8[] := '{}'; wez float8[] := '{}'; wl2 float8[] := '{}';
  nw int;
  bx float8[] := '{}'; bz float8[] := '{}'; br float8[] := '{}'; bk float8[] := '{}';
  sand float8[] := '{}'; water float8[] := '{}'; slope float8[] := '{}';
  tun float8[] := '{}';
  mv float8[] := '{}';
  tube float8[] := '{}';
  bowl float8[] := '{}';
  jump float8[] := '{}';
  o jsonb;
  e jsonb;
  i int;
  n int := 0;
  t float8 := 0;
  tau float8;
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
  u float8;
  f float8;
  df float8;
  mx float8;
  mz float8;
  mvx float8;
  mvz float8;
  air float8 := 0;
  shut boolean;
  wet boolean;
  hit boolean;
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
  v_via text;
  v_add int;
  v_jumped boolean := false;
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
    bk := bk || coalesce((e ->> 3)::float8, 2.05);
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'sand', '[]')) x loop
    sand := sand || array[(e ->> 0)::float8, (e ->> 1)::float8, (e ->> 2)::float8, (e ->> 3)::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'water', '[]')) x loop
    water := water || array[(e ->> 0)::float8, (e ->> 1)::float8, (e ->> 2)::float8, (e ->> 3)::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'slopes', '[]')) x loop
    slope := slope || array[(e -> 'r' ->> 0)::float8, (e -> 'r' ->> 1)::float8, (e -> 'r' ->> 2)::float8, (e -> 'r' ->> 3)::float8,
                            (e -> 'a' ->> 0)::float8, (e -> 'a' ->> 1)::float8,
                            coalesce((e ->> 'duty')::float8, 1), coalesce((e ->> 'off')::float8, 0)];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'tunnels', '[]')) x loop
    tun := tun || array[(e -> 'in' ->> 0)::float8, (e -> 'in' ->> 1)::float8, (e -> 'out' ->> 0)::float8, (e -> 'out' ->> 1)::float8,
                        (e ->> 'dir')::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'movers', '[]')) x loop
    mv := mv || array[(e -> 'a' ->> 0)::float8, (e -> 'a' ->> 1)::float8, (e -> 'b' ->> 0)::float8, (e -> 'b' ->> 1)::float8,
                      (e ->> 'r')::float8, coalesce((e ->> 'off')::float8, 0)];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'tubes', '[]')) x loop
    tube := tube || array[(e -> 'at' ->> 0)::float8, (e -> 'at' ->> 1)::float8, (e ->> 'hi')::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'bowls', '[]')) x loop
    bowl := bowl || array[(e ->> 'x')::float8, (e ->> 'z')::float8, (e ->> 'r')::float8, (e ->> 'add')::float8];
  end loop;
  for e in select x from jsonb_array_elements(coalesce(h -> 'jumps', '[]')) x loop
    jump := jump || array[(e -> 'r' ->> 0)::float8, (e -> 'r' ->> 1)::float8, (e -> 'r' ->> 2)::float8, (e -> 'r' ->> 3)::float8,
                          (e ->> 'min')::float8];
  end loop;
  if wm is not null then
    gx0 := (wm ->> 'x')::float8 - (wm ->> 'w')::float8 * cos((wm ->> 'rot')::float8);
    gz0 := (wm ->> 'z')::float8 + (wm ->> 'w')::float8 * sin((wm ->> 'rot')::float8);
    gex := 2 * (wm ->> 'w')::float8 * cos((wm ->> 'rot')::float8);
    gez := -2 * (wm ->> 'w')::float8 * sin((wm ->> 'rot')::float8);
    gl2 := gex * gex + gez * gez;
  end if;
  path := jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));

  <<roll>>
  while t < 12 loop
    n := n + 1;
    t := n * dt;
    -- The hole's clock: the windmill's turn as the phone showed it, on.
    tau := p_phase * cycle + t;
    fr := 1; ax := 0; az := 0;
    if air <= 0 then
      for i in 0 .. coalesce(array_length(sand, 1), 0) / 4 - 1 loop
        if px >= sand[i * 4 + 1] and px <= sand[i * 4 + 3] and pz >= sand[i * 4 + 2] and pz <= sand[i * 4 + 4] then fr := 3.5; end if;
      end loop;
      for i in 0 .. coalesce(array_length(slope, 1), 0) / 8 - 1 loop
        if px >= slope[i * 8 + 1] and px <= slope[i * 8 + 3] and pz >= slope[i * 8 + 2] and pz <= slope[i * 8 + 4]
           and (slope[i * 8 + 7] >= 1 or (tau / cycle + slope[i * 8 + 8]) - floor(tau / cycle + slope[i * 8 + 8]) < slope[i * 8 + 7]) then
          ax := ax + slope[i * 8 + 5]; az := az + slope[i * 8 + 6];
        end if;
      end loop;
    end if;
    vx := vx + ax * dt; vz := vz + az * dt;
    px := px + vx * dt; pz := pz + vz * dt;
    sp := sqrt(vx * vx + vz * vz);
    if air <= 0 then
      ns := greatest(0, sp - (0.9 + sp * 0.35) * fr * dt);
      if sp > 0 then vx := vx * ns / sp; vz := vz * ns / sp; end if;
    else
      -- In the air: no felt to slow it, then it lands.
      air := air - dt;
      if air <= 0 then
        vx := vx * 0.7; vz := vz * 0.7;
        ev := ev || jsonb_build_object('i', npts, 'k', 'land');
      end if;
    end if;

    -- The windmill's gate is shut while a blade hangs across it.
    shut := false;
    if wm is not null then
      a := 1.6 * tau;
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
    if air <= 0 then
      for i in 1 .. coalesce(array_length(bx, 1), 0) loop
        dx := px - bx[i]; dz := pz - bz[i]; d := sqrt(dx * dx + dz * dz);
        if d < br[i] + r_ball and d > 0 then
          nx := dx / d; nz := dz / d;
          px := bx[i] + nx * (br[i] + r_ball); pz := bz[i] + nz * (br[i] + r_ball);
          vn := vx * nx + vz * nz;
          if vn < 0 then
            vx := vx - bk[i] * vn * nx; vz := vz - bk[i] * vn * nz;
            if vn < -1 then
              ev := ev || jsonb_build_object('i', npts, 'k', case when bk[i] > 2.05 then 'kick' else 'bumper' end); last_k := 'bumper';
            end if;
          end if;
        end if;
      end loop;
      -- Movers: from a to b and back each turn, pushing as they go.
      for i in 0 .. coalesce(array_length(mv, 1), 0) / 6 - 1 loop
        u := 2 * pi() * (tau / cycle + mv[i * 6 + 6]);
        f := (1 - cos(u)) / 2; df := pi() / cycle * sin(u);
        mx := mv[i * 6 + 1] + (mv[i * 6 + 3] - mv[i * 6 + 1]) * f; mz := mv[i * 6 + 2] + (mv[i * 6 + 4] - mv[i * 6 + 2]) * f;
        mvx := (mv[i * 6 + 3] - mv[i * 6 + 1]) * df; mvz := (mv[i * 6 + 4] - mv[i * 6 + 2]) * df;
        dx := px - mx; dz := pz - mz; d := sqrt(dx * dx + dz * dz);
        if d < mv[i * 6 + 5] + r_ball and d > 0 then
          nx := dx / d; nz := dz / d;
          px := mx + nx * (mv[i * 6 + 5] + r_ball); pz := mz + nz * (mv[i * 6 + 5] + r_ball);
          vn := (vx - mvx) * nx + (vz - mvz) * nz;
          if vn < 0 then
            vx := vx - 2.05 * vn * nx; vz := vz - 2.05 * vn * nz;
            if last_k <> 'goalie' or vn < -1 then ev := ev || jsonb_build_object('i', npts, 'k', 'goalie'); last_k := 'goalie'; end if;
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
      -- A jump: fast enough up the course, and it flies.
      for i in 0 .. coalesce(array_length(jump, 1), 0) / 5 - 1 loop
        if px >= jump[i * 5 + 1] and px <= jump[i * 5 + 3] and pz >= jump[i * 5 + 2] and pz <= jump[i * 5 + 4]
           and vz > 0 and sqrt(vx * vx + vz * vz) >= jump[i * 5 + 5] then
          air := 0.11 * sqrt(vx * vx + vz * vz);
          v_jumped := true;
          ev := ev || jsonb_build_object('i', npts, 'k', 'jump'); last_k := 'jump';
          exit;
        end if;
      end loop;
    end if;
    if air <= 0 then
      wet := false;
      for i in 0 .. coalesce(array_length(water, 1), 0) / 4 - 1 loop
        if px >= water[i * 4 + 1] and px <= water[i * 4 + 3] and pz >= water[i * 4 + 2] and pz <= water[i * 4 + 4] then wet := true; end if;
      end loop;
      if wet then
        v_outcome := 'water';
        exit;
      end if;
      sp := sqrt(vx * vx + vz * vz);
      -- A tube: gently in and it drops; too hard and it rolls over.
      hit := false;
      for i in 0 .. coalesce(array_length(tube, 1), 0) / 3 - 1 loop
        if sqrt((px - tube[i * 3 + 1]) ^ 2 + (pz - tube[i * 3 + 2]) ^ 2) < 0.35 then
          if sp <= tube[i * 3 + 3] then
            v_outcome := 'holed'; v_via := 'tube'; px := tube[i * 3 + 1]; pz := tube[i * 3 + 2]; hit := true;
            ev := ev || jsonb_build_object('i', npts, 'k', 'tube');
            exit;
          elsif last_k <> 'tube_out' then
            ev := ev || jsonb_build_object('i', npts, 'k', 'tube_out'); last_k := 'tube_out';
          end if;
        end if;
      end loop;
      exit roll when hit;
      if coalesce(array_length(bowl, 1), 0) > 0 then
        -- Bowls: slow enough over one and it stays in.
        for i in 0 .. array_length(bowl, 1) / 4 - 1 loop
          if sqrt((px - bowl[i * 4 + 1]) ^ 2 + (pz - bowl[i * 4 + 2]) ^ 2) < bowl[i * 4 + 3] then
            if sp < 3.2 then
              v_outcome := 'holed'; v_via := 'bowl'; v_add := bowl[i * 4 + 4]::int;
              px := bowl[i * 4 + 1]; pz := bowl[i * 4 + 2]; hit := true;
              ev := ev || jsonb_build_object('i', npts, 'k', 'bowl');
              exit;
            elsif last_k <> 'bowl_out' then
              ev := ev || jsonb_build_object('i', npts, 'k', 'bowl_out'); last_k := 'bowl_out';
            end if;
          end if;
        end loop;
        exit roll when hit;
      else
        cd := sqrt((px - cupx) ^ 2 + (pz - cupz) ^ 2);
        if cd < 0.32 and sp < 2.8 then
          v_outcome := 'holed';
          px := cupx; pz := cupz;
          exit;
        end if;
        if cd < 0.32 then
          vx := vx * 0.85; vz := vz * 0.85;
          if last_k <> 'lip' then ev := ev || jsonb_build_object('i', npts, 'k', 'lip'); last_k := 'lip'; end if;
        end if;
      end if;
      if sp < 0.06 and sqrt(ax * ax + az * az) <= 0.9 * fr then
        exit;
      end if;
    end if;
    if n % 6 = 0 then
      path := path || jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));
      npts := npts + 1;
    end if;
  end loop;
  path := path || jsonb_build_array(jsonb_build_array(round(px::numeric, 2), round(pz::numeric, 2)));
  return jsonb_build_object('path', path, 'events', ev, 'outcome', v_outcome,
    'end', jsonb_build_array(round(px::numeric, 3), round(pz::numeric, 3)), 't', round(t::numeric, 2),
    'via', v_via, 'add', v_add, 'jumped', v_jumped);
end;
$$;
revoke execute on function public.putt_sim(jsonb, float8, float8, float8, float8, float8) from public, anon, authenticated;


-- ── The game, on its own course ──

-- 0331's, reading the game's course, and a putt taken again doesn't count.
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
  v_course jsonb := public.putt_course_of(p_challenge);
begin
  select count(*), coalesce(sum(c.strokes), 0), coalesce(sum((v_course -> (c.hole_no - 1) ->> 'par')::int), 0),
         count(*) filter (where c.strokes = 1 and not c.picked_up)
    into v_done, v_strokes, v_par, v_aces
    from public.putt_cards c where c.challenge_id = p_challenge and c.user_id = p_user and c.done;
  select p.holes_done into v_old from public.putt_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  update public.putt_players p set
      holes_done = v_done, strokes = v_strokes, par_done = v_par, aces = v_aces,
      putts = (select count(*) from public.putt_strokes s where s.challenge_id = p_challenge and s.user_id = p_user and not s.redone),
      final_strokes = v_strokes + 6 * (18 - v_done),
      last_score_at = case when v_done > coalesce(v_old, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.putt_refresh(uuid, uuid) from public, anon, authenticated;

-- Whether the last putt on the hole being played can be taken again: a
-- putt that didn't drop and didn't end the hole, not taken again already.
create or replace function public.putt_redo_ok(p_challenge uuid, p_user uuid, p_hole int)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select s.kind = 'putt' and s.outcome in ('stopped', 'water') and not s.redone
           and not coalesce(k.done, false)
    from public.putt_strokes s
    left join public.putt_cards k on k.challenge_id = s.challenge_id and k.user_id = s.user_id and k.hole_no = s.hole_no
    where s.challenge_id = p_challenge and s.user_id = p_user and s.hole_no = p_hole
    order by s.id desc limit 1), false);
$$;
revoke execute on function public.putt_redo_ok(uuid, uuid, int) from public, anon, authenticated;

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
  v_course jsonb;
  v_sponsor boolean;
  v_redos int;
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
  v_course := public.putt_course_of(p_challenge);
  select * into p from public.putt_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  select * into a from public.putt_allow(p_challenge, me, today);
  cur := public.putt_current(p_challenge, me);
  if cur is not null then
    select * into card from public.putt_cards x where x.challenge_id = p_challenge and x.user_id = me and x.hole_no = cur;
    h := v_course -> (cur - 1);
  end if;
  v_can := cur is not null and (card.hole_no is not null or a.started_today < a.open_today);
  select x.pos into v_rank from public.putt_positions(p_challenge) x where x.user_id = me;
  -- A Global's sponsor is on every hole; their link is the do-over.
  v_sponsor := c.is_global and nullif(trim(coalesce(c.sponsor_name, '')), '') is not null;
  v_redos := case when v_sponsor and nullif(trim(coalesce(c.sponsor_url, '')), '') is not null
                  then greatest(0, (select x.redos from public.putt_config x where x.id) - coalesce(p.redos, 0)) else 0 end;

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
                'novelty', hh ->> 'novelty',
                'strokes', k.strokes, 'done', coalesce(k.done, false), 'picked_up', coalesce(k.picked_up, false))
              order by (hh ->> 'n')::int)
             from jsonb_array_elements(v_course) hh
             left join public.putt_cards k on k.challenge_id = p_challenge and k.user_id = me and k.hole_no = (hh ->> 'n')::int),
    'par', public.putt_par(),
    'holes_done', coalesce(p.holes_done, 0),
    'total', coalesce(p.strokes, 0),
    'to_par', coalesce(p.strokes - p.par_done, 0),
    'aces', coalesce(p.aces, 0),
    'rank', v_rank,
    'players', (select count(*) from public.putt_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'reason', public.putt_reason(p_challenge, me),
    'party', g.party,
    'sponsor', case when v_sponsor then jsonb_build_object('name', c.sponsor_name, 'color', c.sponsor_color,
                 'logo', c.sponsor_logo_url, 'link', nullif(trim(coalesce(c.sponsor_url, '')), '')) end,
    'redos_left', v_redos,
    'can_redo', v_redos > 0 and cur is not null and public.putt_redo_ok(p_challenge, me, cur));
end;
$$;
revoke execute on function public.putt_state(uuid, int) from public, anon;
grant execute on function public.putt_state(uuid, int) to authenticated;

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
    h := public.putt_hole_of(p_challenge, v_hole);
    insert into public.putt_cards (challenge_id, user_id, hole_no, day, x, z)
      values (p_challenge, p_me, v_hole, today, (h -> 'tee' ->> 0)::numeric, (h -> 'tee' ->> 1)::numeric)
      returning * into v_card;
  end if;
end;
$$;
revoke execute on function public.putt_take(uuid, uuid) from public, anon, authenticated;

-- p_v: the app's version of the course. A Party game needs 2 (an older
-- app would draw a Classic hole over a novelty one).
drop function if exists public.putt_stroke(uuid, numeric, int, numeric);
create or replace function public.putt_stroke(p_challenge uuid, p_angle numeric, p_power int, p_phase numeric default 0, p_v int default 1)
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
  v_add int;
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
  if g.party and coalesce(p_v, 1) < 2 then
    raise exception 'Update Hound to play the Party course.';
  end if;
  if v_angle not between -10 and 10 then
    raise exception 'Aim somewhere on the course.';
  end if;
  select * into t from public.putt_take(p_challenge, me);
  h := public.putt_hole_of(p_challenge, t.v_hole);
  r := public.putt_sim(h, (t.v_card).x::float8, (t.v_card).z::float8, v_angle, v_power, v_phase);
  v_out := r ->> 'outcome';
  v_add := coalesce((r ->> 'add')::int, 0);
  -- Water: a stroke for the putt and one more, and the ball goes back. A
  -- bowl adds its own.
  v_strokes := (t.v_card).strokes + case when v_out = 'water' then 2 else 1 end + v_add;
  if v_out = 'water' then
    nx := (t.v_card).x; nz := (t.v_card).z;
  else
    nx := (r -> 'end' ->> 0)::numeric; nz := (r -> 'end' ->> 1)::numeric;
  end if;
  v_done := v_out = 'holed';
  if not v_done and v_strokes >= 6 then
    v_done := true; v_picked := true; v_strokes := 6;
  end if;
  if v_out = 'holed' then
    v_strokes := least(v_strokes, 6);
  end if;
  insert into public.putt_strokes (challenge_id, user_id, hole_no, stroke_no, day, kind, x0, z0, angle, power, phase, outcome, x1, z1, via, jumped)
    values (p_challenge, me, t.v_hole, (t.v_card).strokes + 1, public.soccer_today(me), 'putt', (t.v_card).x, (t.v_card).z,
            round(v_angle::numeric, 4), v_power, round(v_phase::numeric, 4), v_out, nx, nz,
            r ->> 'via', coalesce((r ->> 'jumped')::boolean, false));
  update public.putt_cards k set strokes = v_strokes, x = nx, z = nz, done = v_done, picked_up = v_picked,
      done_at = case when v_done then now() end
    where k.challenge_id = p_challenge and k.user_id = me and k.hole_no = t.v_hole;
  perform public.putt_refresh(p_challenge, me);

  return jsonb_build_object('hole', t.v_hole, 'stroke', (t.v_card).strokes + 1, 'strokes', v_strokes,
    'outcome', v_out, 'done', v_done, 'picked_up', v_picked, 'ace', v_out = 'holed' and v_strokes = 1,
    'par', (h ->> 'par')::int, 'ball', jsonb_build_array(nx, nz),
    'via', r ->> 'via', 'add', v_add,
    'path', r -> 'path', 'events', r -> 'events', 't', r -> 't',
    'state', public.putt_state(p_challenge, null));
end;
$$;
revoke execute on function public.putt_stroke(uuid, numeric, int, numeric, int) from public, anon;
grant execute on function public.putt_stroke(uuid, numeric, int, numeric, int) to authenticated;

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
  h := public.putt_hole_of(p_challenge, t.v_hole);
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


-- ── The sponsor's do-over ──

-- Back from the sponsor's page: the last putt comes off (its stroke, and
-- water's penalty) and the ball goes back to where it was putted from.
create or replace function public.putt_redo(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  p public.putt_players%rowtype;
  cur int;
  s public.putt_strokes%rowtype;
  v_max int := (select x.redos from public.putt_config x where x.id);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'puttputt' then
    raise exception 'That isn''t a Putt-Putt game.';
  end if;
  if not c.is_global or nullif(trim(coalesce(c.sponsor_name, '')), '') is null
     or nullif(trim(coalesce(c.sponsor_url, '')), '') is null then
    raise exception 'Do-overs come with a sponsor''s Global.';
  end if;
  select * into p from public.putt_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  if p.user_id is null then
    raise exception 'Join the challenge to play.';
  end if;
  if public.putt_over(c) then
    raise exception 'This Putt-Putt is over.';
  end if;
  if p.redos >= v_max then
    raise exception 'That''s your % do-overs.', v_max;
  end if;
  cur := public.putt_current(p_challenge, me);
  if cur is null or not public.putt_redo_ok(p_challenge, me, cur) then
    raise exception 'There''s no putt to take again.';
  end if;
  select * into s from public.putt_strokes x
    where x.challenge_id = p_challenge and x.user_id = me and x.hole_no = cur order by x.id desc limit 1;
  update public.putt_strokes set redone = true where id = s.id;
  update public.putt_cards k set strokes = s.stroke_no - 1, x = s.x0, z = s.z0
    where k.challenge_id = p_challenge and k.user_id = me and k.hole_no = cur;
  update public.putt_players x set redos = x.redos + 1 where x.challenge_id = p_challenge and x.user_id = me;
  perform public.putt_refresh(p_challenge, me);
  return jsonb_build_object('hole', cur, 'strokes', s.stroke_no - 1, 'ball', jsonb_build_array(s.x0, s.z0),
    'state', public.putt_state(p_challenge, null));
end;
$$;
revoke execute on function public.putt_redo(uuid) from public, anon;
grant execute on function public.putt_redo(uuid) to authenticated;


-- ── Admin ──

-- 0331's, its holes now Classic games only, plus the Party course and the
-- do-overs.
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
    'move_holes_7d', (select count(*) from (
        select k.hole_no, row_number() over (partition by k.challenge_id, k.user_id, k.day order by k.started_at) as nth
        from public.putt_cards k where k.started_at > now() - interval '7 days') z where z.nth > 1),
    'holes', (select coalesce(jsonb_agg(jsonb_build_object(
        'n', (hh ->> 'n')::int, 'name', hh ->> 'name', 'par', (hh ->> 'par')::int,
        'played', (select count(*) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and not g.party
                   where k.hole_no = (hh ->> 'n')::int and k.done),
        'avg', (select round(avg(k.strokes), 2) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and not g.party
                where k.hole_no = (hh ->> 'n')::int and k.done),
        'aces', (select count(*) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and not g.party
                 where k.hole_no = (hh ->> 'n')::int and k.done and k.strokes = 1 and not k.picked_up))
      order by (hh ->> 'n')::int), '[]'::jsonb) from jsonb_array_elements(public.putt_course()) hh),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.ace_bones), 0) from public.putt_players p),
    'party', jsonb_build_object(
      'games', (select count(*) from public.putt_games g where g.party),
      'games_live', (select count(*) from public.putt_games g join public.challenges c on c.id = g.challenge_id
                     where g.party and now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
      'players', (select count(*) from public.putt_players p join public.putt_games g on g.challenge_id = p.challenge_id and g.party
                  where p.putts > 0),
      'tube_aces', (select count(*) from public.putt_strokes s where s.via = 'tube' and not s.redone),
      'bowls', (select coalesce(jsonb_object_agg(z.score, z.n), '{}'::jsonb) from (
          select 'bowl_' || (k.strokes)::text as score, count(*) as n
          from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and g.party
          where k.hole_no = 8 and k.done and exists (select 1 from public.putt_strokes s where s.challenge_id = k.challenge_id
            and s.user_id = k.user_id and s.hole_no = 8 and s.via = 'bowl' and not s.redone)
          group by k.strokes) z),
      'jumps', (select count(*) from public.putt_strokes s where s.jumped and not s.redone),
      'holes', (select coalesce(jsonb_agg(jsonb_build_object(
          'n', (hh ->> 'n')::int, 'name', hh ->> 'name', 'par', (hh ->> 'par')::int, 'novelty', hh ->> 'novelty',
          'played', (select count(*) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and g.party
                     where k.hole_no = (hh ->> 'n')::int and k.done),
          'avg', (select round(avg(k.strokes), 2) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and g.party
                  where k.hole_no = (hh ->> 'n')::int and k.done),
          'aces', (select count(*) from public.putt_cards k join public.putt_games g on g.challenge_id = k.challenge_id and g.party
                   where k.hole_no = (hh ->> 'n')::int and k.done and k.strokes = 1 and not k.picked_up))
        order by (hh ->> 'n')::int), '[]'::jsonb) from jsonb_array_elements(public.putt_party_holes()) hh)),
    'redos', jsonb_build_object(
      'per_course', (select x.redos from public.putt_config x where x.id),
      'used', (select count(*) from public.putt_strokes s where s.redone),
      'people', (select count(*) from public.putt_players p where p.redos > 0),
      'used_7d', (select count(*) from public.putt_strokes s where s.redone and s.at > now() - interval '7 days')));
end;
$$;
revoke execute on function public.admin_putt_overview() from public, anon;
grant execute on function public.admin_putt_overview() to authenticated;
