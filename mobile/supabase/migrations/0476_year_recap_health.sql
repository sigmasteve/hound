-- 0476: 2026 in Hound's numbers, right (Steve, Dec 23 2026: his Chicago
-- Marathon, 85,827 steps in Apple Health, lost to a day of digging in the
-- yard; "I'm doing the recap only fix, so i can validate against my own data.
-- I really want to see my steps increase if possible since Apple can go back
-- farther than 30 days"). For the recap only: no score, challenge, league,
-- Move points or Bones changes.
--
-- Three things were off:
-- 1. A day's steps were what Hound saved at the last open that day (the
--    evening's never arrived before the yesterday fix), so most days were
--    short. The phone now sends Health's count for every day of the year
--    (year_recap_health_put), kept here apart from daily_step_totals, and the
--    recap takes the higher of the two.
-- 2. A short "Other" workout wholly inside a longer one of the same activity
--    (a watch and a WHOOP on one session) counted twice. In the recap it
--    counts once.
-- 3. A workout's own steps came off its points only for workouts synced in
--    their last few days, so hours on your feet in an "Other" workout counted
--    as steps and as workout points. The phone sends the steps Health counted
--    during each of the year's workouts, and the recap takes them off.
--
-- Health steps go back to the day the person joined Hound
-- (year_recap_config.steps_from_join); off, to the year's first day.

alter table public.year_recap_config add column if not exists steps_from_join boolean not null default true;

create table if not exists public.year_recap_health_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  steps int not null check (steps between 0 and 150000),
  sent_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.year_recap_health_days enable row level security;
revoke all on public.year_recap_health_days from anon, authenticated;

create table if not exists public.year_recap_health_workouts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  source_id text not null,
  steps int not null check (steps between 0 and 150000),
  sent_at timestamptz not null default now(),
  primary key (user_id, source_id)
);
alter table public.year_recap_health_workouts enable row level security;
revoke all on public.year_recap_health_workouts from anon, authenticated;

-- Each person's steps a day for the year: Hound's, or Health's when higher.
create or replace function public.year_recap_day_steps(p_year int)
returns table (user_id uuid, day date, steps bigint)
language sql
stable
security definer set search_path = public
as $$
  select coalesce(t.user_id, h.user_id), coalesce(t.day, h.day),
    greatest(coalesce(t.steps, 0), coalesce(h.steps, 0))::bigint
  from (select * from public.daily_step_totals x
        where x.day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)) t
  full join (select * from public.year_recap_health_days x
             where x.day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)) h
    on h.user_id = t.user_id and h.day = t.day;
$$;
revoke execute on function public.year_recap_day_steps(int) from public, anon, authenticated;

