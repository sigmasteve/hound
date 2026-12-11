-- 0375: Cricket Nets, a Global (and for some countries) that teaches
-- cricket an over a day. The day's lesson, setting it up (admin only, Move
-- points on, Training on unless off), batting an over a ball at a time,
-- overs from Move points, the bowling day, the board, the payout with the
-- sixes, and Admin with its numbers, test accounts left out.
select plan(41);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Robot') as bot \gset
update public.profiles set time_zone = 'Asia/Kolkata' where id in (:'ann', :'bob', :'bot');
update public.profiles set is_test = true where id = :'bot';
select public.soccer_today(:'ann') as today \gset

-- ── The lessons ──

select is(array(select public.nets_lesson(d, 7) from generate_series(1, 7) d),
  array['basics', 'boundaries', 'length', 'spin', 'out', 'bowl', 'super'], 'A week: five lessons, the bowling day, the super over');
select is(array(select public.nets_lesson(d, 3) from generate_series(1, 3) d), array['basics', 'bowl', 'super'], 'Three days: basics, bowl, super');
select is(public.nets_delivery(:'ann', 2, 1, 3, 'spin') ->> 'kind', 'spin', 'Spin day bowls spin');
select is(public.nets_delivery(:'ann', 2, 1, 3, 'basics'), public.nets_delivery(:'ann', 2, 1, 3, 'basics'), 'The same ball for everyone');
select ok((select bool_and(public.nets_delivery(:'ann', 1, 1, n, 'length') ->> 'length' in ('full', 'good', 'short')) from generate_series(1, 6) n),
  'Length day: full, good or short');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Quick', 'nets', 2, now(), now() + interval '1 day')$q$,
  'Cricket Nets runs 3 to 30 days.', 'Cricket Nets runs at least 3 days');
select public.publish_global_challenge('Cricket Nets India', 'nets', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
-- Day 1 is the players' today (in India the date can be a day ahead of New York's).
update public.challenges set start_day = :'today' where id = :'g';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.nets_setup_global(%L)$q$, :'g'), 'Only an admin can set up Cricket Nets.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Cricket Nets isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.nets_setup_global(%L, '{"places":[1,2]}')$q$, :'g'), 'Prizes need Bones for 1st, 2nd and 3rd.', 'Three places');
select lives_ok(format($q$select public.nets_setup_global(%L)$q$, :'g'), 'The admin sets it up');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'It counts Move points');
select is((select training from public.nets_games where challenge_id = :'g'), true, 'Training is on unless turned off');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.nets_set_training(%L, false)$q$, :'g'), 'Only an admin can change Training.', 'Only an admin turns Training off');
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's first day: one over, 6 balls ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.nets_state(:'g', 0) as st \gset
select is(array[(:'st'::jsonb) ->> 'lesson', (:'st'::jsonb) ->> 'role', (:'st'::jsonb) ->> 'training', (:'st'::jsonb) ->> 'overs_total'],
  array['basics', 'bat', 'true', '1'], 'Day 1: basics, batting, Training on, one over');
select is((:'st'::jsonb) ->> 'next_over_at', '2500', '... the next at 2,500 Move points');
select throws_ok(format($q$select public.nets_shot(%L, 0, 0)$q$, :'g'), 'Bowl it first.', 'No shot before a ball');
select throws_ok(format($q$select public.nets_bowl(%L, 'pace', 0, 0.3, 0)$q$, :'g'), 'Today you bat: face your over.', 'No bowling on a batting day');
select public.nets_ball(:'g') as b1 \gset
select is(public.nets_ball(:'g'), :'b1'::jsonb, 'The same ball until it''s played');
select public.nets_shot(:'g', 0, 0) as s1 \gset
select ok((:'s1'::jsonb) ->> 'outcome' in ('0', '1', '2', '4', '6', 'W') and length((:'s1'::jsonb) ->> 'message') > 5, 'A shot: an outcome and a call');
select public.nets_ball(:'g'); select public.nets_shot(:'g', null, null);
select public.nets_ball(:'g'); select public.nets_shot(:'g', 10, 0.1);
select public.nets_ball(:'g'); select public.nets_shot(:'g', -20, 0.2);
select public.nets_ball(:'g'); select public.nets_shot(:'g', 0, 0);
select public.nets_ball(:'g');
select public.nets_shot(:'g', 5, 0) as s6 \gset
select is(((:'s6'::jsonb) -> 'over' ->> 'done')::boolean, true, 'Six balls: the over''s done');
select throws_ok(format($q$select public.nets_ball(%L)$q$, :'g'), 'That''s your overs for today. Another comes at 2,500 Move points.',
  'One over without Move points');
reset role;
select is((:'b1'::jsonb) - 'over_no' - 'n', public.nets_delivery(:'g', 1, 1, 1, 'basics') - 'n', 'The day''s seeded ball');
select is((select score from public.nets_overs where challenge_id = :'g' and user_id = :'ann'),
  (select greatest(0, runs - 5 * wickets) from public.nets_overs where challenge_id = :'g' and user_id = :'ann'),
  'A batting over scores its runs, less 5 a wicket');
