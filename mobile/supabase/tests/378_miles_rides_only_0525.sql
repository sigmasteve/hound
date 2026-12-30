-- 0525: rides-only miles challenges. set_miles_counts' three choices, who
-- can, 0307's set_miles_on_foot still working (and clearing rides only),
-- Admin.
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, distance_goal_unit, distance_goal_mi, distance_source, distance_per_person)
  values ('00000000-0000-0000-0000-0000000025b1', '2027 bike miles', 'distance', :'ann', 31, now(), now() + interval '31 days', 'miles', 2027, 'workouts', true);
insert into public.challenge_participants (challenge_id, user_id) values
  ('00000000-0000-0000-0000-0000000025b1', :'ann'), ('00000000-0000-0000-0000-0000000025b1', :'bob');

select is((select miles_rides_only from public.challenges where id = '00000000-0000-0000-0000-0000000025b1'), false, 'A new miles challenge isn''t rides only');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'rides'), 'rides', 'The creator picks rides only');
reset role;
select is((select array[miles_on_foot, miles_rides_only] from public.challenges where id = '00000000-0000-0000-0000-0000000025b1'),
  array[false, true], '... saved: not on foot, rides only');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'swims')$q$,
  'Pick on foot, rides or both.', 'Only the three choices');
select is(public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'both'), 'both', 'Both');
reset role;
select is((select array[miles_on_foot, miles_rides_only] from public.challenges where id = '00000000-0000-0000-0000-0000000025b1'),
  array[false, false], '... saved: rides too');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($q$select public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'rides')$q$,
  'Only the challenge''s creator can change that.', 'Someone else in it can''t');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'rides'), 'rides', 'An admin can');
-- An older app's on foot switch clears rides only.
select is(public.set_miles_on_foot('00000000-0000-0000-0000-0000000025b1', true), true, '0307''s switch still works');
reset role;
select is((select array[miles_on_foot, miles_rides_only] from public.challenges where id = '00000000-0000-0000-0000-0000000025b1'),
  array[true, false], '... and on foot isn''t rides only');

select tests.sign_in(:'boss');
set local role authenticated;
select public.set_miles_counts('00000000-0000-0000-0000-0000000025b1', 'rides');
select public.admin_miles_overview() as o \gset
reset role;
select is(((:'o'::jsonb) ->> 'rides_only_live')::int, 1, 'Admin counts rides only');
select is(((:'o'::jsonb) ->> 'rides_live')::int, 0, '... and rides too leaves it out');

select * from finish();
