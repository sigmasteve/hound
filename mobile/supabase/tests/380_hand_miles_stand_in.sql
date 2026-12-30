-- 0530: in a miles challenge that counts workouts, typed miles stand in for
-- the walks that were missing when they were typed (started before, reached
-- Hound after; the higher counts), and every other walk counts on top.
select plan(18);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'cat');
update public.miles_check_config set enabled = true where id;
select (now() at time zone 'UTC')::date as today \gset
select (date_trunc('day', now()) + interval '1 minute') as t1 \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source, distance_per_person, hand_miles_cap)
  values ('00000000-0000-0000-0000-0000000052a1', '100 Mile Target', 'distance', :'ann', 31, now() - interval '3 days', now() + interval '28 days', 'miles', 100, 'workouts', true, 10),
         ('00000000-0000-0000-0000-0000000052a2', 'Every mile', 'distance', :'ann', 31, now() - interval '3 days', now() + interval '28 days', 'miles', 100, 'all', true, 10);
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000052a1', :'ann'), ('00000000-0000-0000-0000-0000000052a1', :'bob'),
  ('00000000-0000-0000-0000-0000000052a1', :'cat'),
  ('00000000-0000-0000-0000-0000000052a2', :'ann');
-- On Hound and in the challenge for more than a week, so Hound can see
-- whether their walks were syncing.
update public.profiles set created_at = now() - interval '10 days' where id in (:'ann', :'bob', :'cat');
update public.challenge_participants set joined_at = now() - interval '10 days' where user_id in (:'ann', :'bob', :'cat');

-- Ann's morning walk (3.0 mi) didn't reach Hound, so she typed 3.1.
select tests.sign_in(:'ann');
set local role authenticated;
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a1', :'today', 'walk', 3.1);
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a2', :'today', 'walk', 3.1);
reset role;
update public.hand_miles set created_at = :'t1'::timestamptz + interval '2 hours' where user_id = :'ann';
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  3.1, 'Typed: 3.1');

-- Then her walks sync: the morning one (saved by two apps), and one after
-- she typed.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'ann', 'w-morning', 'Walking', :'t1'::timestamptz, 'healthkit', 3.0, 60, :'t1'::timestamptz + interval '6 hours'),
  (:'ann', 'w-morning-copy', 'Walking', :'t1'::timestamptz, 'healthkit', 3.0, 60, :'t1'::timestamptz + interval '6 hours'),
  (:'ann', 'w-evening', 'Walking', :'t1'::timestamptz + interval '5 hours', 'healthkit', 2.0, 40, :'t1'::timestamptz + interval '6 hours');
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'ann', :'today', 0, 5.0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  5.1, 'The higher of 3.1 typed and the 3.0 walk, plus the 2.0 walk after');
select is((select raw_distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  5.0, 'The phone''s miles kept as sent');
select is((select hand_typed_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  3.1, 'What was typed is kept');
select is((select hand_overlap_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  3.0, '... and what the walk covered, its second copy not counted again');
select is((select hand_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  0.1, 'Typed miles on top: 0.1');

-- The same sync again, and a touch, change nothing.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'ann', :'today', 0, 5.0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000052a1', :'ann', :'today');
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000052a1', :'ann', :'today');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  5.1, 'A resend and touches keep 5.1');
select is((select raw_distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  5.0, '... and the phone''s 5.0');

-- Taking the typed miles off gives the walks back in full.
select id as hid from public.hand_miles where user_id = :'ann' and challenge_id = '00000000-0000-0000-0000-0000000052a1' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.remove_hand_miles(:'hid');
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'ann' and day = :'today'),
  5.0, 'Without typed miles: the walks, 5.0');

-- A challenge that counts every mile adds them as before.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a2', :'ann', :'today', 12000, 5.0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a2' and user_id = :'ann' and day = :'today'),
  8.1, 'Every mile: 5.0 + 3.1, as before');

-- Bob typed 5, and only a 1-mile walk from before the typing synced later.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'bob', 'b-1', 'Walking', :'t1'::timestamptz, 'healthkit', 1.0, 20, :'t1'::timestamptz + interval '3 hours');
select tests.sign_in(:'bob');
set local role authenticated;
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a1', :'today', 'walk', 5);
reset role;
update public.hand_miles set created_at = :'t1'::timestamptz + interval '2 hours' where user_id = :'bob';
select tests.sign_in(:'bob');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'bob', :'today', 0, 1.0)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'bob' and day = :'today'),
  5.0, 'The typed 5 stands: never fewer than typed, a 1-mile walk inside it');
