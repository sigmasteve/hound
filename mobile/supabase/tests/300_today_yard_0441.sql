-- 0441: Today as your hound's yard. Off until Admin turns it on, except for
-- admins and test accounts; the tour once Admin turns it on, once; the pick
-- kept, falling back to Classic if the yard closes; counts; Admin only for admins.
select plan(17);

update public.today_yard_config set customize = false, tour = false where id;

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_today_view() ->> 'view', 'classic', 'Everyone starts on Classic');
select is((public.my_today_view() ->> 'can_pick')::boolean, false, 'and can''t pick the yard while Admin''s switch is off');
select is((public.my_today_view() ->> 'tour')::boolean, false, 'and sees no tour');
select throws_ok($$ select public.set_today_view('yard') $$, 'The yard isn''t open yet.', 'Picking it is refused');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.my_today_view() ->> 'can_pick')::boolean, true, 'An admin can try it first');
select is(public.set_today_view('yard') ->> 'view', 'yard', 'and pick it');
select is((public.admin_set_today_yard('{"customize": true}') ->> 'customize')::boolean, true, 'Admin puts it in Customize Today');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.my_today_view() ->> 'can_pick')::boolean, true, 'Then anyone can pick it there');
select is((public.my_today_view() ->> 'tour')::boolean, false, 'with no tour yet');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_set_today_yard('{"customize": false, "tour": true}') ->> 'tour')::boolean, true, 'Admin turns the tour on');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.my_today_view() ->> 'tour')::boolean, true, 'Then the tour shows');
select is(public.set_today_view('yard', 'yes') ->> 'view', 'yard', 'Yes picks the yard');
select is((public.my_today_view() ->> 'tour')::boolean, false, 'and the tour is done');
select public.set_today_view('classic');
select is(public.my_today_view() ->> 'view', 'classic', 'Classic is one tap back');
select public.note_today_yard('tap_games');
select public.note_today_yard('tap_games');
select throws_ok($$ select public.admin_today_yard_overview() $$, 'Admins only.', 'Admin''s numbers are for admins');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_today_yard_overview() -> 'week' -> 'tap_games' ->> 'n')::int, 2, 'Taps are counted');
select is((public.admin_today_yard_overview() ->> 'back_to_classic')::int, 1, 'and who went back to Classic');
reset role;

select * from finish();
