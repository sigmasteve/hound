-- 0539: the wizard offers the yard's featured Global, unticked, and joins it
-- only when it's kept.
select plan(9);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Race A', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as a \gset
select public.publish_global_challenge('My year', 'steps', 7, now() + interval '1 day', now() + interval '3 days') as y \gset
select public.publish_global_challenge('Other year', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as o \gset
reset role;
update public.challenges set extended = true, ends_at = starts_at + interval '365 days' where id in (:'y', :'o');

-- Nothing featured: no offer.
select tests.sign_in(:'ann');
set local role authenticated;
select ok(public.welcome_pick_globals() -> 'offer' = 'null'::jsonb, 'No offer while nothing is in the yard');
reset role;

-- Ada features both; My year first.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_yard_global(:'y', true, null, 0) is not null;
select public.admin_set_yard_global(:'o', true, null, 1) is not null;
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select public.welcome_pick_globals() as w \gset
select is(:'w'::jsonb #>> '{offer,name}', 'My year', 'The first in the yard''s order is offered, though it starts tomorrow');
select is((select string_agg(x ->> 'name', ',') from jsonb_array_elements(:'w'::jsonb -> 'picks') x), 'Race A', '... and the ticked picks are as before');

-- Ann keeps Race A only: not joined to the offer.
select is(public.welcome_join_globals(array[:'a']::uuid[]), 1, 'She''s in the one she kept');
reset role;
select ok(not exists (select 1 from public.challenge_participants where user_id = :'ann' and challenge_id = :'y'), 'Never joined to the offer she left unticked');
select ok(exists (select 1 from public.welcome_offers where user_id = :'ann' and challenge_id = :'y' and not kept), '... and it''s noted as offered');

-- Bob ticks it.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.welcome_join_globals(array[:'a', :'y']::uuid[]), 2, 'Bob kept both');
reset role;
select ok(exists (select 1 from public.challenge_participants where user_id = :'bob' and challenge_id = :'y'), 'Bob is in the offer');

select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_new_user_guide_overview() -> 'offer_7d' -> 0 ->> 'joined')::int, 1, 'Admin counts the offer and who joined');
reset role;

select * from finish();
