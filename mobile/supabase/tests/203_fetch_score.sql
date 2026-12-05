-- 0326: Fetch Trail's score. Meters worth more as the trail speeds up
-- (×1 to ×3 at 2 km), plus 5 a treat; the board and best by score.
select plan(12);

select is(public.fetch_score(0, 0), 0, 'Nothing run, nothing scored');
select is(public.fetch_score(1000, 0), 1500, '1 km: 1,000 meters and a speed-up of 500');
select is(public.fetch_score(2000, 0), 4000, '2 km: 4,000');
select is(public.fetch_score(2500, 10), 4000 + 1500 + 50, 'Past 2 km each meter is ×3, and 5 a treat');

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');
select (now() at time zone 'utc')::date as today \gset

-- Ann runs further; Bob grabs more treats.
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as ann_run \gset
reset role;
update public.fetch_runs set started_at = now() - interval '60 seconds' where id = :'ann_run';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'ann_run', 300, 0, 'log') as f \gset
select is((:'f'::jsonb ->> 'score')::int, 345, 'The run''s score comes back: 300 m is 345');
select ok((:'f'::jsonb ->> 'new_best')::boolean, 'and it''s a new best');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select public.fetch_run_start(:'today') as bob_run \gset
reset role;
update public.fetch_runs set started_at = now() - interval '60 seconds' where id = :'bob_run';
select tests.sign_in(:'bob');
set local role authenticated;
select public.fetch_run_finish(:'bob_run', 280, 20, 'bush') as f \gset
select is((:'f'::jsonb ->> 'score')::int, 419, '280 m and 20 treats is 419');
select public.fetch_state(:'today') as s \gset
select is((:'s'::jsonb -> 'board' -> 0 ->> 'user_id')::uuid, :'bob'::uuid, 'The board ranks by score: Bob first with fewer meters');
select is((:'s'::jsonb -> 'board' -> 1 ->> 'meters')::int, 300, 'Ann second, her meters shown');
select is((:'s'::jsonb -> 'best' ->> 'treats')::int, 20, 'Your best today, with its treats');

-- A run left open ends as a quit when the next starts, with a score.
select public.fetch_run_start(:'today') as left_open \gset
select public.fetch_run_start(:'today') as next_run \gset
reset role;
select is((select score from public.fetch_runs where id = :'left_open'), 0, 'A run left open gets its score when it''s closed');

-- Admin.
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_fetch_overview() ->> 'best_score_7d')::int, 419, 'Admin: the week''s best score');
reset role;

select * from finish();
