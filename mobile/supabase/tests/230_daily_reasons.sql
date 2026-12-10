-- 0359: daily reasons to open Hound. The Move board check-in (yesterday's
-- place, Bones with the daily bonus), who passed whom and the pushes, and
-- Fetch Trail's "someone beat your score".
select plan(25);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bea') as bea \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Robot') as robot \gset
update public.profiles set is_test = true where id = :'robot';
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bea', :'cy', :'robot');
-- Ann and Bea are friends; Cy is a stranger with a hound.
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bea', 'accepted');
insert into public.kennels (user_id, name) values (:'cy', 'Biscuit') on conflict (user_id) do update set name = 'Biscuit';
-- Pushes at any hour, so the test doesn't depend on the clock.
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where id;

select (now() at time zone 'utc')::date as d \gset

-- Off until Admin turns it on.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.move_checkin_state(:'d'::date) ->> 'on', 'false', 'Off until Admin turns it on');
select throws_ok($$ select public.admin_set_daily_reasons(p_checkin_on => true) $$, 'Only admins can do that.', 'Only admins switch it on');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_daily_reasons(p_checkin_on => true, p_passed_push_on => true, p_trail_push_on => true, p_bones_top3 => 30);
reset role;
select is((select bones_top3 from public.daily_reasons_config), 30, 'Admin sets the Bones for the top 3');

-- Yesterday: Bea 15,410, Ann 14,950, Cy 14,020; the robot's left out.
insert into public.daily_step_totals (user_id, day, steps) values
  (:'bea', :'d'::date - 1, 15410), (:'ann', :'d'::date - 1, 14950), (:'cy', :'d'::date - 1, 14020), (:'robot', :'d'::date - 1, 99999);
select is((select count(*)::int from public.move_board_totals where day = :'d'::date - 1), 3, 'The board keeps everyone but test accounts');
select is((select count(*)::int from public.board_passes), 0, 'A first sync passes no one');

select tests.sign_in(:'ann');
set local role authenticated;
select public.move_checkin_state(:'d'::date) as s \gset
reset role;
select is((:'s')::jsonb -> 'yesterday' ->> 'place', '2', 'Ann was 2nd yesterday');
select is((:'s')::jsonb -> 'yesterday' ->> 'people', '3', 'Of 3');
select is((:'s')::jsonb -> 'yesterday' ->> 'bones', '30', 'Top 3 pays 30');
select is(jsonb_array_length((:'s')::jsonb -> 'yesterday' -> 'rows'), 3, 'The person above, you, the person below');
select is((:'s')::jsonb -> 'yesterday' -> 'rows' -> 2 ->> 'name', 'Biscuit 🐾', 'A stranger shows by their hound''s name');
select ok((:'s')::jsonb ->> 'collected' is null, 'Not collected yet');

select bones_balance as b0 from public.profiles where id = :'ann' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_checkin_claim(:'d'::date) as s2 \gset
select public.move_checkin_claim(:'d'::date) as s3 \gset
reset role;
select is((select bones_balance from public.profiles where id = :'ann') - :b0, 31, 'Collect pays the place and the daily bonus');
select is((select daily_bonus_last_claimed_on from public.profiles where id = :'ann'), :'d'::date, 'It is the daily bonus');
select is((:'s3')::jsonb -> 'collected' ->> 'placeBones', '30', 'Collected, once');

-- Today: Ann passes her friend Bea.
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'d', 1000), (:'bea', :'d', 2000), (:'cy', :'d', 1500);
update public.daily_step_totals set steps = 2500 where user_id = :'ann' and day = :'d';
select is((select count(*)::int from public.board_passes where kind = 'move' and passer = :'ann' and passed = :'bea'), 1, 'Ann passed Bea');
select is((select count(*)::int from public.board_passes where kind = 'move' and passer = :'ann' and passed = :'cy'), 1, 'And Cy, in the top 10');
select is((select count(*)::int from public.daily_push_log where user_id = :'bea' and kind = 'passed'), 1, 'Bea gets one push');
update public.daily_step_totals set steps = 1600 where user_id = :'bea' and day = :'d';
update public.daily_step_totals set steps = 3000 where user_id = :'ann' and day = :'d';
select is((select count(*)::int from public.daily_push_log where user_id = :'bea' and kind = 'passed'), 1, 'One a day at most');

select tests.sign_in(:'bea');
set local role authenticated;
select public.move_checkin_state(:'d'::date) as sb \gset
reset role;
select is((:'sb')::jsonb -> 'today' -> 'passed' ->> 'name', 'Ann', 'Bea sees Ann passed her');
select is((:'sb')::jsonb -> 'today' -> 'gap' ->> 'points', '1401', 'And what it takes to pass her back');

-- Fetch Trail: Cy beats Bea's best.
insert into public.fetch_runs (user_id, day, started_at, finished_at, meters, treats, score) values
  (:'bea', :'d', now() - interval '5 minutes', now() - interval '4 minutes', 1200, 50, 4210);
insert into public.fetch_runs (id, user_id, day, started_at, meters, treats, score) values
  ('00000000-0000-0000-0000-00000000f001', :'cy', :'d', now() - interval '3 minutes', 1300, 60, 4388);
update public.fetch_runs set finished_at = now() where id = '00000000-0000-0000-0000-00000000f001';
select is((select count(*)::int from public.board_passes where kind = 'trail' and passer = :'cy' and passed = :'bea'), 1, 'Cy beat Bea on the trail');

select tests.sign_in(:'bea');
set local role authenticated;
select public.fetch_target(:'d'::date) as tb \gset
reset role;
select is((:'tb')::jsonb -> 'target' ->> 'name', 'Biscuit 🐾', 'Bea''s target is Cy''s hound');
select tests.sign_in(:'cy');
set local role authenticated;
select public.fetch_target(:'d'::date) as tc \gset
reset role;
select is((:'tc')::jsonb -> 'youPassed' ->> 'place', '1', 'Cy took 1st');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_daily_reasons_overview() as o \gset
reset role;
select is((:'o')::jsonb -> 'checkins' ->> 'people', '1', 'Admin: one check-in');
select is((:'o')::jsonb -> 'passes7d' ->> 'trail', '1', 'Admin: one trail pass');

select * from finish();
