-- 0506: pausing, resuming and removing admins; only an owner can.
select plan(16);

select tests.new_user('Owner', true) as own \gset
select tests.new_user('Second', true) as sec \gset
select tests.new_user('Third', true) as thr \gset
select tests.new_user('Pat') as pat \gset
insert into public.admin_owners (user_id) values (:'own');

-- A plain admin can read the list but not change it.
select tests.sign_in(:'sec');
set local role authenticated;
select ok(not (public.admin_access_overview() ->> 'can_change')::boolean, 'A plain admin can''t change admins');
select throws_like(format($q$select public.admin_set_access(%L, 'pause')$q$, :'thr'), '%Only the owner%',
  'A plain admin can''t pause another admin');
select throws_like(format($q$select public.admin_set_access(%L, 'pause')$q$, :'own'), '%Only the owner%',
  '... or the owner');
reset role;

select tests.sign_in(:'pat');
set local role authenticated;
select throws_like($q$select public.admin_access_overview()$q$, '%Admins only%', 'Not for non-admins');
reset role;

select tests.sign_in(:'own');
set local role authenticated;
select ok((public.admin_access_overview() ->> 'can_change')::boolean, 'The owner can change admins');
select ok((select count(*) from jsonb_array_elements(public.admin_access_overview() -> 'admins') a
  where a->>'id' in (:'own', :'sec', :'thr')) = 3, 'The three admins are listed');
select throws_like(format($q$select public.admin_set_access(%L, 'pause')$q$, :'own'), '%your own%',
  'The owner can''t pause themselves');
select throws_like(format($q$select public.admin_set_access(%L, 'pause')$q$, :'pat'), '%aren''t an admin%',
  'Pat isn''t an admin');

select lives_ok(format($q$select public.admin_set_access(%L, 'pause')$q$, :'sec'), 'The owner pauses Second');
reset role;
select ok(not (select is_admin from public.profiles where id = :'sec'), 'Paused: is_admin is off');

-- A paused admin is refused by the server's admin checks.
select tests.sign_in(:'sec');
set local role authenticated;
select throws_like($q$select public.admin_access_overview()$q$, '%Admins only%', 'A paused admin is refused');
reset role;

select tests.sign_in(:'own');
set local role authenticated;
select ok(exists (select 1 from jsonb_array_elements(public.admin_access_overview() -> 'admins') a
  where a->>'id' = :'sec' and (a->>'paused')::boolean), 'Second shows as paused');
select lives_ok(format($q$select public.admin_set_access(%L, 'resume')$q$, :'sec'), 'The owner resumes Second');
select lives_ok(format($q$select public.admin_set_access(%L, 'remove')$q$, :'thr'), 'The owner removes Third');
select is(jsonb_array_length(public.admin_access_overview() -> 'log'), 3, 'Three changes logged');
reset role;
select ok((select is_admin from public.profiles where id = :'sec') and not (select is_admin from public.profiles where id = :'thr'),
  'Second is back, Third is out');

select * from finish();
