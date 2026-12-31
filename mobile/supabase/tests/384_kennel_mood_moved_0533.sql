-- 0533: a walk or a workout of 10+ minutes today keeps the hound from
-- being Sleepy; a short one doesn't, nor yesterday's.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');
select (now() at time zone 'UTC')::date as today \gset
select date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' as midnight \gset

select is((select mood from public.kennel_view(:'ann', :'today')), 'sleepy', 'No goal days and no moving: sleepy');

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'hk:old', 'Yoga', :'midnight'::timestamptz - interval '3 hours', 'healthkit', 40);
select is((select mood from public.kennel_view(:'ann', :'today')), 'sleepy', 'Yesterday''s workout doesn''t count');

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'hk:short', 'Yoga', :'midnight'::timestamptz + interval '1 hour', 'healthkit', 5);
select is((select mood from public.kennel_view(:'ann', :'today')), 'sleepy', 'A 5-minute workout doesn''t');

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'hk:1', 'Traditional Strength Training', :'midnight'::timestamptz + interval '2 hours', 'healthkit', 30);
select is((select mood from public.kennel_view(:'ann', :'today')), 'okay', 'A 30-minute workout today: okay');

insert into public.hound_walks (user_id, day, start_minute, started_at, ended_at, steps)
  values (:'bob', :'today', 60, :'midnight'::timestamptz + interval '1 hour', :'midnight'::timestamptz + interval '80 minutes', 1800);
select is((select mood from public.kennel_view(:'bob', :'today')), 'okay', 'A Kennel walk today: okay');

select ok(not has_function_privilege('authenticated', 'public.kennel_moved_today(uuid, date)', 'execute'), 'Only the server reads it');

select * from finish();
