-- 0399: the Move board shows someone who isn't a friend by their username,
-- or their hound's name with the paw when they have none; friends keep
-- golf_name.
select plan(5);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bea') as bea \gset
select tests.new_user('Cal') as cal \gset
update public.profiles set username = 'bea_runs' where id = :'bea';
update public.profiles set username = null where id = :'cal';
insert into public.kennels (user_id, name) values (:'cal', 'Scout') on conflict (user_id) do update set name = excluded.name;

select is(public.board_name(:'ann', :'ann'), 'You', 'You are You');
select is(public.board_name(:'ann', :'bea'), 'bea_runs', 'Not a friend, with a username: the username');
select is(public.board_name(:'ann', :'cal'), 'Scout 🐾', 'Not a friend, no username: the hound with the paw');


-- Friends keep their name (golf_name), not the handle, unless they go by it.
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bea', 'accepted');
update public.profiles set name = 'Bea Smith', use_username = false where id = :'bea';
select is(public.board_name(:'ann', :'bea'), 'Bea Smith', 'A friend: their name');
update public.profiles set use_username = true where id = :'bea';
select is(public.board_name(:'ann', :'bea'), 'bea_runs', 'A friend who goes by their username: the username');
