-- Hound: Move points perks in the Hound Shootout and Golf (Steve, Dec 2026:
-- "build the Move points perks for both"). In a Move points game (counts =
-- 'move') a workout's minutes are already in the Move points that buy kicks
-- and yards, so 0289 switched the workout perks off. Per the rule that a
-- perk reads a kind of Move points, they come back from those:
--
--   Shootout   strength Move points today make your kicks harder to save,
--              as a strength workout does in a steps game: 1,500 is 10 off
--              the keeper's chance, 3,000 is 20 (shootout_pace). A steps
--              game keeps its strength workouts (game_sport_bonus).
--   Golf       workouts other than golf bank power from their Move points:
--              strength 1 power a 50 Move points, the rest 1 a 100 (about
--              what a steps game gives a strength workout's minutes x 2
--              and a ride's x 1); golf itself keeps its minutes x 3. They
--              show in power_from as "Strength Move points" / "Workout Move
--              points" with mult 0 (the minutes are the points).
--
-- Strength is strength_light, strength_heavy and cross_training, the same
-- as Kennel Lanes' heavy ball (lanes_allow). Run this once, after 0340.

-- How much pace a person has on a day: 0, 1 or 2 (10 or 20 off the save).
create or replace function public.shootout_pace(p_challenge uuid, p_user uuid, p_day date)
returns table (strength int, strength_pts int, move boolean)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  move := public.challenge_counts_move(p_challenge);
  if move then
    select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
      into strength_pts
      from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
    strength := case when strength_pts >= 3000 then 2 when strength_pts >= 1500 then 1 else 0 end;
  else
    select coalesce(b.strength, 0) into strength from public.game_sport_bonus(p_challenge, p_user, p_day, 'soccer') b;
    strength_pts := 0;
  end if;
  return next;
end;
$$;
revoke execute on function public.shootout_pace(uuid, uuid, date) from public, anon, authenticated;

-- The kick (0340's), its pace from shootout_pace.
CREATE OR REPLACE FUNCTION public.shootout_kick(p_challenge_id uuid, p_zone integer, p_power integer, p_curl integer default 0)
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
  v_curl int;
  v_bend numeric;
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
  -- A curled kick (0340): a narrower green, and harder to save when it
  -- bends into the corner it's aimed at.
  v_curl := public.shootout_curl(p_curl);
  v_bend := public.shootout_bend(p_zone, v_curl);
  w := public.shootout_curl_width(public.shootout_width(p_zone, f), v_curl);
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
  select x.strength into v_strength from public.shootout_pace(p_challenge_id, caller, today) x;
  v_strength := coalesce(v_strength, 0);

  v_strike := case
    when pw < public.shootout_center() - w then 'held'
    when pw > public.shootout_center() + w then case when p_zone in (3, 5) then 'wide' else 'over' end
    else 'on' end;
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
    elsif public.derby_rand(seed || ':save') < greatest(0.05, public.shootout_save_chance(p_zone, v_perfect, v_strength) - 0.25 * v_bend) then
      v_result := 'saved';
    else
      v_result := 'goal';
    end if;
    if v_result = 'goal' then
      v_points := (case when v_top then 2 else 1 end) * (case when is_golden then 2 else 1 end);
      v_msg := case
        when is_golden and v_top then 'Golden ball, top bins: that''s 4 goals!'
        when v_top and v_dive = col and v_bend > 0 then 'Top bins! You bent it round him into the corner. 2 goals.'
        when v_dive = col and v_bend > 0 then 'Goal! You curled it round him into the corner.'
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
        when v_bend > 0 then 'Saved! A lovely curler, but he got a hand to it.'
        when v_perfect then 'Saved! A great stop from a perfect strike.'
        else 'Saved! He guessed right.' end;
    end if;
  end if;

  insert into public.shootout_kicks (challenge_id, user_id, day, n, zone, power, stage, width, golden, dive, perfect, pace, result, points, curl, bend)
    values (p_challenge_id, caller, today, n, p_zone, pw, stage, w, is_golden, v_dive, v_perfect, v_strength, v_result, v_points, v_curl, v_bend);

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
    'result', v_result, 'points', v_points, 'pace', v_strength, 'curl', v_curl, 'bend', v_bend,
    'total', p.points, 'goals', p.goals, 'kicks', p.kicks, 'streak', p.cur_streak, 'best_streak', p.best_streak,
    'rank', v_rank, 'kicks_left', v_left,
    'golden_next', n + 1 = public.shootout_golden_n(p_challenge_id, caller, today),
    'lean', to_jsonb(public.shootout_keeper_lean(p_challenge_id, caller)),
    'message', v_msg);
end;
$function$;

-- What you have today (0289's), with the pace's Move points.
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
  v_spts int;
  v_move boolean;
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
  select x.strength, x.strength_pts, x.move into strength, v_spts, v_move from public.shootout_pace(p_challenge_id, caller, today) x;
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
      'cut', case when coalesce(strength, 0) >= 2 then 20 when strength = 1 then 10 else 0 end,
      'move', coalesce(v_move, false), 'strength_pts', coalesce(v_spts, 0), 'need', 1500, 'need2', 3000),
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

-- Golf's power (0289's), with workout Move points in a Move points game.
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
  , mp as (
    -- A Move points game (0341): workouts other than golf bank power from
    -- their Move points, strength 1 a 50 and the rest 1 a 100. A row with
    -- mult 0 is Move points: its minutes are the points.
    select case when i.activity in ('strength_light', 'strength_heavy', 'cross_training') then 'Strength Move points' else 'Workout Move points' end as name,
           i.pts
    from c, tz, generate_series(public.golf_bank_from(p_challenge_id, p_user),
                                least(upper(public.golf_days(c)) - 1, (now() at time zone tz.z)::date), interval '1 day') d,
         lateral public.move_day_items(p_user, d::date) i
    where public.challenge_counts_move(p_challenge_id)
      and i.kind not in ('dup', 'covered') and i.pts > 0 and i.name !~* 'golf'
  )
  select x.name, x.minutes, x.mult, x.power from (
    select w.name, sum(w.minutes)::int as minutes, w.mult, sum(w.minutes * w.mult)::int as power
    from w group by w.name, w.mult
    union all
    select mp.name, sum(mp.pts)::int, 0, (sum(mp.pts) / case when mp.name = 'Strength Move points' then 50 else 100 end)::int
    from mp group by mp.name
  ) x where x.power > 0 or x.mult > 0
  order by x.power desc, x.name;
$function$;
