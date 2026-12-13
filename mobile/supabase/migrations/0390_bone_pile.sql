-- 0390: Bone Pile (Steve, Dec 2026; mock-up's "Bone Pile in 3D" row, "build
-- it as drawn"). Your hound's own tile game, Fetch Trail's cousin: always
-- open (not a challenge), 3D on 1.3.0, shown while Admin's switch is on
-- (bone_config.enabled, off until turned on).
--
--   the pile     144 tiles stacked in a hound shape (doghouse, bone, paw:
--                bone_layout, the server's; the phone draws what it's sent).
--                Tap two free tiles with the same face to clear them. A tile
--                is free when nothing sits on it and its left or right
--                neighbour on its own layer is gone.
--   the deal     dealt by reverse play (bone_deal): from the full pile, two
--                free cells at a time get the same face and come off, so the
--                order they came off in solves it. Today's pile is the same
--                deal for everyone (seeded by the day); Free play is any
--                shape on a random seed and counts only for pack piles.
--   the score    each pair 100 × combo (1 + the matches in a row each within
--                3 s of the last, up to 5); a cleared pile +10 a second left.
--   special-ups  today's Move points fill the bag, never for sale: Sniff per
--                1,000, Dig per 2,000, Rewind per 500 strength, Fetch per
--                1,000 cardio, Zoomies per 10,000; 5 of each a day.
--   Golden Bones a shuffle and +30 s when stuck or out of time: 100, 150,
--                250, 375, 500 Bones, 5 a pile (as fetch_golden).
--   friends      who's on today's pile, the score to beat, friends' runs on
--                a strip (their match times), "You passed Sam!" with Wave,
--                Dare a friend, and Ask your pack for a Dig (one ask and one
--                gift a day each). Pushes through board_push (0359).
--   pack piles   each club's pairs this week (Mon-Sun, by the runs' days)
--                toward bone_config.pack_goal.
--
-- The phone plays the pile and sends its whole move log at each shuffle and
-- at the end; the server replays it against the deal (bone_replay) and
-- scores it. The log is [t_ms, kind, a, b]: 'm' a match (cells a, b, 0-based
-- indexes into the layout), 'f' a Fetch (the pair it cleared), 'u' a Rewind
-- (takes back the last m or f), 'h' a Sniff, 'z' Zoomies (+20 s). A Fetch's
-- pair scores like a match; a pair taken back doesn't score.
--
-- Run this once, after 0389, in the SQL Editor.

create table if not exists public.bone_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  time_s int not null default 360 check (time_s between 30 and 3600),
  combo_s int not null default 3 check (combo_s between 0 and 60),
  pair_pts int not null default 100 check (pair_pts between 0 and 100000),
  combo_cap int not null default 5 check (combo_cap between 1 and 50),
  sec_pts int not null default 10 check (sec_pts between 0 and 100000),
  sniff_per int not null default 1000 check (sniff_per > 0),
  dig_per int not null default 2000 check (dig_per > 0),
  rewind_per int not null default 500 check (rewind_per > 0),
  fetch_per int not null default 1000 check (fetch_per > 0),
  zoomies_at int not null default 10000 check (zoomies_at > 0),
  max_each int not null default 5 check (max_each between 0 and 50),
  zoomies_s int not null default 20 check (zoomies_s between 0 and 600),
  golden_prices int[] not null default '{100,150,250,375,500}',
  golden_s int not null default 30 check (golden_s between 0 and 600),
  pack_goal int not null default 1000 check (pack_goal > 0),
  pushes boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.bone_config (id) values (true) on conflict (id) do nothing;
alter table public.bone_config enable row level security;
revoke all on public.bone_config from anon, authenticated;

create table if not exists public.bone_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  mode text not null check (mode in ('today', 'free')),
  shape text not null,
  seed bigint not null,
  faces int[] not null,
  removed boolean[] not null,
  moves jsonb not null default '[]'::jsonb,
  checkpoint int not null default 0,
  shuffles int not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  cleared boolean not null default false,
  pairs int,
  score int,
  combo_best int,
  golden int not null default 0,
  golden_bones int not null default 0,
  used jsonb not null default '{}'::jsonb,
  base_s int not null,
  time_s int not null,
  rules jsonb not null default '{}'::jsonb,
  trace int[],
  gift_digs int not null default 0,
  gift_used int not null default 0,
  ended text check (ended is null or ended in ('cleared', 'time', 'quit'))
);
create index if not exists bone_runs_user_day on public.bone_runs (user_id, day);
create index if not exists bone_runs_day on public.bone_runs (day, mode, score desc);
create index if not exists bone_runs_started on public.bone_runs (started_at);
alter table public.bone_runs enable row level security;
revoke all on public.bone_runs from anon, authenticated;

