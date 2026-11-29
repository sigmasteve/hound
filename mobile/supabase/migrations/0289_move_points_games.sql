-- Hound: Move points in the games (Steve, Nov 2026: "if that's going to
-- be a core part of Hound, we should expand its usage. People without
-- wearables should still be able to play the games"; then "nothing on by
-- default, 'move points' should be intentional").
--
--   Which      challenges.counts = 'move' (0270) is now allowed for every
--              kind whose day reads its own progress_snapshots: Most steps,
--              Streak, a Distance pool with a steps target, a Hunt on
--              steps, Tag/Chase, Rally, Soccer, Cricket, Baseball, Hoops,
--              H-O-R-S-E, Golf, the Derby, the Shootout, Bout and Title
--              Bout (move_counts_kind_ok). move_snapshot (0270) already
--              adds the day's Move points to those rows, so each game's
--              steps become steps plus Move points with no change to it.
--              Off unless the creator turns it on (Create), or an admin
--              does for a Global before it starts
--              (admin_set_challenge_counts).
--   Bonuses    a workout already counts in Move points, so its separate
--              bonuses are off in these challenges: the sport bonus's
--              strength boost (Rally, Soccer, Cricket, Baseball, Hoops,
--              H-O-R-S-E, the Derby, the Shootout), the Bout's cardio
--              actions, and Golf's strength and other-workout power. A
--              workout of the game's own sport keeps its bonus: the sport
--              bonus's game day (a soccer workout in Soccer, basketball in
--              Hoops, baseball in Baseball and the Derby, boxing in the
--              Bout) and Golf's golf power. game_sport_bonus and
--              game_cardio_min say so per challenge; the games call them.
--   A leak     chess_steps and roulette_progress took the most steps from
--              any of your challenges' rows, so Move points from a Move
--              race reached Chess, Slots, Long Shot, Bullseye and Roulette.
--              They read the phone's steps (raw_steps) now.
--   Admin      admin_move_games_overview: Move points challenges by game
--              (Admin → Overview → Fitness → Move points).
--
-- Run this once, after 0288, in the SQL Editor.

create or replace function public.challenge_counts_move(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.counts = 'move' from public.challenges c where c.id = p_challenge), false);
$$;
revoke execute on function public.challenge_counts_move(uuid) from public, anon, authenticated;

-- The kinds that can count Move points.
create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;

-- Runs as its owner: whoever creates a challenge can't call the helper.
create or replace function public.challenges_counts_guard()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.counts is distinct from 'move' then
    return new;
  end if;
  if not public.move_counts_kind_ok(new) then
    raise exception 'This kind of challenge can''t count Move points.';
  end if;
  return new;
end;
$$;
revoke execute on function public.challenges_counts_guard() from public, anon, authenticated;
drop trigger if exists challenges_counts_guard on public.challenges;
create trigger challenges_counts_guard
  before insert or update of counts, kind, distance_goal_unit, scoring_method on public.challenges
  for each row execute procedure public.challenges_counts_guard();

-- The sport bonus for one challenge: in a Move points challenge, only a
-- workout of the game's own sport (its game day) counts; strength is off.
create or replace function public.game_sport_bonus(p_challenge uuid, p_user uuid, p_day date, p_kind text)
returns table (strength_min integer, strength integer, game_day boolean, game_day_min integer, workout text)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  b record;
begin
  select * into b from public.sport_day_bonus(p_user, p_day, p_kind);
  if public.challenge_counts_move(p_challenge) then
    return query select 0, 0, coalesce(b.game_day, false), coalesce(b.game_day_min, 0), b.workout;
  else
    return query select b.strength_min, b.strength, b.game_day, b.game_day_min, b.workout;
  end if;
end;
$$;
revoke execute on function public.game_sport_bonus(uuid, uuid, date, text) from public, anon, authenticated;

