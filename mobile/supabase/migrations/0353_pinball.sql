-- Hound: Hound Pinball (Steve, Dec 2026: "a 3D interactive pinball game,
-- where the first ball is free for everyone to use, then balls are added by
-- move points. We can add different themes"; mock-up
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the pinball row). 0352 adds the
-- kind, 'pinball'.
--
--   the table   one table, the same shapes for everyone; the rules are one
--               TypeScript file (supabase/functions/_shared/pinballSim.ts)
--               that the phone plays live and the server replays.
--   a ball      pinball_ball_start hands out the ball: its seed, its Ball
--               save and its nudges. The phone plays it and sends the
--               inputs (the flips, launches and nudges, by tick) with its
--               score to pinball_ball_finish, which checks the time and
--               the points against how long it was played, keeps the
--               score, and asks pinball-check (an Edge Function) to replay
--               it. pinball_check_result keeps the replay's score when it's
--               lower (check_state 'fixed'), else 'ok'.
--   the balls   everyone gets 1 free ball a day; every per_ball Move points
--               (1,500) adds one, up to max_balls (5): pinball_config,
--               Admin's numbers. Every new game runs on Move points.
--   perks       per ball: a Ball save (20 s, your hound guards the drain)
--               with save_need cardio Move points today; 2 nudges with
--               nudge_need strength Move points, 3 with twice that.
--   a day       the creator picks: the day's best ball ('best') or all its
--               balls added ('total'), pinball_games.day_score. The board
--               adds the days.
--   Paw Coins   a Global's balls pay score / paw_rate (2,000) into the Prize
--               Counter's wallet, like Ramp Roll's; no other game does.
--   prizes      a Global: 1st 500, 2nd 300, 3rd 200, 4th-10th 100, and
--               jackpot_bones (10) a Jackpot. A friends' or community game:
--               places only.
--   the looks   table looks are each person's own, for Bones (the Pinball
--               shop): The Kennel free, Dog Park and Beach Day 400, Snow Day
--               600, Moon Night 800, and the holiday table free while a
--               holiday theme shows. Same shapes, so the boards are fair.
--
-- Run this once, after 0352, in the SQL Editor. Then deploy the
-- pinball-check Edge Function and redeploy send-golf-notification (its
-- 'pinball' push).

-- ── Tables ──

create table if not exists public.pinball_config (
  id boolean primary key default true check (id),
  per_ball integer not null default 1500 check (per_ball between 100 and 50000),
  max_balls integer not null default 5 check (max_balls between 1 and 20),
  save_need integer not null default 1500 check (save_need between 0 and 50000),
  nudge_need integer not null default 1500 check (nudge_need between 0 and 50000),
  paw_rate integer not null default 2000 check (paw_rate between 100 and 1000000),
  jackpot_bones integer not null default 10 check (jackpot_bones between 0 and 1000),
  check_on boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.pinball_config (id) values (true) on conflict do nothing;

create table if not exists public.pinball_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  day_score text not null default 'best' check (day_score in ('best', 'total')),
  prizes jsonb not null default '{"places":[500,300,200],"top10":100}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.pinball_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  balls integer not null default 0,
  best_ball integer not null default 0,
  best_ball_at timestamptz,
  jackpots integer not null default 0,
  coins integer not null default 0,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  jackpot_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists pinball_players_rank on public.pinball_players (challenge_id, total desc);

create table if not exists public.pinball_looks (
  id text primary key,
  name text not null,
  price integer not null default 0 check (price between 0 and 100000),
  sort integer not null default 0,
  holiday boolean not null default false
);
insert into public.pinball_looks (id, name, price, sort, holiday) values
  ('kennel', 'The Kennel', 0, 1, false),
  ('park', 'Dog Park', 400, 2, false),
  ('beach', 'Beach Day', 400, 3, false),
  ('snow', 'Snow Day', 600, 4, false),
  ('moon', 'Moon Night', 800, 5, false),
  ('holiday', 'Holiday table', 0, 6, true)
on conflict (id) do nothing;

create table if not exists public.pinball_balls (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  ball_no integer not null check (ball_no between 1 and 20),
  seed integer not null,
  saves integer not null default 0,
  nudges integer not null default 0,
  look text not null default 'kennel',
  v integer not null default 1,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ticks integer,
  inputs jsonb,
  claimed integer,
  score integer not null default 0,
  jackpots integer not null default 0,
  stats jsonb,
  check_state text not null default 'open' check (check_state in ('open', 'lost', 'pending', 'ok', 'fixed', 'off')),
  replay integer,
  coins integer not null default 0,
  unique (challenge_id, user_id, day, ball_no)
);
create index if not exists pinball_balls_at on public.pinball_balls (started_at desc);

create table if not exists public.pinball_owned (
  user_id uuid not null references public.profiles (id) on delete cascade,
  look_id text not null references public.pinball_looks (id),
  bones integer not null default 0,
  bought_at timestamptz not null default now(),
  primary key (user_id, look_id)
);

create table if not exists public.pinball_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  look text not null default 'kennel' references public.pinball_looks (id),
  updated_at timestamptz not null default now()
);

