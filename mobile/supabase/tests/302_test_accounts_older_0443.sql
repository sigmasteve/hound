-- 0443: the "look like a robot's" list goes back past 30 days, Mark all marks
-- a list at once, and a marked robot gets no daily email.
select plan(8);

delete from public.email_log where true;
update public.email_config set enabled = true, active_days = 7, winback_weeks = 4, push_first = true,
  daily_cap = 100, monthly_cap = 3000, reserve = 20,
  kinds = '{"login_reminder": true, "stale_alert": true, "standings": true}' where id;

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Old') as old \gset
select tests.new_user('New') as new \gset
update public.profiles set email = 'rudolphmason.91857@gmail.com', created_at = now() - interval '90 days',
  last_active_at = now() - interval '20 days' where id = :'old';
update public.profiles set email = 'paulenebuffington.21711@gmail.com', last_active_at = now() - interval '1 day' where id = :'new';
update public.profiles set email = 'ann@example.com' where id = :'ann';

select tests.sign_in(:'ada');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.admin_test_accounts() -> 'maybe') x
  where (x ->> 'id')::uuid in (:'old', :'new')), 2, 'A robot from 90 days ago is on the list too');
reset role;

select public.email_plan('login_reminder', array[:'old', :'new']::uuid[]) as plan1 \gset
select is(jsonb_array_length(:'plan1'::jsonb -> 'send'), 2,
  'Unmarked, both still get the 9 PM email (one as the winback)');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.admin_set_test_accounts(array[%L]::uuid[], true)$q$, :'old'), 'Admins only.', 'Admins only');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_set_test_accounts(array[:'old', :'new']::uuid[], true) ->> 'changed')::int, 2, 'Mark all marks both');
select is((public.admin_set_test_accounts(array[:'old', :'new']::uuid[], true) ->> 'changed')::int, 0, 'Again changes nothing');
select is(jsonb_array_length(public.admin_test_accounts() -> 'maybe'), 0, 'Off the list once marked');
reset role;

delete from public.email_log where true;
select public.email_plan('login_reminder', array[:'old', :'new']::uuid[]) as plan2 \gset
select is(jsonb_array_length(:'plan2'::jsonb -> 'send'), 0,
  'Marked, neither gets an email');
select is((select count(*)::int from public.email_log where status = 'test'), 2, 'Logged as held for a test account');

select * from finish();
