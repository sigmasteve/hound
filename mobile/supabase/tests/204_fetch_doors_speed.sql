-- 0327: Fetch Trail's speed is Admin's, and the dog doors count: a skip's
-- 150 m and a treat room's treats are allowed for, the doors are kept.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'utc')::date as today \gset

-- The speed reaches the phone, with the defaults.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.fetch_state(:'today') -> 'speed', '{"start": 9, "per100": 0.5, "max": 20}'::jsonb, 'The trail''s speed: 9 m/s, 0.5 faster every 100 m, 20 at the top');
select throws_ok($$select public.admin_set_fetch_config('{"speed_start": 8}'::jsonb)$$, 'Admins only.', 'Only an admin sets it');
reset role;

-- Admin changes it, within limits.
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok($$select public.admin_set_fetch_config('{"speed_start": 8, "speed_per100": 0.3, "speed_max": 16}'::jsonb)$$, 'Admin sets the speed');
select throws_ok($$select public.admin_set_fetch_config('{"speed_start": 30}'::jsonb)$$, 'The starting speed is 4 to 15 meters a second.', 'Not too fast to start');
select throws_ok($$select public.admin_set_fetch_config('{"speed_max": 7}'::jsonb)$$, 'The top speed is from the starting speed up to 22 meters a second.', 'The top speed is at least the start');
select throws_ok($$select public.admin_set_fetch_config('{"speed_per100": 5}'::jsonb)$$, 'Faster by 0 to 3 meters a second every 100 m.', 'Not too steep');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.fetch_state(:'today') -> 'speed', '{"start": 8, "per100": 0.3, "max": 16}'::jsonb, 'and the phone gets the new speed');

-- A 40-second run through a +150 m door and a treat room.
select public.fetch_run_start(:'today') as run \gset
reset role;
update public.fetch_runs set started_at = now() - interval '40 seconds' where id = :'run';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'run', 40 * 26 + 30 + 150, 40 * 13 + 30 + 150, 'fence', '{"skip": 1, "room": 1, "squirrel": 0, "caught": 0}'::jsonb) as f \gset
select is((:'f'::jsonb ->> 'meters')::int, 40 * 26 + 30 + 150, 'A skip''s 150 m count on top of the time');
select is((:'f'::jsonb ->> 'treats')::int, 40 * 13 + 30 + 150, 'and a treat room''s treats');
reset role;
select is((select crash from public.fetch_runs where id = :'run'), 'fence', 'A fence is a crash now');
select is((select doors from public.fetch_runs where id = :'run'), '{"skip": 1, "room": 1, "squirrel": 0, "caught": 0}'::jsonb, 'The doors are kept with the run');

-- Doors it couldn't have met don't count: one per 200 m the time allows.
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as run2 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '10 seconds' where id = :'run2';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'run2', 99999, 0, 'log', '{"skip": 20, "room": 0, "squirrel": 0, "caught": 0}'::jsonb) as f \gset
reset role;
select is((select doors ->> 'skip' from public.fetch_runs where id = :'run2')::int, 2, 'Twenty skips in 10 seconds count as two');
select is((:'f'::jsonb ->> 'meters')::int, 10 * 26 + 30 + 300, 'and the distance stays within what two skips allow');

-- Admin sees the doors.
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_fetch_overview() -> 'doors_7d' ->> 'skip')::int, 3, 'Admin: the +150 m doors this week');
reset role;

select * from finish();
