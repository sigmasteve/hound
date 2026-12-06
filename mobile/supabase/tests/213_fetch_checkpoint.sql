-- 0339: a Fetch Trail run survives the app closing. Checkpoints keep its
-- distance; the next run's start, or 30 quiet minutes, close it with them,
-- its Golden Bones kept.
select plan(6);

select tests.new_user('Kid') as kid \gset
update public.profiles set time_zone = 'UTC', bones_balance = 5000 where id = :'kid';
select (now() at time zone 'utc')::date as today \gset

select tests.sign_in(:'kid');
set local role authenticated;
select public.fetch_run_start(:'today') as run1 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '5 minutes' where id = :'run1';
select tests.sign_in(:'kid');
set local role authenticated;
select public.fetch_golden(:'run1');
select public.fetch_run_checkpoint(:'run1', 5701, 600, '{}', '{}');
reset role;
select is((select array[meters, treats] from public.fetch_runs where id = :'run1'), array[5701, 600], 'A checkpoint keeps the distance and treats');
select ok((select finished_at is null from public.fetch_runs where id = :'run1'), '... and the run stays open');

-- The app closed; the next run's start ends it where it stood.
select tests.sign_in(:'kid');
set local role authenticated;
select public.fetch_run_start(:'today') as run2 \gset
reset role;
select is((select array[score, golden] from public.fetch_runs where id = :'run1'), array[18103, 1], 'Closed with its distance: 18,103, its Golden Bone kept');

-- Too far for the time: capped as at the finish.
select tests.sign_in(:'kid');
set local role authenticated;
select public.fetch_run_checkpoint(:'run2', 99999, 0, '{}', '{}');
reset role;
select ok((select meters < 100 from public.fetch_runs where id = :'run2'), 'A checkpoint is checked against the time');

-- Quiet for 30 minutes: fetch_state ends it, so it's on the board.
update public.fetch_runs set checkpoint_at = now() - interval '31 minutes', started_at = now() - interval '40 minutes' where id = :'run2';
select tests.sign_in(:'kid');
set local role authenticated;
select public.fetch_state(:'today');
reset role;
select ok((select finished_at is not null from public.fetch_runs where id = :'run2'), 'A run quiet for 30 minutes ends');
select is((select count(*)::int from public.fetch_runs where user_id = :'kid' and finished_at is null), 0, '... nothing left open');

select * from finish();
