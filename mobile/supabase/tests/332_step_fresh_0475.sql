-- 0475: when steps above 0 last reached Hound, the board's tags, the 6 PM
-- nudge and Admin's numbers.
select plan(16);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Boss', true) as boss \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('77777777-0000-0000-0000-000000004751', 'Step week', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days', false);
insert into public.challenge_participants (challenge_id, user_id) values
  ('77777777-0000-0000-0000-000000004751', :'ann'),
  ('77777777-0000-0000-0000-000000004751', :'bob');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.daily_step_totals (user_id, day, steps) values (:'ann', current_date, 3000);
reset role;
select isnt((select steps_at from public.daily_step_totals where user_id = :'ann' and day = current_date), null, 'The phone''s count above 0 is timed');
select is((select prev_steps from public.daily_step_totals where user_id = :'ann' and day = current_date), null, 'The day''s first count has nothing before it');

-- Pretend it came in at 11:20; then more arrive.
update public.daily_step_totals set steps_at = now() - interval '3 hours' where user_id = :'ann' and day = current_date;
select tests.sign_in(:'ann');
set local role authenticated;
update public.daily_step_totals set steps = 6420 where user_id = :'ann' and day = current_date;
select is((public.my_step_freshness(current_date) ->> 'prev_steps')::int, 3000, 'What was there before is kept');
select ok((public.my_step_freshness(current_date) ->> 'prev_at')::timestamptz < now() - interval '2 hours', 'And when it came');
select ok((public.my_step_freshness(current_date) ->> 'steps_at')::timestamptz >= now() - interval '1 minute', 'The new count is now');
-- The same count again: nothing new.
update public.daily_step_totals set steps = 6420 where user_id = :'ann' and day = current_date;
select is((public.my_step_freshness(current_date) ->> 'prev_steps')::int, 6420, 'The same count again means nothing arrived');
-- The phone's 0 doesn't touch it (0115 keeps the count).
update public.daily_step_totals set steps = 0 where user_id = :'ann' and day = current_date;
select is((select steps from public.daily_step_totals where user_id = :'ann' and day = current_date), 6420, 'A 0 keeps the count');
reset role;

-- A server write isn't the phone hearing from Health.
insert into public.daily_step_totals (user_id, day, steps) values (:'bob', current_date, 500);
select is((select steps_at from public.daily_step_totals where user_id = :'bob' and day = current_date), null, 'A server write isn''t timed');

-- The board: Ann's fresh, Bob's never sent.
select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.challenge_step_freshness('77777777-0000-0000-0000-000000004751') -> 'rows'), 2, 'Each player''s time');
select is((public.challenge_step_freshness('77777777-0000-0000-0000-000000004751') ->> 'board_hours')::int, 3, 'With the tag''s hours');
select lives_ok($$select public.note_step_fresh('pill_new')$$, 'The pill is counted');
select throws_ok($$select public.note_step_fresh('nope')$$, 'Unknown: nope', 'Only known things');
select throws_ok($$select public.admin_step_fresh_overview(7)$$, 'Admins only.', 'Only admins see the numbers');
reset role;

select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok($$select public.challenge_step_freshness('77777777-0000-0000-0000-000000004751')$$, 'You are not in that challenge.', 'Not for someone outside a friends'' game');
reset role;

-- The nudge: Bob (nothing from his phone) is due, Ann (just now) isn't.
select is((select array_agg(user_id) from public.stale_steps_due(array[:'ann', :'bob']::uuid[])), array[:'bob']::uuid[], 'Only stale steps get the nudge');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_step_fresh_overview(7) -> 'events' -> 'pill_new' ->> 'times')::int, 1, 'Admin sees the pill');
reset role;

select * from finish();
