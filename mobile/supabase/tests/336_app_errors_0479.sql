-- 0479: the phone's errors are kept, grouped and shown to admins only.
select plan(11);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset

select throws_ok($q$select public.note_app_errors('[]'::jsonb)$q$, 'Sign in to do that.', 'Signed out, nothing is taken');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.note_app_errors(jsonb_build_array(
  jsonb_build_object('kind', 'render', 'message', 'Cannot read property ''x'' of undefined (id 41)',
                     'stack', 'at Foo', 'screen', 'Today', 'app_version', '1.4.0', 'platform', 'ios'),
  jsonb_build_object('kind', 'render', 'message', 'Cannot read property ''y'' of undefined (id 97)', 'screen', 'Move'),
  jsonb_build_object('kind', 'fatal', 'message', 'Boom', 'at', '2000-01-01T00:00:00Z'),
  '"not an object"'::jsonb
)), 4, 'Every error in the batch is taken');
select throws_ok($q$select count(*) from public.app_errors$q$, '42501', null, 'People cannot read the table');
reset role;

select is((select count(*)::int from public.app_errors where user_id = :'ann'), 2, 'The same error twice is one row');
select is((select times from public.app_errors where user_id = :'ann' and kind = 'render'), 2, '... counted twice');
select ok((select at > now() - interval '1 minute' from public.app_errors where user_id = :'ann' and kind = 'fatal'),
  'A time from long ago is taken as now');

-- The cap: 50 rows a person a day.
select tests.sign_in(:'bob');
set local role authenticated;
select public.note_app_errors((select jsonb_agg(jsonb_build_object('message', 'err ' || chr(65 + i % 26) || chr(65 + i / 26)))
                                 from generate_series(0, 19) i));
select public.note_app_errors((select jsonb_agg(jsonb_build_object('message', 'err ' || chr(97 + i % 26) || chr(97 + i / 26)))
                                 from generate_series(0, 19) i));
select public.note_app_errors((select jsonb_agg(jsonb_build_object('message', 'other ' || chr(97 + i % 26) || chr(97 + i / 26)))
                                 from generate_series(0, 19) i));
reset role;
select is((select count(*)::int from public.app_errors where user_id = :'bob'), 50, 'At most 50 rows a person a day');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_app_errors_overview(7)$q$, 'Admins only.', 'Only admins see the overview');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_app_errors_overview(7) ->> 'total')::int, 53, 'Admin sees every error counted');
select is((public.admin_app_errors_overview(7) ->> 'people')::int, 2, '... and how many people');
select is((select g->>'people' from jsonb_array_elements(public.admin_app_errors_overview(7) -> 'groups') g
            where g->>'kind' = 'render'), '1', 'The render error is one group');
reset role;

select * from finish();
