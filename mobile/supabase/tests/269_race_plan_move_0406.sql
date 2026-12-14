-- 0406: move a race plan's day within its week; onto a day with a workout
-- they swap; not into the past, another week, or a day already done.
select plan(11);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'ann';
select (now() at time zone 'Etc/UTC')::date as today \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date, 'weeks', 2, 'run_days', '[1,3,5]'::jsonb, 'long_day', 5),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date + 1, 'kind', 'easy', 'title', 'Easy', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 3, 'kind', 'long', 'title', 'Long', 'miles', 4),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', '5K', 'miles', 3.1))) is not null as made \gset
reset role;
select w.id as easy_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'easy' \gset
select w.id as long_id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'long' \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is((select (e ->> 'day')::date from jsonb_array_elements(public.race_plan_move(:easy_id, :'today'::date + 2) -> 'workouts') e where (e ->> 'id')::bigint = :easy_id),
  :'today'::date + 2, 'The easy run moves to a free day');
select is((select array[(e ->> 'day')::date, (e ->> 'moved_from')::date] from jsonb_array_elements(public.race_plan_move(:easy_id, :'today'::date + 3) -> 'workouts') e where (e ->> 'id')::bigint = :long_id),
  array[:'today'::date + 2, :'today'::date + 3], 'Onto the long run''s day they swap');
select throws_ok(format('select public.race_plan_move(%s, %L)', :long_id, :'today'::date - 1), 'Pick today or a day after.');
select throws_ok(format('select public.race_plan_move(%s, %L)', :long_id, :'today'::date + 8), 'Keep it in the same week. Away longer? Pause the plan.');
reset role;
update public.race_plan_workouts set done_at = now(), done_on = :'today'::date where id = :easy_id;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.race_plan_move(%s, %L)', :easy_id, :'today'::date + 4), 'That one''s done already.');
select throws_ok(format('select public.race_plan_move(%s, %L)', :long_id, :'today'::date + 3), 'That day''s workout is done already.');
reset role;

-- Link: Bob's 1.5 mi run is short of his 2 mi easy run (80% is 1.6), so it
-- didn't tick it; he links it.
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'bob';
select tests.sign_in(:'bob');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date, 'weeks', 2, 'run_days', '[1,3,5]'::jsonb, 'long_day', 5),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date, 'kind', 'easy', 'title', 'Easy', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', '5K', 'miles', 3.1))) is not null as made2 \gset
reset role;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'bob', 'w-short', 'Outdoor Run', now(), 'healthkit', 16, 1.5),
         (:'bob', 'w-ride', 'Outdoor Cycling', now(), 'healthkit', 30, 8);
select w.id as bob_easy from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'bob' and w.kind = 'easy' \gset
select w.id as bob_race from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'bob' and w.kind = 'race' \gset
select is((select done_at from public.race_plan_workouts where id = :bob_easy), null, 'The short run didn''t tick it by itself');
select tests.sign_in(:'bob');
set local role authenticated;
select is((select array_agg(e ->> 'source_id') from jsonb_array_elements(public.race_plan_linkable(:bob_easy)) e), array['w-short'], 'It''s there to link (the ride isn''t)');
select throws_ok(format('select public.race_plan_link(%s, %L)', :bob_easy, 'w-ride'), 'Pick a walk, run or hike.');
select is((select (e ->> 'done_mi')::numeric from jsonb_array_elements(public.race_plan_link(:bob_easy, 'w-short') -> 'workouts') e where (e ->> 'id')::bigint = :bob_easy), 1.5, 'Linked: the day is done with its miles');
select throws_ok(format('select public.race_plan_link(%s, %L)', :bob_race, 'w-short'), 'That run was in another week.');
reset role;

select * from finish();
