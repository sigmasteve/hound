-- 0337: Fetch Trail's board in three tabs: today, friends (today, you and
-- your friends) and all-time (each person's best ever).
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');

-- Ann: 500 today, 3,000 a week ago. Bob: 800 today. Cat (not a friend): 1,200 today.
insert into public.fetch_runs (user_id, day, started_at, finished_at, meters, treats)
values (:'ann', current_date, now() - interval '2 minutes', now(), 400, 20),
       (:'ann', current_date - 7, now() - interval '7 days', now() - interval '7 days', 1500, 100),
       (:'bob', current_date, now() - interval '2 minutes', now(), 600, 30),
       (:'cat', current_date, now() - interval '3 minutes', now(), 900, 40);

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.fetch_board(current_date, 'today') ->> 'count')::int, 3, 'Today: three ran');
select is((public.fetch_board(current_date, 'today') -> 'rows' -> 0 ->> 'user_id')::uuid, :'cat'::uuid, '... Cat leads');
select is((public.fetch_board(current_date, 'today') -> 'me' ->> 'place')::int, 3, '... and Ann is 3rd');
select is((public.fetch_board(current_date, 'friends') ->> 'count')::int, 2, 'Friends: Ann and Bob only');
select is((public.fetch_board(current_date, 'friends') -> 'me' ->> 'place')::int, 2, '... Ann 2nd');
select is((public.fetch_board(current_date, 'alltime') -> 'rows' -> 0 ->> 'user_id')::uuid, :'ann'::uuid, 'All-time: Ann''s run last week leads');
select is((public.fetch_board(current_date, 'alltime') -> 'me' ->> 'day')::date, current_date - 7, '... with its day');
select throws_ok($q$select public.fetch_board(current_date, 'week')$q$, 'Pick Today, Friends or All-time.', 'Only the three tabs');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.fetch_board(current_date, 'friends') ->> 'count')::int, 1, 'Cat''s friends board: just Cat');
reset role;

select * from finish();
