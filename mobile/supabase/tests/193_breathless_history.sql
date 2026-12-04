-- 0316: Breathless minutes' history. Days from Health saved once, back to
-- 120 days, and read back by range for the 7 / 30 / 90 day charts.
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select (now() at time zone 'America/New_York')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.set_breathless(true);
-- A month of history at once, from Health: 89 to 60 days back.
select public.record_breathless((
  select jsonb_agg(jsonb_build_object('day', :'today'::date - n, 'minutes', n % 13, 'zone', 130, 'max', 173))
  from generate_series(60, 89) n));
select is(jsonb_array_length(public.my_breathless_days(:'today'::date - 90, :'today')), 30, 'A month of history kept');
select is(public.my_breathless_days(:'today'::date - 89, :'today'::date - 89) -> 0 -> 'minutes', '11'::jsonb, '... each day as sent');
select public.record_breathless(jsonb_build_array(
  jsonb_build_object('day', :'today'::date - 121, 'minutes', 5, 'zone', 130),
  jsonb_build_object('day', :'today'::date - 120, 'minutes', 6, 'zone', 130)));
select is(jsonb_array_length(public.my_breathless_days(:'today'::date - 120, :'today')), 31, '120 days back is taken, 121 isn''t');
select throws_ok(format($q$select public.my_breathless_days(%L, %L)$q$, :'today'::date - 121, :'today'), 'A range of up to 120 days.', 'Up to 120 days at a time');
select throws_ok(format($q$select public.my_breathless_days(%L, %L)$q$, :'today', :'today'::date - 1), 'A range of up to 120 days.', 'From before to');
select is(public.my_breathless(:'today') -> 'days', '[]'::jsonb, 'The week still shows only the week');

select tests.sign_in(:'bob');
select is(public.my_breathless_days(:'today'::date - 120, :'today'), '[]'::jsonb, 'Only your own days');

select * from finish();
