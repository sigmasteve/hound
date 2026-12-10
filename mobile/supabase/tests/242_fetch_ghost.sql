-- 0372: Fetch Trail's ghost mode: a run keeps its seed and trace, a friend
-- races it on the same trail, a win is kept and tells the friend.
select plan(19);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true where id in (:'ann', :'bob', :'cat');
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select (now() at time zone 'utc')::date as today \gset

-- Ann runs 300 m in 40 seconds; the phone sends the seed and the trace.
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as run1 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '40 seconds' where id = :'run1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'run1', 300, 20, 'log', '{}'::jsonb, '{}'::jsonb, 4242,
  '[0,0,0,0,0, 1000,1000,0,5,0, 2000,2100,145,12,4, 3500,3000,-145,20,8]'::jsonb) as fin1 \gset
reset role;
select is((select seed from public.fetch_runs where id = :'run1'), 4242, 'The run keeps its trail''s seed');
select is((select jsonb_array_length(trace) from public.fetch_runs where id = :'run1'), 20, '... and its trace');

-- A trace that goes further than the run did is dropped; the run still counts.
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_start(:'today') as run2 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '20 seconds' where id = :'run2';
select tests.sign_in(:'ann');
set local role authenticated;
select public.fetch_run_finish(:'run2', 100, 2, 'log', '{}'::jsonb, '{}'::jsonb, 99,
  '[0,0,0,0,0, 1000,9000,0,2,0]'::jsonb) as fin2 \gset
reset role;
select ok((select trace is null and meters = 100 from public.fetch_runs where id = :'run2'), 'A trace past the run''s distance is dropped, the run counts');
select ok((select trace is not null from public.fetch_runs where id = :'run1'), 'The day''s best keeps its trace');

-- Bob sees Ann's run to race; Cat (not a friend) doesn't, and can't load it.
select tests.sign_in(:'bob');
set local role authenticated;
select public.fetch_ghosts(:'today') as gb \gset
select is((:'gb'::jsonb -> 'today' -> 0 ->> 'run'), :'run1', 'A friend''s best today is a ghost to race');
select is((:'gb'::jsonb -> 'today' -> 0 ->> 'name'), 'Ann', '... by name');
select public.fetch_ghost(:'run1') as g \gset
select is((:'g'::jsonb ->> 'seed')::int, 4242, 'Loading it gives its trail');
select is(jsonb_array_length(:'g'::jsonb -> 'trace'), 20, '... and its trace');
select ok((:'g'::jsonb ? 'look'), '... and its hound''s look');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is(jsonb_array_length(public.fetch_ghosts(:'today') -> 'today'), 0, 'Not a friend: no ghost of theirs');
select throws_ok(format('select public.fetch_ghost(%L)', :'run1'), 'That ghost has gone. Pick another.', '... and it can''t be loaded');
reset role;

-- Bob races it and wins: on Ann's trail, kept, and Ann is told.
select tests.sign_in(:'bob');
set local role authenticated;
select public.fetch_run_start(:'today') as run3 \gset
reset role;
update public.fetch_runs set started_at = now() - interval '60 seconds' where id = :'run3';
select tests.sign_in(:'bob');
set local role authenticated;
select public.fetch_run_finish(:'run3', 600, 30, 'bush', '{}'::jsonb, '{}'::jsonb, 1,
  '[0,0,0,0,0, 3000,3000,0,10,0, 5800,6000,0,30,8]'::jsonb, :'run1') as fin3 \gset
reset role;
select is((select seed from public.fetch_runs where id = :'run3'), 4242, 'A ghost race runs on the ghost''s trail');
select is((select ghost_of from public.fetch_runs where id = :'run3'), :'run1'::uuid, 'It keeps the ghost it raced');
select ok((:'fin3'::jsonb -> 'ghost' ->> 'won')::boolean, 'Beat the ghost');
select ok((:'fin3'::jsonb -> 'ghost' ->> 'by')::int > 0, '... by how much');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'ghost'), 1, 'Ann hears her ghost was beaten');

-- Ann can race back: Bob's winning run is first on her list.
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.fetch_ghosts(:'today') -> 'back' -> 0 ->> 'run'), :'run3', 'Who beat your ghost, to race back');
select is((public.fetch_ghosts(:'today') -> 'mine' -> 0 ->> 'run'), :'run1', 'Your own best is a ghost too');
reset role;

-- Admin's numbers.
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_fetch_ghost_overview() ->> 'friend_wins_7d')::int, 1, 'Admin counts the races and wins');
reset role;
