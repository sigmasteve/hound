-- 0486: the hound game's leaderboard and who came from it.
select plan(35);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Robot') as rob \gset
select tests.new_user('Boss', true) as boss \gset
delete from public.friendships where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'bob', :'ann', 'accepted');
update public.profiles set is_test = true where id = :'rob';
update public.profiles set username = 'bobby', use_username = true where id = :'bob';
update public.profiles set last_active_at = now() where id = :'bob';
select (now() at time zone 'utc')::date as d \gset
select public.hg_seed('bridge', :'d') as seed \gset

select ok(:seed between 1 and 100000, 'A day has a deal');
select isnt(public.hg_seed('bridge', :'d'::date + 1), :seed::bigint, 'and the next day another');
select ok(not has_schema_privilege('authenticated', 'game', 'usage'), 'The game''s tables can''t be reached directly');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_hello('0.1.0') ->> 'made_here', 'true', 'An account Hound never opened with was made in the game');
select is(public.hg_hello('0.1.0') ->> 'ask_name', 'true', 'Its hound needs a name');
select is(public.hound_intro_name(:'d', 'Biscuit'), 'Biscuit', 'The game names it');
select is(public.hg_hello('0.1.1') ->> 'hound', 'Biscuit', 'and reads it back');
select is(public.hg_hello('0.1.1') ->> 'ask_name', 'false', 'and asks once');
select is((public.hg_levels(:'d') -> 0 ->> 'seed')::bigint, :seed::bigint, 'The levels carry today''s deal');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'bridge', :'d', :seed, 3000, 4, 90, true) ->> 'new_best', 'true', 'A first score');
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000002', 'bridge', :'d', :seed, 2000, 2, 90, true) ->> 'best', '3000', 'A lower one keeps the best');
select lives_ok(format($$select public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'bridge', %L, %s, 3000, 4, 90, true)$$, :'d', :seed), 'A retry is fine');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L, %s, 25001, 4, 90, true)$$, :'d', :seed), 'That score doesn''t add up.', 'Over the cap');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L, %s, 3000, 18, 90, true)$$, :'d', :seed), 'That score doesn''t add up.', 'No moves used');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L, %s, 3000, 4, 2, true)$$, :'d', :seed), 'That score doesn''t add up.', 'Too fast');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L, %s, 3000, 4, 90, true)$$, :'d', :seed + 1), 'That isn''t today''s deal.', 'Another deal');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'moat', %L, %s, 3000, 4, 90, true)$$, :'d', :seed), 'That level isn''t open.', 'No such level');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L::date + 5, %s, 3000, 4, 90, true)$$, :'d', :seed), 'Invalid date.', 'Another day');
reset role;
select is((select count(*)::int from game.scores where user_id = :'ann'), 2, 'The retry didn''t count twice');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_hello() ->> 'made_here', 'false', 'Someone already on Hound wasn''t made here');
select is(public.hg_submit_score(gen_random_uuid(), 'bridge', :'d', :seed, 3500, 4, 80, true) ->> 'place', '1', 'Bob leads');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is(public.hg_submit_score(gen_random_uuid(), 'bridge', :'d', :seed, 3200, 4, 80, false) ->> 'place', '2', 'Cat is second');
reset role;
select tests.sign_in(:'rob');
set local role authenticated;
select ok((public.hg_submit_score(gen_random_uuid(), 'bridge', :'d', :seed, 20000, 4, 80, true) -> 'place') = 'null'::jsonb, 'A test account has no place');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_board('bridge', :'d') ->> 'players')::int, 3, 'The board leaves the test account out');
select is(public.hg_board('bridge', :'d') #>> '{rows,0,name}', 'bobby', 'A friend shows as they chose');
select is(public.hg_board('bridge', :'d') #>> '{rows,1,id}', null, 'A stranger''s id isn''t given out');
select isnt(public.hg_board('bridge', :'d') #>> '{rows,1,name}', 'Cat', 'nor their name');
select is(public.hg_board('bridge', :'d') #>> '{you,place}', '3', 'You''re third');
select is((public.hg_board('bridge', :'d', 'friends', 'all') ->> 'players')::int, 2, 'Friends is you and Bob');
select is(public.hg_friends() #>> '{0,name}', 'bobby', 'Friends by the name they chose');
select throws_ok($$select public.admin_hg_overview()$$, 'Admins only.', 'Only admins see the numbers');
select throws_ok($$select public.admin_hg_set_level('x', 'X', 1, null, 10, 100, 1, true)$$, 'Admins only.', 'or add a level');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_overview() ->> 'made_here', '1', 'Admin sees who signed up in the game');
select lives_ok($$select public.admin_hg_set_level('Moat', 'The moat', 2, 42, 20, 9000, 5, true)$$, 'Admin adds a level');
select is(public.hg_levels(:'d') #>> '{1,seed}', '42', 'with its own fixed deal');
reset role;

select * from finish();
