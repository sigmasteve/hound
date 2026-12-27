-- 0467: a walk, run or hike counts in full toward every game's cardio perk.
--
-- Steve, Dec 2026: "my 45 min run which had an avg HR of 153 should have
-- been considered cardio", and yes to fixing the other games too.
--
-- A walk, run or hike is Move points activity 'steps' (rate 0): its steps
-- are its Move points, so move_day_items gives the workout itself 0 and its
-- steps count only as steps. A ride or a class scored by heart rate has its
-- own steps taken off too. Each game's perk read "cardio" as the sum of
-- those net points, so a run earned no cardio perk.
--
-- Now each perk's cardio is the workout's points with its own steps added
-- back (`pts + steps`). Only the perks change: Move points, the boards and
-- every step-based score are as they were. The games (each `*_allow`, the
-- latest definition, with only that line changed): Kennel Lanes' steady
-- hand, Ramp Roll's hot ball, Breakaway's spins, Hound Pinball's Ball save,
-- Hound Range's Steady, Cricket Nets' steady eye, the 3-Point Contest's
-- Fresh legs, Hound Dunk's Hang time, Bone Pile's Fetch and Hound Craps'
-- Second wind. Fetch Trail's Treat magnet is 0466's. Games already running
-- see it from the next read of today.

-- lanes_allow: from 0313_kennel_lanes.sql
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
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  heavy := strength_pts >= 1500;
  steady := cardio_pts >= 1500;
  return next;
end;
$$;

-- ramp_allow: from 0314_ramp_roll.sql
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
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  hot := cardio_pts >= 1500;
  big := strength_pts >= 1500;
  return next;
end;
$$;

-- breakaway_allow: from 0334_breakaway.sql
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
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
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

-- pinball_allow: from 0354_pinball_free_balls.sql
CREATE OR REPLACE FUNCTION public.pinball_allow(p_challenge uuid, p_user uuid, p_day date)
 RETURNS TABLE(points integer, balls_open integer, next_ball_at integer, strength_pts integer, cardio_pts integer, save boolean, nudges integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg public.pinball_config;
begin
  select * into cfg from public.pinball_config;
  points := public.game_steps(p_challenge, p_user, p_day);
  -- 0354: the free balls, then one per per_ball Move points.
  balls_open := least(greatest(cfg.max_balls, cfg.free_balls), cfg.free_balls + points / cfg.per_ball);
  next_ball_at := case when balls_open < greatest(cfg.max_balls, cfg.free_balls) then (balls_open - cfg.free_balls + 1) * cfg.per_ball end;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  save := cardio_pts >= cfg.save_need and cfg.save_need > 0;
  nudges := case when cfg.nudge_need <= 0 then 0
                 when strength_pts >= 2 * cfg.nudge_need then 3
                 when strength_pts >= cfg.nudge_need then 2 else 0 end;
  return next;
end;
$function$;

-- range_allow: from 0369_range_sponsor_ball.sql
create or replace function public.range_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, balls int, next_at int, strength_pts int, cardio_pts int, power boolean, steady boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.range_config;
begin
  select * into cfg from public.range_config where id;
  points := public.game_steps(p_challenge, p_user, p_day);
  balls := least(cfg.max_balls, cfg.free_balls + cfg.balls_per * (points / cfg.per_pts));
  next_at := case when balls < cfg.max_balls then (points / cfg.per_pts + 1) * cfg.per_pts end;
  -- A visit to the sponsor's page today (0369): its bonus balls, on top.
  balls := balls + coalesce((select sum(r.amount) from public.sponsor_rewards r
                              where r.user_id = p_user and r.challenge_id = p_challenge and r.day = p_day and r.kind = 'ball'), 0)::int;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  power := strength_pts >= cfg.power_need;
  steady := cardio_pts >= cfg.steady_need;
  return next;
end;
$$;

-- nets_allow: from 0375_cricket_nets.sql
create or replace function public.nets_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, overs_total int, overs_started int, overs_done int,
               power boolean, steady boolean, next_over_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.nets_config%rowtype;
begin
  select * into cfg from public.nets_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  overs_total := least(cfg.overs_max, cfg.overs_free + points / cfg.over_per);
  select count(*)::int, count(*) filter (where o.done)::int into overs_started, overs_done
    from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.day = p_day;
  power := strength_pts >= cfg.strength_power;
  steady := cardio_pts >= cfg.cardio_steady;
  next_over_at := case when overs_total < cfg.overs_max then (overs_total - cfg.overs_free + 1) * cfg.over_per end;
  return next;
end;
$$;

-- threept_allow: from 0382_threept_contest.sql
create or replace function public.threept_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, rounds_total int, rounds_started int, rounds_done int,
               hot boolean, fresh boolean, next_round_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.threept_config%rowtype;
begin
  select * into cfg from public.threept_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  rounds_total := least(cfg.rounds_max, cfg.rounds_free + points / cfg.round_per);
  select count(*)::int, count(*) filter (where r.done)::int into rounds_started, rounds_done
    from public.threept_rounds r where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  hot := strength_pts >= cfg.hot_need;
  fresh := cardio_pts >= cfg.fresh_need;
  next_round_at := case when rounds_total < cfg.rounds_max then (rounds_total - cfg.rounds_free + 1) * cfg.round_per end;
  return next;
end;
$$;

-- dunk_allow: from 0384_dunk_contest.sql
create or replace function public.dunk_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, rounds_total int, rounds_started int, rounds_done int,
               hops boolean, hang boolean, next_round_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.dunk_config%rowtype;
begin
  select * into cfg from public.dunk_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  rounds_total := least(cfg.rounds_max, cfg.rounds_free + points / cfg.round_per);
  select count(*)::int, count(*) filter (where r.done)::int into rounds_started, rounds_done
    from public.dunk_rounds r where r.challenge_id = p_challenge and r.user_id = p_user and r.day = p_day;
  hops := strength_pts >= cfg.hops_need;
  hang := cardio_pts >= cfg.hang_need;
  next_round_at := case when rounds_total < cfg.rounds_max then (rounds_total - cfg.rounds_free + 1) * cfg.round_per end;
  return next;
end;
$$;

-- bone_points: from 0390_bone_pile.sql
create or replace function public.bone_points(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  pts int;
  strength int;
  cardio int;
begin
  pts := coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0)
         + public.move_points_day(p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength, cardio
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  return jsonb_build_object('all', pts, 'strength', strength, 'cardio', cardio);
end;
$$;

-- craps_allow: from 0417_hound_craps.sql
create or replace function public.craps_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, wind boolean, roller boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.craps_config%rowtype;
begin
  select * into cfg from public.craps_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts + coalesce(i.steps, 0)) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  wind := cardio_pts >= cfg.wind_cardio;
  roller := strength_pts >= cfg.roller_strength;
  return next;
end;
$$;

