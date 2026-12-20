-- 0447: the yard in 2D. 3D to start; the pick is kept with the view, counted
-- once per change, and on Admin's card.
select plan(7);

update public.today_yard_config set customize = true, tour = false where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_today_view() ->> 'look', '3d', 'The yard starts in 3D');
select throws_ok($$ select public.set_today_yard_look('4d') $$, 'Pick 3D or 2D.', 'Only 3D or 2D');
select is(public.set_today_yard_look('2d') ->> 'look', '2d', '2D can be picked');
select public.set_today_view('yard');
select is(public.my_today_view() ->> 'look', '2d', 'and is kept when the yard is picked');
select public.set_today_yard_look('2d');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_today_yard_overview() ->> 'on_2d')::int, 1, 'Admin counts who''s on the 2D yard');
select is((public.admin_today_yard_overview() -> 'week' -> 'look_two_d' ->> 'n')::int, 1, 'and a change once, not a repeat');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select public.set_today_yard_look('3d');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_today_yard_overview() ->> 'tried_2d')::int, 1, 'Back in 3D still counts as having tried 2D');
reset role;

select * from finish();
