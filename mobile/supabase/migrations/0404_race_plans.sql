-- Training for a race (0404; Steve, Dec 2026: "Let's workshop 'training for a
-- race' functionality. I feel like we have the pieces in place"; the Rt1-Rt5
-- row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, and his answers: "keep the
-- four and add your own", "read from Health with the nudge, and if they
-- aren't using Health, allow for manual input", "Rewards keep as designed").
--
-- A plan is a race (5K, 10K, half, marathon or your own distance), a race day
-- (or none: a plan of so many weeks), the days you run and how (run, run /
-- walk, walk it). The phone builds the weeks (src/train/plan.ts: base, build,
-- peak, taper, every 4th week easier, a strength day) and sends them here; the
-- server keeps them and ticks them:
-- - A run synced to workout_history (a watch, Strava through Health, or
--   Hound's own Record) ticks that week's run it covers (80% of its miles,
--   60% for intervals and tempo, 90% for the race), today's first, one run a
--   day; a strength workout ticks the week's strength day.
-- - A key run (long, intervals, tempo) missed moves to a free day later that
--   week, never next to another hard day; anything else missed is just missed.
-- - A week with 3 runs in 4 done pays race_config.week_bones; the race done is
--   race_config.finish_bones, the Finisher medal (race_finisher) and the
--   Finisher Collar for the Kennel. Any day of race week counts, so a race
--   with no race near you is run in Hound (Record) or on a watch.
-- A club can host a race group (clubs.race_group: a distance, or 'any'):
-- members start their own plan with the club, and see everyone's weeks on the
-- club's page (club_race_group).
-- Pause stops the moving; a plan with no race day shifts on by the weeks it
-- was paused. Admin → Overview → Fitness → Training for a race.

create table if not exists public.race_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  week_bones int not null default 50 check (week_bones between 0 and 1000),
  finish_bones int not null default 500 check (finish_bones between 0 and 5000),
  updated_at timestamptz not null default now()
);
insert into public.race_config (id) values (true) on conflict do nothing;
alter table public.race_config enable row level security;
revoke all on public.race_config from anon, authenticated;

create table if not exists public.race_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  distance text not null check (distance in ('5k', '10k', 'half', 'marathon', 'custom')),
  race_mi numeric(6,2) not null check (race_mi between 0.5 and 100),
  race_name text check (char_length(race_name) <= 60),
  race_date date,
  start_date date not null,
  weeks int not null check (weeks between 1 and 30),
  run_days int[] not null,
  long_day int not null check (long_day between 0 and 6),
  style text not null default 'run' check (style in ('run', 'runwalk', 'walk')),
  level text not null default 'some' check (level in ('starting', 'some', 'raced')),
  -- Where the start came from: Health's last 4 weeks, or typed in.
  base_from text not null default 'manual' check (base_from in ('health', 'manual')),
  base_runs numeric(4,1),
  base_long_mi numeric(5,2),
  easy_pace_s int check (easy_pace_s between 240 and 1500),
  goal_pace_s int check (goal_pace_s between 200 and 1500),
  rest_hr int,
  max_hr int,
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'abandoned')),
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  finished_at timestamptz,
  finish_s int,
  finish_mi numeric(6,2),
  bones int not null default 0
);
-- The club's race group it's in (Steve: "a Hound 5K Club, or Hound 10K club
-- can have folks join at random and create their own plan").
alter table public.race_plans add column if not exists club_id uuid references public.clubs (id) on delete set null;
create index if not exists race_plans_club on public.race_plans (club_id) where club_id is not null;
create unique index if not exists race_plans_one_live on public.race_plans (user_id) where status in ('active', 'paused');
alter table public.race_plans enable row level security;
revoke all on public.race_plans from anon, authenticated;

create table if not exists public.race_plan_workouts (
  id bigserial primary key,
  plan_id uuid not null references public.race_plans (id) on delete cascade,
  day date not null,
  week int not null,
  kind text not null check (kind in ('easy', 'long', 'intervals', 'tempo', 'strength', 'race')),
  title text not null check (char_length(title) <= 80),
  miles numeric(5,2) not null default 0 check (miles between 0 and 100),
  -- The run's parts, for Record's coach: [{k, by: 's'|'m', n, label}].
  steps jsonb not null default '[]',
  -- {pace_s, hr_max}
  target jsonb not null default '{}',
  moved_from date,
  missed boolean not null default false,
  done_at timestamptz,
  done_on date,
  done_source text,
  done_mi numeric(6,2),
  done_s int,
  unique (plan_id, day) deferrable initially immediate
);
create index if not exists race_plan_workouts_plan on public.race_plan_workouts (plan_id, week);
alter table public.race_plan_workouts enable row level security;
revoke all on public.race_plan_workouts from anon, authenticated;

create table if not exists public.race_plan_weeks_paid (
  plan_id uuid not null references public.race_plans (id) on delete cascade,
  week int not null,
  bones int not null,
  paid_at timestamptz not null default now(),
  primary key (plan_id, week)
);
alter table public.race_plan_weeks_paid enable row level security;
revoke all on public.race_plan_weeks_paid from anon, authenticated;

create table if not exists public.race_plan_notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null check (action in ('open', 'setup', 'start_hound', 'watch', 'coach_step', 'mark', 'pause', 'resume', 'end', 'health_read', 'manual_base')),
  n int not null default 0,
  last_at timestamptz not null default now(),
  primary key (user_id, action)
);
alter table public.race_plan_notes enable row level security;
revoke all on public.race_plan_notes from anon, authenticated;

