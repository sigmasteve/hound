-- 0520: no email codes for names, and Hound Legends asks for a username.
select plan(24);

-- A sign-up with no name (Apple's private relay, second time round).
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000a520', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        '58v9cr4fn2@privaterelay.appleid.com', '{}'::jsonb, now(), now());
\set apple '00000000-0000-0000-0000-00000000a520'
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set last_active_at = now() where id = :'ann';

select is((select name from public.profiles where id = :'apple'), 'Hound user', 'No name from sign-up is Hound user, never the email');
select is((select initials from public.profiles where id = :'apple'), 'H', 'with H for initials');
select is((select name from public.profiles where id = :'ann'), 'Ann', 'A name from sign-up is kept');

select ok(public.profile_name_is_default(:'apple'), 'Hound user is a default name');
-- An older account, named after its email before 0520.
update public.profiles set name = '58V9CR4FN2' where id = :'apple';
select ok(public.profile_name_is_default(:'apple'), 'The start of their own email is too, in any case');
select ok(not public.profile_name_is_default(:'ann'), 'A real name is not');
update public.profiles set name = 'x7q2kd9p' where id = :'bob';
select ok(not public.profile_name_is_default(:'bob'), 'A chosen name that only looks random is not');

-- The game: a Hound account with a real name and no username isn't asked.
select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_hello('1.2.0 ios') as h \gset
select is((:'h'::jsonb -> 'username'), 'null'::jsonb, 'hg_hello says there is no username');
select is((:'h'::jsonb ->> 'ask_username')::boolean, false, 'but a Hound player with a real name is not asked');
select is((:'h'::jsonb ? 'valley'), true, 'and the rest of the answer is as it was');
reset role;

select tests.sign_in(:'apple');
set local role authenticated;
select is((public.hg_hello('1.2.0 ios') ->> 'ask_username')::boolean, true, 'A code for a name is asked');
select is(public.hg_set_username('ab'), '{"ok": false, "why": "format"}'::jsonb, 'Too short');
select is(public.hg_set_username('sam smith'), '{"ok": false, "why": "format"}'::jsonb, 'No spaces');
select is(public.hg_set_username('big_dick_99'), '{"ok": false, "why": "not_allowed"}'::jsonb, 'The word filter');
reset role;

update public.profiles set username = 'Bobby' where id = :'bob';
select tests.sign_in(:'apple');
set local role authenticated;
select is(public.hg_set_username('bobby'), '{"ok": false, "why": "taken"}'::jsonb, 'Taken, ignoring case');
select is(public.hg_set_username(' Mossy_1 '), '{"ok": true, "name": "Mossy_1", "username": "Mossy_1"}'::jsonb, 'Saved, trimmed');
reset role;
select is((select use_username from public.profiles where id = :'apple'), true, 'and they go by it');
select is((select name from public.profiles where id = :'apple'), 'Mossy_1', 'The default name became the username');
select is((select initials from public.profiles where id = :'apple'), 'M', 'with its initial');
select is((select raw_user_meta_data from auth.users where id = :'apple'), '{}'::jsonb, 'The sign-in account still has no name, so Hound asks for one');

select tests.sign_in(:'apple');
set local role authenticated;
select is(public.hg_hello(null) -> 'username', '"Mossy_1"'::jsonb, 'hg_hello gives the username');
select is((public.hg_hello(null) ->> 'ask_username')::boolean, false, 'and stops asking');
select is(public.hg_set_username('Mossy_2') ->> 'name', 'Mossy_1', 'A name that isn''t a default stays when the username changes');
reset role;

select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '{}', true);
select throws_ok($$select public.hg_set_username('Someone')$$, 'Sign in first.', 'Signed out, nothing');

select * from finish();
