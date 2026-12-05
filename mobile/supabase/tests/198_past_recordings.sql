-- 0321: past recordings (newest first, paged), shares, and Admin's numbers.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada') as ada \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'ada');
update public.profiles set is_admin = true where id = :'ada';
select (now() at time zone 'UTC')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('walk') ->> 'id') as walk \gset
select public.move_record_finish(:'walk', 6, 0.35, 10, 702, '[[40.0,-75.0],[40.001,-75.002]]', true, :'today');
select (public.move_record_start('run') ->> 'id') as run \gset
select public.move_record_finish(:'run', 20, 2.1, 30, 3100, '[[40.0,-75.0],[40.01,-75.02]]', false, :'today');
reset role;
-- The walk was yesterday, the run this morning.
update public.move_sessions set started_at = now() - interval '1 day', finished_at = now() - interval '1 day' + interval '6 minutes' where id = :'walk';
update public.move_sessions set started_at = now() - interval '2 hours' where id = :'run';

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_past_recordings() as r \gset
select is(jsonb_array_length(:'r'::jsonb), 2, 'Every recording, today''s and before');
select is(:'r'::jsonb -> 0 ->> 'kind', 'run', 'Newest first');
select is(:'r'::jsonb -> 1 ->> 'kind', 'walk', 'Then yesterday''s walk');
select is(jsonb_array_length(:'r'::jsonb -> 1 -> 'points'), 2, 'With its route');
select is(jsonb_array_length(public.my_past_recordings((:'r'::jsonb -> 0 ->> 'started_at')::timestamptz, 20)), 1, 'The next page starts after the last one shown');
select public.note_recording_share(:'walk');

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.my_past_recordings()), 0, 'Only your own');
select public.note_recording_share(:'walk');
reset role;
select is((select shares from public.move_routes where session_id = :'walk'), 1, 'A share counts once, and only the owner''s');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_record_reps_overview() -> 'record' as o \gset
select is((:'o'::jsonb ->> 'shared_7d')::int, 1, 'Admin: routes shared this week');
select is((:'o'::jsonb ->> 'past_people_7d')::int, 2, 'Admin: people who looked back (Ann and Bob)');
reset role;

select * from finish();
