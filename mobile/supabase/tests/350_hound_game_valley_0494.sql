-- 0494: the Valley level and the XP it sends Hound.
select plan(24);

select is((select count(*)::int from game.valley_ids), 38, 'The game''s ids are on the list');

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Cat') as cat \gset
select (now() at time zone 'utc')::date as d \gset
insert into game.valley_ids (id, kind) values ('meadow', 'place'), ('creek', 'place');
insert into game.valley_ids (id, kind, enabled) values ('secret', 'place', false);

-- A win counts the puzzle once and the day's win once.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true),
       (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true),
       (:'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, false);
select is(public.hg_valley_points(:'ann'), 70, 'A first win is 60 for the puzzle and 10 for the day, once');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free)
select :'ann', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true, true from generate_series(1, 10);
select is(public.hg_valley_points(:'ann'), 100, 'Free play wins stop at the day''s 40');
select is((select count(*)::int from game.valley_levels where user_id = :'ann'), 2, 'Levels 1 and 2 are kept');
select is((select sum(xp)::int from game.valley_levels where user_id = :'ann'), 0, 'with no XP while sending is off');
select is((select xp_total from public.profiles where id = :'ann'), 0, 'and Hound is untouched');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_valley(:'d') ->> 'level')::int, 2, 'hg_valley says the level');
select is((public.hg_valley(:'d') ->> 'next_at')::int, 150, 'and where the next is');
select is(public.hg_valley(:'d') -> 'today' ->> 'daily', '40', 'and today''s extras');
select is((public.hg_hello('0.3.0') -> 'valley' ->> 'level')::int, 2, 'hg_hello carries it');
select is((public.hg_hello('0.3.0') ->> 'xp_to_next')::int, 30, 'and the Hound XP to the next level');
select is(public.hg_hello('0.3.0') ->> 'rank', 'pup', 'and the rest as before');
select throws_ok($$select public.hg_valley_mark('place', 'moon', current_date)$$, 'That isn''t on the list.', 'An id not on the list is refused');
select throws_ok($$select public.hg_valley_mark('place', 'secret', current_date)$$, 'That isn''t on the list.', 'and one switched off');
select throws_ok($$select public.hg_valley_mark('puzzle', 'bridge', current_date)$$, 'That isn''t on the list.', 'Puzzles come from the scores only');
select throws_ok($$select public.admin_hg_set_valley(true, 5)$$, 'Admins only.', 'Only an admin switches it on');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_valley(true, null)$$, 'An admin switches it on');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_valley_mark('place', 'meadow', :'d') ->> 'points')::int, 130, 'A place counts');
select is((public.hg_valley_mark('place', 'meadow', :'d') ->> 'points')::int, 130, 'once');
select is((public.hg_valley_mark('place', 'creek', :'d') ->> 'level')::int, 3, 'Reaching level 3');
reset role;
select is((select xp_total from public.profiles where id = :'ann'), 15, 'sends Hound 5 x 3 XP');
select is((select sum(xp)::int from game.valley_levels where user_id = :'ann'), 15, 'and only for the new level');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_valley_overview() ->> 'xp_sent')::int, 15, 'Admin sees the XP sent');
reset role;

insert into game.levels (id, name, sort, moves, max_score)
select 'valley-test', 'Valley test', 99, moves, max_score from game.levels where id = 'bridge';
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'cat', gen_random_uuid(), 'bridge', :'d', 1, 100, 1, 60, true),
       (:'cat', gen_random_uuid(), 'valley-test', :'d', 1, 100, 1, 60, true);
select is(public.hg_valley_points(:'cat'), 140, 'Another puzzle''s daily deal counts its own day''s win');

select * from finish();
