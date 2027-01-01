-- 0547: saying what an "Other" workout was: the name and kind are yours, the
-- points never move, and the strength goal counts one you call strength.
select plan(24);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Bot') as bot \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set is_test = true where id = :'bot';
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id in (:'ann', :'bob', :'bot');
select (now() at time zone :'tz')::date as today \gset
select date_trunc('week', :'today'::date)::date as monday \gset

insert into public.workout_history (user_id, source_id, name, occurred_at, source, app, duration_min, steps_during, effort) values
  (:'ann', 'dig', 'Other', now() - interval '3 hours', 'apple_health', 'Apple Watch', 111, 0, '{"rest": 53, "walk": 0, "nohr": 1, "idle": {"50": 60, "70": 50}}'),
  (:'ann', 'yoga', 'Yoga', now() - interval '5 hours', 'apple_health', 'Apple Watch', 20, 0, null),
  (:'bot', 'bo', 'Other', now() - interval '3 hours', 'apple_health', 'Apple Watch', 30, 0, null);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, logged_min)
  values (:'ann', 'hand', 'Other', now() - interval '6 hours', 'manual', 20, 20);

select public.move_points_day(:'ann', :'today') as before \gset
select is(public.move_strength_days(:'ann', :'monday'), 0, 'An Other isn''t a strength day');

select tests.sign_in(:'ann');
set local role authenticated;
select i as row0 from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'dig' \gset
select is((:'row0'::jsonb ->> 'can_label')::boolean, true, 'Move can ask about it');
select is((select bool_or((i ->> 'can_label')::boolean) from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' <> 'dig'), false, 'Not about yoga, or one logged by hand');
select lives_ok($$select public.workout_label_set('dig', E'  Digging my \n bunker ', 'strength')$$, 'Name it and pick a kind');
select i as row1 from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'dig' \gset
select is(:'row1'::jsonb ->> 'label', 'Digging my bunker', 'Its name, tidied');
select is(:'row1'::jsonb ->> 'activity', 'strength_light', 'Listed as strength');
select is(:'row1'::jsonb ->> 'pts', :'row0'::jsonb ->> 'pts', 'The same points');
select is(:'row1'::jsonb -> 'effort', :'row0'::jsonb -> 'effort', 'Still by heart rate');
select is(public.my_move(:'today') -> 'labels' -> 0, '{"name": "Digging my bunker", "kind": "strength"}'::jsonb, 'Offered again next time');
select throws_ok($$select public.workout_label_set('yoga', 'Hot yoga', null)$$, 'Hound already knows what that one was.');
select throws_ok($$select public.workout_label_set('hand', 'Chores', null)$$, 'Hound already knows what that one was.');
select throws_ok($$select public.workout_label_set('dig', 'x', 'bogus')$$, 'Pick a kind from the list.');
reset role;
select is(public.move_points_day(:'ann', :'today'), :'before'::int, 'The day''s points didn''t move');
select is(public.move_strength_days(:'ann', :'monday'), 1, 'It counts toward the strength goal');

-- Health syncs again: the name and kind stay.
update public.workout_history set name = 'Workout', effort = '{"rest": 53, "walk": 0, "nohr": 0, "idle": {"50": 60, "70": 51}}' where user_id = :'ann' and source_id = 'dig';
update public.workout_history set name = 'Other' where user_id = :'ann' and source_id = 'dig';
select is((select activity from public.move_day_items(:'ann', :'today') where source_id = 'dig'), 'strength_light', 'A sync doesn''t undo it');

-- A kind with its own higher rate or levels doesn't raise it.
update public.workout_labels set kind = 'cross' where user_id = :'ann';
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'dig'), public.move_effort_pts('{"rest": 53, "walk": 0, "nohr": 0, "idle": {"50": 60, "70": 51}}'::jsonb, 100), 'Cross training doesn''t take the higher ride levels');

-- On a race plan, calling it strength ticks the week's strength day.
select tests.sign_in(:'ann');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date, 'weeks', 2, 'run_days', '[1,3,5]'::jsonb, 'long_day', 5),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date, 'kind', 'strength', 'title', 'Strength', 'miles', 0),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', '5K', 'miles', 3.1))) is not null as made \gset
reset role;
update public.race_plan_workouts set done_at = null, done_on = null, done_source = null where done_at is not null;
select tests.sign_in(:'ann');
set local role authenticated;
select public.workout_label_set('dig', 'Digging', 'cross');
reset role;
select is((select done_on from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'strength'), :'today'::date, 'The plan''s strength day is ticked');

-- Someone else's workout, and someone signed out.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.workout_label_set('dig', 'Mine', null)$$, 'That workout isn''t yours.');
select throws_ok($$select public.admin_workout_labels_overview()$$, 'Admins only.');
select throws_ok($$select * from public.workout_labels$$, '42501');
reset role;

select tests.sign_in(:'bot');
set local role authenticated;
select public.workout_label_set('bo', 'Robot', 'hiit');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_workout_labels_overview() as o \gset
select is(:'o'::jsonb - 'kinds', '{"tried": 1, "people_7d": 1, "others_7d": 1, "others_people_7d": 1, "named_7d": 1, "total": 1, "typed": 1, "again": 0}'::jsonb, 'Admin: Ann''s one, not the test account''s');
select is(:'o'::jsonb -> 'kinds', '{"cross": 1}'::jsonb, 'Admin: by kind');
reset role;

-- Take it off again.
select tests.sign_in(:'ann');
set local role authenticated;
select public.workout_label_set('dig', ' ', null);
select is((select i ->> 'label' from jsonb_array_elements(public.my_move(:'today') -> 'items') i where i ->> 'source_id' = 'dig'), null, 'Blank takes it off');
reset role;
select is((select activity from public.move_day_items(:'ann', :'today') where source_id = 'dig'), 'other', 'Back to Other');

select * from finish();
