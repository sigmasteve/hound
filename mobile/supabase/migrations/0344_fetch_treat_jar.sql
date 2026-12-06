-- Hound: Fetch Trail's Treat jar (Steve, Dec 2026: "Is there a way to
-- accumulate Treats in Fetch Trail - maybe the highest run per day, the
-- treats carry over for items in the shop?"; "go with 2.5 treats per Bone
-- and existing runs count").
--
--   the jar    each day, the treats of that day's best run for treats (the
--              most in one run) go in, so running ten times doesn't count
--              ten times, and a better run later that day adds only the
--              difference. Worked out from the runs themselves
--              (fetch_jar_banked), so every day already played counts.
--              fetch_run_finish already caps a run's treats at what its
--              distance and time allow. A day banks at most
--              fetch_config.treats_day_cap (1,000, Admin's; Steve, Dec 2026:
--              "Let's add a cap for Treats in the admin console. Start with
--              1,000"), earlier days too, since the jar is worked out.
--   spending   every Trail shop item has a treats price beside its Bones
--              price, price x fetch_config.treats_per_bone (2.5, Admin's),
--              rounded up; fetch_buy takes 'bones' or 'treats'.
--              fetch_jar keeps what's been spent; fetch_owned.treats what
--              an item cost in treats.
--   Admin      Fetch Trail's card: treats banked and spent, by how many,
--              items bought with treats and with Bones, and the rate.
--
-- Run this once in the SQL Editor.

alter table public.fetch_config add column if not exists treats_per_bone numeric not null default 2.5 check (treats_per_bone > 0);
alter table public.fetch_config add column if not exists treats_day_cap int not null default 1000 check (treats_day_cap > 0);
alter table public.fetch_owned add column if not exists treats int not null default 0;

create table if not exists public.fetch_jar (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  spent bigint not null default 0 check (spent >= 0),
  updated_at timestamptz not null default now()
);
alter table public.fetch_jar enable row level security;
revoke all on public.fetch_jar from anon, authenticated;

-- Every treat ever banked: each day's most treats in one finished run, up
-- to the day's cap.
create or replace function public.fetch_jar_banked(p_user uuid)
returns bigint
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(least(b.t, (select c.treats_day_cap from public.fetch_config c where c.id))), 0)::bigint from (
    select max(r.treats) as t from public.fetch_runs r
    where r.user_id = p_user and r.finished_at is not null and coalesce(r.treats, 0) > 0
    group by r.day) b;
$$;
revoke execute on function public.fetch_jar_banked(uuid) from public, anon, authenticated;

create or replace function public.fetch_jar_balance(p_user uuid)
returns bigint
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, public.fetch_jar_banked(p_user) - coalesce((select j.spent from public.fetch_jar j where j.user_id = p_user), 0));
$$;
revoke execute on function public.fetch_jar_balance(uuid) from public, anon, authenticated;

-- An item's price in treats.
create or replace function public.fetch_treat_price(p_bones int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select ceil(p_bones * (select c.treats_per_bone from public.fetch_config c where c.id))::int;
$$;
revoke execute on function public.fetch_treat_price(int) from public, anon, authenticated;

-- Buying with Bones (as before) or treats. Returns what's left of the one paid with.
drop function if exists public.fetch_buy(date, text);
create or replace function public.fetch_buy(p_local_date date, p_item text, p_with text default 'bones')
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  it public.fetch_items;
  balance bigint;
  cost int;
begin
  if coalesce(p_with, 'bones') not in ('bones', 'treats') then
    raise exception 'Pay with Bones or treats.';
  end if;
  select * into it from public.fetch_items where id = p_item;
  if it.id is null then
    raise exception 'That item doesn''t exist.';
  end if;
  if it.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = p_item) then
    raise exception 'You already have that.';
  end if;
  if coalesce(p_with, 'bones') = 'treats' then
    insert into public.fetch_jar (user_id) values (me) on conflict (user_id) do nothing;
    perform 1 from public.fetch_jar j where j.user_id = me for update;
    cost := public.fetch_treat_price(it.price);
    balance := public.fetch_jar_balance(me);
    if balance < cost then
      raise exception 'Not enough treats yet: % more.', to_char(cost - balance, 'FM999,999,999');
    end if;
    update public.fetch_jar set spent = spent + cost, updated_at = now() where user_id = me;
    insert into public.fetch_owned (user_id, item_id, bones, treats) values (me, p_item, 0, cost);
    perform public.fetch_equip(p_local_date, p_item);
    return balance - cost;
  end if;
  select p.bones_balance into balance from public.profiles p where p.id = me for update;
  if coalesce(balance, 0) < it.price then
    raise exception 'Not enough Bones.';
  end if;
  update public.profiles set bones_balance = bones_balance - it.price where id = me;
  insert into public.fetch_owned (user_id, item_id, bones) values (me, p_item, it.price);
  perform public.fetch_equip(p_local_date, p_item);
  return balance - it.price;
