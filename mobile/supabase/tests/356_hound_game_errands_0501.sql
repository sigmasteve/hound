-- 0501: neighbors and errands in the hound game.
select plan(38);

select is((select count(*)::int from game.neighbors), 2, 'Tansy and the badger are on the list');
select is((select string_agg(id, ',' order by sort) from game.errands),
  'tansy-bridge,tansy-button,badger-bristle,badger-stones,tansy-logs,badger-visit', 'with the game''s six errands');
select is((select count(*)::int from game.errands where status = 'on' and who = 'everyone'), 6, 'all on, for everyone');
delete from game.errands where true;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';
select (now() at time zone 'utc')::date as d \gset
insert into game.levels (id, name, sort, moves, max_score) values ('raft', 'The raft', 5, 18, 25000) on conflict (id) do nothing;

-- Admin's editor.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_hg_save_errand('{"id":"x"}')$$, 'Admins only.', 'Only an admin saves an errand');
select throws_ok($$select public.admin_hg_errands_overview()$$, 'Admins only.', 'or reads the list');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_save_errand('{"id":"tansy-1","neighbor":"tansy","kind":"clue","title":"A word","ask":"Hello","status":"on","gives":{"stick":2}}')$$,
  'A clue saves');
select lives_ok($$select public.admin_hg_save_errand('{"id":"tansy-2","neighbor":"tansy","kind":"go","target":"park-stream","title":"The stream","ask":"Go look","after":"tansy-1","status":"on","gives":{"scent":1}}')$$,
  'A go that waits for the clue saves');
select lives_ok($$select public.admin_hg_save_errand('{"id":"badger-1","neighbor":"badger","kind":"bring","target":"stone","count":3,"title":"Stones","ask":"Bring stones","status":"on","weekly":true}')$$,
  'A weekly bring saves');
select lives_ok($$select public.admin_hg_save_errand('{"id":"badger-2","neighbor":"badger","kind":"play","target":"raft","title":"Raft","ask":"Play the raft","after":"raft","status":"draft"}')$$,
  'A draft play that waits for a puzzle saves');
select throws_ok($$select public.admin_hg_save_errand('{"id":"bad","neighbor":"tansy","kind":"bring","target":"stone","count":1,"title":"T","ask":"A","gives":{"stick":11}}')$$,
  'A reward is at most 10 of a material and 2 scents.', 'Rewards stop at 10 of a material');
select throws_ok($$select public.admin_hg_save_errand('{"id":"bad","neighbor":"tansy","kind":"clue","title":"T","ask":"A","gives":{"scent":3}}')$$,
  'A reward is at most 10 of a material and 2 scents.', 'and 2 scents');
select throws_ok($$select public.admin_hg_save_errand('{"id":"bad","neighbor":"tansy","kind":"clue","title":"Twenty-five letters long!","ask":"A"}')$$,
  'A title is 1 to 24 letters.', 'A title is 24 letters at most');
select throws_ok($$select public.admin_hg_save_errand('{"id":"bad","neighbor":"tansy","kind":"play","target":"moon","title":"T","ask":"A"}')$$,
  'Play needs one of the puzzles.', 'Play needs a real puzzle');
select throws_ok($$select public.admin_hg_save_errand('{"id":"bad","neighbor":"tansy","kind":"bring","target":"apple","count":1,"title":"T","ask":"A"}')$$,
  'Bring is sticks, stones or shells.', 'Bring is a material');
select throws_ok($$select public.admin_hg_save_errand('{"id":"tansy-1","neighbor":"tansy","kind":"clue","title":"A word","ask":"Hello","after":"tansy-2"}')$$,
  'That makes a circle: each errand would wait for the other.', 'No circles');
select lives_ok($$select public.admin_hg_save_errand('{"id":"later","neighbor":"tansy","kind":"clue","title":"Later","ask":"Soon","status":"on","first_day":"2099-01-01"}')$$,
  'One for later saves');
reset role;

-- The player.
select tests.sign_in(:'ann');
set local role authenticated;
select is((select array_agg(x ->> 'id' order by x ->> 'id') from jsonb_array_elements(public.hg_errands(:'d') -> 'errands') x),
  array['badger-1', 'tansy-1'], 'Only what''s open: not one waiting, a draft or one for later');
