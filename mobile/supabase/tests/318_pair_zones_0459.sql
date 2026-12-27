-- 0459: a pair across time zones. The card shows the pair's open day (the
-- earliest that isn't over for both): the friend whose day has rolled over
-- shows that day finished, with their new day's total beside it, not a 0.
select plan(8);

update public.pair_config set enabled = true, freezes_week = 1, max_pairs = 5 where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
-- UTC+14 and UTC-11: Ann's date is always a day past Bob's.
update public.profiles set time_zone = 'Pacific/Kiritimati' where id = :'ann';
update public.profiles set time_zone = 'Pacific/Pago_Pago' where id = :'bob';

select tests.sign_in(:'ann');
set local role authenticated;
select (public.pair_invite(:'bob', 'number', 5000) ->> 'id') as pair \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.pair_respond(:'pair', true);
reset role;

select public.pair_today(:'bob') as bday \gset
-- Ann did 9,000 on Bob's today (her yesterday) and has 300 on her new day.
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'bday'::date, 9000), (:'ann', :'bday'::date + 1, 300)
  on conflict (user_id, day) do update set total = excluded.total;

select tests.sign_in(:'bob');
set local role authenticated;
select (public.pair_state() -> 'pairs' -> 0) as bp \gset
reset role;
select is((:'bp'::jsonb ->> 'day')::date, :'bday'::date, 'The open day is the one not over for both');
select is((:'bp'::jsonb -> 'them' ->> 'done')::boolean, true, 'Bob sees Ann done on her finished day, not her new day''s 0');
select is((:'bp'::jsonb -> 'them' ->> 'over')::boolean, true, 'and that her day is over');
select is((:'bp'::jsonb -> 'them' ->> 'next')::int, 300, 'with her new day so far');
select is((:'bp'::jsonb -> 'me' ->> 'over')::boolean, false, 'Bob''s own day is still going');

insert into public.move_board_totals (user_id, day, total) values (:'bob', :'bday'::date, 6000)
  on conflict (user_id, day) do update set total = excluded.total;
select tests.sign_in(:'ann');
set local role authenticated;
select (public.pair_state() -> 'pairs' -> 0) as ap \gset
reset role;
select is((:'ap'::jsonb -> 'me' ->> 'done')::boolean, true, 'Ann sees her finished day as done');
select is((:'ap'::jsonb ->> 'streak')::int, 1, 'Both done on their own days: it counts');
select ok(public.pair_tick() >= 0, 'The tick runs on the open day');

select * from finish();
