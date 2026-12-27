-- 0456: a fast can start 24 hours back, and every start, end, fix and
-- cancel is logged (with the app's failures), for Admin only.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select (now() at time zone 'utc')::date as today \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.fasting_set_age(true);
select lives_ok($$select public.fasting_start(16, now() - interval '20 hours')$$, 'A fast forgotten last night can start 20 hours back');
reset role;
select is((select kind from public.fasting_log where user_id = :'ann' order by id desc limit 1), 'start', 'The start is logged');
select is((select by_self from public.fasting_log where user_id = :'ann' order by id desc limit 1), true, 'By the person');

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$select public.fasting_end(%L)$$, :'today'), 'Ended');
reset role;
select is((select kind from public.fasting_log where user_id = :'ann' order by id desc limit 1), 'end', 'The end is logged');

select tests.sign_in(:'ann');
set local role authenticated;
select public.fasting_start(16);
select lives_ok($$select public.fasting_cancel()$$, 'Cancelled in its first minutes');
reset role;
select is((select kind from public.fasting_log where user_id = :'ann' order by id desc limit 1), 'cancel', 'A cancel is logged, though the fast is gone');
select is((select count(*)::int from public.fasts where user_id = :'ann'), 1, 'Only the ended fast is left');

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($$select public.note_fasting_event('start_failed', 'Network request failed', 'android', '1.3.0')$$, 'The app notes a failed start');
select throws_ok($$select public.note_fasting_event('anything')$$, 'Unknown event.', 'Only the known failures');
select throws_ok($$select * from public.fasting_log$$, '42501', null, 'People can''t read the log');
select throws_ok(format($$select public.admin_fasting_log(%L)$$, :'ann'), 'Admins only.', 'Nor read it through Admin''s');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is(jsonb_array_length(public.admin_fasting_log(:'ann')), 5, 'Admin sees both starts, the end, the cancel and the failed start')
  ;
select is(public.admin_fasting_log(:'ann') -> 0 ->> 'detail', 'Network request failed', 'Newest first, with the app''s error');
reset role;

select * from finish();
