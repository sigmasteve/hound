-- 0464: Translate on comments. Only someone who can see the item gets its
-- comments' words, a kept translation is reused, and it shares the chats'
-- day limit.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Eve') as eve \gset
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'cal', :'bob', 'accepted');
update public.social_config set share_default = true where id;
insert into public.move_sessions (id, user_id, kind, ref, started_at, finished_at, minutes, pts)
  values ('33333333-0000-0000-0000-000000000009', :'bob', 'walk', 'walk', now() - interval '2 hours', now() - interval '90 minutes', 30, 0);
insert into public.move_routes (session_id, user_id, kind, distance_mi, climb_ft, steps, points)
  values ('33333333-0000-0000-0000-000000000009', :'bob', 'walk', 2.1, 30, 4880, '[[33.7,-84.4],[33.71,-84.4],[33.72,-84.41]]');

-- Cal comments in Hindi on Bob's walk.
select tests.sign_in(:'cal');
set local role authenticated;
select public.social_comment_add('rec:33333333-0000-0000-0000-000000000009', 'नमस्ते स्टीव आप कैसे है ?') -> 0 ->> 'id' as c1 \gset
reset role;

select ok(not has_function_privilege('authenticated', 'public.comment_translate_need(uuid, uuid[], text)', 'execute'), 'The phone can''t call it itself');
select is(jsonb_array_length(public.comment_translate_need(:'eve', array[:'c1']::uuid[], 'en') -> 'need'), 0, 'A stranger gets none of its words');
select is(jsonb_array_length(public.comment_translate_need(:'bob', array[:'c1']::uuid[], 'en') -> 'need'), 1, 'Bob: one to translate');
select is(public.comment_translate_save(:'bob', 'en', 'claude-haiku-5-5', 50, 10,
  jsonb_build_array(jsonb_build_object('id', :'c1', 'from', 'hi', 'text', 'Hello Steve, how are you?'))), 1, '... kept');
select is((select count(*)::int from public.social_comment_translations where body_enc is not null), 1, '... encrypted');
select is(public.chat_translate_left(:'bob'), 199, '... counted to the same day as chats');
select is(public.comment_translate_need(:'ann', array[:'c1']::uuid[], 'en') -> 'kept' -> 0 ->> 'text', 'Hello Steve, how are you?', 'Ann gets the kept one');
select is(public.comment_translate_save(:'eve', 'fr', 'm', 0, 0,
  jsonb_build_array(jsonb_build_object('id', :'c1', 'text', 'Bonjour'))), 0, 'A stranger can''t keep one');
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_chat_translate('comment_tap');
reset role;
select is((select count(*)::int from public.chat_translate_events where kind = 'comment_tap'), 1, 'Comment taps are counted');
select * from finish();
