-- Weekly leagues (Steve, Dec 2026: "start to build leagues"; the Back3 and
-- Back4 boards of the "Coming back" row on the design canvas).
--
-- The Move board splits into leagues of about 30 people, Monday to Sunday,
-- on the same Move points (steps + Move points, move_board_totals). Five
-- tiers: Bronze, Silver, Gold, Platinum, Diamond. At the end of the week the
-- top 5 move up a tier and the bottom 5 (and anyone with no Move points all
-- week) move down; Bones for moving up and for the top 3. Everyone starts in
-- Bronze.
--
-- A week is each person's own Monday to Sunday (their days in
-- move_board_totals). You join a league the first time Hound sees you that
-- week (league_state, or the half-hourly tick for anyone who moved): the
-- first league of your tier with room, else a new one. A week settles on
-- Monday at 12:00 UTC, once Sunday is over everywhere; the result shows once
-- as a moment on Today, and moving up or the top 3 is a push.
--
--   league_config    the switch, the size, how many go up and down, Bones, pushes
--   leagues          one league: its week and tier
--   league_members   who's in it, and once settled their total, place and result
--   league_taps      the screen opened, the moment seen and shared (Admin)

create table if not exists public.league_config (
  id boolean primary key default true check (id),
  -- Off until Admin turns it on.
  enabled boolean not null default false,
  size int not null default 30 check (size between 5 and 100),
  up int not null default 5 check (up between 0 and 20),
  down int not null default 5 check (down between 0 and 20),
  bones_up int not null default 150 check (bones_up between 0 and 5000),
  bones_place jsonb not null default '{"1": 100, "2": 60, "3": 30}'::jsonb,
  push_line boolean not null default true,
  push_result boolean not null default true,
  -- Sunday, from this hour (their time), a push if one or two places from the line.
  line_hour int not null default 14 check (line_hour between 9 and 19),
  updated_at timestamptz not null default now()
);
insert into public.league_config (id) values (true) on conflict do nothing;
alter table public.league_config enable row level security;
revoke all on public.league_config from anon, authenticated;

create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  week date not null,
  tier int not null check (tier between 1 and 5),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index if not exists leagues_week on public.leagues (week, tier);
alter table public.leagues enable row level security;
revoke all on public.leagues from anon, authenticated;

create table if not exists public.league_members (
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  week date not null,
  tier int not null check (tier between 1 and 5),
  joined_at timestamptz not null default clock_timestamp(),
  -- Set when the week settles.
  total bigint,
  place int,
  people int,
  result text check (result in ('up', 'stay', 'down')),
  bones int not null default 0,
  seen_at timestamptz,
  shared_at timestamptz,
  pushed_at timestamptz,
  primary key (user_id, week)
);
create index if not exists league_members_league on public.league_members (league_id);
alter table public.league_members enable row level security;
revoke all on public.league_members from anon, authenticated;

create table if not exists public.league_taps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  what text not null,
  n int not null default 1,
  primary key (user_id, day, what)
);
alter table public.league_taps enable row level security;
revoke all on public.league_taps from anon, authenticated;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result'));

-- ── Helpers ──

create or replace function public.league_tier_name(p_tier int)
returns text
language sql
immutable
as $$
  select (array['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'])[greatest(1, least(5, p_tier))];
$$;
revoke execute on function public.league_tier_name(int) from public, anon, authenticated;

-- A person's week: the Monday of their own today.
create or replace function public.league_week(p_user uuid)
returns date
language sql
stable
security definer set search_path = public
as $$
  select date_trunc('week', public.board_local_now(p_user))::date;
$$;
revoke execute on function public.league_week(uuid) from public, anon, authenticated;

