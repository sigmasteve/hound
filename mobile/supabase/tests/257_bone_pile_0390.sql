-- 0390: Bone Pile. The shapes and the deal (solvable, the same every time),
-- a pile played and scored from its move log, illegal moves refused, Digs
-- and Golden Bones, Rewind, the bag from Move points, the boards and
-- friends (test accounts left out), pass pushes, ask / give, Wave and Dare,
-- pack piles, Admin.
select plan(95);

-- 0395: which groups a pile shape's deal uses ('x:1' pile 1, 'x:2' pile 2,
-- the full shape pile 3 and free play).
create or replace function tests.bp_types(p_shape text)
returns int language sql security definer set search_path = public as $$
  select public.bone_types_for(case when position('+' in p_shape) > 0 then 3
    else coalesce(nullif(split_part(split_part(p_shape, ':', 2), '~', 1), '')::int, 3) end);
$$;


select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true, bones_balance = 0
  where id in (:'ann', :'bob', :'cat', :'dan', :'tess');
update public.profiles set is_test = true where id = :'tess';
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where true;
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'dan', 'accepted'), (:'bob', :'tess', 'accepted');
select (now() at time zone 'utc')::date as today \gset
-- 0393: three piles a day. These checks play pile 3 (the full pile); piles 1
-- and 2 are already played by everyone here, scoring nothing and cleared, so
-- pile 3 is open and every day's total below is pile 3's (Ann, Bob and Tess
-- play today's piles here; their runs on piles 1 and 2 aren't cleared, so
-- Admin's count of cleared piles is pile 3's).
select p ->> 'shape' as shape, (p ->> 'seed')::bigint as seed
  from jsonb_array_elements(public.bone_day_piles(:'today')) p where (p ->> 'level')::int = 3 \gset
-- 0395: today's pile 3 is a tall layout of 138-144 tiles, dealt fresh each
-- start. These checks pin each of their runs to the full tall shape (144)
-- on one seed (tests.bp_pin), so the numbers below hold any day.
select :'shape' as dayshape, split_part(:'shape', ':', 1) as shape \gset
create or replace function tests.bp_pin(p_run bigint, p_shape text, p_seed bigint)
returns void language sql security definer set search_path = public as $$
  update public.bone_runs set shape = p_shape, seed = p_seed, faces = public.bone_deal(p_shape, p_seed, 36),
    removed = array_fill(false, array[144]) where id = p_run;
$$;
insert into public.bone_runs (user_id, day, mode, level, shape, seed, faces, removed, base_s, time_s, finished_at, cleared, pairs, score, ended)
  select u, :'today', 'today', lv, 'paw:1', 0, '{}', '{}', 180, 180, now() - interval '1 hour', false, 0, 0, 'quit'
  from unnest(array[:'ann', :'bob', :'tess']::uuid[]) u, generate_series(1, 2) lv;

-- Moves that play pairs [p_from, p_from + p_count) of the deal's solution,
-- p_dt ms apart from p_t0.
create or replace function tests.bp_moves(p_shape text, p_seed bigint, p_from int, p_count int, p_t0 int, p_dt int)
returns jsonb language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(p_t0 + k * p_dt, 'm', s[2 * (p_from + k) + 1], s[2 * (p_from + k) + 2]) order by k), '[]'::jsonb)
  from (select public.bone_solution(p_shape, p_seed, tests.bp_types(p_shape)) as s) x, generate_series(0, p_count - 1) k;
$$;

-- An independent check that the solution clears the deal: each pair free
-- (by the layout, nothing on it, a side open) and the same face.
create or replace function tests.bone_solves(p_shape text, p_seed bigint)
returns boolean language plpgsql as $$
declare
  cells jsonb := public.bone_layout(p_shape);
  faces int[] := public.bone_deal(p_shape, p_seed, tests.bp_types(p_shape));
  sol int[] := public.bone_solution(p_shape, p_seed, tests.bp_types(p_shape));
  gone boolean[] := array_fill(false, array[144]);
  a int; b int;
