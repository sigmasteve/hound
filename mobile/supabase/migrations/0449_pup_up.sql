-- 0449: Pup Up (Steve, Dec 2026, after his youngest daughter asked for "a
-- 2048-style game inside of Hound" that keeps the theme; the "Pup Up" row of
-- the design canvas, PU1-PU4, "Build all your recommendations. One exception
-- is I want to add pup up directly to people to test it before enabling it for
-- everyone"). Your hound's own sliding tile game, Bone Pile's cousin: always
-- open (not a challenge), from the Kennel, Today's Your hound row and a toy box
-- in the yard.
--
--   the board    16 cells. A swipe slides every tile; two of the same merge
--                into the next thing up your hound's ladder (Kibble, Treat,
--                Biscuit, Bone, Ball, Frisbee, Squeaky, Leash, Collar,
--                Doghouse, Golden Bone, Moon Hound) and score its points (2 to
--                its level). One tile drops after every swipe, from a seeded
--                generator, so everyone gets the same drops for the same
--                swipes. Every 40th drop is a squirrel: it blocks its square
--                until a merge next to it chases it off (+200), or leaves
--                after 25 swipes. Stuck is the end (no buying more moves).
--   tries        today's yard: one counted try free, +1 per 2,000 of today's
--                Move points, up to 3; your day is your best try. Each try's
--                seed is the day's and the try's, the same for everyone.
--                Free play any time, on a random seed, never counted.
--   the bag      today's Move points, never for sale, 5 of each a day: Rewind
--                per 500 strength (takes back the last swipe, Fetch or Swap),
--                Fetch per 1,000 cardio (your hound takes one tile away), Swap
--                per 2,000 (two tiles change places).
--   Golden Bone  the first Golden Bone in a counted try pays golden_bones (100)
--                once a day.
--   friends      who's on today's yard and their best, "You passed Sam" (a
--                push), Wave and Dare a friend; boards Today, Friends and
--                All-time (best try ever).
--   who plays    Admin's switch (pup_config.enabled, off to start) opens it to
--                everyone; before that, the people Admin adds (pup_testers)
--                and admins. 25 daily play Bones for the day's first try
--                (0414's, game 'pup').
--
-- The phone plays the board (src/pupUp/rules.ts) and sends its move log as it
-- goes (pup_save, so a try survives Hound closing) and at the end
-- (pup_finish); the server replays it from the seed with the same rules
-- (pup_replay): change them together. The log is [t_ms, 's', dir] a swipe
-- (0 up, 1 right, 2 down, 3 left), [t_ms, 'u'] a Rewind, [t_ms, 'f', cell] a
-- Fetch, [t_ms, 'w', a, b] a Swap; cells 0-15, row by row from the top left.
--
-- Run this once, after 0448, in the SQL Editor.

create table if not exists public.pup_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  free_tries int not null default 1 check (free_tries between 0 and 20),
  try_per int not null default 2000 check (try_per > 0),
  max_tries int not null default 3 check (max_tries between 1 and 20),
  squirrel_every int not null default 40 check (squirrel_every = 0 or squirrel_every between 10 and 1000),
  squirrel_stay int not null default 25 check (squirrel_stay between 1 and 1000),
  chase_pts int not null default 200 check (chase_pts between 0 and 100000),
  rewind_per int not null default 500 check (rewind_per > 0),
  fetch_per int not null default 1000 check (fetch_per > 0),
  swap_per int not null default 2000 check (swap_per > 0),
  max_each int not null default 5 check (max_each between 0 and 50),
  golden_bones int not null default 100 check (golden_bones between 0 and 10000),
  pushes boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.pup_config (id) values (true) on conflict (id) do nothing;
alter table public.pup_config enable row level security;
revoke all on public.pup_config from anon, authenticated;

-- People Admin lets in before it's open to everyone.
create table if not exists public.pup_testers (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now()
);
alter table public.pup_testers enable row level security;
revoke all on public.pup_testers from anon, authenticated;

create table if not exists public.pup_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  mode text not null check (mode in ('today', 'free')),
  try_no int,
  seed bigint not null,
  rules jsonb not null,
  moves jsonb not null default '[]'::jsonb,
  started_at timestamptz not null default now(),
  saved_at timestamptz,
  finished_at timestamptz,
  ended text check (ended is null or ended in ('over', 'quit', 'stale')),
  score int not null default 0,
  peak int not null default 1,
  swipes int not null default 0,
  chased int not null default 0,
  used jsonb not null default '{}'::jsonb,
  board int[],
  golden_bones int not null default 0
);
create index if not exists pup_runs_user_day on public.pup_runs (user_id, day);
create index if not exists pup_runs_day on public.pup_runs (day, mode, score desc);
create index if not exists pup_runs_started on public.pup_runs (started_at);
alter table public.pup_runs enable row level security;
revoke all on public.pup_runs from anon, authenticated;

