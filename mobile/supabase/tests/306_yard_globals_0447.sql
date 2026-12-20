-- 0447: Global challenges in the yard. An admin features up to 3; everyone
-- who can see one gets it, in it or not; someone added to one who never
-- opened it is told so; and Admin's numbers.
select plan(20);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('77777777-0000-0000-0000-000000004471', 'Walk the World', 'steps', :'ada', 30, now() - interval '1 day', now() + interval '29 days', true),
  ('77777777-0000-0000-0000-000000004472', 'Step Open', 'steps', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true),
  ('77777777-0000-0000-0000-000000004473', 'Streak week', 'streak', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true),
  ('77777777-0000-0000-0000-000000004474', 'Fourth one', 'steps', :'ada', 7, now() - interval '1 day', now() + interval '6 days', true),
  ('77777777-0000-0000-0000-000000004475', 'Friends only', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', false);
-- Ada adds Ann straight in, as Steve does with power users.
insert into public.challenge_participants (challenge_id, user_id) values ('77777777-0000-0000-0000-000000004472', :'ann');

-- ── Only an admin features one ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004471', true)$q$, 'Admins only.', 'Only an admin puts a Global in the yard');
select throws_ok($q$select public.admin_yard_globals_overview()$q$, 'Admins only.', '... or reads its numbers');
select is(public.yard_globals(), '[]'::jsonb, 'Nothing in the yard yet');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004475', true)$q$, 'Only a Global can go in the yard.', 'Only a Global');
select throws_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004471', true, 'balls')$q$,
  'Pick a globe, a putting green, a ball cart or a yard sign.', 'A prop it knows');
select lives_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004471', true, 'globe')$q$, 'Featured one');
select lives_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004472', true)$q$, 'Featured two');
select lives_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004473', true)$q$, 'Featured three');
select throws_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004474', true)$q$,
  'Up to 3 Globals in the yard at once. Turn one off first.', 'Three at most');
select is((select array_agg(yard_order order by yard_order) from public.challenges where yard_on), array[0, 1, 2], 'In the order they went on');
select is((select yard_prop from public.challenges where id = '77777777-0000-0000-0000-000000004472'), null, 'Auto prop is left to the kind');
reset role;

-- ── Everyone sees them, in or not ──

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.yard_globals()), 3, 'Bob, in none, sees all three');
select is((select bool_or((g ->> 'joined')::boolean) from jsonb_array_elements(public.yard_globals()) g), false, '... none joined');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((select g ->> 'joined' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000004472'),
  'true', 'Ann sees the one she was added to as hers');
select is((select g ->> 'opened' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000004472'),
  'false', '... not opened yet');
select is((select g ->> 'players' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000004472'),
  '1', '... with its players');
select public.note_yard_global('77777777-0000-0000-0000-000000004472', 'seen');
select public.note_yard_global('77777777-0000-0000-0000-000000004472', 'open');
select is((select g ->> 'opened' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000004472'),
  'true', 'Opening its page counts as opened');
reset role;

-- ── Admin's numbers ──

select tests.sign_in(:'ada');
set local role authenticated;
select is((select g ->> 'seen' from jsonb_array_elements(public.admin_yard_globals_overview() -> 'globals') g
  where g ->> 'id' = '77777777-0000-0000-0000-000000004472'), '1', 'Admin: who saw it');
select is((public.admin_yard_globals_overview() -> 'week' ->> 'seen'), '1', 'Admin: this week');
select lives_ok($q$select public.admin_set_yard_global('77777777-0000-0000-0000-000000004471', false)$q$, 'Taken out of the yard');
reset role;

select * from finish();