alter table public.clubs add column if not exists race_group text
  check (race_group is null or race_group in ('5k', '10k', 'half', 'marathon', 'any'));

insert into public.achievements (id, name, description, bones, sort_order) values
  ('race_finisher', 'Finisher', 'Train with a Hound plan and run its race.', 0, 142)
on conflict (id) do nothing;
insert into public.kennel_items (id, slot, name, cost_bones, available_until)
  values ('collar_race', 'neck', 'Finisher Collar', 0, '2000-01-01')
  on conflict (id) do nothing;

-- A walk, run or hike (on foot), by its name: Health's own names, a watch's,
-- Hound's Record ('Running').
create or replace function public.race_on_foot(p_name text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_name, '') ~* '(run|walk|hik|jog|treadmill|trail|race)'
    and coalesce(p_name, '') !~* '(cycl|bike|biking|ride|spin|row|swim|elliptical|wheelchair)';
$$;
revoke execute on function public.race_on_foot(text) from public, anon, authenticated;

create or replace function public.race_hard(p_kind text)
returns boolean
language sql
immutable
as $$ select p_kind in ('long', 'intervals', 'tempo', 'race'); $$;
revoke execute on function public.race_hard(text) from public, anon, authenticated;

create or replace function public.race_share(p_kind text)
returns numeric
language sql
immutable
as $$ select case p_kind when 'race' then 0.9 when 'intervals' then 0.6 when 'tempo' then 0.6 else 0.8 end; $$;
revoke execute on function public.race_share(text) from public, anon, authenticated;

create or replace function public.race_today(p_user uuid)
returns date
language sql
stable
security definer set search_path = public
as $$ select (now() at time zone public.workout_log_tz(p_user))::date; $$;
revoke execute on function public.race_today(uuid) from public, anon, authenticated;

-- Pay a week's Bones once: 3 runs in 4 done (rounded up), when the week is
-- over or all of its runs are done.
create or replace function public.race_pay_week(p_plan uuid, p_week int)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  p public.race_plans;
  total int;
  got int;
  last_day date;
  b int := (select week_bones from public.race_config);
begin
  select * into p from public.race_plans where id = p_plan;
  if p.id is null or p.status not in ('active', 'paused', 'done') or b <= 0 then return 0; end if;
  if exists (select 1 from public.race_plan_weeks_paid w where w.plan_id = p_plan and w.week = p_week) then return 0; end if;
  select count(*) filter (where kind <> 'strength'), count(*) filter (where kind <> 'strength' and done_at is not null), max(day)
    into total, got, last_day
    from public.race_plan_workouts where plan_id = p_plan and week = p_week;
  if total = 0 or got < ceil(total * 0.75) then return 0; end if;
  if got < total and last_day >= public.race_today(p.user_id) then return 0; end if;
  insert into public.race_plan_weeks_paid (plan_id, week, bones) values (p_plan, p_week, b) on conflict do nothing;
  if not found then return 0; end if;
  update public.profiles set bones_balance = bones_balance + b where id = p.user_id;
  update public.race_plans set bones = bones + b where id = p_plan;
  insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
    values (p.user_id, 'race_week', 0, 0, b);
  return b;
