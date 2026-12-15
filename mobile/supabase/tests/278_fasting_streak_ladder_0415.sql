-- 0415: fasting streak milestones at 21, 50, 75 and every 30 after 100, the
-- streak multiplier on the day's fast Bones, milestone moments, the phone's
-- notes, and Admin's numbers and settings.
select plan(22);


select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');
insert into public.fasting_profiles (user_id, age, age_at) values (:'ann', 'ok', now()), (:'bob', 'ok', now());
select (now() at time zone 'utc')::date as t \gset

-- The ladder's stops.
select is(public.fasting_streak_bones(21, c), 300, 'Day 21 pays 300') from public.fasting_config c where c.id;
select is(public.fasting_streak_bones(50, c), 750, 'Day 50 pays 750') from public.fasting_config c where c.id;
select is(public.fasting_streak_bones(75, c), 1000, 'Day 75 pays 1,000') from public.fasting_config c where c.id;
select is(public.fasting_streak_bones(160, c), 500, 'Every 30 days after 100 pays 500') from public.fasting_config c where c.id;
select is(public.fasting_streak_bones(110, c), 0, 'Other days pay nothing') from public.fasting_config c where c.id;
select is(public.fasting_streak_mult(6, c), 100, 'Before day 7 the Bones are x1') from public.fasting_config c where c.id;
select is(public.fasting_streak_mult(7, c), 150, 'From day 7 x1.5') from public.fasting_config c where c.id;
select is(public.fasting_streak_mult(30, c), 200, 'From day 30 x2') from public.fasting_config c where c.id;

-- Ann has fasted 6 days in a row; today's 16 h fast makes day 7.
insert into public.fasts (user_id, goal_hours, started_at, ended_at, hours, on_plan, local_day)
select :'ann', 16, (:'t'::date - d) + interval '1 hour', (:'t'::date - d) + interval '18 hours', 17, true, :'t'::date - d
from generate_series(1, 6) d;
select public.fasting_restreak(:'ann');
select is((select streak from public.fasting_profiles where user_id = :'ann'), 6, 'Ann is on 6 days');
insert into public.fasts (user_id, goal_hours, started_at) values (:'ann', 16, now() - interval '16 hours 30 minutes');
select bones_balance as before from public.profiles where id = :'ann' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.fasting_end(:'t'::date) as r \gset
reset role;
select is((:'r'::jsonb ->> 'streak')::int, 7, 'The fast makes day 7');
select is((:'r'::jsonb ->> 'mult')::int, 150, 'and pays x1.5');
select is((:'r'::jsonb ->> 'bones')::int, 23, 'a 16 h fast: 15 x 1.5 = 23 Bones');
select is((:'r'::jsonb ->> 'milestone_at')::int, 7, 'It reached the 7-day milestone');
select is((select bones_balance from public.profiles where id = :'ann') - :before, 123, 'Ann got 23 + 100 Bones');
select is((select streak_extra from public.fasts where id = (:'r'::jsonb ->> 'fast_id')::uuid), 8, 'The multiplier''s 8 are kept for Admin');

-- The moment, once.
select tests.sign_in(:'ann');
set local role authenticated;
select public.my_fasting_streak(:'t'::date) as s \gset
select is((:'s'::jsonb -> 'moment' ->> 'streak')::int, 7, 'The 7-day moment is waiting');
select is((:'s'::jsonb -> 'moment' -> 'next' ->> 'day')::int, 14, 'and says 14 is next');
select public.note_fasting_streak('moment_seen', (:'s'::jsonb -> 'moment' ->> 'id')::uuid);
select ok(public.my_fasting_streak(:'t'::date) -> 'moment' = 'null'::jsonb, 'Seen once, it''s gone');
select ok(jsonb_array_length(public.my_fasting_streak(:'t'::date) -> 'ladder') >= 8, 'The ladder lists every stop');
select throws_ok($$select public.note_fasting_streak('nope')$$, 'Unknown kind.', 'Only known notes');
reset role;

-- Admin.
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_set_fasting_config('{"streak_21": 400, "mult_7": 175}'::jsonb);
select is((public.admin_fasting_streak_overview() -> 'config' ->> 'streak_21')::int, 400, 'Admin sets the new stops and the multiplier');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.admin_fasting_streak_overview()$$, 'Admins only.', 'Only admins see the numbers');
reset role;

select * from finish();
