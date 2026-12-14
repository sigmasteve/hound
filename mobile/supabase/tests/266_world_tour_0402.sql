-- 0402: Walk Around the World. The 24,901-mile pool walks the route, a
-- stop is reached as the pool passes it (who took us over, the day, the
-- hounds from that country), the moment once, the passport's own stamps,
-- one push a person for the latest big country, home is Globetrotter, and
-- Admin.
select plan(29);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset
select tests.new_user('Ada', true) as ada \gset
-- Ann somewhere it's the middle of the day (the pushes wait for waking
-- hours); Bob in India.
update public.profiles set time_zone = (
  select z from unnest(array['Etc/GMT+12','Etc/GMT+10','Etc/GMT+8','Etc/GMT+6','Etc/GMT+4','Etc/GMT+2','Etc/GMT','Etc/GMT-2','Etc/GMT-4','Etc/GMT-6','Etc/GMT-8','Etc/GMT-10','Etc/GMT-12']) z
  where extract(hour from now() at time zone z) between 10 and 18 limit 1)
where id = :'ann';
update public.profiles set time_zone = 'Asia/Kolkata' where id = :'bob';

insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, distance_goal_mi, distance_goal_unit)
values ('00000000-0000-0000-0000-000000000401', 'Walk Around the World', 'distance', :'ada', 30, now() - interval '3 days', now() + interval '27 days', current_date - 3, true, 24901, 'miles');
-- A day is at most 150 miles, so the test walks a 100-mile tour (Admin's switch): the stops scale.
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, distance_goal_mi, distance_goal_unit)
values ('00000000-0000-0000-0000-000000000402', 'Little World', 'distance', :'ada', 30, now() - interval '3 days', now() + interval '27 days', current_date - 3, true, 100, 'miles');
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, distance_goal_mi, distance_goal_unit)
values ('00000000-0000-0000-0000-000000000403', 'Pool', 'distance', :'ada', 7, now() - interval '1 day', now() + interval '6 days', current_date - 1, 100, 'miles');
insert into public.challenge_participants (challenge_id, user_id)
  select '00000000-0000-0000-0000-000000000402', u from unnest(array[:'ann', :'bob']::uuid[]) u;

select ok((select world_tour from public.challenges where id = '00000000-0000-0000-0000-000000000401'), 'The 24,901-mile pool walks round the world');
select is((select array_agg(city order by no) from public.world_stops where big), array['Rio de Janeiro', 'Lagos', 'London', 'Paris', 'Cairo', 'Mumbai', 'Beijing', 'Tokyo', 'Sydney', 'Los Angeles', 'New York'], 'The big countries'' stops push, the US at Los Angeles and home');
select ok(not (select world_tour from public.challenges where id = '00000000-0000-0000-0000-000000000403'), 'A 100-mile pool doesn''t');

