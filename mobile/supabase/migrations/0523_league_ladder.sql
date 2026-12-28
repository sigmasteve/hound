-- Weekly leagues: the ladder, Diamond's champion and moon seasons (Steve, Dec
-- 2026: "At this rate, I will max out in 2 more weeks"; "Build is as
-- designed", "I love Moon seasons"; LG1-LG4 on the design canvas).
--
-- The ladder (`league_tiers`): each tier's own most-to-move-up share,
-- most-to-move-down share and Bones for moving up from it; Diamond's Bones
-- are the champion's. "Move up each week" and "Move down each week" stay the
-- caps. A tier opens once `league_config.open_min` people have earned it:
-- until then whoever earns it stays where they are with the move-up Bones
-- (`league_members.held`), and the week it opens, everyone held that week
-- moves up. A tier anyone has been in is open.
--
-- Diamond's champion: 1st in a Diamond league with Move points, the tier's
-- Bones, a crown on their name for the week after (`league_members.champion`).
--
-- Moon seasons (`league_seasons`): a season ends with the league week that
-- holds its full moon (`ends_week`, that week's Monday), so 4 or 5 weeks; the
-- first runs from `league_config.season_start` (Jan 4 2027). As that week
-- settles everyone goes `season_drop` (2) tiers back from the tier they
-- earned, never below Bronze, and someone away that week drops on their next
-- placement. When every league of that week has settled, everyone who played
-- in the season gets its badge, their best tier in it (a move up counts), and
-- `season_bones` for it (`league_season_results`), shown once as a moment.
-- 2027 is filled in from the full moons (UTC), with Hound's own names; Admin
-- renames them and moves their ends.

alter table public.league_config
  add column if not exists open_min int not null default 6 check (open_min between 0 and 50),
  add column if not exists seasons_on boolean not null default true,
  add column if not exists season_drop int not null default 2 check (season_drop between 0 and 4),
  add column if not exists season_start date not null default date '2027-01-04',
  add column if not exists season_bones jsonb not null default '{"1": 25, "2": 50, "3": 100, "4": 200, "5": 500}'::jsonb;

create table if not exists public.league_tiers (
  tier int primary key check (tier between 1 and 5),
  up_share int not null default 50 check (up_share between 10 and 100),
  down_share int not null default 33 check (down_share between 10 and 100),
  -- Bones for moving up from this tier; Diamond's are the champion's.
  bones_up int not null default 150 check (bones_up between 0 and 5000),
  updated_at timestamptz not null default now()
);
alter table public.league_tiers enable row level security;
revoke all on public.league_tiers from anon, authenticated;
insert into public.league_tiers (tier, up_share, bones_up)
  select t, (select up_share from public.league_config),
         case t when 1 then (select bones_up from public.league_config)
                when 2 then (select bones_up from public.league_config)
                when 3 then 200 when 4 then 250 else 300 end
  from generate_series(1, 5) t
  on conflict (tier) do nothing;

alter table public.league_members
  add column if not exists held boolean not null default false,
  add column if not exists champion boolean not null default false;

create table if not exists public.league_seasons (
  id serial primary key,
  name text not null check (length(name) between 1 and 40),
  -- The Monday of the league week holding the full moon; the season ends as
  -- that week settles.
  ends_week date not null unique check (extract(isodow from ends_week) = 1),
  moon date,
  closed_at timestamptz
);
alter table public.league_seasons enable row level security;
revoke all on public.league_seasons from anon, authenticated;
insert into public.league_seasons (name, ends_week, moon) values
  ('Howl Moon',    '2027-02-15', '2027-02-20'),
  ('Bone Moon',    '2027-03-22', '2027-03-22'),
  ('Paw Moon',     '2027-04-19', '2027-04-20'),
  ('Fetch Moon',   '2027-05-17', '2027-05-20'),
  ('Zoomies Moon', '2027-06-14', '2027-06-19'),
  ('Tail Moon',    '2027-07-12', '2027-07-18'),
  ('Sniff Moon',   '2027-08-16', '2027-08-17'),
  ('Pack Moon',    '2027-09-13', '2027-09-15'),
  ('Collar Moon',  '2027-10-11', '2027-10-15'),
  ('Biscuit Moon', '2027-11-08', '2027-11-14'),
  ('Den Moon',     '2027-12-13', '2027-12-13')
on conflict (ends_week) do nothing;

create table if not exists public.league_season_results (
  season_id int not null references public.league_seasons (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  best_tier int not null check (best_tier between 1 and 5),
  weeks int not null default 0,
  bones int not null default 0,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (season_id, user_id)
);
alter table public.league_season_results enable row level security;
revoke all on public.league_season_results from anon, authenticated;

-- ── Helpers ──

create or replace function public.league_up_n(p_n int, p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_tier >= 5 or p_n < 2 then 0
              else least(c.up, greatest(1, (p_n * coalesce(t.up_share, 50)) / 100)) end
  from public.league_config c left join public.league_tiers t on t.tier = p_tier;
$$;
revoke execute on function public.league_up_n(int, int) from public, anon, authenticated;

create or replace function public.league_down_n(p_n int, p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_tier <= 1 or p_n < 2 then 0
              else least(c.down, greatest(1, (p_n * coalesce(t.down_share, 33)) / 100)) end
  from public.league_config c left join public.league_tiers t on t.tier = p_tier;
$$;
revoke execute on function public.league_down_n(int, int) from public, anon, authenticated;

-- How many have earned a tier: held below it, or moved up into it.
create or replace function public.league_tier_waiting(p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(distinct user_id)::int from public.league_members where tier = p_tier - 1 and (held or result = 'up');
$$;
revoke execute on function public.league_tier_waiting(int) from public, anon, authenticated;

create or replace function public.league_tier_open(p_tier int)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_tier <= 1
      or (select open_min from public.league_config) <= 1
      or exists (select 1 from public.league_members where tier = p_tier)
      or public.league_tier_waiting(p_tier) >= (select open_min from public.league_config);
$$;
revoke execute on function public.league_tier_open(int) from public, anon, authenticated;

-- The season a league week is in, if any.
create or replace function public.league_season_of(p_week date)
returns table (id int, name text, starts date, ends_week date, moon date)
language sql
stable
security definer set search_path = public
as $$
  select s.id, s.name,
         coalesce((select max(p.ends_week) + 7 from public.league_seasons p where p.ends_week < s.ends_week),
                  c.season_start) as starts,
         s.ends_week, s.moon
  from public.league_seasons s, public.league_config c
  where c.seasons_on and s.ends_week >= p_week
  order by s.ends_week limit 1;
$$;
revoke execute on function public.league_season_of(date) from public, anon, authenticated;

-- The tier after a week: up, down or the same, then back season_drop tiers
-- if a season ended in [p_from, p_to).
create or replace function public.league_next_tier(p_tier int, p_result text, p_from date, p_to date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(1, least(5, p_tier + case p_result when 'up' then 1 when 'down' then -1 else 0 end)
         - case when c.seasons_on and exists (
                  select 1 from public.league_seasons s
                  where s.ends_week >= p_from and s.ends_week < p_to and s.ends_week >= c.season_start)
                then c.season_drop else 0 end)
  from public.league_config c;
$$;
revoke execute on function public.league_next_tier(int, text, date, date) from public, anon, authenticated;

-- ── Settling ──

create or replace function public.league_settle(p_league uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  l public.leagues;
  tb int;
  champ_bones int;
  n int;
  up_n int;
  down_n int;
  r record;
  res text;
  amt int;
  is_held boolean;
  next_open boolean;
  any_held boolean := false;
begin
  select * into c from public.league_config;
  select * into l from public.leagues where id = p_league for update;
  if not found or l.settled_at is not null then return; end if;
  select coalesce(bones_up, c.bones_up) into tb from public.league_tiers where tier = l.tier;
  tb := coalesce(tb, c.bones_up);
  select bones_up into champ_bones from public.league_tiers where tier = 5;
  select count(*) into n from public.league_members where league_id = p_league;
  up_n := public.league_up_n(n, l.tier);
  down_n := public.league_down_n(n, l.tier);
  next_open := l.tier >= 5 or public.league_tier_open(l.tier + 1);
  for r in select * from public.league_standings(p_league) loop
    res := case
      when r.place <= up_n and r.total > 0 then 'up'
      when l.tier > 1 and (r.place > n - down_n or r.total = 0) then 'down'
      else 'stay' end;
    is_held := false;
    if res = 'up' and not next_open then
      res := 'stay';
      is_held := true;
      any_held := true;
    end if;
    amt := case when res = 'up' or is_held then tb else 0 end
         + case when r.total > 0 then coalesce((c.bones_place ->> r.place::text)::int, 0) else 0 end
         + case when l.tier = 5 and r.place = 1 and r.total > 0 and n > 1 then coalesce(champ_bones, 0) else 0 end;
    if public.is_test_account(r.user_id) then amt := 0; end if;
    update public.league_members
      set total = r.total, place = r.place, people = n, result = res, bones = amt, held = is_held,
          champion = (l.tier = 5 and r.place = 1 and r.total > 0 and n > 1)
      where league_id = p_league and user_id = r.user_id;
    if amt > 0 then
      update public.profiles set bones_balance = bones_balance + amt where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'league_week', 0, 0, amt);
    end if;
    perform public.league_move(r.user_id, l.week + 7, public.league_next_tier(l.tier, res, l.week, l.week + 7));
  end loop;
  update public.leagues set settled_at = now() where id = p_league;

  -- Enough have earned the next tier now: it opens, and everyone held this
  -- week moves up.
  if any_held and public.league_tier_open(l.tier + 1) then
    for r in select user_id from public.league_members where week = l.week and tier = l.tier and held loop
      update public.league_members set result = 'up', held = false, seen_at = null, pushed_at = null
        where user_id = r.user_id and week = l.week;
      perform public.league_move(r.user_id, l.week + 7, public.league_next_tier(l.tier, 'up', l.week, l.week + 7));
    end loop;
  end if;
end;
$$;
revoke execute on function public.league_settle(uuid) from public, anon, authenticated;

-- A season whose last week has settled everywhere: badges and Bones.
create or replace function public.league_season_close()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  s record;
  r record;
  amt int;
  n int := 0;
begin
  select * into c from public.league_config;
  if not c.seasons_on then return 0; end if;
  for s in
    select x.id, x.ends_week from public.league_seasons x
    where x.closed_at is null and x.ends_week >= c.season_start and public.league_due(x.ends_week)
      and not exists (select 1 from public.leagues l where l.week = x.ends_week and l.settled_at is null)
    order by x.ends_week
    for update skip locked
  loop
    for r in
      select m.user_id,
             max(least(5, m.tier + case when m.result = 'up' then 1 else 0 end)) as best,
             count(*)::int as weeks
      from public.league_members m
      where m.week between (select starts from public.league_season_of(s.ends_week)) and s.ends_week
        and m.result is not null
      group by m.user_id
    loop
      amt := case when public.is_test_account(r.user_id) then 0
                  else coalesce((c.season_bones ->> r.best::text)::int, 0) end;
      insert into public.league_season_results (season_id, user_id, best_tier, weeks, bones)
        values (s.id, r.user_id, r.best, r.weeks, amt)
        on conflict (season_id, user_id) do nothing;
      if found and amt > 0 then
        update public.profiles set bones_balance = bones_balance + amt where id = r.user_id;
        insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
          values (r.user_id, 'league_season', 0, 0, amt);
      end if;
    end loop;
    update public.league_seasons set closed_at = now() where id = s.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.league_season_close() from public, anon, authenticated;

create or replace function public.league_settle_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in select id from public.leagues where settled_at is null and public.league_due(week) order by week, tier loop
    perform public.league_settle(r.id);
    n := n + 1;
  end loop;
  perform public.league_season_close();
  return n;
end;
$$;
revoke execute on function public.league_settle_due() from public, anon, authenticated;

-- Placing someone for their week: the tier their last week left them on,
-- after any season that ended since.
create or replace function public.league_place(p_user uuid)
returns public.league_members
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  wk date := public.league_week(p_user);
  m public.league_members;
  last public.league_members;
  v_tier int := 1;
  v_league uuid;
begin
  select * into m from public.league_members where user_id = p_user and week = wk;
  if found then return m; end if;
  select * into c from public.league_config;
  select * into last from public.league_members where user_id = p_user and week < wk order by week desc limit 1;
  if found then
    if last.result is null and public.league_due(last.week) then
      perform public.league_settle(last.league_id);
      select * into last from public.league_members where user_id = p_user and week = last.week;
    end if;
    v_tier := public.league_next_tier(last.tier, last.result, last.week, wk);
  end if;
  perform pg_advisory_xact_lock(hashtext('league:' || wk || ':' || v_tier));
  select l.id into v_league from public.leagues l
    where l.week = wk and l.tier = v_tier and l.settled_at is null
      and (select count(*) from public.league_members x where x.league_id = l.id) < c.size
    order by l.created_at limit 1;
  if v_league is null then
    insert into public.leagues (week, tier) values (wk, v_tier) returning id into v_league;
  end if;
  insert into public.league_members (league_id, user_id, week, tier)
    values (v_league, p_user, wk, v_tier)
    on conflict (user_id, week) do nothing;
  select * into m from public.league_members where user_id = p_user and week = wk;
  return m;
end;
$$;
revoke execute on function public.league_place(uuid) from public, anon, authenticated;

-- ── What the app reads ──
-- league_state as before, plus: each row's crown, Diamond's champion card,
-- the moment's held tier, the season strip, the season's moment once, and
-- your seasons. Wrapped round 0440's body so its answer is unchanged.
alter function public.league_state() rename to league_state_0440;
revoke execute on function public.league_state_0440() from public, anon, authenticated;

create or replace function public.league_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  base jsonb;
  m public.league_members;
  last public.league_members;
  champs uuid[];
  champ jsonb;
  season jsonb;
  smoment jsonb;
  s record;
  nxt record;
  weeks_held int;
  times int;
  best int;
begin
  base := public.league_state_0440();
  if not coalesce((base ->> 'on')::boolean, false) then return base; end if;
  select * into m from public.league_members where user_id = me and week = (base ->> 'week')::date;

  -- The crown: last week's Diamond champions, on their rows this week.
  select coalesce(array_agg(user_id), '{}') into champs from public.league_members where week = m.week - 7 and champion;
  if array_length(champs, 1) > 0 then
    base := jsonb_set(base, '{rows}', coalesce((
      select jsonb_agg(case when x.user_id = any (champs) then r.v || '{"crown": true}'::jsonb else r.v end order by r.ord)
      from jsonb_array_elements(base -> 'rows') with ordinality r(v, ord)
      left join public.league_standings(m.league_id) x on x.place = (r.v ->> 'place')::int
      ), '[]'::jsonb));
  end if;

  if m.tier = 5 then
    with recursive run(week) as (
      select m.week
      union all
      select r.week - 7 from run r
      where exists (select 1 from public.league_members x where x.user_id = me and x.week = r.week - 7 and x.tier = 5))
    select count(*) into weeks_held from run;
    select count(*) into times from public.league_members where user_id = me and champion;
    champ := jsonb_build_object(
      'me', me = any (champs),
      'name', (select public.board_name(me, c) from unnest(champs) c limit 1),
      'weeks', weeks_held,
      'times', times,
      'bones', (select bones_up from public.league_tiers where tier = 5));
  end if;

  -- Held last week: the tier opens once enough have earned it.
  select * into last from public.league_members where user_id = me and week = m.week - 7;
  if found and last.held and base -> 'moment' is not null and base -> 'moment' <> 'null'::jsonb then
    base := jsonb_set(base, '{moment}', (base -> 'moment') || jsonb_build_object(
      'held', true, 'open_need', (select open_min from public.league_config),
      'open_have', public.league_tier_waiting(last.tier + 1)));
  end if;

  select * into s from public.league_season_of(m.week);
  if s.id is not null and m.week >= s.starts then
    select coalesce(max(least(5, x.tier + case when x.result = 'up' then 1 else 0 end)), m.tier) into best
      from public.league_members x where x.user_id = me and x.week between s.starts and m.week;
    season := jsonb_build_object('id', s.id, 'name', s.name, 'moon', s.moon,
      'ends', s.ends_week + 7, 'week', (m.week - s.starts) / 7 + 1, 'weeks', (s.ends_week - s.starts) / 7 + 1,
      'best', greatest(best, m.tier), 'drop', (select season_drop from public.league_config));
  elsif s.id is not null then
    season := jsonb_build_object('id', s.id, 'name', s.name, 'moon', s.moon, 'starts', s.starts,
      'ends', s.ends_week + 7, 'week', 0, 'weeks', (s.ends_week - s.starts) / 7 + 1, 'best', null,
      'drop', (select season_drop from public.league_config));
  end if;

  select r.season_id, x.name, r.best_tier, r.bones, r.weeks, x.ends_week into nxt
    from public.league_season_results r join public.league_seasons x on x.id = r.season_id
    where r.user_id = me and r.seen_at is null order by x.ends_week desc limit 1;
  if nxt.season_id is not null then
    smoment := jsonb_build_object('id', nxt.season_id, 'name', nxt.name, 'best', nxt.best_tier,
      'bones', nxt.bones, 'weeks', nxt.weeks, 'tier', m.tier,
      'next', (select jsonb_build_object('name', q.name, 'weeks', (q.ends_week - q.starts) / 7 + 1)
               from public.league_season_of(nxt.ends_week + 7) q));
  end if;

  return base || jsonb_build_object(
    'champion', champ,
    'season', season,
    'season_moment', smoment,
    'seasons', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'best', r.best_tier) order by x.ends_week desc)
                         from public.league_season_results r join public.league_seasons x on x.id = r.season_id
                         where r.user_id = me), '[]'::jsonb),
    'bones', jsonb_build_object('up', coalesce((select bones_up from public.league_tiers where tier = m.tier), (base -> 'bones' ->> 'up')::int),
                                'place', base -> 'bones' -> 'place'));
end;
$$;
revoke execute on function public.league_state() from public, anon;
grant execute on function public.league_state() to authenticated;

create or replace function public.league_season_seen(p_season int, p_shared boolean default false)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  update public.league_season_results set seen_at = coalesce(seen_at, now())
    where user_id = auth.uid() and season_id = p_season;
end;
$$;
revoke execute on function public.league_season_seen(int, boolean) from public, anon;
grant execute on function public.league_season_seen(int, boolean) to authenticated;

-- ── Admin ──

create or replace function public.admin_league_ladder()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.league_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.league_config;
  return jsonb_build_object(
    'open_min', c.open_min,
    'seasons_on', c.seasons_on,
    'season_drop', c.season_drop,
    'season_start', c.season_start,
    'season_bones', c.season_bones,
    'tiers', (select jsonb_agg(jsonb_build_object('tier', t.tier, 'up_share', t.up_share, 'down_share', t.down_share,
                                'bones_up', t.bones_up, 'open', public.league_tier_open(t.tier),
                                'waiting', public.league_tier_waiting(t.tier)) order by t.tier)
              from public.league_tiers t),
    'champions', (select count(*) from public.league_members where champion),
    'seasons', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'moon', s.moon,
                          'ends_week', s.ends_week, 'starts', q.starts, 'weeks', (s.ends_week - q.starts) / 7 + 1,
                          'closed', s.closed_at is not null,
                          'players', (select count(*) from public.league_season_results r where r.season_id = s.id),
                          'diamond', (select count(*) from public.league_season_results r where r.season_id = s.id and r.best_tier = 5),
                          'bones', (select coalesce(sum(bones), 0) from public.league_season_results r where r.season_id = s.id))
                          order by s.ends_week)
                         from public.league_seasons s
                         cross join lateral (select coalesce((select max(p.ends_week) + 7 from public.league_seasons p
                                                               where p.ends_week < s.ends_week), c.season_start) as starts) q
                         where s.ends_week >= c.season_start), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_league_ladder() from public, anon;
