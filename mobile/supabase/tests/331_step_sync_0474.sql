-- 0474: yesterday's steps by the person's own day, iPhone or iPad, and
-- Apple Health asked again.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

-- Ann is in a zone 14 hours ahead of UTC, so her yesterday can be the
-- server's today minus 0 or 1; a zone behind UTC makes it the server's
-- minus 2 in the evening. Kiritimati's tomorrow and Pago Pago's yesterday
-- bracket every case.
update public.profiles set time_zone = 'Pacific/Pago_Pago' where id = :'ann';

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$insert into public.daily_step_totals (user_id, day, steps) values (%L, %L, 10)$$,
  :'ann', ((now() at time zone 'Pacific/Pago_Pago')::date - 1)), 'Yesterday by her own clock is taken');
select throws_ok(format($$insert into public.daily_step_totals (user_id, day, steps) values (%L, %L, 10)$$,
  :'ann', ((now() at time zone 'Pacific/Pago_Pago')::date - 3)), 'That day is not allowed.', 'Three days back is not');
select throws_ok(format($$insert into public.daily_step_totals (user_id, day, steps) values (%L, %L, 10)$$,
  :'ann', current_date + 3), 'That day is not allowed.', 'Nor days ahead');

select lives_ok($$select public.note_device('ipad')$$, 'The app says it''s an iPad');
select lives_ok($$select public.note_device('toaster')$$, 'Anything else is ignored');
select lives_ok(format($$select public.note_health_sync(%L::jsonb, 'ios', '1.3.0')$$, jsonb_build_array(
  jsonb_build_object('day', current_date, 'kind', 'health_ask', 'reason', 'asked', 'n', 1),
  jsonb_build_object('day', current_date, 'kind', 'health_ask', 'reason', 'answered', 'n', 1)
)), 'Asking again is counted');
select throws_ok($$select public.admin_health_sync_extra(7)$$, 'Admins only.', 'Only admins see the counts');
reset role;

select is((select app_device from public.profiles where id = :'ann'), 'ipad', 'iPad kept');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_health_sync_extra(7) -> 'devices' ->> 'ipad')::int, 1, 'Admin sees iPhones against iPads');
reset role;

select * from finish();
