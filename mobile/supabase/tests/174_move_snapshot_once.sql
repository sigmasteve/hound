-- 0290: a Move points day counts its Move points once, however many times
-- the phone saves it (an upsert runs both the insert and the update pass).
select plan(6);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'UTC')::date as today \gset
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, counts)
  values ('00000000-0000-0000-0000-00000000d0b1', 'Race', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', 'move');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-00000000d0b1', :'ann');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values ('00000000-0000-0000-0000-00000000d0b1', :'ann', :'today', 10000, 4)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'w1', 'Yoga', now() - interval '5 minutes', 'Apple Health', 60);
reset role;
select is((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'),
  10000 + public.move_points_day(:'ann', :'today'), 'The workout adds its Move points');

-- The phone saves the day again, twice, the way the app does.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values ('00000000-0000-0000-0000-00000000d0b1', :'ann', :'today', 10000, 4)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values ('00000000-0000-0000-0000-00000000d0b1', :'ann', :'today', 10000, 4)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'),
  10000 + public.move_points_day(:'ann', :'today'), 'Saving again counts them once, not twice');
select is((select raw_steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'),
  10000, 'and keeps the phone''s steps');

-- More steps later: they count, with the points once.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values
  ('00000000-0000-0000-0000-00000000d0b1', :'ann', :'today', 12000, 5),
  ('00000000-0000-0000-0000-00000000d0b1', :'ann', (:'today'::date - 1), 8000, 3)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'),
  12000 + public.move_points_day(:'ann', :'today'), 'Several days in one save: each counted once');
select is((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'::date - 1),
  8000 + public.move_points_day(:'ann', :'today'::date - 1), 'yesterday too');

-- A save that sends 0 (Health couldn't be read) keeps the phone's steps.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values ('00000000-0000-0000-0000-00000000d0b1', :'ann', :'today', 0, 0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select steps from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-00000000d0b1' and day = :'today'),
  12000 + public.move_points_day(:'ann', :'today'), 'A 0 from the phone doesn''t wipe the day');

select * from finish();
