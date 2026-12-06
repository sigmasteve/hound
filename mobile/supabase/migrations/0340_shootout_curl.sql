-- Hound: a curled kick in the Hound Shootout (Steve, Dec 2026: "A CURLED
-- kick should be harder to save"). In 3D you bend the ball with the
-- swipe's follow-through; the meter (3D, and 2D on any build) has a Bend
-- choice. The kick sends p_curl, -100 (bending to the kicker's left) ..
-- 100 (to the right); under 25 either way is a straight kick.
--
--   the bend   a curl bending into the corner it's aimed at (a left-corner
--              kick bending left, a right-corner kick bending right) takes
--              up to 0.25 off the keeper's save chance when he's gone the
--              right way (in proportion to the curl; never under 0.05). A
--              kick down the middle, or bending the other way, gets none.
--   the risk   any curl narrows the green by up to 15%, so a curler is
--              harder to strike cleanly (too soft or over / wide). The app
--              draws the same green (curlWidth in shootoutApi.ts): change
--              them together.
--
-- shootout_kicks keeps each kick's curl and bend; Admin's Shootout card
-- counts curled kicks, the bent ones, and how they went. Auto (0257) kicks
-- straight. Old builds keep calling shootout_kick with three arguments:
-- p_curl defaults to 0.
--
-- Run this once in the SQL Editor.

alter table public.shootout_kicks add column if not exists curl integer not null default 0;
alter table public.shootout_kicks add column if not exists bend numeric not null default 0;

-- A curl, clamped, with a straight kick under 25.
create or replace function public.shootout_curl(p_curl int)
returns integer
language sql
immutable
as $$
  select case when abs(coalesce(p_curl, 0)) < 25 then 0 else greatest(-100, least(100, p_curl)) end;
$$;

-- How much of a curl bends into the corner aimed at, 0-1.
create or replace function public.shootout_bend(p_zone int, p_curl int)
returns numeric
language sql
immutable
as $$
  select round(case p_zone % 3
    when 0 then greatest(0, -public.shootout_curl(p_curl))
    when 2 then greatest(0, public.shootout_curl(p_curl))
    else 0 end / 100.0, 2);
$$;

-- The green's half-width with a curl on it: up to 15% narrower.
create or replace function public.shootout_curl_width(p_w numeric, p_curl int)
returns numeric
language sql
immutable
as $$
  select round(p_w * (1 - 0.15 * abs(public.shootout_curl(p_curl)) / 100.0), 2);
$$;

revoke execute on function public.shootout_curl(int) from public, anon, authenticated;
revoke execute on function public.shootout_bend(int, int) from public, anon, authenticated;
revoke execute on function public.shootout_curl_width(numeric, int) from public, anon, authenticated;

-- The kick, with its curl (from 0289's).
drop function if exists public.shootout_kick(uuid, integer, integer);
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
  select b.strength into v_strength from public.game_sport_bonus(p_challenge_id, caller, today, 'soccer') b;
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

revoke execute on function public.shootout_kick(uuid, integer, integer, integer) from public, anon;
grant execute on function public.shootout_kick(uuid, integer, integer, integer) to authenticated;

-- Admin: curled kicks (from 0221's).
create or replace function public.admin_shootout_overview()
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
    'shootouts_live', (select count(*) from public.shootout_games g join public.challenges c on c.id = g.challenge_id
                       where now() >= c.starts_at and now() < c.ends_at),
    'shootouts_all', (select count(*) from public.shootout_games),
    'players', (select count(*) from public.shootout_players),
    'kicked_ever', (select count(*) from public.shootout_players p where p.kicks > 0),
    'kicked_7d', (select count(distinct k.user_id) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days'),
    'kicks_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days'),
    'scored_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.result = 'goal'),
    'goals_7d', (select coalesce(sum(k.points), 0) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days'),
    'top_bins_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.result = 'goal' and k.zone in (0, 2)),
    'saved_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.result = 'saved'),
    'held_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.result = 'held'),
    'off_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.result in ('over', 'wide')),
    'perfect_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.perfect),
    'golden_scored_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.golden and k.result = 'goal'),
    'paced_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.pace > 0),
    -- Curled kicks (0340): how many, how many bent into their corner, and how those went.
    'curled_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.curl <> 0),
    'curled_people_7d', (select count(distinct k.user_id) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.curl <> 0),
    'bent_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.bend > 0),
    'bent_scored_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.bend > 0 and k.result = 'goal'),
    'bent_saved_7d', (select count(*) from public.shootout_kicks k where k.kicked_at > now() - interval '7 days' and k.bend > 0 and k.result = 'saved'),
    -- Where people aim, the six spots in order (top left .. low right).
    'zones_7d', (select jsonb_agg((select count(*) from public.shootout_kicks k
                   where k.kicked_at > now() - interval '7 days' and k.zone = z) order by z) from generate_series(0, 5) z),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.streak_bones + p.fifteen_bones), 0) from public.shootout_players p),
    'avg_goals', (select round(avg(p.points)::numeric, 1) from public.shootout_players p where p.kicks > 0),
    'best_streak_ever', (select jsonb_build_object('streak', p.best_streak, 'name', public.golf_name(p.user_id))
                         from public.shootout_players p where p.best_streak > 0
                         order by p.best_streak desc, p.best_streak_at limit 1));
end;
$$;
