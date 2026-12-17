-- 0428: invites you can't miss: where people saw and answered them, for Admin.
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Ada', true) as ada \gset

insert into public.clubs (id, code, name, sport, is_public, created_by) values
  ('00000000-0000-0000-0000-0000000428c1', 'IF0428', 'Hoop Hounds', 'sports', true, :'ann');
insert into public.club_members (club_id, user_id, role, muted) values
  ('00000000-0000-0000-0000-0000000428c1', :'ann', 'owner', false),
  ('00000000-0000-0000-0000-0000000428c1', :'cy', 'member', false);
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at) values
  ('00000000-0000-0000-0000-000000042801', 'Lanes', 'steps', :'ann', 7, now(), now() + interval '7 days'),
  ('00000000-0000-0000-0000-000000042802', 'Club Steps', 'steps', :'ann', 7, now(), now() + interval '7 days'),
  ('00000000-0000-0000-0000-000000042803', 'Over', 'steps', :'ann', 7, now() - interval '9 days', now() - interval '2 days');
insert into public.challenge_participants (challenge_id, user_id)
  select id, :'ann' from public.challenges where id::text like '00000000-0000-0000-0000-0000000428%';
insert into public.club_posts (club_id, challenge_id, posted_by) values
  ('00000000-0000-0000-0000-0000000428c1', '00000000-0000-0000-0000-000000042802', :'ann');
-- Bob: one fresh invite, one three days old; and one to a finished challenge.
insert into public.challenge_invites (challenge_id, inviter_id, invitee_id, created_at) values
  ('00000000-0000-0000-0000-000000042801', :'ann', :'bob', now()),
  ('00000000-0000-0000-0000-000000042802', :'ann', :'bob', now() - interval '3 days'),
  ('00000000-0000-0000-0000-000000042803', :'ann', :'bob', now() - interval '9 days');

select tests.sign_in(:'bob');
set local role authenticated;
select lives_ok($$select public.note_invite_flag('today', 'seen')$$, 'Seen on Today');
select public.note_invite_flag('today', 'join');
select public.note_invite_flag('games', 'badge');
select public.note_invite_flag('games', 'badge');
select public.note_invite_flag('nowhere', 'join');
select public.note_invite_flag('today', 'explode');
reset role;
select is((select count(*)::int from public.invite_flag_taps where user_id = :'bob'), 3, 'Unknown places and actions are left out');

select tests.sign_in(:'cy');
set local role authenticated;
select public.note_invite_flag('club_card', 'seen');
select public.note_invite_flag('club_card', 'decline');
select throws_ok($$select public.admin_invite_flags_overview()$$, 'Admins only.', 'Admins only');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_invite_flags_overview() as o \gset
reset role;
select is(((:'o'::jsonb ->> 'invites_waiting')::int, (:'o'::jsonb ->> 'people_invited')::int, (:'o'::jsonb ->> 'invites_unanswered')::int)::text,
  '(2,1,1)', 'Admin: invites waiting, people, unanswered after two days (a finished challenge''s left out)');
select is((:'o'::jsonb ->> 'people_club_games')::int, 1, 'Admin: Cy has a club game to join');
select is(((:'o'::jsonb #>> '{by_place,today,seen_people}')::int, (:'o'::jsonb #>> '{by_place,today,joins}')::int,
  (:'o'::jsonb #>> '{by_place,club_card,declines}')::int)::text, '(1,1,1)', 'Admin: by place');
select is(((:'o'::jsonb ->> 'badge_taps')::int, (:'o'::jsonb ->> 'badge_people')::int)::text, '(2,1)', 'Admin: the Games count tapped');

select * from finish();
