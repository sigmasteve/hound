-- 0342: Today's one line is off until turned on. Turning it on is kept,
-- and Admin's Customize Today card counts who has it on.
select plan(3);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.set_today_prefs('{"one_line": true}'::jsonb), '{"one_line": true}'::jsonb, 'The one line can be switched on');
reset role;
select is((select prefs -> 'one_line' from public.today_prefs where user_id = :'ann'), 'true'::jsonb, 'and it stays on');

select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_today_overview() ->> 'line_on')::int >= 1, 'Admin counts who turned it on');
reset role;

select * from finish();
