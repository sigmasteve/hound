-- 0385: admins join clubs past the per-person limit and into full clubs.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Cal') as cal \gset
update public.profiles set username = lower(name) || left(id::text, 4) where id in (:'ann', :'boss', :'cal');
update public.community_config set age_gate = false where true;
update public.club_config set max_joined = 1, max_members = 1 where id;

insert into public.clubs (code, name, sport, is_public, created_by) values ('LIMA01', 'One', 'running', true, :'cal') returning id as one \gset
insert into public.clubs (code, name, sport, is_public, created_by) values ('LIMB02', 'Two', 'running', true, :'cal') returning id as two \gset
insert into public.club_members (club_id, user_id, role) values (:'one', :'ann', 'member'), (:'one', :'boss', 'member'), (:'two', :'cal', 'owner');

select is(public.club_join_problem(:'two', :'ann'), 'This club is full.', 'A full club stops a member');
select is(public.club_join_problem(:'two', :'boss'), null, 'An admin joins a full club');
update public.club_config set max_members = 500 where id;
select is(public.club_join_problem(:'two', :'ann'), 'You''re in 1 clubs already. Leave one first.', 'The per-person limit stops a member');
select is(public.club_join_problem(:'two', :'boss'), null, 'An admin has no per-person limit');

select * from finish();
