-- 0498: the 10 AM Move board push says the place alone under 50 people
-- ("Yesterday: 2nd"), and "Yesterday: 2nd of 50" from 50.
select plan(2);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bea') as bea \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true where id in (:'ann', :'bea');
insert into public.device_push_tokens (user_id, expo_push_token, platform) values (:'ann', 'tok-ann-0498', 'ios');
update public.daily_reasons_config
  set checkin_on = true, morning_push_on = true, push_from_hour = 0, push_to_hour = 24,
      morning_hour = extract(hour from now() at time zone 'utc')::int
  where id;
select (now() at time zone 'utc')::date as d \gset

-- Yesterday: Bea first, Ann second, two people on the board.
insert into public.daily_step_totals (user_id, day, steps) values
  (:'bea', :'d'::date - 1, 9000), (:'ann', :'d'::date - 1, 5000);
select public.move_board_morning();
select is((select title from public.daily_push_log where user_id = :'ann' and kind = 'morning'),
  'Yesterday: 2nd', 'Under 50 people the push says the place alone');

-- 48 more people move yesterday: 50 on the board.
delete from public.daily_push_log where user_id = :'ann';
do $$
declare u uuid;
begin
  for i in 1..48 loop
    u := tests.new_user('Mover ' || i);
    insert into public.daily_step_totals (user_id, day, steps) values (u, (now() at time zone 'utc')::date - 1, 100 + i);
  end loop;
end $$;
select public.move_board_morning();
select is((select title from public.daily_push_log where user_id = :'ann' and kind = 'morning'),
  'Yesterday: 2nd of 50', 'From 50 people it says the count');

select * from finish();
