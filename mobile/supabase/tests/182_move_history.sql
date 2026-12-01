-- 0301: Move points over the last 30 days, for You → Stats & records and
-- for Admin's page for a person; who has looked, for Admin.
select plan(19);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
-- A time zone where it's about noon now, so "today" is the same day for
-- the workouts below.
select 'Etc/GMT' || case when k >= 0 then '-' || k else '+' || -k end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

-- Today: a 30-minute logged workout; 3 days ago a 20-minute one; 40 days
-- ago one more, outside the 30 days.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, move_activity, move_rate, steps_during)
values
  (:'ann', 'w-today', 'Strength', now() - interval '1 hour', 'Apple Health', 30, 'strength', 120, 0),
  (:'ann', 'w-3', 'Strength', now() - interval '3 days', 'Apple Health', 20, 'strength', 120, 0),
  (:'ann', 'w-40', 'Strength', now() - interval '40 days', 'Apple Health', 20, 'strength', 120, 0);

-- Steps the phone saved (0302): today and 3 days ago.
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'today', 6400), (:'ann', :'today'::date - 3, 11200);

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_move_history(:'today') as h \gset
reset role;

select is(jsonb_array_length((:'h'::jsonb) -> 'days'), 30, '30 days');
select is(((:'h'::jsonb) -> 'days' -> 29 ->> 'day')::date, :'today'::date, 'Today last');
select is(((:'h'::jsonb) -> 'days' -> 0 ->> 'day')::date, :'today'::date - 29, 'Oldest first');
select is(((:'h'::jsonb) -> 'days' -> 29 ->> 'pts')::int, public.move_points_day(:'ann', :'today'), 'Today''s points, as Move works them out');
select ok(((:'h'::jsonb) -> 'days' -> 29 ->> 'pts')::int > 0, '... and there are some');
select is(((:'h'::jsonb) -> 'days' -> 29 ->> 'workouts')::int, 1, 'One workout today');
select is(((:'h'::jsonb) -> 'days' -> 29 ->> 'minutes')::int, 30, '... 30 minutes');
select is(((:'h'::jsonb) ->> 'total')::int,
  public.move_points_day(:'ann', :'today') + public.move_points_day(:'ann', :'today'::date - 3), 'The total leaves out 40 days ago');
select is(((:'h'::jsonb) ->> 'active_days')::int, 2, 'Two active days');
select is(((:'h'::jsonb) -> 'days' -> 26 ->> 'steps')::int, 11200, 'Each day has the steps the phone saved (0302)');
select is((:'h'::jsonb) -> 'days' -> 20 -> 'steps', 'null'::jsonb, '... none on a day it never synced');
select is(((:'h'::jsonb) ->> 'avg')::int, round(public.move_points_day(:'ann', :'today'::date - 3) / 29.0)::int,
  'The average is over the finished days, not today');
select is((select count(*)::int from public.move_history_views where user_id = :'ann'), 1, 'The look is noted for Admin');
-- The week in review reads quietly (0303): not a look at the card.
delete from public.move_history_views where user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.my_move_history(:'today', 21, true) ->> 'total')::int, ((:'h'::jsonb) ->> 'total')::int, 'A quiet read: the same numbers');
reset role;
select is((select count(*)::int from public.move_history_views where user_id = :'ann'), 0, '... and not counted as a look');
insert into public.move_history_views (user_id, day) values (:'ann', :'today');

-- Admin's view of someone: the same, on their own today.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format('select public.admin_move_history(%L)', :'ann'), 'not authorized', 'Only admins see someone else''s');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_move_history(:'ann') ->> 'total')::int, ((:'h'::jsonb) ->> 'total')::int, 'Admin sees the same total');
select is((public.admin_move_history_overview() ->> 'viewers')::int, 1, 'Admin: one person has looked at theirs');
reset role;
select is((select count(*)::int from public.move_history_views where user_id = :'boss'), 0, 'An admin''s look at someone isn''t counted as theirs');
