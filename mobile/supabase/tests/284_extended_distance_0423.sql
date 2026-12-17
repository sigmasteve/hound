-- 0423: Extended distance: a long miles challenge with each person's own goal,
-- late joiners' share, the card, finishing (Bones, badge), Admin.
select plan(27);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset

update public.extended_config set finish_bones = 500, enabled = true where id;

-- Ann's miles Distance challenge, started 10 days ago (Create makes it at up
-- to 100 days; extended_setup stretches it).
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_mi, distance_per_person) values
  ('00000000-0000-0000-0000-000000042301', '100 in a year', 'distance', :'ann', 30,
   now() - interval '10 days', now() + interval '20 days',
   (now() at time zone public.workout_log_tz(:'bob'))::date - 10, 'miles', 50, true);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000042301', :'ann');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.extended_setup('00000000-0000-0000-0000-000000042301', 365, 100)$$,
  'Only whoever made it can set that up.', 'only its creator sets it up');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.extended_setup('00000000-0000-0000-0000-000000042301', 800, 100)$$,
  'Pick 7 to 366 days.', 'up to 366 days');
select lives_ok($$select public.extended_setup('00000000-0000-0000-0000-000000042301', 365, 100)$$, 'Ann makes it a year, 100 miles each');
reset role;

select is((select extended from public.challenges where id = '00000000-0000-0000-0000-000000042301'), true, 'it''s Extended distance');
select is((select duration_days from public.challenges where id = '00000000-0000-0000-0000-000000042301'), 365, '365 days');
select ok((select abs(extract(epoch from ends_at - (starts_at + interval '365 days'))) < 1 from public.challenges where id = '00000000-0000-0000-0000-000000042301'), 'ending a year from its start');
select is((select distance_goal_mi from public.challenges where id = '00000000-0000-0000-0000-000000042301'), 100.0, 'with a 100-mile goal');

-- Bob joins on day 11: the miles left in the time left.
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000042301', :'bob');
select is((select goal_mi from public.challenge_participants where challenge_id = '00000000-0000-0000-0000-000000042301' and user_id = :'bob'),
  round(100 * 355 / 365.0), 'Bob, joining on day 11, gets 97 miles (355 of 365 days)');
select is((select goal_mi from public.challenge_participants where challenge_id = '00000000-0000-0000-0000-000000042301' and user_id = :'ann'),
  null, 'Ann keeps the whole goal');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.extended_setup('00000000-0000-0000-0000-000000042301', 200, 100)$$,
  'Someone has already joined, so its length is set.', 'its length is set once someone joins');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->>'late')::boolean, true, 'Bob''s card says he joined late');
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->>'my_goal')::numeric, 97::numeric, 'with his 97');
select is((public.extended_set_my_goal('00000000-0000-0000-0000-000000042301', true)->>'my_goal')::numeric, 100.0, 'he takes on the whole 100');
select is((public.extended_set_my_goal('00000000-0000-0000-0000-000000042301', false)->>'my_goal')::numeric, 97::numeric, 'and back to his share');
reset role;

-- Ann walks 60 and 45 miles; Bob 10.
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values
  ('00000000-0000-0000-0000-000000042301', :'ann', (now() at time zone public.workout_log_tz(:'ann'))::date - 9, 60),
  ('00000000-0000-0000-0000-000000042301', :'ann', (now() at time zone public.workout_log_tz(:'ann'))::date - 1, 45),
  ('00000000-0000-0000-0000-000000042301', :'bob', (now() at time zone public.workout_log_tz(:'bob'))::date - 1, 10);

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->>'my_total')::numeric, 105::numeric, 'Ann''s card: 105 miles');
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->'finished'->>'bones')::int, 500, 'she''s reached 100: 500 Bones');
select ok(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000042301')->'by_month') >= 1, 'her miles by month');
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->>'together')::numeric, 115::numeric, 'everyone together: 115');
select is(public.extended_state('00000000-0000-0000-0000-000000042301')->'board'->0->>'name' is not null, true, 'the board names people');
select is((public.extended_state('00000000-0000-0000-0000-000000042301')->'finished'->>'seen')::boolean, false, 'the finish not seen yet');
select lives_ok($$select public.extended_seen_finish('00000000-0000-0000-0000-000000042301')$$, 'the moment shows');
reset role;

select is((select count(*)::int from public.user_achievements where user_id = :'ann' and achievement_id = 'distance_finisher'), 1, 'the Distance Finisher badge');
select is((select count(*)::int from public.extended_finishers where challenge_id = '00000000-0000-0000-0000-000000042301'), 1, 'paid once, however often it''s read');

-- "All of next year": made today, it starts on a later first day.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_per_person) values
  ('00000000-0000-0000-0000-000000042302', 'Next year', 'distance', :'ann', 30, now(), now() + interval '30 days', 'miles', 50, true);
select (now() at time zone public.workout_log_tz(:'ann'))::date + 20 as d20,
       (now() at time zone public.workout_log_tz(:'ann'))::date + 400 as d400 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($$select public.extended_setup('00000000-0000-0000-0000-000000042302', 365, 2027, %L)$$, :'d400'),
  'Start it within the next year.', 'not more than a year out');
select lives_ok(format($$select public.extended_setup('00000000-0000-0000-0000-000000042302', 365, 2027, %L)$$, :'d20'),
  'Ann sets one to start in 20 days, 2,027 each');
reset role;
select is((select start_day from public.challenges where id = '00000000-0000-0000-0000-000000042302'), :'d20'::date, 'its first day moves');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_extended_overview()->>'late')::int, 1, 'Admin: one late joiner, one finished')
  ;
reset role;

select * from finish();
