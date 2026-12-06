-- 0344: Fetch Trail's Treat jar. Each day's most treats in one run banks
-- (earlier days included), not every run; a run still going doesn't; shop
-- items cost 2.5 treats a Bone, bought with treats or with Bones as before;
-- and Admin counts the jar and sets the rate.
select plan(15);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'utc')::date as today \gset

-- Two days ago: two runs (the best of them banks). Yesterday: one. Today: two
-- finished, one still going.
insert into public.fetch_runs (user_id, day, finished_at, meters, treats) values
  (:'ann', :'today'::date - 2, now() - interval '2 days', 900, 300),
  (:'ann', :'today'::date - 2, now() - interval '2 days', 400, 120),
  (:'ann', :'today'::date - 1, now() - interval '1 day', 600, 250),
  (:'ann', :'today', now(), 700, 180),
  (:'ann', :'today', now(), 1200, 400),
  (:'ann', :'today', null, null, 999);

select is(public.fetch_jar_banked(:'ann'), 950::bigint, 'Each day''s best for treats banks: 300 + 250 + 400');
select is(public.fetch_treat_price(400), 1000, 'The Flame board: 400 Bones or 1,000 treats');
select is(public.fetch_treat_price(750), 1875, '750 Bones is 1,875 treats');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.fetch_state(:'today') -> 'jar', '{"balance": 950, "banked": 950, "per_bone": 2.5, "day_cap": 1000}'::jsonb, 'The screen shows the jar, the rate and the daily cap');
select is((select (x ->> 'price_treats')::int from jsonb_array_elements(public.fetch_state(:'today') -> 'items') x where x ->> 'id' = 'extra_dust'), 750,
  'and each item''s treats price');
select throws_ok(format('select public.fetch_buy(%L, %L, %L)', :'today', 'board_flame', 'treats'), 'Not enough treats yet: 50 more.', 'Not enough for the Flame board yet');
select is(public.fetch_buy(:'today', 'extra_dust', 'treats'), 200, 'Paw-print dust for 750 treats leaves 200');
select throws_ok(format('select public.fetch_buy(%L, %L, %L)', :'today', 'extra_dust', 'treats'), 'You already have that.', 'Once');
select throws_ok(format('select public.fetch_buy(%L, %L, %L)', :'today', 'board_flame', 'coins'), 'Pay with Bones or treats.', 'Bones or treats only');
reset role;
select is((select treats from public.fetch_owned where user_id = :'ann' and item_id = 'extra_dust'), 750, 'The item keeps what it cost in treats');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_fetch_overview() -> 'config' ->> 'treats_day_cap')::int, 1000, 'The daily cap starts at 1,000');
select ok((public.admin_fetch_overview() -> 'jar' ->> 'spent')::int >= 750 and (public.admin_fetch_overview() -> 'jar' ->> 'bought_treats')::int >= 1,
  'Admin counts treats spent and items bought with them');
select public.admin_set_fetch_config('{"treats_per_bone": 3}'::jsonb);
select is((public.admin_fetch_overview() -> 'config' ->> 'treats_per_bone')::numeric, 3::numeric, 'Admin sets the rate');
select public.admin_set_fetch_config('{"treats_day_cap": 200}'::jsonb);
reset role;
select is(public.fetch_jar_banked(:'ann'), 600::bigint, 'A cap of 200 a day: 200 + 200 + 200, earlier days too');
-- A huge day banks no more than the cap.
update public.fetch_config set treats_day_cap = 1000 where id;
insert into public.fetch_runs (user_id, day, finished_at, meters, treats) values (:'ann', :'today'::date - 3, now() - interval '3 days', 5000, 1500);
select is(public.fetch_jar_banked(:'ann'), 1950::bigint, 'A 1,500-treat day banks 1,000');

select * from finish();
