-- 0491: friends' parks in the hound game.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Steve') as steve \gset
delete from public.friendships where true;
insert into public.friendships (requester_id, recipient_id, status, auto) values
  (:'bob', :'ann', 'accepted', false), (:'dee', :'ann', 'accepted', false), (:'steve', :'ann', 'accepted', true), (:'cat', :'bob', 'accepted', false);
insert into public.user_blocks (blocker, blocked) values (:'dee', :'ann');

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($$select public.hg_save_park('{"built": {"park-gate": "lantern"}, "solved": ["bridge", "raft"]}')$$, 'Ann saves her park');
select throws_ok($$select public.hg_save_park('{"built": {"park-gate": "Hi Bob, I''m 8!"}}')$$, 'That park doesn''t look right.', 'No typed words as an item');
select throws_ok($$select public.hg_save_park('{"built": {}, "note": "hello"}')$$, 'That park doesn''t look right.', 'nor another field');
select throws_ok($$select public.hg_save_park('["bridge"]')$$, 'That park doesn''t look right.', 'nor anything but an object');
select throws_ok($$select public.hg_save_park('{"solved": [1]}')$$, 'That park doesn''t look right.', 'nor a puzzle that isn''t an id');
select throws_ok(format('select public.hg_save_park(%L)', jsonb_build_object('solved', (select jsonb_agg('p' || g) from generate_series(1, 201) g))),
  'That park doesn''t look right.', 'nor too many');
reset role;
select at as first_at from game.parks where user_id = :'ann' \gset
select pg_sleep(0.01);
select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_save_park('{"solved": ["bridge", "raft"], "built": {"park-gate": "lantern"}}');
reset role;
select is((select at from game.parks where user_id = :'ann'), :'first_at'::timestamptz, 'The same park again writes nothing');

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_park(:'ann') #>> '{built,park-gate}', 'lantern', 'A friend sees Ann''s park');
select is(public.hg_park(:'ann') -> 'solved', '["bridge", "raft"]'::jsonb, 'and what she solved');
select is(public.hg_park(:'cat') ->> 'at', null, 'A park never saved has no date (0492: no longer null itself)');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format('select public.hg_park(%L)', :'ann'), 'Only a friend''s park.', 'A stranger can''t');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select throws_ok(format('select public.hg_park(%L)', :'ann'), 'Only a friend''s park.', 'nor a friend blocking her');
reset role;
select tests.sign_in(:'steve');
set local role authenticated;
select throws_ok(format('select public.hg_park(%L)', :'ann'), 'Only a friend''s park.', 'nor an automatic friend');
reset role;
-- Your own goes through the game, not this.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.hg_park(%L)', :'ann'), 'Only a friend''s park.', 'Not your own through this');
reset role;

select * from finish();
