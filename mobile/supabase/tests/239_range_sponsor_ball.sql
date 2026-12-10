-- 0369: a visit to Hound Range's sponsor gives a bonus ball today, once a
-- day, on top of the bucket; the report counts them.
select plan(9);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Range Week', 'range', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.range_setup_global(:'g', null, array['points']);
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.range_state(:'g', 0) as before \gset
select is(public.range_sponsor_offer(:'g') ->> 'balls', '0', 'No sponsor: no offer');
select throws_ok(format($q$select public.range_sponsor_visit(%L)$q$, :'g'), 'That offer has ended.', '... and no ball');
reset role;

insert into public.sponsor_campaigns (surface, name, link_url, starts_at, ends_at, placements)
  values ('range', 'Trailmix', 'https://example.com', now() - interval '1 hour', now() + interval '1 day', array['bay_screen', 'finish'])
  returning id as sp \gset

select tests.sign_in(:'ann');
set local role authenticated;
select is(public.range_sponsor_offer(:'g') ->> 'done', 'false', 'The offer is there');
select is(public.range_sponsor_visit(:'g') ->> 'balls', '1', 'A visit gives a ball');
select is(public.range_sponsor_visit(:'g') ->> 'balls', '0', '... once a day');
select public.range_state(:'g', 0) as after \gset
select is(public.range_sponsor_offer(:'g') ->> 'done', 'true', 'The offer says it''s used');
reset role;
select is(((:'after'::jsonb) -> 'bucket' ->> 'balls')::int, ((:'before'::jsonb) -> 'bucket' ->> 'balls')::int + 1, 'The bucket has one more');

select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok(format($q$select public.range_sponsor_visit(%L)$q$, :'g'), 'Join Hound Range to play.', 'Only a player gets one');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((select (c -> 'report' ->> 'bonusBalls')::int from jsonb_array_elements(public.admin_sponsor_campaigns() -> 'campaigns') c where c ->> 'id' = :'sp'),
  1, 'The report counts the bonus balls');
reset role;

select * from finish();
