-- 0401: Extreme Golf (Steve, Dec 2026: "an Extreme Golf challenge. Based on
-- the same Golf (it may even be an option when creating a new challenge), but
-- with crazy weather and high winds and obstacles"; "Build Extreme Golf as
-- drawn, all three weather types. Rewards are extra bones for Global
-- placement"; the Extreme Golf row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
-- A Golf game with golf_games.extreme on (Create's Conditions: Extreme,
-- set by golf_set_extreme before anyone swings) plays the same course, harder:
--   - Wind 15 to 35 mph from any side (golf_extreme_wind), gusting a new way
--     before every swing: ± 6 mph and ± 25° by the hole's swing number, the
--     same for everyone on that swing. It blows along the hole as well as
--     across it: a tail wind carries 0.4% a mph farther, a head wind 0.6% a
--     mph shorter (golf_flight's p_ex; the app's "plays 196" mirrors it).
--   - Weather each day, hole by hole (golf_extreme_weather, the same for
--     everyone): storm (half the roll), snow (no roll), fog (the app hides
--     the pin and the map past 150 yards) or just wind.
--   - More to clear (golf_extreme_hole, the same every day): fairways a third
--     narrower, an island green on every par 3 (water front, back and either
--     side, a drop zone short of it), a creek across the landing zone of every
--     par 4 and 5 (and one short of a par 5's green), each with a drop spot.
--   - A Global's places pay golf_config.extreme_mult (1.5) times the Bones:
--     golf_set_extreme raises its prize_bones as it's made Extreme, so the
--     page's medals, the board's podium and pay_global_places agree.
--     Finishing a round is the Storm Chaser badge (user_achievements).
-- Normal Golf is untouched: golf_flight's p_ex is null for it.
-- Admin → Overview → Games → Golf: admin_golf_extreme_overview.
--
-- Run this once, after 0400.

alter table public.golf_games add column if not exists extreme boolean not null default false;
alter table public.golf_config add column if not exists extreme_mult numeric(4, 2) not null default 1.5
  check (extreme_mult between 1 and 5);

insert into public.achievements (id, name, description, bones, sort_order) values
  ('storm_chaser', 'Storm Chaser', 'Finish a round of Extreme Golf.', 0, 140)
on conflict (id) do nothing;

-- A number 0..1 from a text, the same everywhere.
create or replace function public.golf_ex_rand(p text)
returns numeric
language sql
immutable
as $$
  select public.rally_js_rand(public.rally_js_hash(p))::numeric;
$$;
revoke execute on function public.golf_ex_rand(text) from public, anon, authenticated;

-- The day's weather on a hole: storm, snow, fog or wind.
create or replace function public.golf_extreme_weather(p_course text, p_no int, p_day date)
returns text
language sql
immutable
as $$
  select case
    when r < 0.35 then 'storm'
    when r < 0.55 then 'snow'
    when r < 0.75 then 'fog'
    else 'wind' end
  from (select public.golf_ex_rand(p_course || ':' || p_no || ':' || p_day || ':xweather') as r) x;
$$;
revoke execute on function public.golf_extreme_weather(text, int, date) from public, anon, authenticated;

-- How much a ball rolls in that weather.
create or replace function public.golf_extreme_roll(p_weather text)
returns numeric
language sql
immutable
as $$
  select case p_weather when 'storm' then 0.5 when 'snow' then 0 else 1 end::numeric;
$$;
revoke execute on function public.golf_extreme_roll(text) from public, anon, authenticated;

-- The wind for a swing: the hole's wind that day (15 to 35 mph, any side;
-- 'wind' weather blows 5 harder), then the gust for that swing number (0:
-- the base, as the weather strip shows it). deg 0 blows toward the green.
create or replace function public.golf_extreme_wind(p_course text, p_no int, p_day date, p_seq int)
returns jsonb
language sql
immutable
as $$
  with b as (
    select 15 + public.golf_ex_rand(p_course || ':' || p_no || ':' || p_day || ':xmph') * 20
             + case when public.golf_extreme_weather(p_course, p_no, p_day) = 'wind' then 5 else 0 end as mph,
           public.golf_ex_rand(p_course || ':' || p_no || ':' || p_day || ':xdeg') * 360 as deg
  ), g as (
    select case when p_seq <= 0 then 0 else (public.golf_ex_rand(p_course || ':' || p_no || ':' || p_day || ':xg' || p_seq) - 0.5) * 12 end as dm,
           case when p_seq <= 0 then 0 else (public.golf_ex_rand(p_course || ':' || p_no || ':' || p_day || ':xd' || p_seq) - 0.5) * 50 end as dd
  )
  select jsonb_build_object(
    'mph', round(least(42, greatest(12, b.mph + g.dm)))::int,
    'deg', (round(b.deg + g.dd)::int % 360 + 360) % 360,
    'base_mph', round(b.mph)::int,
    'gust', p_seq > 0)
  from b, g;
$$;
revoke execute on function public.golf_extreme_wind(text, int, date, int) from public, anon, authenticated;

-- A hole made Extreme: the same every day for a course's hole.
create or replace function public.golf_extreme_hole(h jsonb, p_course text, p_no int)
returns jsonb
language plpgsql
immutable
as $$
declare
  par int := coalesce((h ->> 'par')::int, 4);
  len numeric := coalesce((h ->> 'length')::numeric, 380);
  gd numeric := (h -> 'green' ->> 'd')::numeric;
  gl numeric := (h -> 'green' ->> 'lat')::numeric;
  gr numeric := (h -> 'green' ->> 'r')::numeric;
  ob numeric := coalesce((h ->> 'ob')::numeric, 70);
  extra jsonb := '[]'::jsonb;
  dc numeric;
  dd numeric;
  drop_spot jsonb;
  orig jsonb;
begin
  if par = 3 then
    -- An island green: water all round it, a drop zone short of it.
    -- The drop zone: short of the green, walked back toward the tee
    -- until it's out of any water the hole already has.
    dd := gd - gr - 16;
    while dd > 20 and public.golf_hazard_at(h, dd, gl * dd / greatest(gd, 1), array['water']) is not null loop
      dd := dd - 12;
    end loop;
    drop_spot := jsonb_build_object('d', round(greatest(dd, 20)), 'lat', round(gl * greatest(dd, 20) / greatest(gd, 1)));
    extra := jsonb_build_array(
      jsonb_build_object('type', 'water', 'd', round(gd - gr - 6), 'lat', gl, 'rd', 6, 'rl', gr + 10, 'drop', drop_spot),
      jsonb_build_object('type', 'water', 'd', round(gd + gr + 5), 'lat', gl, 'rd', 5, 'rl', gr + 10, 'drop', drop_spot),
      jsonb_build_object('type', 'water', 'd', gd, 'lat', gl - gr - 6, 'rd', gr + 8, 'rl', 6, 'drop', drop_spot),
      jsonb_build_object('type', 'water', 'd', gd, 'lat', gl + gr + 6, 'rd', gr + 8, 'rl', 6, 'drop', drop_spot));
  else
    -- A creek across the landing zone: carry it or lay up short.
    dc := least(len - 140, greatest(120, round(165 + public.golf_ex_rand(p_course || ':' || p_no || ':xcreek') * 30)));
    extra := jsonb_build_array(jsonb_build_object('type', 'water', 'd', dc, 'lat', round(public.golf_center(h, dc)), 'rd', 4, 'rl', ob + 10,
      'creek', true, 'drop', jsonb_build_object('d', dc - 9, 'lat', round(public.golf_center(h, dc - 9)))));
    if par = 5 and len - 95 > dc + 60 then
      extra := extra || jsonb_build_array(jsonb_build_object('type', 'water', 'd', len - 95, 'lat', round(public.golf_center(h, len - 95)), 'rd', 4, 'rl', ob + 10,
        'creek', true, 'drop', jsonb_build_object('d', len - 104, 'lat', round(public.golf_center(h, len - 104)))));
    end if;
  end if;
  -- The course's own water keeps its drop, unless that's now in the new
  -- water: then it drops where the new water does.
  orig := coalesce((select jsonb_agg(case
      when z ? 'drop' and public.golf_hazard_at(jsonb_build_object('hazards', extra), (z -> 'drop' ->> 'd')::numeric, (z -> 'drop' ->> 'lat')::numeric, array['water']) is not null
      then jsonb_set(z, '{drop}', coalesce(drop_spot, public.golf_hazard_at(jsonb_build_object('hazards', extra), (z -> 'drop' ->> 'd')::numeric, (z -> 'drop' ->> 'lat')::numeric, array['water']) -> 'drop'))
      else z end order by k)
    from jsonb_array_elements(coalesce(h -> 'hazards', '[]'::jsonb)) with ordinality t(z, k)), '[]'::jsonb);
  return h
    || jsonb_build_object('fairway_w', round(coalesce((h ->> 'fairway_w')::numeric, 18) * 2 / 3.0, 1))
    || jsonb_build_object('hazards', extra || orig)
    || jsonb_build_object('extreme', true);
end;
$$;
revoke execute on function public.golf_extreme_hole(jsonb, text, int) from public, anon, authenticated;

-- A game's hole: the course's, made Extreme when the game is.
create or replace function public.golf_hole_of(p_challenge_id uuid, p_course text, p_no int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when coalesce((select g.extreme from public.golf_games g where g.challenge_id = p_challenge_id), false)
              then public.golf_extreme_hole(x.hole, p_course, p_no) else x.hole end
  from public.golf_holes x where x.course_id = p_course and x.no = p_no;
$$;
revoke execute on function public.golf_hole_of(uuid, text, int) from public, anon, authenticated;

-- Conditions: Normal or Extreme, set by whoever made the game (an admin for a
-- Global) until the first swing.
create or replace function public.golf_set_extreme(p_challenge_id uuid, p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  was boolean;
  m numeric;
begin
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind::text <> 'golf' then
    raise exception 'That isn''t a Golf challenge.';
  end if;
  if not (c.created_by = caller or exists (select 1 from public.profiles p where p.id = caller and p.is_admin)) then
    raise exception 'Only whoever made this game can change its conditions.';
  end if;
  if exists (select 1 from public.golf_shots s where s.challenge_id = p_challenge_id) then
    raise exception 'Someone has already swung: the conditions are set.';
  end if;
  select g.extreme into was from public.golf_games g where g.challenge_id = p_challenge_id;
  if not found then
    raise exception 'Set the game up first.';
  end if;
  update public.golf_games set extreme = coalesce(p_on, false), updated_at = now() where challenge_id = p_challenge_id;
  -- A Global's places pay more Extreme: its prize list goes up by Admin's
  -- multiplier as it's made Extreme (and back down if it's put back), so the
  -- page, the board and pay_global_places all read the same Bones.
  if c.is_global and c.prize_bones is not null and coalesce(p_on, false) is distinct from was then
    m := (public.golf_cfg()).extreme_mult;
    update public.challenges x set prize_bones = (
      select array_agg(case when v is null then null else round(case when p_on then v * m else v / m end)::int end order by o)
      from unnest(x.prize_bones) with ordinality u(v, o))
    where x.id = p_challenge_id;
  end if;
end;
$$;
revoke execute on function public.golf_set_extreme(uuid, boolean) from public, anon;
grant execute on function public.golf_set_extreme(uuid, boolean) to authenticated;

drop function if exists public.golf_flight(jsonb, numeric, numeric, text, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric);
create or replace function public.golf_flight(
  h jsonb, p_d numeric, p_lat numeric, p_lie text, p_club text, p_yards numeric, p_aim numeric,
  p_power numeric, p_timing numeric, p_wind_mph numeric, p_wind_deg numeric,
  p_putt_cup numeric default 0.6, p_cup numeric default 0.6, p_ex jsonb default null
)
returns jsonb
language plpgsql
immutable
as $$
declare
  pin_d numeric := (h -> 'pin' ->> 'd')::numeric;
  pin_lat numeric := (h -> 'pin' ->> 'lat')::numeric;
  putt boolean := p_club = 'putter';
  th double precision := atan2((pin_lat - p_lat)::double precision, (pin_d - p_d)::double precision) + radians(p_aim::double precision);
  carry numeric := p_yards * (1 + p_power / 100.0) * public.golf_lie_factor(h, p_d, p_lat, p_lie, p_club);
  dist numeric := carry * (1 - abs(p_timing) * 0.35);
  -- 0401: Extreme Golf's wind also blows along the hole (deg 0 is behind
  -- you, toward the green; 180 in your face): a tail wind carries it
  -- 0.4% a mph farther, a head wind takes 0.6% a mph off. And the day's
  -- weather sets the roll (a storm half, snow none).
  along double precision := case when putt or p_ex is null then 0 else cos(radians(p_wind_deg::double precision)) end;
  roll_k numeric := case when p_ex is null then 1 else coalesce((p_ex ->> 'roll')::numeric, 1) end;
  curve numeric := p_timing * p_yards * 0.3 * public.golf_club_spread(p_club);
  wind numeric := case when putt then 0
    else p_yards / 100.0 * p_wind_mph * 0.375 * greatest(0, 1 - p_power / 40.0) * sin(radians(p_wind_deg::double precision))::numeric end;
  -- The green's break (0201): a putt drifts across the hole by this share
  -- of how far it rolls, + to the right.
  brk numeric := case when putt then coalesce((h -> 'green' ->> 'break')::numeric, 0) * dist else 0 end;
  to_d numeric;
  to_lat numeric;
  lie text;
  holed boolean;
begin
  if along <> 0 then
    dist := dist * greatest(0.5, 1 + along::numeric * p_wind_mph * (case when along > 0 then 0.004 else 0.006 end));
  end if;
  to_d := p_d + dist * cos(th)::numeric - curve * sin(th)::numeric;
  to_lat := p_lat + dist * sin(th)::numeric + curve * cos(th)::numeric + wind + brk;
  lie := public.golf_lie(h, to_d, to_lat);
  if not putt and lie in ('fairway', 'green') then
    to_d := to_d + dist * (case when lie = 'fairway' then 0.06 else 0.03 end) * roll_k * cos(th)::numeric;
    to_lat := to_lat + dist * (case when lie = 'fairway' then 0.06 else 0.03 end) * roll_k * sin(th)::numeric;
    lie := public.golf_lie(h, to_d, to_lat);
  end if;
  holed := lie <> 'out' and sqrt(power(to_d - pin_d, 2) + power(to_lat - pin_lat, 2)) <= case when putt then p_putt_cup else p_cup end;
  if holed then
    to_d := pin_d;
    to_lat := pin_lat;
    lie := 'green';
  end if;
  return jsonb_build_object('to_d', round(to_d, 2), 'to_lat', round(to_lat, 2), 'carry', round(dist, 1), 'lie', lie, 'holed', holed);
end;
$$;
revoke execute on function public.golf_flight(jsonb, numeric, numeric, text, text, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, jsonb)
  from public, anon, authenticated;

create or replace function public.golf_strike(
  p_challenge_id uuid, p_user uuid, p_club text, p_yards numeric, p_aim numeric, p_power int, p_timing numeric,
  p_walk uuid, p_day date
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_push text;
  g public.golf_games%rowtype;
  pl public.golf_players%rowtype;
  h jsonb;
  hpar int;
  cno int;
  cname text;
  w jsonb;
  f jsonb;
  v_to_d numeric;
  v_to_lat numeric;
  v_ball_d numeric;
  v_ball_lat numeric;
  v_lie text;
  v_rest_lie text;
  v_penalty int := 0;
  v_holed boolean;
  v_strokes int;
  v_score int;
  v_picked boolean := false;
  n_seq int;
  hz jsonb;
  msg text;
  word text;
  in_trees boolean;
  r record;
  finished boolean := false;
  banks jsonb;
  c public.challenges%rowtype;
  v_global boolean;
  v_bonus int;
  pos record;
  swung int;
  -- What the bank pays: whole yards, at least one (a 4 ft putt is a yard).
  v_spend int := greatest(1, round(p_yards))::int;
begin
  select * into c from public.challenges where id = p_challenge_id;
  v_global := coalesce(c.is_global, false);
  select * into g from public.golf_games where challenge_id = p_challenge_id;
  select * into pl from public.golf_players where challenge_id = p_challenge_id and user_id = p_user;
  cno := public.golf_course_no(pl.hole);
  select x.par into hpar from public.golf_holes x where x.course_id = g.course_id and x.no = cno;
  -- 0401: an Extreme game's hole has its obstacles, and its wind gusts a
  -- new way before every swing (the same for everyone on that swing).
  h := public.golf_hole_of(p_challenge_id, g.course_id, cno);
  select k.name into cname from public.golf_courses k where k.id = g.course_id;
  if coalesce(g.extreme, false) then
    w := public.golf_extreme_wind(g.course_id, cno, p_day, (select coalesce(max(s.seq), 0) + 1 from public.golf_shots s
      where s.challenge_id = p_challenge_id and s.user_id = p_user and s.hole = pl.hole));
  else
    w := public.golf_wind(g.course_id, cno, p_day);
  end if;
  f := public.golf_flight(h, pl.ball_d, pl.ball_lat, pl.lie, p_club, p_yards, p_aim, p_power, p_timing,
    (w ->> 'mph')::numeric, (w ->> 'deg')::numeric, (public.golf_cfg()).putt_cup, (public.golf_cfg()).cup,
    case when coalesce(g.extreme, false) then jsonb_build_object('roll', public.golf_extreme_roll(public.golf_extreme_weather(g.course_id, cno, p_day))) end);
  v_to_d := (f ->> 'to_d')::numeric;
  v_to_lat := (f ->> 'to_lat')::numeric;
  v_lie := f ->> 'lie';
  v_holed := (f ->> 'holed')::boolean;
  v_strokes := pl.strokes + 1;
  v_ball_d := v_to_d;
  v_ball_lat := v_to_lat;
  v_rest_lie := v_lie;

  if v_lie = 'water' then
    v_penalty := 1;
    hz := public.golf_hazard_at(h, v_to_d, v_to_lat, array['water']);
    if hz ? 'drop' then
      v_ball_d := (hz -> 'drop' ->> 'd')::numeric;
      v_ball_lat := (hz -> 'drop' ->> 'lat')::numeric;
      v_rest_lie := public.golf_lie(h, v_ball_d, v_ball_lat);
      if v_rest_lie in ('water', 'out', 'tee') then
        v_rest_lie := 'rough';
      end if;
    else
      v_ball_d := pl.ball_d;
      v_ball_lat := pl.ball_lat;
      v_rest_lie := pl.lie;
    end if;
  elsif v_lie = 'out' then
    v_penalty := 1;
    v_ball_d := pl.ball_d;
    v_ball_lat := pl.ball_lat;
    v_rest_lie := pl.lie;
  end if;
  v_strokes := v_strokes + v_penalty;

  if v_holed then
    v_score := v_strokes;
  elsif v_strokes >= hpar + 4 then
    v_score := hpar + 4;
    v_picked := true;
  end if;

  select coalesce(max(s.seq), 0) + 1 into n_seq from public.golf_shots s
    where s.challenge_id = p_challenge_id and s.user_id = p_user and s.hole = pl.hole;
  insert into public.golf_shots (challenge_id, user_id, hole, seq, club, yards, aim, power, timing,
    from_d, from_lat, to_d, to_lat, ball_d, ball_lat, carry, lie, penalty, holed, picked_up, par, score,
    wind_mph, wind_deg, walk_id, day)
  values (p_challenge_id, p_user, pl.hole, n_seq, p_club, v_spend, p_aim, p_power, p_timing,
    pl.ball_d, pl.ball_lat, v_to_d, v_to_lat, v_ball_d, v_ball_lat, (f ->> 'carry')::numeric, v_lie, v_penalty, v_holed, v_picked, hpar, v_score,
    (w ->> 'mph')::int, (w ->> 'deg')::int, p_walk, p_day);

  if v_score is not null then
    finished := pl.hole >= g.holes;
    if finished and coalesce(g.extreme, false) then
      insert into public.user_achievements (user_id, achievement_id) values (p_user, 'storm_chaser') on conflict do nothing;
    end if;
    update public.golf_players p set
      scores[pl.hole] = v_score,
      hole = least(pl.hole + 1, g.holes),
      strokes = 0, ball_d = 0, ball_lat = 0, lie = 'tee',
      yards_spent = p.yards_spent + v_spend, power_spent = p.power_spent + p_power,
      finished_at = case when finished then now() else null end
    where p.challenge_id = p_challenge_id and p.user_id = p_user;
  else
    update public.golf_players p set
      strokes = v_strokes, ball_d = v_ball_d, ball_lat = v_ball_lat, lie = v_rest_lie,
      yards_spent = p.yards_spent + v_spend, power_spent = p.power_spent + p_power
    where p.challenge_id = p_challenge_id and p.user_id = p_user;
  end if;

  -- What to tell them.
  in_trees := v_lie = 'rough' and public.golf_hazard_at(h, v_to_d, v_to_lat, array['trees']) is not null;
  if v_holed then
    word := case
      when v_score = 1 then 'Hole in one!'
      when v_score - hpar <= -3 then 'Albatross!'
      when v_score - hpar = -2 then 'Eagle!'
      when v_score - hpar = -1 then 'Birdie!'
      when v_score - hpar = 0 then 'Par.'
      when v_score - hpar = 1 then 'Bogey.'
      when v_score - hpar = 2 then 'Double bogey.'
      else 'In at last.' end;
    msg := word || ' In the hole in ' || v_score || '.';
  elsif p_club = 'putter' then
    -- A putt says where it stopped: short, past or to the side, in feet.
    msg := public.golf_putt_words(h, pl.ball_d, pl.ball_lat, v_to_d, v_to_lat, v_lie);
    if v_picked then
      msg := msg || ' That''s ' || v_score || ': picked up.';
    end if;
  else
    msg := case
      when abs(p_timing) < 0.06 then 'Pure.'
      when p_timing < -0.2 then 'Hooked it.'
      when p_timing < 0 then 'A little left.'
      when p_timing > 0.2 then 'Sliced it.'
      else 'A little right.' end
      || ' ' || round((f ->> 'carry')::numeric) || ' yd, '
      || case v_lie
        when 'fairway' then 'fairway.'
        when 'rough' then case when in_trees then 'in the trees.' else 'rough.' end
        when 'bunker' then case when public.golf_hazard_at(h, v_to_d, v_to_lat, array['waste']) is not null then 'in the waste area.' else 'in the bunker.' end
        when 'green' then 'on the green.'
        when 'tee' then 'still on the tee.'
        when 'water' then 'in the water: a penalty stroke, dropped short of it.'
        when 'out' then 'out of bounds: a penalty stroke, play it again.'
        else v_lie || '.' end;
    if v_picked then
      msg := msg || ' That''s ' || v_score || ': picked up.';
    end if;
  end if;

  -- The sponsor's hole (a global game's): birdie or better and the
  -- sponsor adds Bones, paid with the rest at the end.
  if v_global and v_holed and v_score <= hpar - 1 and c.sponsor_name is not null and c.sponsor_hole = cno then
    v_bonus := coalesce(c.sponsor_hole_bones, 5);
    if v_bonus > 0 then
      update public.golf_players p set sponsor_bones = p.sponsor_bones + v_bonus
        where p.challenge_id = p_challenge_id and p.user_id = p_user;
      msg := msg || ' ' || c.sponsor_name || ' adds ' || v_bonus || ' Bones.';
    else
      v_bonus := null;
    end if;
  end if;

  -- A good score: everyone else in the game hears about it (in a global
  -- game, only your friends in it). How good is Admin's (0284,
  -- golf_config.push_min): a birdie or better, an eagle or better, only a
  -- hole in one, or none.
  v_push := coalesce((select gc.push_min from public.golf_config gc where gc.id), 'birdie');
  if v_holed and (case v_push
        when 'birdie' then v_score <= hpar - 1
        when 'eagle' then v_score <= hpar - 2 or v_score = 1
        when 'ace' then v_score = 1
        else false end) then
    for r in select p.user_id from public.golf_players p
      where p.challenge_id = p_challenge_id and p.joined and p.user_id <> p_user
        and (not v_global or public.golf_are_friends(p.user_id, p_user)) loop
      perform public.golf_notify(case when v_score = 1 then 'ace' else 'birdie' end, p_challenge_id, r.user_id, jsonb_build_object(
        'player_id', p_user, 'player_name', public.golf_name(p_user), 'hole', pl.hole, 'to_par', v_score - hpar,
        'score', v_score, 'course_name', cname));
    end loop;
  end if;

  if v_score is not null then
    perform public.golf_settle_skins(p_challenge_id, false);
  end if;

  -- Into the top 10 of a global game, once, when the field's 20 or more.
  if v_global and v_score is not null and pl.top10_at is null then
    select count(*) into swung from public.golf_positions(p_challenge_id);
    if swung >= 20 then
      select * into pos from public.golf_positions(p_challenge_id) x where x.user_id = p_user;
      if pos.pos is not null and pos.pos <= 10 then
        update public.golf_players set top10_at = now() where challenge_id = p_challenge_id and user_id = p_user;
        perform public.golf_notify('top10', p_challenge_id, p_user, jsonb_build_object(
          'pos', pos.pos, 'tied', pos.tied, 'thru', pos.thru, 'to_par', pos.to_par,
          'challenge_name', c.name, 'course_name', cname));
      end if;
    end if;
  end if;

  banks := public.golf_banks(p_challenge_id, p_user);
  return jsonb_build_object(
    'hole', pl.hole,
    'from', jsonb_build_object('d', pl.ball_d, 'lat', pl.ball_lat),
    'to', jsonb_build_object('d', v_to_d, 'lat', v_to_lat),
    'ball', jsonb_build_object('d', v_ball_d, 'lat', v_ball_lat),
    'carry', round((f ->> 'carry')::numeric),
    'lie', v_lie,
    'penalty', v_penalty,
    'holed', v_holed,
    'picked_up', v_picked,
    'hole_score', v_score,
    'strokes_on_hole', case when v_score is not null then v_score else v_strokes end,
    'next_hole', case when v_score is not null and not finished then pl.hole + 1 end,
    'finished', finished,
    'banks', jsonb_build_object('yards', banks -> 'yards', 'power', banks -> 'power'),
    'wind', w,
    'message', msg,
    'sponsor_bonus', v_bonus);
