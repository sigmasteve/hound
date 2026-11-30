-- 0298: Punt, Pass & Kick with Breakaway. The numbers (punt, pass and
-- kick, the noise), the run on a fixed field (tackled, juked, spun out of
-- it, stiff-armed, tired, a touchdown), publishing and setup (the events),
-- joining, tries per event and the extras (from points and a touchdown),
-- a 4th try refused, scoring through the RPCs, the board, the payout,
-- Admin, and Move points.
select plan(112);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob', :'cat', :'dan');
select public.soccer_today(:'ann') as today \gset

-- A run that dodges every tackler on a field: juke away from whoever would
-- tackle you, on the yard before, until it's a touchdown.
create or replace function tests.football_solve(p_field jsonb)
returns jsonb
language plpgsql
as $$
declare
  ins jsonb := '[]'::jsonb;
  r jsonb;
  ny int;
  lane int;
  e jsonb;
  i int;
begin
  for i in 1 .. 200 loop
    r := public.football_sim(p_field, ins, 70, 0, 0);
    if r ->> 'end' <> 'tackled' then
      return ins;
    end if;
    ny := (r ->> 'yards')::int;
    lane := 2;
    for e in select x from jsonb_array_elements(ins) x loop
      if (e ->> 'y')::int < ny then
        lane := case e ->> 'a' when 'L' then greatest(0, lane - 1) when 'R' then least(4, lane + 1) else lane end;
      end if;
    end loop;
    ins := ins || jsonb_build_array(jsonb_build_object('y', ny - 1, 'a', case when lane = 4 then 'L' else 'R' end));
  end loop;
  return ins;
end;
$$;

-- ── The numbers: punt, pass, kick ──

select is(public.football_punt(66, 0, 1, 0),
  '{"score": 74, "result": {"distance": 64, "carry": 60, "landing": 95, "roll": 4, "spot": 99, "spin": 0, "lateral": 0, "outcome": "inside10"}}'::jsonb,
  'Punt: power 66 carries 60, down at the 5, rolls 4 to the 1: inside the 10, 74');
select is(public.football_punt(66, 0, 1.12, 1) -> 'result' ->> 'outcome', 'touchback', 'Punt: strong and lucky, into the end zone');
select is((public.football_punt(66, 0, 1.12, 1) ->> 'score')::int, 45, 'a touchback is 45');
select is((public.football_punt(66, 0, 1.12, 1) -> 'result' ->> 'roll')::int, 0, 'carried into the end zone: no roll');
select is(public.football_punt(66, 90, 1, 0),
  '{"score": 40, "result": {"distance": 40, "carry": 36, "landing": 71, "roll": 4, "spot": 75, "spin": 0, "lateral": 18, "outcome": "shank"}}'::jsonb,
  'Punt: aim past 80 shanks it, 60% of the carry');
select is(public.football_punt(20, 0, 1, 0) -> 'result' ->> 'distance', '29', 'Punt: way off the sweet spot, 25 in the air and 4 on the ground');
-- Spin (0300): backspin checks up, topspin rolls on, either costs carry.
select is(public.football_punt(66, 0, 1.12, 0, -100) -> 'result',
  '{"distance": 61, "carry": 64, "landing": 99, "roll": -3, "spot": 96, "spin": -100, "lateral": 0, "outcome": "inside10"}'::jsonb,
  'Backspin: a big leg stops inside the 10 instead of a touchback');
select is((public.football_punt(66, 0, 1.12, 0, -100) ->> 'score')::int, 71, '... worth 71, not 45');
select is((public.football_punt(66, 0, 1.12, 0, 0) ->> 'score')::int, 45, 'The same punt with no spin goes in: 45');
select is(public.football_punt(50, 0, 1, 0, 100) -> 'result' ->> 'outcome', 'inside10', 'Topspin: a short punt rolls inside the 10');
select ok((public.football_punt(50, 0, 1, 0, 100) ->> 'score')::int > (public.football_punt(50, 0, 1, 0) ->> 'score')::int, '... more than with no spin');
select is(public.football_punt(62, 0, 1, 0, 100) -> 'result' ->> 'outcome', 'rolled_in', 'Too much topspin rolls into the end zone');
select is((public.football_punt(62, 0, 1, 0, 100) -> 'result' ->> 'roll')::int, 11, '... the roll to the goal line');
select is(public.football_punt(66, 0, 1, 0, 300) -> 'result' ->> 'spin', '100', 'Spin is kept to -100..100');

