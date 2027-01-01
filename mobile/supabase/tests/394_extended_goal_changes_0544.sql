-- 0544: a raised goal shows to everyone, a lowered one is a quiet mark, 5M behind a switch.
select plan(19);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bo') as bo \gset
select tests.new_user('Cy') as cy \gset
update public.extended_config set enabled = true, five_m = false where id;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_steps, counts, extended, distance_per_person, is_global) values
  ('00000000-0000-0000-0000-000000054401', 'My 2027', 'distance', :'ann', 365,
   now() - interval '1 day', now() + interval '364 days',
   (now() at time zone public.workout_log_tz(:'ann'))::date - 1, 'steps', 2000000, 'move', true, true, true);
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-000000054401', :'ann'),
  ('00000000-0000-0000-0000-000000054401', :'bo'),
  ('00000000-0000-0000-0000-000000054401', :'cy');

set local role authenticated;
select tests.sign_in(:'ann');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000054401')->'goal_choices'), 4, '5M off: four choices');
select public.extended_pick_goal('00000000-0000-0000-0000-000000054401', 2000000);
select is(public.extended_state('00000000-0000-0000-0000-000000054401')->'my_change', 'null'::jsonb, 'a first pick is no change');
select public.extended_pick_goal('00000000-0000-0000-0000-000000054401', 5000000);
select is(public.extended_state('00000000-0000-0000-0000-000000054401')#>>'{my_change,dir}', 'up', 'raised in the first week counts');

select tests.sign_in(:'bo');
select public.extended_pick_goal('00000000-0000-0000-0000-000000054401', 3000000);
select public.extended_pick_goal('00000000-0000-0000-0000-000000054401', 1000000);

select tests.sign_in(:'cy');
select public.extended_pick_goal('00000000-0000-0000-0000-000000054401', 4000000);
select is(public.extended_state('00000000-0000-0000-0000-000000054401')#>>array['changes', :'ann', 'dir'], 'up', 'others see Ann''s raise');
select is((public.extended_state('00000000-0000-0000-0000-000000054401')#>>array['changes', :'ann', 'full'])::numeric, 5000000::numeric, 'with her new goal');
select is(public.extended_state('00000000-0000-0000-0000-000000054401')->'changes'->:'bo', '{"dir": "adjusted"}'::jsonb, 'Bo''s lowered goal is the mark alone');
select ok(public.extended_state('00000000-0000-0000-0000-000000054401')->'changes'->:'cy' is null, 'a single pick has no mark');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000054401')->'cheers'), 1, 'one cheer: the raise, never the lowering');

select tests.sign_in(:'bo');
select is(public.extended_state('00000000-0000-0000-0000-000000054401')#>>'{my_change,prev_full}', '3000000', 'Bo sees his own numbers');

select throws_ok($$select public.admin_set_extended_five_m(true)$$, 'Admins only.');

-- A brand-new person who isn't in it yet sees the choices, the marks and the cheer.
reset role;
select tests.new_user('Dee') as dee \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000054401', :'tess');
set local role authenticated;
select tests.sign_in(:'dee');
select is((public.extended_state('00000000-0000-0000-0000-000000054401')->>'joined')::boolean, false, 'Dee is not in');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000054401')->'goal_choices'), 4, 'not in: four choices to join with');
select is(public.extended_state('00000000-0000-0000-0000-000000054401')#>>array['changes', :'ann', 'dir'], 'up', 'not in: sees the raise');
select is(public.extended_state('00000000-0000-0000-0000-000000054401')->'my_change', 'null'::jsonb, 'not in: no change of her own');

-- A tester (test account) is kept out of a running Global, so never on its board or cheers.
select ok(public.extended_state('00000000-0000-0000-0000-000000054401')->'changes'->:'tess' is null, 'no mark for a test account');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000054401')->'cheers'), 1, 'still one cheer');

reset role;
update public.profiles set is_admin = true where id = :'ann';
set local role authenticated;
select tests.sign_in(:'ann');
select is((public.admin_set_extended_five_m(true)->>'raised')::int, 1, 'Admin counts one raise');
select is(jsonb_array_length(public.extended_state('00000000-0000-0000-0000-000000054401')->'goal_choices'), 5, '5M on: five choices');
select tests.sign_in(:'dee');
select is(public.extended_state('00000000-0000-0000-0000-000000054401')#>>'{goal_choices,4}', '5000000', '5M on: the join picker offers it too');
reset role;

select * from finish();
