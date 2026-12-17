-- 0426: auto-pause on recorded runs.
select plan(5);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_record_start('run') ->> 'id') as s \gset
select lives_ok(format('select public.note_auto_pause(%L, true, 3, 125)', :'s'), 'A run with its stops');
reset role;
select is((select (auto_pause, auto_pauses, auto_paused_s)::text from public.move_sessions where id = :'s'), '(t,3,125)', 'Kept on the session');

-- Someone else's session is left alone.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_auto_pause(:'s', false, 0, 0);
select (public.move_record_start('hike') ->> 'id') as h \gset
select public.note_auto_pause(:'h', false, 0, 0);
reset role;
select is((select auto_pauses from public.move_sessions where id = :'s'), 3, 'Only your own session');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_auto_pause_overview() as o \gset
reset role;
select is(((:'o'::jsonb ->> 'on_7d')::int, (:'o'::jsonb ->> 'off_7d')::int, (:'o'::jsonb ->> 'stops_7d')::int, (:'o'::jsonb ->> 'paused_min_7d')::int)::text,
  '(1,1,3,2)', 'Admin: on, off, stops, minutes paused');
select is((:'o'::jsonb #>> '{by_kind,hike,off}')::int, 1, 'Admin: by activity');
