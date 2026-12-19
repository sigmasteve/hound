-- 0442: more than one run on a training day (Steve, Dec 2026: "I'm also going
-- to need to link multiple runs to one training day"). A long run done as two
-- (morning and evening, or a watch that split it), or a run plus the walk
-- home: a day's runs add up.
--
-- race_plan_day_runs holds every synced run on a day (done_source stays the
-- longest, done_mi and done_s the totals, so every read of a day is as it
-- was). Link takes one run or several (race_plan_link_runs; race_plan_link
-- is it with one), a done day can take another, and a run on the wrong day
-- can be unlinked (race_plan_unlink): Hound's own ticking then leaves that run
-- be (race_plan_unlinked), so it never goes straight back. By itself, two or
-- more runs on one day tick that day's own run when one alone doesn't, and a
-- run that had ticked a later day early moves back to its own day.
--
-- Run once in the SQL Editor, after 0404, 0406 and 0432.

create table if not exists public.race_plan_day_runs (
  plan_id uuid not null references public.race_plans (id) on delete cascade,
  workout_id bigint not null references public.race_plan_workouts (id) on delete cascade,
  source_id text not null,
  mi numeric(6,2) not null default 0,
  s int not null default 0,
  run_on date not null,
  linked_at timestamptz not null default now(),
  primary key (workout_id, source_id),
  unique (plan_id, source_id)
);
alter table public.race_plan_day_runs enable row level security;
revoke all on public.race_plan_day_runs from anon, authenticated;

-- Runs the person took off a day: Hound's own ticking leaves them alone.
create table if not exists public.race_plan_unlinked (
  plan_id uuid not null references public.race_plans (id) on delete cascade,
  source_id text not null,
  at timestamptz not null default now(),
  primary key (plan_id, source_id)
);
alter table public.race_plan_unlinked enable row level security;
revoke all on public.race_plan_unlinked from anon, authenticated;

-- Every day already done by a synced run gets its run.
insert into public.race_plan_day_runs (plan_id, workout_id, source_id, mi, s, run_on, linked_at)
select w.plan_id, w.id, w.done_source, coalesce(w.done_mi, 0), coalesce(w.done_s, 0), coalesce(w.done_on, w.day), coalesce(w.done_at, now())
from public.race_plan_workouts w
where w.done_at is not null and w.done_source is not null and w.done_source not in ('hand', 'strength') and w.kind <> 'strength'
on conflict do nothing;

alter table public.race_plan_notes drop constraint if exists race_plan_notes_action_check;
alter table public.race_plan_notes add constraint race_plan_notes_action_check
  check (action in ('open', 'setup', 'start_hound', 'watch', 'coach_step', 'mark', 'pause', 'resume', 'end',
                    'health_read', 'manual_base', 'move', 'detail', 'link',
                    -- 0442: a day with two runs or more, a run taken off, the runs adding up by themselves.
                    'link_more', 'unlink', 'sum'));

-- Is this run on a day of this plan already?
create or replace function public.race_run_claimed(p_plan uuid, p_source text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.race_plan_day_runs d where d.plan_id = p_plan and d.source_id = p_source)
      or exists (select 1 from public.race_plan_workouts w where w.plan_id = p_plan and w.done_source = p_source);
$$;
revoke execute on function public.race_run_claimed(uuid, text) from public, anon, authenticated;

-- A day's totals from its runs: the miles and time added up, the longest run
-- its source and its day.
create or replace function public.race_day_totals(p_workout bigint)
returns void
language sql
security definer set search_path = public
as $$
  update public.race_plan_workouts w
    set done_mi = t.mi, done_s = t.s, done_source = t.top, done_on = t.top_on
  from (
    select sum(d.mi) as mi, sum(d.s)::int as s,
           (array_agg(d.source_id order by d.mi desc, d.linked_at))[1] as top,
           (array_agg(d.run_on order by d.mi desc, d.linked_at))[1] as top_on
    from public.race_plan_day_runs d where d.workout_id = p_workout
  ) t
  where w.id = p_workout and t.mi is not null;
$$;
revoke execute on function public.race_day_totals(bigint) from public, anon, authenticated;

create or replace function public.race_note(p_user uuid, p_action text, p_n int default 1)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.race_plan_notes (user_id, action, n) values (p_user, p_action, p_n)
    on conflict (user_id, action) do update set n = race_plan_notes.n + excluded.n, last_at = now();
$$;
revoke execute on function public.race_note(uuid, text, int) from public, anon, authenticated;

-- ── Ticking a day by itself (0432's rules, with a day's runs adding up) ──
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
$$;
revoke execute on function public.race_tick_day(uuid, date) from public, anon, authenticated;

-- ── Linking (one run or several) ──
-- The on-foot workouts of the day's week with some distance, not on a day yet.
create or replace function public.race_plan_linkable(p_id bigint)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.race_plan_workouts;
  p public.race_plans;
  tz text := public.workout_log_tz(auth.uid());
begin
  select r.* into w from public.race_plan_workouts r join public.race_plans pl on pl.id = r.plan_id
    where r.id = p_id and pl.user_id = me and pl.status in ('active', 'paused');
  if w.id is null then raise exception 'That isn''t in your plan.'; end if;
  select * into p from public.race_plans where id = w.plan_id;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'source_id', x.source_id, 'name', x.name, 'app', x.app, 'occurred_at', x.occurred_at,
        'day', (x.occurred_at at time zone tz)::date, 'miles', round(x.distance_mi::numeric, 2),
        'minutes', x.duration_min) order by x.occurred_at desc)
    from public.workout_history x
    where x.user_id = me and coalesce(x.distance_mi, 0) >= 0.25 and public.race_on_foot(x.name)
      and (x.occurred_at at time zone tz)::date between p.start_date + (w.week - 1) * 7 and p.start_date + w.week * 7 - 1
      and not public.race_run_claimed(p.id, x.source_id)
  ), '[]');
