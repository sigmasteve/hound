-- 0453: 2026 in Hound. Who sees it and when (the pop-up once, the box and
-- the card until Jan 7, admins early), a year's numbers from what Hound keeps,
-- under-16s without fasting, everyone together without test accounts, what
-- people did with it, and Admin.
select plan(24);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Kit') as kit \gset
select tests.new_user('Nell') as nell \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', created_at = '2026-06-01 12:00+00'
  where id in (:'ann', :'bob', :'kit', :'tess', :'ada');
update public.profiles set time_zone = 'UTC', created_at = '2026-12-24 12:00+00' where id = :'nell';
update public.profiles set is_test = true where id = :'tess';
update public.year_recap_config set year = 2026, pop_from = '2026-12-26', pop_to = '2027-01-01',
  show_until = '2027-01-07', preview = true, min_days = 7, enabled = true where id;
delete from public.year_recap_totals where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');

insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', '2026-07-04', 8000), (:'ann', '2026-12-02', 12000), (:'ann', '2026-12-20', 5000),
  (:'ann', '2025-12-31', 99999), (:'tess', '2026-12-02', 50000), (:'bob', '2026-12-02', 3000);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min) values
  (:'ann', 'run-1', 'Running', '2026-12-02 14:00+00', 'apple', 3.10, 30),
  (:'ann', 'ride-1', 'Cycling', '2026-12-20 14:00+00', 'apple', 12.00, 15);
insert into public.fasts (user_id, goal_hours, started_at, ended_at, hours, on_plan, local_day) values
  (:'ann', 16, '2026-12-01 20:00+00', '2026-12-02 12:00+00', 16, true, '2026-12-02'),
  (:'kit', 16, '2026-12-01 20:00+00', '2026-12-02 12:00+00', 16, true, '2026-12-02');
insert into public.fasting_profiles (user_id, age, age_at) values (:'kit', 'under', now())
  on conflict (user_id) do update set age = 'under';

-- ── Who sees it, and when ──
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.year_recap_state('2026-12-21') ->> 'on')::boolean, false, 'Before Dec 26 it doesn''t show');
select is((public.year_recap_state('2026-12-26') ->> 'popup')::boolean, true, 'On the first open from Dec 26 it pops up');
select public.note_year_recap('popup');
select is((public.year_recap_state('2026-12-26') ->> 'popup')::boolean, false, '... once');
select is((public.year_recap_state('2027-01-05') ->> 'on')::boolean, true, 'The box and the card stay until Jan 7');
select is((public.year_recap_state('2027-01-08') ->> 'on')::boolean, false, '... and go after');
reset role;

select tests.sign_in(:'nell');
set local role authenticated;
select is((public.year_recap_state('2026-12-27') ->> 'popup')::boolean, false, 'An account under a week old gets no pop-up');
select is((public.year_recap_state('2026-12-27') ->> 'on')::boolean, true, '... but the box and the card');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.year_recap_state('2026-12-21') ->> 'preview')::boolean, true, 'An admin sees it early, to try it');
reset role;

-- ── The year's numbers ──
select tests.sign_in(:'ann');
set local role authenticated;
select public.my_year_recap('2026-12-27') as r \gset
reset role;
select is((:'r'::jsonb ->> 'steps')::int, 25000, 'Steps add up the year only');
select is((:'r'::jsonb ->> 'miles')::numeric, 3.1, 'Miles on foot count runs, not rides');
select ok((:'r'::jsonb ->> 'move_pts')::int > 0, 'The ride earns Move points');
select is(:'r'::jsonb -> 'top_workout' ->> 'activity', 'cycling', 'The top workout is the ride');
select is((:'r'::jsonb -> 'months' ->> 6)::int, 8000, 'July is its own month');
select is((:'r'::jsonb -> 'best_day' ->> 'day'), '2026-12-02', 'The best day is the biggest total');
select is((:'r'::jsonb ->> 'friends')::int, 1, 'Friends count');
select is((:'r'::jsonb -> 'fasting' ->> 'fasts')::int, 1, 'Fasts count');
select is((:'r'::jsonb -> 'together' ->> 'steps')::bigint, 28000::bigint, 'Everyone together leaves test accounts out');

select tests.sign_in(:'kit');
set local role authenticated;
select is(public.my_year_recap('2026-12-27') -> 'fasting', null, 'No fasting for anyone under 16');
reset role;

-- ── What people did with it ──
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_year_recap('open_box');
select public.note_year_recap('page', 9);
select throws_ok($q$select public.note_year_recap('dance')$q$, 'Unknown action.', 'Only known actions are noted');
select throws_ok($q$select public.admin_year_recap_overview()$q$, 'Admins only.', 'Admin''s read is admins only');
reset role;
select is((select array[first_from, max_page::text] from public.year_recap_views where user_id = :'ann'),
  array['box', '4'], 'Opened from the box, read to the last page');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_year_recap_overview() ->> 'opened')::int, 1, 'Admin sees who opened it');
select lives_ok($q$select public.admin_set_year_recap_config('{"enabled": false}')$q$, 'Admin turns it off');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.year_recap_state('2026-12-27') ->> 'on')::boolean, false, '... and it doesn''t show');
reset role;

select * from finish();
