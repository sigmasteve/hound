-- 0320: the day's recordings, with their route, for Move's cards.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');
select (now() at time zone 'UTC')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('walk') ->> 'id') as walk \gset
reset role;
update public.move_sessions set started_at = now() - interval '6 minutes' where id = :'walk';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_record_finish(:'walk', 6, 0.35, 10, 702, '[[40.0,-75.0],[40.001,-75.002]]', true, :'today');
select (public.move_record_start('ride') ->> 'id') as ride \gset
select (public.my_recordings(:'today')) as r \gset
select is(jsonb_array_length(:'r'::jsonb), 1, 'A finished recording shows; one still going doesn''t');
select is(:'r'::jsonb -> 0 ->> 'kind', 'walk', 'Its kind');
select is((:'r'::jsonb -> 0 ->> 'distance_mi')::numeric, 0.35, 'Its miles');
select is(jsonb_array_length(:'r'::jsonb -> 0 -> 'points'), 2, 'Its route');
select is(jsonb_array_length(public.my_recordings(:'today'::date - 1)), 0, 'Not on another day');

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.my_recordings(:'today')), 0, 'Only your own');
reset role;

select * from finish();
