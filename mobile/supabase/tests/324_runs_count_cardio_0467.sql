-- 0467: a run's own steps count toward the games' cardio perks; Move points
-- don't change.
select plan(4);

select tests.new_user('Rae') as rae \gset
update public.profiles set time_zone = 'UTC' where id = :'rae';
select (now() at time zone 'utc')::date as today \gset

insert into public.daily_step_totals (user_id, day, steps) values (:'rae', :'today', 9000);
insert into public.workout_history (user_id, source_id, name, occurred_at, source, duration_min, steps_during)
values (:'rae', 'run-1', 'Running', now(), 'healthkit', 45, 6500);

select is((public.bone_points(:'rae', :'today') ->> 'cardio')::int, 6500, 'Bone Pile: the run''s steps are its cardio');
select is((public.bone_points(:'rae', :'today') ->> 'all')::int, 9000, 'and Move points count them once');
select is((select a.cardio_pts from public.craps_allow(null, :'rae', :'today') a), 6500, 'Hound Craps reads the same cardio');
select is(public.move_points_day(:'rae', :'today'), 0, 'The run itself still adds no Move points');

select * from finish();
