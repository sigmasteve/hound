-- 0511: opening Hound Legends from Hound (who has it, the taps, Admin's counts).
select plan(12);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_hound_game() ->> 'played', 'false', 'Before the game: not played');
select public.hg_hello('1.1.0 android 2026-12-26T21:04Z');
select is(public.my_hound_game() ->> 'played', 'true', 'After the game says hello: played');
select is(public.my_hound_game() ->> 'phone', 'android', 'with the kind of phone');
select ok((public.my_hound_game() ->> 'last_at') is not null, 'and when');
select public.note_legends('yard', 'seen');
select public.note_legends('yard', 'seen');
select public.note_legends('yard', 'tap');
select public.note_legends('yard', 'game');
select public.note_legends('yard', 'tap');
select public.note_legends('yard', 'nonsense');
select throws_ok($$select * from game.legends_opens$$, '42501', null, 'The counts aren''t readable from the app');
select throws_ok($$select public.admin_hg_legends_opens_overview()$$, 'Admins only.', 'Only an admin sees them');
reset role;
select is((select n from game.legends_opens where user_id = :'ann' and what = 'seen'), 1, 'Seen counts once a day');
select is((select n from game.legends_opens where user_id = :'ann' and what = 'tap'), 2, 'Taps add up');
select is((select count(*)::int from game.legends_opens where user_id = :'ann'), 3, 'An unknown kind is ignored');

select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_hello('0.1.0');
select is(public.my_hound_game() ->> 'phone', null, 'An old version: the phone isn''t known');
select public.note_legends('kennel', 'tap');
select public.note_legends('kennel', 'site');
reset role;
select tests.sign_in(:'tess');
set local role authenticated;
select public.hg_hello('1.1.0 ios');
select public.note_legends('yard', 'tap');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_hg_legends_opens_overview() as o \gset
select is((:'o'::jsonb ->> 'players_30d')::int, 1, 'Players the signpost is for: a known phone, no test accounts');
select is((select (r ->> 'people')::int from jsonb_array_elements(:'o'::jsonb -> 'rows') r
           where r ->> 'place' = 'yard' and r ->> 'what' = 'tap'), 1, 'Yard taps by people, test accounts out');
reset role;

select * from finish();
