-- 0353: Hound Pinball (with 0354's three free balls). Publishing and setup, the free ball and balls from
-- Move points, Ball save from cardio, the phone's ball checked against the
-- time it took, the replay's say (lower is kept), Paw Coins in a Global
-- only, the best ball or the total a day, the shop, the board, the end, a
-- friends' game and a community one, and Admin.
select plan(49);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat');
select public.soccer_today(:'ann') as today \gset

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short', 'pinball', 2, now(), now() + interval '1 day')$q$,
  'Hound Pinball runs 3 to 30 days.', 'Pinball runs at least 3 days');
select public.publish_global_challenge('Pinball Week', 'pinball', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.pinball_setup_global(%L)$q$, :'g'), 'Only an admin can set up Hound Pinball.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Hound Pinball isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.pinball_setup_global(%L)$q$, :'g'), 'The admin sets it up');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'It counts Move points');
select is((select day_score from public.pinball_games where challenge_id = :'g'), 'best', 'A Global counts the best ball a day by default');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's balls ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.pinball_state(:'g', 1000) as st \gset
select is(((:'st'::jsonb) ->> 'balls_open')::int, 3, '1,000 Move points: the three free balls (0354)');
select is(((:'st'::jsonb) ->> 'next_ball_at')::int, 1500, '... the next at 1,500');
select is((:'st'::jsonb) -> 'perks' -> 'save', 'false'::jsonb, 'No cardio: no Ball save');
select public.pinball_ball_start(:'g') as b1 \gset
select is(((:'b1'::jsonb) ->> 'ball')::int, 1, 'Ball 1');
select is((:'b1'::jsonb) -> 'hound', '{"every": 20000, "topSec": 10, "scoreSec": 8, "topUpSec": 6}'::jsonb, '... handed the Hound stopper''s numbers (0354)');
select is(((:'b1'::jsonb) ->> 'seed')::int, hashtext(:'g' || ':' || :'ann' || ':' || :'today' || ':1'), '... with its seed');
select throws_ok(format($q$select public.pinball_ball_finish(%s, '[]'::jsonb, 5000, 6000)$q$, (:'b1'::jsonb) ->> 'ball_id'),
  'That ball finished faster than it was played.', 'A 50-second ball can''t end at once');
select throws_ok(format($q$select public.pinball_ball_finish(%s, '[]'::jsonb, 90000, 300)$q$, (:'b1'::jsonb) ->> 'ball_id'),
  'That''s more than a ball that long can score.', 'Nor score more than its time allows');
select public.pinball_ball_finish(((:'b1'::jsonb) ->> 'ball_id')::bigint, '[[0,5,80],[40,1],[52,2]]'::jsonb, 12000, 300, '{"jackpots":0,"hounds":1}'::jsonb) as f1 \gset
select is(((:'f1'::jsonb) ->> 'coins')::int, 6, 'A Global pays score / 2,000 in Paw Coins');
select public.pinball_ball_start(:'g') as b2 \gset
reset role;
select is((select balance from public.paw_wallets where user_id = :'ann'), 6, '... into the Prize Counter''s wallet');
select is((select check_state from public.pinball_balls where id = ((:'b1'::jsonb) ->> 'ball_id')::bigint), 'pending', 'Waiting for the replay');

-- A ball left open is lost when the next one starts.
select tests.sign_in(:'ann');
set local role authenticated;
select public.pinball_ball_start(:'g') as b3 \gset
reset role;
select is((select check_state from public.pinball_balls where id = ((:'b2'::jsonb) ->> 'ball_id')::bigint), 'lost', 'The open ball is lost');
update public.pinball_balls set started_at = now() - interval '2 minutes' where id = ((:'b3'::jsonb) ->> 'ball_id')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select public.pinball_ball_finish(((:'b3'::jsonb) ->> 'ball_id')::bigint, '[]'::jsonb, 40000, 9000, '{"jackpots":1}'::jsonb) as f3 \gset
select is(public.pinball_day_score(:'g', :'ann', :'today'), 40000, 'The day is the best ball');
select is((public.pinball_state(:'g') ->> 'balls_left')::int, 0, 'All three used');
select throws_ok(format($q$select public.pinball_ball_start(%L)$q$, :'g'), 'Ball 4 comes at 1,500 Move points.', 'Ball 4 waits for Move points');
select is((public.pinball_state(:'g', 3100) ->> 'balls_left')::int, 2, '3,100 Move points: two more balls');
reset role;

-- ── The replay ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.pinball_check_result(%s, 1)$q$, (:'b3'::jsonb) ->> 'ball_id'),
  '42501', null, 'Only the server''s check sets a replay');
reset role;
set local role service_role;
select public.pinball_check_result(((:'b1'::jsonb) ->> 'ball_id')::bigint, 12000, 0, null);
select public.pinball_check_result(((:'b3'::jsonb) ->> 'ball_id')::bigint, 22000, 0, '{"score":22000}'::jsonb);
reset role;
select is((select check_state from public.pinball_balls where id = ((:'b1'::jsonb) ->> 'ball_id')::bigint), 'ok', 'A replay that agrees: ok');
select is((select array[score, jackpots, coins] from public.pinball_balls where id = ((:'b3'::jsonb) ->> 'ball_id')::bigint),
  array[22000, 0, 11], 'A lower replay is the score, and its coins');
