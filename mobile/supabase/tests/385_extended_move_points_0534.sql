-- 0534: Extended distance in Move points: a steps Distance with a goal each,
-- totals from steps (steps + Move points), each person's own pick, the card.
select plan(22);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset

update public.extended_config set finish_bones = 500, enabled = true, pick_days = 7, repick_months = 1, stop_every = 250000 where id;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_steps, counts) values
  ('00000000-0000-0000-0000-000000053401', '2 Million in 2027', 'distance', :'ann', 30,
   now() - interval '10 days', now() + interval '20 days',
   (now() at time zone public.workout_log_tz(:'bob'))::date - 10, 'steps', 1000000, 'move');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000053401', :'ann');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.extended_setup('00000000-0000-0000-0000-000000053401', 365, 500)$$,
  'Pick a goal of 1,000 to 100,000,000.', 'a points goal is points');
select lives_ok($$select public.extended_setup('00000000-0000-0000-0000-000000053401', 365, 2000000)$$, 'Ann makes it a year, 2M each');
reset role;

select is((select distance_goal_steps from public.challenges where id = '00000000-0000-0000-0000-000000053401'), 2000000, 'the goal is 2,000,000');
select is((select distance_goal_unit from public.challenges where id = '00000000-0000-0000-0000-000000053401'), 'steps', 'still steps, not miles');
select is((select distance_per_person and extended from public.challenges where id = '00000000-0000-0000-0000-000000053401'), true, 'a goal each, Extended');
select is((select duration_days from public.challenges where id = '00000000-0000-0000-0000-000000053401'), 365, '365 days');

-- Bob joins on day 11: 2M scaled to 355 of 365 days.
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000053401', :'bob');
select is((select goal_mi from public.challenge_participants where challenge_id = '00000000-0000-0000-0000-000000053401' and user_id = :'bob'),
  round(2000000 * 355 / 365.0), 'Bob''s share is 1,945,205');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.extended_state('00000000-0000-0000-0000-000000053401')->>'unit', 'points', 'the card is in points');
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->>'stop_every')::int, 250000, 'a stop every 250,000');
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->>'can_pick')::boolean, true, 'Bob can pick his goal');
select is((public.extended_pick_goal('00000000-0000-0000-0000-000000053401', 1000000)->>'my_goal')::numeric,
  round(1000000 * 355 / 365.0), 'he picks 1M, scaled to his days');
select throws_ok($$select public.extended_pick_goal('00000000-0000-0000-0000-000000053401', 50)$$,
  'Pick a goal of 100,000 to 10,000,000.', 'within limits');
reset role;

-- Ann's first day was 10 days ago: her goal is set until a month after it.
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->>'can_pick')::boolean, false, 'Ann''s goal is set for now');
select throws_like($$select public.extended_pick_goal('00000000-0000-0000-0000-000000053401', 3000000)$$,
  'You can change your goal from %', 'she can change it from a month after her first day');
reset role;

-- A month and more in, she can.
update public.challenges set start_day = start_day - 30, starts_at = starts_at - interval '30 days'
  where id = '00000000-0000-0000-0000-000000053401';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.extended_state('00000000-0000-0000-0000-000000053401')->>'pick_phase', 'change', 'a month in, changing is open');
select is((public.extended_pick_goal('00000000-0000-0000-0000-000000053401', 3000000)->>'my_goal')::numeric, 3000000::numeric, 'Ann raises hers to 3M');
select is((public.extended_pick_goal('00000000-0000-0000-0000-000000053401', 2000000)->>'own_goal')::boolean, false, 'back to 2M is the default');
reset role;
select is((select prev_goal from public.extended_goal_picks where user_id = :'ann' and goal = 3000000), 2000000::numeric,
  'each change keeps the goal before it');

-- Steps (with Move points in them) count, miles don't.
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  select '00000000-0000-0000-0000-000000053401', :'ann', (now() at time zone public.workout_log_tz(:'ann'))::date - g, 150000, 3
  from generate_series(1, 14) g;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values
  ('00000000-0000-0000-0000-000000053401', :'bob', (now() at time zone public.workout_log_tz(:'bob'))::date - 1, 8000, 3);

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->>'my_total')::numeric, 2100000::numeric, 'Ann''s card: 2,100,000');
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->'finished'->>'bones')::int, 500, 'past 2M: finished, 500 Bones');
select is((public.extended_state('00000000-0000-0000-0000-000000053401')->>'together')::numeric, 2108000::numeric, 'everyone together');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_extended_overview()->>'points')::bigint, 2108000::bigint, 'Admin counts points apart from miles');
reset role;

select * from finish();
