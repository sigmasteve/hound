-- 0549: Today's work shares are counted with their picture.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada') as ada \gset
update public.profiles set is_admin = true where id = :'ada';

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_move_share('open', null, false, false, false, false, 6);
select public.note_move_share('share', 'work', false, false, false, false, 6);
select public.note_move_share('share', 'nonsense', false, false, false, false, 6);
reset role;

select is((select count(*)::int from public.move_shares where user_id = :'ann' and picture = 'work'), 1, 'A Today''s work share keeps its picture');
select is((select count(*)::int from public.move_shares where user_id = :'ann' and action = 'share' and picture is null), 1, 'Nonsense is still dropped');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_move_share_overview() -> 'pictures' ->> 'work')::int, 1, 'Admin: by picture, Today''s work');
select is((public.admin_move_share_overview() -> 'pictures' ->> 'other')::int, 1, 'Admin: a share with no picture is other, not an error');
reset role;

select * from finish();
