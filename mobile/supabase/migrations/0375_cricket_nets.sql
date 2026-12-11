-- Hound: Cricket Nets, a Global Hound Challenge that teaches cricket (0374
-- adds the kind, 'nets'). Steve, Dec 2026: "I want to build a global
-- challenge to expose users to Cricket, since many Americans have no clue";
-- "build it as a global and regional challenge. Also, build it with a
-- switch on 'training', on/off per challenge. I want to be able to create
-- one for my users in India and be able to let them validate it first,
-- before making it a more global game." Mock-up: claude.ai/artifact/
-- 1W66rA2yLuZSamTVXSJRqY, the Cricket Nets row.
--
-- Everyone in one Nets for 3 to 30 days, built like Breakaway (0334):
-- publish_global_challenge takes 'nets' (a Global for some countries comes
-- from 0351's audience, like any Global), nets_setup_global (admins) sets
-- the prizes and Training, nets_board reads the leaderboard, and
-- pay_global_places pays it at the end.
--
--   the day     your own local day (soccer_today). overs_free (1) over a
--               day, 1 more every over_per (2,500) Move points, up to
--               overs_max (3). An over is 6 balls.
--   the lessons one a day, the same for everyone (nets_lesson): basics,
--               boundaries, length, spin, out (then round again on a long
--               Nets), the last-but-one day 'bowl' and the last 'super'.
--               The day's balls fit its lesson (nets_delivery: spin day is
--               all spin, boundaries day full and short balls), seeded per
--               challenge, day, over and ball, so everyone faces the same.
--   batting     cricket_shot_outcome (0234), the same rules as team
--               Cricket's batting by hand, with no bowler to out-walk
--               (share 0.5). Strength Move points (strength_power, 1,500)
--               give power (fours and sixes likelier, as 0198's bonus);
--               cardio (cardio_steady, 1,500) a steady eye (your timing
--               counts steady_pct, 20%, closer to the middle).
--   bowling     the 'bowl' day: you bowl an over at a bot,
--               cricket_delivery_outcome (0234) with share 0.5.
--   score       a batting over: its runs, less wicket_cost (5) a wicket,
--               never under 0; a bowling over: bowl_base (30) less the runs,
--               never under 0, plus bowl_wicket (10) a wicket. The 'super'
--               day counts super_mult (2) times. A day counts its best
--               over; the board adds the days, then sixes.
--   training    nets_games.training, on unless the admin turns it off (at
--               setup, or any time with nets_set_training): the app shows
--               the day's lesson card, a baseball comparison and every
--               ball's call in plain words. Off: the same game, for people
--               who know cricket (Steve's Nets for India first).
--   prizes      (nets_setup_global; defaults) 1st 500, 2nd 300, 3rd 200,
--               4th-10th 100 (a tie shares), and 5 Bones a six. Paid by
--               pay_global_places after settlement, with a push
--               (send-golf-notification's new 'nets' kind).
--   numbers     Admin → Overview → Games → Cricket Nets (nets_config,
--               admin_set_nets_config); each over keeps what it was played
--               with.
--
-- Run this once, after 0374, in the SQL Editor. Then redeploy
-- send-golf-notification for the end-of-game push.

-- ── Tables ──

create table if not exists public.nets_config (
  id integer primary key default 1 check (id = 1),
  overs_free integer not null default 1 check (overs_free between 1 and 6),
  over_per integer not null default 2500 check (over_per between 100 and 50000),
  overs_max integer not null default 3 check (overs_max between 1 and 10),
  wicket_cost integer not null default 5 check (wicket_cost between 0 and 30),
  bowl_base integer not null default 30 check (bowl_base between 0 and 100),
  bowl_wicket integer not null default 10 check (bowl_wicket between 0 and 50),
  super_mult integer not null default 2 check (super_mult between 1 and 5),
  strength_power integer not null default 1500 check (strength_power between 100 and 20000),
  cardio_steady integer not null default 1500 check (cardio_steady between 100 and 20000),
  steady_pct integer not null default 20 check (steady_pct between 0 and 60),
  updated_at timestamptz not null default now(),
  check (overs_max >= overs_free)
);
insert into public.nets_config (id) values (1) on conflict do nothing;

create table if not exists public.nets_games (
  challenge_id uuid primary key references public.challenges (id) on delete cascade,
  training boolean not null default true,
  prizes jsonb not null default '{"places":[500,300,200],"top10":100,"six":5}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.nets_players (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_day date not null,
  total integer not null default 0,
  overs integer not null default 0,
  runs integer not null default 0,
  sixes integer not null default 0,
  fours integer not null default 0,
  wickets integer not null default 0,
  best_over integer not null default 0,
  last_score_at timestamptz,
  place integer,
  place_bones integer not null default 0,
  six_bones integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index if not exists nets_players_rank on public.nets_players (challenge_id, total desc);

create table if not exists public.nets_overs (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  day_no integer not null,
  over_no integer not null check (over_no between 1 and 10),
  role text not null check (role in ('bat', 'bowl')),
  lesson text not null,
  -- The numbers it was played with.
  mult integer not null default 1,
  wicket_cost integer not null,
  bowl_base integer not null,
  bowl_wicket integer not null,
  power boolean not null default false,
  steady boolean not null default false,
  runs integer not null default 0,
  wickets integer not null default 0,
  balls integer not null default 0,
  score integer not null default 0,
  done boolean not null default false,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (challenge_id, user_id, day, over_no)
);
create index if not exists nets_overs_at on public.nets_overs (started_at desc);

create table if not exists public.nets_balls (
  id bigserial primary key,
  over_id bigint not null references public.nets_overs (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  n integer not null check (n between 1 and 6),
  kind text not null check (kind in ('pace', 'spin', 'yorker')),
  length text not null check (length in ('yorker', 'full', 'good', 'short')),
  line double precision not null,
  bounce double precision not null,
  turn double precision not null default 0,
  mph integer not null,
  ms integer not null,
  timing_ms integer,
  miss double precision,
  aim_line double precision,
  aim_length double precision,
  ring double precision,
  outcome text check (outcome in ('0', '1', '2', '4', '6', 'W')),
  how text,
  played_at timestamptz,
  created_at timestamptz not null default now(),
  unique (over_id, n)
);
create index if not exists nets_balls_at on public.nets_balls (created_at desc);

-- The day's lesson card: seen, and closed (Admin's numbers).
create table if not exists public.nets_lessons_seen (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day_no integer not null,
  lesson text not null,
  seen_at timestamptz not null default now(),
  closed_at timestamptz,
  primary key (challenge_id, user_id, day_no)
);

alter table public.nets_config enable row level security;
alter table public.nets_games enable row level security;
alter table public.nets_players enable row level security;
alter table public.nets_overs enable row level security;
alter table public.nets_balls enable row level security;
alter table public.nets_lessons_seen enable row level security;
revoke all on public.nets_config, public.nets_games, public.nets_players, public.nets_overs, public.nets_balls, public.nets_lessons_seen from anon;
revoke insert, update, delete on public.nets_config, public.nets_games, public.nets_players, public.nets_overs, public.nets_balls, public.nets_lessons_seen from authenticated;
revoke select on public.nets_config, public.nets_lessons_seen from authenticated;
drop policy if exists "Players see their own nets" on public.nets_players;
create policy "Players see their own nets" on public.nets_players for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own nets overs" on public.nets_overs;
create policy "Players see their own nets overs" on public.nets_overs for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their own nets balls" on public.nets_balls;
create policy "Players see their own nets balls" on public.nets_balls for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players see their nets game's settings" on public.nets_games;
create policy "Players see their nets game's settings" on public.nets_games for select to authenticated
  using (exists (select 1 from public.challenges c where c.id = nets_games.challenge_id and c.is_global));


-- ── The day's lesson and its balls ──

-- basics, boundaries, length, spin, out (round again on a long Nets), the
-- last-but-one day 'bowl', the last 'super'. A 3-day Nets: basics, bowl, super.
create or replace function public.nets_lesson(p_day_no int, p_days int)
returns text
language sql
immutable
as $$
  select case
    when p_day_no >= p_days then 'super'
    when p_day_no = p_days - 1 then 'bowl'
    else (array['basics', 'boundaries', 'length', 'spin', 'out'])[((greatest(1, p_day_no) - 1) % 5) + 1]
  end;
$$;
revoke execute on function public.nets_lesson(int, int) from public, anon;
grant execute on function public.nets_lesson(int, int) to authenticated;

-- A ball in the nets, the same for everyone: seeded per challenge, day,
-- over and ball, and fitting the day's lesson.
create or replace function public.nets_delivery(p_challenge uuid, p_day_no int, p_over int, p_n int, p_lesson text)
returns jsonb
language plpgsql
immutable
as $$
declare
  seed text := p_challenge::text || ':nets:' || p_day_no || ':' || p_over || ':' || p_n;
  r double precision := public.cricket_rand(seed || ':kind');
  r2 double precision := public.cricket_rand(seed || ':len');
  k text;
  len text;
  line double precision;
  turn double precision := 0;
begin
  k := case p_lesson
    when 'spin' then 'spin'
    when 'basics' then case when r < 0.8 then 'pace' else 'spin' end
    when 'boundaries' then case when r < 0.75 then 'pace' else 'spin' end
    when 'out' then case when r < 0.45 then 'pace' when r < 0.75 then 'spin' else 'yorker' end
    when 'length' then case when r < 0.65 then 'pace' else 'spin' end
    else case when r < 0.5 then 'pace' when r < 0.85 then 'spin' else 'yorker' end end;
  len := case
    when k = 'yorker' then 'yorker'
    when p_lesson = 'boundaries' then case when r2 < 0.55 then 'full' else 'short' end
    when p_lesson = 'basics' then case when r2 < 0.45 then 'full' when r2 < 0.85 then 'good' else 'short' end
    when p_lesson = 'length' then (array['full', 'good', 'short'])[1 + (p_n % 3)]
    else case when r2 < 0.3 then 'full' when r2 < 0.75 then 'good' else 'short' end end;
  -- Day 1 aims at the stumps more often: guard them.
  line := case when p_lesson = 'basics' then -0.35 + 0.7 * public.cricket_rand(seed || ':line')
               else -0.55 + public.cricket_rand(seed || ':line') end;
  if k = 'spin' then
    turn := (case when public.cricket_rand(seed || ':way') < 0.5 then -1 else 1 end) * (0.1 + 0.25 * public.cricket_rand(seed || ':turn'));
  end if;
  return jsonb_build_object(
    'n', p_n, 'kind', k, 'length', len, 'line', round(line::numeric, 3),
    'bounce', case len when 'yorker' then 0.05 when 'full' then 0.16 when 'good' then 0.3 else 0.5 end,
    'turn', round(turn::numeric, 3),
    'mph', case k when 'spin' then 48 + floor(public.cricket_rand(seed || ':mph') * 8)::int else 82 + floor(public.cricket_rand(seed || ':mph') * 9)::int end,
    'ms', case k when 'pace' then 640 when 'spin' then 960 else 620 end);
end;
$$;
revoke execute on function public.nets_delivery(uuid, int, int, int, text) from public, anon, authenticated;


-- ── A person's day ──

create or replace function public.nets_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, cardio_pts int, strength_pts int, overs_total int, overs_started int, overs_done int,
               power boolean, steady boolean, next_over_at int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.nets_config%rowtype;
begin
  select * into cfg from public.nets_config where id = 1;
  points := public.game_steps(p_challenge, p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  overs_total := least(cfg.overs_max, cfg.overs_free + points / cfg.over_per);
  select count(*)::int, count(*) filter (where o.done)::int into overs_started, overs_done
    from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.day = p_day;
  power := strength_pts >= cfg.strength_power;
  steady := cardio_pts >= cfg.cardio_steady;
  next_over_at := case when overs_total < cfg.overs_max then (overs_total - cfg.overs_free + 1) * cfg.over_per end;
  return next;
end;
$$;
revoke execute on function public.nets_allow(uuid, uuid, date) from public, anon, authenticated;

-- The whole Nets: every day's best over.
create or replace function public.nets_total(p_challenge uuid, p_user uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(m), 0)::int from (
    select max(o.score) as m from public.nets_overs o
    where o.challenge_id = p_challenge and o.user_id = p_user and o.done
    group by o.day) z;
$$;
revoke execute on function public.nets_total(uuid, uuid) from public, anon, authenticated;

create or replace function public.nets_refresh(p_challenge uuid, p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  old_total int;
  new_total int;
begin
  select p.total into old_total from public.nets_players p where p.challenge_id = p_challenge and p.user_id = p_user;
  new_total := public.nets_total(p_challenge, p_user);
  update public.nets_players p set
      total = new_total,
      overs = (select count(*) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.done),
      runs = (select coalesce(sum(o.runs), 0) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.role = 'bat'),
      sixes = (select count(*) from public.nets_balls b join public.nets_overs o on o.id = b.over_id
               where b.challenge_id = p_challenge and b.user_id = p_user and o.role = 'bat' and b.outcome = '6'),
      fours = (select count(*) from public.nets_balls b join public.nets_overs o on o.id = b.over_id
               where b.challenge_id = p_challenge and b.user_id = p_user and o.role = 'bat' and b.outcome = '4'),
      wickets = (select coalesce(sum(o.wickets), 0) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.role = 'bat'),
      best_over = (select coalesce(max(o.score), 0) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = p_user and o.done),
      last_score_at = case when new_total > coalesce(old_total, 0) then now() else p.last_score_at end
    where p.challenge_id = p_challenge and p.user_id = p_user;
end;
$$;
revoke execute on function public.nets_refresh(uuid, uuid) from public, anon, authenticated;

-- Where everyone who's finished an over stands: the total, then sixes, then
-- whoever got there first. pos ties; idx is unique.
create or replace function public.nets_positions(p_challenge uuid)
returns table (user_id uuid, pos integer, idx integer, tied boolean, total integer, sixes integer)
language sql
stable
security definer set search_path = public
as $$
  select z.user_id, z.pos, z.idx, count(*) over (partition by z.pos) > 1, z.total, z.sixes
  from (
    select p.user_id, p.total, p.sixes,
      (rank() over (order by p.total desc, p.sixes desc))::int as pos,
      (row_number() over (order by p.total desc, p.sixes desc, p.last_score_at asc nulls last, p.user_id))::int as idx
    from public.nets_players p
    where p.challenge_id = p_challenge and p.overs > 0
  ) z;
$$;
revoke execute on function public.nets_positions(uuid) from public, anon, authenticated;

create or replace function public.nets_reason(p_challenge uuid, p_user uuid)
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
  if not exists (select 1 from public.nets_players p where p.challenge_id = p_challenge and p.user_id = p_user) then
    return 'Join Cricket Nets to bat.';
  end if;
  today := public.soccer_today(p_user);
  first_day := public.soccer_first_day(c);
  if now() < c.starts_at or today < first_day then
    return 'Cricket Nets hasn''t started yet.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at or today > first_day + c.duration_days - 1 then
    return 'Cricket Nets is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.nets_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.nets_notify(p_challenge uuid, p_recipient uuid, p_title text, p_message text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.golf_notify('nets', p_challenge, p_recipient, jsonb_build_object('title', p_title, 'message', p_message));
end;
$$;
revoke execute on function public.nets_notify(uuid, uuid, text, text) from public, anon, authenticated;


-- ── Setting it up ──

-- Right after publishing, an admin sets the prizes
-- ({"places":[1st,2nd,3rd],"top10":n,"six":n}) and Training (on unless off).
-- It also sets the game to count Move points (every new game does).
create or replace function public.nets_setup_global(p_challenge uuid, p_prizes jsonb default null, p_training boolean default true)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  pz jsonb := coalesce(p_prizes, '{"places":[500,300,200],"top10":100,"six":5}'::jsonb);
  v jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can set up Cricket Nets.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'nets' or not c.is_global then
    raise exception 'That isn''t a Cricket Nets game.';
  end if;
  if exists (select 1 from public.nets_games g where g.challenge_id = p_challenge) then
    raise exception 'This Cricket Nets is already set up.';
  end if;
  if jsonb_typeof(pz -> 'places') is distinct from 'array' or jsonb_array_length(pz -> 'places') <> 3 then
    raise exception 'Prizes need Bones for 1st, 2nd and 3rd.';
  end if;
  for v in select x from jsonb_array_elements(pz -> 'places') x
    union all select pz -> 'top10' union all select pz -> 'six' loop
    if v is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not between 0 and 5000 then
      raise exception 'Each prize is 0 to 5,000 Bones.';
    end if;
  end loop;
  insert into public.nets_games (challenge_id, prizes, training) values (p_challenge, pz, coalesce(p_training, true));
  update public.challenges set counts = 'move' where id = p_challenge;
end;
$$;
revoke execute on function public.nets_setup_global(uuid, jsonb, boolean) from public, anon;
grant execute on function public.nets_setup_global(uuid, jsonb, boolean) to authenticated;

-- Training on or off, any time (an admin): the lessons, the baseball
-- comparisons and the calls in plain words. Only the app's words change.
create or replace function public.nets_set_training(p_challenge uuid, p_on boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only an admin can change Training.';
  end if;
  update public.nets_games set training = coalesce(p_on, true) where challenge_id = p_challenge;
  if not found then
    raise exception 'That isn''t a Cricket Nets game.';
  end if;
  return coalesce(p_on, true);
end;
$$;
revoke execute on function public.nets_set_training(uuid, boolean) from public, anon;
grant execute on function public.nets_set_training(uuid, boolean) to authenticated;

create or replace function public.nets_before_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from public.challenges c where c.id = new.challenge_id and c.kind::text = 'nets')
     and not exists (select 1 from public.nets_games g where g.challenge_id = new.challenge_id) then
    raise exception 'This Cricket Nets isn''t set up yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.nets_before_join() from public, anon, authenticated;

drop trigger if exists nets_before_join on public.challenge_participants;
create trigger nets_before_join
  before insert on public.challenge_participants
  for each row execute procedure public.nets_before_join();

create or replace function public.nets_after_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if c.kind::text = 'nets' then
    insert into public.nets_players (challenge_id, user_id, joined_day)
      values (new.challenge_id, new.user_id, greatest(public.soccer_first_day(c), public.soccer_today(new.user_id)))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.nets_after_join() from public, anon, authenticated;

drop trigger if exists nets_after_join on public.challenge_participants;
create trigger nets_after_join
  after insert on public.challenge_participants
  for each row execute procedure public.nets_after_join();


-- ── The state of play for the caller ──

create or replace function public.nets_over_json(p_over bigint)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', o.id, 'over_no', o.over_no, 'role', o.role, 'lesson', o.lesson, 'mult', o.mult,
      'runs', o.runs, 'wickets', o.wickets, 'balls', o.balls, 'score', o.score, 'done', o.done,
      'list', (select coalesce(jsonb_agg(jsonb_build_object('n', b.n, 'outcome', b.outcome, 'how', b.how, 'kind', b.kind, 'length', b.length)
                 order by b.n), '[]'::jsonb) from public.nets_balls b where b.over_id = o.id and b.outcome is not null))
  from public.nets_overs o where o.id = p_over;
$$;
revoke execute on function public.nets_over_json(bigint) from public, anon, authenticated;

create or replace function public.nets_state(p_challenge uuid, p_steps int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  g public.nets_games%rowtype;
  p public.nets_players%rowtype;
  cfg public.nets_config%rowtype;
  a record;
  today date;
  raw_day int;
  v_day int;
  lesson text;
  started boolean;
  over boolean;
  open_over bigint;
  pend public.nets_balls%rowtype;
  can_play boolean;
  v_rank int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'nets' then
    raise exception 'That isn''t a Cricket Nets game.';
  end if;
  select * into g from public.nets_games where challenge_id = p_challenge;
  if g.challenge_id is null then
    raise exception 'This Cricket Nets isn''t set up yet.';
  end if;
  today := public.soccer_today(me);
  if p_steps is not null and p_steps between 0 and 150000 then
    insert into public.chess_claims (user_id, day, steps) values (me, today, p_steps)
    on conflict (user_id, day) do update set steps = greatest(public.chess_claims.steps, excluded.steps);
  end if;
  select * into cfg from public.nets_config where id = 1;
  select * into p from public.nets_players x where x.challenge_id = p_challenge and x.user_id = me;
  raw_day := today - public.soccer_first_day(c) + 1;
  v_day := greatest(1, least(c.duration_days, raw_day));
  lesson := public.nets_lesson(v_day, c.duration_days);
  started := now() >= c.starts_at and raw_day >= 1;
  over := c.score_settled_at is not null or now() >= c.ends_at or raw_day > c.duration_days;
  select * into a from public.nets_allow(p_challenge, me, today);
  select o.id into open_over from public.nets_overs o
    where o.challenge_id = p_challenge and o.user_id = me and o.day = today and not o.done order by o.over_no desc limit 1;
  if open_over is not null then
    select * into pend from public.nets_balls b where b.over_id = open_over and b.outcome is null order by b.n desc limit 1;
  end if;
  can_play := p.user_id is not null and started and not over and (open_over is not null or a.overs_started < a.overs_total);
  select x.pos into v_rank from public.nets_positions(p_challenge) x where x.user_id = me;

  return jsonb_build_object(
    'day', today,
    'day_no', v_day,
    'days', c.duration_days,
    'lesson', lesson,
    'role', case when lesson = 'bowl' then 'bowl' else 'bat' end,
    'mult', case when lesson = 'super' then cfg.super_mult else 1 end,
    'training', g.training,
    'joined', p.user_id is not null,
    'started', started,
    'over', over,
    'counts', c.counts,
    'points', a.points,
    'overs_total', a.overs_total,
    'overs_started', a.overs_started,
    'overs_done', a.overs_done,
    'overs_free', cfg.overs_free,
    'overs_max', cfg.overs_max,
    'over_per', cfg.over_per,
    'next_over_at', a.next_over_at,
    'power', a.power,
    'steady', a.steady,
    'strength_pts', a.strength_pts,
    'cardio_pts', a.cardio_pts,
    'strength_power', cfg.strength_power,
    'cardio_steady', cfg.cardio_steady,
    'wicket_cost', cfg.wicket_cost,
    'bowl_base', cfg.bowl_base,
    'bowl_wicket', cfg.bowl_wicket,
    'current', case when open_over is not null then public.nets_over_json(open_over) end,
    'pending', case when pend.id is not null then jsonb_build_object('n', pend.n, 'kind', pend.kind, 'length', pend.length,
        'line', pend.line, 'bounce', pend.bounce, 'turn', pend.turn, 'mph', pend.mph, 'ms', pend.ms) end,
    'can_play', can_play,
    'today', (select coalesce(jsonb_agg(jsonb_build_object('over_no', o.over_no, 'role', o.role, 'runs', o.runs, 'wickets', o.wickets,
                'score', o.score, 'done', o.done) order by o.over_no), '[]'::jsonb)
              from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = me and o.day = today),
    'today_best', (select max(o.score) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = me and o.day = today and o.done),
    'days_played', (select coalesce(jsonb_agg(jsonb_build_object('day_no', z.day_no, 'best', z.best) order by z.day_no), '[]'::jsonb) from (
        select o.day_no, max(o.score) as best from public.nets_overs o
        where o.challenge_id = p_challenge and o.user_id = me and o.done group by o.day_no) z),
    'total', coalesce(p.total, 0),
    'sixes', coalesce(p.sixes, 0),
    'rank', v_rank,
    'players', (select count(*) from public.nets_players x where x.challenge_id = p_challenge),
    'prizes', g.prizes,
    'lesson_seen', exists (select 1 from public.nets_lessons_seen s where s.challenge_id = p_challenge and s.user_id = me
                             and s.day_no = v_day and s.closed_at is not null),
    'reason', public.nets_reason(p_challenge, me));
end;
$$;
revoke execute on function public.nets_state(uuid, int) from public, anon;
grant execute on function public.nets_state(uuid, int) to authenticated;

-- The lesson card was shown, or closed (Got it).
create or replace function public.note_nets_lesson(p_challenge uuid, p_day_no int, p_closed boolean default false)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge;
  if me is null or c.kind::text <> 'nets' or p_day_no is null or p_day_no < 1 or p_day_no > c.duration_days then
    return;
  end if;
  insert into public.nets_lessons_seen (challenge_id, user_id, day_no, lesson, closed_at)
    values (p_challenge, me, p_day_no, public.nets_lesson(p_day_no, c.duration_days), case when p_closed then now() end)
    on conflict (challenge_id, user_id, day_no) do update
      set closed_at = coalesce(public.nets_lessons_seen.closed_at, excluded.closed_at);
end;
$$;
revoke execute on function public.note_nets_lesson(uuid, int, boolean) from public, anon;
grant execute on function public.note_nets_lesson(uuid, int, boolean) to authenticated;


-- ── An over, a ball at a time ──

-- The caller's open over today, starting one if they have one left. Locks it.
create or replace function public.nets_open_over(p_challenge uuid, p_role text)
returns public.nets_overs
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  cfg public.nets_config%rowtype;
  a record;
  today date;
  day_no int;
  lesson text;
  why text;
  o public.nets_overs%rowtype;
begin
  if me is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found or c.kind::text <> 'nets' or not exists (select 1 from public.nets_games g where g.challenge_id = p_challenge) then
    raise exception 'That isn''t a Cricket Nets game.';
  end if;
  perform 1 from public.nets_players p where p.challenge_id = p_challenge and p.user_id = me for update;
  why := public.nets_reason(p_challenge, me);
  if why is not null then
    raise exception '%', why;
  end if;
  today := public.soccer_today(me);
  day_no := greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1));
  lesson := public.nets_lesson(day_no, c.duration_days);
  if (lesson = 'bowl') <> (p_role = 'bowl') then
    raise exception '%', case when lesson = 'bowl' then 'Today you bowl: pick a ball and your spot.' else 'Today you bat: face your over.' end;
  end if;
  select * into o from public.nets_overs x
    where x.challenge_id = p_challenge and x.user_id = me and x.day = today and not x.done
    order by x.over_no desc limit 1 for update;
  if o.id is not null then
    return o;
  end if;
  select * into a from public.nets_allow(p_challenge, me, today);
  if a.overs_started >= a.overs_total then
    raise exception '%', case when a.next_over_at is not null
      then 'That''s your overs for today. Another comes at ' || to_char(a.next_over_at, 'FM999,999') || ' Move points.'
      else 'That''s your overs for today. Back tomorrow.' end;
  end if;
  select * into cfg from public.nets_config where id = 1;
  insert into public.nets_overs (challenge_id, user_id, day, day_no, over_no, role, lesson, mult, wicket_cost, bowl_base, bowl_wicket, power, steady)
    values (p_challenge, me, today, day_no, a.overs_started + 1, p_role, lesson,
            case when lesson = 'super' then cfg.super_mult else 1 end, cfg.wicket_cost, cfg.bowl_base, cfg.bowl_wicket,
            a.power, a.steady)
    returning * into o;
  return o;
end;
$$;
revoke execute on function public.nets_open_over(uuid, text) from public, anon, authenticated;

-- After a ball: the over's runs, wickets and score; finished after 6.
create or replace function public.nets_after_ball(p_over bigint)
returns public.nets_overs
language plpgsql
security definer set search_path = public
as $$
declare
  o public.nets_overs%rowtype;
  v_runs int;
  v_w int;
  v_balls int;
  v_score int;
begin
  select * into o from public.nets_overs where id = p_over for update;
  select coalesce(sum(case when b.outcome in ('1', '2', '4', '6') then b.outcome::int else 0 end), 0)::int,
         count(*) filter (where b.outcome = 'W')::int,
         count(*) filter (where b.outcome is not null)::int
    into v_runs, v_w, v_balls
    from public.nets_balls b where b.over_id = p_over;
  v_score := case when o.role = 'bat' then greatest(0, v_runs - o.wicket_cost * v_w)
                  else greatest(0, o.bowl_base - v_runs) + o.bowl_wicket * v_w end * o.mult;
  update public.nets_overs set runs = v_runs, wickets = v_w, balls = v_balls, score = v_score,
      done = v_balls >= 6, finished_at = case when v_balls >= 6 then now() end
    where id = p_over returning * into o;
  if o.done then
    perform public.nets_refresh(o.challenge_id, o.user_id);
  end if;
  return o;
end;
$$;
revoke execute on function public.nets_after_ball(bigint) from public, anon, authenticated;

-- Batting: the next ball (the same one again if it hasn't been played).
create or replace function public.nets_ball(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  o public.nets_overs%rowtype;
  b public.nets_balls%rowtype;
  d jsonb;
  n int;
begin
  o := public.nets_open_over(p_challenge, 'bat');
  select * into b from public.nets_balls x where x.over_id = o.id and x.outcome is null order by x.n desc limit 1;
  if b.id is null then
    select coalesce(max(x.n), 0) + 1 into n from public.nets_balls x where x.over_id = o.id;
    d := public.nets_delivery(p_challenge, o.day_no, o.over_no, n, o.lesson);
    insert into public.nets_balls (over_id, challenge_id, user_id, n, kind, length, line, bounce, turn, mph, ms)
      values (o.id, p_challenge, o.user_id, n, d ->> 'kind', d ->> 'length', (d ->> 'line')::double precision,
              (d ->> 'bounce')::double precision, (d ->> 'turn')::double precision, (d ->> 'mph')::int, (d ->> 'ms')::int)
      returning * into b;
  end if;
  return jsonb_build_object('n', b.n, 'kind', b.kind, 'length', b.length, 'line', b.line, 'bounce', b.bounce, 'turn', b.turn,
    'mph', b.mph, 'ms', b.ms, 'over_no', o.over_no);
end;
$$;
revoke execute on function public.nets_ball(uuid) from public, anon;
grant execute on function public.nets_ball(uuid) to authenticated;

-- p_timing_ms: when you tapped against the ball reaching the bat (− early,
-- + late), null when you left it; p_miss: how far your tap was from the
-- ball (1 = the edge of the bat). Team Cricket's rules (0234).
create or replace function public.nets_shot(p_challenge uuid, p_timing_ms int, p_miss double precision)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  o public.nets_overs%rowtype;
  b public.nets_balls%rowtype;
  cfg public.nets_config%rowtype;
  t int;
  te int;
  seed text;
  res jsonb;
  out_ text;
  how text;
  msg text;
  names jsonb := '{"pulled":"pulled","flicked":"flicked off the pads","cut":"cut","driven":"driven through the covers","straight":"driven straight"}';
begin
  if me is null then
    raise exception 'not authorized';
  end if;
  select * into o from public.nets_overs x
    where x.challenge_id = p_challenge and x.user_id = me and x.day = public.soccer_today(me) and not x.done and x.role = 'bat'
    order by x.over_no desc limit 1 for update;
  if o.id is null then
    raise exception 'Bowl it first.';
  end if;
  select * into b from public.nets_balls x where x.over_id = o.id and x.outcome is null order by x.n desc limit 1 for update;
  if b.id is null then
    raise exception 'Bowl it first.';
  end if;
  select * into cfg from public.nets_config where id = 1;
  t := case when p_timing_ms is null then null else least(2000, greatest(-2000, p_timing_ms)) end;
  -- A steady eye (cardio Move points): your timing counts closer to the middle.
  te := case when t is null then null when o.steady then round(t * (1 - cfg.steady_pct / 100.0))::int else t end;
  seed := p_challenge::text || ':' || me || ':' || o.day || ':nets:' || o.over_no || ':' || b.n;
  res := public.cricket_shot_outcome(b.length, b.line, b.turn, te, p_miss, 0.5, case when o.power then 1.25 else 1 end,
    public.cricket_rand(seed || ':r1'), public.cricket_rand(seed || ':r2'));
  out_ := res ->> 'outcome';
  how := res ->> 'how';
  msg := case
    when how = 'bowled' then case when t is null then 'You left it, and it hit the stumps. Bowled!' else 'Played and missed, and it hit the stumps. Bowled!' end
    when how = 'left' then 'Left alone: outside the stumps. A good leave.'
    when how = 'beaten' then 'Played and missed: beaten.'
    when how = 'caught_behind' then 'An edge, and the keeper takes it. Caught behind.'
    when how = 'edge' then 'A thick edge runs down to third man for one.'
    when how = 'caught' then 'Didn''t quite get hold of it: straight to the fielder. Caught.'
    when out_ = '6' then 'Middled it: ' || (names ->> how) || ' for SIX!'
    when out_ = '4' then 'Middled it: ' || (names ->> how) || ' for FOUR!'
    when out_ = '2' then initcap(names ->> how) || ' for two.'
    else initcap(names ->> how) || ' for a single.' end;
  update public.nets_balls set timing_ms = t, miss = case when t is null then null else p_miss end, outcome = out_, how = how, played_at = now()
    where id = b.id;
  o := public.nets_after_ball(o.id);
  return jsonb_build_object('outcome', out_, 'how', how, 'runs', case when out_ = 'W' then 0 else out_::int end, 'message', msg,
    'timing', t, 'miss', p_miss, 'kind', b.kind, 'length', b.length, 'line', b.line, 'turn', b.turn,
    'power', o.power, 'steady', o.steady, 'over', public.nets_over_json(o.id));
end;
$$;
revoke execute on function public.nets_shot(uuid, int, double precision) from public, anon;
grant execute on function public.nets_shot(uuid, int, double precision) to authenticated;

-- Bowling day: your over at a bot, a ball at a time (team Cricket's
-- bowling, 0234, against a batter level with you).
create or replace function public.nets_bowl(p_challenge uuid, p_kind text, p_aim_line double precision, p_aim_length double precision, p_ring double precision)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
#variable_conflict use_variable
declare
  me uuid := auth.uid();
  o public.nets_overs%rowtype;
  n int;
  seed text;
  ring double precision;
  miss double precision;
  ang double precision;
  line double precision;
  bounce double precision;
  turn double precision := 0;
  prev record;
  res jsonb;
  out_ text;
  how text;
  len text;
  msg text;
  grade text;
  lens jsonb := '{"yorker":"a yorker","full":"full","good":"a good length","short":"short"}';
begin
  if p_kind is null or p_kind not in ('pace', 'spin', 'yorker') then
    raise exception 'Pick a ball: pace, spin or a yorker.';
  end if;
  o := public.nets_open_over(p_challenge, 'bowl');
  select coalesce(max(x.n), 0) + 1 into n from public.nets_balls x where x.over_id = o.id;
  seed := p_challenge::text || ':' || me || ':' || o.day || ':netsbowl:' || o.over_no || ':' || n;
  ring := least(1, greatest(0, coalesce(p_ring, 1)));
  miss := greatest(0, ring - 0.08) * 0.5;
  ang := public.cricket_rand(seed || ':ang') * 2 * pi();
  line := least(1.2, greatest(-1.2, coalesce(p_aim_line, 0))) + cos(ang) * miss * 1.4;
  bounce := greatest(0.02, least(0.7, coalesce(p_aim_length, 0.3)) + sin(ang) * miss * 0.4);
  if p_kind = 'spin' then
    turn := (case when public.cricket_rand(seed || ':way') < 0.5 then -1 else 1 end) * (0.15 + 0.2 * public.cricket_rand(seed || ':turn'));
  end if;
  select x.kind, x.length into prev from public.nets_balls x where x.over_id = o.id order by x.n desc limit 1;
  len := case when bounce < 0.09 then 'yorker' when bounce < 0.22 then 'full' when bounce < 0.4 then 'good' else 'short' end;
  res := public.cricket_delivery_outcome(p_kind, line, bounce, turn, 0.5, prev.kind = p_kind and prev.length = len, public.cricket_rand(seed || ':r'));
  out_ := res ->> 'outcome';
  how := res ->> 'how';
  grade := case when ring <= 0.08 then 'Right on your spot' when ring <= 0.25 then 'Close to your spot' else 'Missed your spot' end;
  msg := grade || ': ' || case when p_kind <> 'yorker' then p_kind || ', ' || (lens ->> len)
                               when len = 'yorker' then 'a yorker'
                               else 'a yorker that came out ' || (lens ->> len) end || case
    when abs(line + turn) <= 0.28 then ', on the stumps. '
    when line + turn < -0.28 and line + turn > -0.65 then ', just outside off. '
    when abs(line) > 0.95 then ', way too wide. '
    else ', wide of the stumps. ' end
    || case
      when how = 'bowled' then 'Through the gate: bowled!'
      when how = 'caught' then 'Found the edge: caught!'
      when out_ = '0' then 'Nothing to hit: a dot ball.'
      when out_ in ('4', '6') then case when prev.kind = p_kind and prev.length = len then 'They''d seen that one: mix it up.'
        when len = 'short' then 'Too short: pulled away.' when len = 'full' then 'Too full: driven.' else 'Put away.' end
      else 'Worked away for ' || case out_ when '1' then 'one.' else out_ || '.' end end;
  insert into public.nets_balls (over_id, challenge_id, user_id, n, kind, length, line, bounce, turn, mph, ms,
      aim_line, aim_length, ring, outcome, how, played_at)
    values (o.id, p_challenge, me, n, p_kind, len, round(line::numeric, 3), round(bounce::numeric, 3), round(turn::numeric, 3),
      case p_kind when 'spin' then 52 else 86 end, case p_kind when 'pace' then 640 when 'spin' then 960 else 620 end,
      p_aim_line, p_aim_length, ring, out_, how, now());
  o := public.nets_after_ball(o.id);
  return jsonb_build_object('outcome', out_, 'how', how, 'length', len, 'line', round(line::numeric, 3), 'bounce', round(bounce::numeric, 3),
    'turn', round(turn::numeric, 3), 'grade', grade, 'message', msg, 'over', public.nets_over_json(o.id));
end;
$$;
revoke execute on function public.nets_bowl(uuid, text, double precision, double precision, double precision) from public, anon;
grant execute on function public.nets_bowl(uuid, text, double precision, double precision, double precision) to authenticated;


-- ── The board ──

create or replace function public.nets_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.nets_games%rowtype;
  me_row public.nets_players%rowtype;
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
  v_over boolean;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.nets_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'nets' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_over := c.score_settled_at is not null or now() >= c.ends_at;
  v_status := case when v_over or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.nets_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.nets_positions(p_challenge);

  select * into me_row from public.nets_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.nets_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object(
      'pos', mine.pos, 'tied', coalesce(mine.tied, false), 'total', me_row.total, 'sixes', me_row.sixes,
      'overs', me_row.overs, 'best_over', me_row.best_over,
      'today', (select max(o.score) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = caller and o.day = today and o.done));
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.nets_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.nets_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.nets_positions(p_challenge)),
  base as (
    select p.user_id, p.total, p.sixes, p.overs, p.best_over, o.pos, o.idx, o.tied
    from public.nets_players p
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
      'country', public.country_of(pr.time_zone, pr.region),
      'total', b.total, 'sixes', b.sixes, 'overs', b.overs, 'best_over', b.best_over,
      'today', (select max(o.score) from public.nets_overs o where o.challenge_id = p_challenge and o.user_id = b.user_id and o.day = today and o.done),
      'is_me', b.user_id = caller,
      'is_friend', b.user_id <> caller and public.golf_are_friends(b.user_id, caller),
      'in_club', v_club is not null and exists (select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
    order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b join public.profiles pr on pr.id = b.user_id;

  if p_tab = 'top' and v_played > 25 and (mine.idx is null or mine.idx > 26) then
    select count(*) into v_more from public.nets_positions(p_challenge) o
      where o.idx > 25 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'total', x.total, 'sixes', x.sixes,
        'bones', coalesce(p.place_bones, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.nets_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.nets_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'six_bones', me_row.six_bones,
        'total', me_row.place_bones + me_row.six_bones);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null, 'training', g.training,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'sixes_total', (select coalesce(sum(p.sixes), 0) from public.nets_players p where p.challenge_id = p_challenge),
    'podium', v_podium, 'my_bones', v_mine_paid);
end;
$$;
revoke execute on function public.nets_board(uuid, text) from public, anon;
grant execute on function public.nets_board(uuid, text) to authenticated;


-- ── Paying it ──

create or replace function public.nets_pay(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
  g public.nets_games%rowtype;
  r record;
  v_total int;
  v_six int;
begin
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.nets_games where challenge_id = p_challenge for update;
  if g.challenge_id is null or g.paid_at is not null then
    return;
  end if;
  update public.nets_games set paid_at = now() where challenge_id = p_challenge;
  v_six := coalesce((g.prizes ->> 'six')::int, 0);

  with placed as (
    select x.user_id, x.pos, count(*) over (partition by x.pos) as n
    from public.nets_positions(p_challenge) x
  ),
  prize as (
    select z.user_id, z.pos,
      (select coalesce(sum(case when q <= 3 then coalesce((g.prizes -> 'places' ->> (q - 1))::int, 0)
                               when q <= 10 then coalesce((g.prizes ->> 'top10')::int, 0) else 0 end), 0)
       from generate_series(z.pos, z.pos + z.n::int - 1) q)::int / z.n as bones
    from placed z
  )
  update public.nets_players p set place = z.pos, place_bones = z.bones
    from prize z where p.challenge_id = p_challenge and p.user_id = z.user_id;
  update public.nets_players p set six_bones = p.sixes * v_six where p.challenge_id = p_challenge;

  for r in
    select p.* from public.nets_players p where p.challenge_id = p_challenge and p.overs > 0
  loop
    v_total := r.place_bones + r.six_bones;
    if v_total > 0 then
      update public.profiles x set bones_balance = x.bones_balance + v_total, bones_earned_total = x.bones_earned_total + v_total
        where x.id = r.user_id;
      insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, p_challenge, 'global_place', 0, 0, v_total);
    end if;
    perform public.nets_notify(p_challenge, r.user_id, c.name,
      'Cricket Nets is over: ' || case when r.place is null then to_char(r.total, 'FM999,999') || ' points'
                                       else '#' || r.place || ' with ' || to_char(r.total, 'FM999,999') || ' points' end
      || case when r.sixes > 0 then ' and ' || r.sixes || case when r.sixes = 1 then ' six' else ' sixes' end else '' end
      || case when v_total > 0 then '. You won ' || v_total || ' Bones.' else '.' end);
  end loop;
end;
$$;
revoke execute on function public.nets_pay(uuid) from public, anon, authenticated;


-- ── Admin → Overview → Games → Cricket Nets ──

-- Who tried it and plays now (by country too, for a Nets for India), the
-- overs and what happened in them, the lessons seen and closed, Training on
-- or off per game, and how many went on to a real match: a team Cricket
-- challenge they joined after their first over in the Nets.
create or replace function public.admin_nets_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.nets_config%rowtype;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into cfg from public.nets_config where id = 1;
  return jsonb_build_object(
    'games', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'training', g.training,
                'countries', c.audience_countries, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
                'players', (select count(*) from public.nets_players p where p.challenge_id = c.id),
                'played', (select count(*) from public.nets_players p where p.challenge_id = c.id and p.overs > 0),
                'live', now() >= c.starts_at and now() < c.ends_at and c.score_settled_at is null)
              order by c.starts_at desc), '[]'::jsonb)
              from public.nets_games g join public.challenges c on c.id = g.challenge_id),
    'players', (select count(*) from public.nets_players p join public.profiles pr on pr.id = p.user_id where not coalesce(pr.is_test, false)),
    'played_ever', (select count(*) from public.nets_players p join public.profiles pr on pr.id = p.user_id
                    where p.overs > 0 and not coalesce(pr.is_test, false)),
    'players_7d', (select count(distinct o.user_id) from public.nets_overs o where o.started_at > now() - interval '7 days'),
    'overs_7d', (select count(*) from public.nets_overs o where o.started_at > now() - interval '7 days' and o.done),
    'bowl_overs_7d', (select count(*) from public.nets_overs o where o.started_at > now() - interval '7 days' and o.done and o.role = 'bowl'),
    'move_overs_7d', (select count(*) from public.nets_overs o where o.started_at > now() - interval '7 days' and o.over_no > cfg.overs_free),
    'avg_over_runs_7d', (select round(avg(o.runs), 1) from public.nets_overs o where o.started_at > now() - interval '7 days' and o.done and o.role = 'bat'),
    'outcomes_7d', (select coalesce(jsonb_object_agg(z.outcome, z.n), '{}'::jsonb) from (
        select b.outcome, count(*) as n from public.nets_balls b where b.played_at > now() - interval '7 days' and b.outcome is not null group by 1) z),
    'left_7d', (select count(*) from public.nets_balls b where b.played_at > now() - interval '7 days' and b.how in ('left')),
    'by_country', (select coalesce(jsonb_object_agg(z.cc, z.n), '{}'::jsonb) from (
        select coalesce(public.country_of(pr.time_zone, pr.region), '??') as cc, count(*) as n
        from public.nets_players p join public.profiles pr on pr.id = p.user_id
        where p.overs > 0 and not coalesce(pr.is_test, false) group by 1) z),
    'lessons', (select coalesce(jsonb_object_agg(z.lesson, jsonb_build_object('seen', z.seen, 'closed', z.closed)), '{}'::jsonb) from (
        select s.lesson, count(*) as seen, count(s.closed_at) as closed from public.nets_lessons_seen s group by 1) z),
    'to_a_match', (select count(distinct p.user_id) from public.nets_players p
        join public.challenge_participants cp on cp.user_id = p.user_id
        join public.challenges cc on cc.id = cp.challenge_id and cc.kind::text = 'cricket'
        where p.overs > 0 and cc.created_at > (select min(o.started_at) from public.nets_overs o
                                               where o.challenge_id = p.challenge_id and o.user_id = p.user_id)),
    'prize_bones_all', (select coalesce(sum(p.place_bones + p.six_bones), 0) from public.nets_players p),
    'config', jsonb_build_object('overs_free', cfg.overs_free, 'over_per', cfg.over_per, 'overs_max', cfg.overs_max,
                                 'wicket_cost', cfg.wicket_cost, 'bowl_base', cfg.bowl_base, 'bowl_wicket', cfg.bowl_wicket,
                                 'super_mult', cfg.super_mult, 'strength_power', cfg.strength_power,
                                 'cardio_steady', cfg.cardio_steady, 'steady_pct', cfg.steady_pct, 'updated_at', cfg.updated_at));
end;
$$;
revoke execute on function public.admin_nets_overview() from public, anon;
grant execute on function public.admin_nets_overview() to authenticated;

-- Admin sets the numbers: a key left out keeps its value.
create or replace function public.admin_set_nets_config(p_config jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.nets_config set
      overs_free = coalesce((p_config ->> 'overs_free')::int, overs_free),
      over_per = coalesce((p_config ->> 'over_per')::int, over_per),
      overs_max = coalesce((p_config ->> 'overs_max')::int, overs_max),
      wicket_cost = coalesce((p_config ->> 'wicket_cost')::int, wicket_cost),
      bowl_base = coalesce((p_config ->> 'bowl_base')::int, bowl_base),
      bowl_wicket = coalesce((p_config ->> 'bowl_wicket')::int, bowl_wicket),
      super_mult = coalesce((p_config ->> 'super_mult')::int, super_mult),
      strength_power = coalesce((p_config ->> 'strength_power')::int, strength_power),
      cardio_steady = coalesce((p_config ->> 'cardio_steady')::int, cardio_steady),
      steady_pct = coalesce((p_config ->> 'steady_pct')::int, steady_pct),
      updated_at = now()
    where id = 1;
  return public.admin_nets_overview() -> 'config';
end;
$$;
revoke execute on function public.admin_set_nets_config(jsonb) from public, anon;
grant execute on function public.admin_set_nets_config(jsonb) to authenticated;


-- ── The shared definitions again, now with Cricket Nets ──

CREATE OR REPLACE FUNCTION public.move_counts_kind_ok(c challenges)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select c.kind::text in ('steps', 'streak', 'tag', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                          'derby', 'shootout', 'bout', 'titlebout',
                          'chess', 'slots', 'longshot', 'bullseye', 'houndopoly', 'doors', 'packs', 'roulette',
                          'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets')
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
  if p_kind::text not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'doors', 'packs', 'golf', 'derby', 'shootout', 'titlebout', 'slots', 'longshot', 'bullseye', 'football', 'bowling', 'ramproll', 'puttputt', 'breakaway', 'pinball', 'range', 'nets') then
    raise exception 'That kind of challenge can''t be global — pick Step Race, Daily Streak, Distance, Bingo, 75 Day, Journey, Accountability, Hound''opoly, Daily Doors, Pack Wars, Golf, the Home Run Derby, the Hound Shootout, the Title Bout, Paw Slots, Long Shot, Bullseye, Punt, Pass & Kick, Kennel Lanes, Ramp Roll, Putt-Putt, Breakaway, Hound Pinball, Hound Range or Cricket Nets.';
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

revoke execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) from public, anon;
grant execute on function public.publish_global_challenge(text, public.challenge_kind, int, timestamptz, timestamptz, int, text, numeric, int, text, text, text, int) to authenticated;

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
    -- Global's prizes come from pay_global_places (nets_pay).
    insert into public.activity_events (user_id, challenge_id, kind, score_points, xp_points, bones_points)
    select cp.user_id, p_challenge_id, 'nets_result',
      case when x.pos = 1 then 35 when x.pos = 2 then 25 when x.pos = 3 then 15 when x.pos is not null then 5 else 0 end,
      25,
      bones_trickle
    from public.challenge_participants cp
    left join public.nets_positions(p_challenge_id) x on x.user_id = cp.user_id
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
                 where o.challenge_id = j.challenge_id and o.user_id = j.user_id and o.started_at <= j.joined_at + interval '3 days');
$function$;

revoke execute on function public.auto_join_played(public.global_auto_joins) from public, anon, authenticated;

create or replace function public.auto_join_candidates(p_user uuid)
returns setof public.challenges
language sql
stable
security definer set search_path = public
as $$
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
      -- 0351: a Global for some countries offers itself only there.
      and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$$;

revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;
