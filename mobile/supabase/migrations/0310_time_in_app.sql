-- 0310: how long people spend in Hound, and where (Steve, Dec 2026: "is
-- there a way for us to record or keep track of how long a user is within
-- the app?", with time per tab).
--
-- The phone times each visit: from Hound coming to the front until it
-- goes to the background (usage/timeInApp.ts). Visits under 3 seconds are
-- dropped and long ones capped at 30 minutes, so a phone left open on the
-- table isn't hours. Each visit splits its seconds by where they were
-- spent: a tab (Today, Challenges, Clubs, Friends, You) or a screen
-- opened over them (Fasting, a game, a challenge's page...), by the
-- screen's route name. The phone keeps them and sends them in a batch the
-- next time Hound comes to the front (record_app_visits), so nothing is
-- sent mid-visit and it works offline.
--
--   app_visits     each visit, kept 90 days (for visit lengths)
--   app_time_days  a person's day: seconds, visits and seconds by area,
--                  on their own calendar day; kept for good
--
-- Admin: admin_time_in_app_overview() (Admin → Overview → Status → Time in
-- Hound) and admin_time_in_app_person(p_user) (a person's page). Only
-- admins read either table.
--
-- Run this once, after 0309, in the SQL Editor.

create table if not exists public.app_visits (
  id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  started_at timestamptz not null,
  secs integer not null check (secs between 3 and 1800),
  parts jsonb not null default '{}'::jsonb,
  platform text check (platform in ('ios', 'android', 'web')),
  created_at timestamptz not null default now()
);
create index if not exists app_visits_started on public.app_visits (started_at);
create index if not exists app_visits_user_started on public.app_visits (user_id, started_at desc);
alter table public.app_visits enable row level security;
revoke all on public.app_visits from anon, authenticated;

create table if not exists public.app_time_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  secs integer not null default 0,
  visits integer not null default 0,
  parts jsonb not null default '{}'::jsonb,
  primary key (user_id, day)
);
create index if not exists app_time_days_day on public.app_time_days (day);
alter table public.app_time_days enable row level security;
revoke all on public.app_time_days from anon, authenticated;

-- Two {area: seconds} objects added together.
create or replace function public.jsonb_add_ints(a jsonb, b jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_object_agg(k, s), '{}'::jsonb)
  from (
    select x.key as k, sum(x.value::numeric)::int as s
    from (select * from jsonb_each_text(coalesce(a, '{}'::jsonb)) union all select * from jsonb_each_text(coalesce(b, '{}'::jsonb))) x
    group by x.key
  ) t;
$$;
revoke execute on function public.jsonb_add_ints(jsonb, jsonb) from public, anon, authenticated;

-- The phone's batch: [{id, at, secs, parts: {area: secs}, platform}].
-- Each visit is taken once (by its id); returns how many were new.
create or replace function public.record_app_visits(p_visits jsonb)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  tz text;
  e jsonb;
  v_id uuid;
  v_at timestamptz;
  v_secs int;
  v_parts jsonb;
  v_platform text;
  part record;
  total int;
  added int := 0;
  inserted int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_visits is null or jsonb_typeof(p_visits) <> 'array' then
    return 0;
  end if;
  tz := coalesce((select p.time_zone from public.profiles p where p.id = me), 'America/New_York');
  for e in select * from jsonb_array_elements(p_visits) limit 200 loop
    begin
      v_id := (e ->> 'id')::uuid;
      v_at := (e ->> 'at')::timestamptz;
      v_secs := round((e ->> 'secs')::numeric);
    exception when others then
      continue;
    end;
    if v_id is null or v_at is null or v_secs is null or v_secs not between 3 and 1800
       or v_at < now() - interval '14 days' or v_at > now() + interval '5 minutes' then
      continue;
    end if;
    -- Areas: up to 30, short names, whole seconds, adding up to the visit.
    v_parts := '{}'::jsonb;
    total := 0;
    if jsonb_typeof(e -> 'parts') = 'object' then
      for part in select * from jsonb_each(e -> 'parts') limit 30 loop
        if length(part.key) between 1 and 40 and jsonb_typeof(part.value) = 'number' and (part.value)::text::numeric >= 0 then
          v_parts := v_parts || jsonb_build_object(part.key, round((part.value)::text::numeric)::int);
          total := total + round((part.value)::text::numeric)::int;
        end if;
      end loop;
    end if;
    if total > v_secs + 2 then
      v_parts := '{}'::jsonb;
    end if;
    v_platform := case when e ->> 'platform' in ('ios', 'android', 'web') then e ->> 'platform' end;

    insert into public.app_visits (id, user_id, started_at, secs, parts, platform)
      values (v_id, me, v_at, v_secs, v_parts, v_platform)
      on conflict (id) do nothing;
    get diagnostics inserted = row_count;
    if inserted = 0 then
      continue;
    end if;
    added := added + 1;
    insert into public.app_time_days as d (user_id, day, secs, visits, parts)
      values (me, (v_at at time zone tz)::date, v_secs, 1, v_parts)
      on conflict (user_id, day) do update
        set secs = d.secs + excluded.secs, visits = d.visits + 1, parts = public.jsonb_add_ints(d.parts, excluded.parts);
  end loop;
  -- Visits past 90 days go; their days stay.
  delete from public.app_visits x where x.user_id = me and x.started_at < now() - interval '90 days';
  return added;
end;
$$;
revoke execute on function public.record_app_visits(jsonb) from public, anon;
grant execute on function public.record_app_visits(jsonb) to authenticated;

create or replace function public.admin_time_in_app_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  today date := current_date;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    -- The last 14 days: people with any time, and the minutes each, on average.
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', g::date,
        'people', (select count(*) from public.app_time_days d where d.day = g::date and d.secs > 0),
        'avg_secs', (select coalesce(round(avg(d.secs)), 0) from public.app_time_days d where d.day = g::date and d.secs > 0)) order by g)
      from generate_series(today - 13, today, interval '1 day') g),
    -- The last 7 days.
    'people_7d', (select count(distinct d.user_id) from public.app_time_days d where d.day > today - 7 and d.secs > 0),
    'avg_day_secs_7d', (select coalesce(round(avg(d.secs)), 0) from public.app_time_days d where d.day > today - 7 and d.secs > 0),
    'visits_per_day_7d', (select coalesce(round(avg(d.visits)::numeric, 1), 0) from public.app_time_days d where d.day > today - 7 and d.secs > 0),
    'median_visit_secs_7d', (select coalesce(round(percentile_cont(0.5) within group (order by v.secs)), 0) from public.app_visits v where v.started_at > now() - interval '7 days'),
    'avg_visit_secs_7d', (select coalesce(round(avg(v.secs)), 0) from public.app_visits v where v.started_at > now() - interval '7 days'),
    -- Where the time went: seconds by area, most first.
    'areas_7d', (
      select coalesce(jsonb_agg(jsonb_build_object('area', a.k, 'secs', a.s) order by a.s desc), '[]'::jsonb)
      from (
        select x.key as k, sum(x.value::numeric)::bigint as s
        from public.app_time_days d, jsonb_each_text(d.parts) x
        where d.day > today - 7
        group by x.key
      ) a),
    -- Who spent the most this week.
    'top_7d', (
      select coalesce(jsonb_agg(t order by t.secs desc), '[]'::jsonb)
      from (
        select d.user_id as id,
          case when p.use_username and p.username is not null then p.username else p.name end as name,
          sum(d.secs)::int as secs, count(*) filter (where d.secs > 0)::int as days
        from public.app_time_days d join public.profiles p on p.id = d.user_id
        where d.day > today - 7
        group by d.user_id, p.use_username, p.username, p.name
        order by sum(d.secs) desc
        limit 10
      ) t),
    -- Members in their first week against everyone else (minutes on a day they opened Hound).
    'new_avg_day_secs_7d', (
      select coalesce(round(avg(d.secs)), 0) from public.app_time_days d join public.profiles p on p.id = d.user_id
      where d.day > today - 7 and d.secs > 0 and d.day < (p.created_at at time zone 'UTC')::date + 7),
    'rest_avg_day_secs_7d', (
      select coalesce(round(avg(d.secs)), 0) from public.app_time_days d join public.profiles p on p.id = d.user_id
      where d.day > today - 7 and d.secs > 0 and d.day >= (p.created_at at time zone 'UTC')::date + 7),
    'people_ever', (select count(distinct d.user_id) from public.app_time_days d));