end;
$$;

create or replace function public.golf_shot(
  p_challenge_id uuid, p_club text, p_yards numeric, p_aim numeric, p_power int, p_timing numeric
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.golf_games%rowtype;
  pl public.golf_players%rowtype;
  h jsonb;
  today date;
  banks jsonb;
  res jsonb;
  -- A putt to the inch (two decimals of a yard); every other club whole yards.
  v_yards numeric := case when p_club = 'putter' then round(p_yards, 2) else round(p_yards) end;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.golf_games where challenge_id = p_challenge_id;
  select * into pl from public.golf_players p where p.challenge_id = p_challenge_id and p.user_id = caller and p.joined for update;
  if c.id is null or g.challenge_id is null or pl.user_id is null then
    raise exception 'not authorized';
  end if;
  if g.status <> 'active' or now() >= c.ends_at then
    raise exception 'This round is over.';
  end if;
  today := public.soccer_today(caller);
  if today < public.soccer_first_day(c) then
    raise exception 'The course opens %.', to_char(public.soccer_first_day(c), 'FMDay, FMMonth FMDD');
  end if;
  if not g.hands_on then
    raise exception 'This game plays itself: every walk of 10 minutes or more is a shot.';
  end if;
  if pl.finished_at is not null then
    raise exception 'You''ve played every hole.';
  end if;
  if public.golf_club_max(p_club) is null then
    raise exception 'Pick a club.';
  end if;
  if pl.lie = 'green' and p_club <> 'putter' then
    raise exception 'That''s the putter''s job.';
  end if;
  h := public.golf_hole_of(p_challenge_id, g.course_id, public.golf_course_no(pl.hole));
  if pl.lie <> 'green' and p_club = 'putter' and not public.golf_fringe(h, pl.ball_d, pl.ball_lat) then
    raise exception 'The putter''s for the green, or just off it.';
  end if;
  if p_club = 'putter' and (v_yards is null or v_yards < 0.33) then
    raise exception 'Give it at least a foot.';
  end if;
  if p_club <> 'putter' and (v_yards is null or v_yards < 1) then
    raise exception 'Pull back for at least a yard.';
  end if;
  if v_yards > public.golf_club_max(p_club) then
    raise exception 'The % goes % yards at most.', lower(public.golf_club_name(p_club)), public.golf_club_max(p_club);
  end if;
  if p_aim is null or abs(p_aim) > 35 then
    raise exception 'Aim within 35 degrees of the pin.';
  end if;
  if p_power is null or p_power not in (0, 10, 20, 30) or p_power > (public.golf_cfg()).max_power then
    raise exception 'Power is 0, 10, 20 or 30, up to %.', (public.golf_cfg()).max_power;
  end if;
  if p_club = 'putter' and p_power > 0 then
    raise exception 'No power on a putt.';
  end if;
  if p_timing is null or abs(p_timing) > 0.5 then
    raise exception 'Timing is between -0.5 and 0.5.';
  end if;
  banks := public.golf_banks(p_challenge_id, caller);
  if greatest(1, round(v_yards)) > (banks ->> 'yards')::int then
    raise exception 'You have % yards banked.', to_char((banks ->> 'yards')::int, 'FM999,999,990');
  end if;
  if p_power > (banks ->> 'power')::int then
    raise exception 'You have % power banked.', (banks ->> 'power')::int;
  end if;
  if pl.strokes = 0 and g.holes_per_day > 0
     and public.golf_started_on(p_challenge_id, caller, today) >= g.holes_per_day then
    raise exception 'That''s % hole% today. More tomorrow.', g.holes_per_day, case when g.holes_per_day = 1 then '' else 's' end;
  end if;

  res := public.golf_strike(p_challenge_id, caller, p_club, v_yards, p_aim, p_power, p_timing, null, today);
  if (res ->> 'finished')::boolean then
    perform public.golf_check_end(p_challenge_id, true);
  end if;
  return res;
end;
$$;

create or replace function public.golf_play_walks(p_challenge_id uuid, p_user uuid, p_all boolean)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.golf_games%rowtype;
  pl public.golf_players%rowtype;
  h jsonb;
  wk record;
  today date := public.soccer_today(p_user);
  bank int;
  dist numeric;
  club text;
  yd int;
  n int := 0;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.golf_games where challenge_id = p_challenge_id;
  for wk in
    select w.id, w.day, w.steps, w.started_at from public.hound_walks w
    where w.user_id = p_user and w.day <@ public.golf_days(c)
      and (p_all or w.day < today)
      and w.ended_at - w.started_at >= interval '10 minutes'
      and w.started_at > coalesce((select p.walks_through from public.golf_players p where p.challenge_id = p_challenge_id and p.user_id = p_user), '-infinity')
    order by w.started_at
  loop
    select * into pl from public.golf_players p where p.challenge_id = p_challenge_id and p.user_id = p_user for update;
    exit when pl.finished_at is not null;
    update public.golf_players p set walks_through = wk.started_at where p.challenge_id = p_challenge_id and p.user_id = p_user;
    continue when pl.strokes = 0 and g.holes_per_day > 0
      and public.golf_started_on(p_challenge_id, p_user, wk.day) >= g.holes_per_day;
    bank := (public.golf_banks(p_challenge_id, p_user) ->> 'yards')::int;
    h := public.golf_hole_of(p_challenge_id, g.course_id, public.golf_course_no(pl.hole));
    dist := sqrt(power((h -> 'pin' ->> 'd')::numeric - pl.ball_d, 2) + power((h -> 'pin' ->> 'lat')::numeric - pl.ball_lat, 2));
    club := case when pl.lie = 'green' then 'putter' else public.golf_auto_club(dist) end;
    yd := least(greatest(round(dist)::int, 1), public.golf_club_max(club), wk.steps / (public.golf_cfg()).steps_per_yard, bank);
    continue when yd < 1;
    if club <> 'putter' then
      club := public.golf_auto_club(yd);
    end if;
    perform public.golf_strike(p_challenge_id, p_user, club, yd, 0, 0,
      round(((public.rally_js_rand(public.rally_js_hash(wk.id::text || ':golf')) - 0.5) * 0.4)::numeric, 3), wk.id, wk.day);
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.golf_view(p_challenge_id uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.golf_games%rowtype;
  me public.golf_players%rowtype;
  today date;
  status text;
  started int := 0;
  banks jsonb;
  k public.golf_courses%rowtype;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.golf_games where challenge_id = p_challenge_id;
  if c.id is null or g.challenge_id is null then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = caller)
     and not exists (select 1 from public.golf_players p where p.challenge_id = p_challenge_id and p.user_id = caller) then
    raise exception 'not authorized';
  end if;
  select * into k from public.golf_courses where id = g.course_id;
  select * into me from public.golf_players p where p.challenge_id = p_challenge_id and p.user_id = caller;
  today := public.soccer_today(caller);
  status := case when g.status = 'final' or now() >= c.ends_at then 'final'
                 when today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  if me.user_id is not null then
    banks := public.golf_banks(p_challenge_id, caller) || jsonb_build_object('power_from', (
      select coalesce(jsonb_agg(jsonb_build_object('name', w.name, 'minutes', w.minutes, 'mult', w.mult, 'power', w.power)), '[]'::jsonb)
      from public.golf_workouts(p_challenge_id, caller) w));
    started := public.golf_started_on(p_challenge_id, caller, today);
  end if;

  return jsonb_build_object(
    'course', jsonb_build_object('id', k.id, 'name', k.name, 'style', k.style, 'note', k.note,
      'holes', (select jsonb_agg(public.golf_hole_of(p_challenge_id, k.id, h.no) order by h.no) from public.golf_holes h where h.course_id = k.id)),
    -- 0401: Extreme Golf: today's weather hole by hole (the course's
    -- numbers) and its wind before the gusts.
    'extreme', case when coalesce(g.extreme, false) then jsonb_build_object(
      'mult', (public.golf_cfg()).extreme_mult,
      'days', (select jsonb_agg(jsonb_build_object('no', h.no,
          'weather', public.golf_extreme_weather(k.id, h.no, today),
          'mph', (public.golf_extreme_wind(k.id, h.no, today, 0) ->> 'mph')::int) order by h.no)
        from public.golf_holes h where h.course_id = k.id)) end,
    'holes', g.holes,
    'is_global', coalesce(c.is_global, false),
    'finish_bones', coalesce(g.finish_bones, (public.golf_cfg()).play_bones),
    'pars', (select jsonb_agg(public.golf_par(g.course_id, x) order by x) from generate_series(1, g.holes) x),
    'format', g.format,
    'hands_on', g.hands_on,
    'holes_per_day', g.holes_per_day,
    'status', status,
    'first_day', public.soccer_first_day(c),
    'last_day', upper(public.golf_days(c)) - 1,
    'me', me.user_id,
    'banks', banks,
    'today', case when me.user_id is null then null else jsonb_build_object(
      'holes_started', started,
      'can_start', status = 'live' and me.finished_at is null and g.hands_on
        and (g.holes_per_day = 0 or me.strokes > 0 or started < g.holes_per_day)) end,
    'wind', case when me.user_id is null or me.finished_at is not null then null
      when coalesce(g.extreme, false) then public.golf_extreme_wind(g.course_id, public.golf_course_no(me.hole), today,
        (select coalesce(max(s.seq), 0) + 1 from public.golf_shots s where s.challenge_id = p_challenge_id and s.user_id = caller and s.hole = me.hole))
      else public.golf_wind(g.course_id, public.golf_course_no(me.hole), today) end,
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
        'user_id', p.user_id,
        'name', public.golf_name(p.user_id),
        'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id, 'background_id', pr.equipped_background_id,
        'joined', p.joined,
        'hole', p.hole,
        'strokes_on_hole', p.strokes,
        'ball', jsonb_build_object('d', p.ball_d, 'lat', p.ball_lat),
        'lie', p.lie,
        'scores', to_jsonb(p.scores),
        'total', public.golf_total(p.scores),
        'to_par', public.golf_to_par(g.course_id, p.scores),
        'thru', (select count(*) from unnest(p.scores) s where s is not null),
        'skins', (select count(*) from jsonb_array_elements(g.skins) e where e ->> 'winner' = p.user_id::text),
        'skin_bones', public.golf_skin_bones(g.skins, p.user_id),
        'match', case when g.format = 'match' then public.golf_match_text(public.golf_match_up(p_challenge_id, p.user_id)) end,
        'done', p.finished_at is not null or g.status = 'final')
      order by p.seated_at, p.user_id), '[]'::jsonb)
      from public.golf_players p
      join public.profiles pr on pr.id = p.user_id
      where p.challenge_id = p_challenge_id and (not c.is_global or p.user_id = caller)),
    'skins', g.skins,
    'carry', g.carry,
    'winner', g.winner
  );
