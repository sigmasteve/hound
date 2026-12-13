-- 0394: an auto-detected copy inside another app's longer recording of the
-- same ride counts once (Steve's morning: Peloton 7:33-8:26, WHOOP's
-- auto-detected 7:46-8:17).
select plan(6);

select tests.new_user('Ann') as ann \gset
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app, effort) values
  (:'ann', 'hk-peloton', 'Cycling', now() - interval '4 hours', 'Apple Health', 52, 'Peloton',
   '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"70": 52}}'),
  (:'ann', 'hk-whoop', 'Cycling', now() - interval '4 hours' + interval '13 minutes', 'Apple Health', 32, 'WHOOP',
   '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"70": 32}}'),
  -- Peloton's cooldown right after: its own.
  (:'ann', 'hk-cool', 'Cycling', now() - interval '4 hours' + interval '53 minutes', 'Apple Health', 5, 'Peloton',
   '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"40": 5}}');

select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-whoop'), 'dup',
  'WHOOP''s ride inside Peloton''s is counted once');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-peloton'), 'device', 'Peloton''s, the longer, counts');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-cool'), 'device', 'The cooldown after it still counts');
select is(public.move_points_day(:'ann', :'today'),
  (select sum(pts)::int from public.move_day_items(:'ann', :'today') where source_id in ('hk-peloton', 'hk-cool')),
  'The day is Peloton''s ride and the cooldown, not WHOOP''s too');

-- A ride only half inside another isn't a copy (two rides back to back that
-- overlap 8 minutes).
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app, effort) values
  (:'ann', 'hk-late', 'Cycling', now() - interval '4 hours' + interval '44 minutes', 'Apple Health', 20, 'Strava',
   '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"70": 20}}');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-late'), 'device', 'A ride only partly inside counts');

-- A different activity inside a ride still counts (0293's rule).
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app)
  values (:'ann', 'hk-core', 'Core Training', now() - interval '4 hours' + interval '20 minutes', 'Apple Health', 10, 'Fitness');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-core'), 'device', 'A core set inside the ride still counts');

select * from finish();
