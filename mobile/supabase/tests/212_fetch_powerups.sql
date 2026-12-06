-- 0338: Fetch Trail's power-ups. A run's power-ups are kept (one per 200 m
-- at most), 2× Treats lets more treats count, and Admin sees them.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id = :'ann';
select (now() at time zone 'utc')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as run1 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '60 seconds' where id = :'run1';
select tests.sign_in(:'ann');
set local role authenticated;
-- 600 m: treats allowed are 600 / 2 + 30 = 330, plus 100 for the 2× Treats.
select public.fetch_run_finish(:'run1', 600, 420, 'log', '{}', '{"double": 1, "slow": 1, "shield": 1, "saved": 1}') as f \gset
select is((:'f'::jsonb ->> 'treats')::int, 420, '2× Treats: 420 treats count (330 + 100 allowed)');
reset role;
select is((select powers from public.fetch_runs where id = :'run1'), '{"slow": 1, "saved": 1, "double": 1, "shield": 1}'::jsonb, 'The run''s power-ups are kept');

select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as run2 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '60 seconds' where id = :'run2';
select tests.sign_in(:'ann');
set local role authenticated;
-- 300 m: at most 2 power-ups; no 2× Treats, so 300 / 2 + 30 = 180 treats.
select public.fetch_run_finish(:'run2', 300, 400, 'bush', '{}', '{"double": 0, "slow": 5, "shield": 5, "saved": 9}') as g \gset
select is((:'g'::jsonb ->> 'treats')::int, 180, 'Without 2× Treats the usual cap');
reset role;
select is((select powers from public.fetch_runs where id = :'run2'), '{"slow": 2, "saved": 0, "double": 0, "shield": 0}'::jsonb, 'At most one per 200 m');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_fetch_overview() -> 'powers_7d' ->> 'slow')::int, 3, 'Admin counts the Slow-mos');
select is((public.admin_fetch_overview() -> 'powers_7d' ->> 'saved')::int, 1, '... and the crashes a Shield saved');
reset role;

select * from finish();
