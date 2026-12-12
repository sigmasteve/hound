-- 0382: the 3-Point Contest, a Global (and for some countries): five racks
-- round the arc against the clock, a round at a time. Judging a shot,
-- setting it up (admin only, Move points on), rounds from Move points, a
-- round's start and finish judged again on the server (the money ball, the
-- money rack, Hot hand and Fresh legs), rounds that don't add up, rounds
-- left open, the sponsor's deep ball, the board, Admin with its numbers
-- (test accounts left out), the sponsor's report, and the payout.
select plan(84);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Robot') as bot \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cal', :'dan', :'bot');
update public.profiles set is_test = true where id = :'bot';
select public.soccer_today(:'ann') as today \gset

-- A round's shots in order (racks 0..4, then the deep ball), every `step` ms.
create or replace function tests.tp_shots(p_marks numeric[], p_step int default 2000)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_object('rack', case when k <= 25 then (k - 1) / 5 else 5 end,
                                               'i', case when k <= 25 then (k - 1) % 5 else 0 end,
                                               'm', m, 't', 1000 + (k - 1) * p_step) order by k), '[]'::jsonb)
  from unnest(p_marks) with ordinality u(m, k);
$$;

-- ── Judging a shot ──

select is(array[public.threept_judge(0.5, 0.16), public.threept_judge(0.54, 0.16), public.threept_judge(0.57, 0.16),
                public.threept_judge(0.62, 0.16), public.threept_judge(0.3, 0.16), public.threept_judge(0.7, 0.16)],
  array['swish', 'swish', 'roll', 'rimout', 'short', 'long'], 'Swish, roll, rim out, short and long by the mark');
select is(array[public.threept_judge(0.59, 0.2), public.threept_judge(0.67, 0.2), public.threept_judge(0.59, 0.16)],
  array['roll', 'rimout', 'rimout'], 'A wider green (Hot hand) makes more');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Quick', 'threept', 2, now(), now() + interval '1 day')$q$,
  'The 3-Point Contest runs 3 to 30 days.', 'The 3-Point Contest runs at least 3 days');
select public.publish_global_challenge('3-Point Week', 'threept', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
update public.challenges set start_day = :'today' where id = :'g';
select ok(not exists (select 1 from public.auto_join_candidates(:'dan') x where x.id = :'g'), 'Not offered to new users before it''s set up');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.threept_setup_global(%L)$q$, :'g'), 'Only an admin can set up the 3-Point Contest.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This 3-Point Contest isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.threept_setup_global(%L, '{"places":[1,2]}')$q$, :'g'), 'Prizes need Bones for 1st, 2nd and 3rd.', 'Three places');
select lives_ok(format($q$select public.threept_setup_global(%L)$q$, :'g'), 'The admin sets it up');
select throws_ok(format($q$select public.threept_setup_global(%L)$q$, :'g'), 'This 3-Point Contest is already set up.', 'Once');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'It counts Move points');
select ok((select public.move_counts_kind_ok(c) from public.challenges c where c.id = :'g'), '... a kind that can');
select ok(exists (select 1 from public.auto_join_candidates(:'dan') x where x.id = :'g'), 'Offered to new users once it''s set up');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select is((select count(*)::int from public.threept_players where challenge_id = :'g'), 3, 'Joining puts you in the contest');

-- ── Ann's first round ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.threept_state(:'g', 0) as st \gset
select is(array[(:'st'::jsonb) ->> 'joined', (:'st'::jsonb) ->> 'started', (:'st'::jsonb) ->> 'can_play', (:'st'::jsonb) ->> 'counts',
                (:'st'::jsonb) ->> 'rounds_total', (:'st'::jsonb) ->> 'next_round_at'],
  array['true', 'true', 'true', 'move', '1', '1500'], 'Day 1: one round, the next at 1,500 Move points');
