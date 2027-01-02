-- 0292: a ride (Cycling, Spin class) is scored by heart rate on its own
-- levels; with no heart rate it keeps the flat rate. Admin sets the levels
-- and sees the rides.
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
-- A time zone where it's about noon now, so the workouts below are today.
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

-- A 30-minute Peloton ride, synced through Health as "Cycling".
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during)
  values (:'ann', 'hk-ride', 'Cycling', now() - interval '2 hours', 'Apple Health', 30, 0);
select is((select activity from public.move_day_items(:'ann', :'today') where source_id = 'hk-ride'), 'cycling', 'It''s a ride');
select is(public.move_points_day(:'ann', :'today'), 30 * public.move_rate_of('cycling'),
  'With no heart rate yet: the flat rate, 30 × 195');

-- An easy recovery ride: 30 minutes 40 to 55 bpm above resting.
update public.workout_history set effort = '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"40": 10, "45": 10, "55": 10}}'
  where user_id = :'ann' and source_id = 'hk-ride';
select is(public.move_points_day(:'ann', :'today'), 30 * 100, 'An easy ride: 100 a minute, 3,000');

-- A hard class: 5 minutes warming up, 20 at 80+, 5 at 100+.
update public.workout_history set effort = '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"25": 5, "85": 20, "105": 5}}'
  where user_id = :'ann' and source_id = 'hk-ride';
select is(public.move_points_day(:'ann', :'today'), 5 * 50 + 20 * 200 + 5 * 240, 'A hard ride earns more: 5,450');

-- Minutes with no heart rate keep the rate (before 0548's average); walking minutes earn nothing more.
update public.move_config set hr_fill_from = null where id;
update public.workout_history set effort = '{"rest": 58, "walk": 3, "nohr": 2, "idle": {"60": 25}}'
  where user_id = :'ann' and source_id = 'hk-ride';
select is(public.move_points_day(:'ann', :'today'), 25 * 150 + 2 * public.move_rate_of('cycling'), 'No heart rate: the rate; walking: nothing more');

-- A spin class too, and on the cycling levels, not the "Other" ones.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort)
  values (:'ann', 'hk-spin', 'Spin class', now() - interval '1 hour', 'Apple Health', 10, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"65": 10}}');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'hk-spin'), 10 * 150, 'Spin class: 150 a minute at 65 above');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort)
  values (:'ann', 'hk-other', 'Workout', now() - interval '30 minutes', 'Apple Health', 10, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"65": 10}}');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'hk-other'), 10 * 120, 'A workout with no type keeps its own levels');

-- Move's list says it was scored by heart rate.
select tests.sign_in(:'ann');
set local role authenticated;
select is((select i -> 'effort' from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'hk-spin'),
  '{"hr": 10, "walk": 0, "rest": 58}'::jsonb, 'Move''s list shows how the ride was scored, and against what resting heart rate (0398)');
select throws_ok($$select public.admin_move_hr_overview()$$, 'Admins only.', 'Admin only');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok($$select public.admin_set_move_config('{"hr_cardio_bands": [{"from": 40, "per_min": 80}, {"from": 20, "per_min": 40}]}')$$,
  'Cycling heart-rate levels go up: each starts above the one before.', 'Levels must go up');
select public.admin_set_move_config('{"hr_cardio_bands": [{"from": 30, "per_min": 90}]}');
select is((select (r ->> 'rides_7d')::int * 10 + (r ->> 'by_hr_7d')::int from (select public.admin_move_hr_overview() r) x), 22,
  'Admin: 2 rides, both by heart rate');
reset role;
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'hk-spin'), 10 * 90, 'New levels apply');

select * from finish();