select is(public.football_pass(25, 62, 0, 1, 0),
  '{"score": 38, "result": {"depth": 25, "complete": true, "outcome": "complete"}}'::jsonb, 'Pass: 25 on 62, complete, 38');
select is(array[(public.football_pass(10, 45, 0, 1, 0) ->> 'score')::int, (public.football_pass(40, 80, 0, 1, 0) ->> 'score')::int],
  array[15, 60], 'Pass: 10 yards 15, 40 yards 60');
select is(public.football_pass(40, 90, 0, 1, 0) -> 'result' ->> 'outcome', 'overthrown', 'Pass: too much on it, overthrown');
select is(public.football_pass(10, 30, 0, 1, 0) -> 'result' ->> 'outcome', 'short', 'Pass: too little, short');
select is(public.football_pass(25, 62, 50, 1, 0) -> 'result' ->> 'outcome', 'wide', 'Pass: off line, wide');
select is(array[public.football_pass(10, 45, 30, 1, 1) -> 'result' ->> 'outcome', public.football_pass(10, 45, 30, 1, -1) -> 'result' ->> 'outcome'],
  array['wide', 'complete'], 'Pass: the noise nudges the line');
select ok((public.football_pass(10, 58, 0, 1, 0) ->> 'score')::int = 0 and (public.football_pass(10, 58, 0, 1.12, 0) ->> 'score')::int = 15,
  'Pass: strength widens the window');

select is(public.football_kick(50, 75, 0, 1, 0),
  '{"score": 55, "result": {"distance": 50, "made": true, "outcome": "middle"}}'::jsonb, 'Kick: 50 yards down the middle, 55');
select is(public.football_kick(40, 70, 10, 1, 0) -> 'result' ->> 'outcome', 'good', 'Kick: made, not dead centre, 40');
select is((public.football_kick(40, 70, 10, 1, 0) ->> 'score')::int, 40, 'and scores the distance');
select is(public.football_kick(50, 74, 0, 1, 0) -> 'result' ->> 'outcome', 'short', 'Kick: 74 is short from 50');
select is(public.football_kick(50, 70, 0, 1.12, 0) -> 'result' ->> 'outcome', 'middle', 'but strength gets 70 there');
select is(array[public.football_kick(50, 90, 30, 1, 0) -> 'result' ->> 'outcome', public.football_kick(50, 90, -30, 1, 0) -> 'result' ->> 'outcome'],
  array['wide_right', 'wide_left'], 'Kick: off line, wide right or left');

select is(public.football_noise(:'ada', :'ann', :'today', 3), public.football_noise(:'ada', :'ann', :'today', 3), 'The noise is the same for the same try');
select ok((select bool_and(public.football_noise(:'ada', :'ann', :'today', n) between -1 and 1) from generate_series(1, 50) n)
  and (select count(distinct public.football_noise(:'ada', :'ann', :'today', n)) from generate_series(1, 50) n) > 40,
  'and between -1 and 1, different from try to try');
select is(public.football_strength(5000), 1.0625, 'Strength from points');
select is(public.football_strength(50000), 1.12, 'up to 1.12');

-- ── The run on a fixed field ──

select is(public.football_sim('[{"y":10,"lane":2}]', '[]', 70, 1, 0), '{"yards": 10, "end": "tackled", "broken": []}'::jsonb,
  'Breakaway: straight at him, tackled at 10');
select is(public.football_sim('[{"y":10,"lane":2}]', '[{"y":8,"a":"R"}]', 70, 1, 0), '{"yards": 70, "end": "td", "broken": []}'::jsonb,
  'a juke after he''s committed: touchdown');
select is(public.football_sim('[{"y":10,"lane":2}]', '[{"y":2,"a":"R"}]', 70, 1, 0) ->> 'end', 'tackled',
  'a juke too early: he steps across 3 yards out and tackles you');
