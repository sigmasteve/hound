-- 0446: Putt-Putt's Party course. Nine novelty holes on every other hole
-- (same themes and par, so still par 51), how the new pieces roll (the
-- goalie, the hydrant, the jump, the tube, the bowls, the kickers), the
-- course picked after it's made (the creator, an admin for a Global, before
-- anyone else putts), old apps asked to update, a bowl's score, a tube ace
-- counting as an ace, the sponsor's do-over (2 a course, a sponsored Global
-- only, never after the ball drops) and Admin's numbers. Classic is as it
-- was (test 206).
select plan(38);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
update public.profiles set time_zone = 'America/New_York' where id in (:'ann', :'bob');
select public.soccer_today(:'ann') as today \gset

-- ── The course ──

select is(jsonb_array_length(public.putt_party_course()), 18, '18 holes');
select is((select sum((h ->> 'par')::int)::int from jsonb_array_elements(public.putt_party_course()) h), 51, 'Still par 51');
select is((select count(*)::int from jsonb_array_elements(public.putt_party_course()) h where h ? 'novelty'), 9, 'Nine novelty holes');
select ok((select bool_and(p -> (n - 1) = c -> (n - 1)) from generate_series(1, 17, 2) n,
  lateral (select public.putt_party_course() p, public.putt_course() c) z), 'The odd holes are Classic''s');
select ok((select bool_and((p -> (n - 1) ->> 'theme') = (c -> (n - 1) ->> 'theme') and (p -> (n - 1) ->> 'par') = (c -> (n - 1) ->> 'par'))
  from generate_series(2, 18, 2) n, lateral (select public.putt_party_course() p, public.putt_course() c) z),
  'Each novelty hole keeps its theme and par');

-- ── How the new pieces roll ──

select is(public.putt_sim(public.putt_party_course() -> 11, 0, 1.5, -0.8, 90, 0) ->> 'via', 'tube', 'Bone Tube: gently into the tube drops it');
select is(public.putt_sim(public.putt_party_course() -> 11, 0, 1.5, -0.8, 90, 0) ->> 'outcome', 'holed', '... a hole in one');
select is(public.putt_sim(public.putt_party_course() -> 9, 0, 1.5, 0.05, 70, 0) -> 'events', '[{"i": 15, "k": "jump"}, {"i": 29, "k": "land"}]'::jsonb,
  'Ski Jump: off the jump and down over the creek');
select is(public.putt_sim(public.putt_party_course() -> 9, 0, 1.5, 0.05, 70, 0) ->> 'outcome', 'holed', '... and in');
select is(public.putt_sim(public.putt_party_course() -> 9, 0, 1.5, 0, 30, 0) -> 'end', '[0, 5.870]'::jsonb, '... too soft to reach the jump');
select is(public.putt_sim(public.putt_party_course() -> 7, 0, 1.5, 0, 40, 0) -> 'end', '[0, 8.241]'::jsonb, 'Water Bowls: too soft stops on the ramp');
select is(public.putt_sim(public.putt_party_course() -> 7, 0, 1.5, 0, 72, 0) ->> 'add', '0', '... in a back bowl adds nothing');
select is(public.putt_sim(public.putt_party_course() -> 7, 0, 1.5, 0.05, 92, 0) ->> 'add', '2', '... a front bowl adds 2');
select is(public.putt_sim(public.putt_party_course() -> 3, 0, 1.5, 0.05, 55, 0) -> 'end', '[0.533, 12.157]'::jsonb, 'The Goalie: blocked');
select isnt(public.putt_sim(public.putt_party_course() -> 5, 0, 1.5, 0, 60, 0) -> 'end',
  public.putt_sim(public.putt_party_course() -> 5, 0, 1.5, 0, 60, 0.5) -> 'end', 'Hydrant: on and off as the clock turns');
select ok(public.putt_sim(public.putt_hole(4), 0, 1.5, 0, 60, 0) -> 'end' = '[0, 13.553]'::jsonb, 'Classic''s Windmill unchanged');

-- ── Picking the course ──

select tests.sign_in(:'ann');
set local role authenticated;
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at)
  values ('77777777-0000-0000-0000-000000004461', 'Party night', 'puttputt', :'ann', 7, now() - interval '1 hour', now() + interval '7 days');
insert into public.challenge_participants (challenge_id, user_id) values ('77777777-0000-0000-0000-000000004461', :'ann');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select throws_ok($q$select public.putt_set_party('77777777-0000-0000-0000-000000004461', true)$q$,
  'Only whoever made this Putt-Putt can change its course.', 'Only its maker picks the course');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($q$select public.putt_set_party('77777777-0000-0000-0000-000000004461', true)$q$, 'The maker picks Party');
select is((public.putt_state('77777777-0000-0000-0000-000000004461', 1000) ->> 'party')::boolean, true, '... and the game says so');
select throws_ok($q$select public.putt_stroke('77777777-0000-0000-0000-000000004461', 0, 20, 0)$q$,
  'Update Hound to play the Party course.', 'An older app is asked to update');
