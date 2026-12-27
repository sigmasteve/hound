-- 0430: Extended distance for Globals: an admin's Global stretches to a year
-- with a goal each; anyone else's Global doesn't.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset

update public.extended_config set enabled = true where id;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at,
                               distance_goal_unit, distance_goal_mi, is_global, world_tour) values
  ('00000000-0000-0000-0000-000000043001', '2,027 in 2027', 'distance', :'ada', 30,
   now(), now() + interval '30 days', now() + interval '1 day', 'miles', 1000, true, true),
  ('00000000-0000-0000-0000-000000043002', 'Not hers', 'distance', :'ann', 30,
   now(), now() + interval '30 days', now() + interval '1 day', 'miles', 1000, true, false);

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok($$select public.extended_setup('00000000-0000-0000-0000-000000043001', 365, 2027)$$, 'An admin makes a Global a year, 2,027 each');
reset role;
select is((select (extended, distance_per_person, duration_days, distance_goal_mi)::text from public.challenges where id = '00000000-0000-0000-0000-000000043001'),
  '(t,t,365,2027.0)', 'Extended, a goal each, 365 days, 2,027 miles');
select ok((select abs(extract(epoch from join_closes_at - ends_at)) < 1 from public.challenges where id = '00000000-0000-0000-0000-000000043001'),
  'joining open to the last day');
select is((select world_tour from public.challenges where id = '00000000-0000-0000-0000-000000043001'), false, 'never a world tour');

-- A Global someone else made (not an admin): refused.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.extended_setup('00000000-0000-0000-0000-000000043002', 365, 2027)$$,
  'Only an admin can set up a Global.', 'a Global is an admin''s');
reset role;
select is((select extended from public.challenges where id = '00000000-0000-0000-0000-000000043002'), false, 'left as it was');

select * from finish();