create table if not exists public.bone_asks (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.bone_runs (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  given_by uuid references public.profiles (id) on delete set null,
  given_at timestamptz,
  given_day date
);
create unique index if not exists bone_asks_once on public.bone_asks (user_id, day);
create index if not exists bone_asks_given on public.bone_asks (given_by, given_day);
alter table public.bone_asks enable row level security;
revoke all on public.bone_asks from anon, authenticated;

create table if not exists public.bone_waves (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
alter table public.bone_waves enable row level security;
revoke all on public.bone_waves from anon, authenticated;

create table if not exists public.bone_dares (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  score int not null,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, day)
);
alter table public.bone_dares enable row level security;
revoke all on public.bone_dares from anon, authenticated;

-- Bone Pile's pushes join the Move board's (one a kind a person a day).
alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift'));

-- ── The pile ──

-- Each shape as a height map, 10 rows of 12: a digit is how many tiles
-- stand on that spot, so every upper tile sits on the one under it.
create or replace function public.bone_shape_map(p_shape text)
returns text[]
language sql
immutable
as $$
  select case p_shape
    when 'doghouse' then array[
      '.....33.....',
      '....3333....',
      '...233332...',
      '..23333332..',
      '.1222222221.',
      '.1223333221.',
      '.1232222321.',
      '.123....321.',
      '.122....221.',
      '.111....111.']
    when 'bone' then array[
      '.22......22.',
      '2332....2332',
      '2332....2332',
      '.2111111112.',
      '...222222...',
      '...222222...',
      '.2111111112.',
      '2332....2332',
      '2332....2332',
      '.22......22.']
    when 'paw' then array[
      '..22....22..',
      '.2332..2332.',
      '..22....22..',
      '............',
      '22..2222..22',
      '33.233332.33',
      '22.233332.22',
      '...233332...',
      '...233332...',
      '....2222....']
  end;
$$;
revoke execute on function public.bone_shape_map(text) from public, anon, authenticated;

-- The cells, [L, r, c], layer by layer, row by row: 144 of them. A cell's
-- index in this array is its index everywhere (faces, removed, the log).
create or replace function public.bone_layout(p_shape text)
returns jsonb
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  m text[] := public.bone_shape_map(p_shape);
  out jsonb := '[]'::jsonb;
  ch text;
begin
  if m is null then
    raise exception 'That pile shape doesn''t exist.';
  end if;
  for l in 0..5 loop
    for r in 0..9 loop
      for c in 0..11 loop
        ch := substr(m[r + 1], c + 1, 1);
        if ch ~ '^[0-9]$' and ch::int > l then
          out := out || jsonb_build_array(jsonb_build_array(l, r, c));
        end if;
      end loop;
    end loop;
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_layout(text) from public, anon, authenticated;

-- Each cell as one number, L × 120 + r × 12 + c: the one above is +120,
-- its neighbours ±1 (c 0 and 11 have none on that side).
create or replace function public.bone_keys(p_shape text)
returns int[]
language sql
immutable
security definer set search_path = public
as $$
  select array_agg(((e ->> 0)::int * 120 + (e ->> 1)::int * 12 + (e ->> 2)::int) order by o)
  from jsonb_array_elements(public.bone_layout(p_shape)) with ordinality as t(e, o);
$$;
revoke execute on function public.bone_keys(text) from public, anon, authenticated;

-- Which spots hold a tile now: occ[key + 1] is 1 or 0.
create or replace function public.bone_occ(p_keys int[], p_removed boolean[])
returns int[]
language plpgsql
immutable
as $$
declare
  occ int[] := array_fill(0, array[720]);
begin
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    if not coalesce(p_removed[i], false) then
      occ[p_keys[i] + 1] := 1;
    end if;
  end loop;
  return occ;
end;
$$;
revoke execute on function public.bone_occ(int[], boolean[]) from public, anon, authenticated;

-- Free: nothing on it, and its left or right neighbour gone.
create or replace function public.bone_free(p_occ int[], k int)
returns boolean
language sql
immutable
as $$
  select (k + 120 >= 720 or p_occ[k + 121] = 0)
     and (k % 12 = 0 or p_occ[k] = 0 or k % 12 = 11 or p_occ[k + 2] = 0);
$$;
revoke execute on function public.bone_free(int[], int) from public, anon, authenticated;

-- A seeded generator (an LCG mod 2^31), so a deal is the same every time.
create or replace function public.bone_seed(p bigint)
returns bigint
language sql
immutable
as $$
  select ((p % 2147483648) + 2147483648) % 2147483648;
$$;
revoke execute on function public.bone_seed(bigint) from public, anon, authenticated;

create or replace function public.bone_next(s bigint)
returns bigint
language sql
immutable
as $$
  select (s * 1103515245 + 12345) % 2147483648;
$$;
revoke execute on function public.bone_next(bigint) from public, anon, authenticated;

-- The deal, by reverse play: from the full pile, pick two free cells, give
-- them the next face (the 9 faces in a seeded order, round and round, so
-- each face gets 8 pairs), take them off; again until none are left. The
-- order they came off in (sol, 0-based pairs) solves the pile. Stuck (fewer
-- than 2 free) starts again on seed + 1.
create or replace function public.bone_deal_core(p_shape text, p_seed bigint, out faces int[], out sol int[])
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(p_shape);
  n int;
  s bigint;
  ord int[];
  occ int[];
  rem boolean[];
  fl int[];
  cnt int;
  a int;
  b int;
  j int;
  t int;
  ok boolean;
begin
  if keys is null then
    raise exception 'That pile shape doesn''t exist.';
  end if;
  n := array_length(keys, 1);
  for att in 0..19 loop
    s := public.bone_seed(coalesce(p_seed, 0) + att);
    ord := array[0, 1, 2, 3, 4, 5, 6, 7, 8];
    for i in reverse 9..2 loop
      s := public.bone_next(s);
      j := (s >> 16) % i + 1;
      t := ord[i]; ord[i] := ord[j]; ord[j] := t;
    end loop;
    occ := public.bone_occ(keys, null);
    rem := array_fill(false, array[n]);
    faces := array_fill(-1, array[n]);
    sol := '{}';
    ok := true;
    for p in 0 .. n / 2 - 1 loop
      fl := '{}';
      for i in 1..n loop
        if not rem[i] and public.bone_free(occ, keys[i]) then
          fl := fl || i;
        end if;
      end loop;
      cnt := coalesce(array_length(fl, 1), 0);
      if cnt < 2 then
        ok := false;
        exit;
      end if;
      s := public.bone_next(s);
      j := (s >> 16) % cnt + 1;
      a := fl[j];
      fl[j] := fl[cnt];
      s := public.bone_next(s);
      b := fl[(s >> 16) % (cnt - 1) + 1];
      faces[a] := ord[p % 9 + 1];
      faces[b] := ord[p % 9 + 1];
      rem[a] := true; rem[b] := true;
      occ[keys[a] + 1] := 0; occ[keys[b] + 1] := 0;
      sol := sol || (a - 1) || (b - 1);
    end loop;
    if ok then
      return;
    end if;
  end loop;
  raise exception 'Bone Pile couldn''t deal that pile.';
end;
$$;
revoke execute on function public.bone_deal_core(text, bigint) from public, anon, authenticated;

create or replace function public.bone_deal(p_shape text, p_seed bigint)
returns int[]
language sql
immutable
security definer set search_path = public
as $$
  select (public.bone_deal_core(p_shape, p_seed)).faces;
$$;
revoke execute on function public.bone_deal(text, bigint) from public, anon, authenticated;

-- The order the deal came off in: a solution (pairs of 0-based cells).
create or replace function public.bone_solution(p_shape text, p_seed bigint)
returns int[]
language sql
immutable
security definer set search_path = public
as $$
  select (public.bone_deal_core(p_shape, p_seed)).sol;
$$;
revoke execute on function public.bone_solution(text, bigint) from public, anon, authenticated;

-- A free pair with the same face, as [a, b] (1-based), or null.
create or replace function public.bone_free_pair(p_keys int[], p_faces int[], p_removed boolean[])
returns int[]
language plpgsql
immutable
as $$
declare
  occ int[] := public.bone_occ(p_keys, p_removed);
  seen int[] := array_fill(0, array[9]);
  f int;
begin
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    if not coalesce(p_removed[i], false) and public.bone_free(occ, p_keys[i]) then
      f := p_faces[i];
      if f between 0 and 8 then
        if seen[f + 1] > 0 then
          return array[seen[f + 1], i];
        end if;
        seen[f + 1] := i;
      end if;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.bone_free_pair(int[], int[], boolean[]) from public, anon, authenticated;

-- Shuffle the faces of the tiles left (a Dig or a Golden Bone), seeded, so
-- at least one free pair shows: up to 20 tries, then two free tiles are
-- made a pair by a swap. Taken tiles keep their faces.
create or replace function public.bone_reshuffle(p_shape text, p_faces int[], p_removed boolean[], p_seed bigint)
returns int[]
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(p_shape);
  idx int[] := '{}';
  g int[] := '{}';
  m int;
  s bigint;
  j int;
  t int;
  out int[];
  occ int[];
  fl int[] := '{}';
  a int;
  b int;
begin
  for i in 1 .. array_length(keys, 1) loop
    if not coalesce(p_removed[i], false) then
      idx := idx || i;
    end if;
  end loop;
  m := coalesce(array_length(idx, 1), 0);
  if m < 2 then
    return p_faces;
  end if;
  for att in 1..20 loop
    s := public.bone_seed(p_seed * 7919 + att);
    g := '{}';
    for i in 1..m loop
      g := g || p_faces[idx[i]];
    end loop;
    for i in reverse m..2 loop
      s := public.bone_next(s);
      j := (s >> 16) % i + 1;
      t := g[i]; g[i] := g[j]; g[j] := t;
    end loop;
    out := p_faces;
    for i in 1..m loop
      out[idx[i]] := g[i];
    end loop;
    if public.bone_free_pair(keys, out, p_removed) is not null then
      return out;
    end if;
  end loop;
  -- Make the first two free tiles a pair: the other tile with the first's
  -- face (faces come in pairs) swaps with the second.
  occ := public.bone_occ(keys, p_removed);
  for i in 1..m loop
    if public.bone_free(occ, keys[idx[i]]) then
      fl := fl || idx[i];
    end if;
  end loop;
  if coalesce(array_length(fl, 1), 0) < 2 then
    return out;
  end if;
  a := fl[1];
  b := fl[2];
  if out[a] = out[b] then
    return out;
  end if;
  for i in 1..m loop
    if idx[i] <> a and idx[i] <> b and out[idx[i]] = out[a] then
      t := out[idx[i]]; out[idx[i]] := out[b]; out[b] := t;
      return out;
    end if;
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_reshuffle(text, int[], boolean[], bigint) from public, anon, authenticated;

-- Today's shape (round the three) and seed: the same for everyone.
create or replace function public.bone_shape_of(p_day date)
returns text
language sql
immutable
as $$
  select (array['doghouse', 'bone', 'paw'])[(((p_day - date '2026-01-01') % 3) + 3) % 3 + 1];
$$;
revoke execute on function public.bone_shape_of(date) from public, anon, authenticated;

create or replace function public.bone_day_seed(p_day date)
returns bigint
language sql
immutable
as $$
  select hashtext('bone' || p_day::text)::bigint;
$$;
revoke execute on function public.bone_day_seed(date) from public, anon, authenticated;

-- ── Pieces ──

create or replace function public.bone_caller(p_day date)
returns uuid
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_day is null or abs(p_day - current_date) > 1 then
    raise exception 'That day doesn''t match today.';
  end if;
  return auth.uid();
end;
$$;
revoke execute on function public.bone_caller(date) from public, anon, authenticated;

create or replace function public.bone_name(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select coalesce(nullif(p.username, ''), nullif(p.name, '')) from public.profiles p where p.id = p_user), 'A hound');
$$;
revoke execute on function public.bone_name(uuid) from public, anon, authenticated;

