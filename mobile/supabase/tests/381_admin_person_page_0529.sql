-- 0529: a person's page in pills, and People → Growth → Stopped coming.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bo') as bo \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set is_test = true where id = :'tess';
update public.profiles set time_zone = 'America/New_York', last_active_at = null
 where id in (:'ann', :'bo', :'cy', :'tess');
select (now() at time zone 'America/New_York')::date as today \gset

-- Ann: Fetch Trail today and 3 days ago, a workout, a Hound streak day.
insert into public.fetch_runs (user_id, day) values (:'ann', :'today'), (:'ann', :'today'::date - 3);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'ann', 'w1', 'Running', now() - interval '2 hours', 'healthkit', 30, 3.1);
insert into public.move_board_totals (user_id, day, total) values (:'ann', :'today', 8000), (:'ann', :'today'::date - 2, 4000);
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bo', 'accepted');

-- Opens: Bo came on 4 days 2-3 weeks ago and not since; Cy came on 4 days and
-- yesterday too; Tess (a test account) like Bo.
insert into public.app_time_days (user_id, day, secs, visits)
select u, :'today'::date - d, 60, 1
  from unnest(array[:'bo', :'cy', :'tess']::uuid[]) u, unnest(array[12, 14, 16, 18]) d;
insert into public.app_time_days (user_id, day, secs, visits) values (:'cy', :'today'::date - 1, 60, 1);

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.admin_person_page(%L)', :'bo'), 'Admins only', 'A person''s page is for admins');
select throws_ok('select public.admin_stopped_coming()', 'Admins only', 'Stopped coming is for admins');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_person_page(:'ann') as o \gset
select public.admin_stopped_coming() as s \gset
select public.admin_games_glance() as glance \gset
reset role;

select is((:'o'::jsonb -> 'summary' ->> 'move_week')::int, 12000, 'Summary: the week''s Move points');
select is(jsonb_array_length(:'o'::jsonb -> 'summary' -> 'week'), 7, 'The Hound streak''s last 7 days');
select is(:'o'::jsonb -> 'summary' -> 'week' -> 6 ->> 'how', 'game', 'Today kept by a game (the Fetch Trail run)');
select is(:'o'::jsonb -> 'games' -> 'plays' -> 0 ->> 'game', 'fetch_trail', 'Games: Fetch Trail');
select is((:'o'::jsonb -> 'games' -> 'plays' -> 0 ->> 'days')::int, 2, 'On two days');
select is((:'o'::jsonb -> 'games' -> 'plays' -> 0 ->> 'week')::int, 2, 'Both this week');
select is(:'o'::jsonb -> 'moving' -> 'workouts' -> 0 ->> 'name', 'Running', 'Moving: the latest workout');
select is((:'o'::jsonb -> 'friends' ->> 'real')::int, 1, 'Friends: one real friend');
select is((:'s'::jsonb ->> 'count')::int, 1, 'One stopped coming (Cy came back, the test account is left out)');
select is(:'s'::jsonb -> 'people' -> 0 ->> 'id', :'bo', 'It''s Bo');
select is((:'s'::jsonb -> 'people' -> 0 ->> 'days_before')::int, 4, 'Bo opened Hound on 4 days before going quiet');
select ok(jsonb_array_length(:'glance'::jsonb -> 'games') > 0, 'At a glance still reads over the shared list');

select * from finish();
