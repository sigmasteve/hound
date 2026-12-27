-- 0510: calling a friend into Hound Legends.
select plan(27);

-- A time zone whose clock reads p_hour now (Etc/GMT's sign is backwards).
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
select tests.new_user('Eve') as eve \gset
select tests.new_user('Fay') as fay \gset
select tests.new_user('Gus') as gus \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Hal') as hal \gset
update public.profiles set is_test = true where id = :'tess';
update public.profiles set time_zone = tests.tz_at(12) where id in (:'boss', :'ann', :'bob', :'cat', :'dan', :'fay', :'gus', :'tess', :'hal');
update public.profiles set time_zone = tests.tz_at(22) where id = :'eve';

insert into public.friendships (requester_id, recipient_id, status) values
  (:'ann', :'bob', 'accepted'), (:'ann', :'cat', 'accepted'), (:'ann', :'dan', 'accepted'),
  (:'ann', :'eve', 'accepted'), (:'ann', :'fay', 'accepted'), (:'gus', :'fay', 'accepted'),
  (:'ann', :'tess', 'accepted'), (:'ann', :'hal', 'accepted');
update public.friendships set auto = true where requester_id = :'ann' and recipient_id = :'hal';
-- Everyone but Cat has opened the game and has a phone.
insert into game.players (user_id) select unnest(array[:'ann', :'bob', :'dan', :'eve', :'fay', :'gus', :'tess', :'hal']::uuid[]);
insert into public.device_push_tokens (user_id, expo_push_token, platform)
select u, 'ExponentPushToken[' || u || ']', 'ios'
from unnest(array[:'ann', :'bob', :'cat', :'dan', :'eve', :'fay', :'gus', :'tess', :'hal']::uuid[]) u;
update public.profiles set alert_game_call_push_enabled = false where id = :'dan';

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_call(:'bob', 'flag', current_date) ->> 'why', 'off', 'Off until Admin turns it on');
select is(public.hg_callable() -> 'friends', '[]'::jsonb, 'and nobody is callable while it''s off');
select throws_ok($$select public.admin_hg_set_calls(true, null, null, null, null, null)$$, 'Admins only.', 'Only an admin turns it on');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_set_calls(true, null, null, null, null, null) -> 'config' ->> 'enabled')::boolean, true, 'Admin turns it on');
select throws_ok($$select public.admin_hg_set_calls(null, null, null, null, 9, 20)$$, 'Calls end after they start.', 'Quiet hours must make sense');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.hg_callable() -> 'friends') @> jsonb_build_array(jsonb_build_object('id', :'bob', 'next_at', null)), true, 'Bob can be called now');
select is((select count(*) from jsonb_array_elements(public.hg_callable() -> 'friends') f
           where f ->> 'id' in (:'cat', :'dan', :'tess', :'hal'))::int, 0,
  'Not a friend who never opened the game, switched it off, is a test account or is an automatic friend');
select throws_ok($$select public.hg_call('00000000-0000-0000-0000-000000000000', 'chess', current_date)$$, 'A call is flag, crates or play.', 'Only the three calls');
select public.hg_call(:'bob', 'flag', current_date) as r \gset
select is((:'r'::jsonb ->> 'sent')::boolean, true, 'Ann calls Bob to capture the flag');
select is(public.hg_call(:'bob', 'crates', current_date) ->> 'why', 'friend_wait', 'Not the same friend again within 2 hours');
select ok((public.hg_call(:'bob', 'play', current_date) ->> 'next_at')::timestamptz > now() + interval '119 minutes', 'and says when');
select ok((select f ->> 'next_at' from jsonb_array_elements(public.hg_callable() -> 'friends') f where f ->> 'id' = :'bob') is not null,
  'hg_callable says when Bob can be called again');
select is(public.hg_call(:'cat', 'flag', current_date) ->> 'why', 'cant', 'Cat never opened the game');
select is(public.hg_call(:'dan', 'flag', current_date) ->> 'why', 'cant', 'Dan turned game invites off');
select is(public.hg_call(:'tess', 'flag', current_date) ->> 'why', 'cant', 'A test account isn''t called by a real one');
select is(public.hg_call(:'hal', 'flag', current_date) ->> 'why', 'cant', 'Nor an automatic first friend');
select is(public.hg_call(:'eve', 'flag', current_date) ->> 'why', 'quiet', 'Eve''s clock says 10 PM');
select ok((select t between now() + interval '10 hours' and now() + interval '12 hours'
           from (select (public.hg_call(:'eve', 'flag', current_date) ->> 'next_at')::timestamptz as t offset 0) x),
  'so her next 9 AM');
select is((public.hg_call(:'fay', 'play', current_date) ->> 'sent')::boolean, true, 'Ann calls Fay');
reset role;

update game.call_config set received_day = 1 where id;
select tests.sign_in(:'gus');
set local role authenticated;
select is(public.hg_call(:'fay', 'crates', current_date) ->> 'why', 'their_limit', 'Fay has had her calls today');
reset role;

update game.call_config set received_day = 3, sent_day = 2 where id;
update public.profiles set time_zone = tests.tz_at(12) where id = :'eve';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_call(:'eve', 'flag', current_date) ->> 'why', 'sent_limit', 'Two sent today is the limit here');
select is((public.hg_callable(current_date) ->> 'sent_left')::int, 0, 'and hg_callable says none left');
reset role;
update game.call_config set sent_day = 5 where id;
insert into public.user_blocks (blocker, blocked) values (:'eve', :'ann');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_call(:'eve', 'flag', current_date) ->> 'why', 'cant', 'A blocked pair never');
reset role;

select tests.sign_in(:'bob');
set local role authenticated;
select public.note_game_call_tap((:'r'::jsonb ->> 'id')::uuid, 'game');
select is((public.hg_set_calls(false) ->> 'on')::boolean, false, 'Bob turns game invites off from the game');
reset role;
select is((select alert_game_call_push_enabled from public.profiles where id = :'bob'), false, 'the same switch as Hound''s Settings');

select tests.sign_in(:'boss');
set local role authenticated;
select public.admin_hg_calls_overview() as o \gset
select is(jsonb_build_object('sent', :'o'::jsonb -> 'sent', 'tapped', :'o'::jsonb -> 'tapped', 'game', :'o'::jsonb -> 'opened' -> 'game'),
  '{"sent": 2, "tapped": 1, "game": 1}'::jsonb, 'Admin sees calls sent and tapped');
select is(:'o'::jsonb -> 'misses', '{"off": 1, "cant": 5, "quiet": 2, "sent_limit": 1, "friend_wait": 2, "their_limit": 1}'::jsonb, 'and the ones that didn''t go, by why');
reset role;

select * from finish();
