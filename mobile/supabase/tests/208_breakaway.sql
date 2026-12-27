-- 0334: Breakaway, the Global of its own. The run (blockers, spins,
-- hurdles over divers, stiff-arms, water bottles and juice earned on the
-- field), publishing and setup (Move points on), runs and the kit from
-- Move points, a day's best run, the board, the payout with the
-- touchdowns, and Admin with its numbers.
select plan(38);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select public.soccer_today(:'ann') as today \gset

-- ── The field ──

select is(jsonb_array_length(public.breakaway_field(:'ann', '2026-12-07', 1) -> 'tacklers'), 12, '12 tacklers');
select is(jsonb_array_length(public.breakaway_field(:'ann', '2026-12-07', 1) -> 'bottles'), 5, '5 water bottles');
select is(public.breakaway_field(:'ann', '2026-12-07', 1), public.breakaway_field(:'ann', '2026-12-07', 1), 'The same field for everyone');
select isnt(public.breakaway_field(:'ann', '2026-12-07', 1), public.breakaway_field(:'ann', '2026-12-07', 2), '... a new one each run');
select ok(not exists (
    select 1 from generate_series(1, 40) n,
      jsonb_array_elements(public.breakaway_field(:'bob', '2026-12-07', n) -> 'bottles') b,
      jsonb_array_elements(public.breakaway_field(:'bob', '2026-12-07', n) -> 'tacklers') t
    where b ->> 'y' = t ->> 'y'), 'No bottle on a tackler''s yard');

-- ── A run ──
-- breakaway_sim(field, moves, juice, spins, stiff-arms, hurdles, bottle yards, beat yards)

select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":false}],"bottles":[]}', '[]', 70, 0, 0, 0, 8, 4) ->> 'end',
  'tackled', 'Straight into a tackler with nothing left: down');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":false}],"bottles":[]}', '[]', 70, 0, 1, 0, 8, 4) -> 'broken' -> 0 ->> 'how',
  'stiff', 'A stiff-arm beats one standing');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":true}],"bottles":[]}', '[]', 70, 0, 1, 0, 8, 4) ->> 'end',
  'tackled', '... but not a diver at your ankles');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":true}],"bottles":[]}', '[{"y":4,"a":"H"}]', 70, 0, 0, 1, 8, 4) -> 'broken' -> 0 ->> 'how',
  'hurdle', 'A hurdle clears a diver');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":false}],"bottles":[]}', '[{"y":4,"a":"H"}]', 70, 0, 0, 1, 8, 4) ->> 'end',
  'tackled', '... not one standing');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":2,"dive":true}],"bottles":[]}', '[{"y":3,"a":"S"}]', 70, 1, 0, 0, 8, 4) -> 'broken' -> 0 ->> 'how',
  'spin', 'A spin beats anyone');
select is(public.breakaway_sim('{"tacklers":[{"y":5,"lane":3,"dive":false},{"y":9,"lane":3,"dive":false}],"bottles":[]}', '[{"y":0,"a":"R"}]', 70, 0, 0, 0, 8, 4),
  '{"end": "tackled", "juice": 74, "yards": 9, "broken": [{"y": 5, "how": "block", "lane": 3}], "bottles": 0}'::jsonb,
  'Behind a blocker: he takes the first one in his lane (+4 juice), not the second');
select is(public.breakaway_sim('{"tacklers":[],"bottles":[]}', '[]', 20, 0, 0, 0, 8, 4) ->> 'yards', '20', 'Out of juice at 20');
select is(public.breakaway_sim('{"tacklers":[],"bottles":[{"y":10,"lane":2},{"y":15,"lane":0}]}', '[]', 20, 0, 0, 0, 8, 4),
  '{"end": "tired", "juice": 28, "yards": 28, "broken": [], "bottles": 1}'::jsonb, 'A bottle in your lane: +8 (the one in another lane isn''t yours)');
select is(public.breakaway_sim('{"tacklers":[],"bottles":[]}', '[]', 70, 0, 0, 0, 8, 4) ->> 'end', 'td', 'The whole field: touchdown');

-- ── Publishing and setting up ──

select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok($q$select public.publish_global_challenge('Quick one', 'breakaway', 2, now(), now() + interval '1 day')$q$,
  'Breakaway runs 3 to 30 days.', 'Breakaway runs at least 3 days');
select public.publish_global_challenge('Breakaway Week', 'breakaway', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.breakaway_setup_global(%L)$q$, :'g'), 'Only an admin can set up Breakaway.', 'Only an admin sets it up');
select throws_ok(format($q$select public.join_global_challenge(%L)$q$, :'g'), 'This Breakaway isn''t set up yet.', 'Nobody joins before it''s set up');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.breakaway_setup_global(%L)$q$, :'g'), 'The admin sets it up');
reset role;
select is((select counts from public.challenges where id = :'g'), 'move', 'Breakaway counts Move points');
-- 0465: games made before it keep rules 1 (5 lanes); this one is played so.
update public.breakaway_games set v = 1 where challenge_id = :'g';

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
reset role;

-- ── Ann's day ──

