-- 0403: pace pings counted for Admin: splits heard, the mute, admins only.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_pace_ping(true);
select public.note_pace_ping(true);
select public.note_pace_ping(false, true);
select throws_ok($$select public.admin_pace_pings_overview()$$, 'Admins only.', 'Admins only');
reset role;

select is((select splits from public.pace_pings where user_id = :'ann'), 2, 'Two splits heard');
select ok((select muted from public.pace_pings where user_id = :'ann'), 'and muted');

select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_pace_pings_overview(), '{"heard": 1, "heard7d": 1, "splits": 2, "muted": 1}'::jsonb, 'Admin sees them');
reset role;

select * from finish();