begin
  if array_length(sol, 1) <> 144 then return false; end if;
  for k in 0..71 loop
    a := sol[2 * k + 1]; b := sol[2 * k + 2];
    if a = b or gone[a + 1] or gone[b + 1] or public.bone_group(faces[a + 1]) <> public.bone_group(faces[b + 1]) then return false; end if;
    if exists (
      select 1 from (values (a), (b)) v(x)
      cross join lateral (select (cells -> v.x ->> 0)::int as l, (cells -> v.x ->> 1)::int as r, (cells -> v.x ->> 2)::int as c) me
      where exists (select 1 from jsonb_array_elements(cells) with ordinality t(e, o)
                    where not gone[o] and (e ->> 0)::int = me.l + 1 and (e ->> 1)::int = me.r and (e ->> 2)::int = me.c)
         or (exists (select 1 from jsonb_array_elements(cells) with ordinality t(e, o)
                     where not gone[o] and (e ->> 0)::int = me.l and (e ->> 1)::int = me.r and (e ->> 2)::int = me.c - 1)
             and exists (select 1 from jsonb_array_elements(cells) with ordinality t(e, o)
                     where not gone[o] and (e ->> 0)::int = me.l and (e ->> 1)::int = me.r and (e ->> 2)::int = me.c + 1))) then
      return false;
    end if;
    gone[a + 1] := true; gone[b + 1] := true;
  end loop;
  return not (false = any (gone));
end;
$$;

-- ── The shapes and the deal ──

select is((select count(*)::int from unnest(array['doghouse', 'bone', 'paw']) s where jsonb_array_length(public.bone_layout(s)) = 144),
  3, 'Each shape is 144 tiles');
select is((select count(*)::int from unnest(array['doghouse', 'bone', 'paw']) s,
             jsonb_array_elements(public.bone_layout(s)) e
           where (e ->> 0)::int > 0 and not exists (
             select 1 from jsonb_array_elements(public.bone_layout(s)) u
             where (u ->> 0)::int = (e ->> 0)::int - 1 and u ->> 1 = e ->> 1 and u ->> 2 = e ->> 2)),
  0, 'Every upper tile sits on one');
select is((select count(*)::int from unnest(array['doghouse', 'bone', 'paw']) s, jsonb_array_elements(public.bone_layout(s)) e
           where (e ->> 1)::int not between 0 and 9 or (e ->> 2)::int not between 0 and 11),
  0, 'Rows 0-9, columns 0-11: it fits a phone');
select is((select array_agg(n order by f) from (select f, count(*)::int as n from unnest(public.bone_deal('doghouse', 7)) f group by f) x),
  array[16, 16, 16, 16, 16, 16, 16, 16, 16], 'Nine faces, 8 pairs of each');
select ok(public.bone_deal('paw', 4242) = public.bone_deal('paw', 4242), 'The same shape and seed deal the same');
select ok(public.bone_deal('paw', 4242) <> public.bone_deal('paw', 4243), '... and another seed another deal');
select ok((select bool_and(tests.bone_solves(s, x)) from unnest(array['doghouse', 'bone', 'paw']) s, unnest(array[1, 99, -5, 2026121]) x),
  'Every deal is solvable: the order it was dealt in clears it');

-- ── Starting ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_start(%L, %L)', :'today', 'today'), 'Bone Pile is closed right now.', 'Off until Admin turns it on');
reset role;
update public.bone_config set enabled = true where id;
-- 0396 made Hard 8 minutes and a Golden Bone +45 s: these checks keep the
-- 6 minutes and 30 s they were written with.
update public.bone_config set time_s = 360, golden_s = 30 where id;

-- Ann has 9,000 steps today: 5 Sniffs (the cap), 4 Digs, no Zoomies.
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'today', 9000);

