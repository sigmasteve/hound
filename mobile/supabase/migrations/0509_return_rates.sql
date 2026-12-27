-- 0509: day 1, 7 and 30 return rates on Admin (Steve, Dec 2026: "start
-- building day 1, 7 and 30 numbers", from Roshan's plan, so the Jan 1 group
-- is measured from the start). Admin only: nothing new for people using Hound.
--
-- Of the people who joined on a day, how many opened Hound again exactly 1, 7
-- and 30 days later, each on their own calendar day (profiles.time_zone). An
-- open is what Admin → Engagement counts (0445's engagement_opens): a Time in
-- Hound visit (0310), a daily bonus (0070) or profiles.last_active_at's day,
-- here with no 75-day limit. Time in Hound's visits are the full record; before
-- they began only the daily bonus marks an open, so the oldest weeks may read
-- low (`since` says when visits began). A day counts once it's over for the
-- admin: someone who joined yesterday has no day 1 yet.
--
-- Left out: test accounts, the default friend and accounts made in the hound
-- game (game.players.made_here, 0486), which never had Hound to open.
--
--   retention_opens()                     every open, all time (private)
--   admin_return_rates()                  the last 90 days' joiners, all time,
--                                         by join week (12) and day (14)
--   admin_return_people(p_from, p_to)     who joined in those days and which
--                                         days they came back
--
-- Run this once, after 0508, in the SQL Editor.

create or replace function public.retention_opens()
returns table (user_id uuid, day date)
language sql
stable
security definer
set search_path = public
as $$
  with members as (
    select p.id, p.last_active_at, coalesce(p.time_zone, 'America/New_York') as tz
    from public.profiles p
    where not coalesce(p.is_default_friend, false) and not p.is_test
  )
  select t.user_id, t.day
  from public.app_time_days t
  join members m on m.id = t.user_id
  where t.secs > 0
  union
  select a.user_id, (a.created_at at time zone m.tz)::date
  from public.activity_events a
  join members m on m.id = a.user_id
  where a.kind = 'daily_bonus'
  union
  select m.id, (m.last_active_at at time zone m.tz)::date
  from members m
  where m.last_active_at is not null;
$$;
revoke execute on function public.retention_opens() from public, anon, authenticated;

-- Each counted person with the day they joined and whether they came back on
-- day 1, 7 and 30 (null while that day isn't over yet).
create or replace function public.retention_people(p_today date)
returns table (user_id uuid, joined_on date, d1 boolean, d7 boolean, d30 boolean, last_open date)
language sql
stable
security definer
set search_path = public
as $$
  with members as (
    select p.id, (p.created_at at time zone coalesce(p.time_zone, 'America/New_York'))::date as joined_on
    from public.profiles p
    where not coalesce(p.is_default_friend, false) and not p.is_test
      and not exists (select 1 from game.players g where g.user_id = p.id and g.made_here)
  ),
  opens as (
    select o.user_id, o.day from public.retention_opens() o
  )
  select m.id, m.joined_on,
    case when m.joined_on + 1 < p_today then exists (select 1 from opens o where o.user_id = m.id and o.day = m.joined_on + 1) end,
    case when m.joined_on + 7 < p_today then exists (select 1 from opens o where o.user_id = m.id and o.day = m.joined_on + 7) end,
    case when m.joined_on + 30 < p_today then exists (select 1 from opens o where o.user_id = m.id and o.day = m.joined_on + 30) end,
    (select max(o.day) from opens o where o.user_id = m.id)
  from members m;
$$;
revoke execute on function public.retention_people(date) from public, anon, authenticated;

-- { back, of } for a set of rows' day-N answers.
create or replace function public.retention_rate(p_rows boolean[])
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object(
    'back', (select count(*) from unnest(p_rows) r where r),
    'of', (select count(*) from unnest(p_rows) r where r is not null)
  );
$$;
revoke execute on function public.retention_rate(boolean[]) from public, anon, authenticated;

create or replace function public.admin_return_rates()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today date;
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(auth.uid());

  with _ret as materialized (
    select * from public.retention_people(today)
  )
  select jsonb_build_object(
    'today', today,
    'since', (select min(t.day) from public.app_time_days t),
    'first_joined', (select min(joined_on) from _ret),
    'recent', jsonb_build_object(
      'joined', (select count(*) from _ret where joined_on > today - 90),
      'd1', (select public.retention_rate(array_agg(d1)) from _ret where joined_on > today - 90),
      'd7', (select public.retention_rate(array_agg(d7)) from _ret where joined_on > today - 90),
      'd30', (select public.retention_rate(array_agg(d30)) from _ret where joined_on > today - 90)
    ),
    'all', jsonb_build_object(
      'joined', (select count(*) from _ret),
      'd1', (select public.retention_rate(array_agg(d1)) from _ret),
      'd7', (select public.retention_rate(array_agg(d7)) from _ret),
      'd30', (select public.retention_rate(array_agg(d30)) from _ret)
    ),
    -- Monday weeks, newest first.
    'weeks', (
      select coalesce(jsonb_agg(w order by w ->> 'from' desc), '[]'::jsonb)
      from (
        select jsonb_build_object(
          'from', wk, 'to', least(wk + 6, today),
          'joined', count(*),
          'd1', public.retention_rate(array_agg(d1)),
          'd7', public.retention_rate(array_agg(d7)),
          'd30', public.retention_rate(array_agg(d30))
        ) as w
        from (
          select r.*, date_trunc('week', r.joined_on)::date as wk from _ret r
          where r.joined_on >= date_trunc('week', today)::date - 7 * 11
        ) x
        group by wk
      ) s
    ),
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d::date,
        'joined', (select count(*) from _ret r where r.joined_on = d::date),
        'd1', (select public.retention_rate(array_agg(r.d1)) from _ret r where r.joined_on = d::date),
        'd7', (select public.retention_rate(array_agg(r.d7)) from _ret r where r.joined_on = d::date)
      ) order by d desc), '[]'::jsonb)
      from generate_series(today - 13, today, interval '1 day') d
    )
  ) into result;
  return result;
end;
$$;
revoke execute on function public.admin_return_rates() from public, anon;
grant execute on function public.admin_return_rates() to authenticated;

create or replace function public.admin_return_people(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  today date;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'Pick up to 93 days.';
  end if;
  today := public.soccer_today(auth.uid());
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'initials', p.initials, 'username', p.username,
      'use_username', p.use_username, 'email', p.email, 'is_admin', p.is_admin,
      'last_active_at', p.last_active_at, 'created_at', p.created_at,
      'organization_id', p.organization_id, 'equipped_frame_id', p.equipped_frame_id,
      'equipped_background_id', p.equipped_background_id, 'equipped_icon_id', p.equipped_icon_id,
      'joined_on', r.joined_on, 'd1', r.d1, 'd7', r.d7, 'd30', r.d30, 'last_open', r.last_open
    ) order by r.joined_on desc, p.created_at desc), '[]'::jsonb)
    from public.retention_people(today) r
    join public.profiles p on p.id = r.user_id
    where r.joined_on between p_from and p_to
  );
end;
$$;
revoke execute on function public.admin_return_people(date, date) from public, anon;
grant execute on function public.admin_return_people(date, date) to authenticated;
