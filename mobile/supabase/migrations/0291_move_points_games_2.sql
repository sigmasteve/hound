-- Hound: Move points in the games, the second batch (Steve, Nov 2026).
--
--   Which      Chess, Paw Slots, Long Shot, Bullseye, Houndopoly, Daily
--              Doors, Pack Wars and Hound Roulette can count Move points
--              too (move_counts_kind_ok; still off unless turned on).
--              These read a person's day, not the challenge's own row, so
--              they now read it per challenge:
--                game_steps(challenge, person, day)      Chess, Slots, Long
--                  Shot, Bullseye: chess_steps, plus the day's Move points
--                  in a Move points challenge
--                game_day_steps(challenge, person, day)  Houndopoly, Doors,
--                  Pack Wars: the phone's daily total, plus Move points
--              and Roulette's steps task, duels and targets, Doors' steps
--              door and its target, the same way. Every function that
--              used the per-person versions is redefined from its current
--              text with only those calls changed.
--   Bonuses    a workout is already in the Move points, so its separate
--              bonus is off in a Move points challenge (0289's rule):
--              Slots' workout spins, Long Shot's workout rounds and steady
--              hold, Chess's pieces freed by a workout, Houndopoly's
--              workout card. A workout of the game's own sport keeps it:
--              archery steadies Bullseye (game_workout_min). A workout
--              that is a task (a Doors door, a Roulette slot) stays a task.
--   A leak     a day row the server adds for a Move points challenge
--              (0270's move_refresh_day, raw_steps empty) isn't the
--              phone's steps: chess_steps and roulette_progress skip it.
--
-- Run this once, after 0290, in the SQL Editor.

create or replace function public.move_counts_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;

-- The phone's steps for a person's day across their challenges (for
-- Chess, Slots, Long Shot, Bullseye), plus Move points in a Move points
-- challenge.
create or replace function public.game_steps(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select public.chess_steps(p_user, p_day)
    + case when public.challenge_counts_move(p_challenge) then public.move_points_day(p_user, p_day) else 0 end;
$$;
revoke execute on function public.game_steps(uuid, uuid, date) from public, anon, authenticated;

-- The phone's daily total (Houndopoly, Doors, Pack Wars), plus Move
-- points in a Move points challenge.
create or replace function public.game_day_steps(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0)
    + case when public.challenge_counts_move(p_challenge) then public.move_points_day(p_user, p_day) else 0 end;
$$;
revoke execute on function public.game_day_steps(uuid, uuid, date) from public, anon, authenticated;

-- A day's workout minutes for a game's bonus: in a Move points challenge
-- only its own sport's (archery, for Bullseye).
create or replace function public.game_workout_min(p_challenge uuid, p_user uuid, p_day date)
returns integer
language plpgsql
stable
security definer set search_path = public
as $$
declare
  k text := (select c.kind::text from public.challenges c where c.id = p_challenge);
  tz text;
begin
  if not public.challenge_counts_move(p_challenge) then
    return public.chess_workout_min(p_user, p_day);
  end if;
  if k is distinct from 'bullseye' then
    return 0;
  end if;
  tz := coalesce((select p.time_zone from public.profiles p where p.id = p_user), 'America/New_York');
  return coalesce((
    select sum(coalesce(w.duration_min, w.logged_min, 0))::int from public.workout_history w
    where w.user_id = p_user and w.name ~* 'archery'
      and w.occurred_at >= (p_day - 1)::timestamp at time zone 'utc'
      and w.occurred_at < (p_day + 2)::timestamp at time zone 'utc'
      and (w.occurred_at at time zone tz)::date = p_day), 0);
end;
$$;
revoke execute on function public.game_workout_min(uuid, uuid, date) from public, anon, authenticated;

-- Daily Doors: the steps door against Move points, and its target from
-- the last week's Move points days; every other door as it was.
create or replace function public.doors_evidence(p_challenge uuid, p_user uuid, p_task text, p_day date, p_target integer)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if p_task = 'steps' and public.challenge_counts_move(p_challenge) then
    return public.game_day_steps(p_challenge, p_user, p_day) >= p_target;
  end if;
  return public.doors_evidence(p_user, p_task, p_day, p_target);
end;
$$;
revoke execute on function public.doors_evidence(uuid, uuid, text, date, integer) from public, anon, authenticated;

create or replace function public.doors_steps_target(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when not public.challenge_counts_move(p_challenge) then public.doors_steps_target(p_user, p_day)
              else (select case when avg(x.v) is null then 5000
                                else least(30000, greatest(3000, (round(avg(x.v) * 1.1 / 500) * 500)::int)) end
                    from (select public.game_day_steps(p_challenge, p_user, d::date) v
                          from generate_series(p_day - 7, p_day - 1, interval '1 day') d) x
                    where x.v > 0) end;
$$;
revoke execute on function public.doors_steps_target(uuid, uuid, date) from public, anon, authenticated;

-- Roulette: the steps task and duels count Move points; the steps
-- target comes from the last week's Move points days.
create or replace function public.roulette_progress(p_challenge uuid, p_user uuid, p_task text, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select public.roulette_progress(p_user, p_task, p_day)
    + case when p_task = 'steps' and public.challenge_counts_move(p_challenge) then public.move_points_day(p_user, p_day) else 0 end;
$$;
revoke execute on function public.roulette_progress(uuid, uuid, text, date) from public, anon, authenticated;

create or replace function public.roulette_avg(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when not public.challenge_counts_move(p_challenge) then public.roulette_avg(p_user, p_day)
              else coalesce((select round(avg(x.v))::int
                             from (select public.game_day_steps(p_challenge, p_user, d::date) v
                                   from generate_series(p_day - 7, p_day - 1, interval '1 day') d) x
                             where x.v > 0), 5000) end;
$$;
revoke execute on function public.roulette_avg(uuid, uuid, date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.chess_steps(p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select greatest(
    coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0),
    coalesce((select max(case when ps.raw_steps is not null then ps.raw_steps when ps.move_pts > 0 then 0 else ps.steps end) from public.progress_snapshots ps where ps.user_id = p_user and ps.day = p_day), 0),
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
        coalesce((select max(case when ps.raw_steps is not null then ps.raw_steps when ps.move_pts > 0 then 0 else ps.steps end) from public.progress_snapshots ps where ps.user_id = p_user and ps.day = p_day), 0));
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

CREATE OR REPLACE FUNCTION public.slots_granted(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select least(s.max_step_spins, public.game_steps(p_challenge_id, p_user, p_day) / s.steps_per_spin)
       + case when public.game_workout_min(p_challenge_id, p_user, p_day) >= s.workout_min then s.workout_spins else 0 end
  from public.slots_settings s;
$function$;
revoke execute on function public.slots_granted(uuid, uuid, date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.longshot_granted(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select least(s.max_rounds, public.game_steps(p_challenge_id, p_user, p_day) / s.steps_per_round)
    + public.longshot_workout_rounds(public.game_workout_min(p_challenge_id, p_user, p_day))
  from public.longshot_settings s;
$function$;
revoke execute on function public.longshot_granted(uuid, uuid, date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bullseye_granted(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select least(s.max_ends, public.game_steps(p_challenge_id, p_user, p_day) / s.steps_per_end) * s.arrows_per_end from public.bullseye_settings s;
$function$;
revoke execute on function public.bullseye_granted(uuid, uuid, date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.chess_free_for(p_challenge_id uuid, p_user uuid, p_bot text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_user is null then public.chess_free_letters(case p_bot when 'easy' then 4000 when 'medium' then 7000 else 10000 end, 0)
    -- 0239: the better of today and yesterday, so a piece freed yesterday
    -- is still free this morning.
    else public.chess_free_letters(
      greatest(public.game_steps(p_challenge_id, p_user, public.soccer_today(p_user)), public.game_steps(p_challenge_id, p_user, public.soccer_today(p_user) - 1)),
      greatest(public.game_workout_min(p_challenge_id, p_user, public.soccer_today(p_user)), public.game_workout_min(p_challenge_id, p_user, public.soccer_today(p_user) - 1)))
  end;
$function$;
revoke execute on function public.chess_free_for(uuid, uuid, text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.roulette_target(p_challenge_id uuid, p_task text, p_stake text, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  si int := case p_stake when 'safe' then 1 when 'bold' then 2 else 3 end;
  water int;
begin
  case p_task
    when 'steps' then
      return least(30000, greatest(2000, (round(public.roulette_avg(p_challenge_id, p_user, p_day) * (array[1.0, 1.25, 1.6])[si] / 500) * 500)::int));
    when 'workout' then
      return (array[10, 20, 35])[si];
    when 'water' then
      water := coalesce((select w.target_ml from public.water_goals w where w.user_id = p_user), 1893);
      return round(water * (array[0.5, 1.0, 1.25])[si])::int;
    when 'walk' then
      return (array[10, 20, 30])[si];
    when 'cheer' then
      return (array[1, 2, 4])[si];
    else
      return null;
  end case;
end;
$function$;
revoke execute on function public.roulette_target(uuid, text, text, uuid, date) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.slots_left(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select greatest(0, coalesce(d.carried_in + d.bought - d.used, 0) + public.slots_granted(p_challenge_id, p_user, p_day))
  from (select 1) one
  left join public.slots_days d on d.challenge_id = p_challenge_id and d.user_id = p_user and d.day = p_day;
$function$;

CREATE OR REPLACE FUNCTION public.slots_spin(p_challenge_id uuid, p_lines integer, p_bet integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  today date;
  d public.slots_days%rowtype;
  cost int;
  left_now int;
  stops int[];
  li int;
  rows int[];
  res jsonb;
  wins jsonb := '[]'::jsonb;
  base int := 0;
  best int := 0;
  won int;
begin
  c := public.slots_live(p_challenge_id, me);
  if p_lines is null or p_lines not in (1, 3, 5) then
    raise exception 'Play 1, 3 or 5 lines.';
  end if;
  if p_bet is null or p_bet not in (1, 2, 3, 5) then
    raise exception 'Bet 1, 2, 3 or 5 a line.';
  end if;
  today := public.soccer_today(me);
  perform public.slots_day_row(p_challenge_id, me, today);
  select * into d from public.slots_days where challenge_id = p_challenge_id and user_id = me and day = today for update;
  cost := p_lines * p_bet;
  left_now := greatest(0, d.carried_in + d.bought - d.used + public.slots_granted(p_challenge_id, me, today));
  if left_now < cost then
    raise exception 'That needs % spins and you have %.', cost, left_now;
  end if;
  stops := array[floor(random() * 20)::int, floor(random() * 20)::int, floor(random() * 20)::int];
  for li in 1 .. p_lines loop
    rows := public.slots_line_rows(li);
    res := public.slots_pay(array[public.slots_symbol(0, stops[1], rows[1]), public.slots_symbol(1, stops[2], rows[2]), public.slots_symbol(2, stops[3], rows[3])]);
    if (res ->> 'n')::int > 0 then
      wins := wins || jsonb_build_array(res || jsonb_build_object('line', li));
      base := base + (res ->> 'n')::int;
      best := greatest(best, (res ->> 'n')::int);
    end if;
  end loop;
  won := base * p_bet;
  update public.slots_days set used = used + cost where challenge_id = p_challenge_id and user_id = me and day = today;
  insert into public.slots_players (challenge_id, user_id) values (p_challenge_id, me) on conflict do nothing;
  update public.slots_players set coins = coins + won, updated_at = now() where challenge_id = p_challenge_id and user_id = me;
  insert into public.slots_spins (challenge_id, user_id, day, lines, bet, cost, stops, wins, base, best, coins)
  values (p_challenge_id, me, today, p_lines, p_bet, cost, stops, wins, base, best, won);
  return jsonb_build_object('stops', to_jsonb(stops), 'wins', wins, 'base', base, 'won', won,
    'coins', (select p.coins from public.slots_players p where p.challenge_id = p_challenge_id and p.user_id = me),
    'left', left_now - cost);
end;
$function$;

CREATE OR REPLACE FUNCTION public.slots_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  s public.slots_settings%rowtype;
  g public.slots_games%rowtype;
  today date;
  day_no int;
  d public.slots_days%rowtype;
  steps int;
  wmin int;
  from_steps int;
  n int;
  pool int;
  my_coins int := 0;
  my_team text;
  my_rank int;
  places_w int;
  w_total int;
  rest_n int;
  board jsonb;
  team_board jsonb := '[]'::jsonb;
  mates jsonb := '[]'::jsonb;
  team_prizes jsonb := '[]'::jsonb;
  k int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind::text <> 'slots' then
    raise exception 'That isn''t a Paw Slots challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) and not c.is_global then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into s from public.slots_settings;
  select * into g from public.slots_games where challenge_id = p_challenge_id;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  day_no := today - public.soccer_first_day(c) + 1;
  if day_no between 1 and c.duration_days and c.score_settled_at is null
     and exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    d := public.slots_day_row(p_challenge_id, me, today);
  end if;
  steps := public.game_steps(p_challenge_id, me, today);
  wmin := public.game_workout_min(p_challenge_id, me, today);
  from_steps := least(s.max_step_spins, steps / s.steps_per_spin);
  select count(*)::int into n from public.challenge_participants cp where cp.challenge_id = p_challenge_id;
  pool := public.slots_pool(p_challenge_id);
  select p.coins, p.team into my_coins, my_team from public.slots_players p where p.challenge_id = p_challenge_id and p.user_id = me;
  my_coins := coalesce(my_coins, 0);
  select 1 + count(*) into my_rank from public.slots_players p where p.challenge_id = p_challenge_id and p.coins > my_coins;

  -- The solo ladder as it stands: the places there are, and the rest's share.
  places_w := (select coalesce(sum(public.slots_place_weight(i)), 0) from generate_series(1, least(n, 10)) i);
  rest_n := greatest(0, n - 10);
  w_total := places_w + case when rest_n > 0 then 12 else 0 end;

  -- The board: the top 10, and you with your neighbours.
  with ranked as (
    select p.user_id, p.coins, p.team, rank() over (order by p.coins desc) as rnk,
           row_number() over (order by p.coins desc, p.updated_at, p.user_id) as rn
    from public.slots_players p where p.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked x where x.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'coins', r.coins, 'team', r.team, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 10 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

  if coalesce(g.teams, 0) >= 2 then
    k := (select count(distinct p.team) from public.slots_players p where p.challenge_id = p_challenge_id and p.team is not null);
    with t as (
      select p.team, count(*)::int as members, sum(p.coins)::int as total, round(sum(p.coins)::numeric / count(*), 1) as avg
      from public.slots_players p where p.challenge_id = p_challenge_id and p.team is not null group by p.team
    ),
    tr as (select t.*, rank() over (order by t.avg desc) as rnk from t),
    tw as (select coalesce(sum(public.slots_team_weight(i)), 0) as w from generate_series(1, k) i)
    select coalesce(jsonb_agg(jsonb_build_object('team', tr.team, 'rank', tr.rnk, 'members', tr.members, 'total', tr.total, 'avg', tr.avg,
             'mine', tr.team = my_team,
             'bones', case when (select w from tw) > 0 then floor(pool * public.slots_team_weight(tr.rnk)::numeric / (select w from tw))::int else 0 end)
             order by tr.rnk, tr.team), '[]'::jsonb)
      into team_board from tr;
    select coalesce(jsonb_agg(jsonb_build_object('name', public.horse_name(p.user_id), 'coins', p.coins, 'me', p.user_id = me) order by p.coins desc, p.user_id), '[]'::jsonb)
      into mates from public.slots_players p where p.challenge_id = p_challenge_id and p.team = my_team;
    team_prizes := (select coalesce(jsonb_agg(case when tw > 0 then floor(pool * public.slots_team_weight(i)::numeric / tw)::int else 0 end order by i), '[]'::jsonb)
                    from generate_series(1, k) i, (select coalesce(sum(public.slots_team_weight(j)), 0) as tw from generate_series(1, k) j) x);
  end if;

  return jsonb_build_object(
    'settings', jsonb_build_object('stepsPerSpin', s.steps_per_spin, 'maxStepSpins', s.max_step_spins, 'workoutMin', s.workout_min,
                  'workoutSpins', s.workout_spins, 'carryMax', s.carry_max, 'buyPrice', s.buy_price, 'buyCap', s.buy_cap, 'finishDays', s.finish_days),
    'name', c.name,
    'isGlobal', c.is_global,
    'dayNo', day_no,
    'days', c.duration_days,
    'endsAt', c.ends_at,
    'over', c.score_settled_at is not null or day_no > c.duration_days,
    'teams', coalesce(g.teams, 0),
    'players', n,
    'pool', pool,
    'prizes', jsonb_build_object(
      'places', (select coalesce(jsonb_agg(case when w_total > 0 then floor(pool * public.slots_place_weight(i)::numeric / w_total)::int else 0 end order by i), '[]'::jsonb)
                 from generate_series(1, least(n, 10)) i),
      'rest', case when rest_n > 0 then floor(pool * 12::numeric / w_total)::int end,
      'restMin', s.finish_min_bones),
    'teamPrizes', team_prizes,
    'me', jsonb_build_object('coins', my_coins, 'rank', my_rank, 'team', my_team,
            'joined', exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me),
            'spinDays', (select count(distinct x.day) from public.slots_spins x where x.challenge_id = p_challenge_id and x.user_id = me),
            'presses', (select count(*) from public.slots_spins x where x.challenge_id = p_challenge_id and x.user_id = me)),
    'today', jsonb_build_object('steps', steps, 'fromSteps', from_steps, 'workoutMin', wmin,
               'workoutSpins', case when wmin >= s.workout_min then s.workout_spins else 0 end,
               'carried', coalesce(d.carried_in, 0), 'bought', coalesce(d.bought, 0), 'used', coalesce(d.used, 0),
               'left', case when d.challenge_id is null then 0 else greatest(0, d.carried_in + d.bought - d.used + public.slots_granted(p_challenge_id, me, today)) end,
               'nextAt', case when from_steps >= s.max_step_spins then null else (from_steps + 1) * s.steps_per_spin end,
               'buyLeft', greatest(0, s.buy_cap - coalesce(d.bought, 0))),
    'board', board,
    'teamBoard', team_board,
    'mates', mates,
    'feed', coalesce((select jsonb_agg(jsonb_build_object('name', public.horse_name(x.user_id), 'best', x.best, 'bet', x.bet, 'lines', x.lines,
                        'coins', x.coins, 'wins', x.wins, 'at', x.created_at) order by x.created_at desc)
                      from (select * from public.slots_spins x where x.challenge_id = p_challenge_id and x.best >= 25
                            and x.created_at > now() - interval '1 day' order by x.created_at desc limit 5) x), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.bullseye_left(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select greatest(0, coalesce(d.carried_in - d.used, 0) + public.bullseye_granted(p_challenge_id, p_user, p_day))
  from (select 1) one
  left join public.bullseye_days d on d.challenge_id = p_challenge_id and d.user_id = p_user and d.day = p_day;
$function$;

CREATE OR REPLACE FUNCTION public.bullseye_game_steps(p_challenge_id uuid, p_user uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(sum(public.game_steps(p_challenge_id, p_user, d::date)), 0)::int
  from public.challenges c,
       generate_series(public.soccer_first_day(c), least(public.soccer_today(p_user), public.soccer_first_day(c) + c.duration_days - 1), interval '1 day') d
  where c.id = p_challenge_id;
$function$;

CREATE OR REPLACE FUNCTION public.bullseye_aim(p_challenge_id uuid, p_target text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  s public.bullseye_settings%rowtype;
  p public.bullseye_players%rowtype;
  today date;
  cond jsonb;
  v_world text;
  rg record;
  tg record;
  amp double precision;
  seed int := floor(random() * 2000000000)::int;
  aid bigint;
  bk public.bullseye_book%rowtype;
  drift_cm double precision := 0;
begin
  perform public.bullseye_live(p_challenge_id, me);
  select * into s from public.bullseye_settings;
  select * into p from public.bullseye_players where challenge_id = p_challenge_id and user_id = me;
  today := public.soccer_today(me);
  perform public.bullseye_day_row(p_challenge_id, me, today);
  if public.bullseye_left(p_challenge_id, me, today) < 1 then
    raise exception 'No arrows left: walk 1,500 steps for the next end.';
  end if;
  cond := public.bullseye_conditions(p_challenge_id, today);
  v_world := cond ->> 'world';
  select * into tg from public.bullseye_targets((cond ->> 'far')::int, v_world, (cond ->> 'balloons')::boolean, (cond ->> 'bounty')::boolean) x
  where x.id = p_target;
  if not found then
    raise exception 'That target isn''t on the field today.';
  end if;
  select * into rg from public.bullseye_rig(p.bow, p.arrow);
  amp := s.sway_mil * rg.sway * case when public.game_workout_min(p_challenge_id, me, today) >= s.workout_min then s.steady else 1 end;
  insert into public.bullseye_aims (challenge_id, user_id, day, target, seed, amp) values (p_challenge_id, me, today, p_target, seed, amp)
  returning id into aid;
  bk := public.bullseye_book_get(p.bow, p.arrow, v_world, tg.dist);
  if (cond ->> 'helper')::boolean then
    drift_cm := public.longshot_wind_at(cond, now()) * 0.44704 * bk.lag * 100;
  end if;
  return jsonb_build_object('aimId', aid, 'seed', seed, 'amp', round(amp::numeric, 3), 'target', p_target, 'dist', tg.dist,
    'face', tg.face, 'stars', tg.stars + rg.stars, 'kind', tg.kind, 'sight', rg.sight,
    'mark', round(public.bullseye_sight(me, p.bow, p.arrow, v_world, tg.dist)::numeric, 2),
    'learned', exists (select 1 from public.bullseye_tapes t where t.user_id = me and t.bow = p.bow and t.arrow = p.arrow and t.world = v_world and t.dist = tg.dist),
    'tof', round(bk.tof::numeric, 2), 'apex', round(bk.apex::numeric, 2),
    'helper', case when (cond ->> 'helper')::boolean then jsonb_build_object('xCm', round(drift_cm::numeric, 1)) end,
    'fullDrawMs', s.full_draw_ms,
    'conditions', cond);
end;
$function$;

CREATE OR REPLACE FUNCTION public.bullseye_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  s public.bullseye_settings%rowtype;
  p public.bullseye_players%rowtype;
  today date;
  day_no int;
  d public.bullseye_days%rowtype;
  joined boolean;
  steps int;
  wmin int;
  from_steps int;
  n int;
  pool int;
  my_rank int;
  places_w int;
  w_total int;
  rest_n int;
  cond jsonb;
  v_world text;
  game_steps int;
  board jsonb;
  targets jsonb;
  bows jsonb;
  tape jsonb;
  ends jsonb;
  rig record;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind::text <> 'bullseye' then
    raise exception 'That isn''t a Bullseye challenge.';
  end if;
  joined := exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me);
  if not joined and not c.is_global then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into s from public.bullseye_settings;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  day_no := today - public.soccer_first_day(c) + 1;
  if joined then
    insert into public.bullseye_players (challenge_id, user_id) values (p_challenge_id, me) on conflict do nothing;
  end if;
  if day_no between 1 and c.duration_days and c.score_settled_at is null and joined then
    d := public.bullseye_day_row(p_challenge_id, me, today);
  end if;
  select * into p from public.bullseye_players where challenge_id = p_challenge_id and user_id = me;
  steps := public.game_steps(p_challenge_id, me, today);
  wmin := public.game_workout_min(p_challenge_id, me, today);
  from_steps := least(s.max_ends, steps / s.steps_per_end);
  select count(*)::int into n from public.challenge_participants cp where cp.challenge_id = p_challenge_id;
  pool := public.bullseye_pool(p_challenge_id);
  select 1 + count(*) into my_rank from public.bullseye_players x where x.challenge_id = p_challenge_id and x.points > coalesce(p.points, 0);
  places_w := (select coalesce(sum(public.bullseye_place_weight(i)), 0) from generate_series(1, least(n, 10)) i);
  rest_n := greatest(0, n - 10);
  w_total := places_w + case when rest_n > 0 then 12 else 0 end;
  cond := public.bullseye_conditions(p_challenge_id, today);
  v_world := cond ->> 'world';
  game_steps := case when joined then public.bullseye_game_steps(p_challenge_id, me) else 0 end;
  select * into rig from public.bullseye_rig(coalesce(p.bow, 'recurve'), coalesce(p.arrow, 'standard'));

  with ranked as (
    select x.user_id, x.points, x.golds, x.arrows, x.best_end, x.robin_hoods, rank() over (order by x.points desc) as rnk,
           row_number() over (order by x.points desc, x.best_end desc, x.updated_at, x.user_id) as rn
    from public.bullseye_players x where x.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked y where y.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'points', r.points, 'golds', r.golds, 'arrows', r.arrows,
           'bestEnd', r.best_end, 'robinHoods', r.robin_hoods, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 10 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'dist', x.dist, 'face', x.face, 'stars', x.stars + rig.stars, 'kind', x.kind,
           'mark', round(public.bullseye_sight(me, coalesce(p.bow, 'recurve'), coalesce(p.arrow, 'standard'), v_world, x.dist)::numeric, 1),
           'learned', exists (select 1 from public.bullseye_tapes t where t.user_id = me and t.bow = coalesce(p.bow, 'recurve')
                                and t.arrow = coalesce(p.arrow, 'standard') and t.world = v_world and t.dist = x.dist),
           'tof', round((public.bullseye_book_get(coalesce(p.bow, 'recurve'), coalesce(p.arrow, 'standard'), v_world, x.dist)).tof::numeric, 2),
           'apex', round((public.bullseye_book_get(coalesce(p.bow, 'recurve'), coalesce(p.arrow, 'standard'), v_world, x.dist)).apex::numeric, 1),
           'wind10Cm', round(((public.bullseye_book_get(coalesce(p.bow, 'recurve'), coalesce(p.arrow, 'standard'), v_world, x.dist)).lag * 4.4704 * 100)::numeric),
           'bestToday', (select max(y.ring) from public.bullseye_shots y where y.challenge_id = p_challenge_id and y.user_id = me
                          and y.day = today and y.target = x.id)) order by x.dist, x.id), '[]'::jsonb)
    into targets
  from public.bullseye_targets((cond ->> 'far')::int, v_world, (cond ->> 'balloons')::boolean, (cond ->> 'bounty')::boolean) x;

  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'fps', round(b.v0 / 0.3048), 'sight', b.sight, 'starBonus', b.star_bonus,
           'sway', b.sway, 'unlockSteps', b.unlock_steps, 'unlocked', b.unlock_steps <= game_steps,
           'at70', jsonb_build_object('apex', round((public.bullseye_book_get(b.id, 'standard', 'earth', 70)).apex::numeric, 1),
                     'wind10Cm', round(((public.bullseye_book_get(b.id, 'standard', 'earth', 70)).lag * 4.4704 * 100)::numeric)),
           'apex90', round((public.bullseye_book_get(b.id, 'standard', 'earth', 90)).apex::numeric, 1)) order by b.sort), '[]'::jsonb)
    into bows
  from public.bullseye_bows b;

  -- Today's ends: each arrow's ring (or pop) and the end's total.
  select coalesce(jsonb_agg(jsonb_build_object('endNo', e.end_no, 'total', e.total, 'arrows', e.arrows) order by e.end_no), '[]'::jsonb)
    into ends
  from (select x.end_no, sum(x.points)::int as total,
               jsonb_agg(jsonb_build_object('target', x.target, 'ring', x.ring, 'x', x.x_ring, 'popped', x.popped, 'robin', x.robin,
                 'points', x.points, 'xCm', x.x_cm, 'yCm', x.y_cm) order by x.arrow_no) as arrows
        from public.bullseye_shots x where x.challenge_id = p_challenge_id and x.user_id = me and x.day = today group by x.end_no) e;

  return jsonb_build_object(
    'settings', jsonb_build_object('stepsPerEnd', s.steps_per_end, 'maxEnds', s.max_ends, 'arrowsPerEnd', s.arrows_per_end,
                  'workoutMin', s.workout_min, 'robinHood', s.robin_hood, 'bountyBones', s.bounty_bones, 'fullDrawMs', s.full_draw_ms),
    'name', c.name,
    'isGlobal', c.is_global,
    'dayNo', day_no,
    'days', c.duration_days,
    'endsAt', c.ends_at,
    'over', c.score_settled_at is not null or day_no > c.duration_days,
    'players', n,
    'pool', pool,
    'prizes', jsonb_build_object(
      'places', (select coalesce(jsonb_agg(case when w_total > 0 then floor(pool * public.bullseye_place_weight(i)::numeric / w_total)::int else 0 end order by i), '[]'::jsonb)
                 from generate_series(1, least(n, 10)) i),
      'rest', case when rest_n > 0 then floor(pool * 12::numeric / w_total)::int end,
      'restMin', s.finish_min_bones),
    'conditions', cond,
    'goldTaker', (select jsonb_build_object('name', public.horse_name(b.user_id), 'me', b.user_id = me, 'bones', b.bones)
                  from public.bullseye_bounties b where b.challenge_id = p_challenge_id and b.day = today),
    'targets', targets,
    'bows', bows,
    'ends', ends,
    'me', jsonb_build_object('joined', joined, 'points', coalesce(p.points, 0), 'rank', my_rank, 'golds', coalesce(p.golds, 0),
            'arrows', coalesce(p.arrows, 0), 'bestEnd', coalesce(p.best_end, 0), 'robinHoods', coalesce(p.robin_hoods, 0),
            'bow', coalesce(p.bow, 'recurve'), 'arrow', coalesce(p.arrow, 'standard'), 'gameSteps', game_steps,
            'shotDays', (select count(distinct x.day) from public.bullseye_shots x where x.challenge_id = p_challenge_id and x.user_id = me)),
    'today', jsonb_build_object('steps', steps, 'fromSteps', from_steps, 'workoutMin', wmin, 'steady', wmin >= s.workout_min,
               'carried', coalesce(d.carried_in, 0), 'used', coalesce(d.used, 0),
               'left', case when d.challenge_id is null then 0 else greatest(0, d.carried_in - d.used + public.bullseye_granted(p_challenge_id, me, today)) end,
               'nextAt', case when from_steps >= s.max_ends then null else (from_steps + 1) * s.steps_per_end end),
    'board', board,
    'feed', coalesce((select jsonb_agg(jsonb_build_object('name', public.horse_name(x.user_id), 'dist', x.dist, 'target', x.target,
                        'ring', x.ring, 'x', x.x_ring, 'robin', x.robin, 'popped', x.popped, 'gold', x.bounty, 'points', x.points) order by x.created_at desc)
                      from (select * from public.bullseye_shots x where x.challenge_id = p_challenge_id
                            and (x.robin or x.bounty or (x.x_ring and x.dist >= 50)) and x.created_at > now() - interval '1 day'
                            order by x.created_at desc limit 5) x), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.longshot_left(p_challenge_id uuid, p_user uuid, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select greatest(0, coalesce(d.carried_in - d.used, 0) + public.longshot_granted(p_challenge_id, p_user, p_day))
  from (select 1) one
  left join public.longshot_days d on d.challenge_id = p_challenge_id and d.user_id = p_user and d.day = p_day;
$function$;

CREATE OR REPLACE FUNCTION public.longshot_game_steps(p_challenge_id uuid, p_user uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(sum(public.game_steps(p_challenge_id, p_user, d::date)), 0)::int
  from public.challenges c,
       generate_series(public.soccer_first_day(c), least(public.soccer_today(p_user), public.soccer_first_day(c) + c.duration_days - 1), interval '1 day') d
  where c.id = p_challenge_id;
$function$;

CREATE OR REPLACE FUNCTION public.longshot_aim(p_challenge_id uuid, p_dist integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  s public.longshot_settings%rowtype;
  p public.longshot_players%rowtype;
  today date;
  cond jsonb;
  world text;
  rf record;
  amp double precision;
  seed int := floor(random() * 2000000000)::int;
  aid bigint;
  plate record;
begin
  perform public.longshot_live(p_challenge_id, me);
  select * into s from public.longshot_settings;
  select * into p from public.longshot_players where challenge_id = p_challenge_id and user_id = me;
  today := public.soccer_today(me);
  perform public.longshot_day_row(p_challenge_id, me, today);
  if public.longshot_left(p_challenge_id, me, today) < 1 then
    raise exception 'No rounds left: walk 1,000 steps for the next.';
  end if;
  cond := public.longshot_conditions(p_challenge_id, today);
  world := cond ->> 'world';
  select * into plate from public.longshot_plates((cond ->> 'far')::int, world) x where x.dist = p_dist;
  if not found then
    raise exception 'There''s no plate at % yards today.', p_dist;
  end if;
  select * into rf from public.longshot_rifle(p.caliber, p.barrel);
  amp := s.sway_mil * rf.sway * case when public.game_workout_min(p_challenge_id, me, today) >= s.workout_min then s.steady else 1 end;
  insert into public.longshot_aims (challenge_id, user_id, day, dist, seed, amp) values (p_challenge_id, me, today, p_dist, seed, amp)
  returning id into aid;
  return jsonb_build_object('aimId', aid, 'seed', seed, 'amp', round(amp::numeric, 3), 'dist', p_dist, 'size', plate.size, 'pts', plate.pts,
    'dial', round(public.longshot_dial(me, p.caliber, p.barrel, cond ->> 'place', world, p_dist)::numeric, 2),
    'learned', exists (select 1 from public.longshot_cards k where k.user_id = me and k.caliber = p.caliber and k.barrel = p.barrel
                         and k.place = cond ->> 'place' and k.world = world and k.dist = p_dist),
    'conditions', cond);
end;
$function$;

CREATE OR REPLACE FUNCTION public.longshot_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  s public.longshot_settings%rowtype;
  p public.longshot_players%rowtype;
  today date;
  day_no int;
  d public.longshot_days%rowtype;
  joined boolean;
  steps int;
  wmin int;
  from_steps int;
  from_workout int;
  n int;
  pool int;
  my_rank int;
  places_w int;
  w_total int;
  rest_n int;
  cond jsonb;
  world text;
  game_steps int;
  board jsonb;
  plates jsonb;
  rifles jsonb;
  card jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind::text <> 'longshot' then
    raise exception 'That isn''t a Long Shot challenge.';
  end if;
  joined := exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me);
  if not joined and not c.is_global then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into s from public.longshot_settings;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  day_no := today - public.soccer_first_day(c) + 1;
  if joined then
    insert into public.longshot_players (challenge_id, user_id) values (p_challenge_id, me) on conflict do nothing;
  end if;
  if day_no between 1 and c.duration_days and c.score_settled_at is null and joined then
    d := public.longshot_day_row(p_challenge_id, me, today);
  end if;
  select * into p from public.longshot_players where challenge_id = p_challenge_id and user_id = me;
  steps := public.game_steps(p_challenge_id, me, today);
  wmin := public.game_workout_min(p_challenge_id, me, today);
  from_steps := least(s.max_rounds, steps / s.steps_per_round);
  from_workout := public.longshot_workout_rounds(wmin);
  select count(*)::int into n from public.challenge_participants cp where cp.challenge_id = p_challenge_id;
  pool := public.longshot_pool(p_challenge_id);
  select 1 + count(*) into my_rank from public.longshot_players x where x.challenge_id = p_challenge_id and x.points > coalesce(p.points, 0);
  places_w := (select coalesce(sum(public.longshot_place_weight(i)), 0) from generate_series(1, least(n, 10)) i);
  rest_n := greatest(0, n - 10);
  w_total := places_w + case when rest_n > 0 then 12 else 0 end;
  cond := public.longshot_conditions(p_challenge_id, today);
  world := cond ->> 'world';
  game_steps := case when joined then public.longshot_game_steps(p_challenge_id, me) else 0 end;

  with ranked as (
    select x.user_id, x.points, x.hits, x.shots, x.longest, rank() over (order by x.points desc) as rnk,
           row_number() over (order by x.points desc, x.longest desc, x.updated_at, x.user_id) as rn
    from public.longshot_players x where x.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked y where y.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'points', r.points, 'hits', r.hits, 'shots', r.shots,
           'longest', r.longest, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 10 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

  select coalesce(jsonb_agg(jsonb_build_object('dist', x.dist, 'size', x.size, 'pts', x.pts,
           'gold', (cond ->> 'bounty')::boolean and x.dist = (cond ->> 'gold')::int,
           'hitToday', exists (select 1 from public.longshot_shots y where y.challenge_id = p_challenge_id and y.user_id = me
                                and y.day = today and y.dist = x.dist and y.hit)) order by x.dist), '[]'::jsonb)
    into plates
  from public.longshot_plates((cond ->> 'far')::int, world) x;

  select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'bullet', k.bullet, 'barrels', to_jsonb(k.barrels),
           'refBarrel', k.ref_barrel, 'unlockSteps', k.unlock_steps, 'unlocked', k.unlock_steps <= game_steps,
           'mv', k.mv, 'fpsInch', k.fps_inch, 'sway', k.sway,
           'at1000', jsonb_build_object('drop', round((public.longshot_book_get(k.id, k.ref_barrel, 'earth', 1000)).drop_mil::numeric, 1),
                       'wind10', round(((public.longshot_book_get(k.id, k.ref_barrel, 'earth', 1000)).lag * 4.4704 / 914.4 * 1000)::numeric, 1)),
           'drops', (select jsonb_agg(round((public.longshot_book_get(k.id, k.ref_barrel, 'earth', dd)).drop_mil::numeric, 1) order by dd)
                     from unnest(array[300, 600, 1000, 1500, 2000, 2500, 3000]) dd),
           'subsonicAt', (select min(dd) from unnest(array[300, 600, 1000, 1500, 2000, 2500, 3000]) dd
                          where (public.longshot_book_get(k.id, k.ref_barrel, 'earth', dd)).v_end < 1125))
           order by k.sort), '[]'::jsonb)
    into rifles
  from public.longshot_calibers k;

  if p.user_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('dist', x.dist,
             'elev', round(public.longshot_dial(me, p.caliber, p.barrel, cond ->> 'place', world, x.dist)::numeric, 1),
             'book', round((public.longshot_book_get(p.caliber, p.barrel, world, x.dist)).drop_mil::numeric, 1),
             'learned', exists (select 1 from public.longshot_cards k where k.user_id = me and k.caliber = p.caliber and k.barrel = p.barrel
                                  and k.place = cond ->> 'place' and k.world = world and k.dist = x.dist),
             'wind10', round(((public.longshot_book_get(p.caliber, p.barrel, world, x.dist)).lag * 4.4704 / (x.dist * 0.9144) * 1000)::numeric, 2),
             'tof', round((public.longshot_book_get(p.caliber, p.barrel, world, x.dist)).tof::numeric, 2)) order by x.dist), '[]'::jsonb)
      into card
    from public.longshot_plates((cond ->> 'far')::int, world) x;
  end if;

  return jsonb_build_object(
    'settings', jsonb_build_object('stepsPerRound', s.steps_per_round, 'maxRounds', s.max_rounds, 'carryMax', s.carry_max,
                  'workoutRoundMin', s.workout_round_min, 'workoutMaxMin', s.workout_max_min,
                  'workoutMin', s.workout_min, 'coldBore', s.cold_bore, 'bountyBones', s.bounty_bones, 'finishDays', s.finish_days),
    'name', c.name,
    'isGlobal', c.is_global,
    'dayNo', day_no,
    'days', c.duration_days,
    'endsAt', c.ends_at,
    'over', c.score_settled_at is not null or day_no > c.duration_days,
    'players', n,
    'pool', pool,
    'prizes', jsonb_build_object(
      'places', (select coalesce(jsonb_agg(case when w_total > 0 then floor(pool * public.longshot_place_weight(i)::numeric / w_total)::int else 0 end order by i), '[]'::jsonb)
                 from generate_series(1, least(n, 10)) i),
      'rest', case when rest_n > 0 then floor(pool * 12::numeric / w_total)::int end,
      'restMin', s.finish_min_bones),
    'conditions', cond,
    'goldTaker', (select jsonb_build_object('name', public.horse_name(b.user_id), 'me', b.user_id = me, 'dist', b.dist, 'bones', b.bones)
                  from public.longshot_bounties b where b.challenge_id = p_challenge_id and b.day = today),
    'plates', plates,
    'rifles', rifles,
    'card', coalesce(card, '[]'::jsonb),
    'me', jsonb_build_object('joined', joined, 'points', coalesce(p.points, 0), 'rank', my_rank, 'hits', coalesce(p.hits, 0),
            'shots', coalesce(p.shots, 0), 'longest', coalesce(p.longest, 0), 'caliber', coalesce(p.caliber, '65'),
            'barrel', coalesce(p.barrel, 24), 'gameSteps', game_steps,
            'shotDays', (select count(distinct x.day) from public.longshot_shots x where x.challenge_id = p_challenge_id and x.user_id = me)),
    'today', jsonb_build_object('steps', steps, 'fromSteps', from_steps, 'fromWorkout', from_workout, 'workoutMin', wmin, 'steady', wmin >= s.workout_min,
               'carried', coalesce(d.carried_in, 0), 'used', coalesce(d.used, 0),
               'left', case when d.challenge_id is null then 0 else greatest(0, d.carried_in - d.used + public.longshot_granted(p_challenge_id, me, today)) end,
               'nextAt', case when from_steps >= s.max_rounds then null else (from_steps + 1) * s.steps_per_round end),
    'board', board,
    'feed', coalesce((select jsonb_agg(jsonb_build_object('name', public.horse_name(x.user_id), 'dist', x.dist, 'center', x.center,
                        'gold', x.bounty, 'points', x.points, 'at', x.created_at) order by x.created_at desc)
                      from (select * from public.longshot_shots x where x.challenge_id = p_challenge_id and x.hit and x.dist >= 1500
                            and x.created_at > now() - interval '1 day' order by x.created_at desc limit 5) x), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('dist', x.dist, 'hit', x.hit, 'center', x.center, 'points', x.points,
                          'xIn', x.impact_x, 'yIn', x.impact_y, 'at', x.created_at) order by x.created_at desc)
                        from (select * from public.longshot_shots x where x.challenge_id = p_challenge_id and x.user_id = me
                              order by x.created_at desc limit 6) x), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.chess_state(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  g public.chess_games;
  c public.challenges%rowtype;
  cfg public.chess_settings;
  p public.chess_pos;
  my_side text;
  opp uuid;
  free text;
  their_free text;
  my_steps int;
  my_wk int;
  my_y int;
  wk_y int;
  moves jsonb := '[]'::jsonb;
  all_free boolean := false;
begin
  select * into g from public.chess_games where challenge_id = p_challenge_id;
  if g.challenge_id is null then
    raise exception 'This game never got set up.';
  end if;
  if me is null or not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to see the board.';
  end if;
  perform public.chess_tick_game(p_challenge_id);
  select * into g from public.chess_games where challenge_id = p_challenge_id;
  select * into c from public.challenges where id = p_challenge_id;
  select * into cfg from public.chess_settings;
  p := public.chess_parse(g.fen);
  my_side := case when me = g.white then 'w' when me = g.black then 'b' end;
  opp := case when my_side = 'w' then g.black else g.white end;
  my_steps := public.game_steps(p_challenge_id, me, public.soccer_today(me));
  my_wk := public.game_workout_min(p_challenge_id, me, public.soccer_today(me));
  -- 0239: yesterday counts too.
  my_y := public.game_steps(p_challenge_id, me, public.soccer_today(me) - 1);
  wk_y := public.game_workout_min(p_challenge_id, me, public.soccer_today(me) - 1);
  free := public.chess_free_letters(greatest(my_steps, my_y), greatest(my_wk, wk_y));
  their_free := public.chess_free_for(p_challenge_id, opp, g.bot);
  if g.status = 'active' and p.side = my_side then
    select coalesce(jsonb_agg(jsonb_build_object('from', public.chess_sq_name(a.fr), 'to', public.chess_sq_name(a.t), 'promo', a.promo)), '[]'::jsonb),
           coalesce(bool_or(a.all_free), false)
      into moves, all_free
      from public.chess_allowed(p, free) a;
  end if;
  return jsonb_build_object(
    'fen', g.fen,
    'status', g.status,
    'result', g.result,
    'method', g.method,
    'me', my_side,
    'turn', p.side,
    'myTurn', g.status = 'active' and p.side = my_side,
    'inCheck', public.chess_in_check(p),
    'white', jsonb_build_object('id', g.white, 'name', public.chess_name(g.white)),
    'black', case when g.bot is not null then jsonb_build_object('id', null, 'name', 'Hound bot', 'bot', g.bot)
                  when g.black is not null then jsonb_build_object('id', g.black, 'name', public.chess_name(g.black)) end,
    'bot', g.bot,
    'deadline', case when g.status = 'active' and g.turn_started_at is not null then g.turn_started_at + make_interval(hours => cfg.move_hours) end,
    'endsAt', c.ends_at,
    'misses', jsonb_build_object('w', g.white_misses, 'b', g.black_misses),
    'plies', g.plies,
    'material', public.chess_material(p.b),
    'steps', my_steps,
    'workoutMin', my_wk,
    'stepsYesterday', my_y,
    'workoutMinYesterday', wk_y,
    'freeToday', public.chess_free_letters(my_steps, my_wk),
    'free', free,
    'allFree', all_free,
    'theirSteps', case when g.bot is not null then null else public.game_steps(p_challenge_id, opp, public.soccer_today(opp)) end,
    'theirFree', their_free,
    'moves', moves,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('ply', m.ply, 'side', m.side, 'piece', m.piece, 'from', m.fr, 'to', m.t, 'promo', m.promo,
                                          'captured', m.captured, 'check', m.gave_check, 'auto', m.auto) order by m.ply)
      from public.chess_moves m where m.challenge_id = p_challenge_id
    ), '[]'::jsonb),
    'needs', jsonb_build_object('knightBishop', cfg.knight_bishop_steps, 'rook', cfg.rook_steps, 'queen', cfg.queen_steps,
                                'queenWorkout', cfg.queen_workout_min, 'moveHours', cfg.move_hours)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.chess_move(p_challenge_id uuid, p_from text, p_to text, p_promo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  g public.chess_games;
  p public.chess_pos;
  my_side text;
  free text;
  fr int;
  t int;
  ok record;
  over text;
  other uuid;
begin
  select * into g from public.chess_games where challenge_id = p_challenge_id for update;
  if g.challenge_id is null or me is null or me not in (g.white, coalesce(g.black, g.white)) then
    raise exception 'You''re not playing in this game.';
  end if;
  if g.status = 'waiting' then
    raise exception 'Waiting for your opponent to join.';
  end if;
  if g.status <> 'active' then
    raise exception 'This game is over.';
  end if;
  if now() >= (select c.ends_at from public.challenges c where c.id = p_challenge_id) then
    raise exception 'Time''s up: the game is decided on the pieces left.';
  end if;
  p := public.chess_parse(g.fen);
  my_side := case when me = g.white then 'w' else 'b' end;
  if p.side <> my_side then
    raise exception 'It''s not your move.';
  end if;
  if p_from !~ '^[a-h][1-8]$' or p_to !~ '^[a-h][1-8]$' then
    raise exception 'Pick a square on the board.';
  end if;
  fr := public.chess_sq(p_from);
  t := public.chess_sq(p_to);
  free := public.chess_free_for(p_challenge_id, me, null);
  select * into ok from public.chess_allowed(p, free) a
    where a.fr = fr and a.t = t and (a.promo is null or a.promo = coalesce(lower(p_promo), 'q'))
    limit 1;
  if ok.fr is null then
    if exists (select 1 from public.chess_legal(p) l where l.fr = fr and l.t = t) then
      raise exception 'That piece is resting: walk more to free it.';
    end if;
    raise exception 'That move isn''t allowed.';
  end if;
  over := public.chess_play(p_challenge_id, fr, t, ok.promo, me, false,
    translate('NBRQ', free, ''), ok.all_free);
  if over is null then
    if g.bot is not null then
      perform public.chess_bot_turn(p_challenge_id);
    else
      other := case when my_side = 'w' then g.black else g.white end;
      perform public.chess_notify(p_challenge_id, other, 'Hound Chess', public.chess_name(me) || ' moved. Your move.');
    end if;
  end if;
  -- 0244: a move (or the bot's answer) that ends it settles it now.
  perform public.chess_close(p_challenge_id);
  return public.chess_state(p_challenge_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.chess_bot_turn(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  g public.chess_games;
  p public.chess_pos;
  m record;
  free text;
begin
  select * into g from public.chess_games where challenge_id = p_challenge_id;
  if g.status <> 'active' or g.bot is null then
    return;
  end if;
  p := public.chess_parse(g.fen);
  if p.side <> 'b' then
    return;
  end if;
  free := public.chess_free_for(p_challenge_id, null, g.bot);
  select * into m from public.chess_bot_pick(p, g.bot, free);
  if m.fr is null then
    return;
  end if;
  perform public.chess_play(p_challenge_id, m.fr, m.t, m.promo, null, false, '', false);
end;
$function$;

CREATE OR REPLACE FUNCTION public.houndopoly_land(p_challenge_id uuid, p_day date, p_user uuid, p_steps integer, p_to integer DEFAULT NULL::integer, p_detail jsonb DEFAULT '{}'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.houndopoly_settings;
  pl public.houndopoly_players;
  sq public.houndopoly_squares;
  owner uuid;
  rent integer;
  card text;
  steps_today integer;
  low_user uuid;
  high_user uuid;
  next_idx integer;
begin
  select * into s from public.houndopoly_settings;
  select * into pl from public.houndopoly_players where challenge_id = p_challenge_id and user_id = p_user for update;
  if not found then
    return;
  end if;

  if p_to is not null then
    update public.houndopoly_players set position = p_to, updated_at = now()
      where challenge_id = p_challenge_id and user_id = p_user;
  else
    if pl.position + p_steps >= 24 then
      update public.houndopoly_players set cash = cash + s.pass_start_cash, updated_at = now()
        where challenge_id = p_challenge_id and user_id = p_user;
      perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'passed_start', 0, s.pass_start_cash);
    end if;
    update public.houndopoly_players set position = (position + p_steps) % 24, updated_at = now()
      where challenge_id = p_challenge_id and user_id = p_user;
  end if;
  select * into pl from public.houndopoly_players where challenge_id = p_challenge_id and user_id = p_user;
  select * into sq from public.houndopoly_squares where idx = pl.position;
  perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'moved', pl.position, p_steps, null, p_detail);

  if sq.kind = 'property' then
    select owner_id into owner from public.houndopoly_deeds where challenge_id = p_challenge_id and idx = sq.idx;
    if owner is null then
      if not pl.bankrupt then
        update public.houndopoly_players set pending_idx = sq.idx, updated_at = now()
          where challenge_id = p_challenge_id and user_id = p_user;
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'landed_for_sale', sq.idx, sq.price);
      end if;
    elsif owner = p_user then
      perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'landed_own', sq.idx);
    else
      rent := public.houndopoly_rent(p_challenge_id, sq.idx);
      perform public.houndopoly_pay(p_challenge_id, p_day, p_user, owner, rent, 'rent', sq.idx);
    end if;

  elsif sq.kind = 'vet' then
    perform public.houndopoly_pay(p_challenge_id, p_day, p_user, null, s.vet_cost, 'vet', sq.idx);

  elsif sq.kind in ('dog_park', 'water_bowl', 'start') then
    perform public.houndopoly_log(p_challenge_id, p_day, p_user, sq.kind, sq.idx);

  elsif sq.kind = 'dog_house' then
    perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'visiting', sq.idx);

  elsif sq.kind = 'fetch' then
    steps_today := public.game_day_steps(p_challenge_id, p_user, p_day);
    card := (array['workout_bonus', 'streak_advance', 'fewest_steps', 'big_day_again', 'go_to_dog_house'])[1 + floor(random() * 5)::int];

    if card = 'workout_bonus' then
      if not public.challenge_counts_move(p_challenge_id) and exists (select 1 from public.workout_history w where w.user_id = p_user and (w.occurred_at at time zone 'utc')::date = p_day) then
        update public.houndopoly_players set cash = cash + 100, updated_at = now() where challenge_id = p_challenge_id and user_id = p_user;
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, 100, null, jsonb_build_object('card', card, 'hit', true));
      else
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, 0, null, jsonb_build_object('card', card, 'hit', false));
      end if;

    elsif card = 'streak_advance' then
      if exists (select 1 from public.goal_streaks g where g.user_id = p_user and g.last_hit_on >= p_day) then
        -- The next square for sale, going round; none left means nothing.
        select q.idx into next_idx
        from public.houndopoly_squares q
        where q.kind = 'property'
          and not exists (select 1 from public.houndopoly_deeds d where d.challenge_id = p_challenge_id and d.idx = q.idx)
        order by (q.idx - pl.position + 24) % 24
        limit 1;
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', next_idx is not null, 'to', next_idx));
        if next_idx is not null then
          perform public.houndopoly_land(p_challenge_id, p_day, p_user, (next_idx - pl.position + 24) % 24, null, jsonb_build_object('card', card));
        end if;
      else
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', false));
      end if;

    elsif card = 'fewest_steps' then
      select t.user_id into low_user
      from public.houndopoly_players hp
      left join public.daily_step_totals t on t.user_id = hp.user_id and t.day = p_day
      where hp.challenge_id = p_challenge_id and not hp.bankrupt
      order by public.game_day_steps(p_challenge_id, hp.user_id, p_day) asc, hp.user_id limit 1;
      select hp.user_id into high_user
      from public.houndopoly_players hp
      left join public.daily_step_totals t on t.user_id = hp.user_id and t.day = p_day
      where hp.challenge_id = p_challenge_id
      order by public.game_day_steps(p_challenge_id, hp.user_id, p_day) desc, hp.user_id limit 1;
      if low_user = p_user and high_user <> p_user then
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, high_user, jsonb_build_object('card', card, 'hit', true));
        perform public.houndopoly_pay(p_challenge_id, p_day, p_user, high_user, 50, 'card_pay', sq.idx);
      else
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', false));
      end if;

    elsif card = 'big_day_again' then
      if steps_today >= s.three_dice_steps then
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', true));
        perform public.houndopoly_land(p_challenge_id, p_day, p_user, 1 + floor(random() * 6)::int, null, jsonb_build_object('card', card, 'dice', 1));
      else
        perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', false));
      end if;

    else
      perform public.houndopoly_log(p_challenge_id, p_day, p_user, 'card', sq.idx, null, null, jsonb_build_object('card', card, 'hit', true));
      update public.houndopoly_players set pending_idx = null, updated_at = now() where challenge_id = p_challenge_id and user_id = p_user;
      perform public.houndopoly_land(p_challenge_id, p_day, p_user, 0, 6, jsonb_build_object('card', card));
    end if;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.houndopoly_roll_day(p_challenge_id uuid, p_day date, p_slot text DEFAULT 'night'::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.houndopoly_settings;
  pl record;
  total integer;
  counted integer;
  steps integer;
  dice integer;
  roll integer;
  i integer;
begin
  select * into s from public.houndopoly_settings;
  insert into public.houndopoly_days (challenge_id, day, slot) values (p_challenge_id, p_day, p_slot);
  perform set_config('houndopoly.slot', p_slot, true);

  for pl in
    select * from public.houndopoly_players hp
    where hp.challenge_id = p_challenge_id and hp.joined_day < p_day
    order by hp.user_id
  loop
    if pl.pending_idx is not null then
      perform public.houndopoly_log(p_challenge_id, p_day, pl.user_id, 'passed', pl.pending_idx);
      update public.houndopoly_players set pending_idx = null, updated_at = now()
        where challenge_id = p_challenge_id and user_id = pl.user_id;
    end if;
    total := public.game_day_steps(p_challenge_id, pl.user_id, p_day);
    counted := coalesce((select t.steps from public.houndopoly_turns t
      where t.challenge_id = p_challenge_id and t.user_id = pl.user_id and t.day = p_day and t.slot = 'noon'), 0);
    steps := case when p_slot = 'noon' then total else greatest(0, total - counted) end;
    dice := public.houndopoly_dice(steps, s, 2);
    roll := 0;
    for i in 1..dice loop
      roll := roll + 1 + floor(random() * 6)::int;
    end loop;
    insert into public.houndopoly_turns (challenge_id, user_id, day, slot, steps, dice, roll)
    values (p_challenge_id, pl.user_id, p_day, p_slot, steps, dice, roll);
    if dice = 0 then
      perform public.houndopoly_log(p_challenge_id, p_day, pl.user_id, 'stayed_in', pl.position, null, null, jsonb_build_object('steps', steps, 'slot', p_slot));
      continue;
    end if;
    perform public.houndopoly_land(p_challenge_id, p_day, pl.user_id, roll, null, jsonb_build_object('steps', steps, 'dice', dice, 'slot', p_slot));
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pack_strength(p_challenge_id uuid, p_pack text, p_day date)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select (sum(greatest(coalesce(v.steps, 0), public.game_day_steps(p_challenge_id, v.user_id, v.day))) / nullif(
      (select count(*) from public.pack_members m2 where m2.challenge_id = p_challenge_id and m2.pack = p_pack), 0))::int
    from public.pack_votes v
    join public.pack_members m on m.challenge_id = v.challenge_id and m.user_id = v.user_id and m.pack = p_pack
    left join public.daily_step_totals d on d.user_id = v.user_id and d.day = v.day
    where v.challenge_id = p_challenge_id and v.day = p_day
  ), 0);
$function$;

CREATE OR REPLACE FUNCTION public.doors_recheck(p_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
begin
  update public.door_opens o
    set done_at = now()
    where o.user_id = p_user
      and o.done_at is null
      and o.day >= (now() at time zone 'utc')::date - 3
      and public.doors_evidence(o.challenge_id, o.user_id, o.task, o.day, o.steps_target);
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.doors_sweep()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n int;
begin
  update public.door_opens o
    set done_at = now()
    where o.done_at is null
      and o.day >= (now() at time zone 'utc')::date - 3
      and public.doors_evidence(o.challenge_id, o.user_id, o.task, o.day, o.steps_target);
  get diagnostics n = row_count;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.doors_open(p_challenge_id uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  utc_today date := (now() at time zone 'utc')::date;
  c public.challenges;
  no int;
  t text;
  target int;
  bonus int := 0;
  cfg public.doors_settings;
  prize text;
  added int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_day is null or p_day < utc_today - 1 or p_day > utc_today + 1 then
    raise exception 'Invalid date.';
  end if;
  -- A door opens only on its own day: the member's date where the phone
  -- has told us their time zone, else within a day of UTC's.
  if exists (select 1 from public.profiles p where p.id = me and p.time_zone is not null)
     and p_day <> public.soccer_today(me) then
    raise exception 'That door isn''t open today.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind <> 'doors' then
    raise exception 'That isn''t a Daily Doors challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to open its doors.';
  end if;
  if c.score_settled_at is not null then
    raise exception 'This one''s over.';
  end if;
  no := p_day - public.doors_first_day(c) + 1;
  if no < 1 or no > c.duration_days then
    raise exception 'There''s no door to open today.';
  end if;

  t := public.doors_task(p_challenge_id, no);
  target := case when t = 'steps' then public.doors_steps_target(p_challenge_id, me, p_day) end;
  select * into cfg from public.doors_settings;
  if no % cfg.bonus_every = 0 and cfg.bonus_max > 0 then
    bonus := cfg.bonus_min + abs(hashtext(p_challenge_id::text || ':' || me::text || ':' || no)) % (cfg.bonus_max - cfg.bonus_min + 1);
  end if;
  if no = c.duration_days then
    prize := 'frame_doorbell';
  end if;

  insert into public.door_opens (challenge_id, user_id, door_no, day, task, steps_target, bonus_bones, prize_id)
  values (p_challenge_id, me, no, p_day, t, target, bonus, prize)
  on conflict do nothing;
  get diagnostics added = row_count;

  if added > 0 then
    if bonus > 0 then
      update public.profiles p
        set bones_balance = p.bones_balance + bonus, bones_earned_total = p.bones_earned_total + bonus
        where p.id = me;
    end if;
    if prize is not null then
      insert into public.cosmetic_purchases (user_id, item_id) values (me, prize) on conflict do nothing;
    end if;
    update public.door_opens o set done_at = now()
      where o.challenge_id = p_challenge_id and o.user_id = me and o.door_no = no
        and public.doors_evidence(p_challenge_id, me, t, p_day, target);
  end if;

  return public.doors_state(p_challenge_id, p_day);
end;
$function$;

CREATE OR REPLACE FUNCTION public.doors_state(p_challenge_id uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges;
  first date;
  doors jsonb;
  mine record;
  board jsonb;
  players int;
  water_ml int;
  water_target int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind <> 'doors' then
    raise exception 'That isn''t a Daily Doors challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to open its doors.';
  end if;
  first := public.doors_first_day(c);

  select coalesce(jsonb_agg(jsonb_build_object(
      'no', g.no,
      'day', first + g.no - 1,
      'state', case
        when o.done_at is not null then 'done'
        when o.door_no is not null then 'opened'
        when first + g.no - 1 < p_day then 'missed'
        when first + g.no - 1 = p_day then 'ready'
        else 'locked' end,
      'task', case when o.door_no is not null then o.task
                   when first + g.no - 1 < p_day then public.doors_task(p_challenge_id, g.no) end,
      'stepsTarget', o.steps_target,
      'bonusBones', o.bonus_bones,
      'prizeId', o.prize_id
    ) order by g.no), '[]'::jsonb)
  into doors
  from generate_series(1, c.duration_days) g(no)
  left join public.door_opens o on o.challenge_id = p_challenge_id and o.user_id = me and o.door_no = g.no;

  select * into mine from public.doors_points(p_challenge_id, me, p_day);

  select count(*) into players from public.challenge_participants cp where cp.challenge_id = p_challenge_id;

  select coalesce(jsonb_agg(jsonb_build_object('userId', b.user_id, 'points', b.points, 'done', b.done, 'run', b.run, 'place', b.place)
                            order by b.place, b.user_id), '[]'::jsonb)
  into board
  from (
    select * from public.doors_board(p_challenge_id) x
    order by x.place, x.user_id
  ) b
  where b.place <= 10 or b.user_id = me;

  select coalesce(sum(l.ml), 0) into water_ml from public.water_log l where l.user_id = me and l.day = p_day;
  select coalesce((select w.target_ml from public.water_goals w where w.user_id = me), 1893) into water_target;

  return jsonb_build_object(
    'firstDay', first,
    'doors', doors,
    'points', mine.points,
    'run', mine.run,
    'opened', mine.opened,
    'done', mine.done,
    'place', (select (b->>'place')::int from jsonb_array_elements(board) b where (b->>'userId')::uuid = me),
    'players', players,
    'board', board,
    'stepsToday', public.game_day_steps(p_challenge_id, me, p_day),
    'waterMl', water_ml,
    'waterTargetMl', water_target,
    'settled', c.score_settled_at is not null,
    'bonusEvery', (select d.bonus_every from public.doors_settings d),
    'finishBones', (select d.finish_bones from public.doors_settings d)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_recheck(p_user uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s record;
  n int := 0;
begin
  for s in
    select x.challenge_id, x.day from public.roulette_spins x
    where x.user_id = p_user and x.status = 'open' and x.task is not null and x.task <> 'free'
      and x.day >= (now() at time zone 'utc')::date - 3
      and (x.task = 'goals' and public.roulette_progress(x.challenge_id, p_user, 'goals', x.day) >= 1
           or x.task <> 'goals' and public.roulette_progress(x.challenge_id, p_user, x.task, x.day) >= x.target)
    order by x.day
  loop
    perform public.roulette_credit(s.challenge_id, p_user, s.day);
    n := n + 1;
  end loop;
  return n;
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_duel_resolve(p_duel_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  d public.roulette_duels;
  cs int;
  os int;
  cr numeric;
  orr numeric;
  w uuid;
begin
  select * into d from public.roulette_duels where id = p_duel_id for update;
  if not found or d.status <> 'on' then
    return;
  end if;
  cs := public.roulette_progress(d.challenge_id, d.caller, 'steps', d.caller_day);
  os := public.roulette_progress(d.challenge_id, d.opponent, 'steps', d.opponent_day);
  cr := cs::numeric / greatest(1, d.caller_avg);
  orr := os::numeric / greatest(1, d.opponent_avg);
  if abs(cr - orr) >= 0.01 and greatest(cs, os) > 0 then
    w := case when cr > orr then d.caller else d.opponent end;
  end if;
  update public.roulette_duels set status = 'done', caller_steps = cs, opponent_steps = os, winner = w, resolved_at = now() where id = d.id;
  if w is null then
    update public.roulette_players set banked = banked + d.stake, updated_at = now()
      where challenge_id = d.challenge_id and user_id in (d.caller, d.opponent);
    perform public.roulette_log(d.challenge_id, d.caller, d.opponent, 'duel_push', d.stake, null);
    perform public.roulette_notify(d.challenge_id, d.caller, 'Duel', 'Dead level: your ' || d.stake || ' points come back.');
    perform public.roulette_notify(d.challenge_id, d.opponent, 'Duel', 'Dead level: your ' || d.stake || ' points come back.');
  else
    update public.roulette_players set banked = banked + 2 * d.stake, updated_at = now()
      where challenge_id = d.challenge_id and user_id = w;
    perform public.roulette_log(d.challenge_id, w, case when w = d.caller then d.opponent else d.caller end, 'duel_won', d.stake,
      round(100 * cr) || ':' || round(100 * orr));
    perform public.roulette_notify(d.challenge_id, w, 'Duel won!', 'You beat your average by more: +' || d.stake || ' points.');
    perform public.roulette_notify(d.challenge_id, case when w = d.caller then d.opponent else d.caller end, 'Duel',
      public.roulette_name(w) || ' beat their average by more and takes your ' || d.stake || ' points.');
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_duel_answer(p_duel_id bigint, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  d public.roulette_duels;
  a public.roulette_players;
  b public.roulette_players;
  c public.challenges%rowtype;
  cd date;
  od date;
begin
  select * into d from public.roulette_duels where id = p_duel_id for update;
  if not found or d.opponent is distinct from me then
    raise exception 'That Duel isn''t yours to answer.';
  end if;
  if d.status <> 'open' or d.created_at < now() - interval '1 day' then
    raise exception 'That call has run out.';
  end if;
  select * into c from public.challenges where id = d.challenge_id;
  if not coalesce(p_accept, false) then
    update public.roulette_duels set status = 'declined', resolved_at = now() where id = d.id;
    perform public.roulette_log(d.challenge_id, me, d.caller, 'duel_declined', d.stake, null);
    perform public.roulette_notify(d.challenge_id, d.caller, 'Duel', public.roulette_name(me) || ' turned down your Duel.');
    return public.roulette_state(d.challenge_id);
  end if;
  cd := public.soccer_today(d.caller) + 1;
  od := public.soccer_today(me) + 1;
  if greatest(public.roulette_day_no(d.challenge_id, cd), public.roulette_day_no(d.challenge_id, od)) > c.duration_days then
    raise exception 'No days left for a Duel.';
  end if;
  a := public.roulette_player(d.challenge_id, d.caller);
  b := public.roulette_player(d.challenge_id, me);
  if a.banked < d.stake or b.banked < d.stake then
    raise exception 'One of you no longer has % banked.', d.stake;
  end if;
  update public.roulette_players set banked = banked - d.stake, updated_at = now()
    where challenge_id = d.challenge_id and user_id in (d.caller, me);
  update public.roulette_duels
    set status = 'on', accepted_at = now(), caller_day = cd, opponent_day = od,
        caller_avg = public.roulette_avg(d.challenge_id, d.caller, cd), opponent_avg = public.roulette_avg(d.challenge_id, me, od)
    where id = d.id;
  perform public.roulette_log(d.challenge_id, me, d.caller, 'duel_on', d.stake, null);
  perform public.roulette_notify(d.challenge_id, d.caller, 'Duel on!',
    public.roulette_name(me) || ' accepted: ' || d.stake || ' points each, on tomorrow''s steps against your own averages.');
  return public.roulette_state(d.challenge_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_spin(p_challenge_id uuid, p_stake text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  today date := public.soccer_today(me);
  why text;
  seg text;
  t text;
begin
  if p_stake is null or p_stake not in ('safe', 'bold', 'allin') then
    raise exception 'Pick a stake: Safe, Bold or All in.';
  end if;
  why := public.roulette_reason(p_challenge_id, me);
  if why is not null then
    raise exception '%', why;
  end if;
  perform public.roulette_recheck(me);
  perform public.roulette_settle_member(p_challenge_id, me, today - 1);
  seg := public.roulette_segment(p_challenge_id, me, today);
  t := case seg when 'steps2' then 'steps' when 'double' then 'steps' when 'pick' then null else seg end;
  insert into public.roulette_spins (challenge_id, user_id, day, stake, segment, task, target, double)
  values (p_challenge_id, me, today, p_stake, seg, t,
          case when t is not null and t not in ('free', 'goals') then public.roulette_target(p_challenge_id, t, p_stake, me, today) end,
          seg = 'double');
  if p_stake = 'allin' then
    perform public.roulette_log(p_challenge_id, me, null, 'allin', 0, t);
  end if;
  if t = 'free' then
    perform public.roulette_credit(p_challenge_id, me, today);
  elsif t is not null then
    perform public.roulette_recheck(me);
  end if;
  return public.roulette_state(p_challenge_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_pick(p_challenge_id uuid, p_task text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  today date := public.soccer_today(me);
  s public.roulette_spins;
begin
  if p_task is null or p_task not in ('steps', 'workout', 'water', 'walk', 'cheer') then
    raise exception 'Pick steps, a workout, water, a hound walk or cheering.';
  end if;
  select * into s from public.roulette_spins x where x.challenge_id = p_challenge_id and x.user_id = me and x.day = today for update;
  if not found or s.segment <> 'pick' or s.task is not null then
    raise exception 'Nothing to pick today.';
  end if;
  update public.roulette_spins set task = p_task, target = public.roulette_target(p_challenge_id, p_task, s.stake, me, today)
    where challenge_id = p_challenge_id and user_id = me and day = today;
  perform public.roulette_recheck(me);
  return public.roulette_state(p_challenge_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.roulette_state(p_challenge_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  today date := public.soccer_today(me);
  cfg public.roulette_settings;
  pl public.roulette_players;
  s public.roulette_spins;
  board jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind::text <> 'roulette' then
    raise exception 'That isn''t a Hound Roulette.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to spin.';
  end if;
  select * into cfg from public.roulette_settings;
  pl := public.roulette_player(p_challenge_id, me);
  select * into s from public.roulette_spins x where x.challenge_id = p_challenge_id and x.user_id = me and x.day = today;

  select coalesce(jsonb_agg(row order by (row ->> 'banked')::int desc, (row ->> 'ride')::int desc, row ->> 'name'), '[]'::jsonb) into board
  from (
    select jsonb_build_object(
      'userId', cp.user_id,
      'name', public.roulette_name(cp.user_id),
      'banked', coalesce(rp.banked, 0),
      'ride', coalesce(rp.ride, 0),
      'rideDays', coalesce(rp.ride_days, 0),
      'today', (select jsonb_build_object('stake', x.stake, 'segment', x.segment, 'task', x.task, 'target', x.target, 'double', x.double, 'status', x.status,
                                          'progress', case when x.task is not null and x.task <> 'free' then public.roulette_progress(p_challenge_id, cp.user_id, x.task, x.day) end)
                from public.roulette_spins x where x.challenge_id = p_challenge_id and x.user_id = cp.user_id and x.day = public.soccer_today(cp.user_id)),
      'raidedBy', (select public.roulette_name(r.raider) from public.roulette_raids r
                   where r.challenge_id = p_challenge_id and r.target = cp.user_id and r.day = public.soccer_today(cp.user_id) and r.status = 'pending')
    ) as row
    from public.challenge_participants cp
    left join public.roulette_players rp on rp.challenge_id = cp.challenge_id and rp.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id
  ) b;

  return jsonb_build_object(
    'firstDay', public.soccer_first_day(c),
    'days', c.duration_days,
    'today', today,
    'dayNo', today - public.soccer_first_day(c) + 1,
    'settled', c.score_settled_at is not null,
    'reason', public.roulette_reason(p_challenge_id, me),
    'banked', pl.banked,
    'ride', pl.ride,
    'rideDays', pl.ride_days,
    'mult', public.roulette_mult(pl.ride_days),
    'bankValue', floor(pl.ride * public.roulette_mult(pl.ride_days))::int,
    'avg', public.roulette_avg(p_challenge_id, me, today),
    'spin', case when s.day is null then null else jsonb_build_object(
      'stake', s.stake, 'segment', s.segment, 'task', s.task, 'target', s.target, 'double', s.double, 'status', s.status, 'points', s.points,
      'progress', case when s.task is not null and s.task <> 'free' then public.roulette_progress(p_challenge_id, me, s.task, s.day) end) end,
    'picks', jsonb_build_object(
      'steps', public.roulette_target(p_challenge_id, 'steps', coalesce(s.stake, 'bold'), me, today),
      'workout', public.roulette_target(p_challenge_id, 'workout', coalesce(s.stake, 'bold'), me, today),
      'water', public.roulette_target(p_challenge_id, 'water', coalesce(s.stake, 'bold'), me, today),
      'walk', public.roulette_target(p_challenge_id, 'walk', coalesce(s.stake, 'bold'), me, today),
      'cheer', public.roulette_target(p_challenge_id, 'cheer', coalesce(s.stake, 'bold'), me, today)),
    'board', board,
    'raidOnMe', (select jsonb_build_object('by', public.roulette_name(r.raider), 'cost', r.cost) from public.roulette_raids r
                 where r.challenge_id = p_challenge_id and r.target = me and r.day = today and r.status = 'pending'),
    'myRaid', (select jsonb_build_object('target', r.target, 'name', public.roulette_name(r.target), 'status', r.status, 'points', r.points)
               from public.roulette_raids r where r.challenge_id = p_challenge_id and r.raider = me and r.raider_day = today),
    'duels', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'status', case when d.status = 'open' and d.created_at < now() - interval '1 day' then 'expired' else d.status end,
        'stake', d.stake, 'mine', d.caller = me,
        'otherId', case when d.caller = me then d.opponent else d.caller end,
        'other', public.roulette_name(case when d.caller = me then d.opponent else d.caller end),
        'myDay', case when d.caller = me then d.caller_day else d.opponent_day end,
        'myAvg', case when d.caller = me then d.caller_avg else d.opponent_avg end,
        'mySteps', case when d.caller = me then d.caller_steps else d.opponent_steps end,
        'theirSteps', case when d.caller = me then d.opponent_steps else d.caller_steps end,
        'theirAvg', case when d.caller = me then d.opponent_avg else d.caller_avg end,
        'won', case when d.status = 'done' then d.winner = me end,
        'push', d.status = 'done' and d.winner is null,
        'createdAt', d.created_at) order by d.created_at desc)
      from public.roulette_duels d
      where d.challenge_id = p_challenge_id and me in (d.caller, d.opponent)
        and (d.status in ('open', 'on') or d.resolved_at > now() - interval '3 days')
    ), '[]'::jsonb),
    'feed', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'userId', e.user_id, 'name', public.roulette_name(e.user_id),
                                          'otherId', e.other_id, 'other', case when e.other_id is not null then public.roulette_name(e.other_id) end,
                                          'points', e.points, 'detail', e.detail, 'at', e.created_at) order by e.id desc)
      from (select * from public.roulette_events e where e.challenge_id = p_challenge_id and e.kind not in ('missed') order by e.id desc limit 12) e
    ), '[]'::jsonb),
    'settings', jsonb_build_object('safe', cfg.safe_points, 'bold', cfg.bold_points, 'raidCost', cfg.raid_cost, 'raidCap', cfg.raid_cap,
                                   'duelMin', cfg.duel_min, 'duelMax', cfg.duel_max, 'bonesPerPoint', cfg.bones_per_point, 'bonesCap', cfg.bones_cap,
                                   'finishBones', cfg.finish_bones)
  );
end;
$function$;
