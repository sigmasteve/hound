-- 0325: Fetch Trail (Steve, Dec 2026; mock-up
-- claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9). Your hound runs a woodland
-- trail in 3D: swipe to change lanes, jump logs, go round bushes, grab
-- treats. Always open: run as often as you like. On staging and 1.3.0
-- builds first (the 3D modules).
--
--   gear         today's Move points fill a bag (the rule: every new game
--                runs on Move points): a Hoverboard per 2,000 (one crash
--                is free), a Rocket per 5,000 (fly over everything), Spring
--                paws per 500 strength Move points (a big jump) and a Treat
--                magnet per 1,000 cardio Move points; 5 of each a day at
--                most. Used across the day's runs.
--   Golden Bones keep a run going after a crash, bought with Bones on the
--                spot: 100, 150, 250, 375, 500, five a run at most (Steve:
--                "simulating just extending the run, not additional gear").
--                The phone offers the Bones packs right there.
--   the board    today's best run per person, with the Golden Bones it
--                used shown beside it (Steve: "a good use to see if folks
--                use bones").
--   Trail shop   looks only, for Bones: board and rocket skins, trail
--                themes and extras. Nothing in it helps you run further.
--   Admin        admin_fetch_overview (Overview → Hound → Fetch Trail) and
--                admin_set_fetch_config (on/off and the gear rates).
--
-- The phone runs the trail and sends the distance and treats when a run
-- ends; the server checks they're possible for the time it ran.
--
-- Run this once, after 0324, in the SQL Editor.

create table if not exists public.fetch_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  board_per int not null default 2000 check (board_per > 0),
  rocket_per int not null default 5000 check (rocket_per > 0),
  jump_per int not null default 500 check (jump_per > 0),
  magnet_per int not null default 1000 check (magnet_per > 0),
  gear_max int not null default 5 check (gear_max between 0 and 50),
  golden_prices int[] not null default '{100,150,250,375,500}',
  updated_at timestamptz not null default now()
);
insert into public.fetch_config (id) values (true) on conflict (id) do nothing;
alter table public.fetch_config enable row level security;
revoke all on public.fetch_config from anon, authenticated;

create table if not exists public.fetch_items (
  id text primary key,
  category text not null check (category in ('board', 'rocket', 'trail', 'extra')),
  name text not null,
  price int not null check (price >= 0),
  sort int not null default 0,
  seasonal boolean not null default false
);
insert into public.fetch_items (id, category, name, price, sort, seasonal) values
  ('board_classic', 'board', 'Classic', 0, 0, false),
  ('board_flame', 'board', 'Flame', 400, 1, false),
  ('board_galaxy', 'board', 'Galaxy', 750, 2, false),
  ('board_bone', 'board', 'Bone board', 1200, 3, false),
  ('board_golden', 'board', 'Golden', 2500, 4, false),
  ('rocket_classic', 'rocket', 'Classic', 0, 0, false),
  ('rocket_firework', 'rocket', 'Firework', 500, 1, false),
  ('rocket_bone', 'rocket', 'Dog-bone', 900, 2, false),
  ('rocket_comet', 'rocket', 'Comet', 1500, 3, false),
  ('trail_woodland', 'trail', 'Woodland', 0, 0, false),
  ('trail_beach', 'trail', 'Beach', 1000, 1, false),
  ('trail_snow', 'trail', 'Snowy peak', 1500, 2, false),
  ('trail_city', 'trail', 'City park', 1500, 3, false),
  ('trail_halloween', 'trail', 'Halloween', 800, 4, true),
  ('extra_dust', 'extra', 'Paw-print dust', 300, 0, false),
  ('extra_sparkle', 'extra', 'Treat sparkles', 600, 1, false),
  ('extra_howl', 'extra', 'Victory howl', 400, 2, false),
  ('extra_squirrel', 'extra', 'Squirrel buddy', 2000, 3, false)
on conflict (id) do nothing;
alter table public.fetch_items enable row level security;
revoke all on public.fetch_items from anon, authenticated;

create table if not exists public.fetch_owned (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.fetch_items (id),
  bones int not null default 0,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table public.fetch_owned enable row level security;
revoke all on public.fetch_owned from anon, authenticated;

create table if not exists public.fetch_equipped (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  board text not null default 'board_classic',
  rocket text not null default 'rocket_classic',
  trail text not null default 'trail_woodland',
  extra text,
  updated_at timestamptz not null default now()
);
alter table public.fetch_equipped enable row level security;
revoke all on public.fetch_equipped from anon, authenticated;

create table if not exists public.fetch_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  meters int,
  treats int,
  golden int not null default 0 check (golden between 0 and 10),
  golden_bones int not null default 0,
  gear jsonb not null default '{}'::jsonb,
  crash text check (crash is null or crash in ('log', 'bush', 'quit'))
);
create index if not exists fetch_runs_user_day on public.fetch_runs (user_id, day);
create index if not exists fetch_runs_day on public.fetch_runs (day, meters desc);
create index if not exists fetch_runs_started on public.fetch_runs (started_at);
alter table public.fetch_runs enable row level security;
revoke all on public.fetch_runs from anon, authenticated;

