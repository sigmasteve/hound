-- 0393: Bone Pile, three piles a day (Steve, Dec 2026: "For Bones Pile, we
-- need to have 3 a day, with increasing difficulty. They should be the same 3
-- a day to standardize scoring and then randomized each day").
--
--   the piles    Pile 1 one layer (60-72 tiles), pile 2 two layers (120-128),
--                pile 3 the full pile (144, three layers): the same hound
--                shapes, each tile column capped ('doghouse:1', 'bone:2'; a
--                shape with no cap is the full one, as before). Which shape
--                each pile gets and its deal come from the day's seed
--                (bone_day_piles), so they're new every day and the same for
--                everyone. Each has its own clock (bone_config.time_1_s,
--                time_2_s, and time_s for pile 3: 3, 5 and 6 minutes).
--   in order     a pile opens once you've finished a run on the one before
--                (cleared or not); any pile can be played again, its best
--                counts.
--   the score    your day is your best on each pile added together
--                (bone_user_best, bone_day_bests, the boards; All-time is
--                each person's best day). Friends race on the same pile
--                (their best run on it), and passing a friend is passing
--                their day.
--
-- Run this once, after 0390, in the SQL Editor.

alter table public.bone_runs add column if not exists level int check (level is null or level between 1 and 3);
-- Today's runs before this were the one full pile: pile 3.
update public.bone_runs set level = 3 where mode = 'today' and level is null;
create index if not exists bone_runs_user_day_level on public.bone_runs (user_id, day, level);

alter table public.bone_config add column if not exists time_1_s int not null default 180 check (time_1_s between 30 and 3600);
alter table public.bone_config add column if not exists time_2_s int not null default 300 check (time_2_s between 30 and 3600);

-- A shape with a cap: 'doghouse:2' is the doghouse with no column taller
-- than 2. No cap is the full shape.
create or replace function public.bone_shape_map(p_shape text)
returns text[]
language plpgsql
immutable
as $$
declare
  base text := split_part(coalesce(p_shape, ''), ':', 1);
  cap_t text := split_part(coalesce(p_shape, ''), ':', 2);
  cap int;
  m text[];
  out text[] := '{}';
  row text;
  ch text;
  nr text;
begin
  m := case base
    when 'doghouse' then array[
      '.....33.....',
      '....3333....',
      '...233332...',
      '..23333332..',
      '.1222222221.',
      '.1223333221.',
      '.1232222321.',
      '.123....321.',
      '.122....221.',
      '.111....111.']
    when 'bone' then array[
      '.22......22.',
      '2332....2332',
      '2332....2332',
      '.2111111112.',
      '...222222...',
      '...222222...',
      '.2111111112.',
      '2332....2332',
      '2332....2332',
      '.22......22.']
    when 'paw' then array[
      '..22....22..',
      '.2332..2332.',
      '..22....22..',
      '............',
      '22..2222..22',
      '33.233332.33',
      '22.233332.22',
      '...233332...',
      '...233332...',
      '....2222....']
  end;
  if m is null then
    return null;
  end if;
  if cap_t = '' then
    return m;
  end if;
  if cap_t !~ '^[1-3]$' then
    return null;
  end if;
  cap := cap_t::int;
  foreach row in array m loop
    nr := '';
    for i in 1 .. length(row) loop
      ch := substr(row, i, 1);
      nr := nr || case when ch ~ '^[0-9]$' and ch::int > cap then cap::text else ch end;
    end loop;
    out := out || nr;
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_shape_map(text) from public, anon, authenticated;

-- The day's three piles, the same for everyone: a shape each (the three in
-- an order seeded by the day), the cap for its level, its own seed and its
-- clock.
create or replace function public.bone_day_piles(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  s bigint := public.bone_seed(public.bone_day_seed(p_day));
  ord text[] := array['doghouse', 'bone', 'paw'];
  j int;
  t text;
  out jsonb := '[]'::jsonb;
  v_shape text;
begin
  select * into c from public.bone_config where id;
  for i in reverse 3..2 loop
    s := public.bone_next(s);
    j := (s >> 16) % i + 1;
    t := ord[i]; ord[i] := ord[j]; ord[j] := t;
  end loop;
  for lv in 1..3 loop
    v_shape := ord[lv] || case when lv < 3 then ':' || lv else '' end;
    out := out || jsonb_build_array(jsonb_build_object(
      'level', lv,
      'shape', v_shape,
      'seed', public.bone_day_seed(p_day) + lv * 1000003,
      'time_s', case lv when 1 then c.time_1_s when 2 then c.time_2_s else c.time_s end,
      'tiles', jsonb_array_length(public.bone_layout(v_shape))));
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_day_piles(date) from public, anon, authenticated;

-- One person's best run on one of a day's piles.
create or replace function public.bone_level_best(p_user uuid, p_day date, p_level int)
returns table (run_id bigint, score int, pairs int, cleared boolean, golden int, trace int[])
language sql
stable
security definer set search_path = public
as $$
  select r.id, r.score, r.pairs, r.cleared, r.golden, coalesce(r.trace, '{}')
  from public.bone_runs r
  where r.user_id = p_user and r.day = p_day and r.mode = 'today' and r.level = p_level and r.finished_at is not null
  order by r.score desc, r.pairs desc, r.finished_at
  limit 1;
$$;
revoke execute on function public.bone_level_best(uuid, date, int) from public, anon, authenticated;

-- Each person's day: the best on each pile added up (run_id and trace are
-- the hardest pile played).
create or replace function public.bone_user_best(p_user uuid, p_day date)
returns table (run_id bigint, score int, pairs int, cleared boolean, golden int, trace int[])
language sql
stable
security definer set search_path = public
as $$
  with b as (
    select distinct on (r.level) r.level, r.id, r.score, r.pairs, r.cleared, r.golden, coalesce(r.trace, '{}') as trace
    from public.bone_runs r
    where r.user_id = p_user and r.day = p_day and r.mode = 'today' and r.finished_at is not null and r.level is not null
    order by r.level, r.score desc, r.pairs desc, r.finished_at
  ),
  top as (select b.id, b.trace from b order by b.level desc limit 1)
  select (select id from top), sum(b.score)::int, sum(b.pairs)::int,
         count(*) filter (where b.cleared) = 3, sum(b.golden)::int, (select trace from top)
  from b
  having count(*) > 0;
$$;
revoke execute on function public.bone_user_best(uuid, date) from public, anon, authenticated;

-- Today's board: everyone's day (three piles added), test accounts left out.
create or replace function public.bone_day_bests(p_day date)
returns table (user_id uuid, run_id bigint, score int, pairs int, cleared boolean, golden int, trace int[], place int)
language sql
stable
security definer set search_path = public
as $$
  with b as (
    select distinct on (r.user_id, r.level) r.user_id, r.level, r.id, r.score, r.pairs, r.cleared, r.golden, coalesce(r.trace, '{}') as trace
    from public.bone_runs r
    where r.day = p_day and r.mode = 'today' and r.finished_at is not null and r.level is not null
      and not public.is_test_account(r.user_id)
    order by r.user_id, r.level, r.score desc, r.pairs desc, r.finished_at
  ),
  top as (
    select distinct on (b.user_id) b.user_id, b.id, b.trace from b order by b.user_id, b.level desc
  ),
  t as (
    select b.user_id, sum(b.score)::int as score, sum(b.pairs)::int as pairs,
           count(*) filter (where b.cleared) = 3 as cleared, sum(b.golden)::int as golden
    from b group by b.user_id
  )
  select t.user_id, top.id, t.score, t.pairs, t.cleared, t.golden, top.trace,
         (row_number() over (order by t.score desc, t.pairs desc, t.user_id))::int
  from t join top on top.user_id = t.user_id;
$$;
revoke execute on function public.bone_day_bests(date) from public, anon, authenticated;

-- A person's piles today: each one's best, whether it's open, and the next
-- to play (the first not yet played, else the last).
create or replace function public.bone_my_piles(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_agg(p || jsonb_build_object(
      'best', (select jsonb_build_object('score', b.score, 'pairs', b.pairs, 'cleared', b.cleared)
               from public.bone_level_best(p_user, p_day, (p ->> 'level')::int) b),
      'open', (p ->> 'level')::int = 1 or exists (
        select 1 from public.bone_runs r where r.user_id = p_user and r.day = p_day and r.mode = 'today'
          and r.level = (p ->> 'level')::int - 1 and r.finished_at is not null)) order by (p ->> 'level')::int)
  from jsonb_array_elements(public.bone_day_piles(p_day)) p;
$$;
revoke execute on function public.bone_my_piles(uuid, date) from public, anon, authenticated;

create or replace function public.bone_next_level(p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select lv from generate_series(1, 3) lv
    where not exists (select 1 from public.bone_runs r where r.user_id = p_user and r.day = p_day and r.mode = 'today'
                        and r.level = lv and r.finished_at is not null)
    order by lv limit 1), 3);
$$;
revoke execute on function public.bone_next_level(uuid, date) from public, anon, authenticated;


create or replace function public.bone_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  ws date := date_trunc('week', p_day)::date;
  pts jsonb;
  x record;
begin
  select * into c from public.bone_config where id;
  for x in select r.id from public.bone_runs r
           where r.user_id = me and r.finished_at is null and r.started_at < now() - interval '30 minutes' loop
    perform public.bone_close_run(x.id);
  end loop;
  pts := public.bone_points(me, p_day);
  return jsonb_build_object(
    'enabled', c.enabled,
    'can_play', c.enabled,
    'today', jsonb_build_object(
      'shape', (select p ->> 'shape' from jsonb_array_elements(public.bone_day_piles(p_day)) p where (p ->> 'level')::int = 3),
      'piles', public.bone_my_piles(me, p_day),
      'next_level', public.bone_next_level(me, p_day),
      'my_best', (select jsonb_build_object('score', b.score, 'pairs', b.pairs, 'cleared', b.cleared, 'golden', b.golden)
                  from public.bone_user_best(me, p_day) b),
      'my_place', (select b.place from public.bone_day_bests(p_day) b where b.user_id = me),
      'players', (select count(*)::int from public.bone_day_bests(p_day)),
      'top', coalesce((select jsonb_agg(public.bone_who(b.user_id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                         'cleared', b.cleared, 'golden', b.golden) order by b.place)
                       from public.bone_day_bests(p_day) b where b.place <= 10), '[]'::jsonb)),
    -- You and your friends on today's pile, best first.
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.playing desc, f.name)
      from (
        select public.bone_who(u.id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                 'cleared', coalesce(b.cleared, false), 'playing', pl.playing, 'trace', coalesce(to_jsonb(b.trace), '[]'::jsonb),
                 -- Each pile's best, so a race is on the same pile.
                 'levels', (select jsonb_object_agg(lv::text, jsonb_build_object('score', lb.score, 'trace', to_jsonb(lb.trace)))
                            from generate_series(1, 3) lv cross join lateral public.bone_level_best(u.id, p_day, lv) lb)) as j,
               b.score, pl.playing, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral public.bone_user_best(u.id, p_day) b on true
        cross join lateral (select exists (select 1 from public.bone_runs o where o.user_id = u.id and o.mode = 'today'
                              and o.finished_at is null and o.started_at > now() - interval '10 minutes') as playing) pl
        where u.id = me or not public.is_test_account(u.id)
      ) f), '[]'::jsonb),
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object('club_id', cl.id, 'name', cl.name, 'color', cl.color,
               'pairs', public.bone_pack_pairs(cl.id, ws), 'goal', c.pack_goal, 'mine', public.bone_pack_pairs(cl.id, ws, me))
             order by cl.name)
      from public.club_members m join public.clubs cl on cl.id = m.club_id
      where m.user_id = me and cl.removed_at is null), '[]'::jsonb),
    'bag', public.bone_bag(me, p_day),
    'next', public.bone_next_up(pts),
    'points', pts,
    'config', jsonb_build_object('time_s', c.time_s, 'time_1_s', c.time_1_s, 'time_2_s', c.time_2_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
      'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s, 'golden_prices', to_jsonb(c.golden_prices),
      'pack_goal', c.pack_goal, 'max_each', c.max_each),
    'ask_today', exists (select 1 from public.bone_asks a where a.user_id = me and a.day = p_day),
    'gift_today', exists (select 1 from public.bone_asks a where a.given_by = me and a.given_day = p_day),
    -- Friends stuck right now, for "give a Dig".
    'asks', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'name', public.bone_name(a.user_id), 'created_at', a.created_at)
             order by a.created_at desc)
      from public.bone_asks a join public.bone_runs r on r.id = a.run_id
      where a.given_by is null and a.created_at > now() - interval '24 hours' and r.finished_at is null
        and a.user_id <> me and public.board_are_friends(me, a.user_id)), '[]'::jsonb),
    'open_run', (select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null order by r.started_at desc limit 1));