end;
$$;
revoke execute on function public.fetch_buy(date, text, text) from public, anon;
grant execute on function public.fetch_buy(date, text, text) to authenticated;

-- Admin's setter (0327's), with the rate.
create or replace function public.admin_set_fetch_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  cfg public.fetch_config;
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
    elsif k = 'treats_day_cap' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 1 or (p ->> k)::numeric > 100000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'The daily cap is a whole number of treats from 1 to 100,000.';
      end if;
    elsif k = 'treats_per_bone' then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 0.1 or (p ->> k)::numeric > 100 then
        raise exception 'Treats per Bone is 0.1 to 100.';
      end if;
    elsif k in ('speed_start', 'speed_per100', 'speed_max') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a number.'; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cfg from public.fetch_config where id;
  if coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) not between 4 and 15 then
    raise exception 'The starting speed is 4 to 15 meters a second.';
  end if;
  if coalesce((p ->> 'speed_per100')::numeric, cfg.speed_per100) not between 0 and 3 then
    raise exception 'Faster by 0 to 3 meters a second every 100 m.';
  end if;
  if coalesce((p ->> 'speed_max')::numeric, cfg.speed_max) not between coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) and 22 then
    raise exception 'The top speed is from the starting speed up to 22 meters a second.';
  end if;
  update public.fetch_config c set
    enabled = coalesce((p ->> 'enabled')::boolean, c.enabled),
    board_per = coalesce((p ->> 'board_per')::int, c.board_per),
    treats_per_bone = coalesce((p ->> 'treats_per_bone')::numeric, c.treats_per_bone),
    treats_day_cap = coalesce((p ->> 'treats_day_cap')::int, c.treats_day_cap),
    rocket_per = coalesce((p ->> 'rocket_per')::int, c.rocket_per),
    jump_per = coalesce((p ->> 'jump_per')::int, c.jump_per),
    magnet_per = coalesce((p ->> 'magnet_per')::int, c.magnet_per),
    speed_start = coalesce((p ->> 'speed_start')::numeric, c.speed_start),
    speed_per100 = coalesce((p ->> 'speed_per100')::numeric, c.speed_per100),
    speed_max = coalesce((p ->> 'speed_max')::numeric, c.speed_max),
    updated_at = now()
  where c.id;
end;
$$;

-- What the screen reads (0339's), with the jar and treats prices.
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
  -- 0339: a run the app never finished (it closed mid-run) ends with its
  -- last saved distance, once it has been quiet for 30 minutes.
  perform public.fetch_close_stale(me);
  select * into c from public.fetch_config where id;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  select * into eq from public.fetch_equipped where user_id = me;
  return jsonb_build_object(
    'enabled', c.enabled,
    'gear', public.fetch_gear(me, p_local_date),
    'golden_prices', to_jsonb(c.golden_prices),
    -- How fast the trail runs (0327, Admin): the start, how much faster every
    -- 100 m, and the top speed, in meters a second.
    'speed', jsonb_build_object('start', c.speed_start, 'per100', c.speed_per100, 'max', c.speed_max),
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'best', (select jsonb_build_object('score', r.score, 'meters', r.meters, 'treats', r.treats, 'golden', r.golden) from public.fetch_runs r
             where r.user_id = me and r.day = p_local_date and r.finished_at is not null order by r.score desc, r.meters desc limit 1),
    'runs_today', (select count(*) from public.fetch_runs r where r.user_id = me and r.day = p_local_date and r.finished_at is not null),
    -- Today's best run per person by score, with its meters, treats and the
    -- Golden Bones it used.
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.name, 'score', b.score, 'meters', b.meters, 'treats', b.treats,
                                          'golden', b.golden, 'me', b.user_id = me) order by b.score desc, b.meters desc)
      from (
        select * from (
          select distinct on (r.user_id) r.user_id, r.score, r.meters, r.treats, r.golden,
                 coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
          from public.fetch_runs r join public.profiles p on p.id = r.user_id
          where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
          order by r.user_id, r.score desc, r.meters desc
        ) d order by d.score desc, d.meters desc limit 10
      ) b), '[]'::jsonb),
    -- Your place today among everyone's best runs, and how many ran (0328),
    -- so the screen can show where you stand outside the top 10.
    'my_place', (with bests as (
                   select distinct on (r.user_id) r.user_id, r.score, r.meters
                   from public.fetch_runs r
                   where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
                   order by r.user_id, r.score desc, r.meters desc),
                 mine as (select * from bests where bests.user_id = me)
                 select case when exists (select 1 from mine)
                   then 1 + (select count(*) from bests b, mine m where (b.score, b.meters) > (m.score, m.meters)) end),
    'runners', (select count(distinct r.user_id) from public.fetch_runs r
                where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)),
    -- 0344: the Treat jar, and each item's price in treats.
    'jar', jsonb_build_object('balance', public.fetch_jar_balance(me), 'banked', public.fetch_jar_banked(me),
                              'per_bone', (select c2.treats_per_bone from public.fetch_config c2 where c2.id),
                              'day_cap', (select c2.treats_day_cap from public.fetch_config c2 where c2.id)),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'price_treats', public.fetch_treat_price(i.price),
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;

