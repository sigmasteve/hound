-- 0488: the hound game pays Paw Coins (Steve, Dec 2026: "we also need to think
-- about rewarding time in game ... actually Paw Coins should be rewarded ...
-- Not things that actual money purchasing bones can buy"; on the game's card
-- "Let the game pay Paw Coins, up to 60 a day?" he picked "Yes, Free play
-- included"). Off until Admin turns it on (game.coin_config.enabled).
--
-- Coins go into the Prize Counter's wallet (0243: paw_wallets, and a row in
-- paw_wallet_log for each payment, source 'hound_game'). The game is the one
-- exception to 0347's "Paw Coins only from Global challenges": a friends' game
-- can be made at will, but here the server sets the amounts and the day's
-- limit, so playing more can't print more. Coins still buy only the Prize
-- Counter's coin-only items, never Bones, and Bones never buy coins.
--
-- What pays (all Admin's, game.coin_config):
--   daily_pts      15  the first win of each level's deal for the day
--   free_pts        5  each won Free play round (0487)
--   find_pts        5  a find in the game (hg_find), finds_day (3) a day,
--                      each find id once a day, only on a day you've played
--   day_cap        60  all of the above together, a person's day (the phone's
--                      day, hg_day); never more than twice it in any 24 hours,
--                      since hg_day takes yesterday and tomorrow too
--   first_pts      50  the first win of each level ever, once a level, on top
--                      of the 60 and not counted in it
-- A lost round pays nothing. A run sent again pays nothing more (each run id
-- pays once), and the answer says what it paid the first time.
--
--   hg_submit_score / hg_submit_free  answer as before, plus 'coins' (below)
--   hg_find(find, day)                a find: 'coins' (below)
--   hg_wallet(day)                    'on', 'balance', 'today', 'limit',
--                                     'finds_left', 'paid' (today's payments),
--                                     'pays' {daily, free, find, first}: the
--                                     amounts Admin has set now
--   'coins' = { on, paid, first, today, limit, balance }: paid is this run's
--   (or find's) coins, the first-win bonus included; first the bonus alone;
--   today the day's coins under the limit; balance the wallet.
--   admin_hg_coins_overview(), admin_hg_set_coins(...)  Admin -> Overview ->
--   Games -> The hound game.
--
-- Run this once, after 0487, in the SQL Editor.

create table if not exists game.coin_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  daily_pts int not null default 15 check (daily_pts between 0 and 1000),
  free_pts int not null default 5 check (free_pts between 0 and 1000),
  find_pts int not null default 5 check (find_pts between 0 and 1000),
  finds_day int not null default 3 check (finds_day between 0 and 50),
  day_cap int not null default 60 check (day_cap between 0 and 10000),
  first_pts int not null default 50 check (first_pts between 0 and 10000),
  updated_at timestamptz not null default now()
);
insert into game.coin_config (id) values (true) on conflict (id) do nothing;
alter table game.coin_config enable row level security;

-- Every payment. kind 'daily' and 'first' are keyed by level, 'free' by run,
-- 'find' by the find's id.
create table if not exists game.coins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('daily', 'free', 'find', 'first')),
  ref text not null check (char_length(ref) between 1 and 60),
  run_id uuid,
  amount int not null check (amount > 0),
  at timestamptz not null default now()
);
create unique index if not exists game_coins_daily on game.coins (user_id, ref, day) where kind = 'daily';
create unique index if not exists game_coins_find on game.coins (user_id, ref, day) where kind = 'find';
create unique index if not exists game_coins_free on game.coins (user_id, ref) where kind = 'free';
create unique index if not exists game_coins_first on game.coins (user_id, ref) where kind = 'first';
create index if not exists game_coins_user on game.coins (user_id, at);
create index if not exists game_coins_run on game.coins (user_id, run_id) where run_id is not null;
alter table game.coins enable row level security;

revoke all on all tables in schema game from public, anon, authenticated;
revoke all on all sequences in schema game from public, anon, authenticated;

-- Where a wallet payment came from: null for a challenge's (0243-0417).
alter table public.paw_wallet_log add column if not exists source text;

-- Pays one row into the game's log and the wallet. Nothing when it's 0.
create or replace function public.hg_coin_pay(p_user uuid, p_day date, p_kind text, p_ref text, p_run uuid, p_amount int)
returns int
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce(p_amount, 0) <= 0 then
    return 0;
  end if;
  insert into game.coins (user_id, day, kind, ref, run_id, amount) values (p_user, p_day, p_kind, p_ref, p_run, p_amount)
  on conflict do nothing;
  if not found then
    return 0;
  end if;
  insert into public.paw_wallet_log (user_id, amount, source) values (p_user, p_amount, 'hound_game');
  insert into public.paw_wallets (user_id, balance, earned) values (p_user, p_amount, p_amount)
  on conflict (user_id) do update set balance = public.paw_wallets.balance + excluded.balance,
                                      earned = public.paw_wallets.earned + excluded.earned, updated_at = now();
  return p_amount;
