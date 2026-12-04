-- Hound: Breathless minutes (Steve, Dec 2026: "when you're at a six or
-- seven, breathless, you need 10 minutes of breathless workout minutes a
-- day; that's better than 10,000 steps. Is there a way for your app to
-- track that?"). Mock-up: claude.ai/artifact/XGCRUATvoAsk5hiAYNgFq6,
-- version B (a bar under Your day's rings, like water).
--
-- A breathless minute is a minute your heart rate is in your hard zone:
-- 75% of your max or more, about a 6 or 7 out of 10, where talking gets
-- hard. Workouts or not, all day. The phone counts them from Health's
-- heart rate (an Apple Watch, WHOOP, Garmin... writing to Apple Health;
-- Android from 1.3.0, which declares Health Connect's heart rate) and
-- sends each day here, so Admin can count them and games can read them.
-- Your max comes from your watch (a high day's highest heart rate in the
-- last 90 days) or from your age (220 minus it).
--
--   breathless_prefs   on or off, the daily goal (10), how the max is
--                      worked out, the age if given, the max last used
--   breathless_days    a person's day: the minutes, the zone and max used,
--                      and when (the stretches, for the day's list)
--   my_breathless, set_breathless, record_breathless
--   admin_breathless_overview (Admin → Overview → Fitness)
--   'breathless' joins the welcome wizard's uses (save_hound_uses,
--   admin_uses_overview).
--
-- Run this once, after 0314, in the SQL Editor.

create table if not exists public.breathless_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  enabled boolean not null default true,
  goal integer not null default 10 check (goal between 1 and 120),
  max_mode text not null default 'watch' check (max_mode in ('watch', 'age')),
  age integer check (age between 13 and 100),
  max_bpm integer check (max_bpm between 120 and 230),
  turned_on_at timestamptz,
  turned_off_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.breathless_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  minutes integer not null check (minutes between 0 and 1440),
  zone_bpm integer check (zone_bpm between 80 and 230),
  max_bpm integer check (max_bpm between 120 and 230),
  -- When: [{"start": "06:42", "min": 5}, ...], local times.
  stretches jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists breathless_days_day on public.breathless_days (day desc);

alter table public.breathless_prefs enable row level security;
alter table public.breathless_days enable row level security;
revoke all on public.breathless_prefs, public.breathless_days from anon;
revoke insert, update, delete on public.breathless_prefs, public.breathless_days from authenticated;
drop policy if exists "People see their own breathless settings" on public.breathless_prefs;
create policy "People see their own breathless settings" on public.breathless_prefs for select to authenticated using (user_id = auth.uid());
drop policy if exists "People see their own breathless days" on public.breathless_days;
create policy "People see their own breathless days" on public.breathless_days for select to authenticated using (user_id = auth.uid());


-- ── What the app does ──

-- Your settings (null: never set up) and your last 7 days to p_today.
create or replace function public.my_breathless(p_today date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date := coalesce(p_today, (now() at time zone coalesce((select p.time_zone from public.profiles p where p.id = auth.uid()), 'UTC'))::date);
  p public.breathless_prefs%rowtype;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into p from public.breathless_prefs where user_id = me;
  return jsonb_build_object(
    'prefs', case when p.user_id is null then null else jsonb_build_object(
      'enabled', p.enabled, 'goal', p.goal, 'max_mode', p.max_mode, 'age', p.age, 'max_bpm', p.max_bpm) end,
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'minutes', d.minutes, 'zone_bpm', d.zone_bpm, 'stretches', d.stretches) order by d.day)
      from public.breathless_days d where d.user_id = me and d.day between today - 6 and today), '[]'::jsonb));
end;
$$;
revoke execute on function public.my_breathless(date) from public, anon;
grant execute on function public.my_breathless(date) to authenticated;