alter table public.pinball_config enable row level security;
alter table public.pinball_games enable row level security;
alter table public.pinball_players enable row level security;
alter table public.pinball_looks enable row level security;
alter table public.pinball_balls enable row level security;
alter table public.pinball_owned enable row level security;
alter table public.pinball_prefs enable row level security;
revoke all on public.pinball_config, public.pinball_games, public.pinball_players, public.pinball_looks,
  public.pinball_balls, public.pinball_owned, public.pinball_prefs from anon;
revoke insert, update, delete on public.pinball_config, public.pinball_games, public.pinball_players, public.pinball_looks,
  public.pinball_balls, public.pinball_owned, public.pinball_prefs from authenticated;
drop policy if exists "Anyone signed in sees the looks" on public.pinball_looks;
create policy "Anyone signed in sees the looks" on public.pinball_looks for select to authenticated using (true);
drop policy if exists "Players see their own pinball" on public.pinball_players;
create policy "Players see their own pinball" on public.pinball_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own pinball balls" on public.pinball_balls;
create policy "Players see their own pinball balls" on public.pinball_balls for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their pinball game's settings" on public.pinball_games;
create policy "Players see their pinball game's settings" on public.pinball_games for select to authenticated
  using (exists (select 1 from public.challenge_participants cp where cp.challenge_id = pinball_games.challenge_id and cp.user_id = auth.uid()));
drop policy if exists "People see their own looks" on public.pinball_owned;
create policy "People see their own looks" on public.pinball_owned for select to authenticated using (user_id = auth.uid());
drop policy if exists "People see their own pinball look" on public.pinball_prefs;
create policy "People see their own pinball look" on public.pinball_prefs for select to authenticated using (user_id = auth.uid());


-- ── A person's day ──

create or replace function public.pinball_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points integer, balls_open integer, next_ball_at integer, strength_pts integer, cardio_pts integer, save boolean, nudges integer)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.pinball_config;
begin
  select * into cfg from public.pinball_config;
  points := public.game_steps(p_challenge, p_user, p_day);
  balls_open := least(cfg.max_balls, 1 + points / cfg.per_ball);
  next_ball_at := case when balls_open < cfg.max_balls then balls_open * cfg.per_ball end;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  save := cardio_pts >= cfg.save_need and cfg.save_need > 0;
  nudges := case when cfg.nudge_need <= 0 then 0
                 when strength_pts >= 2 * cfg.nudge_need then 3
                 when strength_pts >= cfg.nudge_need then 2 else 0 end;
  return next;
end;
$$;
revoke execute on function public.pinball_allow(uuid, uuid, date) from public, anon, authenticated;

-- A day's score: its best ball, or all its balls added, as the game says.
create or replace function public.pinball_day_score(p_challenge uuid, p_user uuid, p_day date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(case when g.day_score = 'total' then sum(b.score) else max(b.score) end, 0)::int
  from public.pinball_games g
  left join public.pinball_balls b on b.challenge_id = g.challenge_id and b.user_id = p_user and b.day = p_day
    and b.finished_at is not null
  where g.challenge_id = p_challenge
  group by g.day_score;
$$;
revoke execute on function public.pinball_day_score(uuid, uuid, date) from public, anon;
grant execute on function public.pinball_day_score(uuid, uuid, date) to authenticated;

create or replace function public.pinball_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(public.pinball_day_score(p_challenge, p_user, d.day)), 0)::int
  from (select distinct b.day from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = p_user) d;
$$;
revoke execute on function public.pinball_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.pinball_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
  v_best int;
