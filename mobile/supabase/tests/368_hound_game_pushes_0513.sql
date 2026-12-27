-- 0513: Hound Legends' own notifications.
select plan(37);

create or replace function tests.tz_at(p_hour int)
returns text
language sql
as $$
  select case when o = 0 then 'Etc/GMT' when o > 0 then 'Etc/GMT-' || o else 'Etc/GMT+' || (-o) end
  from (select ((p_hour - extract(hour from now() at time zone 'utc')::int + 35) % 24) - 11 as o) x;
$$;

select tests.new_user('Boss', true) as boss \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Tess') as tess \gset
update public.profiles set is_test = true where id = :'tess';
update public.profiles set time_zone = tests.tz_at(12) where id in (:'boss', :'ann', :'bob', :'cat', :'tess');
update public.profiles set time_zone = tests.tz_at(22) where id = :'dan';
insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'cat', 'accepted'), (:'ann', :'dan', 'accepted'), (:'ann', :'tess', 'accepted');
-- Everyone has opened the game, a while ago.
insert into game.players (user_id, last_at)
select unnest(array[:'ann', :'bob', :'cat', :'dan', :'tess']::uuid[]), now() - interval '3 hours';
-- Cat has only Hound; Bob only the game, with Nudges off.
insert into public.device_push_tokens (user_id, expo_push_token, platform) values (:'cat', 'ExponentPushToken[cat-hound]', 'ios');
update public.profiles set alert_social_push_enabled = false where id = :'bob';

-- ── Tokens ──
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.hg_push_on('nope', 'ios')$$, 'That is not a push token.', 'Only a push token');
select throws_ok($$select public.hg_push_on('ExponentPushToken[bob]', 'watch')$$, 'A phone is ios, ipad or android.', 'Only the three kinds of phone');
select is(public.hg_push_on('ExponentPushToken[bob]', 'ios'),
  '{"on": true, "calls": true, "gifts": true, "visits": true}'::jsonb, 'Bob''s game phone is registered; every switch starts on');
reset role;
select is((select count(*) from public.device_push_tokens where expo_push_token = 'ExponentPushToken[bob]')::int, 0,
  'A game token never goes in Hound''s table');

-- A token moves to whoever signs in on that phone.
select tests.sign_in(:'dan');
set local role authenticated;
select public.hg_push_on('ExponentPushToken[bob]', 'android', 'staging');
reset role;
select is((select user_id::text || platform || app from game.push_tokens where token = 'ExponentPushToken[bob]'),
  :'dan' || 'androidstaging', 'The token is Dan''s now');
select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_push_off('ExponentPushToken[bob]');
reset role;
select is((select count(*) from game.push_tokens where token = 'ExponentPushToken[bob]')::int, 1,
  'Bob can''t take Dan''s token off');
select tests.sign_in(:'dan');
set local role authenticated;
select public.hg_push_off('ExponentPushToken[bob]');
reset role;
select is((select count(*) from game.push_tokens where token = 'ExponentPushToken[bob]')::int, 0, 'Dan takes it off');
select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_push_on('ExponentPushToken[bob]', 'ios');
select is(public.hg_push_set(null, false, null) - 'on',
  '{"calls": true, "gifts": false, "visits": true}'::jsonb, 'A null keeps a switch');
select public.hg_push_set(null, true, null);
reset role;
set local role authenticated;
select throws_ok($$select public.hg_push_drop_tokens(array['x'])$$, '42501', null, 'Only send-game-push drops tokens');
reset role;

-- ── Calls ──
update game.call_config set enabled = true where id;
select tests.sign_in(:'ann');
set local role authenticated;
select is((select count(*) from jsonb_array_elements(public.hg_callable() -> 'friends') f where f ->> 'id' = :'bob')::int, 1,
  'Bob can be called on the game alone, Nudges off');
select is((select count(*) from jsonb_array_elements(public.hg_callable() -> 'friends') f where f ->> 'id' = :'cat')::int, 1,
  'Cat still can, on Hound');
select public.hg_call(:'bob', 'flag', current_date) as r1 \gset
select public.hg_call(:'cat', 'crates', current_date) as r2 \gset
reset role;
select is((select via from game.calls where id = (:'r1'::jsonb ->> 'id')::uuid), 'game', 'Bob''s call went to the game');
select is((select count(*) from game.pushes where kind = 'call' and user_id = :'bob' and ref = :'r1'::jsonb ->> 'id')::int, 1,
  'and was logged once');
select is((select via from game.calls where id = (:'r2'::jsonb ->> 'id')::uuid), 'hound', 'Cat''s went to Hound, as before');
select is((select count(*) from game.pushes where user_id = :'cat')::int, 0, 'with nothing on the game''s side');
update public.profiles set alert_game_call_push_enabled = false where id = :'bob';
select is(public.hg_call_can(:'ann', :'bob'), false, 'Game invites off: Bob can''t be called');
update public.profiles set alert_game_call_push_enabled = true where id = :'bob';

