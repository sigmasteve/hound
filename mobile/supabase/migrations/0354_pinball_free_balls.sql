-- Hound Pinball: 3 free balls a day, and the table's speed (Steve, Dec
-- 2026: "this is pretty fun, let's give 3 free balls, and then balls per
-- 1500 move points"; "on recordings, ball seemed to shoot up pretty fast").
--
--   free_balls  the balls everyone gets a day before Move points (3; it
--               was 1). Then one per per_ball (1,500) as before, still 4
--               more at most: max_balls goes from 5 to 7.
--   speed       how fast the phone plays the table against the clock
--               (0.75: three quarters of real time). The rules and the
--               replay don't change, only how many ticks the phone plays
--               a second, so scores stay comparable; the server's time
--               check allows for a slower table, not a faster one. The
--               table is a real pinball's size and speed, which reads too
--               fast on a 3-inch picture of it.
--
-- Both are Admin's (Admin → Overview → Games → Hound Pinball).
--
--   the Hound   version 2 of the rules (pinballSim.ts, PB_VERSION 2): your
--               hound rises between the flippers as a stopper, for 8 s
--               every 20,000 points and 6 s for every 10 s the ball spends
--               in the top half (Admin's numbers, below). pinball_ball_finish keeps the version the
--               phone played (its stats' v), so pinball-check replays a
--               ball with the rules it was played with, and leaves one from
--               an older version be ('off'). Redeploy pinball-check with
--               this.
--
-- Run this once, after 0353, in the SQL Editor. Then redeploy pinball-check.

alter table public.pinball_config add column if not exists free_balls integer not null default 3 check (free_balls between 1 and 20);
alter table public.pinball_config add column if not exists speed numeric not null default 0.75 check (speed between 0.3 and 1);
update public.pinball_config set max_balls = 7 where max_balls = 5;
-- The Hound stopper's numbers (Steve, Dec 2026: "Can the stopper time be
-- adjusted in admin (15 and 12 seconds seems like a lot to me)"): every
-- hound_every points it's up hound_score_secs, and every hound_top_secs up
-- top hound_top_up_secs (0 turns that one off). Each ball keeps the numbers
-- it started with (pinball_balls.hound), so the replay uses the same.
alter table public.pinball_config add column if not exists hound_every integer not null default 20000 check (hound_every between 1000 and 1000000);
alter table public.pinball_config add column if not exists hound_score_secs integer not null default 8 check (hound_score_secs between 0 and 30);
alter table public.pinball_config add column if not exists hound_top_secs integer not null default 10 check (hound_top_secs between 1 and 120);
alter table public.pinball_config add column if not exists hound_top_up_secs integer not null default 6 check (hound_top_up_secs between 0 and 30);
alter table public.pinball_balls add column if not exists hound jsonb;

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
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  save := cardio_pts >= cfg.save_need and cfg.save_need > 0;
  nudges := case when cfg.nudge_need <= 0 then 0
                 when strength_pts >= 2 * cfg.nudge_need then 3
                 when strength_pts >= cfg.nudge_need then 2 else 0 end;
  return next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pinball_state(p_challenge uuid, p_steps integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.pinball_games%rowtype;
  p public.pinball_players%rowtype;
  cfg public.pinball_config;
  a record;
  today date;
  raw_day int;
  v_used int;
  v_rank int;
  v_leader jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'pinball' then
    raise exception 'That isn''t a Hound Pinball game.';
  end if;
  select * into g from public.pinball_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Hound Pinball isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into cfg from public.pinball_config;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.pinball_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  select * into a from public.pinball_allow(p_challenge, me, today);
  select count(*) into v_used from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  select x.pos into v_rank from public.pinball_positions(p_challenge) x where x.user_id = me;
  select jsonb_build_object('name', public.golf_name(z.user_id), 'score', z.s, 'is_me', z.user_id = me) into v_leader
  from (select b.user_id, case when g.day_score = 'total' then sum(b.score) else max(b.score) end as s
        from public.pinball_balls b where b.challenge_id = p_challenge and b.day = today and b.finished_at is not null
        group by b.user_id order by 2 desc limit 1) z
  where z.s > 0;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', now() >= c.starts_at and raw_day >= 1,
    'over', c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days,
    'counts', c.counts,
    'is_global', c.is_global,
    'day_score', g.day_score,
    'points', a.points,
    'balls_open', a.balls_open,
    'balls_used', v_used,
    'balls_left', greatest(0, a.balls_open - v_used),
    'next_ball_at', a.next_ball_at,
    'per_ball', cfg.per_ball,
    'max_balls', greatest(cfg.max_balls, cfg.free_balls),
    'free_balls', cfg.free_balls,
    'speed', cfg.speed,
    'perks', jsonb_build_object('save', a.save, 'nudges', a.nudges,
      'cardio_pts', a.cardio_pts, 'strength_pts', a.strength_pts,
      'save_need', cfg.save_need, 'nudge_need', cfg.nudge_need),
    'today', (select coalesce(jsonb_agg(jsonb_build_object('ball', b.ball_no, 'score', b.score, 'jackpots', b.jackpots,
                     'done', b.finished_at is not null) order by b.ball_no), '[]'::jsonb)
              from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'today_score', public.pinball_day_score(p_challenge, me, today),
    'leader_today', v_leader,
    'coins_today', (select coalesce(sum(b.coins), 0) from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'paw_rate', cfg.paw_rate,
    'wallet', coalesce((select w.balance from public.paw_wallets w where w.user_id = me), 0),
    'total', coalesce(p.total, 0),
    'best_ball', coalesce(p.best_ball, 0),
    'jackpots', coalesce(p.jackpots, 0),
    'rank', v_rank,
    'players', (select count(*) from public.pinball_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'jackpot_bones', case when c.is_global then cfg.jackpot_bones else 0 end,
    'look', public.pinball_look_of(me),
    'reason', public.pinball_reason(p_challenge, me));
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_pinball_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_high record;
  cfg public.pinball_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.pinball_config;
  select b.score, public.golf_name(b.user_id) as name into v_high
    from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.finished_at is not null
    order by b.score desc limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.pinball_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.pinball_games),
    'best_games', (select count(*) from public.pinball_games g where g.day_score = 'best'),
    'total_games', (select count(*) from public.pinball_games g where g.day_score = 'total'),
    'players', (select count(*) from public.pinball_players),
    'played_ever', (select count(*) from public.pinball_players p where p.balls > 0),
    'players_7d', (select count(distinct b.user_id) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'balls_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'earned_balls_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.ball_no > cfg.free_balls),
    'lost_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.check_state = 'lost'),
    'avg_ball_7d', (select round(avg(b.score)) from public.pinball_balls b
                    where b.started_at > now() - interval '7 days' and b.finished_at is not null and b.check_state <> 'lost'),
    'avg_secs_7d', (select round(avg(b.ticks) / 120.0) from public.pinball_balls b
                    where b.started_at > now() - interval '7 days' and b.ticks is not null),
    'high_ball_7d', v_high.score,
    'high_ball_7d_name', v_high.name,
    'jackpots_7d', (select coalesce(sum(b.jackpots), 0) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'multiballs_7d', (select coalesce(sum((b.stats ->> 'hounds')::int), 0) from public.pinball_balls b
                      where b.started_at > now() - interval '7 days' and b.stats ? 'hounds'),
    'saves_7d', (select coalesce(sum((b.stats ->> 'saveUsed')::int), 0) from public.pinball_balls b
                 where b.started_at > now() - interval '7 days' and b.stats ? 'saveUsed'),
    'hound_saves_7d', (select coalesce(sum((b.stats ->> 'houndSaves')::int), 0) from public.pinball_balls b
                       where b.started_at > now() - interval '7 days' and b.stats ? 'houndSaves'),
    'nudges_7d', (select coalesce(sum((b.stats ->> 'nudgesUsed')::int), 0) from public.pinball_balls b
                  where b.started_at > now() - interval '7 days' and b.stats ? 'nudgesUsed'),
    'checks_7d', (select jsonb_build_object(
        'ok', count(*) filter (where b.check_state = 'ok'), 'fixed', count(*) filter (where b.check_state = 'fixed'),
        'pending', count(*) filter (where b.check_state = 'pending'), 'off', count(*) filter (where b.check_state = 'off'))
      from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'coins_7d', (select coalesce(sum(b.coins), 0) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'looks', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'price', l.price,
                'owned', (select count(*) from public.pinball_owned o where o.look_id = l.id),
                'playing', (select count(*) from public.pinball_prefs pr where pr.look = l.id)) order by l.sort), '[]'::jsonb)
              from public.pinball_looks l),
    'look_bones', (select coalesce(sum(o.bones), 0) from public.pinball_owned o),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.jackpot_bones), 0) from public.pinball_players p),
    'config', to_jsonb(cfg) - 'id');
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_pinball_config(p_config jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can do that.';
  end if;
  update public.pinball_config set
    per_ball = coalesce((p_config ->> 'per_ball')::int, per_ball),
    max_balls = coalesce((p_config ->> 'max_balls')::int, max_balls),
    save_need = coalesce((p_config ->> 'save_need')::int, save_need),
    nudge_need = coalesce((p_config ->> 'nudge_need')::int, nudge_need),
    paw_rate = coalesce((p_config ->> 'paw_rate')::int, paw_rate),
    jackpot_bones = coalesce((p_config ->> 'jackpot_bones')::int, jackpot_bones),
    check_on = coalesce((p_config ->> 'check_on')::boolean, check_on),
    free_balls = coalesce((p_config ->> 'free_balls')::int, free_balls),
    speed = coalesce((p_config ->> 'speed')::numeric, speed),
    hound_every = coalesce((p_config ->> 'hound_every')::int, hound_every),
    hound_score_secs = coalesce((p_config ->> 'hound_score_secs')::int, hound_score_secs),
    hound_top_secs = coalesce((p_config ->> 'hound_top_secs')::int, hound_top_secs),
    hound_top_up_secs = coalesce((p_config ->> 'hound_top_up_secs')::int, hound_top_up_secs),
    updated_at = now()
  where id;
  return to_jsonb((select c from public.pinball_config c)) - 'id';
end;
$function$;

CREATE OR REPLACE FUNCTION public.pinball_ball_finish(p_ball bigint, p_inputs jsonb, p_score integer, p_ticks integer, p_stats jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  b public.pinball_balls%rowtype;
  c public.challenges%rowtype;
  cfg public.pinball_config;
  v_score int := greatest(0, coalesce(p_score, 0));
  v_ticks int := coalesce(p_ticks, 0);
  v_coins int;
  v_jack int := greatest(0, least(100, coalesce((p_stats ->> 'jackpots')::int, 0)));
  v_best int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into b from public.pinball_balls where id = p_ball for update;
  if b.id is null or b.user_id <> me then
    raise exception 'That isn''t your ball.';
  end if;
  if b.check_state <> 'open' then
    raise exception 'That ball is already over.';
  end if;
  if jsonb_typeof(p_inputs) is distinct from 'array' or jsonb_array_length(p_inputs) > 40000 then
    raise exception 'That ball''s inputs don''t read.';
  end if;
  if v_ticks < 1 or v_ticks > 120 * 300 + 1 then
    raise exception 'A ball lasts up to 5 minutes.';
  end if;
  -- Real time, less a little for a phone's clock and the network.
  if extract(epoch from now() - b.started_at) < v_ticks / 120.0 * 0.85 - 3 then
    raise exception 'That ball finished faster than it was played.';
  end if;
  if v_score > 60000 + v_ticks * 60 then
    raise exception 'That''s more than a ball that long can score.';
  end if;
  select * into c from public.challenges where id = b.challenge_id;
  select * into cfg from public.pinball_config;
  v_coins := case when c.is_global then v_score / cfg.paw_rate else 0 end;
  select coalesce(max(x.score), 0) into v_best from public.pinball_balls x
    where x.challenge_id = b.challenge_id and x.user_id = me and x.day = b.day and x.finished_at is not null;

  -- 0354: the ball keeps the version of the rules the phone played it with,
  -- so the replay uses the same ones (or leaves an older one be).
  update public.pinball_balls set v = greatest(1, least(100, coalesce((p_stats ->> 'v')::int, 1))), finished_at = now(), ticks = v_ticks, inputs = p_inputs, claimed = v_score, score = v_score,
      jackpots = v_jack, stats = p_stats, coins = v_coins,
      check_state = case when cfg.check_on then 'pending' else 'off' end
    where id = p_ball;
  perform public.pinball_pay_coins(me, b.challenge_id, v_coins);
  perform public.pinball_refresh(b.challenge_id, me);

  if cfg.check_on then
    begin
      perform net.http_post(
        url := public.edge_function_url('pinball-check'),
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'),
        body := jsonb_build_object('ball_id', p_ball));
    exception when others then
      null;
    end;
  end if;

  return jsonb_build_object('ball', b.ball_no, 'score', v_score, 'coins', v_coins, 'jackpots', v_jack,
    'best_today', v_score > v_best, 'state', public.pinball_state(b.challenge_id, null));
end;
$function$;

CREATE OR REPLACE FUNCTION public.pinball_ball_start(p_challenge uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  cfg public.pinball_config;
  v_hound jsonb;
  me uuid := auth.uid();
  c public.challenges%rowtype;
  a record;
  today date;
  v_reason text;
  v_used int;
  v_no int;
  v_seed int;
  v_look text;
  v_id bigint;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'pinball' or not exists (select 1 from public.pinball_games g where g.challenge_id = p_challenge) then
    raise exception 'That isn''t a Hound Pinball game.';
  end if;
  perform 1 from public.pinball_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.pinball_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  -- A ball left open (the app closed mid-ball) is over: it scored nothing.
  update public.pinball_balls b set check_state = 'lost', finished_at = now(), score = 0
    where b.challenge_id = p_challenge and b.user_id = me and b.check_state = 'open';
  if found then
    perform public.pinball_refresh(p_challenge, me);
  end if;

  today := public.soccer_today(me);
  select * into a from public.pinball_allow(p_challenge, me, today);
  select count(*) into v_used from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  if v_used >= a.balls_open then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    if a.next_ball_at is null then
      raise exception 'That''s all your balls today. Back tomorrow.';
    end if;
    raise exception 'Ball % comes at %.', v_used + 1, to_char(a.next_ball_at, 'FM999,999') || v_word;
  end if;
  v_no := v_used + 1;
  v_seed := hashtext(p_challenge::text || ':' || me::text || ':' || today::text || ':' || v_no::text);
  v_look := public.pinball_look_of(me);
  -- 0354: the Hound stopper's numbers as they are now, kept with the ball.
  select * into cfg from public.pinball_config;
  v_hound := jsonb_build_object('every', cfg.hound_every, 'scoreSec', cfg.hound_score_secs, 'topSec', cfg.hound_top_secs, 'topUpSec', cfg.hound_top_up_secs);
  insert into public.pinball_balls (challenge_id, user_id, day, ball_no, seed, saves, nudges, look, hound)
    values (p_challenge, me, today, v_no, v_seed, case when a.save then 1 else 0 end, a.nudges, v_look, v_hound)
    returning id into v_id;
  return jsonb_build_object('ball_id', v_id, 'ball', v_no, 'seed', v_seed, 'saves', case when a.save then 1 else 0 end,
    'nudges', a.nudges, 'look', v_look, 'v', 2, 'hound', v_hound, 'balls_open', a.balls_open);
end;
$function$;
