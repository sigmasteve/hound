-- 0482: Punt, Pass & Kick in 3D. A try keeps how it was played (swipe or
-- meter, the timing), and the 'football' sponsor: the golden ball (the day's
-- first try ×2), the coffin-corner box (×2), a visit's extra try, Admin.
select plan(20);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Punt, Pass & Kick', 'football', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.football_setup_global(:'g');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select is(public.football_sponsor(:'g'), null, 'No sponsor: nothing to show');
select throws_ok(format($q$select public.football_sponsor_visit(%L)$q$, :'g'), 'That offer has ended.', '... and no visit');
select public.football_try(:'g', 'kick', 30, 60, 0, 0, 'swipe', -40) as t1 \gset
reset role;

select is((select via from public.football_tries where user_id = :'ann' and n = 1), 'swipe', 'The try keeps the swipe');
select is((select timing_ms from public.football_tries where user_id = :'ann' and n = 1), -40, '... and its timing');
select is((select gold from public.football_tries where user_id = :'ann' and n = 1), false, 'No sponsor: no golden ball');

insert into public.sponsor_campaigns (surface, name, link_url, starts_at, ends_at, placements)
  values ('football', 'Gridco', 'https://example.com', now() - interval '1 hour', now() + interval '1 day',
          array['chip', 'posts', 'endzone', 'gold_kick', 'box', 'extra_try', 'finish'])
  returning id as sp \gset
select throws_ok($q$insert into public.sponsor_campaigns (surface, name, link_url, starts_at, ends_at, placements)
  values ('football', 'Bad', 'https://example.com', now(), now() + interval '1 day', array['car', 'scoreboard'])$q$,
  '23514', null, 'Only known placements');

select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.football_sponsor(:'g') as s0 \gset
select is((:'s0'::jsonb) ->> 'name', 'Gridco', 'The sponsor shows');
select is((:'s0'::jsonb) -> 'gold' ->> 'ready', 'true', 'Today''s golden ball is ready');
select is((:'s0'::jsonb) -> 'tries' ->> 'offer', 'true', 'A visit gives a try');
select public.football_try(:'g', 'kick', 30, 60, 0, 0, 'meter', null) as b1 \gset
reset role;

select is((:'b1'::jsonb) -> 'result' ->> 'gold', 'true', 'The first try is the golden ball');
select is((select score from public.football_tries where user_id = :'bob' and n = 1),
  (select round(((public.football_kick(t.choice, t.power, t.accuracy, t.strength, t.noise)) ->> 'score')::int * 2)::int
     from public.football_tries t where t.user_id = :'bob' and t.n = 1),
  '... scoring double');
select is((select timing_ms from public.football_tries where user_id = :'bob' and n = 1), null, 'The meter keeps no timing');

select tests.sign_in(:'bob');
set local role authenticated;
select public.football_try(:'g', 'kick', 30, 60, 0, 0, 'swipe', 10) as b2 \gset
select is((:'b2'::jsonb) -> 'result' ->> 'gold', null, 'Only the first try is gold');
select public.football_try(:'g', 'kick', 40, 60, 0) as b3;
select throws_like(format($q$select public.football_try(%L, 'kick', 30, 60, 0)$q$, :'g'), 'No Kick tries left today.%', 'Three kicks, then none');
select is(public.football_sponsor_visit(:'g'), 1, 'A visit gives a try');
select is(public.football_sponsor_visit(:'g'), 0, '... once a day');
select lives_ok(format($q$select public.football_try(%L, 'kick', 30, 60, 0)$q$, :'g'), 'The extra try kicks');
select is(public.football_sponsor(:'g') -> 'tries' ->> 'claimed', 'true', 'The offer says it''s used');
reset role;

-- The box: a punt that stops 88-99, aimed right.
select is((select count(*)::int from public.football_tries where box), 0, 'No box yet');

select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_football_overview() -> 'sponsor_7d' ->> 'visits')::int = 1
      and (public.admin_football_overview() -> 'via_7d' ->> 'swipe')::int = 2, 'Admin counts the visit and the swipes');
reset role;

select * from finish();
