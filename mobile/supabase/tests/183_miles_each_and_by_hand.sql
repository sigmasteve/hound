-- 0304: a miles challenge with a goal for each person, and miles added by
-- hand: the creator's daily cap, any day back to the start, joined to the
-- day's progress with the phone's own miles, undo for 15 minutes, Admin.
select plan(34);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat');
select (now() at time zone 'America/New_York')::date as today \gset

-- December's 100 miles each, started 3 days ago, hand miles up to 10 a day.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source, distance_per_person, hand_miles_cap)
  values ('00000000-0000-0000-0000-0000000010a1', '100 miles each', 'distance', :'ann', 31, now() - interval '3 days', now() + interval '28 days', 'miles', 100, 'all', true, 10);
-- A plain pool without hand miles.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi)
  values ('00000000-0000-0000-0000-0000000010a2', 'Group pool', 'distance', :'ann', 7, now(), now() + interval '7 days', 'miles', 300);
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000010a1', :'ann'), ('00000000-0000-0000-0000-0000000010a1', :'bob'),
  ('00000000-0000-0000-0000-0000000010a2', :'ann');
select start_day as first from public.challenges where id = '00000000-0000-0000-0000-0000000010a1' \gset

select tests.sign_in(:'ann');
set local role authenticated;

select is(public.hand_miles_state('00000000-0000-0000-0000-0000000010a2') ->> 'reason', 'This challenge counts only the miles your phone tracks.', 'No hand miles unless the creator turns them on');
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'walk', 2)$q$, '00000000-0000-0000-0000-0000000010a2', :'today'),
  'This challenge counts only the miles your phone tracks.', '... and adding is refused');

select public.hand_miles_state('00000000-0000-0000-0000-0000000010a1') as st \gset
select is((:'st'::jsonb) ->> 'per_person', 'true', 'A goal for each person');
select is(((:'st'::jsonb) ->> 'goal_mi')::numeric, 100::numeric, '... of 100 miles');
select is(((:'st'::jsonb) ->> 'cap')::numeric, 10::numeric, 'The creator''s cap: 10 a day');
select is((:'st'::jsonb) -> 'reason', 'null'::jsonb, 'Hand miles are on');
select is(((:'st'::jsonb) ->> 'first_day')::date, :'first'::date, 'From the first day...');
select is(((:'st'::jsonb) ->> 'last_day')::date, :'today'::date, '... to today');

-- A walk today: 3.1 miles.
select public.add_hand_miles('00000000-0000-0000-0000-0000000010a1', :'today', 'walk', 3.1) as st \gset
select is(((:'st'::jsonb) -> 'by_day' ->> :'today')::numeric, 3.1, 'Today has 3.1 by hand');
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'today'),
  3.1, 'The day''s progress has them');

-- The phone syncs today: 2 miles of its own.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000010a1', :'ann', :'today', 4000, 2.0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'today'),
  5.1, 'The phone''s 2 plus 3.1 by hand');
select is((select raw_distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'today'),
  2.0, 'The phone''s own miles kept apart');

-- A later sync sending 0 keeps what was saved.
select tests.sign_in(:'ann');
set local role authenticated;
update public.progress_snapshots set distance_mi = 0 where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'today';
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'today'),
  5.1, 'A sync of 0 doesn''t wipe the day');

select tests.sign_in(:'ann');
set local role authenticated;
-- The cap is per day.
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'run', 7)$q$, '00000000-0000-0000-0000-0000000010a1', :'today'),
  'You can add up to 6.9 more miles by hand for that day.', 'The day''s cap counts what''s there');
-- Catching up: the first day, which the phone never synced.
select public.add_hand_miles('00000000-0000-0000-0000-0000000010a1', :'first', 'jog', 5);
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'walk', 1)$q$, '00000000-0000-0000-0000-0000000010a1', (:'first'::date - 1)),
  'Pick a day from the challenge''s first day to today.', 'Not before the first day');
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'walk', 1)$q$, '00000000-0000-0000-0000-0000000010a1', (:'today'::date + 1)),
  'Pick a day from the challenge''s first day to today.', 'Not tomorrow');
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'swim', 1)$q$, '00000000-0000-0000-0000-0000000010a1', :'today'),
  'Pick walk, jog or run.', 'Walk, jog or run');
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'first'),
  5::numeric, 'A day the phone never synced gets its progress from the hand miles');