select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_state(:'today') as st \gset
select is(:'st'::jsonb -> 'bag', '{"sniff": 5, "dig": 4, "rewind": 0, "fetch": 0, "zoomies": 0}'::jsonb, 'The bag from today''s Move points');
select is(:'st'::jsonb -> 'next', '{"kind": "rewind", "need": 500}'::jsonb, 'The next special-up and the Move points to go (500 strength to a Rewind)');
select is(:'st'::jsonb -> 'today' ->> 'shape', :'dayshape', 'Today''s shape');
select public.bone_start(:'today', 'today', p_set => 2) as s1 \gset
reset role;
select tests.bp_pin((:'s1'::jsonb ->> 'run')::bigint, :'shape', :'seed');
select ok(jsonb_array_length(:'s1'::jsonb -> 'cells') between 138 and 144, 'Pile 3: 138 to 144 cells');
select is((select array_agg(e::int) from jsonb_array_elements_text(:'s1'::jsonb -> 'faces') e),
  public.bone_deal(:'s1'::jsonb ->> 'shape', (:'s1'::jsonb ->> 'seed')::bigint, 36), 'A fresh deal, from its own seed');
select is((:'s1'::jsonb ->> 'time_s')::int, 360, '360 seconds on the clock');
select (:'s1'::jsonb ->> 'run')::bigint as run1 \gset

-- Four pairs: 1.5 s apart (combos 1, 2, 3), then a pause (1 again).
select tests.bp_moves(:'shape', :'seed', 0, 3, 1000, 1500)
       || jsonb_build_array((tests.bp_moves(:'shape', :'seed', 3, 1, 9000, 0)) -> 0) as m1 \gset
update public.bone_runs set started_at = now() - interval '60 seconds' where id = :'run1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish(:'run1', :'m1', 'quit') as f1 \gset
reset role;
select is((:'f1'::jsonb ->> 'score')::int, 700, 'Each pair 100 × its combo: 100 + 200 + 300 + 100');
select is(array[(:'f1'::jsonb ->> 'pairs')::int, (:'f1'::jsonb ->> 'combo_best')::int], array[4, 3], 'Four pairs, best combo 3');
select is((:'f1'::jsonb ->> 'cleared')::boolean, false, 'Not cleared');

-- Illegal logs.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.bone_start(:'today', 'today', p_set => 2) ->> 'run')::bigint as run2 \gset
reset role;
select tests.bp_pin(:'run2', :'shape', :'seed');
update public.bone_runs set started_at = now() - interval '60 seconds' where id = :'run2';
with cells as (select (o - 1)::int as i, (e ->> 0)::int as l, (e ->> 1)::int as r, (e ->> 2)::int as c
               from jsonb_array_elements(public.bone_layout(:'shape')) with ordinality t(e, o)),
     covered as (select a.i from cells a where a.l = 0 and exists (select 1 from cells b where b.l = 1 and b.r = a.r and b.c = a.c) limit 1)
select cv.i as covered, (select (o - 1)::int from unnest(public.bone_deal(:'shape', :'seed', tests.bp_types(:'shape'))) with ordinality u(f, o)
                         where o - 1 <> cv.i and public.bone_group(f) = public.bone_group((public.bone_deal(:'shape', :'seed', tests.bp_types(:'shape')))[cv.i + 1]) limit 1) as partner
  from covered cv \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_finish(%s, %L, %L)', :'run2', jsonb_build_array(jsonb_build_array(1000, 'm', :covered, :partner)), 'quit'),
  'That pile didn''t add up.', 'A covered tile can''t be matched');
select throws_ok(format('select public.bone_finish(%s, %L, %L)', :'run2',
    jsonb_build_array(:'m1'::jsonb -> 0, jsonb_build_array(1100, 'm', (:'m1'::jsonb -> 1 ->> 2)::int, (:'m1'::jsonb -> 1 ->> 3)::int)), 'quit'),
  'That pile didn''t add up.', 'Matches under 150 ms apart are refused');
