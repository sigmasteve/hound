-- 0494: the hound game's own level, the Valley level, and the XP it sends
-- Hound (Steve, Dec 2026, in the game's project: "As drawn: 5 XP times the
-- level"). Sending XP is off until Admin -> Hound Game -> Valley level turns
-- it on: until then nothing in Hound changes.
--
-- Valley points are progress, never score or time, and the server counts
-- them itself:
--   puzzle    a puzzle won for the first time        60  (from game.scores)
--   place     a new place reached                    30  (hg_valley_mark)
--   doghouse  a doghouse step                        30  (hg_valley_mark)
--   build     the first build on a spot              10  (hg_valley_mark)
--   keepsake  a keepsake                             10  (hg_valley_mark)
--   daily_win a puzzle's daily deal won, once a day  10  (from game.scores)
--   free_win  a Free play win                         5  (from game.scores)
-- keepsake, daily_win and free_win together stop at 40 a day (daily_cap);
-- place, doghouse and build together stop at 300 a day (marks_cap), so a
-- changed game can't claim every place at once. A marked id counts once ever
-- and must be on the list Admin keeps (game.valley_ids, kind and id; the
-- game's project sends them). All numbers are Admin's (game.valley_config).
--
-- The Valley level is Hound's curve over the points (level_for_xp: level L
-- at 10*L^2 + 20*L). Each Valley level reached sends Hound xp_per_level (5) x
-- the level in XP, once, straight onto profiles.xp_total with 25 Bones for
-- each Hound level crossed, as Hound's daily habits do (0100), so a Hound
-- level up behaves as usual (the hound fed, game levels opened, the push).
-- A level reached while sending is off is kept with 0 XP: switching on pays
-- the levels reached from then, never a lump for the past.
-- Wins already played count: 0494 counts them from game.scores as it runs.
--
--   hg_valley_mark(p_kind, p_id, p_day)  -> hg_valley(p_day)
--   hg_valley(p_day)  {level, points, level_at, next_at, today: {daily,
--                      daily_cap, marks, marks_cap}, xp_on, xp_per_level,
--                      xp_sent}
--   hg_hello(p_version) (0493) also returns valley (the same) and xp_to_next
--                      (Hound XP to the next Hound level).
--   hg_valley_xp_on() the switch, for Hound's level sheet.
--   Admin: admin_hg_valley_overview(), admin_hg_set_valley(...),
--          admin_hg_valley_set_id(p_id, p_kind, p_enabled).
--
-- Run this once, after 0493, in the SQL Editor.

create table if not exists game.valley_config (
  id boolean primary key default true check (id),
  xp_enabled boolean not null default false,
  xp_per_level int not null default 5 check (xp_per_level between 0 and 100),
  puzzle_pts int not null default 60,
  place_pts int not null default 30,
  doghouse_pts int not null default 30,
  build_pts int not null default 10,
  keepsake_pts int not null default 10,
  daily_win_pts int not null default 10,
  free_win_pts int not null default 5,
  daily_cap int not null default 40,
  marks_cap int not null default 300,
  updated_at timestamptz not null default now()
);
insert into game.valley_config (id) values (true) on conflict (id) do nothing;
alter table game.valley_config enable row level security;

create table if not exists game.valley_ids (
  id text not null check (id ~ '^[a-z0-9_-]{1,40}$'),
  kind text not null check (kind in ('place', 'doghouse', 'build', 'keepsake')),
  enabled boolean not null default true,
  primary key (kind, id)
);
alter table game.valley_ids enable row level security;
-- The game's ids as of Dec 2026 (its project's list; the park isn't one,
-- everyone starts there). New ones are added on Admin.
insert into game.valley_ids (kind, id)
select 'place', unnest(array['lake', 'landing'])
union all select 'doghouse', unnest(array['doghouse-2', 'doghouse-3'])
union all select 'build', unnest(array['park-gate', 'park-lawn', 'park-pond', 'park-trees', 'park-stream', 'lake-dock',
                                       'lake-shore', 'lake-cove', 'landing-shore', 'landing-pines'])
union all select 'keepsake', unnest(array['whistle', 'boot', 'boat', 'key', 'tin', 'glove', 'ball', 'spoon', 'photo', 'collar',
                                          'map', 'note', 'oar', 'float', 'compass', 'bottle', 'bell', 'cup', 'hat', 'medal',
                                          'rope', 'ticket', 'stone', 'log'])
