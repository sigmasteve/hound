-- 0432: a race plan's runs tick the right days. A run from before the plan was
-- made ticks its own day's run, or one missed earlier that week, never a later
-- day; a run after it's made can still fill the next one coming up.
select plan(5);

select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'Etc/UTC' where id = :'bob';
select (now() at time zone 'Etc/UTC')::date as today \gset

-- Bob ran 3 days ago (3.5 mi) and 2 days ago (2.5 mi), before he made a plan.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi) values
  (:'bob', 'w-mon', 'Outdoor Run', now() - interval '3 days', 'healthkit', 35, 3.5),
  (:'bob', 'w-tue', 'Outdoor Run', now() - interval '2 days', 'healthkit', 25, 2.5);

-- Today he makes a plan that started 3 days ago: an easy run 2 days ago, one
-- today, one tomorrow and a long run in 2 days.
select tests.sign_in(:'bob');
set local role authenticated;
select public.race_plan_create(
  jsonb_build_object('distance', '5k', 'race_mi', 3.1, 'start_date', :'today'::date - 3, 'weeks', 2,
    'run_days', '[1,3,4,5]'::jsonb, 'long_day', 5, 'style', 'run', 'level', 'some', 'base_from', 'health'),
  jsonb_build_array(
    jsonb_build_object('day', :'today'::date - 2, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 1, 'kind', 'easy', 'title', 'Easy 2', 'miles', 2),
    jsonb_build_object('day', :'today'::date + 2, 'kind', 'long', 'title', 'Long 4', 'miles', 4),
    jsonb_build_object('day', :'today'::date + 10, 'kind', 'race', 'title', 'The race', 'miles', 3.1)
  )) is not null as made \gset
select public.race_plan_state() is not null as read \gset
reset role;

select is((select done_source from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'bob' and w.day = :'today'::date - 2), 'w-tue', 'A run before the plan ticks its own day''s run');
select is((select count(*)::int from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'bob' and w.day > :'today'::date and w.done_at is not null), 0,
  'Runs from before the plan never tick a later day (not tomorrow, not the long run)');
select is((select count(*)::int from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'bob' and w.done_source = 'w-mon'), 0, 'Monday''s run, with no run of its own day, ticks nothing');

-- He runs 3.5 today: today's run.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, distance_mi)
  values (:'bob', 'w-today', 'Running', now(), 'hound', 35, 3.5);
select is((select done_source from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'bob' and w.day = :'today'::date), 'w-today', 'Today''s run ticks today');

-- Tuesday's and today's: nothing else.
select is((select count(*)::int from public.race_plan_workouts w join public.race_plans p on p.id = w.plan_id
           where p.user_id = :'bob' and w.done_at is not null), 2, 'Two runs ticked in all');

select * from finish();
