-- 0331: Putt-Putt. The course, how a putt rolls (rails, the cup, a lip-out,
-- the windmill's blades, a tunnel, a slope, water), publishing and setup
-- (Move points on), holes opened by Move points (3 a day, or Unlimited),
-- back to the tee, 6 the most on a hole, water's penalty, the board, the
-- payout with the holes in one, and Admin.
select plan(47);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select public.soccer_today(:'ann') as today \gset

-- ── The course ──

select is(jsonb_array_length(public.putt_course()), 18, '18 holes');
select is(public.putt_par(), 51, 'Par 51');
select is((select count(distinct h ->> 'theme')::int from jsonb_array_elements(public.putt_course()) h), 6, 'Six themes');
select is((select array_agg((h ->> 'n')::int order by (h ->> 'n')::int) from jsonb_array_elements(public.putt_course()) h),
  (select array_agg(i) from generate_series(1, 18) i), 'Numbered 1 to 18');

-- ── How a putt rolls ──

select is(public.putt_sim(public.putt_hole(1), 0, 1.5, 0, 20, 0) ->> 'outcome', 'stopped', 'A soft putt stops on the felt');
select is(public.putt_sim(public.putt_hole(1), 0, 1.5, 0, 20, 0) -> 'end', '[0, 3.801]'::jsonb, '... 2.3 m up');
select is(public.putt_sim(public.putt_hole(1), 0, 3.801, -0.53, 57, 0) ->> 'outcome', 'holed', 'Off the rail and in');
select is(public.putt_sim(public.putt_hole(1), 0, 3.801, -0.53, 57, 0) -> 'events' -> 0 ->> 'k', 'wall', '... off the rail');
select ok(public.putt_sim(public.putt_hole(1), 0, 3.801, -0.53, 67, 0) -> 'events' @> '[{"k": "lip"}]', 'Harder: it lips');
select is(public.putt_sim(public.putt_hole(1), 0, 1.5, -0.56, 81, 0) ->> 'outcome', 'holed', 'A hole in one off the rail');
select is(public.putt_sim(public.putt_hole(4), 0, 1.5, 0, 60, 0) -> 'end', '[0, 13.553]'::jsonb, 'The Windmill: through while the way is open');
select is(public.putt_sim(public.putt_hole(4), 0, 1.5, 0, 60, 0.1) -> 'end', '[0, 6.273]'::jsonb, '... back off a blade a moment later');
select ok(public.putt_sim(public.putt_hole(6), 0, 1.5, 0.1886, 50, 0) -> 'events' @> '[{"k": "tunnel"}]', 'Hollow Log: through the log');
select ok((public.putt_sim(public.putt_hole(10), 0, 1.5, 0, 25, 0) -> 'end' ->> 1)::numeric < 6, 'Ski Hill: too soft and it rolls back down');
select is(public.putt_sim(public.putt_hole(5), 0, 1.5, 0, 60, 0) ->> 'outcome', 'water', 'Duck Pond: straight into the pond');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short course', 'puttputt', 5, now(), now() + interval '1 day')$q$,
  'Putt-Putt runs 6 to 30 days.', 'Putt-Putt runs at least 6 days');
