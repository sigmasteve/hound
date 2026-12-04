-- 0315: Breathless minutes. Turning it on and off, the goal and how the
-- max is worked out, the phone's days (kept in range, 120 days back since 0316,
-- yesterday sent again), reading them back, Admin, and the welcome
-- wizard's new checkbox.
select plan(18);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select (now() at time zone 'America/New_York')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_breathless(:'today') -> 'prefs', 'null'::jsonb, 'Not set up yet');
select is(public.set_breathless(true) -> 'prefs', '{"enabled": true, "goal": 10, "max_mode": "watch", "age": null, "max_bpm": null}'::jsonb,
  'Turned on: 10 a day, the max from the watch');
select throws_ok($q$select public.set_breathless(true, 200)$q$, 'A goal is 1 to 120 minutes a day.', 'A sensible goal');
select throws_ok($q$select public.set_breathless(true, null, 'guess')$q$, 'Your max comes from your watch or your age.', 'Watch or age');
select throws_ok($q$select public.set_breathless(true, null, 'age', 9)$q$, 'An age from 13 to 100.', 'A real age');
select is(public.set_breathless(null, 15, 'age', 50) -> 'prefs' -> 'goal', '15'::jsonb, 'A new goal, the rest kept');

select public.record_breathless(jsonb_build_array(
  jsonb_build_object('day', :'today', 'minutes', 7, 'zone', 133, 'max', 178, 'stretches', '[{"start":"06:42","min":5},{"start":"12:18","min":2}]'::jsonb),
  jsonb_build_object('day', (:'today'::date - 1), 'minutes', 12, 'zone', 133, 'max', 178),
  jsonb_build_object('day', (:'today'::date - 200), 'minutes', 50, 'zone', 133, 'max', 178),
  jsonb_build_object('day', (:'today'::date - 2), 'minutes', 99999, 'zone', 140, 'max', 0),
  jsonb_build_object('day', (:'today'::date - 3), 'minutes', 30, 'zone', 0, 'max', 0)));
select is(jsonb_array_length(public.my_breathless(:'today') -> 'days'), 4, 'Four recent days kept; 200 days ago isn''t taken');
select is(public.my_breathless(:'today') -> 'days' -> 3 -> 'minutes', '7'::jsonb, 'Today: 7');
select is(public.my_breathless(:'today') -> 'days' -> 3 -> 'stretches' -> 0 ->> 'start', '06:42', '... and when');
select is(public.my_breathless(:'today') -> 'days' -> 1 -> 'minutes', '1440'::jsonb, 'Minutes kept to a day');
select is(public.my_breathless(:'today') -> 'days' -> 0 -> 'minutes', '0'::jsonb, 'No heart rate: no zone, no minutes');
select is(public.my_breathless(:'today') -> 'prefs' -> 'max_bpm', '178'::jsonb, 'The max used is kept');
select public.record_breathless(jsonb_build_array(jsonb_build_object('day', :'today', 'minutes', 11, 'zone', 133, 'max', 178)));
select is(public.my_breathless(:'today') -> 'days' -> 3 -> 'minutes', '11'::jsonb, 'The day is sent again as it grows');
select throws_ok(format($q$select public.record_breathless(%L)$q$, (select jsonb_agg(jsonb_build_object('day', :'today', 'minutes', 1)) from generate_series(1, 32))),
  'Up to 31 days at a time.', 'At most 31 days at a time (0316)');
select is(public.set_breathless(false) -> 'prefs' -> 'enabled', 'false'::jsonb, 'Turned off');
select public.set_breathless(true);
select public.save_hound_uses(array['steps', 'breathless']);
reset role;
select is((select hound_uses from public.profiles where id = :'ann'), array['breathless', 'steps'], 'Breathless is a use you can tick');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_breathless_overview()$q$, 'not authorized', 'Admins only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_breathless_overview() - 'avg_minutes_7d' - 'median_zone_7d',
  '{"on": 1, "off": 0, "ever_on": 1, "by_age": 1, "with_data_7d": 1, "any_minutes_7d": 1, "days_7d": 3, "days_at_goal_7d": 1, "people_at_goal_7d": 1}'::jsonb,
  'Admin: who has it on, who sent heart rate, days at the goal (15)');
reset role;
