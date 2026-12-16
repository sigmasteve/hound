-- 0417: Hound Craps, a Global and "Just me": a craps table betting the
-- game's own chips (a free stack and Move points). The bets resolved on the
-- server (a come-out 7, a point and its odds, a seven-out, the field, come
-- bets moving, place bets off on a come-out, hardways, the don'ts and the
-- props), the limits (levels, table_max, the odds), Move-point chips, the
-- rebuy, 'day' mode banking the net and 'week' mode's top-up, Second wind
-- and High roller, the board, a Global paying Bones and Paw Coins to the
-- top 10, a "Just me" game settling, and Admin (admins only).
select plan(132);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Dan') as dan \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cal', :'dan');
select public.soccer_today(:'ann') as today \gset

-- A roll with the dice given (the gap between rolls reset first: a test's
-- now() never moves).
create or replace function tests.cr(p_ch uuid, p_user uuid, p_d1 int, p_d2 int, p_bets jsonb default '[]', p_take jsonb default '[]')
returns jsonb
language plpgsql
security definer
as $$
begin
  update public.craps_players set last_roll_at = null where challenge_id = p_ch and user_id = p_user;
  return public.craps_roll_dice(p_d1, p_d2, p_ch, p_user, p_bets, p_take, '{"power":0.7,"angle":-0.2}');
end;
$$;
create or replace function tests.b(p_bet text, p_amt int)
returns jsonb
language sql
as $$ select jsonb_build_array(jsonb_build_object('bet', p_bet, 'amount', p_amt)); $$;
-- One result of a roll, by its bet.
create or replace function tests.res(p_roll jsonb, p_bet text)
returns jsonb
language sql
as $$ select r - 'bet' from jsonb_array_elements(p_roll -> 'results') r where r ->> 'bet' = p_bet; $$;

-- ── The bets, resolved (pure) ──

select is(public.craps_resolve('{"pass":10}', null, 4, 3) -> 'results',
  '[{"bet":"pass","stake":10,"outcome":"win","profit":10,"to":null}]'::jsonb, 'Come-out 7: the pass wins 1:1');
select is(array[public.craps_resolve('{"pass":10}', null, 1, 2) -> 'results' -> 0 ->> 'outcome',
                public.craps_resolve('{"pass":10}', null, 6, 6) -> 'results' -> 0 ->> 'outcome',
                public.craps_resolve('{"pass":10}', null, 5, 6) -> 'results' -> 0 ->> 'outcome'],
  array['lose', 'lose', 'win'], 'Come-out 3 and 12 lose, 11 wins');
select is(public.craps_resolve('{"pass":10}', null, 3, 2) - 'results' - 'spots',
  '{"back":0,"won":0,"lost":0,"point":5,"seven_out":false,"second_wind_used":false}'::jsonb, 'Any other number is the point');
select is(array[public.craps_resolve('{"pass_odds":10}', 4, 1, 3) ->> 'won', public.craps_resolve('{"pass_odds":10}', 5, 1, 4) ->> 'won',
                public.craps_resolve('{"pass_odds":10}', 6, 1, 5) ->> 'won', public.craps_resolve('{"pass_odds":10}', 10, 5, 5) ->> 'won'],
  array['20', '15', '12', '20'], 'Pass odds: 4/10 2:1, 5/9 3:2, 6/8 6:5 (floored)');
select is(array[public.craps_resolve('{"dont_odds":20}', 4, 3, 4) ->> 'won', public.craps_resolve('{"dont_odds":9}', 5, 3, 4) ->> 'won',
                public.craps_resolve('{"dont_odds":12}', 8, 3, 4) ->> 'won'],
  array['10', '6', '10'], 'Don''t odds: 4/10 1:2, 5/9 2:3, 6/8 5:6');
select is(array[public.craps_resolve('{"field":10}', null, 1, 1) ->> 'won', public.craps_resolve('{"field":10}', null, 6, 6) ->> 'won',
                public.craps_resolve('{"field":10}', null, 5, 4) ->> 'won', public.craps_resolve('{"field":10}', 6, 3, 4) ->> 'lost'],
  array['20', '30', '10', '10'], 'The field: 2 pays 2:1, 12 3:1, 9 1:1, 7 loses');
select is(public.craps_resolve('{"dontpass":10}', null, 6, 6) -> 'results',
  '[{"bet":"dontpass","stake":10,"outcome":"push","profit":0,"to":null}]'::jsonb, 'Don''t pass: 12 is a push (the stake back)');