end;
$$;
revoke execute on function public.admin_time_in_app_overview() from public, anon;
grant execute on function public.admin_time_in_app_overview() to authenticated;

-- A person's last 30 days, for their page on Admin.
create or replace function public.admin_time_in_app_person(p_user uuid, p_days int default 30)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  today date;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(p_user);
  return jsonb_build_object(
    'days', (
      select jsonb_agg(jsonb_build_object('day', g::date, 'secs', coalesce(d.secs, 0), 'visits', coalesce(d.visits, 0)) order by g)
      from generate_series(today - (greatest(1, least(90, coalesce(p_days, 30))) - 1), today, interval '1 day') g
      left join public.app_time_days d on d.user_id = p_user and d.day = g::date),
    'areas', (
      select coalesce(jsonb_agg(jsonb_build_object('area', a.k, 'secs', a.s) order by a.s desc), '[]'::jsonb)
      from (
        select x.key as k, sum(x.value::numeric)::bigint as s
        from public.app_time_days d, jsonb_each_text(d.parts) x
        where d.user_id = p_user and d.day > today - greatest(1, least(90, coalesce(p_days, 30)))
        group by x.key
      ) a));
end;
$$;
revoke execute on function public.admin_time_in_app_person(uuid, int) from public, anon;
grant execute on function public.admin_time_in_app_person(uuid, int) to authenticated;