-- A person on a board: who they are and how they look.
create or replace function public.bone_who(p_user uuid, p_me uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('user_id', p_user, 'name', public.bone_name(p_user),
    'initials', (select p.initials from public.profiles p where p.id = p_user),
    'icon_id', (select p.equipped_icon_id from public.profiles p where p.id = p_user),
    'me', p_user = p_me);
$$;
revoke execute on function public.bone_who(uuid, uuid) from public, anon, authenticated;

create or replace function public.bone_friend_ids(p_user uuid)
returns setof uuid
language sql
stable
security definer set search_path = public
as $$
  select case when f.requester_id = p_user then f.recipient_id else f.requester_id end
  from public.friendships f
  where f.status = 'accepted' and p_user in (f.requester_id, f.recipient_id);
$$;
revoke execute on function public.bone_friend_ids(uuid) from public, anon, authenticated;

-- Today's Move points: all of them, strength and cardio (fetch_gear's way).
create or replace function public.bone_points(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  pts int;
  strength int;
  cardio int;
begin
  pts := coalesce((select d.steps from public.daily_step_totals d where d.user_id = p_user and d.day = p_day), 0)
         + public.move_points_day(p_user, p_day);
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength, cardio
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  return jsonb_build_object('all', pts, 'strength', strength, 'cardio', cardio);
end;
$$;
revoke execute on function public.bone_points(uuid, date) from public, anon, authenticated;

create or replace function public.bone_earned(p_points jsonb)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'sniff', least(c.max_each, (p_points ->> 'all')::int / c.sniff_per),
    'dig', least(c.max_each, (p_points ->> 'all')::int / c.dig_per),
    'rewind', least(c.max_each, (p_points ->> 'strength')::int / c.rewind_per),
    'fetch', least(c.max_each, (p_points ->> 'cardio')::int / c.fetch_per),
    'zoomies', least(c.max_each, (p_points ->> 'all')::int / c.zoomies_at))
  from public.bone_config c where c.id;
$$;
revoke execute on function public.bone_earned(jsonb) from public, anon, authenticated;