end;
$$;


-- Admin: how Extreme Golf plays.
create or replace function public.admin_golf_extreme_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  with xg as (
    select g.challenge_id, g.course_id, c.is_global, c.ends_at
    from public.golf_games g join public.challenges c on c.id = g.challenge_id
    where g.extreme
  ), xs as (
    select s.* from public.golf_shots s join xg on xg.challenge_id = s.challenge_id
    where not public.is_test_account(s.user_id)
  ), holes as (
    select s.challenge_id, s.user_id, s.hole, max(s.score) as score, max(s.par) as par
    from public.golf_shots s where s.score is not null and not public.is_test_account(s.user_id)
    group by 1, 2, 3
  )
  select jsonb_build_object(
    'mult', (public.golf_cfg()).extreme_mult,
    'games', (select count(*) from xg),
    'live', (select count(*) from xg where xg.ends_at > now()),
    'globals', (select count(*) from xg where xg.is_global),
    'players', (select count(distinct user_id) from xs),
    'swings_7d', (select count(*) from xs where xs.created_at > now() - interval '7 days'),
    'water_share', (select round(100.0 * count(*) filter (where lie = 'water') / nullif(count(*), 0)) from xs),
    'storm_chasers', (select count(*) from public.user_achievements ua where ua.achievement_id = 'storm_chaser'
                       and not public.is_test_account(ua.user_id)),
    'to_par_hole_extreme', (select round(avg(h.score - h.par), 2) from holes h join xg on xg.challenge_id = h.challenge_id),
    'to_par_hole_normal', (select round(avg(h.score - h.par), 2) from holes h
                            where not exists (select 1 from xg where xg.challenge_id = h.challenge_id)),
    'by_weather', (select coalesce(jsonb_object_agg(w, n), '{}'::jsonb) from (
        select public.golf_extreme_weather(xg.course_id, public.golf_course_no(xs.hole), xs.day) as w, count(*) as n
        from xs join xg on xg.challenge_id = xs.challenge_id group by 1) q)
  ) into result;
  return result;
end;
$$;
revoke execute on function public.admin_golf_extreme_overview() from public, anon;
grant execute on function public.admin_golf_extreme_overview() to authenticated;

-- Admin: the Extreme Global places multiplier.
create or replace function public.admin_set_golf_extreme_mult(p_mult numeric)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if p_mult is null or p_mult < 1 or p_mult > 5 then
    raise exception 'The multiplier is 1 to 5.';
  end if;
  update public.golf_config set extreme_mult = round(p_mult, 2) where id;
end;
$$;
revoke execute on function public.admin_set_golf_extreme_mult(numeric) from public, anon;
grant execute on function public.admin_set_golf_extreme_mult(numeric) to authenticated;