-- Admin (0338's), with the jar.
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
    'config', jsonb_build_object('enabled', c.enabled, 'board_per', c.board_per, 'rocket_per', c.rocket_per, 'jump_per', c.jump_per, 'magnet_per', c.magnet_per,
                                 'speed_start', c.speed_start, 'speed_per100', c.speed_per100, 'speed_max', c.speed_max,
                                 'treats_per_bone', c.treats_per_bone, 'treats_day_cap', c.treats_day_cap),
    -- 0344: the Treat jar: treats banked and spent, by how many, and what they bought.
    'jar', jsonb_build_object(
      'banked', (select coalesce(sum(least(b.t, c.treats_day_cap)), 0) from (select max(r.treats) as t from public.fetch_runs r
                  where r.finished_at is not null and coalesce(r.treats, 0) > 0 and not public.is_test_account(r.user_id) group by r.user_id, r.day) b),
      'spent', (select coalesce(sum(j.spent), 0) from public.fetch_jar j where not public.is_test_account(j.user_id)),
      'spenders', (select count(*) from public.fetch_jar j where j.spent > 0 and not public.is_test_account(j.user_id)),
      'bought_treats', (select count(*) from public.fetch_owned o where o.treats > 0 and not public.is_test_account(o.user_id)),
      'bought_bones', (select count(*) from public.fetch_owned o where o.bones > 0 and not public.is_test_account(o.user_id)),
      'bought_treats_7d', (select count(*) from public.fetch_owned o where o.treats > 0 and o.created_at >= since and not public.is_test_account(o.user_id))),
    -- The dog doors this week: each kind run through, squirrels caught, and by how many people.
    'doors_7d', (select jsonb_build_object(
                   'skip', coalesce(sum((r.doors ->> 'skip')::int), 0), 'room', coalesce(sum((r.doors ->> 'room')::int), 0),
                   'squirrel', coalesce(sum((r.doors ->> 'squirrel')::int), 0), 'caught', coalesce(sum((r.doors ->> 'caught')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.doors <> '{}'::jsonb))
                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    -- 0338: the power-ups picked up this week, the crashes a Shield saved,
    -- and by how many people.
    'powers_7d', (select jsonb_build_object(
                   'double', coalesce(sum((r.powers ->> 'double')::int), 0), 'slow', coalesce(sum((r.powers ->> 'slow')::int), 0),
                   'shield', coalesce(sum((r.powers ->> 'shield')::int), 0), 'saved', coalesce(sum((r.powers ->> 'saved')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.powers <> '{}'::jsonb))
                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'tried', (select count(distinct r.user_id) from public.fetch_runs r where not public.is_test_account(r.user_id)),
    'people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'runs_7d', (select count(*) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'avg_meters_7d', (select coalesce(round(avg(r.meters)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_meters_7d', (select coalesce(max(r.meters), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'avg_score_7d', (select coalesce(round(avg(r.score)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_score_7d', (select coalesce(max(r.score), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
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
