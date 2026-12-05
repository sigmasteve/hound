-- 0328: Fetch Trail's board shows your place today and how many ran, so
-- you see where you stand outside the top 10.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Tess', false) as tess \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
update public.profiles set is_test = true where id = :'tess';
select (now() at time zone 'utc')::date as today \gset

-- Before a run: no place.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.fetch_state(:'today') -> 'my_place', 'null'::jsonb, 'No place before your first run');
reset role;

-- Eleven others run today, ten of them further than Ann; a test account
-- runs furthest of all but isn't counted.
select count(tests.new_user('Runner ' || g)) from generate_series(1, 11) g;
insert into public.fetch_runs (user_id, day, finished_at, meters, treats)
select p.id, :'today'::date, now(), 1000 + row_number() over (order by p.created_at, p.id) * 10, 0
from public.profiles p where p.name like 'Runner %';
update public.fetch_runs set meters = 100 where user_id = (select id from public.profiles where name = 'Runner 1' limit 1) and day = :'today';
update public.fetch_runs set score = public.fetch_score(meters, treats) where day = :'today';
insert into public.fetch_runs (user_id, day, finished_at, meters, treats) values (:'ann', :'today', now(), 500, 0), (:'tess', :'today', now(), 5000, 0);
-- A worse run of Ann's earlier the same day doesn't count against her.
insert into public.fetch_runs (user_id, day, finished_at, meters, treats) values (:'ann', :'today', now(), 50, 0);

select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_state(:'today') as s \gset
select is((:'s'::jsonb ->> 'my_place')::int, 11, 'Ann is 11th: ten runners beat her best, one doesn''t');
select is((:'s'::jsonb ->> 'runners')::int, 12, '12 ran today, the test account left out');
select is(jsonb_array_length(:'s'::jsonb -> 'board'), 10, 'The board still lists the top 10');
select ok(not exists (select 1 from jsonb_array_elements(:'s'::jsonb -> 'board') e where (e ->> 'me')::boolean), 'and Ann isn''t in it');
reset role;

select tests.sign_in(:'tess');
set local role authenticated;
select is(public.fetch_state(:'today') -> 'my_place', 'null'::jsonb, 'A test account has no place');
reset role;

select * from finish();