select is(array[public.craps_resolve('{"dontpass":10}', null, 1, 1) -> 'results' -> 0 ->> 'outcome',
                public.craps_resolve('{"dontpass":10}', null, 5, 6) -> 'results' -> 0 ->> 'outcome',
                public.craps_resolve('{"dontpass":10}', 8, 5, 2) -> 'results' -> 0 ->> 'outcome',
                public.craps_resolve('{"dontpass":10}', 8, 5, 3) -> 'results' -> 0 ->> 'outcome'],
  array['win', 'lose', 'win', 'lose'], '... 2 wins, 11 loses; then 7 wins and the point loses');
select is(public.craps_resolve('{"any7":5,"anycraps":5,"yo":5,"aces":5,"boxcars":5}', null, 6, 5) - 'results' - 'spots',
  '{"back":80,"won":75,"lost":20,"point":null,"seven_out":false,"second_wind_used":false}'::jsonb, 'Yo pays 15:1, the other props lose');
select is(array[public.craps_resolve('{"aces":5}', null, 1, 1) ->> 'won', public.craps_resolve('{"boxcars":5}', null, 6, 6) ->> 'won',
                public.craps_resolve('{"any7":5}', 4, 2, 5) ->> 'won', public.craps_resolve('{"anycraps":5}', 4, 1, 2) ->> 'won'],
  array['150', '150', '20', '35'], 'Aces and boxcars 30:1, any 7 4:1, any craps 7:1');
select is(public.craps_resolve('{"place_5":10,"place_4":10}', 6, 2, 3) -> 'spots', '{"place_4":10,"place_5":10}'::jsonb,
  'A place bet stays up after it wins');
select is(array[public.craps_resolve('{"place_5":10}', 6, 2, 3) ->> 'won', public.craps_resolve('{"place_10":10}', 6, 4, 6) ->> 'won',
                public.craps_resolve('{"place_8":12}', 6, 4, 4) ->> 'won'],
  array['14', '18', '14'], '... 5/9 7:5, 4/10 9:5, 6/8 7:6');
select is(array[public.craps_resolve('{"hard_6":10}', 8, 3, 3) ->> 'won', public.craps_resolve('{"hard_4":10}', 8, 2, 2) ->> 'won',
                public.craps_resolve('{"hard_6":10}', 8, 4, 2) ->> 'lost'],
  array['90', '70', '10'], 'Hardways: 6/8 9:1, 4/10 7:1, easy loses');
select is(public.craps_resolve('{"dontcome":10}', 6, 2, 2) -> 'results',
  '[{"bet":"dontcome","stake":10,"outcome":"move","profit":0,"to":"dontcome_4"}]'::jsonb, 'A don''t come moves to its number');
select is(public.craps_resolve('{"dontcome_4":10,"come_4":10}', 6, 3, 4) ->> 'back', '20', '... and wins on a 7 (the come bet loses)');
select is(public.craps_resolve('{"pass":10,"pass_odds":20,"place_6":12}', 6, 3, 4, true) - 'spots',
  '{"results":[{"bet":"pass","stake":10,"outcome":"push","profit":0,"to":null},{"bet":"pass_odds","stake":20,"outcome":"push","profit":0,"to":null},{"bet":"place_6","stake":12,"outcome":"lose","profit":-12,"to":null}],"back":30,"won":0,"lost":12,"point":null,"seven_out":true,"second_wind_used":true}'::jsonb,
  'Second wind: a seven-out hands back the pass and its odds, nothing else');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Quick', 'craps', 2, now(), now() + interval '1 day')$q$,
  'Hound Craps runs 3 to 30 days.', 'Hound Craps runs at least 3 days');
select public.publish_global_challenge('Craps Week', 'craps', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
update public.challenges set start_day = :'today' where id = :'g';
select ok(not exists (select 1 from public.auto_join_candidates(:'dan') x where x.id = :'g'), 'Not offered to new users before it''s set up');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.craps_setup_global(%L)$q$, :'g'), 'Only an admin can set up Hound Craps.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Hound Craps isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.craps_setup_global(%L, '{"paw_places":[1,2]}')$q$, :'g'), 'Prizes need Paw Coins for 1st, 2nd and 3rd.', 'Three places of Paw Coins');
select lives_ok(format($q$select public.craps_setup_global(%L)$q$, :'g'), 'The admin sets it up');
select throws_ok(format($q$select public.craps_setup_global(%L)$q$, :'g'), 'This Hound Craps is already set up.', 'Once');
select is(public.craps_set_options(:'g', null, null, null, true), '{"chips_mode":"day","top_up":0,"bets":"unlock","training":true}'::jsonb,
  'The Global''s table: fresh chips each day, bets unlock');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'It counts Move points');
