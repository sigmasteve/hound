-- 0307: what counts in a miles challenge. The creator's on foot / rides
-- too, a person's own workouts left out, the phone's 0 for a day with
-- none counted, hand miles kept, Admin.
select plan(21);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat');

-- New: on foot by default. Ann's, hand miles up to 10 a day.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source, distance_per_person, hand_miles_cap)
  values ('00000000-0000-0000-0000-0000000010b1', '100 miles each', 'distance', :'ann', 31, now() - interval '3 days', now() + interval '28 days', 'miles', 100, 'workouts', true, 10);
-- A steps pool: not for this.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_steps)
  values ('00000000-0000-0000-0000-0000000010b2', 'Steps pool', 'distance', :'ann', 7, now(), now() + interval '7 days', 'steps', 100000);
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000010b1', :'ann'), ('00000000-0000-0000-0000-0000000010b1', :'bob'),
  ('00000000-0000-0000-0000-0000000010b2', :'ann');
select start_day as first from public.challenges where id = '00000000-0000-0000-0000-0000000010b1' \gset

select is((select miles_on_foot from public.challenges where id = '00000000-0000-0000-0000-0000000010b1'), true, 'A new miles challenge counts on foot');

-- The creator switches to rides too, and back.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.set_miles_on_foot('00000000-0000-0000-0000-0000000010b1', false), false, 'The creator lets rides count');
reset role;
select is((select miles_on_foot from public.challenges where id = '00000000-0000-0000-0000-0000000010b1'), false, '... saved');
select isnt((select miles_on_foot_set_at from public.challenges where id = '00000000-0000-0000-0000-0000000010b1'), null, '... and when (Admin)');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($q$select public.set_miles_on_foot('00000000-0000-0000-0000-0000000010b1', true)$q$,
  'Only the challenge''s creator can change that.', 'Someone else in it can''t');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.set_miles_on_foot('00000000-0000-0000-0000-0000000010b1', true), true, 'An admin can');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.set_miles_on_foot('00000000-0000-0000-0000-0000000010b2', true)$q$,
  'That''s for a miles challenge.', 'Not for a steps pool');

-- Bob leaves a ride out, then counts it again.
select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.my_workout_skips('00000000-0000-0000-0000-0000000010b1')), 0, 'Nothing left out yet');
select is(jsonb_array_length(public.skip_challenge_workout('00000000-0000-0000-0000-0000000010b1', 'hk-ride-1', true)), 1, 'Bob leaves one out');
select is(jsonb_array_length(public.skip_challenge_workout('00000000-0000-0000-0000-0000000010b1', 'hk-ride-1', true)), 1, '... twice is still one');
select is(public.my_workout_skips('00000000-0000-0000-0000-0000000010b1') ->> 0, 'hk-ride-1', '... that one');
select is(jsonb_array_length(public.skip_challenge_workout('00000000-0000-0000-0000-0000000010b1', 'hk-ride-1', false)), 0, 'Counted again');
select public.skip_challenge_workout('00000000-0000-0000-0000-0000000010b1', 'hk-ride-2', true);
select throws_ok($q$select * from public.challenge_workout_skips$q$, '42501', null, 'The table itself is closed');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.my_workout_skips('00000000-0000-0000-0000-0000000010b1')), 0, 'Ann sees only her own');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok($q$select public.skip_challenge_workout('00000000-0000-0000-0000-0000000010b1', 'x', true)$q$,
  'Join the challenge first.', 'Not in it: refused');

-- The phone's miles: 6 today (a run and a ride), with 2 by hand.
select tests.sign_in(:'bob');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000010b1', :'bob', :'first', 0, 6.0)
  on conflict (challenge_id, user_id, day) do update set distance_mi = excluded.distance_mi;
select public.add_hand_miles('00000000-0000-0000-0000-0000000010b1', :'first', 'walk', 2);
-- An app write of 0 keeps what was there (0115)...
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000010b1', :'bob', :'first', 0, 0)
  on conflict (challenge_id, user_id, day) do update set distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010b1' and user_id = :'bob' and day = :'first'),
  8.0, 'A plain 0 from the phone keeps the day');
-- ... but the day's own miles set to 0 (every workout left out) stick, hand miles kept.
select tests.sign_in(:'bob');
set local role authenticated;
select public.set_my_miles_days('00000000-0000-0000-0000-0000000010b1', jsonb_build_array(jsonb_build_object('day', :'first', 'mi', 0)));
reset role;
select is((select raw_distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010b1' and user_id = :'bob' and day = :'first'),
  0::numeric, 'Nothing counted that day: the phone''s miles are 0');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010b1' and user_id = :'bob' and day = :'first'),
  2::numeric, '... the 2 by hand still count');
-- The same total as before still sets the phone's own (2 phone + 0 hand would read as unchanged).
select tests.sign_in(:'bob');
set local role authenticated;
select public.set_my_miles_days('00000000-0000-0000-0000-0000000010b1', jsonb_build_array(jsonb_build_object('day', :'first', 'mi', 2),
  jsonb_build_object('day', (:'first'::date - 5)::text, 'mi', 9)));
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010b1' and user_id = :'bob' and day = :'first'),
  4::numeric, 'The phone''s 2 and 2 by hand');
select is((select count(*)::int from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010b1' and user_id = :'bob' and day < :'first'),
  0, 'A day before the start is ignored');

-- Admin.
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_miles_overview() as o \gset
reset role;
select ok(((:'o'::jsonb) ->> 'on_foot_live')::int >= 1 and ((:'o'::jsonb) ->> 'skips_7d')::int >= 1 and ((:'o'::jsonb) ->> 'skip_people_ever')::int >= 1
  and ((:'o'::jsonb) ->> 'switched_ever')::int >= 1 and (:'o'::jsonb) ? 'rides_live', 'Admin sees what counts and what''s left out');

select * from finish();
