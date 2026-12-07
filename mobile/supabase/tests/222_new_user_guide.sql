-- 0349: the wizard's 3 Globals (keep the ones you want), no sweep or card
-- after, Today's tour once, and Admin.
select plan(14);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Old') as old \gset
update public.profiles set created_at = now() - interval '10 days' where id = :'old';

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Race A', 'steps', 7, now() - interval '1 hour', now() + interval '3 days') as a \gset
select public.publish_global_challenge('Streak C', 'streak', 3, now() - interval '1 hour', now() + interval '1 day', 5000) as c \gset
select public.publish_global_challenge('Race D', 'steps', 10, now() - interval '1 hour', now() + interval '1 day') as d \gset
select public.publish_global_challenge('Race F', 'steps', 7, now() + interval '1 day', now() + interval '4 days') as f \gset
select public.publish_global_challenge('Race G', 'steps', 7, now() + interval '2 days', now() + interval '5 days') as g \gset
reset role;
update public.challenges set ends_at = now() + interval '20 hours' where id = :'c';
update public.challenges set starts_at = now() - interval '5 days', ends_at = now() + interval '5 days', join_closes_at = now() - interval '2 days' where id = :'d';

-- The same 3 the sweep would pick, in its order, and one more open.
select tests.sign_in(:'ann');
set local role authenticated;
select public.welcome_pick_globals() as w \gset
select is((select string_agg(x ->> 'name', ',' order by ord) from jsonb_array_elements(:'w'::jsonb -> 'picks') with ordinality t(x, ord)),
  'Race D,Race A,Race F', 'The wizard offers the sweep''s three');
select is((:'w'::jsonb ->> 'more')::int, 2, '... and how many more are open (Race G, and Streak C past the three)');

-- Ann keeps two, unticks Race A.
select is(public.welcome_join_globals(array[:'d', :'f']::uuid[]), 2, 'She''s in the two she kept');
reset role;
select ok(not exists (select 1 from public.challenge_participants where user_id = :'ann' and challenge_id = :'a'), 'Not the one she unticked');
select ok(exists (select 1 from public.challenge_participants where user_id = :'ann' and challenge_id = :'d'), '... and in Race D, past its window');
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.auto_join_card() ->> 'show', 'false', 'No "You''re in" card on Today');
select is(jsonb_array_length(public.auto_join_open_globals() -> 'challenges'), 2, 'Today''s first open joins nothing more');
select is(jsonb_array_length(public.welcome_pick_globals() -> 'picks'), 0, 'The wizard offers nothing a second time');

-- Keeping one that wasn't offered does nothing.
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.welcome_join_globals(array[:'g']::uuid[]), 0, 'Only the three offered can be kept');

-- An old account gets nothing.
select tests.sign_in(:'old');
set local role authenticated;
select is(jsonb_array_length(public.welcome_pick_globals() -> 'picks'), 0, 'Nothing for an account over a week old');

-- The tour: once, after the wizard.
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.my_today_tour() ->> 'show', 'false', 'No tour before the wizard is done');
select public.finish_welcome();
select is(public.my_today_tour() ->> 'show', 'true', 'The tour after it');
select public.note_today_tour('shown');
select public.note_today_tour('skip', 2);
select is(public.my_today_tour() ->> 'show', 'false', 'Once only');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_new_user_guide_overview() as o \gset
select is(((:'o'::jsonb ->> 'offered_7d')::int, (:'o'::jsonb ->> 'kept_7d')::int, (:'o'::jsonb ->> 'tour_shown_7d')::int, (:'o'::jsonb #>> '{tour_skipped_7d,2}')::int,
           (:'o'::jsonb -> 'unticked_7d' -> 0 ->> 'name'))::text,
  '(6,2,1,1,"Race A")', 'Admin: offered, kept, the tour, skipped at step 2, the most unticked');
reset role;
