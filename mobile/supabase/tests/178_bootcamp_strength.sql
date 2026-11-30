-- 0294: a bootcamp (Cross Training) counts toward the strength goal; the
-- same session from two apps is still one strength day.
select plan(3);

select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (date_trunc('week', now() at time zone 'UTC'))::date as monday \gset

select is(public.move_strength_days(:'ann', :'monday'), 0, 'No strength days yet');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app)
  values (:'ann', 'hk-peloton', 'Cross Training', (:'monday'::date + time '12:00') at time zone 'UTC', 'Apple Health', 60, 'Peloton');
select is(public.move_strength_days(:'ann', :'monday'), 1, 'A Peloton bootcamp is a strength day');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, app)
  values (:'ann', 'hk-whoop', 'Functional Strength Training', (:'monday'::date + time '12:00') at time zone 'UTC', 'Apple Health', 60, 'WHOOP');
select is(public.move_strength_days(:'ann', :'monday'), 1, 'and WHOOP''s copy of it doesn''t make two');

select * from finish();
