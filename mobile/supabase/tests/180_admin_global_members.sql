-- 0296: Admin sees who's in a Global challenge: how each joined, and what
-- they've synced into it; and adds one person by name.
select plan(13);

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset

select tests.sign_in(:'boss');
set local role authenticated;
select public.publish_global_challenge('Race One', 'steps', 7, now() - interval '1 day', now() + interval '6 days') as g \gset
reset role;
insert into public.challenge_participants (challenge_id, user_id) values (:'g', :'ann'), (:'g', :'bob'), (:'g', :'cat');
insert into public.global_power_adds (challenge_id, user_id) values (:'g', :'bob');
insert into public.global_auto_joins (user_id, challenge_id) values (:'cat', :'g');
insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi)
  values (:'g', :'ann', current_date - 1, 9000, 4), (:'g', :'ann', current_date, 3000, 1), (:'g', :'bob', current_date, 500, 0.2);

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($$select * from public.admin_global_members(%L)$$, :'g'), 'not authorized', 'Admins only');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((select count(*)::int from public.admin_global_members(:'g')), 3, 'All three members');
select is((select id from public.admin_global_members(:'g') limit 1), :'ann'::uuid, 'Most synced first');
select is((select total from public.admin_global_members(:'g') where id = :'ann'), 12000::bigint, 'Ann''s total');
select is((select days from public.admin_global_members(:'g') where id = :'ann'), 2, 'over two days');
select is((select string_agg(how, ',' order by name) from public.admin_global_members(:'g')), 'self,power,auto',
  'How each joined: herself, an admin''s power-user add, Hound on the first open');
reset role;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('00000000-0000-0000-0000-0000000009b1', 'Private', 'steps', :'ann', 7, now(), now() + interval '7 days');
select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok($$select * from public.admin_global_members('00000000-0000-0000-0000-0000000009b1')$$,
  'That isn''t a Global challenge.', 'Only Globals');
reset role;

-- Add a person: Dan, an early tester never put in a Global.
select tests.new_user('Dan') as dan \gset
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($$select public.admin_global_add_person(%L, %L, false)$$, :'g', :'dan'), 'not authorized', 'Adding is admins only');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_global_add_person(:'g', :'dan', false), '{"added": true}'::jsonb, 'An admin adds Dan');
select is((select how from public.admin_global_members(:'g') where id = :'dan'), 'admin', 'He shows as added by an admin');
select throws_ok(format($$select public.admin_global_add_person(%L, %L, false)$$, :'g', :'dan'), 'They''re already in it.', 'Not twice');
select throws_ok(format($$select public.admin_global_add_person(%L, %L, false)$$, '00000000-0000-0000-0000-0000000009b1', :'dan'),
  'That isn''t a Global challenge.', 'Only into Globals');
reset role;
update public.challenges set ends_at = now() - interval '1 minute' where id = :'g';
select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok(format($$select public.admin_global_add_person(%L, %L, false)$$, :'g', :'boss'), 'That challenge has ended.', 'Not into one that''s over');
reset role;

select * from finish();
