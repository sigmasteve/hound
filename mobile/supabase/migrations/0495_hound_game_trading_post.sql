-- 0495: the hound game's trading post (Steve, Dec 2026, in the game's project:
-- yes to a first version with a shop and a trade-in, and to 100 Paw Coins a day
-- in total). Off until Admin turns it on (game.shop_config.enabled), and it
-- needs the game's Paw Coins on too (0488's game.coin_config.enabled). Prices
-- and the basket's numbers are examples, all Admin's.
--
-- 1. The day's limit is 100 (it was 60): puzzles, Free play, finds and
--    trade-ins together; first wins stay outside it, as before. Twice it in any
--    24 hours (hg_coin_room), so 200.
-- 2. The shop (game.shop_items, game.shop_owned): the game's own looks for Paw
--    Coins. Never kennel_items: never worn or placed in the Kennel, never sold
--    for Bones. An item switched off stays owned. Names and pictures are the
--    game's; Hound keeps only the id, the price, on/off and the order.
-- 3. The trade-in: a basket of trade_finds (10) finds from the game's bag
--    (sticks, stones, shells) for trade_pts (5) coins, trades_day (5) baskets a
--    day, only on a day with a finished round, inside the day's limit. The bag
--    lives on the phone, so Hound can't tell a find is real: the limits are
--    what hold it (25 coins a day at most, inside the 100, each basket once).
--    Coins buy only looks and nothing passes between players.
--
--   hg_shop(day)                     { on, balance, items: [{ id, price, owned }],
--                                      trade: { finds, pays, left, played } }
--                                      items: those on, and any you own.
--   hg_shop_buy(item, price, day)    answers as hg_shop. price is the one the
--                                      player saw. Owned already: takes nothing.
--   hg_trade(trade, gave, day)       a basket, gave = {stick, stone, shell}:
--                                      hg_coins_json's { on, paid, first, today,
--                                      limit, balance } plus left and why (null
--                                      when it paid; off, play, baskets, limit).
--   admin_hg_shop_overview(), admin_hg_set_shop(...), admin_hg_set_shop_item(...)
--   Admin -> Overview -> Hound Game -> Trading post.
--
-- Run this once, after 0494, in the SQL Editor.

-- ── 1. 100 a day ──

alter table game.coin_config alter column day_cap set default 100;
update game.coin_config set day_cap = 100, updated_at = now() where day_cap = 60;

-- Trade-ins are paid through game.coins, so they count in hg_coin_room.
alter table game.coins drop constraint if exists coins_kind_check;
alter table game.coins add constraint coins_kind_check check (kind in ('daily', 'free', 'find', 'first', 'trade'));
create unique index if not exists game_coins_trade on game.coins (user_id, ref) where kind = 'trade';

-- ── 2. Settings, items, what's owned, baskets ──

create table if not exists game.shop_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  trade_finds int not null default 10 check (trade_finds between 1 and 100),
  trade_pts int not null default 5 check (trade_pts between 1 and 1000),
  trades_day int not null default 5 check (trades_day between 0 and 50),
  updated_at timestamptz not null default now()
);
insert into game.shop_config (id) values (true) on conflict (id) do nothing;
alter table game.shop_config enable row level security;

create table if not exists game.shop_items (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  price int not null check (price between 1 and 100000),
  enabled boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
insert into game.shop_items (id, price, sort) values
  ('pinwheel', 40, 1),
  ('string-lights', 75, 2),
  ('fountain', 120, 3),
  ('stone-hound', 150, 4)
on conflict (id) do nothing;
alter table game.shop_items enable row level security;

create table if not exists game.shop_owned (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references game.shop_items (id) on delete cascade,
  price int not null check (price >= 0),
  at timestamptz not null default now(),
  primary key (user_id, item_id)
);
alter table game.shop_owned enable row level security;

-- Each basket that paid, with what was given, for Admin. One that paid nothing
-- isn't kept.
create table if not exists game.trades (
  user_id uuid not null references public.profiles (id) on delete cascade,
  id uuid not null,
  day date not null,
  stick int not null default 0 check (stick >= 0),
  stone int not null default 0 check (stone >= 0),
  shell int not null default 0 check (shell >= 0),
  paid int not null check (paid > 0),
  at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists game_trades_day on game.trades (user_id, day);
alter table game.trades enable row level security;

revoke all on all tables in schema game from public, anon, authenticated;

-- ── 3. What the game calls ──

create or replace function public.hg_shop_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'on', s.enabled and c.enabled,
    'balance', coalesce((select w.balance from public.paw_wallets w where w.user_id = p_user), 0),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'price', i.price, 'owned', o.user_id is not null) order by i.sort, i.price, i.id)
      from game.shop_items i
      left join game.shop_owned o on o.item_id = i.id and o.user_id = p_user
      where i.enabled or o.user_id is not null), '[]'::jsonb),
    'trade', jsonb_build_object(
      'finds', s.trade_finds,
      'pays', s.trade_pts,
      'left', greatest(0, s.trades_day - (select count(*) from game.trades t where t.user_id = p_user and t.day = p_day))::int,
      'played', exists (select 1 from game.scores x where x.user_id = p_user and x.day = p_day)))
  from game.shop_config s, game.coin_config c;