begin
  select p.total into old_total from public.pinball_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.pinball_total(p_challenge, p_user);
  select coalesce(max(b.score), 0) into v_best from public.pinball_balls b
    where b.challenge_id = p_challenge and b.user_id = p_user and b.finished_at is not null;
  update public.pinball_players p set
      total = new_total,
      balls = (select count(*) from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = p_user and b.finished_at is not null),
      jackpots = (select coalesce(sum(b.jackpots), 0) from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      coins = (select coalesce(sum(b.coins), 0) from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = p_user),
      best_ball_at = case when v_best > p.best_ball then now() else p.best_ball_at end,
      best_ball = v_best,
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.pinball_refresh(uuid, uuid) from public, anon, authenticated;

create or replace function public.pinball_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, best_ball integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.best_ball
  from (
    select p.user_id,
      (rank() over (order by p.total desc, p.best_ball desc))::int as pos,
      (row_number() over (order by p.total desc, p.best_ball desc, p.last_score_at asc nulls last, p.user_id))::int as idx,
      p.total, p.best_ball
    from public.pinball_players p
    where p.challenge_id = p_challenge and p.balls > 0
  ) z;
$$;
revoke execute on function public.pinball_positions(uuid) from public, anon;
grant execute on function public.pinball_positions(uuid) to authenticated;

create or replace function public.pinball_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.pinball_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Hound Pinball to play.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Hound Pinball hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Hound Pinball is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.pinball_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.pinball_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('pinball', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.pinball_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- A Global: right after publishing, an admin sets the prizes
-- ({"places":[1st,2nd,3rd],"top10":n}) and how a day counts.
create or replace function public.pinball_setup_global(p_challenge uuid, p_prizes jsonb default null, p_day_score text default 'best')
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Hound Pinball.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'pinball' or not c.is_global then
    raise exception 'That isn''t a Hound Pinball game.';
  end if;
  if exists (select 1 from public.pinball_games g where g.challenge_id = p_challenge) then
    raise exception 'This Hound Pinball is already set up.';
  end if;
  if coalesce(p_day_score, 'best') not in ('best', 'total') then
    raise exception 'A day counts its best ball or all its balls.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x union all select pz -> 'top10' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.pinball_games (challenge_id, prizes, day_score) values (p_challenge, pz, coalesce(p_day_score, 'best'));
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.pinball_setup_global(uuid, jsonb, text) from public, anon;
grant execute on function public.pinball_setup_global(uuid, jsonb, text) to authenticated;

-- A friends' or community game is set up as it's made: no Bones prizes,
-- Move points on, the best ball a day until its creator says otherwise.
create or replace function public.pinball_on_create()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.kind::text = 'pinball' and not new.is_global then
    insert into public.pinball_games (challenge_id, prizes)
      values (new.id, '{"places":[0,0,0],"top10":0}'::jsonb)
      on conflict do nothing;
    update public.challenges set counts = 'move' where id = new.id and counts is distinct from 'move';
  end if;
  return null;
end;
$$;
revoke execute on function public.pinball_on_create() from public, anon, authenticated;

drop trigger if exists pinball_on_create on public.challenges;
create trigger pinball_on_create
  after insert on public.challenges
  for each row execute procedure public.pinball_on_create();

-- The creator's pick in Create: the best ball or all the balls. It can
-- change until someone else has played.
create or replace function public.pinball_setup(p_challenge uuid, p_day_score text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'pinball' or c.is_global or c.created_by is distinct from me then
    raise exception 'Only the person who made this game can set it up.';
  end if;
  if p_day_score not in ('best', 'total') then
    raise exception 'A day counts its best ball or all its balls.';
  end if;
  if exists (select 1 from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id <> me) then
    raise exception 'Someone has played already, so it stays as it is.';
  end if;
  update public.pinball_games set day_score = p_day_score where challenge_id = p_challenge;
end;
$$;
revoke execute on function public.pinball_setup(uuid, text) from public, anon;
grant execute on function public.pinball_setup(uuid, text) to authenticated;

create or replace function public.pinball_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'pinball')
     and not exists (select 1 from public.pinball_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Hound Pinball isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.pinball_before_join() from public, anon, authenticated;

drop trigger if exists pinball_before_join on public.challenge_participants;
create trigger pinball_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.pinball_before_join();

create or replace function public.pinball_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'pinball' then
    insert into public.pinball_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.pinball_after_join() from public, anon, authenticated;

drop trigger if exists pinball_after_join on public.challenge_participants;
create trigger pinball_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.pinball_after_join();


-- ── The looks ──

-- The holiday table shows while a holiday theme shows to this person.
create or replace function public.pinball_holiday_on(p_user uuid)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if p_user is distinct from auth.uid() then
    return false;
  end if;
  return public.get_holiday_theme(public.soccer_today(p_user)) is not null;
exception when others then
  return false;
end;
$$;
revoke execute on function public.pinball_holiday_on(uuid) from public, anon, authenticated;

create or replace function public.pinball_look_of(p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v text;
  lk public.pinball_looks;
begin
  select pr.look into v from public.pinball_prefs pr where pr.user_id = p_user;
  select * into lk from public.pinball_looks l where l.id = coalesce(v, 'kennel');
  if lk.id is null then
    return 'kennel';
  end if;
  if lk.holiday then
    return case when public.pinball_holiday_on(p_user) then lk.id else 'kennel' end;
  end if;
  if lk.price > 0 and not exists (select 1 from public.pinball_owned o where o.user_id = p_user and o.look_id = lk.id) then
    return 'kennel';
  end if;
  return lk.id;
end;
$$;
revoke execute on function public.pinball_look_of(uuid) from public, anon, authenticated;

create or replace function public.pinball_shop()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_on text;
  v_holiday boolean;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  v_on := public.pinball_look_of(me);
  v_holiday := public.pinball_holiday_on(me);
  return jsonb_build_object(
    'on', v_on,
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'looks', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'name', l.name, 'price', l.price, 'holiday', l.holiday,
        'owned', l.price = 0 or exists (select 1 from public.pinball_owned o where o.user_id = me and o.look_id = l.id),
        'available', not l.holiday or v_holiday,
        'on', l.id = v_on) order by l.sort), '[]'::jsonb)
      from public.pinball_looks l));
