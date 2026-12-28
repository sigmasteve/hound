-- 0517: of two copies of one walk, run or hike, the one with a distance
-- counts (Steve, Dec 2026: "it should count the one that has the
-- distance_mi ... not based on name"). His walk recorded on Hound's Apple
-- Watch (4 min, 0.11 mi, its route) lost to WHOOP's auto-detected copy (8
-- min, no distance), the longer one, so Move hid it as the duplicate.
--
-- Which copy counts is as before (scored by heart rate, then the longer,
-- then the lower rate), with one step added after heart rate: between copies
-- whose rate is 0 (walking, running, hiking: their steps are their points),
-- one with a distance wins. Those copies earn 0 points either way, so no
-- one's points change; a ride or any workout with a rate is ranked exactly
-- as before. move_dup_of is read whenever Move adds up a day; nothing stored
-- changes.
--
-- Run this once, after 0516, in the SQL Editor.

create or replace function public.move_dup_of(p_user uuid, p_source_id text)
returns text
language sql
stable
security definer set search_path = public
as $$
  with c as (
    select x.source_id, x.occurred_at,
      greatest(coalesce(x.duration_min, 0), 1) as m,
      coalesce(x.move_activity, public.move_activity_for(x.name)) as act,
      coalesce(x.move_rate, public.move_rate_of(coalesce(x.move_activity, public.move_activity_for(x.name)))) as rate,
      (coalesce((x.effort -> 'idle') <> '{}'::jsonb, false)
        and (coalesce(x.move_activity, public.move_activity_for(x.name)) = 'other'
             or public.move_hr_cardio(coalesce(x.move_activity, public.move_activity_for(x.name))))) as hr,
      (coalesce(x.distance_mi, 0) > 0
        and coalesce(x.move_rate, public.move_rate_of(coalesce(x.move_activity, public.move_activity_for(x.name)))) = 0) as dist
    from public.workout_history x
    where x.user_id = p_user and x.source not in ('manual', 'hound')
      and x.occurred_at > (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) - interval '1 day'
      and x.occurred_at < (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) + interval '1 day'
  ),
  o as (
    select w.source_id as w_id, d.*, w.m as w_m, w.act as w_act, w.hr as w_hr, w.rate as w_rate, w.dist as w_dist,
      extract(epoch from least(w.occurred_at + make_interval(mins => w.m), d.occurred_at + make_interval(mins => d.m))
                         - greatest(w.occurred_at, d.occurred_at)) / 60.0 as ov
    from c w join c d on d.source_id <> w.source_id
    where w.source_id = p_source_id
      and d.occurred_at < w.occurred_at + make_interval(mins => w.m)
      and d.occurred_at + make_interval(mins => d.m) > w.occurred_at
  )
  select o.source_id
  from o
  where (o.ov >= 0.8 * greatest(o.w_m, o.m)
         or (o.act = o.w_act and o.ov >= 0.8 * least(o.w_m, o.m) and least(o.w_m, o.m) >= 0.5 * greatest(o.w_m, o.m)))
    and (o.hr, o.dist, o.m, -o.rate, o.source_id) > (o.w_hr, o.w_dist, o.w_m, -o.w_rate, o.w_id)
  order by o.hr desc, o.dist desc, o.m desc, o.rate, o.source_id desc
  limit 1;
$$;
revoke execute on function public.move_dup_of(uuid, text) from public, anon, authenticated;

-- To undo: move_dup_of as in 0394.