-- What the phone should read from Health: the first day to send steps for,
-- and the year's workouts (not walks, runs or hikes: their steps are the
-- points) that Health hasn't said the steps of yet.
create or replace function public.year_recap_health_need(p_local_date date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.year_recap_config;
  tz text;
  y0 date;
  joined date;
  s0 date;
begin
  if me is null then
    return jsonb_build_object('on', false);
  end if;
  select * into c from public.year_recap_config;
  tz := public.year_recap_tz(me);
  y0 := make_date(c.year, 1, 1);
  joined := (select (p.created_at at time zone tz)::date from public.profiles p where p.id = me);
  s0 := case when c.steps_from_join then greatest(y0, coalesce(joined, y0)) else y0 end;
  return jsonb_build_object(
    'on', c.enabled,
    'from', s0,
    'through', least(make_date(c.year, 12, 31), coalesce(p_local_date, (now() at time zone tz)::date)),
    'workouts', coalesce((
      select jsonb_agg(jsonb_build_object('id', w.source_id, 'start', w.occurred_at, 'minutes', w.duration_min)
                       order by w.occurred_at)
      from (
        select w.source_id, w.occurred_at, w.duration_min from public.workout_history w
        where w.user_id = me and coalesce(w.duration_min, 0) > 0
          and w.source not in ('manual', 'hound')
          and w.occurred_at >= greatest(y0, coalesce(joined, y0))::timestamp at time zone tz
          and w.occurred_at < (make_date(c.year, 12, 31) + 1)::timestamp at time zone tz
          and not public.race_on_foot(w.name)
          and not exists (select 1 from public.year_recap_health_workouts h
                          where h.user_id = me and h.source_id = w.source_id)
        order by w.occurred_at limit 500) w), '[]'::jsonb));
end;
$$;
revoke execute on function public.year_recap_health_need(date) from public, anon;
grant execute on function public.year_recap_health_need(date) to authenticated;

-- The phone's Health numbers: p_days [{day, steps}], p_workouts [{id, steps}].
-- Only this year's days from the first day the recap counts to tomorrow,
-- only your own workouts. Your recap is rebuilt on its next read.
create or replace function public.year_recap_health_put(p_days jsonb, p_workouts jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.year_recap_config;
  y0 date;
  n_days int := 0;
  n_w int := 0;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.year_recap_config;
  y0 := make_date(c.year, 1, 1);

  insert into public.year_recap_health_days (user_id, day, steps)
  select me, (d ->> 'day')::date, least(150000, greatest(0, round((d ->> 'steps')::numeric)))::int
  from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) d
  where (d ->> 'day') ~ '^\d{4}-\d{2}-\d{2}$'
    and (d ->> 'day')::date between y0 and least(make_date(c.year, 12, 31), current_date + 1)
    and (d ->> 'steps') ~ '^\d+(\.\d+)?$'
  on conflict (user_id, day) do update set steps = excluded.steps, sent_at = now();
  get diagnostics n_days = row_count;

  insert into public.year_recap_health_workouts (user_id, source_id, steps)
  select me, x.id, x.steps from (
    select distinct on (w ->> 'id') (w ->> 'id') as id,
      least(150000, greatest(0, round((w ->> 'steps')::numeric)))::int as steps
    from jsonb_array_elements(coalesce(p_workouts, '[]'::jsonb)) w
    where (w ->> 'steps') ~ '^\d+(\.\d+)?$'
  ) x
  where exists (select 1 from public.workout_history h where h.user_id = me and h.source_id = x.id)
  on conflict (user_id, source_id) do update set steps = excluded.steps, sent_at = now();
  get diagnostics n_w = row_count;

  if n_days > 0 or n_w > 0 then
    delete from public.year_recaps where user_id = me and year = c.year;
  end if;
  return jsonb_build_object('days', n_days, 'workouts', n_w);
end;
$$;
revoke execute on function public.year_recap_health_put(jsonb, jsonb) from public, anon;
grant execute on function public.year_recap_health_put(jsonb, jsonb) to authenticated;

create or replace function public.year_recap_build(p_user uuid, p_year int, p_through date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  tz text := public.year_recap_tz(p_user);
  y0 date := make_date(p_year, 1, 1);
  y1 date := least(make_date(p_year, 12, 31), p_through);
  joined date := (select (p.created_at at time zone public.year_recap_tz(p_user))::date from public.profiles p where p.id = p_user);
  d0 date := greatest(y0, coalesce(joined, y0));
  -- Steps from Health go back to the day they joined, or the year's start.
  s0 date := case when (select c.steps_from_join from public.year_recap_config c) then d0 else y0 end;
  kid boolean := coalesce((select fp.age = 'under' from public.fasting_profiles fp where fp.user_id = p_user), false);
  r jsonb;
begin
  if y1 < d0 then
    return jsonb_build_object('empty', true, 'year', p_year);
  end if;

  with
  -- A day's steps: what Hound saved, or Health's full count for the day when
  -- the phone has sent a higher one (0476), back to steps_from.
  steps as (
    select coalesce(t.day, h.day) as day,
      greatest(coalesce(t.steps, 0), coalesce(h.steps, 0))::bigint as steps
    from (select * from public.daily_step_totals x where x.user_id = p_user and x.day between s0 and y1) t
    full join (select * from public.year_recap_health_days x where x.user_id = p_user and x.day between s0 and y1) h
      on h.day = t.day
  ),
  wdays as (
    select distinct (w.occurred_at at time zone tz)::date as day
    from public.workout_history w
    where w.user_id = p_user and w.occurred_at >= (d0 - 1)::timestamp at time zone tz
      and w.occurred_at < (y1 + 2)::timestamp at time zone tz
  ),
  items as (
    select d.day, i.* from wdays d
    cross join lateral public.move_day_items(p_user, d.day) i
    where d.day between d0 and y1
  ),
  kept as (
    select i.*, w.distance_mi, w.steps_during,
      (select hs.steps from public.year_recap_health_workouts hs
       where hs.user_id = p_user and hs.source_id = i.source_id) as health_steps
    from items i
    left join public.workout_history w on w.user_id = p_user and w.source_id = i.source_id
    where i.kind not in ('dup', 'covered')
  ),
  -- For the recap only (0476): a workout of the same activity wholly inside a
  -- longer one that counted is the same session (a watch and a WHOOP), and
  -- the steps Health counted during a workout come off its points, as Move
  -- does for the last few days (those steps are already in the day's).
  counted as (
    select k.day, k.source_id, k.name, k.source, k.activity, k.occurred_at, k.minutes,
      k.counted_min, k.rate,
      case when coalesce(k.pts, 0) <= 0 or coalesce(k.activity, '') = 'steps' then k.pts
           else greatest(0, k.pts - greatest(0, coalesce(k.health_steps, 0) - coalesce(k.steps, 0))) end as pts,
      k.kind, k.steps, k.distance_mi
    from kept k
    where coalesce(k.activity, '') = 'steps' or not exists (
      select 1 from kept o
      where o.source_id <> k.source_id and o.activity is not distinct from k.activity
        and coalesce(o.counted_min, 0) > 0 and o.minutes > k.minutes
        and o.occurred_at <= k.occurred_at
        and o.occurred_at + make_interval(mins => o.minutes) >= k.occurred_at + make_interval(mins => k.minutes))
  ),
  pts as (
    select day, sum(coalesce(pts, 0))::bigint as pts from counted group by day
  ),
  days as (
    select coalesce(s.day, p.day) as day, coalesce(s.steps, 0) as steps, coalesce(p.pts, 0) as pts,
      coalesce(s.steps, 0) + coalesce(p.pts, 0) as total
    from steps s full join pts p on p.day = s.day
  ),
  top_act as (
    select c.activity, sum(c.counted_min)::int as minutes from counted c
    where coalesce(c.counted_min, 0) > 0 and coalesce(c.activity, '') not in ('', 'steps', 'other')
    group by c.activity order by 2 desc limit 1
  )
  select jsonb_build_object(
    'steps', coalesce((select sum(steps) from days), 0),
    'move_pts', coalesce((select sum(pts) from days), 0),
    'total', coalesce((select sum(total) from days), 0),
    'active_days', (select count(*) from days where total > 0),
    'months', (select jsonb_agg(coalesce((select sum(total) from days where extract(month from days.day) = m), 0) order by m)
               from generate_series(1, 12) m),
    'best_day', (select jsonb_build_object('day', day, 'total', total) from days where total > 0 order by total desc, day desc limit 1),
    'miles', coalesce((select round(sum(distance_mi), 1) from counted where public.race_on_foot(name) and coalesce(distance_mi, 0) > 0), 0),
    'workouts', (select count(*) from counted where coalesce(counted_min, 0) > 0),
    'workout_min', coalesce((select sum(counted_min) from counted), 0),
    'top_workout', (select jsonb_build_object('activity', t.activity,
                      'label', coalesce((select r.label from public.move_rates r where r.activity = t.activity), initcap(t.activity)),
                      'minutes', t.minutes) from top_act t)
  ) into r;

  -- Recorded in Hound.
  r := r || jsonb_build_object('recorded', (
    select jsonb_build_object('count', count(*), 'miles', coalesce(round(sum(m.distance_mi), 1), 0))
    from public.move_routes m
    where m.user_id = p_user and (m.created_at at time zone tz)::date between d0 and y1));

  -- Games: challenges you were in that ran this year, and the medals in the
  -- ones that ended with two or more players.
  r := r || (
    with mine as (
      select c.id, c.kind::text as kind, c.ends_at,
        (select count(*) from public.challenge_participants x where x.challenge_id = c.id) as players
      from public.challenge_participants cp
      join public.challenges c on c.id = cp.challenge_id
      where cp.user_id = p_user
        and (c.ends_at at time zone tz)::date >= y0 and (c.starts_at at time zone tz)::date <= y1
    ),
    placed as (
      select m.id, (select g.place from public.global_final_places(m.id) g where g.user_id = p_user limit 1) as place
      from mine m where m.ends_at < now() and m.players >= 2
    ),
    fav as (
      select kind, count(*) n from mine group by kind order by 2 desc, kind limit 1
    )
    select jsonb_build_object(
      'games', (select count(*) from mine),
      'gold', (select count(*) from placed where place = 1),
      'silver', (select count(*) from placed where place = 2),
      'bronze', (select count(*) from placed where place = 3),
      'favourite', (select jsonb_build_object('kind', kind, 'count', n) from fav)));

  r := r || jsonb_build_object('fetch', (
    select case when count(*) = 0 then null else jsonb_build_object('runs', count(*), 'best', max(coalesce(f.score, f.meters, 0))) end
    from public.fetch_runs f
    where f.user_id = p_user and f.finished_at is not null and f.day between d0 and y1));

  -- Friends, the one you played most with, and who you passed.
  r := r || (
    with fr as (
      select case when f.requester_id = p_user then f.recipient_id else f.requester_id end as friend, f.created_at
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = p_user or f.recipient_id = p_user)
    ),
    shared as (
      select fr.friend, count(*) n from fr
      join public.challenge_participants a on a.user_id = fr.friend
      join public.challenge_participants b on b.challenge_id = a.challenge_id and b.user_id = p_user
      join public.challenges c on c.id = a.challenge_id
      where (c.ends_at at time zone tz)::date >= y0 and (c.starts_at at time zone tz)::date <= y1
      group by fr.friend order by 2 desc limit 1
    )
    select jsonb_build_object(
      'friends', (select count(*) from fr),
      'new_friends', (select count(*) from fr where (fr.created_at at time zone tz)::date between y0 and y1),
      'friend_faces', coalesce((select jsonb_agg(public.golf_name(x.friend)) from (select fr.friend from fr order by fr.created_at limit 3) x), '[]'::jsonb),
      'top_friend', (select jsonb_build_object('name', public.golf_name(s.friend), 'games', s.n) from shared s),
      'passed', (select count(distinct bp.passed) from public.board_passes bp
                 where bp.passer = p_user and bp.day between d0 and y1)));

  -- Fasting (never for anyone who told Fasting they're under 16).
  if not kid then
    r := r || jsonb_build_object('fasting', (
      with f as (
        select f.hours from public.fasts f
        where f.user_id = p_user and f.ended_at is not null and f.local_day between d0 and y1 and coalesce(f.hours, 0) > 0
      ),
      sd as (
        select x as day from public.fasting_streak_days(p_user) x where x between d0 and y1
      ),
      runs as (
        select count(*) n from (select day, day - (row_number() over (order by day))::int as grp from sd) z group by grp
      )
      select case when count(*) = 0 then null else jsonb_build_object(
        'fasts', count(*), 'hours', round(sum(f.hours)), 'longest', round(max(f.hours), 1),
        'best_streak', coalesce((select max(n) from runs), 0)) end
      from f));
  end if;

  -- Your hound.
  r := r || jsonb_build_object('hound', jsonb_build_object(
    'name', coalesce((select k.name from public.kennels k where k.user_id = p_user), 'Scout'),
    'level', public.level_for_xp(coalesce((select p.xp_total from public.profiles p where p.id = p_user), 0)::int),
    'badges', (select count(*) from public.user_achievements a
               where a.user_id = p_user and (a.earned_at at time zone tz)::date between y0 and y1)));

  return r || jsonb_build_object(
    'year', p_year, 'through', y1, 'joined', joined,
    'days_in', (y1 - d0) + 1,
    'first_year', coalesce(joined, y0) > y0,
    'kid', kid);
end;
$$;
revoke execute on function public.year_recap_build(uuid, int, date) from public, anon, authenticated;

create or replace function public.year_recap_together(p_year int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  t public.year_recap_totals;
  today date := (now() at time zone 'UTC')::date;
  d jsonb;
begin
  select * into t from public.year_recap_totals where year = p_year;
  if t.year is not null and t.built_on >= today then
    return t.data;
  end if;
  select jsonb_build_object(
    'steps', coalesce((select sum(s.steps)::bigint from public.year_recap_day_steps(p_year) s
                       join public.profiles p on p.id = s.user_id
                       where not coalesce(p.is_test, false)), 0),
    'people', (select count(distinct s.user_id) from public.year_recap_day_steps(p_year) s
               join public.profiles p on p.id = s.user_id
               where not coalesce(p.is_test, false) and s.steps > 0),
    'fast_hours', coalesce((select round(sum(f.hours))::bigint from public.fasts f
                            join public.profiles p on p.id = f.user_id
                            where not coalesce(p.is_test, false) and f.ended_at is not null
                              and f.local_day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)), 0))
  into d;
  insert into public.year_recap_totals (year, built_on, data) values (p_year, today, d)
    on conflict (year) do update set built_on = excluded.built_on, data = excluded.data;
  return d;
end;
$$;
revoke execute on function public.year_recap_together(int) from public, anon, authenticated;

-- Everyone together is worked out again with Health's days, and everyone's
-- recap is rebuilt on its next read.
delete from public.year_recap_totals where true;
delete from public.year_recaps where true;
