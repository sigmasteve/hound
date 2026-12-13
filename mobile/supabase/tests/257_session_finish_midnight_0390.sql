-- 0390: a session timed in Hound that crosses midnight keeps its Move points
-- (move_session_finish looked them up under today's date and got 0).
select plan(7);

select tests.new_user('Ann') as ann \gset
select tests.new_user('Bea') as bea \gset
-- A time zone where it's just after midnight now, whenever this runs (local
-- hour 0; Etc/GMT-N is N hours ahead of UTC), and a start that many minutes
-- back plus 5, so every session here starts before midnight and ends after.
select 'Etc/GMT' || case when k > 0 then '-' || k when k < 0 then '+' || -k else '' end as tz
  from (select case when h <= 12 then -h else 24 - h end as k
        from (select extract(hour from now() at time zone 'utc')::int as h) x) y \gset
update public.profiles set time_zone = :'tz' where id in (:'ann', :'bea');
select (now() at time zone :'tz')::date as today \gset
select ceil(extract(epoch from (now() at time zone :'tz') - date_trunc('day', now() at time zone :'tz')) / 60.0)::int + 5 as back \gset

-- A strength log, by the minute.
select tests.sign_in(:'ann');
set local role authenticated;
select (public.move_session_start('strength', 'legs')) ->> 'id' as s1 \gset
reset role;
update public.move_sessions set started_at = now() - make_interval(mins => :back) where id = :'s1';
select tests.sign_in(:'ann');
set local role authenticated;
select public.move_session_finish(:'s1', :back, false, '[{"exercise":"Squats","set_no":1,"weight_lb":95,"reps":10}]'::jsonb, :'today') as f1 \gset
reset role;
select ok(((select occurred_at from public.workout_history where source_id = 'hound:' || :'s1') at time zone :'tz')::date = :'today'::date - 1,
  'The session started before midnight');
select is((:'f1'::jsonb ->> 'pts')::int, :back * public.move_rate_of('strength_light'), 'It comes back with its Move points, not 0');
select is((select pts from public.move_sessions where id = :'s1'), :back * public.move_rate_of('strength_light'), 'The session keeps them');
select is((select (i ->> 'pts')::int from jsonb_array_elements((select public.my_move(:'today'::date - 1) from (select tests.sign_in(:'ann')) x) -> 'items') i
           where i ->> 'source_id' = 'hound:' || :'s1'), :back * public.move_rate_of('strength_light'), 'They count on the day it started');
select is((:'f1'::jsonb ->> 'today')::int, 0, 'Not on today''s');

-- Count reps, by the rep.
select tests.sign_in(:'bea');
set local role authenticated;
select (public.move_session_start('strength', 'reps')) ->> 'id' as s2 \gset
reset role;
update public.move_sessions set started_at = now() - make_interval(mins => :back) where id = :'s2';
select tests.sign_in(:'bea');
set local role authenticated;
select public.move_session_finish(:'s2', :back, false, '[{"exercise":"Squats","set_no":1,"reps":15},{"exercise":"Squats","set_no":2,"reps":15}]'::jsonb, :'today') as f2 \gset
reset role;
select is((:'f2'::jsonb ->> 'pts')::int, 30 * 8, '30 squats across midnight pay 30 × 8');
select is((select pts from public.move_sessions where id = :'s2'), 30 * 8, 'And the session keeps them');

select * from finish();
