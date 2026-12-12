-- 0387: the ten Global-only games as club games. Each is set up as it's
-- made (its games row, every prize 0, Move points on), a second member joins
-- through the club, a turn plays, and it settles by its board (35 / 25 / 15,
-- 5 for playing, 0 for not) with no Bones prizes. The Title Bout runs 7
-- days and keeps the belt for Globals; Daily Doors has nothing behind a club
-- game's doors; Pack Wars starts with two packs and opens more as it grows.
-- Globals and plain friends' games still need an admin's setup.
select plan(58);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cal');
select public.soccer_today(:'ann') as today \gset
update public.profiles set xp_total = 100000, created_at = now() - interval '30 days', username = 'ann_clubs' where id = :'ann';
insert into public.community_age_ok (user_id) values (:'ann'), (:'bob'), (:'cal');
update public.profiles set username = 'bob_clubs' where id = :'bob';
update public.profiles set username = 'cal_clubs' where id = :'cal';

select tests.sign_in(:'ann');
set local role authenticated;
select (public.create_club('Game Hounds', 'sports', null, null, null, true, array['threept', 'breakaway']) ->> 'id') as club \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_club(:'club');
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select public.join_club(:'club');
reset role;

-- club_start_game allows one a minute: each test game is made "earlier".
create or replace function tests.cg_start(p_user uuid, p_club uuid, p_kind text, p_days int, p_today date)
returns uuid
language plpgsql
as $$
declare
  v uuid;
begin
  update public.challenges set created_at = created_at - interval '2 minutes' where club_id = p_club;
  perform tests.sign_in(p_user);
  set local role authenticated;
  v := public.club_start_game(p_club, p_kind, 'Club ' || p_kind, p_days, now() - interval '1 hour', p_today);
  reset role;
  return v;
end;
$$;

create or replace function tests.cg_join(p_user uuid, p_club uuid, p_challenge uuid)
returns void
language plpgsql
as $$
begin
  perform tests.sign_in(p_user);
  set local role authenticated;
  perform public.join_club_challenge(p_club, p_challenge);
  reset role;
end;
$$;

-- Over: ended a day ago, so settle_challenge_score's grace has passed.
create or replace function tests.cg_end(p_challenge uuid)
returns void
language sql
as $$
  delete from public.activity_events where challenge_id is not null;
  update public.challenges set starts_at = now() - make_interval(days => duration_days + 1), ends_at = now() - interval '25 hours',
                               join_closes_at = now() - interval '2 days'
    where id = p_challenge;
  select public.settle_challenge_score(p_challenge);
$$;

create or replace function tests.cg_scores(p_challenge uuid, p_users uuid[])
returns int[]
language sql
as $$
  select array_agg(coalesce((select sum(a.score_points)::int from public.activity_events a
                             where a.challenge_id = p_challenge and a.user_id = u and a.kind like '%\_result'), -1) order by k)
  from unnest(p_users) with ordinality z(u, k);
$$;

-- ── The 3-Point Contest ──

select tests.cg_start(:'ann', :'club', 'threept', 5, :'today') as tp \gset
select is((select array[is_global::text, (club_id = :'club')::text, counts] from public.challenges where id = :'tp'),
  array['false', 'true', 'move'], 'A club game: not a Global, the club''s, on Move points');
select is((select prizes from public.threept_games where challenge_id = :'tp'), '{"places":[0,0,0],"top10":0}'::jsonb,
  'Set up as it''s made, with no prizes');
select tests.cg_join(:'bob', :'club', :'tp');
select is((select count(*)::int from public.threept_players where challenge_id = :'tp'), 2, 'A second member joins through the club');
select tests.sign_in(:'bob');
set local role authenticated;
select public.threept_state(:'tp', 0) as tst \gset
select ok(exists (select 1 from public.threept_games where challenge_id = :'tp'), 'A player can read its settings');
reset role;
select is(array[(:'tst'::jsonb) ->> 'joined', (:'tst'::jsonb) ->> 'can_play', (:'tst'::jsonb) -> 'prizes' ->> 'top10'],
  array['true', 'true', '0'], 'Its state: in, playable, prizes 0');
update public.threept_players set rounds = 1, total = 20, best_round = 20 where challenge_id = :'tp' and user_id = :'ann';
update public.threept_players set rounds = 1, total = 12, best_round = 12 where challenge_id = :'tp' and user_id = :'bob';
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select tests.cg_end(:'tp');
select is(tests.cg_scores(:'tp', array[:'ann', :'bob']::uuid[]), array[35, 25], 'Settled by the board: 35, 25');
select is((select array_agg(array[place, place_bones] order by place) from public.threept_players where challenge_id = :'tp'),
  array[array[1, 0], array[2, 0]], 'Places, and no Bones prizes');