select is((select hand_overlap_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'bob' and day = :'today'),
  1.0, '... the walk inside it');

-- Then a 4.5-mile walk from before the typing syncs: walks of 5.5 beat it.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'bob', 'b-0', 'Walking', :'t1'::timestamptz + interval '1 hour', 'healthkit', 4.5, 90, :'t1'::timestamptz + interval '8 hours');
select tests.sign_in(:'bob');
set local role authenticated;
update public.progress_snapshots set distance_mi = 5.5
  where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'bob' and day = :'today';
reset role;
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'bob' and day = :'today'),
  5.5, 'Walks of 5.5 beat the typed 5: never fewer than the walks');

-- Dee's walks sync every day; she typed 0.5 for her walk from the car, and
-- the walk she recorded that morning only reached Hound later: both count.
select tests.new_user('Dee') as dee \gset
update public.profiles set time_zone = 'UTC' where id = :'dee';
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000052a1', :'dee');
update public.profiles set created_at = now() - interval '10 days' where id = :'dee';
update public.challenge_participants set joined_at = now() - interval '10 days' where user_id = :'dee';
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'dee', 'd-old', 'Walking', now() - interval '2 days', 'healthkit', 3.0, 60, :'t1'::timestamptz - interval '1 day'),
  (:'dee', 'd-1', 'Walking', :'t1'::timestamptz, 'healthkit', 0.58, 12, :'t1'::timestamptz + interval '6 hours');
select tests.sign_in(:'dee');
set local role authenticated;
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a1', :'today', 'walk', 0.5);
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'dee', :'today', 0, 0.58)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
update public.hand_miles set created_at = :'t1'::timestamptz + interval '2 hours' where user_id = :'dee';
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000052a1', :'dee', :'today');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'dee' and day = :'today'),
  1.08, 'Walks syncing when she typed: the typed miles were another walk, both count');

-- Cat's watch walk (6.83) was already in Hound when she typed 1.25 more:
-- the typed miles are extra, so both count.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'cat', 'c-1', 'Walking', :'t1'::timestamptz, 'healthkit', 6.83, 120, :'t1'::timestamptz + interval '2 hours 10 minutes');
select tests.sign_in(:'cat');
set local role authenticated;
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'cat', :'today', 0, 6.83);
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a1', :'today', 'walk', 1.25);
reset role;
update public.hand_miles set created_at = :'t1'::timestamptz + interval '4 hours' where user_id = :'cat';
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000052a1', :'cat', :'today');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'cat' and day = :'today'),
  8.08, 'A walk already showing when miles were typed: both count, 8.08');
select is((select hand_overlap_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'cat' and day = :'today'),
  0::numeric, '... nothing taken off');

-- Eve joined Hound and the challenge 3 days ago: no week behind her typing,
-- so Hound can't tell whether her walks were syncing. Both count.
select tests.new_user('Eve') as eve \gset
update public.profiles set time_zone = 'UTC', created_at = now() - interval '3 days' where id = :'eve';
insert into public.challenge_participants (challenge_id, user_id, joined_at) values ('00000000-0000-0000-0000-0000000052a1', :'eve', now() - interval '3 days');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, synced_at) values
  (:'eve', 'e-1', 'Walking', :'t1'::timestamptz, 'healthkit', 0.58, 12, :'t1'::timestamptz + interval '6 hours');
select tests.sign_in(:'eve');
set local role authenticated;
select public.add_hand_miles('00000000-0000-0000-0000-0000000052a1', :'today', 'walk', 0.5);
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values ('00000000-0000-0000-0000-0000000052a1', :'eve', :'today', 0, 0.58)
  on conflict (challenge_id, user_id, day) do update set steps = excluded.steps, distance_mi = excluded.distance_mi;
reset role;
update public.hand_miles set created_at = :'t1'::timestamptz + interval '2 hours' where user_id = :'eve';
select public.hand_miles_refresh('00000000-0000-0000-0000-0000000052a1', :'eve', :'today');
select is((select distance_mi from public.progress_snapshots where challenge_id = '00000000-0000-0000-0000-0000000052a1' and user_id = :'eve' and day = :'today'),
  1.08, 'New this week: no history to go on, so the typed miles and the walk both count');

select is((select count(*)::int from public.miles_flags where user_id in (:'ann', :'bob', :'cat', :'dee', :'eve')), 0, 'No miles check flags');

select * from finish();
