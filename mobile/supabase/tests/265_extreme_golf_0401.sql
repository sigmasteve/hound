-- 0401: Extreme Golf — the wind along the hole, the weather's roll, gusts,
-- the obstacles, the switch, the view, a Global's bigger prizes, Admin.
select plan(26);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Cat') as cat \gset
select tests.new_user('Ada', true) as ada \gset
select (now() at time zone 'America/New_York')::date as today \gset

-- A plain course: nine straight par 4s but hole 2, a par 3.
insert into public.golf_courses (id, name, style, sort) values ('zzx', 'Test Park', 'park', 99);
insert into public.golf_holes (course_id, no, par, length, name, hole)
select 'zzx', k, case when k = 2 then 3 else 4 end, case when k = 2 then 160 else 400 end, 'Test ' || k, jsonb_build_object(
  'no', k, 'par', case when k = 2 then 3 else 4 end, 'length', case when k = 2 then 160 else 400 end, 'name', 'Test ' || k,
  'center', case when k = 2 then '[[0,0],[160,0]]' else '[[0,0],[400,0]]' end::jsonb, 'fairway_w', 18, 'fairway_from', 30,
  'fairway_to', case when k = 2 then 150 else 388 end,
  'green', jsonb_build_object('d', case when k = 2 then 160 else 400 end, 'lat', 0, 'r', 14, 'break', 0),
  'pin', jsonb_build_object('d', case when k = 2 then 160 else 400 end, 'lat', 0),
  'hazards', '[]'::jsonb, 'ob', 70, 'wind', '{"mph":0,"deg":90}'::jsonb, 'slope', null)
from generate_series(1, 9) k;

-- ── The flight ──
select is((public.golf_flight((select hole from public.golf_holes where course_id = 'zzx' and no = 1),
    0, 0, 'tee', 'driver', 200, 0, 0, 0, 20, 0)) ->> 'carry', '200.0',
  'Normal Golf: a wind behind you changes nothing');
select is((public.golf_flight((select hole from public.golf_holes where course_id = 'zzx' and no = 1),
    0, 0, 'tee', 'driver', 200, 0, 0, 0, 20, 0, 0.6, 0.6, '{"roll": 1}')) ->> 'carry', '216.0',
  'Extreme: 20 mph behind carries 8% farther');
select is((public.golf_flight((select hole from public.golf_holes where course_id = 'zzx' and no = 1),
    0, 0, 'tee', 'driver', 200, 0, 0, 0, 20, 180, 0.6, 0.6, '{"roll": 1}')) ->> 'carry', '176.0',
  'Extreme: 20 mph in your face takes 12% off');
select is((public.golf_flight((select hole from public.golf_holes where course_id = 'zzx' and no = 1),
    0, 0, 'tee', 'driver', 200, 0, 0, 0, 0, 90, 0.6, 0.6, '{"roll": 0}')) ->> 'to_d', '200.00',
  'Snow: no roll on the fairway');
select is((public.golf_flight((select hole from public.golf_holes where course_id = 'zzx' and no = 1),
    0, 0, 'tee', 'driver', 200, 0, 0, 0, 0, 90, 0.6, 0.6, '{"roll": 0.5}')) ->> 'to_d', '206.00',
  'Storm: half the roll (6 of 12)');

-- ── Wind, gusts, weather ──
select ok((select bool_and((w ->> 'base_mph')::int between 15 and 40) from (
  select public.golf_extreme_wind('zzx', n, :'today'::date + d, 0) as w from generate_series(1, 9) n, generate_series(0, 9) d) x),
  'The base wind is 15 to 40 mph');
select is(public.golf_extreme_wind('zzx', 3, :'today', 2), public.golf_extreme_wind('zzx', 3, :'today', 2),
  'The same gust for everyone on the same swing');
select ok((select count(distinct (w ->> 'mph') || '/' || (w ->> 'deg')) from (
  select public.golf_extreme_wind('zzx', 3, :'today', s) as w from generate_series(1, 6) s) x) > 1,
  'It gusts differently swing to swing');
select ok((select bool_and(public.golf_extreme_weather('zzx', n, :'today'::date + d) in ('storm', 'snow', 'fog', 'wind'))
           from generate_series(1, 9) n, generate_series(0, 30) d), 'Storm, snow, fog or wind');
select ok((select count(distinct public.golf_extreme_weather('zzx', n, :'today'::date + d)) from generate_series(1, 9) n, generate_series(0, 30) d) = 4,
  'All four turn up');

-- ── Obstacles ──
select is((select count(*)::int from jsonb_array_elements(public.golf_extreme_hole((select hole from public.golf_holes where course_id = 'zzx' and no = 2), 'zzx', 2) -> 'hazards') z
           where z ->> 'type' = 'water' and z ? 'drop'), 4, 'A par 3 gets an island green: water all round, each with a drop');
