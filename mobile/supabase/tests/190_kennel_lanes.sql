-- 0313: Kennel Lanes. The lane and the pin deck (a strike in the pocket,
-- the gutter, a corner-pin spare, the heavy ball), frames and the 10th's
-- bonus balls, scoring (a perfect game, all spares, open frames, strikes
-- waiting on their balls), publishing and setup (prizes, best days, Move
-- points on), joining, frames opened by Move points, a ball through the
-- RPC, the perks, the week (every day or the best days), the board, the
-- payout, Admin and Leave.
select plan(65);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat');
select public.soccer_today(:'ann') as today \gset

-- Balls by hand: each knocks the lowest-numbered standing pins.
create or replace function tests.lanes_put(p_challenge uuid, p_user uuid, p_day date, p_counts int[])
returns void
language plpgsql
as $$
declare
  c int;
  nx record;
  k int;
  i int;
  got int;
begin
  foreach c in array p_counts loop
    select * into nx from public.lanes_next(p_challenge, p_user, p_day);
    k := 0;
    got := 0;
    for i in 0 .. 9 loop
      exit when got >= c;
      if (nx.standing >> i) & 1 = 1 then
        k := k | (1 << i);
        got := got + 1;
      end if;
    end loop;
    insert into public.lanes_balls (challenge_id, user_id, day, n, frame, ball, board, aim, speed, hook, noise1, noise2, standing, knocked, count, result)
      values (p_challenge, p_user, p_day, nx.n, nx.frame, nx.ball, 20, 0, 50, 0, 0, 0, nx.standing, k, c, '{}'::jsonb);
  end loop;
end;
$$;

-- ── The lane and the deck ──

select is(public.lanes_sim(25, 64, 50, 100, 0, 0, false, false, 1023) ->> 'count', '10', 'Full hook from board 25 into the pocket: a strike');
select is(public.lanes_sim(25, 64, 50, 100, 0, 0, false, false, 1023) -> 'lane' ->> 'xe', '2.888', '... coming in 2.9 in right of the head pin');
select ok((public.lanes_sim(25, 64, 50, 100, 0, 0, false, false, 1023) -> 'lane' ->> 'ae')::numeric < -0.05, '... at an angle');
select is(public.lanes_sim(20, 100, 50, 0, 0, 0, false, false, 1023) ->> 'gutter', 'true', 'Straight out to the right: the gutter');
select is(public.lanes_sim(20, 100, 50, 0, 0, 0, false, false, 1023) ->> 'count', '0', '... no pins');
select ok((public.lanes_sim(20, 100, 50, 0, 0, 0, false, false, 1023) -> 'lane' ->> 'gutter_y')::numeric < 720, '... before the pins');
select is(public.lanes_sim(30, 60, 60, 0, 0, 0, false, false, 512) ->> 'knocked', '512', 'A 10-pin spare, straight across from the left');
select is(public.lanes_sim(30, 40, 60, 0, 0, 0, false, false, 512) ->> 'count', '0', '... and a miss when the line is off');
select is(public.lanes_sim(10, -60, 60, 0, 0, 0, false, false, 64) ->> 'knocked', '64', 'The 7 pin from the right');
select ok(public.lanes_pins((public.lanes_sim(20, 0, 50, 0, 0, 0, false, false, 1023) ->> 'knocked')::int) between 1 and 9,
  'Straight on the nose: some pins, not all');
select is((select count(*)::int from generate_series(-5, 5) a, generate_series(-2, 2) b
           where (public.lanes_sim(25, 64, 50, 100, a / 5.0, b / 2.0, false, true, 1023) ->> 'count')::int = 10)
          >= (select count(*)::int from generate_series(-5, 5) a, generate_series(-2, 2) b
           where (public.lanes_sim(25, 64, 50, 100, a / 5.0, b / 2.0, false, false, 1023) ->> 'count')::int = 10),
  true, 'The heavy ball carries at least as many strikes across the wobble');
select ok(jsonb_array_length(public.lanes_sim(25, 64, 50, 100, 0, 0, false, false, 1023) -> 'pins') = 10
  and jsonb_array_length(public.lanes_sim(25, 64, 50, 100, 0, 0, false, false, 1023) -> 'ball') > 2,
  'A strike sends back where every pin went and the ball''s path');
select ok(public.lanes_noise(:'ada', :'ann', :'today', 1, 1) between -1 and 1
  and public.lanes_noise(:'ada', :'ann', :'today', 1, 1) <> public.lanes_noise(:'ada', :'ann', :'today', 2, 1), 'The wobble is -1..1, new each ball');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short lanes', 'bowling', 2, now(), now() + interval '1 day')$q$,
  'Kennel Lanes runs 3 to 30 days.', 'Kennel Lanes runs at least 3 days');