-- The Bout's cardio minutes (2 more actions at 20): none in a Move points
-- challenge; its own sport's workout (boxing) is the camp, kept above.
create or replace function public.game_cardio_min(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when public.challenge_counts_move(p_challenge) then 0 else public.bout_cardio_min(p_user, p_day) end;
$$;
revoke execute on function public.game_cardio_min(uuid, uuid, date) from public, anon, authenticated;

-- ── The games, calling the per-challenge versions ──

CREATE OR REPLACE FUNCTION public.chess_steps(p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select greatest(
    coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0),
    coalesce((select max(coalesce(ps.raw_steps, ps.steps)) from public.progress_snapshots ps where ps.user_id = p_user and ps.day = p_day), 0),
    coalesce((select c.steps from public.chess_claims c where c.user_id = p_user and c.day = p_day), 0));
$function$;

CREATE OR REPLACE FUNCTION public.roulette_progress(p_user uuid, p_task text, p_day date)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz text := coalesce((select p.time_zone from public.profiles p where p.id = p_user), 'America/New_York');
begin
  case p_task
    when 'steps' then
      return greatest(
        coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0),
        coalesce((select max(coalesce(ps.raw_steps, ps.steps)) from public.progress_snapshots ps where ps.user_id = p_user and ps.day = p_day), 0));
    when 'workout' then
      return coalesce((
        select sum(coalesce(w.duration_min, w.logged_min, 0))::int from public.workout_history w
        where w.user_id = p_user
          and w.occurred_at >= (p_day - 1)::timestamp at time zone 'utc'
          and w.occurred_at < (p_day + 2)::timestamp at time zone 'utc'
          and (w.occurred_at at time zone tz)::date = p_day), 0);
    when 'water' then
      return coalesce((select sum(l.ml)::int from public.water_log l where l.user_id = p_user and l.day = p_day), 0);
    when 'walk' then
      return coalesce((select floor(sum(extract(epoch from (w.ended_at - w.started_at))) / 60)::int from public.hound_walks w where w.user_id = p_user and w.day = p_day), 0);
    when 'cheer' then
      return (select count(*)::int from public.challenge_reactions r where r.from_user = p_user and r.day = p_day)
        + (select count(*)::int from public.nudges n
           where n.from_user = p_user
             and n.created_at >= (p_day - 1)::timestamp at time zone 'utc'
             and n.created_at < (p_day + 2)::timestamp at time zone 'utc'
             and (n.created_at at time zone tz)::date = p_day);
    when 'goals' then
      return case when public.doors_evidence(p_user, 'goal_day', p_day, null) then 1 else 0 end;
    else
      return 0;
  end case;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ring_day(p_game text, p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  steps int := public.derby_steps_today(p_challenge_id, p_user, p_day);
  b record;
  cardio int := public.game_cardio_min(p_challenge_id, p_user, p_day);
  earned int;
  used int := public.ring_used(p_game, p_challenge_id, p_user, p_day);
begin
  select * into b from public.game_sport_bonus(p_challenge_id, p_user, p_day, 'bout');
  earned := least(10, steps / 1500) + case when cardio >= 20 then 2 else 0 end;
  return jsonb_build_object('steps', steps, 'earned', earned, 'used', used, 'left', greatest(0, earned - used),
    'next_at', case when steps >= 15000 then null else (steps / 1500 + 1) * 1500 end,
    'cardio', cardio >= 20, 'cardio_min', cardio,
    'strength', coalesce(b.strength, 0) > 0, 'camp', coalesce(b.game_day, false), 'camp_workout', b.workout,
    'kd_needs', case when coalesce(b.strength, 0) > 0 then 2 else 3 end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.tb_tape_side(p_challenge_id uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  p public.tb_players%rowtype;
  first_day date;
  strength_days int := 0;
  d date;
  b record;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into p from public.tb_players x where x.challenge_id = p_challenge_id and x.user_id = p_user;
  first_day := public.soccer_first_day(c);
  for d in select generate_series(first_day, first_day + 4, interval '1 day')::date loop
    select * into b from public.game_sport_bonus(p_challenge_id, p_user, d, 'bout');
    if coalesce(b.strength, 0) > 0 then
      strength_days := strength_days + 1;
    end if;
  end loop;
  return jsonb_build_object(
    'id', p_user, 'name', public.bout_name(p_user),
    'initials', (select pr.initials from public.profiles pr where pr.id = p_user),
    'icon_id', (select pr.equipped_icon_id from public.profiles pr where pr.id = p_user),
    'pos', (select l.pos from public.tb_ladder(p_challenge_id) l where l.user_id = p_user),
    'pts', p.pts, 'wins', p.wins, 'losses', p.losses, 'draws', p.draws, 'kos', p.kos,
    'downs_against', p.downs_against,
    'thrown', (select count(*) from public.tb_punches x where x.challenge_id = p_challenge_id and x.user_id = p_user and not exists (
                 select 1 from public.tb_fights f where f.id = x.fight_id and f.title)),
    'landed', (select count(*) from public.tb_punches x where x.challenge_id = p_challenge_id and x.user_id = p_user and x.landed
                 and not exists (select 1 from public.tb_fights f where f.id = x.fight_id and f.title)),
    'slips_tried', (select count(*) from public.tb_punches x where x.challenge_id = p_challenge_id and x.target = p_user and x.slip in ('slipped', 'missed')),
    'slipped', (select count(*) from public.tb_punches x where x.challenge_id = p_challenge_id and x.target = p_user and x.slip = 'slipped'),
    'best_punch', (select x.punch from public.tb_punches x where x.challenge_id = p_challenge_id and x.user_id = p_user and x.landed
                   group by x.punch order by sum(x.points) desc limit 1),
    'guard', (select g.guard from public.tb_guards g where g.challenge_id = p_challenge_id and g.user_id = p_user
              group by g.guard order by count(*) desc limit 1),
    'steps_a_day', (select round(avg(ps.steps))::int from public.progress_snapshots ps where ps.challenge_id = p_challenge_id and ps.user_id = p_user
                      and ps.day between first_day and first_day + 4),
    'strength_days', strength_days);
end;
$function$;

CREATE OR REPLACE FUNCTION public.sport_bonus_for(p_challenge_id uuid, p_user uuid, p_day date, p_kind text)
 RETURNS TABLE(strength_min integer, strength integer, game_day boolean, game_day_min integer, workout text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  b record;
begin
  select * into b from public.game_sport_bonus(p_challenge_id, p_user, p_day, p_kind);
  if b.strength > 0 or b.game_day then
    insert into public.sport_bonus_log (challenge_id, user_id, day, kind, strength, game_day)
      values (p_challenge_id, p_user, p_day, p_kind, b.strength, b.game_day)
      on conflict (challenge_id, user_id, day) do update
        set strength = greatest(sport_bonus_log.strength, excluded.strength),
            game_day = sport_bonus_log.game_day or excluded.game_day;
  end if;
  return query select b.strength_min, b.strength, b.game_day, b.game_day_min, b.workout;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sport_bonuses(p_challenge_id uuid, p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  d date;
begin
  select * into c from public.challenges where id = p_challenge_id;
  if not found
     or (not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = caller)
         and not exists (select 1 from public.profiles x where x.id = caller and x.is_admin)) then
    raise exception 'not authorized';
  end if;
  if public.sport_bonus_sport(c.kind::text) is null then
    raise exception 'That isn''t a sports game.';
  end if;
  d := coalesce(p_day, (now() at time zone coalesce((select p.time_zone from public.profiles p where p.id = caller), 'America/New_York'))::date);
  return jsonb_build_object(
    'day', d,
    'sport', public.sport_bonus_sport(c.kind::text),
    'enabled', coalesce((select cfg.enabled from public.sport_bonus_config cfg limit 1), false),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
          'user_id', cp.user_id, 'strength_min', b.strength_min, 'strength', b.strength,
          'game_day', b.game_day, 'game_day_min', b.game_day_min, 'workout', b.workout)
        order by cp.user_id)
      from public.challenge_participants cp
      cross join lateral public.game_sport_bonus(p_challenge_id, cp.user_id, d, c.kind::text) b
      where cp.challenge_id = p_challenge_id
    ), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION public.baseball_live_state(p_challenge_id uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  g public.baseball_games%rowtype;
  me public.baseball_players%rowtype;
  ft text;
  today date;
  first_day date;
  mine int := 0;
  pitcher uuid;
  catcher uuid;
  ps int := 0;
  approach text;
  shift text;
  pressure double precision := 0;
  bn record;
  earned int := 0;
  taken int := 0;
  waiting int := 0;
  pwaiting int := 0;
  ready int := 0;
  next_at int;
  o public.baseball_live_abs%rowtype;
  pend public.baseball_live_pitches%rowtype;
  open_j jsonb;
  abs_j jsonb := '[]'::jsonb;
  reason text;
  gdm double precision := coalesce((select cf.game_day_make from public.sport_bonus_config cf limit 1), 0);
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.baseball_games where challenge_id = p_challenge_id;
  if c.id is null or g.challenge_id is null then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  select * into me from public.baseball_players p where p.challenge_id = p_challenge_id and p.user_id = p_user and p.joined;
  select 0 as strength, false as game_day into bn;

  if me.id is not null then
    ft := case when me.team = 'a' then 'b' else 'a' end;
    mine := public.baseball_steps(p_challenge_id, me.player_id, today, first_day);
    pitcher := public.baseball_holder(p_challenge_id, ft, 'p');
    catcher := public.baseball_holder(p_challenge_id, ft, 'c');
    ps := public.baseball_steps(p_challenge_id, pitcher, today, first_day);
    approach := (public.baseball_pick_of(p_challenge_id, today, pitcher)).approach;
    shift := (public.baseball_pick_of(p_challenge_id, today, catcher)).shift;
    pressure := public.baseball_live_pressure(ps, mine);
    select * into bn from public.game_sport_bonus(p_challenge_id, p_user, today, 'baseball');
    earned := least(6, floor(mine::numeric / 3000))::int;
    next_at := case when earned < 6 then (earned + 1) * 3000 end;
    -- 0231: the day's at-bats count both roles; each role keeps 3 waiting.
    select count(*) filter (where a.day = today), count(*) filter (where a.used_day is null and a.role = 'bat'),
        count(*) filter (where a.used_day is null and a.role = 'pitch')
      into taken, waiting, pwaiting
      from public.baseball_live_abs a where a.challenge_id = p_challenge_id and a.user_id = p_user;
    ready := greatest(0, least(earned - taken, 3 - waiting));

    select * into o from public.baseball_live_abs a
      where a.challenge_id = p_challenge_id and a.user_id = p_user and a.status = 'open' and a.role = 'bat' order by a.n limit 1;
    if o.id is not null then
      select * into pend from public.baseball_live_pitches lp where lp.ab_id = o.id and lp.call is null order by lp.pitch_no desc limit 1;
      open_j := jsonb_build_object('ab', o.n, 'pitch_no', o.pitches, 'balls', o.balls, 'strikes', o.strikes,
        'pending', case when pend.ab_id is not null then
          jsonb_build_object('kind', pend.kind, 'mph', pend.mph, 'in_zone', pend.in_zone, 'ms', pend.ms, 'px', pend.px, 'py', pend.py) end);
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
        'n', a.n, 'day', a.day, 'result', a.result, 'contact', a.contact, 'aim', a.aim, 'fielder_pos', a.fielder_pos,
        'late', a.late, 'pitches', a.pitches, 'used', a.used_day is not null, 'inning', a.used_inning) order by a.n), '[]'::jsonb)
      into abs_j
      from public.baseball_live_abs a
      where a.challenge_id = p_challenge_id and a.user_id = p_user and a.status = 'done' and a.role = 'bat'
        and (a.day = today or a.used_day is null);
  end if;

  reason := case
    when not g.hands_on then 'This game plays itself.'
    when me.id is null then 'You''re not playing in this game.'
    when g.status <> 'active' or today > first_day + g.innings + 2 then 'This game is over.'
    when today < first_day then 'The game hasn''t started yet.'
    when exists (select 1 from public.baseball_days bd where bd.challenge_id = p_challenge_id and bd.day = today)
      then 'Today''s inning is already played.'
    when o.id is not null then null
    when earned - taken <= 0 and taken >= 6 then 'That''s all your at-bats today.'
    when earned - taken <= 0 then 'No at-bats ready: your next one comes at ' || to_char(next_at, 'FM999,999,999') || ' steps.'
    when waiting >= 3 then '3 at-bats waiting for your turn in the order.'
  end;

  return jsonb_build_object(
    'hands_on', g.hands_on,
    'can_bat', reason is null,
    'reason', reason,
    'day', today,
    'inning', g.inning,
    'team', me.team,
    'steps', mine,
    'ab_steps', 3000,
    'earned', earned,
    'taken', taken,
    'waiting', waiting,
    'pitched_waiting', pwaiting,
    'cap', 6,
    'steal_jump', (select jsonb_build_object('jump_ms', j.jump_ms, 'slide', j.slide, 'grade', public.baseball_jump_grade(j.jump_ms),
        'used', j.used_inning is not null, 'safe', j.safe)
      from public.baseball_steal_jumps j where j.challenge_id = p_challenge_id and j.user_id = p_user and j.day = today),
    'ready', ready,
    'next_at', next_at,
    'pitcher', case when pitcher is not null then jsonb_build_object(
      'name', coalesce((select case when pr.use_username and pr.username is not null then pr.username else pr.name end
                          from public.profiles pr where pr.id = pitcher),
                       (select b.name from public.challenge_bots b where b.id = pitcher), 'The pitcher'),
      'steps', ps) end,
    'pressure', round(pressure::numeric, 3),
    'bands', jsonb_build_object(
      'barrel', round(public.baseball_live_band('barrel', pressure, true)),
      'solid', round(public.baseball_live_band('solid', pressure, true)),
      'weak', round(public.baseball_live_band('weak', pressure, true)),
      'foul', round(public.baseball_live_band('foul', pressure, true))),
    'power', jsonb_build_object('strength', coalesce(bn.strength, 0), 'pw', 1 + 0.25 * coalesce(bn.strength, 0)),
    'open', open_j,
    'abs', abs_j,
    '_player', me.player_id,
    '_team', me.team,
    '_ft', ft,
    '_first_day', first_day,
    '_pitcher', pitcher,
    '_ps', ps,
    '_approach', approach,
    '_shift', shift,
    '_open', o.id,
    '_strength', coalesce(bn.strength, 0),
    '_gd', case when coalesce(bn.game_day, false) then gdm else 0 end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.derby_live(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.derby_games%rowtype;
  p public.derby_players%rowtype;
  d public.derby_days%rowtype;
  pend public.derby_swings%rowtype;
  today date;
  first_day date;
  day_no int;
  stage int;
  steps int;
  earned int;
  thrown int;
  strength int;
  v_rank int;
  v_shown int;
  v_reason text;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.derby_games where challenge_id = p_challenge_id;
  if c.id is null or c.kind::text <> 'derby' or g.challenge_id is null then
    raise exception 'That isn''t a Home Run Derby.';
  end if;
  select * into p from public.derby_players x where x.challenge_id = p_challenge_id and x.user_id = caller;
  today := public.soccer_today(caller);
  first_day := public.soccer_first_day(c);
  day_no := greatest(1, least(c.duration_days, today - first_day + 1));
  stage := public.derby_stage(c.duration_days, day_no);
  steps := public.derby_steps_today(p_challenge_id, caller, today);
  earned := least(20, steps / 1000);
  select count(*) into thrown from public.derby_swings s where s.challenge_id = p_challenge_id and s.user_id = caller and s.day = today;
  select * into pend from public.derby_swings s
    where s.challenge_id = p_challenge_id and s.user_id = caller and s.result is null
    order by s.id desc limit 1;
  select b.strength into strength from public.game_sport_bonus(p_challenge_id, caller, today, 'baseball') b;
  select * into d from public.derby_days x where x.challenge_id = p_challenge_id and x.user_id = caller and x.day = today;
  select count(*) into v_shown from public.derby_swings s where s.challenge_id = p_challenge_id and s.user_id = caller and s.day = today and s.golden;
  select x.pos into v_rank from public.derby_positions(p_challenge_id) x where x.user_id = caller;
  v_reason := case when pend.id is not null then null else public.derby_reason(p_challenge_id, caller) end;

  return jsonb_build_object(
    'day', today, 'day_no', day_no, 'days', c.duration_days, 'stage', stage,
    'mph', public.derby_mph(stage), 'factor', public.derby_factor(stage), 'ms', public.derby_ms(stage),
    'bands', public.derby_bands(public.derby_factor(stage)),
    'steps', steps, 'swings_earned', earned, 'swings_taken', thrown,
    'swings_left', greatest(0, least(earned, 20) - thrown),
    'next_swing_at', case when earned >= 20 then null else (earned + 1) * 1000 end,
    'cap', 20,
    'goldens', jsonb_build_object(
      'shown', v_shown,
      -- A golden ball still to come today (not which pitch).
      'due_next', d.day is null or (d.golden1 > thrown) or (d.golden2 is not null and d.golden2 > thrown),
      'second_unlocks_at', 15000,
      'second_unlocked', steps >= 15000),
    'power', jsonb_build_object('steps_ft', public.derby_steps_ft(steps), 'workout_ft', public.derby_workout_ft(strength)),
    'pending', case when pend.id is null then null else jsonb_build_object(
      'n', pend.n, 'golden', pend.golden, 'mph', pend.mph, 'ms', pend.ms, 'px', pend.px, 'py', pend.py,
      'bands', public.derby_bands(pend.factor)) end,
    'joined', p.user_id is not null,
    'me', case when p.user_id is null then null else jsonb_build_object(
      'hrs', p.hrs, 'longest_ft', p.longest_ft, 'rank', v_rank, 'moonshots', p.moonshots,
      'goldens_hit', p.goldens_hit, 'sign_hits', p.sign_hits, 'swings', p.swings) end,
    'field', (select count(*) from public.derby_players x where x.challenge_id = p_challenge_id),
    'recent', (select coalesce(jsonb_agg(public.derby_swing_json(s) order by s.id desc), '[]'::jsonb) from (
      select * from public.derby_swings s where s.challenge_id = p_challenge_id and s.user_id = caller and s.result is not null
      order by s.id desc limit 8) s),
    'sponsor', case when c.sponsor_name is null then null else jsonb_build_object(
      'name', c.sponsor_name, 'logo_url', c.sponsor_logo_url, 'color', c.sponsor_color,
      'sign_bones', g.sign_bones, 'sign_cap', g.sign_cap, 'sign_hits', coalesce(p.sign_hits, 0)) end,
    'can_swing', pend.id is not null or v_reason is null,
    'reason', v_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.derby_swing(p_challenge_id uuid, p_timing_ms integer, p_tap_x double precision, p_tap_y double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.derby_games%rowtype;
  p public.derby_players%rowtype;
  s public.derby_swings%rowtype;
  f numeric;
  a numeric;
  t integer;
  base int;
  steps int;
  strength int;
  v_steps_ft int;
  v_workout_ft int;
  v_ft int;
  v_dir text;
  v_result text;
  v_moon boolean := false;
  v_sign boolean := false;
  v_sign_paid boolean := false;
  v_counts int := 0;
  v_msg text;
  v_rank int;
  v_swung int;
  v_left int;
  v_hrs int;
  v_d double precision := 0;
  v_dpen double precision := 0;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.derby_games where challenge_id = p_challenge_id;
  if c.id is null or c.kind::text <> 'derby' or g.challenge_id is null then
    raise exception 'That isn''t a Home Run Derby.';
  end if;
  select * into p from public.derby_players x where x.challenge_id = p_challenge_id and x.user_id = caller for update;
  if p.user_id is null then
    raise exception 'Join the Derby to swing.';
  end if;
  select * into s from public.derby_swings x
    where x.challenge_id = p_challenge_id and x.user_id = caller and x.result is null
    order by x.id desc limit 1 for update;
  if s.id is null then
    raise exception 'Pitch first.';
  end if;

  f := s.factor;
  t := case when p_timing_ms is null then null else greatest(-2000, least(2000, p_timing_ms)) end;
  -- 0231: where you swung, against where the meatball crossed.
  if t is not null and p_tap_x is not null and p_tap_y is not null and s.px is not null then
    v_d := sqrt(power(least(3, greatest(-3, p_tap_x)) - s.px, 2) + power(least(3, greatest(-3, p_tap_y)) - s.py, 2));
    v_dpen := 60 * greatest(0, v_d - 0.2);
  end if;
  steps := public.derby_steps_today(p_challenge_id, caller, s.day);
  select b.strength into strength from public.game_sport_bonus(p_challenge_id, caller, s.day, 'baseball') b;
  v_steps_ft := public.derby_steps_ft(steps);
  v_workout_ft := public.derby_workout_ft(strength);

  if t is null then
    v_result := 'take';
    v_msg := 'You have to swing in a derby. That one''s an out.';
  else
    a := round(sqrt(power(t, 2) + power(v_dpen, 2))::numeric, 1);
    base := public.derby_base_ft(a, f);
    if base is null and a > 120 * f then
      v_result := 'whiff';
      v_msg := 'Swing and a miss: way ' || case when t < 0 then 'early' else 'late' end || '.';
    elsif base is null then
      -- A long fly ball off the end of the bat: caught at the wall.
      v_result := 'fly_out';
      v_ft := round(340 - (a / f - 70))::int;
      v_dir := public.derby_dir(t, f);
      v_msg := 'Caught at the wall: a little ' || case when t < 0 then 'early' else 'late' end || '.';
    else
      v_ft := least(500, base + v_steps_ft + v_workout_ft - round(a / f * 0.2)::int);
      v_dir := public.derby_dir(t, f);
      if v_ft >= public.derby_fence(a, f) then
        v_result := 'hr';
        v_moon := v_ft >= 475;
        v_counts := (case when v_moon then 2 else 1 end) * (case when s.golden then 2 else 1 end);
        if c.sponsor_name is not null and g.sign_bones > 0 and a <= 20 * f and v_ft between 410 and 445
           and public.derby_rand(p_challenge_id::text || ':' || caller::text || ':' || s.day::text || ':' || s.n || ':sign') < 0.35 then
          v_sign := true;
          v_sign_paid := p.sign_hits < g.sign_cap;
        end if;
        v_msg := case
          when s.golden then 'Golden ball, out of the park: it counts as ' || v_counts || ' home runs.'
          when v_moon then 'Moonshot! ' || v_ft || ' ft: that counts as two.'
          when v_sign and v_sign_paid then 'Off the sign! +' || g.sign_bones || ' Bones from ' || c.sponsor_name || '.'
          when v_sign then 'Off the sign! ' || v_ft || ' ft.'
          when a <= 10 * f and v_workout_ft > 0 then 'Gone! ' || v_ft || ' ft. Barreled: your workout added ' || v_workout_ft || ' feet.'
          else 'Gone! ' || v_ft || ' ft.' end;
      else
        v_result := 'fly_out';
        v_msg := 'Caught at the wall: a little ' || case when t < 0 then 'early' else 'late' end || '.';
      end if;
    end if;
  end if;

  if t is not null and v_dpen > abs(t) and v_result in ('whiff', 'fly_out') then
    v_msg := case when v_result = 'whiff' then 'Swung right past it: tap right on the ball.'
      else 'Off the end of the bat, caught at the wall: tap right on the ball.' end;
  end if;

  update public.derby_swings set timing = t, result = v_result, ft = v_ft, dir = v_dir, moonshot = v_moon,
      tap_x = p_tap_x, tap_y = p_tap_y, miss = case when p_tap_x is null or t is null then null else v_d end,
      sign = v_sign, sign_paid = v_sign_paid, counts = v_counts, swung_at = now()
    where id = s.id;
  update public.derby_players set
      swings = swings + 1,
      hrs = hrs + v_counts,
      moonshots = moonshots + case when v_moon then 1 else 0 end,
      goldens_hit = goldens_hit + case when s.golden and v_result = 'hr' then 1 else 0 end,
      sign_hits = sign_hits + case when v_sign then 1 else 0 end,
      longest_ft = case when v_result = 'hr' and (longest_ft is null or v_ft > longest_ft) then v_ft else longest_ft end,
      longest_at = case when v_result = 'hr' and (longest_ft is null or v_ft > longest_ft) then now() else longest_at end
    where challenge_id = p_challenge_id and user_id = caller
    returning * into p;

  select x.pos into v_rank from public.derby_positions(p_challenge_id) x where x.user_id = caller;
  select count(*) into v_swung from public.derby_positions(p_challenge_id);
  -- The top 10, once the field's big enough to mean something.
  if v_swung >= 20 and v_rank <= 10 and p.top10_at is null then
    update public.derby_players set top10_at = now() where challenge_id = p_challenge_id and user_id = caller;
    perform public.derby_notify(p_challenge_id, caller, c.name,
      'You''re into the top 10: #' || v_rank || ' with ' || p.hrs || ' home runs. Keep swinging.');
  end if;
  select greatest(0, least(20, steps / 1000) - count(*))::int into v_left
    from public.derby_swings x where x.challenge_id = p_challenge_id and x.user_id = caller and x.day = s.day;

  return jsonb_build_object(
    'result', v_result, 'ft', v_ft, 'dir', v_dir, 'moonshot', v_moon, 'golden', s.golden,
    'sign', v_sign, 'sign_paid', v_sign_paid, 'counts', v_counts,
    'hrs', p.hrs, 'longest_ft', p.longest_ft, 'rank', v_rank, 'swings_left', v_left,
    'power', jsonb_build_object('steps_ft', v_steps_ft, 'workout_ft', v_workout_ft),
    'message', v_msg,
    'px', s.px, 'py', s.py, 'timing', t,
    'miss', case when p_tap_x is null or t is null then null else round(v_d::numeric, 2) end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.hoops_live_state(p_challenge_id uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  g public.hoops_games%rowtype;
  me public.hoops_players%rowtype;
  d public.hoops_players%rowtype;
  today date;
  first_day date;
  reg int;
  day_no int;
  per int;
  mine int := 0;
  theirs int := 0;
  their_def text := 'none';
  bn record;
  base int := 0;
  earned int := 0;
  taken int := 0;
  ready int := 0;
  next_at int;
  share double precision := 0.5;
  sh numeric;
  sa numeric;
  streak int := 0;
  l record;
  shots jsonb := '[]'::jsonb;
  today_pts int := 0;
  reason text;
  gdm double precision := coalesce((select cf.game_day_make from public.sport_bonus_config cf limit 1), 0);
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.hoops_games where challenge_id = p_challenge_id;
  if c.id is null or g.challenge_id is null then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  reg := public.hoops_reg_days(g.days_per_quarter);
  day_no := today - first_day + 1;
  per := case when day_no between 1 and reg then public.hoops_period_of(day_no, g.days_per_quarter) end;
  select * into me from public.hoops_players p where p.challenge_id = p_challenge_id and p.user_id = p_user and p.joined;

  if me.id is not null then
    mine := public.hoops_steps(p_challenge_id, p_user, today);
    select * into d from public.hoops_players x where x.id = public.hoops_defender_of(me.id) and x.joined;
    if d.id is not null then
      theirs := public.hoops_steps(p_challenge_id, d.player_id, today);
    end if;
    their_def := public.hoops_defense(p_challenge_id, case when me.team = 'home' then 'away' else 'home' end, today);
    select * into bn from public.game_sport_bonus(p_challenge_id, p_user, today, 'hoops');
    base := least(5, floor(mine::numeric / g.shot_steps))::int;
    earned := base + coalesce(bn.strength, 0) + case when coalesce(bn.game_day, false) then 1 else 0 end;
    next_at := case when base < 5 then (base + 1) * g.shot_steps end;
    select coalesce(sum(public.hoops_steps(p_challenge_id, x.player_id, today)) filter (where x.team = 'home'), 0),
           coalesce(sum(public.hoops_steps(p_challenge_id, x.player_id, today)) filter (where x.team = 'away'), 0)
      into sh, sa from public.hoops_players x where x.challenge_id = p_challenge_id and x.joined;
    share := case when sh + sa = 0 then 0.5 when me.team = 'home' then sh / (sh + sa) else sa / (sh + sa) end;
    for l in select * from public.hoops_live_shots s where s.challenge_id = p_challenge_id and s.day = today and s.seat = me.id order by s.n loop
      taken := taken + 1;
      today_pts := today_pts + l.pts + coalesce(l.putback_pts, 0);
      streak := case when l.made then streak + 1 else 0 end;
      if l.putback_made is not null then
        streak := case when l.putback_made then streak + 1 else 0 end;
      end if;
      shots := shots || jsonb_build_object('n', l.n, 'kind', l.kind, 'quality', l.quality, 'made', l.made, 'pts', l.pts,
        'dunk', l.dunk and l.made, 'on_fire', l.on_fire,
        'putback', case when l.putback_made is not null then jsonb_build_object('made', l.putback_made, 'pts', l.putback_pts) end);
    end loop;
    ready := greatest(0, earned - taken);
  end if;

  reason := case
    when not g.hands_on then 'This game plays itself.'
    when me.id is null then 'You''re not playing in this game.'
    when g.status <> 'active' then 'This game is over.'
    when day_no < 1 then 'The game hasn''t started yet.'
    when day_no > reg then 'Not a game day.'
    when day_no <= g.days_played or exists (select 1 from public.hoops_days hd where hd.challenge_id = p_challenge_id and hd.day = today)
      then 'Today''s already been played.'
    when ready = 0 and next_at is null then 'That''s all your shots today.'
    when ready = 0 then 'No shots ready: your next one comes at ' || to_char(next_at, 'FM999,999,999') || ' steps.'
  end;

  return jsonb_build_object(
    'hands_on', g.hands_on,
    'can_shoot', reason is null,
    'reason', reason,
    'day', today,
    'day_no', case when day_no between 1 and reg then day_no end,
    'period', per,
    'label', case when per is not null then public.hoops_label(per) end,
    'steps', mine,
    'shot_steps', g.shot_steps,
    'earned', earned,
    'taken', taken,
    'ready', ready,
    'next_at', next_at,
    'defender', case when d.id is not null then jsonb_build_object('name', public.hoops_name(d.id), 'steps', theirs) end,
    'their_defense', their_def,
    'windows', jsonb_build_object(
      'drive', round(public.hoops_window('drive', mine, theirs)::numeric, 3),
      'mid', round(public.hoops_window('mid', mine, theirs)::numeric, 3),
      'three', round(public.hoops_window('three', mine, theirs)::numeric, 3)),
    'streak', streak,
    'today_pts', today_pts,
    'shots', shots,
    '_seat', me.id,
    '_team', me.team,
    '_theirs', theirs,
    '_share', share,
    '_gd', case when coalesce(bn.game_day, false) then gdm else 0 end
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.shootout_kick(p_challenge_id uuid, p_zone integer, p_power integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  p public.shootout_players%rowtype;
  today date;
  stage int;
  f numeric;
  w numeric;
  pw int;
  n int;
  seed text;
  v_reason text;
  v_pos int;
  is_golden boolean;
  lean numeric[];
  r numeric;
  v_dive int;
  v_strike text;
  v_perfect boolean := false;
  v_strength int;
  v_result text;
  v_points int := 0;
  v_msg text;
  v_rank int;
  v_kicked int;
  v_left int;
  col int;
  v_top boolean;
  side text;
begin
  select * into c from public.challenges where id = p_challenge_id;
  if c.id is null or c.kind::text <> 'shootout' then
    raise exception 'That isn''t a Hound Shootout.';
  end if;
  if p_zone is null or p_zone not between 0 and 5 then
    raise exception 'Aim at one of the six spots.';
  end if;
  select * into p from public.shootout_players x where x.challenge_id = p_challenge_id and x.user_id = caller for update;
  v_reason := public.shootout_reason(p_challenge_id, caller);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(caller);
  stage := public.derby_stage(c.duration_days, today - public.soccer_first_day(c) + 1);
  f := public.derby_factor(stage);
  w := public.shootout_width(p_zone, f);
  pw := greatest(0, least(100, coalesce(p_power, 0)));
  select count(*) + 1 into n from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller and k.day = today;
  seed := p_challenge_id::text || ':' || caller::text || ':' || today::text || ':' || n;
  is_golden := n = public.shootout_golden_n(p_challenge_id, caller, today);
  col := p_zone % 3;
  v_top := p_zone in (0, 2);
  side := case col when 0 then 'left' when 1 then 'down the middle' else 'right' end;

  if n = 1 then
    -- Where you stood when today's first kick came, for "moved today".
    select x.pos into v_pos from public.shootout_positions(p_challenge_id) x where x.user_id = caller;
    update public.shootout_players set pos_mark = v_pos, pos_mark_day = today
      where challenge_id = p_challenge_id and user_id = caller;
  end if;

  -- The keeper commits from your habits, before he sees this one.
  lean := public.shootout_keeper_lean(p_challenge_id, caller);
  r := public.derby_rand(seed || ':dive');
  v_dive := case when r < lean[1] then 0 when r < lean[1] + lean[2] then 1 else 2 end;
  select b.strength into v_strength from public.game_sport_bonus(p_challenge_id, caller, today, 'soccer') b;
  v_strength := coalesce(v_strength, 0);

  v_strike := public.shootout_strike(p_zone, pw, f);
  if v_strike = 'held' then
    v_result := 'held';
    v_msg := 'Too soft: the keeper holds it.';
  elsif v_strike = 'over' then
    v_result := 'over';
    v_msg := case when p_zone = 4 then 'Skied it over the bar.' else 'Too much on it: over the bar.' end;
  elsif v_strike = 'wide' then
    v_result := 'wide';
    v_msg := 'Too much on it: wide of the post.';
  else
    v_perfect := abs(pw - public.shootout_center()) <= w * 0.35;
    if v_dive <> col then
      v_result := 'goal';
    elsif public.derby_rand(seed || ':save') < public.shootout_save_chance(p_zone, v_perfect, v_strength) then
      v_result := 'saved';
    else
      v_result := 'goal';
    end if;
    if v_result = 'goal' then
      v_points := (case when v_top then 2 else 1 end) * (case when is_golden then 2 else 1 end);
      v_msg := case
        when is_golden and v_top then 'Golden ball, top bins: that''s 4 goals!'
        when is_golden then 'Golden ball: that goal counts double.'
        when v_top and v_dive = col then 'Top bins! He guessed right and still couldn''t reach it. 2 goals.'
        when v_top then 'Top bins! 2 goals.'
        when v_dive = col and v_strength > 0 then 'Goal! He went the right way, but your pace beat him.'
        when v_dive = col then 'Goal! He went the right way and couldn''t keep it out.'
        when v_dive = 1 then 'Goal! He stayed home and watched it go in.'
        else 'Goal! You sent him the wrong way.' end;
    else
      v_msg := case
        when lean[col + 1] >= 0.5 then 'Saved! He''s reading you: you keep going ' || side || '.'
        when v_perfect then 'Saved! A great stop from a perfect strike.'
        else 'Saved! He guessed right.' end;
    end if;
  end if;

  insert into public.shootout_kicks (challenge_id, user_id, day, n, zone, power, stage, width, golden, dive, perfect, pace, result, points)
    values (p_challenge_id, caller, today, n, p_zone, pw, stage, w, is_golden, v_dive, v_perfect, v_strength, v_result, v_points);

  update public.shootout_players set
      kicks = kicks + 1,
      points = points + v_points,
      goals = goals + case when v_result = 'goal' then 1 else 0 end,
      top_bins = top_bins + case when v_result = 'goal' and v_top then 1 else 0 end,
      saved = saved + case when v_result = 'saved' then 1 else 0 end,
      missed = missed + case when v_result in ('held', 'over', 'wide') then 1 else 0 end,
      goldens_scored = goldens_scored + case when v_result = 'goal' and is_golden then 1 else 0 end,
      cur_streak = case when v_result = 'goal' then cur_streak + 1 else 0 end,
      best_streak = case when v_result = 'goal' and cur_streak + 1 > best_streak then cur_streak + 1 else best_streak end,
      best_streak_at = case when v_result = 'goal' and cur_streak + 1 > best_streak then now() else best_streak_at end,
      last_goal_at = case when v_result = 'goal' then now() else last_goal_at end
    where challenge_id = p_challenge_id and user_id = caller
    returning * into p;

  select x.pos into v_rank from public.shootout_positions(p_challenge_id) x where x.user_id = caller;
  select count(*) into v_kicked from public.shootout_positions(p_challenge_id);
  -- The top 10, once the field's big enough to mean something.
  if v_kicked >= 20 and v_rank <= 10 and p.top10_at is null then
    update public.shootout_players set top10_at = now() where challenge_id = p_challenge_id and user_id = caller;
    perform public.shootout_notify(p_challenge_id, caller, c.name,
      'You''re into the top 10: #' || v_rank || ' with ' || p.points || ' goals. Keep shooting.');
  end if;
  v_left := greatest(0, least(20, public.derby_steps_today(p_challenge_id, caller, today) / 1000) - n);

  return jsonb_build_object(
    'n', n, 'zone', p_zone, 'power', pw, 'golden', is_golden, 'dive', v_dive, 'perfect', v_perfect,
    'result', v_result, 'points', v_points, 'pace', v_strength,
    'total', p.points, 'goals', p.goals, 'kicks', p.kicks, 'streak', p.cur_streak, 'best_streak', p.best_streak,
    'rank', v_rank, 'kicks_left', v_left,
    'golden_next', n + 1 = public.shootout_golden_n(p_challenge_id, caller, today),
    'lean', to_jsonb(public.shootout_keeper_lean(p_challenge_id, caller)),
    'message', v_msg);
end;
$function$;

CREATE OR REPLACE FUNCTION public.shootout_live(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.shootout_games%rowtype;
  p public.shootout_players%rowtype;
  today date;
  day_no int;
  stage int;
  f numeric;
  steps int;
  earned int;
  taken int;
  strength int;
  lean numeric[];
  v_rank int;
  v_reason text;
  v_golden_n int;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.shootout_games where challenge_id = p_challenge_id;
  if c.id is null or c.kind::text <> 'shootout' or g.challenge_id is null then
    raise exception 'That isn''t a Hound Shootout.';
  end if;
  select * into p from public.shootout_players x where x.challenge_id = p_challenge_id and x.user_id = caller;
  today := public.soccer_today(caller);
  day_no := greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1));
  stage := public.derby_stage(c.duration_days, day_no);
  f := public.derby_factor(stage);
  steps := public.derby_steps_today(p_challenge_id, caller, today);
  earned := least(20, steps / 1000);
  select count(*) into taken from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller and k.day = today;
  select b.strength into strength from public.game_sport_bonus(p_challenge_id, caller, today, 'soccer') b;
  lean := public.shootout_keeper_lean(p_challenge_id, caller);
  v_golden_n := public.shootout_golden_n(p_challenge_id, caller, today);
  select x.pos into v_rank from public.shootout_positions(p_challenge_id) x where x.user_id = caller;
  v_reason := public.shootout_reason(p_challenge_id, caller);

  return jsonb_build_object(
    'day', today, 'day_no', day_no, 'days', c.duration_days, 'stage', stage, 'factor', f,
    'center', public.shootout_center(),
    'widths', (select jsonb_agg(public.shootout_width(z, f) order by z) from generate_series(0, 5) z),
    'perfect_share', 0.35,
    'steps', steps, 'kicks_earned', earned, 'kicks_taken', taken,
    'kicks_left', greatest(0, least(earned, 20) - taken),
    'next_kick_at', case when earned >= 20 then null else (earned + 1) * 1000 end,
    'cap', 20,
    'golden_next', taken + 1 = v_golden_n,
    'golden_done', taken >= v_golden_n,
    'golden_n', v_golden_n,
    'pace', jsonb_build_object('strength', coalesce(strength, 0),
      'cut', case when coalesce(strength, 0) >= 2 then 20 when strength = 1 then 10 else 0 end),
    'keeper', jsonb_build_object('lean', to_jsonb(lean),
      'reads', (select count(*) from (select 1 from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller limit 10) z)),
    'joined', p.user_id is not null,
    'me', case when p.user_id is null then null else jsonb_build_object(
      'points', p.points, 'goals', p.goals, 'kicks', p.kicks, 'top_bins', p.top_bins, 'saved', p.saved, 'missed', p.missed,
      'cur_streak', p.cur_streak, 'best_streak', p.best_streak, 'rank', v_rank) end,
    'zones', (select jsonb_agg(jsonb_build_object(
        'kicks', (select count(*) from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller and k.zone = z),
        'goals', (select count(*) from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller and k.zone = z and k.result = 'goal'))
      order by z) from generate_series(0, 5) z),
    'field', (select count(*) from public.shootout_players x where x.challenge_id = p_challenge_id),
    'recent', (select coalesce(jsonb_agg(public.shootout_kick_json(k) order by k.id desc), '[]'::jsonb) from (
      select * from public.shootout_kicks k where k.challenge_id = p_challenge_id and k.user_id = caller
      order by k.id desc limit 8) k),
    'sponsor', case when c.sponsor_name is null then null else jsonb_build_object(
      'name', c.sponsor_name, 'logo_url', c.sponsor_logo_url, 'color', c.sponsor_color) end,
    'can_kick', v_reason is null,
    'reason', v_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.golf_workouts(p_challenge_id uuid, p_user uuid)
 RETURNS TABLE(name text, minutes integer, mult integer, power integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with c as (select * from public.challenges where id = p_challenge_id),
  cfg as (select * from public.golf_config where id),
  tz as (select coalesce((select p.time_zone from public.profiles p where p.id = p_user), 'America/New_York') as z),
  w as (
    select w.name, least(greatest(coalesce(w.duration_min, 0), 0), 180) as minutes,
      case
        when w.name ~* 'golf' then cfg.golf_mult
        when w.name ~* '(strength|weight|functional|lift|resistance|crossfit|cross training|core training|kettlebell)' then cfg.strength_mult
        else cfg.other_mult end as mult
    from public.workout_history w, c, cfg, tz
    where w.user_id = p_user
      and w.occurred_at >= (lower(public.golf_days(c)) - 1)::timestamp at time zone 'utc'
      and w.occurred_at < (upper(public.golf_days(c)) + 1)::timestamp at time zone 'utc'
      and (w.occurred_at at time zone tz.z)::date <@ public.golf_days(c)
      and (w.occurred_at at time zone tz.z)::date >= public.golf_bank_from(p_challenge_id, p_user)
      and (not public.challenge_counts_move(p_challenge_id) or w.name ~* 'golf')
  )
  select w.name, sum(w.minutes)::int, w.mult, sum(w.minutes * w.mult)::int
  from w group by w.name, w.mult order by sum(w.minutes * w.mult) desc, w.name;
$function$;

-- ── Globals: an admin turns it on (or off) before the challenge starts ──

create or replace function public.admin_set_challenge_counts(p_challenge uuid, p_counts text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_counts not in ('steps', 'move') then
    raise exception 'Steps or Move points.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then
    raise exception 'That challenge isn''t there.';
  end if;
  if c.counts is distinct from p_counts and now() >= c.starts_at then
    raise exception 'Only before it starts.';
  end if;
  update public.challenges set counts = p_counts where id = p_challenge;
end;
$$;
revoke execute on function public.admin_set_challenge_counts(uuid, text) from public, anon;
grant execute on function public.admin_set_challenge_counts(uuid, text) to authenticated;

-- ── Admin → Overview → Fitness → Move points: by game ──

create or replace function public.admin_move_games_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('kind', x.kind, 'challenges', x.n, 'live', x.live, 'people', x.people, 'global', x.global)
                     order by x.n desc, x.kind)
    from (
      select c.kind::text kind, count(*) n,
             count(*) filter (where c.starts_at <= now() and c.ends_at > now()) live,
             count(*) filter (where c.is_global) global,
             (select count(distinct cp.user_id) from public.challenge_participants cp
               join public.challenges c2 on c2.id = cp.challenge_id
               where c2.counts = 'move' and c2.kind = c.kind) people
      from public.challenges c where c.counts = 'move' group by c.kind) x), '[]');
end;
$$;
revoke execute on function public.admin_move_games_overview() from public, anon;
grant execute on function public.admin_move_games_overview() to authenticated;
