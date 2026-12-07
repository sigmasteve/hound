-- 0346: Move rank. Today's rank and the friends round you, by steps + Move
-- points (the Move ring's total), not steps alone.
select plan(5);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Eve') as eve \gset
select (now() at time zone 'UTC')::date as d \gset

insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'cat', :'ann', 'accepted'), (:'ann', :'dan', 'accepted'), (:'ann', :'eve', 'pending');
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ann', :'d', 8000), (:'bob', :'d', 12000), (:'cat', :'d', 9000), (:'dan', :'d', 3000), (:'eve', :'d', 20000);
-- 90 minutes of yoga at noon his time from his watch, 70 a minute: 6,300 Move points.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'dan', 'hk:dan-yoga', 'Yoga', (:'d'::date + time '12:00') at time zone public.workout_log_tz(:'dan'), 'healthkit', 90);

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_move_neighbors(:'d') as n \gset
select is((select array_agg(x ->> 'name' order by (x ->> 'place')::int) from jsonb_array_elements(:'n'::jsonb -> 'rows') x),
  array[(select name from public.profiles where id = :'dan'), (select name from public.profiles where id = :'cat'), 'You'],
  'Dan''s yoga puts him (9,300) over Cat (9,000) and Ann (8,000): Ann last of the three');
select is((select array[(x ->> 'steps')::int, (x ->> 'move')::int, (x ->> 'total')::int] from jsonb_array_elements(:'n'::jsonb -> 'rows') x where (x ->> 'place')::int = 2),
  array[3000, 6300, 9300], 'Each row has its steps, Move points and total');
select is((:'n'::jsonb ->> 'friends')::int, 3, 'Three friends today; a pending one doesn''t count');
select ok(not (:'n'::jsonb)::text like '%20000%', 'Eve (not a friend yet) never shows');
select is((select array[rank, total_users] from public.my_daily_move_rank_change(:'d')), array[5::bigint, 5::bigint],
  'Among everyone by Move total: Eve, Bob, Dan, Cat, then Ann');
reset role;

select * from finish();
