-- 0325: Fetch Trail. Gear from Move points, a run, Golden Bones (dearer
-- each time, 5 a run), the distance check, the board, the Trail shop, Admin.
select plan(24);

-- The day's first-run Bones (0414) would change the balances counted here.
update public.daily_play_config set enabled = false where id;
-- The gear from any 5,000 Move points (0466) would change the counts here; 323 tests it.
update public.fetch_config set any_per = 0 where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', bones_balance = 1500 where id in (:'ann', :'bob');
select (now() at time zone 'utc')::date as today \gset

-- Ann: 4,500 steps and 20 minutes of strength today.
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'today', 4500);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'fetch-test-1', 'Traditional Strength Training', now() - interval '2 minutes', 'Apple Health', 20);

select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_state(:'today') as s \gset
select is((:'s'::jsonb -> 'gear' -> 'board' ->> 'left')::int, least(5, ((:'s'::jsonb -> 'gear' ->> 'points')::int) / 2000), 'A Hoverboard per 2,000 Move points');
select ok((:'s'::jsonb -> 'gear' -> 'jump' ->> 'left')::int >= 1, 'Strength Move points earn Spring paws');
select is((:'s'::jsonb -> 'gear' -> 'magnet' ->> 'left')::int, 0, 'No cardio, no Treat magnet');
select is(:'s'::jsonb -> 'golden_prices', '[100, 150, 250, 375, 500]'::jsonb, 'Golden Bones: 100, 150, 250, 375, 500');
select is(:'s'::jsonb -> 'equipped' ->> 'board', 'board_classic', 'The classic board to start');

-- A run.
select public.fetch_run_start(:'today') as run \gset
select is(public.fetch_use_gear(:'run', 'board'), (:'s'::jsonb -> 'gear' -> 'board' ->> 'left')::int - 1, 'Using a Hoverboard takes one from today''s bag');
select throws_ok(format('select public.fetch_use_gear(%L, %L)', :'run', 'magnet'), 'None left today: Move points earn more.', 'No gear you haven''t earned');
select is((public.fetch_golden(:'run') ->> 'price')::int, 100, 'The first Golden Bone is 100 Bones');
select is((public.fetch_golden(:'run') ->> 'price')::int, 150, 'the second 150');
select is((public.fetch_golden(:'run') ->> 'price')::int, 250, 'the third 250');
select is((public.fetch_golden(:'run') ->> 'price')::int, 375, 'the fourth 375');
select is((public.fetch_golden(:'run') ->> 'bones')::int, 1500 - 1375, 'the fifth 500: 1,375 spent');
select throws_ok(format('select public.fetch_golden(%L)', :'run'), 'No more Golden Bones this run.', 'Five a run at most');
reset role;
-- It ran for 20 seconds.
update public.fetch_runs set started_at = now() - interval '20 seconds' where id = :'run';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'run', 99999, 99999, 'log') as f \gset
select ok((:'f'::jsonb ->> 'meters')::int <= 20 * 26 + 30, 'A distance it couldn''t have run is cut to what it could');
select throws_ok(format('select public.fetch_golden(%L)', :'run'), 'That run is over.', 'No Golden Bones after the run');
select is(((public.fetch_state(:'today') -> 'board') -> 0 ->> 'golden')::int, 5, 'The board shows the Golden Bones the run used');
reset role;

-- Bob can't touch Ann's run; a new run starts at 100 again.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format('select public.fetch_golden(%L)', :'run'), 'That run isn''t yours.', 'Only your own run');
select public.fetch_run_start(:'today') as run2 \gset
select is((public.fetch_golden(:'run2') ->> 'price')::int, 100, 'Each run starts at 100');

-- The Trail shop.
select throws_ok(format('select public.fetch_equip(%L, %L)', :'today', 'board_flame'), 'Buy it first.', 'Can''t wear what you don''t own');
select is(public.fetch_buy(:'today', 'board_flame'), 1400 - 400, 'Buying the Flame board: 400 Bones');
select is(public.fetch_state(:'today') -> 'equipped' ->> 'board', 'board_flame', 'and it''s on');
select throws_ok(format('select public.fetch_buy(%L, %L)', :'today', 'board_golden'), 'Not enough Bones.', 'Not without the Bones');
reset role;

-- Admin.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_fetch_overview() as o \gset
select is((:'o'::jsonb ->> 'golden_7d')::int, 6, 'Admin: Golden Bones used this week');
select is((:'o'::jsonb ->> 'golden_people_7d')::int, 2, 'Admin: by 2 people');
reset role;

select * from finish();