select is((select total from public.nets_players where challenge_id = :'g' and user_id = :'ann'),
  (select score from public.nets_overs where challenge_id = :'g' and user_id = :'ann'), 'The board has it');

-- ── Bob: Move points, then the bowling day ──

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.nets_state(:'g', 5200) ->> 'overs_total')::int, 3, '5,200 Move points: 3 overs (the most)');
reset role;
-- Move the Nets on to day 6 of 7: the bowling day.
update public.challenges set starts_at = starts_at - interval '5 days', start_day = :'today'::date - 5, ends_at = ends_at + interval '2 days' where id = :'g';
select tests.sign_in(:'bob');
set local role authenticated;
select public.nets_state(:'g', 0) as sb \gset
select is(array[(:'sb'::jsonb) ->> 'day_no', (:'sb'::jsonb) ->> 'lesson', (:'sb'::jsonb) ->> 'role'], array['6', 'bowl', 'bowl'], 'Day 6: you bowl');
select throws_ok(format($q$select public.nets_ball(%L)$q$, :'g'), 'Today you bowl: pick a ball and your spot.', 'No batting on the bowling day');
select throws_ok(format($q$select public.nets_bowl(%L, 'bouncer', 0, 0.3, 0)$q$, :'g'), 'Pick a ball: pace, spin or a yorker.', 'A real ball');
select public.nets_bowl(:'g', 'pace', 0, 0.3, 0) as w1 \gset
select ok((:'w1'::jsonb) ->> 'message' like 'Right on your spot: pace, a good length%', 'Your spot hit, in words');
select public.nets_bowl(:'g', 'yorker', 0, 0.05, 0);
select public.nets_bowl(:'g', 'spin', -0.3, 0.3, 0.1);
select public.nets_bowl(:'g', 'pace', 0, 0.3, 0.3);
select public.nets_bowl(:'g', 'yorker', 0.1, 0.05, 0);
select public.nets_bowl(:'g', 'spin', 0, 0.2, 0) as w6 \gset
reset role;
select is((select score from public.nets_overs where challenge_id = :'g' and user_id = :'bob' and role = 'bowl'),
  (select greatest(0, 30 - runs) + 10 * wickets from public.nets_overs where challenge_id = :'g' and user_id = :'bob' and role = 'bowl'),
  'A bowling over: 30 less the runs, +10 a wicket');

-- Bob's earlier days, by hand: a big over with two sixes.
insert into public.nets_overs (challenge_id, user_id, day, day_no, over_no, role, lesson, wicket_cost, bowl_base, bowl_wicket, runs, wickets, balls, score, done)
  values (:'g', :'bob', :'today'::date - 2, 4, 1, 'bat', 'spin', 5, 30, 10, 20, 0, 6, 20, true) returning id as ob \gset
insert into public.nets_balls (over_id, challenge_id, user_id, n, kind, length, line, bounce, turn, mph, ms, outcome, how, played_at)
  values (:'ob', :'g', :'bob', 1, 'spin', 'full', 0, 0.16, 0.1, 50, 960, '6', 'straight', now()),
         (:'ob', :'g', :'bob', 2, 'spin', 'full', 0, 0.16, 0.1, 50, 960, '6', 'straight', now());
select public.nets_refresh(:'g', :'bob');
select is((select sixes from public.nets_players where challenge_id = :'g' and user_id = :'bob'), 2, 'Sixes are counted');
select is((select total from public.nets_players where challenge_id = :'g' and user_id = :'bob'),
  (select sum(m)::int from (select max(score) m from public.nets_overs where challenge_id = :'g' and user_id = :'bob' and done group by day) z),
  'The board adds each day''s best over');

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.nets_board(:'g', 'top') ->> 'played')::int, 2, 'Two have played');
select throws_ok(format($q$select public.nets_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;

-- ── The end ──

update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select array[place_bones, six_bones] from public.nets_players where challenge_id = :'g' and user_id = :'bob'),
  array[(select case when place = 1 then 500 else 300 end from public.nets_players where challenge_id = :'g' and user_id = :'bob'), 10],
  'Bob: his place''s Bones and 5 a six');

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_nets_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
reset role;
insert into public.challenge_participants (challenge_id, user_id) values (:'g', :'bot');
insert into public.nets_overs (challenge_id, user_id, day, day_no, over_no, role, lesson, wicket_cost, bowl_base, bowl_wicket, runs, balls, score, done)
  values (:'g', :'bot', :'today', 6, 1, 'bowl', 'bowl', 5, 30, 10, 0, 6, 30, true);
select public.nets_refresh(:'g', :'bot');
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_nets_overview() ->> 'played_ever')::int, 2, 'Admin counts who played, test accounts left out');
select is((public.admin_nets_overview() -> 'by_country' ->> 'IN')::int, 2, '... by country');
select is((public.admin_set_nets_config('{"wicket_cost": 8}') ->> 'wicket_cost')::int, 8, 'Admin sets the numbers');
select is(public.nets_set_training(:'g', false), false, 'The admin turns Training off');
reset role;
select is((select array[over_per, overs_max] from public.nets_config), array[2500, 3], '... and leaves the rest');

select * from finish();