select public.publish_global_challenge('Friday Night Lanes', 'bowling', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.publish_global_challenge('Best 3 Lanes', 'bowling', 7, now() - interval '1 hour', now() + interval '3 days') as g2 \gset
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.lanes_setup_global(%L)$q$, :'g'), 'Only an admin can set up Kennel Lanes.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Kennel Lanes isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.lanes_setup_global(%L, null, 8)$q$, :'g'), 'Count the best 1 to 7 days, or every day.', 'Best days fit the game');
select throws_ok(format($q$select public.lanes_setup_global(%L, '{"places":[1,2],"top10":0,"high_game":0}')$q$, :'g'),
  'Prizes need Bones for 1st, 2nd and 3rd.', 'Three places');
select lives_ok(format($q$select public.lanes_setup_global(%L)$q$, :'g'), 'The admin sets it up with the defaults');
select throws_ok(format($q$select public.lanes_setup_global(%L)$q$, :'g'), 'This Kennel Lanes is already set up.', 'Once');
select public.lanes_setup_global(:'g2', null, 3);
reset role;
select is((select best_days from public.lanes_games where challenge_id = :'g'), null, 'Default: every day counts');
select is((select best_days from public.lanes_games where challenge_id = :'g2'), 3, 'Or the best 3');
select is((select counts from public.challenges where id = :'g'), 'move', 'Kennel Lanes counts Move points');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.join_global_challenge(:'g2');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select is((select joined_day from public.lanes_players where challenge_id = :'g' and user_id = :'ann'), :'today'::date,
  'Your game counts from the day you join');

-- ── Ann's day: frames from Move points ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.lanes_state(:'g', 1500) as st \gset
select is(((:'st'::jsonb) ->> 'frames_open')::int, 4, '1,500 Move points: 3 frames plus 1');
select is(((:'st'::jsonb) ->> 'next_frame_at')::int, 2000, '... the 5th at 2,000');
select is((:'st'::jsonb) -> 'next', '{"frame": 1, "ball": 1, "standing": 1023, "done": false}'::jsonb, 'Frame 1, ball 1, a full rack');
select is((:'st'::jsonb) -> 'perks' -> 'heavy', 'false'::jsonb, 'No strength today: no heavy ball');
select public.lanes_roll(:'g', 25, 64, 50, 100) as r1 \gset
reset role;
select is((:'r1'::jsonb) -> 'result', public.lanes_sim(25, 64, 50, 100, public.lanes_noise(:'g', :'ann', :'today', 1, 1)::float8,
  public.lanes_noise(:'g', :'ann', :'today', 1, 2)::float8, false, false, 1023), 'The server rolls it with this ball''s wobble');
select is((select count(*)::int from public.lanes_balls where challenge_id = :'g' and user_id = :'ann'), 1, 'The ball is kept');
select is((select mode from public.lanes_balls where challenge_id = :'g' and user_id = :'ann'), 'swipe', 'by swipe, the default');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.lanes_roll(:'g', 99, 500, -9, 400, 'meters') -> 'state' -> 'balls' -> 1 ->> 'n')::int, 2, 'Wild numbers are kept in range');
reset role;
select is((select array[board, aim, speed, hook] from public.lanes_balls where challenge_id = :'g' and user_id = :'ann' and n = 2),
  array[35, 100, 0, 100], '... board 35, the line 100, speed 0, hook 100');
select is((select mode from public.lanes_balls where challenge_id = :'g' and user_id = :'ann' and n = 2), 'meters', 'by the meters');

-- Fill frames 2 to 4 by hand, then frame 5 is shut.
delete from public.lanes_balls where challenge_id = :'g' and user_id = :'ann';
select tests.lanes_put(:'g', :'ann', :'today', array[10, 7, 3, 9, 0]);
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.lanes_state(:'g') -> 'next', '{"frame": 4, "ball": 1, "standing": 1023, "done": false}'::jsonb, 'After X, 7/, 9-: frame 4');
select is(public.lanes_state(:'g') -> 'game' -> 'frames',
  '[{"f": 1, "cum": 20, "marks": ["X"]}, {"f": 2, "cum": 39, "marks": ["7", "/"]}, {"f": 3, "cum": 48, "marks": ["9", "-"]}]'::jsonb,
  'Scored like bowling: 20, 39, 48');
reset role;
select tests.lanes_put(:'g', :'ann', :'today', array[8, 1]);
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.lanes_roll(%L, 25, 64, 50, 100)$q$, :'g'), 'Frame 5 opens at 2,000 Move points.', 'Frame 5 is shut at 1,500');
select is((public.lanes_state(:'g', 7200) ->> 'frames_open')::int, 10, '7,000 opens all 10');
select lives_ok(format($q$select public.lanes_roll(%L, 25, 64, 50, 100)$q$, :'g'), 'and frame 5 rolls');
reset role;

-- ── Scoring ──

