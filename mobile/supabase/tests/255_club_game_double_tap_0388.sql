-- 0388: a club runs as many games at once as its members start. Only a
-- double tap (the same game, the same person, within a minute) is caught,
-- and it hands back the game just made.
select plan(5);

select tests.new_user('Ann') as ann \gset
update public.profiles set xp_total = 100000, created_at = now() - interval '30 days', username = lower(name) || left(id::text, 4) where id = :'ann';
insert into public.community_age_ok (user_id) values (:'ann');

select tests.sign_in(:'ann');
set local role authenticated;
select (public.create_club('Hoop Hounds', 'sports', null, null, 'orange', true, array['dunk', 'threept']))->>'id' as club \gset
select public.club_start_game(:'club', 'dunk', 'Dunk night', 7, now(), null) as dunk \gset
select public.club_start_game(:'club', 'dunk', 'Dunk night', 7, now(), null) as again \gset
select public.club_start_game(:'club', 'threept', 'Threes', 7, now(), null) as threes \gset
reset role;

select is(:'again'::uuid, :'dunk'::uuid, 'A double tap opens the dunk contest just made');
select isnt(:'threes'::uuid, :'dunk'::uuid, 'Another game starts a moment later');
select is((select count(*)::int from public.challenges where club_id = :'club'), 2, 'Two games, not three');

-- A minute on, the same game again is a new one (a second dunk contest).
update public.challenges set created_at = created_at - interval '2 minutes' where club_id = :'club';
select tests.sign_in(:'ann');
set local role authenticated;
select public.club_start_game(:'club', 'dunk', 'Dunk night 2', 3, now(), null) as dunk2 \gset
reset role;
select isnt(:'dunk2'::uuid, :'dunk'::uuid, 'The same game later is a new one');
select is((select count(*)::int from public.challenges where club_id = :'club'), 3, 'Three running at once');

select * from finish();
