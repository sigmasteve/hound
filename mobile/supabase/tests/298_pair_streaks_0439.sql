-- 0439: pair streaks. Friends only, one live pair between two people, the
-- invite and its answer, days settled (both did it, a freeze covers a miss,
-- a miss without one resets), today counting once both are done, Bones at a
-- milestone once, ending, and Admin only for admins.
select plan(15);

update public.pair_config set enabled = true, freezes_week = 1, max_pairs = 5, bones = '{"3": 40}'::jsonb where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Ada', true) as ada \gset
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.pair_invite(%L)', :'cy'), 'You can pair up with friends only.', 'Friends only');
select (public.pair_invite(:'bob', 'number', 5000) ->> 'id') as pair \gset
select throws_ok(format('select public.pair_invite(%L)', :'bob'), 'You two already have a pair streak.', 'One pair between two people');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.pair_state() -> 'invites'), 1, 'Bob is asked');
select public.pair_respond(:'pair', true);
select is((public.pair_state() -> 'pairs' -> 0 ->> 'status'), 'active', 'and says yes');
reset role;

-- Four days ago it started. Both did it on day 1 and day 3; Bob missed day 2.
select public.pair_today(:'ann') as today \gset
update public.pair_streaks set started_on = :'today'::date - 3 where id = :'pair';
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'today'::date - 3, 6000), (:'bob', :'today'::date - 3, 5200),
  (:'ann', :'today'::date - 2, 7000), (:'bob', :'today'::date - 2, 1200),
  (:'ann', :'today'::date - 1, 5100), (:'bob', :'today'::date - 1, 9000)
  on conflict (user_id, day) do update set total = excluded.total;
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select public.pair_settle(:'pair');
select is((select kept from public.pair_days where pair_id = :'pair' and day = :'today'::date - 2), true, 'Bob''s freeze covers his miss');
select is((select b_frozen from public.pair_days where pair_id = :'pair' and day = :'today'::date - 2), true, 'and is used');
select is((select streak from public.pair_streaks where id = :'pair'), 2, 'A frozen day holds the streak without growing it');

-- Today: Ann's done, Bob isn't yet.
insert into public.move_board_totals (user_id, day, total) values (:'ann', :'today'::date, 5500)
  on conflict (user_id, day) do update set total = excluded.total;
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pair_state() -> 'pairs' -> 0 -> 'them' ->> 'done')::boolean, true, 'Bob sees Ann is done');
select is((public.pair_state() -> 'pairs' -> 0 ->> 'streak')::int, 2, 'Today counts only once both are done');
reset role;
insert into public.move_board_totals (user_id, day, total) values (:'bob', :'today'::date, 5000)
  on conflict (user_id, day) do update set total = excluded.total;
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pair_state() -> 'pairs' -> 0 ->> 'streak')::int, 3, 'Both done: today counts');
reset role;

-- Without a freeze, a miss resets it.
update public.pair_config set freezes_week = 0 where id;
delete from public.pair_days where pair_id = :'pair';
update public.pair_streaks set settled_through = null, streak = 0, best = 0 where id = :'pair';
select public.pair_settle(:'pair');
select is((select streak from public.pair_streaks where id = :'pair'), 1, 'A miss with no freeze starts it again');
select is((select bones_balance from public.profiles where id = :'ann'), :'ann_before'::int, 'No milestone reached, no Bones');
update public.pair_config set freezes_week = 1 where id;

select ok(public.pair_tick() >= 0, 'The half-hourly tick runs');

select tests.sign_in(:'ann');
set local role authenticated;
select public.pair_end(:'pair');
select is(jsonb_array_length(public.pair_state() -> 'pairs'), 0, 'Ending it takes it away');
select throws_ok($$select public.admin_pairs_overview()$$, 'Admins only.', 'Admin is for admins');
reset role;

select * from finish();
