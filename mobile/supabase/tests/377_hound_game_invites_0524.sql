-- 0524: invite codes for Hound Legends, who brought whom, the lanterns.
select plan(37);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Old') as old \gset
select tests.new_user('Tess') as tess \gset
delete from public.friendships where true;
update public.profiles set is_test = true where id = :'tess';
update public.profiles set username = 'annie' where id = :'ann';
update public.profiles set is_default_friend = true where id = :'boss';
insert into public.user_blocks (blocker, blocked) values (:'ann', :'dee');
-- Old has played Legends for a month; Cat has Steve as their automatic friend.
insert into game.players (user_id, first_at) values (:'old', now() - interval '30 days');
insert into public.friendships (requester_id, recipient_id, status, auto) values (:'boss', :'cat', 'accepted', true);

select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_invite_code() as ann_code \gset
select ok(:'ann_code' ~ '^[a-z2-9]{10}$', 'A code is 10 letters and digits');
select is(public.hg_invite_code(), :'ann_code', 'and the same every time');
select is(public.hg_invite_use(:'ann_code') ->> 'why', 'self', 'Your own code');
select throws_ok($$select * from game.invite_codes$$, '42501', null, 'Codes aren''t readable from the app');
reset role;

-- Signed out, the site's lookup.
select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select is(public.hg_invite_who(:'ann_code') ->> 'name', 'annie', 'Signed out: the owner by username');
select is(public.hg_invite_who('zzzzzzzzzz'), null, 'A wrong code: nothing');
select is(public.hg_invite_who('<script>'), null, 'Not a code: nothing');
select throws_ok(format('select public.hg_invite_use(%L)', :'ann_code'), '42501', null, 'Using one needs a sign-in');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_invite_use(:'ann_code'), '{"ok": true, "why": null, "name": "annie"}'::jsonb, 'Bob uses Ann''s code');
select is(public.hg_invite_use(:'ann_code'), '{"ok": true, "why": null, "name": "annie"}'::jsonb, 'and again: the same answer');
select is(public.hg_invite_use('ZZZZZZZZZZ') ->> 'why', 'not_found', 'A wrong code');
reset role;
select is((select status from public.friendships where requester_id = :'bob' and recipient_id = :'ann'), 'pending', 'A normal friend request, waiting on Ann');
select is((select inviter from game.invites where invitee = :'bob'), :'ann'::uuid, 'Ann brought Bob in');
select ok((select new_account from game.invites where invitee = :'bob'), 'Bob''s account is new');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_friend_requests() #>> '{0,invited}', 'true', 'Ann sees the request came from her code');
select public.hg_answer_friend((public.hg_friend_requests() #>> '{0,id}')::uuid, true);
select is(public.hg_friends() #>> '{0,invited}', 'false', 'Friends now, but Bob hasn''t won the bridge');
reset role;
select is((select completed_at from game.invites where invitee = :'bob'), null, 'Not complete yet');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'bob', gen_random_uuid(), 'bridge', current_date, 1, 900, 0, 60, false);
select is((select completed_at from game.invites where invitee = :'bob'), null, 'A lost round doesn''t count');
insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won)
values (:'bob', gen_random_uuid(), 'bridge', current_date, 1, 4000, 2, 60, true);
select ok((select completed_at from game.invites where invitee = :'bob') is not null, 'Won the bridge: complete');
update public.profiles set last_active_at = now() where id = :'bob';

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_friends() #>> '{0,invited}', 'true', 'Lantern: invited');
select is(public.hg_friends() #>> '{0,fitness}', 'true', 'Lantern: Bob has opened Hound: Fitness');
select is(public.hg_friends() #>> '{0,plays}', 'false', 'and hasn''t opened Legends');
reset role;

-- Already friends, blocked, an old player, a test account, the automatic friend.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_invite_use(:'ann_code') ->> 'ok', 'true', 'Bob''s invite still answers the same once friends');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select is(public.hg_invite_use(:'ann_code') ->> 'why', 'not_found', 'Blocked: no match');
reset role;
select tests.sign_in(:'old');
set local role authenticated;
select is(public.hg_invite_use(:'ann_code') ->> 'ok', 'true', 'An old player gets the request');
reset role;
select ok(not exists (select 1 from game.invites where invitee = :'old'), 'but wasn''t brought in');
select tests.sign_in(:'tess');
set local role authenticated;
select public.hg_invite_use(:'ann_code');
reset role;
select ok(not exists (select 1 from game.invites where invitee = :'tess'), 'A test account is never recorded');

select tests.sign_in(:'boss');
set local role authenticated;
select public.hg_invite_code() as boss_code \gset
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select is(public.hg_invite_use(:'boss_code') ->> 'ok', 'true', 'Cat uses Steve''s code');
reset role;
select is((select status || ' ' || auto::text from public.friendships where requester_id = :'boss' and recipient_id = :'cat'),
  'accepted true', 'Cat keeps Steve as an automatic friend while the ask waits');
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.hg_friend_requests() #>> '{0,user_id}', :'cat', 'Steve sees Cat''s ask');
select is(public.hg_answer_friend((public.hg_friend_requests() #>> '{0,id}')::uuid, false) ->> 'accepted', 'false', 'Steve says no');
select is(jsonb_array_length(public.hg_friend_requests()), 0, 'and the ask is gone');
reset role;
select is((select status || ' ' || auto::text from public.friendships where requester_id = :'boss' and recipient_id = :'cat'),
  'accepted true', 'Cat still has Steve as an automatic friend');
select tests.sign_in(:'cat');
set local role authenticated;
select public.hg_invite_use('zzzzzzzzzz');
reset role;
delete from game.invite_tries where user_id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select is(public.hg_invite_use(:'boss_code') ->> 'ok', 'true', 'Cat asks again');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select public.hg_answer_friend((public.hg_friend_requests() #>> '{0,id}')::uuid, true);
reset role;
select is((select status || ' ' || auto::text from public.friendships where requester_id = :'boss' and recipient_id = :'cat'),
  'accepted false', 'Steve says yes: a real friendship');
select ok((select accepted_at from game.invites where invitee = :'cat') is not null, 'and the invite counts it accepted');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_invites_overview() ->> 'complete')::int, 1, 'Admin counts one complete invite');
reset role;
