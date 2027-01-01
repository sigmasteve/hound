-- 0547: say what an "Other" workout was (Steve, Jan 2027: 111 minutes of
-- digging a bunker reached Hound as "Other"; "Is there a way to select what
-- other is? Type it in or select from a list"). He picked "No, build it as
-- drawn": the kind never changes the points, which stay on heart rate.
--   workout_labels           a name (optional) and a kind (optional) for one
--                            workout, apart from workout_history, which the
--                            phone writes again on every sync
--   workout_label_set(...)   your own workout from a watch or Health that came
--                            with no type; both blank takes it off
--   move_day_items           the activity is the kind you said; the points
--                            are worked out exactly as before
--   my_move                  label, label_kind, can_label, and the names
--                            you've used lately
--   move_strength_days, race_tick_day   an Other you said was strength counts
--   admin_workout_labels_overview()     Admin → Fitness → Named workouts
--                            (kinds and counts; never the names people type)
-- Run this once, after 0546. Safe before or after the app update.

create table if not exists public.workout_labels (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_id text not null,
  name text check (name is null or char_length(name) between 1 and 40),
  kind text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, source_id),
  check (name is not null or kind is not null)
);
alter table public.workout_labels enable row level security;
revoke all on public.workout_labels from anon, authenticated;

-- The kinds people pick from (Log an activity's list and Cross training; a
-- walk or run isn't one, since its miles and steps come from Health) and the
-- Move activity each is. Keep with LABEL_KINDS in move/workoutLabels.ts.
create or replace function public.workout_kind_activity(p_kind text)
returns text
language sql
immutable
as $$
  select case p_kind
    when 'strength' then 'strength_light'
    when 'cross' then 'cross_training'
    when 'housework' then 'housework'
    when 'hiit' then 'hiit'
    when 'cycle' then 'cycling'
    when 'yoga' then 'yoga'
    when 'basketball' then 'basketball'
    when 'soccer' then 'tennis_soccer'
    when 'tennis' then 'tennis_soccer'
    when 'golf' then 'other'
    when 'swim' then 'swim'
    when 'rowing' then 'rowing'
    when 'dance' then 'dance'
    when 'spin' then 'spin'
    when 'elliptical' then 'elliptical'
    when 'pickleball' then 'pickleball'
    when 'pilates' then 'pilates'
    when 'stretching' then 'stretching'
  end;
$$;
revoke execute on function public.workout_kind_activity(text) from public, anon, authenticated;

-- A workout's activity with what its person said, when Health didn't know.
create or replace function public.workout_activity_said(p_user uuid, p_source_id text, p_source text, p_base text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when p_base = 'other' and p_source not in ('manual', 'hound') then
    coalesce((select public.workout_kind_activity(l.kind) from public.workout_labels l where l.user_id = p_user and l.source_id = p_source_id), p_base)
    else p_base end;
$$;
revoke execute on function public.workout_activity_said(uuid, text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.move_day_items(p_user uuid, p_day date)
 RETURNS TABLE(source_id text, name text, source text, activity text, occurred_at timestamp with time zone, minutes integer, counted_min integer, rate integer, pts integer, kind text, steps integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  tz text := public.workout_log_tz(p_user);
  cap int := coalesce((select c.hand_cap_min from public.move_config c where c.id), 120);
  short_min int := coalesce((select c.short_min from public.move_config c where c.id), 10);
  short_cap int := coalesce((select c.short_cap from public.move_config c where c.id), 100);
  used int := 0;
  w record;
  m int;
  c int;
  s int;
  covered boolean;
  dup text;
  base text;
begin
  for w in
    select x.*, public.workout_kind_activity(l.kind) as label_activity
    from public.workout_history x
    left join public.workout_labels l on l.user_id = x.user_id and l.source_id = x.source_id
    where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
    order by x.occurred_at, x.source_id
  loop
    m := greatest(coalesce(case when w.source = 'manual' then w.logged_min end, w.duration_min, 0), 0);
    covered := false;
    dup := null;
    if w.source = 'manual' then
      c := least(m, greatest(cap - used, 0));
      used := used + m;
    elsif w.source = 'hound' then
      -- 0470: only the minutes a watch or Health workout covers come off
      -- (it was all of it on a minute's overlap); covered is all of it.
      c := greatest(m - public.move_hound_overlap_min(p_user, w.occurred_at, m), 0);
      covered := m > 0 and c = 0;
    else
      -- 0293: the same session from another app counts once.
      dup := public.move_dup_of(p_user, w.source_id);
      c := case when dup is null then m else 0 end;
    end if;
    source_id := w.source_id;
    name := w.name;
    source := w.source;
    -- 0547: an Other's points come from what Health sent (base); what the
    -- person says it was only changes the activity it's listed under.
    base := coalesce(w.move_activity, public.move_activity_for(w.name));
    activity := case when base = 'other' and w.source not in ('manual', 'hound') then coalesce(w.label_activity, base) else base end;
    occurred_at := w.occurred_at;
    minutes := m;
    counted_min := c;
    rate := coalesce(w.move_rate, public.move_rate_of(base));
    -- Its own steps are already in the day's steps: take them off, in
    -- proportion to the minutes that count, never below 0 (0277).
    s := coalesce(w.steps_during, (select e.phone_steps from public.workout_log_entries e where e.source_id = w.source_id), 0);
    steps := case when m > 0 then round(greatest(s, 0) * c::numeric / m)::int else 0 end;
    if w.source not in ('manual', 'hound') and (base = 'other' or public.move_hr_cardio(base)) and w.effort is not null and m > 0 then
      -- 0280: a workout with no type, scored minute by minute from the
      -- phone's summary: walking minutes earn nothing more (their steps
      -- count), the rest by heart rate above resting, minutes with no
      -- heart rate at the rate.
      -- 0292: a ride the same way, on the cycling levels.
      pts := case when base = 'other' then public.move_effort_pts(w.effort, rate)
                  else public.move_effort_pts(w.effort, rate, (select c.hr_cardio_bands from public.move_config c where c.id)) end;
      -- 0362: a short one (a cooldown after a hard ride, whose heart rate
      -- is still up from the ride) earns a brisk walk's points a minute at
      -- most.
      if m < short_min then
        pts := least(pts, m * short_cap);
      end if;
    elsif w.source = 'hound' and w.rep_pts is not null then
      -- 0373: counted reps earn by the rep, not the minute.
      pts := case when covered or m <= 0 then 0 else greatest(0, round(w.rep_pts * c::numeric / m)::int - steps) end;
    else
      pts := greatest(0, c * rate - steps);
    end if;
    kind := case when w.source = 'manual' then 'hand' when w.source = 'hound' then case when covered then 'covered' else 'hound' end
                 when dup is not null then 'dup' else 'device' end;
    if dup is not null then
      pts := 0;
    end if;
    return next;
  end loop;
end;
$function$;
revoke execute on function public.move_day_items(uuid, date) from public, anon, authenticated;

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
        'effort', (select case when (coalesce(wh.move_activity, public.move_activity_for(wh.name)) = 'other' or public.move_hr_cardio(coalesce(wh.move_activity, public.move_activity_for(wh.name)))) and i.kind = 'device' then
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
        -- 0547: whether you can say what it was, and what you said.
        'can_label', i.kind = 'device' and exists (select 1 from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id
                       and coalesce(wh.move_activity, public.move_activity_for(wh.name)) = 'other'),
        'label', (select l.name from public.workout_labels l where l.user_id = me and l.source_id = i.source_id),
        'label_kind', (select l.kind from public.workout_labels l where l.user_id = me and l.source_id = i.source_id),
        'prs', (select count(*) from public.move_sets x join public.move_sessions ms on ms.id = x.session_id
                where ms.source_id = i.source_id and x.is_pr),
        'ref', (select ms.ref from public.move_sessions ms where ms.source_id = i.source_id),
        -- 0373: counted reps (Count reps), scored by the rep.
        'reps', (select wh.reps from public.workout_history wh where wh.user_id = me and wh.source_id = i.source_id))
        order by i.occurred_at)
      from public.move_day_items(me, p_local_date) i), '[]'::jsonb),
    -- 0547: the names you've used lately, to pick again.
    'labels', coalesce((
      select jsonb_agg(jsonb_build_object('name', r.name, 'kind', r.kind) order by r.updated_at desc)
      from (select * from (select distinct on (lower(l.name)) l.name, l.kind, l.updated_at from public.workout_labels l
                           where l.user_id = me and l.name is not null order by lower(l.name), l.updated_at desc) u
            order by u.updated_at desc limit 4) r), '[]'::jsonb),
    'strength', public.move_strength_json(me, p_local_date));