end;
$$;
revoke execute on function public.hg_coin_pay(uuid, date, text, text, uuid, int) from public, anon, authenticated;

-- What's left under the limit for a day: the day's and the last 24 hours'.
create or replace function public.hg_coin_room(p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, least(
    c.day_cap - coalesce((select sum(x.amount) from game.coins x where x.user_id = p_user and x.day = p_day and x.kind <> 'first'), 0),
    2 * c.day_cap - coalesce((select sum(x.amount) from game.coins x where x.user_id = p_user and x.at > now() - interval '24 hours' and x.kind <> 'first'), 0)
  ))::int
  from game.coin_config c;
$$;
revoke execute on function public.hg_coin_room(uuid, date) from public, anon, authenticated;

create or replace function public.hg_coins_json(p_user uuid, p_day date, p_paid int, p_first int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'on', c.enabled,
    'paid', coalesce(p_paid, 0),
    'first', coalesce(p_first, 0),
    'today', coalesce((select sum(x.amount) from game.coins x where x.user_id = p_user and x.day = p_day and x.kind <> 'first'), 0),
    'limit', c.day_cap,
    'balance', coalesce((select w.balance from public.paw_wallets w where w.user_id = p_user), 0))
  from game.coin_config c;
$$;
revoke execute on function public.hg_coins_json(uuid, date, int, int) from public, anon, authenticated;

-- A finished run's coins. Called under hg_save's lock, once the run is saved.
-- A run already paid answers what it paid then.
create or replace function public.hg_pay_run(p_user uuid, p_run uuid, p_level text, p_day date, p_free boolean, p_won boolean, p_new boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c game.coin_config%rowtype;
  v_paid int := 0;
  v_first int := 0;
begin
  select * into c from game.coin_config;
  if p_new and c.enabled and p_won then
    if p_free then
      v_paid := public.hg_coin_pay(p_user, p_day, 'free', p_run::text, p_run, least(c.free_pts, public.hg_coin_room(p_user, p_day)));
    else
      v_paid := public.hg_coin_pay(p_user, p_day, 'daily', p_level, p_run, least(c.daily_pts, public.hg_coin_room(p_user, p_day)));
    end if;
    -- The level's first win ever, on either board.
    if not exists (select 1 from game.coins x where x.user_id = p_user and x.kind = 'first' and x.ref = p_level) then
      v_first := public.hg_coin_pay(p_user, p_day, 'first', p_level, p_run, c.first_pts);
    end if;
  elsif not p_new then
    select coalesce(sum(x.amount) filter (where x.kind <> 'first'), 0), coalesce(sum(x.amount) filter (where x.kind = 'first'), 0)
      into v_paid, v_first
    from game.coins x where x.user_id = p_user and x.run_id = p_run;
  end if;
  return public.hg_coins_json(p_user, p_day, v_paid + v_first, v_first);
end;
$$;
revoke execute on function public.hg_pay_run(uuid, uuid, text, date, boolean, boolean, boolean) from public, anon, authenticated;

-- 0487's hg_save, with the run's coins in its answer.
create or replace function public.hg_save(
  p_free boolean, p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  l game.levels%rowtype;
  v_sent game.scores%rowtype;
  v_before int;
  v_best int;
  v_place int;
begin
  if p_run is null then
    raise exception 'That score has no run.';
  end if;
  select * into l from game.levels x where x.id = p_level and x.enabled;
  if not found then
    raise exception 'That level isn''t open.';
  end if;
  if p_free then
    if p_seed is null or p_seed not between 1 and 4294967295 then
      raise exception 'That isn''t a deal.';
    end if;
  elsif p_seed is distinct from public.hg_seed(l.id, d) then
    raise exception 'That isn''t today''s deal.';
  end if;
  if p_score is null or p_score < 0 or p_score > l.max_score
     or p_moves_left is null or p_moves_left < 0 or p_moves_left >= l.moves
     or p_seconds is null or p_seconds < l.min_seconds or p_seconds > 86400
     or p_won is null then
    raise exception 'That score doesn''t add up.';
  end if;
  -- One at a time a person, so the day's limits and the best hold.
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  select * into v_sent from game.scores s where s.user_id = me and s.run_id = p_run;
  if found and (v_sent.free <> p_free or v_sent.level_id <> l.id) then
    raise exception 'That run is already on another board.';
  end if;
  select max(s.score) into v_before from game.scores s
  where s.user_id = me and s.level_id = l.id and s.free = p_free and (p_free or s.day = d) and s.run_id <> p_run;
  if v_sent.id is null then
    if (select count(*) from game.scores s where s.user_id = me and s.free = p_free and s.at > now() - interval '1 day') >= 200 then
      raise exception 'That''s plenty for one day. Come back tomorrow.';
    end if;
    insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free)
    values (me, p_run, l.id, d, p_seed, p_score, p_moves_left, p_seconds, p_won, p_free);
  end if;
  select max(s.score) into v_best from game.scores s
  where s.user_id = me and s.level_id = l.id and s.free = p_free and (p_free or s.day = d);
  if not public.is_test_account(me) then
    select 1 + count(*) into v_place from (
      select s.user_id from game.scores s
      where s.level_id = l.id and s.free = p_free and (p_free or s.day = d)
        and s.user_id <> me and not public.is_test_account(s.user_id)
      group by s.user_id having max(s.score) > v_best) o;
  end if;
  return jsonb_build_object('best', v_best, 'new_best', v_best > coalesce(v_before, -1), 'place', v_place,
    -- A retry answers with the run's own day and win, as first sent.
    'coins', public.hg_pay_run(me, p_run, l.id, coalesce(v_sent.day, d), p_free, coalesce(v_sent.won, p_won), v_sent.id is null));
end;
$$;
revoke execute on function public.hg_save(boolean, uuid, text, date, bigint, int, int, int, boolean) from public, anon, authenticated;

-- A find in the game: something spotted on the way, by the game's own id.
-- Each find id pays once a day, finds_day a day, and only on a day with a
-- saved run, so it can't be called without playing.
create or replace function public.hg_find(p_find text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  c game.coin_config%rowtype;
  v_paid int := 0;
  v_ref text := lower(trim(p_find));
begin
  if v_ref is null or v_ref !~ '^[a-z0-9_-]{1,40}$' then
    raise exception 'That isn''t a find.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_score'), hashtext(me::text));
  select * into c from game.coin_config;
  if c.enabled
     and exists (select 1 from game.scores s where s.user_id = me and s.day = d)
     and (select count(*) from game.coins x where x.user_id = me and x.day = d and x.kind = 'find') < c.finds_day then
    v_paid := public.hg_coin_pay(me, d, 'find', v_ref, null, least(c.find_pts, public.hg_coin_room(me, d)));
  end if;
  return public.hg_coins_json(me, d, v_paid, 0);
