-- 0442: more than one run on a training day. Two runs that are short alone add
-- up for their own day; Link takes several and adds to a done day; Unlink takes
-- one off (and Hound leaves it be); a run that ticked a later day early moves
-- back when its own day's runs add up.
select plan(14);

select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'bob';
select (now() at time zone 'Etc/UTC')::date as today \gset

select tests.sign_in(:'bob');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date - 3, 'weeks', 2,
    'run_days', '[1,3,4,5]'::jsonb, 'long_day', 1, 'style', 'run', 'level', 'some', 'base_from', 'health'),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date, 'kind', 'long', 'title', 'Long 6', 'miles', 6),
    jsonb_build_object('day', :'today'::date + 1, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 2, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', 'The race', 'miles', 3.1)
  )) is not null as made \gset
reset role;

select w.id as long_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
  where p.user_id = :'bob' and w.day = :'today'::date \gset
select w.id as easy_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
  where p.user_id = :'bob' and w.day = :'today'::date + 1 \gset
select w.id as next_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
  where p.user_id = :'bob' and w.day = :'today'::date + 2 \gset

-- The long run in two: 3 in the morning, 3.2 in the evening.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'bob', 'w-am', 'Outdoor Run', (:'today'::date + time '06:00') at time zone 'UTC', 'healthkit', 30, 3.0);
select is((select done_at is null from public.race_plan_workouts where id = :long_id), true, 'One half of the long run ticks nothing');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'bob', 'w-pm', 'Outdoor Run', (:'today'::date + time '07:00') at time zone 'UTC', 'healthkit', 32, 3.2);
select is((select done_mi from public.race_plan_workouts where id = :long_id), 6.20::numeric(6,2), 'Both halves add up: the long run is done with 6.2 mi');
select is((select count(*)::int from public.race_plan_day_runs where workout_id = :long_id), 2, 'Both runs are on the day');

-- Two short walks today (the long run has the day): link both to tomorrow's easy run.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'bob', 'w-walk1', 'Outdoor Walk', (:'today'::date + time '08:00') at time zone 'UTC', 'healthkit', 12, 0.6),
  (:'bob', 'w-walk2', 'Outdoor Walk', (:'today'::date + time '09:00') at time zone 'UTC', 'healthkit', 10, 0.5);
select is((select done_at is null from public.race_plan_workouts where id = :easy_id), true, 'Walks on a day that''s done don''t tick another by themselves');

select tests.sign_in(:'bob');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.race_plan_linkable(:easy_id))), 2, 'The two walks are there to link (the long run''s aren''t)');
select is((select (e ->> 'done_mi')::numeric from jsonb_array_elements(public.race_plan_link_runs(:easy_id, array['w-walk1', 'w-walk2']) -> 'workouts') e
           where (e ->> 'id')::bigint = :easy_id), 1.10, 'Linked together: the day is done with both walks'' miles');
select is((select jsonb_array_length(e -> 'runs') from jsonb_array_elements(public.race_plan_state() -> 'workouts') e
           where (e ->> 'id')::bigint = :easy_id), 2, 'The day lists its two runs');
reset role;

-- One more onto the done day.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'bob', 'w-extra', 'Outdoor Walk', (:'today'::date + time '10:00') at time zone 'UTC', 'healthkit', 8, 0.4);
select tests.sign_in(:'bob');
set local role authenticated;
select is((select (e ->> 'done_mi')::numeric from jsonb_array_elements(public.race_plan_link(:easy_id, 'w-extra') -> 'workouts') e
           where (e ->> 'id')::bigint = :easy_id), 1.50, 'A done day takes another run');
select throws_ok(format('select public.race_plan_link_runs(%s, array[%L])', :next_id, 'w-am'),
  'That run is on another day already. Unlink it there first.');
select throws_ok(format('select public.race_plan_mark(%s, true, 6, 60)', :long_id),
  'That day has runs on it. Unlink them first, or link another.');

-- Off again, all three: the day isn't done, and reading the plan doesn't put them back.
select public.race_plan_unlink(:easy_id, 'w-extra') is not null as u1 \gset
select public.race_plan_unlink(:easy_id, 'w-walk1') is not null as u2 \gset
select public.race_plan_unlink(:easy_id, 'w-walk2') is not null as u3 \gset
select is((select (e ->> 'done')::boolean from jsonb_array_elements(public.race_plan_state() -> 'workouts') e
           where (e ->> 'id')::bigint = :easy_id), false, 'Unlinked: the day is open again, and stays open');
reset role;
select is((select n from public.race_plan_notes where user_id = :'bob' and action = 'unlink'), 3, 'Unlinks are counted for Admin');

-- Amy runs 2.5 today, which ticks tomorrow's easy run early (today's is a
-- long run); then 2.6 more: today's runs add up, and tomorrow's is open again.
select tests.new_user('Amy') as amy \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'amy';
select tests.sign_in(:'amy');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date - 3, 'weeks', 2,
    'run_days', '[1,3,4,5]'::jsonb, 'long_day', 1, 'style', 'run', 'level', 'some', 'base_from', 'health'),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date, 'kind', 'long', 'title', 'Long 5', 'miles', 5),
    jsonb_build_object('day', :'today'::date + 1, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', 'The race', 'miles', 3.1)
  )) is not null as made2 \gset
reset role;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'amy', 'a-1', 'Running', now(), 'hound', 25, 2.5);
select is((select done_source from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'amy' and w.day = :'today'::date + 1), 'a-1', 'The first run ticks tomorrow''s run early');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'amy', 'a-2', 'Running', now() + interval '1 second', 'hound', 26, 2.6);
select results_eq(
  format($q$select w.day = %L::date, w.done_at is not null, w.done_mi from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = %L and w.kind <> 'race' order by w.day$q$, :'today', :'amy'),
  $q$values (true, true, 5.10::numeric(6,2)), (false, false, null::numeric(6,2))$q$,
  'Both runs make today''s long run, and tomorrow''s is open again');

select * from finish();
