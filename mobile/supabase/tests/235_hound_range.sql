-- 0365: Hound Range. The flight and the targets, a Global set up by an
-- admin, the bucket from Move points, Power and Steady, the four games, the
-- golden ball, the sponsor's target, bays, a friends' game and a community
-- one, the end, and Admin.
select plan(45);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select public.soccer_today(:'ann') as today \gset

-- ── The range ──

select is(jsonb_array_length(public.range_targets()), 7, 'Seven targets');
select is((select w.target from public.range_where(150, 13) w), 150, 'The middle of the 150 is in it');
select is((select w.ring from public.range_where(150, 13) w), 'bull', '... in its bull');
select is((select w.ring from public.range_where(150, 21) w), 'outer', '8 yards off: the outer ring');
select ok(not exists (select 1 from public.range_where(140, 30)), 'Off every target: nothing');
select is((public.range_fly('iron', 0, 120, 0, 0, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'd')::numeric, 120.0,
  'No wobble, no wind, dead centre: it stops where you aimed');
select ok((public.range_fly('iron', 0, 120, 60, 0, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'd')::numeric < 110,
  'Late off the green: it comes up short');
select ok((public.range_fly('iron', 0, 120, 60, 0, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'x')::numeric > 5, '... and pushes right');
select ok((public.range_fly('iron', 0, 120, -60, 0, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'x')::numeric < -5, 'Early hooks left');
select is((public.range_fly('driver', 0, 230, 0, 0, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'yards')::int, 210, 'The Driver tops out at 210');
select is((public.range_fly('driver', 0, 230, 0, 0, 0, 0, true, false, 10, '{"x":0,"y":0}') ->> 'yards')::int, 220, '... 220 with Power');
select ok(abs((public.range_fly('iron', 0, 120, 0, 1, 0, 0, false, true, 10, '{"x":0,"y":0}') ->> 'x')::numeric)
        < abs((public.range_fly('iron', 0, 120, 0, 1, 0, 0, false, false, 10, '{"x":0,"y":0}') ->> 'x')::numeric), 'Steady wobbles less across');
select ok((public.range_fly('iron', 0, 120, 0, 0, 0, 0, false, false, 10, '{"x":8,"y":0}') ->> 'x')::numeric > 3, 'The wind carries it');
select is(public.range_game_of(array['points', 'around', 'lit', 'long'], 6), 'around', 'The games take turns, day by day');

-- ── Publishing and setting up a Global ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short range', 'range', 2, now(), now() + interval '1 day')$q$,
  'Hound Range runs 3 to 30 days.', 'Hound Range runs at least 3 days');
select public.publish_global_challenge('Range Week', 'range', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Hound Range isn''t set up yet.', 'Nobody joins before it''s set up');
select throws_ok(format($q$select public.range_setup_global(%L)$q$, :'g'), 'Only an admin can set up Hound Range.', 'Only an admin sets it up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.range_setup_global(%L, null, array['points'])$q$, :'g'), 'The admin sets it up, Target Points every day');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'Hound Range counts Move points');
select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's bucket ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.range_state(:'g', 3200) as st \gset
reset role;
select is((:'st'::jsonb) -> 'bucket' ->> 'balls', '10', '3,200 Move points: 6 free and 4 more');
select is((:'st'::jsonb) -> 'bucket' ->> 'next_at', '4500', '... 2 more at 4,500');
select is((:'st'::jsonb) ->> 'game', 'points', 'Today: Target Points');
select is((:'st'::jsonb) -> 'perks' ->> 'power', 'false', 'No strength today: no Power');

select tests.sign_in(:'ann');
set local role authenticated;
select public.range_hit(:'g', 'wedge', 0, 25, 0) as h1 \gset
reset role;
select is((:'h1'::jsonb) -> 'flight' ->> 'd',
  (public.range_fly('wedge', 0, 25, 0, public.range_noise(:'g', :'ann', :'today', 1, 1)::float8, public.range_noise(:'g', :'ann', :'today', 1, 2)::float8,
                    public.range_noise(:'g', :'ann', :'today', 1, 3)::float8, false, false, 10, public.range_wind(:'g', :'today')) ->> 'd'),
  'The server flies it with this ball''s wobble and the day''s wind');
select is(((:'h1'::jsonb) ->> 'coins')::int, ((:'h1'::jsonb) ->> 'points')::int / 10, 'A Global: a Paw Coin for every 10 points');

-- Fill the bucket: then no more till more Move points.
select tests.sign_in(:'ann');
select count(public.range_hit(:'g', 'iron', 4, 150, 0)) as n9 from generate_series(2, 10) i \gset
select is((select balls from public.range_players where challenge_id = :'g' and user_id = :'ann'), 10, 'Ten balls hit');
select is((select count(*)::int from public.range_balls where challenge_id = :'g' and user_id = :'ann' and golden), 1, 'One of them golden');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.range_hit(%L, 'iron', 0, 100, 0)$q$, :'g'),
  'That''s your bucket for now: 2 more balls at 4,500 Move points.', 'A full bucket waits for Move points');
reset role;
select is((select total from public.range_players where challenge_id = :'g' and user_id = :'ann'),
  (select sum(points)::int from public.range_balls where challenge_id = :'g' and user_id = :'ann'), 'The total is the balls added');

-- ── The sponsor's target ──

insert into public.sponsor_campaigns (surface, name, link_url, starts_at, ends_at, placements, range_target)
  values ('range', 'Trailmix', 'https://example.com', now() - interval '1 hour', now() + interval '1 day', array['target', 'golden'], 25)
  returning id as sp \gset
select tests.sign_in(:'bob');
set local role authenticated;
select public.range_state(:'g', 0) as bst \gset
select public.range_hit(:'g', 'wedge', -13, 25, 0) as b1 \gset
reset role;
select is((:'bst'::jsonb) ->> 'sponsor_target', '25', 'The sponsor''s target is 25 yards');
select ok(((:'b1'::jsonb) ->> 'target')::int is distinct from 25 or (:'b1'::jsonb ->> 'sponsor')::boolean, 'A ball in it is a sponsor hit');
select is((select count(*)::int from public.range_balls where sponsor_id = :'sp'), 1, 'Bob''s ball is counted for the sponsor');

-- ── Bays ──

insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select tests.sign_in(:'ann');
set local role authenticated;
select (public.range_bay_create(:'g', 'Bay 7') ->> 'id') as bay \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.range_state(:'g') -> 'friend_bays'), 1, 'Bob sees his friend''s bay');
select is(jsonb_array_length(public.range_bay_join(:'bay') -> 'members'), 2, '... and joins it');
select public.range_board(:'g', 'bays') as bb \gset
reset role;
select is((:'bb'::jsonb -> 'bays' -> 0 ->> 'score')::int,
  (select sum(total)::int from public.range_players where challenge_id = :'g'), 'The Bays board adds the members');
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format($q$select public.range_bay_join(%L)$q$, :'bay'), 'Join Hound Range first.', 'Only players join a bay');
reset role;

-- ── A friends' game, Around the Range ──

select tests.sign_in(:'cat');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000001', 'Range night', 'range', :'cat', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000001', :'cat');
select lives_ok($q$select public.range_setup('79797979-0000-0000-0000-000000000001', array['around'])$q$, 'The creator picks Around the Range');
select public.range_hit('79797979-0000-0000-0000-000000000001', 'wedge', -13, 25, 0) as c1 \gset
select public.range_state('79797979-0000-0000-0000-000000000001') as cst \gset
reset role;
select is((select prizes from public.range_games where challenge_id = '79797979-0000-0000-0000-000000000001'),
  '{"places":[0,0,0],"top10":0}'::jsonb, 'Set up as it''s made, with no prizes');
