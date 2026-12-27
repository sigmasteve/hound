-- 0507: Fast together with a club. Everyone in the club who can fast is
-- asked (friends or not), never an under-16 or a blocked member; anyone
-- already fasting joins with their fast; one club fast a club in 20
-- hours; each member who ends on plan gets the Bones once two have.
select plan(22);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Kid') as kid \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Boss', true) as boss \gset
select (now() at time zone 'utc')::date as today \gset
insert into public.fasting_profiles (user_id, age, plan_hours) values
  (:'ann', 'ok', 16), (:'bob', 'ok', 16), (:'cat', 'ok', 16), (:'dee', 'ok', 16), (:'eve', 'ok', 16), (:'kid', 'under', 16)
  on conflict (user_id) do update set age = excluded.age;
insert into public.clubs (id, code, name, sport, is_public, created_by) values
  ('00000000-0000-0000-0000-000000507c01', 'FAST07', 'Fast Hounds', 'fasting', true, :'ann');
insert into public.club_members (club_id, user_id, role, muted) values
  ('00000000-0000-0000-0000-000000507c01', :'ann', 'owner', false),
  ('00000000-0000-0000-0000-000000507c01', :'bob', 'member', false),
  ('00000000-0000-0000-0000-000000507c01', :'cat', 'member', true),
  ('00000000-0000-0000-0000-000000507c01', :'kid', 'member', false),
  ('00000000-0000-0000-0000-000000507c01', :'dee', 'member', false);
insert into public.user_blocks (blocker, blocked) values (:'dee', :'ann');
-- Eve is Ann's friend, not in the club.
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'eve', 'accepted');
-- Bob is already fasting, 3 hours in.
insert into public.fasts (user_id, goal_hours, started_at) values (:'bob', 16, now() - interval '3 hours');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.fasting_my_clubs() -> 0 ->> 'can_join')::int, 2, 'The club would ask Bob and Cat: not Kid (under 16), not Dee (blocked)');
select is((public.fasting_my_clubs() -> 0 ->> 'fasting_now')::int, 1, 'One of them is fasting now');
select is(jsonb_array_length(public.fasting_club_preview('00000000-0000-0000-0000-000000507c01') -> 'people'), 2, 'The preview lists the two');
select is((select count(*)::int from jsonb_array_elements(public.fasting_club_preview('00000000-0000-0000-0000-000000507c01') -> 'people') e where e -> 'fast' is not null and e -> 'fast' <> 'null'::jsonb),
  1, 'Bob shows as fasting already');
select public.fasting_start_club('00000000-0000-0000-0000-000000507c01', 16, null, array[:'eve']::uuid[]) as s \gset
select is((:'s'::jsonb ->> 'asked')::int, 3, 'Asked Bob, Cat and friend Eve');
select :'s'::jsonb ->> 'pack_id' as pack \gset
select throws_ok($$select public.fasting_start_club('00000000-0000-0000-0000-000000507c01', 16)$$,
  'The club already has a fast going today. Join it from Needs you.', 'Starting again: the club''s fast is already going');
reset role;
select is((select count(*)::int from public.fast_pack_members where pack_id = :'pack'), 4, 'Ann and the three asked are in the pack');
select is((select club_id::text from public.fast_packs where id = :'pack'), '00000000-0000-0000-0000-000000507c01', 'The pack is the club''s');
select ok(not exists (select 1 from public.fast_pack_members where pack_id = :'pack' and user_id in (:'kid', :'dee')), 'Kid and Dee weren''t asked');

-- Bob can't start another club fast today.
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.fasting_start_club('00000000-0000-0000-0000-000000507c01', 16)$$,
  'The club already has a fast going today. Join it from Needs you.', 'One club fast a club a day');
select is(public.fasting_waiting() -> 0 ->> 'club', 'Fast Hounds', 'The invite names the club');
select is(public.fasting_my_clubs() -> 0 -> 'today' ->> 'mine', 'invited', 'My clubs shows today''s club fast');
select public.fasting_pack_join(:'pack');
reset role;
select is((select started_at < now() - interval '2 hours' from public.fasts where user_id = :'bob' and pack_id = :'pack'), true, 'Bob joined with the fast he was on');

select tests.sign_in(:'cat');
set local role authenticated;
select public.fasting_pack_join(:'pack');
select is((public.fasting_pack(:'pack') ->> 'each')::boolean, true, 'A club pack pays each one who makes it');
select is(public.fasting_pack(:'pack') -> 'club' ->> 'name', 'Fast Hounds', 'The pack shows its club');
reset role;

-- Cat misses, Ann and Bob make it: both paid, and one miss costs nobody.
update public.fasts set started_at = now() - interval '17 hours' where pack_id = :'pack' and user_id in (:'ann', :'bob');
update public.fasts set started_at = now() - interval '5 hours' where pack_id = :'pack' and user_id = :'cat';
select tests.sign_in(:'cat');
set local role authenticated;
select is((public.fasting_end(:'today'::date) ->> 'pack_bones')::int, 0, 'Cat ended short: nothing');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.fasting_end(:'today'::date) ->> 'pack_bones')::int, 0, 'Ann first on plan: waits for a second');
reset role;
select bones_balance as ann_before from public.profiles where id = :'ann' \gset
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.fasting_end(:'today'::date) ->> 'pack_bones')::int, 10, 'Bob makes two: he gets the bonus');
reset role;
select is((select bones_balance from public.profiles where id = :'ann') - :ann_before, 10, 'And Ann is paid then too');
select is((select count(*)::int from public.fast_pack_members where pack_id = :'pack' and paid_at is not null), 2, 'Paid only the two who made it');
select is(public.fasting_pack_settle(:'pack'), 0, 'Settling again pays nothing more');

select tests.sign_in(:'boss');
set local role authenticated;
select is((public.admin_club_fast_overview() ->> 'paid_30d')::int, 2, 'Admin counts the two paid');
reset role;

select * from finish();
