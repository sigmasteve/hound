-- 0422: a challenge in a club takes new players until it ends; its creator
-- or the club's organizers close and reopen joining; Admin counts late joins.
select plan(22);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Ada', true) as ada \gset

insert into public.clubs (id, code, name, sport, is_public, created_by) values
  ('00000000-0000-0000-0000-0000000422c1', 'OP0422', 'Open Road', 'walking', true, :'ann');
insert into public.club_members (club_id, user_id, role, joined_at) values
  ('00000000-0000-0000-0000-0000000422c1', :'ann', 'member', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000422c1', :'bob', 'organizer', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000422c1', :'cat', 'member', now() - interval '30 days');

-- A club game started 5 days ago (closed on day 3 before 0422), a challenge
-- posted to the club that started 4 days ago (closed after a day), and one
-- that's over.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at, club_id) values
  ('00000000-0000-0000-0000-000000042201', 'Club Steps', 'steps', :'ann', 14, now() - interval '5 days', now() + interval '9 days', now() - interval '2 days', '00000000-0000-0000-0000-0000000422c1'),
  ('00000000-0000-0000-0000-000000042203', 'Done', 'steps', :'ann', 3, now() - interval '5 days', now() - interval '2 days', null, '00000000-0000-0000-0000-0000000422c1');
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at) values
  ('00000000-0000-0000-0000-000000042202', 'Posted Miles', 'distance', :'ann', 14, now() - interval '4 days', now() + interval '10 days'),
  ('00000000-0000-0000-0000-000000042204', 'Unposted', 'steps', :'ann', 14, now() - interval '4 days', now() + interval '10 days');
update public.challenges set created_at = now() - interval '6 days' where id::text like '00000000-0000-0000-0000-0000000422%';
insert into public.challenge_participants (challenge_id, user_id)
  select id, :'ann' from public.challenges where id::text like '00000000-0000-0000-0000-0000000422%';
insert into public.club_posts (club_id, challenge_id, posted_by) values
  ('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042201', :'ann'),
  ('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042202', :'ann');

-- Open until the end.
select ok(public.club_challenge_open(c), 'a club game past day 3 still takes new players')
  from public.challenges c where id = '00000000-0000-0000-0000-000000042201';
select ok(public.club_challenge_open(c), 'so does a challenge posted to the club days after it started')
  from public.challenges c where id = '00000000-0000-0000-0000-000000042202';
select ok(not public.club_challenge_open(c), 'one that has ended doesn''t')
  from public.challenges c where id = '00000000-0000-0000-0000-000000042203';
select ok(not public.club_challenge_open(c), 'and one in no club keeps its day')
  from public.challenges c where id = '00000000-0000-0000-0000-000000042204';

-- Cat, a member, joins both late; Dee joins the club now and then the game.
select tests.sign_in(:'cat');
set local role authenticated;
select lives_ok($$select public.join_club_challenge('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042201')$$, 'Cat joins the club game on day 6');
select lives_ok($$select public.join_club_challenge('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042202')$$, 'and the posted one');
select is((public.challenge_club('00000000-0000-0000-0000-000000042202')->>'name'), 'Open Road', 'a posted challenge now shows its club');
select is((public.challenge_club('00000000-0000-0000-0000-000000042202')->>'started_here')::boolean, false, 'as posted there, not started there');
select is((public.challenge_club('00000000-0000-0000-0000-000000042201')->>'can_edit')::boolean, false, 'Cat can''t change its joining');
select throws_ok($$select public.club_challenge_set_open('00000000-0000-0000-0000-000000042201', false)$$, 'Only whoever made it, or the club''s organizers, can change that.', 'and is told so');
reset role;

insert into public.club_members (club_id, user_id, role) values ('00000000-0000-0000-0000-0000000422c1', :'dee', 'member');
select tests.sign_in(:'dee');
set local role authenticated;
select ok(exists (select 1 from jsonb_array_elements(public.club_waiting()) w where w->>'challenge_name' = 'Club Steps'), 'a new member sees the club game waiting in Up next');
select ok((select (w->>'closes_at')::timestamptz from jsonb_array_elements(public.club_waiting()) w where w->>'challenge_name' = 'Club Steps') > now() + interval '8 days', 'open until it ends');
reset role;

-- Ann (who made it) closes it; Bob (an organizer) opens it again.
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.challenge_club('00000000-0000-0000-0000-000000042201')->>'can_edit')::boolean, true, 'Ann made it, so she can change its joining');
select is((public.club_challenge_set_open('00000000-0000-0000-0000-000000042201', false)->>'open')::boolean, false, 'Ann closes joining');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select throws_ok($$select public.join_club_challenge('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042201')$$, 'Joining for this challenge has closed.', 'then Dee can''t join it');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.post_to_clubs('00000000-0000-0000-0000-000000042201', array['00000000-0000-0000-0000-0000000422c1'::uuid])$$, 'Joining is closed for this challenge. Open it again first.', 'nor post it while it''s closed');
select is(public.post_to_clubs('00000000-0000-0000-0000-000000042204', array['00000000-0000-0000-0000-0000000422c1'::uuid]), 1, 'an older challenge can be posted to a club any time before it ends');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.club_challenge_set_open('00000000-0000-0000-0000-000000042201', true)->>'open')::boolean, true, 'Bob, an organizer, opens it again');
select throws_ok($$select public.club_challenge_set_open('00000000-0000-0000-0000-000000042203', false)$$, 'This challenge has ended.', 'an ended one can''t change');
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select lives_ok($$select public.join_club_challenge('00000000-0000-0000-0000-0000000422c1', '00000000-0000-0000-0000-000000042201')$$, 'and Dee joins');
reset role;

-- Admin.
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_club_joining_overview()->>'late_ever')::int, 3, 'Admin counts three late joins (Cat twice, Dee once)');
select is((public.admin_club_joining_overview()->>'late_new_members')::int, 1, 'one by someone new to the club');
reset role;

select * from finish();