-- ── Gifts ──
insert into game.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[ann]', :'ann', 'ios'), ('ExponentPushToken[dan]', :'dan', 'android'),
  ('ExponentPushToken[tess]', :'tess', 'ipad');
select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_leave(:'ann', (now() at time zone 'utc')::date, 'ball');
reset role;
select is((select count(*) from game.pushes where kind = 'gift' and user_id = :'ann')::int, 1, 'Ann hears Bob left something');
select tests.sign_in(:'cat');
set local role authenticated;
select public.hg_leave(:'ann', (now() at time zone 'utc')::date, null);
reset role;
select is((select count(*) from game.pushes where kind = 'gift' and user_id = :'ann')::int, 1, 'One gift push a day');
-- Dan is at 10 PM: his waits.
select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_leave(:'dan', (now() at time zone 'utc')::date, 'shell');
reset role;
select is((select count(*) from game.pushes where kind = 'gift' and user_id = :'dan')::int, 0, 'Not after 8 PM their time');
update public.profiles set time_zone = tests.tz_at(12) where id = :'dan';
update game.players set last_at = now() where user_id = :'dan';
select public.hg_push_tick();
select is((select count(*) from game.pushes where kind = 'gift' and user_id = :'dan')::int, 0, 'Never while they''re playing');
update game.players set last_at = now() - interval '1 hour' where user_id = :'dan';
select is((public.hg_push_tick() ->> 'gifts')::int, 1, 'The next run sends the one that waited');
-- A test account's print never reaches a real one.
select tests.sign_in(:'tess');
set local role authenticated;
select public.hg_leave(:'ann', (now() at time zone 'utc')::date, 'flower');
reset role;
update game.left_at_home set at = now() - interval '1 minute' where visitor_id = :'cat';
update game.left_at_home set at = now() - interval '2 minutes' where visitor_id = :'bob';
delete from game.pushes where kind = 'gift' and user_id = :'ann';
select public.hg_gift_push(:'ann') as tp \gset
select is((select ref from game.pushes where kind = 'gift' and user_id = :'ann'), :'cat',
  'The newest real friend''s print, not the test account''s');
update game.push_config set gifts_enabled = false where id;
delete from game.pushes where kind = 'gift';
select is(public.hg_gift_push(:'ann'), null, 'Admin''s switch off: no gift pushes');
update game.push_config set gifts_enabled = true where id;
select public.hg_gift_push(:'ann') as gp \gset

-- ── Old Thunder ──
insert into game.boss_events (id, boss, starts_at, ends_at, enabled, testers_only)
values ('thunder-test', 'thunder', now() + interval '1 day', now() + interval '3 days', true, true);
update game.players set last_at = now() - interval '3 hours' where true;
select is(public.hg_boss_push_due(), 1, 'Testers only: only Tess hears, before it starts');
select is((select user_id::text from game.pushes where kind = 'boss'), :'tess', 'and it''s Tess');
select is(public.hg_boss_push_due(), 0, 'Once a visit');
update game.boss_events set testers_only = false, starts_at = now() - interval '1 hour' where id = 'thunder-test';
update game.players set last_at = now() where user_id = :'bob';
update game.push_prefs set visits = false where user_id = :'dan';
insert into game.push_prefs (user_id, visits) values (:'dan', false) on conflict (user_id) do update set visits = false;
select is(public.hg_boss_push_due(), 1, 'Ann hears; Bob opened the game since he came; Dan switched visits off');
select is((select count(*) from game.pushes where kind = 'boss' and user_id = :'ann')::int, 1, 'Ann it is');
update game.boss_events set beaten_at = now() where id = 'thunder-test';
delete from game.pushes where kind = 'boss';
select is(public.hg_boss_push_due(), 0, 'Not once he''s beaten');

-- ── Taps and Admin ──
select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_push_tap(:'gp');
select throws_ok($$select public.admin_hg_push_overview()$$, 'Admins only.', 'Admins only');
reset role;
select isnt((select tapped_at from game.pushes where id = :'gp'), null, 'A tap is counted');
select tests.sign_in(:'boss');
set local role authenticated;
select is(public.admin_hg_push_overview() -> 'phones', '{"people": 3, "ios": 2, "ipad": 0, "android": 1}'::jsonb,
  'Phones by kind, test accounts left out');
select is((public.admin_hg_push_overview() -> 'kinds' -> 'gift' ->> 'tapped')::int, 1, 'Gifts tapped');
select throws_ok($$select public.admin_hg_set_push(null, null, 20, 9, null)$$, 'Notifications end after they start.', 'Hours must make sense');
select is((public.admin_hg_set_push(null, false, null, null, null) -> 'config' ->> 'visits_enabled')::boolean, false, 'Admin turns visits off');
reset role;
update game.push_config set gifts_enabled = false, visits_enabled = false where id;
update game.call_config set enabled = false where id;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_push_state() ->> 'on')::boolean, false, 'Every kind off in Admin: the game hides it all');
reset role;
select ok(public.hg_has_game_push(:'bob'), 'Bob still has his game phone');

select * from finish();