$$;
revoke execute on function public.hg_shop_json(uuid, date) from public, anon, authenticated;

create or replace function public.hg_shop(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
begin
  return public.hg_shop_json(me, d);
end;
$$;
revoke execute on function public.hg_shop(date) from public, anon;
grant execute on function public.hg_shop(date) to authenticated;

create or replace function public.hg_shop_buy(p_item text, p_price int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_id text := lower(trim(p_item));
  it game.shop_items%rowtype;
  have int;
begin
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  -- Owned already: a retry, so nothing more is taken, whatever the switches.
  if exists (select 1 from game.shop_owned o where o.user_id = me and o.item_id = v_id) then
    return public.hg_shop_json(me, d);
  end if;
  if not coalesce((select s.enabled from game.shop_config s), false)
     or not coalesce((select c.enabled from game.coin_config c), false) then
    raise exception 'The trading post is closed.';
  end if;
  select * into it from game.shop_items i where i.id = v_id and i.enabled;
  if not found then
    raise exception 'That isn''t in the shop.';
  end if;
  if p_price is distinct from it.price then
    raise exception 'The price has changed.';
  end if;
  select w.balance into have from public.paw_wallets w where w.user_id = me for update;
  if coalesce(have, 0) < it.price then
    raise exception 'That''s % Paw Coins and you have %.', it.price, coalesce(have, 0);
  end if;
  update public.paw_wallets set balance = balance - it.price, spent = spent + it.price, updated_at = now() where user_id = me;
  insert into public.paw_wallet_log (user_id, amount, source) values (me, -it.price, 'hound_game');
  insert into game.shop_owned (user_id, item_id, price) values (me, it.id, it.price);
  return public.hg_shop_json(me, d);
end;
$$;
revoke execute on function public.hg_shop_buy(text, int, date) from public, anon;
grant execute on function public.hg_shop_buy(text, int, date) to authenticated;

-- One basket. Pays all of trade_pts or nothing, and says why when nothing.
create or replace function public.hg_trade(p_trade uuid, p_gave jsonb, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  s game.shop_config%rowtype;
  c game.coin_config%rowtype;
  t game.trades%rowtype;
  v_stick int;
  v_stone int;
  v_shell int;
  v_why text;
  v_paid int := 0;
  v_left int;
begin
  if p_trade is null then
    raise exception 'That basket has no id.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  select * into s from game.shop_config;
  select * into c from game.coin_config;

  -- The same basket again: what it paid then, nothing more.
  select * into t from game.trades x where x.user_id = me and x.id = p_trade;
  if found then
    v_left := greatest(0, s.trades_day - (select count(*) from game.trades x where x.user_id = me and x.day = t.day))::int;
    return public.hg_coins_json(me, t.day, t.paid, 0) || jsonb_build_object('left', v_left, 'why', null);
  end if;

  if p_gave is null or jsonb_typeof(p_gave) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_gave) k where k not in ('stick', 'stone', 'shell'))
     or exists (select 1 from jsonb_each(p_gave) e
                where jsonb_typeof(e.value) <> 'number' or (e.value #>> '{}') !~ '^[0-9]{1,4}$') then
    raise exception 'That basket doesn''t add up.';
  end if;
  v_stick := coalesce((p_gave ->> 'stick')::int, 0);
  v_stone := coalesce((p_gave ->> 'stone')::int, 0);
  v_shell := coalesce((p_gave ->> 'shell')::int, 0);
  if v_stick + v_stone + v_shell <> s.trade_finds then
    raise exception 'That basket doesn''t add up.';
  end if;

  v_left := greatest(0, s.trades_day - (select count(*) from game.trades x where x.user_id = me and x.day = d))::int;
  if not (s.enabled and c.enabled) then
    v_why := 'off';
  elsif not exists (select 1 from game.scores x where x.user_id = me and x.day = d) then
    v_why := 'play';
  elsif v_left <= 0 then
    v_why := 'baskets';
  elsif public.hg_coin_room(me, d) < s.trade_pts then
    v_why := 'limit';
  else
    v_paid := public.hg_coin_pay(me, d, 'trade', p_trade::text, null, s.trade_pts);
    if v_paid > 0 then
      insert into game.trades (user_id, id, day, stick, stone, shell, paid)
      values (me, p_trade, d, v_stick, v_stone, v_shell, v_paid);
      v_left := v_left - 1;
    else
      v_why := 'limit';
    end if;
  end if;
  return public.hg_coins_json(me, d, v_paid, 0) || jsonb_build_object('left', v_left, 'why', v_why);
end;
$$;
revoke execute on function public.hg_trade(uuid, jsonb, date) from public, anon;
grant execute on function public.hg_trade(uuid, jsonb, date) to authenticated;

-- ── Admin ──

-- 0488's overview, with the trading post's spending in spent_by_players.
create or replace function public.admin_hg_coins_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.coin_config%rowtype;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from game.coin_config;
  return (
    with x as (select k.* from game.coins k where not public.is_test_account(k.user_id))
    select jsonb_build_object(
      'enabled', c.enabled, 'daily_pts', c.daily_pts, 'free_pts', c.free_pts, 'find_pts', c.find_pts,
      'finds_day', c.finds_day, 'day_cap', c.day_cap, 'first_pts', c.first_pts,
      'paid', (select coalesce(sum(amount), 0) from x),
      'paid_7d', (select coalesce(sum(amount), 0) from x where at > now() - interval '7 days'),
      'people', (select count(distinct user_id) from x),
      'people_7d', (select count(distinct user_id) from x where at > now() - interval '7 days'),
      'capped_7d', (select count(*) from (select user_id, day from x where kind <> 'first' and day > current_date - 7
                      group by user_id, day having sum(amount) >= c.day_cap) t),
      'by_kind_7d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from
                      (select kind, sum(amount) as n from x where at > now() - interval '7 days' group by kind) t),
      -- What the game's earners spent: Prize Counter items and the game's shop.
      'spent_by_players', (select coalesce(sum(-l.amount), 0) from public.paw_wallet_log l
                      where (l.item_id is not null or (l.source = 'hound_game' and l.amount < 0))
                        and l.user_id in (select distinct user_id from x)))
  );
end;
$$;
revoke execute on function public.admin_hg_coins_overview() from public, anon;
grant execute on function public.admin_hg_coins_overview() to authenticated;

create or replace function public.admin_hg_shop_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  s game.shop_config%rowtype;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into s from game.shop_config;
  return (
    with t as (select x.* from game.trades x where not public.is_test_account(x.user_id)),
         o as (select x.* from game.shop_owned x where not public.is_test_account(x.user_id))
    select jsonb_build_object(
      'enabled', s.enabled,
      'coins_on', coalesce((select c.enabled from game.coin_config c), false),
      'trade_finds', s.trade_finds, 'trade_pts', s.trade_pts, 'trades_day', s.trades_day,
      'trades', (select count(*) from t),
      'trades_7d', (select count(*) from t where at > now() - interval '7 days'),
      'trade_paid', (select coalesce(sum(paid), 0) from t),
      'trade_paid_7d', (select coalesce(sum(paid), 0) from t where at > now() - interval '7 days'),
      'traders', (select count(distinct user_id) from t),
      'traders_7d', (select count(distinct user_id) from t where at > now() - interval '7 days'),
      -- A person's day at the basket limit, over the last 7 days.
      'basket_capped_7d', (select count(*) from (select user_id, day from t where day > current_date - 7
                             group by user_id, day having count(*) >= s.trades_day) z),
      'gave', jsonb_build_object('stick', (select coalesce(sum(stick), 0) from t),
                                 'stone', (select coalesce(sum(stone), 0) from t),
                                 'shell', (select coalesce(sum(shell), 0) from t)),
      'sold', (select count(*) from o),
      'sold_7d', (select count(*) from o where at > now() - interval '7 days'),
      'spent', (select coalesce(sum(price), 0) from o),
      'spent_7d', (select coalesce(sum(price), 0) from o where at > now() - interval '7 days'),
      'buyers', (select count(distinct user_id) from o),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'price', i.price, 'enabled', i.enabled, 'sort', i.sort,
                 'sold', (select count(*) from o where o.item_id = i.id)) order by i.sort, i.price, i.id)
        from game.shop_items i), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_hg_shop_overview() from public, anon;
grant execute on function public.admin_hg_shop_overview() to authenticated;

create or replace function public.admin_hg_set_shop(p_enabled boolean, p_trade_finds int, p_trade_pts int, p_trades_day int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update game.shop_config set enabled = coalesce(p_enabled, enabled), trade_finds = coalesce(p_trade_finds, trade_finds),
    trade_pts = coalesce(p_trade_pts, trade_pts), trades_day = coalesce(p_trades_day, trades_day), updated_at = now()
  where id;
exception when check_violation then
  raise exception 'Those numbers are out of range.';
end;
$$;
revoke execute on function public.admin_hg_set_shop(boolean, int, int, int) from public, anon;
grant execute on function public.admin_hg_set_shop(boolean, int, int, int) to authenticated;

-- Adds an item, or changes one. Taking one off keeps it with whoever owns it.
create or replace function public.admin_hg_set_shop_item(p_id text, p_price int, p_enabled boolean, p_sort int)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_id text := lower(trim(p_id));
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if v_id is null or v_id !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'Use a-z, 0-9, - or _ for the id.';
  end if;
  update game.shop_items set price = coalesce(p_price, price), enabled = coalesce(p_enabled, enabled),
    sort = coalesce(p_sort, sort), updated_at = now()
  where id = v_id;
  if not found then
    if p_price is null then
      raise exception 'A new item needs a price.';
    end if;
    insert into game.shop_items (id, price, enabled, sort) values (v_id, p_price, coalesce(p_enabled, true), coalesce(p_sort, 0));
  end if;
exception when check_violation then
  raise exception 'That price is out of range.';
end;
$$;
revoke execute on function public.admin_hg_set_shop_item(text, int, boolean, int) from public, anon;
grant execute on function public.admin_hg_set_shop_item(text, int, boolean, int) to authenticated;
