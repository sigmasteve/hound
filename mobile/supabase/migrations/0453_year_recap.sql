-- 0453: 2026 in Hound, a year recap everyone sees (Steve, Dec 2026: "I want
-- to show it, even if folks dont have 'week in review' enabled"; "I love the
-- mockups and plan, let's do it"; Rc1-Rc7 on the design canvas).
--
-- A pop-up once, on the first open from Dec 26 to Jan 1 (yard and Classic
-- alike), then a gift box in the yard and a small card in Classic until
-- Jan 7. Four pages: You moved, You played, You and your hound (with everyone
-- on Hound together), Your card. One push on Dec 27 to people who haven't
-- opened Hound since the 26th. Everything here is worked out from what Hound
-- already keeps; a person's numbers are built once a day and kept.

create table if not exists public.year_recap_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  year int not null default 2026,
  -- The pop-up's days, and the last day the box and the card show (each
  -- person's own calendar day).
  pop_from date not null default '2026-12-26',
  pop_to date not null default '2027-01-01',
  show_until date not null default '2027-01-07',
  -- Admins and test accounts see it before pop_from, to try it.
  preview boolean not null default true,
  -- Accounts younger than this many days get no pop-up (the box and the
  -- card still show), and their recap says "Your first N weeks".
  min_days int not null default 7 check (min_days between 0 and 60),
  push_enabled boolean not null default true,
  push_on date not null default '2026-12-27',
  push_hour int not null default 11 check (push_hour between 0 and 23),
  updated_at timestamptz not null default now()
);
insert into public.year_recap_config (id) values (true) on conflict (id) do nothing;
alter table public.year_recap_config enable row level security;
revoke all on public.year_recap_config from anon, authenticated;

-- Each person's numbers, built once a (local) day.
create table if not exists public.year_recaps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  built_on date not null,
  data jsonb not null,
  primary key (user_id, year)
);
alter table public.year_recaps enable row level security;
revoke all on public.year_recaps from anon, authenticated;

-- Everyone on Hound together, built once a day.
create table if not exists public.year_recap_totals (
  year int primary key,
  built_on date not null,
  data jsonb not null
);
alter table public.year_recap_totals enable row level security;
revoke all on public.year_recap_totals from anon, authenticated;

-- What each person saw and did with it.
create table if not exists public.year_recap_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  popup_at timestamptz,
  opened_at timestamptz,
  first_from text,
  opens int not null default 0,
  max_page int not null default 0,
  shares int not null default 0,
  saves int not null default 0,
  later_at timestamptz,
  hidden_at timestamptz,
  pushed_at timestamptz,
  from_popup int not null default 0,
  from_box int not null default 0,
  from_card int not null default 0,
  from_push int not null default 0,
  primary key (user_id, year)
);
alter table public.year_recap_views enable row level security;
revoke all on public.year_recap_views from anon, authenticated;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap'));

