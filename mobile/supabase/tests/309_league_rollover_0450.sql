-- 0450: someone placed in the next week before the week settled (the tick at
-- their midnight) moves to the tier the week gave them when it settles,
-- keeping the row; staying leaves them; and the move is to a league of that
-- tier with room.
select plan(7);

update public.league_config set enabled = true, open_min = 0, seasons_on = false, size = 30, up = 1, down = 1, bones_up = 150,
  bones_place = '{"1": 100, "2": 60, "3": 30}'::jsonb where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset

select public.league_week(:'ann') as wk \gset
-- Last week: all three in Silver, not settled yet.
insert into public.leagues (id, week, tier) values ('22222222-2222-2222-2222-222222222222', :'wk'::date - 7, 2);
insert into public.league_members (league_id, user_id, week, tier) values
  ('22222222-2222-2222-2222-222222222222', :'ann', :'wk'::date - 7, 2),
  ('22222222-2222-2222-2222-222222222222', :'bob', :'wk'::date - 7, 2),
  ('22222222-2222-2222-2222-222222222222', :'cy', :'wk'::date - 7, 2);
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'wk'::date - 6, 50000), (:'bob', :'wk'::date - 6, 20000), (:'cy', :'wk'::date - 6, 5000)
  on conflict (user_id, day) do update set total = excluded.total;

-- This week: already placed, on last week's tier (Silver), before it settled.
insert into public.leagues (id, week, tier) values ('33333333-3333-3333-3333-333333333333', :'wk'::date, 2);
insert into public.league_members (league_id, user_id, week, tier) values
  ('33333333-3333-3333-3333-333333333333', :'ann', :'wk'::date, 2),
  ('33333333-3333-3333-3333-333333333333', :'bob', :'wk'::date, 2),
  ('33333333-3333-3333-3333-333333333333', :'cy', :'wk'::date, 2);
update public.league_members set pushed_at = '2026-01-01' where user_id = :'ann' and week = :'wk'::date;

select public.league_settle('22222222-2222-2222-2222-222222222222');
select is((select tier from public.league_members where user_id = :'ann' and week = :'wk'::date), 3, 'Moving up moves this week''s row to Gold');
select is((select l.tier from public.league_members m join public.leagues l on l.id = m.league_id
           where m.user_id = :'ann' and m.week = :'wk'::date), 3, 'in a Gold league');
select is((select pushed_at from public.league_members where user_id = :'ann' and week = :'wk'::date), '2026-01-01'::timestamptz, 'keeping the same row');
select is((select tier from public.league_members where user_id = :'cy' and week = :'wk'::date), 1, 'Moving down moves it to Bronze');
select is((select league_id::text from public.league_members where user_id = :'bob' and week = :'wk'::date),
          '33333333-3333-3333-3333-333333333333', 'Staying leaves it where it was');

-- A second mover joins the Gold league already made, rather than a new one.
select tests.new_user('Dee') as dee \gset
insert into public.leagues (id, week, tier) values ('44444444-4444-4444-4444-444444444444', :'wk'::date, 2);
insert into public.league_members (league_id, user_id, week, tier) values
  ('44444444-4444-4444-4444-444444444444', :'dee', :'wk'::date, 2);
select public.league_move(:'dee', :'wk'::date, 3);
select is((select league_id from public.league_members where user_id = :'dee' and week = :'wk'::date),
          (select league_id from public.league_members where user_id = :'ann' and week = :'wk'::date),
          'The first league of the tier with room');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.league_state() ->> 'tier_name'), 'Gold', 'and the screen says Gold');
reset role;

select * from finish();