select throws_ok(format('select public.bone_finish(%s, %L, %L)', :'run2', tests.bp_moves(:'shape', :'seed', 0, 2, 50000, 20000), 'quit'),
  'That pile didn''t add up.', 'A log longer than the pile has run is refused');
select throws_ok(format('select public.bone_finish(%s, %L, %L)', :'run2', '[[500, "z"]]', 'quit'),
  'That pile didn''t add up.', 'Zoomies not in the bag are refused');
select throws_ok(format('select public.bone_finish(%s, %L, %L)', :'run2',
    tests.bp_moves(:'shape', :'seed', 0, 1, 1000, 0) || '[[2000, "u"]]'::jsonb, 'quit'),
  'That pile didn''t add up.', '... and a Rewind with no strength Move points');
reset role;

-- A whole pile, 1 s a pair: combos up to 5, then 10 a second left.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.bone_start(:'today', 'today', p_set => 2) ->> 'run')::bigint as run3 \gset
reset role;
select tests.bp_pin(:'run3', :'shape', :'seed');
select is((select ended from public.bone_runs where id = :'run2'), 'quit', 'Starting again ends the pile left open');
update public.bone_runs set started_at = now() - interval '100 seconds' where id = :'run3';
select tests.bp_moves(:'shape', :'seed', 0, 72, 1000, 1000) as mfull \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish(:'run3', :'mfull', 'cleared') as f3 \gset
reset role;
select is((:'f3'::jsonb ->> 'score')::int, 100 * (1 + 2 + 3 + 4) + 500 * 68 + 10 * 288, 'Cleared: 35,000 for the pairs and 2,880 for 288 s left');
select is(array[(:'f3'::jsonb ->> 'time_left_s')::int, (:'f3'::jsonb ->> 'combo_best')::int], array[288, 5], '288 s left, combos cap at 5');
select is((select ended from public.bone_runs where id = :'run3'), 'cleared', 'The pile ends cleared');
select is((:'f3'::jsonb ->> 'place')::int, 1, 'First on today''s board');

-- ── Rewind, Digs and Golden Bones ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'bone-test-1', 'Traditional Strength Training', now() - interval '2 minutes', 'Apple Health', 60);
select tests.sign_in(:'ann');
set local role authenticated;
select ok((public.bone_state(:'today') -> 'bag' ->> 'rewind')::int >= 1, 'Strength Move points earn Rewinds');
reset role;
select (public.bone_bag(:'ann', :'today') ->> 'rewind')::int as rw0, (public.bone_bag(:'ann', :'today') ->> 'dig')::int as dg0 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select (public.bone_start(:'today', 'today', p_set => 2) ->> 'run')::bigint as run4 \gset
reset role;
select tests.bp_pin(:'run4', :'shape', :'seed');
update public.bone_runs set started_at = now() - interval '60 seconds' where id = :'run4';
select tests.bp_moves(:'shape', :'seed', 0, 1, 1000, 0) || '[[2000, "u"], [2500, "h"]]'::jsonb as m4 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_shuffle(:'run4', :'m4', 'dig') as d1 \gset
reset role;
select ok(not (true = any (select (e::text)::boolean from jsonb_array_elements(:'d1'::jsonb -> 'removed') e)), 'Rewind put the pair back');
select is((select array_agg(f::int order by f::int) from jsonb_array_elements_text(:'d1'::jsonb -> 'faces') f),
  (select array_agg(f order by f) from unnest(public.bone_deal(:'shape', :'seed', tests.bp_types(:'shape'))) f), 'A Dig shuffles the faces, the same tiles');
select ok((select faces from public.bone_runs where id = :'run4') <> public.bone_deal(:'shape', :'seed', tests.bp_types(:'shape')), '... in a new order');
select ok(public.bone_free_pair(public.bone_keys(:'shape'), (select faces from public.bone_runs where id = :'run4'),
  (select removed from public.bone_runs where id = :'run4')) is not null, '... with a free pair to match');
