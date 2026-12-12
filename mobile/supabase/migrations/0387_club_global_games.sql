-- 0387: the ten Global-only games as club games (Steve, Dec 2026: "All the
-- challenges that we've done, I want to be able to initiate them from the
-- clubs instead of global - in case there's no interest"). 0386 lets any
-- member start one (club_start_game: a friends' game, challenges.club_id
-- set, Move points on, open to join until day 3); this sets each one up so
-- it plays, and settles it.
--
--   set up as it's made   club_game_on_create: the 3-Point Contest, Cricket
--                 Nets, Breakaway, Kennel Lanes, Punt Pass & Kick, the
--                 Shootout, the Derby and the Title Bout get their games
--                 row the moment a club game is made (their before_join
--                 triggers wanted an admin's <kind>_setup_global first),
--                 with every prize 0: no Bones for places, sixes,
--                 touchdowns, the high game, the longest run, a streak,
--                 the sign or a pick (Bones prizes are a Global's). Admin's
--                 numbers (each game's _config) apply as they are. Daily
--                 Doors and Pack Wars need no row.
--   the Title Bout       is a week: days 1-5 the ladder, days 6-7 the title
--                 fight, so a club Title Bout runs 7 days
--                 (club_game_check). One fighter spars the sparring hound;
--                 two fight each other and then for the title. A club
--                 champion isn't given the Title Bout Belt (the Global's).
--   Daily Doors   a club game's doors have no Bones behind them, no
--                 Doorbell Ring behind the last (it can't be bought: a
--                 one-day club game would hand it out), and no finishing
--                 Bones; doors_state says so ('club', bonusEvery 0,
--                 finishBones 0).
--   Pack Wars     a club game starts with two packs (Wolves and Goldens,
--                 their corners held, the rest open ground); the 8th
--                 player opens the Collies and the 16th the Beagles, each
--                 new pack taking its corner if it's still open ground.
--                 Everyone joins the smallest pack in play. pack_state's
--                 'packs' lists the packs in play (all four outside a club
--                 game). Still 7 to 30 days (pack_check_length).
--   settling      a club game ranks by its board like the newer games: 35
--                 the winner, 25 second, 15 third, 5 everyone else who
--                 played, 0 who never did, with the game's own "it's over"
--                 push (its <kind>_pay, every prize 0). Pack Wars ranks the
--                 packs (members who never voted 0). No Global prizes: those
--                 come only from pay_global_places, which a club game never
--                 reaches. Globals settle exactly as before.
--
-- Run this once, after 0386, in the SQL Editor.

-- ── Lengths ──

create or replace function public.club_game_check()
returns trigger
language plpgsql
as $$
begin
  if new.club_id is not null and not new.is_global and new.kind::text = 'titlebout' and new.duration_days <> 7 then
    raise exception 'The Title Bout runs 7 days.';
  end if;
  return new;
end;
$$;
revoke execute on function public.club_game_check() from public, anon, authenticated;

drop trigger if exists club_game_check on public.challenges;
create trigger club_game_check
  before insert on public.challenges
  for each row execute procedure public.club_game_check();

-- ── Set up as it's made ──

create or replace function public.club_game_on_create()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.club_id is null or new.is_global then
    return null;
  end if;
  case new.kind::text
    when 'threept' then
      insert into public.threept_games (challenge_id, prizes)
        values (new.id, '{"places":[0,0,0],"top10":0}'::jsonb) on conflict do nothing;
    when 'nets' then
      insert into public.nets_games (challenge_id, prizes, training)
        values (new.id, '{"places":[0,0,0],"top10":0,"six":0}'::jsonb, true) on conflict do nothing;
    when 'breakaway' then
      insert into public.breakaway_games (challenge_id, prizes)
        values (new.id, '{"places":[0,0,0],"top10":0,"td":0}'::jsonb) on conflict do nothing;
    when 'bowling' then
      insert into public.lanes_games (challenge_id, prizes)
        values (new.id, '{"places":[0,0,0],"top10":0,"high_game":0}'::jsonb) on conflict do nothing;
    when 'football' then
      insert into public.football_games (challenge_id, prizes)
        values (new.id, '{"places":[0,0,0],"top10":0,"longest_run":0}'::jsonb) on conflict do nothing;
    when 'shootout' then
      insert into public.shootout_games (challenge_id, prizes)
        values (new.id, '{"places":[0,0,0],"top10":0,"streak":0,"fifteen":0}'::jsonb) on conflict do nothing;
    when 'derby' then
      insert into public.derby_games (challenge_id, prizes, sign_bones, sign_cap)
        values (new.id, '{"places":[0,0,0],"top10":0,"longest":0,"ten_hr":0}'::jsonb, 0, 0) on conflict do nothing;
    when 'titlebout' then
      insert into public.tb_games (challenge_id, prizes, pick_bones)
        values (new.id, '{"champion":0,"runner_up":0,"top10":0,"most_kos":0,"five_days":0}'::jsonb, 0) on conflict do nothing;
    else
      return null;
  end case;
  update public.challenges set counts = 'move' where id = new.id and counts is distinct from 'move';
  return null;
end;
$$;
revoke execute on function public.club_game_on_create() from public, anon, authenticated;

drop trigger if exists club_game_on_create on public.challenges;
create trigger club_game_on_create
  after insert on public.challenges
  for each row execute procedure public.club_game_on_create();

-- The two games rows only a Global's players could read: a club game's too.
drop policy if exists "Players see their club 3-point game's settings" on public.threept_games;
create policy "Players see their club 3-point game's settings" on public.threept_games
  for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = threept_games.challenge_id and cp.user_id = auth.uid()));
drop policy if exists "Players see their club nets game's settings" on public.nets_games;
create policy "Players see their club nets game's settings" on public.nets_games
  for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = nets_games.challenge_id and cp.user_id = auth.uid()));

