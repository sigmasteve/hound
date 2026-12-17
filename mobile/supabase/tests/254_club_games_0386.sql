-- 0386: clubs for games. A Sports club picks its games, a member starts a
-- game for the club (a friends' game, posted with the club set, open to join
-- until it ends since 0422; day 3 before), the club's page shows it running, and Admin counts it.
select plan(14);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set xp_total = 100000, created_at = now() - interval '30 days', username = lower(name) || left(id::text, 4) where id in (:'ann', :'bob');
insert into public.community_age_ok (user_id) values (:'ann'), (:'bob');

select tests.sign_in(:'ann');
set local role authenticated;
select (public.create_club('Hoop Hounds', 'sports', 'Austin, TX', null, 'orange', true, array['dunk', 'threept', 'dunk', 'range']))->>'id' as hoops \gset
reset role;
select is((select sport from public.clubs where id = :'hoops'), 'sports', 'A club can be Sports');
select is((select games from public.clubs where id = :'hoops'), array['dunk', 'threept', 'range'], 'Its games are kept once each, in order');

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.create_club('Too Many', 'sports', null, null, 'orange', true, array['dunk','threept','range','pinball','ramproll','puttputt','steps','bullseye','slots'])$$,
  'A club can pick up to 8 games.', 'Up to 8 games');
select public.update_club(:'hoops', 'Hoop Hounds', 'sports', 'Austin, TX', 'Dunks on Fridays', 'blue', array['range', 'dunk']);
reset role;
select is((select games from public.clubs where id = :'hoops'), array['range', 'dunk'], 'An organizer changes the games');
select is((select public.club_row(c, :'ann')->'games' from public.clubs c where c.id = :'hoops'), '["range", "dunk"]'::jsonb, 'The club''s row carries its games');

-- Bob joins the club.
insert into public.club_members (club_id, user_id, role) values (:'hoops', :'bob', 'member');

-- A member starts a game for the club.
select tests.sign_in(:'bob');
set local role authenticated;
select public.club_start_game(:'hoops', 'range', 'Range Night', 7, now(), (now() at time zone 'UTC')::date) as game \gset
select throws_ok($$select public.club_start_game('$$ || :'hoops' || $$', 'golf', 'Golf', 7, now(), null)$$,
  'That game is started from New challenge, with the club picked.', 'A game with options is started from New challenge');
-- A double tap hands back the game just made (0388; it was an error).
select is(public.club_start_game(:'hoops', 'range', 'Again', 7, now(), null), :'game'::uuid, 'A double tap opens the one just made');
reset role;
select is((select club_id from public.challenges where id = :'game'), :'hoops'::uuid, 'The game belongs to the club');
select is((select is_global from public.challenges where id = :'game'), false, 'It''s not a Global');
select ok((select join_closes_at = ends_at from public.challenges where id = :'game'), 'Joining stays open until it ends (0422; it closed on day 3 before)');
select ok(exists (select 1 from public.club_posts where club_id = :'hoops' and challenge_id = :'game'), 'It''s posted to the club');
select ok(exists (select 1 from public.challenge_participants where challenge_id = :'game' and user_id = :'bob'), 'Its starter is in it');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.club_games_state(:'hoops')->'running'->0->>'name'), 'Range Night', 'The club''s page shows it running');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_club_games_overview()->>'sports_clubs')::int >= 1, true, 'Admin counts Sports clubs');
reset role;

select * from finish();