select is(public.golf_lie(public.golf_extreme_hole((select hole from public.golf_holes where course_id = 'zzx' and no = 2), 'zzx', 2), 160, 0), 'green',
  'The green itself stays dry');
select is(public.golf_lie(public.golf_extreme_hole((select hole from public.golf_holes where course_id = 'zzx' and no = 2), 'zzx', 2), 140, 0), 'water',
  'Short of it is water');
select ok((select (z ->> 'd')::numeric between 120 and 260 from jsonb_array_elements(public.golf_extreme_hole((select hole from public.golf_holes where course_id = 'zzx' and no = 1), 'zzx', 1) -> 'hazards') z
           where (z ->> 'creek')::boolean limit 1), 'A par 4 gets a creek across the landing zone');
select is((public.golf_extreme_hole((select hole from public.golf_holes where course_id = 'zzx' and no = 1), 'zzx', 1) ->> 'fairway_w'), '12.0',
  'Fairways a third narrower');

select is((select count(*)::int from (
    select public.golf_extreme_hole(hole, course_id, no) as h from public.golf_holes where course_id in ('links', 'desert', 'park', 'mountain')) x
  where public.golf_lie(h, (h -> 'pin' ->> 'd')::numeric, (h -> 'pin' ->> 'lat')::numeric) <> 'green'
     or exists (select 1 from jsonb_array_elements(h -> 'hazards') z where z ? 'drop'
                and public.golf_lie(h, (z -> 'drop' ->> 'd')::numeric, (z -> 'drop' ->> 'lat')::numeric) in ('water', 'out'))), 0,
  'On all four courses: every pin on the green, every drop on dry land');

-- ── The switch ──
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day) values
  ('00000000-0000-0000-0000-00000000aa01', 'Storm', 'golf', :'ann', 4, now() - interval '1 day', now() + interval '3 days', :'today'::date - 1);
insert into public.challenge_participants (challenge_id, user_id) values ('00000000-0000-0000-0000-00000000aa01', :'ann');
select tests.sign_in(:'ann');
set local role authenticated;
select public.golf_setup('00000000-0000-0000-0000-00000000aa01', 'zzx', 9, 'stroke', true, 0, array[:'ann']::uuid[]);
reset role;
select tests.sign_in(:'cat');
set local role authenticated;
select throws_ok($q$select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa01', true)$q$,
  'Only whoever made this game can change its conditions.', 'Only its maker sets the conditions');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select lives_ok($q$select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa01', true)$q$, 'Its maker makes it Extreme');
select public.golf_view('00000000-0000-0000-0000-00000000aa01') as v \gset
reset role;
select is(jsonb_array_length(:'v'::jsonb -> 'extreme' -> 'days'), 9, 'The view has today''s weather for each hole');
select ok((:'v'::jsonb -> 'wind') ? 'base_mph', 'and the next swing''s gust');
select ok((select bool_or((z ->> 'creek')::boolean) from jsonb_array_elements(:'v'::jsonb -> 'course' -> 'holes' -> 0 -> 'hazards') z),
  'The holes it sends are the Extreme ones');

-- A swing in it is flown in the wind of that swing.
insert into public.golf_shots (challenge_id, user_id, hole, seq, club, yards, aim, power, timing, from_d, from_lat, to_d, to_lat,
  ball_d, ball_lat, carry, lie, par, day)
values ('00000000-0000-0000-0000-00000000aa01', :'ann', 1, 1, 'driver', 200, 0, 0, 0, 0, 0, 200, 0, 200, 0, 200, 'fairway', 4, :'today');
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa01', false)$q$,
  'Someone has already swung: the conditions are set.', 'No changing it once someone has swung');
reset role;

-- ── A Global pays its places more ──
insert into public.challenges (id, name, kind, created_by, duration_days, starts_at, ends_at, start_day, is_global, join_closes_at, prize_bones)
values ('00000000-0000-0000-0000-00000000aa02', 'Open Storm', 'golf', :'ada', 4, now(), now() + interval '4 days', :'today', true, now() + interval '2 days',
  array[500, 250, 100]);
select tests.sign_in(:'ada');
set local role authenticated;
select public.golf_setup_global('00000000-0000-0000-0000-00000000aa02', 'zzx', 9, 0, 15);
select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa02', true);
reset role;
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-00000000aa02'), array[750, 375, 150],
  'Made Extreme, a Global''s places pay 1.5 times');
select tests.sign_in(:'ada');
set local role authenticated;
select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa02', true);
select public.golf_set_extreme('00000000-0000-0000-0000-00000000aa02', false);
reset role;
select is((select prize_bones from public.challenges where id = '00000000-0000-0000-0000-00000000aa02'), array[500, 250, 100],
  'Again changes nothing; back to Normal puts them back');

-- ── Admin ──
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_golf_extreme_overview() ->> 'games')::int, 1, 'Admin: one Extreme game');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_golf_extreme_overview()$q$, 'not authorized', 'Admins only');
reset role;

select * from finish();
