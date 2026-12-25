-- 0499: the Valley level gets a curve of its own, and battle puzzles pay
-- battle points (the game's project, Dec 2026; Steve agreed the numbers in
-- its chat). Hound's own levels (level_for_xp) don't change.
--
-- The curve (curve 2). Valley level L is reached at
--   old(L) = 10*L^2 + 20*L                         up to level 5 (350 points)
--   350 + 2 * (old(L) - 350)                       from level 6
-- so level 6 is 610, 10 is 2,050, 15 is 4,750, 20 is 8,450
-- (hg_valley_at, hg_valley_level_for).
--
-- Nobody loses a level: each player's points P as this runs give a lift of
-- greatest(0, P - 350), kept apart from points earned (game.valley_lift, no
-- row is 0), so an app that hasn't updated reads the same points. The level
-- is points + lift on the new curve, which is the level each player had.
-- Levels already in game.valley_levels stay, and no XP is sent for the
-- change. The lift is worked out once (valley_config.lifted_at).
--
-- Battle points. A puzzle can be a battle (game.levels.battle, Admin's
-- Puzzles; digs is one). A won round of a battle puzzle, today's or Free
-- play, pays battle_pts (15) while the day's battle points are under
-- battle_cap (60), then battle_after (1) a round; less than battle_after left
-- under the cap still pays battle_after. That replaces the round's daily_win
-- or free_win and sits outside daily_cap's 40. One 'battle' row a run id. A
-- battle puzzle's first win ever still pays puzzle (60).
--
-- Levels reached with battle points: battle_xp (on) sends Hound XP for them
-- like any level. Off, a level that points + lift less every battle point
-- don't reach is kept but held (valley_levels.by_battle), sending nothing
-- until the other points reach it (paid then, if sending is on), or until
-- battle_xp is switched back on.
--
-- hg_valley, hg_valley_mark and hg_hello's valley add: curve (2), lift,
-- today.battle and battle {pts, cap, after, ids}; level, level_at and
-- next_at are the new curve's, against points + lift; points is as before.
--
-- Run this once, after 0498, in the SQL Editor.

alter table game.levels add column if not exists battle boolean not null default false;
update game.levels set battle = true where id = 'digs';

alter table game.valley_config add column if not exists battle_pts int not null default 15;
alter table game.valley_config add column if not exists battle_cap int not null default 60;
alter table game.valley_config add column if not exists battle_after int not null default 1;
alter table game.valley_config add column if not exists battle_xp boolean not null default true;
alter table game.valley_config add column if not exists lifted_at timestamptz;

alter table game.valley_points drop constraint if exists valley_points_kind_check;
alter table game.valley_points add constraint valley_points_kind_check
  check (kind in ('puzzle', 'place', 'doghouse', 'build', 'keepsake', 'daily_win', 'free_win', 'battle'));

alter table game.valley_levels add column if not exists by_battle boolean not null default false;

create table if not exists game.valley_lift (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  lift int not null check (lift > 0),
  at timestamptz not null default now()
);
alter table game.valley_lift enable row level security;

-- Where Valley level L starts on curve 2.
create or replace function public.hg_valley_at(p_level int)
returns int
language sql
immutable
as $$
  select case when p_level <= 5 then 10 * p_level * p_level + 20 * p_level
              else 350 + 2 * (10 * p_level * p_level + 20 * p_level - 350) end;
$$;
revoke execute on function public.hg_valley_at(int) from public, anon, authenticated;

create or replace function public.hg_valley_level_for(p_pts int)
returns int
language plpgsql
immutable
as $$
declare
  lvl int := 0;
begin
  while public.hg_valley_at(lvl + 1) <= p_pts loop
    lvl := lvl + 1;
  end loop;
  return lvl;
end;
$$;
revoke execute on function public.hg_valley_level_for(int) from public, anon, authenticated;

create or replace function public.hg_valley_lift(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select l.lift from game.valley_lift l where l.user_id = p_user), 0);
$$;
revoke execute on function public.hg_valley_lift(uuid) from public, anon, authenticated;

-- The lift, once, before anything below counts a point.
do $$
begin
  if (select c.lifted_at from game.valley_config c) is null then
    insert into game.valley_lift (user_id, lift)
    select v.user_id, sum(v.pts)::int - 350 from game.valley_points v
    group by v.user_id having sum(v.pts) > 350
    on conflict (user_id) do nothing;
    update game.valley_config set lifted_at = now() where id;
  end if;
end;
$$;

