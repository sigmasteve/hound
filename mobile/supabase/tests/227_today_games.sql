-- 0356: Your games on Today. A game of two shows who you play, Hide from
-- Today and your own order, the hold menu's taps, What's new tours once
-- each, and Admin.
select plan(20);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Ron') as ron \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Eve') as eve \gset
\set TODAY '(now() at time zone ''utc'')::date'

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
values ('cccccccc-0000-0000-0000-000000000001', 'Ron-Ann', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '6 days'),
       ('cccccccc-0000-0000-0000-000000000002', 'Group', 'steps', :'ann', 7, now() - interval '1 day', now() + interval '3 days'),
       ('cccccccc-0000-0000-0000-000000000003', 'Old one', 'steps', :'ann', 7, now() - interval '20 days', now() - interval '10 days'),
       ('cccccccc-0000-0000-0000-000000000004', 'Not hers', 'steps', :'cat', 7, now() - interval '1 day', now() + interval '6 days');
insert into public.challenge_participants (challenge_id, user_id) values
  ('cccccccc-0000-0000-0000-000000000001', :'ann'), ('cccccccc-0000-0000-0000-000000000001', :'ron'),
  ('cccccccc-0000-0000-0000-000000000002', :'ann'), ('cccccccc-0000-0000-0000-000000000002', :'cat'), ('cccccccc-0000-0000-0000-000000000002', :'eve'),
  ('cccccccc-0000-0000-0000-000000000003', :'ann'), ('cccccccc-0000-0000-0000-000000000003', :'ron'),
  ('cccccccc-0000-0000-0000-000000000004', :'cat'), ('cccccccc-0000-0000-0000-000000000004', :'eve')
  on conflict do nothing;

select tests.sign_in(:'ann');
set local role authenticated;
select public.my_today_games() as g \gset
reset role;
select is(jsonb_array_length((:'g')::jsonb), 2, 'Her two running games, not the one long over');
select is((:'g')::jsonb -> 0 ->> 'id', 'cccccccc-0000-0000-0000-000000000002', 'With no order of hers, the one ending soonest first');
select is((:'g')::jsonb -> 1 -> 'vs' ->> 'name', 'Ron', 'A game of two says who she plays');
select is((:'g')::jsonb -> 0 -> 'vs', 'null'::jsonb, 'A group game has no one face');

-- Hide from Today, and back.
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($q$select public.set_today_game_hidden('cccccccc-0000-0000-0000-000000000002', true)$q$, 'She hides the group game');
select is((public.my_today_games() -> 0 ->> 'hidden'), 'true', 'It reads as hidden');
select throws_ok($q$select public.set_today_game_hidden('cccccccc-0000-0000-0000-000000000004', true)$q$, 'You''re not in that challenge.', 'Only her own games');
reset role;
select ok((select hidden_at is not null from public.today_games where user_id = :'ann' and challenge_id = 'cccccccc-0000-0000-0000-000000000002'), 'When she hid it is kept');

-- Her order.
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($q$select public.set_today_game_order(array['cccccccc-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000004']::uuid[])$q$, 'She drags Ron-Ann to the top');
select is((public.my_today_games() -> 0 ->> 'id'), 'cccccccc-0000-0000-0000-000000000001', 'Her order comes first');
select is((public.my_today_games() -> 1 ->> 'hidden'), 'true', 'and a hidden one stays hidden');
reset role;
select is((select count(*)::int from public.today_games where user_id = :'ann' and challenge_id = 'cccccccc-0000-0000-0000-000000000004'), 0, 'A game she isn''t in is skipped');

-- The hold menu and Unpin are counted.
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_today_tap('games_hold');
select public.note_today_tap('games_unpin');
-- What's new: each tour once.
select is(public.my_today_whats_new(array['games-2026-12', 'other-tour']), array['games-2026-12', 'other-tour'], 'Both tours are new to her');
select public.note_today_whats_new('games-2026-12', 'shown');
select public.note_today_whats_new('games-2026-12', 'done');
select is(public.my_today_whats_new(array['games-2026-12', 'other-tour']), array['other-tour'], 'Once seen, a tour doesn''t come back');
select throws_ok($q$select public.note_today_whats_new('Bad Tour!', 'shown')$q$, 'Which tour?', 'A tour id is checked');
reset role;
select tests.sign_in(:'ron');
set local role authenticated;
select public.note_today_whats_new('games-2026-12', 'covered');
select is(public.my_today_whats_new(array['games-2026-12']), '{}'::text[], 'A first tour that showed it covers it');
reset role;

-- Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_today_games_overview()$q$, null, null, 'Only an admin reads it');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_today_games_overview() as o \gset
reset role;
select is((:'o')::jsonb ->> 'hiding_people', '1', 'One person hides a game');
select is((:'o')::jsonb ->> 'hold_7d', '1', 'One hold this week');
select is((:'o')::jsonb -> 'tours' -> 0 ->> 'covered', '1', 'The tour: one covered by a first tour');

select * from finish();