select is((:'st'::jsonb) -> 'rules', '{"secs":60,"fresh_secs":5,"green":0.1600,"hot_widen":25,"money_pts":2,"deep_pts":3}'::jsonb, 'The rules');
select is((:'st'::jsonb) -> 'sponsor', 'null'::jsonb, 'No sponsor yet');
select is((:'st'::jsonb) -> 'prizes', '{"places":[500,300,200],"top10":100}'::jsonb, 'The prizes');
select throws_ok(format($q$select public.threept_round_start(%L, 5)$q$, :'g'), 'Pick a money rack.', 'A money rack is 0 to 4');
select public.threept_round_start(:'g', 2) as r1 \gset
select is(array[(:'r1'::jsonb) ->> 'money_rack', (:'r1'::jsonb) ->> 'secs', (:'r1'::jsonb) ->> 'green', (:'r1'::jsonb) ->> 'deep',
                (:'r1'::jsonb) ->> 'hot', (:'r1'::jsonb) ->> 'done'],
  array['2', '60', '0.1600', 'false', 'false', 'false'], 'A round: the money rack, 60 seconds, the green');
select is((public.threept_state(:'g', 0) -> 'open' ->> 'id'), (:'r1'::jsonb) ->> 'id', 'The open round is in the state');
-- Wall time: the round has only just started, so 49 seconds of shots can't be in yet.
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.tp_shots(array_fill(0.5, array[25])::numeric[])),
  'That round doesn''t add up.', 'Too fast for the clock on the wall');
reset role;
update public.threept_rounds set started_at = now() - interval '55 seconds' where id = ((:'r1'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id',
    '[{"rack":0,"i":0,"m":0.5,"t":1000},{"rack":0,"i":2,"m":0.5,"t":3000}]'),
  'That round doesn''t add up.', 'Balls in order');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id',
    '[{"rack":0,"i":0,"m":0.5,"t":1000},{"rack":0,"i":0,"m":0.5,"t":3000}]'),
  'That round doesn''t add up.', 'No ball twice');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.tp_shots(array_fill(0.5, array[5])::numeric[], 150)),
  'That round doesn''t add up.', 'Shots 200 ms apart at least');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.tp_shots(array_fill(0.5, array[26])::numeric[], 1500)),
  'That round doesn''t add up.', 'No deep ball without the sponsor''s');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id',
    '[{"rack":0,"i":0,"m":1.5,"t":1000}]'),
  'That round doesn''t add up.', 'A mark is 0 to 1');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r1'::jsonb) ->> 'id',
    '[{"rack":0,"i":0,"m":0.5,"t":1000},{"rack":0,"i":1,"m":0.5,"t":62000}]'),
  'That round doesn''t add up.', 'The last shot inside the clock');
-- Rack 0: swish, roll, rim out, short, the money ball swished (4). Rack 1 all
-- long (0). Rack 2, the money rack: 2 + 2 + 2 + 0 + 2 (8). Rack 3 all in (6).
-- Rack 4: four in, the money ball rims out (4). 22.
select public.threept_round_finish(((:'r1'::jsonb) ->> 'id')::bigint, tests.tp_shots(array[
    0.5, 0.57, 0.62, 0.3, 0.5,
    0.7, 0.7, 0.7, 0.7, 0.7,
    0.5, 0.5, 0.57, 0.62, 0.5,
    0.5, 0.5, 0.5, 0.5, 0.5,
    0.5, 0.5, 0.5, 0.5, 0.62]::numeric[])) as f1 \gset
select is(array[(:'f1'::jsonb) -> 'round' ->> 'score', (:'f1'::jsonb) -> 'round' ->> 'made', (:'f1'::jsonb) -> 'round' ->> 'swishes',
                (:'f1'::jsonb) -> 'round' ->> 'money', (:'f1'::jsonb) -> 'round' ->> 'done'],
  array['22', '16', '14', '6', 'true'], 'The server judges the round: 22, 16 made, 14 swishes, 6 money balls');
