-- 0408: an unchanged time zone isn't checked and a bad one is dropped; a step
-- sync keeps the day's Move points while a workout's change refreshes them; an
-- unchanged workout resend writes nothing; clubs_badge counts as before.
select plan(9);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ann';
select is((select time_zone from public.profiles where id = :'ann'), 'America/New_York', 'A real zone is kept');
update public.profiles set time_zone = 'Not/AZone' where id = :'ann';
select is((select time_zone from public.profiles where id = :'ann'), null, 'A zone that isn''t one is dropped');
update public.profiles set time_zone = 'Europe/London' where id = :'ann';
select is((select time_zone from public.profiles where id = :'ann'), 'Europe/London', 'A changed zone is kept');

-- A Move points challenge and a day with a workout. The workouts are an hour
-- back, so in the first hours after London's midnight they'd fall on
-- yesterday: then the day is Tokyo's (mid-morning), never just past midnight.
update public.profiles set time_zone = case when extract(hour from now() at time zone 'Europe/London') < 2 then 'Asia/Tokyo' else 'Europe/London' end where id = :'ann';
insert into public.challenges (id, name, kind, created_by, starts_at, ends_at, duration_days, counts)
  values ('00000000-0000-0000-0000-0000000f0408', 'Move race', 'steps', :'ann', now() - interval '3 days', now() + interval '4 days', 7, 'move');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000f0408', :'ann');
select (now() at time zone public.workout_log_tz(:'ann'))::date as d \gset
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'ride1', 'Cycling', now() - interval '1 hour', 'healthkit', 30);
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000f0408', :'ann', :'d', 4000, 1)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select move_pts as first_pts from public.progress_snapshots where user_id = :'ann' and day = :'d' \gset
select ok(:first_pts > 0, 'A new day works its Move points out');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000f0408', :'ann', :'d', 5200, 1.4)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select array[raw_steps, move_pts, steps] from public.progress_snapshots where user_id = :'ann' and day = :'d'),
  array[5200, :first_pts, 5200 + :first_pts], 'A step sync keeps the Move points and adds the new steps');

-- Another workout that day refreshes them.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'ride2', 'Cycling', now() - interval '30 minutes', 'healthkit', 45);
select ok((select move_pts from public.progress_snapshots where user_id = :'ann' and day = :'d') > :first_pts, 'A new workout refreshes the day''s Move points');
select is((select steps - raw_steps - move_pts from public.progress_snapshots where user_id = :'ann' and day = :'d'), 0, 'Steps are still the phone''s plus the Move points');

-- An unchanged resend writes nothing; a changed one does.
select xmin::text as x0 from public.workout_history where user_id = :'ann' and source_id = 'ride1' \gset
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  select user_id, source_id, name, occurred_at, source, duration_min from public.workout_history where user_id = :'ann' and source_id = 'ride1'
  on conflict (user_id, source_id) do update set name = excluded.name, occurred_at = excluded.occurred_at, source = excluded.source, duration_min = excluded.duration_min;
select is((select xmin::text from public.workout_history where user_id = :'ann' and source_id = 'ride1'), :'x0', 'An unchanged workout resend writes nothing');
update public.workout_history set duration_min = 31 where user_id = :'ann' and source_id = 'ride1';
select is((select duration_min from public.workout_history where user_id = :'ann' and source_id = 'ride1'), 31, 'A changed workout is saved');

select * from finish();
