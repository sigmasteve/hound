-- 0435: Seen receipts (each person's switch over Admin's default, both ways),
-- replies, who reacted, delete as a line with Undo, an organizer's removal,
-- and Admin's numbers.
select plan(20);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Ada', true) as ada \gset
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'cal', 'accepted'), (:'bob', :'cal', 'accepted');

select tests.sign_in(:'ann');
set local role authenticated;
select public.chat_create_group('Long-run crew', array[:'bob', :'cal']::uuid[]) as grp \gset
select public.chat_send(:'grp', 'text', 'Sat 6 AM?') ->> 'id' as msg \gset
reset role;
-- Ann wrote 10 minutes ago; Bob read 5 minutes ago, Cal 20 minutes ago.
update public.chat_messages set created_at = now() - interval '10 minutes' where id = :'msg';
update public.chat_members set last_read_at = now() - interval '5 minutes' where chat_id = :'grp' and user_id = :'bob';
update public.chat_members set last_read_at = now() - interval '20 minutes' where chat_id = :'grp' and user_id = :'cal';

select tests.sign_in(:'ann');
set local role authenticated;
select public.chat_messages_list(:'grp') -> 'seen' as seen \gset
select is((:'seen'::jsonb ->> 'total')::int, 2, 'Ann''s receipts: two others in the group');
select ok((select (p ->> 'read_at')::timestamptz > now() - interval '6 minutes' from jsonb_array_elements(:'seen'::jsonb -> 'people') p where p ->> 'name' = 'Bob'),
  '... Bob read after her message');
select ok((select (p ->> 'read_at')::timestamptz < now() - interval '15 minutes' from jsonb_array_elements(:'seen'::jsonb -> 'people') p where p ->> 'name' = 'Cal'),
  '... Cal hasn''t yet');
reset role;

-- Cal turns receipts off: he isn't counted, and he sees no one's.
select tests.sign_in(:'cal');
set local role authenticated;
select is((public.set_read_receipts(false) ->> 'on')::boolean, false, 'Cal turns read receipts off');
select is(public.chat_messages_list(:'grp') -> 'seen' ->> 'on', 'false', '... and sees no one''s');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.chat_messages_list(:'grp') -> 'seen' ->> 'total')::int, 1, 'Ann no longer counts Cal');
reset role;

-- Admin's default off: anyone who hasn't chosen.
update public.social_config set receipts_default = false where id;
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.my_read_receipts() ->> 'on')::boolean, false, 'Admin''s default off covers Bob, who hasn''t chosen');
reset role;
update public.social_config set receipts_default = true where id;

-- Bob replies and reacts.
select tests.sign_in(:'bob');
set local role authenticated;
select public.chat_send(:'grp', 'text', 'In!', null, :'msg') as reply \gset
select is(:'reply'::jsonb -> 'reply' ->> 'text', 'Sat 6 AM?', 'Bob''s reply quotes Ann''s message');
select is(:'reply'::jsonb -> 'reply' ->> 'name', 'Ann', '... with her name');
select is(public.chat_react(:'msg', '🔥') -> 'reactions' ->> '🔥', '1', 'Bob reacts 🔥');
select is(public.chat_reactors(:'msg') -> 0 -> 'people' -> 0 ->> 'name', 'Bob', 'Who reacted: Bob');
reset role;

-- Ann deletes hers: a line, and Undo.
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format('select public.chat_delete_message(%L)', :'msg'), 'Ann deletes her message');
select public.chat_messages_list(:'grp') -> 'messages' as msgs \gset
select is((select m ->> 'deleted' from jsonb_array_elements(:'msgs'::jsonb) m where m ->> 'id' = :'msg'), 'own', 'It stays as a line, deleted by its writer');
select ok((select m ->> 'body' is null and (m -> 'reactions') = '{}'::jsonb from jsonb_array_elements(:'msgs'::jsonb) m where m ->> 'id' = :'msg'),
  '... with no words or reactions');
select is((select (m -> 'reply' ->> 'deleted')::boolean from jsonb_array_elements(:'msgs'::jsonb) m where m ->> 'id' = :'reply'::jsonb ->> 'id'), true,
  'The reply''s quote says it was deleted');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format('select public.chat_undelete_message(%L)', :'msg'), 'It can''t come back now.', 'Only whoever deleted it can undo');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.chat_undelete_message(:'msg') ->> 'body', 'Sat 6 AM?', 'Undo brings it back');
reset role;

-- A club organizer removes a member's message.
insert into public.clubs (id, code, name, sport, is_public, created_by) values ('44444444-0000-0000-0000-000000000009', 'RUNX09', 'Runners', 'running', true, :'cal');
insert into public.club_members (club_id, user_id, role) values ('44444444-0000-0000-0000-000000000009', :'cal', 'owner'), ('44444444-0000-0000-0000-000000000009', :'dee', 'member');
select tests.sign_in(:'dee');
set local role authenticated;
select public.chat_club('44444444-0000-0000-0000-000000000009') as club \gset
select public.chat_send(:'club', 'text', 'buy my stuff') ->> 'id' as spam \gset
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select lives_ok(format('select public.chat_delete_message(%L)', :'spam'), 'The owner removes it');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select is((select m ->> 'deleted' from jsonb_array_elements(public.chat_messages_list(:'club') -> 'messages') m where m ->> 'id' = :'spam'), 'removed',
  'Dee sees it was removed');
reset role;

-- Admin's numbers.
select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_chat_extras_overview() ->> 'turned_off')::int >= 1, 'Admin sees who turned receipts off');
reset role;
select * from finish();