select ok((select public.move_counts_kind_ok(c) from public.challenges c where c.id = :'g'), '... a kind that can');
select is((select prizes from public.craps_games where challenge_id = :'g'),
  '{"places":[500,300,200],"top10":100,"paw_places":[1000,600,400],"paw_top10":200}'::jsonb, 'Bones and Paw Coins by place, Admin''s numbers');
select ok(exists (select 1 from public.auto_join_candidates(:'dan') x where x.id = :'g'), 'Offered to new users once it''s set up');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.craps_set_options(%L, 'week')$q$, :'g'), 'Only the game''s creator can set the table.', 'Only its maker sets the table');
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select is((select array[level, chips, given] from public.craps_players where challenge_id = :'g' and user_id = :'ann'), array[1, 500, 500],
  'Joining: level 1 (a first game) and the 500 stack');

-- ── Ann at the table ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_state(:'g') as st \gset
select is(array[(:'st'::jsonb) ->> 'joined', (:'st'::jsonb) ->> 'can_play', (:'st'::jsonb) ->> 'level', (:'st'::jsonb) ->> 'level_name',
                (:'st'::jsonb) ->> 'chips', (:'st'::jsonb) ->> 'on_table', (:'st'::jsonb) ->> 'point', (:'st'::jsonb) ->> 'training'],
  array['true', 'true', '1', 'Rookie', '500', '0', null, 'true'], 'The state: level 1, 500 chips, no point');
select is((:'st'::jsonb) -> 'unlocked', '["pass","pass_odds","place_6","place_8"]'::jsonb, 'A Rookie bets the Pass Line, its odds and Place 6 & 8 (0419)');
select is((:'st'::jsonb) -> 'limits', '{"table_min":5,"table_max":100,"odds_mult":3}'::jsonb, 'The limits');
select is(((:'st'::jsonb) -> 'config' ->> 'start_chips')::int, 500, '... and the numbers');
select ok(has_function_privilege('authenticated', 'public.craps_roll_dice(int, int, uuid, uuid, jsonb, jsonb, jsonb)', 'execute') is false,
  'Nobody picks their own dice');
reset role;

select tests.cr(:'g', :'ann', 4, 3, tests.b('pass', 10)) as r1 \gset
select is((:'r1'::jsonb) - 'table', '{"d1":4,"d2":3,"total":7,"point_before":null,"point":null,"results":[{"bet":"pass","stake":10,"outcome":"win","profit":10,"to":null}],"chips":510,"on_table":0,"net":10,"seven_out":false,"second_wind_used":false,"rolls_today":1,"streak":0}'::jsonb,
  'A come-out 7 pays the pass 1:1');
select tests.cr(:'g', :'ann', 3, 3, tests.b('pass', 10)) as r2 \gset
select is(array[(:'r2'::jsonb) ->> 'point', (:'r2'::jsonb) ->> 'results', (:'r2'::jsonb) ->> 'chips', (:'r2'::jsonb) ->> 'table'],
  array['6', '[]', '500', '{"pass": 10}'], 'A 6 on the come-out is the point');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('pass_odds', 35))$q$, :'g', :'ann'),
  'Odds go up to 3× your line bet.', 'Odds up to 3x the line bet');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('pass', 10))$q$, :'g', :'ann'),
  'Pass Line goes down before the come-out roll.', 'No pass bet with a point on');
select tests.cr(:'g', :'ann', 4, 2, tests.b('pass_odds', 30)) as r3 \gset
select is(array[tests.res(:'r3', 'pass'), tests.res(:'r3', 'pass_odds')],
  array['{"stake":10,"outcome":"win","profit":10,"to":null}'::jsonb, '{"stake":30,"outcome":"win","profit":36,"to":null}'::jsonb],
  'The point: the pass 1:1, its odds 6:5');
select is(array[(:'r3'::jsonb) ->> 'point', (:'r3'::jsonb) ->> 'chips', (:'r3'::jsonb) ->> 'net', (:'r3'::jsonb) ->> 'streak'],
  array[null, '556', '56', '1'], '... the point off, the chips paid');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('field', 10))$q$, :'g', :'ann'),
  'Field opens at level 2 (Regular).', 'A locked bet is refused');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('pass', 101))$q$, :'g', :'ann'),
  'The most on one bet is 100.', 'table_max');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('pass', 4))$q$, :'g', :'ann'),
  'The table minimum is 5.', 'table_min');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('pass_odds', 10))$q$, :'g', :'ann'),
  'Pass odds needs a point.', 'Odds need a point');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, '[{"bet":"pass","amount":60},{"bet":"pass","amount":500}]')$q$, :'g', :'ann'),
  'Not enough chips.', 'Only the chips in hand');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, '[{"bet":"pass","amount":7.5}]')$q$, :'g', :'ann'),
  'Bet whole chips.', 'Whole chips');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1)$q$, :'g', :'ann'), 'Put a bet down first.', 'A roll needs a bet');
