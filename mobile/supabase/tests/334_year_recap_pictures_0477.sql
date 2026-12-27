-- 0477: the year card's picture is counted when a card goes out, and Admin
-- sees the counts by picture.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
update public.year_recap_config set year = 2026, preview = true, enabled = true where id;

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_year_recap('share');
select public.note_year_recap('pic_yard3d');
select public.note_year_recap('pic_yard3d');
select public.note_year_recap('pic_hound');
select throws_ok($q$select public.note_year_recap('pic_moon')$q$, 'Unknown action.', 'Only the four pictures are noted');
reset role;
select is((select pictures from public.year_recap_views where user_id = :'ann' and year = 2026),
  '{"yard3d": 2, "hound": 1}'::jsonb, 'Each picture counted');
select is((select shares from public.year_recap_views where user_id = :'ann' and year = 2026), 1, 'Shares counted as before');

select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_year_recap_overview() -> 'pictures', '{"yard3d": 2, "hound": 1}'::jsonb, 'Admin sees them by picture');
reset role;

select * from finish();
