-- 0543: who the link works for: a member (opens the page), someone not in
-- (the goal card), an admin, and a test account (sees it, can't join a Global).
select plan(7);
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bea') as bea \gset
select tests.new_user('Tim') as tim \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set is_test = true where id = :'tim';
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, distance_goal_unit, distance_goal_steps, counts, distance_per_person, extended, is_global) values
  ('00000000-0000-0000-0000-000000054321', 'Year', 'distance', :'ada', 365, now() + interval '1 day', now() + interval '366 days', (now() + interval '1 day')::date, 'steps', 2000000, 'move', true, true, true);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-000000054321', :'ann');
set local role authenticated;
select tests.sign_in(:'ann');
select is((select joined from public.list_global_challenges(false) where id = '00000000-0000-0000-0000-000000054321'), true, 'member: listed, joined (link opens the page)');
select tests.sign_in(:'bea');
select is((select joined from public.list_global_challenges(false) where id = '00000000-0000-0000-0000-000000054321'), false, 'non-member: listed, not joined');
select isnt(public.extended_state('00000000-0000-0000-0000-000000054321'), null, 'non-member: the card with goals');
select tests.sign_in(:'ada');
select is((select joined from public.list_global_challenges(false) where id = '00000000-0000-0000-0000-000000054321'), false, 'admin not in: listed');
select tests.sign_in(:'tim');
select is((select count(*)::int from public.list_global_challenges(false) where id = '00000000-0000-0000-0000-000000054321'), 1, 'tester: listed');
select isnt(public.extended_state('00000000-0000-0000-0000-000000054321'), null, 'tester: card');
select public.join_global_challenge('00000000-0000-0000-0000-000000054321');
reset role;
select is((select count(*)::int from public.challenge_participants where challenge_id = '00000000-0000-0000-0000-000000054321' and user_id = :'tim'), 0, 'tester: join kept out');
reset role;
select * from finish();