select is(public.putt_stroke('77777777-0000-0000-0000-000000004461', 0, 20, 0, 2) -> 'ball', '[0.000, 3.801]'::jsonb, 'This app plays it');
select is((public.putt_state('77777777-0000-0000-0000-000000004461') -> 'sponsor'), 'null'::jsonb, 'No sponsor on a friends'' game');
select is((public.putt_state('77777777-0000-0000-0000-000000004461') ->> 'redos_left')::int, 0, '... so no do-overs');
select throws_ok($q$select public.putt_redo('77777777-0000-0000-0000-000000004461')$q$,
  'Do-overs come with a sponsor''s Global.', '... and none to take');
reset role;

-- Holes 1-7 played yesterday; Water Bowls next.
delete from public.putt_strokes where challenge_id = '77777777-0000-0000-0000-000000004461';
delete from public.putt_cards where challenge_id = '77777777-0000-0000-0000-000000004461';
insert into public.putt_cards (challenge_id, user_id, hole_no, day, strokes, x, z, done, done_at)
  select '77777777-0000-0000-0000-000000004461', :'ann', n, :'today'::date - 1, 3, 0, 0, true, now() from generate_series(1, 7) n;
select tests.sign_in(:'ann');
set local role authenticated;
select public.putt_stroke('77777777-0000-0000-0000-000000004461', 0.05, 92, 0, 2) as b \gset
select is(array[(:'b'::jsonb) ->> 'via', (:'b'::jsonb) ->> 'strokes'], array['bowl', '3'], 'Into a front bowl: a 3');
reset role;
-- Up to Bone Tube.
update public.putt_cards set day = :'today'::date - 1 where challenge_id = '77777777-0000-0000-0000-000000004461';
insert into public.putt_cards (challenge_id, user_id, hole_no, day, strokes, x, z, done, done_at)
  select '77777777-0000-0000-0000-000000004461', :'ann', n, :'today'::date - 1, 3, 0, 0, true, now() from generate_series(9, 11) n;
select tests.sign_in(:'ann');
set local role authenticated;
select public.putt_stroke('77777777-0000-0000-0000-000000004461', -0.8, 90, 0, 2) as t \gset
select is(array[(:'t'::jsonb) ->> 'via', (:'t'::jsonb) ->> 'ace'], array['tube', 'true'], 'Down the tube: a hole in one');
reset role;
select is((select aces from public.putt_players where challenge_id = '77777777-0000-0000-0000-000000004461' and user_id = :'ann'), 1,
  '... and it counts as an ace');

-- ── A sponsor's Global and the do-over ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Party Week', 'puttputt', 7, now() - interval '1 hour', now() + interval '3 days') as g \gset
select public.putt_setup_global(:'g', true);
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok(format($q$select public.putt_set_party(%L, true)$q$, :'g'), 'Only an admin can change a Global''s course.', 'Only an admin picks a Global''s course');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.putt_set_party(:'g', true);
reset role;
update public.challenges set sponsor_name = 'Kibble Co', sponsor_url = 'https://example.com/kibble', sponsor_color = '#ff6600' where id = :'g';
select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.putt_stroke(:'g', 0, 20, 0, 2);
select public.putt_state(:'g', 1000) as s1 \gset
select is((:'s1'::jsonb) -> 'sponsor' ->> 'name', 'Kibble Co', 'The sponsor is on every hole');
select is(array[(:'s1'::jsonb) ->> 'redos_left', (:'s1'::jsonb) ->> 'can_redo'], array['2', 'true'], 'Two do-overs, and this putt can go again');
select public.putt_redo(:'g') as r1 \gset
select is(array[(:'r1'::jsonb) ->> 'strokes', (:'r1'::jsonb) -> 'ball' ->> 1], array['0', '1.5'], 'Done over: back on the tee, the stroke off');
select is(array[(:'r1'::jsonb) -> 'state' ->> 'redos_left', (:'r1'::jsonb) -> 'state' ->> 'can_redo'], array['1', 'false'], '... one left');
select public.putt_stroke(:'g', 0, 20, 0, 2);
select public.putt_redo(:'g');
select public.putt_stroke(:'g', 0, 20, 0, 2);
select throws_ok(format($q$select public.putt_redo(%L)$q$, :'g'), 'That''s your 2 do-overs.', 'Two a course');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select throws_ok(format($q$select public.putt_set_party(%L, false)$q$, :'g'), 'Someone has already putted: it''s too late to change the course.',
  'Too late once someone has putted');
reset role;
select tests.sign_in(:'bob');
set local role authenticated;
select public.join_global_challenge(:'g');
select public.putt_state(:'g', 1000);
select public.putt_stroke(:'g', -0.56, 81, 0, 2);
select throws_ok(format($q$select public.putt_redo(%L)$q$, :'g'), 'There''s no putt to take again.', 'Not after the ball drops');
reset role;
select is((select putts from public.putt_players where challenge_id = :'g' and user_id = :'ann'), 1, 'A putt done over isn''t counted');

-- ── Admin ──

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_putt_overview() as o \gset
reset role;
select is(array[(:'o'::jsonb) -> 'party' ->> 'games', (:'o'::jsonb) -> 'redos' ->> 'used', (:'o'::jsonb) -> 'party' ->> 'tube_aces'],
  array['2', '2', '1'], 'Admin: Party games, do-overs and tube aces');
select is(jsonb_array_length((:'o'::jsonb) -> 'party' -> 'holes'), 9, '... each novelty hole');