on conflict (kind, id) do nothing;

create table if not exists game.valley_points (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('puzzle', 'place', 'doghouse', 'build', 'keepsake', 'daily_win', 'free_win')),
  ref text not null,
  day date not null,
  pts int not null check (pts >= 0),
  at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
create index if not exists valley_points_day on game.valley_points (user_id, day);
alter table game.valley_points enable row level security;

create table if not exists game.valley_levels (
  user_id uuid not null references public.profiles (id) on delete cascade,
  level int not null check (level >= 1),
  xp int not null default 0,
  at timestamptz not null default now(),
  primary key (user_id, level)
);
alter table game.valley_levels enable row level security;

create or replace function public.hg_valley_points(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(v.pts), 0)::int from game.valley_points v where v.user_id = p_user;
$$;
revoke execute on function public.hg_valley_points(uuid) from public, anon, authenticated;

-- New Valley levels: record them, and send Hound the XP while it's on.
create or replace function public.hg_valley_level_up(p_user uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
  lvl int := public.level_for_xp(public.hg_valley_points(p_user));
  had int;
  xp int := 0;
  old_xp int;
  crossed int;
begin
  select * into c from game.valley_config;
  select coalesce(max(v.level), 0) into had from game.valley_levels v where v.user_id = p_user;
  if lvl <= had then
    return 0;
  end if;
  insert into game.valley_levels (user_id, level, xp)
  select p_user, g, case when c.xp_enabled then c.xp_per_level * g else 0 end
  from generate_series(had + 1, lvl) g
  on conflict (user_id, level) do nothing;
  if c.xp_enabled then
    xp := (select coalesce(sum(c.xp_per_level * g), 0) from generate_series(had + 1, lvl) g)::int;
  end if;
  if xp > 0 then
    select p.xp_total into old_xp from public.profiles p where p.id = p_user for update;
    crossed := public.level_for_xp(coalesce(old_xp, 0) + xp) - public.level_for_xp(coalesce(old_xp, 0));
    update public.profiles p
       set xp_total = p.xp_total + xp,
           bones_balance = p.bones_balance + crossed * 25,
           bones_earned_total = p.bones_earned_total + crossed * 25
     where p.id = p_user;
  end if;
  return xp;
end;
$$;
revoke execute on function public.hg_valley_level_up(uuid) from public, anon, authenticated;

-- Count one thing, inside its day's cap. Returns the points counted.
create or replace function public.hg_valley_award(p_user uuid, p_kind text, p_ref text, p_day date)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
  pts int;
  room int := 2147483647;
  got int;
begin
  select * into c from game.valley_config;
  pts := case p_kind when 'puzzle' then c.puzzle_pts when 'place' then c.place_pts when 'doghouse' then c.doghouse_pts
                     when 'build' then c.build_pts when 'keepsake' then c.keepsake_pts
                     when 'daily_win' then c.daily_win_pts when 'free_win' then c.free_win_pts else 0 end;
  if p_kind in ('keepsake', 'daily_win', 'free_win') then
    room := c.daily_cap - (select coalesce(sum(v.pts), 0) from game.valley_points v
                           where v.user_id = p_user and v.day = p_day and v.kind in ('keepsake', 'daily_win', 'free_win'));
  elsif p_kind in ('place', 'doghouse', 'build') then
    room := c.marks_cap - (select coalesce(sum(v.pts), 0) from game.valley_points v
                           where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build'));
  end if;
  pts := greatest(0, least(pts, room));
  -- A keepsake or a mark past the cap isn't kept, so it can count another day.
  if pts = 0 and p_kind not in ('puzzle') then
    return 0;
  end if;
  insert into game.valley_points (user_id, kind, ref, day, pts) values (p_user, p_kind, p_ref, p_day, pts)
  on conflict (user_id, kind, ref) do nothing
  returning game.valley_points.pts into got;
  if got is null then
    return 0;
  end if;
  perform public.hg_valley_level_up(p_user);
  return got;
end;
$$;
revoke execute on function public.hg_valley_award(uuid, text, text, date) from public, anon, authenticated;

-- Wins, as hg_submit_score / hg_submit_free keep them.
create or replace function public.hg_valley_on_score()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not new.won then
    return new;
  end if;
  perform public.hg_valley_award(new.user_id, 'puzzle', new.level_id, new.day);
  if new.free then
    perform public.hg_valley_award(new.user_id, 'free_win', new.run_id::text, new.day);
  else
    perform public.hg_valley_award(new.user_id, 'daily_win', new.level_id || ':' || new.day, new.day);
  end if;
  return new;
end;
$$;
revoke execute on function public.hg_valley_on_score() from public, anon, authenticated;
drop trigger if exists hg_valley_on_score on game.scores;
create trigger hg_valley_on_score after insert on game.scores
  for each row execute function public.hg_valley_on_score();

create or replace function public.hg_valley_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with c as (select * from game.valley_config),
       p as (select public.hg_valley_points(p_user) as pts),
       l as (select public.level_for_xp(p.pts) as lvl from p)
  select jsonb_build_object(
    'level', l.lvl,
    'points', p.pts,
    'level_at', 10 * l.lvl * l.lvl + 20 * l.lvl,
    'next_at', 10 * (l.lvl + 1) * (l.lvl + 1) + 20 * (l.lvl + 1),
    'today', jsonb_build_object(
      'daily', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('keepsake', 'daily_win', 'free_win')),
      'daily_cap', c.daily_cap,
      'marks', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build')),
      'marks_cap', c.marks_cap),
    'xp_on', c.xp_enabled,
    'xp_per_level', c.xp_per_level,
    'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  from c, p, l;
$$;
revoke execute on function public.hg_valley_json(uuid, date) from public, anon, authenticated;

create or replace function public.hg_valley(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  return public.hg_valley_json(auth.uid(), public.hg_day(p_day));
end;
$$;
revoke execute on function public.hg_valley(date) from public, anon;
grant execute on function public.hg_valley(date) to authenticated;

create or replace function public.hg_valley_mark(p_kind text, p_id text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_id text := lower(trim(p_id));
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_kind is null or p_kind not in ('place', 'doghouse', 'build', 'keepsake')
     or not exists (select 1 from game.valley_ids i where i.kind = p_kind and i.id = v_id and i.enabled) then
    raise exception 'That isn''t on the list.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
  perform public.hg_valley_award(me, p_kind, v_id, d);
  return public.hg_valley_json(me, d);
end;
$$;
revoke execute on function public.hg_valley_mark(text, text, date) from public, anon;
grant execute on function public.hg_valley_mark(text, text, date) to authenticated;

create or replace function public.hg_valley_xp_on()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.xp_enabled from game.valley_config c), false);
$$;
revoke execute on function public.hg_valley_xp_on() from public, anon;
grant execute on function public.hg_valley_xp_on() to authenticated;

-- hg_hello (0493) with the Valley level and Hound XP to the next level.
create or replace function public.hg_hello(p_version text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_name text;
  v_made boolean;
  v_named boolean;
  v_xp int;
  v_level int;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  insert into game.players as g (user_id, version, made_here)
  select p.id, left(p_version, 40), p.created_at > now() - interval '1 hour' and p.last_active_at is null
  from public.profiles p where p.id = me
  on conflict (user_id) do update set last_at = now(), version = coalesce(excluded.version, g.version)
  returning g.made_here into v_made;
  select k.name into v_name from public.kennels k where k.user_id = me;
  v_xp := coalesce((select p.xp_total from public.profiles p where p.id = me), 0);
  v_level := public.level_for_xp(v_xp);
  v_named := exists (select 1 from public.hound_intros i where i.user_id = me and i.named_at is not null);
  return jsonb_build_object(
    'made_here', coalesce(v_made, false),
    'hound', coalesce(v_name, 'Scout'),
    'ask_name', coalesce(v_name, 'Scout') = 'Scout' and not v_named,
    'hound_level', v_level,
    'rank', public.hg_rank(v_level),
    'xp_to_next', (10 * (v_level + 1) * (v_level + 1) + 20 * (v_level + 1)) - v_xp,
    'valley', public.hg_valley_json(me, (now() at time zone 'utc')::date));
end;
$$;
revoke execute on function public.hg_hello(text) from public, anon;
grant execute on function public.hg_hello(text) to authenticated;

-- Wins already played: puzzles won and daily wins, inside each day's cap.
-- Sending is off now, so their levels are kept with 0 XP.
do $$
declare
  s record;
begin
  for s in select * from game.scores where won order by at, id loop
    perform public.hg_valley_award(s.user_id, 'puzzle', s.level_id, s.day);
    if s.free then
      perform public.hg_valley_award(s.user_id, 'free_win', s.run_id::text, s.day);
    else
      perform public.hg_valley_award(s.user_id, 'daily_win', s.level_id || ':' || s.day, s.day);
    end if;
  end loop;
end;
$$;

-- ── Admin ──

create or replace function public.admin_hg_valley_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         lv as (select v.user_id, max(v.level) as level from game.valley_levels v join real r on r.id = v.user_id group by v.user_id)
    select to_jsonb(c) - 'id' - 'updated_at' || jsonb_build_object(
      'players_with_level', (select count(*) from lv),
      'top_level', (select coalesce(max(lv.level), 0) from lv),
      'avg_level', (select round(coalesce(avg(lv.level), 0), 1) from lv),
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id),
      'xp_sent_7d', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id
                     where v.at > now() - interval '7 days'),
      'people_sent_7d', (select count(distinct v.user_id) from game.valley_levels v join real r on r.id = v.user_id
                         where v.xp > 0 and v.at > now() - interval '7 days'),
      'points_7d', (select coalesce(jsonb_object_agg(k.kind, k.pts), '{}'::jsonb)
                    from (select v.kind, sum(v.pts) as pts from game.valley_points v join real r on r.id = v.user_id
                          where v.at > now() - interval '7 days' group by v.kind) k),
      'ids', (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'id', i.id, 'enabled', i.enabled) order by i.kind, i.id), '[]'::jsonb)
              from game.valley_ids i))
    from game.valley_config c);
