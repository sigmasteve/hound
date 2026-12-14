-- 0404: training for a race. A plan is made from the phone's weeks; a missed
-- key run moves to a free day that week; a synced run ticks the day it
-- covers (one a day), a strength workout the strength day; the race, any day
-- of race week, finishes it with its Bones, the medal and the collar; a week
-- kept pays; by hand without Health; pause; Admin.
select plan(33);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'Etc/UTC' where id in (:'ann', :'bob', :'ada');

select ok(public.race_on_foot('Outdoor Run') and public.race_on_foot('Walking') and public.race_on_foot('Running'), 'Runs and walks are on foot');
select ok(not public.race_on_foot('Outdoor Cycling') and not public.race_on_foot('Indoor Run on a rowing machine'), 'Rides and rows aren''t');

-- Ann's plan: a 5K in two weeks, the first started 3 days ago.
select (now() at time zone 'Etc/UTC')::date as today \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(
  format($q$select public.race_plan_create('{"distance":"5k","race_mi":3.1,"start_date":"%s","weeks":2,"run_days":[1,3,5],"long_day":5}', '[{"day":"%s","kind":"easy","title":"Easy 3","miles":3}]')$q$, :'today'::date - 3, :'today'::date - 3),
  'A plan ends with its race.');
select is(
  jsonb_array_length(public.race_plan_create(
    jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'race_name', 'Turkey Trot', 'race_date', :'today'::date + 10,
      'start_date', :'today'::date - 3, 'weeks', 2, 'run_days', '[1,3,5]'::jsonb, 'long_day', 5, 'style', 'run', 'level', 'some',
      'base_from', 'health', 'easy_pace_s', 600, 'goal_pace_s', 540),
    jsonb_build_array(
      jsonb_build_object('day', :'today'::date - 3, 'kind', 'easy', 'title', 'Easy 3', 'miles', 3),
      jsonb_build_object('day', :'today'::date - 2, 'kind', 'long', 'title', 'Long 6', 'miles', 6),
      jsonb_build_object('day', :'today'::date - 1, 'kind', 'strength', 'title', 'Strength', 'miles', 0),
      jsonb_build_object('day', :'today'::date + 1, 'kind', 'easy', 'title', 'Easy 3', 'miles', 3),
      jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', 'Turkey Trot', 'miles', 3.1)
    )) -> 'workouts'), 5, 'The plan is made with its five days');
reset role;

select is((select missed from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.day = :'today'::date - 3), true, 'An easy run missed is missed');
select is((select array[w.day, w.moved_from] from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'long'),
  array[:'today'::date, :'today'::date - 2], 'The long run missed moves to today (free, beside no hard day)');

-- She runs 6.2 today on her watch: the long run is done.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'ann', 'watch-1', 'Outdoor Run', now(), 'healthkit', 62, 6.2);
select is((select array[done_source, done_on::text] from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'long'),
  array['watch-1', :'today'], 'Today''s run ticks the long run');
-- A second run today doesn't tick tomorrow's easy run too.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'ann', 'hound:x', 'Running', now(), 'hound', 31, 3.1);
select is((select count(*)::int from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.done_at is not null), 1, 'One run a day');
-- A ride doesn't count.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'ann', 'ride-1', 'Outdoor Cycling', now() - interval '1 day', 'healthkit', 60, 18);
select is((select count(*)::int from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.done_at is not null), 1, 'A ride ticks nothing');
-- Strength yesterday ticks the strength day.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, move_activity)
  values (:'ann', 'lift-1', 'Functional Strength Training', now() - interval '1 day', 'healthkit', 40, 'strength_heavy');
select ok((select done_at is not null from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'strength'), 'Strength ticks the strength day');

-- By hand: not before the day, and at a believable pace.
select (select w.id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.day = :'today'::date + 1) as tomorrow_id \gset
select (select w.id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.day = :'today'::date - 3) as first_id \gset
select (select w.id from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id where p.user_id = :'ann' and w.kind = 'long') as long_id \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.race_plan_mark(%s, true, 3, 30)', :'tomorrow_id'),
  'Mark it once you''ve done it.');
select throws_ok(format('select public.race_plan_mark(%s, true, 3, 5)', :'first_id'),
  'Add how long it took.');
select ok((public.race_plan_mark(:first_id, true, 3, 32)
  -> 'workouts' -> 0 ->> 'done')::boolean, 'Typed in, it''s done');
select throws_ok(format('select public.race_plan_mark(%s, false)', :'long_id'),
  'That one came from a workout: it stays.');
