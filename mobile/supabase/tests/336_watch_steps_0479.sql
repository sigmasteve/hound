-- 0479: the watch sends its steps; Apple Health's wakes are counted.
select plan(13);

select tests.new_user('Ann Lee') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'UTC')::date as today \gset

set local role anon;
select public.watch_pair_start('fedcba9876543210fedcba9876543210-secret') as pair \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select public.link_watch(lower(:'pair'::jsonb->>'code')) as linked \gset
reset role;
select (:'pair'::jsonb->>'device_id') as dev \gset
select 'fedcba9876543210fedcba9876543210-secret' as sec \gset

-- A steps race, and a miles race whose days the watch mustn't touch.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('77777777-0000-0000-0000-000000004781', 'Step week', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', false);
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, distance_goal_unit) values
  ('77777777-0000-0000-0000-000000004782', 'Miles', 'distance', :'ann', 7, now() - interval '1 day', now() + interval '6 days', false, 'miles');
insert into public.challenge_participants (challenge_id, user_id) values
  ('77777777-0000-0000-0000-000000004781', :'ann'),
  ('77777777-0000-0000-0000-000000004782', :'ann');
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi) values
  ('77777777-0000-0000-0000-000000004781', :'ann', :'today', 2000, 1),
  ('77777777-0000-0000-0000-000000004782', :'ann', :'today', 2000, 1);
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', :'today', 2000);

set local role anon;
select public.watch_steps(:'dev', :'sec', :'today', 5400) as r \gset
reset role;
select is((:'r'::jsonb ->> 'raised')::boolean, true, 'Higher than the phone''s: raised');
select is((select steps from public.daily_step_totals where user_id = :'ann' and day = :'today'), 5400, 'Today''s total is the watch''s');
select isnt((select steps_at from public.daily_step_totals where user_id = :'ann' and day = :'today'), null, 'And marked fresh');
select is((select steps from public.progress_snapshots where challenge_id = '77777777-0000-0000-0000-000000004781' and user_id = :'ann' and day = :'today'), 5400, 'The steps race''s day too');
select is((select steps from public.progress_snapshots where challenge_id = '77777777-0000-0000-0000-000000004782' and user_id = :'ann' and day = :'today'), 2000, 'Not the miles race');

set local role anon;
select public.watch_steps(:'dev', :'sec', :'today', 3000) as r2 \gset
reset role;
select is((:'r2'::jsonb ->> 'raised')::boolean, false, 'Lower: nothing changes');
select is((select steps from public.daily_step_totals where user_id = :'ann' and day = :'today'), 5400, 'Never lowered');

set local role anon;
select throws_ok(format('select public.watch_steps(%L, %L, %L, 100)', :'dev', :'sec', (:'today'::date - 5)), 'That day is not allowed.', 'Only around today');
select throws_ok(format('select public.watch_steps(%L, %L, %L, 100)', :'dev', 'wrong', :'today'), 'This watch isn''t linked. Open Hound on the watch for a code.', 'Only a linked watch');
reset role;
select is((select step_sends from public.watch_activity where user_id = :'ann' and day = :'today'), 2, 'Both sends counted');

-- Wakes from Apple Health.
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_health_sync(jsonb_build_array(jsonb_build_object('day', :'today', 'kind', 'bg_wake', 'reason', 'ok', 'n', 3, 'bg_n', 3)), 'ios', '1.4.1');
reset role;
select is((select n from public.health_sync_days where user_id = :'ann' and kind = 'bg_wake'), 3, 'Wakes kept');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_health_sync_extra(7) as x \gset
reset role;
select is((:'x'::jsonb -> 'wakes' -> 0 ->> 'times')::int, 3, 'Admin sees the wakes');
select is((:'x'::jsonb -> 'watch_steps' ->> 'sends')::int, 2, 'And the watch''s sends');

select * from finish();
