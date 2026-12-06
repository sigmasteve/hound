-- 0335: Putt-Putt for everyone. A friends' game made in Create is set up
-- as it's made (no prizes, Move points on, Unlimited when it's under 6
-- days), the creator's choice of 3 a day or Unlimited, community
-- challenges take it, and the end ranks it by its board.
select plan(16);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select public.soccer_today(:'ann') as today \gset

-- ── A friends' game, made the way the app makes one ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('77777777-0000-0000-0000-000000000001', 'Mini golf night', 'puttputt', :'ann', 7, now() - interval '1 hour', now() + interval '7 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('77777777-0000-0000-0000-000000000001', :'ann');
reset role;
select is((select array[unlimited::text, per_hole::text, prizes::text] from public.putt_games where challenge_id = '77777777-0000-0000-0000-000000000001'),
  array['false', '2000', '{"ace": 0, "top10": 0, "places": [0, 0, 0]}'], 'Set up as it''s made: 3 holes a day, no prizes');
select is((select counts from public.challenges where id = '77777777-0000-0000-0000-000000000001'), 'move', '... and Move points on');
select ok(exists (select 1 from public.putt_players where challenge_id = '77777777-0000-0000-0000-000000000001' and user_id = :'ann'), 'The creator is in');

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('77777777-0000-0000-0000-000000000002', 'Weekend golf', 'puttputt', :'ann', 2, now(), now() + interval '2 days');
reset role;
select is((select unlimited from public.putt_games where challenge_id = '77777777-0000-0000-0000-000000000002'), true, 'Under 6 days: Unlimited');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.putt_setup('77777777-0000-0000-0000-000000000002', false)$q$,
  'At 3 holes a day, the 18 holes take 6 days: make it longer or turn on Unlimited.', 'Not 3 a day in 2 days');
select lives_ok($q$select public.putt_setup('77777777-0000-0000-0000-000000000001', true, 1500)$q$, 'The creator picks Unlimited, a hole every 1,500');
reset role;
select is((select array[unlimited::text, per_hole::text] from public.putt_games where challenge_id = '77777777-0000-0000-0000-000000000001'), array['true', '1500'], '... and it''s kept');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($q$select public.putt_setup('77777777-0000-0000-0000-000000000001', false)$q$, 'Only whoever made this Putt-Putt can set it up.', 'Only the creator');
reset role;
-- Bob joins (an accepted invite).
insert into public.challenge_participants (challenge_id, user_id) values ('77777777-0000-0000-0000-000000000001', :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select ok((public.putt_stroke('77777777-0000-0000-0000-000000000001', -0.56, 81, 0) ->> 'ace')::boolean, 'Bob plays: a hole in one');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.putt_setup('77777777-0000-0000-0000-000000000001', false)$q$, 'Someone has already putted: it''s too late to change it.',
  'Too late once a friend has putted');
select public.putt_stroke('77777777-0000-0000-0000-000000000001', 0, 20, 0);
select public.putt_stroke('77777777-0000-0000-0000-000000000001', -0.53, 57, 0);
reset role;

-- ── The end: by the board ──

update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '25 hours' where id = '77777777-0000-0000-0000-000000000001';
select public.settle_challenge_score('77777777-0000-0000-0000-000000000001');
select is((select score_points from public.activity_events where challenge_id = '77777777-0000-0000-0000-000000000001' and user_id = :'bob'), 35,
  'Bob, 1 for the hole: the winner''s 35');
select is((select score_points from public.activity_events where challenge_id = '77777777-0000-0000-0000-000000000001' and user_id = :'ann'), 25, 'Ann second: 25');
select is((select array[place, place_bones, ace_bones] from public.putt_players where challenge_id = '77777777-0000-0000-0000-000000000001' and user_id = :'bob'),
  array[1, 0, 0], 'Places kept, no Bones prizes');

-- ── A community challenge ──

update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cat_putts' where id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select public.confirm_community_age();
select id as comm from public.publish_community_challenge('Mini Golf Club', 'Eighteen holes, three a day.', 'puttputt', 7, now(), now() + interval '3 days') \gset
reset role;
select ok(exists (select 1 from public.putt_games where challenge_id = :'comm'), 'A community Putt-Putt, set up');
select ok(exists (select 1 from public.putt_players where challenge_id = :'comm' and user_id = :'cat'), '... with its creator in');
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.putt_state(:'comm', 0) ->> 'open_today')::int, 1, '... and the first hole open');
reset role;

select * from finish();
