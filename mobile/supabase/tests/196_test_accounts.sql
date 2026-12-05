-- 0319: test accounts (Google Play's pre-launch robots): out of Globals,
-- the counts, the step rank and People you may know.
select plan(17);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bot') as bot \gset
update public.profiles set email = 'gretchenalexander.85614@gmail.com', app_platform = 'android', app_version = '1.3.0' where id = :'bot';
update public.profiles set email = 'ann@example.com' where id = :'ann';

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Race A', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as a \gset
select public.publish_global_challenge('Race Old', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as old \gset
reset role;
update public.challenges set starts_at = now() - interval '9 days', ends_at = now() - interval '2 days' where id = :'old';
insert into public.challenge_participants (challenge_id, user_id) values (:'old', :'bot');

-- The robot joins on its first open, like anyone new.
select tests.sign_in(:'bot');
set local role authenticated;
select is(jsonb_array_length(public.auto_join_open_globals() -> 'challenges'), 1, 'Before it''s marked, the robot joins the open Global');
reset role;
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', (now() at time zone 'utc')::date, 3000), (:'bot', (now() at time zone 'utc')::date, 9000);

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_test_accounts() -> 'maybe' -> 0 ->> 'id')::uuid, null::uuid, 'With steps it isn''t "maybe" yet');
reset role;
delete from public.daily_step_totals where user_id = :'bot';
insert into public.daily_step_totals (user_id, day, steps) values (:'bot', (now() at time zone 'utc')::date, 0);

select tests.sign_in(:'ada');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.admin_test_accounts() -> 'maybe') x where (x ->> 'id')::uuid = :'bot'), 1, 'A name.12345@gmail.com address with no steps looks like a robot');
select is((select count(*)::int from jsonb_array_elements(public.admin_test_accounts() -> 'maybe') x where (x ->> 'id')::uuid = :'ann'), 0, '... a real address doesn''t');
select is((public.admin_user_counts() ->> 'registered')::int, (select count(*)::int from public.profiles), 'Everyone counts before marking');
select throws_ok(format($q$select public.admin_set_test_account(%L, true)$q$, :'ada'), 'That''s you.', 'Not yourself');
select is((public.admin_set_test_account(:'bot', true) ->> 'left_globals')::int, 1, 'Marking takes it out of the running Global');
select is(public.admin_is_test_account(:'bot'), true, 'Marked');
select is((public.admin_user_counts() ->> 'test')::int, 1, 'One test account');
select is((public.admin_user_counts() ->> 'registered')::int, (select count(*)::int from public.profiles) - 1, '... not in the registered count');
select is((select count(*)::int from jsonb_array_elements(public.admin_test_accounts() -> 'marked') x where (x ->> 'id')::uuid = :'bot'), 1, 'Listed as marked');
reset role;
select ok(exists (select 1 from public.challenge_participants where challenge_id = :'old' and user_id = :'bot'), 'An ended Global keeps its board');
insert into public.challenge_participants (challenge_id, user_id) values (:'a', :'bot');
select ok(not exists (select 1 from public.challenge_participants where challenge_id = :'a' and user_id = :'bot'), 'It can''t join a Global again');

select tests.sign_in(:'ann');
set local role authenticated;
select is((select total_users::int from public.my_daily_step_rank()), 1, 'The step rank leaves it out');
select ok(not exists (select 1 from public.people_you_may_know() where user_id = :'bot'), 'Not suggested as a friend');
select throws_ok(format($q$select public.admin_set_test_account(%L, false)$q$, :'bot'), 'Admins only.', 'Admins only');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_test_account(:'bot', false);
select is(public.admin_is_test_account(:'bot'), false, 'Unmarked: counted again');
reset role;

select * from finish();