select tests.cr(:'g', :'ann', 2, 2, tests.b('pass', 10)) as r4 \gset
select throws_ok(format($q$select public.craps_roll_dice(5, 2, %L, %L, '[]')$q$, :'g', :'ann'),
  'The dice are still rolling.', 'Not two rolls at once');
select tests.cr(:'g', :'ann', 5, 2) as r5 \gset
select is(array[(:'r5'::jsonb) ->> 'seven_out', (:'r5'::jsonb) ->> 'point_before', (:'r5'::jsonb) ->> 'point', (:'r5'::jsonb) ->> 'chips',
                (:'r5'::jsonb) ->> 'net', (:'r5'::jsonb) ->> 'second_wind_used'],
  array['true', '4', null, '546', '46', 'false'], 'Seven-out: the pass is lost');
select is(tests.res(:'r5', 'pass'), '{"stake":10,"outcome":"lose","profit":-10,"to":null}'::jsonb, '... a loss is minus the stake');

-- 'day' mode: a new day banks the net, returns what's on the table and
-- deals a fresh stack.
select tests.cr(:'g', :'ann', 3, 3, tests.b('pass', 10)) as r6 \gset
update public.craps_players set period = :'today'::date - 1 where challenge_id = :'g' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_state(:'g') as st2 \gset
select is(array[(:'st2'::jsonb) ->> 'chips', (:'st2'::jsonb) ->> 'on_table', (:'st2'::jsonb) ->> 'point', (:'st2'::jsonb) ->> 'net',
                (:'st2'::jsonb) ->> 'net_banked', (:'st2'::jsonb) ->> 'today_net', (:'st2'::jsonb) ->> 'given'],
  array['500', '0', null, '46', '46', '0', '500'], 'Fresh each day: yesterday''s +46 banked, a new 500 stack');
select is((:'st2'::jsonb) -> 'last_rolls', '[[3,3],[5,2],[2,2],[4,2],[3,3],[4,3]]'::jsonb, 'The last rolls, newest first');
select is(array[(:'st2'::jsonb) ->> 'rank', (:'st2'::jsonb) ->> 'played', (:'st2'::jsonb) ->> 'rolls'], array['1', '1', '6'], 'Ann leads');
reset role;
select is((select array_agg(source || ':' || amount order by id) from public.craps_grants where challenge_id = :'g' and user_id = :'ann'),
  array['stack:500', 'stack:500'], 'Every chip given is kept');

-- ── Bob: Move-point chips ──

select tests.sign_in(:'bob');
set local role authenticated;
select public.craps_state(:'g', 3200) as sb \gset
select is(array[(:'sb'::jsonb) ->> 'points', (:'sb'::jsonb) ->> 'chips', (:'sb'::jsonb) ->> 'given', (:'sb'::jsonb) ->> 'net',
                (:'sb'::jsonb) ->> 'mp_chips_today', (:'sb'::jsonb) ->> 'mp_next_at', (:'sb'::jsonb) ->> 'mp_to_next'],
  array['3200', '650', '650', '0', '150', '4000', '800'], '3,200 Move points: +150 chips, the next 50 at 4,000');
select is(array[public.craps_state(:'g', 3200) ->> 'chips', public.craps_state(:'g', 3200) ->> 'mp_chips_today'], array['650', '150'],
  '... once');
select is(array[public.craps_state(:'g', 20000) ->> 'chips', public.craps_state(:'g', 20000) ->> 'mp_chips_today',
                public.craps_state(:'g', 20000) ->> 'mp_next_at'],
  array['1000', '500', null], '... up to 500 a day');
select is((public.craps_state(:'g', 20000) ->> 'rebuys_left')::int, 20, 'A rebuy for each 1,000 Move points');
select public.craps_roll(:'g', tests.b('pass', 10), '[]', '{"power":0.5,"angle":0}') as rb \gset
select ok(((:'rb'::jsonb) ->> 'd1')::int between 1 and 6 and ((:'rb'::jsonb) ->> 'd2')::int between 1 and 6
          and ((:'rb'::jsonb) ->> 'total')::int = ((:'rb'::jsonb) ->> 'd1')::int + ((:'rb'::jsonb) ->> 'd2')::int, 'A real roll: two dice');
