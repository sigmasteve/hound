-- 0438: Ideas for Hound. Suggest (waiting for Steve until approved, your own
-- heart on it, a broken-thing report kept off the board, a daily limit),
-- vote, look-alikes, merge, ship (Bones, the moment, voters told), the
-- monthly question, and Admin only for admins.
select plan(20);

update public.idea_config set enabled = true, ship_bones = 250, ship_push = true, per_day = 3 where id;

select tests.new_user('Bob') as bob \gset
select tests.new_user('Cy') as cy \gset
select tests.new_user('Dee') as dee \gset
select tests.new_user('Ada', true) as ada \gset

-- Bob suggests.
select tests.sign_in(:'bob');
set local role authenticated;
select (public.idea_submit('A map of dog parks where my club could meet up', 'friends') ->> 'id') as idea \gset
select is((public.ideas_board('top') -> 'mine' -> 0 ->> 'status'), 'waiting', 'Your idea waits for Steve');
select is((public.ideas_board('top') -> 'mine' -> 0 ->> 'hearts')::int, 1, 'with your own heart on it');
select (public.idea_submit('The app crashes when I open the Kennel', 'broken') ->> 'bug')::boolean as bug \gset
select is(:'bug'::boolean, true, 'Something''s broken is a bug report');
select throws_ok($$select public.idea_submit('Another idea for the board', 'game'); select public.idea_submit('One more idea here', 'game')$$,
  'That''s plenty for today. Thank you! Try again tomorrow.', 'A daily limit');
reset role;

-- Cy can't see it yet.
select tests.sign_in(:'cy');
set local role authenticated;
select is(jsonb_array_length(public.ideas_board('top') -> 'ideas'), 0, 'Nobody else sees it before it''s approved');
select throws_ok(format('select public.idea_vote(%L, true)', :'idea'), 'That idea isn''t on the board.', 'and nobody can heart it');
reset role;

-- Admin approves it, and Dee's copy.
select tests.sign_in(:'dee');
set local role authenticated;
select (public.idea_submit('Dog park map for meet ups please', 'friends') ->> 'id') as copy \gset
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($$select public.admin_ideas_overview()$$, 'Admins only.', 'Admin is for admins');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select ok(jsonb_array_length(public.admin_ideas_overview() -> 'waiting') >= 3, 'Admin sees what waits, bugs too');
select public.admin_idea_set(:'idea', '{"approve": true, "status": "thinking", "reply": "Love it."}'::jsonb);
reset role;

select tests.sign_in(:'cy');
set local role authenticated;
select is((public.ideas_board('top') -> 'ideas' -> 0 ->> 'status'), 'thinking', 'Approved: on the board with its label');
select is((public.idea_vote(:'idea', true) ->> 'hearts')::int, 2, 'Cy hearts it');
select is((public.idea_vote(:'idea', false) ->> 'hearts')::int, 1, 'and takes it back');
select public.idea_vote(:'idea', true);
select is(jsonb_array_length(public.idea_similar('dog park meet ups')), 1, 'A look-alike shows while typing');
reset role;

-- Merge Dee's copy into Bob's: Dee's heart moves over.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_idea_set(:'copy', jsonb_build_object('merge_into', :'idea'));
reset role;
select is(public.idea_hearts(:'idea'), 3, 'Merging moves the copy''s hearts');
select is((select merged_into from public.ideas where id = :'copy'), :'idea'::uuid, 'and folds the copy in');

-- Ship it.
select bones_balance as before from public.profiles where id = :'bob' \gset
select tests.sign_in(:'ada');
set local role authenticated;
select (public.admin_idea_set(:'idea', '{"status": "shipped"}'::jsonb) ->> 'pushed')::int as pushed \gset
reset role;
select is((select bones_balance from public.profiles where id = :'bob'), :'before'::int + 250, 'Shipped: Bones to whoever suggested it');
select is(:'pushed'::int, 3, 'and everyone who hearted it is told');
select tests.sign_in(:'bob');
set local role authenticated;
select is((public.ideas_today() -> 'moment' ->> 'bones')::int, 250, 'The moment on Today');
select public.idea_moment_seen(:'idea');
select is(public.ideas_today() -> 'moment', null, 'shown once');
reset role;

-- The monthly question.
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_idea_question('What should Hound build next?', '["Leagues", "Adventures", "Fasting packs"]'::jsonb, 30) as q \gset
reset role;
select tests.sign_in(:'cy');
set local role authenticated;
select is((public.ideas_today() -> 'question' ->> 'text'), 'What should Hound build next?', 'The question on Today');
select is((public.idea_answer(:'q', 1) -> 'results' ->> 'total')::int, 1, 'One tap answers it, with the results');
reset role;

select * from finish();
