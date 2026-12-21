-- 0457: the phone's counts of refused Health reads and background syncs,
-- for Admin only.
select plan(10);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$select public.note_health_sync(%L::jsonb, 'android', '1.4.0')$$, jsonb_build_array(
  jsonb_build_object('day', current_date, 'kind', 'read_failed', 'reason', 'rate_limited', 'n', 3, 'bg_n', 1, 'detail', 'Steps by day: quota exceeded'),
  jsonb_build_object('day', current_date, 'kind', 'bg_run', 'reason', 'cant_read', 'n', 4),
  jsonb_build_object('day', current_date, 'kind', 'bg_access', 'reason', 'missing'),
  jsonb_build_object('day', current_date, 'kind', 'nonsense', 'reason', 'x'),
  jsonb_build_object('day', current_date - 30, 'kind', 'bg_run', 'reason', 'ok')
)), 'The app sends its counts');
select lives_ok(format($$select public.note_health_sync(%L::jsonb, 'android', '1.4.0')$$, jsonb_build_array(
  jsonb_build_object('day', current_date, 'kind', 'read_failed', 'reason', 'rate_limited', 'n', 2)
)), 'And more later');
select throws_ok($$select * from public.health_sync_days$$, '42501', null, 'People can''t read the counts');
select throws_ok($$select public.admin_health_sync_overview(7)$$, 'Admins only.', 'Nor Admin''s overview');
reset role;

select is((select n from public.health_sync_days where user_id = :'ann' and kind = 'read_failed'), 5, 'A second batch adds to the day''s count');
select is((select count(*)::int from public.health_sync_days where user_id = :'ann'), 3, 'Unknown kinds and days long gone are dropped');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_health_sync_overview(7) -> 'refused' -> 0 ->> 'times')::int, 5, 'Admin sees the refused reads');
select is((public.admin_health_sync_overview(7) -> 'bg_access' ->> 'missing')::int, 1, 'And who can''t read in the background');
select is(public.admin_health_sync_overview(7) -> 'people' -> 0 ->> 'top_reason', 'rate_limited', 'Each person''s main reason (their biggest count)');
reset role;

update public.profiles set is_test = true where id = :'ann';
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_health_sync_overview(7) ->> 'reporting')::int, 0, 'Test accounts left out');
reset role;

select * from finish();
