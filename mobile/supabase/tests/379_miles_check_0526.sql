-- 0526: miles have to be explained by steps or a workout; big and cut days
-- on Admin's list; Admin's decisions; App in review.
select plan(31);

update public.miles_check_config set enabled = true, steps_per_mile = 1300, flag_mi = 50, max_mph = 36 where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Rev') as rev \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'rev');

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source)
  values ('00000000-0000-0000-0000-0000000026a1', 'Walk', 'distance', :'ann', 31, now() - interval '5 days', now() + interval '26 days', 'miles', 24901, 'all');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000026a1', :'ann');

-- The phone writes its day as a signed-in client does.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000026a1', :'ann', current_date, 13000, 8);
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 8.00::numeric(6,2),
  'Miles the steps explain count');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000026a1', :'ann', current_date, 13000, 110.6)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 10.00::numeric(6,2),
  '110.6 mi on 13,000 steps counts 10');
select is((select sent_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 110.60::numeric(6,2),
  '... and what the phone sent is kept');
select is((select kind from public.miles_flags where user_id = :'ann' and day = current_date), 'cut', '... and it''s on Admin''s list');

-- The same again from the phone: still checked.
select tests.sign_in(:'ann');
set local role authenticated;
update public.progress_snapshots set distance_mi = 110.6 where user_id = :'ann' and day = current_date;
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 10.00::numeric(6,2),
  'Sending it again doesn''t get past the check');

-- Steps going up with the same miles: a touch, still 10.
select tests.sign_in(:'ann');
set local role authenticated;
update public.progress_snapshots set steps = 14000 where user_id = :'ann' and day = current_date;
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 10.00::numeric(6,2),
  'A steps-only write leaves the miles');

-- A watch workout with miles arrives: the day is put right.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min)
  values (:'ann', 'run-1', 'Running', date_trunc('day', now()) + interval '9 hours', 'healthconnect', 50, 420);
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 60.77::numeric(6,2),
  'A 50 mi watch workout adds its miles (steps then workout)');
select is((select kind from public.miles_flags where user_id = :'ann' and day = current_date), 'cut', '... still more sent than explained');

-- A workout faster than a car only counts at the top speed.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min)
  values (:'ann', 'drive-1', 'Walking', date_trunc('day', now()) + interval '12 hours', 'healthconnect', 60, 60);
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 96.77::numeric(6,2),
  'A 60 mi "walk" in an hour counts 36');

-- Hand-logged workouts don't back miles.
select is(public.miles_workout_mi(:'ann', current_date), 86.00::numeric, 'Workout miles: 50 + 36');

-- Admin: count it all.
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_miles_decide('00000000-0000-0000-0000-0000000026a1', :'ann', current_date, 'all');
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 110.60::numeric(6,2),
  'Count it all: what was sent');
select is((select decided from public.miles_flags where user_id = :'ann' and day = current_date), 'all', '... decided on the list');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_miles_decide('00000000-0000-0000-0000-0000000026a1', :'ann', current_date, 'steps');
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 10.77::numeric(6,2),
  'Steps only: 14,000 steps');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_miles_decide('00000000-0000-0000-0000-0000000026a1', :'ann', current_date, null);
select public.admin_miles_check_overview() as o \gset
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date), 96.77::numeric(6,2),
  'Automatic again');
select is(((:'o'::jsonb) ->> 'open')::int, 1, 'Admin''s overview: one day to look at');
select is(((:'o'::jsonb) -> 'days' -> 0 ->> 'sent_mi')::numeric, 110.6, '... with what was sent');

-- Hand miles (0304) aren't checked.
update public.challenges set hand_miles_cap = 20 where id = '00000000-0000-0000-0000-0000000026a1';
insert into public.hand_miles (challenge_id, user_id, day, activity, miles) values ('00000000-0000-0000-0000-0000000026a1', :'ann', current_date - 1, 'walk', 12);
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000026a1', :'ann', current_date - 1);
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date - 1), 12.00::numeric(6,2),
  'Hand miles count whole');

-- Off: as before.
update public.miles_check_config set enabled = false where id;
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000026a1', :'ann', current_date - 2, 0, 40);
reset role;
select is((select distance_mi from public.progress_snapshots where user_id = :'ann' and day = current_date - 2), 40.00::numeric(6,2),
  'Off, miles count as sent');
update public.miles_check_config set enabled = true where id;

-- Someone else can't decide.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_miles_decide('00000000-0000-0000-0000-0000000026a1', auth.uid(), current_date, 'all')$q$,
  'Admins only.', 'Only an admin decides');
reset role;

-- App in review.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('00000000-0000-0000-0000-0000000026a2', 'Global', 'steps', :'boss', 7, now(), now() + interval '7 days', true);
select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_set_reviewer(:'rev', 'android');
reset role;
select is((select is_test from public.profiles where id = :'rev'), true, 'A reviewer is a test account while the switch is off');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_set_review_mode('android', true) ->> 'accounts')::int, 1, 'Android in review');
reset role;
select is((select is_test from public.profiles where id = :'rev'), false, '... the reviewer has everything');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000026a2', :'rev');
select is((select count(*)::int from public.challenge_participants where user_id = :'rev'), 1, '... and can join a Global');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_set_review_mode('android', false);
select public.admin_review_mode() as m \gset
reset role;
select is((select is_test from public.profiles where id = :'rev'), true, 'Approved: a test account again');
select is((select count(*)::int from public.challenge_participants where user_id = :'rev'), 0, '... out of the running Global');
select is((:'m'::jsonb) -> 'android' -> 'accounts' -> 0 ->> 'id', :'rev', 'Admin lists the reviewer under Android');


-- 0527: a miles challenge that counts workouts sends steps 0, so it isn't checked.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi)
  values ('00000000-0000-0000-0000-0000000027b1', 'December 100', 'distance', :'ann', 31, now() - interval '20 days', now() + interval '5 days', 'miles', 100);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000027b1', :'ann');
select ok(not public.miles_check_applies('00000000-0000-0000-0000-0000000027b1'), 'A workout-miles challenge isn''t checked');
select ok(public.miles_check_applies('00000000-0000-0000-0000-0000000026a1'), '... an every-mile one is');
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000027b1', :'ann', current_date - 12, 0, 4.2);
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000027b1' and day = current_date - 12),
  4.20::numeric(6,2), 'Workout miles from before someone joined count with no steps');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000026a1', :'ann', current_date - 3, 0, 9);
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000026a1' and day = current_date - 3),
  9.00::numeric(6,2), 'No steps on file: counted, never cut');
select is((select kind from public.miles_flags where challenge_id = '00000000-0000-0000-0000-0000000026a1' and day = current_date - 3),
  'nosteps', '... and on Admin''s list to decide');

select * from finish();
