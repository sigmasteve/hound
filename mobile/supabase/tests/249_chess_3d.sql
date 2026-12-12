-- 0380: Hound Chess in 3D notes each person's view and set for Admin.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss') as boss \gset
update public.profiles set is_admin = true where id = :'boss';

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_chess_view('3d', 'hound', true);
select public.note_chess_view('3d', 'marble', false);
select public.note_chess_view('3d', 'marble', true);
select public.note_chess_view('4d', 'marble', true);
reset role;

select is((select array[view, piece_set] from public.chess_views where user_id = :'ann'), array['3d', 'marble'], 'The latest view and set are kept');
select is((select array[opens, switches] from public.chess_views where user_id = :'ann'), array[2, 1], 'Opens and switches are counted, a bad view ignored');
select ok((select first_marble is not null from public.chess_views where user_id = :'ann'), 'Marble tried is noted');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_chess_view_overview()', 'not authorized', 'Only an admin reads the numbers');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_chess_view_overview() ->> 'marble')::int, 1, 'Admin sees who plays with Marble');
select is((public.admin_chess_view_overview() ->> 'tried_3d')::int, 1, '... and who tried 3D');
reset role;

select * from finish();
