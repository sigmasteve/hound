-- 0535: a Global's place prizes up to 10,000 Bones each.
select plan(4);

select tests.new_user('Ada', true) as ada \gset
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('00000000-0000-0000-0000-000000053501', 'Big prizes', 'steps', :'ada', 7, now(), now() + interval '7 days', true);

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok($$select public.set_global_prizes('00000000-0000-0000-0000-000000053501', 5000, 3000, 1000)$$, '5,000 / 3,000 / 1,000');
select throws_ok($$select public.set_global_prizes('00000000-0000-0000-0000-000000053501', 10001, 0, 0)$$,
  'Prizes are 0 to 10,000 Bones.', 'over 10,000 is refused, never cut');
reset role;
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-000000053501'), array[5000, 3000, 1000], 'kept as typed');
select lives_ok($$update public.challenges set prize_bones = array[15000, 4500, 1500] where id = '00000000-0000-0000-0000-000000053501'$$,
  'room for Extreme Golf''s multiplier');

select * from finish();
