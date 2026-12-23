-- 0468: Recover. A stretch from the library counts as stretching, Just
-- stretch counts its first hour (Admin's number), the counts, and Admin.
select plan(14);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_start('routine', 'stretch_run') ->> 'id' as run_id \gset
reset role;
update public.move_sessions set started_at = now() - interval '6 minutes' where id = :'run_id';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.move_session_finish(:'run_id', 6, false, null, null) ->> 'activity', 'stretching', 'A runner''s stretch is stretching');
select public.move_session_start('routine', 'stretch_open') ->> 'id' as open_id \gset
reset role;
update public.move_sessions set started_at = now() - interval '95 minutes' where id = :'open_id';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'open_id', 95, false, null, null) as fin \gset
select is((:'fin'::jsonb) ->> 'minutes', '60', 'Just stretch counts its first 60 minutes');
select is((:'fin'::jsonb) ->> 'activity', 'stretching', '... as stretching');
select ok(((:'fin'::jsonb) ->> 'pts')::int > 0, '... with Move points');
select public.move_session_start('routine', 'stretch_open') ->> 'id' as open2 \gset
reset role;
update public.move_sessions set started_at = now() - interval '20 minutes' where id = :'open2';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.move_session_finish(:'open2', 20, false, null, null) ->> 'minutes', '20', 'A shorter one counts in full');
select public.move_session_start('routine', 'full10') ->> 'id' as full_id \gset
reset role;
update public.move_sessions set started_at = now() - interval '90 minutes' where id = :'full_id';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.move_session_finish(:'full_id', 90, false, null, null) ->> 'minutes', '90', 'Other routines aren''t capped');

select public.note_stretch('pick_tap', 'stretch_run');
select public.note_stretch('pick_tap', 'stretch_run');
select public.note_stretch('record_tap', 'stretch_ride');
select public.note_stretch('made_up', 'x');
reset role;
select is((select sum(n)::int from public.stretch_events where user_id = :'ann' and what = 'pick_tap'), 2, 'Taps are counted');
select is((select count(*)::int from public.stretch_events where user_id = :'ann' and what = 'made_up'), 0, 'Unknown counts are ignored');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_stretch_overview()$q$, 'not authorized', 'Admins only');
select throws_ok($q$select public.admin_set_stretch_config(30)$q$, 'not authorized', 'Admins only, to change it');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_stretch_overview() as ov \gset
select is((:'ov'::jsonb) -> 'tried', '1'::jsonb, 'Admin: one person stretched');
select is((:'ov'::jsonb) -> 'open' -> 'capped_30d', '1'::jsonb, '... one open session reached the cap');
select throws_ok($q$select public.admin_set_stretch_config(2)$q$, 'From 5 to 240 minutes.', 'A sensible cap');
select is(public.admin_set_stretch_config(45) -> 'open_max_min', '45'::jsonb, 'Admin sets the cap');
reset role;

