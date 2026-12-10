-- Hound: daily reasons to open Hound (Steve, Dec 2026, after the engagement
-- review: "Build both and give me the option to enable their use on the
-- admin screen, under the publish tab"; mock-ups' rows "Daily reasons to
-- open Hound", claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, Daily1-4 and
-- Trail1-3). Everything is off until Admin → Publish turns it on.
--
-- The Move board check-in:
--   move_checkin_state(day)   Today's Move board card: yesterday's place on
--                             the Move board (steps + Move points, 0346),
--                             the people beside you and what collecting
--                             pays, until collected; then today's place,
--                             the gap to the next place and who passed you.
--   move_checkin_claim(day)   Collect: the daily bonus (claim_daily_bonus,
--                             so the same streak) and Bones for yesterday's
--                             place (top 3, top 10, anyone who moved). While
--                             the check-in is on, Today waits for this tap
--                             instead of claiming the daily bonus on open.
--   move_board_totals         each person's total today as the server last
--                             saw it, kept by a trigger on daily_step_totals
--                             that spots who passed whom (board_passes) and
--                             pushes "Sam passed you on the Move board".
--   move_board_morning()      at 10 AM their time, "Yesterday: 4th of 38 ·
--                             your Bones are waiting" to anyone who moved
--                             yesterday and hasn't opened Hound today (every
--                             30 minutes, pg_cron).
--
-- Fetch Trail, someone beat your score:
--   a trigger on fetch_runs, when a run finishes, finds whose best today it
--   passed (board_passes, kind 'trail') and pushes "Maya just beat your
--   4,210".
--   fetch_target(day)         the score to beat over the trail before a run
--                             (the person just above your best today), who
--                             passed you, and whom your last run passed.
--
-- Pushes (send-board-push, a new Edge Function): at most one of each kind
-- a person a day (daily_push_log), between 9 AM and 8 PM their time, only
-- for a friend's pass or while you're in the top 10, and never when the
-- person turned "Move board & Fetch Trail" off in Settings
-- (profiles.alert_board_push_enabled).
--
-- Admin: admin_daily_reasons_overview() and admin_set_daily_reasons(...)
-- (Publish → Daily reasons to open Hound; Overview → Status → Daily
-- reasons). Test accounts are left out (0319).
--
-- Run this once, after 0358, in the SQL Editor; then deploy the
-- send-board-push Edge Function.

-- ── Admin's switches and numbers ──

create table if not exists public.daily_reasons_config (
  id boolean primary key default true check (id),
  checkin_on boolean not null default false,
  passed_push_on boolean not null default false,
  morning_push_on boolean not null default false,
  trail_push_on boolean not null default false,
  bones_top3 int not null default 25 check (bones_top3 between 0 and 1000),
  bones_top10 int not null default 15 check (bones_top10 between 0 and 1000),
  bones_moved int not null default 5 check (bones_moved between 0 and 1000),
  push_from_hour int not null default 9 check (push_from_hour between 0 and 23),
  push_to_hour int not null default 20 check (push_to_hour between 1 and 24),
  morning_hour int not null default 10 check (morning_hour between 0 and 23),
  updated_at timestamptz not null default now()
);
insert into public.daily_reasons_config (id) values (true) on conflict (id) do nothing;
alter table public.daily_reasons_config enable row level security;

-- Each person's own switch (Settings → Notifications → Move board & Fetch
-- Trail).
alter table public.profiles add column if not exists alert_board_push_enabled boolean not null default true;

-- ── What it keeps ──

create table if not exists public.move_checkins (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  place int,
  people int,
  total bigint not null default 0,
  place_bones int not null default 0,
  daily_bones int not null default 0,
  streak int not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.move_checkins enable row level security;

create table if not exists public.move_board_totals (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  total bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index if not exists move_board_totals_day on public.move_board_totals (day, total);
alter table public.move_board_totals enable row level security;

create table if not exists public.board_passes (
  id bigserial primary key,
  kind text not null check (kind in ('move', 'trail')),
  day date not null,
  passer uuid not null references public.profiles(id) on delete cascade,
  passed uuid not null references public.profiles(id) on delete cascade,
  passer_total bigint not null,
  passed_total bigint not null,
  at timestamptz not null default now()
);
create index if not exists board_passes_passed on public.board_passes (passed, kind, day);
create index if not exists board_passes_passer on public.board_passes (passer, kind, day);
alter table public.board_passes enable row level security;

create table if not exists public.daily_push_log (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('passed', 'morning', 'trail')),
  title text,
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  primary key (user_id, day, kind)
);
alter table public.daily_push_log enable row level security;

-- ── Helpers ──

create or replace function public.board_local_now(p_user uuid)
returns timestamp
language sql
stable
security definer set search_path = public
as $$
  select now() at time zone coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = p_user), 'America/New_York');
