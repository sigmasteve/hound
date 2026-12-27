-- 0444: a run recorded in Hound and its copy from Apple Health are one run on
-- a training day, and a copy already on a day comes off.
select plan(10);

select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'bob';
select (now() at time zone 'Etc/UTC')::date as today \gset

select tests.sign_in(:'bob');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date - 3, 'weeks', 2,
    'run_days', '[1,3,4,5]'::jsonb, 'long_day', 1, 'style', 'run', 'level', 'some', 'base_from', 'health'),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date, 'kind', 'long', 'title', 'Long 4', 'miles', 4),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', 'The race', 'miles', 3.1)
  )) is not null as made \gset
reset role;
select w.id as long_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
  where p.user_id = :'bob' and w.day = :'today'::date \gset

-- Recorded in Hound (14 moving minutes), then Health's copy of it (19 minutes,
-- the pauses in), then a walk and a Peloton run: 0.72 + 1.24 + 2.63 = 4.59.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app) values
  (:'bob', 'hound-run', 'Running', (:'today'::date + time '12:57') at time zone 'UTC', 'hound', 14, 0.72, 'Hound'),
  (:'bob', 'hk-copy', 'Running', (:'today'::date + time '12:57') at time zone 'UTC', 'healthkit', 19, 0.72, 'Hound'),
  (:'bob', 'hk-walk', 'Walking', (:'today'::date + time '13:17') at time zone 'UTC', 'healthkit', 19, 1.24, 'Apple Watch');
select ok(public.race_run_copy(:'bob', 'hk-copy'), 'Health''s copy of a Hound recording is a copy');
select ok(not public.race_run_copy(:'bob', 'hound-run'), 'Hound''s own recording isn''t');
select ok(not public.race_run_copy(:'bob', 'hk-walk'), 'A walk after it isn''t');

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app) values
  (:'bob', 'hk-peloton', 'Running', (:'today'::date + time '15:46') at time zone 'UTC', 'healthkit', 35, 2.63, 'Peloton');
select is((select array_agg(source_id order by source_id) from public.race_plan_day_runs where workout_id = :long_id),
  array['hk-peloton', 'hk-walk', 'hound-run'], 'The day has each run once');
select is((select done_mi from public.race_plan_workouts where id = :long_id), 4.59::numeric(6,2), 'Its miles count the Hound run once');

-- WHOOP writes its own copy of each, the same start and length and no miles;
-- 'zz-' sorts last, so Move's tie-break would pick WHOOP's.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app) values
  (:'bob', 'zz-whoop-peloton', 'Running', (:'today'::date + time '15:46') at time zone 'UTC', 'healthkit', 35, null, 'WHOOP'),
  (:'bob', 'zz-whoop-walk', 'Walking', (:'today'::date + time '13:17') at time zone 'UTC', 'healthkit', 19, null, 'WHOOP');
select ok(public.race_run_copy(:'bob', 'zz-whoop-peloton'), 'WHOOP''s copy of a Peloton run is a copy');
select ok(not public.race_run_copy(:'bob', 'hk-peloton'), 'The Peloton run, with its miles, isn''t, whatever Move picks');
select ok(public.race_run_copy(:'bob', 'zz-whoop-walk'), 'WHOOP''s copy of a watch walk is a copy');
select is((select done_mi from public.race_plan_workouts where id = :long_id), 4.59::numeric(6,2), 'The day''s miles are the same with WHOOP''s copies');

select tests.sign_in(:'bob');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.race_plan_linkable(:long_id)) e
           where e ->> 'source_id' = 'hk-copy'), 0, 'The copy isn''t offered to link');
reset role;

select * from finish();
