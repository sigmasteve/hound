-- 0449: Pup Up. The rules replayed from a seed match the phone's (rules.ts:
-- fixtures made there), illegal logs refused, who can play (Admin's testers,
-- then everyone), counted tries from Move points, free play, the bag, a try
-- saved and finished, daily play Bones, boards, friends' pushes, Admin.
select plan(37);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true, bones_balance = 0
  where id in (:'ann', :'bob', :'tess', :'ada');
update public.profiles set is_test = true where id = :'tess';
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select (now() at time zone 'utc')::date as today \gset
update public.pup_config set squirrel_every = 10 where id;

-- ── The rules, against the phone's ──

select is((select board from public.pup_replay(123456789, '[]'::jsonb, '{"squirrel_every":10,"squirrel_stay":25,"chase_pts":200}', null)),
  array[0,0,0,0,0,0,1,0,0,0,1,0,0,0,0,0], 'The first two drops land where the phone puts them');
select is((select array[score, peak, swipes, chased, n_rewind, n_fetch, n_swap]
           from public.pup_replay(123456789, '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2],[3100,"s",1],[3200,"f",1],[3300,"s",2],[3400,"s",3],[3500,"s",1],[3600,"s",1],[3700,"s",2],[3800,"s",3],[3900,"s",2],[4000,"s",1],[4100,"s",2],[4200,"s",3],[4300,"s",2],[4400,"s",1],[4500,"s",2],[4600,"s",3],[4700,"s",2],[4800,"s",1],[4900,"s",2],[5000,"s",3],[5100,"s",2],[5200,"s",1],[5300,"w",1,10],[5400,"s",2],[5500,"s",3],[5600,"s",2],[5700,"s",1],[5800,"s",2],[5900,"s",3],[6000,"s",2],[6100,"s",1],[6200,"s",2],[6300,"s",3],[6400,"u"],[6500,"s",1],[6600,"s",2],[6700,"s",3],[6800,"s",3],[6900,"s",2],[7000,"s",1],[7100,"s",2],[7200,"s",3],[7300,"s",1],[7400,"s",1],[7500,"s",2],[7600,"s",3],[7700,"s",2],[7800,"s",1],[7900,"s",2],[8000,"s",3],[8100,"s",2],[8200,"s",1],[8300,"s",3],[8400,"s",3],[8500,"s",2],[8600,"s",1],[8700,"s",2],[8800,"s",3],[8900,"s",2],[9000,"s",1],[9100,"s",3],[9200,"s",3],[9300,"s",2],[9400,"s",1],[9500,"s",2],[9600,"s",3],[9700,"s",2],[9800,"s",1],[9900,"s",2],[10000,"s",3],[10100,"s",2],[10200,"s",1],[10300,"s",2],[10400,"s",3],[10500,"s",1],[10600,"s",2],[10700,"s",2],[10800,"s",3],[10900,"s",2],[11000,"s",1],[11100,"s",2],[11200,"s",3],[11300,"s",2],[11400,"s",1],[11500,"s",2],[11600,"s",3],[11700,"s",2],[11800,"s",1],[11900,"s",2],[12000,"s",3],[12100,"s",2],[12200,"s",1],[12300,"s",2],[12400,"s",3],[12500,"s",2],[12600,"s",1],[12700,"s",2],[12800,"s",3],[12900,"s",2],[13000,"s",1],[13100,"s",2],[13200,"s",3],[13300,"s",2],[13400,"s",1],[13500,"s",2],[13600,"s",3],[13700,"s",2],[13800,"s",1],[13900,"s",2],[14000,"s",3],[14100,"s",2],[14200,"s",1],[14300,"s",3],[14400,"s",3],[14500,"s",2],[14600,"s",1],[14700,"s",2],[14800,"s",3],[14900,"s",2],[15000,"s",1],[15100,"s",2],[15200,"s",3],[15300,"s",1],[15400,"s",1],[15500,"s",2],[15600,"s",3],[15700,"s",2],[15800,"s",1],[15900,"s",2],[16000,"s",3],[16100,"s",1],[16200,"s",1],[16300,"s",2],[16400,"s",3],[16500,"s",2],[16600,"s",1],[16700,"s",2],[16800,"s",3],[16900,"s",2],[17000,"s",1],[17100,"s",3],[17200,"s",1],[17300,"s",2],[17400,"s",1],[17500,"s",3],[17600,"s",3],[17700,"s",2],[17800,"s",1],[17900,"s",2],[18000,"s",3],[18100,"s",1],[18200,"s",1],[18300,"s",2],[18400,"s",3],[18500,"s",2],[18600,"s",1],[18700,"s",2],[18800,"s",3],[18900,"s",2],[19000,"s",1],[19100,"s",2],[19200,"s",3],[19300,"s",2],[19400,"s",1],[19500,"s",2],[19600,"s",3],[19700,"s",2],[19800,"s",1],[19900,"s",3],[20000,"s",3],[20100,"s",2],[20200,"s",1],[20300,"s",2],[20400,"s",3],[20500,"s",2],[20600,"s",1],[20700,"s",3],[20800,"s",3],[20900,"s",2],[21000,"s",1],[21100,"s",2],[21200,"s",3],[21300,"s",1],[21400,"s",2],[21500,"s",2],[21600,"s",3],[21700,"s",2],[21800,"s",2],[21900,"s",2],[22000,"s",3],[22100,"s",2]]'::jsonb, '{"squirrel_every":10,"squirrel_stay":25,"chase_pts":200}', null)),
  array[4048, 8, 217, 8, 1, 1, 1], 'A 221-move try scores as on the phone (squirrels chased, a Rewind, a Fetch, a Swap)');