select is((select bones_balance from public.profiles where id = :'ann') - :ann_before, 5, 'Ann gets settling''s 5 Bones, nothing more');
select ok(not exists (select 1 from public.activity_events where challenge_id = :'tp' and kind = 'global_place'), 'No Global prizes');
select is((select places_paid_at from public.challenges where id = :'tp'), null, '... pay_global_places never pays it');

-- ── Breakaway: a run ──

select tests.cg_start(:'ann', :'club', 'breakaway', 3, :'today') as bk \gset
select is((select prizes from public.breakaway_games where challenge_id = :'bk'), '{"places":[0,0,0],"top10":0,"td":0}'::jsonb,
  'Breakaway: set up, no prizes, no touchdown Bones');
select tests.cg_join(:'bob', :'club', :'bk');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.breakaway_state(:'bk', 0) -> 'prizes' -> 'places'), '[0,0,0]'::jsonb, 'Its state''s prizes are 0');
select lives_ok(format($q$select public.breakaway_run(%L, '[]')$q$, :'bk'), 'Ann runs');
reset role;
update public.breakaway_players set tds = 2 where challenge_id = :'bk' and user_id = :'ann';
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select tests.cg_end(:'bk');
select is(tests.cg_scores(:'bk', array[:'ann', :'bob']::uuid[]), array[35, 0], 'Settled: Ann ran (35), Bob never did (0)');
select is((select array[place, place_bones, td_bones] from public.breakaway_players where challenge_id = :'bk' and user_id = :'ann'),
  array[1, 0, 0], 'Places, no touchdown Bones');
select is((select bones_balance from public.profiles where id = :'ann') - :ann_before, 5, '... only settling''s 5');

-- ── The Shootout: a kick ──

select tests.cg_start(:'ann', :'club', 'shootout', 4, :'today') as so \gset
select is((select prizes from public.shootout_games where challenge_id = :'so'),
  '{"places":[0,0,0],"top10":0,"streak":0,"fifteen":0}'::jsonb, 'The Shootout: set up, no prizes');
select tests.cg_join(:'bob', :'club', :'so');
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values (:'so', :'ann', :'today', 9000);
select tests.sign_in(:'ann');
set local role authenticated;
select ok(public.shootout_kick(:'so', 0, 62) ->> 'result' is not null, 'Ann kicks');
reset role;
select tests.cg_end(:'so');
select is(tests.cg_scores(:'so', array[:'ann', :'bob']::uuid[]), array[35, 0], 'Settled by the board');
select is((select place_bones + streak_bones + fifteen_bones from public.shootout_players where challenge_id = :'so' and user_id = :'ann'),
  0, '... no Bones prizes');

-- ── The rest, set up as they're made ──

select tests.cg_start(:'ann', :'club', 'nets', 3, :'today') as nt \gset
select is((select array[prizes::text, training::text] from public.nets_games where challenge_id = :'nt'),
  array['{"six": 0, "top10": 0, "places": [0, 0, 0]}', 'true'], 'Cricket Nets: set up, Training on, no prizes or six Bones');
select tests.cg_join(:'bob', :'club', :'nt');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.nets_state(:'nt', 0) ->> 'counts', 'move', 'Bob sees it, on Move points');
reset role;
select tests.cg_start(:'ann', :'club', 'bowling', 3, :'today') as ln \gset
select is((select prizes from public.lanes_games where challenge_id = :'ln'), '{"places":[0,0,0],"top10":0,"high_game":0}'::jsonb,
  'Kennel Lanes: set up, no prizes');
select tests.cg_join(:'bob', :'club', :'ln');
select is((select count(*)::int from public.lanes_players where challenge_id = :'ln'), 2, '... and joined');
select tests.cg_start(:'ann', :'club', 'football', 3, :'today') as fb \gset
select is((select array[prizes::text, events::text] from public.football_games where challenge_id = :'fb'),
  array['{"top10": 0, "places": [0, 0, 0], "longest_run": 0}', '["punt", "pass", "kick", "run"]'], 'Punt, Pass & Kick: every event, no prizes');
select tests.cg_join(:'bob', :'club', :'fb');
select is((select count(*)::int from public.football_players where challenge_id = :'fb'), 2, '... and joined');
select tests.cg_start(:'ann', :'club', 'derby', 3, :'today') as db \gset
select ok((select prizes = '{"places":[0,0,0],"top10":0,"longest":0,"ten_hr":0}'::jsonb and sign_bones = 0 and sign_cap = 0
           from public.derby_games where challenge_id = :'db'), 'The Derby: no prizes, no sign Bones');
