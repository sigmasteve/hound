-- 0471: the chase in a Most steps race. The day's auto chase is whoever was
-- just ahead when it began; a pick is for tomorrow, someone ahead only; the
-- person tagged sees it; a day settles head to head (caught: Bones to the
-- chaser; held: Bones to the chased, once a day however many chased them);
-- participants only; Admin.
select plan(22);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Dan') as dan \gset
select tests.new_user('Eve') as eve \gset
select tests.new_user('Ada', true) as ada \gset
update public.profiles set time_zone = 'UTC' where id in (:'ann', :'bob', :'cat', :'dan', :'eve', :'ada');

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day)
values ('00000000-0000-0000-0000-00000000c4a5', 'Chase race', 'steps', :'ann', 7,
        now() - interval '3 days', now() + interval '4 days', current_date - 3);
insert into public.challenge_participants (challenge_id, user_id)
select '00000000-0000-0000-0000-00000000c4a5', u from unnest(array[:'ann', :'bob', :'cat', :'dan']::uuid[]) u;

-- Three days ago and two days ago; before today: Ann 10,000, Bob 20,000, Cat 30,000, Dan 1,000.
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values
  ('00000000-0000-0000-0000-00000000c4a5', :'ann', current_date - 3, 5000),
  ('00000000-0000-0000-0000-00000000c4a5', :'bob', current_date - 3, 16000),
  ('00000000-0000-0000-0000-00000000c4a5', :'cat', current_date - 3, 24000),
  ('00000000-0000-0000-0000-00000000c4a5', :'ann', current_date - 2, 5000),
  ('00000000-0000-0000-0000-00000000c4a5', :'bob', current_date - 2, 4000),
  ('00000000-0000-0000-0000-00000000c4a5', :'cat', current_date - 2, 6000),
  ('00000000-0000-0000-0000-00000000c4a5', :'dan', current_date - 2, 1000),
  ('00000000-0000-0000-0000-00000000c4a5', :'ann', current_date, 3000),
  ('00000000-0000-0000-0000-00000000c4a5', :'bob', current_date, 2500);

-- Two days ago: Ann chased Bob (5,000 to 4,000: caught), Bob and Dan chased Cat (held).
insert into public.race_chases (challenge_id, chaser, target, day, auto) values
  ('00000000-0000-0000-0000-00000000c4a5', :'ann', :'bob', current_date - 2, false),
  ('00000000-0000-0000-0000-00000000c4a5', :'bob', :'cat', current_date - 2, true),
  ('00000000-0000-0000-0000-00000000c4a5', :'dan', :'cat', current_date - 2, true);

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.race_chase_state('00000000-0000-0000-0000-00000000c4a5') -> 'today' ->> 'target')::uuid, :'bob'::uuid,
  'Today you chase whoever was just ahead when the day began');
select is((select jsonb_build_object('auto', s -> 'today' -> 'auto', 'mine', s -> 'my_pts', 'theirs', s -> 'today' -> 'their_pts')
           from public.race_chase_state('00000000-0000-0000-0000-00000000c4a5') s),
  jsonb_build_object('auto', true, 'mine', 3000, 'theirs', 2500), 'An auto chase, with today''s points head to head');
select throws_ok($$select public.race_chase_pick('00000000-0000-0000-0000-00000000c4a5', auth.uid())$$, 'Pick someone in this race.', 'Not yourself');
select throws_ok(format($$select public.race_chase_pick('00000000-0000-0000-0000-00000000c4a5', %L)$$, :'dan'), 'Pick someone ahead of you.', 'Only someone ahead');
select is((public.race_chase_pick('00000000-0000-0000-0000-00000000c4a5', :'cat') ->> 'day')::date, current_date + 1, 'A pick is for tomorrow');
select is((public.race_chase_state('00000000-0000-0000-0000-00000000c4a5') -> 'tomorrow' ->> 'target')::uuid, :'cat'::uuid, 'and shows as tomorrow''s chase');
select lives_ok($$select public.note_race_chase('00000000-0000-0000-0000-00000000c4a5', 'leader')$$, 'Notes what was opened');
select throws_ok($$select public.note_race_chase('00000000-0000-0000-0000-00000000c4a5', 'cheer')$$, 'Unknown kind.', 'Known kinds only');
select is((select count(*)::int from public.race_chases), 0, 'No reading the table directly');
reset role;

select tests.sign_in(:'cat');
set local role authenticated;
select is((select jsonb_build_object('today', s -> 'today', 'tagged', s -> 'tagged_tomorrow')
           from public.race_chase_state('00000000-0000-0000-0000-00000000c4a5') s),
  jsonb_build_object('today', null, 'tagged', jsonb_build_array(:'ann'::uuid)), 'The leader chases no one, and sees who tagged them');
reset role;

select tests.sign_in(:'eve');
set local role authenticated;
select throws_ok($$select public.race_chase_state('00000000-0000-0000-0000-00000000c4a5')$$, 'not authorized', 'Participants only');
reset role;

-- Settling.
select ok((select bool_and(public.race_chase_settle(id)) from public.race_chases where day = current_date - 2), 'Two days ago settles');
select is((select result from public.race_chases where chaser = :'ann' and day = current_date - 2), 'caught', 'Out-moved them: caught');
select is((select array[result, bones_target::text] from public.race_chases where chaser = :'bob' and day = current_date - 2),
  array['held', '25'], 'They out-moved you: held, Bones to them');
select is((select sum(bones_target)::int from public.race_chases where target = :'cat' and day = current_date - 2), 25,
  'Held off two: Bones once');
select tests.sign_in(:'ann');
set local role authenticated;
select is((public.race_chase_state('00000000-0000-0000-0000-00000000c4a5') -> 'results' -> 0 ->> 'result'), 'caught', 'Your result shows in the race');
reset role;
select ok((select count(*) = 1 from public.activity_events where user_id = :'ann' and kind = 'race_chase' and bones_points = 25), 'Caught pays the chaser');
-- A day's chase Bones stop at day_cap, all races together: Ann has 25 for
-- that day, so holding off Eve at a cap of 30 pays 5.
update public.race_chase_config set day_cap = 30 where true;
insert into public.race_chases (challenge_id, chaser, target, day, auto)
  values ('00000000-0000-0000-0000-00000000c4a5', :'eve', :'ann', current_date - 2, true);
select ok(public.race_chase_settle((select id from public.race_chases where chaser = :'eve')), 'Settles');
select is((select bones_target from public.race_chases where chaser = :'eve'), 5, 'Capped at the day''s limit');
select ok(not public.race_chase_settle((select id from public.race_chases where chaser = :'ann' and day = current_date)), 'Today doesn''t settle yet');
select lives_ok($$select public.race_chase_tick()$$, 'The tick runs');

select tests.sign_in(:'ada');
set local role authenticated;
select is((select jsonb_build_object('caught', o -> 'caught_7d', 'held', o -> 'held_7d', 'picks', o -> 'picks_ever')
           from public.admin_race_chase_overview() o),
  jsonb_build_object('caught', 1, 'held', 3, 'picks', 2), 'Admin: caught, held, picks');
reset role;

select * from finish();