reset role;
select is((select flick from public.craps_rolls where user_id = :'bob'), '{"power":0.5,"angle":0}'::jsonb, '... the flick kept for the picture');

-- ── Cal: Second wind and High roller ──

insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min) values
  (:'cal', 'cr1', 'Traditional Strength Training', (:'today'::date + time '00:01') at time zone 'America/New_York', 'healthkit', 30),
  (:'cal', 'cr2', 'Cycling', (:'today'::date + time '00:40') at time zone 'America/New_York', 'healthkit', 30);
select tests.sign_in(:'cal');
set local role authenticated;
select public.craps_state(:'g') as sc \gset
select is((:'sc'::jsonb) -> 'perks', '{"second_wind":true,"second_wind_used":false,"high_roller":true}'::jsonb,
  'Cardio Move points: Second wind; strength: High roller');
select is((:'sc'::jsonb) -> 'limits', '{"table_min":5,"table_max":200,"odds_mult":5}'::jsonb, 'High roller: 200 a spot, odds to 5x');
reset role;
select ((:'sc'::jsonb) ->> 'chips')::int as cal0 \gset
select tests.cr(:'g', :'cal', 2, 2, tests.b('pass', 10)) as c1 \gset
select tests.cr(:'g', :'cal', 1, 2, tests.b('pass_odds', 50)) as c2 \gset
select is((:'c2'::jsonb) -> 'table', '{"pass":10,"pass_odds":50}'::jsonb, 'Odds 5x the line with High roller');
select tests.cr(:'g', :'cal', 5, 2) as c3 \gset
select is(array[(:'c3'::jsonb) ->> 'seven_out', (:'c3'::jsonb) ->> 'second_wind_used', tests.res(:'c3', 'pass') ->> 'outcome',
                tests.res(:'c3', 'pass_odds') ->> 'outcome', (:'c3'::jsonb) ->> 'chips'],
  array['true', 'true', 'push', 'push', :'cal0'], 'Second wind: the first seven-out hands the pass and odds back');
select tests.cr(:'g', :'cal', 2, 2, tests.b('pass', 10)) as c4 \gset
select tests.cr(:'g', :'cal', 6, 1) as c5 \gset
select is(array[(:'c5'::jsonb) ->> 'second_wind_used', tests.res(:'c5', 'pass') ->> 'outcome'], array['false', 'lose'],
  '... once a day');
select tests.cr(:'g', :'dan', 4, 3, tests.b('pass', 10)) as d1 \gset

-- ── Ann's own game ("Just me"), all bets open ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000001', 'My table', 'craps', :'ann', 3, now() - interval '1 hour', now() + interval '3 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000001', :'ann');
select '79797979-0000-0000-0000-000000000001' as j1 \gset
select is(public.craps_set_options(:'j1', null, null, 'any', null), '{"chips_mode":"day","top_up":0,"bets":"any","training":true}'::jsonb,
  'Its maker opens every bet');
select public.craps_state(:'j1') as sj \gset
select is(array[(:'sj'::jsonb) ->> 'is_global', (:'sj'::jsonb) ->> 'counts', (:'sj'::jsonb) ->> 'can_play', (:'sj'::jsonb) ->> 'level',
                (:'sj'::jsonb) ->> 'level_name', jsonb_array_length((:'sj'::jsonb) -> 'unlocked')::text],
  array['false', 'move', 'true', '5', 'Pit boss', '22'], 'Set up as it''s made, on Move points; ''any'' plays at level 5');
select is((:'sj'::jsonb) -> 'prizes', '{"places":[0,0,0],"top10":0,"paw_places":[0,0,0],"paw_top10":0}'::jsonb, '... with no prizes');
reset role;
select is((select level from public.craps_players where challenge_id = :'j1' and user_id = :'ann'), 2, 'Her second game: level 2 kept on the row');

select is(tests.res(tests.cr(:'j1', :'ann', 1, 1, tests.b('field', 5)), 'field'), '{"stake":5,"outcome":"win","profit":10,"to":null}'::jsonb,
  'The field: a 2 pays 2:1');
select is(tests.res(tests.cr(:'j1', :'ann', 6, 6, tests.b('field', 5)), 'field'), '{"stake":5,"outcome":"win","profit":15,"to":null}'::jsonb,
  '... a 12 pays 3:1');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, tests.b('come', 10))$q$, :'j1', :'ann'), 'Come needs a point.', 'Come bets need a point');