select is((select sum(distance_mi) from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann'),
  10.1, 'The board''s total: 5.1 + 5');

-- Change an entry: move the first day's jog to yesterday, as a 4-mile run.
select tests.sign_in(:'ann');
set local role authenticated;
select (select e ->> 'id' from jsonb_array_elements(public.hand_miles_state('00000000-0000-0000-0000-0000000010a1') -> 'entries') e where (e ->> 'day')::date = :'first'::date) as first_entry \gset
select is((public.hand_miles_state('00000000-0000-0000-0000-0000000010a1') -> 'entries' -> 0 ->> 'can_edit'), 'true', 'Entries can be changed while it runs');
select public.update_hand_miles(:'first_entry', (:'today'::date - 1), 'run', 4);
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = :'first'),
  0::numeric, 'Changed: the first day loses the miles...');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = (:'today'::date - 1)),
  4::numeric, '... and yesterday has them, as 4');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.update_hand_miles(%L, %L, 'run', 8)$q$, :'first_entry', :'today'),
  'You can add up to 6.9 more miles by hand for that day.', 'A change keeps to the day''s cap');
-- Delete it.
select public.remove_hand_miles(:'first_entry');
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000010a1' and user_id = :'ann' and day = (:'today'::date - 1)),
  0::numeric, 'Deleted: its miles come off');

-- Only people in it.
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format($q$select public.add_hand_miles(%L, %L, 'walk', 1)$q$, '00000000-0000-0000-0000-0000000010a1', :'today'),
  'Join the challenge to add miles.', 'Join first');
reset role;

-- Everyone's hand miles, for the board.
select tests.sign_in(:'bob');
set local role authenticated;
select is(((public.hand_miles_state('00000000-0000-0000-0000-0000000010a1') -> 'by_user') ->> :'ann')::numeric, 3.1, 'Others see Ann''s miles by hand');
reset role;

-- A community challenge (0305): anyone with the code joins as needed.
update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cat_walks' where id = :'cat';
update public.profiles set username = 'bob_b' where id = :'bob';
select tests.sign_in(:'cat');
set local role authenticated;
select public.confirm_community_age();
select id as comm, join_code as comm_code from public.publish_community_challenge('December 100 Miles', 'A hundred miles each, any way you like.',
  'distance', 31, now() - interval '2 hours', now() + interval '30 days', false, null, 'miles', 100, null, null, null, 'all', null, true, 15) \gset
reset role;
select is((select distance_per_person from public.challenges where id = :'comm'), true, 'Community: a goal for each person');
select is((select hand_miles_cap from public.challenges where id = :'comm'), 15::numeric, 'Community: miles by hand, 15 a day');
update public.challenges set review_state = 'listed' where id = :'comm';
select tests.sign_in(:'bob');
set local role authenticated;
select public.confirm_community_age();
select is(public.join_by_code(:'comm_code'), :'comm'::uuid, 'Someone joins with the code');
select is(((public.add_hand_miles(:'comm', :'today', 'run', 6.2) -> 'by_day') ->> :'today')::numeric, 6.2, '... and adds a 10K by hand');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is((select count(*)::int from public.publish_community_challenge('Plain pool', null, 'distance', 7, now(), now() + interval '3 days', false, null, 'miles', 50)), 1,
  'Published without them: both off (the old call still works)');
reset role;

-- Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_miles_overview()', 'not authorized', 'Admins only');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_miles_overview() ->> 'per_person_live')::int, 2, 'Admin: two per-person miles challenges running (one community)');
select is((public.admin_miles_overview() ->> 'hand_people_ever')::int, 2, 'Admin: two people have added miles by hand');
reset role;