create or replace function public.year_recap_tz(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce(nullif((select p.time_zone from public.profiles p where p.id = p_user), ''), 'America/New_York');
$$;
revoke execute on function public.year_recap_tz(uuid) from public, anon, authenticated;

-- ── Building a person's year ──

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
  kid boolean := coalesce((select fp.age = 'under' from public.fasting_profiles fp where fp.user_id = p_user), false);
  r jsonb;
begin
  if y1 < d0 then
    return jsonb_build_object('empty', true, 'year', p_year);
  end if;

  with
  steps as (
    select t.day, t.steps::bigint as steps from public.daily_step_totals t
    where t.user_id = p_user and t.day between d0 and y1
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
  counted as (
    select i.*, w.distance_mi from items i
    left join public.workout_history w on w.user_id = p_user and w.source_id = i.source_id
    where i.kind not in ('dup', 'covered')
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

-- Everyone on Hound together: the year's steps (test accounts left out), the
-- people who moved, and the fasting hours.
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
    'steps', coalesce((select sum(s.steps)::bigint from public.daily_step_totals s
                       join public.profiles p on p.id = s.user_id
                       where not coalesce(p.is_test, false) and s.day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)), 0),
    'people', (select count(distinct s.user_id) from public.daily_step_totals s
               join public.profiles p on p.id = s.user_id
               where not coalesce(p.is_test, false) and s.steps > 0
                 and s.day between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)),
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

-- ── What Today shows ──

-- Whether the recap shows for this person today, and how: the pop-up (once,
-- in its days, not for an account under min_days old), the box and the card.
create or replace function public.year_recap_state(p_local_date date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.year_recap_config;
  v public.year_recap_views;
  today date;
  joined date;
  tester boolean;
  in_window boolean;
  shown boolean;
begin
  if me is null then
    return jsonb_build_object('on', false);
  end if;
  select * into c from public.year_recap_config;
  today := coalesce(p_local_date, (now() at time zone public.year_recap_tz(me))::date);
  tester := coalesce((select p.is_admin or p.is_test from public.profiles p where p.id = me), false);
  in_window := today between c.pop_from and c.show_until;
  shown := c.enabled and (in_window or (c.preview and tester and today <= c.show_until));
  if not shown then
    return jsonb_build_object('on', false, 'year', c.year);
  end if;
  select * into v from public.year_recap_views where user_id = me and year = c.year;
  joined := (select (p.created_at at time zone public.year_recap_tz(me))::date from public.profiles p where p.id = me);
  return jsonb_build_object(
    'on', true,
    'year', c.year,
    'popup', v.popup_at is null and (today between c.pop_from and c.pop_to or (c.preview and tester and today < c.pop_from))
             and today - coalesce(joined, today) >= c.min_days,
    'opened', v.opened_at is not null,
    'hidden', v.hidden_at is not null,
    'until', c.show_until,
    'preview', not in_window);
end;
$$;
revoke execute on function public.year_recap_state(date) from public, anon;
grant execute on function public.year_recap_state(date) to authenticated;

-- The recap itself: your numbers (built once a day) and everyone's together.
create or replace function public.my_year_recap(p_local_date date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.year_recap_config;
  today date;
  rec public.year_recaps;
  d jsonb;
  tog jsonb;
begin
  if me is null then
    raise exception 'Sign in to see your year.';
  end if;
  select * into c from public.year_recap_config;
  today := coalesce(p_local_date, (now() at time zone public.year_recap_tz(me))::date);
  select * into rec from public.year_recaps where user_id = me and year = c.year;
  if rec.user_id is not null and rec.built_on >= today then
    d := rec.data;
  else
    d := public.year_recap_build(me, c.year, today);
    insert into public.year_recaps (user_id, year, built_on, data) values (me, c.year, today, d)
      on conflict (user_id, year) do update set built_on = excluded.built_on, data = excluded.data;
  end if;
  tog := public.year_recap_together(c.year);
  return d || jsonb_build_object('together', tog || jsonb_build_object(
    'share', case when coalesce((tog ->> 'steps')::numeric, 0) > 0 and coalesce((d ->> 'steps')::numeric, 0) > 0
                  then round((tog ->> 'steps')::numeric / (d ->> 'steps')::numeric) end));
end;
$$;
revoke execute on function public.my_year_recap(date) from public, anon;
grant execute on function public.my_year_recap(date) to authenticated;

-- What the person did: 'popup' (it was shown), 'later' (Later on the pop-up),
-- 'open_popup' / 'open_box' / 'open_card' / 'open_push' (opened from there),
-- 'page' (reached p_page, 1-4), 'share', 'save', 'hide' (the card's ✕).
create or replace function public.note_year_recap(p_action text, p_page int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  y int := (select c.year from public.year_recap_config c);
  src text;
begin
  if me is null then
    return;
  end if;
  if p_action not in ('popup', 'later', 'open_popup', 'open_box', 'open_card', 'open_push', 'page', 'share', 'save', 'hide') then
    raise exception 'Unknown action.';
  end if;
  insert into public.year_recap_views (user_id, year) values (me, y) on conflict do nothing;
  if p_action like 'open_%' then
    src := substr(p_action, 6);
    update public.year_recap_views set
      opened_at = coalesce(opened_at, now()),
      first_from = coalesce(first_from, src),
      popup_at = coalesce(popup_at, case when src in ('popup', 'push') then now() end),
      opens = opens + 1,
      from_popup = from_popup + (src = 'popup')::int,
      from_box = from_box + (src = 'box')::int,
      from_card = from_card + (src = 'card')::int,
      from_push = from_push + (src = 'push')::int
    where user_id = me and year = y;
  elsif p_action = 'popup' then
    update public.year_recap_views set popup_at = coalesce(popup_at, now()) where user_id = me and year = y;
  elsif p_action = 'later' then
    update public.year_recap_views set popup_at = coalesce(popup_at, now()), later_at = coalesce(later_at, now())
      where user_id = me and year = y;
  elsif p_action = 'page' then
    update public.year_recap_views set max_page = greatest(max_page, least(greatest(coalesce(p_page, 0), 0), 4))
      where user_id = me and year = y;
  elsif p_action = 'share' then
    update public.year_recap_views set shares = shares + 1 where user_id = me and year = y;
  elsif p_action = 'save' then
    update public.year_recap_views set saves = saves + 1 where user_id = me and year = y;
  elsif p_action = 'hide' then
    update public.year_recap_views set hidden_at = coalesce(hidden_at, now()) where user_id = me and year = y;
  end if;
end;
$$;
revoke execute on function public.note_year_recap(text, int) from public, anon;
grant execute on function public.note_year_recap(text, int) to authenticated;

-- ── The push: once, on push_on, to people who haven't opened Hound since
-- the pop-up's first day (their own midnight). News switch, 9 AM to 8 PM.

create or replace function public.year_recap_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.year_recap_config;
  n int := 0;
  r record;
begin
  select * into c from public.year_recap_config;
  if not c.enabled or not c.push_enabled then
    return 0;
  end if;
  for r in
    select p.id, public.year_recap_tz(p.id) as tz from public.profiles p
    where not coalesce(p.is_test, false)
      and coalesce(p.alert_news_push_enabled, true)
      and p.created_at < now() - make_interval(days => c.min_days)
      and not exists (select 1 from public.year_recap_views v where v.user_id = p.id and v.year = c.year
                      and (v.pushed_at is not null or v.opened_at is not null))
  loop
    continue when (now() at time zone r.tz)::date <> c.push_on;
    continue when extract(hour from now() at time zone r.tz) < greatest(c.push_hour, 9)
               or extract(hour from now() at time zone r.tz) >= 20;
    continue when coalesce((select p.last_active_at from public.profiles p where p.id = r.id), '-infinity'::timestamptz)
                  >= (c.pop_from::timestamp at time zone r.tz);
    insert into public.daily_push_log (user_id, day, kind, title)
      values (r.id, c.push_on, 'year_recap', 'Your ' || c.year || ' in Hound is ready')
      on conflict (user_id, day, kind) do nothing;
    continue when not found;
    insert into public.year_recap_views (user_id, year, pushed_at) values (r.id, c.year, now())
      on conflict (user_id, year) do update set pushed_at = now();
    begin
      perform net.http_post(
        url := public.edge_function_url('send-board-push'),
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'),
        body := jsonb_build_object('recipient_id', r.id,
          'title', 'Your ' || c.year || ' in Hound is ready',
          'body', coalesce((select k.name from public.kennels k where k.user_id = r.id), 'Your hound') || ' wrapped up your year. Open it to see how far you went.',
          'data', jsonb_build_object('type', 'year_recap', 'kind', 'year_recap', 'day', c.push_on)));
    exception when others then
      null;
    end;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.year_recap_push_due() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'hound-year-recap';
    perform cron.schedule('hound-year-recap', '5,35 * * * *', 'select public.year_recap_push_due();');
  end if;
end $$;

-- ── Admin ──

create or replace function public.admin_year_recap_overview()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.year_recap_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.year_recap_config;
  return jsonb_build_object(
    'config', to_jsonb(c),
    'people', (select count(*) from public.profiles p where not coalesce(p.is_test, false)),
    'popup', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.popup_at is not null and not coalesce(p.is_test, false)),
    'later', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.later_at is not null and not coalesce(p.is_test, false)),
    'opened', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.opened_at is not null and not coalesce(p.is_test, false)),
    'first_from', coalesce((select jsonb_object_agg(first_from, n) from (
        select v.first_from, count(*) n from public.year_recap_views v join public.profiles p on p.id = v.user_id
        where v.year = c.year and v.first_from is not null and not coalesce(p.is_test, false) group by 1) x), '{}'::jsonb),
    'pages', coalesce((select jsonb_object_agg(max_page, n) from (
        select v.max_page, count(*) n from public.year_recap_views v join public.profiles p on p.id = v.user_id
        where v.year = c.year and v.opened_at is not null and not coalesce(p.is_test, false) group by 1) x), '{}'::jsonb),
    'shared', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.shares > 0 and not coalesce(p.is_test, false)),
    'saved', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
              where v.year = c.year and v.saves > 0 and not coalesce(p.is_test, false)),
    'hidden', (select count(*) from public.year_recap_views v join public.profiles p on p.id = v.user_id
               where v.year = c.year and v.hidden_at is not null and not coalesce(p.is_test, false)),
    'pushed', (select count(*) from public.daily_push_log l where l.kind = 'year_recap'),
    'push_opened', (select count(*) from public.daily_push_log l where l.kind = 'year_recap' and l.opened_at is not null),
    'together', (select t.data from public.year_recap_totals t where t.year = c.year));
