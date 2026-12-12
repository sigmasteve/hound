-- 0384: Hound Dunk, a Global (and for some countries) and anyone's game:
-- run in, swipe up on the take-off beat, then each move of the dunk on its
-- beat in the air; five judges score it, three dunks a round, the best two
-- count. The dunks (the phone's list), grading a swipe, the dunk of the day,
-- setting it up (admin only, Move points on), rounds from Move points, a
-- dunk graded and judged on the server (made or missed, the dunk of the
-- day, Big hops, Hang time), dunks that don't add up, rounds left open, the
-- sponsor's car, the board, Admin with its numbers (test accounts left
-- out), the sponsor's report, the payout, and a friends' and a community
-- game.
select plan(103);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Robot') as bot \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cal', :'dan', :'bot');
update public.profiles set is_test = true where id = :'bot';
select public.soccer_today(:'ann') as today \gset

-- The swipes for a dunk, each `dt` off its beat (k the right way unless
-- `wrong`, which sends that direction for every swipe).
create or replace function tests.dk_swipes(p_dunk text, p_dt int default 0, p_wrong text default null)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_object('k', coalesce(p_wrong, k), 'dt', p_dt) order by n), '[]'::jsonb)
  from public.dunk_list() l, unnest(l.seq) with ordinality u(k, n) where l.id = p_dunk;
$$;

-- The 2 seconds of wall time between dunks: a test's now() never moves, so
-- the round's last dunk is moved back instead.
create or replace function tests.dk_ready(p_round jsonb)
returns void
language sql
security definer
as $$
  update public.dunk_rounds set last_at = now() - interval '3 seconds' where id = (p_round ->> 'id')::bigint;
$$;

-- ── The dunks and grading a swipe ──

select is((select array_agg(l.id || ':' || array_to_string(l.seq, '') || ':' || l.diff order by l.ord) from public.dunk_list() l),
  array['slam:D:0', 'tomahawk:LD:1', 'reverse:RU:2', 'windmill:C:3', 'legs:DUD:4', 'spin:LRD:5', 'ft:UD:6'],
  'The dunks, in the phone''s order');
select is(array[public.dunk_grade(0, 90, 175, 1), public.dunk_grade(89, 90, 175, 1), public.dunk_grade(90, 90, 175, 1),
                public.dunk_grade(-174, 90, 175, 1), public.dunk_grade(175, 90, 175, 1), public.dunk_grade(null, 90, 175, 1)],
  array['perfect', 'perfect', 'good', 'good', 'miss', 'miss'], 'Perfect under 90 ms, good under 175, early or late');
select is(array[public.dunk_grade(116, 90, 175, 1.3), public.dunk_grade(-200, 90, 175, 1.3), public.dunk_grade(228, 90, 175, 1.3)],
  array['perfect', 'good', 'miss'], 'Big hops: every window 1.3 times wider');
select ok((select bool_and(public.dunk_of_day('11111111-0000-0000-0000-000000000001', d)
                           = any (array['tomahawk', 'reverse', 'windmill', 'legs', 'spin', 'ft'])) from generate_series(1, 30) d),
  'The dunk of the day is never the slam');
select is(public.dunk_of_day('11111111-0000-0000-0000-000000000001', 4), public.dunk_of_day('11111111-0000-0000-0000-000000000001', 4),
  '... and the same for everyone on a day');
select ok((select count(distinct public.dunk_of_day('11111111-0000-0000-0000-000000000001', d)) from generate_series(1, 30) d) >= 4,
  '... and it changes day to day');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Quick', 'dunk', 2, now(), now() + interval '1 day')$q$,
  'Hound Dunk runs 3 to 30 days.', 'Hound Dunk runs at least 3 days');
select public.publish_global_challenge('Dunk Week', 'dunk', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
update public.challenges set start_day = :'today' where id = :'g';
select ok(not exists (select 1 from public.auto_join_candidates(:'dan') x where x.id = :'g'), 'Not offered to new users before it''s set up');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.dunk_setup_global(%L)$q$, :'g'), 'Only an admin can set up Hound Dunk.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Hound Dunk isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.dunk_setup_global(%L, '{"places":[1,2]}')$q$, :'g'), 'Prizes need Bones for 1st, 2nd and 3rd.', 'Three places');
select lives_ok(format($q$select public.dunk_setup_global(%L)$q$, :'g'), 'The admin sets it up');
select throws_ok(format($q$select public.dunk_setup_global(%L)$q$, :'g'), 'This Hound Dunk is already set up.', 'Once');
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
select is((select count(*)::int from public.dunk_players where challenge_id = :'g'), 3, 'Joining puts you in the contest');