end;
$$;
revoke execute on function public.pinball_shop() from public, anon;
grant execute on function public.pinball_shop() to authenticated;

create or replace function public.pinball_equip(p_look text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  lk public.pinball_looks;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into lk from public.pinball_looks where id = p_look;
  if lk.id is null then
    raise exception 'That table doesn''t exist.';
  end if;
  if lk.holiday and not public.pinball_holiday_on(me) then
    raise exception 'The holiday table comes out with a holiday theme.';
  end if;
  if lk.price > 0 and not exists (select 1 from public.pinball_owned o where o.user_id = me and o.look_id = lk.id) then
    raise exception 'Get that table in the shop first.';
  end if;
  insert into public.pinball_prefs (user_id, look) values (me, lk.id)
    on conflict (user_id) do update set look = excluded.look, updated_at = now();
  return public.pinball_shop();
end;
$$;
revoke execute on function public.pinball_equip(text) from public, anon;
grant execute on function public.pinball_equip(text) to authenticated;

create or replace function public.pinball_buy(p_look text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  lk public.pinball_looks;
  balance bigint;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into lk from public.pinball_looks where id = p_look;
  if lk.id is null then
    raise exception 'That table doesn''t exist.';
  end if;
  if lk.price = 0 or exists (select 1 from public.pinball_owned o where o.user_id = me and o.look_id = lk.id) then
    raise exception 'You already have that table.';
  end if;
  select p.bones_balance into balance from public.profiles p where p.id = me for update;
  if coalesce(balance, 0) < lk.price then
    raise exception 'Not enough Bones: % more.', to_char(lk.price - coalesce(balance, 0), 'FM999,999,999');
  end if;
  update public.profiles set bones_balance = bones_balance - lk.price where id = me;
  insert into public.pinball_owned (user_id, look_id, bones) values (me, lk.id, lk.price);
  return public.pinball_equip(lk.id);
end;
$$;
revoke execute on function public.pinball_buy(text) from public, anon;
grant execute on function public.pinball_buy(text) to authenticated;


-- ── The state of play for the caller ──

create or replace function public.pinball_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.pinball_games%rowtype;
  p public.pinball_players%rowtype;
  cfg public.pinball_config;
  a record;
  today date;
  raw_day int;
  v_used int;
  v_rank int;
  v_leader jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'pinball' then
    raise exception 'That isn''t a Hound Pinball game.';
  end if;
  select * into g from public.pinball_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Hound Pinball isn''t set up yet.';
  end if;
  if not c.is_global and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see it.';
  end if;
  select * into cfg from public.pinball_config;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into p from public.pinball_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  select * into a from public.pinball_allow(p_challenge, me, today);
  select count(*) into v_used from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  select x.pos into v_rank from public.pinball_positions(p_challenge) x where x.user_id = me;
  select jsonb_build_object('name', public.golf_name(z.user_id), 'score', z.s, 'is_me', z.user_id = me) into v_leader
  from (select b.user_id, case when g.day_score = 'total' then sum(b.score) else max(b.score) end as s
        from public.pinball_balls b where b.challenge_id = p_challenge and b.day = today and b.finished_at is not null
        group by b.user_id order by 2 desc limit 1) z
  where z.s > 0;

  return jsonb_build_object(
    'day', today,
    'day_no', greatest(1, least(c.duration_days, raw_day)),
    'days', c.duration_days,
    'joined', p.user_id is not null,
    'started', now() >= c.starts_at and raw_day >= 1,
    'over', c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days,
    'counts', c.counts,
    'is_global', c.is_global,
    'day_score', g.day_score,
    'points', a.points,
    'balls_open', a.balls_open,
    'balls_used', v_used,
    'balls_left', greatest(0, a.balls_open - v_used),
    'next_ball_at', a.next_ball_at,
    'per_ball', cfg.per_ball,
    'max_balls', cfg.max_balls,
    'perks', jsonb_build_object('save', a.save, 'nudges', a.nudges,
      'cardio_pts', a.cardio_pts, 'strength_pts', a.strength_pts,
      'save_need', cfg.save_need, 'nudge_need', cfg.nudge_need),
    'today', (select coalesce(jsonb_agg(jsonb_build_object('ball', b.ball_no, 'score', b.score, 'jackpots', b.jackpots,
                     'done', b.finished_at is not null) order by b.ball_no), '[]'::jsonb)
              from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'today_score', public.pinball_day_score(p_challenge, me, today),
    'leader_today', v_leader,
    'coins_today', (select coalesce(sum(b.coins), 0) from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today),
    'paw_rate', cfg.paw_rate,
    'wallet', coalesce((select w.balance from public.paw_wallets w where w.user_id = me), 0),
    'total', coalesce(p.total, 0),
    'best_ball', coalesce(p.best_ball, 0),
    'jackpots', coalesce(p.jackpots, 0),
    'rank', v_rank,
    'players', (select count(*) from public.pinball_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'jackpot_bones', case when c.is_global then cfg.jackpot_bones else 0 end,
    'look', public.pinball_look_of(me),
    'reason', public.pinball_reason(p_challenge, me));
end;
$$;
revoke execute on function public.pinball_state(uuid, int) from public, anon;
grant execute on function public.pinball_state(uuid, int) to authenticated;


-- ── A ball ──

create or replace function public.pinball_ball_start(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  a record;
  today date;
  v_reason text;
  v_used int;
  v_no int;
  v_seed int;
  v_look text;
  v_id bigint;
  v_word text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'pinball' or not exists (select 1 from public.pinball_games g where g.challenge_id = p_challenge) then
    raise exception 'That isn''t a Hound Pinball game.';
  end if;
  perform 1 from public.pinball_players x where x.challenge_id = p_challenge and x.user_id = me for update;
  v_reason := public.pinball_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  -- A ball left open (the app closed mid-ball) is over: it scored nothing.
  update public.pinball_balls b set check_state = 'lost', finished_at = now(), score = 0
    where b.challenge_id = p_challenge and b.user_id = me and b.check_state = 'open';
  if found then
    perform public.pinball_refresh(p_challenge, me);
  end if;

  today := public.soccer_today(me);
  select * into a from public.pinball_allow(p_challenge, me, today);
  select count(*) into v_used from public.pinball_balls b where b.challenge_id = p_challenge and b.user_id = me and b.day = today;
  if v_used >= a.balls_open then
    v_word := case when c.counts = 'move' then ' Move points' else ' steps' end;
    if a.next_ball_at is null then
      raise exception 'That''s all your balls today. Back tomorrow.';
    end if;
    raise exception 'Ball % comes at %.', v_used + 1, to_char(a.next_ball_at, 'FM999,999') || v_word;
  end if;
  v_no := v_used + 1;
  v_seed := hashtext(p_challenge::text || ':' || me::text || ':' || today::text || ':' || v_no::text);
  v_look := public.pinball_look_of(me);
  insert into public.pinball_balls (challenge_id, user_id, day, ball_no, seed, saves, nudges, look)
    values (p_challenge, me, today, v_no, v_seed, case when a.save then 1 else 0 end, a.nudges, v_look)
    returning id into v_id;
  return jsonb_build_object('ball_id', v_id, 'ball', v_no, 'seed', v_seed, 'saves', case when a.save then 1 else 0 end,
    'nudges', a.nudges, 'look', v_look, 'v', 1, 'balls_open', a.balls_open);
end;
$$;
revoke execute on function public.pinball_ball_start(uuid) from public, anon;
grant execute on function public.pinball_ball_start(uuid) to authenticated;

-- Paw Coins, into the Prize Counter's wallet (0243), one running credit a
-- challenge; a negative amount takes back what a replay didn't allow.
create or replace function public.pinball_pay_coins(p_user uuid, p_challenge uuid, p_coins int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if coalesce(p_coins, 0) = 0 then
    return;
  end if;
  insert into public.paw_wallet_log (user_id, challenge_id, amount) values (p_user, p_challenge, greatest(0, p_coins))
    on conflict (user_id, challenge_id) where challenge_id is not null
    do update set amount = greatest(0, public.paw_wallet_log.amount + p_coins), created_at = now();
  insert into public.paw_wallets (user_id, balance, earned) values (p_user, greatest(0, p_coins), greatest(0, p_coins))
    on conflict (user_id) do update set balance = greatest(0, public.paw_wallets.balance + p_coins),
                                        earned = greatest(0, public.paw_wallets.earned + p_coins), updated_at = now();
end;
$$;
revoke execute on function public.pinball_pay_coins(uuid, uuid, int) from public, anon, authenticated;

-- The phone's ball: its inputs and its score. The score can't be more than
-- a ball that long could make, and the ball can't have been played faster
-- than real time; the replay (pinball-check) has the last word.
create or replace function public.pinball_ball_finish(p_ball bigint, p_inputs jsonb, p_score int, p_ticks int, p_stats jsonb default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  b public.pinball_balls%rowtype;
  c public.challenges%rowtype;
  cfg public.pinball_config;
  v_score int := greatest(0, coalesce(p_score, 0));
  v_ticks int := coalesce(p_ticks, 0);
  v_coins int;
  v_jack int := greatest(0, least(100, coalesce((p_stats ->> 'jackpots')::int, 0)));
  v_best int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into b from public.pinball_balls where id = p_ball for update;
  if b.id is null or b.user_id <> me then
    raise exception 'That isn''t your ball.';
  end if;
  if b.check_state <> 'open' then
    raise exception 'That ball is already over.';
  end if;
  if jsonb_typeof(p_inputs) is distinct from 'array' or jsonb_array_length(p_inputs) > 40000 then
    raise exception 'That ball''s inputs don''t read.';
  end if;
  if v_ticks < 1 or v_ticks > 120 * 300 + 1 then
    raise exception 'A ball lasts up to 5 minutes.';
  end if;
  -- Real time, less a little for a phone's clock and the network.
  if extract(epoch from now() - b.started_at) < v_ticks / 120.0 * 0.85 - 3 then
    raise exception 'That ball finished faster than it was played.';
  end if;
  if v_score > 60000 + v_ticks * 60 then
    raise exception 'That''s more than a ball that long can score.';
  end if;
  select * into c from public.challenges where id = b.challenge_id;
  select * into cfg from public.pinball_config;
  v_coins := case when c.is_global then v_score / cfg.paw_rate else 0 end;
  select coalesce(max(x.score), 0) into v_best from public.pinball_balls x
    where x.challenge_id = b.challenge_id and x.user_id = me and x.day = b.day and x.finished_at is not null;

  update public.pinball_balls set finished_at = now(), ticks = v_ticks, inputs = p_inputs, claimed = v_score, score = v_score,
      jackpots = v_jack, stats = p_stats, coins = v_coins,
      check_state = case when cfg.check_on then 'pending' else 'off' end
    where id = p_ball;
  perform public.pinball_pay_coins(me, b.challenge_id, v_coins);
  perform public.pinball_refresh(b.challenge_id, me);

  if cfg.check_on then
    begin
      perform net.http_post(
        url := public.edge_function_url('pinball-check'),
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
          'Content-Type', 'application/json'),
        body := jsonb_build_object('ball_id', p_ball));
    exception when others then
      null;
    end;
  end if;

  return jsonb_build_object('ball', b.ball_no, 'score', v_score, 'coins', v_coins, 'jackpots', v_jack,
    'best_today', v_score > v_best, 'state', public.pinball_state(b.challenge_id, null));
end;
$$;
revoke execute on function public.pinball_ball_finish(bigint, jsonb, int, int, jsonb) from public, anon;
grant execute on function public.pinball_ball_finish(bigint, jsonb, int, int, jsonb) to authenticated;

-- The replay's answer, from pinball-check (the service role only). A null
-- replay means the ball couldn't be replayed (an older version of the
-- rules): it keeps the phone's score.
create or replace function public.pinball_check_result(p_ball bigint, p_replay int, p_jackpots int default 0, p_result jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  b public.pinball_balls%rowtype;
  c public.challenges%rowtype;
  cfg public.pinball_config;
  v_coins int;
begin
  select * into b from public.pinball_balls where id = p_ball for update;
  if b.id is null or b.check_state <> 'pending' then
    return;
  end if;
  if p_replay is null then
    update public.pinball_balls set check_state = 'off', stats = coalesce(stats, '{}'::jsonb) || jsonb_build_object('replay', p_result) where id = p_ball;
    return;
  end if;
  if p_replay >= b.claimed then
    update public.pinball_balls set check_state = 'ok', replay = p_replay where id = p_ball;
    return;
  end if;
  select * into c from public.challenges where id = b.challenge_id;
  select * into cfg from public.pinball_config;
  v_coins := case when c.is_global then greatest(0, p_replay) / cfg.paw_rate else 0 end;
  update public.pinball_balls set check_state = 'fixed', replay = p_replay, score = greatest(0, p_replay),
      jackpots = greatest(0, coalesce(p_jackpots, 0)), coins = v_coins,
      stats = coalesce(stats, '{}'::jsonb) || jsonb_build_object('replay', p_result)
    where id = p_ball;
  perform public.pinball_pay_coins(b.user_id, b.challenge_id, v_coins - b.coins);
  perform public.pinball_refresh(b.challenge_id, b.user_id);
end;
$$;
revoke execute on function public.pinball_check_result(bigint, int, int, jsonb) from public, anon, authenticated;
grant execute on function public.pinball_check_result(bigint, int, int, jsonb) to service_role;


-- ── The leaderboard ──

create or replace function public.pinball_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.pinball_games%rowtype;
  me_row public.pinball_players%rowtype;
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
  v_high jsonb;
  v_podium jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.pinball_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'pinball' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.pinball_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.pinball_positions(p_challenge);

  select * into me_row from public.pinball_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.pinball_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total,
      'today', public.pinball_day_score(p_challenge, caller, today),
      'best_ball', me_row.best_ball, 'jackpots', me_row.jackpots, 'balls', me_row.balls);
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.pinball_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.pinball_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.pinball_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.best_ball, p.jackpots, p.balls, o.pos, o.idx, o.tied
    from public.pinball_players p
    left join ord o on o.user_id = p.user_id
    where p.challenge_id = p_challenge
      and case p_tab
        when 'top' then o.idx <= 25 or p.user_id = caller
        when 'friends' then p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        else p.user_id = caller or (v_club is not null and exists (
          select 1 from public.club_members m where m.club_id = v_club and m.user_id = p.user_id))
      end
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'pos', b.pos, 'tied', coalesce(b.tied, false), 'user_id', b.user_id, 'name', public.golf_name(b.user_id), 'initials', pr.initials,
      'icon_id', pr.equipped_icon_id, 'frame_id', pr.equipped_frame_id, 'background_id', pr.equipped_background_id,
      'total', b.total, 'today', public.pinball_day_score(p_challenge, b.user_id, public.soccer_today(b.user_id)),
      'best_ball', b.best_ball, 'jackpots', b.jackpots, 'balls', b.balls,
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.pinball_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  select jsonb_build_object('user_id', p.user_id, 'name', public.golf_name(p.user_id), 'score', p.best_ball) into v_high
  from public.pinball_players p
  where p.challenge_id = p_challenge and p.best_ball > 0
  order by p.best_ball desc, p.best_ball_at limit 1;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'best_ball', x.best_ball,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.pinball_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.pinball_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3 and x.total > 0;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'jackpot_bones', me_row.jackpot_bones,
        'total', me_row.place_bones + me_row.jackpot_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'day_score', g.day_score,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'high_ball', v_high,
    'jackpots_total', (select coalesce(sum(p.jackpots), 0) from public.pinball_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.pinball_board(uuid, text) from public, anon;
grant execute on function public.pinball_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.pinball_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.pinball_games%rowtype;
  cfg public.pinball_config;
  r record;
  v_total int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.pinball_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  select * into cfg from public.pinball_config;
  update public.pinball_games set paid_at = now() where challenge_id = p_challenge;

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.pinball_positions(p_challenge) x where x.total > 0
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.pinball_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;

  -- Bones a Jackpot, in a Global only.
  if c.is_global then
    update public.pinball_players p set jackpot_bones = p.jackpots * cfg.jackpot_bones
      where p.challenge_id = p_challenge and p.jackpots > 0;
  end if;

  for r in
    select p.* from public.pinball_players p where p.challenge_id = p_challenge and p.balls > 0
  loop
    v_total := r.place_bones + r.jackpot_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.pinball_notify(p_challenge, r.user_id, c.name,
      'Hound Pinball is over: ' || case when r.place is null then 'you scored ' || to_char(r.total, 'FM999,999,999')
                                         else '#' || r.place || ' with ' || to_char(r.total, 'FM999,999,999') end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.pinball_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Hound Pinball ──

create or replace function public.admin_pinball_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_high record;
  cfg public.pinball_config;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.pinball_config;
  select b.score, public.golf_name(b.user_id) as name into v_high
    from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.finished_at is not null
    order by b.score desc limit 1;
  return jsonb_build_object(
    'games_live', (select count(*) from public.pinball_games g join public.challenges c on c.id = g.challenge_id
                   where now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null),
    'games_all', (select count(*) from public.pinball_games),
    'best_games', (select count(*) from public.pinball_games g where g.day_score = 'best'),
    'total_games', (select count(*) from public.pinball_games g where g.day_score = 'total'),
    'players', (select count(*) from public.pinball_players),
    'played_ever', (select count(*) from public.pinball_players p where p.balls > 0),
    'players_7d', (select count(distinct b.user_id) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'balls_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'earned_balls_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.ball_no > 1),
    'lost_7d', (select count(*) from public.pinball_balls b where b.started_at > now() - interval '7 days' and b.check_state = 'lost'),
    'avg_ball_7d', (select round(avg(b.score)) from public.pinball_balls b
                    where b.started_at > now() - interval '7 days' and b.finished_at is not null and b.check_state <> 'lost'),
    'avg_secs_7d', (select round(avg(b.ticks) / 120.0) from public.pinball_balls b
                    where b.started_at > now() - interval '7 days' and b.ticks is not null),
    'high_ball_7d', v_high.score,
    'high_ball_7d_name', v_high.name,
    'jackpots_7d', (select coalesce(sum(b.jackpots), 0) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'multiballs_7d', (select coalesce(sum((b.stats ->> 'hounds')::int), 0) from public.pinball_balls b
                      where b.started_at > now() - interval '7 days' and b.stats ? 'hounds'),
    'saves_7d', (select coalesce(sum((b.stats ->> 'saveUsed')::int), 0) from public.pinball_balls b
                 where b.started_at > now() - interval '7 days' and b.stats ? 'saveUsed'),
    'nudges_7d', (select coalesce(sum((b.stats ->> 'nudgesUsed')::int), 0) from public.pinball_balls b
                  where b.started_at > now() - interval '7 days' and b.stats ? 'nudgesUsed'),
    'checks_7d', (select jsonb_build_object(
        'ok', count(*) filter (where b.check_state = 'ok'), 'fixed', count(*) filter (where b.check_state = 'fixed'),
        'pending', count(*) filter (where b.check_state = 'pending'), 'off', count(*) filter (where b.check_state = 'off'))
      from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'coins_7d', (select coalesce(sum(b.coins), 0) from public.pinball_balls b where b.started_at > now() - interval '7 days'),
    'looks', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'price', l.price,
                'owned', (select count(*) from public.pinball_owned o where o.look_id = l.id),
                'playing', (select count(*) from public.pinball_prefs pr where pr.look = l.id)) order by l.sort), '[]'::jsonb)
              from public.pinball_looks l),
    'look_bones', (select coalesce(sum(o.bones), 0) from public.pinball_owned o),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.jackpot_bones), 0) from public.pinball_players p),
    'config', to_jsonb(cfg) - 'id');
end;
$$;
revoke execute on function public.admin_pinball_overview() from public, anon;
grant execute on function public.admin_pinball_overview() to authenticated;

create or replace function public.admin_set_pinball_config(p_config jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can do that.';
  end if;
  update public.pinball_config set
    per_ball = coalesce((p_config ->> 'per_ball')::int, per_ball),
    max_balls = coalesce((p_config ->> 'max_balls')::int, max_balls),
    save_need = coalesce((p_config ->> 'save_need')::int, save_need),
    nudge_need = coalesce((p_config ->> 'nudge_need')::int, nudge_need),
    paw_rate = coalesce((p_config ->> 'paw_rate')::int, paw_rate),
    jackpot_bones = coalesce((p_config ->> 'jackpot_bones')::int, jackpot_bones),
    check_on = coalesce((p_config ->> 'check_on')::boolean, check_on),
    updated_at = now()
  where id;
  return to_jsonb((select c from public.pinball_config c)) - 'id';
end;
$$;
revoke execute on function public.admin_set_pinball_config(jsonb) from public, anon;
grant execute on function public.admin_set_pinball_config(jsonb) to authenticated;

-- ── The shared definitions again, now with Hound Pinball ──
--
-- Move points count in it, Global and community publishing take it, the end
-- ranks it by its board, and pay_global_places pays a Global's prizes.

CREATE OR REPLACE FUNCTION public.move_counts_kind_ok(c challenges)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball')
      or (c.kind::text = 'distance' and c.distance_goal_unit = 'steps')
      or (c.kind::text = 'hunt' and c.scoring_method::text = 'device_steps');
$function$;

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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt or Breakaway.';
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

CREATE OR REPLACE FUNCTION public.publish_community_challenge(p_name text, p_description text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_org_only boolean DEFAULT false, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer, p_distance_per_person boolean DEFAULT false, p_hand_miles_cap numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, join_code text, review_state text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  cfg public.community_config;
  problem text;
  ends timestamptz;
  new_id uuid;
  code text;
  state text;
  my_org uuid;
  nm text := trim(coalesce(p_name, ''));
  descr text := nullif(trim(coalesce(p_description, '')), '');
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cfg from public.community_config;
  problem := public.community_publish_problem(me);
  if problem is not null then
    raise exception '%', problem;
  end if;
  if cfg.age_gate and not exists (select 1 from public.community_age_ok a where a.user_id = me) then
    raise exception 'Confirm you''re 13 or older first.';
  end if;
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'puttputt', 'ramproll', 'pinball') then
    raise exception 'That kind of challenge can''t be a community challenge.';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then
    raise exception 'Give it a name of up to 40 characters.';
  end if;
  if char_length(coalesce(descr, '')) > 120 then
    raise exception 'Keep the description to 120 characters.';
  end if;
  problem := coalesce(public.community_words_problem(nm), public.community_words_problem(descr));
  if problem is not null then
    raise exception '%', problem;
  end if;
  if p_kind = 'seventyfive' then
    if p_duration_days <> 75 then
      raise exception 'A 75 Day Challenge runs 75 days.';
    end if;
  elsif p_duration_days is null or p_duration_days < 3 or p_duration_days > 31 then
    raise exception 'A community challenge runs 3 to 31 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' or p_starts_at > now() + interval '15 days' then
    raise exception 'Pick a start date in the next two weeks.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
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
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.ends_at > now() and c.review_state <> 'removed'
  ) >= cfg.max_live then
    raise exception 'You have % community challenges running. Wait for one to end first.', cfg.max_live;
  end if;
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.created_at > now() - interval '7 days'
  ) >= cfg.max_per_week then
    raise exception 'You''ve published % this week. Try again in a few days.', cfg.max_per_week;
  end if;
  if p_org_only then
    select p.organization_id into my_org from public.profiles p where p.id = me;
    if my_org is null then
      raise exception 'You''re not in an organization.';
    end if;
  end if;

  code := public.community_new_code();
  state := case when cfg.pre_review then 'pending' else 'listed' end;
  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at, organization_id,
    community, join_code, description, review_state,
    distance_per_person, hand_miles_cap
  ) values (
    nm, p_kind, me, p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    false, p_join_closes_at, my_org,
    true, code, descr, state,
    -- 0305: a miles challenge's goal for each person, and miles by hand.
    p_kind = 'distance' and p_distance_goal_unit = 'miles' and coalesce(p_distance_per_person, false),
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_hand_miles_cap end
  )
  returning challenges.id into new_id;
  insert into public.challenge_participants (challenge_id, user_id) values (new_id, me)
    on conflict (challenge_id, user_id) do nothing;
  return query select new_id, code, state;
end;
$function$;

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
