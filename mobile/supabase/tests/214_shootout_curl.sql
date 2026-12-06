-- 0340: a curled kick in the Hound Shootout. The curl is clamped (under 25
-- is straight), bends into a corner only when it curls that way, narrows
-- the green up to 15%, comes back with the kick and is kept, old builds'
-- three-argument kicks still work, and Admin counts curled kicks.
select plan(16);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
update public.profiles set time_zone = 'America/New_York' where id = :'ann';
select public.soccer_today(:'ann') as today \gset

select is(array[public.shootout_curl(10), public.shootout_curl(-24), public.shootout_curl(60), public.shootout_curl(-150), public.shootout_curl(null)],
  array[0, 0, 60, -100, 0], 'A curl: under 25 is straight, and it tops out at 100');
select is(array[public.shootout_bend(0, -80), public.shootout_bend(0, 80), public.shootout_bend(2, 80), public.shootout_bend(5, 50), public.shootout_bend(3, -50)],
  array[0.8, 0, 0.8, 0.5, 0.5]::numeric[], 'It bends into a corner only when it curls toward it');
select is(array[public.shootout_bend(1, 100), public.shootout_bend(4, -100)], array[0, 0]::numeric[], 'Down the middle, a curl bends into nothing');
select is(array[public.shootout_curl_width(7, 100), public.shootout_curl_width(13, -50), public.shootout_curl_width(10, 20)],
  array[5.95, 12.03, 10]::numeric[], 'A curl narrows the green: 15% at a full curl');

select tests.sign_in(:'ada');
set local role authenticated;
select public.publish_global_challenge('Hound Shootout', 'shootout', 7, now() - interval '1 hour', now() + interval '3 days') as so \gset
select public.shootout_setup_global(:'so');
reset role;
select tests.sign_in(:'ann');
set local role authenticated;
select public.join_global_challenge(:'so');
reset role;
insert into public.progress_snapshots (challenge_id, user_id, day, steps) values (:'so', :'ann', :'today', 9000);

select tests.sign_in(:'ann');
set local role authenticated;
-- 56 is inside the top corner's plain green (55 to 69), but not a full curl's (56.05 to 67.95).
select is(public.shootout_kick(:'so', 0, 56, -100) ->> 'result', 'held', 'A full curl at 56 is too soft for the narrower green');
select isnt(public.shootout_kick(:'so', 0, 56) ->> 'result', 'held', 'The same power kicked straight is on target');
select public.shootout_kick(:'so', 2, 62, 90) as k \gset
select is((:'k'::jsonb ->> 'curl')::int, 90, 'The kick comes back with its curl');
select is((:'k'::jsonb ->> 'bend')::numeric, 0.9, 'and how much it bent into the corner');
select ok((:'k'::jsonb ->> 'result') in ('goal', 'saved'), 'A perfect curler is on target');
select is(public.shootout_kick(:'so', 3, 62, 10) ->> 'curl', '0', 'A slight bend counts as straight');
reset role;

select is((select curl from public.shootout_kicks where challenge_id = :'so' and user_id = :'ann' and n = 3), 90, 'The kick keeps its curl');
select is((select bend from public.shootout_kicks where challenge_id = :'so' and user_id = :'ann' and n = 3), 0.9::numeric, 'and its bend');
select is((select width from public.shootout_kicks where challenge_id = :'so' and user_id = :'ann' and n = 3), 6.06::numeric, 'and the narrower green it was kicked at');
select ok((select bool_and(curl = 0 and bend = 0) from public.shootout_kicks where challenge_id = :'so' and user_id = :'ann' and n in (2, 4)),
  'Straight kicks keep 0');

select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_shootout_overview() -> 'curled_7d', '2'::jsonb, 'Admin counts the curled kicks');
select is(public.admin_shootout_overview() -> 'bent_7d', '2'::jsonb, 'and the ones bent into their corner (held or not)');
reset role;

select * from finish();
