-- 0469: Breathe. Levels open in order, Cardio's holds need the safety tick
-- and 18+, a session's day pays its first Bones once and keeps the Hound
-- streak, holds are capped, Nose only comes from a recording, and Admin.
select plan(25);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Kid') as kid \gset
insert into public.fasting_profiles (user_id, age) values (:'kid', 'under');
update public.breath_config set unlock_after = 2 where id;

select tests.sign_in(:'ann');
set local role authenticated;
select is((select (l ->> 'locked') from jsonb_array_elements(public.breath_state() -> 'levels') l
           where l ->> 'track' = 'calm' and (l ->> 'level')::int = 1), null, 'Calm level 1 is open');
select is((select (l ->> 'locked') from jsonb_array_elements(public.breath_state() -> 'levels') l
           where l ->> 'track' = 'calm' and (l ->> 'level')::int = 2), 'locked', 'Level 2 waits for level 1');
select throws_ok($q$select public.breath_start('calm', 2)$q$, 'Open the level before it first.', 'A locked level can''t start');

select public.breath_start('calm', 1, 'move') ->> 'id' as s1 \gset
reset role;
update public.breath_sessions set started_at = now() - interval '3 minutes' where id = :'s1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.breath_finish(:'s1', 900) as f1 \gset
select is(((:'f1'::jsonb) ->> 'seconds')::int between 180 and 186, true, 'Seconds are no more than the time since it started');
select is((:'f1'::jsonb) ->> 'bones', '25', 'The day''s first session pays 25 Bones');
select is((:'f1'::jsonb) ->> 'counted', 'true', '... and counts');

select public.breath_start('calm', 1) ->> 'id' as s2 \gset
reset role;
update public.breath_sessions set started_at = now() - interval '2 minutes' where id = :'s2';
select tests.sign_in(:'ann');
set local role authenticated;
select public.breath_finish(:'s2', 120) as f2 \gset
select is((:'f2'::jsonb) ->> 'bones', '0', 'Only the first of the day pays');
select is((:'f2'::jsonb) ->> 'opened', '2', 'The second opens level 2');
select is(public.breath_finish(:'s2', 120) ->> 'seconds', '120', 'Finishing twice changes nothing');

select public.breath_start('calm', 2) ->> 'id' as short \gset
select is(public.breath_finish(:'short', 30) ->> 'counted', 'false', 'Under a minute doesn''t count');
reset role;
select is((select bones_balance from public.profiles where id = :'ann') >= 25, true, 'The Bones landed');
select is((select how from public.hound_streak_days where user_id = :'ann' limit 1), 'calm', 'It keeps the Hound streak');

-- Cardio: holds need the safety sheet.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.breath_start('cardio', 1)$q$, 'Nose only is on a run or ride: record one with the nose cue.', 'Nose only comes from Record');
reset role;
insert into public.move_sessions (user_id, kind, ref, started_at, finished_at, minutes)
  values (:'ann', 'run', 'run', now() - interval '25 minutes', now(), 24) returning id as rec \gset
insert into public.move_sessions (user_id, kind, ref, started_at, finished_at, minutes)
  values (:'ann', 'run', 'run', now() - interval '5 minutes', now(), 5) returning id as rec2 \gset
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.breath_nose_done(:'rec') ->> 'counted', 'true', 'A nose-only run counts as level 1');
select is(public.breath_nose_done(:'rec') ->> 'again', 'true', '... once');
select is(public.breath_nose_done(:'rec2') ->> 'short', 'true', 'A 5-minute one is too short');
reset role;
insert into public.breath_sessions (user_id, track, level, finished_at, seconds, day, counted)
  values (:'ann', 'cardio', 1, now(), 900, current_date, true);
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.breath_start('cardio', 2)$q$, 'Read the safety sheet first.', 'Holds need the safety sheet');
select ok(public.breath_tick_safety(2) is not null, 'The safety sheet ticks');
select public.breath_start('cardio', 2) ->> 'id' as h \gset
reset role;
update public.breath_sessions set started_at = now() - interval '6 minutes' where id = :'h';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.breath_finish(:'h', 360, array[20, 35, 500]) ->> 'best_hold', '62', 'A hold is no longer than the cap');
reset role;

select tests.sign_in(:'kid');
set local role authenticated;
select throws_ok($q$select public.breath_tick_safety(2)$q$, 'Breath holds are for 18 and over.', 'Under 16: no safety tick');
select is((select (l ->> 'locked') from jsonb_array_elements(public.breath_state() -> 'levels') l
           where l ->> 'track' = 'cardio' and (l ->> 'level')::int = 2), 'under16', 'Under 16: no holds');
reset role;

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.admin_breath_overview()$q$, 'not authorized', 'Admins only');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select public.admin_breath_overview() as ov \gset
select is((:'ov'::jsonb) -> 'tried', '1'::jsonb, 'Admin: one person breathed');
select is((:'ov'::jsonb) -> 'safety' -> '2', '1'::jsonb, '... one ticked the safety sheet');
select is(public.admin_set_breath_config('{"first_bones": 10}') -> 'first_bones', '10'::jsonb, 'Admin sets the Bones');
reset role;