select is(((:'c1'::jsonb) ->> 'coins')::int, 0, 'No Paw Coins in a friends'' game');
select is((:'cst'::jsonb) ->> 'around_next',
  case when (:'c1'::jsonb ->> 'target')::int = 25 then '50' else '25' end, 'Around the Range moves on after a hit on the one you''re on');

insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000001', :'bob');
update public.challenges set starts_at = now() - interval '4 days', ends_at = now() - interval '25 hours' where id = '79797979-0000-0000-0000-000000000001';
select public.settle_challenge_score('79797979-0000-0000-0000-000000000001');
select is((select kind from public.activity_events where challenge_id = '79797979-0000-0000-0000-000000000001' and user_id = :'cat'),
  'range_result', 'The end ranks it by its board');

-- ── A community challenge ──

update public.profiles set xp_total = 350, created_at = now() - interval '30 days', username = 'cat_ranges' where id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select public.confirm_community_age();
select id as comm from public.publish_community_challenge('Range Club', 'A bucket a day.', 'range', 7, now(), now() + interval '3 days') \gset
reset role;
select ok(exists (select 1 from public.range_players where challenge_id = :'comm' and user_id = :'cat'), 'A community Hound Range, with its creator in');

-- ── Admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_range_overview() ->> 'balls_7d')::int >= 12, 'Admin sees the balls');
select is((public.admin_set_range_config('{"free_balls": 8}') ->> 'free_balls')::int, 8, 'Admin sets the free balls');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_range_overview()', 'not authorized', 'Only admins');
reset role;

select * from finish();
