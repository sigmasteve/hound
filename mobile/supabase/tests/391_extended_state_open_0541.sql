-- 0541: someone not in a goal-each Global still gets its card (to pick a goal
-- and join); a friends' one stays members only.
select plan(8);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Cal') as cal \gset

update public.extended_config set enabled = true where id;

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day,
                               distance_goal_unit, distance_goal_steps, counts, distance_per_person, extended, is_global) values
  ('00000000-0000-0000-0000-000000054101', 'Year', 'distance', :'ann', 365,
   now() + interval '1 day', now() + interval '366 days', (now() + interval '1 day')::date, 'steps', 2000000, 'move', true, true, true),
  ('00000000-0000-0000-0000-000000054102', 'Friends year', 'distance', :'ann', 365,
   now() + interval '1 day', now() + interval '366 days', (now() + interval '1 day')::date, 'steps', 2000000, 'move', true, true, false);

select tests.sign_in(:'cal');
set local role authenticated;
select isnt(public.extended_state('00000000-0000-0000-0000-000000054101'), null, 'Cal, not in it, gets the Global''s card');
select is((public.extended_state('00000000-0000-0000-0000-000000054101')->>'joined')::boolean, false, 'it says he isn''t in');
select is((public.extended_state('00000000-0000-0000-0000-000000054101')->>'goal')::numeric, 2000000::numeric, 'with the 2M default to start from');
select is(public.extended_state('00000000-0000-0000-0000-000000054102'), null, 'a friends'' one stays members only');
-- The card's "Join with 4M": join, then the pick.
select lives_ok($$select public.join_global_challenge('00000000-0000-0000-0000-000000054101')$$, 'Cal joins from the card');
select lives_ok($$select public.extended_pick_goal('00000000-0000-0000-0000-000000054101', 4000000)$$, 'and picks 4M');
select is((public.extended_state('00000000-0000-0000-0000-000000054101')->>'my_goal')::numeric, 4000000::numeric, 'his card says 4M');
select is((public.extended_state('00000000-0000-0000-0000-000000054101')->>'picked')::boolean, true, 'picked, so the rows close to his goal');
reset role;

select * from finish();
