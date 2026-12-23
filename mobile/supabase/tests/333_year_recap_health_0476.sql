-- 0476: the recap takes Health's full day of steps, counts a workout inside
-- a longer one of the same activity once, and takes the steps Health counted
-- during a workout off its points. Nothing outside the recap changes.
select plan(13);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'UTC', created_at = '2026-06-01 12:00+00' where id in (:'ann', :'bob');
update public.year_recap_config set year = 2026, pop_from = '2026-12-26', pop_to = '2027-01-01',
  show_until = '2027-01-07', preview = true, min_days = 7, enabled = true, steps_from_join = true where id;
delete from public.year_recap_totals where true;

-- The marathon day, saved short; a day of digging in "Other" workouts, the
-- 15 minutes inside the 265 (a watch and a WHOOP).
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', '2026-10-11', 62319), (:'ann', '2026-11-21', 22223);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min) values
  (:'ann', 'run-1', 'Running', '2026-10-11 13:23+00', 'apple', 26.2, 231),
  (:'ann', 'dig-1', 'Other', '2026-11-21 12:23+00', 'apple', null, 125),
  (:'ann', 'dig-2', 'Other', '2026-11-21 17:00+00', 'apple', null, 265),
  (:'ann', 'dig-3', 'Other', '2026-11-21 17:38+00', 'apple', null, 15),
  (:'bob', 'bob-1', 'Other', '2026-11-21 12:00+00', 'apple', null, 30);

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_year_recap('2026-12-27') as r \gset
select is(:'r'::jsonb -> 'best_day' ->> 'day', '2026-11-21', 'Before: the digging day wins on saved steps');

select public.year_recap_health_need('2026-12-27') as need \gset
select is(:'need'::jsonb ->> 'from', '2026-06-01', 'Health steps go back to the day they joined');
select is((select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(:'need'::jsonb -> 'workouts') x),
  array['dig-1', 'dig-2', 'dig-3'], 'It asks for the year''s workouts that aren''t on foot, only your own');

select is(public.year_recap_health_put(
  '[{"day": "2026-10-11", "steps": 85827}, {"day": "2026-11-21", "steps": 55702},
    {"day": "2026-01-15", "steps": 5000}, {"day": "2025-12-31", "steps": 9000}]'::jsonb,
  '[{"id": "dig-1", "steps": 10000}, {"id": "dig-2", "steps": 30000}, {"id": "dig-3", "steps": 2000},
    {"id": "bob-1", "steps": 5000}]'::jsonb),
  '{"days": 3, "workouts": 3}'::jsonb, 'Only this year''s days and your own workouts are kept');
select is(jsonb_array_length(public.year_recap_health_need('2026-12-27') -> 'workouts'), 0, '... and it doesn''t ask again');

select public.my_year_recap('2026-12-27') as r \gset
select is(:'r'::jsonb -> 'best_day' ->> 'day', '2026-10-11', 'After: the marathon is the best day');
select is((:'r'::jsonb -> 'best_day' ->> 'total')::int, 85827, '... with Health''s full count');
select is((:'r'::jsonb ->> 'steps')::int, 85827 + 55702, 'Steps count from the day they joined');
-- dig-1 12,500 less 10,000 steps; dig-2 26,500 less 30,000 steps is 0; dig-3 inside dig-2 not counted.
select is((:'r'::jsonb ->> 'move_pts')::int, 2500, 'Workout steps come off, and a workout inside a longer one counts once');
reset role;

select is((select steps from public.daily_step_totals where user_id = :'ann' and day = '2026-10-11'), 62319,
  'Hound''s saved steps are left as they were');

update public.year_recap_config set steps_from_join = false where id;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.my_year_recap('2026-12-28') ->> 'steps')::int, 85827 + 55702 + 5000, 'Switched off, the whole year counts');
reset role;


set local role anon;
select throws_ok($$select public.year_recap_health_put('[]'::jsonb, '[]'::jsonb)$$, '42501', null, 'Signed out can''t send');
reset role;
select is((select count(*)::int from public.year_recap_health_days where user_id = :'bob'), 0, 'Nobody sent for Bob');

select * from finish();
