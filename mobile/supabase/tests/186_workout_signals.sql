-- 0308: a workout's signals, saved by its owner's phone, capped in size.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, signals)
  values (:'ann', 'hk-boot-1', 'Cross Training', now() - interval '2 hours', 'Apple Health', 6.32, 47,
          '{"v": 1, "platform": "ios", "type": 11, "stats": {"DistanceWalkingRunning": {"sum": [6.32, "mi"]}}, "metadata": {"HKIndoorWorkout": true}}');
select is((select signals -> 'stats' -> 'DistanceWalkingRunning' -> 'sum' ->> 0 from public.workout_history where source_id = 'hk-boot-1'),
  '6.32', 'Ann''s phone saves what Health knows about her bootcamp');
select throws_ok($q$update public.workout_history set signals = jsonb_build_object('pad', repeat('x', 40000)) where source_id = 'hk-boot-1'$q$,
  '23514', null, 'Too big: refused');
select throws_ok($q$update public.workout_history set signals = '[1, 2]'::jsonb where source_id = 'hk-boot-1'$q$,
  '23514', null, 'Not an object: refused');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is((select count(*)::int from public.workout_history where source_id = 'hk-boot-1'), 0, 'Bob can''t see it');
reset role;

select * from finish();