-- What today's bag has left: earned less what the day's runs used (and the
-- Digs given to a friend), leaving out one run when it's being checked.
create or replace function public.bone_bag(p_user uuid, p_day date, p_except bigint default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  earned jsonb := public.bone_earned(public.bone_points(p_user, p_day));
  used jsonb;
  out jsonb := '{}'::jsonb;
  k text;
begin
  select jsonb_build_object(
      'sniff', coalesce(sum((r.used ->> 'sniff')::int), 0), 'dig', coalesce(sum((r.used ->> 'dig')::int), 0),
      'rewind', coalesce(sum((r.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((r.used ->> 'fetch')::int), 0),
      'zoomies', coalesce(sum((r.used ->> 'zoomies')::int), 0))
    into used
    from public.bone_runs r where r.user_id = p_user and r.day = p_day and r.id is distinct from p_except;
  used := used || jsonb_build_object('dig', (used ->> 'dig')::int
    + (select count(*)::int from public.bone_asks a where a.given_by = p_user and a.given_day = p_day));
  foreach k in array array['sniff', 'dig', 'rewind', 'fetch', 'zoomies'] loop
    out := out || jsonb_build_object(k, greatest(0, (earned ->> k)::int - (used ->> k)::int));
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_bag(uuid, date, bigint) from public, anon, authenticated;

-- The next special-up to earn and the Move points to go.
create or replace function public.bone_next_up(p_points jsonb)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('kind', v.k, 'need', v.per * (v.measure / v.per + 1) - v.measure)
  from public.bone_config c,
       lateral (values ('sniff', 1, (p_points ->> 'all')::int, c.sniff_per),
                       ('dig', 2, (p_points ->> 'all')::int, c.dig_per),
                       ('rewind', 3, (p_points ->> 'strength')::int, c.rewind_per),
                       ('fetch', 4, (p_points ->> 'cardio')::int, c.fetch_per),
                       ('zoomies', 5, (p_points ->> 'all')::int, c.zoomies_at)) as v(k, o, measure, per)
  where c.id and v.measure / v.per < c.max_each
  order by v.per * (v.measure / v.per + 1) - v.measure, v.o
  limit 1;
$$;
revoke execute on function public.bone_next_up(jsonb) from public, anon, authenticated;

-- Replay a run's move log: the moves up to the run's checkpoint (the last
-- shuffle) must be the ones already kept, and the rest are checked against
-- the pile as it stood then: a match or a Fetch only of two free tiles with
-- the same face, a Rewind only of a pair taken, times in order, matches at
-- least 150 ms apart. Gives the pile as it stands, the match times of the
-- pairs that count, the last move's time and the special-ups in it.
create or replace function public.bone_replay(r public.bone_runs, p_moves jsonb,
  out removed boolean[], out trace int[], out last_t int,
  out n_sniff int, out n_fetch int, out n_rewind int, out n_zoomies int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(r.shape);
  n int := array_length(keys, 1);
  cp int := coalesce(r.checkpoint, 0);
  nm int;
  occ int[];
  sa int[] := '{}';
  sb int[] := '{}';
  st int[] := '{}';
  top int := 0;
  mv jsonb;
  t int;
  kind text;
  a int;
  b int;
  last_mt int := -1000000;
begin
  begin
    if p_moves is null or jsonb_typeof(p_moves) <> 'array' then
      raise exception 'bad';
    end if;
    nm := jsonb_array_length(p_moves);
    if nm < cp or nm > 2000 then
      raise exception 'bad';
    end if;
    for i in 0 .. cp - 1 loop
      if (p_moves -> i) is distinct from (r.moves -> i) then
        raise exception 'bad';
      end if;
    end loop;
    removed := r.removed;
    occ := public.bone_occ(keys, removed);
    last_t := 0; n_sniff := 0; n_fetch := 0; n_rewind := 0; n_zoomies := 0;
    for i in 0 .. nm - 1 loop
      mv := p_moves -> i;
      if jsonb_typeof(mv) <> 'array' or jsonb_array_length(mv) < 2 then
        raise exception 'bad';
      end if;
      t := (mv ->> 0)::int;
      kind := mv ->> 1;
      if t is null or t < last_t then
        raise exception 'bad';
      end if;
      last_t := t;
      if kind in ('m', 'f') then
        a := (mv ->> 2)::int + 1;
        b := (mv ->> 3)::int + 1;
        if a is null or b is null or t - last_mt < 150 then
          raise exception 'bad';
        end if;
        last_mt := t;
        if i >= cp then
          if a = b or a < 1 or b < 1 or a > n or b > n or removed[a] or removed[b] or r.faces[a] <> r.faces[b]
             or not public.bone_free(occ, keys[a]) or not public.bone_free(occ, keys[b]) then
            raise exception 'bad';
          end if;
          removed[a] := true; removed[b] := true;
          occ[keys[a] + 1] := 0; occ[keys[b] + 1] := 0;
        end if;
        top := top + 1;
        sa[top] := a; sb[top] := b; st[top] := t;
        if kind = 'f' then
          n_fetch := n_fetch + 1;
        end if;
      elsif kind = 'u' then
        if top = 0 then
          raise exception 'bad';
        end if;
        if i >= cp then
          removed[sa[top]] := false; removed[sb[top]] := false;
          occ[keys[sa[top]] + 1] := 1; occ[keys[sb[top]] + 1] := 1;
        end if;
        top := top - 1;
        n_rewind := n_rewind + 1;
      elsif kind = 'h' then
        n_sniff := n_sniff + 1;
      elsif kind = 'z' then
        n_zoomies := n_zoomies + 1;
      else
        raise exception 'bad';
      end if;
    end loop;
  exception when others then
    raise exception 'That pile didn''t add up.';
  end;
  trace := coalesce(st[1:top], '{}');
end;
$$;
revoke execute on function public.bone_replay(public.bone_runs, jsonb) from public, anon, authenticated;

-- The score of the pairs that count, by the rules the run started with.
create or replace function public.bone_score(p_trace int[], p_rules jsonb, out score int, out combo_best int)
language plpgsql
immutable
as $$
declare
  combo int := 0;
  prev int;
  t int;
  win int := coalesce((p_rules ->> 'combo_s')::int, 3) * 1000;
  cap int := coalesce((p_rules ->> 'combo_cap')::int, 5);
  pts int := coalesce((p_rules ->> 'pair_pts')::int, 100);
begin
  score := 0;
  combo_best := 0;
  foreach t in array coalesce(p_trace, '{}') loop
    if prev is not null and t - prev <= win then
      combo := least(cap, combo + 1);
    else
      combo := 1;
    end if;
    prev := t;
    score := score + pts * combo;
    combo_best := greatest(combo_best, combo);
  end loop;
end;
$$;
revoke execute on function public.bone_score(int[], jsonb) from public, anon, authenticated;

-- The run's clock in ms: its start, its Golden Bones and the log's Zoomies.
create or replace function public.bone_limit_s(r public.bone_runs, p_zoomies int)
returns int
language sql
immutable
as $$
  select r.base_s + r.golden * coalesce((r.rules ->> 'golden_s')::int, 30)
         + coalesce(p_zoomies, 0) * coalesce((r.rules ->> 'zoomies_s')::int, 20);
$$;
revoke execute on function public.bone_limit_s(public.bone_runs, int) from public, anon, authenticated;

-- The log's times against the clock and against the time it really ran.
create or replace function public.bone_check_times(r public.bone_runs, p_last_t int, p_limit_s int)
returns void
language plpgsql
stable
as $$
begin
  if p_last_t > p_limit_s * 1000 + 1000
     or extract(epoch from (now() - r.started_at)) * 1000 < p_last_t - 2000 then
    raise exception 'That pile didn''t add up.';
  end if;
end;
$$;
revoke execute on function public.bone_check_times(public.bone_runs, int, int) from public, anon, authenticated;

-- The log's special-ups against what today's bag had for this run.
create or replace function public.bone_check_bag(r public.bone_runs, p_sniff int, p_fetch int, p_rewind int, p_zoomies int)
returns void
language plpgsql
stable
security definer set search_path = public
as $$
declare
  bag jsonb := public.bone_bag(r.user_id, r.day, r.id);
begin
  if p_sniff > (bag ->> 'sniff')::int or p_fetch > (bag ->> 'fetch')::int
     or p_rewind > (bag ->> 'rewind')::int or p_zoomies > (bag ->> 'zoomies')::int then
    raise exception 'That pile didn''t add up.';
  end if;
end;
$$;
revoke execute on function public.bone_check_bag(public.bone_runs, int, int, int, int) from public, anon, authenticated;

create or replace function public.bone_open_run(p_run bigint)
returns public.bone_runs
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs;
begin
  select * into r from public.bone_runs where id = p_run for update;
  if r.id is null or r.user_id is distinct from auth.uid() then
    raise exception 'That pile isn''t yours.';
  end if;
  if r.finished_at is not null then
    raise exception 'That pile is over.';
  end if;
  return r;
end;
$$;
revoke execute on function public.bone_open_run(bigint) from public, anon, authenticated;

-- A run left open ends as it stands, scored from the moves kept so far.
create or replace function public.bone_close_run(p_run bigint)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs;
  rp record;
  sc record;
  tr int[] := '{}';
begin
  select * into r from public.bone_runs where id = p_run and finished_at is null for update;
  if r.id is null then
    return;
  end if;
  begin
    select * into rp from public.bone_replay(r, r.moves);
    tr := rp.trace;
  exception when others then
    tr := '{}';
  end;
  select * into sc from public.bone_score(tr, r.rules);
  update public.bone_runs set finished_at = now(), ended = 'quit', cleared = false,
    pairs = coalesce(array_length(tr, 1), 0), score = sc.score, combo_best = sc.combo_best, trace = tr
  where id = r.id;
end;
$$;
revoke execute on function public.bone_close_run(bigint) from public, anon, authenticated;

-- Each person's best on a day's pile (Today's pile runs, finished).
create or replace function public.bone_user_best(p_user uuid, p_day date)
returns table (run_id bigint, score int, pairs int, cleared boolean, golden int, trace int[])
language sql
stable
security definer set search_path = public
as $$
  select r.id, r.score, r.pairs, r.cleared, r.golden, coalesce(r.trace, '{}')
  from public.bone_runs r
  where r.user_id = p_user and r.day = p_day and r.mode = 'today' and r.finished_at is not null
  order by r.score desc, r.pairs desc, r.finished_at
  limit 1;
$$;
revoke execute on function public.bone_user_best(uuid, date) from public, anon, authenticated;

-- Today's board: everyone's best on the day's pile, test accounts left out.
create or replace function public.bone_day_bests(p_day date)
returns table (user_id uuid, run_id bigint, score int, pairs int, cleared boolean, golden int, trace int[], place int)
language sql
stable
security definer set search_path = public
as $$
  select b.user_id, b.id, b.score, b.pairs, b.cleared, b.golden, b.trace,
         (row_number() over (order by b.score desc, b.pairs desc, b.user_id))::int
  from (
    select distinct on (r.user_id) r.user_id, r.id, r.score, r.pairs, r.cleared, r.golden, coalesce(r.trace, '{}') as trace
    from public.bone_runs r
    where r.day = p_day and r.mode = 'today' and r.finished_at is not null and not public.is_test_account(r.user_id)
    order by r.user_id, r.score desc, r.pairs desc, r.finished_at
  ) b;
$$;
revoke execute on function public.bone_day_bests(date) from public, anon, authenticated;

-- A club's pairs in the week from p_week (every member's runs, any mode),
-- or one person's.
create or replace function public.bone_pack_pairs(p_club uuid, p_week date, p_user uuid default null)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(r.pairs), 0)::int
  from public.bone_runs r
  join public.club_members m on m.user_id = r.user_id and m.club_id = p_club
  where r.day between p_week and p_week + 6 and r.finished_at is not null
    and (p_user is null or r.user_id = p_user)
    and (p_user is not null or not public.is_test_account(r.user_id));
$$;
revoke execute on function public.bone_pack_pairs(uuid, date, uuid) from public, anon, authenticated;

-- ── What the screen reads ──

create or replace function public.bone_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  ws date := date_trunc('week', p_day)::date;
  pts jsonb;
  x record;
begin
  select * into c from public.bone_config where id;
  for x in select r.id from public.bone_runs r
           where r.user_id = me and r.finished_at is null and r.started_at < now() - interval '30 minutes' loop
    perform public.bone_close_run(x.id);
  end loop;
  pts := public.bone_points(me, p_day);
  return jsonb_build_object(
    'enabled', c.enabled,
    'can_play', c.enabled,
    'today', jsonb_build_object(
      'shape', public.bone_shape_of(p_day),
      'my_best', (select jsonb_build_object('score', b.score, 'pairs', b.pairs, 'cleared', b.cleared, 'golden', b.golden)
                  from public.bone_user_best(me, p_day) b),
      'my_place', (select b.place from public.bone_day_bests(p_day) b where b.user_id = me),
      'players', (select count(*)::int from public.bone_day_bests(p_day)),
      'top', coalesce((select jsonb_agg(public.bone_who(b.user_id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                         'cleared', b.cleared, 'golden', b.golden) order by b.place)
                       from public.bone_day_bests(p_day) b where b.place <= 10), '[]'::jsonb)),
    -- You and your friends on today's pile, best first.
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.playing desc, f.name)
      from (
        select public.bone_who(u.id, me) || jsonb_build_object('score', b.score, 'pairs', b.pairs,
                 'cleared', coalesce(b.cleared, false), 'playing', pl.playing, 'trace', coalesce(to_jsonb(b.trace), '[]'::jsonb)) as j,
               b.score, pl.playing, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral public.bone_user_best(u.id, p_day) b on true
        cross join lateral (select exists (select 1 from public.bone_runs o where o.user_id = u.id and o.mode = 'today'
                              and o.finished_at is null and o.started_at > now() - interval '10 minutes') as playing) pl
        where u.id = me or not public.is_test_account(u.id)
      ) f), '[]'::jsonb),
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object('club_id', cl.id, 'name', cl.name, 'color', cl.color,
               'pairs', public.bone_pack_pairs(cl.id, ws), 'goal', c.pack_goal, 'mine', public.bone_pack_pairs(cl.id, ws, me))
             order by cl.name)
      from public.club_members m join public.clubs cl on cl.id = m.club_id
      where m.user_id = me and cl.removed_at is null), '[]'::jsonb),
    'bag', public.bone_bag(me, p_day),
    'next', public.bone_next_up(pts),
    'points', pts,
    'config', jsonb_build_object('time_s', c.time_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
      'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s, 'golden_prices', to_jsonb(c.golden_prices),
      'pack_goal', c.pack_goal, 'max_each', c.max_each),
    'ask_today', exists (select 1 from public.bone_asks a where a.user_id = me and a.day = p_day),
    'gift_today', exists (select 1 from public.bone_asks a where a.given_by = me and a.given_day = p_day),
    -- Friends stuck right now, for "give a Dig".
    'asks', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'name', public.bone_name(a.user_id), 'created_at', a.created_at)
             order by a.created_at desc)
      from public.bone_asks a join public.bone_runs r on r.id = a.run_id
      where a.given_by is null and a.created_at > now() - interval '24 hours' and r.finished_at is null
        and a.user_id <> me and public.board_are_friends(me, a.user_id)), '[]'::jsonb),
    'open_run', (select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null order by r.started_at desc limit 1));
