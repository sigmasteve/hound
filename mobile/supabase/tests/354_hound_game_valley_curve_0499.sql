-- 0499: the Valley's own curve, the lift, and battle points.
select plan(26);

select is(public.hg_valley_at(5), 350, 'Level 5 is where it was');
select is(public.hg_valley_at(6), 610, 'Level 6 is 610');
select is(public.hg_valley_at(10), 2050, 'Level 10 is 2,050');
select is(public.hg_valley_at(15), 4750, 'Level 15 is 4,750');
select is(public.hg_valley_at(20), 8450, 'Level 20 is 8,450');
select is(public.level_for_xp(480) - public.hg_valley_level_for(480), 1, 'Hound''s own levels don''t change');

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select (now() at time zone 'utc')::date as d \gset
insert into game.levels (id, name, sort, moves, max_score, battle)
select 'digs', 'The digs', 50, moves, max_score, true from game.levels where id = 'bridge';

-- Battle rounds: the first win's puzzle, then 15 a round to 60, then 1.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
select :'ann', gen_random_uuid(), 'digs', :'d', 1, 100, 1, 60, true from generate_series(1, 5);
select is(public.hg_valley_points(:'ann'), 121, 'Five battle wins: 60 for the puzzle, 15 x 4, then 1');
select is((select count(*)::int from game.valley_points where user_id = :'ann' and kind = 'daily_win'), 0, 'with no daily win');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free)
values (:'ann', gen_random_uuid(), 'digs', :'d', 1, 100, 1, 60, true, true);
select is((select count(*)::int from game.valley_points where user_id = :'ann' and kind = 'free_win'), 0, 'A Free play battle is no Free play win');
select is(public.hg_valley_points(:'ann'), 122, 'but a battle round');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'ann'), 192, 'Another puzzle pays as before, outside the battle cap');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_valley(:'d') ->> 'curve')::int, 2, 'hg_valley says curve 2');
select is(public.hg_valley(:'d') -> 'today' ->> 'battle', '62', 'and today''s battle points');
select is(public.hg_valley(:'d') -> 'today' ->> 'daily', '10', 'outside the daily 40');
select is((public.hg_valley(:'d') -> 'battle') - 'deeper', '{"pts": 15, "cap": 60, "after": 1, "ids": ["digs"]}'::jsonb, 'and the battle numbers');
select is((public.hg_hello('0.3.0') -> 'valley' ->> 'lift')::int, 0, 'hg_hello carries the lift');
reset role;

-- The lift keeps a level on the new curve.
insert into game.valley_lift (user_id, lift) values (:'cat', 650);
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.hg_valley(:'d') ->> 'level')::int, 6, 'Points + lift on the new curve');
select is((public.hg_valley(:'d') ->> 'points')::int, 0, 'and points without it');
select is((public.hg_valley(:'d') ->> 'next_at')::int, 910, 'and the next level on the new curve');
reset role;

-- With battle_xp off, a level only battle points reach is held.
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_valley(true, null, '{"battle_xp": false}')$$, 'An admin turns battle XP off');
select lives_ok($$select public.admin_hg_set_level('digs', 'The digs', 50, null, 18, 25000, 8, true)$$, 'An older Admin saves a puzzle');
reset role;
select is((select battle from game.levels where id = 'digs'), true, 'and it stays a battle');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'dan', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true);
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
select :'dan', gen_random_uuid(), 'digs', :'d', 1, 100, 1, 60, true from generate_series(1, 5);
select is((select xp_total from public.profiles where id = :'dan'), 15, 'Levels 1 and 2 send XP, level 3 is held');
select is((select by_battle from game.valley_levels where user_id = :'dan' and level = 3), true, 'Level 3 is held');
update game.valley_config set battle_xp = true where id;
select is(public.hg_valley_level_up(:'dan'), 15, 'Battle XP back on sends it');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_valley_overview() ->> 'battle_7d')::int, 123, 'Admin sees the battle points this week');
reset role;

select * from finish();
