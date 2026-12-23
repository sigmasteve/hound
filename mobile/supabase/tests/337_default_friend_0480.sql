-- 0480: the default first friend takes asks only from real friends.
select plan(18);

select tests.new_user('Steve', true) as steve \gset
update public.profiles set is_default_friend = true where id = :'steve';
select tests.new_user('Una') as una \gset
select tests.new_user('Rita') as rita \gset
select tests.new_user('Ada', true) as ada \gset

select ok((select auto from public.friendships where requester_id = :'steve' and recipient_id = :'una'),
  'A signup''s friendship with the default friend is automatic');
select ok(public.friend_held(:'una', :'steve'), 'Una''s asks are held from Steve');
select ok(not public.friend_held(:'steve', :'una'), '... but not Steve''s to Una');
select is(public.social_held_recipients(:'una', array[:'steve', :'rita']::uuid[]), array[:'steve']::uuid[],
  'Only Steve is held from Una''s pings');

-- A friend made later (a code, a request) is real.
insert into public.friendships (requester_id, recipient_id, status) values (:'una', :'rita', 'accepted');
select ok(not (select auto from public.friendships where requester_id = :'una' and recipient_id = :'rita'),
  'A friend made later is real');

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at) values
  ('33333333-0000-0000-0000-000000000001', 'Ours', 'steps', :'una', 7, now(), now() + interval '7 days');

select tests.sign_in(:'una');
set local role authenticated;
select throws_like(format($q$select public.pair_invite(%L)$q$, :'steve'), '%everyone''s first friend%',
  'Una can''t ask Steve for a pair streak');
select throws_like(format($q$select public.chat_open_dm(%L)$q$, :'steve'), '%everyone''s first friend%',
  'Una can''t open a chat with Steve');
select throws_like(format($q$insert into public.challenge_invites (challenge_id, inviter_id, invitee_id) values
  ('33333333-0000-0000-0000-000000000001', %L, %L)$q$, :'una', :'steve'), '%everyone''s first friend%',
  'Una can''t invite Steve to a challenge');
select ok(not exists (select 1 from jsonb_array_elements(public.pair_matches() -> 'friends') x where x->>'id' = :'steve'),
  'Steve isn''t in Una''s pair matches');
select lives_ok(format($q$select public.chat_create_group('Walkers', array[%L, %L]::uuid[])$q$, :'steve', :'rita'),
  'A group with Steve in it is still made');
select throws_like($q$select public.default_friend_set_real(array[gen_random_uuid()], true)$q$, '%Only the default first friend%',
  'Only the default friend marks friends real');
select throws_like(format($q$select public.admin_set_default_friend(%L, true)$q$, :'una'), '%Admins only%',
  'Only admins set the default friend');
reset role;
select is((select count(*)::int from public.chat_members m join public.chats c on c.id = m.chat_id
            where c.name = 'Walkers' and m.user_id = :'steve'), 0, '... without Steve');

-- Steve starts a pair streak with Una: it's real now.
select tests.sign_in(:'steve');
set local role authenticated;
select lives_ok(format($q$select public.pair_invite(%L)$q$, :'una'), 'Steve can ask Una');
reset role;
select ok(not public.friend_held(:'una', :'steve'), 'Once Steve has asked, Una is a real friend');

-- Rita is marked real by Steve.
insert into public.friendships (requester_id, recipient_id, status, auto) values (:'steve', :'rita', 'accepted', true)
  on conflict do nothing;
select tests.sign_in(:'steve');
set local role authenticated;
select is(public.default_friend_set_real(array[:'rita']::uuid[], true), 1, 'Steve marks Rita real');
select ok((select (x->>'real')::boolean from jsonb_array_elements(public.admin_default_friend_overview() -> 'friends') x
            where x->>'id' = :'rita'), 'Admin shows Rita as real');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select lives_ok(format($q$select public.admin_set_default_friend(%L, true)$q$, :'ada'), 'An admin can move the default friend');
reset role;

select * from finish();
