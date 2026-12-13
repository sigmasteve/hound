-- 0373: Count reps earns Move points by the rep, not the minute.
select plan(9);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Ada', true) as ada \gset
-- Ann's clock reads about midday whenever this runs (Etc/GMT-N is N hours
-- ahead of UTC), so a session started up to 12 minutes ago started today
-- for her: move_session_finish reads its Move points under today's date,
-- and in UTC just after midnight the backdated starts fall on yesterday.
select 'Etc/GMT' || case when k > 0 then '-' || k when k < 0 then '+' || -k else '' end as tz
  from (select 12 - extract(hour from now() at time zone 'utc')::int as k) x \gset
update public.profiles set time_zone = :'tz' where id = :'ann';
select (now() at time zone :'tz')::date as today \gset

-- 45 squats over 12 minutes (rests, a locked screen): 45 × 8, not 12 × 100.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'reps')) ->> 'id' as s1 \gset
reset role;
update public.move_sessions set started_at = now() - interval '12 minutes' where id = :'s1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'s1', 12, false,
  '[{"exercise":"Squats","set_no":1,"reps":15},{"exercise":"Squats","set_no":2,"reps":15},{"exercise":"Squats","set_no":3,"reps":15}]'::jsonb, :'today') as f1 \gset
reset role;
select is((:'f1'::jsonb ->> 'pts')::int, 360, '45 squats pay 45 × 8 Move points');
select is((select reps from public.workout_history where source_id = 'hound:' || :'s1'), 45, 'The session keeps its reps');
select is((select (i ->> 'reps')::int from jsonb_array_elements((select public.my_move(:'today') from (select tests.sign_in(:'ann')) x) -> 'items') i
           where i ->> 'source_id' = 'hound:' || :'s1'), 45, 'Move''s row has the reps');

-- Another exercise at its own rate, one not listed at 'other'.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'reps')) ->> 'id' as s2 \gset
reset role;
update public.move_sessions set started_at = now() - interval '5 minutes' where id = :'s2';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'s2', 5, false,
  '[{"exercise":"jumping jacks","set_no":1,"reps":30},{"exercise":"Burpees","set_no":2,"reps":10}]'::jsonb, :'today') as f2 \gset
reset role;
select is((:'f2'::jsonb ->> 'pts')::int, 30 * 4 + 10 * 5, 'Each exercise at its own rate, any case; one not listed at other''s');

-- +1 can't run it up: at most a rep a second.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'reps')) ->> 'id' as s3 \gset
reset role;
update public.move_sessions set started_at = now() - interval '50 seconds' where id = :'s3';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'s3', 1, false, '[{"exercise":"Squats","set_no":1,"reps":400}]'::jsonb, :'today') as f3 \gset
reset role;
select is((:'f3'::jsonb ->> 'pts')::int, 60 * 8, '400 reps in a minute count as 60');

-- A strength log (not Count reps) is still by the minute.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'legs')) ->> 'id' as s4 \gset
reset role;
update public.move_sessions set started_at = now() - interval '10 minutes' where id = :'s4';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'s4', 10, false, '[{"exercise":"Squats","set_no":1,"weight_lb":95,"reps":10}]'::jsonb, :'today') as f4 \gset
reset role;
select ok((:'f4'::jsonb ->> 'pts')::int = 10 * public.move_rate_of('strength_light'), 'A strength log still earns by the minute');

-- Admin sets the numbers; only Admin.
select tests.sign_in(:'ann');
set local role authenticated;
select throws_ok($$select public.admin_set_rep_config(null, null, '{"Squats": 12}'::jsonb)$$, 'Admins only.', 'Only Admin sets the points a rep');
reset role;
select tests.sign_in(:'ada');
set local role authenticated;
select is((public.admin_set_rep_config(null, null, '{"Squats": 12}'::jsonb) -> 'per_rep' ->> 'Squats')::int, 12, 'Admin changes squats to 12 a rep');
select throws_ok($$select public.admin_set_rep_config(null, null, '{"Squats": 500}'::jsonb)$$, 'Points a rep are whole numbers from 0 to 100.', 'Within 0 to 100');
reset role;
