-- 0418: Hound Craps' friends' table.
--
-- Steve, Dec 2026: "Hound Craps, but I want to see Solo/Global first to test,
-- but friends' a fast follow, as this is the Hound part"; then "Build the
-- friends' table for Craps". The mock-up's Cr7 (claude.ai/artifact/
-- 1W66rA2yLuZSamTVXSJRqY): up to 6 friends, the shooter rotates on a
-- seven-out, everyone bets with or against the shooter, async like
-- H-O-R-S-E: a shooter has 2 hours to roll before the dice pass.
--
-- A game that isn't a Global is one shared table (a "Just me" game is a
-- table of one, so it plays as before): one shooter, one point. Each
-- player keeps their own chips and bets; the shooter's roll settles every
-- seat's bets with the same dice. A Global keeps everyone at their own
-- table (0417, unchanged).
--
--   craps_bet(challenge, bets, take): chips down (or a bet taken down)
--     between rolls, for anyone at the table.
--   craps_roll: at a friends' table only the shooter rolls (the same call
--     as before; the server knows which table it is).
--   craps_pass_dice(challenge): the shooter hands the dice on.
--   The dice pass on a seven-out (the shooter's Second wind keeps them),
--   when the shooter passes them, or after craps_config.shooter_wait_min
--   (120) with no roll: checked whenever the game is read, and every 10
--   minutes (craps_tables_tick_all). Each pass is a push to the new
--   shooter, and a heater (heater_rolls, 8, rolls without a 7) is a push to
--   the rest of the table, once a hand.
--   A table seats craps_config.table_seats (6).
--   craps_state adds 'friends_table' (the shooter, the seats and their bets
--   with or against, when the dice pass by time, the table's last roll with
--   what it did to your bets), and its point, streak and last rolls are the
--   table's.
--   admin_craps_overview counts a roll once (not once a seat) and adds
--   'tables'.

-- ── The numbers ──

alter table public.craps_config
  add column if not exists shooter_wait_min integer not null default 120 check (shooter_wait_min between 10 and 1440),
  add column if not exists table_seats integer not null default 6 check (table_seats between 2 and 12),
  add column if not exists heater_rolls integer not null default 8 check (heater_rolls between 3 and 50);

-- ── The table ──

alter table public.craps_games
  add column if not exists shooter uuid references public.profiles (id) on delete set null,
  add column if not exists shooter_since timestamptz,
  add column if not exists point integer check (point in (4, 5, 6, 8, 9, 10)),
  add column if not exists streak integer not null default 0,
  add column if not exists last_roll_at timestamptz,
  add column if not exists table_rolls integer not null default 0,
  -- The streak a heater push went out at, this hand, and heaters so far.
  add column if not exists heater_at integer,
  add column if not exists heaters integer not null default 0;

-- Chips a player put down (and took down) between rolls with craps_bet,
-- written onto their next roll's row so Admin's bets count them.
alter table public.craps_players
  add column if not exists placed_since jsonb not null default '{}'::jsonb,
  add column if not exists took_since jsonb not null default '[]'::jsonb;

-- Who threw (null: your own table) and which of the table's rolls it was.
alter table public.craps_rolls
  add column if not exists shooter_id uuid references public.profiles (id) on delete set null,
  add column if not exists table_roll integer;
create index if not exists craps_rolls_table on public.craps_rolls (challenge_id, table_roll) where shooter_id is not null;

-- Every time the dice changed hands.
create table if not exists public.craps_passes (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid references public.profiles (id) on delete set null,
  why text not null check (why in ('first', 'seven_out', 'pass', 'time', 'left')),
  at timestamptz not null default now()
);
create index if not exists craps_passes_game on public.craps_passes (challenge_id, id desc);
alter table public.craps_passes enable row level security;
revoke all on public.craps_passes from anon;
revoke insert, update, delete on public.craps_passes from authenticated;
revoke select on public.craps_passes from authenticated;

-- A friends' table's rolls are seen by everyone at it (the history and the
-- last roll come through craps_state, which reads as the server).

-- ── Seats and the shooter ──

-- The seats in the order people sat down (joined).
create or replace function public.craps_seats(p_challenge uuid)
returns table (user_id uuid, seat int)
language sql
stable
security definer set search_path = public
as $$
  select p.user_id, (row_number() over (order by p.created_at, p.user_id))::int
  from public.craps_players p
  where p.challenge_id = p_challenge
    and exists (select 1 from public.challenge_participants cp where cp.challenge_id = p.challenge_id and cp.user_id = p.user_id);
$$;
revoke execute on function public.craps_seats(uuid) from public, anon, authenticated;

-- The next seat round the table after p_after (the first seat when p_after
-- isn't sitting).
create or replace function public.craps_next_shooter(p_challenge uuid, p_after uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  with s as (select * from public.craps_seats(p_challenge)),
  me as (select s.seat from s where s.user_id = p_after)
  select coalesce(
    (select s.user_id from s where s.seat > (select seat from me) order by s.seat limit 1),
    (select s.user_id from s order by s.seat limit 1));
$$;
revoke execute on function public.craps_next_shooter(uuid, uuid) from public, anon, authenticated;

-- A table is live while its game is on.
create or replace function public.craps_table_live(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.challenges c
                 where c.id = p_challenge and c.kind::text = 'craps' and not c.is_global
                   and c.score_settled_at is null and now() >= c.starts_at and now() < c.ends_at);
$$;
revoke execute on function public.craps_table_live(uuid) from public, anon, authenticated;

-- The dice go to p_to: the table's row is updated and the new shooter told
-- (not when they're handing the dice to themselves).
create or replace function public.craps_give_dice(p_challenge uuid, p_to uuid, p_from uuid, p_why text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  v_from text;
  v_msg text;
begin
  update public.craps_games set shooter = p_to, shooter_since = now(), heater_at = null
    where challenge_id = p_challenge;
  insert into public.craps_passes (challenge_id, from_user, to_user, why) values (p_challenge, p_from, p_to, p_why);
  if p_to is null or p_to is not distinct from p_from or p_why = 'first' then
    return;
  end if;
  select * into c from public.challenges where id = p_challenge;
  v_from := coalesce(split_part(public.golf_name(p_from), ' ', 1), 'The shooter');
  v_msg := case p_why
    when 'seven_out' then v_from || ' sevened out. The dice are yours'
    when 'pass' then v_from || ' passed you the dice'
    when 'time' then v_from || ' didn''t roll in time. The dice are yours'
    else 'The dice are yours' end;
  perform public.craps_notify(p_challenge, p_to, 'Your roll · ' || c.name,
    v_msg || format(' (%s to roll).', public.craps_wait_words((select shooter_wait_min from public.craps_config where id = 1))));
end;
$$;
revoke execute on function public.craps_give_dice(uuid, uuid, uuid, text) from public, anon, authenticated;

create or replace function public.craps_wait_words(p_min int)
returns text
language sql
immutable
as $$
  select case when p_min % 60 = 0 then (p_min / 60)::text || case when p_min = 60 then ' hour' else ' hours' end
              else p_min::text || ' minutes' end;
$$;
revoke execute on function public.craps_wait_words(int) from public, anon, authenticated;

-- Keeps a friends' table moving: a first shooter, a shooter who left, and
-- the dice passing after shooter_wait_min with no roll. Cheap when there's
-- nothing to do (no lock); locks the table's row only to pass the dice.
create or replace function public.craps_table_tick(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  g public.craps_games%rowtype;
  cfg public.craps_config%rowtype;
  v_seated boolean;
  v_next uuid;
  v_idle timestamptz;
begin
  if not public.craps_table_live(p_challenge) then
    return;
  end if;
  select * into cfg from public.craps_config where id = 1;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    return;
  end if;
  v_seated := g.shooter is not null and exists (select 1 from public.craps_seats(p_challenge) s where s.user_id = g.shooter);
  v_idle := greatest(g.shooter_since, g.last_roll_at);
  if v_seated and (v_idle is null or now() < v_idle + make_interval(mins => cfg.shooter_wait_min)) then
    return;
  end if;
  -- Something to do: lock and look again.
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  v_seated := g.shooter is not null and exists (select 1 from public.craps_seats(p_challenge) s where s.user_id = g.shooter);
  v_idle := greatest(g.shooter_since, g.last_roll_at);
  if g.shooter is null then
    v_next := public.craps_next_shooter(p_challenge, null);
    if v_next is not null then
      perform public.craps_give_dice(p_challenge, v_next, null, 'first');
    end if;
  elsif not v_seated then
    v_next := public.craps_next_shooter(p_challenge, null);
    perform public.craps_give_dice(p_challenge, v_next, g.shooter, 'left');
  elsif v_idle is not null and now() >= v_idle + make_interval(mins => cfg.shooter_wait_min) then
    v_next := public.craps_next_shooter(p_challenge, g.shooter);
    if v_next is not null and v_next <> g.shooter then
      perform public.craps_give_dice(p_challenge, v_next, g.shooter, 'time');
    end if;
  end if;
end;
$$;
revoke execute on function public.craps_table_tick(uuid) from public, anon, authenticated;

create or replace function public.craps_tables_tick_all()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in select g.challenge_id from public.craps_games g join public.challenges c on c.id = g.challenge_id
           where not c.is_global and c.score_settled_at is null and now() >= c.starts_at and now() < c.ends_at loop
    perform public.craps_table_tick(r.challenge_id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.craps_tables_tick_all() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('hound-craps-tables');
exception when others then null;
end $$;
select cron.schedule('hound-craps-tables', '*/10 * * * *', $$ select public.craps_tables_tick_all(); $$);

-- A player's bankroll brought up to today (craps_sync), with the table's
-- point and streak at a friends' table.
create or replace function public.craps_seat_sync(p_challenge uuid, p_user uuid)
returns public.craps_players
language plpgsql
security definer set search_path = public
as $$
declare
  p public.craps_players%rowtype;
  g public.craps_games%rowtype;
begin
  p := public.craps_sync(p_challenge, p_user);
  if p.user_id is null then
    return p;
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if exists (select 1 from public.challenges c where c.id = p_challenge and not c.is_global)
     and (p.point is distinct from g.point or p.streak is distinct from g.streak) then
    update public.craps_players x set point = g.point, streak = g.streak
      where x.challenge_id = p_challenge and x.user_id = p_user
      returning * into p;
  end if;
  return p;
end;
$$;
revoke execute on function public.craps_seat_sync(uuid, uuid) from public, anon, authenticated;

-- ── Chips down between rolls ──

-- Takes bets down and puts new chips down for a player, checked as 0417's
-- roll checks them (level, timing against the point, chips in hand, table
-- limits, odds behind a line bet). Expects the player's row brought up to
-- today. Returns {adds, took}.
create or replace function public.craps_place_bets(p_challenge uuid, p_user uuid, p_bets jsonb, p_take jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  g public.craps_games%rowtype;
  cfg public.craps_config%rowtype;
  p public.craps_players%rowtype;
  a record;
  bl record;
  today date;
  v_lvl int;
  eff_max int;
  eff_odds int;
  v_spots jsonb;
  adds jsonb := '{}'::jsonb;
  took jsonb := '[]'::jsonb;
  item jsonb;
  k text;
  amt int;
  s int;
  line int;
  total_new int := 0;
begin
  select * into g from public.craps_games where challenge_id = p_challenge;
  select * into cfg from public.craps_config where id = 1;
  select * into p from public.craps_players x where x.challenge_id = p_challenge and x.user_id = p_user for update;
  today := public.soccer_today(p_user);
  select * into a from public.craps_allow(p_challenge, p_user, today);
  v_lvl := case when g.bets = 'any' then 5 else p.level end;
  eff_max := case when a.roller then cfg.roller_max else cfg.table_max end;
  eff_odds := case when a.roller then cfg.roller_odds else cfg.odds_mult end;
  v_spots := p.spots;

  if p_take is not null and jsonb_typeof(p_take) <> 'null' then
    if jsonb_typeof(p_take) <> 'array' then
      raise exception 'That bet can''t come down.';
    end if;
    for item in select x from jsonb_array_elements(p_take) x loop
      k := item #>> '{}';
      if jsonb_typeof(item) <> 'string' or k !~ '^(place_(4|5|6|8|9|10)|hard_(4|6|8|10)|pass_odds|dont_odds)$' then
        raise exception 'That bet can''t come down.';
      end if;
      if v_spots ? k then
        p.chips := p.chips + (v_spots ->> k)::int;
        v_spots := v_spots - k;
        took := took || to_jsonb(k);
      end if;
    end loop;
  end if;

  if p_bets is not null and jsonb_typeof(p_bets) <> 'null' then
    if jsonb_typeof(p_bets) <> 'array' then
      raise exception 'Pick a bet.';
    end if;
    for item in select x from jsonb_array_elements(p_bets) x loop
      k := item ->> 'bet';
      select * into bl from public.craps_bet_list() l where l.id = k;
      if bl.id is null then
        raise exception 'Pick a bet.';
      end if;
      if jsonb_typeof(item -> 'amount') is distinct from 'number' or (item ->> 'amount') !~ '^[0-9]{1,7}$' or (item ->> 'amount')::int <= 0 then
        raise exception 'Bet whole chips.';
      end if;
      amt := (item ->> 'amount')::int;
      if bl.lvl > v_lvl then
        raise exception '% opens at level % (%).', bl.name, bl.lvl, public.craps_level_name(bl.lvl);
      end if;
      if bl.timing = 'comeout' and p.point is not null then
        raise exception '% goes down before the come-out roll.', bl.name;
      end if;
      if bl.timing in ('point', 'odds') and p.point is null then
        raise exception '% needs a point.', bl.name;
      end if;
      adds := jsonb_set(adds, array[k], to_jsonb(coalesce((adds ->> k)::int, 0) + amt));
      total_new := total_new + amt;
    end loop;
  end if;
  if total_new > p.chips then
    raise exception 'Not enough chips.';
  end if;
  for k, amt in select e.key, e.value::int from jsonb_each_text(adds) e loop
    v_spots := jsonb_set(v_spots, array[k], to_jsonb(coalesce((v_spots ->> k)::int, 0) + amt));
  end loop;
  for k in select e.key from jsonb_each_text(adds) e loop
    s := (v_spots ->> k)::int;
    if s < cfg.table_min then
      raise exception 'The table minimum is %.', cfg.table_min;
    end if;
    if k in ('pass_odds', 'dont_odds') then
      line := (v_spots ->> case k when 'pass_odds' then 'pass' else 'dontpass' end)::int;
      if line is null then
        raise exception 'Odds go behind your % bet.', case k when 'pass_odds' then 'Pass Line' else 'Don''t Pass' end;
      end if;
      if s > eff_odds * line then
        raise exception 'Odds go up to %× your line bet.', eff_odds;
      end if;
    elsif s > eff_max then
      raise exception 'The most on one bet is %.', eff_max;
    end if;
  end loop;

  update public.craps_players x set chips = p.chips - total_new, spots = v_spots
    where x.challenge_id = p_challenge and x.user_id = p_user;
  return jsonb_build_object('adds', adds, 'took', took);
end;
$$;
revoke execute on function public.craps_place_bets(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

-- Adds what went down to the player's tally for their next roll's row.
create or replace function public.craps_note_placed(p_challenge uuid, p_user uuid, p_adds jsonb, p_took jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  v int;
  merged jsonb;
begin
  select placed_since into merged from public.craps_players where challenge_id = p_challenge and user_id = p_user;
  for k, v in select e.key, e.value::int from jsonb_each_text(coalesce(p_adds, '{}'::jsonb)) e loop
    merged := jsonb_set(coalesce(merged, '{}'::jsonb), array[k], to_jsonb(coalesce((merged ->> k)::int, 0) + v));
  end loop;
  update public.craps_players x set placed_since = coalesce(merged, '{}'::jsonb),
      took_since = x.took_since || coalesce(p_took, '[]'::jsonb)
    where x.challenge_id = p_challenge and x.user_id = p_user;
end;
$$;
revoke execute on function public.craps_note_placed(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;

-- A friends' table: chips down (or bets taken down) between rolls.
create or replace function public.craps_bet(p_challenge uuid, p_bets jsonb default '[]'::jsonb, p_take jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  p public.craps_players%rowtype;
  v_reason text;
  v jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  if c.is_global then
    raise exception 'At your own table, bets go down with your roll.';
  end if;
  v_reason := public.craps_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  perform public.craps_table_tick(p_challenge);
  -- The table first, then the seat: a roll can't land halfway through.
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  perform public.craps_seat_sync(p_challenge, me);
  v := public.craps_place_bets(p_challenge, me, p_bets, p_take);
  perform public.craps_note_placed(p_challenge, me, v -> 'adds', v -> 'took');
  select * into p from public.craps_players where challenge_id = p_challenge and user_id = me;
  return jsonb_build_object('chips', p.chips, 'on_table', public.craps_on_table(p.spots), 'table', p.spots, 'net', p.net,
                            'point', g.point);
end;
$$;
revoke execute on function public.craps_bet(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.craps_bet(uuid, jsonb, jsonb) to authenticated;

-- The shooter hands the dice on.
create or replace function public.craps_pass_dice(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  v_next uuid;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' or c.is_global then
    raise exception 'That isn''t a friends'' Craps table.';
  end if;
  if not public.craps_table_live(p_challenge) then
    raise exception '%', coalesce(public.craps_reason(p_challenge, me), 'Hound Craps is over.');
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  if g.shooter is distinct from me then
    raise exception 'Only the shooter can pass the dice.';
  end if;
  v_next := public.craps_next_shooter(p_challenge, me);
  if v_next is null or v_next = me then
    raise exception 'There''s no one to pass the dice to.';
  end if;
  perform public.craps_give_dice(p_challenge, v_next, me, 'pass');
  return jsonb_build_object('shooter', v_next, 'name', public.golf_name(v_next));
end;
$$;
revoke execute on function public.craps_pass_dice(uuid) from public, anon;
grant execute on function public.craps_pass_dice(uuid) to authenticated;

-- ── A roll ──

-- 0417's roll is a player's own table, a Global's.
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'craps_roll_own' and pronamespace = 'public'::regnamespace) then
    alter function public.craps_roll_dice(int, int, uuid, uuid, jsonb, jsonb, jsonb) rename to craps_roll_own;
  end if;
end $$;
revoke execute on function public.craps_roll_own(int, int, uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- A friends' table: the shooter's bets go down, then one roll settles every
-- seat's bets.
create or replace function public.craps_roll_table(p_d1 int, p_d2 int, p_challenge uuid, p_user uuid,
                                                   p_bets jsonb default '[]'::jsonb, p_take jsonb default '[]'::jsonb,
                                                   p_flick jsonb default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  cfg public.craps_config%rowtype;
  p public.craps_players%rowtype;
  a record;
  seat record;
  v_reason text;
  v jsonb;
  t int := p_d1 + p_d2;
  v_pb int;
  v_new_point int;
  ret_streak int;
  new_streak int;
  r jsonb;
  mine jsonb;
  v_wind boolean;
  v_today date;
  old_net int;
  v_flick jsonb;
  v_seats jsonb := '[]'::jsonb;
  v_seven boolean;
  v_kept boolean := false;
  v_next uuid;
  v_table_roll int;
  v_rolls_today int;
  v_name text;
  v_rec uuid;
  v_placed jsonb;
  v_took jsonb;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into cfg from public.craps_config where id = 1;
  v_reason := public.craps_reason(p_challenge, p_user);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  perform public.craps_table_tick(p_challenge);
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  if g.shooter is null then
    perform public.craps_give_dice(p_challenge, p_user, null, 'first');
    select * into g from public.craps_games where challenge_id = p_challenge for update;
  end if;
  if g.shooter is distinct from p_user then
    raise exception '% has the dice.', coalesce(split_part(public.golf_name(g.shooter), ' ', 1), 'The shooter');
  end if;
  -- The shooter's chips down (a second roll too soon is refused: the
  -- shooter's own last roll, as at your own table).
  p := public.craps_seat_sync(p_challenge, p_user);
  if p.last_roll_at is not null and now() < p.last_roll_at + make_interval(secs => cfg.roll_gap_ms / 1000.0) then
    raise exception 'The dice are still rolling.';
  end if;
  v := public.craps_place_bets(p_challenge, p_user, p_bets, p_take);
  perform public.craps_note_placed(p_challenge, p_user, v -> 'adds', v -> 'took');
  select * into p from public.craps_players where challenge_id = p_challenge and user_id = p_user;
  if p.spots = '{}'::jsonb then
    raise exception 'Put a bet down first.';
  end if;

  v_pb := g.point;
  v_seven := v_pb is not null and t = 7;
  if v_pb is null and t in (4, 5, 6, 8, 9, 10) then
    v_new_point := t;
  elsif v_pb is not null and (t = v_pb or t = 7) then
    v_new_point := null;
  else
    v_new_point := v_pb;
  end if;
  if v_pb is null then
    ret_streak := 0;
    new_streak := 0;
  elsif t = v_pb or t = 7 then
    ret_streak := g.streak + case when t = 7 then 0 else 1 end;
    new_streak := 0;
  else
    ret_streak := g.streak + 1;
    new_streak := ret_streak;
  end if;
  if jsonb_typeof(p_flick) = 'object' then
    v_flick := jsonb_build_object(
      'power', case when jsonb_typeof(p_flick -> 'power') = 'number' then greatest(0, least(1, (p_flick ->> 'power')::numeric)) end,
      'angle', case when jsonb_typeof(p_flick -> 'angle') = 'number' then greatest(-1, least(1, (p_flick ->> 'angle')::numeric)) end);
  end if;
  v_table_roll := g.table_rolls + 1;

  -- Every seat with chips on the table, the shooter first.
  for seat in select s.user_id from public.craps_seats(p_challenge) s
              order by (s.user_id = p_user) desc, s.seat loop
    if seat.user_id <> p_user and public.craps_reason(p_challenge, seat.user_id) is not null then
      continue;
    end if;
    p := public.craps_seat_sync(p_challenge, seat.user_id);
    if p.spots = '{}'::jsonb then
      continue;
    end if;
    v_today := public.soccer_today(seat.user_id);
    select * into a from public.craps_allow(p_challenge, seat.user_id, v_today);
    v_wind := a.wind and p.second_wind_day is distinct from v_today;
    r := public.craps_resolve(p.spots, v_pb, p_d1, p_d2, v_wind);
    old_net := p.net;
    v_placed := p.placed_since;
    v_took := p.took_since;
    update public.craps_players x set
        chips = p.chips + (r ->> 'back')::int,
        spots = r -> 'spots',
        rolls = x.rolls + 1,
        best_win = greatest(x.best_win, (r ->> 'won')::int),
        last_roll_at = now(),
        second_wind_day = case when (r ->> 'second_wind_used')::boolean then v_today else x.second_wind_day end,
        placed_since = '{}'::jsonb,
        took_since = '[]'::jsonb
      where x.challenge_id = p_challenge and x.user_id = seat.user_id
      returning * into p;
    insert into public.craps_rolls (challenge_id, user_id, day, d1, d2, total, point_before, point_after, placed, took, results,
                                    won, lost, net_change, chips_after, on_table_after, level, wind, roller, second_wind, flick,
                                    shooter_id, table_roll)
      values (p_challenge, seat.user_id, v_today, p_d1, p_d2, t, v_pb, v_new_point,
              v_placed, v_took, r -> 'results',
              (r ->> 'won')::int, (r ->> 'lost')::int, p.net - old_net, p.chips, public.craps_on_table(p.spots),
              case when g.bets = 'any' then 5 else p.level end,
              a.wind, a.roller, (r ->> 'second_wind_used')::boolean,
              case when seat.user_id = p_user then v_flick end, p_user, v_table_roll);
    v_seats := v_seats || jsonb_build_array(jsonb_build_object('user_id', seat.user_id, 'name', public.golf_name(seat.user_id),
      'won', (r ->> 'won')::int, 'lost', (r ->> 'lost')::int, 'net_change', p.net - old_net));
    if seat.user_id = p_user then
      mine := r;
      v_kept := v_seven and (r ->> 'second_wind_used')::boolean;
    end if;
  end loop;

  -- Everyone's point and streak are the table's.
  update public.craps_players x set point = v_new_point, streak = new_streak
    where x.challenge_id = p_challenge;
  update public.craps_games set point = v_new_point, streak = new_streak, last_roll_at = now(), table_rolls = v_table_roll
    where challenge_id = p_challenge;

  -- A seven-out passes the dice (unless the shooter's Second wind kept them).
  if v_seven and not v_kept then
    v_next := public.craps_next_shooter(p_challenge, p_user);
    if v_next is not null and v_next <> p_user then
      perform public.craps_give_dice(p_challenge, v_next, p_user, 'seven_out');
    else
      update public.craps_games set shooter_since = now(), heater_at = null where challenge_id = p_challenge;
    end if;
  elsif v_seven then
    -- Second wind: the shooter keeps the dice for a new hand.
    update public.craps_games set heater_at = null where challenge_id = p_challenge;
  end if;

  -- A heater: the rest of the table hears about it, once a hand.
  if new_streak >= cfg.heater_rolls and g.heater_at is null then
    update public.craps_games set heater_at = new_streak, heaters = heaters + 1 where challenge_id = p_challenge;
    v_name := coalesce(split_part(public.golf_name(p_user), ' ', 1), 'The shooter');
    for v_rec in select s.user_id from public.craps_seats(p_challenge) s where s.user_id <> p_user loop
      perform public.craps_notify(p_challenge, v_rec, v_name || ' is on a heater · ' || c.name,
        format('%s rolls without a 7. The point is %s: ride along before the next roll.', new_streak, v_new_point));
    end loop;
  end if;

  select * into p from public.craps_players where challenge_id = p_challenge and user_id = p_user;
  select * into g from public.craps_games where challenge_id = p_challenge;
  select count(*)::int into v_rolls_today from public.craps_rolls x
    where x.challenge_id = p_challenge and x.user_id = p_user and x.day = public.soccer_today(p_user);
  return jsonb_build_object(
    'd1', p_d1, 'd2', p_d2, 'total', t,
    'point_before', v_pb, 'point', v_new_point,
    'results', mine -> 'results',
    'chips', p.chips,
    'on_table', public.craps_on_table(p.spots),
    'table', p.spots,
    'net', p.net,
    'seven_out', v_seven,
    'second_wind_used', coalesce((mine ->> 'second_wind_used')::boolean, false),
    'rolls_today', v_rolls_today,
    'streak', ret_streak,
    'table_roll', v_table_roll,
    'seats', v_seats,
    'shooter', g.shooter,
    'shooter_name', public.golf_name(g.shooter),
    'dice_passed', g.shooter is distinct from p_user);
end;
$$;
revoke execute on function public.craps_roll_table(int, int, uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- The roll with the dice given (craps_roll's, and the tests'): a Global's
-- own table or a friends' table.
create or replace function public.craps_roll_dice(p_d1 int, p_d2 int, p_challenge uuid, p_user uuid,
                                                  p_bets jsonb default '[]'::jsonb, p_take jsonb default '[]'::jsonb,
                                                  p_flick jsonb default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  if p_user is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  if not exists (select 1 from public.craps_games g where g.challenge_id = p_challenge) then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  if c.is_global then
    return public.craps_roll_own(p_d1, p_d2, p_challenge, p_user, p_bets, p_take, p_flick);
  end if;
  return public.craps_roll_table(p_d1, p_d2, p_challenge, p_user, p_bets, p_take, p_flick);
end;
$$;
revoke execute on function public.craps_roll_dice(int, int, uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;

-- ── Joining ──

-- A friends' table seats table_seats.
create or replace function public.craps_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  v_seats int;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'craps' then
    if not exists (select 1 from public.craps_games g where g.challenge_id = new.challenge_id) then
      raise exception 'This Hound Craps isn''t set up yet.';
    end if;
    if not c.is_global then
      select table_seats into v_seats from public.craps_config where id = 1;
      if (select count(*) from public.challenge_participants cp where cp.challenge_id = new.challenge_id) >= v_seats then
        raise exception 'This Craps table is full: % seats.', v_seats;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.craps_before_join() from public, anon, authenticated;

-- The first to sit at a friends' table holds the dice (after
-- craps_after_join has seated them: triggers fire by name).
create or replace function public.craps_seat_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'craps' and not c.is_global)
     and exists (select 1 from public.craps_games g where g.challenge_id = new.challenge_id and g.shooter is null) then
    perform public.craps_give_dice(new.challenge_id, new.user_id, null, 'first');
  end if;
  -- A seat joins at the table's point.
  update public.craps_players x set point = g.point, streak = g.streak
    from public.craps_games g, public.challenges c
    where g.challenge_id = new.challenge_id and c.id = new.challenge_id and not c.is_global and c.kind::text = 'craps'
      and x.challenge_id = new.challenge_id and x.user_id = new.user_id;
  return null;
end;
$$;
revoke execute on function public.craps_seat_join() from public, anon, authenticated;

drop trigger if exists craps_seat_join on public.challenge_participants;
create trigger craps_seat_join
  after insert on public.challenge_participants
  for each row execute procedure public.craps_seat_join();

-- ── The state of play ──

do $$
begin
  if not exists (select 1 from pg_proc where proname = 'craps_state_core' and pronamespace = 'public'::regnamespace) then
    alter function public.craps_state(uuid, int) rename to craps_state_core;
  end if;
end $$;
revoke execute on function public.craps_state_core(uuid, int) from public, anon, authenticated;

-- A seat's line: chips riding with the shooter (Pass, Come and their odds)
-- and against (Don't Pass, Don't Come and theirs).
create or replace function public.craps_side_chips(p_spots jsonb, p_with boolean)
returns int
language sql
immutable
as $$
  select coalesce(sum(e.value::int), 0)::int from jsonb_each_text(coalesce(p_spots, '{}'::jsonb)) e
  where case when p_with then e.key ~ '^(pass|pass_odds|come|come_[0-9]+)$'
             else e.key ~ '^(dontpass|dont_odds|dontcome|dontcome_[0-9]+)$' end;
$$;
revoke execute on function public.craps_side_chips(jsonb, boolean) from public, anon;
grant execute on function public.craps_side_chips(jsonb, boolean) to authenticated;

create or replace function public.craps_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  cfg public.craps_config%rowtype;
  base jsonb;
  lr public.craps_rolls%rowtype;
  my_lr public.craps_rolls%rowtype;
  v_idle timestamptz;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  if c.is_global then
    return public.craps_state_core(p_challenge, p_steps) || jsonb_build_object('friends_table', null);
  end if;
  perform public.craps_table_tick(p_challenge);
  perform public.craps_seat_sync(p_challenge, me);
  base := public.craps_state_core(p_challenge, p_steps);
  select * into g from public.craps_games where challenge_id = p_challenge;
  select * into cfg from public.craps_config where id = 1;
  select * into lr from public.craps_rolls r
    where r.challenge_id = p_challenge and r.shooter_id is not null and r.user_id = r.shooter_id
    order by r.id desc limit 1;
  if lr.id is not null then
    select * into my_lr from public.craps_rolls r
      where r.challenge_id = p_challenge and r.table_roll = lr.table_roll and r.user_id = me and r.shooter_id is not null
      limit 1;
  end if;
  v_idle := greatest(g.shooter_since, g.last_roll_at);
  return base || jsonb_build_object(
    'point', g.point,
    'streak', g.streak,
    'last_rolls', (select coalesce(jsonb_agg(jsonb_build_array(z.d1, z.d2) order by z.id desc), '[]'::jsonb) from (
        select r.id, r.d1, r.d2 from public.craps_rolls r
        where r.challenge_id = p_challenge and r.shooter_id is not null and r.user_id = r.shooter_id
        order by r.id desc limit 12) z),
    'friends_table', jsonb_build_object(
      'shooter', case when g.shooter is not null then jsonb_build_object('user_id', g.shooter, 'name', public.golf_name(g.shooter),
                   'initials', (select pr.initials from public.profiles pr where pr.id = g.shooter),
                   'icon_id', (select pr.equipped_icon_id from public.profiles pr where pr.id = g.shooter)) end,
      'is_shooter', g.shooter = me,
      'pass_at', case when v_idle is not null then v_idle + make_interval(mins => cfg.shooter_wait_min) end,
      'wait_min', cfg.shooter_wait_min,
      'seats_max', cfg.table_seats,
      'table_rolls', g.table_rolls,
      'heater_rolls', cfg.heater_rolls,
      'seats', (select coalesce(jsonb_agg(jsonb_build_object(
                  'user_id', s.user_id, 'seat', s.seat, 'name', public.golf_name(s.user_id),
                  'initials', pr.initials, 'icon_id', pr.equipped_icon_id,
                  'is_me', s.user_id = me, 'is_shooter', s.user_id = g.shooter,
                  'with', public.craps_side_chips(p.spots, true),
                  'against', public.craps_side_chips(p.spots, false),
                  'on_table', public.craps_on_table(p.spots),
                  'net', p.net) order by s.seat), '[]'::jsonb)
                from public.craps_seats(p_challenge) s
                join public.craps_players p on p.challenge_id = p_challenge and p.user_id = s.user_id
                join public.profiles pr on pr.id = s.user_id),
      'last_roll', case when lr.id is not null then jsonb_build_object(
          'n', lr.table_roll, 'd1', lr.d1, 'd2', lr.d2, 'total', lr.total,
          'point_before', lr.point_before, 'point_after', lr.point_after, 'at', lr.at,
          'shooter', lr.shooter_id, 'shooter_name', public.golf_name(lr.shooter_id),
          'mine', case when my_lr.id is not null then jsonb_build_object('results', my_lr.results, 'won', my_lr.won,
                    'lost', my_lr.lost, 'net_change', my_lr.net_change) end) end));
end;
$$;
revoke execute on function public.craps_state(uuid, int) from public, anon;
grant execute on function public.craps_state(uuid, int) to authenticated;

-- ── Admin ──

create or replace function public.admin_set_craps_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles x where x.id = auth.uid() and x.is_admin) then
    raise exception 'not authorized';
  end if;
  perform public.craps_check_prizes((select jsonb_build_object(
      'places', coalesce(p -> 'bone_places', x.bone_places), 'top10', coalesce(p -> 'bone_top10', to_jsonb(x.bone_top10)),
      'paw_places', coalesce(p -> 'paw_places', x.paw_places), 'paw_top10', coalesce(p -> 'paw_top10', to_jsonb(x.paw_top10)))
    from public.craps_config x where x.id = 1));
  update public.craps_config set
      start_chips = coalesce((p ->> 'start_chips')::int, start_chips),
      mp_chips = coalesce((p ->> 'mp_chips')::int, mp_chips),
      mp_per = coalesce((p ->> 'mp_per')::int, mp_per),
      mp_cap = coalesce((p ->> 'mp_cap')::int, mp_cap),
      rebuy_chips = coalesce((p ->> 'rebuy_chips')::int, rebuy_chips),
      rebuy_per = coalesce((p ->> 'rebuy_per')::int, rebuy_per),
      table_min = coalesce((p ->> 'table_min')::int, table_min),
      table_max = coalesce((p ->> 'table_max')::int, table_max),
      roller_max = coalesce((p ->> 'roller_max')::int, roller_max),
      odds_mult = coalesce((p ->> 'odds_mult')::int, odds_mult),
      roller_odds = coalesce((p ->> 'roller_odds')::int, roller_odds),
      wind_cardio = coalesce((p ->> 'wind_cardio')::int, wind_cardio),
      roller_strength = coalesce((p ->> 'roller_strength')::int, roller_strength),
      roll_gap_ms = coalesce((p ->> 'roll_gap_ms')::int, roll_gap_ms),
      bone_places = coalesce(p -> 'bone_places', bone_places),
      bone_top10 = coalesce((p ->> 'bone_top10')::int, bone_top10),
      paw_places = coalesce(p -> 'paw_places', paw_places),
      paw_top10 = coalesce((p ->> 'paw_top10')::int, paw_top10),
      shooter_wait_min = coalesce((p ->> 'shooter_wait_min')::int, shooter_wait_min),
      table_seats = coalesce((p ->> 'table_seats')::int, table_seats),
      heater_rolls = coalesce((p ->> 'heater_rolls')::int, heater_rolls),
      updated_at = now()
    where id = 1;
  return public.craps_config_json();
end;
$$;
revoke execute on function public.admin_set_craps_config(jsonb) from public, anon;
grant execute on function public.admin_set_craps_config(jsonb) to authenticated;

-- The friends' tables, for Admin → Hound Craps.
create or replace function public.admin_craps_tables_json()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with t as (
    select g.*, c.name from public.craps_games g join public.challenges c on c.id = g.challenge_id where not c.is_global
  ),
  seats as (
    select p.challenge_id, p.user_id from public.craps_players p join t on t.challenge_id = p.challenge_id
    where not public.is_test_account(p.user_id)
  ),
  tr as (
    select r.* from public.craps_rolls r where r.shooter_id is not null and not public.is_test_account(r.user_id)
  ),
  ps as (
    select x.* from public.craps_passes x join t on t.challenge_id = x.challenge_id
  )
  select jsonb_build_object(
    'tables', (select count(*) from t),
    'with_friends', (select count(*) from t where (select count(*) from seats s where s.challenge_id = t.challenge_id) >= 2),
    'seated', (select count(distinct s.user_id) from seats s),
    'avg_seats', (select round(avg(n), 1) from (select count(*) as n from seats group by challenge_id) z),
    'table_rolls_7d', (select count(*) from tr where tr.user_id = tr.shooter_id and tr.at > now() - interval '7 days'),
    'ride_bets_7d', (select count(*) from tr where tr.user_id <> tr.shooter_id and tr.at > now() - interval '7 days'),
    'riders_7d', (select count(distinct tr.user_id) from tr where tr.user_id <> tr.shooter_id and tr.at > now() - interval '7 days'),
    'passes', jsonb_build_object(
      'seven_out', (select count(*) from ps where ps.why = 'seven_out'),
      'pass', (select count(*) from ps where ps.why = 'pass'),
      'time', (select count(*) from ps where ps.why = 'time'),
      'left', (select count(*) from ps where ps.why = 'left')),
    'heaters', (select coalesce(sum(t.heaters), 0) from t),
    'longest_streak', (select max(t.heater_at) from t),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', t.challenge_id, 'name', t.name,
               'seats', (select count(*) from seats s where s.challenge_id = t.challenge_id),
               'rolls', t.table_rolls, 'shooter', public.golf_name(t.shooter),
               'passes', (select count(*) from ps where ps.challenge_id = t.challenge_id)) order by t.created_at desc), '[]'::jsonb)
             from t));
$$;
revoke execute on function public.admin_craps_tables_json() from public, anon, authenticated;

-- Admin's overview: 0417's, a roll at a friends' table counted once (the
-- bets it settled still count for each seat), and the tables.
create or replace function public.admin_craps_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return (
    with rb as (
      -- Every seat's settled bets (a roll at a friends' table settles each
      -- seat's)...
      select r.* from public.craps_rolls r where not public.is_test_account(r.user_id)
    ),
    -- ...and each roll once: your own table's, or the shooter's row.
    rr as (select * from rb where rb.shooter_id is null or rb.shooter_id = rb.user_id),
    r7 as (select * from rr where rr.at > now() - interval '7 days'),
    pl as (
      select p.* from public.craps_players p where not public.is_test_account(p.user_id)
    ),
    gr as (
      select x.* from public.craps_grants x where not public.is_test_account(x.user_id)
    ),
    placed as (
      select e.key as bet, e.value::int as chips from rb, jsonb_each_text(rb.placed) e
    ),
    res as (
      -- A come bet that moved to its number counts as the come bet.
      select regexp_replace(e ->> 'bet', '^(come|dontcome)_[0-9]+$', '\1') as bet, e ->> 'outcome' as outcome, (e ->> 'profit')::int as profit
      from rb, jsonb_array_elements(rb.results) e
    ),
    lv as (
      select pl.user_id, max(pl.level) as level from pl group by pl.user_id
    )
    select jsonb_build_object(
      'games', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'global', c.is_global,
                  'countries', c.audience_countries, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
                  'chips_mode', g.chips_mode, 'top_up', g.top_up, 'bets', g.bets, 'training', g.training,
                  'players', (select count(*) from pl where pl.challenge_id = c.id),
                  'played', (select count(*) from pl where pl.challenge_id = c.id and pl.rolls > 0),
                  'rolls', (select count(*) from rr where rr.challenge_id = c.id),
                  'live', now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null,
                  'ended', now() >= c.ends_at or c.score_settled_at is not null)
                order by c.starts_at desc), '[]'::jsonb)
                from public.craps_games g join public.challenges c on c.id = g.challenge_id),
      'globals', (select count(*) from public.craps_games g join public.challenges c on c.id = g.challenge_id where c.is_global),
      'solos', (select count(*) from public.craps_games g join public.challenges c on c.id = g.challenge_id where not c.is_global),
      'tables', public.admin_craps_tables_json(),
      'players', (select count(distinct pl.user_id) from pl),
      'played_ever', (select count(distinct pl.user_id) from pl where pl.rolls > 0),
      'people_7d', (select count(distinct r7.user_id) from r7),
      'rolls_today', (select count(*) from rr where rr.day = public.soccer_today(rr.user_id)),
      'rolls_7d', (select count(*) from r7),
      'rolls_ever', (select count(*) from rr),
      'seven_outs_7d', (select count(*) from r7 where r7.point_before is not null and r7.total = 7),
      -- Each bet in the phone's order: how often it went down and the chips,
      -- and how it ended.
      'by_bet', (select coalesce(jsonb_agg(jsonb_build_object('bet', l.id, 'level', l.lvl,
                    'placed', (select count(*) from placed where placed.bet = l.id),
                    'chips', (select coalesce(sum(placed.chips), 0) from placed where placed.bet = l.id),
                    'win', (select count(*) from res where res.outcome = 'win' and res.bet = l.id),
                    'lose', (select count(*) from res where res.outcome = 'lose' and res.bet = l.id),
                    'push', (select count(*) from res where res.outcome = 'push' and res.bet = l.id),
                    'won', (select coalesce(sum(res.profit), 0) from res where res.outcome = 'win' and res.bet = l.id),
                    'lost', (select coalesce(-sum(res.profit), 0) from res where res.outcome = 'lose' and res.bet = l.id))
                  order by l.ord), '[]'::jsonb) from public.craps_bet_list() l),
      'wins', (select count(*) from res where res.outcome = 'win'),
      'losses', (select count(*) from res where res.outcome = 'lose'),
      'chips_won', (select coalesce(sum(rb.won), 0) from rb),
      'chips_lost', (select coalesce(sum(rb.lost), 0) from rb),
      'levels', jsonb_build_object(
        '1', (select count(*) from lv where lv.level = 1), '2', (select count(*) from lv where lv.level = 2),
        '3', (select count(*) from lv where lv.level = 3), '4', (select count(*) from lv where lv.level = 4),
        '5', (select count(*) from lv where lv.level = 5)),
      'given', jsonb_build_object(
        'stack', (select coalesce(sum(gr.amount), 0) from gr where gr.source = 'stack'),
        'move', (select coalesce(sum(gr.amount), 0) from gr where gr.source = 'move'),
        'topup', (select coalesce(sum(gr.amount), 0) from gr where gr.source = 'topup'),
        'rebuy', (select coalesce(sum(gr.amount), 0) from gr where gr.source = 'rebuy')),
      'rebuys', (select count(*) from gr where gr.source = 'rebuy'),
      'rebuyers', (select count(distinct gr.user_id) from gr where gr.source = 'rebuy'),
      'topups', (select count(*) from gr where gr.source = 'topup'),
      'move_people', (select count(distinct gr.user_id) from gr where gr.source = 'move'),
      'perks', jsonb_build_object(
        'second_wind_used', (select count(*) from rr where rr.second_wind),
        'wind_rolls', (select count(*) from rr where rr.wind),
        'roller_rolls', (select count(*) from rr where rr.roller),
        'wind_people', (select count(distinct rr.user_id) from rr where rr.wind),
        'roller_people', (select count(distinct rr.user_id) from rr where rr.roller)),
      'biggest_win', (select max(rb.won) from rb),
      'best_net', (select max(pl.net) from pl where pl.rolls > 0),
      'by_country', (select coalesce(jsonb_object_agg(z.cc, z.n), '{}'::jsonb) from (
          select coalesce(public.country_of(pr.time_zone, pr.region), '??') as cc, count(distinct pl.user_id) as n
          from pl join public.profiles pr on pr.id = pl.user_id
          where pl.rolls > 0 group by 1) z),
      'bones_paid', (select coalesce(sum(pl.place_bones), 0) from pl),
      'coins_paid', (select coalesce(sum(pl.place_coins), 0) from pl),
      'config', public.craps_config_json())
  );
end;
$$;
revoke execute on function public.admin_craps_overview() from public, anon;
grant execute on function public.admin_craps_overview() to authenticated;
