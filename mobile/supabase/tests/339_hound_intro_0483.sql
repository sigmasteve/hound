-- 0483: meeting your hound after sign-up (name on Today, a free first meal).
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ben') as ben \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.my_hound_intro(current_date) ->> 'active')::boolean, true, 'A new account meets its hound after sign-up');
select is((public.my_hound_intro(current_date) ->> 'named')::boolean, false, 'Not named yet');
select is(public.hound_intro_name(current_date, '  Biscuit '), 'Biscuit', 'Naming sets the Kennel name');
select is((public.my_hound_intro(current_date) ->> 'fed')::boolean, false, 'Hungry until the first meal');
select lives_ok($$select public.hound_intro_feed(current_date)$$, 'The first meal is free');
select throws_ok($$select public.hound_intro_feed(current_date)$$, 'Already fed.', 'Only once');
select lives_ok($$select public.hound_intro_met('done')$$, 'Made it theirs');
select lives_ok($$select public.note_hound_intro('name_seen')$$, 'Counts are noted');
select throws_ok($$select public.admin_hound_intro_overview()$$, 'Admins only.', 'Only admins see the numbers');
reset role;

select is((select bones_balance from public.profiles where id = :'ann'),
  (select bones_balance from public.profiles where id = :'ben'), 'No Bones were taken for the meal');

select tests.sign_in(:'ben');
set local role authenticated;
select is(public.hound_intro_name(current_date, null), 'Scout', 'No name keeps Scout');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hound_intro_overview() ->> 'named')::int, 1, 'Admin sees who named their hound');
reset role;

select * from finish();