select is((select array_agg(s ->> 'how' order by k) from jsonb_array_elements((:'f1'::jsonb) -> 'round' -> 'shots') with ordinality z(s, k) where k <= 5),
  array['swish', 'roll', 'rimout', 'short', 'swish'], '... each shot''s call');
select is((select array_agg((s ->> 'pts')::int order by k) from jsonb_array_elements((:'f1'::jsonb) -> 'round' -> 'shots') with ordinality z(s, k) where k between 11 and 15),
  array[2, 2, 2, 0, 2], '... every ball on the money rack worth 2');
select is(array[(:'f1'::jsonb) ->> 'today_best', (:'f1'::jsonb) ->> 'total', (:'f1'::jsonb) ->> 'rank', (:'f1'::jsonb) ->> 'new_best'],
  array['22', '22', '1', 'true'], 'Today''s best, the total, the rank, a new best');
select is((public.threept_round_finish(((:'r1'::jsonb) ->> 'id')::bigint, '[]') -> 'round' ->> 'score'), '22', 'Sent again, the same answer');
select throws_ok(format($q$select public.threept_round_start(%L, 0)$q$, :'g'), 'No rounds left today.', 'One round without Move points');
select public.threept_state(:'g', 0) as st2 \gset
select is(array[(:'st2'::jsonb) ->> 'can_play', (:'st2'::jsonb) ->> 'rounds_done', (:'st2'::jsonb) ->> 'today_best'],
  array['false', '1', '22'], 'The state: done for today, best 22');

-- ── Move points: more rounds, up to 3 ──

select is((public.threept_state(:'g', 1500) ->> 'rounds_total')::int, 2, '1,500 Move points: 2 rounds');
select is(array[public.threept_state(:'g', 9000) ->> 'rounds_total', public.threept_state(:'g', 9000) ->> 'next_round_at'],
  array['3', null], '9,000 Move points: 3 (the most)');
-- Round 2 is left open when round 3 starts: it's closed at 0.
select public.threept_round_start(:'g', 0) as r2 \gset
select public.threept_round_start(:'g', 4) as r3 \gset
reset role;
select is((select array[done, closed] from public.threept_rounds where id = ((:'r2'::jsonb) ->> 'id')::bigint), array[true, true],
  'A round left open is closed at 0 by the next start');
-- Round 3 left 11 minutes: closed too.
update public.threept_rounds set started_at = now() - interval '11 minutes' where id = ((:'r3'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.threept_state(:'g', 0) -> 'open', 'null'::jsonb, '... and one left open 10 minutes');
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'r3'::jsonb) ->> 'id', tests.tp_shots(array[0.5]::numeric[])),
  'That round doesn''t add up.', 'A closed round can''t be finished');
select is((public.threept_state(:'g', 0) ->> 'total')::int, 22, 'The day still counts its best round');
reset role;

-- ── Cal: Hot hand and Fresh legs ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min) values
  (:'cal', 'tp1', 'Traditional Strength Training', (:'today'::date + time '00:01') at time zone 'America/New_York', 'healthkit', 30),
  (:'cal', 'tp2', 'Cycling', (:'today'::date + time '00:40') at time zone 'America/New_York', 'healthkit', 30);
select tests.sign_in(:'cal');
set local role authenticated;
select public.threept_state(:'g', 0) as sc \gset
select is(array[(:'sc'::jsonb) ->> 'hot', (:'sc'::jsonb) ->> 'fresh', (:'sc'::jsonb) ->> 'hot_need', (:'sc'::jsonb) ->> 'fresh_need'],
  array['true', 'true', '1500', '1500'], 'Strength Move points: Hot hand; cardio: Fresh legs');
select public.threept_round_start(:'g', 0) as rc \gset
select is(array[(:'rc'::jsonb) ->> 'secs', (:'rc'::jsonb) ->> 'green', (:'rc'::jsonb) ->> 'hot', (:'rc'::jsonb) ->> 'fresh'],
  array['65', '0.2000', 'true', 'true'], 'Fresh legs: 65 seconds; Hot hand: the green 25% wider');
