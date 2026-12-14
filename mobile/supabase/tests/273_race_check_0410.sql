-- 0410: your hound checks your race plan. The switch, the day's start checks
-- and the model; a light or a strong last week is due a Monday check-in, kept
-- once; Ease this week only shortens this week's runs; the notes; Admin.
select plan(19);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'Etc/UTC' where id in (:'ann', :'bob', :'ada');
select (now() at time zone 'Etc/UTC')::date as today \gset

select is(public.race_check_may(:'ann', 'start'), '{"ok": true, "model": "claude-haiku-5-5"}'::jsonb, 'A start check may run, on the cheap model');
update public.race_check_config set per_day = 1 where id;
select public.race_check_save(:'ann', 'start', null, null, 'claude-haiku-5-5', 900, 1200, 300, true, 'flags',
  '[{"code":"too_few_weeks","level":"red","fixes":["more_weeks"]},{"code":"fits_you","level":"green","fixes":[]}]', '{"verdict":"flags","items":[]}') as c1 \gset
select is(public.race_check_may(:'ann', 'start') ->> 'reason', 'limit', 'The day''s start checks run out');
update public.race_check_config set per_day = 12, weekly_on = false where id;
select is(public.race_check_may(:'ann', 'weekly') ->> 'reason', 'off', 'The Monday check-in has its own switch');
update public.race_check_config set weekly_on = true where id;

-- Ann starts her plan with the red flag showing, after one fix.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_race_check(:c1, 'fix:more_weeks');
reset role;
select is((select cardinality(fixed) from public.race_checks where id = :c1), 0, 'Someone else can''t note Ann''s check');
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_race_check(:c1, 'fix:more_weeks');
select public.note_race_check(:c1, 'fix:more_weeks');
select public.note_race_check(:c1, 'started_red');
reset role;
select is((select fixed from public.race_checks where id = :c1), array['more_weeks'], 'A fix is noted once');
select is((select acted from public.race_checks where id = :c1), 'started_red', 'Started with the red showing');

-- Bob's plan, in its second week: last week 1 of 3 runs.
insert into public.race_plans (id, user_id, distance, race_mi, race_date, start_date, weeks, run_days, long_day, easy_pace_s, goal_pace_s)
  values ('00000000-0000-0000-0000-00000000a410', :'bob', '10k', 6.21, :'today'::date + 50, :'today'::date - 8, 8, '{1,3,5}', 5, 600, 545);
insert into public.race_plan_workouts (plan_id, day, week, kind, title, miles, done_at, done_mi)
values ('00000000-0000-0000-0000-00000000a410', :'today'::date - 7, 1, 'easy', 'Easy 2', 2, now() - interval '7 days', 2.1),
       ('00000000-0000-0000-0000-00000000a410', :'today'::date - 5, 1, 'tempo', 'Tempo 3', 3, null, null),
       ('00000000-0000-0000-0000-00000000a410', :'today'::date - 3, 1, 'long', 'Long 4', 4, null, null),
       ('00000000-0000-0000-0000-00000000a410', :'today'::date + 1, 2, 'intervals', 'Intervals', 3.5, null, null),
       ('00000000-0000-0000-0000-00000000a410', :'today'::date + 3, 2, 'long', 'Long run 5.5 mi', 5.5, null, null),
       ('00000000-0000-0000-0000-00000000a410', :'today'::date + 50, 8, 'race', 'Race day', 6.21, null, null);

select is((public.race_checkin_facts(:'bob') ->> 'tone'), 'light', 'One run in three is a light week');
select is((public.race_checkin_facts(:'bob') -> 'facts' -> 'last_week' ->> 'runs_done')::int, 1, 'The facts say what was done');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.race_plan_state() -> 'checkin', '{"due": true, "week": 2}'::jsonb, 'The plan says a check-in is due');
reset role;

select public.race_check_save(:'bob', 'weekly', '00000000-0000-0000-0000-00000000a410', 2, 'claude-haiku-5-5', 1100, 900, 120, true, 'light',
  '[{"code":"light","level":"amber"}]', '{"title":"A light week","why":"Ease back in.","ease":true}') as w1 \gset
select is(public.race_check_save(:'bob', 'weekly', '00000000-0000-0000-0000-00000000a410', 2, 'claude-haiku-5-5', 1, 1, 1, true, 'light', '[]', '{}'),
  :w1::bigint, 'A week is asked once');
select is((public.race_checkin_facts(:'bob') ->> 'due')::boolean, false, 'Once kept, nothing more is due');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.race_plan_state() -> 'checkin' ->> 'tone', 'light', 'The plan carries the kept check-in');
reset role;
select (select w.id from public.race_plan_workouts w where w.plan_id = '00000000-0000-0000-0000-00000000a410' and w.kind = 'long' and w.week = 2) as long_id \gset
select (select w.id from public.race_plan_workouts w where w.plan_id = '00000000-0000-0000-0000-00000000a410' and w.kind = 'intervals') as int_id \gset
select (select w.id from public.race_plan_workouts w where w.plan_id = '00000000-0000-0000-0000-00000000a410' and w.kind = 'race') as race_id \gset
select tests.sign_in(:'bob');
set local role authenticated;
select (public.race_plan_ease_week(:w1, jsonb_build_array(
  jsonb_build_object('id', :long_id, 'kind', 'long', 'title', 'Long run 4 mi', 'miles', 4),
  jsonb_build_object('id', :int_id, 'kind', 'easy', 'title', 'Easy run 9 mi', 'miles', 9),
  jsonb_build_object('id', :race_id, 'kind', 'easy', 'title', 'Easy 1', 'miles', 1))) -> 'checkin' ->> 'acted') as eased \gset
reset role;
select is((select array[kind, miles::text] from public.race_plan_workouts where id = :long_id), array['long', '4.00'], 'The long run is shorter');
select is((select kind from public.race_plan_workouts where id = :int_id), 'intervals', 'A run is never made longer');
select is((select kind from public.race_plan_workouts where id = :race_id), 'race', 'The race is never touched');
select is((select acted from public.race_checks where id = :w1), 'ease', 'Eased');

-- A strong week: everything, the miles and more.
update public.race_plan_workouts set done_at = now(), done_mi = miles + 0.2 where plan_id = '00000000-0000-0000-0000-00000000a410' and week = 1;
delete from public.race_checks where id = :w1;
select is((public.race_checkin_facts(:'bob') ->> 'tone'), 'strong', 'Every run and the miles is a strong week');

-- Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_race_check_overview()', 'not authorized');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_set_race_check(null, null, 'claude-sonnet-5-5', null) -> 'config' ->> 'model'), 'claude-sonnet-5-5', 'Admin changes the model');
reset role;

select * from finish();
