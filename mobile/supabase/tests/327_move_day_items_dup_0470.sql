-- 0470: a Hound session or a hand log right after a watch copy counted
-- once kept that copy's "dup" and earned 0 (Steve's 30-minute Just stretch).
-- Also: a watch workout over part of a Hound session takes off only those
-- minutes, and the finish says why when it earns less.
select plan(8);

select tests.new_user('Ann') as ann \gset
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset
update public.move_rates set per_min = 40 where activity = 'stretching';

-- A ride from Peloton and WHOOP (one counted once), then a stretch in Hound
-- and a workout logged by hand, both after it.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app) values
  (:'ann', 'hk-peloton', 'Cycling', now() - interval '4 hours' + interval '20 seconds', 'Apple Health', 10, 'Peloton'),
  (:'ann', 'hk-whoop', 'Cycling', now() - interval '4 hours' + interval '10 seconds', 'Apple Health', 10, 'WHOOP'),
  (:'ann', 'hound:stretch', 'Flexibility', now() - interval '3 hours', 'hound', 30, 'Hound'),
  (:'ann', 'manual:yoga', 'Yoga', now() - interval '2 hours', 'manual', 20, null);
update public.workout_history set logged_min = duration_min where user_id = :'ann' and source in ('hound', 'manual');
update public.workout_history set move_activity = 'stretching', move_rate = 40 where user_id = :'ann' and source_id = 'hound:stretch';
select is((select kind from public.move_day_items(:'ann', :'today') order by occurred_at offset 1 limit 1), 'dup',
  'The ride''s second copy, the row right before the stretch, is counted once');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'hound:stretch'), 30 * 40, 'The stretch after it earns its 1,200');
select is((select kind from public.move_day_items(:'ann', :'today') where source_id = 'hound:stretch'), 'hound', '... as Hound''s');
select ok((select pts from public.move_day_items(:'ann', :'today') where source_id = 'manual:yoga') > 0, 'The hand log after it earns too');

-- A finished Just stretch with a watch workout over its last 10 minutes.
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_start('routine', 'stretch_open') ->> 'id' as sid \gset
reset role;
update public.move_sessions set started_at = now() - interval '30 minutes' where id = :'sid';
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app)
  values (:'ann', 'hk-walk', 'Walking', now() - interval '10 minutes', 'Apple Health', 15, 'WHOOP');
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'sid', 30, false, null, null) as fin \gset
reset role;
select is(((:'fin'::jsonb) ->> 'pts')::int, 20 * 40, 'Only the 10 minutes the watch covered come off');
select is((:'fin'::jsonb) -> 'why' ->> 'why', 'covered', 'The finish says why');
select is((:'fin'::jsonb) -> 'why' ->> 'by', 'WHOOP', '... and which app');
select is((select pts from public.move_sessions where id = :'sid'), 20 * 40, 'and keeps the points');

select * from finish();
