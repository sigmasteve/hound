-- 0487: Free play, the hound game's board for reshuffled deals.
select plan(22);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Robot') as rob \gset
select tests.new_user('Boss', true) as boss \gset
delete from public.friendships where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'bob', :'ann', 'accepted');
update public.profiles set is_test = true where id = :'rob';
select (now() at time zone 'utc')::date as d \gset
select public.hg_seed('bridge', :'d') as seed \gset
insert into game.levels (id, name, sort, seed, moves, max_score, min_seconds) values ('logjam', 'The log jam', 2, 42, 30, 9000, 5);
-- Ann's best Free play round was last week.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free, at)
values (:'ann', gen_random_uuid(), 'bridge', :'d'::date - 7, 5, 4100, 3, 60, true, true, now() - interval '7 days');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_submit_score('00000000-0000-0000-0000-000000000001', 'bridge', :'d', :seed, 3412, 4, 90, true) ->> 'best', '3412', 'Today''s puzzle as before');
select is(public.hg_submit_free('00000000-0000-0000-0000-000000000002', 'bridge', :'d', :seed + 1, 3900, 4, 90, true) - 'coins',
  '{"best": 4100, "new_best": false, "place": 1}'::jsonb, 'A reshuffled round is against your best ever');
select is(public.hg_submit_free('00000000-0000-0000-0000-000000000003', 'bridge', :'d', 77, 4500, 4, 90, true) ->> 'new_best', 'true', 'and can beat it');
select is(public.hg_submit_free('00000000-0000-0000-0000-000000000003', 'bridge', :'d', 77, 4500, 4, 90, true) ->> 'best', '4500', 'A retry is fine');
select throws_ok(format($$select public.hg_submit_score(gen_random_uuid(), 'bridge', %L, %s, 3000, 4, 90, true)$$, :'d', :seed + 1), 'That isn''t today''s deal.', 'Today''s board still refuses a reshuffle');
select throws_ok(format($$select public.hg_submit_free('00000000-0000-0000-0000-000000000001', 'bridge', %L, %s, 3412, 4, 90, true)$$, :'d', :seed), 'That run is already on another board.', 'A run goes on one board');
select throws_ok(format($$select public.hg_submit_free(gen_random_uuid(), 'bridge', %L, 0, 3000, 4, 90, true)$$, :'d'), 'That isn''t a deal.', 'No deal');
select throws_ok(format($$select public.hg_submit_free(gen_random_uuid(), 'bridge', %L, 9, 25001, 4, 90, true)$$, :'d'), 'That score doesn''t add up.', 'The level''s limits hold');
select is(public.hg_submit_free(gen_random_uuid(), 'logjam', :'d', 9, 700, 4, 90, true) ->> 'best', '700', 'Any level has Free play');
select is(public.hg_levels(:'d') #>> '{0,best}', '3412', 'Your best today');
select is(public.hg_levels(:'d') #>> '{0,best_ever}', '3412', 'and ever, are today''s puzzle');
select is(public.hg_levels(:'d') #>> '{0,best_free}', '4500', 'Free play is its own');
select throws_ok($$select public.hg_save(true, gen_random_uuid(), 'bridge', current_date, 1, 1, 1, 60, true)$$, '42501', null, 'The shared part isn''t callable');
reset role;
select is((select count(*)::int from game.scores where user_id = :'ann' and level_id = 'bridge' and free), 3, 'The retry didn''t count twice');

select tests.sign_in(:'cat');
set local role authenticated;
select is(public.hg_submit_free(gen_random_uuid(), 'bridge', :'d', 9, 6000, 4, 90, true) ->> 'place', '1', 'Cat leads Free play');
reset role;
select tests.sign_in(:'rob');
set local role authenticated;
select ok((public.hg_submit_free(gen_random_uuid(), 'bridge', :'d', 9, 20000, 4, 90, true) -> 'place') = 'null'::jsonb, 'A test account has no place');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_submit_free(gen_random_uuid(), 'bridge', :'d', 9, 2000, 4, 90, false) ->> 'place', '3', 'Bob is third');
select is((public.hg_board('bridge', :'d', 'top', 'free') ->> 'players')::int, 3, 'Everyone in Free play, one row each');
select is(public.hg_board('bridge', :'d', 'friends', 'free') #>> '{rows,0,score}', '4500', 'Friends: Ann''s best ever');
select is((public.hg_board('bridge', :'d', 'top', 'all') ->> 'players')::int, 1, 'All time leaves Free play out');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_overview() #>> '{levels,0,top}', '3412', 'Admin: today''s puzzle');
select is(public.admin_hg_overview() #>> '{levels,0,free_top}', '6000', 'and Free play beside it');
reset role;

select * from finish();
