-- 0509: day 1, 7 and 30 return rates on Admin.
select plan(16);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Gus') as gus \gset

-- Everyone on New York time, the admin too, so the days line up.
update public.profiles set time_zone = 'America/New_York' where true;
select public.soccer_today(:'boss') as today \gset

-- Ann joined 40 days ago and came back on days 1, 7 and 30.
update public.profiles set created_at = ((:'today'::date - 40) + time '12:00') at time zone 'America/New_York', last_active_at = null where id = :'ann';
insert into public.app_time_days (user_id, day, secs, visits) values
  (:'ann', :'today'::date - 39, 60, 1), (:'ann', :'today'::date - 33, 60, 1), (:'ann', :'today'::date - 10, 60, 1);
-- Bob joined 40 days ago and came back only on day 1, by the daily bonus.
update public.profiles set created_at = ((:'today'::date - 40) + time '12:00') at time zone 'America/New_York', last_active_at = null where id = :'bob';
insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points, created_at)
  values (:'bob', 'daily_bonus', 0, 0, 10, ((:'today'::date - 39) + time '08:00') at time zone 'America/New_York');
-- Cat joined 8 days ago and opened Hound on day 7 (her last_active_at).
update public.profiles set created_at = ((:'today'::date - 8) + time '12:00') at time zone 'America/New_York',
  last_active_at = ((:'today'::date - 1) + time '09:00') at time zone 'America/New_York' where id = :'cat';
-- Dan joined yesterday: no day 1 yet.
update public.profiles set created_at = ((:'today'::date - 1) + time '12:00') at time zone 'America/New_York', last_active_at = null where id = :'dan';
-- Tess is a test account and Gus was made in the hound game: neither counts.
update public.profiles set is_test = true, created_at = now() - interval '40 days' where id = :'tess';
update public.profiles set created_at = now() - interval '40 days' where id = :'gus';
insert into game.players (user_id, made_here) values (:'gus', true)
  on conflict (user_id) do update set made_here = true;
-- The admin joined long ago and the default friend isn't counted.
update public.profiles set created_at = now() - interval '200 days', last_active_at = null where id = :'boss';

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_return_rates()$$, 'not authorized', 'Only an admin sees return rates');
select throws_ok($$select public.admin_return_people(current_date - 7, current_date)$$, 'not authorized', 'or who came back');
select throws_ok($$select * from public.retention_opens()$$, '42501', null, 'The opens aren''t callable from the app');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_return_rates() as r \gset
reset role;

select is((:'r'::jsonb -> 'recent' ->> 'joined')::int, 4, 'Four joined in 90 days: no test account or game-made account');
select is(:'r'::jsonb -> 'recent' -> 'd1', '{"back": 2, "of": 3}'::jsonb, 'Day 1: Ann and Bob of the three whose day 1 is over');
select is(:'r'::jsonb -> 'recent' -> 'd7', '{"back": 2, "of": 3}'::jsonb, 'Day 7: Ann and Cat');
select is(:'r'::jsonb -> 'recent' -> 'd30', '{"back": 1, "of": 2}'::jsonb, 'Day 30: Ann, of Ann and Bob');
select is((:'r'::jsonb -> 'all' ->> 'joined')::int, 5, 'All time adds the admin');
select is((:'r'::jsonb ->> 'since')::date, :'today'::date - 39, 'Visits are counted from the first one');
select ok(jsonb_array_length(:'r'::jsonb -> 'weeks') between 2 and 12, 'Weeks are grouped');
select is((:'r'::jsonb -> 'weeks' -> 0 ->> 'from')::date, date_trunc('week', :'today'::date - 1)::date, 'newest week first (Dan''s, yesterday)');
select is(jsonb_array_length(:'r'::jsonb -> 'days'), 14, 'and the last 14 days');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_return_people(:'today'::date - 45, :'today'::date) as p \gset
select throws_ok($$select public.admin_return_people(current_date - 100, current_date)$$, 'Pick up to 93 days.', 'A list is up to 93 days');
reset role;

select is(jsonb_array_length(:'p'::jsonb), 4, 'Four people joined in those days');
select is((select x ->> 'd30' from jsonb_array_elements(:'p'::jsonb) x where x ->> 'id' = :'bob'), 'false', 'Bob didn''t come back on day 30');
select is((select x -> 'd1' from jsonb_array_elements(:'p'::jsonb) x where x ->> 'id' = :'dan'), 'null'::jsonb, 'Dan''s day 1 isn''t over yet');

select * from finish();