select is((select board from public.pup_replay(123456789, '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2],[3100,"s",1],[3200,"f",1],[3300,"s",2],[3400,"s",3],[3500,"s",1],[3600,"s",1],[3700,"s",2],[3800,"s",3],[3900,"s",2],[4000,"s",1],[4100,"s",2],[4200,"s",3],[4300,"s",2],[4400,"s",1],[4500,"s",2],[4600,"s",3],[4700,"s",2],[4800,"s",1],[4900,"s",2],[5000,"s",3],[5100,"s",2],[5200,"s",1],[5300,"w",1,10],[5400,"s",2],[5500,"s",3],[5600,"s",2],[5700,"s",1],[5800,"s",2],[5900,"s",3],[6000,"s",2],[6100,"s",1],[6200,"s",2],[6300,"s",3],[6400,"u"],[6500,"s",1],[6600,"s",2],[6700,"s",3],[6800,"s",3],[6900,"s",2],[7000,"s",1],[7100,"s",2],[7200,"s",3],[7300,"s",1],[7400,"s",1],[7500,"s",2],[7600,"s",3],[7700,"s",2],[7800,"s",1],[7900,"s",2],[8000,"s",3],[8100,"s",2],[8200,"s",1],[8300,"s",3],[8400,"s",3],[8500,"s",2],[8600,"s",1],[8700,"s",2],[8800,"s",3],[8900,"s",2],[9000,"s",1],[9100,"s",3],[9200,"s",3],[9300,"s",2],[9400,"s",1],[9500,"s",2],[9600,"s",3],[9700,"s",2],[9800,"s",1],[9900,"s",2],[10000,"s",3],[10100,"s",2],[10200,"s",1],[10300,"s",2],[10400,"s",3],[10500,"s",1],[10600,"s",2],[10700,"s",2],[10800,"s",3],[10900,"s",2],[11000,"s",1],[11100,"s",2],[11200,"s",3],[11300,"s",2],[11400,"s",1],[11500,"s",2],[11600,"s",3],[11700,"s",2],[11800,"s",1],[11900,"s",2],[12000,"s",3],[12100,"s",2],[12200,"s",1],[12300,"s",2],[12400,"s",3],[12500,"s",2],[12600,"s",1],[12700,"s",2],[12800,"s",3],[12900,"s",2],[13000,"s",1],[13100,"s",2],[13200,"s",3],[13300,"s",2],[13400,"s",1],[13500,"s",2],[13600,"s",3],[13700,"s",2],[13800,"s",1],[13900,"s",2],[14000,"s",3],[14100,"s",2],[14200,"s",1],[14300,"s",3],[14400,"s",3],[14500,"s",2],[14600,"s",1],[14700,"s",2],[14800,"s",3],[14900,"s",2],[15000,"s",1],[15100,"s",2],[15200,"s",3],[15300,"s",1],[15400,"s",1],[15500,"s",2],[15600,"s",3],[15700,"s",2],[15800,"s",1],[15900,"s",2],[16000,"s",3],[16100,"s",1],[16200,"s",1],[16300,"s",2],[16400,"s",3],[16500,"s",2],[16600,"s",1],[16700,"s",2],[16800,"s",3],[16900,"s",2],[17000,"s",1],[17100,"s",3],[17200,"s",1],[17300,"s",2],[17400,"s",1],[17500,"s",3],[17600,"s",3],[17700,"s",2],[17800,"s",1],[17900,"s",2],[18000,"s",3],[18100,"s",1],[18200,"s",1],[18300,"s",2],[18400,"s",3],[18500,"s",2],[18600,"s",1],[18700,"s",2],[18800,"s",3],[18900,"s",2],[19000,"s",1],[19100,"s",2],[19200,"s",3],[19300,"s",2],[19400,"s",1],[19500,"s",2],[19600,"s",3],[19700,"s",2],[19800,"s",1],[19900,"s",3],[20000,"s",3],[20100,"s",2],[20200,"s",1],[20300,"s",2],[20400,"s",3],[20500,"s",2],[20600,"s",1],[20700,"s",3],[20800,"s",3],[20900,"s",2],[21000,"s",1],[21100,"s",2],[21200,"s",3],[21300,"s",1],[21400,"s",2],[21500,"s",2],[21600,"s",3],[21700,"s",2],[21800,"s",2],[21900,"s",2],[22000,"s",3],[22100,"s",2]]'::jsonb, '{"squirrel_every":10,"squirrel_stay":25,"chase_pts":200}', null)),
  array[2,1,-1,0,1,2,4,2,2,4,5,1,5,8,6,4], '... and ends on the same board, squirrel and all');
