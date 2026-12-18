-- 0432: a race plan's runs tick the right days (Steve, Dec 2026, a plan made
-- on a Thursday: "it filled out the future races with my runs from earlier in
-- the week"). race_plan_state goes back over the week's runs when a plan is
-- made, and race_tick_day let each one tick any run of its week, the longest
-- first: Monday's 3.5 miles ticked Saturday's long run. Now a run ticks its own
-- day's run, else one missed earlier that week, else the next one coming up,
-- nearest first; and a run from before the plan was made never ticks a later
-- day (a strength day the same). Plans already ticked that way are unticked and
-- checked again.

create or replace function public.race_tick_day(p_user uuid, p_day date)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  p public.race_plans;
  tz text := public.workout_log_tz(p_user);
  wk int;
  w record;
  pick public.race_plan_workouts;
  made date;
begin
  select * into p from public.race_plans where user_id = p_user and status in ('active', 'paused');
  if p.id is null or p_day < p.start_date or not (select enabled from public.race_config) then return; end if;
  wk := (p_day - p.start_date) / 7 + 1;
  made := (p.created_at at time zone tz)::date;
  if wk > p.weeks then return; end if;

  -- Strength: the week's strength day.
  if exists (
    select 1 from public.workout_history x
    where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
      and coalesce(x.move_activity, public.move_activity_for(x.name)) in ('strength_light', 'strength_heavy', 'cross_training')
  ) and not exists (
    select 1 from public.race_plan_workouts r where r.plan_id = p.id and r.kind = 'strength' and r.done_on = p_day
  ) then
    update public.race_plan_workouts r set done_at = now(), done_on = p_day, done_source = 'strength', missed = false
      where r.id = (select r2.id from public.race_plan_workouts r2
                    where r2.plan_id = p.id and r2.week = wk and r2.kind = 'strength' and r2.done_at is null
                      and (r2.day <= p_day or p_day >= made)
                    order by (r2.day = p_day) desc, (r2.day < p_day) desc, abs(r2.day - p_day) limit 1);
  end if;

  -- One run a day.
  if exists (select 1 from public.race_plan_workouts r where r.plan_id = p.id and r.kind <> 'strength' and r.done_on = p_day) then
    return;
  end if;
  for w in
    select x.source_id, x.distance_mi::numeric as mi, greatest(coalesce(x.duration_min, 0), 1) * 60 as s, x.occurred_at
    from public.workout_history x
    where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
      and coalesce(x.distance_mi, 0) > 0 and public.race_on_foot(x.name)
      and not exists (select 1 from public.race_plan_workouts r where r.plan_id = p.id and r.done_source = x.source_id)
    order by x.distance_mi desc
    limit 1
  loop
    select r.* into pick from public.race_plan_workouts r
      where r.plan_id = p.id and r.week = wk and r.kind <> 'strength' and r.done_at is null
        and r.miles * public.race_share(r.kind) <= w.mi
        -- The race only in its own week (any day of it).
        and (r.kind <> 'race' or p_day >= r.day - 6)
        -- A run from before the plan was made never fills a later day.
        and (r.day <= p_day or w.occurred_at >= p.created_at)
      -- Its own day, then a run missed earlier in the week, then the next
      -- one coming up (run a day early), nearest first.
      order by (r.day = p_day) desc, (r.kind = 'race') desc, (r.day < p_day) desc, abs(r.day - p_day), r.miles desc
      limit 1;
    if pick.id is null then return; end if;
    update public.race_plan_workouts
      set done_at = now(), done_on = p_day, done_source = w.source_id, done_mi = w.mi, done_s = w.s, missed = false
      where id = pick.id;
    if pick.kind = 'race' then
      perform public.race_finish(p.id, w.mi, w.s);
    end if;
    perform public.race_pay_week(p.id, wk);
  end loop;
end;
$$;
revoke execute on function public.race_tick_day(uuid, date) from public, anon, authenticated;

-- Untick what a run from before its plan ticked on a later day, then tick
-- those days again by the new rule.
do $$
declare
  p record;
  d date;
  n int;
begin
  for p in select pl.id, pl.user_id, pl.start_date, pl.created_at,
                  public.workout_log_tz(pl.user_id) as tz
           from public.race_plans pl where pl.status in ('active', 'paused') loop
    update public.race_plan_workouts r
      set done_at = null, done_on = null, done_source = null, done_mi = null, done_s = null
      where r.plan_id = p.id and r.done_on < r.day and r.kind <> 'race'
        and (
          (r.done_source = 'strength' and r.done_on < (p.created_at at time zone p.tz)::date)
          or exists (select 1 from public.workout_history x
                     where x.user_id = p.user_id and x.source_id = r.done_source and x.occurred_at < p.created_at)
        );
    get diagnostics n = row_count;
    if n > 0 then
      for d in select generate_series(p.start_date, least(public.race_today(p.user_id), p.start_date + 7 * 30), interval '1 day')::date loop
        perform public.race_tick_day(p.user_id, d);
      end loop;
    end if;
  end loop;
end;
$$;