reset role;
update public.threept_rounds set started_at = now() - interval '70 seconds' where id = ((:'rc'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'cal');
set local role authenticated;
-- The money rack is rack 0: roll, swish, rim out, swish, swish, the last at 66 s.
select public.threept_round_finish(((:'rc'::jsonb) ->> 'id')::bigint,
  '[{"rack":0,"i":0,"m":0.59,"t":1000},{"rack":0,"i":1,"m":0.55,"t":2000},{"rack":0,"i":2,"m":0.67,"t":3000},
    {"rack":0,"i":3,"m":0.5,"t":4000},{"rack":0,"i":4,"m":0.5,"t":66000}]') as fc \gset
select is((select array_agg(s ->> 'how' order by k) from jsonb_array_elements((:'fc'::jsonb) -> 'round' -> 'shots') with ordinality z(s, k)),
  array['roll', 'swish', 'rimout', 'swish', 'swish'], 'Judged on the wider green');
select is((:'fc'::jsonb) -> 'round' ->> 'score', '8', '... four money balls in: 8, the last inside the extra seconds');
reset role;

-- ── The sponsor's deep ball ──

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.threept_sponsor_visit(%L)$q$, :'g'), 'That offer has ended.', 'No sponsor: no deep ball');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor('{"name":"Hoopco","link":"https://hoop.example","color":"#e5484d","message":"Shoot your shot","sign":"hoopco"}') as sp \gset
select throws_ok(format($q$select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', %L, 'surface', 'threept',
    'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days', 'placements', '["chip","scoreboard"]'::jsonb))$q$, :'sp'),
  '23514', null, 'Only the game''s placements');
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'threept',
  'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days',
  'placements', '["chip","court","rafters","money","deep","finish"]'::jsonb)) as camp \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.threept_state(:'g', 0) as sb \gset
select is(array[(:'sb'::jsonb) -> 'sponsor' ->> 'name', (:'sb'::jsonb) -> 'sponsor' ->> 'sign', (:'sb'::jsonb) -> 'sponsor' ->> 'campaign',
                (:'sb'::jsonb) -> 'sponsor' ->> 'link_label'],
  array['Hoopco', 'HOOPCO', :'camp', 'See the offer'], 'The live sponsor in the state');
select is((:'sb'::jsonb) -> 'sponsor' -> 'deep', '{"offer":true,"claimed":false,"used":false}'::jsonb, '... with the deep ball on offer');
select is((:'sb'::jsonb) -> 'sponsor' -> 'placements', '["chip","court","rafters","money","deep","finish"]'::jsonb, '... and where it shows');
select is(public.threept_sponsor_visit(:'g') ->> 'balls', '1', 'A visit gives the deep ball');
select is(public.threept_sponsor_visit(:'g') ->> 'balls', '0', '... once a day');
select is(public.threept_state(:'g', 0) -> 'sponsor' -> 'deep', '{"offer":true,"claimed":true,"used":false}'::jsonb, 'Claimed, not used yet');
select public.note_sponsor(:'camp', '[{"placement":"court","views":3,"seconds":20},{"placement":"rafters","views":2,"taps":1}]');
select public.threept_round_start(:'g', 1) as rb \gset
select is((:'rb'::jsonb) ->> 'deep', 'true', 'The next round carries it');
select is(public.threept_state(:'g', 0) -> 'sponsor' -> 'deep' ->> 'used', 'true', '... and it''s used');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select throws_ok(format($q$select public.threept_sponsor_visit(%L)$q$, :'g'), 'Join the 3-Point Contest to play.', 'Only a player gets one');
reset role;
update public.threept_rounds set started_at = now() - interval '62 seconds' where id = ((:'rb'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.threept_round_finish(%s, %L)$q$, (:'rb'::jsonb) ->> 'id', tests.tp_shots(array_fill(0.7, array[27])::numeric[], 2000)),
  'That round doesn''t add up.', 'One deep ball, no more');
