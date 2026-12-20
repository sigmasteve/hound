-- 0444: one run, once, on a training day (Steve, Dec 2026: "Why does the
-- training shows the same workout twice?"). A run recorded in Hound is saved
-- to Apple Health, and Health hands that copy back with the next sync: one
-- workout from Hound itself (source 'hound', the moving time) and one from
-- Health (the time from start to finish, pauses included). Move already
-- counts them once (0277's 'covered'), but a training day took both, so a
-- 0.72 mile run read as 1.44 (0442's runs adding up).
--
-- Now a copy is never a training day's run: a Health or watch workout that
-- overlaps a walk, run or hike recorded in Hound (Hound's own is kept: its
-- time is the moving time, so its pace is right), or another app's copy of the
-- same session (Steve's Health has WHOOP writing one of every workout beside
-- Peloton's, the watch's and Hound's, the same start and length): Move's rule
-- for the same session (0293 / 0394's move_dup_of), but the copy with the
-- miles is the run, since WHOOP's has none. It's
-- left out of ticking and of Link a run, through race_run_claimed. Copies
-- already on a day come off (Hound's own recording of it taking its place when
-- it's on no day yet), and the day is added up again (or ticked again by the
-- run that stays).
--
-- Run once in the SQL Editor, after 0442.

create or replace function public.race_run_copy(p_user uuid, p_source text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.workout_history x
    where x.user_id = p_user and x.source_id = p_source and x.source not in ('manual', 'hound')
      and (
        exists (
          select 1 from public.workout_history h
          where h.user_id = p_user and h.source = 'hound' and h.source_id <> x.source_id
            and coalesce(h.distance_mi, 0) > 0 and public.race_on_foot(h.name)
            and h.occurred_at < x.occurred_at + make_interval(mins => greatest(coalesce(x.duration_min, 0), 1))
            and h.occurred_at + make_interval(mins => greatest(coalesce(h.duration_min, 0), 1)) > x.occurred_at)
        or exists (
          -- Another app's copy of the same session (WHOOP, Peloton and the
          -- watch can each write one, with the same start and length): the
          -- one with the miles is the run, and between equals Move's pick.
          select 1
          from public.workout_history d,
            lateral (select greatest(coalesce(x.duration_min, 0), 1) as xm,
                            greatest(coalesce(d.duration_min, 0), 1) as dm) l,
            lateral (select extract(epoch from
                       least(x.occurred_at + make_interval(mins => l.xm), d.occurred_at + make_interval(mins => l.dm))
                       - greatest(x.occurred_at, d.occurred_at)) / 60.0 as ov) o
          where d.user_id = p_user and d.source not in ('manual', 'hound') and d.source_id <> x.source_id
            and d.occurred_at < x.occurred_at + make_interval(mins => l.xm)
            and d.occurred_at + make_interval(mins => l.dm) > x.occurred_at
            and (o.ov >= 0.8 * greatest(l.xm, l.dm)
                 or (coalesce(d.move_activity, public.move_activity_for(d.name))
                       = coalesce(x.move_activity, public.move_activity_for(x.name))
                     and o.ov >= 0.8 * least(l.xm, l.dm) and least(l.xm, l.dm) >= 0.5 * greatest(l.xm, l.dm)))
            and (coalesce(d.distance_mi, 0) > coalesce(x.distance_mi, 0)
                 or (coalesce(d.distance_mi, 0) = coalesce(x.distance_mi, 0)
                     and public.move_dup_of(p_user, p_source) is not null)))));
$$;
revoke execute on function public.race_run_copy(uuid, text) from public, anon, authenticated;

-- Is this run on a day of this plan already, or a copy of one that counts?
create or replace function public.race_run_claimed(p_plan uuid, p_source text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.race_plan_day_runs d where d.plan_id = p_plan and d.source_id = p_source)
      or exists (select 1 from public.race_plan_workouts w where w.plan_id = p_plan and w.done_source = p_source)
      or public.race_run_copy((select p.user_id from public.race_plans p where p.id = p_plan), p_source);
$$;
revoke execute on function public.race_run_claimed(uuid, text) from public, anon, authenticated;

-- Copies already on a day come off.
do $$
declare
  r record;
  w record;
begin
  for r in
    select d.workout_id, d.source_id, d.plan_id, d.run_on, p.user_id
    from public.race_plan_day_runs d join public.race_plans p on p.id = d.plan_id
    where public.race_run_copy(p.user_id, d.source_id)
  loop
    delete from public.race_plan_day_runs where workout_id = r.workout_id and source_id = r.source_id;
    -- The copy that counts takes its place (Hound's own recording first, else
    -- the one with the miles), when it's on no day yet.
    insert into public.race_plan_day_runs (plan_id, workout_id, source_id, mi, s, run_on)
      select r.plan_id, r.workout_id, h.source_id, coalesce(h.distance_mi, 0), greatest(coalesce(h.duration_min, 0), 1) * 60, r.run_on
      from public.workout_history x
      join public.workout_history h on h.user_id = x.user_id and h.source <> 'manual' and h.source_id <> x.source_id
        and coalesce(h.distance_mi, 0) > 0 and public.race_on_foot(h.name)
        and h.occurred_at < x.occurred_at + make_interval(mins => greatest(coalesce(x.duration_min, 0), 1))
        and h.occurred_at + make_interval(mins => greatest(coalesce(h.duration_min, 0), 1)) > x.occurred_at
      where x.user_id = r.user_id and x.source_id = r.source_id
        and not public.race_run_copy(r.user_id, h.source_id)
        and not exists (select 1 from public.race_plan_day_runs d where d.plan_id = r.plan_id and d.source_id = h.source_id)
        and not exists (select 1 from public.race_plan_unlinked u where u.plan_id = r.plan_id and u.source_id = h.source_id)
      order by (h.source = 'hound') desc, h.distance_mi desc
      limit 1
      on conflict do nothing;
  end loop;
  for w in
    select rw.id, rw.done_on, rw.day, p.user_id,
           exists (select 1 from public.race_plan_day_runs d where d.workout_id = rw.id) as has_runs
    from public.race_plan_workouts rw join public.race_plans p on p.id = rw.plan_id
    where rw.done_source is not null and rw.done_source not in ('hand', 'strength')
      and (public.race_run_copy(p.user_id, rw.done_source)
           or exists (select 1 from public.race_plan_day_runs d where d.workout_id = rw.id))
  loop
    if w.has_runs then
      perform public.race_day_totals(w.id);
    else
      update public.race_plan_workouts
        set done_at = null, done_on = null, done_source = null, done_mi = null, done_s = null
        where id = w.id;
      perform public.race_tick_day(w.user_id, coalesce(w.done_on, w.day));
    end if;
  end loop;
end;
$$;

-- To undo: race_run_claimed as in 0442 (copies already taken off stay off).