select public.publish_global_challenge('Mini Golf Week', 'puttputt', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.publish_global_challenge('Mini Golf Marathon', 'puttputt', 7, now() - interval '1 hour', now() + interval '3 days') as u \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.putt_setup_global(%L)$q$, :'g'), 'Only an admin can set up Putt-Putt.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Putt-Putt isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.putt_setup_global(%L)$q$, :'g'), 'The admin sets it up: 3 holes a day');
select lives_ok(format($q$select public.putt_setup_global(%L, true)$q$, :'u'), '... and another, Unlimited');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'Putt-Putt counts Move points');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.join_global_challenge(:'u');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's day ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.putt_state(:'g', 1000) as st \gset
select is(((:'st'::jsonb) ->> 'open_today')::int, 1, '1,000 Move points: the free hole');
select is(((:'st'::jsonb) ->> 'next_hole_at')::int, 2000, '... the next at 2,000');
select is(((:'st'::jsonb) ->> 'current')::int, 1, 'Hole 1');
select is((:'st'::jsonb) -> 'hole' ->> 'name', 'First Fetch', '... with the hole itself to draw');
select throws_ok(format($q$select public.putt_drop(%L)$q$, :'g'), 'The ball is on the tee.', 'Nothing to go back from on the tee');
select public.putt_stroke(:'g', 0, 20, 0) as p1 \gset
select is((:'p1'::jsonb) -> 'ball', '[0.000, 3.801]'::jsonb, 'The ball stays where it stopped');
select public.putt_stroke(:'g', -0.53, 57, 0) as p2 \gset
select is(array[(:'p2'::jsonb) ->> 'outcome', (:'p2'::jsonb) ->> 'strokes'], array['holed', '2'], 'In with the second: a 2');
select throws_ok(format($q$select public.putt_stroke(%L, 0, 50)$q$, :'g'), 'Hole 2 opens at 2,000 Move points.', 'Hole 2 is shut at 1,000');
select is((public.putt_state(:'g', 4000) ->> 'open_today')::int, 3, '4,000 or more: three holes today');
select public.putt_stroke(:'g', 0, 5, 0);
select is((public.putt_drop(:'g') ->> 'strokes')::int, 2, 'Back to the tee: +1');
select public.putt_stroke(:'g', 0, 5, 0) from generate_series(1, 3);
select public.putt_stroke(:'g', 0, 5, 0) as p6 \gset
select is(array[(:'p6'::jsonb) ->> 'strokes', (:'p6'::jsonb) ->> 'picked_up'], array['6', 'true'], 'Six is the most: picked up');
select is((:'p6'::jsonb) -> 'state' ->> 'current', '3', 'On to hole 3');
select public.putt_stroke(:'g', 0, 5, 0);
reset role;
-- Hole 3 started, so hole 4 waits for tomorrow.
update public.putt_cards set done = true, strokes = 3, done_at = now() where challenge_id = :'g' and user_id = :'ann' and hole_no = 3;
select public.putt_refresh(:'g', :'ann');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.putt_stroke(%L, 0, 50)$q$, :'g'), 'That''s 3 holes today. Hole 4 is tomorrow.', 'Three holes a day');
select is(((public.putt_state(:'u', 9000)) ->> 'open_today')::int, 5, 'Unlimited: every 2,000 opens another (9,000: five)');
select is(((public.putt_state(:'u', 9000)) ->> 'next_hole_at')::int, 10000, '... the next at 10,000');
reset role;

-- ── Bob: a hole in one, and the pond ──

select tests.sign_in(:'bob');
set local role authenticated;
select public.putt_stroke(:'g', -0.56, 81, 0) as b1 \gset
select is(array[(:'b1'::jsonb) ->> 'ace', (:'b1'::jsonb) ->> 'strokes'], array['true', '1'], 'Bob: a hole in one');
reset role;
insert into public.putt_cards (challenge_id, user_id, hole_no, day, strokes, x, z, done, done_at)
  select :'g', :'bob', n, (:'today'::date - 1), (public.putt_hole(n) ->> 'par')::int, 0, 0, true, now() from generate_series(2, 4) n;
select public.putt_refresh(:'g', :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select public.putt_state(:'g', 2000);
select public.putt_stroke(:'g', 0, 60, 0) as w1 \gset
select is(array[(:'w1'::jsonb) ->> 'outcome', (:'w1'::jsonb) ->> 'strokes'], array['water', '2'], 'Into the pond: a stroke and a penalty');
select is((:'w1'::jsonb) -> 'ball', '[0, 1.5]'::jsonb, '... and back where it was hit from');

-- ── The board and the end ──

select is((public.putt_board(:'g', 'top') ->> 'played')::int, 2, 'Two have finished a hole');
select is((public.putt_board(:'g', 'top') -> 'me' ->> 'to_par')::int, -1, 'Bob: 1 under through 4');
select throws_ok(format($q$select public.putt_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;
update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select array[place, place_bones, ace_bones] from public.putt_players where challenge_id = :'g' and user_id = :'bob'), array[1, 500, 25],
  'Bob: 1st, 500, and 25 for the hole in one');
select is((select array[place, place_bones, ace_bones, final_strokes] from public.putt_players where challenge_id = :'g' and user_id = :'ann'),
  array[2, 300, 0, 2 + 6 + 3 + 6 * 15], 'Ann: 2nd, 300; every hole not finished counts 6');

-- ── Admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_putt_overview() ->> 'aces_7d')::int, 1, 'Admin counts the holes in one');
select is(array[(public.admin_putt_overview() ->> 'water_7d')::int, (public.admin_putt_overview() ->> 'drops_7d')::int], array[1, 1],
  '... the pond and back to the tee');
select is(jsonb_array_length(public.admin_putt_overview() -> 'holes'), 18, '... and every hole against its par');
reset role;

select * from finish();