select is((public.race_plan_history() ->> 'runs')::int, 2, 'Health''s runs for the setup (the ride left out)');
reset role;

-- Race week: a 3.0-mile run five days from now is the race (90% of 3.1).
select bones_balance as before from public.profiles where id = :'ann' \gset
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'ann', 'hound:race', 'Running', now() + interval '5 days', 'hound', 27, 3.05);
select is((select status from public.race_plans where user_id = :'ann'), 'done', 'The race finishes the plan');
select is((select finish_s from public.race_plans where user_id = :'ann'), 27 * 60, 'with its time');
select is((select bones_balance from public.profiles where id = :'ann') - :before, 550, '500 for the race and 50 for its week');
select ok(exists (select 1 from public.user_achievements where user_id = :'ann' and achievement_id = 'race_finisher'), 'The Finisher medal');
select ok(exists (select 1 from public.kennel_purchases where user_id = :'ann' and item_id = 'collar_race'), 'and the Finisher Collar');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.race_plan_state() -> 'plan' ->> 'status', 'done', 'The finished plan still shows');
reset role;

-- The Hound 10K Club hosts a race group; Bob and Ann are in it, Ada isn't.
insert into public.clubs (id, code, name, sport, is_public, created_by)
  values ('00000000-0000-0000-0000-0000000004c1', 'R10K', 'Hound 10K Club', 'running', true, :'ann');
insert into public.club_members (club_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000004c1', :'ann', 'owner'), ('00000000-0000-0000-0000-0000000004c1', :'bob', 'member');
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.set_club_race_group('00000000-0000-0000-0000-0000000004c1', '10k')$$, 'Only the club''s organizers can do that.');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select public.set_club_race_group('00000000-0000-0000-0000-0000000004c1', '10k');
reset role;

-- Bob: no race day, paused 8 days ago; back, his plan moves on a week.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.race_plan_create(
  jsonb_build_object('distance', '10k', 'race_mi', 6.2, 'club_id', '00000000-0000-0000-0000-0000000004c1', 'start_date', :'today'::date, 'weeks', 2, 'run_days', '[2,4,6]'::jsonb, 'long_day', 6),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date + 2, 'kind', 'easy', 'title', 'Easy', 'miles', 3),
    jsonb_build_object('day', :'today'::date + 9, 'kind', 'easy', 'title', 'Easy', 'miles', 3),
    jsonb_build_object('day', :'today'::date + 13, 'kind', 'race', 'title', '10K', 'miles', 6.2))) -> 'plan' ->> 'distance', '10k', 'Bob''s 10K, no race day');
select is(public.race_plan_pause(true) -> 'plan' ->> 'status', 'paused', 'Paused');
reset role;
update public.race_plans set paused_at = now() - interval '8 days' where user_id = :'bob';
update public.race_plan_workouts set day = day - 8 where plan_id = (select id from public.race_plans where user_id = :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.race_plan_pause(false) -> 'workouts' -> 2 ->> 'day')::date, :'today'::date + 13 - 8 + 7, 'Back: a plan with no race day moves on by the week');
reset role;

-- The group: Ann sees Bob's plan (and her own finished one isn't in it).
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.club_race_group('00000000-0000-0000-0000-0000000004c1') -> 'people' -> 0 ->> 'name'), 'Bob', 'Ann sees Bob training with the club');
select is((public.club_race_group('00000000-0000-0000-0000-0000000004c1') ->> 'race_group'), '10k', 'a 10K group');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.club_race_group('00000000-0000-0000-0000-0000000004c1'), null, 'Not a member: nothing');
reset role;

-- The wizard's Train for a race box is saved, and Admin counts it.
select tests.sign_in(:'bob');
set local role authenticated;
select public.save_hound_uses(array['steps', 'race']);
reset role;
select is((select hound_uses from public.profiles where id = :'bob'), array['race', 'steps'], 'Train for a race is saved');

-- Admin.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok('select public.admin_race_plans_overview()', 'Admins only.');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_race_plans_overview() ->> 'plans')::int, 2, 'Admin sees the plans');
select is((public.admin_race_plans_overview() -> 'done_by' ->> 'hand')::int, 1, 'and how each day was done');
select is(public.admin_uses_overview() -> 'uses' -> 'race', '{"now": 1, "tried": 1, "ticked": 1}'::jsonb, 'What people use Hound for: Bob ticked it and has a live plan');
reset role;

select * from finish();
