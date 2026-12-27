-- 0508: Hound Legends players by version, and the newest version's links.
select plan(23);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';

select is(public.hg_version_parts('1.10.0 android 2026-12-26T21:04Z'), '{1,10,0}'::int[], 'A version reads as numbers');
select is(public.hg_version_parts('1.0.0 ipad'), '{1,0,0}'::int[], 'with or without when it was published');
select is(public.hg_version_parts('0.1.0'), null, 'The old fixed 0.1.0 is not known');
select is(public.hg_version_parts('1.0 ios'), null, 'and nor is anything else');
select ok(public.hg_version_parts('1.10.0 ios') > public.hg_version_parts('1.9.0 ios'), '1.10.0 sorts after 1.9.0');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_hello('1.0.0 android 2026-12-26T21:04Z') -> 'newest', 'null'::jsonb, 'No version set: newest is null');
select is((public.hg_hello(null) ? 'valley'), true, 'and the rest of the answer is there');
reset role;
select is((select version from game.players where user_id = :'ann'), '1.0.0 android 2026-12-26T21:04Z', 'A browser''s null keeps the last version');

select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_hello('1.9.0 ios 2026-12-20T10:00Z');
select throws_ok($$select public.admin_hg_versions_overview()$$, 'Admins only.', 'Only an admin sees the list');
select throws_ok($$select public.admin_hg_set_versions('2.0.0', null, null)$$, 'Admins only.', 'and changes the setting');
select throws_ok($$select * from game.version_config$$, '42501', null, 'The setting isn''t readable from the app');
reset role;

select tests.sign_in(:'cat');
set local role authenticated;
select public.hg_hello('1.10.0 ipad');
reset role;
select tests.sign_in(:'dan');
set local role authenticated;
select public.hg_hello('0.1.0');
reset role;
select tests.sign_in(:'tess');
set local role authenticated;
select public.hg_hello('1.0.0 ios');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok($$select public.admin_hg_set_versions('1.1', null, null)$$, 'A version reads like 1.1.0.', 'A version must read like 1.1.0');
select throws_ok($$select public.admin_hg_set_versions('1.10.0', 'http://x', null)$$, 'A link starts with https:// or itms-beta://.', 'and a link must be https or TestFlight');
select public.admin_hg_set_versions(' 1.10.0 ', 'itms-beta://', '') as o \gset
select is((:'o'::jsonb -> 'newest' ->> 'version'), '1.10.0', 'Admin sets the version');
select is((:'o'::jsonb ->> 'players')::int, 4, 'Test accounts are left out');
select is((select jsonb_agg(v ->> 'version') from jsonb_array_elements(:'o'::jsonb -> 'versions') v),
  '["1.0.0", "1.9.0", "1.10.0"]'::jsonb, 'Versions oldest first, as numbers');
select is((:'o'::jsonb -> 'unknown' -> 0 ->> 'id'), :'dan', 'An old 0.1.0 is Not known yet');
select is((:'o'::jsonb ->> 'on_newest')::int, 1, 'One on the newest');
select is((:'o'::jsonb ->> 'would_see')::int, 1, 'Only the iPhone behind sees it: no Android link');
select is((:'o'::jsonb -> 'versions' -> 0 -> 'people' -> 0 ->> 'phone'), 'android', 'Each person says their phone');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_hello(null) -> 'newest', '{"version": "1.10.0", "ios": "itms-beta://", "android": null}'::jsonb, 'hg_hello answers newest');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_set_versions('', 'itms-beta://', 'https://play.google.com/x') -> 'newest' -> 'version', 'null'::jsonb, 'A blank version clears it');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_hello(null) -> 'newest', 'null'::jsonb, 'and nobody sees a message');
reset role;

select * from finish();