$$;
revoke execute on function public.board_local_now(uuid) from public, anon, authenticated;

create or replace function public.board_are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.recipient_id = b) or (f.requester_id = b and f.recipient_id = a)));
$$;
revoke execute on function public.board_are_friends(uuid, uuid) from public, anon, authenticated;

-- How someone shows to p_viewer: friends by name, anyone else by their
-- hound's name with a paw (0343: Move rank shows no stranger's name).
create or replace function public.board_name(p_viewer uuid, p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_viewer = p_user then 'You'
    when public.board_are_friends(p_viewer, p_user) then public.golf_name(p_user)
    else coalesce((select k.name from public.kennels k where k.user_id = p_user), 'A hound') || ' 🐾' end;
$$;
revoke execute on function public.board_name(uuid, uuid) from public, anon, authenticated;

-- Bones for a place on yesterday's board.
create or replace function public.move_checkin_bones(p_place bigint, p_total bigint)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_place is null or coalesce(p_total, 0) <= 0 then 0
    when p_place <= 3 then c.bones_top3
    when p_place <= 10 then c.bones_top10
    else c.bones_moved end
  from public.daily_reasons_config c;
$$;
revoke execute on function public.move_checkin_bones(bigint, bigint) from public, anon, authenticated;

-- One push a kind a person a day, in their waking hours, if they want it.
-- Returns whether it was sent.
create or replace function public.board_push(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  local_now timestamp := public.board_local_now(p_user);
  hr int := extract(hour from local_now);
begin
  select * into c from public.daily_reasons_config;
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_board_push_enabled from public.profiles p where p.id = p_user), false) then return false; end if;
  if hr < c.push_from_hour or hr >= c.push_to_hour then return false; end if;
  insert into public.daily_push_log (user_id, day, kind, title)
    values (p_user, local_now::date, p_kind, p_title)
    on conflict (user_id, day, kind) do nothing;
  if not found then return false; end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-board-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('recipient_id', p_user, 'title', p_title, 'body', p_body,
        'data', coalesce(p_data, '{}'::jsonb) || jsonb_build_object('day', local_now::date, 'kind', p_kind)));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.board_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- "About a 3-minute walk": a brisk walk is about 100 steps a minute.
create or replace function public.board_walk(p_points bigint)
returns text
language sql
immutable
as $$
  select case when p_points <= 100 then 'About a minute''s walk.'
              when p_points <= 6000 then 'About a ' || ceil(p_points / 100.0)::int || '-minute walk.'
              else 'About ' || round(p_points / 6000.0, 1) || ' hours of walking.' end;
$$;
revoke execute on function public.board_walk(bigint) from public, anon, authenticated;

create or replace function public.board_ordinal(n bigint)
returns text
language sql
immutable
as $$
  select n || case when n % 100 between 11 and 13 then 'th'
                   when n % 10 = 1 then 'st' when n % 10 = 2 then 'nd' when n % 10 = 3 then 'rd' else 'th' end;
$$;
revoke execute on function public.board_ordinal(bigint) from public, anon, authenticated;

-- ── The Move board: who passed whom ──

create or replace function public.move_board_on_steps()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  v_total bigint;
  v_prev bigint;
  v record;
  v_place bigint;
  v_name text;