end;
$$;
revoke execute on function public.race_pay_week(uuid, int) from public, anon, authenticated;

-- The race run: the plan is done, its Bones, the medal and the collar.
create or replace function public.race_finish(p_plan uuid, p_mi numeric, p_s int)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  p public.race_plans;
  b int := (select finish_bones from public.race_config);
begin
  select * into p from public.race_plans where id = p_plan for update;
  if p.id is null or p.status = 'done' then return; end if;
  update public.race_plans
    set status = 'done', finished_at = now(), ended_at = now(), finish_mi = p_mi, finish_s = p_s, bones = bones + b
    where id = p_plan;
  if b > 0 then
    update public.profiles set bones_balance = bones_balance + b where id = p.user_id;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      values (p.user_id, 'race_finish', 0, 0, b);
  end if;
  insert into public.user_achievements (user_id, achievement_id) values (p.user_id, 'race_finisher') on conflict do nothing;
  insert into public.kennel_purchases (user_id, item_id, bones) values (p.user_id, 'collar_race', 0) on conflict do nothing;
end;
$$;
revoke execute on function public.race_finish(uuid, numeric, int) from public, anon, authenticated;

-- Tick a person's plan from what they did on a day (idempotent: a workout
-- ticks one plan day, a day ticks one run).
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
begin
  select * into p from public.race_plans where user_id = p_user and status in ('active', 'paused');
  if p.id is null or p_day < p.start_date or not (select enabled from public.race_config) then return; end if;
  wk := (p_day - p.start_date) / 7 + 1;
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
                    order by abs(r2.day - p_day) limit 1);
  end if;

  -- One run a day.
  if exists (select 1 from public.race_plan_workouts r where r.plan_id = p.id and r.kind <> 'strength' and r.done_on = p_day) then
    return;
  end if;
  for w in
    select x.source_id, x.distance_mi::numeric as mi, greatest(coalesce(x.duration_min, 0), 1) * 60 as s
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
      order by (r.day = p_day) desc, (r.kind = 'race') desc, r.miles desc, abs(r.day - p_day)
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

create or replace function public.race_on_workout()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.race_plans p where p.user_id = new.user_id and p.status in ('active', 'paused')) then
    perform public.race_tick_day(new.user_id, (new.occurred_at at time zone public.workout_log_tz(new.user_id))::date);
  end if;
  return new;
end;
$$;
revoke execute on function public.race_on_workout() from public, anon, authenticated;
drop trigger if exists race_on_workout on public.workout_history;
create trigger race_on_workout
  after insert or update of distance_mi, name, occurred_at on public.workout_history
  for each row execute function public.race_on_workout();

