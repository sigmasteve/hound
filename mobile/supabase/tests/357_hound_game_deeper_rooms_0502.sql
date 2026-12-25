-- 0502: deeper rooms of a battle puzzle pay battle points.
select plan(17);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Cat') as cat \gset
select (now() at time zone 'utc')::date as d \gset
insert into game.levels (id, name, sort, moves, max_score, battle)
select 'digs', 'The digs', 50, moves, max_score, true from game.levels where id = 'bridge';

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_valley(:'d') -> 'battle' ->> 'deeper')::boolean, true, 'hg_valley says deeper wins count');
select throws_like(format($$select public.hg_deeper('digs', gen_random_uuid(), 2, %L)$$, :'d'),
  '%won round first%', 'No won round today: refused');
select throws_like(format($$select public.hg_deeper('bridge', gen_random_uuid(), 2, %L)$$, :'d'),
  '%isn''t a battle%', 'Only a battle puzzle');
select throws_like(format($$select public.hg_deeper('digs', gen_random_uuid(), 1, %L)$$, :'d'),
  '%rooms 2 and 3%', 'Only rooms 2 and 3');
reset role;
select is((select count(*)::int from game.valley_points where user_id = :'ann'), 0, 'A refusal keeps nothing');

-- The round arrives after the phone went down; the same deeper win now counts.
select gen_random_uuid() as r2 \gset
select gen_random_uuid() as r3 \gset
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'digs', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 75, 'The round: 60 for the puzzle, 15 battle');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_deeper('digs', :'r2', 2, :'d') -> 'today' ->> 'battle', '30', 'Room 2 pays 15');
select is(public.hg_deeper('digs', :'r2', 2, :'d') -> 'today' ->> 'battle', '30', 'Sent twice, it counts once');
select is(public.hg_deeper('digs', :'r3', 3, :'d') -> 'today' ->> 'battle', '45', 'Room 3 pays 15');
select throws_like(format($$select public.hg_deeper('digs', gen_random_uuid(), 2, %L)$$, :'d'),
  '%won round first%', 'A second room 2 needs a second round');
reset role;
select is((select count(*)::int from game.scores where user_id = :'ann'), 1, 'No score for a deeper win');

-- A Free play round counts too, and the daily cap holds.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free)
values (:'ann', gen_random_uuid(), 'digs', :'d', 1, 100, 1, 60, true, true);
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_deeper('digs', gen_random_uuid(), 2, :'d') -> 'today' ->> 'battle', '61', 'A Free play round counts: it reaches the 60, room 2 then pays 1');
select is(public.hg_deeper('digs', gen_random_uuid(), 3, :'d') -> 'today' ->> 'battle', '62', 'Past the cap, 1 a win');
reset role;
select is((select count(*)::int from game.valley_levels where user_id = :'ann'), 2, 'Deeper points count toward the Valley level (Hound XP)');

-- Signed out: no.
reset role;
set local role anon;
select throws_ok(format($$select public.hg_deeper('digs', gen_random_uuid(), 2, %L)$$, :'d'),
  '42501', null, 'Signed out can''t call it');
reset role;

-- Someone else's round doesn't count for you.
select tests.sign_in(:'cat');
set local role authenticated;
select throws_like(format($$select public.hg_deeper('digs', gen_random_uuid(), 2, %L)$$, :'d'),
  '%won round first%', 'Another player''s round isn''t yours');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_valley_overview() ->> 'deeper_7d')::int, 4, 'Admin counts the deeper wins apart');
reset role;

select * from finish();
