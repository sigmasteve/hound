-- 0538: badges on the way to your own goal in Extended distance.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.extended_config set enabled = true, marks_on = true, mark_bones = 100, million_bones = 250 where id;

select is(array(select public.extended_ladder(true, 1000000)),
  array[10000, 25000, 50000, 100000, 250000, 500000, 750000]::numeric[], 'points: 10K, 25K, 50K, 100K, then every 250K, short of the goal');
select is(array(select public.extended_ladder(false, 1000)),
  array[10, 25, 50, 100, 250, 500, 750]::numeric[], 'miles: 10, 25, 50, 100, then every 250');
select is(public.extended_mark_bones(true, 25000), 0, 'the early marks are a badge only');
select is(public.extended_mark_bones(true, 500000), 100, 'from 250K, 100');
select is(public.extended_mark_bones(true, 1000000), 350, 'a million, 100 + 250');

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_steps, counts, extended, distance_per_person) values
  ('00000000-0000-0000-0000-000000053801', 'My 2027', 'distance', :'ann', 365,
   now() - interval '10 days', now() + interval '355 days',
   (now() at time zone public.workout_log_tz(:'ann'))::date - 10, 'steps', 4000000, 'move', true, true);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000053801', :'ann');
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values
  ('00000000-0000-0000-0000-000000053801', :'ann', (now() at time zone public.workout_log_tz(:'ann'))::date, 14014, 0);
update public.profiles set bones_balance = 0 where id = :'ann';

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.extended_state('00000000-0000-0000-0000-000000053801')->'marks_earned', '[10000]'::jsonb, 'at 14,014 the 10K badge is hers');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000053801')->'marks_new'), 1, 'shown once as new');
select lives_ok($$select public.extended_seen_marks('00000000-0000-0000-0000-000000053801')$$, 'seen');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000053801')->'marks_new'), 0, 'then not new');
reset role;
select ok(exists (select 1 from public.user_achievements where user_id = :'ann' and achievement_id = 'ext_pts_10000'), 'on her Badges');

-- A big week passes several marks at once: each once, Bones from 250K.
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  select '00000000-0000-0000-0000-000000053801', :'ann', (now() at time zone public.workout_log_tz(:'ann'))::date - g, 145000, 0
  from generate_series(1, 7) g;
select is(public.extended_marks_check('00000000-0000-0000-0000-000000053801', false), 7, '25K to 1M, seven new');
select is((select bones_balance from public.profiles where id = :'ann'), 100 + 100 + 100 + 350, 'paid 250K, 500K, 750K and 1M');
select is(public.extended_marks_check('00000000-0000-0000-0000-000000053801', false), 0, 'never twice');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_extended_marks_overview()->>'badges')::int, 8, 'Admin counts them');
reset role;

select * from finish();
