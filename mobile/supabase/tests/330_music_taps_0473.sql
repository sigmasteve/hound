-- 0473: the Spotify and Apple Music buttons are counted by place and app,
-- only those two, and only Admin reads them.
select plan(4);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'bob');
set local role authenticated;
select public.note_music('spotify', 'still');
select public.note_music('apple', 'stretch');
select public.note_music('jukebox', 'still');
select throws_ok($q$select public.admin_music_overview()$q$, 'not authorized', 'Admins only');
reset role;
select is((select count(*)::int from public.music_taps), 2, 'Only Spotify and Apple Music are counted');

select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_music_overview() -> 'taps' ->> 'still_spotify', '1', 'Admin: taps by place and app');
select is(public.admin_music_overview() ->> 'people', '1', 'Admin: people who tapped');
reset role;

select * from finish();
