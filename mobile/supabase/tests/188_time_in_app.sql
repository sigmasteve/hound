-- 0310: time in Hound. A batch of visits is taken once each, checked,
-- added to the person's day with its areas; only admins read it.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.record_app_visits(jsonb_build_array(
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0001', 'at', now() - interval '2 hours', 'secs', 120,
    'parts', jsonb_build_object('Today', 80, 'Fasting', 40), 'platform', 'ios'),
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0002', 'at', now() - interval '1 hour', 'secs', 60,
    'parts', jsonb_build_object('Today', 20, 'Challenges', 40), 'platform', 'ios'))), 2, 'Two visits taken');
select is(public.record_app_visits(jsonb_build_array(
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0002', 'at', now() - interval '1 hour', 'secs', 60, 'parts', '{}'::jsonb))),
  0, 'A visit sent twice counts once');
select is(public.record_app_visits(jsonb_build_array(
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0003', 'at', now(), 'secs', 2),
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0004', 'at', now(), 'secs', 5000),
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0005', 'at', now() - interval '30 days', 'secs', 60),
  jsonb_build_object('id', 'not-a-uuid', 'at', now(), 'secs', 60))), 0, 'Too short, too long, too old or no id: none taken');
-- Areas adding up to more than the visit are dropped, the visit kept.
select is(public.record_app_visits(jsonb_build_array(
  jsonb_build_object('id', '00000000-0000-0000-0000-0000000a0006', 'at', now() - interval '30 minutes', 'secs', 30,
    'parts', jsonb_build_object('Today', 500)))), 1, 'A visit with areas that don''t add up is kept');
select throws_ok($q$select * from public.app_visits$q$, '42501', null, 'The visits table is closed');
select throws_ok($q$select * from public.app_time_days$q$, '42501', null, 'So are the days');
select throws_ok($q$select public.admin_time_in_app_overview()$q$, 'not authorized', 'Not for members');
reset role;

select is((select sum(secs)::int from public.app_time_days where user_id = :'ann'), 210, '120 + 60 + 30 seconds on Ann''s days');
-- Summed across days: the visits fall on two days when this runs just after midnight UTC.
select is((select sum((parts ->> 'Today')::int)::int from public.app_time_days where user_id = :'ann'), 100, 'Today''s seconds are added up (80 + 20)');
select is((select parts from public.app_visits where id = '00000000-0000-0000-0000-0000000a0006'), '{}'::jsonb, '... the odd one''s areas left out');
select is((select sum(visits)::int from public.app_time_days where user_id = :'ann'), 3, 'Three visits in all');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_time_in_app_overview() as o \gset
select is(((:'o'::jsonb) ->> 'people_7d')::int, 1, 'Admin: one person this week');
select ok((select bool_or(a ->> 'area' = 'Fasting') from jsonb_array_elements((:'o'::jsonb) -> 'areas_7d') a), 'Admin: time by area');
select is(jsonb_array_length(public.admin_time_in_app_person(:'ann') -> 'days'), 30, 'A person''s last 30 days');
reset role;

select * from finish();
