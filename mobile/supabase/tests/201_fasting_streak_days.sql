-- 0324: the fasting streak is days fasted in a row: any fast of at least
-- the shortest plan (12 h) counts for every day it covers.
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'cal');
insert into public.fasting_profiles (user_id, age, age_at) values (:'ann', 'ok', now()), (:'bob', 'ok', now()), (:'cal', 'ok', now());
select (now() at time zone 'utc')::date as t \gset

-- Steve's week: a 23 h fast that ended late, every day after, and one
-- 15 h fast on a 16 h plan.
insert into public.fasts (user_id, goal_hours, started_at, ended_at, hours, on_plan, local_day) values
  (:'ann', 16, (:'t'::date - 7) + time '20:00', (:'t'::date - 6) + time '19:00', 23, true, :'t'::date - 6),
  (:'ann', 16, (:'t'::date - 5) + time '19:47', (:'t'::date - 4) + time '13:48', 18, true, :'t'::date - 4),
  (:'ann', 16, (:'t'::date - 4) + time '20:07', (:'t'::date - 3) + time '14:40', 18.5, true, :'t'::date - 3),
  (:'ann', 16, (:'t'::date - 3) + time '15:28', (:'t'::date - 2) + time '12:49', 21.3, true, :'t'::date - 2),
  (:'ann', 16, (:'t'::date - 2) + time '22:16', (:'t'::date - 1) + time '13:17', 15, false, :'t'::date - 1),
  (:'ann', 16, (:'t'::date - 1) + time '17:12', :'t'::date + time '13:30', 20.3, true, :'t'::date);
select public.fasting_restreak(:'ann');
select is((select streak from public.fasting_profiles where user_id = :'ann'), 8, 'Every day covered counts: the 23 h fast''s start day and the 15 h fast too');
select is((select count(*)::int from public.fasting_freezes where user_id = :'ann'), 0, 'No free miss used: no day was missed');

-- A fast shorter than the shortest plan doesn't count.
insert into public.fasts (user_id, goal_hours, started_at, ended_at, hours, on_plan, local_day) values
  (:'bob', 12, (:'t'::date - 2) + time '08:00', (:'t'::date - 2) + time '18:00', 10, false, :'t'::date - 2),
  (:'bob', 12, (:'t'::date - 1) + time '06:00', (:'t'::date - 1) + time '19:00', 13, true, :'t'::date - 1),
  (:'bob', 12, :'t'::date + time '00:30', :'t'::date + time '13:00', 12.5, true, :'t'::date);
select public.fasting_restreak(:'bob');
select is((select streak from public.fasting_profiles where user_id = :'bob'), 2, 'A 10 h fast doesn''t count');

-- Ending a fast counts the days it covered, and pays the 3-day bonus.
insert into public.fasts (user_id, goal_hours, started_at, ended_at, hours, on_plan, local_day) values
  (:'cal', 16, (:'t'::date - 2) + time '20:00', (:'t'::date - 1) + time '13:00', 17, true, :'t'::date - 1);
select public.fasting_restreak(:'cal');
insert into public.fasts (user_id, goal_hours, started_at) values (:'cal', 16, now() - interval '13 hours');
select tests.sign_in(:'cal');
set local role authenticated;
select public.fasting_end(:'t'::date) as r \gset
reset role;
select is((:'r'::jsonb ->> 'on_plan')::boolean, false, '13 h on a 16 h plan isn''t on plan');
select ok((:'r'::jsonb ->> 'streak')::int >= 2, 'but it keeps the streak going');
select is((select streak from public.fasting_profiles where user_id = :'cal'), (:'r'::jsonb ->> 'streak')::int, 'The streak it reports is the one kept');
select is((:'r'::jsonb ->> 'milestone_bones')::int, case when (:'r'::jsonb ->> 'streak')::int >= 3 then (select streak_3 from public.fasting_config where id) else 0 end, 'The 3-day bonus pays when the streak passes 3');

select * from finish();
