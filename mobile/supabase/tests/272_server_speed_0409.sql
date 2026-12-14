-- 0409: Server speed for admins only, its groups and the first "before" (the
-- Dec 14 export), the Move points check, and Reset saving a new "before".
select plan(8);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_server_speed()', 'Admins only.');
select throws_ok('select public.admin_server_speed_reset()', 'Admins only.');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_server_speed() ->> 'available')::boolean, true, 'The counts can be read');
select is(jsonb_array_length(public.admin_server_speed() -> 'groups'), 10, 'Ten groups');
select is(public.admin_server_speed() -> 'groups' -> 0 ->> 'key', 'open', 'Opening Hound first');
select is(public.admin_server_speed() -> 'before' ->> 'label', 'Your export, Dec 14', 'The export is the first before');
select ok((public.admin_server_speed() -> 'move_check') ? 'differ', 'The Move points check answers');
select alike(public.admin_server_speed_reset() -> 'before' ->> 'label', 'Before %', 'Reset saves the numbers as the new before');
reset role;

select * from finish();