-- ── Ann's first round ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.dunk_state(:'g', 0) as st \gset
select is(array[(:'st'::jsonb) ->> 'joined', (:'st'::jsonb) ->> 'started', (:'st'::jsonb) ->> 'can_play', (:'st'::jsonb) ->> 'counts',
                (:'st'::jsonb) ->> 'rounds_total', (:'st'::jsonb) ->> 'next_round_at', (:'st'::jsonb) ->> 'is_global'],
  array['true', 'true', 'true', 'move', '1', '1500', 'true'], 'Day 1: one round, the next at 1,500 Move points');
select is((:'st'::jsonb) -> 'rules',
  '{"perfect_ms":90,"good_ms":175,"hops_mult":1.30,"beat_ms":560,"hang_beat_ms":700,"day_mult":1.50,"car_pts":3}'::jsonb, 'The rules');
select is((:'st'::jsonb) ->> 'day_dunk', public.dunk_of_day(:'g', 1), 'The dunk of the day');
select is((:'st'::jsonb) -> 'sponsor', 'null'::jsonb, 'No sponsor yet');
select is((:'st'::jsonb) -> 'prizes', '{"places":[500,300,200],"top10":100}'::jsonb, 'The prizes');
select public.dunk_round_start(:'g') as r1 \gset
select is(array[(:'r1'::jsonb) ->> 'hops', (:'r1'::jsonb) ->> 'hang', (:'r1'::jsonb) ->> 'done', (:'r1'::jsonb) ->> 'score',
                (:'r1'::jsonb) ->> 'day_dunk', (:'r1'::jsonb) ->> 'dunks'],
  array['false', 'false', 'false', '0', public.dunk_of_day(:'g', 1), '[]'], 'A round: no perks, no dunks yet');
select is((public.dunk_state(:'g', 0) -> 'open' ->> 'id'), (:'r1'::jsonb) ->> 'id', 'The open round is in the state');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'That dunk doesn''t add up.', 'Too soon after the round started');
select tests.dk_ready(:'r1');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('tomahawk')),
  'That dunk doesn''t add up.', 'As many swipes as the dunk has');
select throws_ok(format($q$select public.dunk_attempt(%s, 'alleyoop', false, 0, '[]')$q$, (:'r1'::jsonb) ->> 'id'),
  'Pick a dunk.', 'A real dunk');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', true, 0, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'The car isn''t unlocked today.', 'No car without the sponsor''s');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L, 1)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'That dunk doesn''t add up.', 'Dunks in order');