-- Days gone by: a key run missed moves to a free day later that week (not
-- beside another hard day), else it's missed; weeks over are paid.
create or replace function public.race_catch_up(p_plan uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  p public.race_plans;
  today date;
  r record;
  free date;
  wk int;
begin
  select * into p from public.race_plans where id = p_plan;
  if p.id is null or p.status <> 'active' then return; end if;
  today := public.race_today(p.user_id);
  for r in
    select * from public.race_plan_workouts
    where plan_id = p_plan and day < today and done_at is null and not missed and kind not in ('race', 'strength')
    order by day
  loop
    free := null;
    if public.race_hard(r.kind) and r.moved_from is null then
      select d into free from generate_series(today, p.start_date + r.week * 7 - 1, interval '1 day') g(x),
        lateral (select g.x::date as d) dd
        where not exists (select 1 from public.race_plan_workouts o where o.plan_id = p_plan and o.day = dd.d)
          and not exists (select 1 from public.race_plan_workouts o where o.plan_id = p_plan and o.day in (dd.d - 1, dd.d + 1)
                            and public.race_hard(o.kind) and o.done_at is null)
        order by d limit 1;
    end if;
    if free is not null then
      update public.race_plan_workouts set day = free, moved_from = r.day where id = r.id;
    else
      update public.race_plan_workouts set missed = true where id = r.id;
    end if;
  end loop;
  -- Strength days stay open all week; missed once the week is over.
  update public.race_plan_workouts set missed = true
    where plan_id = p_plan and kind = 'strength' and done_at is null and not missed
      and p.start_date + week * 7 - 1 < today;
  for wk in select distinct week from public.race_plan_workouts where plan_id = p_plan and p.start_date + week * 7 - 1 < today loop
    perform public.race_pay_week(p_plan, wk);
  end loop;
end;
$$;
revoke execute on function public.race_catch_up(uuid) from public, anon, authenticated;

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
        'done_mi', w.done_mi, 'done_s', w.done_s) order by w.day)
      from public.race_plan_workouts w where w.plan_id = p.id), '[]'),
    'weeks_paid', coalesce((select jsonb_agg(wp.week order by wp.week) from public.race_plan_weeks_paid wp where wp.plan_id = p.id), '[]'),
    'week_bones', (select week_bones from public.race_config),
    'finish_bones', (select finish_bones from public.race_config)
  )
  from public.race_plans p where p.id = p_plan;
$$;
revoke execute on function public.race_plan_json(uuid) from public, anon, authenticated;

-- My plan (the live one, else the last one finished in the last 14 days).
create or replace function public.race_plan_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  pid uuid;
  d date;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select enabled from public.race_config) then return jsonb_build_object('enabled', false); end if;
  select id into pid from public.race_plans where user_id = me and status in ('active', 'paused');
  if pid is not null then
    perform public.race_catch_up(pid);
    -- Runs synced before the plan was made, or while the trigger was away:
    -- this week's days again (cheap: a handful of rows).
    for d in select generate_series(greatest((select start_date from public.race_plans where id = pid), public.race_today(me) - 6), public.race_today(me), interval '1 day')::date loop
      perform public.race_tick_day(me, d);
    end loop;
  else
    select id into pid from public.race_plans where user_id = me and status = 'done' and finished_at > now() - interval '14 days'
      order by finished_at desc limit 1;
  end if;
  if pid is null then return jsonb_build_object('enabled', true, 'plan', null); end if;
  return jsonb_build_object('enabled', true) || public.race_plan_json(pid);
end;
$$;
revoke execute on function public.race_plan_state() from public, anon;
grant execute on function public.race_plan_state() to authenticated;

-- What Health has of your running, for the setup's start: the last 28 days'
-- on-foot workouts of a mile or more.
create or replace function public.race_plan_history()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with r as (
    select x.distance_mi::numeric as mi, greatest(coalesce(x.duration_min, 0), 1) as m, x.name
    from public.workout_history x
    where x.user_id = auth.uid() and x.occurred_at > now() - interval '28 days'
      and coalesce(x.distance_mi, 0) >= 1 and public.race_on_foot(x.name)
  )
  select jsonb_build_object(
    'runs', (select count(*) from r),
    'per_week', round((select count(*) from r) / 4.0, 1),
    'longest_mi', (select round(max(mi), 2) from r),
    'pace_s', (select round(sum(m) * 60 / nullif(sum(mi), 0)) from r where m * 60 / mi between 300 and 1500),
    'week_mi', round(coalesce((select sum(mi) from r), 0) / 4.0, 1)
  );
$$;
revoke execute on function public.race_plan_history() from public, anon;
grant execute on function public.race_plan_history() to authenticated;

