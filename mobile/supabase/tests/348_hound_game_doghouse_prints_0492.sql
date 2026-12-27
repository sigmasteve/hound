-- 0492: paw prints and gifts at a friend's doghouse in the hound game.
select plan(25);

-- Ann's friends: Bob, Cat, Eve. Bob and Cat are friends; Eve isn't Bob's.
-- Dee is a stranger; Steve an automatic friend.
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Steve') as steve \gset
delete from public.friendships where true;
insert into public.friendships (requester_id, recipient_id, status, auto) values
  (:'bob', :'ann', 'accepted', false), (:'cat', :'ann', 'accepted', false), (:'eve', :'ann', 'accepted', false),
  (:'cat', :'bob', 'accepted', false), (:'steve', :'ann', 'accepted', true);
select (now() at time zone 'utc')::date as d \gset

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_leave(:'ann', :'d', 'flower') ->> 'gift', 'flower', 'Bob leaves a print and a flower');
select throws_ok(format('select public.hg_leave(%L, %L, null)', :'ann', :'d'), 'You already left one today.', 'once a day');
select throws_ok(format('select public.hg_leave(%L, %L, %L)', :'cat', :'d', 'Hi!'), 'That isn''t a gift.', 'Only a gift from the list');
select throws_ok(format('select public.hg_leave(%L, %L, null)', :'cat', (:'d'::date - 5)), 'That isn''t today.', 'and only today');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select lives_ok(format('select public.hg_leave(%L, %L, %L)', :'ann', :'d', 'ball'), 'Cat leaves a ball');
reset role;
select tests.sign_in(:'eve');
set local role authenticated;
select lives_ok(format('select public.hg_leave(%L, %L, null)', :'ann', :'d'), 'Eve leaves a print');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select throws_ok(format('select public.hg_leave(%L, %L, null)', :'ann', :'d'), 'Only at a friend''s doghouse.', 'A stranger can''t');
reset role;
select tests.sign_in(:'steve');
set local role authenticated;
select throws_ok(format('select public.hg_leave(%L, %L, null)', :'ann', :'d'), 'Only at a friend''s doghouse.', 'nor an automatic friend');
reset role;

-- A visitor sees who left prints only if they're their own friends.
select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.hg_park(:'ann') -> 'prints'), 3, 'Bob sees three prints at Ann''s');
select is((select count(*)::int from jsonb_array_elements(public.hg_park(:'ann') -> 'prints') e where e ->> 'name' is null), 1,
  'Eve, not Bob''s friend, is a print with no name');
select is((select count(*)::int from jsonb_array_elements(public.hg_park(:'ann') -> 'prints') e where e ->> 'by' = :'eve'), 0, 'and no id');
select is((select e ->> 'gift' from jsonb_array_elements(public.hg_park(:'ann') -> 'prints') e where e ->> 'by' = :'bob'), 'flower',
  'Bob sees his own gift');
select is((select count(*)::int from jsonb_array_elements(public.hg_park(:'ann') -> 'prints') e where e ->> 'gift' is not null), 1, 'and no one else''s');
select is(public.hg_park(:'ann') ->> 'left_today', 'true', 'and that he left one today');
reset role;

-- At home.
select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.hg_left() -> 'prints'), 3, 'Ann has three prints');
select is(jsonb_array_length(public.hg_left() -> 'waiting'), 3, 'and three waiting');
select is(public.hg_take_left() -> 'gifts', '{"flower": 1, "ball": 1, "sticks": 0, "shell": 0}'::jsonb, 'She takes them in: a flower and a ball');
select is(public.hg_take_left() -> 'gifts', '{"flower": 0, "ball": 0, "sticks": 0, "shell": 0}'::jsonb, 'once');
select (public.hg_left() #>> '{prints,0,id}')::uuid as pid \gset
select lives_ok(format('select public.hg_wipe_left(%L)', :'pid'), 'She wipes a print');
select is(jsonb_array_length(public.hg_left() -> 'prints'), 2, 'and it''s gone');
select is(public.hg_set_leaving(false) ->> 'on', 'false', 'She closes her doghouse');
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format('select public.hg_leave(%L, %L, null)', :'ann', (:'d'::date + 1)), 'Their doghouse is closed to prints.', 'Closed: no prints');
reset role;

-- A block takes away what was left between them.
select tests.sign_in(:'bob');
set local role authenticated;
select lives_ok(format('select public.hg_leave(%L, %L, null)', :'cat', :'d'), 'Bob leaves a print at Cat''s');
reset role;
insert into public.user_blocks (blocker, blocked) values (:'cat', :'bob');
select is((select count(*)::int from game.left_at_home where (owner_id = :'cat' and visitor_id = :'bob') or (owner_id = :'bob' and visitor_id = :'cat')),
  0, 'Blocked: their prints are gone');
delete from public.friendships where requester_id = :'eve' and recipient_id = :'ann';
select is((select count(*)::int from game.left_at_home where visitor_id = :'eve'), 0, 'Unfriended: Eve''s print is gone');

select * from finish();