select is((select array[score, peak, swipes, chased] from public.pup_replay(123456789, '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2],[3100,"s",1],[3200,"s",2],[3300,"s",3],[3400,"s",2],[3500,"s",1],[3600,"s",2],[3700,"s",3],[3800,"s",2],[3900,"s",1],[4000,"s",2],[4100,"s",3],[4200,"s",2],[4300,"s",1],[4400,"s",2],[4500,"s",3],[4600,"s",2],[4700,"s",1],[4800,"s",2],[4900,"s",3],[5000,"s",2],[5100,"s",1],[5200,"s",2],[5300,"s",3],[5400,"s",2],[5500,"s",1],[5600,"s",2],[5700,"s",3],[5800,"s",2],[5900,"s",1],[6000,"s",3]]'::jsonb, '{"squirrel_every":10,"squirrel_stay":25,"chase_pts":200}', null)),
  array[672, 6, 60, 1], 'Sixty swipes score as on the phone');
select throws_ok($q$select * from public.pup_replay(123456789, '[[100,"s",0],[120,"s",2]]', '{}', null)$q$,
  'That try doesn''t add up.', 'Swipes under 40 ms apart are refused');
select throws_ok($q$select * from public.pup_replay(123456789, '[[100,"u"]]', '{}', null)$q$,
  'That try doesn''t add up.', 'Nothing to Rewind');
select throws_ok($q$select * from public.pup_replay(123456789, '[[100,"f",0]]', '{}', null)$q$,
  'That try doesn''t add up.', 'A Fetch of an empty cell');
select is(public.pup_can_move(array[1,2,1,2, 2,1,2,1, 1,2,1,2, 2,1,2,1]), false, 'A full board with no pairs is the end');
select is(public.pup_can_move(array[1,2,1,2, 2,1,2,1, 1,2,1,2, 2,1,2,2]), true, '... a pair left is not');
select is((public.pup_slide(array[1,1,1,1, 0,0,0,0, 2,-1,2,0, 0,0,0,0], 3)).board,
  array[2,2,0,0, 0,0,0,0, 2,-1,2,0, 0,0,0,0], 'Four Kibbles make two Treats; tiles stop at the squirrel');

-- ── Who can play ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.pup_state(:'today') ->> 'can_play')::boolean, false, 'Closed until Admin lets you in');
select throws_ok($q$select public.pup_start(current_date, 'today')$q$, 'Pup Up isn''t open yet.', '... and no try starts');
select throws_ok($q$select public.admin_set_pup_tester(auth.uid(), true)$q$, 'Admins only.', 'Only an admin adds testers');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.pup_state(:'today') ->> 'can_play')::boolean, true, 'Admins can play to test it');
select lives_ok(format('select public.admin_set_pup_tester(%L, true)', :'ann'), 'Ada lets Ann in');
select lives_ok(format('select public.admin_set_pup_tester(%L, true)', :'tess'), '... and Tess');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pup_state(:'today') ->> 'can_play')::boolean, false, 'Bob still waits');
reset role;