select tests.cr(:'j1', :'ann', 2, 2, tests.b('pass', 10)) as a1 \gset
select tests.cr(:'j1', :'ann', 4, 2, '[{"bet":"place_6","amount":12},{"bet":"hard_8","amount":5},{"bet":"come","amount":10}]') as a2 \gset
select is(array[tests.res(:'a2', 'come'), tests.res(:'a2', 'place_6')],
  array['{"stake":10,"outcome":"move","profit":0,"to":"come_6"}'::jsonb, '{"stake":12,"outcome":"win","profit":14,"to":"place_6"}'::jsonb],
  'A come bet moves to the 6; the place 6 wins 7:6 and stays up');
select is((:'a2'::jsonb) -> 'table', '{"pass":10,"come_6":10,"hard_8":5,"place_6":12}'::jsonb, '... the table after');
select tests.cr(:'j1', :'ann', 5, 3) as a3 \gset
select is((:'a3'::jsonb) -> 'results', '[{"bet":"hard_8","stake":5,"outcome":"lose","profit":-5,"to":null}]'::jsonb, 'An easy 8 loses the hard 8');
select tests.cr(:'j1', :'ann', 3, 3) as a4 \gset
select is(array[tests.res(:'a4', 'come_6'), tests.res(:'a4', 'place_6')],
  array['{"stake":10,"outcome":"win","profit":10,"to":null}'::jsonb, '{"stake":12,"outcome":"win","profit":14,"to":"place_6"}'::jsonb],
  'The 6 again: the come bet wins 1:1');
select is((:'a4'::jsonb) ->> 'streak', '3', 'Three rolls since the point, no 7');
select tests.cr(:'j1', :'ann', 2, 2) as a5 \gset
select is(array[(:'a5'::jsonb) ->> 'point', (:'a5'::jsonb) ->> 'streak', (:'a5'::jsonb) ->> 'table'], array[null, '4', '{"place_6": 12}'],
  'The point made: the place bet stays');
select tests.cr(:'j1', :'ann', 4, 2, tests.b('pass', 10)) as a6 \gset
select is(array[(:'a6'::jsonb) ->> 'results', (:'a6'::jsonb) ->> 'point', (:'a6'::jsonb) -> 'table' ->> 'place_6'], array['[]', '6', '12'],
  'Place 6 is off on a come-out roll: a 6 there pays nothing');
select throws_ok(format($q$select tests.cr(%L, %L, 1, 1, '[]', '["pass"]')$q$, :'j1', :'ann'), 'That bet can''t come down.',
  'The pass can''t come down');
select ((:'a6'::jsonb) ->> 'chips')::int as chips6 \gset
select tests.cr(:'j1', :'ann', 1, 1, '[]', '["place_6"]') as a7 \gset
select is(array[(:'a7'::jsonb) ->> 'table', (((:'a7'::jsonb) ->> 'chips')::int - :chips6)::text], array['{"pass": 10}', '12'],
  'A place bet comes down: the chips back');

-- ── Ann's third game: level 3, 'week' mode with a top-up, the rebuy ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000002', 'All week', 'craps', :'ann', 7, now() - interval '1 hour', now() + interval '7 days' - interval '1 hour');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000002', :'ann');
select '79797979-0000-0000-0000-000000000002' as j2 \gset
select is(public.craps_set_options(:'j2', 'week', 200), '{"chips_mode":"week","top_up":200,"bets":"unlock","training":true}'::jsonb,
  'Carry all week, topped up to 200 each morning');
select is(public.craps_state(:'j2') ->> 'level', '3', 'The third game: level 3');
select is(public.craps_state(:'j2') -> 'unlocked', '["pass","pass_odds","field","place_6","place_8","dontpass","dont_odds","come","dontcome"]'::jsonb,
  '... the Pro''s bets');
reset role;
select throws_ok(format($q$select tests.cr(%L, %L, 2, 2, tests.b('place_4', 10))$q$, :'j2', :'ann'),
  'Place 4 opens at level 4 (High roller).', 'Place 4 is for level 4');
select tests.cr(:'j2', :'ann', 4, 3, tests.b('pass', 10)) as w1 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.craps_set_options(%L, 'day')$q$, :'j2'), 'The dice have rolled: the table is set.',
  'Chips and bets are set once the dice roll');
