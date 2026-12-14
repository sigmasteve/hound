-- Hound: Walk Around the World on a map and a globe (Steve, Dec 2026: "a
-- visual that shows our total effort as an avatar going around the world,
-- maybe hitting certain countries, especially the major ones and having an
-- alert of visual of it"; "Build both map and globe, push for big
-- countries, add a city in Vietnam, China and a city in Ghana or Nigeria and
-- South America"; the "Walk Around the World" row of
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
-- A Distance pool in miles that's a world tour (`challenges.world_tour`, on
-- for the 24,901-mile pool the Global template makes, and Admin's switch)
-- walks one pack along a route of cities round the world, `world_stops`:
-- New York, Rio de Janeiro, Lagos, London, Paris, Rome, Cairo, Dubai,
-- Mumbai, Singapore, Ho Chi Minh City, Beijing, Tokyo, Sydney, Los Angeles
-- and home. Each stop is a share of the goal (the real great-circle miles
-- between the cities, scaled to the loop), so any goal works.
--
-- As the pool's total passes a stop (a trigger on progress_snapshots), it's
-- reached: the day, who took us over the line, and how many hounds from
-- that country had walked (world_reached). A big country (Brazil, Nigeria,
-- the UK, France, Egypt, India, China, Japan, Australia, the US again at Los
-- Angeles, and home) is a push
-- to everyone in it (Settings' News and challenge invites), in their waking hours (world_push_due, every 30
-- minutes), once each; everyone sees the moment once on the challenge's page
-- (world_state's `moment`, note_world_moment), and gets the passport's stamp
-- for it. Home again is the Globetrotter badge for everyone who walked.
--
-- Laps (Steve, Dec 2026: "The Server should keep an Around the world
-- leaderboard of sorts... As we grow in users, it should be faster to
-- complete it, with the more people involved"): home isn't the end. The
-- pack sets off again on lap 2 (and 3...) while the challenge runs, every
-- stop reached again on each lap, and each lap round is kept (world_laps:
-- how long it took and how many hounds walked it). The records board
-- (world_state's `records`) is every lap of every world tour, fastest
-- first, with its walkers, so a bigger Hound shows as faster laps; the
-- card sets this lap's pace against the record.
--
-- Run this once, after 0401, in the SQL Editor.

-- ── The route ──

create table if not exists public.world_stops (
  no int primary key,
  city text not null,
  country text not null,        -- ISO 3166 alpha-2 (the flag)
  a3 text,                      -- the map's shape (null: none at this scale)
  country_name text not null,
  lon numeric not null,
  lat numeric not null,
  landmark text not null,
  big boolean not null default false,
  share numeric not null check (share >= 0 and share <= 1)
);
alter table public.world_stops enable row level security;
drop policy if exists "Anyone signed in can read the route" on public.world_stops;
create policy "Anyone signed in can read the route" on public.world_stops for select to authenticated using (true);
revoke insert, update, delete on public.world_stops from anon, authenticated;

-- Shares: each leg's great-circle miles over the loop's 37,935.
insert into public.world_stops (no, city, country, a3, country_name, lon, lat, landmark, big, share) values
  (0, 'New York', 'US', 'USA', 'the US', -74.0, 40.7, 'the Statue of Liberty', false, 0),
  (1, 'Rio de Janeiro', 'BR', 'BRA', 'Brazil', -43.2, -22.9, 'Christ the Redeemer', true, 0.12704),
  (2, 'Lagos', 'NG', 'NGA', 'Nigeria', 3.4, 6.5, 'Lagos Lagoon', true, 0.22577),
  (3, 'London', 'GB', 'GBR', 'the UK', -0.1, 51.5, 'Big Ben', true, 0.30790),
  (4, 'Paris', 'FR', 'FRA', 'France', 2.35, 48.85, 'the Eiffel Tower', true, 0.31351),
  (5, 'Rome', 'IT', 'ITA', 'Italy', 12.5, 41.9, 'the Colosseum', false, 0.33162),
  (6, 'Cairo', 'EG', 'EGY', 'Egypt', 31.2, 30.0, 'the Pyramids', true, 0.36656),
  (7, 'Dubai', 'AE', 'ARE', 'the UAE', 55.3, 25.2, 'the Burj Khalifa', false, 0.40634),
  (8, 'Mumbai', 'IN', 'IND', 'India', 72.9, 19.1, 'the Gateway of India', true, 0.43801),
  (9, 'Singapore', 'SG', null, 'Singapore', 103.8, 1.35, 'Marina Bay', false, 0.50191),
  (10, 'Ho Chi Minh City', 'VN', 'VNM', 'Vietnam', 106.7, 10.8, 'Ben Thanh Market', false, 0.51990),
  (11, 'Beijing', 'CN', 'CHN', 'China', 116.4, 39.9, 'the Great Wall', true, 0.57517),
  (12, 'Tokyo', 'JP', 'JPN', 'Japan', 139.7, 35.7, 'Mount Fuji', true, 0.60946),
  (13, 'Sydney', 'AU', 'AUS', 'Australia', 151.2, -33.9, 'the Opera House', true, 0.73773),
  (14, 'Los Angeles', 'US', 'USA', 'the US', -118.2, 34.0, 'the Hollywood sign', true, 0.93554),
  (15, 'New York', 'US', 'USA', 'the US', -74.0, 40.7, 'home: round the world', true, 1)
on conflict (no) do update set city = excluded.city, country = excluded.country, a3 = excluded.a3,
  country_name = excluded.country_name, lon = excluded.lon, lat = excluded.lat, landmark = excluded.landmark,
  big = excluded.big, share = excluded.share;

-- ── Which challenges walk it ──

alter table public.challenges add column if not exists world_tour boolean not null default false;

-- The pool round the Earth (the Global template's 24,901 miles) walks it.
create or replace function public.world_tour_default()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' and new.kind::text = 'distance' and new.distance_goal_unit = 'miles'
     and not coalesce(new.distance_per_person, false) and new.distance_goal_mi = 24901 then
    new.world_tour := true;
  end if;
  return new;
end;
$$;
revoke execute on function public.world_tour_default() from public, anon, authenticated;
drop trigger if exists challenges_world_tour_default on public.challenges;
create trigger challenges_world_tour_default before insert on public.challenges
  for each row execute procedure public.world_tour_default();

update public.challenges set world_tour = true
where kind::text = 'distance' and distance_goal_unit = 'miles' and not coalesce(distance_per_person, false)
  and distance_goal_mi = 24901 and not world_tour;

-- ── Reached ──

create table if not exists public.world_reached (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  lap int not null default 1,
  stop_no int not null references public.world_stops (no),
  reached_at timestamptz not null default now(),
  day int not null,
  total_mi numeric not null,
  by_user uuid references public.profiles (id) on delete set null,
  from_country int not null default 0,
  primary key (challenge_id, lap, stop_no)
);
alter table public.world_reached enable row level security;
revoke all on public.world_reached from anon, authenticated;

create table if not exists public.world_push_log (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  lap int not null default 1,
  stop_no int not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  primary key (challenge_id, lap, stop_no, user_id)
);
alter table public.world_push_log enable row level security;
revoke all on public.world_push_log from anon, authenticated;

-- Each person's look at each stop's moment.
create table if not exists public.world_seen (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lap int not null default 1,
  stop_no int not null,
  seen_at timestamptz not null default now(),
  stamped_at timestamptz,
  shared_at timestamptz,
  primary key (challenge_id, user_id, lap, stop_no)
);

-- Each lap round the world: when it set off, when it got home, how many
-- hounds walked in it.
create table if not exists public.world_laps (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  lap int not null,
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  walkers int not null default 0,
  goal numeric not null,
  primary key (challenge_id, lap)
);
alter table public.world_laps enable row level security;
revoke all on public.world_laps from anon, authenticated;
alter table public.world_seen enable row level security;
revoke all on public.world_seen from anon, authenticated;

-- Map or globe, spins, the passport: counts for Admin.
create table if not exists public.world_notes (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('map', 'globe', 'spin', 'passport')),
  n int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (challenge_id, user_id, kind)
);
alter table public.world_notes enable row level security;
revoke all on public.world_notes from anon, authenticated;

insert into public.achievements (id, name, description, bones, sort_order) values
  ('globetrotter', 'Globetrotter', 'Walk with the pack all the way round the world.', 0, 141)
on conflict (id) do nothing;

-- The challenge's day (1 = its first).
create or replace function public.world_day(c public.challenges)
returns int
language sql
stable
as $$
  select greatest(1, (current_date - coalesce(c.start_day, (c.starts_at at time zone 'utc')::date)) + 1);
$$;
revoke execute on function public.world_day(public.challenges) from public, anon, authenticated;

-- As the pool's total rises past a stop, it's reached.
create or replace function public.world_on_progress()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  total numeric;
  s record;
  got boolean := false;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if not found or not c.world_tour or coalesce(c.distance_goal_mi, 0) <= 0 then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.distance_mi <= old.distance_mi then
    return null;
  end if;
  select coalesce(sum(ps.distance_mi), 0) into total from public.progress_snapshots ps where ps.challenge_id = c.id;
  for s in
    select ws.*, l.lap from public.world_stops ws
    cross join generate_series(1, floor(total / c.distance_goal_mi)::int + 1) as l (lap)
    where ws.no >= 1 and ((l.lap - 1) + ws.share) * c.distance_goal_mi <= total
      and not exists (select 1 from public.world_reached r where r.challenge_id = c.id and r.lap = l.lap and r.stop_no = ws.no)
    order by l.lap, ws.no
  loop
    insert into public.world_reached (challenge_id, lap, stop_no, day, total_mi, by_user, from_country)
    values (c.id, s.lap, s.no, public.world_day(c), total, new.user_id,
      (select count(*) from public.challenge_participants cp
         join public.profiles p on p.id = cp.user_id
        where cp.challenge_id = c.id and not coalesce(p.is_test, false)
          and public.country_of(p.time_zone, p.region) = s.country
          and exists (select 1 from public.progress_snapshots ps where ps.challenge_id = c.id and ps.user_id = cp.user_id and ps.distance_mi > 0)))
    on conflict do nothing;
    if found and s.share >= 1 then
      got := true;
      -- A lap round: from the challenge's start (lap 1) or the lap before's
      -- finish, and the hounds who walked in it.
      insert into public.world_laps (challenge_id, lap, started_at, walkers, goal)
      select c.id, s.lap, st.started_at,
        (select count(distinct ps.user_id) from public.progress_snapshots ps
          where ps.challenge_id = c.id and ps.distance_mi > 0 and not public.is_test_account(ps.user_id)
            and ps.day >= (st.started_at at time zone 'utc')::date),
        c.distance_goal_mi
      from (select coalesce((select wl.finished_at from public.world_laps wl where wl.challenge_id = c.id and wl.lap = s.lap - 1), c.starts_at) as started_at) st
      on conflict do nothing;
    end if;
  end loop;
  -- Home: everyone who walked is a Globetrotter.
  if got then
    insert into public.user_achievements (user_id, achievement_id)
    select distinct ps.user_id, 'globetrotter' from public.progress_snapshots ps
    where ps.challenge_id = c.id and ps.distance_mi > 0 and not public.is_test_account(ps.user_id)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.world_on_progress() from public, anon, authenticated;
drop trigger if exists progress_snapshots_world on public.progress_snapshots;
create trigger progress_snapshots_world after insert or update of distance_mi on public.progress_snapshots
  for each row execute procedure public.world_on_progress();

-- ── The pushes: a big country, everyone in it, in their waking hours ──

-- Each person gets the latest big stop reached in the last 36 hours, once:
-- a burst of stops (a day of big walks, or this running when a challenge
-- is already far along) is one push, not several.
create or replace function public.world_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  x record;
  n int := 0;
begin
  for x in
    with latest as (
      select distinct on (r.challenge_id) r.challenge_id, r.lap, r.stop_no, r.total_mi, ws.city, ws.country_name, ws.share, c.name as ch_name,
             ws.country = (select w0.country from public.world_stops w0 where w0.no = 0) as back_home,
             c.distance_goal_mi as goal, (select w2.city from public.world_stops w2 where w2.no = ws.no + 1) as next_city
      from public.world_reached r
      join public.world_stops ws on ws.no = r.stop_no
      join public.challenges c on c.id = r.challenge_id
      where ws.big and r.reached_at > now() - interval '36 hours'
      order by r.challenge_id, r.lap desc, r.stop_no desc
    )
    select l.*, cp.user_id
    from latest l
    join public.challenge_participants cp on cp.challenge_id = l.challenge_id
    join public.profiles p on p.id = cp.user_id
    where not coalesce(p.is_test, false)
      and coalesce(p.alert_news_push_enabled, true)
      and extract(hour from public.board_local_now(cp.user_id)) between 9 and 20
      and not exists (select 1 from public.world_push_log g where g.challenge_id = l.challenge_id and g.lap = l.lap and g.stop_no = l.stop_no and g.user_id = cp.user_id)
    limit 1000
  loop
    insert into public.world_push_log (challenge_id, lap, stop_no, user_id) values (x.challenge_id, x.lap, x.stop_no, x.user_id)
    on conflict do nothing;
    if not found then continue; end if;
    n := n + 1;
    begin
      perform net.http_post(
        url := public.edge_function_url('send-board-push'),
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'),
        body := jsonb_build_object('recipient_id', x.user_id,
          'title', case when x.share >= 1 then case when x.lap > 1 then 'Round the world again! 🌍 Lap ' || x.lap else 'Round the world! 🌍' end
                        else case when x.lap > 1 then 'Lap ' || x.lap || ': ' else '' end
                             || case when x.back_home then 'Back in ' || x.country_name || '! 🌍' else 'We walked to ' || x.country_name || '! 🌍' end end,
          'body', case when x.share >= 1
                       then 'The pack is home in New York: ' || to_char(x.goal, 'FM999,999') || ' miles round the world. You''re a Globetrotter. Off again!'
                       else x.city || ', ' || to_char(x.total_mi - (x.lap - 1) * x.goal, 'FM999,999') || ' of ' || to_char(x.goal, 'FM999,999') || ' miles round the world.'
                            || coalesce(' Next stop ' || x.next_city || '.', '') end,
          'data', jsonb_build_object('type', 'world', 'challengeId', x.challenge_id, 'lap', x.lap, 'stop', x.stop_no)));
    exception when others then
      null;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function public.world_push_due() from public, anon, authenticated;

select cron.schedule('hound-world-push', '*/30 * * * *', $$ select public.world_push_due(); $$);

-- A tap on one, for Admin.
create or replace function public.note_world_push_open(p_challenge uuid, p_lap int, p_stop int)
returns void
language sql
security definer set search_path = public
as $$
  update public.world_push_log set opened_at = coalesce(opened_at, now())
  where challenge_id = p_challenge and lap = p_lap and stop_no = p_stop and user_id = auth.uid();
$$;
revoke execute on function public.note_world_push_open(uuid, int, int) from public, anon;
grant execute on function public.note_world_push_open(uuid, int, int) to authenticated;

-- ── What the challenge page reads ──

create or replace function public.world_state(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
  total numeric;
  mine numeric;
  today numeric;
  v_lap int;
  lap_start timestamptz;
  lap_total numeric;
  moment jsonb;
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.world_tour or coalesce(c.distance_goal_mi, 0) <= 0 then
    return null;
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = me) then
    raise exception 'You''re not in that challenge.';
  end if;
  select coalesce(sum(ps.distance_mi), 0) into total from public.progress_snapshots ps where ps.challenge_id = c.id;
  select coalesce(sum(ps.distance_mi), 0) into mine from public.progress_snapshots ps where ps.challenge_id = c.id and ps.user_id = me;
  select coalesce(sum(ps.distance_mi), 0) into today from public.progress_snapshots ps where ps.challenge_id = c.id and ps.day = current_date;
  -- The lap the pack is on (home on lap 1 and still walking is lap 2 at 0).
  v_lap := floor(total / c.distance_goal_mi)::int + 1;
  lap_total := total - (v_lap - 1) * c.distance_goal_mi;
  lap_start := coalesce((select wl.finished_at from public.world_laps wl where wl.challenge_id = c.id and wl.lap = v_lap - 1), c.starts_at);

  -- The latest stop reached in the last 7 days this person hasn't seen.
  select jsonb_build_object('lap', r.lap, 'stop', r.stop_no, 'day', r.day, 'totalMi', r.total_mi - (r.lap - 1) * c.distance_goal_mi,
           'fromCountry', r.from_country,
           'by', case when r.by_user is null then null when r.by_user = me then 'You' else public.board_name(me, r.by_user) end,
           'byMe', r.by_user = me,
           'reachedAt', r.reached_at)
    into moment
  from public.world_reached r
  where r.challenge_id = c.id and r.reached_at > now() - interval '7 days'
    and not exists (select 1 from public.world_seen s where s.challenge_id = c.id and s.user_id = me
                     and (s.lap > r.lap or (s.lap = r.lap and s.stop_no >= r.stop_no)))
  order by r.lap desc, r.stop_no desc
  limit 1;

  return jsonb_build_object(
    'goal', c.distance_goal_mi,
    'total', total,
    'lap', v_lap,
    'lapTotal', lap_total,
    'lapStartedAt', lap_start,
    'today', today,
    'mine', mine,
    'day', public.world_day(c),
    'days', c.duration_days,
    'over', c.ends_at <= now(),
    'walkers', (select count(distinct ps.user_id) from public.progress_snapshots ps where ps.challenge_id = c.id and ps.distance_mi > 0),
    'myRank', case when mine > 0 then (
       select count(*) + 1 from (select ps.user_id, sum(ps.distance_mi) m from public.progress_snapshots ps where ps.challenge_id = c.id group by ps.user_id) x where x.m > mine) end,
    -- This lap's stops.
    'stops', (
      select jsonb_agg(jsonb_build_object(
        'no', ws.no, 'city', ws.city, 'country', ws.country, 'a3', ws.a3, 'countryName', ws.country_name,
        'lon', ws.lon, 'lat', ws.lat, 'landmark', ws.landmark, 'big', ws.big,
        'at', round(ws.share * c.distance_goal_mi),
        'reachedDay', r.day, 'reachedAt', r.reached_at, 'fromCountry', r.from_country,
        'by', case when r.by_user is null then null when r.by_user = me then 'You' else public.board_name(me, r.by_user) end,
        -- Mine: I walked in the leg that got us here (a mile from the day
        -- the stop before was reached to the day this one was).
        'mine', r.stop_no is not null and exists (
          select 1 from public.progress_snapshots ps
          where ps.challenge_id = c.id and ps.user_id = me and ps.distance_mi > 0
            and ps.day <= (r.reached_at at time zone 'utc')::date
            and ps.day >= coalesce((select (r0.reached_at at time zone 'utc')::date from public.world_reached r0
                                     where r0.challenge_id = c.id and r0.lap = v_lap and r0.stop_no = ws.no - 1),
                                   (lap_start at time zone 'utc')::date)))
        order by ws.no)
      from public.world_stops ws
      left join public.world_reached r on r.challenge_id = c.id and r.lap = v_lap and r.stop_no = ws.no),
    -- Miles by country (sums, no one's own number).
    'countries', coalesce((
      select jsonb_agg(jsonb_build_object('code', x.code, 'miles', x.miles, 'hounds', x.hounds) order by x.miles desc)
      from (
        select public.country_of(p.time_zone, p.region) as code, sum(ps.distance_mi) as miles, count(distinct ps.user_id) as hounds
        from public.progress_snapshots ps join public.profiles p on p.id = ps.user_id
        where ps.challenge_id = c.id and not coalesce(p.is_test, false)
        group by 1
        having public.country_of(p.time_zone, p.region) is not null and sum(ps.distance_mi) > 0
        order by 2 desc
        limit 6) x), '[]'::jsonb),
    'countryCount', (
      select count(distinct public.country_of(p.time_zone, p.region))
      from public.progress_snapshots ps join public.profiles p on p.id = ps.user_id
      where ps.challenge_id = c.id and ps.distance_mi > 0 and not coalesce(p.is_test, false)),
    -- The records: every lap of every world tour, fastest first (in days
    -- for 24,901 miles, so tours with other goals compare fairly).
    'records', coalesce((
      select jsonb_agg(x order by (x ->> 'days')::numeric)
      from (
        select jsonb_build_object('challengeId', wl.challenge_id, 'name', ch.name, 'lap', wl.lap,
                 'days', round((extract(epoch from wl.finished_at - wl.started_at) / 86400.0 * 24901 / wl.goal)::numeric, 2),
                 'walkers', wl.walkers, 'finishedAt', wl.finished_at, 'here', wl.challenge_id = c.id) as x
        from public.world_laps wl join public.challenges ch on ch.id = wl.challenge_id
        order by extract(epoch from wl.finished_at - wl.started_at) * 24901 / wl.goal
        limit 10) r), '[]'::jsonb),
    'laps', (select count(*) from public.world_laps wl where wl.challenge_id = c.id),
    'moment', moment
  );
end;
$$;
revoke execute on function public.world_state(uuid) from public, anon;
grant execute on function public.world_state(uuid) to authenticated;

-- Seen the moment (and everything before it), stamped it or shared it.
create or replace function public.note_world_moment(p_challenge uuid, p_lap int, p_stop int, p_action text default 'seen')
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_action not in ('seen', 'stamp', 'share') then raise exception 'Not a moment action.'; end if;
  if not exists (select 1 from public.world_reached r where r.challenge_id = p_challenge and r.lap = p_lap and r.stop_no = p_stop) then
    raise exception 'The pack isn''t there yet.';
  end if;
  insert into public.world_seen (challenge_id, user_id, lap, stop_no, stamped_at, shared_at)
  values (p_challenge, me, p_lap, p_stop,
          case when p_action = 'stamp' then now() end,
          case when p_action = 'share' then now() end)
  on conflict (challenge_id, user_id, lap, stop_no) do update set
    stamped_at = coalesce(public.world_seen.stamped_at, excluded.stamped_at),
    shared_at = coalesce(public.world_seen.shared_at, excluded.shared_at);
end;
$$;
revoke execute on function public.note_world_moment(uuid, int, int, text) from public, anon;
grant execute on function public.note_world_moment(uuid, int, int, text) to authenticated;

create or replace function public.note_world(p_challenge uuid, p_kind text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_kind not in ('map', 'globe', 'spin', 'passport') then return; end if;
  insert into public.world_notes (challenge_id, user_id, kind) values (p_challenge, auth.uid(), p_kind)
  on conflict (challenge_id, user_id, kind) do update set n = public.world_notes.n + 1, last_at = now();
exception when foreign_key_violation then
  null;
end;
$$;
revoke execute on function public.note_world(uuid, text) from public, anon;
grant execute on function public.note_world(uuid, text) to authenticated;

-- ── Admin ──

create or replace function public.admin_set_world_tour(p_challenge uuid, p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.challenges set world_tour = p_on
  where id = p_challenge and kind::text = 'distance' and distance_goal_unit = 'miles' and not coalesce(distance_per_person, false);
  if not found then raise exception 'Only a Distance pool in miles can walk round the world.'; end if;
end;
$$;
revoke execute on function public.admin_set_world_tour(uuid, boolean) from public, anon;
grant execute on function public.admin_set_world_tour(uuid, boolean) to authenticated;

create or replace function public.admin_world_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'challenges', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'goal', c.distance_goal_mi, 'live', c.ends_at > now(),
        'total', (select coalesce(sum(ps.distance_mi), 0) from public.progress_snapshots ps where ps.challenge_id = c.id),
        'reached', (select count(*) from public.world_reached r where r.challenge_id = c.id),
        'laps', (select count(*) from public.world_laps wl where wl.challenge_id = c.id),
        'fastestDays', (select round(min(extract(epoch from wl.finished_at - wl.started_at)) / 86400.0, 1) from public.world_laps wl where wl.challenge_id = c.id),
        'last', (select ws.city from public.world_reached r join public.world_stops ws on ws.no = r.stop_no
                  where r.challenge_id = c.id order by r.lap desc, r.stop_no desc limit 1),
        'pushes', (select count(*) from public.world_push_log g where g.challenge_id = c.id),
        'opened', (select count(*) from public.world_push_log g where g.challenge_id = c.id and g.opened_at is not null),
        'seen', (select count(*) from public.world_seen s where s.challenge_id = c.id),
        'stamped', (select count(*) from public.world_seen s where s.challenge_id = c.id and s.stamped_at is not null),
        'shared', (select count(*) from public.world_seen s where s.challenge_id = c.id and s.shared_at is not null))
        order by c.starts_at desc)
      from public.challenges c where c.world_tour), '[]'::jsonb),
    'views', coalesce((select jsonb_object_agg(kind, jsonb_build_object('people', people, 'times', times))
      from (select n.kind, count(distinct n.user_id) as people, sum(n.n) as times from public.world_notes n
            where not public.is_test_account(n.user_id) group by n.kind) v), '{}'::jsonb),
    'globetrotters', (select count(*) from public.user_achievements ua where ua.achievement_id = 'globetrotter')
  );
end;
$$;
revoke execute on function public.admin_world_overview() from public, anon;
grant execute on function public.admin_world_overview() to authenticated;
