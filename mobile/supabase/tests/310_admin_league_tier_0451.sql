-- 0451: an admin sees every league of a tier this week, its people in order,
-- who's moving up; nobody else can.
select plan(6);

update public.league_config set enabled = true, open_min = 0, seasons_on = false, size = 30, up = 1, down = 1 where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Ada', true) as ada \gset

select public.league_week(:'ada') as wk \gset
insert into public.leagues (id, week, tier) values
  ('77777777-7777-7777-7777-777777777777', :'wk'::date, 2),
  ('88888888-8888-8888-8888-888888888888', :'wk'::date, 2);
insert into public.league_members (league_id, user_id, week, tier) values
  ('77777777-7777-7777-7777-777777777777', :'ann', :'wk'::date, 2),
  ('77777777-7777-7777-7777-777777777777', :'bob', :'wk'::date, 2),
  ('77777777-7777-7777-7777-777777777777', :'cy', :'wk'::date, 2),
  ('88888888-8888-8888-8888-888888888888', :'ada', :'wk'::date, 2);
insert into public.move_board_totals (user_id, day, total) values
  (:'bob', :'wk'::date, 9000), (:'ann', :'wk'::date, 4000)
  on conflict (user_id, day) do update set total = excluded.total;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_league_tier(2) ->> 'people')::int, 4, 'Everyone in the tier this week');
select is(jsonb_array_length(public.admin_league_tier(2) -> 'leagues'), 2, 'each league of it');
select is((public.admin_league_tier(2) -> 'leagues' -> 0 -> 'rows' -> 0 ->> 'total')::int, 9000, 'its people in order');
select is((public.admin_league_tier(2) -> 'leagues' -> 0 -> 'rows' -> 0 ->> 'zone'), 'up', 'with who''s moving up');
select is(jsonb_array_length(public.admin_league_tier(3) -> 'leagues'), 0, 'An empty tier is empty');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_league_tier(2)$$, 'Admins only.', 'Admins only');
reset role;

select * from finish();