end;
$$;
revoke execute on function public.admin_year_recap_overview() from public, anon;
grant execute on function public.admin_year_recap_overview() to authenticated;

create or replace function public.admin_set_year_recap_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.year_recap_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    preview = coalesce((p ->> 'preview')::boolean, preview),
    push_enabled = coalesce((p ->> 'push_enabled')::boolean, push_enabled),
    pop_from = coalesce((p ->> 'pop_from')::date, pop_from),
    pop_to = coalesce((p ->> 'pop_to')::date, pop_to),
    show_until = coalesce((p ->> 'show_until')::date, show_until),
    push_on = coalesce((p ->> 'push_on')::date, push_on),
    push_hour = coalesce((p ->> 'push_hour')::int, push_hour),
    min_days = coalesce((p ->> 'min_days')::int, min_days),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_year_recap_config(jsonb) from public, anon;
grant execute on function public.admin_set_year_recap_config(jsonb) to authenticated;

-- An admin trying it again: their own pop-up and numbers start over.
create or replace function public.admin_year_recap_reset_me()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if not coalesce((select is_admin from public.profiles where id = me), false) then
    raise exception 'Admins only.';
  end if;
  delete from public.year_recap_views where user_id = me;
  delete from public.year_recaps where user_id = me;
end;
$$;
revoke execute on function public.admin_year_recap_reset_me() from public, anon;
grant execute on function public.admin_year_recap_reset_me() to authenticated;
