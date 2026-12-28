-- 0440: weekly leagues. Off until Admin turns it on; a first week in Bronze;
-- a week settled (top up, bottom and no Move points down, Bones for moving up
-- and the top 3), the next week's tier from it, the result once as a moment,
-- this week's standings and the gap to move up, the tick, and Admin only for
-- admins.
select plan(18);

update public.league_config set enabled = false, size = 30, up = 5, down = 5, bones_up = 150, open_min = 0, seasons_on = false,
  bones_place = '{"1": 100, "2": 60, "3": 30}'::jsonb where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'dee');
set local role authenticated;
select is((public.league_state() ->> 'on')::boolean, false, 'Off until Admin turns it on');
reset role;
update public.league_config set enabled = true where id;

-- Last week: Ann, Bob and Cy in a Silver league of three (one up, one down).
select public.league_week(:'ann') as wk \gset
insert into public.leagues (id, week, tier) values ('11111111-1111-1111-1111-111111111111', :'wk'::date - 7, 2);
insert into public.league_members (league_id, user_id, week, tier) values
  ('11111111-1111-1111-1111-111111111111', :'ann', :'wk'::date - 7, 2),
  ('11111111-1111-1111-1111-111111111111', :'bob', :'wk'::date - 7, 2),
  ('11111111-1111-1111-1111-111111111111', :'cy', :'wk'::date - 7, 2);
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'wk'::date - 7, 30000), (:'ann', :'wk'::date - 3, 25000),
  (:'bob', :'wk'::date - 5, 20000),
  (:'cy', :'wk'::date - 8, 90000)
  on conflict (user_id, day) do update set total = excluded.total;
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select public.league_settle('11111111-1111-1111-1111-111111111111');
select is((select result from public.league_members where user_id = :'ann' and week = :'wk'::date - 7), 'up', 'The top moves up');
select is((select total from public.league_members where user_id = :'ann' and week = :'wk'::date - 7), 55000::bigint, 'counting only that Monday to Sunday');
select is((select result from public.league_members where user_id = :'bob' and week = :'wk'::date - 7), 'stay', 'The middle stays');
select is((select result from public.league_members where user_id = :'cy' and week = :'wk'::date - 7), 'down', 'No Move points that week goes down');
select is((select bones_balance from public.profiles where id = :'ann'), :'ann_before'::int + 150 + 100, 'Bones for moving up and for 1st');
select is((select settled_at is not null from public.leagues where id = '11111111-1111-1111-1111-111111111111'), true, 'The league is settled');
select public.league_settle('11111111-1111-1111-1111-111111111111');
select is((select bones_balance from public.profiles where id = :'ann'), :'ann_before'::int + 250, 'and only once');

-- This week.
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'wk'::date, 4000), (:'dee', :'wk'::date, 9000)
  on conflict (user_id, day) do update set total = excluded.total;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.league_state() ->> 'tier_name'), 'Gold', 'Moving up puts Ann in Gold this week');
select is((public.league_state() -> 'moment' ->> 'result'), 'up', 'Last week''s result shows');
select is((public.league_state() -> 'moment' ->> 'next_tier_name'), 'Gold', 'with where it took her');
select public.league_seen(:'wk'::date - 7);
select ok((public.league_state() -> 'moment') = 'null'::jsonb, 'and only once');
reset role;

select tests.sign_in(:'cy');
set local role authenticated;
select is((public.league_state() ->> 'tier_name'), 'Bronze', 'Moving down from Silver is Bronze');
reset role;

select tests.sign_in(:'dee');
set local role authenticated;
select is((public.league_state() ->> 'tier_name'), 'Bronze', 'A first week is Bronze');
select is((public.league_state() ->> 'people')::int, 2, 'in the Bronze league with room');
reset role;
select tests.sign_in(:'cy');
set local role authenticated;
select is((public.league_state() -> 'gap' ->> 'kind'), 'up', 'Cy, last, sees what moves him up');
reset role;

select ok(public.league_tick() >= 0, 'The half-hourly tick runs');

select tests.sign_in(:'dee');
set local role authenticated;
select throws_ok($$select public.admin_league_overview()$$, 'Admins only.', 'Admin is for admins');
reset role;

select * from finish();