select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_set_world_tour('00000000-0000-0000-0000-000000000402', true);
reset role;
-- Ann walks 10: short of Rio (12.704% of 100).
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values ('00000000-0000-0000-0000-000000000402', :'ann', current_date - 1, 10);
select is((select count(*)::int from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402'), 0, 'Not at Rio yet');
update public.progress_snapshots set distance_mi = 13 where challenge_id = '00000000-0000-0000-0000-000000000402' and user_id = :'ann';
select is((select by_user from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402' and stop_no = 1), :'ann'::uuid, 'Rio: Ann''s walk took us over');
select is((select day from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402' and stop_no = 1), 4, 'on day 4');

-- Bob, in India, walks 10: past Lagos (22.6).
insert into public.progress_snapshots (challenge_id, user_id, day, distance_mi) values ('00000000-0000-0000-0000-000000000402', :'bob', current_date, 10);
select is((select array_agg(stop_no order by stop_no) from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402'), array[1, 2], 'Lagos too');
select is((select by_user from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402' and stop_no = 2), :'bob'::uuid, 'Bob took us to Lagos');

-- The pushes: Lagos is big, so Ann gets one (in her waking hours), once.
select ok(public.world_push_due() >= 1, 'A push goes out');
select is((select array_agg(stop_no) from public.world_push_log where challenge_id = '00000000-0000-0000-0000-000000000402' and user_id = :'ann'), array[2], 'Ann: only the latest big stop, Lagos');
select is(public.world_push_due(), 0, 'Once');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.world_state('00000000-0000-0000-0000-000000000402') ->> 'total')::numeric, 23::numeric, 'The pool''s total');
select is(jsonb_array_length(public.world_state('00000000-0000-0000-0000-000000000402') -> 'stops'), 16, 'The 16 stops');
select is((public.world_state('00000000-0000-0000-0000-000000000402') -> 'stops' -> 1 ->> 'by'), 'You', 'Rio says You');
select is((public.world_state('00000000-0000-0000-0000-000000000402') -> 'stops' -> 9 ->> 'city'), 'Singapore', 'with Singapore');
select is((public.world_state('00000000-0000-0000-0000-000000000402') -> 'stops' -> 11 ->> 'country'), 'CN', 'and China');
select is((public.world_state('00000000-0000-0000-0000-000000000402') -> 'moment' ->> 'stop')::int, 2, 'The moment: Lagos, the latest');
select ok((public.world_state('00000000-0000-0000-0000-000000000402') -> 'stops' -> 1 ->> 'mine')::boolean, 'Rio is one of Ann''s stamps');
select is((select (x ->> 'miles')::numeric from jsonb_array_elements(public.world_state('00000000-0000-0000-0000-000000000402') -> 'countries') x where x ->> 'code' = 'IN'), 10::numeric, 'India''s miles');
select public.note_world_moment('00000000-0000-0000-0000-000000000402', 1, 2, 'stamp');
select ok(public.world_state('00000000-0000-0000-0000-000000000402') ->> 'moment' is null, 'Seen: no moment till the next stop');
select is(public.world_state('00000000-0000-0000-0000-000000000403'), null, 'A plain pool has no world');
reset role;

-- Home: everyone who walked is a Globetrotter.
update public.progress_snapshots set distance_mi = 100 where challenge_id = '00000000-0000-0000-0000-000000000402' and user_id = :'ann';
select is((select count(*)::int from public.user_achievements where achievement_id = 'globetrotter' and user_id in (:'ann', :'bob')), 2, 'Round the world: both Globetrotters');
select is((select lap from public.world_laps where challenge_id = '00000000-0000-0000-0000-000000000402'), 1, 'Lap 1 is kept');
select is((select walkers from public.world_laps where challenge_id = '00000000-0000-0000-0000-000000000402'), 2, 'with the two who walked it');

-- Still walking: lap 2. Bob's 13 more take it 23 into lap 2: Rio and Lagos again.
update public.progress_snapshots set distance_mi = 23 where challenge_id = '00000000-0000-0000-0000-000000000402' and user_id = :'bob';
select is((select array_agg(stop_no order by stop_no) from public.world_reached where challenge_id = '00000000-0000-0000-0000-000000000402' and lap = 2), array[1, 2], 'Lap 2: Rio and Lagos again');

select tests.sign_in(:'ann');
set local role authenticated;
select is((public.world_state('00000000-0000-0000-0000-000000000402') ->> 'lap')::int, 2, 'The pack is on lap 2');
select is((public.world_state('00000000-0000-0000-0000-000000000402') ->> 'lapTotal')::numeric, 23::numeric, '23 into it');
select is((public.world_state('00000000-0000-0000-0000-000000000402') -> 'records' -> 0 ->> 'walkers')::int, 2, 'The records board: lap 1, two hounds');
reset role;

select tests.sign_in(:'ada');
set local role authenticated;
select is((select (x ->> 'reached')::int from jsonb_array_elements(public.admin_world_overview() -> 'challenges') x where x ->> 'name' = 'Little World'), 17, 'Admin: every stop of lap 1, two of lap 2');
reset role;

select * from finish();
