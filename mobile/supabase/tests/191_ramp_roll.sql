-- 0314: Ramp Roll. Where a ball lands (the 50, a corner pocket, too soft,
-- too hard, dropping down the board), publishing and setup (Move points
-- on), joining, games opened by Move points, nine balls a game, the hot
-- and big balls, Paw Coins into the Prize Counter's wallet, the day's
-- best game and the week, the board, the payout, Admin and Leave.
select plan(41);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select public.soccer_today(:'ann') as today \gset

-- ── Landing ──

select is(public.ramp_land(0, 55, 0, 0, false), '{"u": 0.000, "v": 0.603, "ring": 50, "wall": 0, "outcome": "ring"}'::jsonb, 'Straight up at 55: the 50');
select is(public.ramp_land(77, 83, 0, 0, false) ->> 'ring', '100', 'Into the top right corner: 100');
select is(public.ramp_land(-77, 83, 0, 0, false) ->> 'ring', '100', '... and the top left');
select is(public.ramp_land(0, 15, 0, 0, false) ->> 'outcome', 'short', 'Too soft to clear the hop');
select is(public.ramp_land(0, 15, 0, 0, false) ->> 'ring', '0', '... 0');
select is(public.ramp_land(0, 100, 0, 0, false) ->> 'outcome', 'over', 'Past the top: it comes back down');
select ok((public.ramp_land(0, 100, 0, 0, false) ->> 'ring')::int > 0, '... into a ring');
select is(public.ramp_land(0, 76, 0, 0, false) ->> 'outcome', 'bounce', 'Above the rings: it drops down the board');
-- 0345: past the edge it bounces off the wall; this one comes back just outside the 10.
select is(public.ramp_land(86, 40, 0, 0, false) ->> 'ring', '0', 'Off the wall, just outside the 10: nothing');
select ok((select count(*) from generate_series(-5, 5) a, generate_series(-5, 5) b
           where (public.ramp_land(0, 55, a / 5.0, b / 5.0, true) ->> 'ring')::int = 50)
        > (select count(*) from generate_series(-5, 5) a, generate_series(-5, 5) b
           where (public.ramp_land(0, 55, a / 5.0, b / 5.0, false) ->> 'ring')::int = 50), 'The big ball lands the 50 more often');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short roll', 'ramproll', 2, now(), now() + interval '1 day')$q$,
  'Ramp Roll runs 3 to 30 days.', 'Ramp Roll runs at least 3 days');
select public.publish_global_challenge('Arcade Week', 'ramproll', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.ramp_setup_global(%L)$q$, :'g'), 'Only an admin can set up Ramp Roll.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Ramp Roll isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.ramp_setup_global(%L)$q$, :'g'), 'The admin sets it up');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'Ramp Roll counts Move points');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's day ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.ramp_state(:'g', 1000) as st \gset
select is(((:'st'::jsonb) ->> 'games_open')::int, 1, '1,000 Move points: one game');
select is(((:'st'::jsonb) ->> 'next_game_at')::int, 1500, '... the next at 1,500');
select is((:'st'::jsonb) -> 'next', '{"game": 1, "ball": 1, "done": false}'::jsonb, 'Game 1, ball 1');
select throws_ok(format($q$select public.ramp_roll(%L, 0, 55, 'hot')$q$, :'g'), 'The hot ball comes with 1,500 cardio Move points today.',
  'No cardio: no hot ball');
select public.ramp_roll(:'g', 0, 55) as r1 \gset
reset role;
select is((:'r1'::jsonb) -> 'result', public.ramp_land(0, 55, public.ramp_noise(:'g', :'ann', :'today', 1, 1, 1)::float8,
  public.ramp_noise(:'g', :'ann', :'today', 1, 1, 2)::float8, false), 'The server lands it with this ball''s wobble');
select is(((:'r1'::jsonb) ->> 'coins')::int, ((:'r1'::jsonb) ->> 'points')::int / 10, 'A Paw Coin for every 10 points');
select is((select balance from public.paw_wallets where user_id = :'ann'), ((:'r1'::jsonb) ->> 'coins')::int, '... into the Prize Counter''s wallet');
select tests.sign_in(:'ann');
set local role authenticated;
select public.ramp_roll(:'g', 0, 55) from generate_series(2, 9);
select is(public.ramp_state(:'g') -> 'next', '{"game": 2, "ball": 1, "done": false}'::jsonb, 'Nine balls, then game 2');
select throws_ok(format($q$select public.ramp_roll(%L, 0, 55)$q$, :'g'), 'Game 2 opens at 1,500 Move points.', 'Game 2 is shut at 1,000');
select is((public.ramp_state(:'g', 4000) ->> 'games_open')::int, 3, '3,000 or more: all three games');
select lives_ok(format($q$select public.ramp_roll(%L, 100, 40, null, 'meters')$q$, :'g'), 'Game 2 rolls');
reset role;
select is((select count(*)::int from public.paw_wallet_log where user_id = :'ann' and challenge_id = :'g'), 1, 'One running credit for the challenge');
select is((select amount from public.paw_wallet_log where user_id = :'ann' and challenge_id = :'g'),
  (select sum(coins)::int from public.ramp_balls where user_id = :'ann' and challenge_id = :'g'), '... adding up every ball');
select is((select mode from public.ramp_balls where user_id = :'ann' and game_no = 2), 'meters', 'By the meters');
select is(public.ramp_day_score(:'g', :'ann', :'today'), (select sum(points)::int from public.ramp_balls where user_id = :'ann' and game_no = 1),
  'The day is the best game');

-- ── The perks ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'bob', 'ramp-test-1', 'Outdoor Cycle', now() - interval '2 minutes', 'Apple Health', 30);
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.ramp_state(:'g') -> 'perks' -> 'hot', 'true'::jsonb, 'Bob: a 30-minute ride is 1,500+ cardio Move points, the hot ball');
select public.ramp_roll(:'g', 0, 55, 'hot') as h1 \gset
select is(((:'h1'::jsonb) ->> 'points')::int, ((:'h1'::jsonb) ->> 'ring')::int * 2, 'The hot ball counts twice');
select throws_ok(format($q$select public.ramp_roll(%L, 0, 55, 'hot')$q$, :'g'), 'You''ve used the hot ball this game.', 'Once a game');
select is(public.ramp_state(:'g') -> 'perks' -> 'hot', 'false'::jsonb, '... and it shows as used');
select throws_ok(format($q$select public.ramp_roll(%L, 0, 55, 'gold')$q$, :'g'), 'A ball is the hot ball, the big ball or an ordinary one.', 'Only the two perks');
reset role;

-- ── The board and the end ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.ramp_board(:'g', 'top') ->> 'played')::int, 2, 'Two have rolled');
select throws_ok(format($q$select public.ramp_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;
update public.ramp_players set total = 900, best_game = 400, best_game_at = now() where challenge_id = :'g' and user_id = :'ann';
update public.ramp_players set total = 500, best_game = 300, best_game_at = now() where challenge_id = :'g' and user_id = :'bob';
update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select array[place, place_bones, high_bones] from public.ramp_players where challenge_id = :'g' and user_id = :'ann'), array[1, 500, 150],
  'Ann: 1st, 500, and the high game');
select is((select array[place, place_bones, high_bones] from public.ramp_players where challenge_id = :'g' and user_id = :'bob'), array[2, 300, 0],
  'Bob: 2nd, 300');

-- ── Admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_ramp_overview() ->> 'balls_7d')::int >= 11, 'Admin counts this week''s balls');
select is((public.admin_ramp_overview() ->> 'hot_7d')::int, 1, 'and the hot balls');
reset role;
