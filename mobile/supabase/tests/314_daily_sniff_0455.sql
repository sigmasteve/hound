-- 0455: The Daily Sniff. The starter store, one set a day for everyone, a
-- counted go each, server timing and scoring, Sniff and Paws from Move points,
-- the Bonus 5, a perfect 10's Bones, daily play Bones, the board, friends'
-- pushes, the AI top-up's near-duplicates, Admin.
select plan(44);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC', alert_board_push_enabled = true, bones_balance = 0
  where id in (:'ann', :'bob', :'ada');
update public.daily_reasons_config set push_from_hour = 0, push_to_hour = 24 where true;
insert into public.friendships (requester_id, recipient_id, status) values (:'ann', :'bob', 'accepted');
select (now() at time zone 'utc')::date as today \gset

-- Where the right answer sits on this person's screen for a question.
create function tests.sniff_right(p_run bigint, p_idx int) returns int language sql security definer as $$
  select (i - 1)::int from public.sniff_runs r,
    jsonb_array_elements_text(r.orders -> p_idx::text) with ordinality as e(x, i)
  where r.id = p_run and x::int = 0;
$$;
create function tests.sniff_wrong(p_run bigint, p_idx int) returns int language sql security definer as $$
  select (i - 1)::int from public.sniff_runs r,
    jsonb_array_elements_text(r.orders -> p_idx::text) with ordinality as e(x, i)
  where r.id = p_run and x::int <> 0 limit 1;
$$;
create function tests.sniff_pts(p_run bigint, p_idx int) returns int language sql security definer as $$
  select points from public.sniff_answers where run_id = p_run and idx = p_idx $$;
create function tests.sniff_ok(p_run bigint, p_idx int) returns boolean language sql security definer as $$
  select correct from public.sniff_answers where run_id = p_run and idx = p_idx $$;
create function tests.sniff_min(p_run bigint) returns int language sql security definer as $$
  select min(points) from public.sniff_answers where run_id = p_run and correct and idx < 9 $$;
create function tests.sniff_perfect(p_run bigint) returns int language sql security definer as $$
  select perfect_bones from public.sniff_runs where id = p_run $$;
grant execute on function tests.sniff_pts(bigint, int), tests.sniff_ok(bigint, int), tests.sniff_min(bigint), tests.sniff_perfect(bigint) to authenticated;
create function tests.sniff_play(p_run bigint, p_from int, p_to int) returns void language plpgsql as $$
begin
  for i in p_from .. p_to loop
    perform public.sniff_question(p_run);
    perform public.sniff_answer(p_run, i, tests.sniff_right(p_run, i));
  end loop;
end $$;
grant execute on function tests.sniff_play(bigint, int, int) to authenticated;
grant execute on function tests.sniff_right(bigint, int), tests.sniff_wrong(bigint, int) to authenticated;

-- ── The store ──

select ok((select count(*) from public.sniff_questions where status = 'approved' and origin = 'seed') >= 250,
  'The starter store is in, approved');
select is((select count(*)::int from public.sniff_questions where array_length(wrong, 1) <> 3 or answer = any (wrong)), 0,
  'Every question has three wrong answers, none the answer');

-- ── Ann reads the paper ──

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.sniff_state(:'today') ->> 'enabled')::boolean, true, 'The paper is out for everyone');
select is((public.sniff_state(:'today') ->> 'n')::int, 10, 'Ten questions today');
select is((public.sniff_state(:'today') ->> 'read')::boolean, false, '... unread');
select is((public.sniff_state(:'today') -> 'cats' ->> 'dogs')::int, 3, 'Three about dogs, by the mix');
select (public.sniff_start(:'today', 'daily', 'yard') ->> 'id')::bigint as arun \gset
select is((public.sniff_question(:'arun') ->> 'idx')::int, 0, 'The first question is asked');
select is(jsonb_array_length(public.sniff_question(:'arun') -> 'choices'), 4, '... with four choices');
select is(public.sniff_question(:'arun') -> 'choices', public.sniff_question(:'arun') -> 'choices',
  '... in the same order when asked again');
select throws_ok(format('select public.sniff_answer(%s, 3, 0)', :'arun'), 'That question isn''t being asked.',
  'Only the question being asked can be answered');
select is((public.sniff_answer(:'arun', 0, tests.sniff_right(:'arun', 0)) ->> 'correct')::boolean, true, 'A right answer');
select ok(tests.sniff_pts(:'arun', 0) between 190 and 200,
  '... answered at once scores close to 200');
select is((public.sniff_answer(:'arun', 0, 1) ->> 'late')::boolean, true, 'Answering it again changes nothing');
select is((public.sniff_answer(:'arun', 0, 1) ->> 'points')::int,
  tests.sniff_pts(:'arun', 0), '... the first answer stands');
reset role;

-- The clock is the server's: a question shown 30 s ago has run out.
update public.sniff_runs set shown_at = now() - interval '30 seconds' where id = :'arun';
set local role authenticated;
select is((public.sniff_question(:'arun') ->> 'idx')::int, 2, 'A question left too long times out and the next is asked');
select is(tests.sniff_ok(:'arun', 1), false, '... the late one counts as missed');

