-- 0433: Together, more social. Recordings shared with friends (each person's
-- switch over Admin's default), the route without its ends, cheers and
-- comments, one-on-one, group and club chats stored encrypted, blocks and
-- reports, Admin's overview and switches.
select plan(38);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Ada', true) as ada \gset
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'cal', 'accepted'), (:'bob', :'cal', 'accepted');

-- Bob runs 3 mi in Hound: a route ~2 km long, west to east.
insert into public.move_sessions (id, user_id, kind, ref, started_at, finished_at, minutes, pts)
  values ('33333333-0000-0000-0000-000000000001', :'bob', 'run', 'run', now() - interval '2 hours', now() - interval '90 minutes', 30, 0);
insert into public.move_routes (session_id, user_id, kind, distance_mi, climb_ft, steps, points)
  values ('33333333-0000-0000-0000-000000000001', :'bob', 'run', 3.0, 40, 4800,
    (select jsonb_agg(jsonb_build_array(33.75, -84.40 + i * 0.001)) from generate_series(0, 20) i));
-- Dee (not a friend) runs too.
insert into public.move_sessions (id, user_id, kind, ref, started_at, finished_at, minutes)
  values ('33333333-0000-0000-0000-000000000002', :'dee', 'run', 'run', now() - interval '3 hours', now() - interval '2 hours', 30);
insert into public.move_routes (session_id, user_id, kind, distance_mi, points)
  values ('33333333-0000-0000-0000-000000000002', :'dee', 'walk', 1.0, '[[33.7,-84.4],[33.71,-84.4]]');

select tests.sign_in(:'ann');
set local role authenticated;
select public.social_feed() as feed \gset
select is((select count(*)::int from jsonb_array_elements(:'feed'::jsonb) e where e ->> 'kind' = 'recording'), 1, 'Ann sees Bob''s run, not Dee''s');
select is((select e -> 'user' ->> 'name' from jsonb_array_elements(:'feed'::jsonb) e where e ->> 'kind' = 'recording'), 'Bob', '... with who ran it');
select ok((select jsonb_array_length(e -> 'points') between 2 and 16 from jsonb_array_elements(:'feed'::jsonb) e where e ->> 'kind' = 'recording'),
  'The route loses its first and last 322 m (21 points become fewer)');
select is((public.social_moving_today() ->> 'friends')::int, 2, 'Moving today counts her two friends');
select is(jsonb_array_length(public.social_friends()), 2, 'Her friends list');
reset role;

-- Bob turns sharing off: gone from Ann's feed, and the recording is closed.
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.set_share_recordings(false) ->> 'share_recordings')::boolean, false, 'Bob turns sharing off');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.social_feed()) e where e ->> 'kind' = 'recording'), 0, 'Off: Ann no longer sees it');
select throws_ok($q$select public.social_recording('33333333-0000-0000-0000-000000000001')$q$, 'That recording isn''t shared with you.', '... nor can open it');
reset role;
-- Back to Admin's default (null); Admin's default off hides it too.
update public.profiles set share_recordings = null where id = :'bob';
update public.social_config set share_default = false where id;
select tests.sign_in(:'ann');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.social_feed()) e where e ->> 'kind' = 'recording'), 0, 'Admin''s default off: hidden for anyone who hasn''t chosen');
reset role;
update public.social_config set share_default = true where id;

-- Cheers and comments.
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.social_cheer('rec:33333333-0000-0000-0000-000000000001') ->> 'cheers')::int, 1, 'Ann cheers Bob''s run');
select is((public.social_cheer('rec:33333333-0000-0000-0000-000000000001') ->> 'cheers')::int, 1, '... once');
select is(jsonb_array_length(public.social_comment_add('rec:33333333-0000-0000-0000-000000000001', 'Huge run!')), 1, 'Ann comments');
select throws_ok($q$select public.social_comment_add('rec:33333333-0000-0000-0000-000000000002', 'hi')$q$, 'You can''t comment on that.', 'Not on a stranger''s');
select is((public.social_comment_add('rec:33333333-0000-0000-0000-000000000001', 'what the shit') -> 1 ->> 'body'), 'what the s***', 'Swear words masked');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($q$select public.social_cheer('rec:33333333-0000-0000-0000-000000000001')$q$, 'Cheer your friends, not yourself.', 'Not your own');
select ok((select bool_and((c ->> 'can_delete')::boolean) from jsonb_array_elements(public.social_comments_list('rec:33333333-0000-0000-0000-000000000001')) c),
  'The owner can delete comments on their run');