select is((select balance from public.paw_wallets where user_id = :'ann'), 17, '... the wallet only keeps what the replay allowed');
select is((select best_ball from public.pinball_players where challenge_id = :'g' and user_id = :'ann'), 22000, 'The board follows');

-- ── Ball save from cardio ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'bob', 'pinball-test-1', 'Outdoor Cycle', now() - interval '2 minutes', 'Apple Health', 30);
select tests.sign_in(:'bob');
set local role authenticated;
select public.pinball_ball_start(:'g') as bb \gset
select is(((:'bb'::jsonb) ->> 'saves')::int, 1, 'Bob''s ride: his ball has a Ball save');
select public.pinball_ball_finish(((:'bb'::jsonb) ->> 'ball_id')::bigint, '[]'::jsonb, 9000, 300, '{"v":2}'::jsonb) as fb \gset
reset role;

select is((select v from public.pinball_balls where id = ((:'bb'::jsonb) ->> 'ball_id')::bigint), 2, 'A ball keeps the rules version it was played with (0354)');

-- ── The shop ──

update public.profiles set bones_balance = 500 where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.pinball_shop() ->> 'on', 'kennel', 'Everyone starts on The Kennel');
select throws_ok($q$select public.pinball_equip('park')$q$, 'Get that table in the shop first.', 'A look is bought first');
select throws_ok($q$select public.pinball_buy('moon')$q$, 'Not enough Bones: 300 more.', 'Moon Night is 800');
select is(public.pinball_buy('park') ->> 'on', 'park', 'Dog Park, bought and on');
select throws_ok($q$select public.pinball_buy('park')$q$, 'You already have that table.', 'Once');
reset role;
select is((select bones_balance from public.profiles where id = :'ann')::int, 100, '400 Bones gone');

-- ── The board and the end ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.pinball_board(:'g', 'top') ->> 'played')::int, 2, 'Two have played');
reset role;
update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '25 hours' where id = :'g';
select public.settle_challenge_score(:'g');
select public.pay_global_places(:'g');
select is((select array[place, place_bones, jackpot_bones] from public.pinball_players where challenge_id = :'g' and user_id = :'ann'),
  array[1, 500, 0], 'Ann first: 500 Bones (her Jackpot didn''t survive the replay)');
select is((select score_points from public.activity_events where challenge_id = :'g' and user_id = :'bob' and kind = 'pinball_result'), 25,
  'Bob second: 25 to his Hound Score');

-- ── A friends' game: all the balls added ──

select tests.sign_in(:'cat');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000001', 'Flipper night', 'pinball', :'cat', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000001', :'cat');
select lives_ok($q$select public.pinball_setup('79797979-0000-0000-0000-000000000001', 'total')$q$, 'The creator picks all the balls');
select public.pinball_state('79797979-0000-0000-0000-000000000001', 1600);
select public.pinball_ball_start('79797979-0000-0000-0000-000000000001') as c1 \gset
select public.pinball_ball_finish(((:'c1'::jsonb) ->> 'ball_id')::bigint, '[]'::jsonb, 3000, 300) as cf1 \gset
select public.pinball_ball_start('79797979-0000-0000-0000-000000000001') as c2 \gset
select public.pinball_ball_finish(((:'c2'::jsonb) ->> 'ball_id')::bigint, '[]'::jsonb, 2000, 300) as cf2 \gset
select is(public.pinball_day_score('79797979-0000-0000-0000-000000000001', :'cat', :'today'), 5000, 'The day is both balls added');
select is(((:'cf1'::jsonb) ->> 'coins')::int, 0, 'No Paw Coins in a friends'' game');
reset role;
select is((select prizes from public.pinball_games where challenge_id = '79797979-0000-0000-0000-000000000001'),
  '{"places":[0,0,0],"top10":0}'::jsonb, 'Set up as it''s made, with no prizes');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000001', :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select public.pinball_ball_start('79797979-0000-0000-0000-000000000001');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok($q$select public.pinball_setup('79797979-0000-0000-0000-000000000001', 'best')$q$,
  'Someone has played already, so it stays as it is.', 'Fixed once a friend has played');
reset role;

-- ── A community challenge ──

update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cat_flips' where id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select public.confirm_community_age();
select id as comm from public.publish_community_challenge('Flipper Club', 'A ball a day, more with Move points.', 'pinball', 7, now(), now() + interval '3 days') \gset
reset role;
select ok(exists (select 1 from public.pinball_games where challenge_id = :'comm'), 'A community Hound Pinball, set up');

-- ── Admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_pinball_overview() ->> 'balls_7d')::int >= 6, 'Admin counts the balls');
select is((public.admin_pinball_overview() -> 'checks_7d' ->> 'fixed')::int, 1, '... and the replays that fixed one');
select is((public.admin_set_pinball_config('{"per_ball":2000}'::jsonb) ->> 'per_ball')::int, 2000, 'Admin sets the numbers');
select is((public.admin_set_pinball_config('{"hound_score_secs":5,"hound_top_up_secs":0}'::jsonb) ->> 'hound_score_secs')::int, 5, '... the Hound stopper''s too');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_pinball_overview()$q$, 'not authorized', 'Admin only');
reset role;

select * from finish();