select is(public.hg_errands(:'d') -> 'errands' -> 0 -> 'gives', '{"stick": 2, "stone": 0, "shell": 0, "scent": 0}'::jsonb,
  'The reward has all four');
select throws_ok($$select public.hg_errand_step(gen_random_uuid(), 'moon', 'asked', current_date)$$, 'That isn''t on the list.', 'An unknown id is refused');
select throws_ok($$select public.hg_errand_step(gen_random_uuid(), 'tansy-2', 'asked', current_date)$$, 'That isn''t on the list.', 'and one not open yet');
select throws_ok($$select public.hg_errand_step(gen_random_uuid(), 'tansy-1', 'done', current_date)$$, 'Take the errand first.', 'Done needs asked');
select is(public.hg_errand_step('00000000-0000-0000-0000-000000000001', 'tansy-1', 'asked', :'d') -> 'open' ->> 'tansy-1', :'d',
  'Taking one');
select is(public.hg_errand_step('00000000-0000-0000-0000-000000000001', 'tansy-1', 'asked', :'d') ->> 'asked', :'d',
  'the same run again counts once');
select throws_ok(format($$select public.hg_errand_step(gen_random_uuid(), 'badger-1', 'asked', %L)$$, :'d'), 'One new errand a day.',
  'One new errand a day in the whole valley');
select is((public.hg_errand_step('00000000-0000-0000-0000-000000000002', 'tansy-1', 'done', :'d') ->> 'points')::int, 5,
  'Done adds 5 Valley points');
select is((public.hg_errand_step('00000000-0000-0000-0000-000000000002', 'tansy-1', 'done', :'d') ->> 'points')::int, 0,
  'once');
select is(public.hg_errands(:'d') -> 'done' ->> 'tansy-1', :'d', 'Done says when');
select ok(not (public.hg_errands(:'d') -> 'errands') @> '[{"id":"tansy-1"}]', 'and it isn''t open again');
select ok((public.hg_errands(:'d') -> 'errands') @> '[{"id":"tansy-2"}]', 'What it opened is open');
reset role;
select is((select pts from game.valley_points where user_id = :'ann' and kind = 'errand'), 5, 'outside the 40 a day, as kind errand');

-- Tomorrow: the badger's, and only one at a time a neighbor.
update game.errand_asks set day = day - 1, done_day = done_day - 1 where user_id = :'ann';
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$select public.hg_errand_step(gen_random_uuid(), 'badger-1', 'asked', %L)$$, :'d'), 'A new day, a new errand');
reset role;
update game.errand_asks set day = day - 1 where user_id = :'ann' and errand_id = 'badger-1';
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$select public.hg_errand_step('00000000-0000-0000-0000-000000000003', 'badger-1', 'done', %L)$$, :'d'), 'Finished');
reset role;
update game.errand_asks set day = day - 7, done_day = done_day - 6 where user_id = :'ann' and errand_id = 'badger-1';
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not (public.hg_errands(:'d') -> 'errands') @> '[{"id":"badger-1"}]', 'A weekly one waits 7 days');
reset role;
update game.errand_asks set done_day = done_day - 1 where user_id = :'ann' and errand_id = 'badger-1';
select tests.sign_in(:'ann');
set local role authenticated;
select ok((public.hg_errands(:'d') -> 'errands') @> '[{"id":"badger-1"}]', 'and is open again after');
reset role;

-- A tester sees drafts once what opens them is done.
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'tess', gen_random_uuid(), 'raft', :'d', 1, 100, 1, 60, true);
select tests.sign_in(:'tess');
set local role authenticated;
select ok((public.hg_errands(:'d') -> 'errands') @> '[{"id":"badger-2"}]', 'A test account sees a draft');
reset role;

-- Admin's switches and counts.
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok($$select public.admin_hg_set_neighbor('badger', null, false)$$, 'A neighbor switches off');
select is((select (x ->> 'asked')::int from jsonb_array_elements(public.admin_hg_errands_overview() -> 'errands') x where x ->> 'id' = 'tansy-1'),
  1, 'Admin counts asked');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not (public.hg_errands(:'d') -> 'errands') @> '[{"id":"badger-1"}]', 'and its errands go');
reset role;

select * from finish();