reset role;

-- Chats: one-on-one with a friend, stored encrypted.
select tests.sign_in(:'ann');
set local role authenticated;
select public.chat_open_dm(:'bob') as dm \gset
select is(public.chat_open_dm(:'bob'), :'dm'::uuid, 'The same one-on-one each time');
select throws_ok(format('select public.chat_open_dm(%L)', :'dee'), 'You can message friends.', 'Not with a stranger');
select is(public.chat_send(:'dm', 'text', 'Beltline at 6?') ->> 'body', 'Beltline at 6?', 'Ann writes to Bob');
reset role;
select is((select body from public.chat_messages where chat_id = :'dm'), null, 'The table never holds the words ...');
select ok((select position('Beltline' in encode(body_enc, 'escape')) = 0 from public.chat_messages where chat_id = :'dm'), '... only ciphertext');
-- (A test's now() never moves: Bob last read a minute before.)
update public.chat_members set last_read_at = now() - interval '1 minute' where chat_id = :'dm' and user_id = :'bob';
update public.chat_messages set created_at = now() - interval '30 seconds' where chat_id = :'dm';
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.chat_unread_count(), 1, 'Bob has one unread');
select is(public.chat_messages_list(:'dm') -> 'messages' -> 0 ->> 'body', 'Beltline at 6?', 'Bob reads it');
select is(public.chat_unread_count(), 0, '... and it''s read');
select is(public.chat_list() -> 0 -> 'last' ->> 'text', 'Beltline at 6?', 'The inbox shows the last message');
select public.chat_send(:'dm', 'recording', null, '33333333-0000-0000-0000-000000000001') ->> 'id' as rmsg \gset
select is((public.chat_messages_list(:'dm') -> 'messages' -> 1 -> 'share' ->> 'distance_mi')::numeric, 3.0, 'A shared run shows its numbers');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.chat_react(:'rmsg', '🔥') -> 'reactions' ->> '🔥', '1', 'Ann reacts');
reset role;

-- A group of friends; a club's chat.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.chat_create_group(%L, array[%L]::uuid[])', 'Crew', :'dee'), 'Only your friends can be added.', 'Groups are friends only');
select public.chat_create_group('Long-run crew', array[:'bob', :'cal']::uuid[]) as grp \gset
select is((public.chat_messages_list(:'grp') ->> 'count')::int, 3, 'A group of three');
reset role;
insert into public.clubs (id, code, name, sport, is_public, created_by) values ('44444444-0000-0000-0000-000000000001', 'RUNX01', 'Runners', 'running', true, :'cal');
insert into public.club_members (club_id, user_id, role) values ('44444444-0000-0000-0000-000000000001', :'cal', 'owner'), ('44444444-0000-0000-0000-000000000001', :'dee', 'member');
select tests.sign_in(:'dee');
set local role authenticated;
select public.chat_club('44444444-0000-0000-0000-000000000001') as club \gset
select ok(public.chat_send(:'club', 'text', 'Sat 5K?') ->> 'id' is not null, 'A member writes in the club chat');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.chat_messages_list(%L)', :'club'), 'That chat isn''t yours.', 'Not a member, not her chat');
reset role;

-- Blocking and reporting.
select tests.sign_in(:'bob');
set local role authenticated;
select lives_ok(format('select public.social_block(%L)', :'ann'), 'Bob blocks Ann');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format('select public.chat_send(%L, %L, %L)', :'dm', 'text', 'hello?'), 'You can''t message them.', 'Blocked: no messages');
select is((select count(*)::int from jsonb_array_elements(public.social_feed()) e where e -> 'user' ->> 'name' = 'Bob'), 0, 'Blocked: Bob is out of her feed');
select lives_ok(format('select public.social_report(%L, %L, %L)', 'message', :'rmsg', 'spam'), 'Ann reports a message');
select throws_ok('select public.admin_social_overview()', 'Admins only.', 'Admin only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_social_overview() -> 'safety' ->> 'reports_open')::int, 1, 'Admin sees the report');
select is((public.admin_set_social_config('{"share_default": false, "push_preview": false}') -> 'config' ->> 'share_default')::boolean, false,
  'Admin turns sharing off by default');
reset role;

select * from finish();