-- How many go up and down in a league of n at this tier: the config's
-- numbers, but never more than a third each, so a small league still has a
-- middle. Nobody goes up from Diamond or down from Bronze.
create or replace function public.league_up_n(p_n int, p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_tier >= 5 or p_n < 2 then 0
              else least((select up from public.league_config), greatest(1, p_n / 3)) end;
$$;
revoke execute on function public.league_up_n(int, int) from public, anon, authenticated;

create or replace function public.league_down_n(p_n int, p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_tier <= 1 or p_n < 2 then 0
              else least((select down from public.league_config), greatest(1, p_n / 3)) end;
$$;
revoke execute on function public.league_down_n(int, int) from public, anon, authenticated;

-- A league's standings: each member's Move points over their Monday to
-- Sunday, most first; a tie goes to whoever joined first.
create or replace function public.league_standings(p_league uuid)
returns table (user_id uuid, total bigint, place int, joined_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select m.user_id, t.total,
         (row_number() over (order by t.total desc, m.joined_at, m.user_id))::int as place,
         m.joined_at
  from public.league_members m
  cross join lateral (
    select coalesce(sum(b.total), 0)::bigint as total
    from public.move_board_totals b
    where b.user_id = m.user_id and b.day between m.week and m.week + 6) t
  where m.league_id = p_league;
$$;
revoke execute on function public.league_standings(uuid) from public, anon, authenticated;

-- A week settles on Monday at 12:00 UTC after it, once its Sunday is over
-- everywhere people are.
create or replace function public.league_due(p_week date)
returns boolean
language sql
stable
as $$
  select now() >= ((p_week + 7)::timestamp + interval '12 hours') at time zone 'UTC';
$$;
revoke execute on function public.league_due(date) from public, anon, authenticated;

-- Settle one league: places, who goes up or down, Bones.
create or replace function public.league_settle(p_league uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  l public.leagues;
  n int;
  up_n int;
  down_n int;
  r record;
  res text;
  amt int;
begin
  select * into c from public.league_config;
  select * into l from public.leagues where id = p_league for update;
  if not found or l.settled_at is not null then return; end if;
  select count(*) into n from public.league_members where league_id = p_league;
  up_n := public.league_up_n(n, l.tier);
  down_n := public.league_down_n(n, l.tier);
  for r in select * from public.league_standings(p_league) loop
    res := case
      when r.place <= up_n and r.total > 0 then 'up'
      when l.tier > 1 and (r.place > n - down_n or r.total = 0) then 'down'
      else 'stay' end;
    amt := case when res = 'up' then c.bones_up else 0 end
         + case when r.total > 0 then coalesce((c.bones_place ->> r.place::text)::int, 0) else 0 end;
    if public.is_test_account(r.user_id) then amt := 0; end if;
    update public.league_members
      set total = r.total, place = r.place, people = n, result = res, bones = amt
      where league_id = p_league and user_id = r.user_id;
    if amt > 0 then
      update public.profiles set bones_balance = bones_balance + amt where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'league_week', 0, 0, amt);
    end if;
  end loop;
  update public.leagues set settled_at = now() where id = p_league;
end;
$$;
revoke execute on function public.league_settle(uuid) from public, anon, authenticated;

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
  return n;
end;
$$;
revoke execute on function public.league_settle_due() from public, anon, authenticated;

-- Put someone in a league for their current week (or return the one
-- they're in): the tier their last week left them on, the first league of
-- it with room, else a new one.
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
    v_tier := greatest(1, least(5, last.tier + case last.result when 'up' then 1 when 'down' then -1 else 0 end));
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

create or replace function public.league_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.league_config;
  m public.league_members;
  n int;
  up_n int;
  down_n int;
  my_place int;
  my_total bigint;
  tgt record;
  gap jsonb;
  kind text;
  moment jsonb;
  today date;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.league_config;
  if not c.enabled or public.is_test_account(me) then
    return jsonb_build_object('on', false);
  end if;
  perform public.league_settle_due();
  m := public.league_place(me);
  today := public.board_local_now(me)::date;
  select count(*) into n from public.league_members where league_id = m.league_id;
  up_n := public.league_up_n(n, m.tier);
  down_n := public.league_down_n(n, m.tier);

  create temp table if not exists league_rows (user_id uuid, total bigint, place int, joined_at timestamptz) on commit drop;
  truncate league_rows;
  insert into league_rows select * from public.league_standings(m.league_id);
  select place, total into my_place, my_total from league_rows where user_id = me;

  -- The Move points to the next thing worth reaching: out of the drop zone,
  -- into the top, past the next person, or your lead.
  if down_n > 0 and my_place > n - down_n then
    kind := 'safe';
    select * into tgt from league_rows where place = n - down_n;
  elsif up_n > 0 and my_place > up_n then
    kind := 'up';
    select * into tgt from league_rows where place = up_n;
  elsif my_place > 1 then
    kind := 'next';
    select * into tgt from league_rows where place = my_place - 1;
  elsif n > 1 then
    kind := 'lead';
    select * into tgt from league_rows where place = 2;
  end if;
  if kind = 'lead' then
    gap := jsonb_build_object('kind', kind, 'name', public.board_name(me, tgt.user_id),
      'points', my_total - tgt.total, 'walk', null);
  elsif kind is not null then
    gap := jsonb_build_object('kind', kind, 'name', public.board_name(me, tgt.user_id),
      'points', tgt.total - my_total + 1, 'walk', public.board_walk(tgt.total - my_total + 1));
  end if;

  -- Last week's result, once.
  select jsonb_build_object('week', x.week, 'week_no', extract(week from x.week)::int,
      'tier', x.tier, 'tier_name', public.league_tier_name(x.tier),
      'next_tier', greatest(1, least(5, x.tier + case x.result when 'up' then 1 when 'down' then -1 else 0 end)),
      'next_tier_name', public.league_tier_name(x.tier + case x.result when 'up' then 1 when 'down' then -1 else 0 end),
      'result', x.result, 'place', x.place, 'people', x.people, 'total', x.total, 'bones', x.bones)
    into moment
    from public.league_members x
    where x.user_id = me and x.week = m.week - 7 and x.result is not null and x.seen_at is null;

  return jsonb_build_object(
    'on', true,
    'week', m.week,
    'week_no', extract(week from m.week)::int,
    'days_left', greatest(0, m.week + 6 - today),
    'tier', m.tier,
    'tier_name', public.league_tier_name(m.tier),
    'people', n,
    'up', up_n,
    'down', down_n,
    'me', jsonb_build_object('place', my_place, 'total', my_total),
    'rows', coalesce((
      select jsonb_agg(public.board_row(me, r.user_id, r.place, r.total, public.country_of_user(r.user_id))
                       || jsonb_build_object('zone', case when r.place <= up_n then 'up'
                                                          when r.place > n - down_n then 'down' end)
                       order by r.place)
      from league_rows r), '[]'::jsonb),
    'gap', gap,
    'moment', moment,
    'bones', jsonb_build_object('up', c.bones_up, 'place', c.bones_place),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('week', h.week, 'tier', h.tier, 'tier_name', public.league_tier_name(h.tier),
                                          'place', h.place, 'people', h.people, 'result', h.result) order by h.week desc)
      from (select * from public.league_members where user_id = me and result is not null order by week desc limit 8) h), '[]'::jsonb));
end;
$$;
revoke execute on function public.league_state() from public, anon;
grant execute on function public.league_state() to authenticated;

-- The moment was seen (or shared).
create or replace function public.league_seen(p_week date, p_shared boolean default false)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  update public.league_members
    set seen_at = coalesce(seen_at, now()),
        shared_at = case when p_shared then coalesce(shared_at, now()) else shared_at end
    where user_id = me and week = p_week;
end;
$$;
revoke execute on function public.league_seen(date, boolean) from public, anon;
grant execute on function public.league_seen(date, boolean) to authenticated;

create or replace function public.note_league(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if p_what is null or p_what not in ('open', 'open_today', 'open_rank', 'open_push', 'how') then return; end if;
  insert into public.league_taps (user_id, day, what, n)
    values (me, public.board_local_now(me)::date, p_what, 1)
    on conflict (user_id, day, what) do update set n = public.league_taps.n + 1;
end;
$$;
revoke execute on function public.note_league(text) from public, anon;
grant execute on function public.note_league(text) to authenticated;

-- ── Every 30 minutes ──
-- Settle weeks that are over, put everyone who moved lately in a league for
-- their week, then the pushes: on Sunday afternoon (their time) "you're 6th,
-- 1,200 Move points from moving up" for anyone one or two places below the
-- top or in the drop zone one or two from safety; after the week settles,
-- "You're moving up to Platinum" (or the top 3) once.
create or replace function public.league_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  r record;
  s record;
  n_sent int := 0;
  n int;
  up_n int;
  down_n int;
  local_now timestamp;
  tgt bigint;
  title text;
  body text;
begin
  select * into c from public.league_config;
  if not c.enabled then return 0; end if;
  perform public.league_settle_due();

  for r in
    select distinct b.user_id from public.move_board_totals b
    where b.day >= current_date - 2 and b.total > 0
      and not public.is_test_account(b.user_id)
      and not exists (select 1 from public.league_members m where m.user_id = b.user_id and m.week = public.league_week(b.user_id))
  loop
    perform public.league_place(r.user_id);
  end loop;

  if c.push_line then
    for r in select l.id, l.tier from public.leagues l where l.settled_at is null and l.week >= current_date - 8 loop
      select count(*) into n from public.league_members where league_id = r.id;
      up_n := public.league_up_n(n, r.tier);
      down_n := public.league_down_n(n, r.tier);
      for s in select * from public.league_standings(r.id) loop
        local_now := public.board_local_now(s.user_id);
        if extract(isodow from local_now) <> 7 or extract(hour from local_now) < c.line_hour then continue; end if;
        title := null;
        if up_n > 0 and s.place between up_n + 1 and up_n + 2 then
          select total into tgt from public.league_standings(r.id) x where x.place = up_n;
          title := 'You''re ' || s.place || case when s.place % 10 = 1 and s.place % 100 <> 11 then 'st'
                                                 when s.place % 10 = 2 and s.place % 100 <> 12 then 'nd'
                                                 when s.place % 10 = 3 and s.place % 100 <> 13 then 'rd' else 'th' end
                   || ' in ' || public.league_tier_name(r.tier) || ', one step from moving up';
          body := to_char(tgt - s.total + 1, 'FM999,999,999') || ' Move points by midnight moves you up to '
                  || public.league_tier_name(r.tier + 1) || '. ' || public.board_walk(tgt - s.total + 1);
        elsif down_n > 0 and s.place between n - down_n + 1 and n - down_n + 2 then
          select total into tgt from public.league_standings(r.id) x where x.place = n - down_n;
          title := 'You''re close to staying in ' || public.league_tier_name(r.tier);
          body := to_char(tgt - s.total + 1, 'FM999,999,999') || ' Move points by midnight keeps you there. '
                  || public.board_walk(tgt - s.total + 1);
        end if;
        if title is not null and public.board_push(s.user_id, 'league_line', title, body, jsonb_build_object('type', 'league')) then
          n_sent := n_sent + 1;
        end if;
      end loop;
    end loop;
  end if;

  if c.push_result then
    for r in
      select m.* from public.league_members m
      where m.result is not null and m.pushed_at is null and m.week >= current_date - 15
        and (m.result = 'up' or m.place <= 3) and m.total > 0
    loop
      local_now := public.board_local_now(r.user_id);
      if extract(hour from local_now) < 9 or extract(hour from local_now) >= 20 then continue; end if;
      update public.league_members set pushed_at = now() where user_id = r.user_id and week = r.week;
      if r.result = 'up' then
        title := 'You''re moving up to ' || public.league_tier_name(r.tier + 1) || ' 🎉';
      else
        title := 'You finished ' || case r.place when 1 then '1st' when 2 then '2nd' else '3rd' end
                 || ' in ' || public.league_tier_name(r.tier) || ' 🎉';
      end if;
      body := to_char(r.total, 'FM999,999,999') || ' Move points last week'
              || case when r.bones > 0 then ' · +' || r.bones || ' Bones' else '' end
              || '. A new league starts today.';
      if public.board_push(r.user_id, 'league_result', title, body, jsonb_build_object('type', 'league')) then
        n_sent := n_sent + 1;
      end if;
    end loop;
  end if;
  return n_sent;
end;
$$;
revoke execute on function public.league_tick() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('hound-leagues');
exception when others then null;
end $$;
select cron.schedule('hound-leagues', '17,47 * * * *', $$ select public.league_tick(); $$);

-- ── Admin ──

create or replace function public.admin_league_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.league_config;
  wk date := date_trunc('week', now() at time zone 'America/New_York')::date;
  last_wk date;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.league_config;
  select max(week) into last_wk from public.leagues where settled_at is not null;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'week', wk,
    'this_week', jsonb_build_object(
      'leagues', (select count(*) from public.leagues where week = wk),
      'people', (select count(*) from public.league_members where week = wk),
      'by_tier', (select coalesce(jsonb_object_agg(tier, jsonb_build_object('leagues', nl, 'people', np)), '{}'::jsonb) from
                  (select l.tier, count(distinct l.id) nl, count(m.user_id) np
                   from public.leagues l left join public.league_members m on m.league_id = l.id
                   where l.week = wk group by l.tier) t),
      'moved', (select count(*) from public.league_members m
                where m.week = wk and exists (select 1 from public.move_board_totals b
                  where b.user_id = m.user_id and b.day between m.week and m.week + 6 and b.total > 0))),
    'last_week', case when last_wk is null then null else jsonb_build_object(
      'week', last_wk,
      'people', (select count(*) from public.league_members where week = last_wk),
      'up', (select count(*) from public.league_members where week = last_wk and result = 'up'),
      'stay', (select count(*) from public.league_members where week = last_wk and result = 'stay'),
      'down', (select count(*) from public.league_members where week = last_wk and result = 'down'),
      'bones', (select coalesce(sum(bones), 0) from public.league_members where week = last_wk),
      'seen', (select count(*) from public.league_members where week = last_wk and seen_at is not null),
      'shared', (select count(*) from public.league_members where week = last_wk and shared_at is not null),
      'came_back', (select count(*) from public.league_members a
                    where a.week = last_wk and exists (select 1 from public.league_members b
                      where b.user_id = a.user_id and b.week = last_wk + 7))) end,
    'weeks', (select coalesce(sum(1), 0) from (select distinct week from public.leagues) w),
    'bones_paid', (select coalesce(sum(bones), 0) from public.league_members),
    'opens_7', (select coalesce(jsonb_object_agg(what, jsonb_build_object('taps', taps, 'people', people)), '{}'::jsonb) from
                (select what, sum(n) taps, count(distinct user_id) people from public.league_taps
                 where day > current_date - 7 group by what) t),
    'pushes_30', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('sent', sent, 'opened', opened)), '{}'::jsonb) from
                  (select kind, count(*) sent, count(opened_at) opened from public.daily_push_log
                   where kind in ('league_line', 'league_result') and day > current_date - 30 group by kind) k));
end;
$$;
revoke execute on function public.admin_league_overview() from public, anon;
grant execute on function public.admin_league_overview() to authenticated;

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
    bones_up = coalesce((p->>'bones_up')::int, bones_up),
    bones_place = coalesce(p->'bones_place', bones_place),
    push_line = coalesce((p->>'push_line')::boolean, push_line),
    push_result = coalesce((p->>'push_result')::boolean, push_result),
    line_hour = coalesce((p->>'line_hour')::int, line_hour),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.league_config c);
end;
$$;
revoke execute on function public.admin_set_league_config(jsonb) from public, anon;
grant execute on function public.admin_set_league_config(jsonb) to authenticated;