create table if not exists public.pup_waves (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
alter table public.pup_waves enable row level security;
revoke all on public.pup_waves from anon, authenticated;

create table if not exists public.pup_dares (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  score int not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
alter table public.pup_dares enable row level security;
revoke all on public.pup_dares from anon, authenticated;

-- Pup Up's pushes join the Move board's (one a kind a person a day).
alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare'));

-- ── The rules (rules.ts's) ──

-- Slide the board (cells 1-16 here, 0-15 on the phone) one way: the new
-- board, the points the merges made and the cells (0-15) a merge landed on.
create or replace function public.pup_slide(p_board int[], p_dir int,
  out board int[], out gained int, out merged int[], out changed boolean)
language plpgsql
immutable
as $$
declare
  i int;
  k int;
  j int;
  w int;
  v int;
  last int;
  cell int;
  line int[];
  seg int[];
begin
  board := p_board;
  gained := 0;
  merged := '{}';
  for i in 0..3 loop
    line := case p_dir
      when 0 then array[i, i + 4, i + 8, i + 12]
      when 2 then array[i + 12, i + 8, i + 4, i]
      when 3 then array[4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 3]
      else array[4 * i + 3, 4 * i + 2, 4 * i + 1, 4 * i] end;
    seg := '{}';
    for k in 1..5 loop
      if k = 5 or p_board[line[k] + 1] = -1 then
        -- One part of the line, between the edge and the squirrel.
        w := 0;
        last := 0;
        foreach cell in array seg loop
          v := p_board[cell + 1];
          continue when v <= 0;
          if last = v and v < 12 then
            board[seg[w] + 1] := v + 1;
            gained := gained + (2 ^ (v + 1))::int;
            merged := merged || seg[w];
            last := 0;
          else
            w := w + 1;
            board[seg[w] + 1] := v;
            last := v;
          end if;
        end loop;
        for j in w + 1 .. coalesce(array_length(seg, 1), 0) loop
          board[seg[j] + 1] := 0;
        end loop;
        seg := '{}';
      else
        seg := seg || line[k];
      end if;
    end loop;
  end loop;
  changed := board is distinct from p_board;
end;
$$;
revoke execute on function public.pup_slide(int[], int) from public, anon, authenticated;

create or replace function public.pup_can_move(p_board int[])
returns boolean
language plpgsql
immutable
as $$
declare
  i int;
  v int;
begin
  for i in 0..15 loop
    v := p_board[i + 1];
    if v = 0 then return true; end if;
    continue when v <= 0 or v >= 12;
    if i % 4 < 3 and p_board[i + 2] = v then return true; end if;
    if i < 12 and p_board[i + 5] = v then return true; end if;
  end loop;
  return false;
end;
$$;
revoke execute on function public.pup_can_move(int[]) from public, anon, authenticated;

-- Replay a try's log from its seed (rules.ts's replay). Raises if any move
-- isn't one the rules allow, times go backwards, swipes come under 40 ms
-- apart, or the log runs longer than the try has been going.
create or replace function public.pup_replay(p_seed bigint, p_moves jsonb, p_rules jsonb, p_started timestamptz,
  out board int[], out score int, out peak int, out swipes int, out chased int,
  out n_rewind int, out n_fetch int, out n_swap int, out last_t int, out over boolean)
language plpgsql
stable
as $$
declare
  every int := coalesce((p_rules ->> 'squirrel_every')::int, 40);
  stay int := coalesce((p_rules ->> 'squirrel_stay')::int, 25);
  chase int := coalesce((p_rules ->> 'chase_pts')::int, 200);
  rng bigint := public.bone_seed(p_seed);
  drops int := 0;
  sq_age int := 0;
  hist bigint[] := '{}';
  snap_n int := 22;
  m jsonb;
  kind text;
  t int;
  last_swipe int := -1000000;
  sl record;
  empt int[];
  n int;
  at int;
  sq int;
  a int;
  b int;
  tmp int;
  k int;
  nb int[];
  wn int;
begin
  if jsonb_typeof(p_moves) is distinct from 'array' or jsonb_array_length(p_moves) > 20000 then
    raise exception 'That try doesn''t add up.';
  end if;
  board := array_fill(0, array[16]);
  score := 0; swipes := 0; chased := 0; n_rewind := 0; n_fetch := 0; n_swap := 0; last_t := 0;
  -- The first two drops.
  for k in 1..2 loop
    empt := array(select g - 1 from generate_series(1, 16) g where board[g] = 0 order by g);
    rng := public.bone_next(rng);
    board[empt[(rng % (17 - k))::int + 1] + 1] := case when (rng / 256) % 10 = 0 then 2 else 1 end;
    drops := drops + 1;
  end loop;
  peak := (select max(x) from unnest(board) x);
  for m in select e from jsonb_array_elements(p_moves) e loop
    if jsonb_typeof(m) <> 'array' or jsonb_array_length(m) < 2 then
      raise exception 'That try doesn''t add up.';
    end if;
    t := (m ->> 0)::int;
    kind := m ->> 1;
    if t is null or t < last_t then
      raise exception 'That try doesn''t add up.';
    end if;
    last_t := t;
    if kind = 's' then
      if t - last_swipe < 40 then
        raise exception 'That try doesn''t add up.';
      end if;
      last_swipe := t;
      select * into sl from public.pup_slide(board, (m ->> 2)::int);
      if (m ->> 2)::int not between 0 and 3 or not sl.changed then
        raise exception 'That try doesn''t add up.';
      end if;
      hist := hist || board::bigint[] || array[score, rng, drops, sq_age, chased, swipes]::bigint[];
      nb := sl.board;
      score := score + sl.gained;
      sq := array_position(nb, -1);
      if sq is not null then
        if exists (select 1 from unnest(sl.merged) mc
                   where (mc = sq - 2 and (sq - 1) % 4 > 0) or (mc = sq and (sq - 1) % 4 < 3)
                      or mc = sq - 5 or mc = sq + 3) then
          nb[sq] := 0;
          score := score + chase;
          chased := chased + 1;
        else
          sq_age := sq_age + 1;
          if sq_age >= stay then
            nb[sq] := 0;
          end if;
        end if;
      end if;
      swipes := swipes + 1;
      -- The drop.
      empt := array(select g - 1 from generate_series(1, 16) g where nb[g] = 0 order by g);
      n := coalesce(array_length(empt, 1), 0);
      if n > 0 then
        rng := public.bone_next(rng);
        at := empt[(rng % n)::int + 1];
        if every > 0 and drops % every = every - 1 and array_position(nb, -1) is null and n >= 4 then
          nb[at + 1] := -1;
          sq_age := 0;
        else
          nb[at + 1] := case when (rng / 256) % 10 = 0 then 2 else 1 end;
        end if;
        drops := drops + 1;
      end if;
      board := nb;
      peak := greatest(peak, (select max(x) from unnest(board) x));
    elsif kind = 'u' then
      wn := coalesce(array_length(hist, 1), 0) / snap_n;
      if wn = 0 then
        raise exception 'That try doesn''t add up.';
      end if;
      k := (wn - 1) * snap_n;
      board := hist[k + 1 : k + 16]::int[];
      score := hist[k + 17]; rng := hist[k + 18]; drops := hist[k + 19]; sq_age := hist[k + 20];
      chased := hist[k + 21]; swipes := hist[k + 22];
      hist := hist[1 : k];
      n_rewind := n_rewind + 1;
    elsif kind = 'f' then
      a := (m ->> 2)::int;
      if a is null or a not between 0 and 15 or board[a + 1] = 0 then
        raise exception 'That try doesn''t add up.';
      end if;
      hist := hist || board::bigint[] || array[score, rng, drops, sq_age, chased, swipes]::bigint[];
      if board[a + 1] = -1 then
        sq_age := 0;
      end if;
      board[a + 1] := 0;
      n_fetch := n_fetch + 1;
    elsif kind = 'w' then
      a := (m ->> 2)::int;
      b := (m ->> 3)::int;
      if a is null or b is null or a = b or a not between 0 and 15 or b not between 0 and 15
         or board[a + 1] <= 0 or board[b + 1] <= 0 then
        raise exception 'That try doesn''t add up.';
      end if;
      hist := hist || board::bigint[] || array[score, rng, drops, sq_age, chased, swipes]::bigint[];
      tmp := board[a + 1];
      board[a + 1] := board[b + 1];
      board[b + 1] := tmp;
      n_swap := n_swap + 1;
    else
      raise exception 'That try doesn''t add up.';
    end if;
    -- Rewinds reach back 10 (rules.ts's UNDO_DEPTH).
    if coalesce(array_length(hist, 1), 0) > 10 * snap_n then
      hist := hist[snap_n + 1 :];
    end if;
  end loop;
  if p_started is not null and last_t > (extract(epoch from now() - p_started) + 120) * 1000 then
    raise exception 'That try doesn''t add up.';
  end if;
  over := not public.pup_can_move(board);
end;
$$;
revoke execute on function public.pup_replay(bigint, jsonb, jsonb, timestamptz) from public, anon, authenticated;

-- ── Pieces ──

create or replace function public.pup_can_play(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.enabled from public.pup_config c where c.id), false)
      or exists (select 1 from public.pup_testers t where t.user_id = p_user)
      or coalesce((select p.is_admin from public.profiles p where p.id = p_user), false);
$$;
revoke execute on function public.pup_can_play(uuid) from public, anon, authenticated;

create or replace function public.pup_rules()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('squirrel_every', c.squirrel_every, 'squirrel_stay', c.squirrel_stay, 'chase_pts', c.chase_pts)
  from public.pup_config c where c.id;
$$;
revoke execute on function public.pup_rules() from public, anon, authenticated;

-- A counted try's seed: the day's and the try's, the same for everyone.
create or replace function public.pup_day_seed(p_day date, p_try int)
returns bigint
language sql
immutable
as $$
  select public.bone_seed(hashtext('pup' || p_day::text || ':' || p_try::text)::bigint);
$$;
revoke execute on function public.pup_day_seed(date, int) from public, anon, authenticated;

-- Counted tries today: allowed by Move points, and used.
create or replace function public.pup_tries(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.pup_config;
  pts int := (public.bone_points(p_user, p_day) ->> 'all')::int;
  allowed int;
  used int;
begin
  select * into c from public.pup_config where id;
  allowed := least(c.max_tries, c.free_tries + pts / c.try_per);
  used := (select count(*)::int from public.pup_runs r where r.user_id = p_user and r.day = p_day and r.mode = 'today');
  return jsonb_build_object('allowed', allowed, 'used', used, 'left', greatest(0, allowed - used),
    'need', case when allowed < c.max_tries then c.try_per * (pts / c.try_per + 1) - pts end,
    'max', c.max_tries);
end;
$$;
revoke execute on function public.pup_tries(uuid, date) from public, anon, authenticated;

create or replace function public.pup_earned(p_points jsonb)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'rewind', least(c.max_each, (p_points ->> 'strength')::int / c.rewind_per),
    'fetch', least(c.max_each, (p_points ->> 'cardio')::int / c.fetch_per),
    'swap', least(c.max_each, (p_points ->> 'all')::int / c.swap_per))
  from public.pup_config c where c.id;
$$;
revoke execute on function public.pup_earned(jsonb) from public, anon, authenticated;

-- What today's bag has left: earned less what the day's tries used, leaving
-- out one try when it's being checked.
create or replace function public.pup_bag(p_user uuid, p_day date, p_except bigint default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  earned jsonb := public.pup_earned(public.bone_points(p_user, p_day));
  out jsonb := '{}'::jsonb;
  k text;
  u int;
begin
  foreach k in array array['rewind', 'fetch', 'swap'] loop
    u := (select coalesce(sum((r.used ->> k)::int), 0)::int from public.pup_runs r
          where r.user_id = p_user and r.day = p_day and r.id is distinct from p_except);
    out := out || jsonb_build_object(k, greatest(0, (earned ->> k)::int - u));
  end loop;
  return out;
end;
$$;
revoke execute on function public.pup_bag(uuid, date, bigint) from public, anon, authenticated;

-- The next special-up to earn and the Move points to go.
create or replace function public.pup_next_up(p_points jsonb)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('kind', v.k, 'need', v.per * (v.measure / v.per + 1) - v.measure)
  from public.pup_config c,
       lateral (values ('rewind', 1, (p_points ->> 'strength')::int, c.rewind_per),
                       ('fetch', 2, (p_points ->> 'cardio')::int, c.fetch_per),
                       ('swap', 3, (p_points ->> 'all')::int, c.swap_per)) as v(k, o, measure, per)
  where c.id and v.measure / v.per < c.max_each
  order by v.per * (v.measure / v.per + 1) - v.measure, v.o
  limit 1;
$$;
revoke execute on function public.pup_next_up(jsonb) from public, anon, authenticated;

-- A person's best counted try on a day.
create or replace function public.pup_user_best(p_user uuid, p_day date)
returns table (score int, peak int)
language sql
stable
security definer set search_path = public
as $$
  select r.score, r.peak from public.pup_runs r
  where r.user_id = p_user and r.day = p_day and r.mode = 'today' and r.finished_at is not null
  order by r.score desc, r.peak desc limit 1;
$$;
revoke execute on function public.pup_user_best(uuid, date) from public, anon, authenticated;

create or replace function public.pup_day_bests(p_day date)
returns table (user_id uuid, score int, peak int, place int)
language sql
stable
security definer set search_path = public
as $$
  select b.user_id, b.score, b.peak, (row_number() over (order by b.score desc, b.peak desc, b.user_id))::int
  from (select distinct on (r.user_id) r.user_id, r.score, r.peak
        from public.pup_runs r
        where r.day = p_day and r.mode = 'today' and r.finished_at is not null and not public.is_test_account(r.user_id)
        order by r.user_id, r.score desc, r.peak desc) b;
$$;
revoke execute on function public.pup_day_bests(date) from public, anon, authenticated;

create or replace function public.pup_who(p_user uuid, p_me uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select public.bone_who(p_user, p_me);
$$;
revoke execute on function public.pup_who(uuid, uuid) from public, anon, authenticated;

-- Close a try: replay what it has, keep its score.
create or replace function public.pup_close_run(p_run bigint, p_moves jsonb, p_ended text, p_check_time boolean)
returns public.pup_runs
language plpgsql
security definer set search_path = public
as $$
declare
  r public.pup_runs;
  rp record;
  bag jsonb;
  golden int := 0;
begin
  select * into r from public.pup_runs where id = p_run for update;
  select * into rp from public.pup_replay(r.seed, p_moves, r.rules, case when p_check_time then r.started_at end);
  bag := public.pup_bag(r.user_id, r.day, r.id);
  if rp.n_rewind > (bag ->> 'rewind')::int or rp.n_fetch > (bag ->> 'fetch')::int or rp.n_swap > (bag ->> 'swap')::int then
    raise exception 'That''s more than your bag holds today.';
  end if;
  -- The day's first Golden Bone in a counted try pays.
  if r.mode = 'today' and rp.peak >= 11 and not exists (
       select 1 from public.pup_runs o where o.user_id = r.user_id and o.day = r.day and o.golden_bones > 0) then
    golden := coalesce((select c.golden_bones from public.pup_config c where c.id), 0);
    if golden > 0 then
      update public.profiles set bones_balance = bones_balance + golden where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'daily_play', 0, 0, golden);
    end if;
  end if;
  update public.pup_runs set moves = p_moves, finished_at = now(),
    ended = case when p_ended = 'stale' then 'stale' when rp.over then 'over' else 'quit' end,
    score = rp.score, peak = rp.peak, swipes = rp.swipes, chased = rp.chased, board = rp.board,
    used = jsonb_build_object('rewind', rp.n_rewind, 'fetch', rp.n_fetch, 'swap', rp.n_swap),
    golden_bones = golden
  where id = r.id
  returning * into r;
  return r;
end;
$$;
revoke execute on function public.pup_close_run(bigint, jsonb, text, boolean) from public, anon, authenticated;

-- Tries left open: one from an earlier day, or not saved for 12 hours, closes
-- with what it saved. A saved log that no longer adds up closes at 0.
create or replace function public.pup_close_stale(p_user uuid, p_day date)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  x record;
begin
  for x in select r.id, r.moves from public.pup_runs r
           where r.user_id = p_user and r.finished_at is null
             and (r.day < p_day or coalesce(r.saved_at, r.started_at) < now() - interval '12 hours') loop
    begin
      perform public.pup_close_run(x.id, x.moves, 'stale', false);
    exception when others then
      update public.pup_runs set finished_at = now(), ended = 'stale', score = 0 where id = x.id;
    end;
  end loop;
end;
$$;
revoke execute on function public.pup_close_stale(uuid, date) from public, anon, authenticated;

create or replace function public.pup_open_run(p_run bigint)
returns public.pup_runs
language plpgsql
stable
security definer set search_path = public
as $$
declare
  r public.pup_runs;
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into r from public.pup_runs where id = p_run;
  if r.id is null or r.user_id <> auth.uid() then
    raise exception 'That try isn''t yours.';
  end if;
  if r.finished_at is not null then
    raise exception 'That try is over.';
  end if;
  return r;
end;
$$;
revoke execute on function public.pup_open_run(bigint) from public, anon, authenticated;

-- ── For the app ──

create or replace function public.pup_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.pup_config;
  pts jsonb;
  can boolean := public.pup_can_play(me);
  o public.pup_runs;
begin
  select * into c from public.pup_config where id;
  if not can then
    return jsonb_build_object('enabled', false, 'can_play', false);
  end if;
  perform public.pup_close_stale(me, p_day);
  pts := public.bone_points(me, p_day);
  select * into o from public.pup_runs r where r.user_id = me and r.finished_at is null order by r.started_at desc limit 1;
  return jsonb_build_object(
    'enabled', true,
    'can_play', true,
    'for_everyone', c.enabled,
    'tester', exists (select 1 from public.pup_testers t where t.user_id = me),
    'tries', public.pup_tries(me, p_day),
    'my_best', (select jsonb_build_object('score', b.score, 'peak', b.peak) from public.pup_user_best(me, p_day) b),
    'my_place', (select b.place from public.pup_day_bests(p_day) b where b.user_id = me),
    'players', (select count(*)::int from public.pup_day_bests(p_day)),
    'top', coalesce((select jsonb_agg(public.pup_who(b.user_id, me) || jsonb_build_object('score', b.score, 'peak', b.peak, 'place', b.place)
                       order by b.place)
                     from public.pup_day_bests(p_day) b where b.place <= 10), '[]'::jsonb),
    -- You and your friends on today's yard, best first.
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.playing desc, f.name)
      from (
        select public.pup_who(u.id, me) || jsonb_build_object('score', b.score, 'peak', b.peak, 'playing', pl.playing) as j,
               b.score, pl.playing, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral public.pup_user_best(u.id, p_day) b on true
        cross join lateral (select exists (select 1 from public.pup_runs x where x.user_id = u.id and x.mode = 'today'
                              and x.finished_at is null and coalesce(x.saved_at, x.started_at) > now() - interval '10 minutes') as playing) pl
        where u.id = me or not public.is_test_account(u.id)
      ) f where f.score is not null or f.playing or (f.j ->> 'me')::boolean), '[]'::jsonb),
    'bag', public.pup_bag(me, p_day),
    'next', public.pup_next_up(pts),
    'points', pts,
    'golden_today', exists (select 1 from public.pup_runs r where r.user_id = me and r.day = p_day and r.golden_bones > 0),
    'config', jsonb_build_object('golden_bones', c.golden_bones, 'max_each', c.max_each, 'try_per', c.try_per,
      'rewind_per', c.rewind_per, 'fetch_per', c.fetch_per, 'swap_per', c.swap_per),
    'rules', public.pup_rules(),
    'open_run', case when o.id is not null then jsonb_build_object('id', o.id, 'mode', o.mode, 'try_no', o.try_no,
      'seed', o.seed, 'rules', o.rules, 'moves', o.moves) end);