end;
$$;
revoke execute on function public.race_plan_linkable(bigint) from public, anon;
grant execute on function public.race_plan_linkable(bigint) to authenticated;

create or replace function public.race_plan_link_runs(p_id bigint, p_sources text[])
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.race_plan_workouts;
  p public.race_plans;
  x record;
  src text;
  d date;
  n int := 0;
  tz text := public.workout_log_tz(auth.uid());
begin
  select r.* into w from public.race_plan_workouts r join public.race_plans pl on pl.id = r.plan_id
    where r.id = p_id and pl.user_id = me and pl.status in ('active', 'paused')
    for update of r;
  if w.id is null then raise exception 'That isn''t in your plan.'; end if;
  if w.kind = 'strength' then raise exception 'Runs go on a run day.'; end if;
  if w.done_at is not null and w.done_source = 'hand' then
    raise exception 'That day was typed in. Undo it first to link runs instead.';
  end if;
  if p_sources is null or cardinality(p_sources) = 0 then raise exception 'Pick a run.'; end if;
  select * into p from public.race_plans where id = w.plan_id;
  for src in select distinct s from unnest(p_sources) s where s is not null loop
    select h.source_id, coalesce(h.distance_mi, 0)::numeric as mi, greatest(coalesce(h.duration_min, 0), 1) * 60 as s, h.occurred_at, h.name
      into x from public.workout_history h where h.user_id = me and h.source_id = src;
    if x.source_id is null or not public.race_on_foot(x.name) or x.mi < 0.25 then
      raise exception 'Pick a walk, run or hike.';
    end if;
    d := (x.occurred_at at time zone tz)::date;
    if (d - p.start_date) / 7 + 1 <> w.week then raise exception 'That run was in another week.'; end if;
    if exists (select 1 from public.race_plan_day_runs r where r.workout_id = w.id and r.source_id = src) then
      continue;
    end if;
    if public.race_run_claimed(p.id, src) then
      raise exception 'That run is on another day already. Unlink it there first.';
    end if;
    insert into public.race_plan_day_runs (plan_id, workout_id, source_id, mi, s, run_on)
      values (p.id, w.id, src, x.mi, x.s, d);
    delete from public.race_plan_unlinked where plan_id = p.id and source_id = src;
    n := n + 1;
  end loop;
  if n = 0 then return public.race_plan_state(); end if;
  perform public.race_day_totals(w.id);
  update public.race_plan_workouts set done_at = coalesce(done_at, now()), missed = false where id = w.id;
  select * into w from public.race_plan_workouts where id = w.id;
  -- The race still needs its distance (its Bones and medal ride on it); the
  -- runs together can make it.
  if w.kind = 'race' and w.done_mi < w.miles * public.race_share('race') then
    raise exception 'The race needs %.', round(w.miles * public.race_share('race'), 1) || ' mi or more';
  end if;
  perform public.race_note(me, 'link', n);
  if (select count(*) from public.race_plan_day_runs r where r.workout_id = w.id) >= 2 then
    perform public.race_note(me, 'link_more');
  end if;
  if w.kind = 'race' then perform public.race_finish(p.id, w.done_mi, w.done_s); end if;
  perform public.race_pay_week(p.id, w.week);
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_link_runs(bigint, text[]) from public, anon;
grant execute on function public.race_plan_link_runs(bigint, text[]) to authenticated;

-- One run (the app before 0442), now also onto a day that's done.
create or replace function public.race_plan_link(p_id bigint, p_source text)
returns jsonb
language sql
security definer set search_path = public
as $$
  select public.race_plan_link_runs(p_id, array[p_source]);
$$;
revoke execute on function public.race_plan_link(bigint, text) from public, anon;
grant execute on function public.race_plan_link(bigint, text) to authenticated;

