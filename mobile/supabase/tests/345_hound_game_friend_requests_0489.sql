-- 0489: answering friend requests from the hound game, and add_friend_by_code.
select plan(16);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
delete from public.friendships where true;
update public.profiles set username = 'bobby' where id = :'bob';
insert into public.friendships (requester_id, recipient_id, status) values
  (:'bob', :'ann', 'pending'), (:'cat', :'ann', 'pending'), (:'dee', :'ann', 'pending'), (:'ann', :'eve', 'pending');
insert into public.user_blocks (blocker, blocked) values (:'ann', :'dee');
select id as bob_req from public.friendships where requester_id = :'bob' \gset
select id as cat_req from public.friendships where requester_id = :'cat' \gset
select id as dee_req from public.friendships where requester_id = :'dee' \gset
select id as eve_req from public.friendships where recipient_id = :'eve' \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(jsonb_array_length(public.hg_friend_requests()), 2, 'Two requests wait on Ann (the blocked one left out)');
select ok(public.hg_friend_requests() @> jsonb_build_array(jsonb_build_object('id', :'bob_req'::uuid, 'name', 'bobby')),
  'named by board_name: a stranger by username');
select throws_ok(format('select public.hg_answer_friend(%L, true)', :'eve_req'), 'That request isn''t there any more.', 'Ann can''t answer her own request');
select throws_ok(format('select public.hg_answer_friend(%L, true)', :'dee_req'), 'That request isn''t there any more.', 'nor a blocked person''s');
select is(public.hg_answer_friend(:'bob_req', true) ->> 'accepted', 'true', 'Yes accepts');
select throws_ok(format('select public.hg_answer_friend(%L, true)', :'bob_req'), 'You already answered that one.', 'and once only');
select is(public.hg_answer_friend(:'cat_req', false) ->> 'accepted', 'false', 'No declines');
reset role;
select is((select status from public.friendships where id = :'bob_req'), 'accepted', 'Bob and Ann are friends');
select is((select count(*)::int from public.friendships where id = :'cat_req'), 0, 'Cat''s request is gone');

-- add_friend_by_code: blocked reads as a wrong code; an automatic friendship turns real.
select friend_code as dee_code from public.profiles where id = :'dee' \gset
select friend_code as eve_code from public.profiles where id = :'eve' \gset
select friend_code as ann_code from public.profiles where id = :'ann' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.add_friend_by_code(%L)', :'dee_code'), 'That code doesn''t match anyone on Hound.', 'A blocked person''s code matches no one');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select throws_ok(format('select public.add_friend_by_code(%L)',   :'ann_code'),
  'That code doesn''t match anyone on Hound.', 'and the other way round');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format('select public.add_friend_by_code(%L)', :'eve_code'), 'A waiting request between them is accepted by the code');
reset role;
select is((select status from public.friendships where id = :'eve_req'), 'accepted', 'Ann and Eve are friends');

update public.friendships set auto = true where id = :'bob_req';
select friend_code as bob_code from public.profiles where id = :'bob' \gset
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format('select public.add_friend_by_code(%L)', :'bob_code'), 'A code between automatic friends works');
reset role;
select is((select auto from public.friendships where id = :'bob_req'), false, 'and makes the friendship real');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.add_friend_by_code(%L)', :'bob_code'), 'You''re already friends.', 'Real friends are already friends');
reset role;

select * from finish();