end;
$$;
revoke execute on function public.bone_state(date) from public, anon;
grant execute on function public.bone_state(date) to authenticated;

-- ── A pile ──

create or replace function public.bone_start(p_day date, p_mode text, p_shape text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  v_shape text;
  v_seed bigint;
  v_faces int[];
  v_id bigint;
  x record;
begin
  select * into c from public.bone_config where id;
  if not c.enabled then
    raise exception 'Bone Pile is closed right now.';
  end if;
  if p_mode is null or p_mode not in ('today', 'free') then
    raise exception 'Pick today''s pile or free play.';
  end if;
  for x in select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null loop
    perform public.bone_close_run(x.id);
  end loop;
  if p_mode = 'today' then
    v_shape := public.bone_shape_of(p_day);
    v_seed := public.bone_day_seed(p_day);
  else
    if p_shape is not null and public.bone_shape_map(p_shape) is null then
      raise exception 'That pile shape doesn''t exist.';
    end if;
    v_shape := coalesce(p_shape, (array['doghouse', 'bone', 'paw'])[1 + floor(random() * 3)::int]);
    v_seed := floor(random() * 2147483647)::bigint;
  end if;
  v_faces := public.bone_deal(v_shape, v_seed);
  insert into public.bone_runs (user_id, day, mode, shape, seed, faces, removed, base_s, time_s, rules)
    values (me, p_day, p_mode, v_shape, v_seed, v_faces, array_fill(false, array[array_length(v_faces, 1)]), c.time_s, c.time_s,
            jsonb_build_object('time_s', c.time_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
              'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s))
    returning id into v_id;
  return jsonb_build_object('run', v_id, 'shape', v_shape, 'seed', v_seed, 'cells', public.bone_layout(v_shape),
    'faces', to_jsonb(v_faces), 'time_s', c.time_s, 'bag', public.bone_bag(me, p_day));
end;
$$;
revoke execute on function public.bone_start(date, text, text) from public, anon;
grant execute on function public.bone_start(date, text, text) to authenticated;

-- A Dig (from today's bag, or one a friend gave this pile) or a Golden Bone
-- (Bones, +30 s): the log so far is checked, then the tiles left shuffle.
create or replace function public.bone_shuffle(p_run bigint, p_moves jsonb, p_kind text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  prices int[] := (select c.golden_prices from public.bone_config c where c.id);
  rp record;
  bag jsonb;
  dig int := coalesce((r.used ->> 'dig')::int, 0);
  v_gift_used int := r.gift_used;
  v_golden int := r.golden;
  v_golden_bones int := r.golden_bones;
  price int;
  balance int;
  v_faces int[];
  v_time int;
begin
  if p_kind is null or p_kind not in ('dig', 'golden') then
    raise exception 'A Dig or a Golden Bone.';
  end if;
  select * into rp from public.bone_replay(r, p_moves);
  perform public.bone_check_times(r, rp.last_t, public.bone_limit_s(r, rp.n_zoomies));
  perform public.bone_check_bag(r, rp.n_sniff, rp.n_fetch, rp.n_rewind, rp.n_zoomies);
  if p_kind = 'dig' then
    if r.gift_digs > r.gift_used then
      v_gift_used := v_gift_used + 1;
    else
      bag := public.bone_bag(r.user_id, r.day, r.id);
      if dig >= (bag ->> 'dig')::int then
        raise exception 'No Digs left today.';
      end if;
      dig := dig + 1;
    end if;
  else
    if r.golden >= coalesce(array_length(prices, 1), 0) then
      raise exception 'No more Golden Bones this pile.';
    end if;
    price := prices[r.golden + 1];
    select p.bones_balance into balance from public.profiles p where p.id = r.user_id for update;
    if coalesce(balance, 0) < price then
      raise exception 'Not enough Bones.';
    end if;
    update public.profiles set bones_balance = bones_balance - price where id = r.user_id;
    balance := balance - price;
    v_golden := v_golden + 1;
    v_golden_bones := v_golden_bones + price;
  end if;
  v_faces := public.bone_reshuffle(r.shape, r.faces, rp.removed, r.seed * 1000 + r.shuffles + 1);
  r.golden := v_golden;
  v_time := public.bone_limit_s(r, rp.n_zoomies);
  update public.bone_runs set faces = v_faces, removed = rp.removed, moves = p_moves, checkpoint = jsonb_array_length(p_moves),
    shuffles = shuffles + 1, gift_used = v_gift_used, golden = v_golden, golden_bones = v_golden_bones,
    time_s = v_time,
    used = jsonb_build_object('sniff', rp.n_sniff, 'dig', dig, 'rewind', rp.n_rewind, 'fetch', rp.n_fetch, 'zoomies', rp.n_zoomies)
  where id = r.id;
  return jsonb_build_object('faces', to_jsonb(v_faces), 'removed', to_jsonb(rp.removed), 'time_s', v_time,
    'bag', public.bone_bag(r.user_id, r.day), 'bones', balance, 'golden', v_golden, 'price_next', prices[v_golden + 1]);
end;
$$;
revoke execute on function public.bone_shuffle(bigint, jsonb, text) from public, anon;
grant execute on function public.bone_shuffle(bigint, jsonb, text) to authenticated;

-- The pile ends: the whole log checked and scored. Friends passed on
-- today's pile are told (once a day each, through board_push).
create or replace function public.bone_finish(p_run bigint, p_moves jsonb, p_ended text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  c public.bone_config;
  rp record;
  sc record;
  v_limit int;
  v_pairs int;
  v_cleared boolean;
  v_left int;
  v_score int;
  v_ended text;
  prev_best int;
  my_best int;
  v_passed jsonb;
  v_ahead jsonb;
  ws date := date_trunc('week', r.day)::date;
  f record;
begin
  select * into c from public.bone_config where id;
  select * into rp from public.bone_replay(r, p_moves);
  v_limit := public.bone_limit_s(r, rp.n_zoomies);
  perform public.bone_check_times(r, rp.last_t, v_limit);
  perform public.bone_check_bag(r, rp.n_sniff, rp.n_fetch, rp.n_rewind, rp.n_zoomies);
  v_pairs := coalesce(array_length(rp.trace, 1), 0);
  v_cleared := not (false = any (rp.removed));
  v_ended := case when v_cleared then 'cleared' when p_ended in ('time', 'quit') then p_ended else 'quit' end;
  v_left := case when v_ended = 'time' then 0 else greatest(0, v_limit * 1000 - rp.last_t) / 1000 end;
  select * into sc from public.bone_score(rp.trace, r.rules);
  v_score := sc.score + case when v_cleared then coalesce((r.rules ->> 'sec_pts')::int, 10) * v_left else 0 end;
  select max(x.score) into prev_best from public.bone_runs x
    where x.user_id = r.user_id and x.day = r.day and x.mode = 'today' and x.finished_at is not null and x.id <> r.id;
  update public.bone_runs set finished_at = now(), removed = rp.removed, moves = p_moves, checkpoint = jsonb_array_length(p_moves),
    cleared = v_cleared, ended = v_ended, pairs = v_pairs, score = v_score, combo_best = sc.combo_best, trace = rp.trace,
    time_s = v_limit,
    used = jsonb_build_object('sniff', rp.n_sniff, 'dig', coalesce((r.used ->> 'dig')::int, 0), 'rewind', rp.n_rewind,
      'fetch', rp.n_fetch, 'zoomies', rp.n_zoomies)
  where id = r.id;
  my_best := (select b.score from public.bone_user_best(r.user_id, r.day) b);

  -- Friends whose best today this run just went past.
  v_passed := '[]'::jsonb;
  if r.mode = 'today' then
    for f in
      select fid, b.score from public.bone_friend_ids(r.user_id) fid
      join lateral public.bone_user_best(fid, r.day) b on true
      where not public.is_test_account(fid) and b.score < v_score and (prev_best is null or prev_best <= b.score)
      order by b.score desc
    loop
      v_passed := v_passed || jsonb_build_array(jsonb_build_object('user_id', f.fid, 'name', public.bone_name(f.fid)));
      if c.pushes then
        perform public.board_push(f.fid, 'bone_pass', public.golf_name(r.user_id) || ' passed you on Bone Pile',
          to_char(v_score, 'FM999,999,990') || ' on today''s pile. Take it back?', jsonb_build_object('type', 'bone_pile'));
      end if;
    end loop;
  end if;

  -- The friend just above your best today, to race.
  select jsonb_build_object('user_id', fid, 'name', public.bone_name(fid), 'score', b.score, 'trace', to_jsonb(b.trace))
    into v_ahead
    from public.bone_friend_ids(r.user_id) fid
    join lateral public.bone_user_best(fid, r.day) b on true
    where not public.is_test_account(fid) and b.score > coalesce(my_best, -1)
    order by b.score, b.pairs desc
    limit 1;

  return jsonb_build_object(
    'score', v_score, 'pairs', v_pairs, 'cleared', v_cleared, 'combo_best', sc.combo_best, 'time_left_s', v_left,
    'place', case when r.mode = 'today' then (select b.place from public.bone_day_bests(r.day) b where b.user_id = r.user_id) end,
    'players', (select count(*)::int from public.bone_day_bests(r.day)),
    'passed', v_passed,
    'ahead', v_ahead,
    'pack', coalesce((
      select jsonb_agg(jsonb_build_object('club_id', cl.id, 'name', cl.name, 'pairs', public.bone_pack_pairs(cl.id, ws),
               'goal', c.pack_goal, 'mine_added', v_pairs) order by cl.name)
      from public.club_members m join public.clubs cl on cl.id = m.club_id
      where m.user_id = r.user_id and cl.removed_at is null), '[]'::jsonb));
end;
$$;
revoke execute on function public.bone_finish(bigint, jsonb, text) from public, anon;
grant execute on function public.bone_finish(bigint, jsonb, text) to authenticated;

-- ── Friends ──

-- Wave at a friend you passed: once a pair a day. True when it went.
create or replace function public.bone_wave(p_to uuid)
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
  insert into public.bone_waves (from_id, to_id, day) values (me, p_to, d) on conflict do nothing;
  if not found then
    return false;
  end if;
  if (select c.pushes from public.bone_config c where c.id) then
    perform public.board_push(p_to, 'bone_wave', public.golf_name(me) || ' waved as they passed you on Bone Pile',
      'Take your place back on today''s pile.', jsonb_build_object('type', 'bone_pile'));
  end if;
  return true;
end;
$$;
revoke execute on function public.bone_wave(uuid) from public, anon;
grant execute on function public.bone_wave(uuid) to authenticated;

-- Dare a friend to beat your score (at most your best in the last day):
-- once a pair a day. True when it went.
create or replace function public.bone_dare(p_to uuid, p_score int)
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
  select max(r.score) into best from public.bone_runs r
    where r.user_id = me and r.finished_at is not null and r.finished_at > now() - interval '24 hours';
  if best is null then
    raise exception 'Finish a pile first.';
  end if;
  s := least(greatest(coalesce(p_score, best), 0), best);
  d := public.board_local_now(me)::date;
  insert into public.bone_dares (from_id, to_id, day, score) values (me, p_to, d, s) on conflict do nothing;
  if not found then
    return false;
  end if;
  if (select c.pushes from public.bone_config c where c.id) then
    perform public.board_push(p_to, 'bone_dare', public.golf_name(me) || ' dared you: ' || to_char(s, 'FM999,999,990') || ' on today''s pile',
      'Can you beat it?', jsonb_build_object('type', 'bone_pile'));
  end if;
  return true;
end;
$$;
revoke execute on function public.bone_dare(uuid, int) from public, anon;
grant execute on function public.bone_dare(uuid, int) to authenticated;

-- Stuck: ask your pack for a Dig, once a day. Returns the ask's id.
create or replace function public.bone_ask(p_run bigint)
returns bigint
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  v_id bigint;
  fid uuid;
begin
  if exists (select 1 from public.bone_asks a where a.user_id = r.user_id and a.day = r.day) then
    raise exception 'You''ve asked your pack today.';
  end if;
  insert into public.bone_asks (run_id, user_id, day) values (r.id, r.user_id, r.day) returning id into v_id;
  if (select c.pushes from public.bone_config c where c.id) then
    for fid in select public.bone_friend_ids(r.user_id) loop
      perform public.board_push(fid, 'bone_ask', public.golf_name(r.user_id) || ' is stuck on Bone Pile: give them a Dig?',
        'The first friend to tap gives them one of theirs.', jsonb_build_object('type', 'bone_pile', 'ask', v_id));
    end loop;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.bone_ask(bigint) from public, anon;
grant execute on function public.bone_ask(bigint) to authenticated;

-- Give a stuck friend one of your Digs: the first to tap, one gift a day.
create or replace function public.bone_give(p_ask bigint)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  a public.bone_asks;
  d date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into a from public.bone_asks where id = p_ask for update;
  if a.id is null then
    raise exception 'That ask has gone.';
  end if;
  if a.user_id = me then
    raise exception 'You can''t give yourself a Dig.';
  end if;
  if not public.board_are_friends(me, a.user_id) then
    raise exception 'Only their friends can give them a Dig.';
  end if;
  if a.given_by is not null then
    raise exception 'A friend already gave them a Dig.';
  end if;
  if (select r.finished_at from public.bone_runs r where r.id = a.run_id) is not null then
    raise exception 'They''ve finished that pile.';
  end if;
  d := public.board_local_now(me)::date;
  if exists (select 1 from public.bone_asks x where x.given_by = me and x.given_day = d) then
    raise exception 'You''ve given a Dig today.';
  end if;
  if (public.bone_bag(me, d) ->> 'dig')::int < 1 then
    raise exception 'No Digs left today.';
  end if;
  update public.bone_asks set given_by = me, given_at = now(), given_day = d where id = a.id;
  update public.bone_runs set gift_digs = gift_digs + 1 where id = a.run_id;
  if (select c.pushes from public.bone_config c where c.id) then
    perform public.board_push(a.user_id, 'bone_gift', public.golf_name(me) || ' gave you a Dig on Bone Pile',
      'Back to the pile!', jsonb_build_object('type', 'bone_pile'));
  end if;
  return true;
end;
$$;
revoke execute on function public.bone_give(bigint) from public, anon;
grant execute on function public.bone_give(bigint) to authenticated;

-- The asker's phone asks while the stuck card shows: has anyone given?
create or replace function public.bone_ask_state(p_ask bigint)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  a public.bone_asks;
begin
  select * into a from public.bone_asks where id = p_ask;
  if a.id is null or a.user_id is distinct from auth.uid() then
    raise exception 'That ask isn''t yours.';
  end if;
  return jsonb_build_object('given_by', case when a.given_by is null then null
    else jsonb_build_object('user_id', a.given_by, 'name', public.bone_name(a.given_by)) end);
end;
$$;
revoke execute on function public.bone_ask_state(bigint) from public, anon;
grant execute on function public.bone_ask_state(bigint) to authenticated;

-- ── Boards ──

-- Today (everyone's best on today's pile), Friends (you and your friends)
-- or All-time (each person's best Today's pile ever, with its day): the top
-- 25, your own row and how many are on it.
create or replace function public.bone_board(p_day date, p_tab text default 'today')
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
    select distinct on (r.user_id) r.user_id, r.score, r.pairs, r.cleared, r.golden, r.day
    from public.bone_runs r
    where r.finished_at is not null and r.mode = 'today' and r.score is not null
      and (p_tab = 'alltime' or r.day = p_day)
      and not public.is_test_account(r.user_id)
      and (p_tab <> 'friends' or r.user_id = me or public.board_are_friends(r.user_id, me))
    order by r.user_id, r.score desc, r.pairs desc, r.day
  ),
  ranked as (
    select b.*, (row_number() over (order by b.score desc, b.pairs desc, b.user_id))::int as place
    from bests b
  )
  select
    coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score,
                'pairs', x.pairs, 'cleared', x.cleared, 'golden', x.golden, 'day', x.day) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score, 'pairs', x.pairs,
              'cleared', x.cleared, 'golden', x.golden, 'day', x.day)
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me_row', v_me, 'players', v_count);
end;
$$;
revoke execute on function public.bone_board(date, text) from public, anon;
grant execute on function public.bone_board(date, text) to authenticated;

-- A club's pack pile this week, for the club's page (members only).
create or replace function public.bone_pack_state(p_club uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cl public.clubs;
  ws date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cl from public.clubs where id = p_club and removed_at is null;
  if cl.id is null or not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
    raise exception 'Only the club''s members can see its pile.';
  end if;
  ws := date_trunc('week', public.board_local_now(me)::date)::date;
  return jsonb_build_object(
    'name', cl.name,
    'pairs', public.bone_pack_pairs(p_club, ws),
    'goal', (select c.pack_goal from public.bone_config c where c.id),
    'week_start', ws,
    'members', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', x.name, 'pairs', x.pairs) order by x.pairs desc, x.name)
      from (select m.user_id, public.bone_name(m.user_id) as name, public.bone_pack_pairs(p_club, ws, m.user_id) as pairs
            from public.club_members m
            where m.club_id = p_club and (m.user_id = me or not public.is_test_account(m.user_id))) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.bone_pack_state(uuid) from public, anon;
grant execute on function public.bone_pack_state(uuid) to authenticated;

-- ── Admin ──

create or replace function public.admin_bone_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  today date := current_date;
  ws date := date_trunc('week', current_date)::date;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.bone_config where id;
  return (
    with runs as (
      select r.* from public.bone_runs r where not public.is_test_account(r.user_id)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'time_s', c.time_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts,
        'combo_cap', c.combo_cap, 'sec_pts', c.sec_pts, 'sniff_per', c.sniff_per, 'dig_per', c.dig_per, 'rewind_per', c.rewind_per,
        'fetch_per', c.fetch_per, 'zoomies_at', c.zoomies_at, 'max_each', c.max_each, 'zoomies_s', c.zoomies_s,
        'golden_prices', to_jsonb(c.golden_prices), 'golden_s', c.golden_s, 'pack_goal', c.pack_goal, 'pushes', c.pushes),
      'shape_today', public.bone_shape_of(today),
      'players_today', (select count(distinct x.user_id) from runs x where x.day = today),
      'players_week', (select count(distinct x.user_id) from runs x where x.day >= ws),
      'players_ever', (select count(distinct x.user_id) from runs x),
      'runs_today', (select count(*) from runs x where x.day = today and x.finished_at is not null),
      'cleared_today', (select count(*) from runs x where x.day = today and x.cleared),
      'free_runs_7d', (select count(*) from runs x where x.started_at >= since and x.mode = 'free'),
      'avg_score_today', (select coalesce(round(avg(x.score)), 0) from runs x where x.day = today and x.mode = 'today' and x.finished_at is not null),
      'best_score_today', (select coalesce(max(x.score), 0) from runs x where x.day = today and x.mode = 'today'),
      'pairs_week', (select coalesce(sum(x.pairs), 0) from runs x where x.day >= ws and x.finished_at is not null),
      'specials_7d', (select jsonb_build_object(
                        'sniff', coalesce(sum((x.used ->> 'sniff')::int), 0), 'dig', coalesce(sum((x.used ->> 'dig')::int), 0),
                        'rewind', coalesce(sum((x.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((x.used ->> 'fetch')::int), 0),
                        'zoomies', coalesce(sum((x.used ->> 'zoomies')::int), 0), 'gift_digs', coalesce(sum(x.gift_used), 0),
                        'people', count(distinct x.user_id) filter (where x.used <> '{}'::jsonb and x.used::text ~ '[1-9]'))
                      from runs x where x.started_at >= since),
      'golden_7d', (select coalesce(sum(x.golden), 0) from runs x where x.started_at >= since),
      'golden_people_7d', (select count(distinct x.user_id) from runs x where x.started_at >= since and x.golden > 0),
      'golden_bones_7d', (select coalesce(sum(x.golden_bones), 0) from runs x where x.started_at >= since),
      'asks_7d', (select count(*) from public.bone_asks a where a.created_at >= since and not public.is_test_account(a.user_id)),
      'gifts_7d', (select count(*) from public.bone_asks a where a.given_at >= since and not public.is_test_account(a.user_id)),
      'waves_7d', (select count(*) from public.bone_waves w where w.created_at >= since and not public.is_test_account(w.from_id)),
      'dares_7d', (select count(*) from public.bone_dares d where d.created_at >= since and not public.is_test_account(d.from_id)),
      'pass_pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'bone_pass' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'bone_%' and l.sent_at >= since and l.opened_at is not null),
      'packs_week', coalesce((
        select jsonb_agg(jsonb_build_object('club_id', p.club_id, 'name', p.name, 'pairs', p.pairs, 'cleared', p.pairs >= c.pack_goal)
               order by p.pairs desc)
        from (select m.club_id, cl.name, sum(x.pairs)::int as pairs
              from runs x join public.club_members m on m.user_id = x.user_id join public.clubs cl on cl.id = m.club_id
              where x.day between ws and ws + 6 and x.finished_at is not null and cl.removed_at is null
              group by m.club_id, cl.name having sum(x.pairs) > 0
              order by sum(x.pairs) desc limit 10) p), '[]'::jsonb),
      'packs_cleared_week', (select count(*) from (
        select m.club_id from runs x join public.club_members m on m.user_id = x.user_id
        where x.day between ws and ws + 6 and x.finished_at is not null
        group by m.club_id having sum(x.pairs) >= c.pack_goal) q))
  );
end;
$$;
revoke execute on function public.admin_bone_overview() from public, anon;
grant execute on function public.admin_bone_overview() to authenticated;

-- Change any of bone_config's settings: { "enabled": true, "time_s": 300, ... }.
create or replace function public.admin_set_bone_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  v numeric;
  cur public.bone_config;
  nw public.bone_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Nothing to change.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k in ('enabled', 'pushes') then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k = 'golden_prices' then
      if jsonb_typeof(p -> k) <> 'array' or jsonb_array_length(p -> k) > 10
         or exists (select 1 from jsonb_array_elements(p -> k) e
                    where jsonb_typeof(e) <> 'number' or e::text::numeric < 0 or e::text::numeric > 100000
                       or e::text::numeric <> floor(e::text::numeric)) then
        raise exception 'Golden Bone prices are up to 10 whole numbers of Bones.';
      end if;
    elsif k in ('time_s', 'combo_s', 'pair_pts', 'combo_cap', 'sec_pts', 'sniff_per', 'dig_per', 'rewind_per', 'fetch_per',
                'zoomies_at', 'max_each', 'zoomies_s', 'golden_s', 'pack_goal') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a whole number for %.', k; end if;
      v := (p ->> k)::numeric;
      if v <> floor(v) or v < 0 or v > 1000000 then raise exception 'Enter a whole number for %.', k; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cur from public.bone_config where id;
  nw := jsonb_populate_record(cur, p);
  update public.bone_config set
    enabled = nw.enabled, time_s = nw.time_s, combo_s = nw.combo_s, pair_pts = nw.pair_pts, combo_cap = nw.combo_cap,
    sec_pts = nw.sec_pts, sniff_per = nw.sniff_per, dig_per = nw.dig_per, rewind_per = nw.rewind_per, fetch_per = nw.fetch_per,
    zoomies_at = nw.zoomies_at, max_each = nw.max_each, zoomies_s = nw.zoomies_s, golden_prices = nw.golden_prices,
    golden_s = nw.golden_s, pack_goal = nw.pack_goal, pushes = nw.pushes, updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_bone_config(jsonb) from public, anon;
grant execute on function public.admin_set_bone_config(jsonb) to authenticated;

-- To undo: drop the bone_* functions above, admin_bone_overview and
-- admin_set_bone_config, put daily_push_log_kind_check back as 0372 left it,
-- then drop the tables bone_dares, bone_waves, bone_asks, bone_runs and
-- bone_config.


-- Today's row under Your day: the Kennel, Fetch Trail and Bone Pile, three
-- across in a row that scrolls (Steve, Dec 2026, option C of the "Today: the
-- Kennel, Fetch Trail and Bone Pile on one row" mock-up). A tap on Bone
-- Pile's tile counts with the others ('bone_pile').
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
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats'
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