-- New Valley levels on curve 2: record them, and send Hound the XP while
-- it's on (held ones, with battle_xp off, once they're reached without battle
-- points).
create or replace function public.hg_valley_level_up(p_user uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
  pts int := public.hg_valley_points(p_user) + public.hg_valley_lift(p_user);
  lvl int := public.hg_valley_level_for(pts);
  xp_lvl int;
  had int;
  xp int := 0;
  freed int := 0;
  old_xp int;
  crossed int;
begin
  select * into c from game.valley_config;
  xp_lvl := case when c.battle_xp then lvl
                 else public.hg_valley_level_for(pts - (select coalesce(sum(v.pts), 0)::int from game.valley_points v
                                                        where v.user_id = p_user and v.kind = 'battle')) end;
  select coalesce(max(v.level), 0) into had from game.valley_levels v where v.user_id = p_user;
  if lvl > had then
    insert into game.valley_levels (user_id, level, xp, by_battle)
    select p_user, g, case when c.xp_enabled and g <= xp_lvl then c.xp_per_level * g else 0 end, g > xp_lvl
    from generate_series(had + 1, lvl) g
    on conflict (user_id, level) do nothing;
    if c.xp_enabled then
      xp := (select coalesce(sum(c.xp_per_level * g), 0) from generate_series(had + 1, least(lvl, xp_lvl)) g)::int;
    end if;
  end if;
  with f as (
    update game.valley_levels v
       set by_battle = false, xp = case when c.xp_enabled then c.xp_per_level * v.level else 0 end, at = now()
     where v.user_id = p_user and v.by_battle and v.level <= xp_lvl and v.level <= had
    returning v.xp)
  select coalesce(sum(f.xp), 0)::int into freed from f;
  xp := xp + freed;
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
  if p_kind = 'battle' then
    pts := greatest(c.battle_after, least(c.battle_pts,
             c.battle_cap - (select coalesce(sum(v.pts), 0)::int from game.valley_points v
                             where v.user_id = p_user and v.day = p_day and v.kind = 'battle')));
  elsif p_kind in ('keepsake', 'daily_win', 'free_win') then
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

-- Wins, as hg_submit_score / hg_submit_free keep them. A battle puzzle's
-- round is battle points in place of the day's win or the Free play win.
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
  if coalesce((select l.battle from game.levels l where l.id = new.level_id), false) then
    perform public.hg_valley_award(new.user_id, 'battle', new.run_id::text, new.day);
  elsif new.free then
    perform public.hg_valley_award(new.user_id, 'free_win', new.run_id::text, new.day);
  else
    perform public.hg_valley_award(new.user_id, 'daily_win', new.level_id || ':' || new.day, new.day);
  end if;
  return new;
end;
$$;
revoke execute on function public.hg_valley_on_score() from public, anon, authenticated;

create or replace function public.hg_valley_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with c as (select * from game.valley_config),
       p as (select public.hg_valley_points(p_user) as pts, public.hg_valley_lift(p_user) as lift),
       l as (select public.hg_valley_level_for(p.pts + p.lift) as lvl from p)
  select jsonb_build_object(
    'curve', 2,
    'level', l.lvl,
    'points', p.pts,
    'lift', p.lift,
    'level_at', public.hg_valley_at(l.lvl),
    'next_at', public.hg_valley_at(l.lvl + 1),
    'today', jsonb_build_object(
      'daily', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('keepsake', 'daily_win', 'free_win')),
      'daily_cap', c.daily_cap,
      'marks', (select coalesce(sum(v.pts), 0) from game.valley_points v
                where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build')),
      'marks_cap', c.marks_cap,
      'battle', (select coalesce(sum(v.pts), 0) from game.valley_points v
                 where v.user_id = p_user and v.day = p_day and v.kind = 'battle')),
    'battle', jsonb_build_object(
      'pts', c.battle_pts,
      'cap', c.battle_cap,
      'after', c.battle_after,
      'ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g
              where g.battle and g.enabled)),
    'xp_on', c.xp_enabled,
    'xp_per_level', c.xp_per_level,
    'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  from c, p, l;
$$;
revoke execute on function public.hg_valley_json(uuid, date) from public, anon, authenticated;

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
         lv as (select v.user_id, max(v.level) as level from game.valley_levels v join real r on r.id = v.user_id group by v.user_id),
         bt as (select v.* from game.valley_points v join real r on r.id = v.user_id
                where v.kind = 'battle' and v.at > now() - interval '7 days')
    select to_jsonb(c) - 'id' - 'updated_at' - 'lifted_at' || jsonb_build_object(
      'curve', 2,
      'players_with_level', (select count(*) from lv),
      'top_level', (select coalesce(max(lv.level), 0) from lv),
      'avg_level', (select round(coalesce(avg(lv.level), 0), 1) from lv),
      'lifted', (select count(*) from game.valley_lift l join real r on r.id = l.user_id),
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id),
      'xp_sent_7d', (select coalesce(sum(v.xp), 0) from game.valley_levels v join real r on r.id = v.user_id
                     where v.at > now() - interval '7 days'),
      'people_sent_7d', (select count(distinct v.user_id) from game.valley_levels v join real r on r.id = v.user_id
                         where v.xp > 0 and v.at > now() - interval '7 days'),
      'held_levels', (select count(*) from game.valley_levels v join real r on r.id = v.user_id where v.by_battle),
      'battle_7d', (select coalesce(sum(bt.pts), 0) from bt),
      'battle_rounds_7d', (select count(*) from bt),
      'battle_people_7d', (select count(distinct bt.user_id) from bt),
      'battle_ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g where g.battle),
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
-- keepsake_pts, daily_win_pts, free_win_pts, daily_cap, marks_cap,
-- battle_pts, battle_cap, battle_after, and battle_xp (true or false).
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
    battle_pts = greatest(0, coalesce((n ->> 'battle_pts')::int, battle_pts)),
    battle_cap = greatest(0, coalesce((n ->> 'battle_cap')::int, battle_cap)),
    battle_after = greatest(0, coalesce((n ->> 'battle_after')::int, battle_after)),
    battle_xp = coalesce((n ->> 'battle_xp')::boolean, battle_xp),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_hg_set_valley(boolean, int, jsonb) from public, anon;
grant execute on function public.admin_hg_set_valley(boolean, int, jsonb) to authenticated;

-- admin_hg_set_level (0486) with the battle switch; p_battle null keeps it.
drop function if exists public.admin_hg_set_level(text, text, int, bigint, int, int, int, boolean);
create or replace function public.admin_hg_set_level(p_id text, p_name text, p_sort int, p_seed bigint, p_moves int,
  p_max_score int, p_min_seconds int, p_enabled boolean, p_battle boolean default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  insert into game.levels as l (id, name, sort, seed, moves, max_score, min_seconds, enabled, battle)
  values (lower(trim(p_id)), trim(p_name), coalesce(p_sort, 0), p_seed, p_moves, p_max_score, coalesce(p_min_seconds, 5),
          coalesce(p_enabled, true), coalesce(p_battle, false))
  on conflict (id) do update set name = excluded.name, sort = excluded.sort, seed = excluded.seed, moves = excluded.moves,
    max_score = excluded.max_score, min_seconds = excluded.min_seconds, enabled = excluded.enabled,
    battle = coalesce(p_battle, l.battle), updated_at = now();
exception when check_violation or not_null_violation then
  raise exception 'Check the level: an id of letters, numbers and dashes, a name, its moves and its highest score.';
end;
$$;
revoke execute on function public.admin_hg_set_level(text, text, int, bigint, int, int, int, boolean, boolean) from public, anon;
grant execute on function public.admin_hg_set_level(text, text, int, bigint, int, int, int, boolean, boolean) to authenticated;

-- admin_hg_overview (0487) with each level's battle switch.
create or replace function public.admin_hg_overview()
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
    with pl as (select g.*, (p.last_active_at is not null) as opened_hound
                from game.players g join public.profiles p on p.id = g.user_id where not p.is_test),
    sc as (select s.* from game.scores s where not public.is_test_account(s.user_id))
    select jsonb_build_object(
      'players', (select count(*) from pl),
      'today', (select count(*) from pl where last_at > now() - interval '1 day'),
      'week', (select count(*) from pl where last_at > now() - interval '7 days'),
      'made_here', (select count(*) from pl where made_here),
      'made_here_hound', (select count(*) from pl where made_here and opened_hound),
      'scored', (select count(distinct user_id) from sc),
      'runs_7d', (select count(*) from sc where at > now() - interval '7 days'),
      'wins_7d', (select count(*) from sc where at > now() - interval '7 days' and won),
      'free_7d', (select count(*) from sc where at > now() - interval '7 days' and free),
      'free_people_7d', (select count(distinct user_id) from sc where at > now() - interval '7 days' and free),
      'came_back_7d', (select count(*) from (select user_id from sc where at > now() - interval '7 days'
                         group by user_id having count(distinct day) > 1) x),
      'levels', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'sort', l.sort, 'seed', l.seed,
          'moves', l.moves, 'max_score', l.max_score, 'min_seconds', l.min_seconds, 'enabled', l.enabled, 'battle', l.battle,
          'players', (select count(distinct user_id) from sc where level_id = l.id and not free),
          'runs', (select count(*) from sc where level_id = l.id and not free),
          'wins', (select count(*) from sc where level_id = l.id and won and not free),
          'avg', (select round(avg(score)) from sc where level_id = l.id and not free),
          'top', (select max(score) from sc where level_id = l.id and not free),
          'free_players', (select count(distinct user_id) from sc where level_id = l.id and free),
          'free_runs', (select count(*) from sc where level_id = l.id and free),
          'free_top', (select max(score) from sc where level_id = l.id and free)) order by l.sort, l.id) from game.levels l), '[]'::jsonb))
  );
end;
$$;
revoke execute on function public.admin_hg_overview() from public, anon;
grant execute on function public.admin_hg_overview() to authenticated;