-- ── Ann's tries ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.pup_state(:'today') -> 'tries' ->> 'left')::int, 1, 'One counted try free');
select (public.pup_start(:'today', 'today') ->> 'id')::bigint as run1 \gset
select throws_ok($q$select public.pup_start(current_date, 'today')$q$, 'No tries left today. Move points open more.', 'The second needs Move points');
reset role;
select is((select seed from public.pup_runs where id = :'run1'), public.pup_day_seed(:'today', 1), 'Try 1 is the day''s seed, the same for everyone');
select is((select bones_balance from public.profiles where id = :'ann'), 25, 'The day''s first try pays the daily play Bones');
-- Played on the fixture's seed, so its numbers hold any day.
update public.pup_runs set seed = 123456789, started_at = now() - interval '1 minute' where id = :'run1';

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.pup_finish(%s, '[[100,"f",6]]', 'quit')$q$, :'run1'), 'That''s more than your bag holds today.',
  'A Fetch needs one in the bag') ;
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.pup_save(:'run1', '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2]]') ->> 'score')::int, 140, 'A try is kept as it goes');
select is((public.pup_state(:'today') -> 'open_run' ->> 'id')::bigint, :'run1'::bigint, '... and comes back to finish');
select public.pup_finish(:'run1', '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2]]', 'quit') as f1 \gset
reset role;
select is((:'f1'::jsonb ->> 'score')::int, 140, 'Finished: the server''s score');
select is((:'f1'::jsonb ->> 'place')::int, 1, 'First today');
select is((select ended from public.pup_runs where id = :'run1'), 'quit', 'Moves were left, so it''s a quit');

-- Free play: any time, never on the board.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.pup_start(:'today', 'free') ->> 'id')::bigint as run2 \gset
select public.pup_finish(:'run2', '[]', 'quit') as f2 \gset
select is((:'f2'::jsonb ->> 'day_score'), null, 'Free play doesn''t count');
select is((public.pup_board(:'today', 'today') ->> 'players')::int, 1, 'Ann is on today''s board');
reset role;
select is((select bones_balance from public.profiles where id = :'ann'), 25, 'The daily play Bones only once');

-- Tess (a test account) beats Ann but stays off the boards.
select tests.sign_in(:'tess');
set local role authenticated;
select (public.pup_start(:'today', 'today') ->> 'id')::bigint as run3 \gset
reset role;
update public.pup_runs set seed = 123456789, started_at = now() - interval '1 minute' where id = :'run3';
select tests.sign_in(:'tess');
set local role authenticated;
select public.pup_finish(:'run3', '[]', 'quit') as f3 \gset
reset role;
select is((public.pup_day_bests(:'today')).user_id, :'ann'::uuid, 'A test account isn''t on the board');

-- Ann's friend Bob gets in and passes her: Ann is told.
update public.pup_config set enabled = true where id;
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.pup_state(:'today') ->> 'can_play')::boolean, true, 'Admin''s switch opens it to everyone');
select (public.pup_start(:'today', 'today') ->> 'id')::bigint as run4 \gset
reset role;
update public.pup_runs set seed = 123456789, started_at = now() - interval '1 minute' where id = :'run4';
select tests.sign_in(:'bob');
set local role authenticated;
select public.pup_finish(:'run4', '[[100,"s",3],[200,"s",2],[300,"s",1],[400,"s",3],[500,"s",3],[600,"s",1],[700,"s",2],[800,"s",2],[900,"s",3],[1000,"s",2],[1100,"s",1],[1200,"s",2],[1300,"s",3],[1400,"s",2],[1500,"s",1],[1600,"s",2],[1700,"s",3],[1800,"s",2],[1900,"s",1],[2000,"s",2],[2100,"s",3],[2200,"s",2],[2300,"s",1],[2400,"s",2],[2500,"s",3],[2600,"s",1],[2700,"s",1],[2800,"s",2],[2900,"s",3],[3000,"s",2],[3100,"s",1],[3200,"s",2],[3300,"s",3],[3400,"s",2],[3500,"s",1],[3600,"s",2],[3700,"s",3],[3800,"s",2],[3900,"s",1],[4000,"s",2],[4100,"s",3],[4200,"s",2],[4300,"s",1],[4400,"s",2],[4500,"s",3],[4600,"s",2],[4700,"s",1],[4800,"s",2],[4900,"s",3],[5000,"s",2],[5100,"s",1],[5200,"s",2],[5300,"s",3],[5400,"s",2],[5500,"s",1],[5600,"s",2],[5700,"s",3],[5800,"s",2],[5900,"s",1],[6000,"s",3]]', 'quit') as f4 \gset
reset role;
select is(jsonb_array_length(:'f4'::jsonb -> 'passed'), 1, 'Bob passed Ann');
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'pup_pass'), 1, '... and she hears about it');

-- ── Admin ──
select tests.sign_in(:'ada');
set local role authenticated;
select is(jsonb_array_length(public.admin_pup_overview() -> 'testers'), 2, 'Admin sees the testers');
select lives_ok($q$select public.admin_set_pup_config('{"golden_bones": 50, "daily_bones": 10}')$q$, 'Admin sets the numbers');
reset role;
select is((select golden_bones from public.pup_config where id), 50, 'Golden Bone''s Bones changed');

select * from finish();
