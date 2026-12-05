-- 0318: water on Your day, slim or big, kept with the Today prefs.
select plan(8);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bo') as bo \gset
select tests.new_user('Boss', true) as boss \gset
insert into public.water_goals (user_id, target_ml) values (:'ann', 1893), (:'bo', 1893);

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.set_today_prefs('{"water_big": true, "week": false}'::jsonb), '{"week": false, "water_big": true}'::jsonb, 'Big panel saved');
-- A phone from before 0318 saves the switches without it: it stays.
select is(public.set_today_prefs('{"rank": true}'::jsonb), '{"rank": true, "water_big": true}'::jsonb, 'An older phone''s save keeps the big panel');
select is(public.set_today_prefs('{"rank": true, "water_big": false}'::jsonb), '{"rank": true, "water_big": false}'::jsonb, 'Back to the slim row');
select is(public.set_today_prefs('{"water_big": "yes"}'::jsonb), '{"water_big": false}'::jsonb, 'Not a boolean: the saved one stays');
select is(public.set_today_prefs('{"water_big": true}'::jsonb), '{"water_big": true}'::jsonb, 'Big again');

select tests.sign_in(:'bo');
set local role authenticated;
select public.set_today_prefs('{"one_line": false}'::jsonb);

select tests.sign_in(:'boss');
set local role authenticated;
select (public.admin_today_overview()) as o \gset
select is((:'o'::jsonb -> 'water' ->> 'big')::int, 1, 'One with the big panel');
select is((:'o'::jsonb -> 'water' ->> 'slim')::int, 1, 'One on the slim row');
select is((:'o'::jsonb ->> 'customized')::int, 0, 'Water''s look isn''t an extra on');
reset role;

select * from finish();