end;
$$;
revoke execute on function public.hg_find(text, date) from public, anon;
grant execute on function public.hg_find(text, date) to authenticated;

create or replace function public.hg_wallet(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  c game.coin_config%rowtype;
  j jsonb;
begin
  select * into c from game.coin_config;
  j := public.hg_coins_json(me, d, 0, 0) - 'paid' - 'first';
  return j || jsonb_build_object(
    'pays', jsonb_build_object('daily', c.daily_pts, 'free', c.free_pts, 'find', c.find_pts, 'first', c.first_pts),
    'finds_left', greatest(0, c.finds_day - (select count(*) from game.coins x where x.user_id = me and x.day = d and x.kind = 'find')),
    'paid', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'ref', x.ref, 'amount', x.amount, 'at', x.at) order by x.at)
      from game.coins x where x.user_id = me and x.day = d), '[]'::jsonb));
end;
$$;
revoke execute on function public.hg_wallet(date) from public, anon;
grant execute on function public.hg_wallet(date) to authenticated;

-- ── Admin ──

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
      -- People who reached the day's limit, a day, over the last 7.
      'capped_7d', (select count(*) from (select user_id, day from x where kind <> 'first' and day > current_date - 7
                      group by user_id, day having sum(amount) >= c.day_cap) t),
      'by_kind_7d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from
                      (select kind, sum(amount) as n from x where at > now() - interval '7 days' group by kind) t),
      -- What the game's coins bought: their earners' Prize Counter buys.
      'spent_by_players', (select coalesce(sum(-l.amount), 0) from public.paw_wallet_log l
                      where l.item_id is not null and l.user_id in (select distinct user_id from x)))
  );
end;
$$;
revoke execute on function public.admin_hg_coins_overview() from public, anon;
grant execute on function public.admin_hg_coins_overview() to authenticated;

create or replace function public.admin_hg_set_coins(p_enabled boolean, p_daily int, p_free int, p_find int,
  p_finds_day int, p_day_cap int, p_first int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update game.coin_config set enabled = coalesce(p_enabled, enabled), daily_pts = coalesce(p_daily, daily_pts),
    free_pts = coalesce(p_free, free_pts), find_pts = coalesce(p_find, find_pts), finds_day = coalesce(p_finds_day, finds_day),
    day_cap = coalesce(p_day_cap, day_cap), first_pts = coalesce(p_first, first_pts), updated_at = now()
  where id;
exception when check_violation then
  raise exception 'Those numbers are out of range.';
end;
$$;
revoke execute on function public.admin_hg_set_coins(boolean, int, int, int, int, int, int) from public, anon;
grant execute on function public.admin_hg_set_coins(boolean, int, int, int, int, int, int) to authenticated;
