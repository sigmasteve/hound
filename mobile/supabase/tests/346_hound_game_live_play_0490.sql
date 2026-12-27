-- 0490: walking together in the hound game. The tests' Postgres has no
-- Realtime, so a stand-in rt_test.messages and rt_test.topic() (the same
-- columns and setting Supabase's use) take the policies.
select plan(30);

create schema if not exists rt_test;
create table if not exists rt_test.messages (
  id bigserial primary key, topic text not null, extension text not null,
  payload jsonb, event text, private boolean default true);
create or replace function rt_test.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')::text;
$$;
alter table rt_test.messages enable row level security;
grant usage on schema rt_test to authenticated;
grant select, insert on rt_test.messages to authenticated;
grant usage, select on sequence rt_test.messages_id_seq to authenticated;
grant execute on function rt_test.topic() to authenticated;
select ok(public.hg_live_install_policies('rt_test'), 'The policies go on rt_test.messages');

-- Ann and Bob are friends; Cat is a stranger; Dee is a friend Ann blocked;
-- Steve is everyone's first friend (automatic); Eve is a friend who hides;
-- Fay is a friend who doesn't play the game.
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Steve') as steve \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Fay') as fay \gset
select tests.new_user('Boss', true) as boss \gset
delete from public.friendships where true;
insert into public.friendships (requester_id, recipient_id, status, auto) values
  (:'bob', :'ann', 'accepted', false), (:'dee', :'ann', 'accepted', false),
  (:'steve', :'ann', 'accepted', true), (:'eve', :'ann', 'accepted', false), (:'fay', :'ann', 'accepted', false);
insert into public.user_blocks (blocker, blocked) values (:'ann', :'dee');
insert into game.players (user_id) values (:'ann'), (:'bob'), (:'cat'), (:'dee'), (:'steve'), (:'eve');

-- Off until Admin turns it on.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.hg_live() ->> 'on', 'false', 'Off to start');
select is(public.hg_live() -> 'me', 'null'::jsonb, 'with no topic');
select throws_ok('select public.admin_hg_set_live(true, null)', 'Admins only.', 'Only an admin turns it on');
reset role;
select tests.sign_in(:'boss');
set local role authenticated;
select lives_ok('select public.admin_hg_set_live(true, null)', 'An admin turns it on');
reset role;

-- Everyone opens the game.
select tests.sign_in(:'eve');
set local role authenticated;
select is(public.hg_set_show_me(false) ->> 'show_me', 'false', 'Eve hides');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.hg_live() #>> '{me,topic}' as bob_topic \gset
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select public.hg_live() #>> '{me,topic}' as cat_topic \gset
reset role;
select tests.sign_in(:'dee');
set local role authenticated;
select public.hg_live() #>> '{me,topic}' as dee_topic \gset
reset role;
select tests.sign_in(:'steve');
set local role authenticated;
select public.hg_live() #>> '{me,topic}' as steve_topic \gset
reset role;
select key as eve_key from game.live where user_id = :'eve' \gset
select public.hg_live_topic(:'eve', :'eve_key') as eve_topic \gset

select tests.sign_in(:'ann');
set local role authenticated;
select public.hg_live() as ann_live \gset
select public.hg_live() #>> '{me,topic}' as ann_topic \gset
select ok(:'ann_topic' ~ ('^hg:valley:' || :'ann' || ':[0-9a-f]{18}$'), 'Ann''s topic is hers, with a key');
select is(jsonb_array_length(:'ann_live'::jsonb -> 'friends'), 1, 'One friend to watch');
select is(:'ann_live'::jsonb #>> '{friends,0,id}', :'bob', 'Bob: not the stranger, the blocked friend, the automatic friend, the hidden one or the one not playing');
select is(:'ann_live'::jsonb #>> '{friends,0,topic}', :'bob_topic', 'with his topic');

-- Realtime's checks, as Ann.
create function pg_temp.can_read(p_topic text) returns boolean language plpgsql as $$
declare n int;
begin
  perform set_config('realtime.topic', p_topic, true);
  select count(*) into n from rt_test.messages m where m.topic = p_topic;
  return n > 0;
end $$;
create function pg_temp.can_send(p_topic text) returns boolean language plpgsql as $$
begin
  perform set_config('realtime.topic', p_topic, true);
  insert into rt_test.messages (topic, extension, event, payload) values (p_topic, 'broadcast', 'at', '{}');
  return true;
exception when insufficient_privilege then return false;
end $$;
grant execute on function pg_temp.can_read(text), pg_temp.can_send(text) to authenticated;
reset role;
insert into rt_test.messages (topic, extension, event, payload)
select t, 'broadcast', 'at', '{}' from unnest(array[:'ann_topic', :'bob_topic', :'cat_topic', :'dee_topic', :'steve_topic', :'eve_topic']) t;
insert into rt_test.messages (topic, extension, event, payload) values ('room-1', 'broadcast', 'x', '{}');

select tests.sign_in(:'ann');
set local role authenticated;
select ok(pg_temp.can_send(:'ann_topic'), 'Ann sends on her own topic');
select ok(pg_temp.can_read(:'ann_topic'), 'and reads it');
select ok(pg_temp.can_read(:'bob_topic'), 'A friend: Ann hears Bob');
select ok(not pg_temp.can_send(:'bob_topic'), 'but can''t send as him');
select ok(not pg_temp.can_read(:'cat_topic'), 'A stranger: no');
select ok(not pg_temp.can_read(:'dee_topic'), 'A blocked friend: no');
select ok(not pg_temp.can_read(:'steve_topic'), 'An automatic friend: no');
select ok(not pg_temp.can_read(:'eve_topic'), 'A hidden friend: no');
select ok(not pg_temp.can_read('room-1'), 'Nothing else opened up');
select ok(not pg_temp.can_read(replace(:'bob_topic', right(:'bob_topic', 18), '000000000000000000')), 'A wrong key: no');
reset role;

-- Hiding works both ways, and leaves listeners on a dead topic.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.hg_set_show_me(false) -> 'friends', '[]'::jsonb, 'Hidden, Bob sees no one');
select ok(not pg_temp.can_send(:'bob_topic'), 'and can''t send');
select is(public.hg_set_show_me(true) ->> 'show_me', 'true', 'Bob shows again');
select public.hg_live() #>> '{me,topic}' as bob_topic2 \gset
select isnt(:'bob_topic2'::text, :'bob_topic', 'on a new topic');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not pg_temp.can_read(:'bob_topic'), 'Ann can''t read the old one');
reset role;

-- Unfriending gives both new keys.
delete from public.friendships where requester_id = :'bob' and recipient_id = :'ann';
select isnt((select public.hg_live_topic(:'bob', key) from game.live where user_id = :'bob'), :'bob_topic2', 'Unfriended: Bob''s key changes');

-- hg_friends leaves out automatic friendships.
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not (public.hg_friends() @> jsonb_build_array(jsonb_build_object('id', :'steve'::uuid))), 'hg_friends leaves out the automatic friend');
reset role;

-- Admin's numbers, and switching off.
select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_hg_live_overview() ->> 'hidden')::int, 1, 'Admin sees one hidden player');
select lives_ok('select public.admin_hg_set_live(false, null)', 'and turns it off');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select ok(not pg_temp.can_send(:'ann_topic'), 'Off: nobody sends');
reset role;

select * from finish();
