-- 0341: Move points perks. In a Move points Shootout, strength Move points
-- today are the pace (1,500 takes 10 off the keeper's chance, 3,000 takes
-- 20); a steps Shootout keeps its strength workouts. In a Move points Golf
-- game, workouts other than golf bank power from their Move points
-- (strength 1 a 50, the rest 1 a 100), and golf keeps its minutes x 3.
select plan(12);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select public.soccer_today(:'ann') as today \gset

-- ── The Shootout ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Move Shootout', 'shootout', 7, now() - interval '1 hour', now() + interval '3 days') as so \gset
select public.publish_global_challenge('Steps Shootout', 'shootout', 7, now() - interval '1 hour', now() + interval '3 days') as ss \gset
select public.admin_set_challenge_counts(:'so', 'move');
select public.shootout_setup_global(:'so');
select public.shootout_setup_global(:'ss');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'so');
reset role;
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values (:'so', :'ann', :'today', 6000);

select is((select row(x.strength, x.strength_pts, x.move)::text from public.shootout_pace(:'so', :'ann', :'today') x), '(0,0,t)',
  'No strength Move points: no pace');
-- 20 minutes of strength: 2,000 strength Move points. Each workout is
-- today in New York, even when the tests run just after its midnight (CI at
-- 05:18 UTC, Dec 2026: "40 minutes ago" was yesterday there).
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'perk-1', 'Traditional Strength Training', greatest(now() - interval '40 minutes', (:'today'::date + time '00:01') at time zone 'America/New_York'), 'Apple Health', 20);
select is((select row(x.strength, x.strength_pts)::text from public.shootout_pace(:'so', :'ann', :'today') x), '(1,2000)',
  '2,000 strength Move points: 10 off the keeper''s chance');
select is((select x.strength from public.shootout_pace(:'ss', :'ann', :'today') x), 1,
  'A steps Shootout still takes the strength workout itself');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'perk-2', 'Functional Strength Training', greatest(now() - interval '10 minutes', (:'today'::date + time '00:02') at time zone 'America/New_York'), 'Apple Health', 15);
select is((select x.strength from public.shootout_pace(:'so', :'ann', :'today') x), 2, '3,500: 20 off');
-- A ride is Move points, but not strength.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'bob', 'perk-3', 'Cycling', greatest(now() - interval '30 minutes', (:'today'::date + time '00:01') at time zone 'America/New_York'), 'Apple Health', 30);
select is((select x.strength from public.shootout_pace(:'so', :'bob', :'today') x), 0, 'A ride isn''t strength');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.shootout_live(:'so') -> 'pace', '{"cut": 20, "move": true, "need": 1500, "need2": 3000, "strength": 2, "strength_pts": 3500}'::jsonb,
  'The Shootout shows the pace and the strength Move points behind it');
select is((public.shootout_kick(:'so', 4, 62) ->> 'pace')::int, 2, 'and the kick takes it');
reset role;

-- ── Golf ──

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, counts) values
  ('00000000-0000-0000-0000-00000000a341', 'Move golf', 'golf', :'ann', 4, now() - interval '1 day', now() + interval '3 days', :'today'::date - 1, 'move'),
  ('00000000-0000-0000-0000-00000000a342', 'Steps golf', 'golf', :'ann', 4, now() - interval '1 day', now() + interval '3 days', :'today'::date - 1, 'steps');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'perk-4', 'Golf', now() - interval '3 hours', 'Apple Health', 60),
         (:'ann', 'perk-5', 'Cycling', now() - interval '5 hours', 'Apple Health', 30);

select is((select jsonb_object_agg(w.name, jsonb_build_array(w.minutes, w.mult, w.power))
           from public.golf_workouts('00000000-0000-0000-0000-00000000a341', :'ann') w),
  jsonb_build_object('Golf', jsonb_build_array(60, 3, 180), 'Strength Move points', jsonb_build_array(3500, 0, 70),
    'Workout Move points', jsonb_build_array(5850, 0, 58)),
  'Move points golf: golf by its minutes, strength 1 a 50 Move points, a ride 1 a 100');
select is((select sum(w.power)::int from public.golf_workouts('00000000-0000-0000-0000-00000000a341', :'ann') w), 308, 'Power: 308');
select ok((select bool_and(w.mult > 0) from public.golf_workouts('00000000-0000-0000-0000-00000000a342', :'ann') w),
  'A steps game counts workouts by their minutes, as before');
select is((select sum(w.power)::int from public.golf_workouts('00000000-0000-0000-0000-00000000a342', :'ann') w), 280,
  'Steps golf: golf 180, strength 35 x 2, the ride 30');
select is((select sum(w.power)::int from public.golf_workouts('00000000-0000-0000-0000-00000000a341', :'bob') w), 58,
  'Bob''s own ride is his: 58 power, and none of Ann''s');

select * from finish();
