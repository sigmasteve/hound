-- 0332: a recording shown live on the lock screen, and taps on it, for Admin.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('walk') ->> 'id') as walk \gset
select public.note_recording_live(:'walk', 'ios');
select public.note_recording_live(:'walk', 'tap');
select public.note_recording_live(:'walk', 'tap');
select public.note_recording_live(:'walk', 'nope');
reset role;
select is((select live_display from public.move_sessions where id = :'walk'), 'ios', 'Shown live on an iPhone');
select is((select live_taps from public.move_sessions where id = :'walk'), 2, 'Two taps on it');

-- Someone else's recording can't be marked.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_recording_live(:'walk', 'tap');
select public.note_recording_live(:'walk', 'android');
reset role;
select is((select live_taps from public.move_sessions where id = :'walk'), 2, 'Not by someone else');
select is((select live_display from public.move_sessions where id = :'walk'), 'ios', '... either way');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_record_reps_overview() -> 'record' ->> 'live_7d')::int, 1, 'Admin: one shown live this week');
select is((public.admin_record_reps_overview() -> 'record' ->> 'live_taps_7d')::int, 2, '... and its taps');
reset role;

select * from finish();
