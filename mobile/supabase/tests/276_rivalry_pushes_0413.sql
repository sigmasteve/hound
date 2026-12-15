-- 0413: rivalry pushes (the lead changing, the evening's standing, the
-- result), the website's live scoreboard and the share card's code.
select plan(13);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
-- A time zone where it's noon now, so the pushes are in waking hours.
select 'Etc/GMT' || case when o > 0 then '-' || o when o < 0 then '+' || (-o) else '' end as tz
  from (select 12 - extract(hour from now() at time zone 'UTC')::int as o) x \gset
update public.profiles set time_zone = :'tz' where id in (:'ada', :'ann', :'bob');
select (now() at time zone 'UTC')::date as today \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.rivalry_create('UGA vs UAB', :'today'::date, 7, '[{"name":"UGA","color":"red"},{"name":"UAB","color":"green"}]') as rid \gset
reset role;
update public.rivalries set starts_on = :'today'::date - 2 where id = :'rid';
select id as uga, code as uga_code from public.rivalry_sides where rivalry_id = :'rid' and ord = 0 \gset
select id as uab from public.rivalry_sides where rivalry_id = :'rid' and ord = 1 \gset
select public.rivalry_add_member(:'uga', :'ann', 'code');
select public.rivalry_add_member(:'uab', :'bob', 'code');
update public.rivalry_config set evening_hour = 9 where id;

-- UGA ahead first: the first leader isn't news.
insert into public.move_board_totals (user_id, day, total) values (:'ann', :'today', 5000), (:'bob', :'today', 1000);
select public.rivalry_push_due();
select is((select leader from public.rivalry_push_state where rivalry_id = :'rid'), :'uga'::uuid, 'The first leader is noted');
select is((select count(*)::int from public.daily_push_log where kind = 'rivalry_lead'), 0, 'and nobody is told');

-- UAB goes past by more than the margin: everyone hears.
update public.move_board_totals set total = 9000 where user_id = :'bob' and day = :'today';
select public.rivalry_push_due();
select is((select count(*)::int from public.daily_push_log where kind = 'rivalry_lead' and user_id in (:'ann', :'bob')), 2, 'A lead change goes to both sides');
select ok((select title from public.daily_push_log where kind = 'rivalry_lead' and user_id = :'ann') like 'UAB just took the lead%', 'Ann hears UAB took it');
select public.rivalry_push_due();
select is((select count(*)::int from public.daily_push_log where kind = 'rivalry_lead'), 2, 'Once a day each');

-- The evening's standing at the evening hour (noon here, for the test).
update public.rivalry_config set evening_hour = 12 where id;
select public.rivalry_push_due();
select ok((select title from public.daily_push_log where kind = 'rivalry_day' and user_id = :'ann') like 'UGA is 4,000 behind UAB%', 'Ann hears how far behind');
select ok((select title from public.daily_push_log where kind = 'rivalry_day' and user_id = :'bob') like 'UAB leads by 4,000%', 'Bob hears the lead');

-- It ends: the result once, not to someone who turned them off.
update public.profiles set alert_rivalry_push_enabled = false where id = :'ann';
update public.rivalries set starts_on = :'today'::date - 8 where id = :'rid';
insert into public.move_board_totals (user_id, day, total) values (:'bob', :'today'::date - 3, 2000);
select public.rivalry_push_due();
select ok((select title from public.daily_push_log where kind = 'rivalry_final' and user_id = :'bob') like 'UAB won UGA vs UAB%', 'The winner hears the result');
select is((select count(*)::int from public.rivalry_final_sent where rivalry_id = :'rid'), 1, 'Not someone who turned them off');

-- The website's scoreboard, signed out.
update public.rivalries set starts_on = :'today'::date - 2 where id = :'rid';
set local role anon;
select is(public.rivalry_public(:'uga_code', null) -> 'board' -> 0 ->> 'name', 'UAB', 'The website shows the live scoreboard, the leader first');
reset role;

-- The share card's code.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.rivalry_share(:'rid') ->> 'code', :'uga_code', 'A member gets their side''s code for the card');
select throws_ok($$ select public.admin_rivalry_engagement() $$, 'not authorized', 'Only an admin reads the numbers');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_rivalry_engagement() -> 'pushes' -> 'rivalry_lead' ->> 'sent')::int, 2, 'Admin sees the pushes sent');
reset role;

select * from finish();
