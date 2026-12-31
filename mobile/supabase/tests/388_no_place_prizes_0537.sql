-- 0537: no top-three prizes where each person chases their own goal.
select plan(5);

select tests.new_user('Ada', true) as ada \gset
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, distance_per_person) values
  ('00000000-0000-0000-0000-000000053701', 'A goal each', 'distance', :'ada', 30, now(), now() + interval '30 days', true, true),
  ('00000000-0000-0000-0000-000000053702', 'A race', 'steps', :'ada', 7, now(), now() + interval '7 days', true, false);

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok($$select public.set_global_prizes('00000000-0000-0000-0000-000000053701', 5000, 3000, 1000)$$,
  'an older app setting prizes on a goal each doesn''t error');
select lives_ok($$select public.set_global_prizes('00000000-0000-0000-0000-000000053702', 5000, 3000, 1000)$$, 'a race takes prizes');
reset role;
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-000000053701'), null::int[], 'a goal each keeps none');
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-000000053702'), array[5000, 3000, 1000], 'a race keeps its prizes');

-- Turned into a goal each after the prizes were set (Create's order: prizes, then setup).
update public.challenges set distance_per_person = true where id = '00000000-0000-0000-0000-000000053702';
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-000000053702'), null::int[], 'becoming a goal each drops them');

select * from finish();
