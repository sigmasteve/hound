-- 0418: Hound Craps' friends' table. One shooter and one point for the
-- table; everyone bets between rolls (with or against the shooter); the
-- shooter's roll settles every seat; the dice pass on a seven-out, when the
-- shooter passes them, after the wait, and when the shooter leaves; a heater
-- is noted once a hand; six seats; a Global keeps its own tables; Admin
-- counts a roll once.
select plan(38);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cal');

-- A roll with the dice given (the shooter's gap reset: a test's now()
-- never moves).
create or replace function tests.tr(p_ch uuid, p_user uuid, p_d1 int, p_d2 int, p_bets jsonb default '[]')
returns jsonb
language plpgsql
security definer
as $$
begin
  update public.craps_players set last_roll_at = null where challenge_id = p_ch and user_id = p_user;
  return public.craps_roll_dice(p_d1, p_d2, p_ch, p_user, p_bets, '[]'::jsonb, null);
end;
$$;
create or replace function tests.b(p_bet text, p_amt int)
returns jsonb
language sql
as $$ select jsonb_build_array(jsonb_build_object('bet', p_bet, 'amount', p_amt)); $$;
create or replace function tests.chips(p_ch uuid, p_user uuid)
returns int
language sql
security definer
as $$ select chips from public.craps_players where challenge_id = p_ch and user_id = p_user; $$;

