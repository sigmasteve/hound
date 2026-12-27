-- Breakaway, rules version 2 (Steve, Dec 2026: "Is it possible to make the
-- characters more realistic ... widen the field a bit and maybe a lateral
-- pass"; he picked the full version, Bk1-Bk5 on the design canvas).
--
--   v            each game keeps the rules it was made with: games already
--                made stay on 1 (5 lanes, 12 tacklers, as 0334), and every
--                game made from now on is 2. Each run keeps its version too.
--   rules v2     7 lanes, the runner starting in the middle (3), blockers in
--                lanes 2 and 4, 16 tacklers and 7 bottles a field (a bot that
--                sees 2 yards ahead scores about what it does on v1)
--                (breakaway_field2), and a lateral: 'P' pitches it back to
--                the trailer, two lanes over toward the open side (from the
--                middle, the side with fewer tacklers still up in the next
--                6 yards; ties to the higher lanes), for pitch_yards of juice.
--                breakaway_sim2 is the phone's breakawayRun.ts with
--                RULES_V2, line for line: change them together.
--   pitches      pitch_free a run (1), +1 per pitch_per Move points today
--                (5,000), up to pitch_max (2); all Admin's.
--   who runs     0366's golfer pick takes 'breakaway' (the picture only).

alter table public.breakaway_games add column if not exists v integer not null default 1 check (v in (1, 2));
alter table public.breakaway_games alter column v set default 2;

alter table public.breakaway_runs add column if not exists v integer not null default 1;
alter table public.breakaway_runs add column if not exists pitches integer not null default 0;
alter table public.breakaway_runs add column if not exists pitch_yards integer not null default 0;
alter table public.breakaway_runs add column if not exists pitched integer not null default 0;

alter table public.breakaway_config add column if not exists pitch_yards integer not null default 3 check (pitch_yards between 0 and 20);
alter table public.breakaway_config add column if not exists pitch_free integer not null default 1 check (pitch_free between 0 and 5);
alter table public.breakaway_config add column if not exists pitch_per integer not null default 5000 check (pitch_per between 100 and 50000);
alter table public.breakaway_config add column if not exists pitch_max integer not null default 2 check (pitch_max between 0 and 5);


-- ── The v2 field and run ──

create or replace function public.breakaway_field2(p_challenge uuid, p_day date, p_run_no int)
returns jsonb
language sql
immutable
as $$
  with seed as (select md5('breakaway2:' || p_challenge::text || ':' || p_day::text || ':' || p_run_no::text) as s),
  t as (
    select y,
      ('x' || substr(md5(seed.s || ':lane:' || y), 1, 7))::bit(28)::int % 7 as lane,
      ('x' || substr(md5(seed.s || ':dive:' || y), 1, 7))::bit(28)::int % 3 = 0 as dive
    from seed, generate_series(6, 66) y
    order by md5(seed.s || ':y:' || y)
    limit 16
  ),
  b as (
    select y, ('x' || substr(md5(seed.s || ':blane:' || y), 1, 7))::bit(28)::int % 7 as lane
    from seed, generate_series(5, 65) y
    where y not in (select t.y from t)
    order by md5(seed.s || ':b:' || y)
    limit 7
  )
  select jsonb_build_object(
    'tacklers', (select jsonb_agg(jsonb_build_object('y', t.y, 'lane', t.lane, 'dive', t.dive) order by t.y) from t),
    'bottles', (select jsonb_agg(jsonb_build_object('y', b.y, 'lane', b.lane) order by b.y) from b));
$$;
revoke execute on function public.breakaway_field2(uuid, date, int) from public, anon, authenticated;

create or replace function public.breakaway_sim2(p_field jsonb, p_inputs jsonb, p_juice int, p_spins int, p_stiff int, p_hurdles int,
                                                 p_bottle_yards int, p_beat_yards int, p_pitches int, p_pitch_yards int)
returns jsonb
language plpgsql
immutable
as $$
declare
  ty int[];
  tl int[];
  td boolean[];
  tr boolean[];
  tb boolean[];
  by_ int[];
  bl int[];
  bt boolean[];
  iy int[];
  ia text[];
  nt int;
  nb int;
  ni int;
  lane int := 3;
  block2 boolean := true;
  block4 boolean := true;
  pitches_left int := coalesce(p_pitches, 0);
  side int;
  up_n int;
  down_n int;
  spin_until int := -1;
  hurdle_until int := -1;
  spins_left int := coalesce(p_spins, 0);
  stiff_left int := coalesce(p_stiff, 0);
  hurdles_left int := coalesce(p_hurdles, 0);
  juice int := coalesce(p_juice, 0);
  got int := 0;
  how text;
  y int;
  ny int;
  i int;
  k int;
  broken jsonb := '[]'::jsonb;
begin
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg((e ->> 'lane')::int order by o), '{}'),
         coalesce(array_agg(coalesce((e ->> 'dive')::boolean, false) order by o), '{}')
    into ty, tl, td
    from jsonb_array_elements(coalesce(p_field -> 'tacklers', '[]'::jsonb)) with ordinality x(e, o);
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg((e ->> 'lane')::int order by o), '{}')
    into by_, bl
    from jsonb_array_elements(coalesce(p_field -> 'bottles', '[]'::jsonb)) with ordinality x(e, o);
  select coalesce(array_agg((e ->> 'y')::int order by o), '{}'), coalesce(array_agg(e ->> 'a' order by o), '{}')
    into iy, ia
    from jsonb_array_elements(coalesce(p_inputs, '[]'::jsonb)) with ordinality x(e, o);
  nt := coalesce(array_length(ty, 1), 0);
  nb := coalesce(array_length(by_, 1), 0);
  ni := coalesce(array_length(iy, 1), 0);
  tr := array_fill(false, array[nt]);
  tb := array_fill(false, array[nt]);
  bt := array_fill(false, array[nb]);

  for y in 0 .. 69 loop
    for k in 1 .. ni loop
      if iy[k] = y then
        if ia[k] = 'L' then
          lane := greatest(0, lane - 1);
        elsif ia[k] = 'R' then
          lane := least(6, lane + 1);
        elsif ia[k] = 'S' and spins_left > 0 and spin_until < y then
          spins_left := spins_left - 1;
          spin_until := y + 2;
        elsif ia[k] = 'H' and hurdles_left > 0 and hurdle_until < y then
          hurdles_left := hurdles_left - 1;
          hurdle_until := y + 1;
        elsif ia[k] = 'P' and pitches_left > 0 then
          -- The phone's pitchSide: toward the room; from the middle, the side
          -- with fewer tacklers still up in the next 6 yards (ties up).
          if lane < 3 then
            side := 1;
          elsif lane > 3 then
            side := -1;
          else
            up_n := 0;
            down_n := 0;
            for i in 1 .. nt loop
              if not tb[i] and ty[i] > y and ty[i] <= y + 6 then
                if tl[i] in (lane + 1, lane + 2) then
                  up_n := up_n + 1;
                elsif tl[i] in (lane - 1, lane - 2) then
                  down_n := down_n + 1;
                end if;
              end if;
            end loop;
            side := case when up_n <= down_n then 1 else -1 end;
          end if;
          pitches_left := pitches_left - 1;
          lane := lane + 2 * side;
          juice := juice - coalesce(p_pitch_yards, 0);
        end if;
      end if;
    end loop;
    ny := y + 1;
    if ny > juice then
      return jsonb_build_object('yards', y, 'end', 'tired', 'broken', broken, 'bottles', got, 'juice', juice, 'pitches', coalesce(p_pitches, 0) - pitches_left);
    end if;
    for i in 1 .. nb loop
      if not bt[i] and by_[i] = ny and bl[i] = lane then
        bt[i] := true;
        got := got + 1;
        juice := juice + coalesce(p_bottle_yards, 0);
      end if;
    end loop;
    for i in 1 .. nt loop
      if not tr[i] and ty[i] - ny = 3 then
        tl[i] := tl[i] + sign(lane - tl[i])::int;
        tr[i] := true;
      end if;
    end loop;
    for i in 1 .. nt loop
      if not tb[i] and ty[i] = ny and tl[i] = lane then
        how := null;
        if lane = 2 and block2 then
          block2 := false;
          how := 'block';
        elsif lane = 4 and block4 then
          block4 := false;
          how := 'block';
        elsif ny <= spin_until then
          how := 'spin';
        elsif td[i] and ny <= hurdle_until then
          how := 'hurdle';
        elsif not td[i] and stiff_left > 0 then
          stiff_left := stiff_left - 1;
          how := 'stiff';
        end if;
        if how is null then
          return jsonb_build_object('yards', ny, 'end', 'tackled', 'broken', broken, 'bottles', got, 'juice', juice, 'pitches', coalesce(p_pitches, 0) - pitches_left);
        end if;
        tb[i] := true;
        juice := juice + coalesce(p_beat_yards, 0);
        broken := broken || jsonb_build_array(jsonb_build_object('y', ny, 'lane', lane, 'how', how));
      end if;
    end loop;
    if ny = 70 then
      return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken, 'bottles', got, 'juice', juice, 'pitches', coalesce(p_pitches, 0) - pitches_left);
    end if;
  end loop;
  return jsonb_build_object('yards', 70, 'end', 'td', 'broken', broken, 'bottles', got, 'juice', juice, 'pitches', coalesce(p_pitches, 0) - pitches_left);