select tests.cg_join(:'bob', :'club', :'db');
update public.derby_players set swings = 5, hrs = 3, longest_ft = 420 where challenge_id = :'db' and user_id = :'bob';
update public.derby_players set swings = 5, hrs = 1, longest_ft = 380 where challenge_id = :'db' and user_id = :'ann';
select tests.cg_end(:'db');
select is(tests.cg_scores(:'db', array[:'bob', :'ann']::uuid[]), array[35, 25], 'The Derby settles by its board');
select is((select sum(place_bones + longest_bones + ten_bones + sign_bones_paid)::int from public.derby_players where challenge_id = :'db'),
  0, '... no Bones prizes');

-- ── The Title Bout ──

update public.challenges set created_at = created_at - interval '2 minutes' where club_id = :'club';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.club_start_game(%L, 'titlebout', 'Belt night', 5, now(), null)$q$, :'club'),
  'The Title Bout runs 7 days.', 'A club Title Bout is a week');
reset role;
select tests.cg_start(:'ann', :'club', 'titlebout', 7, :'today') as tb \gset
select is((select array[prizes::text, pick_bones::text] from public.tb_games where challenge_id = :'tb'),
  array['{"top10": 0, "champion": 0, "most_kos": 0, "five_days": 0, "runner_up": 0}', '0'], 'Set up: no prizes, no pick Bones');
select tests.cg_join(:'bob', :'club', :'tb');
select tests.sign_in(:'ann');
set local role authenticated;
select public.tb_live(:'tb') as tl \gset
reset role;
select ok(exists (select 1 from public.tb_fights f where f.challenge_id = :'tb' and f.day = :'today'::date
                  and ((f.a = :'ann' and f.b = :'bob') or (f.a = :'bob' and f.b = :'ann'))), 'Two fighters: Ann and Bob fight each other');
select is(jsonb_path_query_first(:'tl'::jsonb, '$.**.prizes'), '{"top10": 0, "champion": 0, "most_kos": 0, "five_days": 0, "runner_up": 0}'::jsonb,
  'Its state''s prizes are 0');
-- The week, played: Ann ahead on the ladder after day 5, then the title.
update public.challenges set start_day = :'today'::date - 9 where id = :'tb';
update public.tb_players set pts = 6, wins = 3, days_fought = 5, landed = 40 where challenge_id = :'tb' and user_id = :'ann';
update public.tb_players set pts = 2, wins = 1, losses = 2, days_fought = 5, landed = 20 where challenge_id = :'tb' and user_id = :'bob';
-- Days 1-4 scored; tb_advance scores day 5, sets the title fight and plays days 6 and 7.
update public.tb_games set days_scored = 4 where challenge_id = :'tb';
select tests.cg_end(:'tb');
select is((select array[(winner = :'ann')::text, status] from public.tb_games where challenge_id = :'tb'), array['true', 'final'],
  'The week plays out: Ann, the higher seed, is champion');
select is(tests.cg_scores(:'tb', array[:'ann', :'bob']::uuid[]), array[35, 25], 'Settled: the champion 35, the runner-up 25');
select ok(not exists (select 1 from public.kennel_purchases where user_id = :'ann' and item_id = 'title_belt'),
  'A club champion doesn''t get the Global''s belt');
select is((select sum(place_bones + kos_bones + five_bones)::int from public.tb_players where challenge_id = :'tb'), 0, '... and no Bones prizes');

-- ── Daily Doors ──

select tests.cg_start(:'ann', :'club', 'doors', 1, :'today') as dr \gset
select tests.cg_join(:'bob', :'club', :'dr');
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.doors_open(:'dr', :'today') as ds \gset
reset role;
select is(array[(:'ds'::jsonb) ->> 'club', (:'ds'::jsonb) ->> 'bonusEvery', (:'ds'::jsonb) ->> 'finishBones', (:'ds'::jsonb) ->> 'opened'],
  array['true', '0', '0', '1'], 'Ann opens the door; the state says it''s a club game with no Bones');
select is((select array[bonus_bones::text, coalesce(prize_id, 'none')] from public.door_opens where challenge_id = :'dr' and user_id = :'ann'),
  array['0', 'none'], 'Nothing behind the last door: no Bones, no Doorbell Ring');
select ok(not exists (select 1 from public.cosmetic_purchases where user_id = :'ann' and item_id = 'frame_doorbell'), '... the Ring stays the Global''s');
select tests.cg_end(:'dr');
select is(tests.cg_scores(:'dr', array[:'ann', :'bob']::uuid[]), array[35, 0], 'Settled: Ann opened a door (35), Bob didn''t (0)');
select is((select bones_balance from public.profiles where id = :'ann') - :ann_before, 5, '... settling''s 5 Bones, no finishing Bones');

