-- 0540: extended_state says whether you really picked a goal.
select plan(3);

select tests.new_user('Ann') as ann \gset
update public.extended_config set enabled = true where id;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_steps, counts, extended, distance_per_person) values
  ('00000000-0000-0000-0000-000000054001', 'My 2027', 'distance', :'ann', 365,
   now() - interval '1 day', now() + interval '364 days',
   (now() at time zone public.workout_log_tz(:'ann'))::date - 1, 'steps', 2000000, 'move', true, true);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000054001', :'ann');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.extended_state('00000000-0000-0000-0000-000000054001')->>'picked')::boolean, false, 'joined on the default: not picked');
select lives_ok($$select public.extended_pick_goal('00000000-0000-0000-0000-000000054001', 2000000)$$, 'picks 2M, the default itself');
select is((public.extended_state('00000000-0000-0000-0000-000000054001')->>'picked')::boolean, true, 'now picked');
reset role;

select * from finish();
