-- 0293: one session recorded by two apps counts once; Peloton's Cross
-- Training is its own activity, scored by heart rate on the ride levels.
select plan(11);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
-- A time zone where it's about noon now, so the workouts below are today.
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

-- Steve's morning: one hour, from Peloton and from WHOOP, before the phone
-- has sent heart rate.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during, app) values
  (:'ann', 'hk-peloton', 'Cross Training', now() - interval '3 hours', 'Apple Health', 60, 1965, 'Peloton'),
  (:'ann', 'hk-whoop', 'Functional Strength Training', now() - interval '3 hours' + interval '20 seconds', 'Apple Health', 60, 1965, 'WHOOP');
select is((select activity from public.move_day_items(:'ann', :'today') where source_id = 'hk-peloton'), 'cross_training',
  'Cross Training is its own activity, not "Strength, hard"');
select is((select count(*)::int from public.move_day_items(:'ann', :'today') where kind = 'dup'), 1, 'One of the two is counted once');
select is(public.move_points_day(:'ann', :'today'), 60 * 100 - 1965,
  'With no heart rate yet: the lower rate counts (WHOOP''s strength, 100 a minute), not both');

-- The phone sends the heart-rate summary: the hour at 70 to 80 above resting.
update public.workout_history set effort = '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"70": 30, "75": 30}}'
  where user_id = :'ann' and source_id in ('hk-peloton', 'hk-whoop');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-peloton'), 'device', 'Now Peloton''s counts: it''s measured');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-whoop'), 'dup', 'and WHOOP''s is counted once');
select is(public.move_points_day(:'ann', :'today'), 60 * 150, 'One hour on the ride levels: 9,000, not 12,270');

-- Move's list says which app, and what it was counted as.
select tests.sign_in(:'ann');
set local role authenticated;
select is((select i ->> 'app' from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'hk-peloton'), 'Peloton', 'The app shows');
select is((select i ->> 'counted_as' from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'hk-whoop'), 'Peloton',
  'The duplicate says it''s counted as Peloton''s');
select throws_ok($$select public.admin_move_dups_overview()$$, 'Admins only.', 'Admin only');
reset role;

-- A short workout inside a long one isn't a duplicate (a 10-minute core
-- set during a 60-minute ride covers only a sixth of the ride).
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app)
  values (:'ann', 'hk-core', 'Core Training', now() - interval '2 hours 40 minutes', 'Apple Health', 10, 'Fitness');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-core'), 'device', 'A 10-minute set inside the hour still counts');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_move_dups_overview() ->> 'dups_7d')::int, 1, 'Admin: one counted once this week');
reset role;

select * from finish();
