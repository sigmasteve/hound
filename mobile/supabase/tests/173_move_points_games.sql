-- 0289: Move points in the games. Which kinds can count them, the
-- workout bonuses (off, except the game's own sport), the leak into
-- Chess / Slots / Long Shot / Bullseye / Roulette, a Global's switch, and
-- Admin's numbers by game.
select plan(17);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'boss');
select (now() at time zone 'UTC')::date as today \gset
update public.sport_bonus_config set enabled = true where true;

-- Which kinds.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, counts) values
  ('00000000-0000-0000-0000-0000000000a1', 'Move Soccer', 'soccer', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000000a2', 'Steps Soccer', 'soccer', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'steps'),
  ('00000000-0000-0000-0000-0000000000a3', 'Move Bout', 'bout', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000000a4', 'Steps Bout', 'bout', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'steps'),
  ('00000000-0000-0000-0000-0000000000a5', 'Move race', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move');
select pass('Soccer, the Bout and a step race can count Move points');
select throws_ok($$insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, counts)
  values ('Move Journey', 'journey', (select id from public.profiles limit 1), 7, now(), now() + interval '7 days', 'move')$$,
  'This kind of challenge can''t count Move points.', 'A Journey can''t (it''s miles)');
select throws_ok($$insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, counts, distance_goal_unit, distance_goal_mi)
  values ('Move miles pool', 'distance', (select id from public.profiles limit 1), 7, now(), now() + interval '7 days', 'move', 'miles', 50)$$,
  'This kind of challenge can''t count Move points.', 'Nor a Distance pool in miles');

-- A 40-minute strength session and an hour of soccer today, and a 30-minute run.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min) values
  (:'ann', 'w-lift', 'Traditional Strength Training', now() - interval '1 minute', 'Apple Health', 40),
  (:'ann', 'w-soccer', 'Soccer', now() - interval '2 minutes', 'Apple Health', 60),
  (:'ann', 'w-run', 'Outdoor Run', now() - interval '3 minutes', 'Apple Health', 30);

select ok((select strength from public.game_sport_bonus('00000000-0000-0000-0000-0000000000a2', :'ann', :'today', 'soccer')) > 0,
  'Steps Soccer: the strength workout boosts');
select is((select strength from public.game_sport_bonus('00000000-0000-0000-0000-0000000000a1', :'ann', :'today', 'soccer')), 0,
  'Move Soccer: no strength boost (it''s in the Move points)');
select is((select game_day from public.game_sport_bonus('00000000-0000-0000-0000-0000000000a1', :'ann', :'today', 'soccer')), true,
  'but a soccer workout keeps its game day');
select is(public.game_cardio_min('00000000-0000-0000-0000-0000000000a4', :'ann', :'today'), 30, 'Steps Bout: the run is cardio');
select is(public.game_cardio_min('00000000-0000-0000-0000-0000000000a3', :'ann', :'today'), 0, 'Move Bout: no cardio actions');
select is((public.ring_day('bout', '00000000-0000-0000-0000-0000000000a3', :'ann', :'today') ->> 'cardio')::boolean, false,
  'The ring agrees');

-- The leak: a Move race's day is steps plus Move points, but Chess and
-- Roulette read the phone's steps.
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000000a5', :'ann');
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000000a5', :'ann', :'today', 5000, 2)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps;
select ok((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000000a5' and day = :'today') > 5000,
  'The Move race counts the workouts');
select is(public.chess_steps(:'ann', :'today'), 5000, 'Chess, Slots, Long Shot and Bullseye see 5,000 steps, not the Move points');
select is(public.roulette_progress(:'ann', 'steps', :'today'), 5000, 'and so does Roulette');

-- A Global: an admin turns it on before it starts.
select tests.sign_in(:'boss');
set local role authenticated;
select public.publish_global_challenge('Move Week', 'steps', 7, now() + interval '1 day', now() + interval '8 days') as g \gset
select lives_ok(format($$select public.admin_set_challenge_counts(%L, 'move')$$, :'g'), 'An admin turns Move points on for a Global');
reset role;
update public.challenges set starts_at = now() - interval '1 hour' where id = :'g';
select tests.sign_in(:'boss');
set local role authenticated;
-- 0299: started today (at midnight) but nobody in yet: still allowed.
select lives_ok(format($$select public.admin_set_challenge_counts(%L, 'move')$$, :'g'), 'Started, but nobody has joined: still allowed');
reset role;
insert into public.challenge_participants (challenge_id, user_id) values (:'g', :'ann');
select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok(format($$select public.admin_set_challenge_counts(%L, 'steps')$$, :'g'), 'Only before it starts or anyone joins.', 'Not once it''s started and someone''s in');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($$select public.admin_set_challenge_counts(%L, 'move')$$, :'g'), 'Admins only.', 'Admins only');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((select (x ->> 'challenges')::int from jsonb_array_elements(public.admin_move_games_overview()) x where x ->> 'kind' = 'soccer'), 1,
  'Admin: Move points challenges by game');
reset role;

select * from finish();
