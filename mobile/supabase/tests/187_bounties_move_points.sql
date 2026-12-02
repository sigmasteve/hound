-- 0309: a bounty on Move points. The claim adds the claimer's own Move
-- points for their day on the server; a steps bounty is as before.
select plan(11);

select tests.new_user('Steve') as steve \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Boss', true) as boss \gset
update public.profiles set time_zone = 'UTC', bones_balance = 200 where id in (:'steve', :'ann');
insert into public.friendships (requester_id, recipient_id, status) values (:'steve', :'ann', 'accepted');
select date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' as midnight \gset

-- Ann's yoga class today: 30 min × 70 = 2,100 Move points.
select tests.sign_in(:'ann');
set local role authenticated;
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min)
  values (:'ann', 'hk:yoga', 'Yoga', :'midnight'::timestamptz + interval '1 minute', 'healthkit', 30);
reset role;
select is(public.move_points_day(:'ann', public.soccer_today(:'ann')), 2100, 'Ann has 2,100 Move points today');

select tests.sign_in(:'steve');
set local role authenticated;
select throws_ok($q$select public.post_bounty(10000, 25, now() + interval '5 hours', 'miles')$q$,
  'A bounty is on steps or Move points.', 'Steps or Move points only');
select public.post_bounty(10000, 25, now() + interval '5 hours', 'move') as bid \gset
reset role;
select is((select counts from public.bounties where id = :'bid'), 'move', 'Posted on Move points');

select tests.sign_in(:'ann');
set local role authenticated;
select is((select counts from public.list_bounties() where id = :'bid'), 'move', 'Friends see it''s on Move points');
select is((select claimed from public.claim_bounty(:'bid', 7000)), false, '7,000 steps + 2,100 isn''t 10,000');
select is((select bones from public.claim_bounty(:'bid', 8000)), 25, '8,000 steps + 2,100 is: Ann wins');
reset role;
select is((select claimed_steps from public.bounties where id = :'bid'), 10100, 'It keeps the total she reached');

-- A steps bounty doesn't count her yoga, and an older app's three-argument call posts one.
select tests.sign_in(:'steve');
set local role authenticated;
select public.post_bounty(10000, 25, now() + interval '5 hours') as sid \gset
reset role;
select is((select counts from public.bounties where id = :'sid'), 'steps', 'No kind given: steps, as before');
select tests.sign_in(:'ann');
set local role authenticated;
select is((select claimed from public.claim_bounty(:'sid', 8000)), false, 'A steps bounty takes steps only');
select is((select bones from public.claim_bounty(:'sid', 10000)), 25, '... and pays on 10,000 steps');
reset role;

select tests.sign_in(:'boss');
set local role authenticated;
select ok((public.admin_bounties_overview() ->> 'move_7d')::int >= 1 and (public.admin_bounties_overview() ->> 'claimed_move_7d')::int >= 1,
  'Admin counts Move points bounties and their claims');
reset role;

select * from finish();