select is((:'d1'::jsonb -> 'bag' ->> 'dig')::int, :dg0 - 1, 'A Dig comes out of today''s bag');
select is((:'d1'::jsonb -> 'bag' ->> 'rewind')::int, :rw0 - 1, '... and the Rewind used');
select is(:'d1'::jsonb -> 'bag' -> 'sniff', '4', '... and the Sniff');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run4', tests.bp_moves(:'shape', :'seed', 5, 1, 9000, 0), 'dig'),
  'That pile didn''t add up.', 'The log must keep the moves already sent');
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run4', :'m4', 'golden'), 'Not enough Bones.', 'A Golden Bone needs Bones');
reset role;
update public.profiles set bones_balance = 300 where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_shuffle(:'run4', :'m4', 'golden') as g1 \gset
select is(array[(:'g1'::jsonb ->> 'bones')::int, (:'g1'::jsonb ->> 'price_next')::int, (:'g1'::jsonb ->> 'time_s')::int], array[200, 150, 390],
  'The first Golden Bone: 100 Bones, +30 s; the next is 150');
select is((public.bone_shuffle(:'run4', :'m4', 'golden') ->> 'bones')::int, 50, 'The second 150');
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run4', :'m4', 'golden'), 'Not enough Bones.', 'The third 250: not enough');
reset role;
update public.profiles set bones_balance = 5000 where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_shuffle(:'run4', :'m4', 'golden') as g3 \gset
select public.bone_shuffle(:'run4', :'m4', 'golden') as g4 \gset
select public.bone_shuffle(:'run4', :'m4', 'golden') as g5 \gset
select is(:'g5'::jsonb -> 'price_next', 'null', 'Five a pile');
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'run4', :'m4', 'golden'), 'No more Golden Bones this pile.', '... and no sixth');
reset role;
select is((select golden_bones from public.bone_runs where id = :'run4'), 1375, '100 + 150 + 250 + 375 + 500 Bones');
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish(:'run4', :'m4', 'quit') as f4 \gset
reset role;
select is(array[(:'f4'::jsonb ->> 'pairs')::int, (:'f4'::jsonb ->> 'score')::int], array[0, 0], 'A pair taken back doesn''t count');
select is((select time_s from public.bone_runs where id = :'run4'), 360 + 150, 'The clock kept the Golden Bones');

-- Cat has no Move points: no Digs. Free play takes a shape.
select tests.sign_in(:'cat');
set local role authenticated;
select public.bone_start(:'today', 'free', 'bone', p_set => 2) as c1 \gset
select is(:'c1'::jsonb ->> 'shape', 'bone+', 'Free play on the shape you pick (its tall pile, 0395)');
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'c1'::jsonb ->> 'run', '[]', 'dig'), 'No Digs left today.', 'No Digs without Move points');
reset role;

-- ── Friends and boards ──

-- Bob clears today's pile faster (0.5 s a pair: 38,240) and passes Ann.
select tests.sign_in(:'bob');
set local role authenticated;
select public.bone_start(:'today', 'today', p_set => 2) as b1 \gset
reset role;
select tests.bp_pin((:'b1'::jsonb ->> 'run')::bigint, :'shape', :'seed');
select is(:'b1'::jsonb ->> 'shape', :'s1'::jsonb ->> 'shape', 'Everyone gets the same layout today');
select isnt(:'b1'::jsonb -> 'faces', :'s1'::jsonb -> 'faces', '... dealt fresh');
update public.bone_runs set started_at = now() - interval '100 seconds' where id = (:'b1'::jsonb ->> 'run')::bigint;
select tests.sign_in(:'bob');
set local role authenticated;
select public.bone_finish((:'b1'::jsonb ->> 'run')::bigint, tests.bp_moves(:'shape', :'seed', 0, 72, 500, 500), 'cleared') as fb1 \gset
reset role;
select is(:'fb1'::jsonb -> 'passed', jsonb_build_array(jsonb_build_object('user_id', :'ann', 'name', 'Ann')), 'Bob passed Ann');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'bone_pass'), 1, 'Ann hears about it');
select is(:'fb1'::jsonb -> 'ahead', 'null', 'Nobody ahead of Bob');

