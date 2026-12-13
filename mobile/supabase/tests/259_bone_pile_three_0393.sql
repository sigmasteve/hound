-- 0393: Bone Pile, three piles a day. The day's piles (the same for
-- everyone, harder each time, new each day), playing them in order, the
-- day's score as the three added up, the boards, passing a friend's day,
-- racing on the same pile, and Admin's numbers.
select plan(30);

-- 0395: which groups a pile shape's deal uses ('x:1' pile 1, 'x:2' pile 2,
-- the full shape pile 3 and free play).
create or replace function tests.bp_types(p_shape text)
returns int language sql security definer set search_path = public as $$
  select public.bone_types_for(case when position('+' in p_shape) > 0 then 3
    else coalesce(nullif(split_part(split_part(p_shape, ':', 2), '~', 1), '')::int, 3) end);
$$;


select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true where id in (:'ann', :'bob');
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
update public.bone_config set enabled = true where id;
-- 0396 made Hard 8 minutes and a Golden Bone +45 s: these checks keep the
-- 6 minutes and 30 s they were written with.
update public.bone_config set time_s = 360, golden_s = 30 where id;
select (now() at time zone 'utc')::date as today \gset

-- Moves that clear a run's pile, p_dt ms apart (its own deal's solution:
-- since 0395 every start deals fresh).
create or replace function tests.bp3_run(p_run bigint, p_dt int)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_agg(jsonb_build_array(1000 + k * p_dt, 'm', s[2 * k + 1], s[2 * k + 2]) order by k)
  from (select public.bone_solution(r.shape, r.seed, (r.rules ->> 'types')::int) as s from public.bone_runs r where r.id = p_run) x,
       generate_series(0, array_length(x.s, 1) / 2 - 1) k;
