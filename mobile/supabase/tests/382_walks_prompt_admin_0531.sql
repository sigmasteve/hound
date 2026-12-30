-- 0531: the walks card's taps are kept, and Admin sees who needs it, who saw
-- it and who got fixed.
select plan(8);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source)
  values ('00000000-0000-0000-0000-0000000053a1', '100 Mile Target', 'distance', :'ann', 31, now() - interval '3 days', now() + interval '28 days', 'miles', 100, 'workouts');
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000053a1', :'ann'), ('00000000-0000-0000-0000-0000000053a1', :'bob');
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', current_date, 7900), (:'bob', current_date, 6000);

-- Ann and Bob see the card; Ann picks "I start a workout".
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_health_sync(jsonb_build_array(
  jsonb_build_object('kind', 'walk_prompt', 'reason', 'card:seen', 'day', current_date),
  jsonb_build_object('kind', 'walk_prompt', 'reason', 'card:watch', 'day', current_date)), 'ios', '1.4.1');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_health_sync(jsonb_build_array(
  jsonb_build_object('kind', 'walk_prompt', 'reason', 'card:seen', 'day', current_date)), 'ios', '1.4.1');
reset role;
select is((select count(*)::int from public.health_sync_days where kind = 'walk_prompt'), 3, 'The walks card''s taps are kept');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_walks_prompt_overview(30) ->> 'need_now')::int, 2, 'Two in a workout-miles challenge with steps and no walks');
select is((public.admin_walks_prompt_overview(30) ->> 'seen')::int, 2, 'Two saw the card');
select is((public.admin_walks_prompt_overview(30) ->> 'fixed')::int, 0, 'Nobody fixed yet');
reset role;

-- Ann's walks start arriving.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min)
  values (:'ann', 'a-walk', 'Walking', now() - interval '1 hour', 'healthkit', 2.5, 50);
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_walks_prompt_overview(30) ->> 'need_now')::int, 1, 'Ann no longer needs it');
select is((public.admin_walks_prompt_overview(30) ->> 'fixed')::int, 1, 'Ann is fixed');
select is((select (t ->> 'people')::int from jsonb_array_elements(public.admin_walks_prompt_overview(30) -> 'taps') t where t ->> 'what' = 'card:watch'),
  1, 'One picked "I start a workout"');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$ select public.admin_walks_prompt_overview(30) $$, 'Admins only.');
reset role;

select * from finish();