-- Start a plan (the weeks built on the phone). A live plan is ended first.
create or replace function public.race_plan_create(p_plan jsonb, p_workouts jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  pid uuid;
  today date;
  n int;
  sd date := (p_plan ->> 'start_date')::date;
  club uuid := nullif(p_plan ->> 'club_id', '')::uuid;
  wks int := (p_plan ->> 'weeks')::int;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select enabled from public.race_config) then raise exception 'Training plans are off right now.'; end if;
  today := public.race_today(me);
  if sd is null or sd < today - 6 or sd > today + 28 then raise exception 'That start date doesn''t work.'; end if;
  if jsonb_typeof(p_workouts) <> 'array' then raise exception 'No workouts.'; end if;
  if club is not null and not exists (select 1 from public.club_members m where m.club_id = club and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  n := jsonb_array_length(p_workouts);
  if n = 0 or n > wks * 7 then raise exception 'That plan has too many workouts.'; end if;
  if (select count(*) from jsonb_array_elements(p_workouts) e where (e ->> 'kind') = 'race') <> 1 then
    raise exception 'A plan ends with its race.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_workouts) e
             where (e ->> 'day')::date < sd or (e ->> 'day')::date > sd + wks * 7 - 1) then
    raise exception 'A workout falls outside the plan.';
  end if;

  update public.race_plans set status = 'abandoned', ended_at = now()
    where user_id = me and status in ('active', 'paused');

  insert into public.race_plans (user_id, distance, race_mi, race_name, race_date, start_date, weeks, run_days, long_day,
                                 style, level, base_from, base_runs, base_long_mi, easy_pace_s, goal_pace_s, rest_hr, max_hr, club_id)
  values (me, p_plan ->> 'distance', (p_plan ->> 'race_mi')::numeric, nullif(left(trim(p_plan ->> 'race_name'), 60), ''),
          (p_plan ->> 'race_date')::date, sd, wks,
          array(select jsonb_array_elements_text(p_plan -> 'run_days')::int), (p_plan ->> 'long_day')::int,
          coalesce(p_plan ->> 'style', 'run'), coalesce(p_plan ->> 'level', 'some'), coalesce(p_plan ->> 'base_from', 'manual'),
          (p_plan ->> 'base_runs')::numeric, (p_plan ->> 'base_long_mi')::numeric,
          (p_plan ->> 'easy_pace_s')::int, (p_plan ->> 'goal_pace_s')::int,
          (p_plan ->> 'rest_hr')::int, (p_plan ->> 'max_hr')::int, club)
  returning id into pid;

  insert into public.race_plan_workouts (plan_id, day, week, kind, title, miles, steps, target)
  select pid, (e ->> 'day')::date, ((e ->> 'day')::date - sd) / 7 + 1, e ->> 'kind', left(e ->> 'title', 80),
         least(greatest(coalesce((e ->> 'miles')::numeric, 0), 0), 100),
         coalesce(e -> 'steps', '[]'), coalesce(e -> 'target', '{}')
  from jsonb_array_elements(p_workouts) e;

  insert into public.race_plan_notes (user_id, action, n) values (me, 'setup', 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_create(jsonb, jsonb) from public, anon;
grant execute on function public.race_plan_create(jsonb, jsonb) to authenticated;

-- Pause (sick, away) and back. A plan without a race day moves on by the
-- whole weeks it was paused; with one, the days it was paused are let go.
create or replace function public.race_plan_pause(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  p public.race_plans;
  from_day date;
  shift int;
begin
  select * into p from public.race_plans where user_id = me and status in ('active', 'paused') for update;
  if p.id is null then raise exception 'No plan to pause.'; end if;
  if p_on and p.status = 'active' then
    update public.race_plans set status = 'paused', paused_at = now() where id = p.id;
  elsif not p_on and p.status = 'paused' then
    from_day := (p.paused_at at time zone public.workout_log_tz(me))::date;
    shift := ((public.race_today(me) - from_day) / 7) * 7;
    if p.race_date is null and shift > 0 then
      -- Later days first, so no two land on one day.
      update public.race_plan_workouts set day = day + shift, week = week + shift / 7
        where plan_id = p.id and done_at is null and day >= from_day;
      update public.race_plans set weeks = least(weeks + shift / 7, 30) where id = p.id;
    else
      update public.race_plan_workouts set missed = true
        where plan_id = p.id and done_at is null and kind <> 'race' and day >= from_day and day < public.race_today(me);
    end if;
    update public.race_plans set status = 'active', paused_at = null where id = p.id;
  end if;
  insert into public.race_plan_notes (user_id, action, n) values (me, case when p_on then 'pause' else 'resume' end, 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_pause(boolean) from public, anon;
grant execute on function public.race_plan_pause(boolean) to authenticated;

create or replace function public.race_plan_end()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  update public.race_plans set status = 'abandoned', ended_at = now()
    where user_id = me and status in ('active', 'paused');
  insert into public.race_plan_notes (user_id, action, n) values (me, 'end', 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
  return jsonb_build_object('enabled', true, 'plan', null);
end;
$$;
revoke execute on function public.race_plan_end() from public, anon;
grant execute on function public.race_plan_end() to authenticated;

-- Done without Health (Steve: "if they aren't using Health, allow for manual
-- input"): a run typed in ticks its day, at a believable pace (4:00 a mile or
-- slower). Undo with p_done false.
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

create or replace function public.note_race_plan(p_action text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.race_plan_notes (user_id, action, n) values (auth.uid(), p_action, 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
exception when check_violation then
  return;
end;
$$;
revoke execute on function public.note_race_plan(text) from public, anon;
grant execute on function public.note_race_plan(text) to authenticated;

create or replace function public.admin_set_race_config(p_enabled boolean, p_week_bones int, p_finish_bones int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.race_config
    set enabled = coalesce(p_enabled, enabled), week_bones = coalesce(p_week_bones, week_bones),
        finish_bones = coalesce(p_finish_bones, finish_bones), updated_at = now();
  return public.admin_race_plans_overview();
end;
$$;

create or replace function public.admin_race_plans_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with pl as (
      select p.* from public.race_plans p where not public.is_test_account(p.user_id)
    ), wk as (
      select w.*, p.status from public.race_plan_workouts w join pl p on p.id = w.plan_id
    )
    select jsonb_build_object(
      'config', (select to_jsonb(c) - 'id' from public.race_config c),
      'people', (select count(distinct user_id) from pl),
      'plans', (select count(*) from pl),
      'live', (select count(*) from pl where status in ('active', 'paused')),
      'paused', (select count(*) from pl where status = 'paused'),
      'finished', (select count(*) from pl where status = 'done'),
      'ended', (select count(*) from pl where status = 'abandoned'),
      'from_health', (select count(*) from pl where base_from = 'health'),
      'by_distance', coalesce((select jsonb_object_agg(distance, n) from (select distance, count(*) n from pl group by 1) x), '{}'),
      'by_style', coalesce((select jsonb_object_agg(style, n) from (select style, count(*) n from pl group by 1) x), '{}'),
      'workouts_done', (select count(*) from wk where done_at is not null),
      'workouts_missed', (select count(*) from wk where missed),
      'moved', (select count(*) from wk where moved_from is not null),
      'done_by', coalesce((select jsonb_object_agg(src, n) from (
          select case when done_source = 'hand' then 'hand' when done_source = 'strength' then 'strength'
                      when done_source like 'hound:%' then 'hound' else 'watch' end src, count(*) n
          from wk where done_at is not null group by 1) x), '{}'),
      'weeks_paid', (select count(*) from public.race_plan_weeks_paid wp join pl on pl.id = wp.plan_id),
      'bones', (select coalesce(sum(bones), 0) from pl),
      'groups', (select count(*) from public.clubs c where c.race_group is not null and c.removed_at is null),
      'in_groups', (select count(*) from pl where club_id is not null),
      'notes', coalesce((select jsonb_object_agg(action, jsonb_build_object('people', people, 'times', times)) from (
          select n.action, count(*) people, sum(n.n) times from public.race_plan_notes n
          where not public.is_test_account(n.user_id) group by 1) x), '{}'),
      'recent', coalesce((select jsonb_agg(r) from (
          select pr.name as name, p.distance, p.race_name, p.race_date, p.weeks, p.status, p.created_at,
                 (select count(*) from public.race_plan_workouts w where w.plan_id = p.id and w.done_at is not null) as done,
                 (select count(*) from public.race_plan_workouts w where w.plan_id = p.id) as total,
                 p.finish_s
          from pl p join public.profiles pr on pr.id = p.user_id
          order by p.created_at desc limit 12) r), '[]')
    )
  );
end;
$$;
revoke execute on function public.admin_race_plans_overview() from public, anon;
grant execute on function public.admin_race_plans_overview() to authenticated;
revoke execute on function public.admin_set_race_config(boolean, int, int) from public, anon;
grant execute on function public.admin_set_race_config(boolean, int, int) to authenticated;

-- ── Race groups in clubs ──

-- A club's owner or organizer makes it a race group (a distance, 'any', or
-- null to stop).
create or replace function public.set_club_race_group(p_club uuid, p_group text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = auth.uid() and m.role in ('owner', 'organizer'))
     and not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Only the club''s organizers can do that.';
  end if;
  update public.clubs set race_group = nullif(p_group, '') where id = p_club;
end;
$$;
revoke execute on function public.set_club_race_group(uuid, text) from public, anon;
grant execute on function public.set_club_race_group(uuid, text) to authenticated;

-- Put my plan with a club's group (or take it out, null).
create or replace function public.race_plan_set_club(p_club uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if p_club is not null and not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  update public.race_plans set club_id = p_club where user_id = me and status in ('active', 'paused');
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_set_club(uuid) from public, anon;
grant execute on function public.race_plan_set_club(uuid) to authenticated;

-- The club's race group, for its members: everyone training with it (a live
-- plan, or one finished in the last 30 days), their week and last run.
create or replace function public.club_race_group(p_club uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
    return null;
  end if;
  return jsonb_build_object(
    'race_group', (select race_group from public.clubs where id = p_club),
    'mine', (select p.id from public.race_plans p where p.user_id = me and p.status in ('active', 'paused')),
    'mine_here', exists (select 1 from public.race_plans p where p.user_id = me and p.status in ('active', 'paused') and p.club_id = p_club),
    'people', coalesce((select jsonb_agg(x order by x.done desc, x.name) from (
      select pr.id as user_id, pr.name, pr.initials, p.distance, p.race_mi, p.race_name, p.race_date, p.weeks, p.status, p.finish_s, p.finish_mi,
             least(greatest((public.race_today(p.user_id) - p.start_date) / 7 + 1, 1), p.weeks) as week,
             (select coalesce(sum(w.miles), 0) from public.race_plan_workouts w where w.plan_id = p.id
                and w.week = least(greatest((public.race_today(p.user_id) - p.start_date) / 7 + 1, 1), p.weeks) and w.kind <> 'strength') as week_mi,
             (select coalesce(sum(coalesce(w.done_mi, w.miles)), 0) from public.race_plan_workouts w where w.plan_id = p.id and w.done_at is not null
                and w.week = least(greatest((public.race_today(p.user_id) - p.start_date) / 7 + 1, 1), p.weeks) and w.kind <> 'strength') as week_done_mi,
             (select count(*) from public.race_plan_workouts w where w.plan_id = p.id and w.done_at is not null) as done,
             (select max(w.done_on) from public.race_plan_workouts w where w.plan_id = p.id and w.kind <> 'strength' and w.done_at is not null) as last_run_on,
             (select max(w.done_mi) from public.race_plan_workouts w where w.plan_id = p.id and w.kind = 'long' and w.done_at is not null) as longest_mi,
             p.user_id = me as is_me
      from public.race_plans p
      join public.profiles pr on pr.id = p.user_id
      join public.club_members m on m.club_id = p_club and m.user_id = p.user_id
      where p.club_id = p_club and (p.status in ('active', 'paused') or (p.status = 'done' and p.finished_at > now() - interval '30 days'))
    ) x), '[]')
  );
end;
$$;
revoke execute on function public.club_race_group(uuid) from public, anon;
grant execute on function public.club_race_group(uuid) to authenticated;

-- ── The welcome wizard's five boxes (Dec 2026) ──
-- Steve: "I want a 5 choice list ... and also add Train for a race". The app
-- saves Steps & workouts as the four it replaced (steps, workouts,
-- activities, strength), so these only learn 'race': saved, and counted on
-- Admin → What people use Hound for (tried: made a plan; now: one live).

create or replace function public.save_hound_uses(p_uses text[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  allowed constant text[] := array[
    'steps', 'fasting', 'workouts', 'activities', 'strength', 'water', 'friends',
    -- 0315.
    'breathless',
    -- 0404: Train for a race.
    'race',
    -- Before 0272.
    'cardio', 'habits', 'other'
  ];
  cleaned text[];
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select coalesce(array_agg(distinct u order by u), '{}') into cleaned
    from unnest(coalesce(p_uses, '{}')) u
    where u = any (allowed);
  update public.profiles p set hound_uses = cleaned where p.id = caller;
end;
$$;
revoke execute on function public.save_hound_uses(text[]) from public, anon;
grant execute on function public.save_hound_uses(text[]) to authenticated;

create or replace function public.admin_uses_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
  since timestamptz := now() - interval '7 days';
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;

  with ticked as (
    select p.id, u
    from public.profiles p, unnest(p.hound_uses) u
    where u in ('steps', 'fasting', 'workouts', 'activities', 'strength', 'water', 'friends', 'breathless', 'race')
  ),
  scored as (
    select t.u,
      t.id,
      case t.u
        when 'steps' then exists (select 1 from public.daily_step_totals d where d.user_id = t.id and d.steps > 0)
        when 'fasting' then exists (select 1 from public.fasts f where f.user_id = t.id)
        when 'workouts' then exists (select 1 from public.workout_history w where w.user_id = t.id and w.source not in ('manual', 'hound'))
        when 'activities' then exists (select 1 from public.workout_history w where w.user_id = t.id and w.source in ('manual', 'hound'))
        when 'strength' then exists (select 1 from public.move_sessions s where s.user_id = t.id and s.finished_at is not null and not s.cancelled)
        when 'water' then exists (select 1 from public.water_log l where l.user_id = t.id)
        when 'friends' then exists (select 1 from public.challenge_participants c where c.user_id = t.id)
        when 'breathless' then exists (select 1 from public.breathless_days b where b.user_id = t.id and b.minutes > 0)
        when 'race' then exists (select 1 from public.race_plans r where r.user_id = t.id)
      end as tried,
      case t.u
        when 'steps' then exists (select 1 from public.daily_step_totals d where d.user_id = t.id and d.steps > 0 and d.day >= (since)::date)
        when 'fasting' then exists (select 1 from public.fasts f where f.user_id = t.id and f.started_at >= since)
        when 'workouts' then exists (select 1 from public.workout_history w where w.user_id = t.id and w.source not in ('manual', 'hound') and w.occurred_at >= since)
        when 'activities' then exists (select 1 from public.workout_history w where w.user_id = t.id and w.source in ('manual', 'hound') and w.occurred_at >= since)
        when 'strength' then exists (select 1 from public.move_sessions s where s.user_id = t.id and s.finished_at >= since and not s.cancelled)
        when 'water' then exists (select 1 from public.water_log l where l.user_id = t.id and l.logged_at >= since)
        when 'friends' then exists (
          select 1 from public.challenge_participants c join public.challenges ch on ch.id = c.challenge_id
          where c.user_id = t.id and ch.ends_at >= now() and ch.starts_at <= now())
        when 'breathless' then exists (select 1 from public.breathless_days b where b.user_id = t.id and b.minutes > 0 and b.day >= (since)::date)
        when 'race' then exists (select 1 from public.race_plans r where r.user_id = t.id and r.status in ('active', 'paused'))
      end as now_
    from ticked t
  )
  select jsonb_build_object(
    'answered', (select count(*) from public.profiles p where cardinality(p.hound_uses) > 0),
    'answered_30d', (select count(*) from public.profiles p where cardinality(p.hound_uses) > 0 and p.created_at >= now() - interval '30 days'),
    'new_30d', (select count(*) from public.profiles p where p.created_at >= now() - interval '30 days'),
    'uses', coalesce((
      select jsonb_object_agg(u, jsonb_build_object('ticked', n, 'tried', tried, 'now', now_n))
      from (
        select u, count(*) as n, count(*) filter (where tried) as tried, count(*) filter (where now_) as now_n
        from scored group by u
      ) g
    ), '{}'::jsonb),
    'fasting_tile_waiting', (
      select count(*) from ticked t
      where t.u = 'fasting'
        and not exists (select 1 from public.fasts f where f.user_id = t.id)
        and not exists (select 1 from public.fasting_profiles fp where fp.user_id = t.id and fp.age = 'under')
    )
  ) into result;
  return result;
end;
$$;
revoke execute on function public.admin_uses_overview() from public, anon;
grant execute on function public.admin_uses_overview() to authenticated;
