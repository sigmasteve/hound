-- 0343: the friends just above and below you on today's steps, for Today's
-- Step rank tile. Only accepted friends, never strangers; three rows round
-- you; two below when you're on top.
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

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_step_neighbors(:'d') as n \gset
select is((select array_agg(x ->> 'name' order by (x ->> 'place')::int) from jsonb_array_elements(:'n'::jsonb -> 'rows') x),
  array[(select name from public.profiles where id = :'cat'), 'You', (select name from public.profiles where id = :'dan')],
  'Ann: the friend just above (Cat, 9,000) and just below (Dan, 3,000)');
select is((:'n'::jsonb ->> 'friends')::int, 3, 'Three friends walked today; a pending one doesn''t count');
select ok(not (:'n'::jsonb)::text like '%20000%', 'Eve (not a friend yet) never shows, however many steps');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is((select array_agg(x ->> 'name' order by (x ->> 'place')::int) from jsonb_array_elements(public.my_step_neighbors(:'d') -> 'rows') x),
  array['You', (select name from public.profiles where id = :'ann')], 'Bob on top of his friends (only Ann): him, then her');
reset role;

select tests.sign_in(:'eve');
set local role authenticated;
select is(public.my_step_neighbors(:'d') -> 'rows', jsonb_build_array(jsonb_build_object('place', 1, 'name', 'You', 'initials', (select initials from public.profiles where id = :'eve'), 'steps', 20000, 'me', true)),
  'No friends: just you');
reset role;

select * from finish();