end;
$$;
revoke execute on function public.pup_state(date) from public, anon;
grant execute on function public.pup_state(date) to authenticated;

-- Start a try ('today', counted) or free play. A try still open is closed
-- first with what it saved.
create or replace function public.pup_start(p_day date, p_mode text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  tries jsonb;
  v_try int;
  v_seed bigint;
  r public.pup_runs;
  x record;
begin
  if not public.pup_can_play(me) then
    raise exception 'Pup Up isn''t open yet.';
  end if;
  if p_mode is null or p_mode not in ('today', 'free') then
    raise exception 'Pick today''s yard or free play.';
  end if;
  for x in select o.id, o.moves from public.pup_runs o where o.user_id = me and o.finished_at is null loop
    begin
      perform public.pup_close_run(x.id, x.moves, 'quit', false);
    exception when others then
      update public.pup_runs set finished_at = now(), ended = 'quit', score = 0 where id = x.id;
    end;
  end loop;
  perform public.pup_close_stale(me, p_day);
  if p_mode = 'today' then
    tries := public.pup_tries(me, p_day);
    if (tries ->> 'left')::int <= 0 then
      raise exception 'No tries left today. Move points open more.';
    end if;
    v_try := (tries ->> 'used')::int + 1;
    v_seed := public.pup_day_seed(p_day, v_try);
  else
    v_seed := floor(random() * 2147483648)::bigint;
  end if;
  insert into public.pup_runs (user_id, day, mode, try_no, seed, rules)
    values (me, p_day, p_mode, v_try, v_seed, public.pup_rules())
    returning * into r;
  return jsonb_build_object('id', r.id, 'mode', r.mode, 'try_no', r.try_no, 'seed', r.seed, 'rules', r.rules, 'moves', '[]'::jsonb);
end;
$$;
revoke execute on function public.pup_start(date, text) from public, anon;
grant execute on function public.pup_start(date, text) to authenticated;

-- Keep a try's log as it goes (every few swipes and when Hound goes to the
-- background), so closing Hound doesn't lose it. Checked as it's kept.
create or replace function public.pup_save(p_run bigint, p_moves jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.pup_runs := public.pup_open_run(p_run);
  rp record;
begin
  select * into rp from public.pup_replay(r.seed, p_moves, r.rules, r.started_at);
  update public.pup_runs set moves = p_moves, saved_at = now(), score = rp.score, peak = rp.peak, swipes = rp.swipes
  where id = r.id;
  return jsonb_build_object('score', rp.score, 'peak', rp.peak);
end;
$$;
revoke execute on function public.pup_save(bigint, jsonb) from public, anon;
grant execute on function public.pup_save(bigint, jsonb) to authenticated;

-- The end of a try: no moves left, or you stopped. Gives the score, your day,
-- your place, friends you passed (each told, once a day), the friend just
-- ahead, the Golden Bone's Bones and the tries left.
create or replace function public.pup_finish(p_run bigint, p_moves jsonb, p_ended text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.pup_runs := public.pup_open_run(p_run);
  c public.pup_config;
  prev_best int;
  my_best int;
  v_passed jsonb := '[]'::jsonb;
  v_ahead jsonb;
  v_first boolean := false;
  f record;
begin
  select * into c from public.pup_config where id;
  prev_best := (select b.score from public.pup_user_best(r.user_id, r.day) b);
  r := public.pup_close_run(r.id, p_moves, coalesce(p_ended, 'quit'), true);
  my_best := (select b.score from public.pup_user_best(r.user_id, r.day) b);
  if r.golden_bones > 0 then
    v_first := not exists (select 1 from public.pup_runs o where o.day = r.day and o.golden_bones > 0 and o.id <> r.id
                           and not public.is_test_account(o.user_id));
  end if;
  if r.mode = 'today' then
    for f in
      select fid, b.score from public.bone_friend_ids(r.user_id) fid
      join lateral public.pup_user_best(fid, r.day) b on true
      where not public.is_test_account(fid) and b.score > 0 and b.score < my_best and (prev_best is null or prev_best <= b.score)
      order by b.score desc
    loop
      v_passed := v_passed || jsonb_build_array(jsonb_build_object('user_id', f.fid, 'name', public.bone_name(f.fid), 'score', f.score));
      if c.pushes then
        perform public.board_push(f.fid, 'pup_pass', public.golf_name(r.user_id) || ' passed you on Pup Up',
          to_char(my_best, 'FM999,999,990') || ' on today''s yard. Take it back?', jsonb_build_object('type', 'pup_up'));
      end if;
    end loop;
    select jsonb_build_object('user_id', fid, 'name', public.bone_name(fid), 'score', b.score)
      into v_ahead
      from public.bone_friend_ids(r.user_id) fid
      join lateral public.pup_user_best(fid, r.day) b on true
      where not public.is_test_account(fid) and b.score > coalesce(my_best, -1)
      order by b.score
      limit 1;
  end if;
  return jsonb_build_object(
    'score', r.score, 'peak', r.peak, 'swipes', r.swipes, 'chased', r.chased, 'ended', r.ended, 'mode', r.mode,
    'golden_bones', r.golden_bones, 'golden_first', v_first,
    'day_score', case when r.mode = 'today' then my_best end,
    'new_best', r.mode = 'today' and r.score > coalesce(prev_best, -1),
    'place', case when r.mode = 'today' then (select b.place from public.pup_day_bests(r.day) b where b.user_id = r.user_id) end,
    'players', (select count(*)::int from public.pup_day_bests(r.day)),
    'passed', v_passed,
    'ahead', v_ahead,
    'tries', public.pup_tries(r.user_id, r.day));
end;
$$;
revoke execute on function public.pup_finish(bigint, jsonb, text) from public, anon;
grant execute on function public.pup_finish(bigint, jsonb, text) to authenticated;

create or replace function public.pup_wave(p_to uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_to is null or p_to = me or not public.board_are_friends(me, p_to) then
    raise exception 'You can wave only at a friend.';
  end if;
  d := public.board_local_now(me)::date;
  insert into public.pup_waves (from_id, to_id, day) values (me, p_to, d) on conflict do nothing;
  if not found then
    return false;
  end if;
  if (select c.pushes from public.pup_config c where c.id) then
    perform public.board_push(p_to, 'pup_wave', public.golf_name(me) || ' waved as they passed you on Pup Up',
      'Take your place back on today''s yard.', jsonb_build_object('type', 'pup_up'));
  end if;
  return true;
end;
$$;
revoke execute on function public.pup_wave(uuid) from public, anon;
grant execute on function public.pup_wave(uuid) to authenticated;

-- Dare a friend to beat your score (at most your best in the last day):
-- once a pair a day. True when it went.
create or replace function public.pup_dare(p_to uuid, p_score int)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  best int;
  s int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_to is null or p_to = me or not public.board_are_friends(me, p_to) then
    raise exception 'You can dare only a friend.';
  end if;
  select max(r.score) into best from public.pup_runs r
    where r.user_id = me and r.finished_at is not null and r.finished_at > now() - interval '24 hours';
  if best is null then
    raise exception 'Finish a try first.';
  end if;
  s := least(greatest(coalesce(p_score, best), 0), best);
  d := public.board_local_now(me)::date;
  insert into public.pup_dares (from_id, to_id, day, score) values (me, p_to, d, s) on conflict do nothing;
  if not found then
    return false;
  end if;
  if (select c.pushes from public.pup_config c where c.id) then
    perform public.board_push(p_to, 'pup_dare', public.golf_name(me) || ' dared you: ' || to_char(s, 'FM999,999,990') || ' on Pup Up',
      'Can you beat it?', jsonb_build_object('type', 'pup_up'));
  end if;
  return true;
end;
$$;
revoke execute on function public.pup_dare(uuid, int) from public, anon;
grant execute on function public.pup_dare(uuid, int) to authenticated;

-- The boards: today's yard, you and your friends today, and each person's
-- best try ever.
create or replace function public.pup_board(p_day date, p_tab text default 'today')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  v_rows jsonb;
  v_me jsonb;
  v_count int;
begin
  if p_tab is null or p_tab not in ('today', 'friends', 'alltime') then
    raise exception 'Pick Today, Friends or All-time.';
  end if;
  with bests as (
    select distinct on (r.user_id) r.user_id, r.score, r.peak, r.day
    from public.pup_runs r
    where r.finished_at is not null and r.mode = 'today'
      and (p_tab = 'alltime' or r.day = p_day)
      and not public.is_test_account(r.user_id)
      and (p_tab <> 'friends' or r.user_id = me or public.board_are_friends(r.user_id, me))
    order by r.user_id, r.score desc, r.peak desc, r.day
  ),
  ranked as (
    select b.*, (row_number() over (order by b.score desc, b.peak desc, b.user_id))::int as place from bests b
  )
  select
    coalesce((select jsonb_agg(public.pup_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score,
                'peak', x.peak, 'day', x.day) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select public.pup_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score, 'peak', x.peak, 'day', x.day)
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me_row', v_me, 'players', v_count);
end;
$$;
revoke execute on function public.pup_board(date, text) from public, anon;
grant execute on function public.pup_board(date, text) to authenticated;

-- ── Daily play Bones (0414) for the day's first try ──

alter table public.daily_play_config add column if not exists pup_bones int not null default 25
  check (pup_bones between 0 and 1000);
alter table public.daily_play_bones drop constraint if exists daily_play_bones_game_check;
alter table public.daily_play_bones add constraint daily_play_bones_game_check check (game in ('fetch', 'bone', 'pup'));

create or replace function public.daily_play_pay(p_user uuid, p_game text, p_day date)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_play_config;
  amount int;
  got int;
begin
  select * into c from public.daily_play_config where id;
  if c.id is null or not c.enabled then
    return 0;
  end if;
  amount := case p_game when 'fetch' then c.fetch_bones when 'pup' then c.pup_bones else c.bone_bones end;
  if amount <= 0 then
    return 0;
  end if;
  if exists (select 1 from public.daily_play_bones d
              where d.user_id = p_user and d.game = p_game and d.paid_at > now() - interval '18 hours') then
    return 0;
  end if;
  insert into public.daily_play_bones (user_id, game, day, bones)
    values (p_user, p_game, p_day, amount)
    on conflict (user_id, game, day) do nothing;
  get diagnostics got = row_count;
  if got = 0 then
    return 0;
  end if;
  update public.profiles set bones_balance = bones_balance + amount where id = p_user;
  insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
    values (p_user, 'daily_play', 0, 0, amount);
  return amount;
end;
$$;
revoke execute on function public.daily_play_pay(uuid, text, date) from public, anon, authenticated;

create or replace function public.daily_play_on_pup_run()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    perform public.daily_play_pay(new.user_id, 'pup', new.day);
  exception when others then
    null;
  end;
  return null;
end;
$$;
revoke execute on function public.daily_play_on_pup_run() from public, anon, authenticated;

drop trigger if exists daily_play_pup on public.pup_runs;
create trigger daily_play_pup after insert on public.pup_runs
  for each row execute function public.daily_play_on_pup_run();

create or replace function public.my_daily_play_bones(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_play_config;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_play_config where id;
  return jsonb_build_object(
    'enabled', coalesce(c.enabled, false),
    'fetch', jsonb_build_object('bones', coalesce(c.fetch_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'fetch'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'bone', jsonb_build_object('bones', coalesce(c.bone_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'bone'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'pup', jsonb_build_object('bones', coalesce(c.pup_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'pup'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))));
end;
$$;
revoke execute on function public.my_daily_play_bones(date) from public, anon;
grant execute on function public.my_daily_play_bones(date) to authenticated;

-- ── Admin ──

-- Admin → Overview → Hound → Pup Up: the switch, the testers, the numbers.
create or replace function public.admin_pup_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.pup_config;
  today date := current_date;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.pup_config where id;
  return (
    with runs as (
      select r.* from public.pup_runs r where not public.is_test_account(r.user_id)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'free_tries', c.free_tries, 'try_per', c.try_per, 'max_tries', c.max_tries,
        'squirrel_every', c.squirrel_every, 'squirrel_stay', c.squirrel_stay, 'chase_pts', c.chase_pts,
        'rewind_per', c.rewind_per, 'fetch_per', c.fetch_per, 'swap_per', c.swap_per, 'max_each', c.max_each,
        'golden_bones', c.golden_bones, 'pushes', c.pushes,
        'daily_bones', (select d.pup_bones from public.daily_play_config d where d.id)),
      'testers', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', t.user_id, 'name', public.bone_name(t.user_id), 'added_at', t.added_at,
                 'tries', (select count(*) from public.pup_runs r where r.user_id = t.user_id),
                 'best', (select max(r.score) from public.pup_runs r where r.user_id = t.user_id and r.mode = 'today'),
                 'last_at', (select max(r.started_at) from public.pup_runs r where r.user_id = t.user_id))
               order by t.added_at desc)
        from public.pup_testers t), '[]'::jsonb),
      'players_today', (select count(distinct x.user_id) from runs x where x.day = today),
      'players_week', (select count(distinct x.user_id) from runs x where x.started_at >= since),
      'players_ever', (select count(distinct x.user_id) from runs x),
      'tries_today', (select count(*) from runs x where x.day = today and x.mode = 'today'),
      'free_7d', (select count(*) from runs x where x.started_at >= since and x.mode = 'free'),
      'swipes_7d', (select coalesce(sum(x.swipes), 0) from runs x where x.started_at >= since),
      'avg_score_today', (select coalesce(round(avg(x.score)), 0) from runs x where x.day = today and x.mode = 'today' and x.finished_at is not null),
      'best_score_today', (select coalesce(max(x.score), 0) from runs x where x.day = today and x.mode = 'today'),
      -- How far people get: each try's top tile, the last 7 days.
      'peaks_7d', coalesce((select jsonb_object_agg(q.peak::text, q.n)
                            from (select x.peak, count(*) as n from runs x where x.started_at >= since and x.finished_at is not null
                                  group by x.peak) q), '{}'::jsonb),
      'golden_7d', (select count(*) from runs x where x.started_at >= since and x.golden_bones > 0),
      'golden_bones_7d', (select coalesce(sum(x.golden_bones), 0) from runs x where x.started_at >= since),
      'chased_7d', (select coalesce(sum(x.chased), 0) from runs x where x.started_at >= since),
      'specials_7d', (select jsonb_build_object(
                        'rewind', coalesce(sum((x.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((x.used ->> 'fetch')::int), 0),
                        'swap', coalesce(sum((x.used ->> 'swap')::int), 0))
                      from runs x where x.started_at >= since),
      'came_back_7d', (select count(*) from (select x.user_id from runs x where x.started_at >= since
                         group by x.user_id having count(distinct x.day) >= 2) q),
      'waves_7d', (select count(*) from public.pup_waves w where w.created_at >= since and not public.is_test_account(w.from_id)),
      'dares_7d', (select count(*) from public.pup_dares d where d.created_at >= since and not public.is_test_account(d.from_id)),
      'pass_pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'pup_pass' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'pup_%' and l.sent_at >= since and l.opened_at is not null),
      'daily_bones_7d', (select coalesce(sum(d.bones), 0) from public.daily_play_bones d
                         where d.game = 'pup' and d.paid_at >= since and not public.is_test_account(d.user_id)))
  );
end;
$$;
revoke execute on function public.admin_pup_overview() from public, anon;
grant execute on function public.admin_pup_overview() to authenticated;

-- Any of the numbers, by name (others left as they are); daily_bones is the
-- daily play Bones for Pup Up.
create or replace function public.admin_set_pup_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.pup_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    free_tries = coalesce((p ->> 'free_tries')::int, free_tries),
    try_per = coalesce((p ->> 'try_per')::int, try_per),
    max_tries = coalesce((p ->> 'max_tries')::int, max_tries),
    squirrel_every = coalesce((p ->> 'squirrel_every')::int, squirrel_every),
    squirrel_stay = coalesce((p ->> 'squirrel_stay')::int, squirrel_stay),
    chase_pts = coalesce((p ->> 'chase_pts')::int, chase_pts),
    rewind_per = coalesce((p ->> 'rewind_per')::int, rewind_per),
    fetch_per = coalesce((p ->> 'fetch_per')::int, fetch_per),
    swap_per = coalesce((p ->> 'swap_per')::int, swap_per),
    max_each = coalesce((p ->> 'max_each')::int, max_each),
    golden_bones = coalesce((p ->> 'golden_bones')::int, golden_bones),
    pushes = coalesce((p ->> 'pushes')::boolean, pushes),
    updated_at = now()
  where id;
  if p ? 'daily_bones' then
    update public.daily_play_config set pup_bones = (p ->> 'daily_bones')::int, updated_at = now() where id;
  end if;
end;
$$;
revoke execute on function public.admin_set_pup_config(jsonb) from public, anon;
grant execute on function public.admin_set_pup_config(jsonb) to authenticated;

-- Let someone in to test it before it's open to everyone, or take them off.
create or replace function public.admin_set_pup_tester(p_user uuid, p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_user) then
    raise exception 'No one by that name.';
  end if;
  if p_on then
    insert into public.pup_testers (user_id, added_by) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from public.pup_testers where user_id = p_user;
  end if;
end;
$$;
revoke execute on function public.admin_set_pup_tester(uuid, boolean) from public, anon;
grant execute on function public.admin_set_pup_tester(uuid, boolean) to authenticated;


-- Today's Pup Up tile counts its taps like Bone Pile's (note_today_tap,
-- last from 0439, with 'pup_up' added).
create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless',
    'recording_seen', 'recording', 'fetch_trail', 'bone_pile',
    'games_hold', 'games_unpin', 'games_order',
    'ring_hold_steps', 'ring_hold_fasting', 'ring_hold_move',
    'ring_record', 'ring_recording', 'ring_reps', 'ring_log', 'ring_move',
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats',
    'section_open_hound', 'section_open_move', 'section_open_games',
    'section_close_hound', 'section_close_move', 'section_close_games',
    -- 0406: the Training card opens and closes too.
    'section_open_train', 'section_close_train',
    -- 0411: the Rivalry card.
    'section_open_rivalry', 'section_close_rivalry',
    -- 0439: the Pair streak card.
    'section_open_pair', 'section_close_pair',
    -- 0449: Pup Up's tile and the yard's toy box.
    'pup_up'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;
revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;