-- Tess (a test account) clears it too: on no board.
select tests.sign_in(:'tess');
set local role authenticated;
select (public.bone_start(:'today', 'today', p_set => 2) ->> 'run')::bigint as t1 \gset
reset role;
select tests.bp_pin(:'t1', :'shape', :'seed');
update public.bone_runs set started_at = now() - interval '100 seconds' where id = :'t1';
select tests.sign_in(:'tess');
set local role authenticated;
select public.bone_finish(:'t1', :'mfull', 'cleared') as ft1 \gset
reset role;

-- Ann's second clear is slower (4 s a pair, no combos): Bob is the one to race.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.bone_start(:'today', 'today', p_set => 2) ->> 'run')::bigint as run5 \gset
reset role;
select tests.bp_pin(:'run5', :'shape', :'seed');
update public.bone_runs set started_at = now() - interval '300 seconds' where id = :'run5';
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_finish(:'run5', tests.bp_moves(:'shape', :'seed', 0, 72, 4000, 4000), 'cleared') as f5 \gset
reset role;
select is((:'f5'::jsonb ->> 'score')::int, 7200 + 720, 'No combos: 7,200 and 72 s left');
select is(:'f5'::jsonb -> 'ahead' ->> 'name', 'Bob', 'Bob is just ahead, to race');
select is(jsonb_array_length(:'f5'::jsonb -> 'ahead' -> 'trace'), 72, '... with his run''s match times');
select is((select count(*)::int from public.daily_push_log where user_id = :'bob' and kind = 'bone_pass'), 0, 'Ann passed nobody');

select tests.sign_in(:'bob');
set local role authenticated;
select public.bone_state(:'today') as sb \gset
select is((:'sb'::jsonb -> 'today' ->> 'players')::int, 2, 'Today''s board: Ann and Bob, not the test account');
select is((:'sb'::jsonb -> 'today' -> 'top' -> 0 ->> 'me')::boolean, true, 'Bob first');
select is((:'sb'::jsonb -> 'today' -> 'top' -> 1 ->> 'score')::int, 37880, 'Ann''s best today on it');
select is((select array_agg(e ->> 'name') from jsonb_array_elements(:'sb'::jsonb -> 'friends') e), array['Bob', 'Ann'],
  'Friends on today''s pile, best first, not the test account');
select is(jsonb_array_length(:'sb'::jsonb -> 'friends' -> 1 -> 'trace'), 72, '... with their best run''s match times');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.bone_board(:'today', 'today') ->> 'players')::int, 2, 'Cat sees today''s board');
select is(jsonb_array_length(public.bone_board(:'today', 'friends') -> 'rows'), 0, '... but no friends on it');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.bone_board(:'today', 'alltime') -> 'me_row' ->> 'place')::int, 2, 'Ann''s place, all time');
reset role;

-- ── Ask your pack, give a Dig ──