select is(public.football_sim('[{"y":10,"lane":2}]', '[{"y":8,"a":"S"}]', 70, 1, 0),
  '{"yards": 70, "end": "td", "broken": [{"y": 10, "how": "spin", "lane": 2}]}'::jsonb, 'a spin breaks the tackle');
select is(public.football_sim('[{"y":10,"lane":2}]', '[{"y":7,"a":"S"}]', 70, 1, 0) ->> 'end', 'tackled', 'a spin lasts 2 yards');
select is(public.football_sim('[{"y":10,"lane":2}]', '[]', 70, 1, 1),
  '{"yards": 70, "end": "td", "broken": [{"y": 10, "how": "stiff", "lane": 2}]}'::jsonb, 'a stiff-arm breaks one');
select is(public.football_sim('[{"y":10,"lane":2},{"y":20,"lane":2}]', '[{"y":8,"a":"S"},{"y":18,"a":"S"}]', 70, 1, 0),
  '{"yards": 20, "end": "tackled", "broken": [{"y": 10, "how": "spin", "lane": 2}]}'::jsonb, 'one spin, one tackle broken');
select is(public.football_sim('[{"y":10,"lane":2},{"y":20,"lane":2}]', '[{"y":8,"a":"S"},{"y":18,"a":"S"}]', 70, 2, 0) ->> 'end', 'td',
  'two spins, two');
select is(public.football_sim('[{"y":10,"lane":2}]', '[{"y":8,"a":"R"}]', 30, 1, 0), '{"yards": 30, "end": "tired", "broken": []}'::jsonb,
  'out of juice at 30: tired');
select is(public.football_sim('[{"y":10,"lane":0}]', '[{"y":0,"a":"L"},{"y":0,"a":"L"},{"y":0,"a":"L"}]', 70, 1, 0) ->> 'end', 'tackled',
  'the edge of the field holds you in lane 0');

select is(jsonb_array_length(public.football_field(:'ada', :'today', 1)), 12, 'A field has 12 tacklers');
select ok((select count(distinct (e ->> 'y')) = 12 and bool_and((e ->> 'y')::int between 6 and 66 and (e ->> 'lane')::int between 0 and 4)
           from jsonb_array_elements(public.football_field(:'ada', :'today', 1)) e), 'on distinct yards 6 to 66, lanes 0 to 4');
select ok(public.football_field(:'ada', :'today', 1) = public.football_field(:'ada', :'today', 1)
  and public.football_field(:'ada', :'today', 1) <> public.football_field(:'ada', :'today', 2), 'the same for everyone, new each run');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Short PPK', 'football', 2, now(), now() + interval '1 day')$q$,
  'Punt, Pass & Kick runs 3 to 30 days.', 'Punt, Pass & Kick runs at least 3 days');
select public.publish_global_challenge('Punt, Pass & Kick', 'football', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.publish_global_challenge('Punt & Run', 'football', 7, now() - interval '1 hour', now() + interval '3 days') as g2 \gset
select ok(:'g' is not null, 'Punt, Pass & Kick can be a Global Hound Challenge');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.football_setup_global(%L)$q$, :'g'), 'Only an admin can set up Punt, Pass & Kick.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Punt, Pass & Kick isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.football_setup_global(%L, null, '["punt","swim"]')$q$, :'g'),
  'The events are punt, pass, kick and run.', 'Only the four events');
select throws_ok(format($q$select public.football_setup_global(%L, null, '[]')$q$, :'g'),
  'Pick at least one of Punt, Pass, Kick and Run.', 'at least one');
select throws_ok(format($q$select public.football_setup_global(%L, '{"places":[1,2],"top10":0,"longest_run":0}')$q$, :'g'),
  'Prizes need Bones for 1st, 2nd and 3rd.', 'Three places');
select lives_ok(format($q$select public.football_setup_global(%L)$q$, :'g'), 'The admin sets it up with the defaults');
select throws_ok(format($q$select public.football_setup_global(%L)$q$, :'g'), 'This Punt, Pass & Kick is already set up.', 'Once');
select public.football_setup_global(:'g2', null, '["run","punt","run"]');
reset role;
select is((select events from public.football_games where challenge_id = :'g'), '["punt","pass","kick","run"]'::jsonb, 'Default: all four events');
select is((select events from public.football_games where challenge_id = :'g2'), '["punt","run"]'::jsonb, 'Mix and match: punt and run, in order, once each');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.join_global_challenge(:'g2');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select is((select joined_day from public.football_players where challenge_id = :'g' and user_id = :'ann'), :'today'::date,
  'Your game counts from the day you join');

