-- 0523: the ladder (each tier's numbers, a tier opens once enough have
-- earned it), Diamond's champion, and moon seasons (two tiers back, a badge
-- for the best tier, Bones).
select plan(17);

update public.league_config set enabled = true, size = 30, up = 10, down = 2, open_min = 3,
  seasons_on = false, bones_place = '{}'::jsonb where id;
update public.league_tiers set up_share = 50, down_share = 33 where tier > 0;
update public.league_tiers set bones_up = 200 where tier = 3;
update public.league_tiers set bones_up = 300 where tier = 5;

select tests.new_user('A1') as a1 \gset
select tests.new_user('A2') as a2 \gset
select tests.new_user('A3') as a3 \gset
select tests.new_user('A4') as a4 \gset
select tests.new_user('B1') as b1 \gset
select tests.new_user('B2') as b2 \gset
select tests.new_user('Ada', true) as ada \gset
select public.league_week(:'a1') as wk \gset

-- Two weeks ago: Gold, four people, nobody ever in Platinum. Two earn it,
-- three must: they stay, with the move-up Bones.
insert into public.leagues (id, week, tier) values ('33333333-3333-3333-3333-333333333331', :'wk'::date - 14, 3);
insert into public.league_members (league_id, user_id, week, tier) values
  ('33333333-3333-3333-3333-333333333331', :'a1', :'wk'::date - 14, 3),
  ('33333333-3333-3333-3333-333333333331', :'a2', :'wk'::date - 14, 3),
  ('33333333-3333-3333-3333-333333333331', :'a3', :'wk'::date - 14, 3),
  ('33333333-3333-3333-3333-333333333331', :'a4', :'wk'::date - 14, 3);
insert into public.move_board_totals (user_id, day, total) values
  (:'a1', :'wk'::date - 14, 9000), (:'a2', :'wk'::date - 14, 8000), (:'a3', :'wk'::date - 14, 7000), (:'a4', :'wk'::date - 14, 6000)
  on conflict (user_id, day) do update set total = excluded.total;
select bones_balance as a1_before from public.profiles where id = :'a1' \gset
select public.league_settle('33333333-3333-3333-3333-333333333331');
select is((select result || ' ' || held from public.league_members where user_id = :'a1' and week = :'wk'::date - 14), 'stay true', 'Platinum isn''t open: 1st stays, held');
select is((select bones_balance from public.profiles where id = :'a1'), :'a1_before'::int + 200, 'with Gold''s move-up Bones');
select is(public.league_tier_waiting(4), 2, 'Two have earned Platinum');
select is(public.league_tier_open(4), false, 'so it isn''t open yet');

-- Last week: Gold of six. Three more earn it: that's five waiting, and the
-- tier opens; this week's three move up.
insert into public.leagues (id, week, tier) values ('33333333-3333-3333-3333-333333333332', :'wk'::date - 7, 3);
insert into public.league_members (league_id, user_id, week, tier) values
  ('33333333-3333-3333-3333-333333333332', :'a1', :'wk'::date - 7, 3),
  ('33333333-3333-3333-3333-333333333332', :'a2', :'wk'::date - 7, 3),
  ('33333333-3333-3333-3333-333333333332', :'a3', :'wk'::date - 7, 3),
  ('33333333-3333-3333-3333-333333333332', :'a4', :'wk'::date - 7, 3),
  ('33333333-3333-3333-3333-333333333332', :'b1', :'wk'::date - 7, 3),
  ('33333333-3333-3333-3333-333333333332', :'b2', :'wk'::date - 7, 3);
insert into public.move_board_totals (user_id, day, total) values
  (:'a3', :'wk'::date - 7, 9000), (:'a4', :'wk'::date - 7, 8000), (:'b1', :'wk'::date - 7, 7000),
  (:'a1', :'wk'::date - 7, 100), (:'a2', :'wk'::date - 7, 90), (:'b2', :'wk'::date - 7, 80)
  on conflict (user_id, day) do update set total = excluded.total;
select public.league_settle('33333333-3333-3333-3333-333333333332');
select is((select result || ' ' || held from public.league_members where user_id = :'a3' and week = :'wk'::date - 7), 'up false', 'Enough have earned it: it opens and they move up');
select is(public.league_tier_open(4), true, 'Platinum is open');

-- Diamond: 1st is champion, with the tier's Bones.
insert into public.leagues (id, week, tier) values ('33333333-3333-3333-3333-333333333333', :'wk'::date - 7, 5);
select tests.new_user('D1') as d1 \gset
select tests.new_user('D2') as d2 \gset
insert into public.league_members (league_id, user_id, week, tier) values
  ('33333333-3333-3333-3333-333333333333', :'d1', :'wk'::date - 7, 5),
  ('33333333-3333-3333-3333-333333333333', :'d2', :'wk'::date - 7, 5);
insert into public.move_board_totals (user_id, day, total) values
  (:'d1', :'wk'::date - 7, 50000), (:'d2', :'wk'::date - 7, 40000)
  on conflict (user_id, day) do update set total = excluded.total;
select bones_balance as d1_before from public.profiles where id = :'d1' \gset
select public.league_settle('33333333-3333-3333-3333-333333333333');
select is((select champion from public.league_members where user_id = :'d1' and week = :'wk'::date - 7), true, 'Diamond''s 1st is champion');
select is((select bones_balance from public.profiles where id = :'d1'), :'d1_before'::int + 300, 'with the champion''s Bones');
select is((select champion from public.league_members where user_id = :'d2' and week = :'wk'::date - 7), false, '2nd isn''t');

insert into public.move_board_totals (user_id, day, total) values (:'d1', :'wk'::date, 1000)
  on conflict (user_id, day) do update set total = excluded.total;
select tests.sign_in(:'d1');
set local role authenticated;
select is((public.league_state() -> 'champion' ->> 'me')::boolean, true, 'The champion card says it''s you');
select is((public.league_state() -> 'champion' ->> 'weeks')::int, 2, 'two weeks in Diamond');
reset role;

-- Seasons: one ending the week before last's settle. Moving up in it lands
-- two tiers back; the season's badge is the best tier, with its Bones.
update public.league_config set seasons_on = true, season_drop = 2, season_start = :'wk'::date - 21,
  season_bones = '{"1": 25, "2": 50, "3": 100, "4": 200, "5": 500}'::jsonb where id;
insert into public.league_seasons (name, ends_week) values ('Test Moon', :'wk'::date - 7);
select is(public.league_next_tier(3, 'up', :'wk'::date - 7, :'wk'::date), 2, 'Up from Gold at the season''s end: Platinum, two back is Silver');
select is(public.league_next_tier(1, 'stay', :'wk'::date - 7, :'wk'::date), 1, 'Never below Bronze');
select is(public.league_next_tier(3, 'up', :'wk'::date - 14, :'wk'::date - 7), 4, 'No season end: just up');
select public.league_season_close();
select is((select best_tier from public.league_season_results r join public.league_seasons s on s.id = r.season_id
           where s.name = 'Test Moon' and r.user_id = :'a3'), 4, 'The badge is the best tier, a move up counted');
select is((select best_tier from public.league_season_results r join public.league_seasons s on s.id = r.season_id
           where s.name = 'Test Moon' and r.user_id = :'d1'), 5, 'Diamond for the champion');

select tests.sign_in(:'d1');
set local role authenticated;
select is((public.league_state() -> 'season_moment' ->> 'best')::int, 5, 'The season''s moment shows once');
reset role;

select * from finish();
