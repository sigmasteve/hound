-- 0472: Be still. A session counts from min_seconds, its seconds are capped by
-- the time since it started and its plan, the day's first calm session pays
-- once (shared with Breathe), the night counts for the evening it began, one
-- left open is closed at its plan, a new start finishes the old one, and Admin.
select plan(16);

select tests.new_user('Ada', true) as ada \gset
select tests.new_user('Ann') as ann \gset
select tests.new_user('Bob') as bob \gset

select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($q$select public.still_start('letgo', 'nap', 300)$q$, 'Not a Be still session.', 'Wind down or sleep only');
select throws_ok($q$select public.still_start('letgo', 'wind', 300, 'shout')$q$, 'Not a voice or a sound Hound has.', 'A voice Hound has');
select throws_ok($q$select public.still_start('letgo', 'wind', 5)$q$, 'Not a length Hound plays.', 'A sensible length');

select public.still_start('letgo', 'wind', 300, 'words', 'rain', 0, 'move') ->> 'id' as w1 \gset
reset role;
update public.still_sessions set started_at = now() - interval '4 minutes' where id = :'w1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.still_finish(:'w1', 900, 30, 'done') as f1 \gset
select is(((:'f1'::jsonb) ->> 'seconds')::int between 240 and 246, true, 'No more than the time since it started');
select is((:'f1'::jsonb) ->> 'bones', '25', 'The day''s first calm session pays 25 Bones');
select is(public.still_finish(:'w1', 900) ->> 'bones', '25', 'Finishing twice changes nothing');

-- Breathe the same day: the Bones are already paid.
select public.breath_start('calm', 1) ->> 'id' as b1 \gset
reset role;
update public.breath_sessions set started_at = now() - interval '3 minutes' where id = :'b1';
select tests.sign_in(:'ann');
set local role authenticated;
select is(public.breath_finish(:'b1', 180) ->> 'bones', '0', 'Breathe after Be still: one first-a-day for both');
select is(public.still_state() ->> 'calm_min_week', '7', 'Calm minutes add Breathe and Be still');

-- Too short doesn't count.
select public.still_start('scan', 'wind', 600) ->> 'id' as w2 \gset
select is(public.still_finish(:'w2', 30, 0, 'end') ->> 'counted', 'false', 'Under 2 minutes doesn''t count');
reset role;

-- Bob falls asleep: the phone never finishes it.
select tests.sign_in(:'bob');
set local role authenticated;
select public.still_start('night_walk', 'sleep', 1800, 'spoken', 'crickets', 30, 'move') ->> 'id' as s1 \gset
reset role;
update public.still_sessions set started_at = now() - interval '9 hours', day = current_date - 1 where id = :'s1';
select tests.sign_in(:'bob');
set local role authenticated;
select is(public.still_state() -> 'open', 'null'::jsonb, 'Left open past its plan: closed');
select is(public.still_state() -> 'recent' -> 0 ->> 'seconds', '1800', '... at its plan''s length');
select is(public.still_state() -> 'recent' -> 0 ->> 'ended', 'stale', '... marked so');
select is(public.still_state() -> 'recent' -> 0 ->> 'day', (current_date - 1)::text, 'The night counts for the evening it began');
reset role;
select is((select how from public.hound_streak_days where user_id = :'bob' and day = current_date - 1), 'calm', 'It keeps the Hound streak');

-- A new start finishes the one still going.
select tests.sign_in(:'bob');
set local role authenticated;
select public.still_start('sound', 'sleep', 3600, 'off', 'brown', 60) ->> 'id' as s2 \gset
reset role;
update public.still_sessions set started_at = now() - interval '10 minutes' where id = :'s2';
select tests.sign_in(:'bob');
set local role authenticated;
select public.still_start('letgo', 'wind', 300) ->> 'id' as s3 \gset
reset role;
select is((select ended || ' ' || (seconds between 595 and 605)::text from public.still_sessions where id = :'s2'), 'later true',
  'Starting again finishes the old one where it got to');

select tests.sign_in(:'ada');
set local role authenticated;
select is(public.admin_still_overview() ->> 'started_7d', '5', 'Admin: sessions started this week');
reset role;

select * from finish();
