-- Hound: Hound Craps, a craps table in 3D (0416 adds the kind, 'craps').
-- Steve, Dec 2026: "I just learned how to play the game of Craps in Las
-- Vegas last week ... add it to Hound. With Paw Coins as the currency and
-- move points give you tokens / currency to bet"; after the mock-up (the
-- "Hound Craps" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, Cr1-Cr7):
-- "Hound Craps, Solo/Global first to test, friends' a fast follow ... Option
-- to have chips reset or continue all week ... Each new instance of a Craps
-- game should unlock ... a switch for any bet ... Just 3D only"; "Bones and
-- paw coins for top 10 in global. New level opens when ... a game is
-- initiated (even if game one never finished). Give an option for morning
-- top-up." The phone's copy of the bets (ids, levels, timing, payouts) is in
-- mobile/src/craps/: change them together.
--
-- Who plays now: a Global (publish_global_challenge takes 'craps',
-- craps_setup_global sets the prizes and Move points on, pay_global_places
-- pays it) or "Just me" (Create → Play it yourself; a trigger,
-- craps_on_create, sets a non-Global up as it's made: no prizes, Move points
-- on). The friends' table (a shared shooter) comes next;
-- publish_community_challenge doesn't take 'craps' yet.
--
--   fairness    the same rule as Roulette, Slots and Ramp Roll: chips are
--               the game's own money, from the free stack and Move points
--               only. Nothing takes Bones or money in and wallet Paw Coins
--               are never bet. Bones and Paw Coins come out only as a
--               Global's prizes by place.
--   the bets    (craps_bet_list, the phone's list; ids fixed). "a:b" pays a
--               for every b bet, the stake back too; profit =
--               floor(stake * a / b).
--                 L1 pass       come-out only. 7/11 win 1:1, 2/3/12 lose,
--                               else the point; then the point wins, 7 loses
--                 L1 pass_odds  point on, behind a pass: 4/10 2:1, 5/9 3:2,
--                               6/8 6:5
--                 L2 field      one roll: 3,4,9,10,11 1:1, 2 2:1, 12 3:1
--                 L2 place_6/8  point on: the number before 7, 7:6; off on
--                               a come-out roll; stays up after a win
--                 L3 dontpass   come-out only: 2/3 win, 12 push (the stake
--                               back), 7/11 lose; then 7 wins, the point loses
--                 L3 dont_odds  behind a dontpass: 4/10 1:2, 5/9 2:3, 6/8 5:6
--                 L3 come       point on: like a pass on its own next roll,
--                               then moved to come_N (N before 7 wins 1:1;
--                               working on every roll, come-outs too)
--                 L3 dontcome   point on: like a dontpass on its next roll,
--                               then dontcome_N (7 before N wins 1:1)
--                 L4 place_4/5/9/10  4/10 9:5, 5/9 7:5, as place_6/8
--                 L4 hard_4/6/8/10   the pair before easy or 7: 4/10 7:1,
--                               6/8 9:1; off on come-out rolls; a win comes
--                               down with its stake
--                 L5 any7 4:1, anycraps 7:1, yo 15:1, aces 30:1,
--                               boxcars 30:1, one roll each
--               A one-roll bet, a come or a dontcome is put down fresh for
--               each roll (it always resolves). Place, hard and odds bets
--               can come down between rolls (p_take); the line and come
--               bets can't.
--   levels      1 Rookie, 2 Regular, 3 Pro, 4 High roller, 5 Pit boss: the
--               Craps games you've joined, this one counted, up to 5, set
--               as you join and kept. A game whose bets are 'any' plays
--               everyone at 5.
--   limits      table_min (5) a spot, table_max (100) a spot (200 with High
--               roller); odds up to odds_mult (3) × the line bet (5× with
--               High roller), not counted against table_max.
--   chips       the game's options (craps_set_options, from Create):
--               chips_mode 'day' (a fresh start_chips (500) stack each day,
--               yesterday's net banked, bets left on the table returned
--               first) or 'week' (one bankroll all game, with a morning
--               top_up floor, 0 off); bets 'unlock' or 'any'; training (the
--               phone's words only). Today's Move points add mp_chips (50)
--               a mp_per (1,000), up to mp_cap (500) a day, as they arrive
--               (every read and roll tops up to what's due). Out of chips
--               (under table_min in hand, nothing on the table): a rebuy of
--               rebuy_chips (100) for each rebuy_per (1,000) of today's Move
--               points, each once a day.
--   score       net winnings: chips in hand + on the table − every chip
--               given (stacks, Move points, top-ups, rebuys), plus the
--               days banked in 'day' mode. Negative is allowed. Ties: more
--               rolls, then whoever got there first.
--   perks       1,500 cardio Move points today: Second wind (the first
--               seven-out of the day hands back the pass and its odds). 1,500
--               strength: High roller (odds to 5×, 200 a spot).
--   a roll      craps_roll: two fair dice from gen_random_bytes, per player,
--               at least roll_gap_ms (1,200) after the last. The server
--               places the bets, checks them, resolves every bet
--               (craps_resolve), moves come bets, sets or clears the point
--               and pays the chips; its answer counts. craps_roll_dice is the
--               same with the dice given (the tests', postgres only).
--   the day     your own local day (soccer_today).
--   prizes      a Global: Bones 500 / 300 / 200, 100 for 4th-10th, and Paw
--               Coins into the Prize Counter's wallet (0243) 1,000 / 600 /
--               400, 200 for 4th-10th (a tie shares), Admin's numbers copied
--               onto the game as it's set up; paid once by pay_global_places
--               (craps_pay) with a push (send-golf-notification's 'craps'
--               kind). "Just me": the place, the push and the Hound Score 35
--               / 25 / 15, 5 for rolling, from settle_challenge_score_core.
--   numbers     Admin → Overview → Games → Hound Craps (craps_config,
--               admin_set_craps_config, admin_craps_overview).
--
-- Run this once, after 0416, in the SQL Editor. Then redeploy
-- send-golf-notification with the 'craps' kind for the end-of-game push.

-- ── Tables ──

create table if not exists public.craps_config (
  id integer primary key default 1 check (id = 1),
  start_chips integer not null default 500 check (start_chips between 10 and 100000),
  mp_chips integer not null default 50 check (mp_chips between 0 and 10000),
  mp_per integer not null default 1000 check (mp_per between 100 and 50000),
  mp_cap integer not null default 500 check (mp_cap between 0 and 100000),
  rebuy_chips integer not null default 100 check (rebuy_chips between 0 and 10000),
  rebuy_per integer not null default 1000 check (rebuy_per between 100 and 50000),
  table_min integer not null default 5 check (table_min between 1 and 1000),
  table_max integer not null default 100 check (table_max between 1 and 100000),
  roller_max integer not null default 200 check (roller_max between 1 and 100000),
  odds_mult integer not null default 3 check (odds_mult between 1 and 100),
  roller_odds integer not null default 5 check (roller_odds between 1 and 100),
  wind_cardio integer not null default 1500 check (wind_cardio between 100 and 50000),
  roller_strength integer not null default 1500 check (roller_strength between 100 and 50000),
  roll_gap_ms integer not null default 1200 check (roll_gap_ms between 0 and 10000),
  -- A Global's prizes, copied onto the game as it's set up.
  bone_places jsonb not null default '[500,300,200]'::jsonb,
  bone_top10 integer not null default 100 check (bone_top10 between 0 and 5000),
  paw_places jsonb not null default '[1000,600,400]'::jsonb,
  paw_top10 integer not null default 200 check (paw_top10 between 0 and 100000),
  updated_at timestamptz not null default now(),
  check (table_max >= table_min),
  check (roller_max >= table_max),
  check (jsonb_typeof(bone_places) = 'array' and jsonb_array_length(bone_places) = 3),
  check (jsonb_typeof(paw_places) = 'array' and jsonb_array_length(paw_places) = 3)
);
insert into public.craps_config (id) values (1) on conflict do nothing;

create table if not exists public.craps_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  prizes jsonb not null default '{"places":[0,0,0],"top10":0,"paw_places":[0,0,0],"paw_top10":0}'::jsonb,
  chips_mode text not null default 'day' check (chips_mode in ('day', 'week')),
  top_up integer not null default 0 check (top_up between 0 and 5000),
  bets text not null default 'unlock' check (bets in ('unlock', 'any')),
  training boolean not null default true,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.craps_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  level integer not null default 1 check (level between 1 and 5),
  chips integer not null default 0 check (chips >= 0),
  -- The table: {spot: stake}.
  spots jsonb not null default '{}'::jsonb,
  point integer check (point in (4, 5, 6, 8, 9, 10)),
  -- Rolls since the point was set, without a 7.
  streak integer not null default 0,
  -- Every chip given in this bankroll (today's in 'day' mode, the whole
  -- game in 'week' mode), and the days banked before it ('day' mode).
  given integer not null default 0,
  net_banked integer not null default 0,
  -- The score (craps_players_net keeps it), and when it last changed.
  net integer not null default 0,
  net_at timestamptz,
  -- The day this bankroll's stack, top-up and Move points were last
  -- worked out for.
  period date,
  rolls integer not null default 0,
  best_win integer not null default 0,
  second_wind_day date,
  last_roll_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  place_coins integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists craps_players_rank on public.craps_players (challenge_id, net desc);
create index if not exists craps_players_user on public.craps_players (user_id);

create table if not exists public.craps_rolls (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  at timestamptz not null default now(),
  d1 integer not null check (d1 between 1 and 6),
  d2 integer not null check (d2 between 1 and 6),
  total integer not null,
  point_before integer,
  point_after integer,
  -- What went down ({spot: chips}) and came down ([spot]) before the roll.
  placed jsonb not null default '{}'::jsonb,
  took jsonb not null default '[]'::jsonb,
  results jsonb not null default '[]'::jsonb,
  won integer not null default 0,
  lost integer not null default 0,
  net_change integer not null default 0,
  chips_after integer not null,
  on_table_after integer not null,
  level integer not null,
  wind boolean not null default false,
  roller boolean not null default false,
  second_wind boolean not null default false,
  flick jsonb
);
create index if not exists craps_rolls_player on public.craps_rolls (challenge_id, user_id, id desc);
create index if not exists craps_rolls_at on public.craps_rolls (at desc);

-- Every chip given: the stack, Move points, a top-up or a rebuy.
create table if not exists public.craps_grants (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  source text not null check (source in ('stack', 'move', 'topup', 'rebuy')),
  amount integer not null check (amount > 0),
  at timestamptz not null default now()
);
create index if not exists craps_grants_player on public.craps_grants (challenge_id, user_id, day);

alter table public.craps_config enable row level security;
alter table public.craps_games enable row level security;
alter table public.craps_players enable row level security;
alter table public.craps_rolls enable row level security;
alter table public.craps_grants enable row level security;
revoke all on public.craps_config, public.craps_games, public.craps_players, public.craps_rolls, public.craps_grants from anon;
revoke insert, update, delete on public.craps_config, public.craps_games, public.craps_players, public.craps_rolls, public.craps_grants from authenticated;
revoke select on public.craps_config from authenticated;
drop policy if exists "Players see their own craps table" on public.craps_players;
create policy "Players see their own craps table" on public.craps_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own craps rolls" on public.craps_rolls;
create policy "Players see their own craps rolls" on public.craps_rolls for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own craps chips" on public.craps_grants;
create policy "Players see their own craps chips" on public.craps_grants for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their craps game's settings" on public.craps_games;
create policy "Players see their craps game's settings" on public.craps_games for select to authenticated
  using (exists (select 1 from public.challenges c where c.id = craps_games.challenge_id and c.is_global)
         or exists (select 1 from public.challenge_participants cp
                    where cp.challenge_id = craps_games.challenge_id and cp.user_id = auth.uid()));


-- ── The bets ──

-- The phone's list (mobile/src/craps/), in the same order: the level that
-- unlocks it, when it can go down ('comeout' with no point, 'point' with
-- one, 'odds' with a point behind its line bet, 'any' any roll), one roll
-- only, and whether it can come down between rolls.
create or replace function public.craps_bet_list()
returns table (ord int, id text, lvl int, name text, timing text, one_roll boolean, can_down boolean)
language sql
immutable
as $$
  values
    (0, 'pass', 1, 'Pass Line', 'comeout', false, false),
    (1, 'pass_odds', 1, 'Pass odds', 'odds', false, true),
    (2, 'field', 2, 'Field', 'any', true, false),
    (3, 'place_6', 2, 'Place 6', 'point', false, true),
    (4, 'place_8', 2, 'Place 8', 'point', false, true),
    (5, 'dontpass', 3, 'Don''t Pass', 'comeout', false, false),
    (6, 'dont_odds', 3, 'Don''t Pass odds', 'odds', false, true),
    (7, 'come', 3, 'Come', 'point', false, false),
    (8, 'dontcome', 3, 'Don''t Come', 'point', false, false),
    (9, 'place_4', 4, 'Place 4', 'point', false, true),
    (10, 'place_5', 4, 'Place 5', 'point', false, true),
    (11, 'place_9', 4, 'Place 9', 'point', false, true),
    (12, 'place_10', 4, 'Place 10', 'point', false, true),
    (13, 'hard_4', 4, 'Hard 4', 'point', false, true),
    (14, 'hard_6', 4, 'Hard 6', 'point', false, true),
    (15, 'hard_8', 4, 'Hard 8', 'point', false, true),
    (16, 'hard_10', 4, 'Hard 10', 'point', false, true),
    (17, 'any7', 5, 'Any 7', 'any', true, false),
    (18, 'anycraps', 5, 'Any Craps', 'any', true, false),
    (19, 'yo', 5, 'Yo (11)', 'any', true, false),
    (20, 'aces', 5, 'Aces (2)', 'any', true, false),
    (21, 'boxcars', 5, 'Boxcars (12)', 'any', true, false);
$$;
revoke execute on function public.craps_bet_list() from public, anon;
grant execute on function public.craps_bet_list() to authenticated;

create or replace function public.craps_level_name(p_level int)
returns text
language sql
immutable
as $$
  select (array['Rookie', 'Regular', 'Pro', 'High roller', 'Pit boss'])[greatest(1, least(5, p_level))];
$$;
revoke execute on function public.craps_level_name(int) from public, anon;
grant execute on function public.craps_level_name(int) to authenticated;

-- The chips on a table ({spot: stake}).
create or replace function public.craps_on_table(p_spots jsonb)
returns integer
language sql
immutable
as $$
  select coalesce(sum(v.value::int), 0)::int from jsonb_each_text(coalesce(p_spots, '{}'::jsonb)) v;
$$;
revoke execute on function public.craps_on_table(jsonb) from public, anon;
grant execute on function public.craps_on_table(jsonb) to authenticated;

-- One roll of the dice against a table: every bet resolved (or left), come
-- bets moved, the point set or cleared. Pure, so the phone's copy can be
-- checked against it. p_wind: Second wind is there to use (a seven-out with
-- a pass or its odds on hands them back, 'push'). Returns {spots (the table
-- after), results [{bet, stake, outcome 'win'|'lose'|'push'|'move', profit
-- (a loss is minus the stake), to (where the stake is now: a come bet's
-- number, or a place bet that stays up; null when it came back or was
-- lost)}], back (chips back to your hand: stakes and winnings), won, lost,
-- point, seven_out, second_wind_used}.
create or replace function public.craps_resolve(p_spots jsonb, p_point int, p_d1 int, p_d2 int, p_wind boolean default false)
returns jsonb
language plpgsql
immutable
as $$
declare
  t int := p_d1 + p_d2;
  pair boolean := p_d1 = p_d2;
  k text;
  s int;
  n int;
  spots jsonb := '{}'::jsonb;
  res jsonb := '[]'::jsonb;
  back int := 0;
  won int := 0;
  lost int := 0;
  oc text;
  a int;
  b int;
  pr int;
  dest text;
  seven_out boolean := p_point is not null and p_d1 + p_d2 = 7;
  wind_used boolean;
  new_point int := p_point;
begin
  if p_d1 is null or p_d2 is null or p_d1 not between 1 and 6 or p_d2 not between 1 and 6 then
    raise exception 'A die shows 1 to 6.';
  end if;
  wind_used := coalesce(p_wind, false) and seven_out
               and (coalesce(p_spots, '{}'::jsonb) ? 'pass' or coalesce(p_spots, '{}'::jsonb) ? 'pass_odds');
  for k, s in select e.key, e.value::int from jsonb_each_text(coalesce(p_spots, '{}'::jsonb)) e order by e.key loop
    continue when s is null or s <= 0;
    oc := null; a := 1; b := 1; dest := null;
    n := case when k ~ '^(place|hard|come|dontcome)_[0-9]+$' then substring(k from '[0-9]+$')::int end;
    if k = 'pass' then
      if p_point is null then
        oc := case when t in (7, 11) then 'win' when t in (2, 3, 12) then 'lose' end;
      else
        oc := case when t = p_point then 'win' when t = 7 then case when wind_used then 'push' else 'lose' end end;
      end if;
    elsif k = 'pass_odds' then
      if p_point is not null then
        oc := case when t = p_point then 'win' when t = 7 then case when wind_used then 'push' else 'lose' end end;
        a := case when p_point in (4, 10) then 2 when p_point in (5, 9) then 3 else 6 end;
        b := case when p_point in (4, 10) then 1 when p_point in (5, 9) then 2 else 5 end;
      end if;
    elsif k = 'dontpass' then
      if p_point is null then
        oc := case when t in (2, 3) then 'win' when t = 12 then 'push' when t in (7, 11) then 'lose' end;
      else
        oc := case when t = 7 then 'win' when t = p_point then 'lose' end;
      end if;
    elsif k = 'dont_odds' then
      if p_point is not null then
        oc := case when t = 7 then 'win' when t = p_point then 'lose' end;
        a := case when p_point in (4, 10) then 1 when p_point in (5, 9) then 2 else 5 end;
        b := case when p_point in (4, 10) then 2 when p_point in (5, 9) then 3 else 6 end;
      end if;
    elsif k = 'field' then
      oc := case when t in (5, 6, 7, 8) then 'lose' else 'win' end;
      a := case t when 2 then 2 when 12 then 3 else 1 end;
    elsif k ~ '^place_' then
      -- Off on a come-out roll; a win stays up.
      if p_point is not null then
        if t = n then
          oc := 'win';
          dest := k;
        elsif t = 7 then
          oc := 'lose';
        end if;
        a := case when n in (4, 10) then 9 else 7 end;
        b := case when n in (4, 10, 5, 9) then 5 else 6 end;
      end if;
    elsif k ~ '^hard_' then
      -- Off on a come-out roll.
      if p_point is not null then
        oc := case when t = n and pair then 'win' when t = n or t = 7 then 'lose' end;
        a := case when n in (4, 10) then 7 else 9 end;
      end if;
    elsif k = 'come' then
      if t in (7, 11) then
        oc := 'win';
      elsif t in (2, 3, 12) then
        oc := 'lose';
      else
        oc := 'move';
        dest := 'come_' || t;
      end if;
    elsif k = 'dontcome' then
      if t in (2, 3) then
        oc := 'win';
      elsif t = 12 then
        oc := 'push';
      elsif t in (7, 11) then
        oc := 'lose';
      else
        oc := 'move';
        dest := 'dontcome_' || t;
      end if;
    elsif k ~ '^come_' then
      oc := case when t = n then 'win' when t = 7 then 'lose' end;
    elsif k ~ '^dontcome_' then
      oc := case when t = 7 then 'win' when t = n then 'lose' end;
    elsif k = 'any7' then
      oc := case when t = 7 then 'win' else 'lose' end;
      a := 4;
    elsif k = 'anycraps' then
      oc := case when t in (2, 3, 12) then 'win' else 'lose' end;
      a := 7;
    elsif k = 'yo' then
      oc := case when t = 11 then 'win' else 'lose' end;
      a := 15;
    elsif k = 'aces' then
      oc := case when t = 2 then 'win' else 'lose' end;
      a := 30;
    elsif k = 'boxcars' then
      oc := case when t = 12 then 'win' else 'lose' end;
      a := 30;
    end if;

    if oc is null then
      -- Nothing happens to it this roll.
      spots := jsonb_set(spots, array[k], to_jsonb(coalesce((spots ->> k)::int, 0) + s));
      continue;
    end if;
    pr := 0;
    if oc = 'win' then
      pr := (s * a) / b;
      won := won + pr;
      if dest is not null then
        spots := jsonb_set(spots, array[dest], to_jsonb(coalesce((spots ->> dest)::int, 0) + s));
        back := back + pr;
      else
        back := back + s + pr;
      end if;
    elsif oc = 'lose' then
      pr := -s;
      lost := lost + s;
    elsif oc = 'push' then
      back := back + s;
    else
      spots := jsonb_set(spots, array[dest], to_jsonb(coalesce((spots ->> dest)::int, 0) + s));
    end if;
    res := res || jsonb_build_array(jsonb_build_object('bet', k, 'stake', s, 'outcome', oc, 'profit', pr, 'to', dest));
  end loop;

  if p_point is null and t in (4, 5, 6, 8, 9, 10) then
    new_point := t;
  elsif p_point is not null and (t = p_point or t = 7) then
    new_point := null;
  end if;
  return jsonb_build_object('spots', spots, 'results', res, 'back', back, 'won', won, 'lost', lost,
                            'point', new_point, 'seven_out', seven_out, 'second_wind_used', wind_used);
end;
$$;
revoke execute on function public.craps_resolve(jsonb, int, int, int, boolean) from public, anon;
grant execute on function public.craps_resolve(jsonb, int, int, int, boolean) to authenticated;

-- One fair die from a cryptographically random byte (252 = 6 × 42: the
-- last four values are thrown again so every face is as likely).
create or replace function public.craps_die()
returns integer
language plpgsql
volatile
as $$
declare
  b int;
begin
  loop
    b := get_byte(extensions.gen_random_bytes(1), 0);
    if b < 252 then
      return b % 6 + 1;
    end if;
  end loop;
end;
$$;
revoke execute on function public.craps_die() from public, anon, authenticated;


-- ── The score ──

-- A player's net, kept on the row as anything changes, with the time it
-- last changed (who got there first).
create or replace function public.craps_players_net()
returns trigger
language plpgsql
as $$
begin
  new.net := new.net_banked + new.chips + public.craps_on_table(new.spots) - new.given;
  if tg_op = 'INSERT' or new.net is distinct from old.net then
    new.net_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.craps_players_net() from public, anon, authenticated;

drop trigger if exists craps_players_net on public.craps_players;
create trigger craps_players_net
  before insert or update on public.craps_players
  for each row execute procedure public.craps_players_net();

-- Where everyone who's rolled stands: the net, then more rolls; idx breaks
-- what's left by who got there first. pos ties; idx is unique.
create or replace function public.craps_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, net integer, rolls integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.net, z.rolls
  from (
    select p.user_id, p.net, p.rolls,
      (rank() over (order by p.net desc, p.rolls desc))::int as pos,
      (row_number() over (order by p.net desc, p.rolls desc, p.net_at asc nulls last, p.user_id))::int as idx
    from public.craps_players p
    where p.challenge_id = p_challenge and p.rolls > 0
  ) z;
$$;
revoke execute on function public.craps_positions(uuid) from public, anon, authenticated;


-- ── A person's day ──

-- Today's Move points (steps + every activity, through the game), and the
-- perks they open.
create or replace function public.craps_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, wind boolean, roller boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.craps_config%rowtype;
begin
  select * into cfg from public.craps_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  wind := cardio_pts >= cfg.wind_cardio;
  roller := strength_pts >= cfg.roller_strength;
  return next;
end;
$$;
revoke execute on function public.craps_allow(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.craps_reason(p_challenge uuid, p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  today date;
  first_day date;
begin
  select * into c from public.challenges where id = p_challenge;
  if not exists (select 1 from public.craps_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Hound Craps to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Hound Craps hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Hound Craps is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.craps_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.craps_grant(p_challenge uuid, p_user uuid, p_day date, p_source text, p_amount int)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.craps_grants (challenge_id, user_id, day, source, amount)
  select p_challenge, p_user, p_day, p_source, p_amount where p_amount > 0;
$$;
revoke execute on function public.craps_grant(uuid, uuid, date, text, int) from public, anon, authenticated;

-- Brings a player's bankroll up to today, locking the row: a new day's
-- stack ('day' mode: yesterday's table returned and its net banked) or the
-- morning top-up ('week' mode), then today's Move-point chips up to what's
-- due. Only while the game is on.
create or replace function public.craps_sync(p_challenge uuid, p_user uuid)
returns public.craps_players
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  cfg public.craps_config%rowtype;
  p public.craps_players%rowtype;
  a record;
  today date;
  first_day date;
  v int;
  due int;
  have int;
begin
  select * into p from public.craps_players x where x.challenge_id = p_challenge and x.user_id = p_user for update;
  if p.user_id is null then
    return p;
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.craps_games where challenge_id = p_challenge;
  select * into cfg from public.craps_config where id = 1;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day or c.score_settled_at is not null or now() >= c.ends_at
     or today > first_day + c.duration_days - 1 then
    return p;
  end if;
  if p.period is null or p.period < today then
    if g.chips_mode = 'day' then
      p.chips := p.chips + public.craps_on_table(p.spots);
      p.net_banked := p.net_banked + p.chips - p.given;
      p.chips := cfg.start_chips;
      p.given := cfg.start_chips;
      p.spots := '{}'::jsonb;
      p.point := null;
      p.streak := 0;
      perform public.craps_grant(p_challenge, p_user, today, 'stack', cfg.start_chips);
    elsif g.top_up > 0 and p.chips < g.top_up then
      v := g.top_up - p.chips;
      p.chips := g.top_up;
      p.given := p.given + v;
      perform public.craps_grant(p_challenge, p_user, today, 'topup', v);
    end if;
    p.period := today;
  end if;
  select * into a from public.craps_allow(p_challenge, p_user, today);
  due := least(cfg.mp_cap, (a.points / cfg.mp_per) * cfg.mp_chips);
  select coalesce(sum(x.amount), 0)::int into have from public.craps_grants x
    where x.challenge_id = p_challenge and x.user_id = p_user and x.day = today and x.source = 'move';
  if due > have then
    p.chips := p.chips + (due - have);
    p.given := p.given + (due - have);
    perform public.craps_grant(p_challenge, p_user, today, 'move', due - have);
  end if;
  update public.craps_players x set chips = p.chips, given = p.given, net_banked = p.net_banked, spots = p.spots,
      point = p.point, streak = p.streak, period = p.period
    where x.challenge_id = p_challenge and x.user_id = p_user
    returning * into p;
  return p;
end;
$$;
revoke execute on function public.craps_sync(uuid, uuid) from public, anon, authenticated;

create or replace function public.craps_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('craps', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.craps_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

create or replace function public.craps_check_prizes(pz jsonb)
returns void
language plpgsql
immutable
as $$
declare
  v jsonb;
begin
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  if jsonb_typeof(pz -> 'paw_places') is distinct from 'array' or jsonb_array_length(pz -> 'paw_places') <> 3 then
    raise exception 'Prizes need Paw Coins for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x union all select pz -> 'top10' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  for v in select x from jsonb_array_elements(pz -> 'paw_places') x union all select pz -> 'paw_top10' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 100000 then
      raise exception 'Each prize is 0 to 100,000 Paw Coins.';
    end if;
  end loop;
end;
$$;
revoke execute on function public.craps_check_prizes(jsonb) from public, anon, authenticated;

-- Right after publishing a Global, an admin sets the prizes
-- ({"places":[1st,2nd,3rd],"top10":n,"paw_places":[...],"paw_top10":n}; a
-- key left out is Admin's number). It also sets the game to count Move
-- points. The table's options are craps_set_options.
create or replace function public.craps_setup_global(p_challenge uuid, p_prizes jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  cfg public.craps_config%rowtype;
  pz jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Hound Craps.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' or not c.is_global then
    raise exception 'That isn''t a Hound Craps Global.';
  end if;
  if exists (select 1 from public.craps_games g where g.challenge_id = p_challenge) then
    raise exception 'This Hound Craps is already set up.';
  end if;
  select * into cfg from public.craps_config where id = 1;
  pz := jsonb_build_object('places', cfg.bone_places, 'top10', cfg.bone_top10,
                           'paw_places', cfg.paw_places, 'paw_top10', cfg.paw_top10) || coalesce(p_prizes, '{}'::jsonb);
  perform public.craps_check_prizes(pz);
  insert into public.craps_games (challenge_id, prizes)
    values (p_challenge, jsonb_build_object('places', pz -> 'places', 'top10', pz -> 'top10',
                                            'paw_places', pz -> 'paw_places', 'paw_top10', pz -> 'paw_top10'));
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.craps_setup_global(uuid, jsonb) from public, anon;
grant execute on function public.craps_setup_global(uuid, jsonb) to authenticated;

-- The table's options, from Create right after the game's made (its
-- creator, or an admin for a Global): a key left null keeps its value.
-- Chips, top-up and bets only until the first roll; training any time.
-- top_up is 'week' mode's (0 in 'day' mode).
create or replace function public.craps_set_options(p_challenge uuid, p_chips_mode text default null, p_top_up int default null,
                                                    p_bets text default null, p_training boolean default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  v_mode text;
  v_top int;
  v_bets text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  if g.challenge_id is null then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  if not (c.created_by = me or (c.is_global and exists (select 1 from public.profiles p where p.id = me and p.is_admin))) then
    raise exception 'Only the game''s creator can set the table.';
  end if;
  v_mode := coalesce(p_chips_mode, g.chips_mode);
  v_bets := coalesce(p_bets, g.bets);
  v_top := coalesce(p_top_up, g.top_up);
  if v_mode not in ('day', 'week') then
    raise exception 'Chips are fresh each day or carry all week.';
  end if;
  if v_bets not in ('unlock', 'any') then
    raise exception 'Bets unlock by level or are all open.';
  end if;
  if v_top not between 0 and 5000 then
    raise exception 'A top-up is 0 to 5,000 chips.';
  end if;
  if v_mode = 'day' then
    v_top := 0;
  end if;
  if (v_mode, v_top, v_bets) is distinct from (g.chips_mode, g.top_up, g.bets)
     and exists (select 1 from public.craps_rolls r where r.challenge_id = p_challenge) then
    raise exception 'The dice have rolled: the table is set.';
  end if;
  update public.craps_games set chips_mode = v_mode, top_up = v_top, bets = v_bets, training = coalesce(p_training, training)
    where challenge_id = p_challenge
    returning * into g;
  return jsonb_build_object('chips_mode', g.chips_mode, 'top_up', g.top_up, 'bets', g.bets, 'training', g.training);
end;
$$;
revoke execute on function public.craps_set_options(uuid, text, int, text, boolean) from public, anon;
grant execute on function public.craps_set_options(uuid, text, int, text, boolean) to authenticated;

-- A "Just me" game (and, next, a friends' table) is set up as it's made:
-- no prizes, Move points on.
create or replace function public.craps_on_create()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.kind::text = 'craps' and not new.is_global then
    insert into public.craps_games (challenge_id) values (new.id) on conflict do nothing;
    update public.challenges set counts = 'move' where id = new.id and counts is distinct from 'move';
  end if;
  return null;
end;
$$;
revoke execute on function public.craps_on_create() from public, anon, authenticated;

drop trigger if exists craps_on_create on public.challenges;
create trigger craps_on_create
  after insert on public.challenges
  for each row execute procedure public.craps_on_create();

create or replace function public.craps_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'craps')
     and not exists (select 1 from public.craps_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.craps_before_join() from public, anon, authenticated;

drop trigger if exists craps_before_join on public.challenge_participants;
create trigger craps_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.craps_before_join();

-- Joining sets the level (the Craps games you've joined, this one counted,
-- up to 5) and the first stack.
create or replace function public.craps_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  cfg public.craps_config%rowtype;
  v_day date;
  v_level int;
  n int;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'craps' then
    select * into cfg from public.craps_config where id = 1;
    v_day := greatest(public.soccer_first_day(c), public.soccer_today(new.user_id));
    v_level := least(5, 1 + (select count(*) from public.craps_players p where p.user_id = new.user_id)::int);
    insert into public.craps_players (challenge_id, user_id, joined_day, level, chips, given, period)
      values (new.challenge_id, new.user_id, v_day, v_level, cfg.start_chips, cfg.start_chips, v_day)
      on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then
      perform public.craps_grant(new.challenge_id, new.user_id, v_day, 'stack', cfg.start_chips);
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.craps_after_join() from public, anon, authenticated;

drop trigger if exists craps_after_join on public.challenge_participants;
create trigger craps_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.craps_after_join();


-- ── The state of play for the caller ──

create or replace function public.craps_config_json()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select to_jsonb(x) - 'id' - 'updated_at' from public.craps_config x where x.id = 1;
$$;
revoke execute on function public.craps_config_json() from public, anon, authenticated;

-- A board row.
create or replace function public.craps_row_json(p_challenge uuid, p_user uuid, p_caller uuid, p_pos int, p_tied boolean)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('pos', p_pos, 'tied', coalesce(p_tied, false), 'user_id', p.user_id, 'name', public.golf_name(p.user_id),
    'initials', pr.initials, 'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id,
    'background_id', pr.equipped_background_id, 'country', public.country_of(pr.time_zone, pr.region),
    'net', p.net, 'rolls', p.rolls, 'level', p.level, 'best_win', p.best_win,
    'is_me', p.user_id = p_caller,
    'is_friend', p.user_id <> p_caller and public.golf_are_friends(p.user_id, p_caller))
  from public.craps_players p join public.profiles pr on pr.id = p.user_id
  where p.challenge_id = p_challenge and p.user_id = p_user;
$$;
revoke execute on function public.craps_row_json(uuid, uuid, uuid, int, boolean) from public, anon, authenticated;

create or replace function public.craps_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  p public.craps_players%rowtype;
  cfg public.craps_config%rowtype;
  a record;
  mine record;
  today date;
  raw_day int;
  started boolean;
  over boolean;
  can_play boolean;
  v_lvl int;
  due int;
  mp_given int;
  rebuys_today int;
  rebuys_left int;
  on_tbl int;
  out_of_chips boolean;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into cfg from public.craps_config where id = 1;
  p := public.craps_sync(p_challenge, me);
  raw_day := today - public.soccer_first_day(c) + 1;
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  can_play := p.user_id is not null and started and not over;
  select * into a from public.craps_allow(p_challenge, me, today);
  v_lvl := case when g.bets = 'any' then 5 else coalesce(p.level, 1) end;
  due := least(cfg.mp_cap, (a.points / cfg.mp_per) * cfg.mp_chips);
  select coalesce(sum(x.amount) filter (where x.source = 'move'), 0)::int, count(*) filter (where x.source = 'rebuy')::int
    into mp_given, rebuys_today
    from public.craps_grants x where x.challenge_id = p_challenge and x.user_id = me and x.day = today;
  rebuys_left := greatest(0, a.points / cfg.rebuy_per - rebuys_today);
  on_tbl := public.craps_on_table(p.spots);
  out_of_chips := p.user_id is not null and p.chips < cfg.table_min and on_tbl = 0;
  select x.* into mine from public.craps_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'can_play', can_play,
    'reason', public.craps_reason(p_challenge, me),
    'is_global', c.is_global,
    'counts', c.counts,
    'options', jsonb_build_object('chips_mode', g.chips_mode, 'top_up', g.top_up, 'bets', g.bets, 'training', g.training),
    'training', g.training,
    'level', v_lvl,
    'level_name', public.craps_level_name(v_lvl),
    'unlocked', (select coalesce(jsonb_agg(l.id order by l.ord), '[]'::jsonb) from public.craps_bet_list() l where l.lvl <= v_lvl),
    'bet_levels', (select jsonb_object_agg(l.id, l.lvl) from public.craps_bet_list() l),
    'chips', p.chips,
    'on_table', on_tbl,
    'table', coalesce(p.spots, '{}'::jsonb),
    'point', p.point,
    'streak', coalesce(p.streak, 0),
    'points', a.points,
    'cardio_pts', a.cardio_pts,
    'strength_pts', a.strength_pts,
    'mp_chips_today', mp_given,
    'mp_chips_due', due,
    'mp_next_at', case when due < cfg.mp_cap then (a.points / cfg.mp_per + 1) * cfg.mp_per end,
    'mp_to_next', case when due < cfg.mp_cap then (a.points / cfg.mp_per + 1) * cfg.mp_per - a.points end,
    'rebuys_today', rebuys_today,
    'rebuys_left', rebuys_left,
    'out_of_chips', out_of_chips,
    'can_rebuy', can_play and out_of_chips and rebuys_left > 0,
    'perks', jsonb_build_object(
      'second_wind', a.wind,
      'second_wind_used', p.second_wind_day is not null and p.second_wind_day = today,
      'high_roller', a.roller),
    'limits', jsonb_build_object(
      'table_min', cfg.table_min,
      'table_max', case when a.roller then cfg.roller_max else cfg.table_max end,
      'odds_mult', case when a.roller then cfg.roller_odds else cfg.odds_mult end),
    'last_rolls', (select coalesce(jsonb_agg(jsonb_build_array(z.d1, z.d2) order by z.id desc), '[]'::jsonb) from (
        select r.id, r.d1, r.d2 from public.craps_rolls r
        where r.challenge_id = p_challenge and r.user_id = me order by r.id desc limit 12) z),
    'rolls_today', (select count(*) from public.craps_rolls r where r.challenge_id = p_challenge and r.user_id = me and r.day = today),
    'rolls', coalesce(p.rolls, 0),
    'best_win', coalesce(p.best_win, 0),
    'net', coalesce(p.net, 0),
    'net_banked', coalesce(p.net_banked, 0),
    'today_net', coalesce(p.net, 0) - coalesce(p.net_banked, 0),
    'given', coalesce(p.given, 0),
    'rank', mine.pos,
    'tied', coalesce(mine.tied, false),
    'players', (select count(*) from public.craps_players x where x.challenge_id = p_challenge),
    'played', (select count(*) from public.craps_players x where x.challenge_id = p_challenge and x.rolls > 0),
    'board', jsonb_build_object(
      'top', (select coalesce(jsonb_agg(public.craps_row_json(p_challenge, x.user_id, me, x.pos, x.tied) order by x.idx), '[]'::jsonb)
              from public.craps_positions(p_challenge) x where x.idx <= 10),
      'around', (select coalesce(jsonb_agg(public.craps_row_json(p_challenge, x.user_id, me, x.pos, x.tied) order by x.idx), '[]'::jsonb)
                 from public.craps_positions(p_challenge) x where mine.idx is not null and x.idx between mine.idx - 2 and mine.idx + 2)),
    'prizes', g.prizes,
    'config', public.craps_config_json());
end;
$$;
revoke execute on function public.craps_state(uuid, int) from public, anon;
grant execute on function public.craps_state(uuid, int) to authenticated;


-- ── A roll ──

-- The roll with the dice given: craps_roll's own (random dice), and the
-- tests'. Not callable by the phone.
create or replace function public.craps_roll_dice(p_d1 int, p_d2 int, p_challenge uuid, p_user uuid,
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
  bl record;
  today date;
  v_reason text;
  v_lvl int;
  eff_max int;
  eff_odds int;
  spots jsonb;
  adds jsonb := '{}'::jsonb;
  took jsonb := '[]'::jsonb;
  item jsonb;
  k text;
  amt int;
  s int;
  line int;
  total_new int := 0;
  v_wind boolean;
  r jsonb;
  t int;
  ret_streak int;
  new_streak int;
  old_net int;
  v_flick jsonb;
  v_rolls_today int;
  v_pb int;
begin
  if p_user is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Hound Craps isn''t set up yet.';
  end if;
  v_reason := public.craps_reason(p_challenge, p_user);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  select * into cfg from public.craps_config where id = 1;
  -- Locks the row: one roll at a time.
  p := public.craps_sync(p_challenge, p_user);
  if p.last_roll_at is not null and now() < p.last_roll_at + make_interval(secs => cfg.roll_gap_ms / 1000.0) then
    raise exception 'The dice are still rolling.';
  end if;
  today := public.soccer_today(p_user);
  select * into a from public.craps_allow(p_challenge, p_user, today);
  v_lvl := case when g.bets = 'any' then 5 else p.level end;
  eff_max := case when a.roller then cfg.roller_max else cfg.table_max end;
  eff_odds := case when a.roller then cfg.roller_odds else cfg.odds_mult end;
  spots := p.spots;
  old_net := p.net;

  -- Bets coming down first: chips back.
  if p_take is not null and jsonb_typeof(p_take) <> 'null' then
    if jsonb_typeof(p_take) <> 'array' then
      raise exception 'That bet can''t come down.';
    end if;
    for item in select x from jsonb_array_elements(p_take) x loop
      k := item #>> '{}';
      if jsonb_typeof(item) <> 'string' or k !~ '^(place_(4|5|6|8|9|10)|hard_(4|6|8|10)|pass_odds|dont_odds)$' then
        raise exception 'That bet can''t come down.';
      end if;
      if spots ? k then
        p.chips := p.chips + (spots ->> k)::int;
        spots := spots - k;
        took := took || to_jsonb(k);
      end if;
    end loop;
  end if;

  -- New chips, added up a spot.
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
    spots := jsonb_set(spots, array[k], to_jsonb(coalesce((spots ->> k)::int, 0) + amt));
  end loop;
  for k in select e.key from jsonb_each_text(adds) e loop
    s := (spots ->> k)::int;
    if s < cfg.table_min then
      raise exception 'The table minimum is %.', cfg.table_min;
    end if;
    if k in ('pass_odds', 'dont_odds') then
      line := (spots ->> case k when 'pass_odds' then 'pass' else 'dontpass' end)::int;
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
  p.chips := p.chips - total_new;
  if spots = '{}'::jsonb then
    raise exception 'Put a bet down first.';
  end if;

  -- The roll.
  t := p_d1 + p_d2;
  v_pb := p.point;
  v_wind := a.wind and p.second_wind_day is distinct from today;
  r := public.craps_resolve(spots, p.point, p_d1, p_d2, v_wind);
  if p.point is null then
    ret_streak := 0;
    new_streak := 0;
  elsif t = p.point or t = 7 then
    ret_streak := p.streak + case when t = 7 then 0 else 1 end;
    new_streak := 0;
  else
    ret_streak := p.streak + 1;
    new_streak := ret_streak;
  end if;
  if jsonb_typeof(p_flick) = 'object' then
    v_flick := jsonb_build_object(
      'power', case when jsonb_typeof(p_flick -> 'power') = 'number' then greatest(0, least(1, (p_flick ->> 'power')::numeric)) end,
      'angle', case when jsonb_typeof(p_flick -> 'angle') = 'number' then greatest(-1, least(1, (p_flick ->> 'angle')::numeric)) end);
  end if;

  update public.craps_players x set
      chips = p.chips + (r ->> 'back')::int,
      spots = r -> 'spots',
      point = (r ->> 'point')::int,
      streak = new_streak,
      rolls = x.rolls + 1,
      best_win = greatest(x.best_win, (r ->> 'won')::int),
      last_roll_at = now(),
      second_wind_day = case when (r ->> 'second_wind_used')::boolean then today else x.second_wind_day end
    where x.challenge_id = p_challenge and x.user_id = p_user
    returning * into p;

  insert into public.craps_rolls (challenge_id, user_id, day, d1, d2, total, point_before, point_after, placed, took, results,
                                  won, lost, net_change, chips_after, on_table_after, level, wind, roller, second_wind, flick)
    values (p_challenge, p_user, today, p_d1, p_d2, t, v_pb, p.point, adds, took, r -> 'results',
            (r ->> 'won')::int, (r ->> 'lost')::int, p.net - old_net, p.chips, public.craps_on_table(p.spots), v_lvl,
            a.wind, a.roller, (r ->> 'second_wind_used')::boolean, v_flick);
  select count(*)::int into v_rolls_today from public.craps_rolls x where x.challenge_id = p_challenge and x.user_id = p_user and x.day = today;

  return jsonb_build_object(
    'd1', p_d1, 'd2', p_d2, 'total', t,
    'point_before', v_pb, 'point', p.point,
    'results', r -> 'results',
    'chips', p.chips,
    'on_table', public.craps_on_table(p.spots),
    'table', p.spots,
    'net', p.net,
    'seven_out', (r ->> 'seven_out')::boolean,
    'second_wind_used', (r ->> 'second_wind_used')::boolean,
    'rolls_today', v_rolls_today,
    'streak', ret_streak);
end;
$$;
revoke execute on function public.craps_roll_dice(int, int, uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.craps_roll(p_challenge uuid, p_bets jsonb default '[]'::jsonb, p_take jsonb default '[]'::jsonb,
                                             p_flick jsonb default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  return public.craps_roll_dice(public.craps_die(), public.craps_die(), p_challenge, me, p_bets, p_take, p_flick);
end;
$$;
revoke execute on function public.craps_roll(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.craps_roll(uuid, jsonb, jsonb, jsonb) to authenticated;

-- Out of chips (under the table minimum in hand and nothing on the table):
-- rebuy_chips for each rebuy_per of today's Move points, each once a day.
create or replace function public.craps_rebuy(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  cfg public.craps_config%rowtype;
  p public.craps_players%rowtype;
  a record;
  today date;
  v_reason text;
  n int;
  v_left int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'craps' then
    raise exception 'That isn''t a Hound Craps game.';
  end if;
  v_reason := public.craps_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  select * into cfg from public.craps_config where id = 1;
  p := public.craps_sync(p_challenge, me);
  today := public.soccer_today(me);
  if p.chips >= cfg.table_min or public.craps_on_table(p.spots) > 0 then
    raise exception 'You still have chips to play.';
  end if;
  select * into a from public.craps_allow(p_challenge, me, today);
  select count(*)::int into n from public.craps_grants x
    where x.challenge_id = p_challenge and x.user_id = me and x.day = today and x.source = 'rebuy';
  v_left := a.points / cfg.rebuy_per - n;
  if v_left <= 0 or cfg.rebuy_chips <= 0 then
    raise exception 'No rebuys left today: each % Move points is one.', to_char(cfg.rebuy_per, 'FM999,999');
  end if;
  perform public.craps_grant(p_challenge, me, today, 'rebuy', cfg.rebuy_chips);
  update public.craps_players x set chips = x.chips + cfg.rebuy_chips, given = x.given + cfg.rebuy_chips
    where x.challenge_id = p_challenge and x.user_id = me
    returning * into p;
  return jsonb_build_object('chips', p.chips, 'added', cfg.rebuy_chips, 'rebuys_today', n + 1, 'rebuys_left', v_left - 1, 'net', p.net);
end;
$$;
revoke execute on function public.craps_rebuy(uuid) from public, anon;
grant execute on function public.craps_rebuy(uuid) to authenticated;


-- ── The board ──

create or replace function public.craps_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  me_row public.craps_players%rowtype;
  mine record;
  today date;
  v_status text;
  v_field int;
  v_played int;
  v_club uuid;
  v_club_json jsonb;
  v_rows jsonb;
  v_more int;
  v_me jsonb;
  v_podium jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'craps' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at
                        or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.craps_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.craps_positions(p_challenge);

  select * into me_row from public.craps_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.craps_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object('pos', mine.pos, 'tied', coalesce(mine.tied, false), 'net', me_row.net,
                               'rolls', me_row.rolls, 'level', me_row.level, 'best_win', me_row.best_win);
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.craps_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.craps_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.craps_positions(p_challenge)),
  base as (
    select p.user_id, o.pos, o.idx, o.tied
    from public.craps_players p
    left join ord o on o.user_id = p.user_id
    where p.challenge_id = p_challenge
      and case p_tab
        when 'top' then o.idx <= 25 or p.user_id = caller
        when 'friends' then p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        else p.user_id = caller or (v_club is not null and exists (
          select 1 from public.club_members m where m.club_id = v_club and m.user_id = p.user_id))
      end
  )
  select coalesce(jsonb_agg(public.craps_row_json(p_challenge, b.user_id, caller, b.pos, b.tied)
                            || jsonb_build_object('in_club', v_club is not null and exists (
                                 select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
                            order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.craps_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'net', x.net, 'rolls', x.rolls,
        'bones', coalesce(p.place_bones, 0), 'coins', coalesce(p.place_coins, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.craps_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.craps_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'place_coins', me_row.place_coins);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'podium', v_podium, 'my_prizes', v_mine_paid);
end;
$$;
revoke execute on function public.craps_board(uuid, text) from public, anon;
grant execute on function public.craps_board(uuid, text) to authenticated;


-- ── Paying it ──

-- A Global's prizes (from pay_global_places): Bones and Paw Coins by place
-- (a tie shares the places it covers), the Paw Coins into the Prize
-- Counter's wallet once a player and challenge (0243). A "Just me" game's
-- place (from settle_challenge_score_core; its prizes are 0). With the
-- end-of-game push either way.
create or replace function public.craps_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  r record;
  n int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.craps_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.craps_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.craps_positions(p_challenge) x
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones,
      case when c.is_global then
        (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'paw_places' ->> (q - 1))::int, 0)
                                 when q <= 10 then coalesce((g.prizes ->> 'paw_top10')::int, 0) else 0 end), 0)
         from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n
      else 0 end as coins
    from placed z
  )
  update public.craps_players p set place = z.pos, place_bones = z.bones, place_coins = z.coins
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  for r in
    select p.* from public.craps_players p where p.challenge_id = p_challenge and p.rolls > 0
  loop
    if r.place_bones > 0 then
      update public.profiles x set bones_balance = x.bones_balance + r.place_bones, bones_earned_total = x.bones_earned_total + r.place_bones
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, r.place_bones);
    end if;
    if r.place_coins > 0 and c.is_global then
      insert into public.paw_wallet_log (user_id, challenge_id, amount) values (r.user_id, p_challenge, r.place_coins)
        on conflict (user_id, challenge_id) where challenge_id is not null do nothing;
      get diagnostics n = row_count;
      if n > 0 then
        insert into public.paw_wallets (user_id, balance, earned) values (r.user_id, r.place_coins, r.place_coins)
          on conflict (user_id) do update set balance = public.paw_wallets.balance + excluded.balance,
                                              earned = public.paw_wallets.earned + excluded.earned, updated_at = now();
      end if;
    end if;
    perform public.craps_notify(p_challenge, r.user_id, c.name,
      'Hound Craps is over: ' || case when r.place is null then to_char(r.net, 'FM999,990') || ' chips'
                                      else '#' || r.place || ' with ' || case when r.net >= 0 then '+' else '' end
                                           || to_char(r.net, 'FM999,990') || ' chips' end
      || case when r.place_bones > 0 and r.place_coins > 0 then '. You won ' || r.place_bones || ' Bones and '
                                                              || to_char(r.place_coins, 'FM999,999') || ' Paw Coins.'
              when r.place_bones > 0 then '. You won ' || r.place_bones || ' Bones.'
              when r.place_coins > 0 then '. You won ' || to_char(r.place_coins, 'FM999,999') || ' Paw Coins.'
              else '.' end);
  end loop;
end;
$$;
revoke execute on function public.craps_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Hound Craps ──

-- Each game (Global or "Just me", its options, players), rolls today / 7
-- days, the bets placed and how they ended by bet, the levels reached, the
-- chips given by source, rebuys and top-ups, the perks, the biggest single
-- roll, the Bones and Paw Coins paid, and the numbers. Test accounts left
-- out.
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
    with rr as (
      select r.* from public.craps_rolls r where not public.is_test_account(r.user_id)
    ),
    r7 as (select * from rr where rr.at > now() - interval '7 days'),
    pl as (
      select p.* from public.craps_players p where not public.is_test_account(p.user_id)
    ),
    gr as (
      select x.* from public.craps_grants x where not public.is_test_account(x.user_id)
    ),
    placed as (
      select e.key as bet, e.value::int as chips from rr, jsonb_each_text(rr.placed) e
    ),
    res as (
      -- A come bet that moved to its number counts as the come bet.
      select regexp_replace(e ->> 'bet', '^(come|dontcome)_[0-9]+$', '\1') as bet, e ->> 'outcome' as outcome, (e ->> 'profit')::int as profit
      from rr, jsonb_array_elements(rr.results) e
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
      'chips_won', (select coalesce(sum(rr.won), 0) from rr),
      'chips_lost', (select coalesce(sum(rr.lost), 0) from rr),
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
      'biggest_win', (select max(rr.won) from rr),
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

-- Admin sets the numbers: a key left out keeps its value. A Global's
-- prizes are copied as it's set up, so new prizes are for new Globals.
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
      updated_at = now()
    where id = 1;
  return public.craps_config_json();
end;
$$;
revoke execute on function public.admin_set_craps_config(jsonb) from public, anon;
grant execute on function public.admin_set_craps_config(jsonb) to authenticated;


-- ── The shared definitions again, now with Hound Craps ──

CREATE OR REPLACE FUNCTION public.move_counts_kind_ok(c challenges)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets', 'threept', 'dunk', 'craps')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$function$;
revoke execute on function public.move_counts_kind_ok(public.challenges) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.publish_global_challenge(p_name text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  ends timestamptz;
  new_id uuid;
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can publish a global challenge.';
  end if;
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets', 'threept', 'dunk', 'craps') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt, Breakaway, Hound Pinball, Hound Range, Cricket Nets, the 3-Point Contest or Hound Dunk.';
  end if;
  if p_duration_days is null or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'A global challenge runs between 1 and 365 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' then
    raise exception 'Pick a start date from today on.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
  end if;
  if p_kind = 'packs' and (p_duration_days < 7 or p_duration_days > 30) then
    raise exception 'Pack Wars runs 7 to 30 days.';
  end if;
  if p_kind = 'doors' and (p_duration_days < 3 or p_duration_days > 60) then
    raise exception 'Daily Doors runs 3 to 60 days, a door a day.';
  end if;
  if p_kind::text = 'golf' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'A Global Golf runs 3 to 30 days.';
  end if;
  if p_kind::text = 'derby' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Home Run Derby runs 3 to 30 days.';
  end if;
  if p_kind::text = 'shootout' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The Hound Shootout runs 3 to 30 days.';
  end if;
  if p_kind::text = 'football' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Punt, Pass & Kick runs 3 to 30 days.';
  end if;
  -- 0313: Kennel Lanes.
  if p_kind::text = 'bowling' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Kennel Lanes runs 3 to 30 days.';
  end if;
  -- 0314: Ramp Roll.
  if p_kind::text = 'ramproll' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Ramp Roll runs 3 to 30 days.';
  end if;
  -- 0331: Putt-Putt (18 holes, at most 3 a day unless it's set to Unlimited).
  if p_kind::text = 'puttputt' and (p_duration_days < 6 or p_duration_days > 30) then
    raise exception 'Putt-Putt runs 6 to 30 days.';
  end if;
  -- 0334: Breakaway.
  if p_kind::text = 'breakaway' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Breakaway runs 3 to 30 days.';
  end if;
  -- 0353: Hound Pinball.
  if p_kind::text = 'pinball' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Pinball runs 3 to 30 days.';
  end if;
  -- 0365: Hound Range.
  if p_kind::text = 'range' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Range runs 3 to 30 days.';
  end if;
  -- 0375: Cricket Nets.
  if p_kind::text = 'nets' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Cricket Nets runs 3 to 30 days.';
  end if;
  -- 0382: the 3-Point Contest.
  if p_kind::text = 'threept' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'The 3-Point Contest runs 3 to 30 days.';
  end if;
  -- 0384: Hound Dunk.
  if p_kind::text = 'dunk' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Dunk runs 3 to 30 days.';
  end if;
  -- 0417: Hound Craps.
  if p_kind::text = 'craps' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Hound Craps runs 3 to 30 days.';
  end if;
  if p_kind::text = 'bullseye' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Bullseye runs 3 to 14 days.';
  end if;
  if p_kind::text = 'longshot' and (p_duration_days < 3 or p_duration_days > 14) then
    raise exception 'Long Shot runs 3 to 14 days.';
  end if;
  if p_kind::text = 'slots' and (p_duration_days < 3 or p_duration_days > 30) then
    raise exception 'Paw Slots runs 3 to 30 days.';
  end if;
  if p_kind::text = 'titlebout' and p_duration_days <> 7 then
    raise exception 'The Title Bout runs 7 days: 5 on the ladder, then the title fight.';
  end if;
  -- Joining closes after day 3 of the Title Bout at the latest.
  if p_kind::text = 'titlebout' and p_join_closes_at > p_starts_at + interval '3 days' then
    raise exception 'Joining the Title Bout closes by the end of day 3.';
  end if;
  if p_kind = 'streak' and coalesce(p_daily_goal_steps, 0) <= 0 then
    raise exception 'A Daily Streak needs a daily step goal.';
  end if;
  if p_kind = 'distance' and not (
    (p_distance_goal_unit = 'miles' and coalesce(p_distance_goal_mi, 0) > 0)
    or (p_distance_goal_unit = 'steps' and coalesce(p_distance_goal_steps, 0) > 0)
  ) then
    raise exception 'A Distance challenge needs a group target.';
  end if;
  if p_kind = 'journey' and (p_course_id is null or coalesce(p_distance_goal_mi, 0) <= 0) then
    raise exception 'A Journey needs a course.';
  end if;
  if p_distance_source is not null and p_distance_source not in ('workouts', 'all') then
    raise exception 'Miles count from logged workouts or every mile.';
  end if;

  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at
  ) values (
    trim(p_name), p_kind, auth.uid(), p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    true, p_join_closes_at
  )
  returning id into new_id;

  return new_id;
end;
$function$;
revoke execute on function public.publish_global_challenge(text, public.challenge_kind, integer, timestamptz, timestamptz, integer, text, numeric, integer, text, text, text, integer) from public, anon;
grant execute on function public.publish_global_challenge(text, public.challenge_kind, integer, timestamptz, timestamptz, integer, text, numeric, integer, text, text, text, integer) to authenticated;

CREATE OR REPLACE FUNCTION public.settle_challenge_score_core(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  concluded boolean;
  hunt_fully_caught boolean := false;
  goal numeric;
  total numeric;
  ttt public.tictacgo_games%rowtype;
  rg public.rally_games%rowtype;
  sg public.soccer_games%rowtype;
  cg public.cricket_games%rowtype;
  bg public.baseball_games%rowtype;
  chg public.chess_games%rowtype;
  hg public.hoops_games%rowtype;
  xg public.horse_games%rowtype;
  xb public.bout_games%rowtype;
  hcfg public.hoops_config%rowtype;
  gg public.golf_games%rowtype;
  gcfg public.golf_config%rowtype;
  bones_trickle constant int := 5;
  bones_per_level constant int := 25;
  first_day date;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found or c.score_settled_at is not null then
    return;
  end if;

  concluded := now() >= c.ends_at;

  if not concluded and c.kind = 'tag' and c.tag_mode is distinct from 'chase' then
    goal := case when c.distance_goal_unit = 'steps' then c.distance_goal_steps else c.distance_goal_mi end;
    if goal is not null then
      select coalesce(sum(case when c.distance_goal_unit = 'steps' then ps.steps else ps.distance_mi end), 0)
        into total
        from public.progress_snapshots ps
        where ps.challenge_id = p_challenge_id;
      if total >= goal then
        concluded := true;
      end if;
    end if;
  end if;

  -- A Journey ends the moment someone reaches the end of the course.
  if not concluded and c.kind = 'journey' and c.distance_goal_mi is not null then
    if exists (
      select 1 from public.progress_snapshots ps
      where ps.challenge_id = p_challenge_id
      group by ps.user_id
      having coalesce(sum(ps.distance_mi), 0) >= c.distance_goal_mi
    ) then
      concluded := true;
    end if;
  end if;

  if c.kind = 'hunt' then
    hunt_fully_caught :=
      exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.role in ('hunted', 'zombie'))
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.role = 'hunted');
    if hunt_fully_caught then
      concluded := true;
    end if;
  end if;

  if c.kind = 'tictacgo' then
    select * into ttt from public.tictacgo_games where challenge_id = p_challenge_id;
    concluded := found and ttt.status in ('won', 'draw');
  end if;

  -- A Cricket match ends once the second innings is over: that can be
  -- well before ends_at, or the morning after it.
  if c.kind = 'cricket' then
    perform public.cricket_advance(p_challenge_id);
    select * into cg from public.cricket_games where challenge_id = p_challenge_id;
    concluded := found and cg.status = 'final';
  end if;

  -- A Tag chase (0181) ends once its last day is settled, the morning
  -- after ends_at.
  if c.kind = 'tag' and c.tag_mode = 'chase' then
    perform public.tag_chase_advance(p_challenge_id);
    concluded := (select count(*) from public.tag_chase_days d where d.challenge_id = p_challenge_id) >= c.duration_days;
  end if;

  -- A Baseball game ends after its last inning, which can be days past
  -- ends_at in extra innings, or before it on a skipped bottom half.
  if c.kind = 'baseball' then
    perform public.baseball_advance(p_challenge_id);
    select * into bg from public.baseball_games where challenge_id = p_challenge_id;
    concluded := found and bg.status = 'final';
  end if;

  -- A Hoops game ends after its last quarter, or its last overtime: the
  -- morning after ends_at at the earliest.
  if c.kind::text = 'hoops' then
    perform public.hoops_advance(p_challenge_id);
    select * into hg from public.hoops_games where challenge_id = p_challenge_id;
    concluded := found and hg.status = 'final';
  end if;

  -- H-O-R-S-E ends when someone spells the word, or after its last day.
  if c.kind::text = 'horse' then
    perform public.horse_advance(p_challenge_id);
    select * into xg from public.horse_games where challenge_id = p_challenge_id;
    concluded := found and xg.status = 'final';
  end if;

  -- 0225: a Hound Bout ends with a KO, or after its last round.
  if c.kind::text = 'bout' then
    perform public.bout_advance(p_challenge_id);
    select * into xb from public.bout_games where challenge_id = p_challenge_id;
    concluded := found and xb.status = 'final';
  end if;

  -- Golf ends once everyone's holed out, or at ends_at with every
  -- unfinished hole at par + 4 (hands-off walks played first).
  if c.kind::text = 'golf' then
    perform public.golf_advance(p_challenge_id, false);
    select * into gg from public.golf_games where challenge_id = p_challenge_id;
    concluded := found and gg.status = 'final';
  end if;

  -- A Soccer match ends after its last day is resolved, which can be the
  -- morning after ends_at — never before.
  if c.kind = 'soccer' then
    perform public.soccer_advance(p_challenge_id);
    select * into sg from public.soccer_games where challenge_id = p_challenge_id;
    concluded := found and sg.status = 'final';
  end if;

  -- A Rally ends on two games, or on time with the leading team winning.
  if c.kind = 'rally' then
    perform public.rally_settle(p_challenge_id);
    select * into rg from public.rally_games where challenge_id = p_challenge_id;
    concluded := found and rg.status in ('won', 'draw');
  end if;

  -- 0238: Hound Chess ends on mate, a resignation, two missed turns or a
  -- draw; or on the last day, decided on the pieces left.
  if c.kind::text = 'chess' then
    perform public.chess_tick_game(p_challenge_id);
    select * into chg from public.chess_games where challenge_id = p_challenge_id;
    concluded := found and chg.status = 'final';
  end if;

  if not concluded then
    return;
  end if;

  update public.challenges set score_settled_at = now() where id = p_challenge_id;

  if c.kind = 'hunt' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select
      cp.user_id,
      p_challenge_id,
      'hunt_result',
      case cp.role
        when 'hunter' then case when hunt_fully_caught then 40 else 10 end
        when 'zombie' then 10
        when 'hunted' then 30
        else 5
      end,
      25,
      bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'tag' and c.tag_mode = 'chase' then
    -- Placed by points (+3 a tag, +1 a day got away), fewer days as IT
    -- breaking a tie, and scored like a Step Race.
    with ranked as (
      select s.user_id, row_number() over (order by s.points desc, s.days_it asc) as rnk
      from public.tag_chase_standings(p_challenge_id) s
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'tag_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'tag' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'tag_result', 10 + least(cp.tags_made, 5) * 5, 25, bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'distance' then
    goal := case when c.distance_goal_unit = 'steps' then c.distance_goal_steps else c.distance_goal_mi end;
    select coalesce(sum(case when c.distance_goal_unit = 'steps' then ps.steps else ps.distance_mi end), 0)
      into total
      from public.progress_snapshots ps
      where ps.challenge_id = p_challenge_id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'distance_result',
      case when goal is not null and total >= goal then 15 else 10 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'journey' then
    -- Furthest along the course places first, like a Step Race by
    -- miles; finishing the course is worth a little more on top.
    with totals as (
      select cp.user_id, coalesce(sum(ps.distance_mi), 0) as total_mi
      from public.challenge_participants cp
      left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    ),
    ranked as (
      select user_id, total_mi, row_number() over (order by total_mi desc) as rnk from totals
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'journey_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end
        + case when c.distance_goal_mi is not null and total_mi >= c.distance_goal_mi then 10 else 0 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'steps' then
    with totals as (
      -- Not named `total` — see 0058's own comment on why that collides
      -- with this function's declared `total` variable.
      select cp.user_id, coalesce(sum(ps.steps), 0) as total_steps
      from public.challenge_participants cp
      left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    ),
    ranked as (
      select user_id, row_number() over (order by total_steps desc) as rnk from totals
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'steps_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'streak' and c.daily_goal_steps is not null then
    -- Every day from the challenge's first day (or the day they joined,
    -- if later) through its last day. The join day is taken in UTC,
    -- which never makes someone west of UTC answer for a day before
    -- they joined.
    first_day := coalesce(c.start_day, (c.starts_at at time zone 'America/New_York')::date);
    with survival as (
      select cp.user_id,
        not exists (
          select 1
          from generate_series(
            greatest(first_day, (cp.joined_at at time zone 'UTC')::date)::timestamp,
            (first_day + c.duration_days - 1)::timestamp,
            interval '1 day'
          ) d
          left join public.progress_snapshots ps
            on ps.challenge_id = p_challenge_id and ps.user_id = cp.user_id and ps.day = d::date
          where coalesce(ps.steps, 0) < c.daily_goal_steps
        ) as survived
      from public.challenge_participants cp
      where cp.challenge_id = p_challenge_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'streak_result',
      case when survived then 40 else 10 end,
      case when survived then 30 else 25 end,
      bones_trickle
    from survival;

  elsif c.kind = 'bingo' and c.bingo_card_type = 'hound' then
    -- Squares count only if they're on the player's card. BINGOs are
    -- placed in the order Hound saw them.
    with st as (
      select cp.user_id, bc.bingo_at, bc.blackout_at,
        count(bp.category) filter (where bp.category = any (bc.squares)) as n
      from public.challenge_participants cp
      left join public.bingo_cards bc on bc.challenge_id = cp.challenge_id and bc.user_id = cp.user_id
      left join public.bingo_progress bp on bp.challenge_id = cp.challenge_id and bp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id, bc.bingo_at, bc.blackout_at
    ),
    placed as (
      select st.*, case when st.bingo_at is not null then rank() over (order by st.bingo_at) end as place
      from st
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'bingo_result',
      case
        when blackout_at is not null then 40
        when place = 1 then 35
        when place = 2 then 30
        when place = 3 then 25
        when bingo_at is not null then 20
        else least(n, 15)
      end,
      25 + n::int,
      bones_trickle
    from placed;

  elsif c.kind = 'bingo' then
    with counts as (
      select cp.user_id, count(bp.category) as n
      from public.challenge_participants cp
      left join public.bingo_progress bp on bp.challenge_id = cp.challenge_id and bp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'bingo_result',
      case when n = 9 then 40 else n * 4 end,
      25 + n,
      bones_trickle
    from counts;

  elsif c.kind = 'tictacgo' then
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select uid, p_challenge_id, 'tictacgo_result',
      case
        when ttt.status = 'draw' then 15
        when uid = ttt.winner_user_id then 35
        else 5
      end,
      25,
      bones_trickle
    from (values (ttt.x_user_id), (ttt.o_user_id)) as players (uid);

  elsif c.kind = 'rally' then
    -- The winning team scores like a Tic-Tac-Go winner, a draw on time
    -- like a Tic-Tac-Go draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'rally_result',
      case
        when rg.status = 'draw' then 15
        when p.team = rg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.rally_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'cricket' then
    -- The winning side scores like a Soccer winner, a tie like a draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'cricket_result',
      case
        when cg.winner_team is null then 15
        when p.team = cg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.cricket_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'baseball' then
    -- The winning side scores like a Soccer winner, a tie like a draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'baseball_result',
      case
        when bg.winner_team is null then 15
        when p.team = bg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.baseball_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind::text = 'hoops' then
    -- The winning side scores like a Soccer winner and gets Admin's win
    -- Bones; everyone who played gets the play Bones.
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'hoops_result',
      case
        when hg.winner_team is null then 15
        when p.team = hg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when p.team = hg.winner_team then coalesce(hcfg.win_bones, 40) else 0 end
    from public.hoops_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind::text = 'horse' then
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'horse_result',
      case
        when xg.winner is null then 15
        when cp.user_id = xg.winner then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when cp.user_id = xg.winner then coalesce(hcfg.win_bones, 40) else 0 end
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'bout' then
    -- Like H-O-R-S-E: the winner gets Hoops' win Bones, both the play Bones.
    select * into hcfg from public.hoops_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'bout_result',
      case
        when xb.winner is null then 15
        when cp.user_id = xb.winner then 35
        else 5
      end,
      25,
      bones_trickle + coalesce(hcfg.play_bones, 10)
        + case when cp.user_id = xb.winner then coalesce(hcfg.win_bones, 40) else 0 end
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'golf' then
    -- The winner scores like a Soccer winner and gets Admin's win Bones;
    -- everyone who finished every hole gets the play Bones, and each
    -- player their skins (a round alone has neither win nor skins).
    select * into gcfg from public.golf_config where id;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'golf_result',
      case
        when gg.winner is null then 15
        when p.user_id = gg.winner then 35
        else 5
      end,
      25,
      bones_trickle
        + case when p.finished_at is not null then coalesce(gg.finish_bones, gcfg.play_bones, 10) else 0 end
        -- In a global game the prizes are the places (pay_global_places).
        + case when p.user_id = gg.winner and not c.is_global then coalesce(gcfg.win_bones, 40) else 0 end
        + public.golf_skin_bones(gg.skins, p.user_id)
        + p.sponsor_bones
    from public.golf_players p
    where p.challenge_id = p_challenge_id and p.joined
      -- A global game pays the field: whoever swung.
      and (not c.is_global
           or exists (select 1 from public.golf_shots sh where sh.challenge_id = p_challenge_id and sh.user_id = p.user_id));

  elsif c.kind = 'soccer' then
    -- The winning side scores like a Rally winner, a draw like a Rally draw.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select p.user_id, p_challenge_id, 'soccer_result',
      case
        when sg.winner_team is null then 15
        when p.team = sg.winner_team then 35
        else 5
      end,
      25,
      bones_trickle
    from public.soccer_players p
    where p.challenge_id = p_challenge_id and p.joined and p.user_id is not null;

  elsif c.kind = 'seventyfive' then
    -- Total complete days (all 6 items true), not the reset-on-a-miss
    -- streak computeSeventyFiveStatus tracks client-side — same
    -- acceptable divergence Daily Streak's own "survived" scoring
    -- already has from its own richer client display: scoring reads a
    -- simpler, independently-derived signal from the same durable rows
    -- rather than replicating the display's own reset logic in SQL.
    with counts as (
      select cp.user_id,
        count(*) filter (
          where sc.workout1_done and sc.workout2_outdoor_done and sc.diet_done
            and sc.water_done and sc.reading_done and sc.photo_done
        ) as complete_days
      from public.challenge_participants cp
      left join public.seventyfive_checkins sc
        on sc.challenge_id = cp.challenge_id and sc.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'seventyfive_result', complete_days * 3, 25 + complete_days, bones_trickle
    from counts;

  elsif c.kind = 'checklist' then
    -- Complete days: every shared item ticked, and the person's own
    -- line too if they wrote one. Same shape as 75 Day above: total
    -- complete days, not the reset-on-a-miss streak the app shows.
    with days as (
      select ck.user_id, ck.day, count(distinct ck.item_id) as ticked
      from public.checklist_checkins ck
      where ck.challenge_id = p_challenge_id and ck.done
      group by ck.user_id, ck.day
    ),
    counts as (
      select cp.user_id,
        -- Every shared item, plus your own line from the day you wrote
        -- it (so a line added on day 10 doesn't undo days 1 to 9).
        count(d.day) filter (where d.ticked >= (
          select count(*) from public.checklist_items i
          where i.challenge_id = p_challenge_id
            and (i.owner_id is null
              or (i.owner_id = cp.user_id
                  and coalesce(i.from_day, (i.created_at at time zone 'utc')::date) <= d.day))
        )) as complete_days
      from public.challenge_participants cp
      left join days d on d.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
      group by cp.user_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'checklist_result', complete_days * 3, 25 + complete_days, bones_trickle
    from counts;

  elsif c.kind = 'houndopoly' then
    -- Every day rolled first, then richest wins: net worth is cash plus
    -- the price of every square owned. Places like a Step Race.
    perform public.houndopoly_advance(p_challenge_id);
    with worth as (
      select cp.user_id, public.houndopoly_net_worth(p_challenge_id, cp.user_id) as net
      from public.challenge_participants cp
      where cp.challenge_id = p_challenge_id
    ),
    ranked as (
      select user_id, rank() over (order by net desc) as rnk from worth
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'houndopoly_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      bones_trickle
    from ranked;

  elsif c.kind = 'doors' and c.club_id is not null then
    -- 0387: a club game by the board like the newer games: 35 the winner,
    -- 25 second, 15 third, 5 everyone else who opened a door, 0 who never
    -- did, with the end-of-game push and no finishing Bones (a Global's).
    perform public.club_doors_pay(p_challenge_id);
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'doors_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.club_doors_positions(p_challenge_id) x;

  elsif c.kind = 'doors' then
    -- Most points wins, placed like a Step Race, and everyone gets the
    -- Bones for finishing. Every door's day is past by now, so each is
    -- counted as done, opened or missed.
    with ranked as (
      select b.user_id, rank() over (order by s.points desc, s.done desc) as rnk
      from public.challenge_participants b
      cross join lateral public.doors_points(p_challenge_id, b.user_id, public.doors_first_day(c) + c.duration_days) s
      where b.challenge_id = p_challenge_id
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select user_id, p_challenge_id, 'doors_result',
      case rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
      25,
      -- Everyone gets Admin's Bones for finishing, on top of the trickle.
      bones_trickle + coalesce((select d.finish_bones from public.doors_settings d), 25)
    from ranked;

  elsif c.kind::text = 'chess' then
    -- Like any one on one: a win 35, a draw 15, a loss 5; the winner gets
    -- Admin's win Bones (fewer against the bot).
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select u, p_challenge_id, 'chess_result',
      case when chg.result = 'draw' then 15 when (u = chg.white) = (chg.result = 'white') then 35 else 5 end,
      25,
      bones_trickle + case when chg.result <> 'draw' and (u = chg.white) = (chg.result = 'white')
                           then (select case when chg.bot is null then s.win_bones else s.bot_win_bones end from public.chess_settings s) else 0 end
    from (values (chg.white), (chg.black)) as players (u)
    where u is not null;

  elsif c.kind::text = 'roulette' then
    -- 0236: every day resolved and the rest of each ride banked; most
    -- banked wins, placed like a Step Race. Everyone gets the finishing
    -- Bones and one a banked point (Admin's cap); the winner's hound the
    -- Lucky Bandana.
    perform public.roulette_finish(p_challenge_id);
    with ranked as (
      select cp.user_id, coalesce(rp.banked, 0) as banked, rank() over (order by coalesce(rp.banked, 0) desc) as rnk
      from public.challenge_participants cp
      left join public.roulette_players rp on rp.challenge_id = cp.challenge_id and rp.user_id = cp.user_id
      where cp.challenge_id = p_challenge_id
    ),
    paid as (
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
      select r.user_id, p_challenge_id, 'roulette_result',
        case r.rnk when 1 then 50 when 2 then 25 when 3 then 15 else 5 end,
        25,
        bones_trickle + s.finish_bones + least(s.bones_cap, r.banked * s.bones_per_point)
      from ranked r cross join public.roulette_settings s
      returning user_id
    )
    insert into public.kennel_purchases (user_id, item_id, bones)
    select r.user_id, 'bandana_lucky', 0 from ranked r where r.rnk = 1 and r.banked > 0
    on conflict do nothing;

  elsif c.kind::text = 'bullseye' then
    -- 0249: the pool paid by points; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'bullseye_result', x.score, 25, bones_trickle + x.bones
    from public.bullseye_payout(p_challenge_id) x;

  elsif c.kind::text = 'longshot' then
    -- 0247: the pool paid by points; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'longshot_result', x.score, 25, bones_trickle + x.bones
    from public.longshot_payout(p_challenge_id) x;

  elsif c.kind::text = 'slots' then
    -- 0242: the pool paid by place (solo) or by team and each hound's
    -- share of its team's Paw Coins; the Hound Score by place.
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select x.user_id, p_challenge_id, 'slots_result', x.score, 25, bones_trickle + x.bones
    from public.slots_payout(p_challenge_id) x;

  elsif c.kind::text = 'puttputt' then
    -- 0335: by the board (to par, every hole not finished counting 6), not
    -- by steps: 35 the winner, 25 second, 15 third, 5 everyone else who
    -- putted, 0 who never did. A friends' or community game's places and
    -- end-of-game push come from putt_pay here (a Global's come from
    -- pay_global_places, with its prizes).
    if not c.is_global then
      perform public.putt_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'puttputt_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.putt_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'ramproll' then
    -- 0345: by the board (the days' best games added up), not by steps:
    -- 35 the winner, 25 second, 15 third, 5 everyone else who rolled, 0
    -- who never did. A friends' or community game's places and "Ramp Roll
    -- is over" push come from ramp_pay here (a Global's come from
    -- pay_global_places, with its prizes).
    if not c.is_global then
      perform public.ramp_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'ramproll_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.ramp_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'pinball' then
    -- 0353: by the board (the days added up), not by steps: 35 the winner,
    -- 25 second, 15 third, 5 everyone else who played, 0 who never did. A
    -- friends' or community game's places and push come from pinball_pay
    -- here (a Global's come from pay_global_places, with its prizes).
    if not c.is_global then
      perform public.pinball_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'pinball_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.pinball_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'range' then
    -- 0365: by the board (the days added up), not by steps: 35 the winner,
    -- 25 second, 15 third, 5 everyone else who hit, 0 who never did. A
    -- friends' or community game's places and push come from range_pay here
    -- (a Global's come from pay_global_places, with its prizes).
    if not c.is_global then
      perform public.range_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'range_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.range_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'nets' then
    -- 0375: by the board (each day's best over, added up): 35 the winner,
    -- 25 second, 15 third, 5 everyone else who batted, 0 who never did. A
    -- Global's prizes come from pay_global_places (nets_pay); a club game's
    -- places and push from nets_pay here (0387, its prizes 0).
    if not c.is_global then
      perform public.nets_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'nets_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.nets_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'threept' then
    -- 0382: by the board (each day's best round, added up): 35 the winner,
    -- 25 second, 15 third, 5 everyone else who shot, 0 who never did. A
    -- Global's prizes come from pay_global_places (threept_pay); a club
    -- game's places and push from threept_pay here (0387, its prizes 0).
    if not c.is_global then
      perform public.threept_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'threept_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.threept_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'dunk' then
    -- 0384: by the board (each day's best round, added up): 35 the winner,
    -- 25 second, 15 third, 5 everyone else who dunked, 0 who never did. A
    -- friends' or community game's places and push come from dunk_pay here
    -- (a Global's come from pay_global_places, with its prizes).
    perform public.dunk_close_open(p_challenge_id);
    if not c.is_global then
      perform public.dunk_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'dunk_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.dunk_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind::text = 'craps' then
    -- 0417: by the board (net winnings): 35 the winner, 25 second, 15
    -- third, 5 everyone else who rolled, 0 who never did. A "Just me" game's
    -- place and push come from craps_pay here (a Global's come from
    -- pay_global_places, with its Bones and Paw Coins).
    if not c.is_global then
      perform public.craps_pay(p_challenge_id);
    end if;
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'craps_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.craps_positions(p_challenge_id) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'packs' and c.club_id is not null then
    -- 0387: a club game ranks the packs in play by their ground: everyone
    -- in the 1st pack 35, the 2nd 25, the 3rd 15, the 4th 5 (a tie shares
    -- the place), 0 who never voted; the end-of-game push, and no win or
    -- finishing Bones (a Global's).
    perform public.pack_advance(p_challenge_id);
    perform public.club_packs_pay(p_challenge_id);
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'packs_result',
      case when not exists (select 1 from public.pack_votes v where v.challenge_id = p_challenge_id and v.user_id = cp.user_id) then 0
           when z.place = 1 then 35 when z.place = 2 then 25 when z.place = 3 then 15 when z.place is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.pack_members m on m.challenge_id = cp.challenge_id and m.user_id = cp.user_id
    left join public.club_pack_places(p_challenge_id) z on z.pack = m.pack
    where cp.challenge_id = p_challenge_id;

  elsif c.kind = 'packs' then
    -- Every day played first, then the pack with the most ground wins (a
    -- tie shares it). Its members get Admin's win Bones, everyone else the
    -- finishing Bones, all on top of the trickle.
    perform public.pack_advance(p_challenge_id);
    with held as (
      select p as pack, (select count(*) from public.pack_territories t where t.challenge_id = p_challenge_id and t.owner = p) as n
      from unnest(array['wolves', 'goldens', 'collies', 'beagles']) p
    ),
    top as (select max(n) as n from held)
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select m.user_id, p_challenge_id, 'packs_result',
      case when h.n = (select n from top) and h.n > 0 then 40 else 10 end,
      25,
      bones_trickle + case when h.n = (select n from top) and h.n > 0
        then coalesce((select s.win_bones from public.pack_settings s), 50)
        else coalesce((select s.finish_bones from public.pack_settings s), 20) end
    from public.pack_members m
    join held h on h.pack = m.pack
    join public.challenge_participants cp on cp.challenge_id = m.challenge_id and cp.user_id = m.user_id
    where m.challenge_id = p_challenge_id;

  elsif c.kind::text in ('breakaway', 'bowling', 'football', 'shootout', 'derby', 'titlebout') and not c.is_global then
    -- 0387: a club game of these (a Global stays 'participation' below, its
    -- prizes from pay_global_places) by the board like the newer games: 35
    -- the winner, 25 second, 15 third, 5 everyone else who played, 0 who
    -- never did. The places and the game's "it's over" push come from its
    -- own payout (club_game_pay), every prize 0.
    perform public.club_game_pay(p_challenge_id, c.kind::text);
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, c.kind::text || '_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.club_game_positions(p_challenge_id, c.kind::text) x on x.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id;

  else
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'participation', 10, 25, bones_trickle
    from public.challenge_participants cp
    where cp.challenge_id = p_challenge_id;
  end if;

  -- Safe to read activity_events back by challenge_id alone: the
  -- score_settled_at guard above means a challenge is only ever settled
  -- once, so every row here was inserted by this exact call, not a mix
  -- with some earlier run.
  with events as (
    select user_id, score_points, xp_points, bones_points
    from public.activity_events
    where challenge_id = p_challenge_id
  ),
  per_user as (
    select
      e.user_id, e.score_points, e.xp_points, e.bones_points,
      public.level_for_xp(p.xp_total) as old_level,
      public.level_for_xp(p.xp_total + e.xp_points) as new_level
    from events e
    join public.profiles p on p.id = e.user_id
  )
  update public.profiles p
    set hound_score = p.hound_score + pu.score_points,
        xp_total = p.xp_total + pu.xp_points,
        bones_balance = p.bones_balance + pu.bones_points + (pu.new_level - pu.old_level) * bones_per_level,
        bones_earned_total = p.bones_earned_total + pu.bones_points + (pu.new_level - pu.old_level) * bones_per_level
    from per_user pu
    where p.id = pu.user_id;
end;
$function$;
revoke execute on function public.settle_challenge_score_core(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.pay_global_places(p_challenge_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges;
begin
  select * into c from public.challenges x where x.id = p_challenge_id for update;
  if not found or not c.is_global or c.places_paid_at is not null or c.score_settled_at is null then
    return;
  end if;
  update public.challenges x set places_paid_at = now() where x.id = p_challenge_id;
  -- 0211: the Derby pays its own prizes.
  if c.kind::text = 'derby' then
    perform public.derby_pay(p_challenge_id);
    return;
  end if;
  -- 0221: so does the Shootout.
  if c.kind::text = 'shootout' then
    perform public.shootout_pay(p_challenge_id);
    return;
  end if;
  -- 0227: and the Title Bout (places, KOs, five days, and the picks).
  if c.kind::text = 'titlebout' then
    perform public.tb_pay(p_challenge_id);
    return;
  end if;
  -- 0298: and Punt, Pass & Kick (places and the longest run).
  if c.kind::text = 'football' then
    perform public.football_pay(p_challenge_id);
    return;
  end if;
  -- 0313: and Kennel Lanes (places and the high game).
  if c.kind::text = 'bowling' then
    perform public.lanes_pay(p_challenge_id);
    return;
  end if;
  -- 0314: and Ramp Roll (places and the high game).
  if c.kind::text = 'ramproll' then
    perform public.ramp_pay(p_challenge_id);
    return;
  end if;
  -- 0331: and Putt-Putt (places and the holes in one).
  if c.kind::text = 'puttputt' then
    perform public.putt_pay(p_challenge_id);
    return;
  end if;
  -- 0334: and Breakaway (places and the touchdowns).
  if c.kind::text = 'breakaway' then
    perform public.breakaway_pay(p_challenge_id);
    return;
  end if;
  -- 0353: and Hound Pinball (places and the Jackpots).
  if c.kind::text = 'pinball' then
    perform public.pinball_pay(p_challenge_id);
    return;
  end if;
  -- 0365: and Hound Range (places).
  if c.kind::text = 'range' then
    perform public.range_pay(p_challenge_id);
    return;
  end if;
  -- 0375: and Cricket Nets (places and the sixes).
  if c.kind::text = 'nets' then
    perform public.nets_pay(p_challenge_id);
    return;
  end if;
  -- 0382: and the 3-Point Contest (places).
  if c.kind::text = 'threept' then
    perform public.threept_pay(p_challenge_id);
    return;
  end if;
  -- 0384: and Hound Dunk (places).
  if c.kind::text = 'dunk' then
    perform public.dunk_pay(p_challenge_id);
    return;
  end if;
  -- 0417: and Hound Craps (places: Bones and Paw Coins).
  if c.kind::text = 'craps' then
    perform public.craps_pay(p_challenge_id);
    return;
  end if;
  if c.kind::text in ('seventyfive', 'checklist') or c.prize_bones is null then
    return;
  end if;

  -- Golf: fewest strokes first among everyone who swung. A tie covering
  -- places p to p + n - 1 shares those places' Bones (the ones in the top
  -- three), split evenly.
  if c.kind::text = 'golf' then
    with s as (
      select p.user_id, public.golf_total(p.scores) as total
      from public.golf_players p
      where p.challenge_id = p_challenge_id and p.joined
        and exists (select 1 from public.golf_shots sh where sh.challenge_id = p_challenge_id and sh.user_id = p.user_id)
    ),
    placed as (
      select s.user_id, rank() over (order by s.total) as place, count(*) over (partition by s.total) as n
      from s
    ),
    prizes as (
      select z.user_id,
        (select coalesce(sum(c.prize_bones[k]), 0) from generate_series(z.place::int, least(z.place + z.n - 1, 3)::int) k
         where k <= 3 and c.prize_bones[k] is not null)::int / z.n as bones
      from placed z
      where z.place <= 3
    ),
    paid as (
      update public.profiles p
        set bones_balance = p.bones_balance + z.bones,
            bones_earned_total = p.bones_earned_total + z.bones
        from prizes z
        where p.id = z.user_id and z.bones > 0
        returning p.id, z.bones
    )
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
      select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
    return;
  end if;

  with scores as (
    select cp.user_id,
      -- What decides the order first.
      case
        -- Hound Bingo: a BINGO beats any number of squares, and an
        -- earlier one beats a later one.
        when c.kind::text = 'bingo' and c.bingo_card_type = 'hound' then coalesce((
          select case
            when bc.bingo_at is not null then 1e12 - extract(epoch from bc.bingo_at)
            else (select count(*) from public.bingo_progress bp
                  where bp.challenge_id = p_challenge_id and bp.user_id = cp.user_id and bp.category = any (bc.squares))
          end
          from public.bingo_cards bc where bc.challenge_id = p_challenge_id and bc.user_id = cp.user_id), 0)
        when c.kind::text in ('streak', 'bingo') then coalesce((
          select max(a.score_points) from public.activity_events a
          where a.challenge_id = p_challenge_id and a.user_id = cp.user_id and a.kind in ('streak_result', 'bingo_result')), 0)
        when c.kind::text = 'houndopoly' then public.houndopoly_net_worth(p_challenge_id, cp.user_id)
        when c.kind::text = 'journey' then coalesce(sum(ps.distance_mi), 0)
        when c.kind::text = 'distance' and c.distance_goal_unit = 'miles' then coalesce(sum(ps.distance_mi), 0)
        else coalesce(sum(ps.steps), 0)
      end as main,
      coalesce(sum(ps.steps), 0) as steps
    from public.challenge_participants cp
    left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
    where cp.challenge_id = p_challenge_id
    group by cp.user_id
  ),
  placed as (
    select user_id, rank() over (order by main desc, steps desc) as place
    from scores
    where main > 0 or steps > 0
  ),
  prizes as (
    select user_id, c.prize_bones[place::int] as bones
    from placed
    where place <= 3 and c.prize_bones[place::int] > 0
  ),
  paid as (
    update public.profiles p
      set bones_balance = p.bones_balance + z.bones,
          bones_earned_total = p.bones_earned_total + z.bones
      from prizes z
      where p.id = z.user_id
      returning p.id, z.bones
  )
  insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select id, p_challenge_id, 'global_place', 0, 0, bones from paid;
end;
$function$;
revoke execute on function public.pay_global_places(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.global_final_places(p_challenge uuid)
 RETURNS TABLE(user_id uuid, place integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  tbl text;
begin
  select * into c from public.challenges x where x.id = p_challenge;
  if not found then return; end if;
  tbl := case c.kind::text
    when 'derby' then 'derby_players' when 'shootout' then 'shootout_players'
    when 'titlebout' then 'tb_players' when 'football' then 'football_players'
    when 'bowling' then 'lanes_players' when 'ramproll' then 'ramp_players'
    when 'puttputt' then 'putt_players' when 'breakaway' then 'breakaway_players'
    when 'pinball' then 'pinball_players' when 'range' then 'range_players'
    when 'nets' then 'nets_players' when 'threept' then 'threept_players'
    when 'dunk' then 'dunk_players'
    when 'craps' then 'craps_players' else null end;
  if tbl is not null then
    return query execute format(
      'select t.user_id, t.place::int from public.%I t where t.challenge_id = $1 and t.place is not null', tbl)
      using p_challenge;
    return;
  end if;
  if c.kind::text = 'golf' then
    return query select g.user_id, g.pos::int from public.golf_positions(p_challenge) g where g.pos is not null;
    return;
  end if;
  return query
  with scores as (
    select cp.user_id,
      case
        when c.kind::text = 'bingo' and c.bingo_card_type = 'hound' then coalesce((
          select case
            when bc.bingo_at is not null then 1e12 - extract(epoch from bc.bingo_at)
            else (select count(*) from public.bingo_progress bp
                  where bp.challenge_id = p_challenge and bp.user_id = cp.user_id and bp.category = any (bc.squares))
          end
          from public.bingo_cards bc where bc.challenge_id = p_challenge and bc.user_id = cp.user_id), 0)
        when c.kind::text in ('streak', 'bingo') then coalesce((
          select max(a.score_points) from public.activity_events a
          where a.challenge_id = p_challenge and a.user_id = cp.user_id and a.kind in ('streak_result', 'bingo_result')), 0)
        when c.kind::text = 'houndopoly' then public.houndopoly_net_worth(p_challenge, cp.user_id)
        when c.kind::text = 'journey' then coalesce(sum(ps.distance_mi), 0)
        when c.kind::text = 'distance' and c.distance_goal_unit = 'miles' then coalesce(sum(ps.distance_mi), 0)
        else coalesce(sum(ps.steps), 0)
      end as main,
      coalesce(sum(ps.steps), 0) as steps
    from public.challenge_participants cp
    left join public.progress_snapshots ps on ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id
    where cp.challenge_id = p_challenge
    group by cp.user_id
  )
  select s.user_id, (rank() over (order by s.main desc, s.steps desc))::int
  from scores s
  where s.main > 0 or s.steps > 0;
end;
$function$;
revoke execute on function public.global_final_places(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.auto_join_played(j global_auto_joins)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.progress_snapshots ps
                 where ps.challenge_id = j.challenge_id and ps.user_id = j.user_id and ps.steps > 0
                   and ps.day <= (j.joined_at + interval '3 days')::date)
      or exists (select 1 from public.shootout_kicks k
                 where k.challenge_id = j.challenge_id and k.user_id = j.user_id and k.kicked_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.derby_swings s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.swung_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.golf_shots g
                 where g.challenge_id = j.challenge_id and g.user_id = j.user_id and g.created_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_tries t
                 where t.challenge_id = j.challenge_id and t.user_id = j.user_id and t.tried_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.football_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.lanes_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.ramp_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.rolled_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.putt_strokes s
                 where s.challenge_id = j.challenge_id and s.user_id = j.user_id and s.at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.breakaway_runs r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.ran_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.range_balls b
                 where b.challenge_id = j.challenge_id and b.user_id = j.user_id and b.hit_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.nets_overs o
                 where o.challenge_id = j.challenge_id and o.user_id = j.user_id and o.started_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.threept_rounds t
                 where t.challenge_id = j.challenge_id and t.user_id = j.user_id and t.started_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.dunk_rounds d
                 where d.challenge_id = j.challenge_id and d.user_id = j.user_id and d.started_at <= j.joined_at + interval '3 days')
      or exists (select 1 from public.craps_rolls r
                 where r.challenge_id = j.challenge_id and r.user_id = j.user_id and r.at <= j.joined_at + interval '3 days');
$function$;
revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.auto_join_candidates(p_user uuid)
 RETURNS SETOF challenges
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select x.* from public.challenges x
    where x.is_global and not coalesce(x.community, false)
      and x.kind::text not in ('seventyfive', 'checklist')
      and now() < x.ends_at
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = p_user)
      -- The Derby and the Shootout take nobody until they're set up.
      and (x.kind::text <> 'derby' or exists (select 1 from public.derby_games g where g.challenge_id = x.id))
      and (x.kind::text <> 'shootout' or exists (select 1 from public.shootout_games g where g.challenge_id = x.id))
      -- 0298: nor does Punt, Pass & Kick.
      and (x.kind::text <> 'football' or exists (select 1 from public.football_games g where g.challenge_id = x.id))
      -- 0313: nor Kennel Lanes.
      and (x.kind::text <> 'bowling' or exists (select 1 from public.lanes_games g where g.challenge_id = x.id))
      -- 0314: nor Ramp Roll.
      and (x.kind::text <> 'ramproll' or exists (select 1 from public.ramp_games g where g.challenge_id = x.id))
      -- 0331: nor Putt-Putt.
      and (x.kind::text <> 'puttputt' or exists (select 1 from public.putt_games g where g.challenge_id = x.id))
      -- 0334: nor Breakaway.
      and (x.kind::text <> 'breakaway' or exists (select 1 from public.breakaway_games g where g.challenge_id = x.id))
      -- 0375: nor Cricket Nets.
      and (x.kind::text <> 'nets' or exists (select 1 from public.nets_games g where g.challenge_id = x.id))
      -- 0382: nor the 3-Point Contest.
      and (x.kind::text <> 'threept' or exists (select 1 from public.threept_games g where g.challenge_id = x.id))
      -- 0384: nor Hound Dunk.
      and (x.kind::text <> 'dunk' or exists (select 1 from public.dunk_games g where g.challenge_id = x.id))
      -- 0417: nor Hound Craps.
      and (x.kind::text <> 'craps' or exists (select 1 from public.craps_games g where g.challenge_id = x.id))
      -- 0351: a Global for some countries offers itself only there.
      and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$function$;
revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;