end;
$function$;
revoke execute on function public.my_move(date) from public, anon;
grant execute on function public.my_move(date) to authenticated;

create or replace function public.move_strength_days(p_user uuid, p_monday date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(distinct (w.occurred_at at time zone public.workout_log_tz(p_user))::date)::int
  from public.workout_history w
  where w.user_id = p_user
    and public.workout_activity_said(w.user_id, w.source_id, w.source, coalesce(w.move_activity, public.move_activity_for(w.name)))
        in ('strength_light', 'strength_heavy', 'cross_training')
    and (w.occurred_at at time zone public.workout_log_tz(p_user))::date between p_monday and p_monday + 6;
$$;
revoke execute on function public.move_strength_days(uuid, date) from public, anon, authenticated;

-- 0442's, with an Other you said was strength ticking the strength day.
CREATE OR REPLACE FUNCTION public.race_tick_day(p_user uuid, p_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.race_plans;
  tz text := public.workout_log_tz(p_user);
  wk int;
  w record;
  pick public.race_plan_workouts;
  own public.race_plan_workouts;
  made date;
  srcs text[];
  frees bigint[];
  tot numeric;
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
      -- 0547: an Other you said was strength counts.
      and public.workout_activity_said(x.user_id, x.source_id, x.source, coalesce(x.move_activity, public.move_activity_for(x.name))) in ('strength_light', 'strength_heavy', 'cross_training')
  ) and not exists (
    select 1 from public.race_plan_workouts r where r.plan_id = p.id and r.kind = 'strength' and r.done_on = p_day
  ) then
    update public.race_plan_workouts r set done_at = now(), done_on = p_day, done_source = 'strength', missed = false
      where r.id = (select r2.id from public.race_plan_workouts r2
                    where r2.plan_id = p.id and r2.week = wk and r2.kind = 'strength' and r2.done_at is null
                      and (r2.day <= p_day or p_day >= made)
                    order by (r2.day = p_day) desc, (r2.day < p_day) desc, abs(r2.day - p_day) limit 1);
  end if;

  -- The day's own run, when no one run is enough but the day's runs together
  -- are: two or more, each not on a day yet or the only run of a later day it
  -- ticked early (that one moves back here).
  select r.* into own from public.race_plan_workouts r
    where r.plan_id = p.id and r.day = p_day and r.kind <> 'strength' and r.done_at is null;
  if own.id is not null then
    select coalesce(array_agg(c.source_id order by c.mi desc), '{}'), coalesce(sum(c.mi), 0),
           coalesce(array_agg(c.early) filter (where c.early is not null), '{}')
      into srcs, tot, frees
    from (
      select x.source_id, x.distance_mi::numeric as mi,
             (select r2.id from public.race_plan_workouts r2
               where r2.plan_id = p.id and r2.day > p_day and r2.kind not in ('race', 'strength')
                 and r2.done_source = x.source_id
                 and (select count(*) from public.race_plan_day_runs dr where dr.workout_id = r2.id) <= 1) as early
      from public.workout_history x
      where x.user_id = p_user and (x.occurred_at at time zone tz)::date = p_day
        and coalesce(x.distance_mi, 0) > 0 and public.race_on_foot(x.name)
        and not exists (select 1 from public.race_plan_unlinked u where u.plan_id = p.id and u.source_id = x.source_id)
    ) c
    where c.early is not null or not public.race_run_claimed(p.id, c.source_id);
    if cardinality(srcs) >= 2 and tot >= own.miles * public.race_share(own.kind) then
      if cardinality(frees) > 0 then
        delete from public.race_plan_day_runs where workout_id = any (frees);
        update public.race_plan_workouts
          set done_at = null, done_on = null, done_source = null, done_mi = null, done_s = null
          where id = any (frees);
      end if;
      insert into public.race_plan_day_runs (plan_id, workout_id, source_id, mi, s, run_on)
        select p.id, own.id, x.source_id, coalesce(x.distance_mi, 0), greatest(coalesce(x.duration_min, 0), 1) * 60, p_day
        from public.workout_history x where x.user_id = p_user and x.source_id = any (srcs)
        on conflict do nothing;
      update public.race_plan_workouts set done_at = now(), missed = false where id = own.id;
      perform public.race_day_totals(own.id);
      perform public.race_note(p_user, 'sum');
      if own.kind = 'race' then
        select * into own from public.race_plan_workouts where id = own.id;
        perform public.race_finish(p.id, own.done_mi, own.done_s);
      end if;
      perform public.race_pay_week(p.id, wk);
      return;
    end if;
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
      and not public.race_run_claimed(p.id, x.source_id)
      and not exists (select 1 from public.race_plan_unlinked u where u.plan_id = p.id and u.source_id = x.source_id)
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
    insert into public.race_plan_day_runs (plan_id, workout_id, source_id, mi, s, run_on)
      values (p.id, pick.id, w.source_id, w.mi, w.s, p_day)
      on conflict do nothing;
    if pick.kind = 'race' then
      perform public.race_finish(p.id, w.mi, w.s);
    end if;
    perform public.race_pay_week(p.id, wk);
  end loop;
end;
$function$;
revoke execute on function public.race_tick_day(uuid, date) from public, anon, authenticated;

create or replace function public.workout_label_set(p_source_id text, p_name text, p_kind text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.workout_history;
  nm text := nullif(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 40), '');
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into w from public.workout_history x where x.user_id = me and x.source_id = p_source_id;
  if w.source_id is null then
    raise exception 'That workout isn''t yours.';
  end if;
  if w.source in ('manual', 'hound') or coalesce(w.move_activity, public.move_activity_for(w.name)) <> 'other' then
    raise exception 'Hound already knows what that one was.';
  end if;
  if p_kind is not null and public.workout_kind_activity(p_kind) is null then
    raise exception 'Pick a kind from the list.';
  end if;
  if nm is null and p_kind is null then
    delete from public.workout_labels l where l.user_id = me and l.source_id = p_source_id;
    return;
  end if;
  insert into public.workout_labels (user_id, source_id, name, kind) values (me, p_source_id, nm, p_kind)
    on conflict (user_id, source_id) do update set name = excluded.name, kind = excluded.kind, updated_at = now();
  if p_kind in ('strength', 'cross') then
    perform public.race_tick_day(me, (w.occurred_at at time zone public.workout_log_tz(me))::date);
  end if;
end;
$$;
revoke execute on function public.workout_label_set(text, text, text) from public, anon;
grant execute on function public.workout_label_set(text, text, text) to authenticated;

create or replace function public.admin_workout_labels_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with l as (
      select l.* from public.workout_labels l join public.profiles p on p.id = l.user_id where not coalesce(p.is_test, false)
    ), o as (
      -- This week's workouts that came with no type at all (the ones Move asks
      -- about), another app's copy left out.
      select w.user_id, w.source_id from public.workout_history w join public.profiles p on p.id = w.user_id
      where not coalesce(p.is_test, false) and w.occurred_at >= since and w.source not in ('manual', 'hound')
        and lower(w.name) in ('other', 'workout', 'other workout')
        and public.move_dup_of(w.user_id, w.source_id) is null
    )
    select jsonb_build_object(
      'tried', (select count(distinct user_id) from l),
      'people_7d', (select count(distinct user_id) from l where updated_at >= since),
      'others_7d', (select count(*) from o),
      'others_people_7d', (select count(distinct user_id) from o),
      'named_7d', (select count(*) from o join l using (user_id, source_id)),
      'total', (select count(*) from l),
      'typed', (select count(*) from l where name is not null),
      'again', (select count(*) from (select 1 from l where name is not null group by user_id, lower(name) having count(*) > 1) x),
      'kinds', coalesce((select jsonb_object_agg(k, n) from (select coalesce(kind, 'none') as k, count(*) as n from l group by 1) x), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_workout_labels_overview() from public, anon;
grant execute on function public.admin_workout_labels_overview() to authenticated;