select tests.sign_in(:'ann');
set local role authenticated;
select public.breakaway_state(:'g', 0) as st \gset
select is(array[((:'st'::jsonb) ->> 'runs_total')::int, ((:'st'::jsonb) ->> 'next_run_at')::int], array[2, 5000],
  'No Move points: 2 runs, the next at 5,000');
select is((:'st'::jsonb) -> 'kit', '{"juice": 30, "spins": 1, "hurdles": 1, "stiff_arms": 0, "beat_yards": 4, "bottle_yards": 8, "pitches": 0, "pitch_yards": 0}'::jsonb,
  '... 30 yards of juice, a spin and a hurdle');
select is(jsonb_array_length((:'st'::jsonb) -> 'field' -> 'tacklers'), 12, '... and the field for run 1');
select public.breakaway_state(:'g', 5200) as st2 \gset
select is(array[((:'st2'::jsonb) ->> 'runs_total')::int, ((:'st2'::jsonb) -> 'kit' ->> 'juice')::int, ((:'st2'::jsonb) -> 'kit' ->> 'hurdles')::int],
  array[3, 50, 2], '5,200 Move points: 3 runs, 50 yards, 2 hurdles');
select throws_ok(format($q$select public.breakaway_run(%L, '[{"y": 80, "a": "L"}]')$q$, :'g'),
  'Each move is a juke left, a juke right, a spin, a hurdle or a pitch, on a yard from 0 to 69.', 'Moves on the field only');
select public.breakaway_run(:'g', '[{"y": 1, "a": "R"}]') as r1 \gset
reset role;
select is((:'r1'::jsonb) - 'state' - 'run_no' - 'pitched',
  public.breakaway_sim(public.breakaway_field(:'g', :'today', 1), '[{"y": 1, "a": "R"}]', 50, 1, 0, 2, 8, 4)
    - 'juice' || jsonb_build_object('score', ((:'r1'::jsonb) ->> 'yards')::int + case when (:'r1'::jsonb) ->> 'end' = 'td' then 20 else 0 end),
  'The server plays the run again from the moves');
select tests.sign_in(:'ann');
set local role authenticated;
select public.breakaway_run(:'g', '[]');
select public.breakaway_run(:'g', '[]');
select throws_ok(format($q$select public.breakaway_run(%L, '[]')$q$, :'g'), 'No runs left today. Your next run comes at 10,000 Move points.',
  'Three runs at 5,200: the next at 10,000');
reset role;
select is((select total from public.breakaway_players where challenge_id = :'g' and user_id = :'ann'),
  (select max(score) from public.breakaway_runs where challenge_id = :'g' and user_id = :'ann'), 'A day counts its best run');

-- ── Bob: a touchdown yesterday and a long run today ──

insert into public.breakaway_runs (challenge_id, user_id, day, run_no, inputs, juice, spins, stiff_arms, hurdles, bottle_yards, beat_yards,
                                   yards, end_reason, score, bottles)
  values (:'g', :'bob', :'today'::date - 1, 1, '[]', 70, 1, 0, 1, 8, 4, 70, 'td', 90, 3),
         (:'g', :'bob', :'today'::date - 1, 2, '[]', 70, 1, 0, 1, 8, 4, 40, 'tackled', 40, 1),
         (:'g', :'bob', :'today', 1, '[]', 70, 1, 0, 1, 8, 4, 60, 'tired', 60, 2);
select public.breakaway_refresh(:'g', :'bob');
select is((select array[total, tds, bottles, best_yards] from public.breakaway_players where challenge_id = :'g' and user_id = :'bob'),
  array[150, 1, 6, 70], 'Bob: 90 + 60 (each day''s best), a touchdown, 6 bottles');

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.breakaway_board(:'g', 'top') -> 'me' ->> 'pos')::int, 1, 'Bob leads');
select is((public.breakaway_board(:'g', 'top') ->> 'played')::int, 2, 'Two have run');
select throws_ok(format($q$select public.breakaway_board(%L, 'nope')$q$, :'g'), 'Pick Top, Friends or My club.', 'A real tab');
reset role;

-- ── The end ──

update public.challenges set score_settled_at = now() where id = :'g';
select public.pay_global_places(:'g');
select is((select array[place, place_bones, td_bones] from public.breakaway_players where challenge_id = :'g' and user_id = :'bob'), array[1, 500, 10],
  'Bob: 1st, 500, and 10 for the touchdown');
select is((select array[place, place_bones] from public.breakaway_players where challenge_id = :'g' and user_id = :'ann'), array[2, 300], 'Ann: 2nd, 300');

-- ── Admin ──

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_breakaway_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_breakaway_overview() ->> 'runs_7d')::int, 6, 'Admin counts the runs');
select is((public.admin_set_breakaway_config(p_juice_base => 35, p_bottle_yards => 10) ->> 'juice_base')::int, 35, 'Admin sets the numbers');
reset role;
select is((select array[juice_base, juice_per, bottle_yards] from public.breakaway_config), array[35, 250, 10], '... and leaves the rest');

select * from finish();