-- ── Ann's table, with Bob and Cal ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('79797979-0000-0000-0000-000000000418', 'Friday dice', 'craps', :'ann', 7, now() - interval '1 hour', now() + interval '7 days');
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000418', :'ann');
select public.craps_set_options('79797979-0000-0000-0000-000000000418', null, null, 'any', null);
reset role;
insert into public.challenge_participants (challenge_id, user_id) values ('79797979-0000-0000-0000-000000000418', :'bob'), ('79797979-0000-0000-0000-000000000418', :'cal');
select '79797979-0000-0000-0000-000000000418' as t \gset
-- Sat down in this order (one transaction's now() never moves).
update public.craps_players set created_at = now() - case user_id when :'ann'::uuid then interval '3 min'
  when :'bob'::uuid then interval '2 min' else interval '1 min' end where challenge_id = :'t';

select is((select shooter from public.craps_games where challenge_id = :'t'), :'ann'::uuid, 'The first to sit holds the dice');
select is((select array_agg(why order by id) from public.craps_passes where challenge_id = :'t'), array['first'], '... noted as the first');

select tests.sign_in(:'bob');
set local role authenticated;
select public.craps_state(:'t') as sb \gset
select is(array[(:'sb'::jsonb) #>> '{friends_table,shooter,user_id}', (:'sb'::jsonb) #>> '{friends_table,is_shooter}',
                (:'sb'::jsonb) #>> '{friends_table,seats_max}', jsonb_array_length((:'sb'::jsonb) #> '{friends_table,seats}')::text],
  array[:'ann', 'false', '6', '3'], 'Bob sees Ann shooting, three seats of six');
select throws_ok(format($f$ select public.craps_roll(%L, '[{"bet":"pass","amount":10}]') $f$, :'t'), 'P0001', 'Ann has the dice.', 'Only the shooter rolls');
select is(public.craps_bet(:'t', tests.b('pass', 10)) -> 'table', '{"pass":10}'::jsonb, 'Bob rides with Ann: Pass between rolls');
reset role;

select tests.sign_in(:'cal');
set local role authenticated;
select is(public.craps_bet(:'t', tests.b('dontpass', 20)) ->> 'chips', '480', 'Cal bets against: Don''t Pass');
reset role;

-- The come-out: a 5 is everyone's point.
select tests.tr(:'t', :'ann', 2, 3, tests.b('pass', 10)) as r1 \gset
select is(array[(:'r1'::jsonb) ->> 'point', (:'r1'::jsonb) ->> 'table_roll', jsonb_array_length((:'r1'::jsonb) -> 'seats')::text],
  array['5', '1', '3'], 'Ann''s roll sets the point and touches all three seats');
select is((select array_agg(point order by user_id) from public.craps_players where challenge_id = :'t'),
  array[5, 5, 5], 'Everyone''s point is the table''s');
select is((select count(*)::int from public.craps_rolls where challenge_id = :'t' and table_roll = 1), 3, 'A row a seat with chips down');
select is((select placed from public.craps_rolls where challenge_id = :'t' and table_roll = 1 and user_id = :'bob'), '{"pass":10}'::jsonb,
  'Bob''s bet from between rolls is on his row');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($f$ select public.craps_bet(%L, tests.b('pass', 10)) $f$, :'t'), 'P0001', 'Pass Line goes down before the come-out roll.',
  'The table''s point sets the timing');
select is(public.craps_bet(:'t', tests.b('pass_odds', 20)) -> 'table', '{"pass":10,"pass_odds":20}'::jsonb, 'Odds behind his Pass');
select public.craps_state(:'t') as sb2 \gset
select is(array[(:'sb2'::jsonb) ->> 'point', (:'sb2'::jsonb) #>> '{friends_table,seats,1,with}', (:'sb2'::jsonb) #>> '{friends_table,seats,2,against}'],
  array['5', '30', '20'], 'The seats show who''s riding with and against');
reset role;

-- The point made: Ann and Bob win, Cal loses.
select tests.tr(:'t', :'ann', 4, 1) as r2 \gset
select is(array[tests.chips(:'t', :'ann'), tests.chips(:'t', :'bob'), tests.chips(:'t', :'cal')], array[510, 540, 480],
  'One roll settles every seat: Pass 1:1, Bob''s odds 3:2, Cal''s Don''t lost');
select is((select array_agg(point) from public.craps_players where challenge_id = :'t'), array[null, null, null]::int[], 'A new come-out for all');

select tests.sign_in(:'bob');
set local role authenticated;
select public.craps_state(:'t') as sb3 \gset
select is(array[(:'sb3'::jsonb) #>> '{friends_table,last_roll,n}', (:'sb3'::jsonb) #>> '{friends_table,last_roll,total}',
                (:'sb3'::jsonb) #>> '{friends_table,last_roll,mine,won}', (:'sb3'::jsonb) #>> '{friends_table,last_roll,shooter}'],
  array['2', '5', '40', :'ann'], 'Bob''s state has the table''s last roll and what it won him');
select is((:'sb3'::jsonb) -> 'last_rolls', '[[4,1],[2,3]]'::jsonb, 'The history is the table''s');
reset role;

-- A seven-out: the dice go round to Bob.
select tests.tr(:'t', :'ann', 3, 3, tests.b('pass', 10)) as r3 \gset
select tests.tr(:'t', :'ann', 3, 4) as r4 \gset
select is(array[(:'r4'::jsonb) ->> 'seven_out', (:'r4'::jsonb) ->> 'dice_passed', (:'r4'::jsonb) ->> 'shooter'],
  array['true', 'true', :'bob'], 'A seven-out passes the dice to the next seat');
select is((select why from public.craps_passes where challenge_id = :'t' order by id desc limit 1), 'seven_out', '... noted');
select throws_ok(format($f$ select tests.tr(%L, %L, 1, 2, tests.b('pass', 10)) $f$, :'t', :'ann'), 'P0001', 'Bob has the dice.', 'Ann can''t roll now');
select throws_ok(format($f$ select tests.tr(%L, %L, 1, 2) $f$, :'t', :'bob'), 'P0001', 'Put a bet down first.', 'The shooter needs chips down');

-- Bob passes them on.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.craps_pass_dice(:'t') ->> 'shooter', :'cal', 'Bob passes the dice to Cal');
select throws_ok(format($f$ select public.craps_pass_dice(%L) $f$, :'t'), 'P0001', 'Only the shooter can pass the dice.', 'Only the shooter passes');
reset role;

-- Cal doesn't roll for the wait: anyone reading the table moves the dice on.
update public.craps_games set shooter_since = now() - interval '3 hours', last_roll_at = now() - interval '3 hours' where challenge_id = :'t';
select tests.sign_in(:'ann');
set local role authenticated;
select public.craps_state(:'t') as sa \gset
select is(array[(:'sa'::jsonb) #>> '{friends_table,shooter,user_id}', (:'sa'::jsonb) #>> '{friends_table,is_shooter}'],
  array[:'ann', 'true'], 'Two hours with no roll: the dice go to Ann');
reset role;
select is((select why from public.craps_passes where challenge_id = :'t' order by id desc limit 1), 'time', '... noted as time');
update public.craps_games set shooter_since = now() - interval '30 minutes' where challenge_id = :'t';
select is(public.craps_tables_tick_all() >= 1, true, 'The job looks at every live table');
select is((select shooter from public.craps_games where challenge_id = :'t'), :'ann'::uuid, '... and leaves a shooter inside the wait');

-- A heater: 8 rolls without a 7 after the point, noted once.
select tests.tr(:'t', :'ann', 2, 2, tests.b('pass', 10)) as h0 \gset
select tests.tr(:'t', :'ann', 3, 3) as h1 \gset
select tests.tr(:'t', :'ann', 3, 3) as h2 \gset
select tests.tr(:'t', :'ann', 3, 3) as h3 \gset
select tests.tr(:'t', :'ann', 3, 3) as h4 \gset
select tests.tr(:'t', :'ann', 3, 3) as h5 \gset
select tests.tr(:'t', :'ann', 3, 3) as h6 \gset
select tests.tr(:'t', :'ann', 3, 3) as h7 \gset
select is((select array[heaters, heater_at] from public.craps_games where challenge_id = :'t'), array[0, null]::int[], 'Seven rolls: no heater yet');
select tests.tr(:'t', :'ann', 3, 3) as h8 \gset
select tests.tr(:'t', :'ann', 5, 3) as h9 \gset
select is((select array[heaters, heater_at, streak] from public.craps_games where challenge_id = :'t'), array[1, 8, 9],
  'The eighth: a heater, noted once a hand');

-- The shooter leaves: the dice go to the first seat.
delete from public.challenge_participants where challenge_id = :'t' and user_id = :'ann';
select tests.sign_in(:'bob');
set local role authenticated;
select public.craps_state(:'t') as sb4 \gset
select is((:'sb4'::jsonb) #>> '{friends_table,shooter,user_id}', :'bob', 'A shooter who left passes the dice on');
reset role;

-- Six seats.
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Fay') as fay \gset
select tests.new_user('Gus') as gus \gset
insert into public.challenge_participants (challenge_id, user_id) values (:'t', :'ann'), (:'t', :'dee'), (:'t', :'eve'), (:'t', :'fay');
select is((select count(*)::int from public.challenge_participants where challenge_id = :'t'), 6, 'Six at the table');
select throws_ok(format($f$ insert into public.challenge_participants (challenge_id, user_id) values (%L, %L) $f$, :'t', :'gus'),
  'P0001', 'This Craps table is full: 6 seats.', 'A seventh can''t sit down');
select is((select point from public.craps_players where challenge_id = :'t' and user_id = :'dee'), 4, 'A new seat joins at the table''s point');

-- A Global keeps its own tables.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global)
  values ('79797979-0000-0000-0000-000000000419', 'Craps Global', 'craps', :'ada', 7, now() - interval '1 hour', now() + interval '7 days', true);
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$ select public.craps_bet('79797979-0000-0000-0000-000000000419', '[{"bet":"pass","amount":10}]') $$,
  'P0001', 'At your own table, bets go down with your roll.', 'A Global has no shared table');
reset role;

-- Admin: a roll counts once, and the tables.
select count(*)::int as table_rolls from public.craps_rolls where shooter_id = user_id \gset
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_craps_overview() as ov \gset
select is(((:'ov'::jsonb) ->> 'rolls_ever')::int, :table_rolls, 'A table roll counts once');
select is(array[(:'ov'::jsonb) #>> '{tables,tables}', (:'ov'::jsonb) #>> '{tables,passes,seven_out}', (:'ov'::jsonb) #>> '{tables,passes,pass}',
                (:'ov'::jsonb) #>> '{tables,passes,time}', (:'ov'::jsonb) #>> '{tables,passes,left}', (:'ov'::jsonb) #>> '{tables,heaters}'],
  array['1', '1', '1', '1', '1', '1'], 'Admin sees the table, how the dice passed and the heater');
select is(((:'ov'::jsonb) #>> '{tables,ride_bets_7d}')::int > 0, true, 'Admin sees bets riding on another''s roll');
select is((public.admin_set_craps_config('{"shooter_wait_min":60,"table_seats":8,"heater_rolls":6}') ->> 'table_seats'), '8', 'Admin sets the seats and the wait');
reset role;

select * from finish();
