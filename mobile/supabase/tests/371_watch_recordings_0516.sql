-- 0516: a walk recorded on Hound's Apple Watch joins Your walks & rides,
-- counting for nothing itself.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, app, steps_during) values
  (:'ann', 'HKW1', 'Walking', now() - interval '1 hour', 'Apple Health', 0.11, 4, 'Hound on Apple Watch', 230),
  (:'ann', 'HKW2', 'Running', now() - interval '2 hours', 'Apple Health', 3.0, 30, 'Apple Watch', null);

select count(*) as before from public.workout_history where user_id = :'ann' \gset

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($$select public.watch_recording_save('HKW1', 'walk', now() - interval '1 hour', now() - interval '56 minutes', 4, 0.11, null, '[[33.1,-84.2],[33.1005,-84.2]]'::jsonb)$$, 'Saves a Watch walk');
select lives_ok($$select public.watch_recording_save('HKW1', 'walk', now() - interval '1 hour', now() - interval '56 minutes', 4, 0.11, null, '[]'::jsonb)$$, 'Saving again updates it');
select throws_ok($$select public.watch_recording_save('HKW2', 'run', now(), now(), 30, 3, null, '[]'::jsonb)$$,
  'That workout isn''t one of yours from the watch.', 'Another app''s workout is refused');
select is(jsonb_array_length(public.my_past_recordings(null, 20)), 1, 'One recording in Your walks & rides');
select is((public.my_past_recordings(null, 20) -> 0 ->> 'steps')::int, 230, 'With the watch workout''s steps');
select is(jsonb_array_length(public.my_past_recordings(null, 20) -> 0 -> 'points'), 2, 'A later save without the route keeps it');
reset role;

select is((select count(*) from public.workout_history where user_id = :'ann'), :'before'::bigint, 'No new workout: nothing counts twice');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.watch_recording_save('HKW1', 'walk', now(), now(), 4, 0.1, null, '[]'::jsonb)$$,
  'That workout isn''t one of yours from the watch.', 'Someone else''s workout is refused');
select is(jsonb_array_length(public.my_past_recordings(null, 20)), 0, 'Bob has none');
reset role;

select * from finish();
