-- 0389: Join on a club's Our games joins first (join_club_challenge), and a
-- game made for the club that was never posted to it can be joined too.
select plan(4);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
update public.profiles set xp_total = 100000, created_at = now() - interval '30 days', username = lower(name) || left(id::text, 4) where id in (:'ann', :'bob', :'cat');
insert into public.community_age_ok (user_id) values (:'ann'), (:'bob');

select tests.sign_in(:'ann');
set local role authenticated;
select (public.create_club('Hoop Hounds', 'sports', null, null, 'orange', true, array['dunk']))->>'id' as club \gset
reset role;
insert into public.club_members (club_id, user_id, role) values (:'club', :'bob', 'member');

-- A game for the club, not posted to it (as New challenge with the club set).
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at, club_id)
values ('Dunk week', 'dunk', :'ann', 7, now(), now() + interval '7 days', now() + interval '3 days', :'club')
returning id as game \gset

select tests.sign_in(:'bob');
set local role authenticated;
select lives_ok(format('select public.join_club_challenge(%L, %L)', :'club', :'game'), 'A member joins a club game that was never posted');
reset role;
select ok(exists (select 1 from public.challenge_participants where challenge_id = :'game' and user_id = :'bob'), 'They''re in it');

select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok(format('select public.join_club_challenge(%L, %L)', :'club', :'game'), 'Join the club first.', 'Not a member: no');
reset role;

-- Some other club's game can't be joined through this club.
insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at)
values ('Elsewhere', 'dunk', :'ann', 7, now(), now() + interval '7 days', now() + interval '3 days')
returning id as other \gset
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format('select public.join_club_challenge(%L, %L)', :'club', :'other'), 'That challenge isn''t in this club anymore.', 'A game not in the club: no');
reset role;

select * from finish();