-- ── Ann: tries and extras ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.football_state(:'g', 5000) as st \gset
select is((:'st'::jsonb) -> 'tries', '{"per_event": 3, "used": {"punt": 0, "pass": 0, "kick": 0}, "left": {"punt": 5, "pass": 5, "kick": 5}, "extra_total": 2, "extra_used": 0, "next_extra_at": 7500}'::jsonb,
  '5,000 steps (sent by the phone): 3 tries each, 2 extras, the next at 7,500');
select is(((:'st'::jsonb) ->> 'points')::int, 5000, 'The phone''s steps are the day''s points');
select is(((:'st'::jsonb) ->> 'strength')::numeric, 1.06, 'Strength 1.06');
select is(((:'st'::jsonb) -> 'run') - 'field', '{"runs_total": 3, "runs_used": 0, "juice": 40, "spins": 1, "stiff_arms": 0, "run_no": 1, "best_yards": null, "td_today": false, "next_run_at": 10000}'::jsonb,
  'Breakaway: 3 runs, 40 yards of juice, a spin, no stiff-arms');
reset role;
select is((:'st'::jsonb) -> 'run' -> 'field', public.football_field(:'g', :'today', 1), 'and run 1''s field');
select tests.sign_in(:'ann');
set local role authenticated;
select ok((:'st'::jsonb) ->> 'reason' is null and (:'st'::jsonb) ->> 'joined' = 'true', 'Ann can play');

select throws_ok(format($q$select public.football_try(%L, 'pass', 30, 62, 0)$q$, :'g'), 'A pass goes 10, 25 or 40 yards.', 'A pass is 10, 25 or 40');
select throws_ok(format($q$select public.football_try(%L, 'kick', 45, 62, 0)$q$, :'g'), 'A field goal is from 30, 40 or 50 yards.', 'A kick 30, 40 or 50');
select throws_ok(format($q$select public.football_try(%L, 'run', 0, 62, 0)$q$, :'g'), 'Pick Punt, Pass or Kick.', 'Three events take tries');
select throws_ok(format($q$select public.football_try(%L, 'pass', 25, 62, 0)$q$, :'g2'), 'This game doesn''t have the Pass.', 'An event not in the game is refused');

select public.football_try(:'g', 'punt', 0, 66, 0) as t1 \gset
reset role;
select is((:'t1'::jsonb) - 'state' - 'n' - 'extra',
  public.football_punt(66, 0, 1.0625, public.football_noise(:'g', :'ann', :'today', 1)), 'The server scores the punt with this try''s noise');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.football_try(:'g', 'pass', 25, 62, 0) ->> 'score')::int, 38, 'A 25-yard pass on 62, dead on: 38');
select is((public.football_try(:'g', 'kick', 30, 100, 0) -> 'result' ->> 'outcome'), 'middle', 'A full-power 30-yarder down the middle');
select public.football_try(:'g', 'punt', 0, 20, 0);
select public.football_try(:'g', 'punt', 0, 20, 0);
select is((public.football_try(:'g', 'punt', 0, 20, 0) ->> 'extra')::boolean, true, 'The 4th punt takes an extra');
select is(public.football_state(:'g') -> 'tries' -> 'used', '{"punt": 3, "pass": 1, "kick": 1}'::jsonb, 'Each event''s own tries');
select public.football_try(:'g', 'punt', 0, 20, 0);
select throws_ok(format($q$select public.football_try(%L, 'punt', 0, 66, 0)$q$, :'g'),
  'No Punt tries left today. Your next extra try comes at 7,500 steps.', 'Out of punts and extras');