-- Turn it on or off, and change the goal or how the max is worked out
-- (null leaves a setting as it is).
create or replace function public.set_breathless(p_enabled boolean, p_goal int default null, p_max_mode text default null, p_age int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_goal is not null and (p_goal < 1 or p_goal > 120) then
    raise exception 'A goal is 1 to 120 minutes a day.';
  end if;
  if p_max_mode is not null and p_max_mode not in ('watch', 'age') then
    raise exception 'Your max comes from your watch or your age.';
  end if;
  if p_age is not null and (p_age < 13 or p_age > 100) then
    raise exception 'An age from 13 to 100.';
  end if;
  insert into public.breathless_prefs (user_id, enabled, goal, max_mode, age, turned_on_at, turned_off_at)
    values (me, coalesce(p_enabled, true), coalesce(p_goal, 10), coalesce(p_max_mode, 'watch'), p_age,
            case when coalesce(p_enabled, true) then now() end, case when p_enabled is false then now() end)
  on conflict (user_id) do update set
    enabled = coalesce(p_enabled, public.breathless_prefs.enabled),
    goal = coalesce(p_goal, public.breathless_prefs.goal),
    max_mode = coalesce(p_max_mode, public.breathless_prefs.max_mode),
    age = coalesce(p_age, public.breathless_prefs.age),
    turned_on_at = case when p_enabled and not public.breathless_prefs.enabled then now() else public.breathless_prefs.turned_on_at end,
    turned_off_at = case when p_enabled is false and public.breathless_prefs.enabled then now() else public.breathless_prefs.turned_off_at end,
    updated_at = now();
  return public.my_breathless(null);
end;
$$;
revoke execute on function public.set_breathless(boolean, int, text, int) from public, anon;
grant execute on function public.set_breathless(boolean, int, text, int) to authenticated;

-- The phone's count for recent days: [{day, minutes, zone, max, stretches}].
-- The last 8 days only (a day keeps changing until it's over, and the
-- phone sends yesterday again to finish it).
create or replace function public.record_breathless(p_days jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone coalesce((select p.time_zone from public.profiles p where p.id = auth.uid()), 'UTC'))::date;
  d jsonb;
  v_day date;
  v_zone int;
  v_max int;
  v_max_day date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days) > 8 then
    raise exception 'Up to 8 days at a time.';
  end if;
  for d in select x from jsonb_array_elements(p_days) x loop
    v_day := (d ->> 'day')::date;
    -- A day around today in any time zone: the phone's own date.
    continue when v_day < today - 8 or v_day > today + 1;
    v_zone := (d ->> 'zone')::int;
    if v_zone is not null and v_zone not between 81 and 230 then
      v_zone := null;
    end if;
    insert into public.breathless_days (user_id, day, minutes, zone_bpm, max_bpm, stretches, updated_at)
      -- No heart rate (no zone): no minutes.
      values (me, v_day, case when v_zone is null then 0 else greatest(0, least(1440, coalesce((d ->> 'minutes')::int, 0))) end,
              v_zone,
              nullif(greatest(120, least(230, coalesce((d ->> 'max')::int, 0))), 120),
              case when jsonb_typeof(d -> 'stretches') = 'array' and jsonb_array_length(d -> 'stretches') <= 50 then d -> 'stretches' else '[]'::jsonb end,
              now())
    on conflict (user_id, day) do update set
      minutes = excluded.minutes, zone_bpm = excluded.zone_bpm, max_bpm = excluded.max_bpm,
      stretches = excluded.stretches, updated_at = now();
    -- The newest day's max is the one to keep.
    if (d ->> 'max')::int between 120 and 230 and (v_max_day is null or v_day >= v_max_day) then
      v_max := (d ->> 'max')::int;
      v_max_day := v_day;
    end if;
  end loop;
  if v_max is not null then
    update public.breathless_prefs set max_bpm = v_max where user_id = me;
  end if;
end;
$$;
revoke execute on function public.record_breathless(jsonb) from public, anon;
grant execute on function public.record_breathless(jsonb) to authenticated;


-- ── Admin → Overview → Fitness → Breathless minutes ──

create or replace function public.admin_breathless_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - 7;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'on', (select count(*) from public.breathless_prefs p where p.enabled),
    'off', (select count(*) from public.breathless_prefs p where not p.enabled),
    'ever_on', (select count(*) from public.breathless_prefs p where p.turned_on_at is not null),
    'by_age', (select count(*) from public.breathless_prefs p where p.enabled and p.max_mode = 'age'),
    -- People whose phone sent a day with heart rate this week.
    'with_data_7d', (select count(distinct d.user_id) from public.breathless_days d where d.day >= since and d.zone_bpm is not null),
    'any_minutes_7d', (select count(distinct d.user_id) from public.breathless_days d where d.day >= since and d.minutes > 0),
    'days_7d', (select count(*) from public.breathless_days d where d.day >= since and d.zone_bpm is not null),
    'days_at_goal_7d', (select count(*) from public.breathless_days d
                          join public.breathless_prefs p on p.user_id = d.user_id
                        where d.day >= since and d.minutes >= p.goal),
    'people_at_goal_7d', (select count(distinct d.user_id) from public.breathless_days d
                            join public.breathless_prefs p on p.user_id = d.user_id
                          where d.day >= since and d.minutes >= p.goal),
    'avg_minutes_7d', (select round(avg(d.minutes), 1) from public.breathless_days d where d.day >= since and d.zone_bpm is not null),
    'median_zone_7d', (select percentile_cont(0.5) within group (order by d.zone_bpm) from public.breathless_days d
                       where d.day >= since and d.zone_bpm is not null));
end;
$$;
revoke execute on function public.admin_breathless_overview() from public, anon;
grant execute on function public.admin_breathless_overview() to authenticated;


-- ── The welcome wizard's uses: Breathless minutes ──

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
    where u in ('steps', 'fasting', 'workouts', 'activities', 'strength', 'water', 'friends', 'breathless')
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

-- Today's taps: the Breathless row in Your day ('breathless'), counted with
-- the others (Admin → Overview → Status → Customize Today).
create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;

revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;
