-- 0517: of two copies of a walk, the one with a distance counts (Steve's
-- Watch walk in Hound, 4 min and 0.11 mi, and WHOOP's auto-detected 8 min
-- with none). Rides are ranked as before.
select plan(6);

select tests.new_user('Ann') as ann \gset
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app, steps_during) values
  (:'ann', 'hk-hound', 'Walking', now() - interval '3 hours', 'Apple Health', 4, 0.11, 'Hound on Apple Watch', 230),
  (:'ann', 'hk-whoop', 'Walking', now() - interval '3 hours' + interval '1 millisecond', 'Apple Health', 8, null, 'WHOOP', null);

select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-hound'), 'device', 'The walk with a distance counts');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-whoop'), 'dup', 'WHOOP''s copy without one is the duplicate');
select is((select coalesce(sum(pts), 0)::int from public.move_day_items(:'ann', :'today')), 0, 'A walk earns its steps, not points');

-- A ride: heart rate still wins over a distance, so no one loses points.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app, effort) values
  (:'ann', 'hk-pel', 'Cycling', now() - interval '6 hours', 'Apple Health', 50, null, 'Peloton',
   '{"rest": 55, "walk": 0, "nohr": 0, "idle": {"70": 50}}'),
  (:'ann', 'hk-str', 'Cycling', now() - interval '6 hours', 'Apple Health', 50, 15.2, 'Strava', null);
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-pel'), 'device', 'The ride scored by heart rate still counts');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-str'), 'dup', 'The copy with miles but no heart rate doesn''t');

-- Two rides without heart rate: the longer, as before, even without miles.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi, app) values
  (:'ann', 'hk-a', 'Cycling', now() - interval '9 hours', 'Apple Health', 40, null, 'A'),
  (:'ann', 'hk-b', 'Cycling', now() - interval '9 hours', 'Apple Health', 36, 10, 'B');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hk-b'), 'dup', 'A rated ride is ranked as before');

select * from finish();
