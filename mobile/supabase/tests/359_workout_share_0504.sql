-- 0504: the workout share card's counts, and Admin's numbers.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada') as ada \gset
select tests.new_user('Bot') as bot \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'ada', :'bot');
update public.profiles set is_admin = true where id = :'ada';
update public.profiles set is_test = true where id = :'bot';
select (now() at time zone 'UTC')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('run') ->> 'id') as run \gset
select public.move_record_finish(:'run', 20, 2.1, 30, 3100, '[[40.0,-75.0],[40.01,-75.02]]', false, :'today');
select public.note_workout_share(:'run', 'track', 'story', 'auto', 'night', null, array['time', 'pace', 'calories', 'temp'], 'share');
select public.note_workout_share(:'run', 'sticker', 'story', 'dawn', 'dawn', 'snow', array['time', 'bogus', 'pace', 'laps', 'steps', 'climb'], 'copy');
select public.note_workout_share(:'run', 'nonsense', 'story', 'auto', null, null, array['time'], 'share');
reset role;

select is((select count(*)::int from public.workout_shares where user_id = :'ann'), 2, 'A share and a copy count; an unknown picture doesn''t');
select is((select metrics from public.workout_shares where user_id = :'ann' and action = 'copy'), array['time', 'pace', 'laps']::text[], 'Unknown metrics are dropped, four at most kept');
select is((select shares from public.move_routes where session_id = :'run'), 1, 'A share also counts on the route; a sticker copy doesn''t');

-- Bob can't count a share on Ann's run.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_workout_share(:'run', 'photo', 'post', 'auto', 'day', 'rain', array['time'], 'share');
reset role;
select is((select session_id from public.workout_shares where user_id = :'bob'), null, 'Someone else''s run isn''t linked');
select is((select shares from public.move_routes where session_id = :'run'), 1, 'and doesn''t count on its route');

-- A test account is left out of Admin's numbers.
select tests.sign_in(:'bot');
set local role authenticated;
select public.note_workout_share(null, 'track', 'square', 'auto', 'day', null, array['time'], 'share');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_workout_share_overview() as o \gset
select is((:'o'::jsonb ->> 'people_7d')::int, 2, 'Admin: people who shared this week (Ann and Bob, not the test account)');
select is((:'o'::jsonb ->> 'copies_7d')::int, 1, 'Admin: sticker copies');
select is((:'o'::jsonb -> 'pictures' ->> 'track')::int, 1, 'Admin: by picture');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok('select public.admin_workout_share_overview()', 'Admins only.');
reset role;

select * from finish();
