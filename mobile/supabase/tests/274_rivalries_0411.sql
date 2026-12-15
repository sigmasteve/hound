-- 0411: rivalries. Who can make one, team codes, invites by email (on Hound
-- already, or waiting until the account is made), the invite's link for
-- someone signed in another way, one side a rivalry, the club behind a side,
-- the score as the average a member, what teammates and captains see, the
-- emails to send, and Admin.
select plan(40);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Cal') as cal \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Eve') as eve \gset
update public.profiles set time_zone = 'Etc/UTC' where id in (:'ada', :'cal', :'ann', :'bob', :'eve');
update public.profiles set email = 'ann@uga.test', created_at = now() - interval '1 day' where id = :'ann';
select (now() at time zone 'Etc/UTC')::date as today \gset

-- Cal runs the UAB club; Bob is in it.
insert into public.clubs (id, code, name, sport, is_public, created_by)
  values ('00000000-0000-0000-0000-0000000c1b01', 'UABCLB', 'UAB Runners', 'running', true, :'cal');
insert into public.club_members (club_id, user_id, role) values
  ('00000000-0000-0000-0000-0000000c1b01', :'cal', 'owner'),
  ('00000000-0000-0000-0000-0000000c1b01', :'bob', 'member');

-- Making one.
select tests.sign_in(:'eve');
set local role authenticated;
select throws_ok($$ select public.rivalry_create('UGA vs UAB', current_date, 14, '[{"name":"UGA"},{"name":"UAB"}]') $$,
  'Each side needs a club you organize.', 'Someone with no club can''t make one');
select throws_ok($$ select public.rivalry_create('UGA vs UAB', current_date, 14,
  '[{"name":"UGA"},{"name":"UAB","club_id":"00000000-0000-0000-0000-0000000c1b01"}]') $$,
  'Each side needs a club you organize.', 'Nor use someone else''s club');
reset role;

select tests.sign_in(:'cal');
set local role authenticated;
select throws_ok($$ select public.rivalry_create('Solo', current_date, 14, '[{"name":"UAB","club_id":"00000000-0000-0000-0000-0000000c1b01"}]') $$,
  'A rivalry has 2 to 8 sides.', 'A rivalry has two sides at least');
select lives_ok($$ select public.rivalry_create('Club cup', current_date, 7,
  '[{"name":"UAB A","club_id":"00000000-0000-0000-0000-0000000c1b01"},{"name":"UAB B","club_id":"00000000-0000-0000-0000-0000000c1b01"}]') $$,
  'A club''s owner can make one from their club');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select public.rivalry_create('UGA vs UAB', :'today'::date, 14,
  '[{"name":"UGA","color":"red"},{"name":"UAB","color":"green","club_id":"00000000-0000-0000-0000-0000000c1b01"}]') as rid \gset
reset role;
select id as uga, code as uga_code from public.rivalry_sides where rivalry_id = :'rid' and ord = 0 \gset
select id as uab, code as uab_code from public.rivalry_sides where rivalry_id = :'rid' and ord = 1 \gset

select ok(:'uga_code' ~ '^[A-Z0-9]{6}$' and :'uga_code' <> :'uab_code', 'Each side has its own six-character code');
select is((select count(*)::int from public.rivalry_captains where side_id = :'uab'), 2, 'The maker and the club''s owner captain the club''s side');
select is((select count(*)::int from public.rivalry_captains where side_id = :'uga'), 1, 'The maker captains a side with no club');

-- The code, before joining (and signed out, the website).
set local role anon;
select is(public.rivalry_code_preview(lower(left(:'uga_code', 3)) || '-' || right(:'uga_code', 3)) ->> 'side', 'UGA', 'A code reads in any case, with a dash');
select is(public.rivalry_public(:'uab_code', null) -> 'others' -> 0 ->> 'name', 'UGA', 'The website''s page names the other side');
select is(public.rivalry_code_preview('ZZZZZZ'), null, 'An unknown code is nothing');
reset role;

-- Invites.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($$ select public.rivalry_add_invites(%L, '[{"email":"x@y.test"}]') $$, :'uga'),
  'Only the side''s captain can do that.', 'Only a captain invites');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.rivalry_add_invites(:'uga',
  '[{"email":"ANN@uga.test"},{"email":"dee@uga.test","name":"Dee Dawg"},{"email":"nope"},{"email":"ann@uga.test"},{"email":"fay@uga.test"}]'),
  '{"added": 3, "joined": 1, "skipped": 1, "bad": 1}'::jsonb, 'Ann is on Hound and joins now; Dee waits; a bad email and a repeat are left out');
reset role;
select is((select side_id from public.rivalry_members where rivalry_id = :'rid' and user_id = :'ann'), :'uga'::uuid, 'Ann is on UGA');

-- Dee signs up with the invited email: on her side as the account is made.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-0000000dee01', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'dee@uga.test', '{"name":"Dee Dawg"}', now(), now());
select is((select side_id from public.rivalry_members where rivalry_id = :'rid' and user_id = '00000000-0000-0000-0000-0000000dee01'),
  :'uga'::uuid, 'A new account with an invited email is put on its side');