-- ── Pack Wars ──

update public.challenges set created_at = created_at - interval '2 minutes' where club_id = :'club';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.club_start_game(%L, 'packs', 'Short war', 5, now(), null)$q$, :'club'),
  'Pack Wars runs 7 to 30 days.', 'Pack Wars is still 7 to 30 days');
reset role;
select tests.cg_start(:'ann', :'club', 'packs', 7, :'today') as pw \gset
select tests.cg_join(:'bob', :'club', :'pw');
select tests.cg_join(:'cal', :'club', :'pw');
select is((select array_agg(distinct pack order by pack) from public.pack_members where challenge_id = :'pw'), array['goldens', 'wolves'],
  'Three players: two packs');
select is((select array_agg(coalesce(owner, '-') order by idx) from public.pack_territories where challenge_id = :'pw' and idx in (0, 5, 18, 23)),
  array['wolves', 'goldens', '-', '-'], 'Their two corners held, the others open ground');
select tests.sign_in(:'ann');
set local role authenticated;
select public.pack_state(:'pw', :'today') as pst \gset
reset role;
select is(array[(:'pst'::jsonb) ->> 'club', (:'pst'::jsonb) -> 'packs' ->> 0, (:'pst'::jsonb) -> 'packs' ->> 1,
                jsonb_array_length((:'pst'::jsonb) -> 'packs')::text, (:'pst'::jsonb) ->> 'winBones', (:'pst'::jsonb) ->> 'finishBones'],
  array['true', 'wolves', 'goldens', '2', '0', '0'], 'Its state: a club game, two packs in play, no Bones');
insert into public.challenge_participants (challenge_id, user_id)
  select :'pw', tests.new_user('Pup' || g) from generate_series(1, 5) g;
select is((select array[count(*) filter (where pack = 'collies'), count(*) filter (where pack = 'beagles')]::int[] from public.pack_members where challenge_id = :'pw'),
  array[1, 0], 'The 8th player opens a third pack');
select is((select owner from public.pack_territories where challenge_id = :'pw' and idx = 18), 'collies', '... which takes its corner');
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($q$select public.pack_vote(%L, %L, -1)$q$, :'pw', :'today'), 'Ann''s pack holds');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select lives_ok(format($q$select public.pack_vote(%L, %L, -1)$q$, :'pw', :'today'), 'So does Bob''s');
reset role;
select pack as ann_pack from public.pack_members where challenge_id = :'pw' and user_id = :'ann' \gset
select pack as bob_pack from public.pack_members where challenge_id = :'pw' and user_id = :'bob' \gset
update public.pack_territories set owner = :'ann_pack' where challenge_id = :'pw' and idx in (1, 2, 6);
select tests.cg_end(:'pw');
select is(tests.cg_scores(:'pw', array[:'ann', :'bob', :'cal']::uuid[]), array[35, 25, 0],
  'Settled by the packs'' ground: Ann''s pack 35, Bob''s 25 (level 2nd), Cal never voted (0)');
select ok(not exists (select 1 from public.activity_events where challenge_id = :'pw' and bones_points > 5), 'No win or finishing Bones');

-- ── Globals and friends' games still need an admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('3-Point Week', 'threept', 7, now() - interval '1 hour', now() + interval '3 days') as gt \gset
select public.publish_global_challenge('Derby Week', 'derby', 7, now() - interval '1 hour', now() + interval '3 days') as gd \gset
reset role;
select ok(not exists (select 1 from public.threept_games where challenge_id = :'gt')
          and not exists (select 1 from public.derby_games where challenge_id = :'gd'), 'A Global isn''t set up as it''s made');
select tests.sign_in(:'cal');
set local role authenticated;
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'gt'), 'This 3-Point Contest isn''t set up yet.',
  'Nobody joins a Global before the admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'gd'), 'This Derby isn''t set up yet.', '... the Derby too');
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('25300000-0000-0000-0000-000000000001', 'Friends threes', 'threept', :'cal', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
reset role;
select ok(not exists (select 1 from public.threept_games where challenge_id = '25300000-0000-0000-0000-000000000001'),
  'A friends'' game outside a club isn''t set up either');
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.threept_setup_global(%L)$q$, :'gt'), 'The admin sets the Global up as before');
reset role;
select is((select prizes from public.threept_games where challenge_id = :'gt'), '{"places":[500,300,200],"top10":100}'::jsonb,
  '... with its prizes');

select * from finish();
