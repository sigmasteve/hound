-- 0528: Admin → Games → At a glance, one row a game from its play table.
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bo') as bo \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set is_test = true where id = :'tess';
select (now() at time zone 'America/New_York')::date as today \gset

-- Fetch Trail (no challenge): Ann today and 3 days ago, Bo 10 days ago only.
insert into public.fetch_runs (user_id, day) values
  (:'ann', :'today'), (:'ann', :'today'::date - 3), (:'bo', :'today'::date - 10), (:'tess', :'today');

-- Paw Slots in a Global: Bo today.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global) values
  ('00000000-0000-0000-0000-000000052801', 'Slots', 'slots', :'boss', 7, now() - interval '1 day', now() + interval '6 days', true);
insert into public.slots_spins (challenge_id, user_id, day, lines, bet, cost, stops) values
  ('00000000-0000-0000-0000-000000052801', :'bo', :'today', 1, 1, 1, array[0, 0, 0]),
  ('00000000-0000-0000-0000-000000052801', :'bo', :'today', 1, 1, 1, array[0, 0, 0]);

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_games_glance()', 'Admins only', 'Not for someone who isn''t an admin');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select (public.admin_games_glance()) as o \gset
reset role;

select (r) as fetch from jsonb_array_elements(:'o'::jsonb -> 'games') r where r ->> 'game' = 'fetch_trail' \gset
select (r) as slots from jsonb_array_elements(:'o'::jsonb -> 'games') r where r ->> 'game' = 'slots' \gset

select is((:'fetch'::jsonb ->> 'ever')::int, 2, 'Fetch Trail: two have ever played (the test account left out)');
select is((:'fetch'::jsonb ->> 'week')::int, 1, 'One this week');
select is((:'fetch'::jsonb ->> 'prev_week')::int, 1, 'One the week before');
select is((:'fetch'::jsonb ->> 'back_week')::int, 1, 'Ann came back on two days');
select is((:'fetch'::jsonb ->> 'new_week')::int, 1, 'Ann is new: her first run was 3 days ago');
select is((:'fetch'::jsonb -> 'where' ->> 'own')::int, 1, 'Fetch Trail is the hound''s own game');
select is((:'slots'::jsonb ->> 'plays_week')::int, 2, 'Paw Slots: two spins this week');
select is((:'slots'::jsonb ->> 'new_week')::int, 1, 'Bo is new to Paw Slots');
select is((:'slots'::jsonb -> 'where' ->> 'global')::int, 1, 'Played in a Global');
select is((:'slots'::jsonb -> 'where' ->> 'friends')::int, 0, 'Not with friends');
select ok((:'o'::jsonb -> 'games' -> 0 ->> 'week')::int >= (:'o'::jsonb -> 'games' -> 1 ->> 'week')::int, 'Busiest this week first');

select * from finish();