end;
$$;
revoke execute on function public.breakaway_sim2(jsonb, jsonb, int, int, int, int, int, int, int, int) from public, anon, authenticated;

-- A v2 run's laterals: pitch_free, +1 per pitch_per of the day's Move
-- points, up to pitch_max; none on v1.
create or replace function public.breakaway_pitches(g public.breakaway_games, p_points int)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select case when g.v = 2 then least(c.pitch_max, c.pitch_free + greatest(0, coalesce(p_points, 0)) / c.pitch_per) else 0 end
  from public.breakaway_config c where c.id = 1;
$$;
revoke execute on function public.breakaway_pitches(public.breakaway_games, int) from public, anon, authenticated;

-- The day's field for a run, by the game's rules.
create or replace function public.breakaway_field_of(g public.breakaway_games, p_day date, p_run_no int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when g.v = 2 then public.breakaway_field2(g.challenge_id, p_day, p_run_no)
              else public.breakaway_field(g.challenge_id, p_day, p_run_no) end;
$$;
revoke execute on function public.breakaway_field_of(public.breakaway_games, date, int) from public, anon, authenticated;


-- ── A person's day and a run, by the game's rules ──

create or replace function public.breakaway_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  p public.breakaway_players%rowtype;
  cfg public.breakaway_config%rowtype;
  a record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  can_run boolean;
  v_rank int;
  v_pitches int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'breakaway' then
    raise exception 'That isn''t a Breakaway game.';
  end if;
  select * into g from public.breakaway_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Breakaway isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  today := public.soccer_today(me);
  -- The phone's live steps, as in Paw Slots.
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into cfg from public.breakaway_config where id = 1;
  select * into p from public.breakaway_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.breakaway_allow(p_challenge, me, today);
  v_pitches := public.breakaway_pitches(g, a.points);
  can_run := p.user_id is not null and started and not over and a.runs_used < a.runs_total;
  select x.pos into v_rank from public.breakaway_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'cardio_pts', a.cardio_pts,
    'strength_pts', a.strength_pts,
    'runs_total', a.runs_total,
    'runs_used', a.runs_used,
    'runs_free', cfg.runs_free,
    'runs_max', cfg.runs_max,
    'runs_per', cfg.runs_per,
    'next_run_at', a.next_run_at,
    'kit', jsonb_build_object('juice', a.juice, 'spins', a.spins, 'stiff_arms', a.stiff_arms, 'hurdles', a.hurdles,
                              'bottle_yards', a.bottle_yards, 'beat_yards', a.beat_yards,
                              'pitches', v_pitches, 'pitch_yards', case when g.v = 2 then cfg.pitch_yards else 0 end),
    'v', g.v,
    'pitch_free', cfg.pitch_free,
    'pitch_per', cfg.pitch_per,
    'pitch_max', cfg.pitch_max,
    'juice_base', cfg.juice_base,
    'juice_per', cfg.juice_per,
    'field', case when can_run then public.breakaway_field_of(g, today, a.runs_used + 1) end,
    'run_no', case when can_run then a.runs_used + 1 end,
    'can_run', can_run,
    'today', (select coalesce(jsonb_agg(jsonb_build_object('n', r.run_no, 'yards', r.yards, 'end', r.end_reason, 'score', r.score,
                'bottles', r.bottles, 'broken', jsonb_array_length(r.broken), 'pitched', r.pitched, 'at', r.ran_at) order by r.run_no), '[]'::jsonb)
              from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'today_best', (select max(r.score) from public.breakaway_runs r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'td_today', a.td_today,
    'total', coalesce(p.total, 0),
    'tds', coalesce(p.tds, 0),
    'best_yards', coalesce(p.best_yards, 0),
    'rank', v_rank,
    'players', (select count(*) from public.breakaway_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'reason', public.breakaway_reason(p_challenge, me));
end;
$$;
revoke execute on function public.breakaway_state(uuid, int) from public, anon;
grant execute on function public.breakaway_state(uuid, int) to authenticated;

create or replace function public.breakaway_run(p_challenge uuid, p_inputs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.breakaway_games%rowtype;
  a record;
  today date;
  v_reason text;
  ins jsonb := coalesce(p_inputs, '[]'::jsonb);
  v_run_no int;
  sim jsonb;
  v_yards int;
  v_end text;
  v_score int;
  v_word text;
  v_pitches int := 0;
  cfg public.breakaway_config%rowtype;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.breakaway_games where challenge_id = p_challenge;
  if c.id is null or c.kind::text <> 'breakaway' or g.challenge_id is null then
    raise exception 'That isn''t a Breakaway game.';
  end if;
  if jsonb_typeof(ins) <> 'array' then
    raise exception 'A run is a list of moves.';
  end if;
  if jsonb_array_length(ins) > 200 then
    raise exception 'A run has at most 200 moves.';
  end if;
  if exists (select 1 from jsonb_array_elements(ins) e
             where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'y') is distinct from 'number'
                or (e ->> 'y')::numeric <> floor((e ->> 'y')::numeric) or (e ->> 'y')::numeric not between 0 and 69
                or coalesce(e ->> 'a', '') not in ('L', 'R', 'S', 'H', 'P')
                or (e ->> 'a' = 'P' and g.v <> 2)) then
    raise exception 'Each move is a juke left, a juke right, a spin, a hurdle or a pitch, on a yard from 0 to 69.';
  end if;
  if exists (select 1 from jsonb_array_elements(ins) e group by (e ->> 'y')::int having count(*) > 3) then
    raise exception 'At most 3 moves a yard.';
  end if;

  perform 1 from public.breakaway_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.breakaway_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;

  today := public.soccer_today(me);
  select * into a from public.breakaway_allow(p_challenge, me, today);
  if a.runs_used >= a.runs_total then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    raise exception 'No runs left today.%',
      case when a.next_run_at is not null
        then ' Your next run comes at ' || to_char(a.next_run_at, 'FM999,999') || v_word || '.'
        else ' Back tomorrow.' end;
  end if;
  v_run_no := a.runs_used + 1;
  if g.v = 2 then
    v_pitches := public.breakaway_pitches(g, a.points);
    select * into cfg from public.breakaway_config where id = 1;
    sim := public.breakaway_sim2(public.breakaway_field_of(g, today, v_run_no), ins, a.juice, a.spins, a.stiff_arms, a.hurdles,
                                 a.bottle_yards, a.beat_yards, v_pitches, cfg.pitch_yards);
  else
    sim := public.breakaway_sim(public.breakaway_field(p_challenge, today, v_run_no), ins, a.juice, a.spins, a.stiff_arms, a.hurdles,
                                a.bottle_yards, a.beat_yards);
  end if;
  v_yards := (sim ->> 'yards')::int;
  v_end := sim ->> 'end';
  v_score := v_yards + case when v_end = 'td' then 20 else 0 end;

  insert into public.breakaway_runs (challenge_id, user_id, day, run_no, inputs, juice, spins, stiff_arms, hurdles,
                                     bottle_yards, beat_yards, yards, end_reason, score, broken, bottles,
                                     v, pitches, pitch_yards, pitched)
    values (p_challenge, me, today, v_run_no, ins, a.juice, a.spins, a.stiff_arms, a.hurdles,
            a.bottle_yards, a.beat_yards, v_yards, v_end, v_score, sim -> 'broken', (sim ->> 'bottles')::int,
            g.v, v_pitches, case when g.v = 2 then cfg.pitch_yards else 0 end, coalesce((sim ->> 'pitches')::int, 0));
  perform public.breakaway_refresh(p_challenge, me);

  return jsonb_build_object('yards', v_yards, 'end', v_end, 'score', v_score, 'broken', sim -> 'broken',
    'bottles', (sim ->> 'bottles')::int, 'run_no', v_run_no, 'pitched', coalesce((sim ->> 'pitches')::int, 0),
    'state', public.breakaway_state(p_challenge, null));
end;
$$;
revoke execute on function public.breakaway_run(uuid, jsonb) from public, anon;
grant execute on function public.breakaway_run(uuid, jsonb) to authenticated;


-- ── Admin ──

drop function if exists public.admin_set_breakaway_config(int, int, int, int, int, int, int);

create or replace function public.admin_breakaway_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.breakaway_config%rowtype;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.breakaway_config where id = 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.breakaway_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.breakaway_games),
    'players', (select count(*) from public.breakaway_players),
    'played_ever', (select count(*) from public.breakaway_players p where p.runs > 0),
    'players_7d', (select count(distinct r.user_id) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'runs_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'tds_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'),
    'tackled_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'tackled'),
    'tired_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.end_reason = 'tired'),
    'avg_yards_7d', (select round(avg(r.yards), 1) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'avg_juice_7d', (select round(avg(r.juice), 1) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'bottles_7d', (select coalesce(sum(r.bottles), 0) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    -- The moves that beat a tackler.
    'beaten_7d', (select coalesce(jsonb_object_agg(z.how, z.n), '{}'::jsonb) from (
        select b ->> 'how' as how, count(*) as n
        from public.breakaway_runs r, jsonb_array_elements(r.broken) b
        where r.ran_at > now() - interval '7 days' group by 1) z),
    -- Runs past the day's free ones: opened by Move points.
    'move_runs_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.run_no > cfg.runs_free),
    -- Under 2,000 Move points that day, and a touchdown anyway.
    'low_point_tds_7d', (select count(*) from public.breakaway_runs r
                         where r.ran_at > now() - interval '7 days' and r.end_reason = 'td'
                           and r.juice < cfg.juice_base + 2000 / cfg.juice_per),
    -- Rules v2 (0465): games on it, and laterals thrown.
    'games_v2', (select count(*) from public.breakaway_games g where g.v = 2),
    'runs_v2_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.v = 2),
    'pitched_7d', (select coalesce(sum(r.pitched), 0) from public.breakaway_runs r where r.ran_at > now() - interval '7 days'),
    'pitch_runs_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.pitched > 0),
    'pitch_tds_7d', (select count(*) from public.breakaway_runs r where r.ran_at > now() - interval '7 days' and r.pitched > 0 and r.end_reason = 'td'),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.td_bones), 0) from public.breakaway_players p),
    'config', jsonb_build_object('juice_base', cfg.juice_base, 'juice_per', cfg.juice_per, 'bottle_yards', cfg.bottle_yards,
                                 'beat_yards', cfg.beat_yards, 'runs_free', cfg.runs_free, 'runs_per', cfg.runs_per,
                                 'runs_max', cfg.runs_max, 'pitch_yards', cfg.pitch_yards, 'pitch_free', cfg.pitch_free,
                                 'pitch_per', cfg.pitch_per, 'pitch_max', cfg.pitch_max, 'updated_at', cfg.updated_at));
end;
$$;
revoke execute on function public.admin_breakaway_overview() from public, anon;
grant execute on function public.admin_breakaway_overview() to authenticated;

create or replace function public.admin_set_breakaway_config(p_juice_base int default null, p_juice_per int default null,
                                                             p_bottle_yards int default null, p_beat_yards int default null,
                                                             p_runs_free int default null, p_runs_per int default null,
                                                             p_runs_max int default null, p_pitch_yards int default null,
                                                             p_pitch_free int default null, p_pitch_per int default null,
                                                             p_pitch_max int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.breakaway_config set
      juice_base = coalesce(p_juice_base, juice_base),
      juice_per = coalesce(p_juice_per, juice_per),
      bottle_yards = coalesce(p_bottle_yards, bottle_yards),
      beat_yards = coalesce(p_beat_yards, beat_yards),
      runs_free = coalesce(p_runs_free, runs_free),
      runs_per = coalesce(p_runs_per, runs_per),
      runs_max = coalesce(p_runs_max, runs_max),
      pitch_yards = coalesce(p_pitch_yards, pitch_yards),
      pitch_free = coalesce(p_pitch_free, pitch_free),
      pitch_per = coalesce(p_pitch_per, pitch_per),
      pitch_max = coalesce(p_pitch_max, pitch_max),
      updated_at = now()
    where id = 1;
  return public.admin_breakaway_overview() -> 'config';
end;
$$;
revoke execute on function public.admin_set_breakaway_config(int, int, int, int, int, int, int, int, int, int, int) from public, anon;
grant execute on function public.admin_set_breakaway_config(int, int, int, int, int, int, int, int, int, int, int) to authenticated;


-- ── Who runs (0366's pick) ──

alter table public.golfer_picks drop constraint if exists golfer_picks_game_check;
alter table public.golfer_picks add constraint golfer_picks_game_check
  check (game in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse', 'threept', 'dunk', 'breakaway'));

create or replace function public.note_golfer(p_kind text, p_tone int, p_game text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_kind not in ('hound', 'man', 'woman')
     or p_game not in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse', 'threept', 'dunk', 'breakaway')
     or coalesce(p_tone, 0) not between 1 and 5 then
    return;
  end if;
  insert into public.golfer_picks (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game)
    on conflict (user_id) do update set kind = excluded.kind, tone = excluded.tone, game = excluded.game, updated_at = now();
  insert into public.golfer_pick_log (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game);
end;
$$;
revoke execute on function public.note_golfer(text, int, text) from public, anon;
grant execute on function public.note_golfer(text, int, text) to authenticated;