select isnt((select joined_at from public.rivalry_invites where email = 'dee@uga.test'), null, 'Her invite says joined');

-- The emails to send, as the captain.
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($$ select public.rivalry_invites_to_send(%L, %L, false) $$, :'ada', :'uga'),
  '42501', null, 'A phone can''t read the invites'' tokens');
reset role;
select is(jsonb_array_length(public.rivalry_invites_to_send(:'ada', :'uga', false) -> 'invites'), 1, 'Only Fay''s invite still needs sending');
select is(jsonb_array_length(public.rivalry_invites_to_send(:'ada', :'uga', false) -> 'invites'), 0, 'Once sent, it isn''t sent again');
select is(jsonb_array_length(public.rivalry_invites_to_send(:'ada', :'uga', true) -> 'invites'), 0, 'A nudge waits a day');
reset role;
select token as fay_token from public.rivalry_invites where email = 'fay@uga.test' \gset

-- Fay's link signs her in (the Edge Function).
select is(public.rivalry_invite_for_signin(:'fay_token') ->> 'email', 'fay@uga.test', 'The link knows whose it is');
select token as ann_token from public.rivalry_invites where email = 'ann@uga.test' \gset
select is(public.rivalry_invite_for_signin(:'ann_token') ->> 'reason', 'has_account', 'It never signs in someone who was on Hound already');
update public.rivalry_config set link_uses = 1 where id;
select is(public.rivalry_invite_for_signin(:'fay_token') ->> 'reason', 'expired', 'Used too often, it stops signing in');
update public.rivalry_config set link_uses = 10 where id;

-- Eve taps Fay's link signed in with another email (Apple's private one).
select tests.sign_in(:'eve');
set local role authenticated;
select is(public.rivalry_claim_invite(:'fay_token') ->> 'side_id', :'uga', 'Tapping the invite signed in puts you on its side');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($$ select public.rivalry_claim_invite(%L) $$, :'fay_token'),
  'That invite was already used by someone else.', 'An invite is one person''s');

-- Team code.
select is(public.rivalry_join_code(:'uab_code') ->> 'side_id', :'uab', 'Bob joins UAB with the code');
select throws_ok(format($$ select public.rivalry_join_code(%L) $$, :'uga_code'), 'You''re already on UAB.', 'One side a rivalry');
reset role;

-- A club side: joining it joins the club.
select tests.sign_in(:'ada');
set local role authenticated;
select is(public.rivalry_add_club_members(:'uab'), 1, 'The club''s members join its side (Cal; Bob already is)');
reset role;

-- The score: the average a member. UGA: Ann, Dee, Eve. UAB: Bob, Cal.
insert into public.move_board_totals (user_id, day, total) values
  (:'ann', :'today', 9000), ('00000000-0000-0000-0000-0000000dee01', :'today', 3000),
  (:'bob', :'today', 12000), (:'cal', :'today', 0), (:'bob', :'today'::date - 1, 50000)
  on conflict (user_id, day) do update set total = excluded.total;
select is((select today_avg from public.rivalry_scores(:'rid', :'today') where side_id = :'uga'), 4000::numeric, 'UGA: 12,000 over 3 members');
select is((select today_avg from public.rivalry_scores(:'rid', :'today') where side_id = :'uab'), 6000::numeric, 'UAB: 12,000 over 2, so UAB leads');
select is((select total_avg from public.rivalry_scores(:'rid', :'today') where side_id = :'uab'), 6000::numeric, 'Days before it started don''t count');

-- What people see.
select tests.sign_in(:'ann');
set local role authenticated;
select public.rivalry_state(:'rid') as st \gset
select is(jsonb_array_length((:'st'::jsonb) -> 'teammates'), 3, 'Ann sees her side''s three');
select is((:'st'::jsonb) -> 'captain_of', '[]'::jsonb, 'A member sees no captain''s list');
select is((select jsonb_array_length(public.my_rivalries())), 1, 'It''s in her rivalries');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.rivalry_state(:'rid') as st \gset
select is(jsonb_array_length((:'st'::jsonb) -> 'captain_of' -> 0 -> 'invites'), 3, 'The captain sees the emails invited');
reset role;
select id as cup from public.rivalries where name = 'Club cup' \gset
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($$ select public.rivalry_state(%L) $$, :'cup'),
  'You''re not in that rivalry.', 'Someone outside a rivalry can''t read it');
reset role;
select tests.sign_in(:'cal');
set local role authenticated;
select is((public.rivalry_state(:'rid') -> 'captain_of' -> 0 ->> 'name'), 'UAB', 'Cal captains UAB only');
-- A new code; the old one stops working.
select public.rivalry_set_code(:'uab', null, true) as new_code \gset
reset role;
select is(public.rivalry_code_preview(:'uab_code'), null, 'An old code stops working');
select ok(public.rivalry_code_preview(:'new_code') is not null, 'The new one works');

-- Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$ select public.admin_rivalries_overview() $$, 'not authorized', 'Only an admin reads the overview');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_rivalries_overview() ->> 'joined')::int, 3, 'Admin: three invites joined (Ann, Dee, Fay''s by Eve)');
reset role;

select * from finish();
