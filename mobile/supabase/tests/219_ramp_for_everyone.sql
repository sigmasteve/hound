-- 0345: Ramp Roll for everyone. A friends' game made in Create is set up as
-- it's made (no prizes, Move points on), its balls pay no Paw Coins (a
-- Global's do), community challenges take it, the end ranks it by its
-- board, and a ball past the board's edge bounces off the side wall.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset

-- ── The side walls ──

select is((public.ramp_land(100, 26, 0, 0, false) ->> 'ring')::int, 10, 'A ball past the right edge bounces back into the 10');
select is((public.ramp_land(100, 26, 0, 0, false) ->> 'wall')::int, 1, '... off the right wall');
select is((public.ramp_land(100, 26, 0, 0, false) ->> 'u')::numeric, 0.710, '... mirrored about the wall');
select is((public.ramp_land(-100, 26, 0, 0, false) ->> 'wall')::int, -1, 'The left wall too');
select is((public.ramp_land(0, 55, 0, 0, false) ->> 'wall')::int, 0, 'Down the middle touches no wall');

-- ── A friends' game, made the way the app makes one ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('78787878-0000-0000-0000-000000000001', 'Arcade night', 'ramproll', :'ann', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('78787878-0000-0000-0000-000000000001', :'ann');
reset role;
select is((select prizes from public.ramp_games where challenge_id = '78787878-0000-0000-0000-000000000001'),
  '{"places":[0,0,0],"top10":0,"high_game":0}'::jsonb, 'Set up as it''s made, with no prizes');
select is((select counts from public.challenges where id = '78787878-0000-0000-0000-000000000001'), 'move', '... and Move points on');
select ok(exists (select 1 from public.ramp_players where challenge_id = '78787878-0000-0000-0000-000000000001' and user_id = :'ann'), 'The creator is in');

-- Bob joins (an accepted invite) and rolls into the big 10 or better; Ann's is too soft.
insert into public.challenge_participants (challenge_id, user_id) values ('78787878-0000-0000-0000-000000000001', :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select (public.ramp_roll('78787878-0000-0000-0000-000000000001', 0, 26)) as bobs \gset
reset role;
select ok((:'bobs'::jsonb ->> 'points')::int > 0 and (:'bobs'::jsonb ->> 'coins')::int = 0, 'Bob scores, and no Paw Coins in a friends'' game');
select tests.sign_in(:'ann');
set local role authenticated;
select public.ramp_roll('78787878-0000-0000-0000-000000000001', 0, 10);
reset role;

-- ── The end: by the board ──

update public.challenges set starts_at = now() - interval '4 days', ends_at = now() - interval '25 hours' where id = '78787878-0000-0000-0000-000000000001';
select public.settle_challenge_score('78787878-0000-0000-0000-000000000001');
select is((select score_points from public.activity_events where challenge_id = '78787878-0000-0000-0000-000000000001' and user_id = :'bob'), 35,
  'Bob first: the winner''s 35');
select is((select score_points from public.activity_events where challenge_id = '78787878-0000-0000-0000-000000000001' and user_id = :'ann'), 25, 'Ann, who rolled, second: 25');
select is((select array[place, place_bones, high_bones] from public.ramp_players where challenge_id = '78787878-0000-0000-0000-000000000001' and user_id = :'bob'),
  array[1, 0, 0], 'Places kept, no Bones prizes');

-- ── A community challenge ──

update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cat_rolls' where id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select public.confirm_community_age();
select id as comm from public.publish_community_challenge('Arcade Club', 'Nine balls a game.', 'ramproll', 7, now(), now() + interval '3 days') \gset
reset role;
select ok(exists (select 1 from public.ramp_games where challenge_id = :'comm'), 'A community Ramp Roll, set up');
select ok(exists (select 1 from public.ramp_players where challenge_id = :'comm' and user_id = :'cat'), '... with its creator in');

select * from finish();