-- What happened around a run that the runs don't keep: the Bones packs
-- opened and bought from a Golden Bone card.
create table if not exists public.fetch_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  run_id uuid references public.fetch_runs (id) on delete set null,
  event text not null check (event in ('packs_open', 'pack_bought')),
  created_at timestamptz not null default now()
);
create index if not exists fetch_events_created on public.fetch_events (created_at);
alter table public.fetch_events enable row level security;
revoke all on public.fetch_events from anon, authenticated;

-- ── Pieces ──

create or replace function public.fetch_caller(p_local_date date)
returns uuid
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_local_date is null or abs(p_local_date - current_date) > 1 then
    raise exception 'That day doesn''t match today.';
  end if;
  return auth.uid();
end;
$$;
revoke execute on function public.fetch_caller(date) from public, anon, authenticated;

-- Today's gear: earned from Move points (steps plus every activity),
-- strength and cardio for their own, less what the day's runs used.
create or replace function public.fetch_gear(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.fetch_config;
  pts int;
  strength int;
  cardio int;
  used jsonb;
  earned jsonb;
  k text;
  out jsonb := '{}'::jsonb;
begin
  select * into c from public.fetch_config where id;
  pts := coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0)
         + public.move_points_day(p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength, cardio
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  earned := jsonb_build_object(
    'board', least(c.gear_max, pts / c.board_per), 'rocket', least(c.gear_max, pts / c.rocket_per),
    'jump', least(c.gear_max, strength / c.jump_per), 'magnet', least(c.gear_max, cardio / c.magnet_per));
  select jsonb_build_object(
      'board', coalesce(sum((r.gear ->> 'board')::int), 0), 'rocket', coalesce(sum((r.gear ->> 'rocket')::int), 0),
      'jump', coalesce(sum((r.gear ->> 'jump')::int), 0), 'magnet', coalesce(sum((r.gear ->> 'magnet')::int), 0))
    into used from public.fetch_runs r where r.user_id = p_user and r.day = p_day;
  for k in select unnest(array['board', 'rocket', 'jump', 'magnet']) loop
    out := out || jsonb_build_object(k, jsonb_build_object('left', greatest(0, (earned ->> k)::int - (used ->> k)::int), 'earned', (earned ->> k)::int));
  end loop;
  return out || jsonb_build_object('points', pts, 'strength', strength, 'cardio', cardio,
    'per', jsonb_build_object('board', c.board_per, 'rocket', c.rocket_per, 'jump', c.jump_per, 'magnet', c.magnet_per));
end;
$$;
revoke execute on function public.fetch_gear(uuid, date) from public, anon, authenticated;

-- ── What the screen reads ──

create or replace function public.fetch_state(p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  c public.fetch_config;
  eq public.fetch_equipped;
begin
  select * into c from public.fetch_config where id;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  select * into eq from public.fetch_equipped where user_id = me;
  return jsonb_build_object(
    'enabled', c.enabled,
    'gear', public.fetch_gear(me, p_local_date),
    'golden_prices', to_jsonb(c.golden_prices),
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'best', (select jsonb_build_object('meters', r.meters, 'golden', r.golden) from public.fetch_runs r
             where r.user_id = me and r.day = p_local_date and r.finished_at is not null order by r.meters desc limit 1),
    'runs_today', (select count(*) from public.fetch_runs r where r.user_id = me and r.day = p_local_date and r.finished_at is not null),
    -- Today's best run per person, with the Golden Bones it used.
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.name, 'meters', b.meters, 'golden', b.golden, 'me', b.user_id = me) order by b.meters desc)
      from (
        select * from (
          select distinct on (r.user_id) r.user_id, r.meters, r.golden,
                 coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
          from public.fetch_runs r join public.profiles p on p.id = r.user_id
          where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
          order by r.user_id, r.meters desc
        ) d order by d.meters desc limit 10
      ) b), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;
revoke execute on function public.fetch_state(date) from public, anon;
grant execute on function public.fetch_state(date) to authenticated;

-- ── A run ──

