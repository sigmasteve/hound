-- 0361: the Move board's rows keep the people tied with you.
select plan(4);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Ro') as ro \gset
select tests.new_user('Yash') as yash \gset
select tests.new_user('Zed') as zed \gset
update public.daily_reasons_config set checkin_on = true where id;
select (now() at time zone 'utc')::date as d \gset

-- Just after midnight: Ro has 2, everyone else 0.
insert into public.daily_step_totals (user_id, day, steps) values
  (:'ro', :'d', 2), (:'ann', :'d', 0), (:'yash', :'d', 0), (:'zed', :'d', 0),
  (:'ro', :'d'::date - 1, 9000), (:'ann', :'d'::date - 1, 5000), (:'yash', :'d'::date - 1, 5000), (:'zed', :'d'::date - 1, 100);

select tests.sign_in(:'ann');
set local role authenticated;
select public.move_checkin_state(:'d'::date) as s \gset
reset role;
select is(jsonb_array_length((:'s')::jsonb -> 'today' -> 'rows'), 3, 'Today: the leader, you and someone tied with you');
select is((:'s')::jsonb -> 'today' -> 'rows' -> 1 ->> 'name', 'You', 'You first among a tie');
select is(jsonb_array_length((:'s')::jsonb -> 'yesterday' -> 'rows'), 3, 'Yesterday: one above, you, and the one tied with you');
select is((:'s')::jsonb -> 'yesterday' -> 'rows' -> 0 ->> 'place', '1', 'The one above is 1st');

select * from finish();