-- Sniff and Paws need Move points.
select throws_ok(format('select public.sniff_use(%s, 2, ''sniff'')', :'arun'), 'None left today. Move points earn more.',
  'No Sniff without Move points');
reset role;
-- Give Ann today's Move points straight (bone_points reads them).
create or replace function public.bone_points(p_user uuid, p_day date) returns jsonb language sql stable as $$
  select '{"all": 6000, "cardio": 3000, "strength": 1500}'::jsonb $$;
set local role authenticated;
select is(((public.sniff_state(:'today') -> 'perks') ->> 'sniff')::int, 2, '3,000 cardio Move points: two Sniffs');
select is(((public.sniff_state(:'today') -> 'perks') ->> 'paws')::int, 1, '1,500 strength: one Paws');
select is(jsonb_array_length(public.sniff_use(:'arun', 2, 'sniff') -> 'gone'), 2, 'Sniff takes away two answers');
select ok(not (tests.sniff_right(:'arun', 2) in (select (jsonb_array_elements_text(public.sniff_question(:'arun') -> 'gone'))::int)),
  '... never the right one');
select throws_ok(format('select public.sniff_use(%s, 2, ''sniff'')', :'arun'), 'Already used on this one.', 'One Sniff a question');
select is((public.sniff_use(:'arun', 2, 'paws') ->> 'extra')::int, 5, 'Paws adds 5 seconds');
select is(((public.sniff_state(:'today') -> 'perks') ->> 'paws')::int, 0, '... and is used up');
select throws_ok(format('select public.sniff_finish(%s)', :'arun'), 'There are questions left.', 'Not finished yet');
select lives_ok(format('select tests.sniff_play(%s, 2, 9)', :'arun'),
  'Ann answers the rest');
select is((public.sniff_finish(:'arun') ->> 'right')::int, 9, 'Nine right, one timed out');
select is(tests.sniff_perfect(:'arun'), 0, 'No perfect 10, no extra Bones');
select is(tests.sniff_pts(:'arun', 9) >= 2 * tests.sniff_min(:'arun') - 20,
  true, 'The tenth counts double');
select throws_ok(format('select public.sniff_start(%L, ''daily'', null)', :'today'),
  'You''ve read today''s paper. A new one comes tomorrow.', 'One counted go a day');
select is((public.sniff_state(:'today') ->> 'read')::boolean, true, 'Read: the paper goes from the yard');
select is(jsonb_array_length(public.sniff_review(:'today')), 10, 'The review has all ten');
select lives_ok(format('select public.sniff_start(%L, ''bonus'', null)', :'today'), '6,000 Move points open the Bonus 5');
reset role;
select is((select count(*)::int from public.daily_play_bones where user_id = :'ann' and game = 'sniff'), 1,
  'The first paper of the day pays daily play Bones');

-- ── Bob: a perfect 10, passing Ann ──

select tests.sign_in(:'bob');
set local role authenticated;
select (public.sniff_start(:'today', 'daily', 'classic') ->> 'id')::bigint as brun \gset
select lives_ok(format('select tests.sniff_play(%s, 0, 9)', :'brun'),
  'Bob gets all ten');
select is((public.sniff_finish(:'brun') -> 'passed' -> 0 ->> 'user_id')::uuid, :'ann'::uuid, 'Bob passed Ann');
select is(tests.sniff_perfect(:'brun'), 50, 'A perfect 10 pays 50 Bones');
select is((public.sniff_board(:'today', 'today') -> 'rows' -> 0 ->> 'user_id')::uuid, :'bob'::uuid, 'Bob leads the board');
select is((public.sniff_state(:'today') -> 'friends' -> 0 ->> 'user_id')::uuid, :'bob'::uuid, '... and his friends'' list');
reset role;
select is((select count(*)::int from public.daily_push_log where user_id = :'ann' and kind = 'sniff_pass'), 1,
  'Ann is told Bob passed her');

-- ── The AI top-up and Admin ──

select is((public.sniff_topup_save(jsonb_build_array(
  jsonb_build_object('cat', 'dogs', 'level', 1, 'question', 'Which breed is the smallest recognized by the AKC?!', 'answer', 'Chihuahua',
    'wrong', jsonb_build_array('Pug', 'Beagle', 'Boxer')),
  jsonb_build_object('cat', 'food', 'level', 2, 'question', 'Which country first made the croissant famous in Paris bakeries?', 'answer', 'France',
    'wrong', jsonb_build_array('Italy', 'Spain', 'Belgium'))), '{}'::jsonb) ->> 'added')::int, 1,
  'A top-up drops a near-copy of a question already in the store');
select is((select status from public.sniff_questions where question like 'Which country first made the croissant%'), 'draft',
  '... and the new one waits for Admin');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok('select public.admin_sniff_overview()', 'Admins only.', 'Only admins read the store');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select ok((public.admin_sniff_overview() -> 'store' ->> 'draft')::int >= 1, 'Admin sees the drafts to approve');
reset role;

select * from finish();
