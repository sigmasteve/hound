-- 0360: Customize Today's "Move board higher" is kept and counted.
select plan(3);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.set_today_prefs('{"board_high": true, "rank": true}'::jsonb) as p \gset
reset role;
select is((:'p')::jsonb ->> 'board_high', 'true', 'Move board higher is kept');
select is((select prefs ->> 'board_high' from public.today_prefs where user_id = :'ann'), 'true', 'And saved');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_today_overview() as o \gset
reset role;
select is((:'o')::jsonb -> 'extras' ->> 'board_high', '1', 'Admin counts it');

select * from finish();
