-- 0478: the live health check's counts.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset

select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok(format($$select public.note_health_sync(%L::jsonb, 'ios', '1.4.0')$$, jsonb_build_array(
  jsonb_build_object('day', current_date, 'kind', 'live_check', 'reason', 'welcome:bad', 'n', 1),
  jsonb_build_object('day', current_date, 'kind', 'live_check', 'reason', 'row:steps_none', 'n', 1),
  jsonb_build_object('day', current_date, 'kind', 'live_fix', 'reason', 'open_health', 'n', 2)
)), 'A check, its problem and a fix are counted');
select throws_ok($$select public.admin_health_check_overview(7)$$, 'Admins only.', 'Only admins see them');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_health_check_overview(7) -> 'checks' -> 0 ->> 'tone'), 'bad', 'The check by place and result');
select is((public.admin_health_check_overview(7) -> 'problems' -> 0 ->> 'code'), 'steps_none', 'The problem found');
select is((public.admin_health_check_overview(7) -> 'fixes' -> 0 ->> 'times')::int, 2, 'The fix tapped');
select is((public.admin_health_check_overview(7) ->> 'people')::int, 1, 'People checked');
reset role;

select * from finish();
