-- 0437: the email cutback. Who the daily emails reach (push first, quiet
-- people stop, a weekly winback, bounced addresses, test accounts, the cap,
-- a kind switched off), invites only skip bounced addresses, and Admin.
select plan(17);

delete from public.email_log where true;
delete from public.email_suppressions where true;
update public.email_config set enabled = true, active_days = 7, winback_weeks = 4, push_first = true,
  daily_cap = 100, monthly_cap = 3000, reserve = 20,
  kinds = '{"login_reminder": true, "stale_alert": true, "standings": true}' where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set last_active_at = now() - interval '1 day' where id in (:'ann', :'bob', :'eve');
update public.profiles set last_active_at = now() - interval '10 days' where id = :'cy';
update public.profiles set last_active_at = now() - interval '60 days' where id = :'dee';
select public.email_suppress((select email from public.profiles where id = :'eve'), 'bounced', 'mailbox full');

select public.email_plan('login_reminder', array[:'ann', :'bob', :'cy', :'dee', :'eve']::uuid[], array[:'ann']::uuid[]) as plan \gset

select is((:'plan'::jsonb -> 'send') @> to_jsonb(:'bob'::text), true, 'Bob, active, no push: emailed');
select is((:'plan'::jsonb -> 'send') @> to_jsonb(:'ann'::text), false, 'Ann, a push reaches her: no email');
select is((select status from public.email_log where user_id = :'ann'), 'push', 'logged as push');
select is((:'plan'::jsonb -> 'winback') @> to_jsonb(:'cy'::text), true, 'Cy, 10 days quiet: the weekly winback');
select is((select status from public.email_log where user_id = :'dee'), 'inactive', 'Dee, 60 days quiet: nothing');
select is((select status from public.email_log where user_id = :'eve'), 'bounced', 'Eve''s address bounced: nothing');

-- The next night, Cy's winback has gone this week.
select public.email_plan('login_reminder', array[:'cy']::uuid[]) as plan2 \gset
select is(jsonb_array_length(:'plan2'::jsonb -> 'send'), 0, 'One winback a week');
-- A quiet person gets no alert or standings email at all.
select is(jsonb_array_length(public.email_plan('standings', array[:'cy']::uuid[]) -> 'send'), 0, 'No standings email once quiet');

-- The cap: room for one more today.
update public.email_config set daily_cap = 10, reserve = 10 - (public.email_sent_since(date_trunc('day', now() at time zone 'utc') at time zone 'utc') + 1) where id;
select is(jsonb_array_length(public.email_plan('stale_alert', array[:'bob', :'ann']::uuid[]) -> 'send'), 1, 'The cap stops the daily emails');
update public.email_config set daily_cap = 100, reserve = 20 where id;

-- A kind switched off.
update public.email_config set kinds = kinds || '{"standings": false}' where id;
select is(jsonb_array_length(public.email_plan('standings', array[:'bob']::uuid[]) -> 'send'), 0, 'A kind switched off sends nothing');

-- With the cutback off, quiet people and push users get email again (bounced never).
update public.email_config set enabled = false, kinds = kinds || '{"standings": true}' where id;
select is(jsonb_array_length(public.email_plan('standings', array[:'ann', :'dee', :'eve']::uuid[]) -> 'send'), 2, 'Cutback off: all but the bounced');
update public.email_config set enabled = true where id;

-- Invites: only a bounced address is skipped.
select is(public.email_note('friend_request', (select email from public.profiles where id = :'dee'), :'dee'), true, 'An invite to a quiet person still goes');
select is(public.email_note('friend_request', upper((select email from public.profiles where id = :'eve')), :'eve'), false, 'but not to a bounced address');

-- A spam complaint wins over a bounce.
select public.email_suppress((select email from public.profiles where id = :'eve'), 'complained');
select is((select reason from public.email_suppressions where email = (select lower(email) from public.profiles where id = :'eve')), 'complained', 'A complaint is kept');

-- Admin.
select email as eve_email from public.profiles where id = :'eve' \gset
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.admin_email_overview()$$, 'Admins only.', 'Admins only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_email_overview() ->> 'today')::int >= 3, 'Admin counts today''s emails');
select is((public.admin_email_unsuppress(:'eve_email') ->> 'suppressed')::int, 0, 'Admin takes an address off the list');
reset role;

select * from finish();