select is(public.craps_set_options(:'j2', null, null, null, false) ->> 'training', 'false', '... training can still change');
reset role;
update public.craps_players set chips = 50, period = :'today'::date - 1 where challenge_id = :'j2' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_state(:'j2') as sw \gset
select is(array[(:'sw'::jsonb) ->> 'chips', (:'sw'::jsonb) ->> 'given', (:'sw'::jsonb) ->> 'net', (:'sw'::jsonb) ->> 'net_banked'],
  array['200', '650', '-450', '0'], 'A new morning: topped up to 200, the top-up counted as given, nothing banked');
reset role;
select is((select amount from public.craps_grants where challenge_id = :'j2' and source = 'topup'), 150, '... 150 chips');
update public.craps_players set chips = 3 where challenge_id = :'j2' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.craps_rebuy(%L)$q$, :'j2'), 'No rebuys left today: each 1,000 Move points is one.',
  'Out of chips with no Move points: no rebuy');
select is(public.craps_state(:'j2', 2500) ->> 'chips', '103', '2,500 Move points: +100 chips');
reset role;
update public.craps_players set chips = 3 where challenge_id = :'j2' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is(array[public.craps_state(:'j2') ->> 'out_of_chips', public.craps_state(:'j2') ->> 'can_rebuy', public.craps_state(:'j2') ->> 'rebuys_left'],
  array['true', 'true', '2'], 'Out of chips: two rebuys today');
select is(public.craps_rebuy(:'j2') - 'net', '{"chips":103,"added":100,"rebuys_today":1,"rebuys_left":1}'::jsonb, 'A rebuy: 100 chips');
select throws_ok(format($q$select public.craps_rebuy(%L)$q$, :'j2'), 'You still have chips to play.', 'Only when out');
reset role;
update public.craps_players set chips = 3 where challenge_id = :'j2' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.craps_rebuy(:'j2') ->> 'rebuys_left', '0', 'The second');
reset role;
update public.craps_players set chips = 3 where challenge_id = :'j2' and user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.craps_rebuy(%L)$q$, :'j2'), 'No rebuys left today: each 1,000 Move points is one.',
  'Each 1,000 once a day');
select is(public.craps_state(:'j2') ->> 'can_rebuy', 'false', '... and the state says so');
reset role;

-- ── Not started yet ──

select tests.sign_in(:'bob');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000003', 'Later', 'craps', :'bob', 3, now() + interval '2 days', now() + interval '5 days');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000003', :'bob');
select is(array[public.craps_state('79797979-0000-0000-0000-000000000003') ->> 'can_play',
                public.craps_state('79797979-0000-0000-0000-000000000003') ->> 'reason'],
  array['false', 'Hound Craps hasn''t started yet.'], 'Before it starts: no play');
select throws_ok($q$select public.craps_roll('79797979-0000-0000-0000-000000000003', tests.b('pass', 10))$q$,
  'Hound Craps hasn''t started yet.', '... no roll');
reset role;

-- ── The board ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_board(:'g', 'top') as bd \gset
select is(array[(:'bd'::jsonb) ->> 'status', (:'bd'::jsonb) ->> 'played', (:'bd'::jsonb) ->> 'field'], array['live', '4', '4'],
  'Four have rolled');
select is((select (r ->> 'user_id')::uuid from jsonb_array_elements((:'bd'::jsonb) -> 'rows') r where (r ->> 'pos') = '1'), :'ann'::uuid,
  'Ann leads on net');