create or replace function public.fetch_run_start(p_local_date date)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  new_id uuid;
begin
  if not (select c.enabled from public.fetch_config c where c.id) then
    raise exception 'Fetch Trail is closed right now.';
  end if;
  -- A run left open (the app closed mid-run) ends where it stood.
  update public.fetch_runs set finished_at = now(), meters = coalesce(meters, 0), treats = coalesce(treats, 0), crash = 'quit'
    where user_id = me and finished_at is null;
  insert into public.fetch_runs (user_id, day) values (me, p_local_date) returning fetch_runs.id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.fetch_run_start(date) from public, anon;
grant execute on function public.fetch_run_start(date) to authenticated;

create or replace function public.fetch_open_run(p_run uuid)
returns public.fetch_runs
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs;
begin
  select * into r from public.fetch_runs where id = p_run for update;
  if r.id is null or r.user_id is distinct from auth.uid() then
    raise exception 'That run isn''t yours.';
  end if;
  if r.finished_at is not null then
    raise exception 'That run is over.';
  end if;
  return r;
end;
$$;
revoke execute on function public.fetch_open_run(uuid) from public, anon, authenticated;

-- Use a piece of today's gear in a run.
create or replace function public.fetch_use_gear(p_run uuid, p_key text)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  left_ int;
begin
  if p_key not in ('board', 'rocket', 'jump', 'magnet') then
    raise exception 'That isn''t gear.';
  end if;
  left_ := (public.fetch_gear(r.user_id, r.day) -> p_key ->> 'left')::int;
  if left_ <= 0 then
    raise exception 'None left today: Move points earn more.';
  end if;
  update public.fetch_runs set gear = gear || jsonb_build_object(p_key, coalesce((gear ->> p_key)::int, 0) + 1) where id = r.id;
  return left_ - 1;
end;
$$;
revoke execute on function public.fetch_use_gear(uuid, text) from public, anon;
grant execute on function public.fetch_use_gear(uuid, text) to authenticated;

-- A Golden Bone: keep running after a crash, for Bones, dearer each time.
create or replace function public.fetch_golden(p_run uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  prices int[] := (select golden_prices from public.fetch_config where id);
  price int;
  balance int;
begin
  if r.golden >= coalesce(array_length(prices, 1), 0) then
    raise exception 'No more Golden Bones this run.';
  end if;
  price := prices[r.golden + 1];
  select p.bones_balance into balance from public.profiles p where p.id = r.user_id for update;
  if coalesce(balance, 0) < price then
    raise exception 'Not enough Bones.';
  end if;
  update public.profiles set bones_balance = bones_balance - price where id = r.user_id;
  update public.fetch_runs set golden = golden + 1, golden_bones = golden_bones + price where id = r.id;
  return jsonb_build_object('bones', balance - price, 'golden', r.golden + 1, 'price', price,
    'next_price', prices[r.golden + 2]);
end;
$$;
revoke execute on function public.fetch_golden(uuid) from public, anon;
grant execute on function public.fetch_golden(uuid) to authenticated;

-- The run ends: its distance and treats, checked against the time it ran
-- (17 m a second at the top speed, a rocket half again; treats come at
-- most a few to every 2 m).
create or replace function public.fetch_run_finish(p_run uuid, p_meters int, p_treats int, p_crash text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  secs numeric := extract(epoch from (now() - r.started_at));
  m int;
  t int;
  best int;
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30)::int);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30);
  update public.fetch_runs set finished_at = now(), meters = m, treats = t,
    crash = case when p_crash in ('log', 'bush', 'quit') then p_crash else 'quit' end where id = r.id;
  select max(x.meters) into best from public.fetch_runs x where x.user_id = r.user_id and x.day = r.day and x.finished_at is not null;
  return jsonb_build_object('meters', m, 'treats', t, 'best', best, 'new_best', m >= best and m > 0);
end;
$$;
revoke execute on function public.fetch_run_finish(uuid, int, int, text) from public, anon;
grant execute on function public.fetch_run_finish(uuid, int, int, text) to authenticated;

create or replace function public.fetch_note(p_event text, p_run uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_event not in ('packs_open', 'pack_bought') then
    return;
  end if;
  insert into public.fetch_events (user_id, run_id, event)
    values (auth.uid(), (select id from public.fetch_runs where id = p_run and user_id = auth.uid()), p_event);
end;
$$;
revoke execute on function public.fetch_note(text, uuid) from public, anon;
grant execute on function public.fetch_note(text, uuid) to authenticated;

-- ── The Trail shop ──

create or replace function public.fetch_buy(p_local_date date, p_item text)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  it public.fetch_items;
  balance int;
begin
  select * into it from public.fetch_items where id = p_item;
  if it.id is null then
    raise exception 'That item doesn''t exist.';
  end if;
  select p.bones_balance into balance from public.profiles p where p.id = me for update;
  if it.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = p_item) then
    raise exception 'You already have that.';
  end if;
  if coalesce(balance, 0) < it.price then
    raise exception 'Not enough Bones.';
  end if;
  update public.profiles set bones_balance = bones_balance - it.price where id = me;
  insert into public.fetch_owned (user_id, item_id, bones) values (me, p_item, it.price);
  perform public.fetch_equip(p_local_date, p_item);
  return balance - it.price;