$$;
-- Moves that clear a whole pile, p_dt ms apart (its deal's own solution).
create or replace function tests.bp3_moves(p_shape text, p_seed bigint, p_dt int)
returns jsonb language sql security definer set search_path = public as $$
  select jsonb_agg(jsonb_build_array(1000 + k * p_dt, 'm', s[2 * k + 1], s[2 * k + 2]) order by k)
  from (select public.bone_solution(p_shape, p_seed, tests.bp_types(p_shape)) as s) x,
       generate_series(0, array_length(public.bone_solution(p_shape, p_seed, tests.bp_types(p_shape)), 1) / 2 - 1) k;
$$;

-- ── The day's piles ──
select public.bone_day_piles(:'today') as piles \gset
select is(jsonb_array_length(:'piles'::jsonb), 3, 'Three piles a day');
select is((select array_agg((p ->> 'level')::int order by (p ->> 'level')::int) from jsonb_array_elements(:'piles'::jsonb) p),
  array[1, 2, 3], '... piles 1, 2 and 3');
select ok((select bool_and(a.t < b.t) from
            (select (p ->> 'level')::int as lv, (p ->> 'tiles')::int as t from jsonb_array_elements(:'piles'::jsonb) p) a
            join (select (p ->> 'level')::int as lv, (p ->> 'tiles')::int as t from jsonb_array_elements(:'piles'::jsonb) p) b on b.lv = a.lv + 1),
  'Each pile has more tiles than the one before');
select is((select array_agg((p ->> 'time_s')::int order by (p ->> 'level')::int) from jsonb_array_elements(:'piles'::jsonb) p),
  array[180, 300, 360], '... and its own clock: 3, 5 and 6 minutes');
select is((select count(distinct split_part(p ->> 'shape', ':', 1))::int from jsonb_array_elements(:'piles'::jsonb) p), 3,
  'A different hound shape for each');
select ok((select (p ->> 'tiles')::int from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 3) between 138 and 144,
  'Pile 3 is the big one: 138 to 144 tiles');
select is(public.bone_day_piles(:'today'), :'piles'::jsonb, 'The same piles every time today (for everyone)');
select isnt((select jsonb_agg(p ->> 'seed') from jsonb_array_elements(public.bone_day_piles(:'today'::date + 1)) p),
  (select jsonb_agg(p ->> 'seed') from jsonb_array_elements(:'piles'::jsonb) p), 'New piles tomorrow');
select is((select max(c.l) from (select (e ->> 0)::int + 1 as l from jsonb_array_elements(public.bone_layout('doghouse:1')) e) c), 1,
  'A capped shape: pile 1 is one layer');
select ok((select bool_and(public.bone_deal(p ->> 'shape', (p ->> 'seed')::bigint) is not null) from jsonb_array_elements(:'piles'::jsonb) p),
  'Every pile deals');

select (p ->> 'shape') as s1, (p ->> 'seed')::bigint as d1 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 1 \gset
select (p ->> 'shape') as s2, (p ->> 'seed')::bigint as d2 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 2 \gset

-- ── In order ──
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_start(%L, %L, null, 2, 2)', :'today', 'today'), 'Play pile 1 first.', 'Pile 2 waits for pile 1');
select public.bone_state(:'today') as st0 \gset
select is((:'st0'::jsonb -> 'today' ->> 'next_level')::int, 1, 'Pile 1 is next');
select is((select array_agg((p ->> 'open')::boolean order by (p ->> 'level')::int) from jsonb_array_elements(:'st0'::jsonb -> 'today' -> 'piles') p),
  array[true, false, false], '... and only it is open');
select public.bone_start(:'today', 'today', p_set => 2) as a1 \gset
select is((:'a1'::jsonb ->> 'level')::int, 1, 'No pile given: the next one');
select is(:'a1'::jsonb ->> 'shape', :'s1', '... today''s pile 1');
select is((:'a1'::jsonb ->> 'time_s')::int, 180, '... on its own clock');
reset role;
update public.bone_runs set started_at = now() - interval '200 seconds' where id = (:'a1'::jsonb ->> 'run')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish((:'a1'::jsonb ->> 'run')::bigint, tests.bp3_run((:'a1'::jsonb ->> 'run')::bigint, 1000), 'cleared') as fa1 \gset
select is((:'fa1'::jsonb ->> 'next_level')::int, 2, 'Pile 1 done: pile 2 is next');
select is((:'fa1'::jsonb ->> 'day_score')::int, (:'fa1'::jsonb ->> 'score')::int, '... and the day is pile 1 so far');
select public.bone_start(:'today', 'today', p_set => 2) as a2 \gset
select is((:'a2'::jsonb ->> 'level')::int, 2, 'Then pile 2 opens');
reset role;
update public.bone_runs set started_at = now() - interval '250 seconds' where id = (:'a2'::jsonb ->> 'run')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish((:'a2'::jsonb ->> 'run')::bigint, tests.bp3_run((:'a2'::jsonb ->> 'run')::bigint, 1500), 'cleared') as fa2 \gset
select is((:'fa2'::jsonb ->> 'day_score')::int, (:'fa1'::jsonb ->> 'score')::int + (:'fa2'::jsonb ->> 'score')::int,
  'The day is the piles added up');
-- Pile 1 again, worse: the day keeps the best of it.
select public.bone_start(:'today', 'today', null, 1, 2) as a3 \gset
select public.bone_finish((:'a3'::jsonb ->> 'run')::bigint, '[]'::jsonb, 'quit') as fa3 \gset
select is((:'fa3'::jsonb ->> 'day_score')::int, (:'fa2'::jsonb ->> 'day_score')::int, 'Playing a pile again keeps its best');
select public.bone_state(:'today') as st1 \gset
select is((:'st1'::jsonb -> 'today' ->> 'next_level')::int, 3, 'Pile 3 is next');
select is((:'st1'::jsonb -> 'today' -> 'my_best' ->> 'score')::int, (:'fa2'::jsonb ->> 'day_score')::int, 'Today''s best is the day''s total');
reset role;

-- Bob clears pile 1 faster: he's ahead on pile 1, behind on the day.
select tests.sign_in(:'bob');
set local role authenticated;
select public.bone_start(:'today', 'today', p_set => 2) as b1 \gset
reset role;
update public.bone_runs set started_at = now() - interval '100 seconds' where id = (:'b1'::jsonb ->> 'run')::bigint;
select tests.sign_in(:'bob');
set local role authenticated;
select public.bone_finish((:'b1'::jsonb ->> 'run')::bigint, tests.bp3_run((:'b1'::jsonb ->> 'run')::bigint, 500), 'cleared') as fb1 \gset
select is(:'fb1'::jsonb -> 'ahead' ->> 'name', 'Ann', 'Ann''s day is ahead of Bob''s');
select is(jsonb_array_length(:'fb1'::jsonb -> 'ahead' -> 'trace'), (select (p ->> 'tiles')::int / 2 from jsonb_array_elements(:'piles'::jsonb) p where (p ->> 'level')::int = 1),
  '... and he races her pile 1, the one he just played');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'bone_pass'), 0,
  'Beating her pile 1 isn''t passing her day');
select public.bone_board(:'today', 'today') as bd \gset
reset role;
select is((:'bd'::jsonb -> 'rows' -> 0 ->> 'score')::int, (:'fa2'::jsonb ->> 'day_score')::int, 'Today''s board ranks the days');
select is(:'bd'::jsonb ->> 'players', '2', '... two players');

-- ── Admin ──
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_bone_config('{"time_1_s": 150}');
select public.admin_bone_overview() as ov \gset
reset role;
select is((select array_agg((p ->> 'players')::int order by (p ->> 'level')::int) from jsonb_array_elements(:'ov'::jsonb -> 'piles_today') p),
  array[2, 1, 0], 'Admin: who played each pile today');
select is((select (p ->> 'time_s')::int from jsonb_array_elements(public.bone_day_piles(:'today')) p where (p ->> 'level')::int = 1), 150,
  'Admin sets pile 1''s clock');

select * from finish();
