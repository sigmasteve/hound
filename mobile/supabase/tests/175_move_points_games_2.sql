-- 0291: Move points in Chess, Slots, Long Shot, Bullseye, Houndopoly,
-- Daily Doors, Pack Wars and Roulette; their workout bonuses (off, except
-- archery in Bullseye); and the server's own day rows kept out of the
-- phone's steps.
select plan(16);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'UTC')::date as today \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, counts) values
  ('00000000-0000-0000-0000-0000000005a1', 'Move Slots', 'slots', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000005a2', 'Steps Slots', 'slots', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'steps'),
  ('00000000-0000-0000-0000-0000000005b1', 'Move Long Shot', 'longshot', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000005c1', 'Move Bullseye', 'bullseye', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000005d1', 'Move Doors', 'doors', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000005d2', 'Steps Doors', 'doors', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'steps'),
  ('00000000-0000-0000-0000-0000000005e1', 'Move Roulette', 'roulette', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move'),
  ('00000000-0000-0000-0000-0000000005f1', 'Move race', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move');
select pass('Slots, Long Shot, Bullseye, Doors and Roulette can count Move points');
select lives_ok($$insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, counts)
  values ('Move Chess', 'chess', (select id from public.profiles limit 1), 7, now(), now() + interval '7 days', 'move')$$, 'and Chess');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000005f1', :'ann');

-- 5,000 steps on the phone, an hour of yoga and 30 minutes of strength.
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'today', 5000)
  on conflict (user_id, day) do update set steps = excluded.steps;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min) values
  (:'ann', 'w-yoga', 'Yoga', now() - interval '1 minute', 'Apple Health', 60),
  (:'ann', 'w-lift', 'Traditional Strength Training', now() - interval '2 minutes', 'Apple Health', 30);
select public.move_points_day(:'ann', :'today') as pts \gset

select is(public.game_day_steps('00000000-0000-0000-0000-0000000005d1', :'ann', :'today'), 5000 + :pts, 'Move Doors: steps plus Move points');
select is(public.game_day_steps('00000000-0000-0000-0000-0000000005d2', :'ann', :'today'), 5000, 'Steps Doors: steps');

-- The leak: the Move race got a day row from the workouts (no phone steps in it).
select ok((select raw_steps is null and move_pts > 0 from public.progress_snapshots
           where challenge_id = '00000000-0000-0000-0000-0000000005f1' and user_id = :'ann' and day = :'today'),
  'The server added the Move race''s day');
select is(public.chess_steps(:'ann', :'today'), 5000, 'and the phone''s steps don''t take its Move points');
select is(public.roulette_progress(:'ann', 'steps', :'today'), 5000, 'nor Roulette''s');

-- Slots: spins from steps plus Move points, and no workout spins.
select is(public.slots_granted('00000000-0000-0000-0000-0000000005a2', :'ann', :'today'), 5000 / 500 + 2,
  'Steps Slots: 10 spins from steps, 2 for the workout');
select is(public.slots_granted('00000000-0000-0000-0000-0000000005a1', :'ann', :'today'), least(20, (5000 + :pts) / 500),
  'Move Slots: spins from Move points, no workout spins');
select is(public.slots_granted(:'ann', :'today'), 5000 / 500 + 2, 'The old per-person count is unchanged');

-- Long Shot: rounds from Move points, no workout rounds, no steady hold.
select is(public.longshot_granted('00000000-0000-0000-0000-0000000005b1', :'ann', :'today'), least(15, (5000 + :pts) / 1000),
  'Move Long Shot: rounds from Move points, none for the workout');
select is(public.game_workout_min('00000000-0000-0000-0000-0000000005b1', :'ann', :'today'), 0, 'and no steady hold');

-- Bullseye: archery still steadies the bow.
select is(public.game_workout_min('00000000-0000-0000-0000-0000000005c1', :'ann', :'today'), 0, 'Move Bullseye: yoga doesn''t steady the bow');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'w-arch', 'Archery', now() - interval '3 minutes', 'Apple Health', 25);
select is(public.game_workout_min('00000000-0000-0000-0000-0000000005c1', :'ann', :'today'), 25, 'archery does');

-- Doors and Roulette.
select is(public.doors_evidence('00000000-0000-0000-0000-0000000005d1', :'ann', 'steps', :'today', 8000), true,
  'Move Doors: an 8,000 door opens on Move points');
select is(public.roulette_progress('00000000-0000-0000-0000-0000000005e1', :'ann', 'steps', :'today'),
  5000 + public.move_points_day(:'ann', :'today'), 'Move Roulette: the steps task counts Move points');

select * from finish();
