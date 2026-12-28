-- 0522: Admin sets how much of a league can move up (half to start), and the
-- overview shows each league's real numbers.
select plan(8);

update public.league_config set enabled = true, up = 10, down = 2, up_share = 50 where id;

select is(public.league_up_n(14, 2), 7, 'Half of 14 move up, not a third');
select is(public.league_up_n(60, 1), 10, 'Never more than Move up each week');
select is(public.league_up_n(3, 2), 1, 'At least one');
select is(public.league_up_n(14, 5), 0, 'Diamond moves no one up');
select is(public.league_down_n(14, 2), 2, 'Moving down is as before');

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Bo') as bo \gset
insert into public.leagues (id, week, tier)
  values ('22222222-2222-2222-2222-222222222222', date_trunc('week', now() at time zone 'America/New_York')::date, 3);

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_set_league_config('{"up_share": 34}'::jsonb) ->> 'up_share')::int, 34, 'Admin sets the share');
select ok(jsonb_array_length(public.admin_league_overview() -> 'leagues_now') >= 1, 'The overview lists this week''s leagues');
reset role;

select tests.sign_in(:'bo');
set local role authenticated;
select throws_ok($$ select public.admin_set_league_config('{"up_share": 100}'::jsonb) $$, 'Admins only.');
reset role;

select * from finish();
