-- 0306: Popular this week on the Clubs tab lists community challenges with
-- (0434: community challenges flag Games, read by my_community_new, not clubs_badge.)
-- at least Admin's number of people (1 by default; it was a fixed 3), and
-- new ones are flagged on the Clubs tab until Community challenges is opened.
select plan(16);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Boss', true) as boss \gset

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, community, join_code, review_state, join_closes_at)
  values ('00000000-0000-0000-0000-0000000020a1', 'December 100 Miles', 'distance', :'ann', 31, now(), now() + interval '31 days', true, 'HND-DEC1', 'listed', now() + interval '30 days');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000020a1', :'ann');

select is((select community_popular_min from public.club_config), 1, 'One person by default');

-- The flag: Bob hasn't joined it, and it's new.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.my_community_new(), 1, 'A new community challenge flags Games');
select is(public.clubs_badge(), 0, '... not Together''s count (0434)');
select is((public.list_community_challenges() ->> 'new_count')::int, 1, '... and the list says one is new');
select public.mark_community_seen();
select is(public.my_community_new(), 0, 'Opening Community challenges clears it');
reset role;
-- Its creator isn't flagged for their own.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_community_new(), 0, 'Not your own');
reset role;
-- A newer one flags again; joining it clears it.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, community, join_code, review_state, join_closes_at, created_at)
  values ('00000000-0000-0000-0000-0000000020a2', 'January Steps', 'steps', :'ann', 14, now(), now() + interval '14 days', true, 'HND-JAN1', 'listed', now() + interval '10 days', now() + interval '1 second');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000020a2', :'ann');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.my_community_new(), 1, 'A newer one is flagged again');
reset role;
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000020a2', :'bob');
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.my_community_new(), 0, 'Joined: not flagged');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_clubs_overview() ->> 'community_opened_7d')::int, 1, 'Admin: one person opened Community challenges this week');
reset role;
delete from public.challenge_participants where challenge_id = '00000000-0000-0000-0000-0000000020a2' and user_id = :'bob';
delete from public.challenges where id = '00000000-0000-0000-0000-0000000020a2';

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.list_community_challenges() -> 'popular'), 1, 'With one person in, it''s popular');
select is(public.list_community_challenges() -> 'popular' -> 0 ->> 'name', 'December 100 Miles', '... this one');
select throws_ok($$select public.admin_set_club_config('{"community_popular_min": 3}')$$, 'not authorized', 'Only admins set it');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select throws_ok($$select public.admin_set_club_config('{"community_popular_min": 0}')$$, 'The fewest people is 1 to 50.', '1 to 50');
select public.admin_set_club_config('{"community_popular_min": 3}');
select is((public.admin_clubs_overview() -> 'config' ->> 'community_popular_min')::int, 3, 'Admin sees the setting');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.list_community_challenges() -> 'popular'), 0, 'At 3, one person isn''t enough');
reset role;
update public.challenges set featured = true where id = '00000000-0000-0000-0000-0000000020a1';
select tests.sign_in(:'bob');
set local role authenticated;
select is(jsonb_array_length(public.list_community_challenges() -> 'featured'), 1, 'Featured lists whatever its size');
reset role;
