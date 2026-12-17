-- 0429: the Join tab's clubs, and its places in the counts.
select plan(6);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset

insert into public.clubs (id, code, name, sport, is_public, created_by, created_at) values
  ('00000000-0000-0000-0000-0000000429c1', 'JT0429', 'Saturday 5K Crew', 'running', true, :'bob', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000429c2', 'JT0430', 'Peach State Riders', 'cycling', true, :'cy', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000429c3', 'JT0431', 'Secret Club', 'walking', false, :'cy', now()),
  ('00000000-0000-0000-0000-0000000429c4', 'JT0432', 'Ann''s Own', 'walking', true, :'ann', now());
insert into public.club_members (club_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000429c1', :'bob', 'owner'),
  ('00000000-0000-0000-0000-0000000429c2', :'cy', 'owner'),
  ('00000000-0000-0000-0000-0000000429c3', :'cy', 'owner'),
  ('00000000-0000-0000-0000-0000000429c4', :'ann', 'owner');
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_clubs_suggest() as s \gset
reset role;
select is(jsonb_array_length(:'s'::jsonb), 2, 'Public clubs Ann isn''t in (not a private one, not her own)');
select is(:'s'::jsonb -> 0 ->> 'name', 'Saturday 5K Crew', 'The one a friend is in first');
select is((:'s'::jsonb -> 0 ->> 'friend_count')::int, 1, 'with how many friends are in it');
select is((:'s'::jsonb -> 1 ->> 'is_new')::boolean, true, 'A club made this week is new');

select tests.sign_in(:'ann');
set local role authenticated;
select public.note_invite_flag('join_clubs', 'join');
select public.note_invite_flag('join_nowhere', 'join');
reset role;
select is((select count(*)::int from public.invite_flag_taps where user_id = :'ann'), 1, 'The Join tab''s places count, unknown ones don''t');

select tests.sign_in(:'ann');
set local role anon;
select throws_ok($$select public.join_clubs_suggest()$$, null, 'Not for a signed-out caller');
reset role;

select * from finish();
