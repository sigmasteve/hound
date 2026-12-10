-- 0358: asking for notifications at a good moment, counted for Admin.
select plan(9);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bo') as bo \gset
select tests.new_user('Robot') as robot \gset
update public.profiles set is_test = true where id = :'robot';
update public.profiles set push_permission = 'undetermined' where id in (:'ann', :'bo');

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_push_ask('fetch_trail', 'shown');
select public.note_push_ask('fetch_trail', 'yes');
select public.note_push_ask('fetch_trail', 'granted');
select public.note_push_ask('made_up', 'shown');
select public.note_push_ask('joined', 'nope');
reset role;
select is((select count(*)::int from public.push_asks where user_id = :'ann'), 1, 'A place or answer it doesn''t know is dropped');
select is((select granted from public.push_asks where user_id = :'ann' and place = 'fetch_trail'), 1, 'Turned on after a run');

select tests.sign_in(:'bo');
set local role authenticated;
select public.note_push_ask('joined', 'shown');
select public.note_push_ask('joined', 'later');
select public.note_push_ask('joined', 'shown');
reset role;
select is((select shown from public.push_asks where user_id = :'bo' and place = 'joined'), 2, 'Shown twice');

select tests.sign_in(:'robot');
set local role authenticated;
select public.note_push_ask('joined', 'shown');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$ select public.admin_push_ask_overview() $$, 'Only admins can do that.', 'Admins only');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_push_ask_overview() as o \gset
reset role;
select is((:'o')::jsonb -> 'places' @> '[{"place": "joined", "shown": 1, "later": 1}]'::jsonb, true, 'Joined: one person (the test account left out), Not now');
select is((:'o')::jsonb -> 'places' @> '[{"place": "fetch_trail", "shown": 1, "yes": 1, "granted": 1}]'::jsonb, true, 'Fetch Trail: shown, Turn on, allowed');
select is((:'o')::jsonb -> 'reach' ->> 'not_asked', '2', 'Two never asked');
select is((:'o')::jsonb -> 'week' ->> 'asked', '2', 'Two asked this week');
select is((:'o')::jsonb -> 'week' ->> 'granted', '1', 'One said yes');

select * from finish();