end;
$$;
revoke execute on function public.bone_state(date) from public, anon;
grant execute on function public.bone_state(date) to authenticated;

-- With a pile (1-3). The old call (no pile) plays the next one.
drop function if exists public.bone_start(date, text, text);
create or replace function public.bone_start(p_day date, p_mode text, p_shape text default null, p_level int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  v_shape text;
  v_seed bigint;
  v_faces int[];
  v_id bigint;
  v_level int;
  v_time int;
  pile jsonb;
  x record;
begin
  select * into c from public.bone_config where id;
  if not c.enabled then
    raise exception 'Bone Pile is closed right now.';
  end if;
  if p_mode is null or p_mode not in ('today', 'free') then
    raise exception 'Pick today''s pile or free play.';
  end if;
  for x in select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null loop
    perform public.bone_close_run(x.id);
  end loop;
  v_time := c.time_s;
  if p_mode = 'today' then
    v_level := coalesce(p_level, public.bone_next_level(me, p_day));
    if v_level not between 1 and 3 then
      raise exception 'Pick pile 1, 2 or 3.';
    end if;
    if v_level > 1 and not exists (select 1 from public.bone_runs r where r.user_id = me and r.day = p_day and r.mode = 'today'
                                     and r.level = v_level - 1 and r.finished_at is not null) then
      raise exception 'Play pile % first.', v_level - 1;
    end if;
    select p into pile from jsonb_array_elements(public.bone_day_piles(p_day)) p where (p ->> 'level')::int = v_level;
    v_shape := pile ->> 'shape';
    v_seed := (pile ->> 'seed')::bigint;
    v_time := (pile ->> 'time_s')::int;
  else
    if p_shape is not null and public.bone_shape_map(p_shape) is null then
      raise exception 'That pile shape doesn''t exist.';
    end if;
    v_shape := coalesce(p_shape, (array['doghouse', 'bone', 'paw'])[1 + floor(random() * 3)::int]);
    v_seed := floor(random() * 2147483647)::bigint;
  end if;
  v_faces := public.bone_deal(v_shape, v_seed);
  insert into public.bone_runs (user_id, day, mode, shape, seed, faces, removed, base_s, time_s, rules, level)
    values (me, p_day, p_mode, v_shape, v_seed, v_faces, array_fill(false, array[array_length(v_faces, 1)]), v_time, v_time,
            jsonb_build_object('time_s', v_time, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
              'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s), v_level)
    returning id into v_id;
  return jsonb_build_object('run', v_id, 'shape', v_shape, 'seed', v_seed, 'cells', public.bone_layout(v_shape),
    'faces', to_jsonb(v_faces), 'time_s', v_time, 'level', v_level, 'bag', public.bone_bag(me, p_day));
end;
$$;
revoke execute on function public.bone_start(date, text, text, int) from public, anon;
grant execute on function public.bone_start(date, text, text, int) to authenticated;

create or replace function public.bone_finish(p_run bigint, p_moves jsonb, p_ended text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  c public.bone_config;
  rp record;
  sc record;
  v_limit int;
  v_pairs int;
  v_cleared boolean;
  v_left int;
  v_score int;
  v_ended text;
  prev_best int;
  my_best int;
  v_passed jsonb;
  v_ahead jsonb;
  ws date := date_trunc('week', r.day)::date;
  f record;
begin
  select * into c from public.bone_config where id;
  select * into rp from public.bone_replay(r, p_moves);
  v_limit := public.bone_limit_s(r, rp.n_zoomies);
  perform public.bone_check_times(r, rp.last_t, v_limit);
  perform public.bone_check_bag(r, rp.n_sniff, rp.n_fetch, rp.n_rewind, rp.n_zoomies);
  v_pairs := coalesce(array_length(rp.trace, 1), 0);
  v_cleared := not (false = any (rp.removed));
  v_ended := case when v_cleared then 'cleared' when p_ended in ('time', 'quit') then p_ended else 'quit' end;
  v_left := case when v_ended = 'time' then 0 else greatest(0, v_limit * 1000 - rp.last_t) / 1000 end;
  select * into sc from public.bone_score(rp.trace, r.rules);
  v_score := sc.score + case when v_cleared then coalesce((r.rules ->> 'sec_pts')::int, 10) * v_left else 0 end;
  -- Your day before this run (it isn't finished yet, so it's left out).
  prev_best := (select b.score from public.bone_user_best(r.user_id, r.day) b);
  update public.bone_runs set finished_at = now(), removed = rp.removed, moves = p_moves, checkpoint = jsonb_array_length(p_moves),
    cleared = v_cleared, ended = v_ended, pairs = v_pairs, score = v_score, combo_best = sc.combo_best, trace = rp.trace,
    time_s = v_limit,
    used = jsonb_build_object('sniff', rp.n_sniff, 'dig', coalesce((r.used ->> 'dig')::int, 0), 'rewind', rp.n_rewind,
      'fetch', rp.n_fetch, 'zoomies', rp.n_zoomies)
  where id = r.id;
  my_best := (select b.score from public.bone_user_best(r.user_id, r.day) b);

  -- Friends whose best today this run just went past.
  v_passed := '[]'::jsonb;
  if r.mode = 'today' then
    for f in
      select fid, b.score from public.bone_friend_ids(r.user_id) fid
      join lateral public.bone_user_best(fid, r.day) b on true
      where not public.is_test_account(fid) and b.score > 0 and b.score < my_best and (prev_best is null or prev_best <= b.score)
      order by b.score desc
    loop
      v_passed := v_passed || jsonb_build_array(jsonb_build_object('user_id', f.fid, 'name', public.bone_name(f.fid)));
      if c.pushes then
        perform public.board_push(f.fid, 'bone_pass', public.golf_name(r.user_id) || ' passed you on Bone Pile',
          to_char(my_best, 'FM999,999,990') || ' on today''s piles. Take it back?', jsonb_build_object('type', 'bone_pile'));
      end if;
    end loop;
  end if;

  -- The friend just above your best today, to race.
  select jsonb_build_object('user_id', fid, 'name', public.bone_name(fid), 'score', b.score,
           'trace', coalesce((select to_jsonb(lb.trace) from public.bone_level_best(fid, r.day, coalesce(r.level, 3)) lb), '[]'::jsonb))
    into v_ahead
    from public.bone_friend_ids(r.user_id) fid
    join lateral public.bone_user_best(fid, r.day) b on true
    where not public.is_test_account(fid) and b.score > coalesce(my_best, -1)
    order by b.score, b.pairs desc
    limit 1;

  return jsonb_build_object(
    'score', v_score, 'pairs', v_pairs, 'cleared', v_cleared, 'combo_best', sc.combo_best, 'time_left_s', v_left,
    'level', r.level,
    'day_score', case when r.mode = 'today' then my_best end,
    'next_level', case when r.mode = 'today' and coalesce(r.level, 3) < 3 then r.level + 1 end,
    'place', case when r.mode = 'today' then (select b.place from public.bone_day_bests(r.day) b where b.user_id = r.user_id) end,
    'players', (select count(*)::int from public.bone_day_bests(r.day)),
    'passed', v_passed,
    'ahead', v_ahead,
    'pack', coalesce((
      select jsonb_agg(jsonb_build_object('club_id', cl.id, 'name', cl.name, 'pairs', public.bone_pack_pairs(cl.id, ws),
               'goal', c.pack_goal, 'mine_added', v_pairs) order by cl.name)
      from public.club_members m join public.clubs cl on cl.id = m.club_id
      where m.user_id = r.user_id and cl.removed_at is null), '[]'::jsonb));
end;
$$;
revoke execute on function public.bone_finish(bigint, jsonb, text) from public, anon;
grant execute on function public.bone_finish(bigint, jsonb, text) to authenticated;

create or replace function public.bone_board(p_day date, p_tab text default 'today')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  v_rows jsonb;
  v_me jsonb;
  v_count int;
begin
  if p_tab is null or p_tab not in ('today', 'friends', 'alltime') then
    raise exception 'Pick Today, Friends or All-time.';
  end if;
  with lv as (
    select distinct on (r.user_id, r.day, r.level) r.user_id, r.day, r.level, r.score, r.pairs, r.cleared, r.golden
    from public.bone_runs r
    where r.finished_at is not null and r.mode = 'today' and r.score is not null and r.level is not null
      and (p_tab = 'alltime' or r.day = p_day)
      and not public.is_test_account(r.user_id)
      and (p_tab <> 'friends' or r.user_id = me or public.board_are_friends(r.user_id, me))
    order by r.user_id, r.day, r.level, r.score desc, r.pairs desc
  ),
  days as (
    select l.user_id, l.day, sum(l.score)::int as score, sum(l.pairs)::int as pairs,
           count(*) filter (where l.cleared) = 3 as cleared, sum(l.golden)::int as golden
    from lv l group by l.user_id, l.day
  ),
  bests as (
    select distinct on (d.user_id) d.user_id, d.score, d.pairs, d.cleared, d.golden, d.day
    from days d
    order by d.user_id, d.score desc, d.pairs desc, d.day
  ),
  ranked as (
    select b.*, (row_number() over (order by b.score desc, b.pairs desc, b.user_id))::int as place
    from bests b
  )
  select
    coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score,
                'pairs', x.pairs, 'cleared', x.cleared, 'golden', x.golden, 'day', x.day) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score, 'pairs', x.pairs,
              'cleared', x.cleared, 'golden', x.golden, 'day', x.day)
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me_row', v_me, 'players', v_count);
end;
$$;
revoke execute on function public.bone_board(date, text) from public, anon;
grant execute on function public.bone_board(date, text) to authenticated;

create or replace function public.admin_bone_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  today date := current_date;
  ws date := date_trunc('week', current_date)::date;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.bone_config where id;
  return (
    with runs as (
      select r.* from public.bone_runs r where not public.is_test_account(r.user_id)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'time_s', c.time_s, 'time_1_s', c.time_1_s, 'time_2_s', c.time_2_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts,
        'combo_cap', c.combo_cap, 'sec_pts', c.sec_pts, 'sniff_per', c.sniff_per, 'dig_per', c.dig_per, 'rewind_per', c.rewind_per,
        'fetch_per', c.fetch_per, 'zoomies_at', c.zoomies_at, 'max_each', c.max_each, 'zoomies_s', c.zoomies_s,
        'golden_prices', to_jsonb(c.golden_prices), 'golden_s', c.golden_s, 'pack_goal', c.pack_goal, 'pushes', c.pushes),
      'shape_today', (select p ->> 'shape' from jsonb_array_elements(public.bone_day_piles(today)) p where (p ->> 'level')::int = 3),
      -- Each of today's piles: who played it, cleared it, and the average best.
      'piles_today', (select jsonb_agg(p || jsonb_build_object(
          'players', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.finished_at is not null),
          'cleared', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.cleared),
          'avg', (select coalesce(round(avg(q.s)), 0) from (select max(x.score) as s from runs x where x.day = today and x.mode = 'today'
                    and x.level = (p ->> 'level')::int and x.finished_at is not null group by x.user_id) q))
        order by (p ->> 'level')::int) from jsonb_array_elements(public.bone_day_piles(today)) p),
      -- The last 7 days: of those who played pile 1, how many went on to 2 and 3.
      'went_on_7d', (select jsonb_build_object(
          'p1', count(*) filter (where q.l1), 'p2', count(*) filter (where q.l2), 'p3', count(*) filter (where q.l3))
        from (select x.user_id, x.day, bool_or(x.level = 1) as l1, bool_or(x.level = 2) as l2, bool_or(x.level = 3) as l3
              from runs x where x.mode = 'today' and x.finished_at is not null and x.day > today - 7 group by x.user_id, x.day) q),
      'players_today', (select count(distinct x.user_id) from runs x where x.day = today),
      'players_week', (select count(distinct x.user_id) from runs x where x.day >= ws),
      'players_ever', (select count(distinct x.user_id) from runs x),
      'runs_today', (select count(*) from runs x where x.day = today and x.finished_at is not null),
      'cleared_today', (select count(*) from runs x where x.day = today and x.cleared),
      'free_runs_7d', (select count(*) from runs x where x.started_at >= since and x.mode = 'free'),
      'avg_score_today', (select coalesce(round(avg(x.score)), 0) from runs x where x.day = today and x.mode = 'today' and x.finished_at is not null),
      'best_score_today', (select coalesce(max(x.score), 0) from runs x where x.day = today and x.mode = 'today'),
      'pairs_week', (select coalesce(sum(x.pairs), 0) from runs x where x.day >= ws and x.finished_at is not null),
      'specials_7d', (select jsonb_build_object(
                        'sniff', coalesce(sum((x.used ->> 'sniff')::int), 0), 'dig', coalesce(sum((x.used ->> 'dig')::int), 0),
                        'rewind', coalesce(sum((x.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((x.used ->> 'fetch')::int), 0),
                        'zoomies', coalesce(sum((x.used ->> 'zoomies')::int), 0), 'gift_digs', coalesce(sum(x.gift_used), 0),
                        'people', count(distinct x.user_id) filter (where x.used <> '{}'::jsonb and x.used::text ~ '[1-9]'))
                      from runs x where x.started_at >= since),
      'golden_7d', (select coalesce(sum(x.golden), 0) from runs x where x.started_at >= since),
      'golden_people_7d', (select count(distinct x.user_id) from runs x where x.started_at >= since and x.golden > 0),
      'golden_bones_7d', (select coalesce(sum(x.golden_bones), 0) from runs x where x.started_at >= since),
      'asks_7d', (select count(*) from public.bone_asks a where a.created_at >= since and not public.is_test_account(a.user_id)),
      'gifts_7d', (select count(*) from public.bone_asks a where a.given_at >= since and not public.is_test_account(a.user_id)),
      'waves_7d', (select count(*) from public.bone_waves w where w.created_at >= since and not public.is_test_account(w.from_id)),
      'dares_7d', (select count(*) from public.bone_dares d where d.created_at >= since and not public.is_test_account(d.from_id)),
      'pass_pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'bone_pass' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'bone_%' and l.sent_at >= since and l.opened_at is not null),
      'packs_week', coalesce((
        select jsonb_agg(jsonb_build_object('club_id', p.club_id, 'name', p.name, 'pairs', p.pairs, 'cleared', p.pairs >= c.pack_goal)
               order by p.pairs desc)
        from (select m.club_id, cl.name, sum(x.pairs)::int as pairs
              from runs x join public.club_members m on m.user_id = x.user_id join public.clubs cl on cl.id = m.club_id
              where x.day between ws and ws + 6 and x.finished_at is not null and cl.removed_at is null
              group by m.club_id, cl.name having sum(x.pairs) > 0
              order by sum(x.pairs) desc limit 10) p), '[]'::jsonb),
      'packs_cleared_week', (select count(*) from (
        select m.club_id from runs x join public.club_members m on m.user_id = x.user_id
        where x.day between ws and ws + 6 and x.finished_at is not null
        group by m.club_id having sum(x.pairs) >= c.pack_goal) q))
  );
end;
$$;
revoke execute on function public.admin_bone_overview() from public, anon;
grant execute on function public.admin_bone_overview() to authenticated;

create or replace function public.admin_set_bone_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  v numeric;
  cur public.bone_config;
  nw public.bone_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Nothing to change.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k in ('enabled', 'pushes') then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k = 'golden_prices' then
      if jsonb_typeof(p -> k) <> 'array' or jsonb_array_length(p -> k) > 10
         or exists (select 1 from jsonb_array_elements(p -> k) e
                    where jsonb_typeof(e) <> 'number' or e::text::numeric < 0 or e::text::numeric > 100000
                       or e::text::numeric <> floor(e::text::numeric)) then
        raise exception 'Golden Bone prices are up to 10 whole numbers of Bones.';
      end if;
    elsif k in ('time_s', 'time_1_s', 'time_2_s', 'combo_s', 'pair_pts', 'combo_cap', 'sec_pts', 'sniff_per', 'dig_per', 'rewind_per', 'fetch_per',
                'zoomies_at', 'max_each', 'zoomies_s', 'golden_s', 'pack_goal') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a whole number for %.', k; end if;
      v := (p ->> k)::numeric;
      if v <> floor(v) or v < 0 or v > 1000000 then raise exception 'Enter a whole number for %.', k; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cur from public.bone_config where id;
  nw := jsonb_populate_record(cur, p);
  update public.bone_config set
    enabled = nw.enabled, time_s = nw.time_s, time_1_s = nw.time_1_s, time_2_s = nw.time_2_s, combo_s = nw.combo_s, pair_pts = nw.pair_pts, combo_cap = nw.combo_cap,
    sec_pts = nw.sec_pts, sniff_per = nw.sniff_per, dig_per = nw.dig_per, rewind_per = nw.rewind_per, fetch_per = nw.fetch_per,
    zoomies_at = nw.zoomies_at, max_each = nw.max_each, zoomies_s = nw.zoomies_s, golden_prices = nw.golden_prices,
    golden_s = nw.golden_s, pack_goal = nw.pack_goal, pushes = nw.pushes, updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_bone_config(jsonb) from public, anon;
grant execute on function public.admin_set_bone_config(jsonb) to authenticated;