select tests.lanes_put(:'g', :'bob', :'today', array[10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
select is(public.lanes_game(:'g', :'bob', :'today') ->> 'score', '300', 'Twelve strikes: 300');
select is(public.lanes_game(:'g', :'bob', :'today') -> 'frames' -> 9 -> 'marks', '["X", "X", "X"]'::jsonb, 'The 10th: three strikes');
select is((public.lanes_next(:'g', :'bob', :'today')).done, true, 'and the game is done');
delete from public.lanes_balls where user_id = :'bob';
select tests.lanes_put(:'g', :'bob', :'today', array[5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
select is(public.lanes_game(:'g', :'bob', :'today') ->> 'score', '150', 'All 5-spares: 150');
select is((public.lanes_game(:'g', :'bob', :'today') ->> 'spares')::int, 10, '... ten spares');
delete from public.lanes_balls where user_id = :'bob';
select tests.lanes_put(:'g', :'bob', :'today', array[3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4]);
select is(public.lanes_game(:'g', :'bob', :'today') ->> 'score', '70', 'Open frames: 70');
select is((public.lanes_next(:'g', :'bob', :'today')).done, true, 'An open 10th ends the game');
delete from public.lanes_balls where user_id = :'bob';
select tests.lanes_put(:'g', :'bob', :'today', array[10, 10]);
select is(public.lanes_game(:'g', :'bob', :'today') -> 'frames', '[{"f": 1, "cum": null, "marks": ["X"]}, {"f": 2, "cum": null, "marks": ["X"]}]'::jsonb,
  'Strikes waiting on their balls have no total yet');
select is(public.lanes_game(:'g', :'bob', :'today') ->> 'score', '30', '... but count what''s in: 30');
delete from public.lanes_balls where user_id = :'bob';

-- ── The perks ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'cat', 'lanes-test-1', 'Traditional Strength Training', now() - interval '2 minutes', 'Apple Health', 20);
select tests.sign_in(:'cat');
set local role authenticated;
select is(public.lanes_state(:'g') -> 'perks' -> 'heavy', 'true'::jsonb, 'Cat: 20 minutes of strength is 1,500+ strength Move points, the heavy ball');
select is((public.lanes_roll(:'g', 25, 64, 50, 100) ->> 'heavy')::boolean, true, 'and her ball is heavy');
reset role;

-- ── The week ──

select tests.lanes_put(:'g2', :'ann', (:'today'::date - 1), array[10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10]);
select tests.lanes_put(:'g2', :'ann', (:'today'::date - 2), array[3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4, 3, 4]);
select tests.lanes_put(:'g2', :'ann', (:'today'::date - 3), array[5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]);
select tests.lanes_put(:'g2', :'ann', :'today', array[9, 0, 9, 0, 9, 0, 9, 0, 9, 0, 9, 0, 9, 0, 9, 0, 9, 0, 9, 0]);
select is(public.lanes_total(:'g2', :'ann'), 300 + 150 + 90, 'Best 3 of the week: 300 + 150 + 90, not the 70');
select is((select count(*)::int from public.lanes_days(:'g2', :'ann') d where not d.counted), 1, '... one day left out');
update public.lanes_games set best_days = null where challenge_id = :'g2';
select is(public.lanes_total(:'g2', :'ann'), 300 + 150 + 90 + 70, 'Every day: all four');

-- ── The board ──

select public.lanes_refresh(:'g', :'ann');
select public.lanes_refresh(:'g', :'cat');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.lanes_board(:'g', 'top') ->> 'played')::int, 2, 'Two have bowled');
select is((public.lanes_board(:'g', 'top') -> 'me' ->> 'total')::int, (select total from public.lanes_players where challenge_id = :'g' and user_id = :'ann'),
  'Your row');
select throws_ok(format($q$select public.lanes_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;

-- ── The frames board and the sponsor ──

update public.challenges set sponsor_name = 'Lucky Lanes Pizza', sponsor_color = '#e5484d' where id = :'g';
select user_id as leader from public.lanes_positions(:'g') where idx = 1 \gset
select tests.sign_in(:'cat');
set local role authenticated;
select is(public.lanes_state(:'g') -> 'sponsor' ->> 'name', 'Lucky Lanes Pizza', 'The sponsor, for the sign, the lane and the board');
select is(public.lanes_state(:'g') -> 'leader' ->> 'user_id', :'leader',
  'The frames board shows whoever''s leading');
select ok(jsonb_typeof(public.lanes_state(:'g') -> 'leader' -> 'game' -> 'frames') = 'array', '... with their frames today');
reset role;

-- ── The end: places, and the high game (split) ──

update public.lanes_players set total = 400, best_game = 200, best_game_at = now() where challenge_id = :'g' and user_id = :'ann';
update public.lanes_players set total = 300, best_game = 200, best_game_at = now() where challenge_id = :'g' and user_id = :'cat';
update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select array[place, place_bones, high_bones] from public.lanes_players where challenge_id = :'g' and user_id = :'ann'), array[1, 500, 75],
  'Ann: 1st, 500, and half the high game');
select is((select array[place, place_bones, high_bones] from public.lanes_players where challenge_id = :'g' and user_id = :'cat'), array[2, 300, 75],
  'Cat: 2nd, 300, and the other half');
select ok((select paid_at is not null from public.lanes_games where challenge_id = :'g'), 'Paid once');

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_lanes_overview()$q$, 'not authorized', 'Admins only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_lanes_overview() ->> 'balls_7d')::int >= 3, 'Admin counts this week''s balls');
select is((public.admin_lanes_overview() ->> 'players')::int, 3, 'and who joined');
reset role;
