-- 0546: today on Move's share card: the counts, and Admin's numbers.
select plan(10);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada') as ada \gset
select tests.new_user('Bot') as bot \gset
update public.profiles set is_admin = true where id = :'ada';
update public.profiles set is_test = true where id = :'bot';

-- Ann opens the sheet and shares the Stats card with her resting heart rate on.
select tests.sign_in(:'ann');
set local role authenticated;
select public.note_move_share('open', null, false, false, true, false, 2);
select public.note_move_share('share', 'stats', true, false, true, false, 2);
-- A switch that wasn't offered can't be on, and nonsense is dropped.
select public.note_move_share('share', 'yard3d', false, true, false, false, 5);
select public.note_move_share('bogus', 'stats', false, false, false, false, 0);
reset role;

select is((select count(*)::int from public.move_shares where user_id = :'ann'), 3, 'An open and two shares count; an unknown action doesn''t');
select is((select resting from public.move_shares where user_id = :'ann' and picture = 'stats'), true, 'Resting heart rate on, as offered');
select is((select breathless from public.move_shares where user_id = :'ann' and picture = 'yard3d'), false, 'Breathless minutes can''t be on when it wasn''t offered');
select is((select picture from public.move_shares where user_id = :'ann' and action = 'open'), null, 'An open has no picture');

-- Bob shares his hound card; the test account is left out of Admin's numbers.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_move_share('share', 'hound', false, true, false, true, 0);
reset role;
select tests.sign_in(:'bot');
set local role authenticated;
select public.note_move_share('share', 'stats', true, true, true, true, 1);
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_move_share_overview() as o \gset
select is((:'o'::jsonb ->> 'people_7d')::int, 2, 'Admin: people who shared this week (Ann and Bob, not the test account)');
select is((:'o'::jsonb ->> 'shares_7d')::int, 3, 'Admin: shares this week');
select is((:'o'::jsonb -> 'pictures' ->> 'stats')::int, 1, 'Admin: by picture');
select is((:'o'::jsonb ->> 'breathless_on_7d')::int, 1, 'Admin: breathless minutes switched on');
select is((:'o'::jsonb -> 'workouts' ->> '3+')::int, 1, 'Admin: by how many workouts');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok('select public.admin_move_share_overview()', 'Admins only.');
reset role;

select * from finish();