-- ── Pushes ──

-- A club game's end, worded here (Daily Doors and Pack Wars have no
-- worded push of their own): send-golf-notification's server-worded kinds
-- all send the title and message as given to someone in the challenge.
create or replace function public.club_game_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('roulette', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.club_game_notify(uuid, uuid, text, text) from public, anon, authenticated;

-- ── Places ──

-- The board's places for a club game of the six kinds settle had no board
-- branch for (their Globals stay 'participation' and are paid by
-- pay_global_places). The Title Bout's are tb_pay's: the champion, the
-- runner-up, then the ladder.
create or replace function public.club_game_positions(p_challenge uuid, p_kind text)
returns table (user_id uuid, pos int)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  case p_kind
    when 'breakaway' then return query select x.user_id, x.pos from public.breakaway_positions(p_challenge) x;
    when 'bowling' then return query select x.user_id, x.pos from public.lanes_positions(p_challenge) x;
    when 'football' then return query select x.user_id, x.pos from public.football_positions(p_challenge) x;
    when 'shootout' then return query select x.user_id, x.pos from public.shootout_positions(p_challenge) x;
    when 'derby' then return query select x.user_id, x.pos from public.derby_positions(p_challenge) x;
    when 'titlebout' then return query select p.user_id, p.place from public.tb_players p
                                         where p.challenge_id = p_challenge and p.place is not null;
    else return;
  end case;
end;
$$;
revoke execute on function public.club_game_positions(uuid, text) from public, anon, authenticated;

-- Each game's own payout: with every prize 0 it sets the places and sends
-- the "it's over" push.
create or replace function public.club_game_pay(p_challenge uuid, p_kind text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  case p_kind
    when 'breakaway' then perform public.breakaway_pay(p_challenge);
    when 'bowling' then perform public.lanes_pay(p_challenge);
    when 'football' then perform public.football_pay(p_challenge);
    when 'shootout' then perform public.shootout_pay(p_challenge);
    when 'derby' then perform public.derby_pay(p_challenge);
    when 'titlebout' then perform public.tb_pay(p_challenge);
    when 'nets' then perform public.nets_pay(p_challenge);
    when 'threept' then perform public.threept_pay(p_challenge);
    else null;
  end case;
end;
$$;
revoke execute on function public.club_game_pay(uuid, text) from public, anon, authenticated;

-- Daily Doors in a club: places among everyone who opened a door, most
-- points first (more doors done breaking a tie). Every door's day is past
-- by the end, so each counts as done, opened or missed.
create or replace function public.club_doors_positions(p_challenge uuid)
returns table (user_id uuid, pos int, points int, opened int)
language sql
stable
security definer set search_path = public
as $$
  select s.user_id,
    case when s.opened > 0 then (rank() over (order by (s.opened > 0) desc, s.points desc, s.done desc))::int end,
    s.points, s.opened
  from (
    select b.user_id, x.points, x.done, x.opened
    from public.challenges c
    join public.challenge_participants b on b.challenge_id = c.id
    cross join lateral public.doors_points(c.id, b.user_id, public.doors_first_day(c) + c.duration_days) x
    where c.id = p_challenge
  ) s;
$$;
revoke execute on function public.club_doors_positions(uuid) from public, anon, authenticated;

-- Pack Wars in a club: the packs in play (anyone in them), most ground
-- first; a tie shares the place.
create or replace function public.club_pack_places(p_challenge uuid)
returns table (pack text, held int, place int)
language sql
stable
security definer set search_path = public
as $$
  select z.pack, z.held, (rank() over (order by z.held desc))::int
  from (
    select p as pack, (select count(*) from public.pack_territories t where t.challenge_id = p_challenge and t.owner = p)::int as held
    from unnest(array['wolves', 'goldens', 'collies', 'beagles']) p
    where exists (select 1 from public.pack_members m where m.challenge_id = p_challenge and m.pack = p)
  ) z;
$$;
revoke execute on function public.club_pack_places(uuid) from public, anon, authenticated;

-- The packs in play in a club game of n players: two, a third from the 8th
-- player, the fourth from the 16th.
create or replace function public.pack_club_packs(p_players int)
returns text[]
language sql
immutable
as $$
  select (array['wolves', 'goldens', 'collies', 'beagles'])[1:case when p_players >= 16 then 4 when p_players >= 8 then 3 else 2 end];
$$;
revoke execute on function public.pack_club_packs(int) from public, anon, authenticated;

-- The end-of-game pushes for a club's Daily Doors and Pack Wars.
create or replace function public.club_doors_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  r record;
begin
  select * into c from public.challenges where id = p_challenge;
  for r in select * from public.club_doors_positions(p_challenge) x where x.opened > 0 loop
    perform public.club_game_notify(p_challenge, r.user_id, c.name,
      'Daily Doors is over: #' || r.pos || ' with ' || r.points || case when r.points = 1 then ' point.' else ' points.' end);
  end loop;
end;
$$;
revoke execute on function public.club_doors_pay(uuid) from public, anon, authenticated;

create or replace function public.club_packs_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  r record;
begin
  select * into c from public.challenges where id = p_challenge;
  for r in
    select m.user_id, z.pack, z.held, z.place
    from public.pack_members m join public.club_pack_places(p_challenge) z on z.pack = m.pack
    where m.challenge_id = p_challenge
  loop
    perform public.club_game_notify(p_challenge, r.user_id, c.name,
      'Pack Wars is over: your ' || initcap(r.pack)
      || case when r.place = 1 then ' won' else ' came #' || r.place end
      || ' with ' || r.held || case when r.held = 1 then ' territory.' else ' territories.' end);
  end loop;
end;
$$;
revoke execute on function public.club_packs_pay(uuid) from public, anon, authenticated;



-- ── Pack Wars ──

-- 0174's, with a club game's packs in play.
CREATE OR REPLACE FUNCTION public.pack_after_join()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  k public.challenge_kind;
  pick text;
  v_club uuid;
  v_packs text[] := array['wolves', 'goldens', 'collies', 'beagles'];
begin
  select kind, club_id into k, v_club from public.challenges where id = new.challenge_id;
  if k <> 'packs' then
    return new;
  end if;
  if v_club is null then
    perform public.pack_ensure_map(new.challenge_id);
  else
    -- 0387: a club game starts with two packs' corners; the rest is open
    -- ground until a pack opens.
    insert into public.pack_territories (challenge_id, idx, owner)
    select new.challenge_id, g, case g when 0 then 'wolves' when 5 then 'goldens' end
    from generate_series(0, 23) g
    on conflict do nothing;
  end if;
  -- Serialise joins on one game so two at once can't both pick the same
  -- smallest pack.
  perform pg_advisory_xact_lock(hashtext('packs:' || new.challenge_id::text));
  -- 0387: a club game's packs in play grow with it (pack_club_packs).
  if v_club is not null then
    v_packs := public.pack_club_packs(1 + (select count(*)::int from public.pack_members m where m.challenge_id = new.challenge_id));
  end if;
  select p into pick
  from unnest(v_packs) p
  order by (select count(*) from public.pack_members m where m.challenge_id = new.challenge_id and m.pack = p),
           md5(new.user_id::text || p)
  limit 1;
  insert into public.pack_members (challenge_id, user_id, pack) values (new.challenge_id, new.user_id, pick)
  on conflict do nothing;
  -- A pack that's just opened in a club game takes its corner, if it's
  -- still open ground.
  if v_club is not null then
    update public.pack_territories t set owner = pick
      where t.challenge_id = new.challenge_id and t.idx = public.pack_home(pick) and t.owner is null
        and not exists (select 1 from public.pack_territories t2 where t2.challenge_id = new.challenge_id and t2.owner = pick);
  end if;
  return new;
end;
$function$;

revoke execute on function public.pack_after_join() from public, anon, authenticated;


-- 0174's, saying when it's a club game and which packs are in play.
CREATE OR REPLACE FUNCTION public.pack_state(p_challenge_id uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges;
  mine text;
  last_played date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind <> 'packs' then
    raise exception 'That isn''t a Pack Wars challenge.';
  end if;
  select m.pack into mine from public.pack_members m where m.challenge_id = p_challenge_id and m.user_id = me;
  if mine is null then
    raise exception 'Join the challenge to see the map.';
  end if;
  perform public.pack_advance(p_challenge_id);
  select max(d.day) into last_played from public.pack_days d where d.challenge_id = p_challenge_id;

  return jsonb_build_object(
    'firstDay', public.pack_first_day(c),
    'days', c.duration_days,
    'myPack', mine,
    'map', (select jsonb_agg(jsonb_build_object('idx', t.idx, 'owner', t.owner) order by t.idx)
            from public.pack_territories t where t.challenge_id = p_challenge_id),
    'members', (select jsonb_object_agg(p, (select count(*) from public.pack_members m where m.challenge_id = p_challenge_id and m.pack = p))
                from unnest(array['wolves', 'goldens', 'collies', 'beagles']) p),
    'myVote', (select v.target from public.pack_votes v where v.challenge_id = p_challenge_id and v.user_id = me and v.day = p_day),
    'packVotes', coalesce((
      select jsonb_agg(jsonb_build_object('idx', x.target, 'votes', x.n) order by x.n desc, x.target)
      from (
        select v.target, count(*) as n
        from public.pack_votes v
        join public.pack_members m on m.challenge_id = v.challenge_id and m.user_id = v.user_id and m.pack = mine
        where v.challenge_id = p_challenge_id and v.day = p_day
        group by v.target
      ) x), '[]'::jsonb),
    'votedToday', (select count(*) from public.pack_votes v
                   join public.pack_members m on m.challenge_id = v.challenge_id and m.user_id = v.user_id and m.pack = mine
                   where v.challenge_id = p_challenge_id and v.day = p_day),
    'lastDay', last_played,
    'lastNight', coalesce((
      select jsonb_agg(jsonb_build_object('idx', mv.idx, 'to', mv.pack, 'from', mv.from_pack, 'avg', mv.strength, 'vsAvg', mv.beat) order by mv.idx)
      from public.pack_moves mv where mv.challenge_id = p_challenge_id and mv.day = last_played), '[]'::jsonb),
    'settled', c.score_settled_at is not null,
    'winBones', case when c.club_id is null then (select s.win_bones from public.pack_settings s) else 0 end,
    'finishBones', case when c.club_id is null then (select s.finish_bones from public.pack_settings s) else 0 end,
    -- 0387: a club game (no win or finishing Bones) and its packs in play.
    'club', c.club_id is not null,
    'packs', case when c.club_id is null then '["wolves","goldens","collies","beagles"]'::jsonb
                  else (select jsonb_agg(p order by o) from unnest(array['wolves', 'goldens', 'collies', 'beagles']) with ordinality u(p, o)
                        where o <= 2 or exists (select 1 from public.pack_members m where m.challenge_id = p_challenge_id and m.pack = p)) end
  );
end;
$function$;

revoke execute on function public.pack_state(uuid, date) from public, anon;
grant execute on function public.pack_state(uuid, date) to authenticated;


-- ── Daily Doors ──

-- 0172's, with nothing behind a club game's doors but the task.
CREATE OR REPLACE FUNCTION public.doors_open(p_challenge_id uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  utc_today date := (now() at time zone 'utc')::date;
  c public.challenges;
  no int;
  t text;
  target int;
  bonus int := 0;
  cfg public.doors_settings;
  prize text;
  added int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_day is null or p_day < utc_today - 1 or p_day > utc_today + 1 then
    raise exception 'Invalid date.';
  end if;
  -- A door opens only on its own day: the member's date where the phone
  -- has told us their time zone, else within a day of UTC's.
  if exists (select 1 from public.profiles p where p.id = me and p.time_zone is not null)
     and p_day <> public.soccer_today(me) then
    raise exception 'That door isn''t open today.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind <> 'doors' then
    raise exception 'That isn''t a Daily Doors challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to open its doors.';
  end if;
  if c.score_settled_at is not null then
    raise exception 'This one''s over.';
  end if;
  no := p_day - public.doors_first_day(c) + 1;
  if no < 1 or no > c.duration_days then
    raise exception 'There''s no door to open today.';
  end if;

  t := public.doors_task(p_challenge_id, no);
  target := case when t = 'steps' then public.doors_steps_target(p_challenge_id, me, p_day) end;
  select * into cfg from public.doors_settings;
  -- 0387: a club game's doors have no Bones and no Doorbell Ring behind them.
  if c.club_id is null and no % cfg.bonus_every = 0 and cfg.bonus_max > 0 then
    bonus := cfg.bonus_min + abs(hashtext(p_challenge_id::text || ':' || me::text || ':' || no)) % (cfg.bonus_max - cfg.bonus_min + 1);
  end if;
  if no = c.duration_days and c.club_id is null then
    prize := 'frame_doorbell';
  end if;

  insert into public.door_opens (challenge_id, user_id, door_no, day, task, steps_target, bonus_bones, prize_id)
  values (p_challenge_id, me, no, p_day, t, target, bonus, prize)
  on conflict do nothing;
  get diagnostics added = row_count;

  if added > 0 then
    if bonus > 0 then
      update public.profiles p
        set bones_balance = p.bones_balance + bonus, bones_earned_total = p.bones_earned_total + bonus
        where p.id = me;
    end if;
    if prize is not null then
      insert into public.cosmetic_purchases (user_id, item_id) values (me, prize) on conflict do nothing;
    end if;
    update public.door_opens o set done_at = now()
      where o.challenge_id = p_challenge_id and o.user_id = me and o.door_no = no
        and public.doors_evidence(p_challenge_id, me, t, p_day, target);
  end if;

  return public.doors_state(p_challenge_id, p_day);
end;
$function$;

revoke execute on function public.doors_open(uuid, date) from public, anon;
grant execute on function public.doors_open(uuid, date) to authenticated;


-- 0172's, saying when it's a club game.
CREATE OR REPLACE FUNCTION public.doors_state(p_challenge_id uuid, p_day date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
  c public.challenges;
  first date;
  doors jsonb;
  mine record;
  board jsonb;
  players int;
  water_ml int;
  water_target int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.kind <> 'doors' then
    raise exception 'That isn''t a Daily Doors challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge_id and cp.user_id = me) then
    raise exception 'Join the challenge to open its doors.';
  end if;
  first := public.doors_first_day(c);

  select coalesce(jsonb_agg(jsonb_build_object(
      'no', g.no,
      'day', first + g.no - 1,
      'state', case
        when o.done_at is not null then 'done'
        when o.door_no is not null then 'opened'
        when first + g.no - 1 < p_day then 'missed'
        when first + g.no - 1 = p_day then 'ready'
        else 'locked' end,
      'task', case when o.door_no is not null then o.task
                   when first + g.no - 1 < p_day then public.doors_task(p_challenge_id, g.no) end,
      'stepsTarget', o.steps_target,
      'bonusBones', o.bonus_bones,
      'prizeId', o.prize_id
    ) order by g.no), '[]'::jsonb)
  into doors
  from generate_series(1, c.duration_days) g(no)
  left join public.door_opens o on o.challenge_id = p_challenge_id and o.user_id = me and o.door_no = g.no;

  select * into mine from public.doors_points(p_challenge_id, me, p_day);

  select count(*) into players from public.challenge_participants cp where cp.challenge_id = p_challenge_id;

  select coalesce(jsonb_agg(jsonb_build_object('userId', b.user_id, 'points', b.points, 'done', b.done, 'run', b.run, 'place', b.place)
                            order by b.place, b.user_id), '[]'::jsonb)
  into board
  from (
    select * from public.doors_board(p_challenge_id) x
    order by x.place, x.user_id
  ) b
  where b.place <= 10 or b.user_id = me;

  select coalesce(sum(l.ml), 0) into water_ml from public.water_log l where l.user_id = me and l.day = p_day;
  select coalesce((select w.target_ml from public.water_goals w where w.user_id = me), 1893) into water_target;

  return jsonb_build_object(
    'firstDay', first,
    'doors', doors,
    'points', mine.points,
    'run', mine.run,
    'opened', mine.opened,
    'done', mine.done,
    'place', (select (b->>'place')::int from jsonb_array_elements(board) b where (b->>'userId')::uuid = me),
    'players', players,
    'board', board,
    'stepsToday', public.game_day_steps(p_challenge_id, me, p_day),
    'waterMl', water_ml,
    'waterTargetMl', water_target,
    'settled', c.score_settled_at is not null,
    'bonusEvery', case when c.club_id is null then (select d.bonus_every from public.doors_settings d) else 0 end,
    'finishBones', case when c.club_id is null then (select d.finish_bones from public.doors_settings d) else 0 end,
    -- 0387: a club game: no Bones behind the doors, none for finishing.
    'club', c.club_id is not null
  );
end;
$function$;

revoke execute on function public.doors_state(uuid, date) from public, anon;
grant execute on function public.doors_state(uuid, date) to authenticated;


-- ── The Title Bout ──

-- 0227's, keeping the belt for a Global's champion.
CREATE OR REPLACE FUNCTION public.tb_advance(p_challenge_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.challenges%rowtype;
  g public.tb_games%rowtype;
  cutoff date;
  d date;
  dn int;
  n int := 0;
  f public.tb_fights%rowtype;
  r record;
  r2 record;
  ta int;
  tb int;
  da int;
  db int;
  v_winner uuid;
  v_ko boolean;
  opp text;
  line text;
begin
  select * into c from public.challenges where id = p_challenge_id;
  select * into g from public.tb_games where challenge_id = p_challenge_id for update;
  if c.id is null or g.challenge_id is null or g.status <> 'active' then
    return 0;
  end if;
  cutoff := (now() at time zone 'utc')::date - case when extract(hour from now() at time zone 'utc') >= 11 then 1 else 2 end;
  loop
    dn := g.days_scored + 1;
    d := public.soccer_first_day(c) + dn - 1;
    exit when dn > 7 or d > cutoff;

    -- The ladder fights.
    for r in select x.id from public.tb_fights x where x.challenge_id = p_challenge_id and x.day = d and not x.title and x.scored_at is null loop
      f := public.tb_score_fight(r.id);
      perform public.tb_book(f);
      for r2 in select unnest(array[f.a, f.b]) as u loop
        continue when r2.u is null;
        opp := case when f.b is null then 'the sparring hound' else split_part(public.bout_name(case when r2.u = f.a then f.b else f.a end), ' ', 1) end;
        line := case
          when f.result = 'none' then null
          when (f.result = 'a' and r2.u = f.a) or (f.result = 'b' and r2.u = f.b) then
            'You beat ' || opp || case when f.ko then ' by KO: +3.' else ' on points: +2.' end
          when f.result = 'draw' then 'A draw with ' || opp || ': +1.'
          else opp || ' beat you' || case when f.ko then ' by KO.' else ' on points.' end || ' New opponent today.' end;
        if line is not null then
          perform public.tb_notify(p_challenge_id, r2.u, c.name, line);
        end if;
      end loop;
    end loop;

    -- The title fight's round.
    select * into f from public.tb_fights x where x.challenge_id = p_challenge_id and x.day = d and x.title;
    if f.id is not null and f.scored_at is null then
      f := public.tb_score_fight(f.id);
      ta := (select sum(x.a_score) from public.tb_fights x where x.challenge_id = p_challenge_id and x.title);
      tb := (select sum(x.b_score) from public.tb_fights x where x.challenge_id = p_challenge_id and x.title);
      da := (select sum(x.a_down) from public.tb_fights x where x.challenge_id = p_challenge_id and x.title);
      db := (select sum(x.b_down) from public.tb_fights x where x.challenge_id = p_challenge_id and x.title);
      v_ko := f.a_down >= 3 or f.b_down >= 3 or da >= 4 or db >= 4;
      if v_ko or f.round >= 2 then
        v_winner := case
          when v_ko and (f.b_down >= 3 or db >= 4) and not (f.a_down >= 3 or da >= 4) then f.a
          when v_ko and (f.a_down >= 3 or da >= 4) and not (f.b_down >= 3 or db >= 4) then f.b
          when tb > ta then f.b
          -- Level on the cards (or both down for the count): the higher seed.
          else f.a end;
        update public.tb_games set winner = v_winner,
            method = case when v_ko then 'ko' when ta = tb then 'draw' else 'decision' end,
            ko_round = case when v_ko then f.round end
          where challenge_id = p_challenge_id;
        -- A KO in round 1: there's no round 2.
        delete from public.tb_fights x where x.challenge_id = p_challenge_id and x.title and x.round > f.round;
        -- The belt (a Global's: 0387, not a club game's).
        if c.club_id is null then
          insert into public.kennel_purchases (user_id, item_id, bones) values (v_winner, 'title_belt', 0) on conflict do nothing;
          update public.kennels set body_id = 'title_belt', updated_at = now() where user_id = v_winner;
        end if;
        for r in select cp.user_id as u from public.challenge_participants cp where cp.challenge_id = p_challenge_id loop
          perform public.tb_notify(p_challenge_id, r.u, c.name,
            case when r.u = v_winner then 'You’re the champion!' || case when c.club_id is null then ' The belt is yours.' else '' end
                 else split_part(public.bout_name(v_winner), ' ', 1) || case when c.club_id is null then ' takes the belt' else ' takes the title' end
                   || case when v_ko then ' by KO in round ' || f.round || '.' else ' on the cards.' end end);
        end loop;
      end if;
    end if;

    update public.tb_games set days_scored = dn where challenge_id = p_challenge_id;
    n := n + 1;

    -- After day 5: the top two fight for the belt.
    select * into g from public.tb_games where challenge_id = p_challenge_id;
    if dn = 5 and g.title_a is null then
      update public.tb_games set
          title_a = (select l.user_id from public.tb_ladder(p_challenge_id) l where l.idx = 1
                     and exists (select 1 from public.tb_players p where p.challenge_id = p_challenge_id and p.user_id = l.user_id and p.days_fought > 0)),
          title_b = (select l.user_id from public.tb_ladder(p_challenge_id) l where l.idx = 2
                     and exists (select 1 from public.tb_players p where p.challenge_id = p_challenge_id and p.user_id = l.user_id and p.days_fought > 0)),
          title_set_at = now()
        where challenge_id = p_challenge_id
        returning * into g;
      if g.title_a is not null and g.title_b is not null then
        insert into public.tb_fights (challenge_id, day, title, round, a, b) values
          (p_challenge_id, d + 1, true, 1, g.title_a, g.title_b),
          (p_challenge_id, d + 2, true, 2, g.title_a, g.title_b);
        -- Today's ladder pairing (if made already) mustn't hold them.
        delete from public.tb_fights x where x.challenge_id = p_challenge_id and x.day = d + 1 and not x.title
          and (x.a in (g.title_a, g.title_b) or x.b in (g.title_a, g.title_b))
          and not exists (select 1 from public.tb_punches p where p.fight_id = x.id);
        for r in select cp.user_id as u from public.challenge_participants cp where cp.challenge_id = p_challenge_id loop
          perform public.tb_notify(p_challenge_id, r.u, c.name,
            case when r.u in (g.title_a, g.title_b) then 'You’re in the title fight! Two rounds for the belt, starting today.'
                 else 'Title fight: ' || split_part(public.bout_name(g.title_a), ' ', 1) || ' vs ' || split_part(public.bout_name(g.title_b), ' ', 1)
                   || '. Check the tale of the tape and pick your champion.' end);
        end loop;
      end if;
    end if;
    if dn >= 7 then
      update public.tb_games set status = 'final' where challenge_id = p_challenge_id returning * into g;
      exit;
    end if;
  end loop;
  return n;
end;
$function$;

revoke execute on function public.tb_advance(uuid) from public, anon, authenticated;


-- ── Settling ──

-- 0384's, with the club games.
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
