-- 0536: the wizard and Today's sweep never pick a long Global.
select plan(3);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Race A', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as a \gset
select public.publish_global_challenge('Year miles', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as y \gset
select public.publish_global_challenge('Long one', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as l \gset
reset role;
update public.challenges set extended = true where id = :'y';
update public.challenges set ends_at = starts_at + interval '90 days' where id = :'l';

select tests.sign_in(:'ann');
set local role authenticated;
select is((select string_agg(x ->> 'name', ',') from jsonb_array_elements(public.welcome_pick_globals() -> 'picks') x),
  'Race A', 'The wizard offers neither the Extended distance nor the 90-day Global');
reset role;
select ok((select count(*) from public.auto_join_candidates(:'ann')) = 1, 'Only the short one is a candidate');
select ok(exists (select 1 from public.challenges where id = :'y' and is_global), 'The Extended one is still a Global anyone can join');

select * from finish();