select is((public.football_try(:'g', 'kick', 40, 100, 0) ->> 'extra')::boolean, false, 'The Kick still has its own');
reset role;
select max(score) as best_punt from public.football_tries where challenge_id = :'g' and user_id = :'ann' and event = 'punt' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select ok(:best_punt >= (:'t1'::jsonb ->> 'score')::int, 'The best punt is at least the first');
select is(public.football_state(:'g') -> 'best', jsonb_build_object('punt', :best_punt, 'pass', 38, 'kick', 45, 'run', null),
  'Today''s best of each');
select is((public.football_state(:'g') ->> 'today_score')::int, :best_punt + 38 + 45, 'The day adds the bests');
select is(jsonb_array_length(public.football_state(:'g') -> 'today'), 8, 'Today''s tries, oldest first');

-- More steps: a third extra, all four runs, full juice.
select is((public.football_state(:'g', 12000) -> 'tries') - 'used' - 'left' - 'per_event',
  '{"extra_total": 3, "extra_used": 2, "next_extra_at": null}'::jsonb, '12,000: the third extra, the last');
select is(public.football_state(:'g') -> 'run' -> 'juice', '70'::jsonb, 'and the full 70 yards');

-- A touchdown: +20, and a bonus try.
reset role;
select tests.football_solve(public.football_field(:'g', :'today', 1)) as solve \gset
select tests.sign_in(:'ann');
set local role authenticated;
select public.football_run(:'g', :'solve') as r1 \gset
select is((:'r1'::jsonb) - 'state' - 'broken' - 'run_no', '{"yards": 70, "end": "td", "score": 90, "td_bonus_try": true}'::jsonb,
  'Breakaway touchdown: 70 yards + 20, and a bonus try');
select is(((:'r1'::jsonb) -> 'state' -> 'tries' ->> 'extra_total')::int, 4, 'four extras now');
select public.football_run(:'g', '[{"y":3,"a":"R"},{"y":3,"a":"L"}]') as r2 \gset
reset role;
select is((:'r2'::jsonb) - 'state' - 'td_bonus_try' - 'run_no' - 'score',
  public.football_sim(public.football_field(:'g', :'today', 2), '[{"y":3,"a":"R"},{"y":3,"a":"L"}]', 70, 1, 0),
  'The server plays run 2 on run 2''s field');
select is((select array[run_no, yards] from public.football_runs where challenge_id = :'g' and user_id = :'ann' and run_no = 1), array[1, 70],
  'Runs are kept');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.football_run(%L, '[{"y":70,"a":"R"}]')$q$, :'g'),
  'Each move is a juke left, a juke right or a spin, on a yard from 0 to 69.', 'Moves are on yards 0 to 69');
select throws_ok(format($q$select public.football_run(%L, '[{"y":5,"a":"R"},{"y":5,"a":"R"},{"y":5,"a":"L"},{"y":5,"a":"S"}]')$q$, :'g'),
  'At most 3 moves a yard.', '3 moves a yard');
select public.football_run(:'g', '[]');
select public.football_run(:'g', '[]');
select throws_ok(format($q$select public.football_run(%L, '[]')$q$, :'g'), 'No runs left today. Back tomorrow.', 'Four runs a day at most');
select is(public.football_state(:'g') -> 'run' -> 'field', 'null'::jsonb, 'No runs left: no field');
-- The second game counts only its punt and run.
select is((public.football_try(:'g2', 'punt', 0, 66, 0, -60) -> 'result' ->> 'spin')::int, -60, 'A punt takes its spin (0300)');
select is((select spin from public.football_tries where challenge_id = :'g2' and event = 'punt' order by id desc limit 1), -60, '... and keeps it on the try');
select is((public.football_state(:'g2') ->> 'today_score')::int, (public.football_state(:'g2') -> 'best' ->> 'punt')::int, 'Punt & Run: the punt counts');
reset role;

-- Bob isn't in it; Cat has no steps.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.football_try(%L, 'kick', 30, 100, 0)$q$, :'g'), 'Join Punt, Pass & Kick to play.', 'Join first');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select public.football_try(:'g', 'pass', 10, 45, 0);
select public.football_try(:'g', 'pass', 10, 45, 0);
select public.football_try(:'g', 'pass', 10, 45, 0);
select throws_ok(format($q$select public.football_try(%L, 'pass', 10, 45, 0)$q$, :'g'),
  'No Pass tries left today. Your next extra try comes at 2,500 steps.', 'No extras: a 4th pass is refused');
