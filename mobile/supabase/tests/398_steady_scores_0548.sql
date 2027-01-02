-- 0548: a workout keeps the resting heart rate it was first scored against,
-- and minutes with no heart rate earn the workout's own average.
select plan(23);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id in (:'ann', :'boss', :'tess');
select (now() at time zone :'tz')::date as today \gset
update public.move_config set hr_fill_from = now() - interval '3 hours' where id;

-- An ordinary person's dig, as her phone first sends it: 106 of 111 minutes.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during, effort)
  values (:'ann', 'dig', 'Other', now() - interval '2 hours', 'Apple Health', 111, 0,
    '{"rest": 53, "walk": 0, "nohr": 5, "idle": {"40": 53, "60": 53}}');
reset role;
select public.move_hr_rate(40) as r40, public.move_hr_rate(60) as r60, public.move_rate_of('other') as flat \gset
select is((select pts from public.move_day_items(:'ann', :'today')), 53 * :r40 + 53 * :r60 + 5 * round((:r40 + :r60) / 2.0)::int,
  'Missing minutes earn the workout''s own average');
select isnt(round((:r40 + :r60) / 2.0)::int, :flat, 'which isn''t the flat rate here');
select is(public.move_points_day(:'ann', :'today'), 53 * :r40 + 53 * :r60 + 5 * round((:r40 + :r60) / 2.0)::int, 'The day adds it up the same');

-- The evening's sync from an app that works the resting rate out again.
set local role authenticated;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during, effort)
  values (:'ann', 'dig', 'Other', now() - interval '2 hours', 'Apple Health', 111, 0,
    '{"rest": 54, "walk": 0, "nohr": 0, "idle": {"35": 58, "55": 53}}')
  on conflict (user_id, source_id) do update set effort = excluded.effort, steps_during = excluded.steps_during;
reset role;
select is((select effort from public.workout_history where user_id = :'ann' and source_id = 'dig'),
  '{"rest": 53, "walk": 0, "nohr": 5, "idle": {"40": 53, "60": 53}}'::jsonb, 'Against another resting rate: the score stays');
-- The late minutes, against the same rate.
set local role authenticated;
update public.workout_history set effort = '{"rest": 53, "walk": 0, "nohr": 0, "idle": {"40": 56, "60": 55}}' where user_id = :'ann' and source_id = 'dig';
reset role;
select is((select pts from public.move_day_items(:'ann', :'today')), 56 * :r40 + 55 * :r60, 'Late heart rate against the same rate counts');
-- The rest of the row still changes when its effort doesn't.
update public.workout_history set effort = '{"rest": 60, "walk": 0, "nohr": 0, "idle": {"30": 111}}', steps_during = 40 where user_id = :'ann' and source_id = 'dig';
select is((select steps_during from public.workout_history where user_id = :'ann' and source_id = 'dig'), 40, 'Its steps are still taken');
select is((select effort ->> 'rest' from public.workout_history where user_id = :'ann' and source_id = 'dig'), '53', 'with the rate it had');
-- The background sync sends no effort.
update public.workout_history set duration_min = 112 where user_id = :'ann' and source_id = 'dig';
select is((select effort ->> 'rest' from public.workout_history where user_id = :'ann' and source_id = 'dig'), '53', 'A sync without heart rate leaves it');

-- A first score when there was none, or none that was real.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'boss', 'ride', 'Cycling', now() - interval '1 hour', 'Apple Health', 30);
select is(public.move_points_day(:'boss', :'today'), 30 * public.move_rate_of('cycling'), 'No heart rate at all: the flat rate');
update public.workout_history set effort = '{"rest": 58, "walk": 0, "nohr": 15, "idle": {"60": 15}}' where user_id = :'boss';
select is((select effort ->> 'rest' from public.workout_history where user_id = :'boss'), '58', 'Its first heart rate is taken');
select is(public.move_points_day(:'boss', :'today'), 30 * 150, 'Exactly half have readings: the average, on the ride levels');
update public.workout_history set effort = '{"rest": 58, "walk": 0, "nohr": 16, "idle": {"60": 14}}' where user_id = :'boss';
select is(public.move_points_day(:'boss', :'today'), 14 * 150 + 16 * public.move_rate_of('cycling'), 'Under half: the flat rate');
update public.workout_history set effort = '{"rest": 58, "walk": 20, "nohr": 5, "idle": {"60": 5}}' where user_id = :'boss';
select is(public.move_points_day(:'boss', :'today'), 10 * 150, 'Walking minutes aren''t part of the half');
update public.workout_history set effort = '{"rest": 58, "walk": 0, "nohr": 30, "idle": {}}' where user_id = :'boss';
select is(public.move_points_day(:'boss', :'today'), 30 * public.move_rate_of('cycling'), 'No readings: the flat rate');

-- A workout from before it began keeps its score.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort)
  values (:'tess', 'old', 'Other', now() - interval '4 hours', 'Apple Health', 111, '{"rest": 53, "walk": 0, "nohr": 5, "idle": {"40": 53, "60": 53}}');
select is(public.move_points_day(:'tess', :'today'), 53 * :r40 + 53 * :r60 + 5 * :flat, 'An earlier workout isn''t scored again');
update public.move_config set hr_fill_from = null where id;
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'dig'), 56 * :r40 + 55 * :r60, 'Off: every minute has a reading, the same');
update public.move_config set hr_fill_from = now() - interval '5 hours' where id;
select is(public.move_points_day(:'tess', :'today'), 53 * :r40 + 53 * :r60 + 5 * round((:r40 + :r60) / 2.0)::int, 'A test account the same as anyone');

-- Two phones: whichever scores it first.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort)
  values (:'tess', 'two', 'Other', now() - interval '1 hour', 'Apple Health', 10, '{"rest": 61, "walk": 0, "nohr": 0, "idle": {"60": 10}}');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort)
  values (:'tess', 'two', 'Other', now() - interval '1 hour', 'Apple Health', 10, '{"rest": 52, "walk": 0, "nohr": 0, "idle": {"70": 10}}')
  on conflict (user_id, source_id) do update set effort = excluded.effort;
select is((select effort ->> 'rest' from public.workout_history where user_id = :'tess' and source_id = 'two'), '61', 'The second phone doesn''t change it');

-- A rate that isn't one doesn't hold, and junk is refused nowhere.
update public.workout_history set effort = null where user_id = :'tess' and source_id = 'two';
update public.workout_history set effort = '{"rest": 5, "idle": {"60": 10}}' where user_id = :'tess' and source_id = 'two';
update public.workout_history set effort = '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"60": 10}}' where user_id = :'tess' and source_id = 'two';
select is((select effort ->> 'rest' from public.workout_history where user_id = :'tess' and source_id = 'two'), '55', 'A rate out of range is replaced');
select is(public.move_effort_missing_rate('{"idle": {"x": 5, "40": "lots"}, "nohr": 3}', 100, '[]'), 100, 'Junk: the flat rate');
select is(public.move_effort_missing_rate('{}', 100, null), 100, 'Nothing: the flat rate');

select ok(not has_function_privilege('authenticated', 'public.move_effort_missing_rate(jsonb, int, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.workout_history_rest_lock()', 'execute'), 'Nobody calls the helpers');
select is((select count(*)::int from pg_trigger where tgrelid = 'public.workout_history'::regclass and tgname < 'a_workout_history_unchanged' and tgname = 'a_workout_history_rest_lock'), 1,
  'It runs before the unchanged check');
select * from finish();
