-- 0317: recording a walk, run, hike or ride, and counting reps.
select plan(26);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'boss');
select (now() at time zone 'UTC')::date as today \gset

-- A 40-minute walk: 2.1 miles, 4,200 steps, the route.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.move_record_start('swim')$q$, 'A walk, run, hike or ride.', 'Walks, runs, hikes and rides');
select (public.move_record_start('walk') ->> 'id') as walk \gset
-- Counting reps halfway round leaves the walk open.
select (public.move_session_start('strength', 'reps') ->> 'id') as reps \gset
reset role;
select is((select cancelled from public.move_sessions where id = :'walk'), false, 'A strength log doesn''t close the walk');
update public.move_sessions set started_at = now() - interval '40 minutes' where id = :'walk';
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.move_record_finish(%L, 40, 2.1, 0, 4200, '[]', false, %L)$q$, :'walk', :'today'), 'That recording isn''t yours.', 'Only yours to finish');
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_finish(:'walk', 38, 2.1, 30, 4200, '[[40.0,-75.0],[40.001,-75.002],[40.002,-75.004]]', true, :'today')) as w \gset
select is((:'w'::jsonb ->> 'distance_mi')::numeric, 2.1, 'Its miles');
select is((:'w'::jsonb ->> 'minutes')::int, 38, 'Its moving minutes (pauses left out)');
select is((:'w'::jsonb ->> 'pts')::int, 4200, 'A walk''s Move points are its steps');
select throws_ok(format($q$select public.move_record_finish(%L, 40, 2.1, 0, 4200, '[]', false, %L)$q$, :'walk', :'today'), 'That recording is closed.', 'Saved once');
reset role;
select is((select name from public.workout_history where source_id = 'hound:' || :'walk'), 'Walking', 'Saved as a Hound walk');
select is((select move_activity from public.workout_history where source_id = 'hound:' || :'walk'), 'steps', '... which earns nothing on top of its steps');
select is((select distance_mi from public.workout_history where source_id = 'hound:' || :'walk'), 2.10, '... with its miles');
select is((select jsonb_array_length(points) from public.move_routes where session_id = :'walk'), 3, 'The route is kept');
select is((select health_saved from public.move_routes where session_id = :'walk'), true, '... and that it went to Health');

-- A GPS jump can't make a walk faster than 6 mph.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('hike') ->> 'id') as hike \gset
reset role;
update public.move_sessions set started_at = now() - interval '30 minutes' where id = :'hike';
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.move_record_finish(:'hike', 30, 9.5, 400, 5000, '[]', false, :'today') ->> 'distance_mi')::numeric, 3.00, 'Capped at 6 mph: 3 miles in 30 minutes');

-- A ride earns Cycling's rate.
select (public.move_record_start('ride') ->> 'id') as ride \gset
reset role;
update public.move_sessions set started_at = now() - interval '20 minutes' where id = :'ride';
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.move_record_finish(:'ride', 20, 5.2, 120, null, '[]', false, :'today') ->> 'pts')::int, 20 * 195, 'A 20-minute ride: 20 × 195');

-- A ride across midnight keeps its points, on the day it started (0329).
-- Ann is put in the time zone whose midnight was this past hour, so the
-- ride started 10 minutes before it is never over 12 hours old, whatever
-- time the tests run. It starts at least 21 minutes ago, so its 20 minutes
-- fit even when midnight there was only a few minutes back (it failed at
-- 15:08 UTC, Dec 2026).
select (public.move_record_start('ride') ->> 'id') as ride2 \gset
reset role;
select case when h = 0 then 'Etc/GMT' when h <= 12 then 'Etc/GMT+' || h else 'Etc/GMT-' || (24 - h) end as mtz
  from (select extract(hour from now() at time zone 'UTC')::int as h) z \gset
update public.profiles set time_zone = :'mtz' where id = :'ann';
update public.move_sessions set started_at = least((date_trunc('day', now() at time zone :'mtz') - interval '10 minutes') at time zone :'mtz', now() - interval '21 minutes') where id = :'ride2';
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.move_record_finish(:'ride2', 20, 5.2, 120, null, '[]', false, (now() at time zone :'mtz')::date) ->> 'pts')::int, 20 * 195, 'A ride started before midnight: still 20 × 195');
reset role;
update public.profiles set time_zone = 'UTC' where id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;

-- Starting a new recording closes one left open.
select (public.move_record_start('run') ->> 'id') as run1 \gset
select (public.move_record_start('run') ->> 'id') as run2 \gset
reset role;
select is((select cancelled from public.move_sessions where id = :'run1'), true, 'One recording at a time');

-- Counted reps.
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($q$select public.note_rep_counts(%L, '[{"exercise":"Push-ups","method":"camera","reps":15,"adjusted":0},{"exercise":"Push-ups","method":"camera","reps":12,"adjusted":-1},{"exercise":"Curls","method":"guess","reps":9}]')$q$, :'reps'), 'Notes how the sets were counted');
select public.note_rep_event('model_failed', 'no network');
select public.note_rep_event('model_failed', 'again');
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.note_rep_counts(%L, '[]')$q$, :'reps'), 'That session isn''t yours.', 'Only your own session');
reset role;
select is((select count(*)::int from public.rep_counts where user_id = :'ann'), 2, 'Two sets kept; an unknown method isn''t');
select is((select count(*)::int from public.rep_events where user_id = :'ann'), 1, 'An event once a day');

-- The pose model's address, and Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select ok((public.my_rep_config() ->> 'pose_model_url') like 'https://%', 'The phone reads where the pose model is');
select throws_ok($q$select public.admin_record_reps_overview()$q$, 'Admins only.', 'Admin''s numbers are Admin''s');
select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok($q$select public.admin_set_rep_config('http://x', null)$q$, 'The model needs an https address.', 'An https model address');
select (public.admin_record_reps_overview()) as o \gset
select is((:'o'::jsonb -> 'record' ->> 'people_7d')::int, 1, 'One person recorded this week');
select is((:'o'::jsonb -> 'record' -> 'by_kind' -> 'walk' ->> 'miles')::numeric, 2.1, '... 2.1 miles walking');
select is((:'o'::jsonb -> 'reps' ->> 'camera_sets_7d')::int, 2, 'Two sets counted by the camera');
reset role;

select * from finish();
