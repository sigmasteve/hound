-- 0398: Move shows the resting heart rate a ride was scored against
-- (Steve, Dec 2026: "add the resting HR somewhere visible in the app").
--
-- my_move's effort for a workout scored by heart rate now carries 'rest',
-- the resting heart rate the phone scored it against (workout_history
-- .effort.rest; since the app's steady baseline, workouts/restingBaseline.ts,
-- the lower of the 14-day and 3-day medians before it started). Move's row
-- reads "By heart rate · above 55 · 52 min". Nothing else changes.
--
-- Run this once, after 0397.

CREATE OR REPLACE FUNCTION public.my_move(p_local_date date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  cap int := (select c.hand_cap_min from public.move_config c where c.id);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  return jsonb_build_object(
    'day', p_local_date,
    'pts', public.move_points_day(me, p_local_date),
    'hand_cap_min', cap,
    'hand_min', (select coalesce(sum(i.minutes), 0) from public.move_day_items(me, p_local_date) i where i.kind = 'hand'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source_id', i.source_id, 'name', i.name, 'activity', i.activity, 'kind', i.kind,
        'occurred_at', i.occurred_at, 'minutes', i.minutes, 'counted_min', i.counted_min, 'rate', i.rate, 'pts', i.pts, 'steps', i.steps,
        -- 0280: scored by heart rate: its walking minutes and the rest.
        'effort', (select case when (i.activity = 'other' or public.move_hr_cardio(i.activity)) and i.kind = 'device' then
                     jsonb_build_object('walk', coalesce((wh.effort ->> 'walk')::int, 0),
                       -- 0398: the resting heart rate it was scored against.
                       'rest', case when (wh.effort ->> 'rest') ~ '^[0-9]+(\.[0-9]+)?$' then round((wh.effort ->> 'rest')::numeric)::int end,
                       'hr', coalesce((select sum(e.value::numeric)::int from jsonb_each_text(coalesce(wh.effort -> 'idle', '{}'::jsonb)) e where e.value ~ '^[0-9.]+$'), 0))
                     end
                   from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id and wh.effort is not null),
        -- 0293: the app that recorded it, and for one counted once, the
        -- one that counts.
        'app', (select wh.app from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id),
        'counted_as', (select case when i.kind = 'dup' then coalesce(wd.app, wd.name) end
                       from public.workout_history wd where wd.user_id = me and wd.source_id = public.move_dup_of(me, i.source_id)),
        'prs', (select count(*) from public.move_sets x join public.move_sessions ms on ms.id = x.session_id
                where ms.source_id = i.source_id and x.is_pr),
        'ref', (select ms.ref from public.move_sessions ms where ms.source_id = i.source_id),
        -- 0373: counted reps (Count reps), scored by the rep.
        'reps', (select wh.reps from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id))
        order by i.occurred_at)
      from public.move_day_items(me, p_local_date) i), '[]'::jsonb),
    'strength', public.move_strength_json(me, p_local_date));
end;
$function$;

revoke execute on function public.my_move(date) from public, anon;
grant execute on function public.my_move(date) to authenticated;