select tests.sign_in(:'bob');
set local role authenticated;
select (public.bone_start(:'today', 'free', p_set => 2) ->> 'run')::bigint as brun \gset
select public.bone_ask(:'brun') as ask1 \gset
select throws_ok(format('select public.bone_ask(%s)', :'brun'), 'You''ve asked your pack today.', 'One ask a day');
reset role;
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'bone_ask'), 1, 'Bob''s friends hear he''s stuck');
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format('select public.bone_give(%s)', :'ask1'), 'Only their friends can give them a Dig.', 'Only friends give');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.bone_state(:'today') -> 'asks'), 1, 'Ann sees Bob''s ask');
select ok(public.bone_give(:'ask1'), 'Ann gives Bob a Dig');
select is((public.bone_state(:'today') -> 'bag' ->> 'dig')::int, :dg0 - 2, '... out of her own bag');
reset role;
select is((select gift_digs from public.bone_runs where id = :'brun'), 1, 'Bob''s pile has a Dig given');
select is((select count(*)::int from public.daily_push_log where user_id = :'bob' and kind = 'bone_gift'), 1, '... and Bob hears');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.bone_ask_state(:'ask1') -> 'given_by' ->> 'name', 'Ann', 'Bob''s stuck card sees who gave');
select public.bone_shuffle(:'brun', '[]', 'dig') as bdig \gset
select ok((:'bdig'::jsonb -> 'faces') is not null, 'Bob digs with the given Dig');
select is((:'bdig'::jsonb ->> 'time_s')::int, 360 + 30, '... and it adds 30 s to his clock (0396)');
select throws_ok(format('select public.bone_shuffle(%s, %L, %L)', :'brun', '[]', 'dig'), 'No Digs left today.', '... once');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select (public.bone_start(:'today', 'free', p_set => 2) ->> 'run')::bigint as drun \gset
select public.bone_ask(:'drun') as ask2 \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.bone_give(%s)', :'ask2'), 'You''ve given a Dig today.', 'One gift a day');
reset role;
-- Dan's pile, left 40 minutes, is closed as it stands.
update public.bone_runs set started_at = now() - interval '40 minutes' where id = :'drun';
select tests.sign_in(:'dan');
set local role authenticated;
select is(public.bone_state(:'today') -> 'open_run', 'null', 'A pile left over 30 minutes ends');
reset role;
select is((select ended from public.bone_runs where id = :'drun'), 'quit', '... as quit');

-- ── Wave and Dare ──

select tests.sign_in(:'bob');
set local role authenticated;
select ok(public.bone_wave(:'ann'), 'Bob waves at Ann');
select ok(not public.bone_wave(:'ann'), '... once a day');
select throws_ok(format('select public.bone_wave(%L)', :'cat'), 'You can wave only at a friend.', 'Friends only');
select ok(public.bone_dare(:'ann', 999999), 'Bob dares Ann');
reset role;
select is((select score from public.bone_dares where from_id = :'bob' and to_id = :'ann'), 38240, 'A dare is at most your best');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind in ('bone_wave', 'bone_dare')), 2, 'Ann hears both');

-- ── Pack piles ──

insert into public.clubs (code, name, sport, is_public, created_by) values ('BONEPK', 'Pile Hounds', 'mixed', true, :'ann') returning id as club \gset
insert into public.club_members (club_id, user_id, role) values (:'club', :'ann', 'owner'), (:'club', :'bob', 'member'), (:'club', :'cat', 'member');
select tests.sign_in(:'ann');
set local role authenticated;
select public.bone_pack_state(:'club') as pk \gset
select is((:'pk'::jsonb ->> 'pairs')::int, 4 + 72 + 72 + 72, 'Every pair the members matched this week');
select is(jsonb_array_length(:'pk'::jsonb -> 'members'), 3, '... with each member');
select is((public.bone_state(:'today') -> 'packs' -> 0 ->> 'mine')::int, 148, 'Ann''s share');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select throws_ok(format('select public.bone_pack_state(%L)', :'club'), 'Only the club''s members can see its pile.', 'Members only');
reset role;

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_bone_overview()', 'Admins only.', 'Admins only');
select throws_ok('select public.admin_set_bone_config(''{"time_s": 300}'')', 'Admins only.', '... to change it too');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_bone_overview() as ov \gset
select is((:'ov'::jsonb ->> 'cleared_today')::int, 3, 'Admin: piles cleared today, not the test account''s');
select is((:'ov'::jsonb ->> 'golden_bones_7d')::int, 1375, '... the Bones spent on Golden Bones');
select public.admin_set_bone_config('{"time_s": 300, "golden_prices": [50, 100]}');
select is(public.admin_bone_overview() -> 'config' -> 'golden_prices', '[50, 100]', 'Admin changes the settings');
select throws_ok('select public.admin_set_bone_config(''{"nope": 1}'')', 'Unknown setting nope.', '... only real ones');
reset role;
