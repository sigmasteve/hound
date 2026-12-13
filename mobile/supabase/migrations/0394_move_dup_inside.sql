-- 0394: a ride recorded inside another app's longer recording of it counts
-- once (Steve, Dec 2026: Move counted a 7:33-8:26 Peloton ride, 7,600, and
-- WHOOP's 7:46-8:17 auto-detected copy of it, 4,800: "The Whoop cycle
-- sync'd first, but it was auto-detected. The Peloton cycle started before
-- and ended after"). 0293 called two workouts the same session only when
-- they overlapped for 80% of the longer; WHOOP's 32 minutes are 61% of
-- Peloton's 52, so both counted.
--
-- Now also the same session: two of the same activity (both rides, both
-- runs...) where the shorter is at least 80% inside the longer and at least
-- half as long, as an auto-detected copy is (WHOOP's 32 minutes inside
-- Peloton's 52). A short set inside a long session stays its own (a 10-minute
-- core set in a bootcamp hour), and different activities still need 80% of
-- the longer. Which one counts
-- is as before (scored by heart rate, then the longer, then the lower
-- rate): here Peloton's. move_dup_of is read whenever Move adds up a day,
-- so days already saved are counted again with it; nothing is stored.
--
-- Run this once, after 0393, in the SQL Editor.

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
             or public.move_hr_cardio(coalesce(x.move_activity, public.move_activity_for(x.name))))) as hr
    from public.workout_history x
    where x.user_id = p_user and x.source not in ('manual', 'hound')
      and x.occurred_at > (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) - interval '1 day'
      and x.occurred_at < (select w0.occurred_at from public.workout_history w0 where w0.user_id = p_user and w0.source_id = p_source_id) + interval '1 day'
  ),
  o as (
    select w.source_id as w_id, d.*, w.m as w_m, w.act as w_act, w.hr as w_hr, w.rate as w_rate,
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
    and (o.hr, o.m, -o.rate, o.source_id) > (o.w_hr, o.w_m, -o.w_rate, o.w_id)
  order by o.hr desc, o.m desc, o.rate, o.source_id desc
  limit 1;
$$;
revoke execute on function public.move_dup_of(uuid, text) from public, anon, authenticated;

-- To undo: move_dup_of as in 0293.
