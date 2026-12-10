-- 0362: a short workout scored by heart rate earns a brisk walk's points a
-- minute at most; longer ones as before. Admin sets both numbers.
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

-- Steve's Power Zone ride, then its 5-minute cooldown with the heart still up.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort) values
  (:'ann', 'ride', 'Cycling', now() - interval '2 hours', 'Peloton', 45, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"85": 45}}'),
  (:'ann', 'cool', 'Cycling', now() - interval '70 minutes', 'Peloton', 5, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"65": 5}}');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'ride'), 45 * 200, 'The 45-minute ride is scored as before');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'cool'), 5 * 100, 'The cooldown: a brisk walk''s 100 a minute, 500 (not 750)');

-- An easy short one under the cap keeps its own points.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort) values
  (:'ann', 'easy', 'Cycling', now() - interval '30 minutes', 'Peloton', 4, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"25": 4}}');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'easy'), 4 * 50, 'Under the cap: its own 50 a minute');

-- A short workout with no type, too.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, effort) values
  (:'ann', 'other', 'Workout', now() - interval '20 minutes', 'Apple Health', 6, '{"rest": 58, "walk": 0, "nohr": 0, "idle": {"85": 6}}');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'other'), 6 * 100, 'A short workout with no type: capped too');

-- Admin's numbers.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_set_move_config('{"short_min": 5}'::jsonb)$$, 'Admins only.', 'Admin only');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_set_move_config('{"short_min": 5, "short_cap": 120}'::jsonb);
reset role;
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'cool'), 5 * 150, 'Under 5 minutes now: the 5-minute cooldown isn''t capped');
select is((select pts from public.move_day_items(:'ann', :'today') where source_id = 'easy'), 4 * 50, 'And the 4-minute one is capped at 120, above its own 50');

select * from finish();