begin
  begin
    if public.is_test_account(new.user_id) then return new; end if;
    v_total := coalesce(new.steps, 0) + coalesce(public.move_points_day(new.user_id, new.day), 0);
    select t.total into v_prev from public.move_board_totals t where t.user_id = new.user_id and t.day = new.day;
    insert into public.move_board_totals (user_id, day, total, updated_at)
      values (new.user_id, new.day, v_total, now())
      on conflict (user_id, day) do update set total = excluded.total, updated_at = now();
    -- The first sync of the day passes no one: it would "pass" everyone
    -- who synced earlier, all at once.
    if v_prev is null or v_total <= v_prev then return new; end if;
    select * into c from public.daily_reasons_config;
    if not (c.checkin_on or c.passed_push_on) then return new; end if;

    for v in
      select t.user_id, t.total,
             (select count(*) from public.move_board_totals o where o.day = new.day and o.user_id <> new.user_id and o.total > t.total) + 1
               + case when v_prev > t.total then 1 else 0 end as place_before
      from public.move_board_totals t
      where t.day = new.day and t.user_id <> new.user_id
        and t.total >= v_prev and t.total < v_total
        and not public.is_test_account(t.user_id)
      order by t.total desc
      limit 25
    loop
      -- Only a friend's pass, or while you were in the top 10.
      continue when not (v.place_before <= 10 or public.board_are_friends(new.user_id, v.user_id));
      insert into public.board_passes (kind, day, passer, passed, passer_total, passed_total)
        values ('move', new.day, new.user_id, v.user_id, v_total, v.total);
      if c.passed_push_on then
        v_place := (select count(*) from public.move_board_totals o where o.day = new.day and o.total > v.total) + 1;
        v_name := public.board_name(v.user_id, new.user_id);
        perform public.board_push(v.user_id, 'passed',
          v_name || ' passed you on the Move board',
          (v_total - v.total + 1) || ' Move points to get back to ' || public.board_ordinal(v_place - 1) || '. '
            || public.board_walk(v_total - v.total + 1),
          jsonb_build_object('type', 'move_board'));
      end if;
    end loop;
  exception when others then
    -- Never let the board get in the way of saving steps.
    null;
  end;
  return new;
end;
$$;
revoke execute on function public.move_board_on_steps() from public, anon, authenticated;

drop trigger if exists move_board_on_steps on public.daily_step_totals;
create trigger move_board_on_steps
  after insert or update of steps on public.daily_step_totals
  for each row execute function public.move_board_on_steps();

-- ── The Move board card on Today ──

-- A row of the board for p_viewer.
create or replace function public.board_row(p_viewer uuid, p_user uuid, p_place bigint, p_total bigint, p_country text)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'place', p_place,
    'name', public.board_name(p_viewer, p_user),
    'initial', upper(left(case when p_viewer = p_user or public.board_are_friends(p_viewer, p_user)
                               then coalesce(nullif(pr.initials, ''), public.golf_name(p_user))
                               else coalesce((select k.name from public.kennels k where k.user_id = p_user), 'H') end, 1)),
    'hound', p_viewer <> p_user and not public.board_are_friends(p_viewer, p_user),
    'me', p_viewer = p_user,
    'country', p_country,
    'total', p_total)
  from public.profiles pr where pr.id = p_user;
$$;
revoke execute on function public.board_row(uuid, uuid, bigint, bigint, text) from public, anon, authenticated;