select is(array[(:'bd'::jsonb) -> 'me' ->> 'pos', (:'bd'::jsonb) -> 'me' ->> 'net'], array['1', '46'], '... and "me"');
select is(jsonb_array_length(public.craps_board(:'g', 'friends') -> 'rows'), 1, 'Friends: only Ann');
select throws_ok(format($q$select public.craps_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
select is(jsonb_array_length(public.craps_state(:'g') -> 'board' -> 'top'), 4, 'The state has the top 10 ...');
select ok(jsonb_array_length(public.craps_state(:'g') -> 'board' -> 'around') between 1 and 5, '... and around me');
reset role;

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_craps_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
select throws_ok($q$select public.admin_set_craps_config('{"start_chips":1000}')$q$, 'not authorized', '... and so are its settings');
reset role;
select count(*) as all_rolls from public.craps_rolls \gset
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_craps_overview() as ov \gset
select is(array[(:'ov'::jsonb) ->> 'globals', (:'ov'::jsonb) ->> 'solos', (:'ov'::jsonb) ->> 'played_ever'], array['1', '3', '4'],
  'Admin counts the games and who rolled');
select is(((:'ov'::jsonb) ->> 'rolls_ever')::int, :all_rolls, '... every roll');
select is((select b - 'bet' - 'level' from jsonb_array_elements((:'ov'::jsonb) -> 'by_bet') b where b ->> 'bet' = 'come'),
  '{"placed":1,"chips":10,"win":1,"lose":0,"push":0,"won":10,"lost":0}'::jsonb, '... each bet placed and how it ended');
select is((:'ov'::jsonb) -> 'levels', '{"1":2,"2":1,"3":1,"4":0,"5":0}'::jsonb, '... the levels reached (each person''s highest)');
select is((:'ov'::jsonb) -> 'given' ->> 'rebuy', '200', '... chips given by source');
select is(array[(:'ov'::jsonb) ->> 'rebuys', (:'ov'::jsonb) ->> 'topups', (:'ov'::jsonb) -> 'perks' ->> 'second_wind_used'],
  array['2', '1', '1'], '... rebuys, top-ups and Second winds');
select is(((:'ov'::jsonb) ->> 'biggest_win')::int, 46, '... the biggest single roll');
select is(public.admin_set_craps_config('{"start_chips": 600}') ->> 'start_chips', '600', 'Admin sets the numbers');
select throws_ok($q$select public.admin_set_craps_config('{"paw_places":[1]}')$q$, 'Prizes need Paw Coins for 1st, 2nd and 3rd.', '... three places');
reset role;
select is((select array[table_min, table_max, odds_mult, mp_cap] from public.craps_config), array[5, 100, 3, 500], '... and leaves the rest');

-- ── The end of the Global: Bones and Paw Coins to the top 10 ──

update public.craps_players set net_banked = net_banked + (case user_id when :'ann'::uuid then 1000 when :'bob'::uuid then 500
                                                                        when :'cal'::uuid then 300 else 100 end) - net
  where challenge_id = :'g';
select bones_balance as bob_before from public.profiles where id = :'bob' \gset
update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '1 minute',
                             join_closes_at = now() - interval '2 days' where id = :'g';
select public.settle_challenge_score_core(:'g');
select is((select array_agg(score_points order by score_points desc) from public.activity_events where challenge_id = :'g' and kind = 'craps_result'),
  array[35, 25, 15, 5], 'Settling ranks it by net winnings');
select public.pay_global_places(:'g');
select is((select array_agg(array[place, place_bones, place_coins] order by place) from public.craps_players where challenge_id = :'g'),
  array[array[1, 500, 1000], array[2, 300, 600], array[3, 200, 400], array[4, 100, 200]], 'Bones and Paw Coins by place, 4th-10th too');
select is((select bones_balance from public.profiles where id = :'bob') - :bob_before, 300 + 5, 'Bob is paid 2nd''s 300 Bones (and settling''s 5)');
select is((select array[balance, earned] from public.paw_wallets where user_id = :'ann'), array[1000, 1000], 'Ann''s 1,000 Paw Coins in the wallet');
select is((select amount from public.paw_wallet_log where user_id = :'dan' and challenge_id = :'g'), 200, '... a line in the log');
select public.craps_pay(:'g');
select is((select balance from public.paw_wallets where user_id = :'ann'), 1000, 'Paid once');
select is((select array_agg(place order by place) from public.global_final_places(:'g')), array[1, 2, 3, 4], 'The Global''s final places');
select tests.sign_in(:'ann');
set local role authenticated;
select is(array[public.craps_board(:'g', 'top') ->> 'status', public.craps_board(:'g', 'top') -> 'my_prizes' ->> 'place_coins'],
  array['final', '1000'], 'The board, final, with Ann''s prizes');
select is(public.craps_state(:'g') ->> 'can_play', 'false', 'Over: no play');
select throws_ok(format($q$select public.craps_roll(%L, tests.b('pass', 10))$q$, :'g'), 'Hound Craps is over.', '... no roll');
reset role;

-- ── A "Just me" game settles ──

update public.challenges set starts_at = now() - interval '4 days', ends_at = now() - interval '25 hours' where id = :'j1';
select public.settle_challenge_score_core(:'j1');
select is((select score_points from public.activity_events where challenge_id = :'j1' and kind = 'craps_result'), 35, 'Just me: 35 for rolling first');
select is((select array[place, place_bones, place_coins] from public.craps_players where challenge_id = :'j1'), array[1, 0, 0],
  '... its place, and no Bones or Paw Coins');
select ok(not exists (select 1 from public.paw_wallet_log where challenge_id = :'j1'), '... nothing into the wallet');

select * from finish();