grant execute on function public.admin_league_ladder() to authenticated;

create or replace function public.admin_set_league_tier(p_tier int, p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.league_tiers set
    up_share = coalesce((p->>'up_share')::int, up_share),
    down_share = coalesce((p->>'down_share')::int, down_share),
    bones_up = coalesce((p->>'bones_up')::int, bones_up),
    updated_at = now()
  where tier = p_tier;
end;
$$;
revoke execute on function public.admin_set_league_tier(int, jsonb) from public, anon;
grant execute on function public.admin_set_league_tier(int, jsonb) to authenticated;

-- A season: new (p_id null), renamed, or moved to end on another week. Only
-- a season that hasn't ended. p_ends_week is any day of the full moon's week.
create or replace function public.admin_save_league_season(p_id int, p_name text, p_ends_week date, p_moon date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  wk date := date_trunc('week', p_ends_week)::date;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Give it a name.'; end if;
  if wk < date_trunc('week', now() at time zone 'UTC')::date then raise exception 'That week is over.'; end if;
  if p_id is null then
    insert into public.league_seasons (name, ends_week, moon) values (trim(p_name), wk, p_moon);
  else
    if exists (select 1 from public.league_seasons where id = p_id and closed_at is not null) then
      raise exception 'That season has ended.';
    end if;
    update public.league_seasons set name = trim(p_name), ends_week = wk, moon = coalesce(p_moon, moon) where id = p_id;
  end if;
  return public.admin_league_ladder();
exception when unique_violation then
  raise exception 'Another season ends that week.';
end;
$$;
revoke execute on function public.admin_save_league_season(int, text, date, date) from public, anon;
grant execute on function public.admin_save_league_season(int, text, date, date) to authenticated;

create or replace function public.admin_delete_league_season(p_id int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  delete from public.league_seasons where id = p_id and closed_at is null;
  return public.admin_league_ladder();
end;
$$;
revoke execute on function public.admin_delete_league_season(int) from public, anon;
grant execute on function public.admin_delete_league_season(int) to authenticated;

create or replace function public.admin_set_league_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.league_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    size = coalesce((p->>'size')::int, size),
    up = coalesce((p->>'up')::int, up),
    down = coalesce((p->>'down')::int, down),
    up_share = coalesce((p->>'up_share')::int, up_share),
    bones_up = coalesce((p->>'bones_up')::int, bones_up),
    bones_place = coalesce(p->'bones_place', bones_place),
    push_line = coalesce((p->>'push_line')::boolean, push_line),
    push_result = coalesce((p->>'push_result')::boolean, push_result),
    line_hour = coalesce((p->>'line_hour')::int, line_hour),
    open_min = coalesce((p->>'open_min')::int, open_min),
    seasons_on = coalesce((p->>'seasons_on')::boolean, seasons_on),
    season_drop = coalesce((p->>'season_drop')::int, season_drop),
    season_bones = coalesce(p->'season_bones', season_bones),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.league_config c);
end;
$$;
revoke execute on function public.admin_set_league_config(jsonb) from public, anon;
grant execute on function public.admin_set_league_config(jsonb) to authenticated;
