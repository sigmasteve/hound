-- 0445: an open counts the moment Hound comes to the front (last_active_at,
-- on the person's own day), and admin_engagement_people lists who each tile
-- counted. Checked as differences.
select plan(7);

select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ada';
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_engagement() as before \gset
select count(*) as before_day from public.admin_engagement_people('day') \gset
reset role;
select public.soccer_today(:'ada') as today \gset

select tests.new_user('Bo') as bo \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Di') as di \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'bo', :'cy', :'di');
-- Bo opened Hound just now: no visit sent yet, no bonus.
update public.profiles set last_active_at = now() where id = :'bo';
-- Cy has today's visit and is active now too: counted once.
insert into public.app_time_days (user_id, day, secs, visits) values (:'cy', :'today', 40, 1);
update public.profiles set last_active_at = now() where id = :'cy';
-- Di was last active 3 days ago.
update public.profiles set last_active_at = now() - interval '3 days' where id = :'di';

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_engagement() as after \gset
reset role;
select is((:'after'::jsonb #>> '{active,day}')::int - (:'before'::jsonb #>> '{active,day}')::int, 2,
  'Today: an open with no visit sent yet counts, and once with a visit');
select is((:'after'::jsonb #>> '{active,week}')::int - (:'before'::jsonb #>> '{active,week}')::int, 3,
  'This week: three days ago too');

set local role authenticated;
select is((select count(*) from public.admin_engagement_people('day')) - :before_day, 2::bigint,
  'The Today list has as many people as the Today number''s rise');
select ok(exists (select 1 from public.admin_engagement_people('day') where id = :'bo'), 'Bo is on it');
select ok(not exists (select 1 from public.admin_engagement_people('day') where id = :'di'), 'Di is not');
select is((select days from public.admin_engagement_people('week') where id = :'di'), 1, 'Di: 1 day this week');
reset role;

select tests.sign_in(:'bo');
set local role authenticated;
select throws_ok($$select * from public.admin_engagement_people('day')$$, 'not authorized', 'Admins only');
reset role;

select * from finish();
