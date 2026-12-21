-- 0458: one Hound streak. Counting back at the first read, today kept by Move
-- points or a game, a stop paid once, a missed day covered by a freeze or
-- breaking it, freezes earned by days and by Move points, the goal streak
-- carried over with its shields, the moments cleared, the push job, and Admin
-- only for admins.
select plan(22);

update public.hound_streak_config set enabled = true, move_floor = 2000, freeze_days = 7, freeze_move = 50000,
  freeze_max = 2, stops = '{"3": 10, "7": 50}'::jsonb, launched_at = now() + interval '1 hour' where id;
update public.daily_play_config set enabled = false where true;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
select public.hound_streak_today(:'ann') as today \gset

-- Ann moved the last two days.
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'today'::date - 2, 2500), (:'ann', :'today'::date - 1, 9000)
  on conflict (user_id, day) do update set total = excluded.total;
select bones_balance as ann_before from public.profiles where id = :'ann' \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hound_streak_state() ->> 'streak')::int, 2, 'The first read counts back the days in a row');
select is((public.hound_streak_state() ->> 'at_risk')::boolean, true, 'Today isn''t kept yet');
select is((public.hound_streak_state() -> 'launch' ->> 'from')::int, 2, 'An account from before launch sees where it starts');
reset role;

-- A game play keeps today.
insert into public.pup_runs (user_id, day, mode, seed, rules) values (:'ann', :'today', 'free', 1, '{}'::jsonb);
select is((select how from public.hound_streak_days where user_id = :'ann' and day = :'today'), 'game', 'A play in a game marks the day');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hound_streak_state() ->> 'streak')::int, 3, 'Kept today, it counts');
select is((public.hound_streak_state() -> 'moment' ->> 'stop')::int, 3, 'The 3-day stop is a moment');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), :'ann_before'::int + 10, 'and pays its Bones');
select tests.sign_in(:'ann');
set local role authenticated;
select public.hound_streak_state();
select public.note_hound_streak('moment');
select ok(public.hound_streak_state() -> 'moment' = 'null'::jsonb, 'Seen, the moment goes');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), :'ann_before'::int + 10, 'A stop pays once');

-- A missed day: a freeze holds it; without one it starts again.
update public.hound_streaks set streak = 5, freezes = 1, settled_through = :'today'::date - 3, kept_toward = 0, move_toward = 0
  where user_id = :'ann';
delete from public.move_board_totals where user_id = :'ann' and day = :'today'::date - 2;
delete from public.hound_streak_days where user_id = :'ann' and day = :'today'::date - 2;
select public.hound_streak_settle(:'ann');
select is((select how from public.hound_streak_days where user_id = :'ann' and day = :'today'::date - 2), 'freeze', 'A freeze covers the missed day');
select is((select streak from public.hound_streaks where user_id = :'ann'), 6, 'and holds the streak without adding to it');
select is((select freezes from public.hound_streaks where user_id = :'ann'), 0, 'It''s used up');

update public.hound_streaks set streak = 5, freezes = 0, settled_through = :'today'::date - 3 where user_id = :'ann';
delete from public.hound_streak_days where user_id = :'ann' and day = :'today'::date - 2;
select public.hound_streak_settle(:'ann');
select is((select streak from public.hound_streaks where user_id = :'ann'), 1, 'With no freeze a miss starts it again');

-- Freezes are earned: every 7 days kept, and every 50,000 Move points.
update public.hound_streaks set streak = 10, freezes = 0, kept_toward = 6, move_toward = 0, settled_through = :'today'::date - 2
  where user_id = :'ann';
select public.hound_streak_settle(:'ann');
select is((select freezes from public.hound_streaks where user_id = :'ann'), 1, 'The 7th day kept earns a freeze');
update public.hound_streaks set freezes = 0, kept_toward = 0, move_toward = 45000, settled_through = :'today'::date - 2
  where user_id = :'ann';
select public.hound_streak_settle(:'ann');
select is((select freezes from public.hound_streaks where user_id = :'ann'), 1, '50,000 Move points earn a freeze');

-- Bob's goal streak carries over, his shields as freezes.
insert into public.goal_streaks (user_id, streak, best_streak, last_hit_on, shields)
  values (:'bob', 12, 12, :'today'::date - 1, 1);
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.hound_streak_state() ->> 'streak')::int, 12, 'A goal streak still alive carries over');
select is((public.hound_streak_state() ->> 'freezes')::int, 1, 'Its shields become freezes');
select public.note_hound_streak('launch');
select ok(public.hound_streak_state() -> 'launch' = 'null'::jsonb, 'The launch moment shows once');
reset role;
select is((select shields from public.goal_streaks where user_id = :'bob'), 0, 'and the shields aren''t counted twice');

select ok(public.hound_streak_tick() >= 0, 'The half-hourly push job runs');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_hound_streak_overview()$$, 'Admins only.', 'Admin is for admins');
select throws_ok($$select * from public.buy_streak_shield()$$,
  'Streak Shields are retired: your Hound streak earns freezes on its own. Update Hound to see it.',
  'Streak Shields can''t be bought any more');
reset role;

select * from finish();