-- Take a run off a day. The last one off and the day isn't done any more.
-- Hound's own ticking leaves that run be from now on; Link puts it anywhere.
create or replace function public.race_plan_unlink(p_id bigint, p_source text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.race_plan_workouts;
begin
  select r.* into w from public.race_plan_workouts r join public.race_plans pl on pl.id = r.plan_id
    where r.id = p_id and pl.user_id = me and pl.status in ('active', 'paused')
    for update of r;
  if w.id is null then raise exception 'That isn''t in your plan.'; end if;
  if w.kind = 'race' then raise exception 'The race stays as it is.'; end if;
  delete from public.race_plan_day_runs where workout_id = w.id and source_id = p_source;
  if not found then raise exception 'That run isn''t on this day.'; end if;
  insert into public.race_plan_unlinked (plan_id, source_id) values (w.plan_id, p_source)
    on conflict (plan_id, source_id) do update set at = now();
  if exists (select 1 from public.race_plan_day_runs where workout_id = w.id) then
    perform public.race_day_totals(w.id);
  else
    update public.race_plan_workouts
      set done_at = null, done_on = null, done_source = null, done_mi = null, done_s = null
      where id = w.id;
  end if;
  perform public.race_note(me, 'unlink');
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_unlink(bigint, text) from public, anon;
grant execute on function public.race_plan_unlink(bigint, text) to authenticated;

-- Typing a day in when it has runs on it would hide them: unlink them first.
create or replace function public.race_plan_mark(p_id bigint, p_done boolean, p_miles numeric default null, p_minutes int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.race_plan_workouts;
  p public.race_plans;
  mi numeric;
  today date;
begin
  select r.* into w from public.race_plan_workouts r join public.race_plans pl on pl.id = r.plan_id
    where r.id = p_id and pl.user_id = me and pl.status in ('active', 'paused');
  if w.id is null then raise exception 'That isn''t in your plan.'; end if;
  select * into p from public.race_plans where id = w.plan_id;
  today := public.race_today(me);
  if not p_done then
    if w.done_source is not null and w.done_source <> 'hand' and w.done_source <> 'strength' then
      raise exception 'That one came from a workout: it stays.';
    end if;
    update public.race_plan_workouts set done_at = null, done_on = null, done_source = null, done_mi = null, done_s = null where id = p_id;
    return public.race_plan_state();
  end if;
  if exists (select 1 from public.race_plan_day_runs where workout_id = w.id) then
    raise exception 'That day has runs on it. Unlink them first, or link another.';
  end if;
  if w.day > today then raise exception 'Mark it once you''ve done it.'; end if;
  mi := coalesce(p_miles, w.miles);
  if w.kind <> 'strength' then
    if mi < w.miles * public.race_share(w.kind) then raise exception 'That''s short of this run.'; end if;
    if p_minutes is null or p_minutes < mi * 4 or p_minutes > 24 * 60 then raise exception 'Add how long it took.'; end if;
  end if;
  update public.race_plan_workouts
    set done_at = now(), done_on = least(w.day, today), done_source = 'hand', done_mi = case when w.kind = 'strength' then null else mi end,
        done_s = p_minutes * 60, missed = false
    where id = p_id;
  insert into public.race_plan_notes (user_id, action, n) values (me, 'mark', 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
  if w.kind = 'race' then
    perform public.race_finish(p.id, mi, p_minutes * 60);
  end if;
  perform public.race_pay_week(p.id, w.week);
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_mark(bigint, boolean, numeric, int) from public, anon;
grant execute on function public.race_plan_mark(bigint, boolean, numeric, int) to authenticated;

-- A day's runs go to the app with it.
create or replace function public.race_plan_json(p_plan uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'plan', to_jsonb(p) - 'user_id',
    'today', public.race_today(p.user_id),
    'workouts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', w.id, 'day', w.day, 'week', w.week, 'kind', w.kind, 'title', w.title, 'miles', w.miles,
        'steps', w.steps, 'target', w.target, 'moved_from', w.moved_from, 'missed', w.missed,
        'done', w.done_at is not null, 'done_on', w.done_on, 'done_source', w.done_source,
        'done_mi', w.done_mi, 'done_s', w.done_s,
        'runs', coalesce((select jsonb_agg(jsonb_build_object(
            'source_id', d.source_id, 'miles', d.mi, 's', d.s, 'day', d.run_on,
            'name', h.name, 'app', h.app, 'occurred_at', h.occurred_at) order by h.occurred_at nulls last, d.linked_at)
          from public.race_plan_day_runs d
          left join public.workout_history h on h.user_id = p.user_id and h.source_id = d.source_id
          where d.workout_id = w.id), '[]')) order by w.day)
      from public.race_plan_workouts w where w.plan_id = p.id), '[]'),
    'weeks_paid', coalesce((select jsonb_agg(wp.week order by wp.week) from public.race_plan_weeks_paid wp where wp.plan_id = p.id), '[]'),
    'week_bones', (select week_bones from public.race_config),
    'finish_bones', (select finish_bones from public.race_config)
  )
  from public.race_plans p where p.id = p_plan;
$$;
revoke execute on function public.race_plan_json(uuid) from public, anon, authenticated;
