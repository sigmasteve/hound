-- 0463: who played the Bonus 5 shows on the boards. Each Friends today, Today's
-- top and sniff_board row carries `bonus` ({right, n, runs}), null for someone
-- who read only the paper.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select (now() at time zone 'utc')::date as today \gset

-- Today's paper and Bonus 5, and finished runs: Ann 6 + 2 in the Bonus 5,
-- Bob 9 and no Bonus 5.
select (select id from public.sniff_make_set(:'today', 'daily')) as dset \gset
insert into public.sniff_sets (day, kind, qids)
  select :'today', 'bonus', (select array_agg(id) from (select id from public.sniff_questions where status = 'approved' order by id desc limit 5) q)
  where not exists (select 1 from public.sniff_sets where day = :'today' and kind = 'bonus' and challenge_id is null);
select id as bset from public.sniff_sets where day = :'today' and kind = 'bonus' and challenge_id is null \gset
insert into public.sniff_runs (user_id, set_id, day, kind, finished_at, score, right_n) values
  (:'ann', :'dset', :'today', 'daily', now(), 900, 6),
  (:'ann', :'bset', :'today', 'bonus', now(), 510, 2),
  (:'bob', :'dset', :'today', 'daily', now(), 1300, 9);

select tests.sign_in(:'bob');
set local role authenticated;
select is((select r -> 'bonus' from jsonb_array_elements(public.sniff_board(:'today', 'today') -> 'rows') r where (r ->> 'user_id')::uuid = :'ann'::uuid),
  '{"n": 5, "right": 2, "runs": 1}'::jsonb, 'The board shows Ann''s Bonus 5: 2 of 5');
select is((select r ->> 'right' from jsonb_array_elements(public.sniff_board(:'today', 'today') -> 'rows') r where (r ->> 'user_id')::uuid = :'ann'::uuid)::int,
  8, '... and her day''s right answers still add the two');
select is((select r -> 'bonus' from jsonb_array_elements(public.sniff_board(:'today', 'today') -> 'rows') r where (r ->> 'user_id')::uuid = :'bob'::uuid),
  'null'::jsonb, 'Bob read only the paper: no Bonus 5');
select is((public.sniff_board(:'today', 'today') -> 'me_row' -> 'bonus'), 'null'::jsonb, '... on his own row too');
select is((select r -> 'bonus' ->> 'right' from jsonb_array_elements(public.sniff_board(:'today', 'week') -> 'rows') r where (r ->> 'user_id')::uuid = :'ann'::uuid)::int,
  2, 'This week adds up the Bonus 5s');
select is((select r -> 'bonus' ->> 'right' from jsonb_array_elements(public.sniff_board(:'today', 'alltime') -> 'rows') r where (r ->> 'user_id')::uuid = :'ann'::uuid)::int,
  2, '... and All time');
select is((select f -> 'bonus' ->> 'right' from jsonb_array_elements(public.sniff_state(:'today') -> 'friends') f where (f ->> 'user_id')::uuid = :'ann'::uuid)::int,
  2, 'Friends today shows Ann''s Bonus 5');
select is((select f -> 'bonus' ->> 'right' from jsonb_array_elements(public.sniff_state(:'today') -> 'top') f where (f ->> 'user_id')::uuid = :'ann'::uuid)::int,
  2, '... and so does Today''s top');
select throws_ok(format('select public.sniff_bonus_json(%L, %L, %L)', :'ann', :'today', :'today'), '42501', null,
  'The helper isn''t callable from the app');
reset role;

select * from finish();
