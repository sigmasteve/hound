-- 0485: Health syncs sorted into who needs to reconnect, locked iPhones and
-- Android phones refused in the background.
select plan(11);

select tests.new_user('Mike') as mike \gset
select tests.new_user('Jeanne') as jeanne \gset
select tests.new_user('Rob') as rob \gset
select tests.new_user('Holly') as holly \gset
select tests.new_user('Ray') as ray \gset
select tests.new_user('Boss', true) as boss \gset

-- Mike: code 5, filed as 'error' by an app from before 0474.
-- Jeanne: code 6 filed as 'error', and background runs that couldn't read.
-- Rob: Android, "must be in foreground", filed as no_permission.
-- Holly: code 5 this morning, then steps came through: she reconnected.
-- Ray: Health Connect rate limited.
insert into public.health_sync_days (user_id, day, platform, kind, reason, n, last_at, last_detail) values
  (:'mike', current_date, 'ios', 'read_failed', 'error', 90, now() - interval '1 hour',
   'Steps by day: Error Domain=com.apple.healthkit Code=5 "Authorization not determined"'),
  (:'mike', current_date, 'ios', 'bg_run', 'cant_read', 200, now() - interval '1 hour', null),
  (:'jeanne', current_date, 'ios', 'read_failed', 'error', 40, now(),
   'Steps by day: Error Domain=com.apple.healthkit Code=6 "Protected health data is inaccessible"'),
  (:'jeanne', current_date, 'ios', 'bg_run', 'cant_read', 300, now(), null),
  (:'rob', current_date, 'android', 'read_failed', 'no_permission', 50, now(),
   'Steps: java.lang.SecurityException: app.hound.mobile must be in foreground to read'),
  (:'holly', current_date, 'ios', 'read_failed', 'not_determined', 5, now() - interval '3 hours',
   'Steps: Error Domain=com.apple.healthkit Code=5'),
  (:'ray', current_date, 'android', 'read_failed', 'rate_limited', 12, now(), 'Steps: quota exceeded');
-- Saved by her phone, so 0475 notes when steps above 0 came.
select tests.sign_in(:'holly');
set local role authenticated;
insert into public.daily_step_totals (user_id, day, steps) values (:'holly', current_date, 4200);
reset role;

select tests.sign_in(:'jeanne');
set local role authenticated;
select throws_ok($$select public.admin_health_sync_people(7)$$, 'Admins only.', 'Only admins');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
create temp table r as select public.admin_health_sync_people(7) as j;
reset role;

select is((select jsonb_array_length(j -> 'reconnect') from r), 1, 'One person needs to reconnect');
select is((select j -> 'reconnect' -> 0 ->> 'name' from r), 'Mike', 'Mike, whose code 5 was filed as an error');
select is((select j -> 'reconnect' -> 0 ->> 'why' from r), 'not_determined', 'No answer from Apple Health');
select ok((select not (j::text like '%Holly%') from r), 'Holly''s steps came through since: not listed');
select is((select (j ->> 'reconnected')::int from r), 1, 'Holly counts as reconnected');
select is((select (j -> 'locked' ->> 'people')::int from r), 1, 'Jeanne counts as locked');
select is((select (j -> 'background' ->> 'people')::int from r), 1, 'Rob counts as refused in the background');
select is((select jsonb_array_length(j -> 'other') from r), 1, 'One other');
select is((select j -> 'other' -> 0 ->> 'why' from r), 'rate_limited', 'Ray, rate limited');
select is(public.health_sync_why('bg_run', 'cant_read', null, 'android'), 'background', 'An Android run that couldn''t read is background');

select * from finish();