-- 25 long, then the deep ball swished: 3.
select public.threept_round_finish(((:'rb'::jsonb) ->> 'id')::bigint,
  tests.tp_shots(array_fill(0.7, array[25])::numeric[] || array[0.52]::numeric[], 2000)) as fb \gset
select is(array[(:'fb'::jsonb) -> 'round' ->> 'score', (:'fb'::jsonb) -> 'round' -> 'shots' -> 25 ->> 'rack',
                (:'fb'::jsonb) -> 'round' -> 'shots' -> 25 ->> 'pts'],
  array['3', '5', '3'], 'The deep ball, after the fifth rack, worth 3');
select is((public.threept_state(:'g', 1500) ->> 'rounds_total')::int, 2, 'Bob earns another round');
select public.threept_round_start(:'g', 3) as rb2 \gset
select is((:'rb2'::jsonb) ->> 'deep', 'false', '... without the deep ball: one a day');
reset role;
update public.threept_rounds set started_at = now() - interval '20 seconds' where id = ((:'rb2'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.threept_round_finish(((:'rb2'::jsonb) ->> 'id')::bigint, tests.tp_shots(array[0.7, 0.62]::numeric[])) ->> 'new_best', 'false',
  'A worse round isn''t a new best');
reset role;
select is((select array[deep_shot, deep_made] from public.threept_rounds where id = ((:'rb'::jsonb) ->> 'id')::bigint), array[true, true],
  'The deep ball is kept as shot and made');

-- ── The board ──

-- Bob's earlier day, by hand: a 30.
insert into public.threept_rounds (challenge_id, user_id, day, day_no, round_no, money_rack, secs, green, money_pts, deep_pts,
                                   score, made, swishes, money, done, finished_at)
  values (:'g', :'bob', :'today'::date - 1, 1, 1, 0, 60, 0.16, 2, 3, 30, 20, 10, 5, true, now());
select public.threept_refresh(:'g', :'bob');
select is((select array[total, rounds, best_round] from public.threept_players where challenge_id = :'g' and user_id = :'bob'),
  array[33, 3, 30], 'The board adds each day''s best round');
select is((select array[total, rounds] from public.threept_players where challenge_id = :'g' and user_id = :'ann'),
  array[22, 1], '... and leaves out rounds closed at 0');

select tests.sign_in(:'ann');
set local role authenticated;
select public.threept_board(:'g', 'top') as bd \gset
select is(array[(:'bd'::jsonb) ->> 'status', (:'bd'::jsonb) ->> 'played', (:'bd'::jsonb) ->> 'field'], array['live', '3', '3'], 'Three have played');
select is((select array_agg(r ->> 'pos' order by k) from jsonb_array_elements((:'bd'::jsonb) -> 'rows') with ordinality z(r, k)),
  array['1', '2', '3'], 'In order');
select is((select array[r ->> 'total', r ->> 'best_round', r ->> 'today', r ->> 'is_me'] from jsonb_array_elements((:'bd'::jsonb) -> 'rows') r where (r ->> 'pos') = '2'),
  array['22', '22', '22', 'true'], 'Ann 2nd: her total, best round and today');
select is(array[(:'bd'::jsonb) -> 'me' ->> 'pos', (:'bd'::jsonb) -> 'me' ->> 'total'], array['2', '22'], '... and "me"');
select is(jsonb_array_length(public.threept_board(:'g', 'friends') -> 'rows'), 1, 'Friends: only Ann, who has none here');
select throws_ok(format($q$select public.threept_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');

-- ── Who shoots ──

select public.note_golfer('man', 3, 'threept');
reset role;
select is((select array[kind, game] from public.golfer_picks where user_id = :'ann'), array['man', 'threept'], 'A pick from the 3-Point Contest is kept');

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_threept_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
select throws_ok($q$select public.admin_set_threept_config('{"secs":45}')$q$, 'not authorized', '... and so are its settings');
reset role;
-- A robot's round, left out of Admin's numbers.
insert into public.threept_players (challenge_id, user_id, joined_day) values (:'g', :'bot', :'today');
insert into public.threept_rounds (challenge_id, user_id, day, day_no, round_no, money_rack, secs, green, money_pts, deep_pts,
                                   score, made, swishes, money, done, finished_at, deep_shot, deep_made, sponsor_id)
  values (:'g', :'bot', :'today', 1, 1, 0, 60, 0.16, 2, 3, 34, 25, 25, 9, true, now(), true, true, :'camp');
select public.threept_refresh(:'g', :'bot');
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_threept_overview() as ov \gset
select is(array[(:'ov'::jsonb) ->> 'played_ever', (:'ov'::jsonb) ->> 'rounds_ever', (:'ov'::jsonb) ->> 'best_score'],
  array['3', '5', '30'], 'Admin counts who played and their rounds, test accounts left out');
select is((:'ov'::jsonb) -> 'deep', '{"claimed":1,"shot":1,"made":1}'::jsonb, '... the deep balls');
select is(array[(:'ov'::jsonb) ->> 'hot_rounds', (:'ov'::jsonb) ->> 'move_rounds', (:'ov'::jsonb) -> 'money_racks' ->> '2'],
  array['1', '1', '1'], '... Hot hand, Move-point rounds and the money racks');
select is((:'ov'::jsonb) -> 'by_country' ->> 'US', '3', '... by country');
select is((public.admin_set_threept_config('{"secs": 45}') ->> 'secs')::int, 45, 'Admin sets the numbers');
reset role;
select is((select array[rounds_free, round_per, rounds_max] from public.threept_config), array[1, 1500, 3], '... and leaves the rest');

-- ── The sponsor's report ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_sponsor_campaigns() -> 'campaigns' -> 0 -> 'report' as rp \gset
select is(array[(:'rp'::jsonb) ->> 'deepBalls', (:'rp'::jsonb) ->> 'deepShot', (:'rp'::jsonb) ->> 'deepMade', (:'rp'::jsonb) ->> 'bonusBalls'],
  array['1', '1', '1', '1'], 'The campaign''s report counts the deep balls, the robot''s left out');
select is((:'rp'::jsonb) -> 'byPlacement' -> 'court' ->> 'views', '3', '... and the court''s views');
select public.admin_sponsor_full_report(:'sp') -> 'games' -> 0 as fr \gset
select is(array[(:'fr'::jsonb) ->> 'surface', (:'fr'::jsonb) ->> 'deepBalls', (:'fr'::jsonb) ->> 'deepShot', (:'fr'::jsonb) ->> 'deepMade', (:'fr'::jsonb) ->> 'taps'],
  array['threept', '1', '1', '1', '1'], 'The sponsor''s full report too');
reset role;

-- ── The end ──

delete from public.threept_rounds where user_id = :'bot';
delete from public.threept_players where user_id = :'bot';
select bones_balance as bob_before from public.profiles where id = :'bob' \gset
update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '1 minute',
                             join_closes_at = now() - interval '2 days' where id = :'g';
select public.settle_challenge_score_core(:'g');
select is((select array_agg(score_points order by score_points desc) from public.activity_events where challenge_id = :'g' and kind = 'threept_result'),
  array[35, 25, 15], 'Settling ranks it by the board');
select public.pay_global_places(:'g');
select is((select array_agg(place_bones order by place) from public.threept_players where challenge_id = :'g'),
  array[500, 300, 200], 'The prizes: 500, 300, 200');
select is((select bones_balance from public.profiles where id = :'bob') - :bob_before, 500 + 5,
  'Bob is paid his place''s 500 Bones (and settling''s 5)');

select * from finish();
