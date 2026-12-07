-- 0350: where people are, from the phone's time zone and region.
select plan(9);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Raj') as raj \gset
select tests.new_user('Lea') as lea \gset
select tests.new_user('Tom') as tom \gset
select tests.new_user('Bot') as bot \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'boss');
update public.profiles set time_zone = 'Asia/Calcutta' where id = :'raj';
update public.profiles set time_zone = 'America/Toronto' where id = :'lea';
update public.profiles set time_zone = 'UTC' where id = :'tom';
update public.profiles set is_test = true where id = :'bot';

select is(public.country_of('Asia/Kolkata', null), 'IN', 'A zone gives its country');
select is(public.country_of('US/Eastern', null), 'US', '... old names too');
select is(public.country_of('America/Toronto', 'US'), 'CA', 'The time zone wins over the region');
select is(public.country_of('UTC', 'DE'), 'DE', 'A zone that says nothing falls back to the region');

-- The phone's region, two letters only.
select tests.sign_in(:'tom');
set local role authenticated;
select public.note_region('de');
select public.note_region('Germany');
reset role;
select is((select region from public.profiles where id = :'tom'), 'DE', 'The region is kept, in capitals, and nonsense is ignored');
select tests.sign_in(:'lea');
set local role authenticated;
select public.note_region('FR');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_where_overview()$q$, 'Only an admin can do that.', 'Admins only');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_where_overview() as o \gset
reset role;
select is((select string_agg(x ->> 'code', ',' order by x ->> 'code') from jsonb_array_elements(:'o'::jsonb -> 'by_country') x
           where x ->> 'code' in ('US', 'IN', 'CA', 'DE')), 'CA,DE,IN,US', 'People by country');
select is((select (x ->> 'people')::int from jsonb_array_elements(:'o'::jsonb -> 'by_country') x where x ->> 'code' = 'IN'), 1, 'One in India, the test account left out');
select is((:'o'::jsonb ->> 'elsewhere')::int, 1, 'Set up in France, now in Canada''s time zone');
