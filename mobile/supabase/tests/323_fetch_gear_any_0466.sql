-- 0466: Fetch Trail's Spring paws and Treat magnet also come from every
-- 5,000 Move points (steps included), and a run's steps count as cardio.
select plan(8);

select tests.new_user('Rae') as rae \gset
update public.profiles set time_zone = 'UTC' where id = :'rae';
select (now() at time zone 'utc')::date as today \gset

-- A day of walking: 14,950 steps, no workouts.
insert into public.daily_step_totals (user_id, day, steps) values (:'rae', :'today', 14950);
select is((public.fetch_gear(:'rae', :'today') -> 'jump' ->> 'earned')::int, 2, 'Steps alone: 2 Spring paws (14,950 / 5,000)');
select is((public.fetch_gear(:'rae', :'today') -> 'magnet' ->> 'earned')::int, 2, 'and 2 Treat magnets');
select is((public.fetch_gear(:'rae', :'today') -> 'per' ->> 'any')::int, 5000, 'The screen gets the rate');

-- A 45-minute run with 6,500 steps: 0 Move points of its own, but cardio.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during)
values (:'rae', 'run-1', 'Running', now(), 'healthkit', 45, 6500);
select is((public.fetch_gear(:'rae', :'today') ->> 'cardio')::int, 6500, 'The run''s steps count as its cardio');
select is((public.fetch_gear(:'rae', :'today') -> 'magnet' ->> 'earned')::int, 5, 'Treat magnets: 6 from the run + 2 from Move points, capped at 5');
select is((public.fetch_gear(:'rae', :'today') -> 'jump' ->> 'earned')::int, 2, 'Spring paws still 2: no strength');
select is((public.fetch_gear(:'rae', :'today') ->> 'points')::int, 14950, 'Move points don''t count the run twice');

-- Admin can turn the extra off.
update public.fetch_config set any_per = 0 where id;
select is((public.fetch_gear(:'rae', :'today') -> 'jump' ->> 'earned')::int, 0, 'Off: steps earn no Spring paws');

select * from finish();
