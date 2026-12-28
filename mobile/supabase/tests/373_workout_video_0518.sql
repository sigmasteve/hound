-- 0518: the workout share video's counts, and Admin's numbers.
select plan(8);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada') as ada \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'ada');
update public.profiles set is_admin = true where id = :'ada';
select (now() at time zone 'UTC')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('run') ->> 'id') as run \gset
select public.move_record_finish(:'run', 20, 2.1, 30, 3100, '[[40.0,-75.0],[40.01,-75.02]]', false, :'today');
select public.note_workout_video(:'run', 'auto', 'night', 'rain', array['time', 'pace', 'calories', 'temp'], true, 21400);
select public.note_workout_video(:'run', 'day', 'day', null, array['time'], false, 3000);
select public.note_workout_video(:'run', 'sunset', 'day', null, array['time'], true, 3000);
-- The still card still counts as before.
select public.note_workout_share(:'run', 'track', 'story', 'auto', 'night', null, array['time'], 'share');
reset role;

select is((select count(*)::int from public.workout_shares where user_id = :'ann' and picture = 'video'), 2, 'A video and a failed one count; an unknown sky doesn''t');
select is((select make_ms from public.workout_shares where user_id = :'ann' and picture = 'video' and action = 'share'), 21400, 'How long it took to make is kept');
select is((select shares from public.move_routes where session_id = :'run'), 2, 'A shared video counts on the route, a failed one doesn''t');

select tests.sign_in(:'bob');
set local role authenticated;
select public.note_workout_video(:'run', 'auto', 'day', null, array['time'], true, 1000);
reset role;
select is((select session_id from public.workout_shares where user_id = :'bob'), null, 'Someone else''s run isn''t linked');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_workout_share_overview() as o \gset
select is((:'o'::jsonb ->> 'videos_7d')::int, 2, 'Admin: videos shared this week');
select is((:'o'::jsonb ->> 'video_failed_7d')::int, 1, 'Admin: videos that failed');
select is((:'o'::jsonb ->> 'shares_7d')::int, 1, 'Admin: still shares leave the videos out');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok('select public.admin_workout_share_overview()', 'Admins only.');
reset role;

select * from finish();
