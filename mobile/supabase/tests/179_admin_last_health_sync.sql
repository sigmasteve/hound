-- 0295: Admin's last health sync counts steps and workouts, not only a
-- challenge's day.
select plan(4);

select tests.new_user('Jake') as jake \gset
select tests.new_user('Boss', true) as boss \gset

-- Jake was in a challenge six weeks ago, and none since.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('00000000-0000-0000-0000-0000000009a1', 'Old race', 'steps', :'jake', 7, now() - interval '50 days', now() - interval '43 days');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000009a1', :'jake');
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi, recorded_at)
  -- A day inside the challenge's own days (start_day is local, so not
  -- (now() - 44 days)::date, which near midnight UTC fell just past its end
  -- and the snapshot was dropped).
  values ('00000000-0000-0000-0000-0000000009a1', :'jake',
    (select c.start_day + 3 from public.challenges c where c.id = '00000000-0000-0000-0000-0000000009a1'), 8000, 3, now() - interval '44 days');

select tests.sign_in(:'boss');
set local role authenticated;
select ok((select last_health_sync_at from public.admin_user_overview(:'jake')) < now() - interval '40 days', 'Only the old challenge: six weeks ago');
reset role;

-- Today's steps come in, and a Peloton ride.
insert into public.daily_step_totals (user_id, day, steps, updated_at) values (:'jake', current_date, 2276, now() - interval '3 hours');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app, synced_at)
  values (:'jake', 'hk-ride', 'Cycling', now() - interval '2 hours', 'Apple Health', 10, 'Peloton', now() - interval '1 hour');
select tests.sign_in(:'boss');
set local role authenticated;
select ok((select last_health_sync_at from public.admin_user_overview(:'jake')) > now() - interval '61 minutes', 'Now: the ride an hour ago');
reset role;

-- A later save of today's steps moves it.
update public.daily_step_totals set steps = 3000 where user_id = :'jake' and day = current_date;
select ok((select updated_at from public.daily_step_totals where user_id = :'jake' and day = current_date) > now() - interval '1 minute',
  'Saving the day''s steps again moves updated_at');
select tests.sign_in(:'boss');
set local role authenticated;
select ok((select last_health_sync_at from public.admin_user_overview(:'jake')) > now() - interval '1 minute', 'and the last sync with it');
reset role;

select * from finish();