end;
$$;
revoke execute on function public.admin_hg_valley_overview() from public, anon;
grant execute on function public.admin_hg_valley_overview() to authenticated;

-- p_numbers: any of puzzle_pts, place_pts, doghouse_pts, build_pts,
-- keepsake_pts, daily_win_pts, free_win_pts, daily_cap, marks_cap.
create or replace function public.admin_hg_set_valley(p_xp_enabled boolean, p_xp_per_level int, p_numbers jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  n jsonb := coalesce(p_numbers, '{}'::jsonb);
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_xp_per_level is not null and p_xp_per_level not between 0 and 100 then
    raise exception 'XP a level is 0 to 100.';
  end if;
  update game.valley_config set
    xp_enabled = coalesce(p_xp_enabled, xp_enabled),
    xp_per_level = coalesce(p_xp_per_level, xp_per_level),
    puzzle_pts = greatest(0, coalesce((n ->> 'puzzle_pts')::int, puzzle_pts)),
    place_pts = greatest(0, coalesce((n ->> 'place_pts')::int, place_pts)),
    doghouse_pts = greatest(0, coalesce((n ->> 'doghouse_pts')::int, doghouse_pts)),
    build_pts = greatest(0, coalesce((n ->> 'build_pts')::int, build_pts)),
    keepsake_pts = greatest(0, coalesce((n ->> 'keepsake_pts')::int, keepsake_pts)),
    daily_win_pts = greatest(0, coalesce((n ->> 'daily_win_pts')::int, daily_win_pts)),
    free_win_pts = greatest(0, coalesce((n ->> 'free_win_pts')::int, free_win_pts)),
    daily_cap = greatest(0, coalesce((n ->> 'daily_cap')::int, daily_cap)),
    marks_cap = greatest(0, coalesce((n ->> 'marks_cap')::int, marks_cap)),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_hg_set_valley(boolean, int, jsonb) from public, anon;
grant execute on function public.admin_hg_set_valley(boolean, int, jsonb) to authenticated;

create or replace function public.admin_hg_valley_set_id(p_id text, p_kind text, p_enabled boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_id is null or p_id !~ '^[a-z0-9_-]{1,40}$' or p_kind not in ('place', 'doghouse', 'build', 'keepsake') then
    raise exception 'An id is a-z, 0-9, - or _, and the kind place, doghouse, build or keepsake.';
  end if;
  insert into game.valley_ids (id, kind, enabled) values (p_id, p_kind, coalesce(p_enabled, true))
  on conflict (kind, id) do update set enabled = excluded.enabled;
end;
$$;
revoke execute on function public.admin_hg_valley_set_id(text, text, boolean) from public, anon;
grant execute on function public.admin_hg_valley_set_id(text, text, boolean) to authenticated;
