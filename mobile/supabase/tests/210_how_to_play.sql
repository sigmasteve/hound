-- 0336: "How to play" cards. Seen, closed and opened again are counted per
-- game, for admins only; nonsense is ignored.
select plan(6);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_howto('fetch_trail', 'shown', 1);
select public.note_howto('fetch_trail', 'closed', 1);
select public.note_howto('fetch_trail', 'reopened', 1);
select public.note_howto('fetch_trail', 'reopened', 1);
select public.note_howto('fetch_trail', 'jumped', 1);
select throws_ok($q$select public.admin_howto_overview()$q$, 'not authorized', 'Admin''s numbers are for admins');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_howto('fetch_trail', 'shown', 1);
reset role;

select is((select count(*)::int from public.howto_events), 5, 'An unknown action isn''t kept');
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_howto_overview() -> 'fetch_trail' ->> 'shown')::int, 2, 'Two saw it');
select is((public.admin_howto_overview() -> 'fetch_trail' ->> 'closed')::int, 1, 'One closed it');
select is((public.admin_howto_overview() -> 'fetch_trail' ->> 'reopened')::int, 1, 'One opened it again');
select is((public.admin_howto_overview() -> 'fetch_trail' ->> 'reopens')::int, 2, '... twice');
reset role;

select * from finish();