create or replace function public.move_checkin_state(p_day date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_reasons_config;
  d date;
  y date;
  mine record;
  v_yesterday jsonb;
  v_today jsonb;
  v_collected jsonb;
  v_rows jsonb;
  v_gap jsonb;
  v_passed jsonb;
  v_people bigint;
  v_before bigint;
  ck public.move_checkins;
  last_on date;
  cur_streak int;
  daily_amt int;
  weekly_amt int;
  next_streak int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_reasons_config;
  if not coalesce(c.checkin_on, false) then
    return jsonb_build_object('on', false);
  end if;
  d := public.step_rank_day(p_day);
  y := d - 1;

  -- Yesterday.
  if to_regclass('pg_temp.mc_y') is null then
    create temp table mc_y (user_id uuid, steps bigint, move bigint, total bigint, place bigint, country text) on commit drop;
  end if;
  truncate mc_y;
  insert into mc_y select * from public.move_rank_totals(y, y);
  select count(*) into v_people from mc_y;
  select * into mine from mc_y where user_id = me;
  select t.place into v_before from public.move_rank_totals(y - 1, y - 1) t where t.user_id = me;
  if mine.user_id is not null then
    select coalesce(jsonb_agg(public.board_row(me, r.user_id, r.place, r.total, r.country) order by r.place, r.total desc), '[]'::jsonb)
      into v_rows
      from (
        (select * from mc_y where total > mine.total order by total asc limit 1)
        union all (select * from mc_y where user_id = me)
        union all (select * from mc_y where total < mine.total order by total desc limit 1)
      ) r;
  end if;
  v_yesterday := jsonb_build_object(
    'day', y,
    'place', mine.place,
    'people', v_people,
    'total', coalesce(mine.total, 0),
    'before', v_before,
    'rows', coalesce(v_rows, '[]'::jsonb),
    'bones', public.move_checkin_bones(mine.place, mine.total));

  -- Collected today?
  select * into ck from public.move_checkins k where k.user_id = me and k.day = d;
  if ck.user_id is not null then
    v_collected := jsonb_build_object('placeBones', ck.place_bones, 'dailyBones', ck.daily_bones, 'streak', ck.streak);
  end if;

  -- The daily bonus it would pay, and the streak it keeps.
  select p.daily_bonus_last_claimed_on, p.daily_bonus_streak into last_on, cur_streak from public.profiles p where p.id = me;
  select dc.daily_bones, dc.weekly_bones into daily_amt, weekly_amt from public.daily_bonus_config dc where dc.id;
  next_streak := case when last_on = d then cur_streak when last_on = d - 1 then cur_streak + 1 else 1 end;

  -- Today, live.
  truncate mc_y;
  insert into mc_y select * from public.move_rank_totals(d, d);
  select count(*) into v_people from mc_y;
  mine := null;
  select * into mine from mc_y where user_id = me;
  if mine.user_id is not null then
    select coalesce(jsonb_agg(public.board_row(me, r.user_id, r.place, r.total, r.country) order by r.place, r.total desc), '[]'::jsonb)
      into v_rows
      from (
        (select * from mc_y where total > mine.total order by total asc limit 2)
        union all (select * from mc_y where user_id = me)
        union all (select * from mc_y where total < mine.total order by total desc limit 1)
      ) r;
    -- The next place up: a friend just above you first, else anyone.
    select jsonb_build_object('name', public.board_name(me, a.user_id), 'points', a.total - mine.total + 1,
                              'place', a.place, 'walk', public.board_walk(a.total - mine.total + 1),
                              'share', round(mine.total::numeric / greatest(a.total, 1), 3))
      into v_gap
      from mc_y a
      where a.total > mine.total
      order by public.board_are_friends(me, a.user_id) and a.total - mine.total < 3000 desc, a.total asc
      limit 1;
    -- Who passed you today and is still ahead.
    select jsonb_build_object('name', public.board_name(me, bp.passer), 'at', bp.at)
      into v_passed
      from public.board_passes bp
      join mc_y a on a.user_id = bp.passer and a.total > mine.total
      where bp.kind = 'move' and bp.passed = me and bp.day = d
      order by bp.at desc
      limit 1;
    v_today := jsonb_build_object(
      'place', mine.place,
      'people', v_people,
      'total', mine.total,
      'rows', v_rows,
      'gap', v_gap,
      'passed', v_passed,
      'bonesTomorrow', public.move_checkin_bones(mine.place, mine.total));
  end if;

  return jsonb_build_object(
    'on', true,
    'day', d,
    'yesterday', v_yesterday,
    'collected', v_collected,
    'daily', jsonb_build_object(
      'claimedToday', last_on = d,
      'streak', next_streak,
      'bones', case when last_on = d then 0 when next_streak % 7 = 0 then coalesce(weekly_amt, 25) else coalesce(daily_amt, 1) end),
    'today', v_today,
    'bones', jsonb_build_object('top3', c.bones_top3, 'top10', c.bones_top10, 'moved', c.bones_moved));
end;
$$;
revoke execute on function public.move_checkin_state(date) from public, anon;
grant execute on function public.move_checkin_state(date) to authenticated;

create or replace function public.move_checkin_claim(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_reasons_config;
  d date;
  y record;
  v_bones int;
  b record;
  v_daily int := 0;
  v_streak int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_reasons_config;
  if not coalesce(c.checkin_on, false) then
    raise exception 'The Move board check-in is off.';
  end if;
  d := public.step_rank_day(p_day);
  if exists (select 1 from public.move_checkins k where k.user_id = me and k.day = d) then
    return public.move_checkin_state(d);
  end if;

  select t.place, t.total, (select count(*) from public.move_rank_totals(d - 1, d - 1)) as people
    into y
    from public.move_rank_totals(d - 1, d - 1) t where t.user_id = me;
  v_bones := public.move_checkin_bones(y.place, y.total);

  -- The daily bonus, the same streak as ever.
  select * into b from public.claim_daily_bonus(d);
  if b.awarded then v_daily := b.bones_awarded; end if;
  v_streak := b.streak;

  insert into public.move_checkins (user_id, day, place, people, total, place_bones, daily_bones, streak)
    values (me, d, y.place, y.people, coalesce(y.total, 0), v_bones, v_daily, coalesce(v_streak, 0))
    on conflict (user_id, day) do nothing;
  if found and v_bones > 0 then
    update public.profiles set bones_balance = bones_balance + v_bones where id = me;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      values (me, 'move_checkin', 0, 0, v_bones);
  end if;
  return public.move_checkin_state(d);
end;
$$;
revoke execute on function public.move_checkin_claim(date) from public, anon;
grant execute on function public.move_checkin_claim(date) to authenticated;

-- 10 AM their time: yesterday's place and the Bones waiting, to anyone who
-- moved yesterday and hasn't opened Hound today. Every 30 minutes.
create or replace function public.move_board_morning()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  r record;
  pl record;
  n int := 0;
  v_streak int;
  v_bones int;
begin
  select * into c from public.daily_reasons_config;
  if not (c.checkin_on and c.morning_push_on) then return 0; end if;
  for r in
    select p.id, (public.board_local_now(p.id))::date as d, p.daily_bonus_last_claimed_on as last_on, p.daily_bonus_streak as streak
    from public.profiles p
    where p.alert_board_push_enabled
      and not coalesce(p.is_test, false)
      and extract(hour from public.board_local_now(p.id)) = c.morning_hour
      and exists (select 1 from public.device_push_tokens t where t.user_id = p.id)
  loop
    continue when exists (select 1 from public.move_checkins k where k.user_id = r.id and k.day = r.d);
    continue when exists (select 1 from public.app_time_days a where a.user_id = r.id and a.day = r.d);
    continue when exists (select 1 from public.daily_push_log l where l.user_id = r.id and l.day = r.d and l.kind = 'morning');
    select t.total, (select count(*) from public.move_board_totals o where o.day = r.d - 1 and o.total > 0) as people, 0::bigint as place
      into pl
      from public.move_board_totals t where t.user_id = r.id and t.day = r.d - 1 and t.total > 0;
    continue when pl.total is null;
    -- The place as the board saw it (the live totals, not every workout
    -- worked out again): close enough for a push.
    pl.place := (select count(*) from public.move_board_totals o where o.day = r.d - 1 and o.total > pl.total) + 1;
    v_streak := case when r.last_on = r.d - 1 then r.streak else 0 end;
    v_bones := public.move_checkin_bones(pl.place, pl.total)
      + case when r.last_on = r.d then 0
             when (v_streak + 1) % 7 = 0 then coalesce((select dc.weekly_bones from public.daily_bonus_config dc where dc.id), 25)
             else coalesce((select dc.daily_bones from public.daily_bonus_config dc where dc.id), 1) end;
    if public.board_push(r.id, 'morning',
         'Yesterday: ' || public.board_ordinal(pl.place) || ' of ' || pl.people,
         'Your +' || v_bones || ' Bones are waiting. '
           || case when v_streak >= 2 then 'Collect them to keep your ' || v_streak || '-day streak.' else 'Collect them on Today.' end,
         jsonb_build_object('type', 'move_board')) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.move_board_morning() from public, anon, authenticated;
select cron.schedule('hound-move-board-morning', '*/30 * * * *', $$ select public.move_board_morning(); $$);

-- ── Fetch Trail: someone beat your score ──

create or replace function public.fetch_board_on_finish()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  v_prev int;
  v record;
  v_place bigint;
begin
  begin
    if new.finished_at is null or old.finished_at is not null then return new; end if;
    if coalesce(new.score, 0) <= 0 or public.is_test_account(new.user_id) then return new; end if;
    select * into c from public.daily_reasons_config;
    select coalesce(max(x.score), 0) into v_prev from public.fetch_runs x
      where x.user_id = new.user_id and x.day = new.day and x.finished_at is not null and x.id <> new.id;
    if new.score <= v_prev then return new; end if;

    for v in
      with bests as (
        select x.user_id, max(x.score) as best
        from public.fetch_runs x
        where x.day = new.day and x.finished_at is not null and x.user_id <> new.user_id
          and not public.is_test_account(x.user_id)
        group by x.user_id
      )
      select b.user_id, b.best,
             (select count(*) from bests o where o.best > b.best) + case when v_prev > b.best then 1 else 0 end + 1 as place_before
      from bests b
      where b.best >= v_prev and b.best < new.score
      order by b.best desc
      limit 25
    loop
      continue when not (v.place_before <= 10 or public.board_are_friends(new.user_id, v.user_id));
      insert into public.board_passes (kind, day, passer, passed, passer_total, passed_total)
        values ('trail', new.day, new.user_id, v.user_id, new.score, v.best);
      if c.trail_push_on then
        v_place := v.place_before + 1;
        perform public.board_push(v.user_id, 'trail',
          public.board_name(v.user_id, new.user_id) || ' just beat your ' || to_char(v.best, 'FM999,999,999'),
          'On today''s trail. You''re ' || public.board_ordinal(v_place) || ' now. Run again?',
          jsonb_build_object('type', 'fetch_trail'));
      end if;
    end loop;
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke execute on function public.fetch_board_on_finish() from public, anon, authenticated;

drop trigger if exists fetch_board_on_finish on public.fetch_runs;
create trigger fetch_board_on_finish
  after update of finished_at on public.fetch_runs
  for each row execute function public.fetch_board_on_finish();

-- The score to beat before a run, who passed you, and whom your last run
-- passed (Trail2 and Trail3).
create or replace function public.fetch_target(p_day date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  c public.daily_reasons_config;
  v_best int;
  v_target jsonb;
  v_passed jsonb;
  v_mine jsonb;
  v_place bigint;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_reasons_config;
  d := coalesce(p_day, public.soccer_today(me));
  if abs(d - public.soccer_today(me)) > 1 then d := public.soccer_today(me); end if;

  if to_regclass('pg_temp.ft_bests') is null then
    create temp table ft_bests (user_id uuid primary key, best int) on commit drop;
  end if;
  truncate ft_bests;
  insert into ft_bests
    select x.user_id, max(x.score) from public.fetch_runs x
    where x.day = d and x.finished_at is not null and not public.is_test_account(x.user_id)
    group by x.user_id;
  select best into v_best from ft_bests where user_id = me;
  if v_best is not null then
    v_place := (select count(*) from ft_bests o where o.best > v_best) + 1;
  end if;

  -- The person just above your best today; before your first run, the
  -- last place on today's top 10.
  if v_best is not null then
    select jsonb_build_object('mode', 'next', 'name', public.board_name(me, b.user_id),
             'initial', upper(left(public.board_name(me, b.user_id), 1)), 'score', b.best, 'gap', b.best - v_best,
             'place', (select count(*) from ft_bests o where o.best > b.best) + 1)
      into v_target
      from ft_bests b where b.best > v_best
      order by b.best asc, b.user_id limit 1;
  else
    select jsonb_build_object('mode', 'top10', 'name', public.board_name(me, b.user_id),
             'initial', upper(left(public.board_name(me, b.user_id), 1)), 'score', b.best, 'gap', b.best,
             'place', (select count(*) from ft_bests o where o.best > b.best) + 1)
      into v_target
      from (select * from ft_bests order by best desc, user_id limit 10) b
      order by b.best asc limit 1;
  end if;

  -- Who passed you today and is still ahead.
  select jsonb_build_object('name', public.board_name(me, bp.passer), 'at', bp.at, 'score', bp.passer_total)
    into v_passed
    from public.board_passes bp
    join ft_bests a on a.user_id = bp.passer and a.best > coalesce(v_best, 0)
    where bp.kind = 'trail' and bp.passed = me and bp.day = d
    order by bp.at desc limit 1;

  -- Whom your latest run passed (the last 10 minutes).
  select jsonb_build_object('name', public.board_name(me, bp.passed), 'by', bp.passer_total - bp.passed_total,
                            'score', bp.passer_total, 'place', v_place, 'at', bp.at)
    into v_mine
    from public.board_passes bp
    where bp.kind = 'trail' and bp.passer = me and bp.day = d and bp.at > now() - interval '10 minutes'
    order by bp.at desc, bp.passed_total desc limit 1;

  return jsonb_build_object(
    'day', d,
    'best', v_best,
    'place', v_place,
    'runners', (select count(*) from ft_bests),
    'target', v_target,
    'passedBy', v_passed,
    'youPassed', v_mine,
    'pushOn', coalesce(c.trail_push_on, false));
end;
$$;
revoke execute on function public.fetch_target(date) from public, anon;
grant execute on function public.fetch_target(date) to authenticated;

-- A tap on one of these pushes.
create or replace function public.note_board_push_open(p_kind text, p_day date)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  update public.daily_push_log set opened_at = coalesce(opened_at, now())
    where user_id = auth.uid() and kind = p_kind and day = p_day;
end;
$$;
revoke execute on function public.note_board_push_open(text, date) from public, anon;
grant execute on function public.note_board_push_open(text, date) to authenticated;

-- ── Admin ──

create or replace function public.admin_set_daily_reasons(
  p_checkin_on boolean default null, p_passed_push_on boolean default null,
  p_morning_push_on boolean default null, p_trail_push_on boolean default null,
  p_bones_top3 int default null, p_bones_top10 int default null, p_bones_moved int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  update public.daily_reasons_config set
    checkin_on = coalesce(p_checkin_on, checkin_on),
    passed_push_on = coalesce(p_passed_push_on, passed_push_on),
    morning_push_on = coalesce(p_morning_push_on, morning_push_on),
    trail_push_on = coalesce(p_trail_push_on, trail_push_on),
    bones_top3 = coalesce(p_bones_top3, bones_top3),
    bones_top10 = coalesce(p_bones_top10, bones_top10),
    bones_moved = coalesce(p_bones_moved, bones_moved),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_daily_reasons(boolean, boolean, boolean, boolean, int, int, int) from public, anon;
grant execute on function public.admin_set_daily_reasons(boolean, boolean, boolean, boolean, int, int, int) to authenticated;

create or replace function public.admin_daily_reasons_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  select * into c from public.daily_reasons_config;
  return jsonb_build_object(
    'config', jsonb_build_object(
      'checkinOn', c.checkin_on, 'passedPushOn', c.passed_push_on, 'morningPushOn', c.morning_push_on,
      'trailPushOn', c.trail_push_on, 'bonesTop3', c.bones_top3, 'bonesTop10', c.bones_top10,
      'bonesMoved', c.bones_moved, 'pushFrom', c.push_from_hour, 'pushTo', c.push_to_hour,
      'morningHour', c.morning_hour),
    'checkins', (select jsonb_build_object(
        'today', count(*) filter (where k.day = (now() at time zone 'utc')::date),
        'week', count(*) filter (where k.day > (now() at time zone 'utc')::date - 7),
        'people7d', count(distinct k.user_id) filter (where k.day > (now() at time zone 'utc')::date - 7),
        'people', count(distinct k.user_id),
        'bones7d', coalesce(sum(k.place_bones + k.daily_bones) filter (where k.day > (now() at time zone 'utc')::date - 7), 0),
        'top10_7d', count(*) filter (where k.day > (now() at time zone 'utc')::date - 7 and k.place <= 10))
      from public.move_checkins k where not public.is_test_account(k.user_id)),
    'passes7d', (select jsonb_build_object(
        'move', count(*) filter (where bp.kind = 'move'),
        'trail', count(*) filter (where bp.kind = 'trail'))
      from public.board_passes bp where bp.at > now() - interval '7 days'),
    'pushes7d', (select coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'sent', x.sent, 'opened', x.opened) order by x.kind), '[]'::jsonb)
      from (select l.kind, count(*) as sent, count(l.opened_at) as opened
            from public.daily_push_log l
            where l.sent_at > now() - interval '7 days' and not public.is_test_account(l.user_id)
            group by l.kind) x),
    'boardOff', (select count(*) from public.profiles p where not p.alert_board_push_enabled and not coalesce(p.is_test, false)),
    'trailRunsAfterPush7d', (select count(distinct l.user_id) from public.daily_push_log l
      where l.kind = 'trail' and l.sent_at > now() - interval '7 days'
        and exists (select 1 from public.fetch_runs r where r.user_id = l.user_id and r.started_at > l.sent_at and r.started_at < l.sent_at + interval '6 hours')));
end;
$$;
revoke execute on function public.admin_daily_reasons_overview() from public, anon;
grant execute on function public.admin_daily_reasons_overview() to authenticated;