end;
$$;
revoke execute on function public.fetch_buy(date, text) from public, anon;
grant execute on function public.fetch_buy(date, text) to authenticated;

-- Wear an item you own (an extra again takes it off).
create or replace function public.fetch_equip(p_local_date date, p_item text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  it public.fetch_items;
begin
  select * into it from public.fetch_items where id = p_item;
  if it.id is null then
    raise exception 'That item doesn''t exist.';
  end if;
  if it.price > 0 and not exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = p_item) then
    raise exception 'Buy it first.';
  end if;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  update public.fetch_equipped set
    board = case when it.category = 'board' then it.id else board end,
    rocket = case when it.category = 'rocket' then it.id else rocket end,
    trail = case when it.category = 'trail' then it.id else trail end,
    extra = case when it.category = 'extra' then case when extra = it.id then null else it.id end else extra end,
    updated_at = now()
  where user_id = me;
end;
$$;
revoke execute on function public.fetch_equip(date, text) from public, anon;
grant execute on function public.fetch_equip(date, text) to authenticated;

-- ── Admin ──

create or replace function public.admin_fetch_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
  c public.fetch_config;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.fetch_config where id;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'board_per', c.board_per, 'rocket_per', c.rocket_per, 'jump_per', c.jump_per, 'magnet_per', c.magnet_per),
    'tried', (select count(distinct r.user_id) from public.fetch_runs r where not public.is_test_account(r.user_id)),
    'people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'runs_7d', (select count(*) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'avg_meters_7d', (select coalesce(round(avg(r.meters)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_meters_7d', (select coalesce(max(r.meters), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_7d', (select coalesce(sum(r.golden), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and r.golden > 0 and not public.is_test_account(r.user_id)),
    'golden_bones_7d', (select coalesce(sum(r.golden_bones), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_extra_meters_7d', (select coalesce(round(avg(r.meters) filter (where r.golden > 0) - avg(r.meters) filter (where r.golden = 0)), 0)
                                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'packs_open_7d', (select count(*) from public.fetch_events e where e.event = 'packs_open' and e.created_at >= since),
    'packs_bought_7d', (select count(*) from public.fetch_events e where e.event = 'pack_bought' and e.created_at >= since),
    'gear_7d', (select jsonb_build_object(
                  'board', coalesce(sum((r.gear ->> 'board')::int), 0), 'rocket', coalesce(sum((r.gear ->> 'rocket')::int), 0),
                  'jump', coalesce(sum((r.gear ->> 'jump')::int), 0), 'magnet', coalesce(sum((r.gear ->> 'magnet')::int), 0))
                from public.fetch_runs r where r.started_at >= since),
    'shop_bones_7d', (select coalesce(sum(o.bones), 0) from public.fetch_owned o where o.created_at >= since),
    'shop_top', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'owners', x.n) order by x.n desc)
                          from (select i.name, count(*) as n from public.fetch_owned o join public.fetch_items i on i.id = o.item_id
                                group by i.name order by count(*) desc limit 6) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_fetch_overview() from public, anon;
grant execute on function public.admin_fetch_overview() to authenticated;

create or replace function public.admin_set_fetch_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k = 'enabled' then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k in ('board_per', 'rocket_per', 'jump_per', 'magnet_per') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 1 or (p ->> k)::numeric > 1000000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'Enter a whole number of Move points from 1 to 1,000,000.';
      end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  update public.fetch_config c set
    enabled = coalesce((p ->> 'enabled')::boolean, c.enabled),
    board_per = coalesce((p ->> 'board_per')::int, c.board_per),
    rocket_per = coalesce((p ->> 'rocket_per')::int, c.rocket_per),
    jump_per = coalesce((p ->> 'jump_per')::int, c.jump_per),
    magnet_per = coalesce((p ->> 'magnet_per')::int, c.magnet_per),
    updated_at = now()
  where c.id;
end;
$$;
revoke execute on function public.admin_set_fetch_config(jsonb) from public, anon;
grant execute on function public.admin_set_fetch_config(jsonb) to authenticated;

-- To undo: drop the fetch_* functions above, admin_fetch_overview and
-- admin_set_fetch_config, then the tables fetch_events, fetch_runs,
-- fetch_equipped, fetch_owned, fetch_items and fetch_config.
