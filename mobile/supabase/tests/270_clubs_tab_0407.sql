-- 0407: the Clubs tab: pins (up to 3, dropped on leaving), each club's games
-- you're playing, new public clubs flag the tab until it's opened, and
-- Admin's counts.
select plan(12);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Robo') as robo \gset
update public.profiles set is_test = true where id = :'robo';
update public.profiles set clubs_seen_at = now() - interval '1 hour' where id in (:'ann', :'bob');

insert into public.clubs (id, code, name, sport, is_public, created_by, created_at) values
  ('00000000-0000-0000-0000-0000000c0001', 'TABAA1', 'Club One', 'running', true, :'ann', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000c0002', 'TABAA2', 'Club Two', 'mixed', true, :'ann', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000c0003', 'TABAA3', 'Club Three', 'mixed', true, :'ann', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000c0004', 'TABAA4', 'Club Four', 'mixed', true, :'ann', now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000c0005', 'TABAA5', 'Bob Runs', 'running', true, :'bob', now()),
  ('00000000-0000-0000-0000-0000000c0006', 'TABAA6', 'Bob Private', 'running', false, :'bob', now()),
  ('00000000-0000-0000-0000-0000000c0007', 'TABAA7', 'Robot Club', 'running', true, :'robo', now());
insert into public.club_members (club_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000c0001', :'ann', 'owner'), ('00000000-0000-0000-0000-0000000c0002', :'ann', 'owner'),
  ('00000000-0000-0000-0000-0000000c0003', :'ann', 'owner'), ('00000000-0000-0000-0000-0000000c0004', :'ann', 'owner'),
  ('00000000-0000-0000-0000-0000000c0005', :'bob', 'owner'), ('00000000-0000-0000-0000-0000000c0006', :'bob', 'owner'),
  ('00000000-0000-0000-0000-0000000c0007', :'robo', 'owner');

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.pin_club('00000000-0000-0000-0000-0000000c0001', true), 1, 'Pins one');
select public.pin_club('00000000-0000-0000-0000-0000000c0002', true);
select public.pin_club('00000000-0000-0000-0000-0000000c0003', true);
select throws_ok($$select public.pin_club('00000000-0000-0000-0000-0000000c0004', true)$$, 'You can pin 3 clubs. Unpin one first.');
select throws_ok($$select public.pin_club('00000000-0000-0000-0000-0000000c0005', true)$$, 'Join the club first.');
select is(public.pin_club('00000000-0000-0000-0000-0000000c0003', false), 2, 'Unpins one');
select is((select count(*)::int from jsonb_array_elements(public.my_clubs_tab() -> 'clubs') e where e ->> 'pinned_at' is not null), 2, 'The tab says which are pinned');
-- Bob's new public club is new to Ann; his private one and the robot's aren't.
select is((public.my_clubs_tab() -> 'new_clubs' -> 0 ->> 'name'), 'Bob Runs', 'A new public club shows');
select is((public.my_clubs_tab() ->> 'new_clubs_count')::int, 1, 'Only the public, non-test one');
select ok(public.clubs_badge() >= 1, 'It flags the Clubs tab');
select public.mark_clubs_seen();
select is((public.my_clubs_tab() ->> 'new_clubs_count')::int, 0, 'Opening the tab clears it');
select public.note_clubs_tab('see_all');
select public.note_clubs_tab('see_all');
reset role;

-- A club game Ann's in shows as playing.
insert into public.challenges (id, name, kind, created_by, starts_at, ends_at, duration_days, club_id)
  values ('00000000-0000-0000-0000-0000000d0001', 'Club race', 'steps', :'ann', now() - interval '1 day', now() + interval '5 days', 7, '00000000-0000-0000-0000-0000000c0001');
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-0000000d0001', :'ann');
select tests.sign_in(:'ann');
set local role authenticated;
select is((select e -> 'playing' -> 0 ->> 'name' from jsonb_array_elements(public.my_clubs_tab() -> 'clubs') e where e ->> 'name' = 'Club One'), 'Club race', 'The club game you''re in shows');
reset role;

-- Leaving drops the pin.
delete from public.club_members where club_id = '00000000-0000-0000-0000-0000000c0002' and user_id = :'ann';
select is((select count(*)::int from public.club_pins where user_id = :'ann'), 1, 'Leaving a club drops its pin');

select tests.new_user('Ada', true) as ada \gset
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_clubs_tab_overview() -> 'events' -> 'see_all' ->> 'times')::int, 2, 'Admin counts See all');
reset role;

select * from finish();
