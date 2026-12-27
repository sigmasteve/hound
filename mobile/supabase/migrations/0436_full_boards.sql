-- 0436: Paw Slots, Long Shot and Bullseye show everyone playing (Steve, Dec
-- 2026, on a 46-player Weekly Paw Slots: "Similar to craps, why is this
-- leaderboard only showing 10. If there's more people"). Each game's state
-- sent the top 10 and the people either side of you; now it sends the first
-- 200, then the people either side of you, with 'played' on each row so the
-- card can show who hasn't spun or shot yet (they come after everyone who
-- has, with no place). The card still shows the top 3 and the people around
-- you, with See all for the rest. Only the board's rows change.

create or replace function public.slots_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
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
           exists (select 1 from public.slots_spins z where z.challenge_id = p_challenge_id and z.user_id = p.user_id) as played,
           row_number() over (order by exists (select 1 from public.slots_spins z where z.challenge_id = p_challenge_id and z.user_id = p.user_id) desc,
                              p.coins desc, p.updated_at, p.user_id) as rn
    from public.slots_players p where p.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked x where x.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'coins', r.coins, 'team', r.team, 'played', r.played, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 200 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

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

create or replace function public.bullseye_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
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
           x.arrows > 0 as played,
           row_number() over (order by (x.arrows > 0) desc, x.points desc, x.best_end desc, x.updated_at, x.user_id) as rn
    from public.bullseye_players x where x.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked y where y.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'points', r.points, 'golds', r.golds, 'arrows', r.arrows,
           'bestEnd', r.best_end, 'robinHoods', r.robin_hoods, 'played', r.played, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 200 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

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

create or replace function public.longshot_state(p_challenge_id uuid, p_steps integer DEFAULT NULL::integer)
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
           x.shots > 0 as played,
           row_number() over (order by (x.shots > 0) desc, x.points desc, x.longest desc, x.updated_at, x.user_id) as rn
    from public.longshot_players x where x.challenge_id = p_challenge_id
  ),
  mine as (select rn from ranked where user_id = me)
  select coalesce(jsonb_agg(jsonb_build_object('rank', r.rnk, 'tied', (select count(*) from ranked y where y.rnk = r.rnk) > 1,
           'userId', r.user_id, 'name', public.horse_name(r.user_id), 'points', r.points, 'hits', r.hits, 'shots', r.shots,
           'longest', r.longest, 'played', r.played, 'me', r.user_id = me) order by r.rn), '[]'::jsonb)
    into board
  from ranked r
  where r.rn <= 200 or abs(r.rn - coalesce((select rn from mine), -100)) <= 1;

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
