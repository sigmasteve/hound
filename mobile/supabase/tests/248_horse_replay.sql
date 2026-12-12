-- 0379: a shot as the game hands it back carries its timing and the green's
-- width, for replays.
select plan(4);

select ok(public.horse_shot_json(null::public.horse_shots, false) ? 'timing', 'a shot carries its timing');
select ok(public.horse_shot_json(null::public.horse_shots, false) ? 'win', 'and the green it was judged against');
select ok(public.horse_shot_json(null::public.horse_shots, false) ? 'calls', 'the calls are still there');
select ok(not has_function_privilege('authenticated', 'public.horse_shot_json(public.horse_shots, boolean)', 'execute'), 'still not callable by players directly');

select * from finish();