reset role;

-- Dan's workouts: an hour of strength today is a second spin and a stiff-arm.
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'dan', 'football-test-1', 'Traditional Strength Training', now() - interval '2 minutes', 'Apple Health', 60);
select tests.sign_in(:'dan');
set local role authenticated;
select is(public.football_state(:'g') -> 'run' -> 'spins', '2'::jsonb, 'Dan: a workout today, two spins');
select is(public.football_state(:'g') -> 'run' -> 'stiff_arms', '1'::jsonb, 'and a strength day this week, a stiff-arm');
reset role;

-- ── The board ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.football_board(:'g', 'top') ->> 'played')::int, 2, 'Two have played');
select is(public.football_board(:'g', 'top') -> 'rows' -> 0 ->> 'user_id', :'ann', 'Ann leads');
select is((public.football_board(:'g', 'top') -> 'rows' -> 0 ->> 'best_run')::int, 70, 'with a 70-yard run');
select is((public.football_board(:'g', 'top') -> 'me' ->> 'total')::int, (select total from public.football_players where challenge_id = :'g' and user_id = :'ann'),
  'Your row');
select throws_ok(format($q$select public.football_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;

-- ── The end: places, and the longest run (split) ──

update public.football_players set total = 300, best_run_yards = 70, best_run_at = now() where challenge_id = :'g' and user_id = :'ann';
update public.football_players set total = 200, best_run_yards = 70, best_run_at = now(), runs = 1 where challenge_id = :'g' and user_id = :'cat';
update public.football_players set total = 200, best_run_yards = 40, tries = 1 where challenge_id = :'g' and user_id = :'dan';
update public.challenges set starts_at = now() - interval '8 days', ends_at = now() - interval '25 hours' where id = :'g';
select public.settle_challenge_score(:'g');
set constraints all immediate;
select ok((select paid_at is not null from public.football_games where challenge_id = :'g'), 'It pays at the end');
select is((select array_agg(array[place, place_bones, run_bones] order by place) from public.football_players where challenge_id = :'g' and place is not null),
  array[array[1, 500, 75], array[2, 300, 75], array[3, 200, 0]], 'Places by total, then the longest run; the longest run split');
select is((select bones_points from public.activity_events where challenge_id = :'g' and user_id = :'ann' and kind = 'global_place'), 575,
  'Ann''s prize Bones in one go');
select public.football_pay(:'g');
select is((select count(*)::int from public.activity_events where challenge_id = :'g' and kind = 'global_place'), 3, 'Paid once');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.football_board(:'g', 'top') ->> 'status', 'final', 'The board says it''s over');
select throws_ok(format($q$select public.football_try(%L, 'kick', 30, 100, 0)$q$, :'g'), 'Punt, Pass & Kick is over.', 'No tries once it''s over');
reset role;

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_football_overview()$q$, 'not authorized', 'Admins only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_football_overview() -> 'tries_7d', '{"punt": 6, "pass": 4, "kick": 2}'::jsonb, 'Admin sees the tries by event');
select is((public.admin_football_overview() ->> 'tds_7d')::int, 1, 'and the touchdowns');
select is(public.admin_football_overview() -> 'punt_spin_7d', '{"back": 1, "none": 5, "top": 0}'::jsonb, 'and how the punts were spun');
reset role;

-- ── Move points ──

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, counts) values
  ('00000000-0000-0000-0000-0000000f0001', 'Move PPK', 'football', :'ada', 7, now() - interval '1 hour', now() + interval '7 days', 'move');
select pass('Punt, Pass & Kick can count Move points');
insert into public.football_games (challenge_id) values ('00000000-0000-0000-0000-0000000f0001');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000f0001', :'ann');
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'football-yoga', 'Yoga', now() - interval '1 minute', 'Apple Health', 60);
select public.move_points_day(:'ann', :'today') as pts \gset
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.football_state('00000000-0000-0000-0000-0000000f0001') ->> 'points')::int, 12000 + :pts,
  'A Move points game: steps plus Move points');
select is((public.football_state(:'g2') ->> 'points')::int, 12000, 'A steps game: steps');
reset role;

select * from finish();
