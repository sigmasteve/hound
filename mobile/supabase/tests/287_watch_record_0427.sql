-- 0427: Admin's count of walks, runs, hikes and rides recorded on the watch.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Robot') as robot \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set is_test = true where id = :'robot';

insert into public.workout_history (user_id, source_id, name, occurred_at, source, distance_mi, duration_min, app) values
  (:'ann', 'w1', 'Running', now() - interval '1 day', 'Apple Health', 3.1, 28, 'Hound on Apple Watch'),
  (:'ann', 'w2', 'Walking', now() - interval '2 days', 'Apple Health', 1.0, 20, 'Hound on Apple Watch'),
  (:'ann', 'w3', 'Running', now() - interval '20 days', 'Apple Health', 5.0, 45, 'Hound on Apple Watch'),
  (:'bob', 'w4', 'Running', now() - interval '1 day', 'Apple Health', 4.0, 35, 'Apple Watch'),
  (:'robot', 'w5', 'Running', now() - interval '1 day', 'Apple Health', 2.0, 15, 'Hound on Apple Watch');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_watch_record_overview()', 'Admins only.', 'Only admins read it');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_watch_record_overview() as o \gset
reset role;
select is(((:'o'::jsonb ->> 'workouts_7d')::int, (:'o'::jsonb ->> 'people_7d')::int, (:'o'::jsonb ->> 'miles_7d')::numeric, (:'o'::jsonb ->> 'minutes_7d')::int)::text,
  '(2,1,4.1,48)', 'This week: only Hound''s watch workouts, test accounts left out');
select is(((:'o'::jsonb ->> 'workouts')::int, (:'o'::jsonb ->> 'people')::int)::text, '(3,1)', 'All time');
select is((:'o'::jsonb #>> '{by_kind_7d,Running}')::int, 1, 'By activity');

select * from finish();
