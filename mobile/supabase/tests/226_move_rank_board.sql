-- 0355: the Move rank screen. Your place and your country's, the top 10
-- with flags (strangers by their hound's name), the countries by their
-- average, your friends, everyone together, the last 7 days, test accounts
-- left out, the opens for Admin.
select plan(28);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat');
update public.profiles set time_zone = 'Asia/Kolkata' where id = :'eve';
update public.profiles set is_test = true where id = :'tess';
insert into public.kennels (user_id, name) values (:'cat', 'Rex') on conflict (user_id) do update set name = 'Rex';
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select (now() at time zone 'utc')::date as d \gset
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', :'d', 10000), (:'bob', :'d', 12000), (:'cat', :'d', 5000), (:'eve', :'d', 8000), (:'tess', :'d', 50000),
  (:'cat', (:'d')::date - 1, 20000), (:'ann', (:'d')::date - 2, 1000);

select tests.sign_in(:'ann');
set local role authenticated;
select public.move_rank_board('today') as b \gset
reset role;

select is((:'b')::jsonb -> 'me' ->> 'place', '2', 'Ann is 2nd today');
select is((:'b')::jsonb -> 'me' ->> 'people', '4', 'Four on Hound today: the test account is left out');
select is((:'b')::jsonb -> 'me' ->> 'total', '10000', 'Her total is steps + Move points');
select is((:'b')::jsonb -> 'me' -> 'country' ->> 'code', 'US', 'Her country is the US');
select is((:'b')::jsonb -> 'me' -> 'country' ->> 'place', '2', '2nd in the US');
select is((:'b')::jsonb -> 'me' -> 'country' ->> 'people', '3', 'of 3 there');
select is((:'b')::jsonb -> 'me' ->> 'before', null, 'No place yesterday: she had no day');
select is(jsonb_array_length((:'b')::jsonb -> 'top'), 4, 'The top lists everyone, up to 10');
select is((:'b')::jsonb -> 'top' -> 0 ->> 'name', 'Bob', 'A friend shows by name');
select is((:'b')::jsonb -> 'top' -> 0 ->> 'friend', 'true', 'and as a friend');
select is((:'b')::jsonb -> 'top' -> 1 ->> 'name', 'You', 'You are You');
select is((:'b')::jsonb -> 'top' -> 2 ->> 'country', 'IN', 'Each has a country');
select is((:'b')::jsonb -> 'top' -> 3 ->> 'name', 'Rex', 'A stranger shows by their hound''s name');
select is((:'b')::jsonb -> 'top' -> 3 ->> 'hound', 'true', 'marked as a hound');
select ok(not ((:'b')::jsonb::text like '%Cat%'), 'A stranger''s own name never shows');
select is((:'b')::jsonb -> 'countries' -> 0 ->> 'code', 'US', 'The US leads the countries by average');
select is((:'b')::jsonb -> 'countries' -> 0 ->> 'avg', '9000', 'Its average');
select is((:'b')::jsonb -> 'countries' -> 0 ->> 'mine', 'true', 'and it''s hers');
select is((:'b')::jsonb -> 'countries' -> 1 ->> 'people', '1', 'India has one');
select is(jsonb_array_length((:'b')::jsonb -> 'friends'), 2, 'Her friends: Bob and her');
select is((:'b')::jsonb -> 'friends' -> 1 ->> 'hound', '2', 'with each one''s place on Hound');
select is((:'b')::jsonb -> 'hound' ->> 'total', '35000', 'Everyone together moved 35,000');
select is((:'b')::jsonb -> 'best' ->> 'place', '1', 'Her best place this week: 1st, two days ago');
select is((:'b')::jsonb -> 'best' ->> 'day', ((:'d')::date - 2)::text, 'and its day');

-- The last 7 days.
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_rank_board('week') as w \gset
reset role;
select is((:'w')::jsonb -> 'top' -> 0 ->> 'name', 'Rex', 'Over 7 days Cat''s big yesterday puts Rex first');
select is((:'w')::jsonb -> 'me' ->> 'total', '11000', 'Ann''s 7 days add up');

-- Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_move_rank_overview()$q$, null, null, 'Only an admin reads the overview');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_move_rank_overview() ->> 'opens_7d', '2', 'Admin sees the two opens');
reset role;

select * from finish();
