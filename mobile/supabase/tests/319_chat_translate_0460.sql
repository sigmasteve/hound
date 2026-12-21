-- 0460: Translate in chats. Only a member's messages are read, a kept
-- translation is reused for the next reader, the day's limit holds, Always
-- translate is a person's own, and Admin's numbers.
select plan(16);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Ada', true) as ada \gset
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'cal', 'accepted'), (:'bob', :'cal', 'accepted');

select tests.sign_in(:'bob');
set local role authenticated;
select public.chat_create_group('Laufgruppe', array[:'ann', :'cal']::uuid[]) as grp \gset
select public.chat_send(:'grp', 'text', 'Morgen laufe ich 5 km mit meinem Hund.') ->> 'id' as m1 \gset
select public.chat_send(:'grp', 'text', 'Wer kommt mit?') ->> 'id' as m2 \gset
reset role;

-- Ann's state: on, not Always, 200 left.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.chat_translate_state(:'grp') ->> 'auto', 'false', 'Always translate starts off');
select is((public.chat_translate_state(:'grp') ->> 'left')::int, 200, '... with 200 a day');
reset role;

-- Eve isn't in the chat: nothing of it is read for her.
select is(jsonb_array_length(public.chat_translate_need(:'eve', array[:'m1']::uuid[], 'en') -> 'need'), 0, 'A stranger gets none of the chat''s words');
select ok(not has_function_privilege('authenticated', 'public.chat_translate_need(uuid, uuid[], text)', 'execute'), 'The phone can''t call the server''s side itself');

-- Ann's first: both need translating.
select is(jsonb_array_length(public.chat_translate_need(:'ann', array[:'m1', :'m2']::uuid[], 'en') -> 'need'), 2, 'Ann: two to translate');
select is(public.chat_translate_save(:'ann', 'en', 'claude-haiku-5-5', 120, 40,
  jsonb_build_array(jsonb_build_object('id', :'m1', 'from', 'de', 'text', 'Tomorrow I''m running 5 km with my dog.'),
                    jsonb_build_object('id', :'m2', 'from', 'de', 'text', 'Who''s coming?'))), 2, '... kept');
select is((select count(*)::int from public.chat_translations where body_enc is not null and lang = 'en'), 2, '... encrypted');
select is(public.chat_translate_left(:'ann'), 198, '... and counted to her day');

-- Cal reads the same in English: reused, free.
select is(public.chat_translate_need(:'cal', array[:'m1', :'m2']::uuid[], 'en') -> 'kept' -> 0 ->> 'from', 'de', 'Cal gets the kept one, from German');
select is(jsonb_array_length(public.chat_translate_need(:'cal', array[:'m1', :'m2']::uuid[], 'en') -> 'need'), 0, '... nothing left to translate');
select is(public.chat_translate_left(:'cal'), 200, '... and it doesn''t count to his day');

-- The limit: at 0 left, nothing more is sent to translate.
update public.chat_translate_config set per_day = 2 where id;
select is(jsonb_array_length(public.chat_translate_need(:'ann', array[:'m1']::uuid[], 'fr') -> 'need'), 0, 'Out of today''s: nothing more to translate');
select is(public.chat_translate_need(:'ann', array[:'m1']::uuid[], 'fr') ->> 'short', 'true', '... and it says so');
update public.chat_translate_config set per_day = 200 where id;

-- Always translate, Ann's alone.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.chat_set_auto_translate(:'grp', true) ->> 'auto', 'true', 'Ann turns on Always translate');
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select is(public.chat_translate_state(:'grp') ->> 'auto', 'false', '... Cal''s stays off');
reset role;

-- Admin's card.
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_chat_translate_overview() -> 'week' ->> 'made')::int, 2, 'Admin: 2 made this week');
reset role;

select * from finish();