-- Dunk 1: a slam, a perfect take-off and swipe. avg 7.8: every card 7 or 8.
select public.dunk_attempt(((:'r1'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam', 30), 0) as a1 \gset
select is(array[(:'a1'::jsonb) -> 'attempt' ->> 'idx', (:'a1'::jsonb) -> 'attempt' ->> 'made', (:'a1'::jsonb) -> 'attempt' ->> 'take',
                (:'a1'::jsonb) -> 'attempt' ->> 'swipes', (:'a1'::jsonb) -> 'attempt' ->> 'day', (:'a1'::jsonb) -> 'attempt' ->> 'extras'],
  array['0', 'true', 'perfect', '["perfect"]', 'false', '[]'], 'A perfect slam goes down');
select ok((select bool_and(x::int between 7 and 8) and count(*) = 5 from jsonb_array_elements_text((:'a1'::jsonb) -> 'attempt' -> 'cards') x),
  '... five judges, each 7 or 8');
select is(((:'a1'::jsonb) -> 'attempt' ->> 'pts')::int,
  (select sum(x::int)::int from jsonb_array_elements_text((:'a1'::jsonb) -> 'attempt' -> 'cards') x), '... the points are the cards added up');
select is((:'a1'::jsonb) -> 'attempt' -> 'cards',
  to_jsonb(public.dunk_cards(((:'r1'::jsonb) ->> 'id')::bigint, 0, true, 0, 'perfect', array['perfect'])), '... the same cards every time');
select is(array[(:'a1'::jsonb) -> 'round' ->> 'score', (:'a1'::jsonb) -> 'round' ->> 'done'],
  array[(:'a1'::jsonb) -> 'attempt' ->> 'pts', 'false'], 'The round so far: its best dunks');
select is((public.dunk_attempt(((:'r1'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam'), 0) -> 'attempt'),
  (:'a1'::jsonb) -> 'attempt', 'Sent again, the same answer');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'That dunk doesn''t add up.', '2 seconds between dunks');
-- Dunk 2: the swipe the wrong way: missed, the judges 5 or 6.
select tests.dk_ready(:'r1');
select public.dunk_attempt(((:'r1'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam', 0, 'U')) as a2 \gset
select is(array[(:'a2'::jsonb) -> 'attempt' ->> 'idx', (:'a2'::jsonb) -> 'attempt' ->> 'made', (:'a2'::jsonb) -> 'attempt' ->> 'swipes'],
  array['1', 'false', '["miss"]'], 'The wrong way is a miss');
select ok((select bool_and(x::int between 5 and 6) from jsonb_array_elements_text((:'a2'::jsonb) -> 'attempt' -> 'cards') x),
  '... the judges give a miss 5 or 6');
-- Dunk 3: the dunk of the day, all perfect: x1.5.
select tests.dk_ready(:'r1');
select public.dunk_attempt(((:'r1'::jsonb) ->> 'id')::bigint, (:'r1'::jsonb) ->> 'day_dunk', false, -40,
                           tests.dk_swipes((:'r1'::jsonb) ->> 'day_dunk', 50)) as a3 \gset
select is(array[(:'a3'::jsonb) -> 'attempt' ->> 'made', (:'a3'::jsonb) -> 'attempt' ->> 'day', (:'a3'::jsonb) -> 'attempt' ->> 'extras'],
  array['true', 'true', '["×1.5"]'], 'The dunk of the day goes down: x1.5');
select is(((:'a3'::jsonb) -> 'attempt' ->> 'pts')::int,
  round((select sum(x::int) from jsonb_array_elements_text((:'a3'::jsonb) -> 'attempt' -> 'cards') x) * 1.5)::int, '... its cards x1.5');
select ok((select bool_and(x::int >= 8) from jsonb_array_elements_text((:'a3'::jsonb) -> 'attempt' -> 'cards') x),
  '... a harder dunk, higher cards');
select is(array[(:'a3'::jsonb) -> 'round' ->> 'done', (:'a3'::jsonb) -> 'round' ->> 'score', (:'a3'::jsonb) ->> 'total', (:'a3'::jsonb) ->> 'rank'],
  array['true', (((:'a1'::jsonb) -> 'attempt' ->> 'pts')::int + ((:'a3'::jsonb) -> 'attempt' ->> 'pts')::int)::text,
        (((:'a1'::jsonb) -> 'attempt' ->> 'pts')::int + ((:'a3'::jsonb) -> 'attempt' ->> 'pts')::int)::text, '1'],
  'Three dunks: the round scores the best two, the total, 1st');
select is(jsonb_array_length((:'a3'::jsonb) -> 'round' -> 'dunks'), 3, '... every dunk in the round');
select tests.dk_ready(:'r1');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L)$q$, (:'r1'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'That round is over.', 'Three dunks a round');
select throws_ok(format($q$select public.dunk_round_start(%L)$q$, :'g'), 'No rounds left today.', 'One round without Move points');
select public.dunk_state(:'g', 0) as st2 \gset
select is(array[(:'st2'::jsonb) ->> 'can_play', (:'st2'::jsonb) ->> 'rounds_done', (:'st2'::jsonb) ->> 'today_best'],
  array['false', '1', (:'a3'::jsonb) -> 'round' ->> 'score'], 'The state: done for today, and the best round');

-- ── Move points: more rounds, up to 3; rounds left open ──

select is((public.dunk_state(:'g', 1500) ->> 'rounds_total')::int, 2, '1,500 Move points: 2 rounds');
select is(array[public.dunk_state(:'g', 9000) ->> 'rounds_total', public.dunk_state(:'g', 9000) ->> 'next_round_at'],
  array['3', null], '9,000 Move points: 3 (the most)');
select public.dunk_round_start(:'g') as r2 \gset
select tests.dk_ready(:'r2');
select public.dunk_attempt(((:'r2'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam')) as b1 \gset
select public.dunk_round_start(:'g') as r3 \gset
reset role;
select is((select array[done::text, closed::text, score::text] from public.dunk_rounds where id = ((:'r2'::jsonb) ->> 'id')::bigint),
  array['true', 'true', (:'b1'::jsonb) -> 'attempt' ->> 'pts'], 'A round left open is closed by the next start, scoring what''s in');
update public.dunk_rounds set started_at = now() - interval '11 minutes' where id = ((:'r3'::jsonb) ->> 'id')::bigint;
select tests.sign_in(:'ann');
set local role authenticated;
select tests.dk_ready(:'r3');
select throws_ok(format($q$select public.dunk_attempt(%s, 'slam', false, 0, %L)$q$, (:'r3'::jsonb) ->> 'id', tests.dk_swipes('slam')),
  'That round has closed.', 'No dunks after 10 minutes');
select is(public.dunk_state(:'g', 0) -> 'open', 'null'::jsonb, '... and the state closes it');
select is((public.dunk_state(:'g', 0) ->> 'total')::int, ((:'a3'::jsonb) -> 'round' ->> 'score')::int, 'The day counts its best round');
reset role;
select is((select rounds from public.dunk_players where challenge_id = :'g' and user_id = :'ann'), 2,
  'Rounds with no dunks don''t count as played');

-- ── Cal: Big hops and Hang time ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min) values
  (:'cal', 'dk1', 'Traditional Strength Training', (:'today'::date + time '00:01') at time zone 'America/New_York', 'healthkit', 30),
  (:'cal', 'dk2', 'Cycling', (:'today'::date + time '00:40') at time zone 'America/New_York', 'healthkit', 30);
select tests.sign_in(:'cal');
set local role authenticated;
select public.dunk_state(:'g', 0) as sc \gset
select is(array[(:'sc'::jsonb) ->> 'hops', (:'sc'::jsonb) ->> 'hang', (:'sc'::jsonb) ->> 'hops_need', (:'sc'::jsonb) ->> 'hang_need'],
  array['true', 'true', '1500', '1500'], 'Strength Move points: Big hops; cardio: Hang time');
select public.dunk_round_start(:'g') as rc \gset
select is(array[(:'rc'::jsonb) ->> 'hops', (:'rc'::jsonb) ->> 'hang', (:'rc'::jsonb) -> 'rules' ->> 'hang_beat_ms'],
  array['true', 'true', '700'], 'The round keeps them');
select tests.dk_ready(:'rc');
select public.dunk_attempt(((:'rc'::jsonb) ->> 'id')::bigint, 'slam', false, 200, tests.dk_swipes('slam', 0)) as c1 \gset
select is(array[(:'c1'::jsonb) -> 'attempt' ->> 'take', (:'c1'::jsonb) -> 'attempt' ->> 'made'], array['good', 'true'],
  'Big hops: 200 ms late is still good');
select tests.dk_ready(:'rc');
select public.dunk_attempt(((:'rc'::jsonb) ->> 'id')::bigint, 'slam', false, -200, tests.dk_swipes('slam', 0)) as c2 \gset
select tests.dk_ready(:'rc');
select public.dunk_attempt(((:'rc'::jsonb) ->> 'id')::bigint, 'slam', false, 400, tests.dk_swipes('slam', 0)) as c3 \gset
select is(array[(:'c3'::jsonb) -> 'attempt' ->> 'take', (:'c3'::jsonb) -> 'attempt' ->> 'made'], array['miss', 'false'],
  '400 ms late runs under the rim: a miss, whatever the swipes');
select is(public.dunk_attempt(((:'rc'::jsonb) ->> 'id')::bigint, 'slam', false, 999999, '[{"k":"D","dt":"x"}]', 2) -> 'attempt' ->> 'idx', '2',
  'A dunk already in answers the same, whatever''s sent');
reset role;
select is((select take_ms from public.dunk_attempts where round_id = ((:'rc'::jsonb) ->> 'id')::bigint and idx = 2), 400, 'The take-off as sent');

-- ── The sponsor's car ──

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.dunk_sponsor_visit(%L)$q$, :'g'), 'That offer has ended.', 'No sponsor: no car');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_save_sponsor('{"name":"Zoomco","link":"https://zoom.example","color":"#e5484d","message":"Fly high","sign":"zoomco"}') as sp \gset
select throws_ok(format($q$select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', %L, 'surface', 'dunk',
    'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days', 'placements', '["chip","scoreboard"]'::jsonb))$q$, :'sp'),
  '23514', null, 'Only the game''s placements');
select public.admin_save_sponsor_campaign(jsonb_build_object('sponsorId', :'sp', 'surface', 'dunk',
  'startsAt', now() - interval '1 hour', 'endsAt', now() + interval '10 days',
  'placements', '["chip","court","rafters","car","finish"]'::jsonb)) as camp \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.dunk_state(:'g', 0) as sb \gset
select is(array[(:'sb'::jsonb) -> 'sponsor' ->> 'name', (:'sb'::jsonb) -> 'sponsor' ->> 'sign', (:'sb'::jsonb) -> 'sponsor' ->> 'campaign'],
  array['Zoomco', 'ZOOMCO', :'camp'], 'The live sponsor in the state');
select is((:'sb'::jsonb) -> 'sponsor' -> 'car', '{"offer":true,"unlocked":false}'::jsonb, '... with the car on offer');
select is((:'sb'::jsonb) -> 'sponsor' -> 'placements', '["chip","court","rafters","car","finish"]'::jsonb, '... and where it shows');
select ok(public.dunk_sponsor_visit(:'g'), 'A visit unlocks the car');
select ok(public.dunk_sponsor_visit(:'g'), '... and again it''s still unlocked');
reset role;
select is((select count(*)::int from public.sponsor_rewards where user_id = :'bob' and kind = 'car'), 1, '... once a day');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.dunk_state(:'g', 0) -> 'sponsor' -> 'car', '{"offer":true,"unlocked":true}'::jsonb, 'Unlocked in the state');
select public.note_sponsor(:'camp', '[{"placement":"car","views":3,"seconds":20},{"placement":"court","views":2,"taps":1}]');
select public.dunk_round_start(:'g') as rb \gset
select tests.dk_ready(:'rb');
select public.dunk_attempt(((:'rb'::jsonb) ->> 'id')::bigint, 'slam', true, 0, tests.dk_swipes('slam')) as d1 \gset
select is(array[(:'d1'::jsonb) -> 'attempt' ->> 'car', (:'d1'::jsonb) -> 'attempt' ->> 'made', (:'d1'::jsonb) -> 'attempt' ->> 'extras'],
  array['true', 'true', '["+3 car"]'], 'Over the car and down: +3');
select is(((:'d1'::jsonb) -> 'attempt' ->> 'pts')::int,
  (select sum(x::int)::int + 3 from jsonb_array_elements_text((:'d1'::jsonb) -> 'attempt' -> 'cards') x), '... on top of the cards');
select tests.dk_ready(:'rb');
select public.dunk_attempt(((:'rb'::jsonb) ->> 'id')::bigint, 'slam', true, 0, tests.dk_swipes('slam', 0, 'L')) as d2 \gset
select is(array[(:'d2'::jsonb) -> 'attempt' ->> 'made', (:'d2'::jsonb) -> 'attempt' ->> 'extras'], array['false', '[]'],
  'Over the car and missed: nothing more');
select tests.dk_ready(:'rb');
select public.dunk_attempt(((:'rb'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam')) as d3 \gset
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select throws_ok(format($q$select public.dunk_sponsor_visit(%L)$q$, :'g'), 'Join Hound Dunk to play.', 'Only a player unlocks it');
reset role;

-- ── The board ──

-- Bob's earlier day, by hand: a 200.
insert into public.dunk_rounds (challenge_id, user_id, day, day_no, round_no, day_dunk, perfect_ms, good_ms, hops_mult, beat_ms,
                                hang_beat_ms, day_mult, car_pts, dunks, score, done, finished_at)
  values (:'g', :'bob', :'today'::date - 1, 1, 1, 'spin', 90, 175, 1.3, 560, 700, 1.5, 3, 3, 200, true, now());
select public.dunk_refresh(:'g', :'bob');
select is((select array[total, rounds, best_round] from public.dunk_players where challenge_id = :'g' and user_id = :'bob'),
  array[200 + ((:'d3'::jsonb) -> 'round' ->> 'score')::int, 2, 200], 'The board adds each day''s best round');
select is((select array[dunks, made] from public.dunk_players where challenge_id = :'g' and user_id = :'bob'), array[3, 2],
  '... and counts the dunks');

select tests.sign_in(:'ann');
set local role authenticated;
select public.dunk_board(:'g', 'top') as bd \gset
select is(array[(:'bd'::jsonb) ->> 'status', (:'bd'::jsonb) ->> 'played', (:'bd'::jsonb) ->> 'field'], array['live', '3', '3'], 'Three have played');
select is((select array_agg(r ->> 'user_id' order by k) from jsonb_array_elements((:'bd'::jsonb) -> 'rows') with ordinality z(r, k)),
  array[:'bob', :'ann', :'cal'], 'In order of their totals');
select is((select array[r ->> 'pos', r ->> 'best_round', r ->> 'is_me'] from jsonb_array_elements((:'bd'::jsonb) -> 'rows') r where (r ->> 'user_id') = :'ann'),
  array['2', (:'a3'::jsonb) -> 'round' ->> 'score', 'true'], 'Ann 2nd: her best round');
select is(array[(:'bd'::jsonb) -> 'me' ->> 'pos', (:'bd'::jsonb) -> 'me' ->> 'total'],
  array['2', (:'a3'::jsonb) -> 'round' ->> 'score'], '... and "me"');
select is(jsonb_array_length(public.dunk_board(:'g', 'friends') -> 'rows'), 1, 'Friends: only Ann, who has none here');
select throws_ok(format($q$select public.dunk_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');

-- ── Who dunks ──

select public.note_golfer('woman', 2, 'dunk');
reset role;
select is((select array[kind, game] from public.golfer_picks where user_id = :'ann'), array['woman', 'dunk'], 'A pick from Hound Dunk is kept');

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_dunk_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
select throws_ok($q$select public.admin_set_dunk_config('{"car_pts":5}')$q$, 'not authorized', '... and so are its settings');
reset role;
-- A robot's round over the car, left out of Admin's numbers.
insert into public.dunk_players (challenge_id, user_id, joined_day) values (:'g', :'bot', :'today');
insert into public.dunk_rounds (challenge_id, user_id, day, day_no, round_no, day_dunk, perfect_ms, good_ms, hops_mult, beat_ms,
                                hang_beat_ms, day_mult, car_pts, dunks, score, done, finished_at)
  values (:'g', :'bot', :'today', 1, 1, 'spin', 90, 175, 1.3, 560, 700, 1.5, 3, 1, 99, true, now()) returning id as botr \gset
insert into public.dunk_attempts (round_id, challenge_id, user_id, day, idx, dunk, car, sponsor_id, take_ms, take, swipes, made, cards, pts)
  values (:'botr', :'g', :'bot', :'today', 0, 'slam', true, :'camp', 0, 'perfect', array['perfect'], true, array[10, 10, 10, 10, 10], 53);
select public.dunk_refresh(:'g', :'bot');
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_dunk_overview() as ov \gset
select is(array[(:'ov'::jsonb) ->> 'played_ever', (:'ov'::jsonb) ->> 'rounds_ever', (:'ov'::jsonb) ->> 'dunks_ever', (:'ov'::jsonb) ->> 'made_ever'],
  array['3', '5', '10', '7'], 'Admin counts who played, the rounds and dunks, test accounts left out');
select is((select d - 'name' - 'avg_pts' - 'made_pct' from jsonb_array_elements((:'ov'::jsonb) -> 'by_dunk') d where d ->> 'dunk' = 'slam'),
  '{"dunk":"slam","diff":0,"tried":9,"made":6,"tried_7d":9}'::jsonb, '... each dunk tried and made');
select is((:'ov'::jsonb) -> 'takes', '{"perfect":7,"good":2,"early":0,"late":1}'::jsonb, '... the take-offs');
select is((:'ov'::jsonb) -> 'day_dunk', '{"tried":1,"made":1}'::jsonb, '... the dunk of the day');
select is((:'ov'::jsonb) -> 'car', '{"visits":1,"visitors":1,"jumps":2,"made":1}'::jsonb, '... the sponsor''s car');
select is(array[(:'ov'::jsonb) ->> 'hops_rounds', (:'ov'::jsonb) ->> 'hang_rounds', (:'ov'::jsonb) ->> 'move_rounds'],
  array['1', '1', '1'], '... Big hops, Hang time and Move-point rounds');
select is((:'ov'::jsonb) -> 'by_country' ->> 'US', '3', '... by country');
select is((public.admin_set_dunk_config('{"car_pts": 5}') ->> 'car_pts')::int, 5, 'Admin sets the numbers');
reset role;
select is((select array[rounds_free, round_per, rounds_max, perfect_ms, good_ms] from public.dunk_config), array[1, 1500, 3, 90, 175],
  '... and leaves the rest');

-- ── The sponsor's report ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_sponsor_campaigns() -> 'campaigns' -> 0 -> 'report' as rp \gset
select is(array[(:'rp'::jsonb) ->> 'carVisits', (:'rp'::jsonb) ->> 'carVisitors', (:'rp'::jsonb) ->> 'carJumps', (:'rp'::jsonb) ->> 'carMade'],
  array['1', '1', '2', '1'], 'The campaign''s report counts the car, the robot''s left out');
select is((:'rp'::jsonb) -> 'byPlacement' -> 'car' ->> 'views', '3', '... and the car''s views');
select public.admin_sponsor_full_report(:'sp') -> 'games' -> 0 as fr \gset
select is(array[(:'fr'::jsonb) ->> 'surface', (:'fr'::jsonb) ->> 'carVisits', (:'fr'::jsonb) ->> 'carJumps', (:'fr'::jsonb) ->> 'carMade', (:'fr'::jsonb) ->> 'taps'],
  array['dunk', '1', '2', '1', '1'], 'The sponsor''s full report too');
reset role;

-- ── The end ──

delete from public.dunk_attempts where user_id = :'bot';
delete from public.dunk_rounds where user_id = :'bot';
delete from public.dunk_players where user_id = :'bot';
select bones_balance as bob_before from public.profiles where id = :'bob' \gset
update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '1 minute',
                             join_closes_at = now() - interval '2 days' where id = :'g';
select public.settle_challenge_score_core(:'g');
select is((select array_agg(score_points order by score_points desc) from public.activity_events where challenge_id = :'g' and kind = 'dunk_result'),
  array[35, 25, 15], 'Settling ranks it by the board');
select public.pay_global_places(:'g');
select is((select array_agg(place_bones order by place) from public.dunk_players where challenge_id = :'g'),
  array[500, 300, 200], 'The prizes: 500, 300, 200');
select is((select bones_balance from public.profiles where id = :'bob') - :bob_before, 500 + 5,
  'Bob is paid his place''s 500 Bones (and settling''s 5)');

-- ── A friends' game ──

select tests.sign_in(:'cal');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('80808080-0000-0000-0000-000000000001', 'Dunk night', 'dunk', :'cal', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('80808080-0000-0000-0000-000000000001', :'cal');
select public.dunk_state('80808080-0000-0000-0000-000000000001', 0) as fs \gset
select is(array[(:'fs'::jsonb) ->> 'is_global', (:'fs'::jsonb) ->> 'counts', (:'fs'::jsonb) ->> 'can_play'], array['false', 'move', 'true'],
  'A friends'' game, set up as it''s made, on Move points');
select public.dunk_round_start('80808080-0000-0000-0000-000000000001') as fr1 \gset
select tests.dk_ready(:'fr1');
select public.dunk_attempt(((:'fr1'::jsonb) ->> 'id')::bigint, 'slam', false, 0, tests.dk_swipes('slam')) as f1 \gset
reset role;
select is((select prizes from public.dunk_games where challenge_id = '80808080-0000-0000-0000-000000000001'),
  '{"places":[0,0,0],"top10":0}'::jsonb, '... with no prizes');
insert into public.challenge_participants (challenge_id, user_id) values ('80808080-0000-0000-0000-000000000001', :'bob');
update public.challenges set starts_at = now() - interval '4 days', ends_at = now() - interval '25 hours' where id = '80808080-0000-0000-0000-000000000001';
select public.settle_challenge_score('80808080-0000-0000-0000-000000000001');
select is((select array_agg(score_points order by score_points desc) from public.activity_events
           where challenge_id = '80808080-0000-0000-0000-000000000001' and kind = 'dunk_result'),
  array[35, 0], 'The end ranks it by its board: the round left open counts its dunk');
select is((select array[place, place_bones] from public.dunk_players where challenge_id = '80808080-0000-0000-0000-000000000001' and user_id = :'cal'),
  array[1, 0], '... places, and no Bones prizes');

-- ── A community challenge ──

update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cal_dunks' where id = :'cal';
select tests.sign_in(:'cal');
set local role authenticated;
select public.confirm_community_age();
select id as comm from public.publish_community_challenge('Dunk Club', 'A round a day.', 'dunk', 7, now(), now() + interval '3 days') \gset
reset role;
select ok(exists (select 1 from public.dunk_players where challenge_id = :'comm' and user_id = :'cal'), 'A community Hound Dunk, with its creator in');

select * from finish();
