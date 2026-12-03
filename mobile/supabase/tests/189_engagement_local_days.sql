-- 0311: Engagement's "Opened the app" counts any visit Time in Hound
-- recorded, on the person's own day, and the daily bonus for older days;
-- someone with both counts once. Checked as differences.
select plan(4);

select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ada';
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_engagement() as before \gset
reset role;
select public.soccer_today(:'ada') as today \gset

select tests.new_user('Cal') as cal \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'cal', :'dee', :'eve');
-- Cal opened Hound today, straight into a game: no daily bonus.
insert into public.app_time_days (user_id, day, secs, visits, parts) values (:'cal', :'today', 95, 1, '{"BaseballBat": 95}');
-- Dee did both: the visit and the bonus.
insert into public.app_time_days (user_id, day, secs, visits) values (:'dee', :'today', 40, 1);
insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points) values (:'dee', 'daily_bonus', 0, 0, 5);
-- Eve only yesterday.
insert into public.app_time_days (user_id, day, secs, visits) values (:'eve', :'today'::date - 1, 60, 1);

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_engagement() as after \gset
reset role;
select is((:'after'::jsonb #>> '{active,day}')::int - (:'before'::jsonb #>> '{active,day}')::int, 2,
  'Today: a visit with no bonus counts, and visit + bonus counts once');
select is((:'after'::jsonb #>> '{active,week}')::int - (:'before'::jsonb #>> '{active,week}')::int, 3,
  'This week: yesterday''s visit too');
select is(
  ((select (d ->> 'people')::int from jsonb_array_elements(:'after'::jsonb -> 'daily') d where (d ->> 'day')::date = :'today'::date)
   - (select (d ->> 'people')::int from jsonb_array_elements(:'before'::jsonb -> 'daily') d where (d ->> 'day')::date = :'today'::date)),
  2, 'The chart''s last bar is the admin''s own today');
select is((select (d ->> 'day')::date from jsonb_array_elements(:'after'::jsonb -> 'daily') d order by (d ->> 'day')::date desc limit 1),
  :'today'::date, '... which ends the 14 days');

select * from finish();
