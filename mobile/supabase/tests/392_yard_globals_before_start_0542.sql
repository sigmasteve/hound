-- 0542: a Global switched on in the yard shows from 3 days before it starts,
-- to an admin, a test account, an ordinary account and a brand-new one, in it
-- or not; further off than that, it waits.
select plan(10);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Tess') as tess \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Neo') as neo \gset
update public.profiles set is_test = true where id = :'tess';
update public.profiles set created_at = now() where id = :'neo';

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, is_global, yard_on, yard_order) values
  ('77777777-0000-0000-0000-000000005421', 'My 2027', 'steps', :'ada', 365, now() + interval '6 hours', now() + interval '365 days', true, true, 0),
  ('77777777-0000-0000-0000-000000005422', 'Far off', 'steps', :'ada', 7, now() + interval '10 days', now() + interval '17 days', true, true, 1);
insert into public.challenge_participants (challenge_id, user_id) values ('77777777-0000-0000-0000-000000005421', :'ann');

create function pg_temp.ids() returns text[] language sql as $$
  select coalesce(array_agg(g ->> 'id' order by g ->> 'id'), '{}') from jsonb_array_elements(public.yard_globals()) g $$;
create function pg_temp.joined() returns text language sql as $$
  select g ->> 'joined' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000005421' $$;
grant execute on function pg_temp.ids(), pg_temp.joined() to authenticated;

select tests.sign_in(:'ada');
set local role authenticated;
select is(pg_temp.ids(), array['77777777-0000-0000-0000-000000005421'], 'Admin: starting tonight shows, 10 days off does not');
select is(pg_temp.joined(), 'false', '... not in it');
reset role;

select tests.sign_in(:'tess');
set local role authenticated;
select is(pg_temp.ids(), array['77777777-0000-0000-0000-000000005421'], 'Test account sees it');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select is(pg_temp.ids(), array['77777777-0000-0000-0000-000000005421'], 'Ordinary account in it sees it');
select is(pg_temp.joined(), 'true', '... as hers');
reset role;

select tests.sign_in(:'neo');
set local role authenticated;
select is(pg_temp.ids(), array['77777777-0000-0000-0000-000000005421'], 'Brand-new account, not in it, sees it');
select is(pg_temp.joined(), 'false', '... to join');
select is((select g ->> 'can_join' from jsonb_array_elements(public.yard_globals()) g where g ->> 'id' = '77777777-0000-0000-0000-000000005421'),
  'true', '... and can join before it starts');
reset role;

-- Once it's 3 days off, it shows.
update public.challenges set starts_at = now() + interval '2 days 23 hours' where id = '77777777-0000-0000-0000-000000005422';
select tests.sign_in(:'neo');
set local role authenticated;
select is(array_length(pg_temp.ids(), 1), 2, 'Within 3 days of its start, the other shows too');
reset role;

-- The welcome wizard's offer still works on it (0539).
select is((select count(*)::int from public.welcome_offer_global(:'neo')), 1, 'The wizard offers it to a new account');

select * from finish();
