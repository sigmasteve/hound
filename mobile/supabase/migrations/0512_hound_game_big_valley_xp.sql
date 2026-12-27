-- 0512: bigger Valley XP, and what gets played most (the hound game's
-- project, Dec 2026; Steve: "For the daily XP cap, I want about 500 a day but
-- keep the XP received the same as this image", "5 weeks is fine for the
-- lightest players", "we should be receiving metrics/signals in admin for what
-- is used the most for XP gain"; and in Hound's project: keep a copy so it can
-- be undone, only the first two losses of a thing a day pay, a first-ever win
-- pays 180 only). Hound's own levels don't change. Valley levels still send
-- xp_per_level x the level, once each.
--
-- The switch: valley_config.big_xp, off to start. Off, everything pays as
-- 0499-0503 do (every go is now also kept in game.valley_goes, for Admin).
-- Turning it on (admin_hg_set_big_xp(true)):
--   - copies every valley_points row and lift into valley_points_c2 /
--     valley_lift_c2, then multiplies them by 3, with the first-time amounts
--     and marks_cap in valley_config, all under the config row's lock, so an
--     award in flight can't slip past it (every award reads the row FOR SHARE);
--   - curve 3 is 3 x curve 2, so nobody's level or share of the next changes
--     and no XP is sent.
-- Turning it off again (the undo) puts the copy back, divides rows made since
-- by 3 (rounded down) and the config back; levels reached and XP sent stay
-- (the level answered is the higher of the computed and the recorded one).
--
-- With it on, one daily cap (day_xp_cap, 500, the caller's day and twice it in
-- any 24 hours) for every go in game.valley_things; the amounts, fading and
-- limits are Admin's:
--   first win of a thing in a day 100%, the second second_pct (50), later
--   later_pct (25); a finished loss loss_pct (25), the first paid_losses (2)
--   losses of a thing a day only; an easier or gentler win easy_pct (50)
--   first; rounded, never below 1 unless the cap is reached.
-- First-time things sit outside the cap: a puzzle's first-ever win pays
-- puzzle_pts (180) ONLY (Steve), and counts as that day's first win; places,
-- doghouse steps and builds as before (x3, inside marks_cap 900). An easier
-- first-ever win of a thing marked easy_first (orchard, raid-lake, digs) pays
-- the 180 too.
--
-- New: hg_earn(p_run, p_thing, p_ref, p_won, p_easy, p_seconds, p_day) -> {got,
-- later?, valley}, for what never arrives as a score (raid nights, friend
-- games, story parts, digs, enemies, easier rounds, two count-only things).
-- hg_submit_score / hg_submit_free take p_nights: true says the raid's nights
-- came by themselves, so the round pays 0 (ignored while big_xp is off).
-- hg_valley(p_day, p_curve default 2): without p_curve the old shape and scale
-- (older game versions); p_curve 3 with the switch on, the new shape. Both say
-- earn: true. hg_hello, hg_valley_mark, hg_deeper, hg_errand_step keep the old
-- shape.
-- Admin: admin_hg_set_big_xp, admin_hg_big_preview, admin_hg_set_valley_thing,
-- admin_hg_usage(p_days), and admin_hg_set_valley / admin_hg_valley_overview
-- with the new numbers.
--
-- Run this once, after 0511, in the SQL Editor.

-- ── Tables ──

alter table game.valley_config add column if not exists big_xp boolean not null default false;
alter table game.valley_config add column if not exists big_at timestamptz;
alter table game.valley_config add column if not exists big_undone_at timestamptz;
alter table game.valley_config add column if not exists day_xp_cap int not null default 500;
alter table game.valley_config add column if not exists second_pct int not null default 50;
alter table game.valley_config add column if not exists later_pct int not null default 25;
alter table game.valley_config add column if not exists loss_pct int not null default 25;
alter table game.valley_config add column if not exists easy_pct int not null default 50;
alter table game.valley_config add column if not exists paid_losses int not null default 2;
alter table game.valley_config add column if not exists boss_rings int not null default 10;

alter table game.scores add column if not exists nights boolean not null default false;

alter table game.valley_points add column if not exists thing text;
alter table game.valley_points drop constraint if exists valley_points_kind_check;
alter table game.valley_points add constraint valley_points_kind_check
  check (kind in ('puzzle', 'place', 'doghouse', 'build', 'keepsake', 'daily_win', 'free_win', 'battle', 'errand', 'go'));
create index if not exists valley_points_thing on game.valley_points (thing, at);

-- What can earn Valley points with big_xp on. grp is the name Admin ranks
-- under (a puzzle's id, digs, raid-lake ...); level_id and room tie a thing to
-- a puzzle's round (room 1) or a deeper room.
create table if not exists game.valley_things (
  id text primary key check (id ~ '^[a-z0-9_-]{1,40}$'),
  grp text not null,
  label text not null,
  level_id text,
  room int,
  via text not null check (via in ('score', 'deeper', 'earn', 'errand', 'boss', 'mark')),
  xp int not null default 0 check (xp between 0 and 1000),
  after_n int,
  after_xp int,
  min_seconds int,
  day_max int,
  enabled boolean not null default true,
  fades boolean not null default false,
  once_ever boolean not null default false,
  easy_ok boolean not null default false,
  easy_first boolean not null default false,
  easy_pct int,
  sort int not null default 0
);
alter table game.valley_things enable row level security;
revoke all on game.valley_things from public, anon, authenticated;

insert into game.valley_things (id, grp, label, level_id, room, via, xp, after_n, after_xp, min_seconds, day_max, enabled,
                                fades, once_ever, easy_ok, easy_first, easy_pct, sort) values
  ('bridge', 'bridge', 'Bridge', 'bridge', 1, 'score', 40, null, null, null, null, true, true, false, false, false, null, 10),
  ('raft', 'raft', 'Raft', 'raft', 1, 'score', 40, null, null, null, null, true, true, false, false, false, null, 11),
  ('cart', 'cart', 'Cart', 'cart', 1, 'score', 40, null, null, null, null, true, true, false, false, false, null, 12),
  ('fish', 'fish', 'Fishing', 'fish', 1, 'score', 40, null, null, null, null, true, true, false, false, false, null, 13),
  ('orchard', 'orchard', 'Orchard', 'orchard', 1, 'score', 60, null, null, null, null, true, true, false, true, true, null, 14),
  ('flag', 'flag', 'Flag', 'flag', 1, 'score', 60, null, null, null, null, true, true, false, true, false, null, 15),
  ('raid-lake', 'raid-lake', 'Lake raid', 'raid-lake', 1, 'score', 40, null, null, null, null, true, true, false, true, true, 0, 20),
  ('raid-lake-1', 'raid-lake', 'Lake raid, night 1', null, null, 'earn', 40, null, null, 60, null, true, true, false, false, false, null, 21),
  ('raid-lake-2', 'raid-lake', 'Lake raid, night 2', null, null, 'earn', 40, null, null, 60, null, true, true, false, false, false, null, 22),
  ('raid-lake-3', 'raid-lake', 'Lake raid, night 3', null, null, 'earn', 40, null, null, 60, null, true, true, false, false, false, null, 23),
  ('digs-1', 'digs', 'Diggings, room 1', 'digs', 1, 'score', 30, null, null, null, null, true, true, false, true, true, null, 30),
  ('digs-2', 'digs', 'Diggings, room 2', 'digs', 2, 'deeper', 30, null, null, null, null, true, true, false, true, false, null, 31),
  ('digs-3', 'digs', 'Diggings, room 3', 'digs', 3, 'deeper', 40, null, null, null, null, true, true, false, true, false, null, 32),
  ('friend-flag', 'friend-flag', 'Flag with a friend', null, null, 'earn', 40, null, null, 60, 20, true, true, false, false, false, null, 40),
  ('friend-crates', 'friend-crates', 'Crates with a friend', null, null, 'earn', 40, null, null, 60, 20, true, true, false, false, false, null, 41),
  ('boss', 'boss', 'Old Thunder', null, null, 'boss', 40, null, null, null, null, true, false, false, false, false, null, 50),
  ('boss-try', 'boss', 'Old Thunder, no ring', null, null, 'earn', 0, null, null, 0, null, true, false, false, false, false, null, 51),
  ('errand', 'errands', 'Errands', null, null, 'errand', 30, null, null, null, null, true, false, false, false, false, null, 60),
  ('tale', 'tale', 'Story parts', null, null, 'earn', 15, null, null, 5, null, true, false, true, false, false, null, 70),
  ('keepsake', 'keepsake', 'Keepsakes', null, null, 'mark', 30, null, null, null, null, true, false, true, false, false, null, 71),
  ('dig', 'dig', 'Other digs', null, null, 'earn', 5, null, null, 0, 20, true, false, false, false, false, null, 80),
  ('enemy', 'enemy', 'Valley enemies', null, null, 'earn', 10, 8, 2, 5, 40, false, false, false, false, false, null, 81),
  ('fish-none', 'fish', 'Fishing, no fish', null, null, 'earn', 0, null, null, 0, null, true, false, false, false, false, null, 82),
  -- A puzzle with no row of its own.
  ('puzzle', 'puzzle', 'Any other puzzle', null, 1, 'score', 40, null, null, null, null, true, true, false, false, false, null, 90)
on conflict (id) do nothing;

-- Every go: a score, an hg_earn call, a deeper room, an errand, a boss batch,
-- a keepsake. pts is what it paid inside the cap (big rows, in curve 3's
-- scale); first-time points are in valley_points only.
create table if not exists game.valley_goes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  at timestamptz not null default now(),
  thing text not null,
  grp text not null,
  ref text,
  run uuid,
  source text not null check (source in ('score', 'earn', 'deeper', 'errand', 'boss', 'mark')),
  won boolean not null default true,
  easy boolean not null default false,
  free boolean not null default false,
  play boolean not null default true,
  seconds int,
  pts int not null default 0 check (pts >= 0),
  capped boolean not null default false,
  big boolean not null default false
);
create unique index if not exists valley_goes_run on game.valley_goes (user_id, thing, run) where run is not null;
create index if not exists valley_goes_day on game.valley_goes (user_id, day, thing);
create index if not exists valley_goes_at on game.valley_goes (at);
alter table game.valley_goes enable row level security;
revoke all on game.valley_goes from public, anon, authenticated;

-- The copy taken as big_xp goes on, for the undo.
create table if not exists game.valley_points_c2 (
  user_id uuid not null,
  kind text not null,
  ref text not null,
  pts int not null,
  primary key (user_id, kind, ref)
);
create table if not exists game.valley_lift_c2 (
  user_id uuid primary key,
  lift int not null
);
alter table game.valley_points_c2 enable row level security;
alter table game.valley_lift_c2 enable row level security;
revoke all on game.valley_points_c2, game.valley_lift_c2 from public, anon, authenticated;

-- ── Helpers ──

create or replace function public.hg_valley_big()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.big_xp from game.valley_config c), false);
$$;
revoke execute on function public.hg_valley_big() from public, anon, authenticated;

-- The thing a scored round of a puzzle is.
create or replace function public.hg_valley_score_thing(p_level text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select t.id from game.valley_things t where t.level_id = p_level and coalesce(t.room, 1) = 1
                   and t.via = 'score' order by t.sort limit 1), 'puzzle');
$$;
revoke execute on function public.hg_valley_score_thing(text) from public, anon, authenticated;

-- The name Admin ranks a thing under.
create or replace function public.hg_valley_grp(p_thing text, p_level text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when p_thing = 'puzzle' then coalesce(p_level, 'puzzle')
              else coalesce((select t.grp from game.valley_things t where t.id = p_thing), coalesce(p_level, p_thing)) end;
$$;
revoke execute on function public.hg_valley_grp(text, text) from public, anon, authenticated;

-- Room left today under the cap: the caller's day, and twice it in 24 hours.
create or replace function public.hg_valley_room(p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, least(
    c.day_xp_cap - coalesce((select sum(g.pts) from game.valley_goes g where g.user_id = p_user and g.day = p_day and g.big), 0),
    2 * c.day_xp_cap - coalesce((select sum(g.pts) from game.valley_goes g where g.user_id = p_user and g.big
                                 and g.at > now() - interval '24 hours'), 0)))::int
  from game.valley_config c;
$$;
revoke execute on function public.hg_valley_room(uuid, date) from public, anon, authenticated;

-- The level: points + lift on curve 2, or curve 3 (3 x curve 2) with big_xp
-- on, and never below a level already reached.
create or replace function public.hg_valley_level_of(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(
    public.hg_valley_level_for((public.hg_valley_points(p_user) + public.hg_valley_lift(p_user))
                               / case when public.hg_valley_big() then 3 else 1 end),
    coalesce((select max(v.level) from game.valley_levels v where v.user_id = p_user), 0));
$$;
revoke execute on function public.hg_valley_level_of(uuid) from public, anon, authenticated;

-- 0499's level up, on curve 3 while big_xp is on (where battle_xp no longer
-- applies: one cap for everything).
create or replace function public.hg_valley_level_up(p_user uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
  pts int := public.hg_valley_points(p_user) + public.hg_valley_lift(p_user);
  lvl int;
  xp_lvl int;
  had int;
  xp int := 0;
  freed int := 0;
  old_xp int;
  crossed int;
begin
  select * into c from game.valley_config;
  if c.big_xp then
    lvl := public.hg_valley_level_for(pts / 3);
    xp_lvl := lvl;
  else
    lvl := public.hg_valley_level_for(pts);
    xp_lvl := case when c.battle_xp then lvl
                   else public.hg_valley_level_for(pts - (select coalesce(sum(v.pts), 0)::int from game.valley_points v
                                                          where v.user_id = p_user and v.kind = 'battle')) end;
  end if;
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

-- 0499's award, with the thing it's for, reading the config row FOR SHARE so
-- the switch's tripling can't run between the read and the insert.
drop function if exists public.hg_valley_award(uuid, text, text, date);
create or replace function public.hg_valley_award(p_user uuid, p_kind text, p_ref text, p_day date, p_thing text default null)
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
  select * into c from game.valley_config for share;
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
  if pts = 0 and p_kind not in ('puzzle') then
    return 0;
  end if;
  insert into game.valley_points (user_id, kind, ref, day, pts, thing) values (p_user, p_kind, p_ref, p_day, pts, p_thing)
  on conflict (user_id, kind, ref) do nothing
  returning game.valley_points.pts into got;
  if got is null then
    return 0;
  end if;
  perform public.hg_valley_level_up(p_user);
  return got;
end;
$$;
revoke execute on function public.hg_valley_award(uuid, text, text, date, text) from public, anon, authenticated;

-- One go. With big_xp on it works out what the go pays (unless p_paid says),
-- keeps it and pays it; off, it keeps the go with p_paid (what the old rules
-- paid). Returns {got, later, capped, dup}. p_level is the puzzle a score
-- thing belongs to, for its name.
create or replace function public.hg_valley_go(p_user uuid, p_day date, p_thing text, p_ref text, p_run uuid,
  p_won boolean, p_easy boolean, p_seconds int, p_source text, p_free boolean default false, p_play boolean default true,
  p_paid int default null, p_level text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
  t game.valley_things%rowtype;
  prior game.valley_goes%rowtype;
  base numeric;
  pct numeric := 100;
  n int;
  v int;
  room int;
  capped boolean := false;
  gid bigint;
  grp text := public.hg_valley_grp(p_thing, p_level);
begin
  select * into c from game.valley_config for share;
  if p_run is not null then
    select * into prior from game.valley_goes g where g.user_id = p_user and g.thing = p_thing and g.run = p_run;
    if prior.id is not null then
      return jsonb_build_object('got', prior.pts, 'capped', prior.capped, 'dup', true);
    end if;
  end if;
  select * into t from game.valley_things x where x.id = p_thing;

  if p_paid is not null or not c.big_xp or t.id is null then
    v := coalesce(p_paid, 0);
  else
    -- The amount.
    base := t.xp;
    if t.after_n is not null and (select count(*) from game.valley_goes g where g.user_id = p_user and g.day = p_day
                                  and g.thing = p_thing) >= t.after_n then
      base := coalesce(t.after_xp, t.xp);
    end if;
    -- Easier: half (or the thing's own share).
    if p_easy then
      pct := pct * coalesce(t.easy_pct, c.easy_pct) / 100.0;
    end if;
    -- Again the same day, or a loss.
    if t.fades then
      if p_won then
        select count(*) into n from game.valley_goes g
         where g.user_id = p_user and g.day = p_day and g.thing = p_thing and g.won;
        pct := pct * case when n = 0 then 100 when n = 1 then c.second_pct else c.later_pct end / 100.0;
      else
        select count(*) into n from game.valley_goes g
         where g.user_id = p_user and g.day = p_day and g.thing = p_thing and not g.won;
        pct := case when n < c.paid_losses then pct * c.loss_pct / 100.0 else 0 end;
      end if;
    elsif not p_won then
      pct := 0;
    end if;
    -- Once ever (a story part, a keepsake): played again pays 0.
    if t.once_ever and p_ref is not null
       and (exists (select 1 from game.valley_goes g where g.user_id = p_user and g.thing = p_thing and g.ref = p_ref and g.pts > 0)
            or (p_thing = 'keepsake' and exists (select 1 from game.valley_points v where v.user_id = p_user
                                                 and v.kind = 'keepsake' and v.ref = p_ref))) then
      pct := 0;
    end if;
    -- The most a day that can pay.
    if t.day_max is not null and (select count(*) from game.valley_goes g where g.user_id = p_user and g.day = p_day
                                  and g.thing = p_thing) >= t.day_max then
      pct := 0;
    end if;
    v := round(base * pct / 100.0);
    if base * pct > 0 and v < 1 then
      v := 1;
    end if;
    room := public.hg_valley_room(p_user, p_day);
    -- A story part or keepsake with the day full isn't kept: it comes again another day.
    if t.once_ever and v > 0 and room = 0 then
      return jsonb_build_object('got', 0, 'later', true);
    end if;
    if v > room then
      capped := true;
      v := room;
    end if;
  end if;

  insert into game.valley_goes (user_id, day, thing, grp, ref, run, source, won, easy, free, play, seconds, pts, capped, big)
  values (p_user, p_day, p_thing, grp, p_ref, p_run, p_source, p_won, coalesce(p_easy, false), coalesce(p_free, false),
          coalesce(p_play, true), p_seconds, greatest(0, v), capped, c.big_xp and p_paid is null)
  returning id into gid;
  if c.big_xp and p_paid is null and v > 0 then
    insert into game.valley_points (user_id, kind, ref, day, pts, thing) values (p_user, 'go', gid::text, p_day, v, grp);
    perform public.hg_valley_level_up(p_user);
  end if;
  return jsonb_build_object('got', greatest(0, v), 'capped', capped);
end;
$$;
revoke execute on function public.hg_valley_go(uuid, date, text, text, uuid, boolean, boolean, int, text, boolean, boolean, int, text)
  from public, anon, authenticated;

-- A puzzle's first-ever win with big_xp on: puzzle_pts (180) only, outside
-- the cap, kept as a win that paid 0 so the day's next win pays the second
-- share. Returns true when this was it.
create or replace function public.hg_valley_first_win(p_user uuid, p_level text, p_day date, p_thing text, p_run uuid,
  p_easy boolean, p_seconds int, p_source text, p_free boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if exists (select 1 from game.valley_points v where v.user_id = p_user and v.kind = 'puzzle' and v.ref = p_level) then
    return false;
  end if;
  perform public.hg_valley_award(p_user, 'puzzle', p_level, p_day, public.hg_valley_grp(p_thing, p_level));
  perform public.hg_valley_go(p_user, p_day, p_thing, null, p_run, true, p_easy, p_seconds, p_source, p_free, true, 0, p_level);
  return true;
end;
$$;
revoke execute on function public.hg_valley_first_win(uuid, text, date, text, uuid, boolean, int, text, boolean)
  from public, anon, authenticated;

-- ── Scores ──

-- Wins and losses, as hg_save keeps them. Off: 0499's rules, and the go kept.
-- On: a first-ever win pays 180 only; a raid round whose nights came by
-- themselves pays 0; any other round pays by valley_things.
create or replace function public.hg_valley_on_score()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  th text := public.hg_valley_score_thing(new.level_id);
  grp text := public.hg_valley_grp(th, new.level_id);
  paid int := 0;
begin
  if not public.hg_valley_big() then
    if new.won then
      perform public.hg_valley_award(new.user_id, 'puzzle', new.level_id, new.day, grp);
      if coalesce((select l.battle from game.levels l where l.id = new.level_id), false) then
        paid := public.hg_valley_award(new.user_id, 'battle', new.run_id::text, new.day, grp);
      elsif new.free then
        paid := public.hg_valley_award(new.user_id, 'free_win', new.run_id::text, new.day, grp);
      else
        paid := public.hg_valley_award(new.user_id, 'daily_win', new.level_id || ':' || new.day, new.day, grp);
      end if;
    end if;
    perform public.hg_valley_go(new.user_id, new.day, th, null, new.run_id, new.won, false, new.seconds, 'score',
                                new.free, true, paid, new.level_id);
    return new;
  end if;
  if new.won and public.hg_valley_first_win(new.user_id, new.level_id, new.day, th, new.run_id, false, new.seconds,
                                            'score', new.free) then
    return new;
  end if;
  perform public.hg_valley_go(new.user_id, new.day, th, null, new.run_id, new.won, false, new.seconds, 'score',
                              new.free, true, case when new.nights then 0 end, new.level_id);
  return new;
end;
$$;
revoke execute on function public.hg_valley_on_score() from public, anon, authenticated;
drop trigger if exists hg_valley_on_score on game.scores;
create trigger hg_valley_on_score after insert on game.scores
  for each row execute function public.hg_valley_on_score();

-- 0488's hg_save, keeping p_nights.
drop function if exists public.hg_save(boolean, uuid, text, date, bigint, int, int, int, boolean);
create or replace function public.hg_save(
  p_free boolean, p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int,
  p_won boolean, p_nights boolean default false)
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
    -- The Valley's lock too, so a score and an hg_earn don't count past each other.
    perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
    insert into game.scores (user_id, run_id, level_id, day, seed, score, moves_left, seconds, won, free, nights)
    values (me, p_run, l.id, d, p_seed, p_score, p_moves_left, p_seconds, p_won, p_free, coalesce(p_nights, false));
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
    'coins', public.hg_pay_run(me, p_run, l.id, coalesce(v_sent.day, d), p_free, coalesce(v_sent.won, p_won), v_sent.id is null));
end;
$$;
revoke execute on function public.hg_save(boolean, uuid, text, date, bigint, int, int, int, boolean, boolean) from public, anon, authenticated;

drop function if exists public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean);
create or replace function public.hg_submit_score(
  p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean,
  p_nights boolean default false)
returns jsonb
language sql
security definer set search_path = public
as $$
  select public.hg_save(false, p_run, p_level, p_day, p_seed, p_score, p_moves_left, p_seconds, p_won, p_nights);
$$;
revoke execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean, boolean) from public, anon;
grant execute on function public.hg_submit_score(uuid, text, date, bigint, int, int, int, boolean, boolean) to authenticated;

drop function if exists public.hg_submit_free(uuid, text, date, bigint, int, int, int, boolean);
create or replace function public.hg_submit_free(
  p_run uuid, p_level text, p_day date, p_seed bigint, p_score int, p_moves_left int, p_seconds int, p_won boolean,
  p_nights boolean default false)
returns jsonb
language sql
security definer set search_path = public
as $$
  select public.hg_save(true, p_run, p_level, p_day, p_seed, p_score, p_moves_left, p_seconds, p_won, p_nights);
$$;
revoke execute on function public.hg_submit_free(uuid, text, date, bigint, int, int, int, boolean, boolean) from public, anon;
grant execute on function public.hg_submit_free(uuid, text, date, bigint, int, int, int, boolean, boolean) to authenticated;

-- ── What the game reads ──

-- The old shape and scale, for every game version out now. With big_xp on:
-- points + lift / 3 on curve 2, today's XP as a share of 40, marks / 3 of 300,
-- today's battle rooms / 3, battle fixed at 10 / 60 / 1.
create or replace function public.hg_valley_json(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with c as (select * from game.valley_config),
       p as (select public.hg_valley_points(p_user) as pts, public.hg_valley_lift(p_user) as lift),
       l as (select public.hg_valley_level_of(p_user) as lvl),
       bg as (select coalesce(array_agg(distinct public.hg_valley_grp(public.hg_valley_score_thing(g.id), g.id)), '{}') as grps
              from game.levels g where g.battle),
       td as (select
                coalesce(sum(g.pts) filter (where g.big), 0)::int as xp,
                coalesce(sum(g.pts) filter (where g.big and g.grp = any (bg.grps)), 0)::int as battle
              from bg left join game.valley_goes g on g.user_id = p_user and g.day = p_day group by bg.grps),
       mk as (select coalesce(sum(v.pts), 0)::int as marks from game.valley_points v
              where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build'))
  select case when not c.big_xp then
    jsonb_build_object(
      'curve', 2,
      'earn', true,
      'level', l.lvl,
      'points', p.pts,
      'lift', p.lift,
      'level_at', public.hg_valley_at(l.lvl),
      'next_at', public.hg_valley_at(l.lvl + 1),
      'today', jsonb_build_object(
        'daily', (select coalesce(sum(v.pts), 0) from game.valley_points v
                  where v.user_id = p_user and v.day = p_day and v.kind in ('keepsake', 'daily_win', 'free_win')),
        'daily_cap', c.daily_cap,
        'marks', mk.marks,
        'marks_cap', c.marks_cap,
        'battle', (select coalesce(sum(v.pts), 0) from game.valley_points v
                   where v.user_id = p_user and v.day = p_day and v.kind = 'battle')),
      'battle', jsonb_build_object(
        'pts', c.battle_pts, 'cap', c.battle_cap, 'after', c.battle_after,
        'ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g where g.battle and g.enabled),
        'deeper', true),
      'xp_on', c.xp_enabled,
      'xp_per_level', c.xp_per_level,
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  else
    jsonb_build_object(
      'curve', 2,
      'earn', true,
      'level', l.lvl,
      'points', (p.pts + p.lift) / 3,
      'lift', 0,
      'level_at', public.hg_valley_at(l.lvl),
      'next_at', public.hg_valley_at(l.lvl + 1),
      'today', jsonb_build_object(
        'daily', case when c.day_xp_cap > 0 then least(40, (40 * coalesce(td.xp, 0)) / c.day_xp_cap) else 0 end,
        'daily_cap', 40,
        'marks', mk.marks / 3,
        'marks_cap', 300,
        'battle', coalesce(td.battle, 0) / 3),
      'battle', jsonb_build_object(
        'pts', 10, 'cap', 60, 'after', 1,
        'ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g where g.battle and g.enabled),
        'deeper', true),
      'xp_on', c.xp_enabled,
      'xp_per_level', c.xp_per_level,
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  end
  from c, p, l, mk, td;
$$;
revoke execute on function public.hg_valley_json(uuid, date) from public, anon, authenticated;

-- Curve 3's shape (big_xp on); the old shape while it's off.
create or replace function public.hg_valley_json3(p_user uuid, p_day date)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when not c.big_xp then public.hg_valley_json(p_user, p_day) else
    jsonb_build_object(
      'curve', 3,
      'earn', true,
      'level', l.lvl,
      'points', public.hg_valley_points(p_user),
      'lift', public.hg_valley_lift(p_user),
      'level_at', 3 * public.hg_valley_at(l.lvl),
      'next_at', 3 * public.hg_valley_at(l.lvl + 1),
      'today', jsonb_build_object(
        'xp', (select coalesce(sum(g.pts), 0) from game.valley_goes g where g.user_id = p_user and g.day = p_day and g.big),
        'cap', c.day_xp_cap,
        'left', public.hg_valley_room(p_user, p_day),
        'marks', (select coalesce(sum(v.pts), 0) from game.valley_points v
                  where v.user_id = p_user and v.day = p_day and v.kind in ('place', 'doghouse', 'build')),
        'marks_cap', c.marks_cap),
      'amounts', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'xp', t.xp, 'after_n', t.after_n, 'after_xp', t.after_xp,
                    'min_seconds', t.min_seconds, 'day_max', t.day_max, 'on', t.enabled, 'fades', t.fades,
                    'once', t.once_ever, 'easy', t.easy_ok, 'easy_first', t.easy_first,
                    'easy_pct', coalesce(t.easy_pct, c.easy_pct)) order by t.sort, t.id), '[]'::jsonb)
                  from game.valley_things t),
      'fading', jsonb_build_object('second', c.second_pct, 'later', c.later_pct, 'loss', c.loss_pct,
                                   'easy', c.easy_pct, 'paid_losses', c.paid_losses),
      'firsts', jsonb_build_object('puzzle', c.puzzle_pts, 'place', c.place_pts, 'doghouse', c.doghouse_pts,
                                   'build', c.build_pts),
      'boss_rings', c.boss_rings,
      'xp_on', c.xp_enabled,
      'xp_per_level', c.xp_per_level,
      'xp_sent', (select coalesce(sum(v.xp), 0) from game.valley_levels v where v.user_id = p_user))
  end
  from game.valley_config c, (select public.hg_valley_level_of(p_user) as lvl) l;
$$;
revoke execute on function public.hg_valley_json3(uuid, date) from public, anon, authenticated;

drop function if exists public.hg_valley(date);
create or replace function public.hg_valley(p_day date, p_curve int default 2)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if p_curve = 3 then
    return public.hg_valley_json3(auth.uid(), public.hg_day(p_day));
  end if;
  return public.hg_valley_json(auth.uid(), public.hg_day(p_day));
end;
$$;
revoke execute on function public.hg_valley(date, int) from public, anon;
grant execute on function public.hg_valley(date, int) to authenticated;

-- ── hg_earn ──

create or replace function public.hg_earn(p_run uuid, p_thing text, p_ref text, p_won boolean, p_easy boolean,
  p_seconds int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_thing text := lower(trim(p_thing));
  v_ref text := nullif(left(trim(coalesce(p_ref, '')), 60), '');
  v_easy boolean := coalesce(p_easy, false);
  v_won boolean := coalesce(p_won, true);
  t game.valley_things%rowtype;
  prior game.valley_goes%rowtype;
  v_min int;
  r jsonb;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null then
    raise exception 'A go needs its own id.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
  -- Sent before: the same answer.
  select * into prior from game.valley_goes g where g.user_id = me and g.thing = v_thing and g.run = p_run;
  if prior.id is not null then
    return jsonb_build_object('got', prior.pts, 'valley', public.hg_valley_json3(me, d));
  end if;

  select * into t from game.valley_things x where x.id = v_thing and x.enabled;
  if t.id is null or v_thing = 'puzzle' or (t.via <> 'earn' and not (v_easy and t.easy_ok)) then
    raise exception 'That isn''t on the list.';
  end if;
  v_min := coalesce(t.min_seconds, (select l.min_seconds from game.levels l where l.id = t.level_id), 0);
  if p_seconds is null or p_seconds < v_min or p_seconds > 86400 then
    raise exception 'That doesn''t add up.';
  end if;
  if (select count(*) from game.valley_goes g where g.user_id = me and g.source = 'earn' and g.at > now() - interval '1 day')
     + (select count(*) from game.scores s where s.user_id = me and s.at > now() - interval '1 day') >= 200 then
    raise exception 'That''s plenty for one day. Come back tomorrow.';
  end if;
  -- The same enemy again within 10 minutes.
  if t.id = 'enemy' and v_ref is not null and exists (
       select 1 from game.valley_goes g where g.user_id = me and g.thing = 'enemy' and g.ref = v_ref
       and g.at > now() - interval '10 minutes') then
    raise exception 'That one was just counted.';
  end if;

  if not public.hg_valley_big() then
    -- Off: kept, pays 0; a story part waits to be sent again.
    if t.once_ever then
      return jsonb_build_object('got', 0, 'later', true, 'valley', public.hg_valley_json3(me, d));
    end if;
    perform public.hg_valley_go(me, d, v_thing, v_ref, p_run, v_won, v_easy, p_seconds, 'earn', false,
                                not (t.grp = 'raid-lake' and t.via = 'earn'), 0, t.level_id);
    return jsonb_build_object('got', 0, 'valley', public.hg_valley_json3(me, d));
  end if;

  -- An easier first-ever win of a thing that allows it: the 180, once.
  if v_easy and v_won and t.easy_first and t.level_id is not null
     and public.hg_valley_first_win(me, t.level_id, d, v_thing, p_run, true, p_seconds, 'earn', false) then
    return jsonb_build_object('got', 0, 'first', (select c.puzzle_pts from game.valley_config c),
                              'valley', public.hg_valley_json3(me, d));
  end if;
  r := public.hg_valley_go(me, d, v_thing, v_ref, p_run, v_won, v_easy, p_seconds, 'earn', false,
                           -- A raid's nights aren't plays of their own: the round is.
                           not (t.grp = 'raid-lake' and t.via = 'earn') and t.via <> 'deeper', null, t.level_id);
  return (r - 'capped' - 'dup') || jsonb_build_object('valley', public.hg_valley_json3(me, d));
end;
$$;
revoke execute on function public.hg_earn(uuid, text, text, boolean, boolean, int, date) from public, anon;
grant execute on function public.hg_earn(uuid, text, text, boolean, boolean, int, date) to authenticated;

-- ── The other ways in ──

-- Marks (0494). A keepsake with big_xp on is a go: once ever, inside the cap,
-- and not kept while the day is full, so it counts another day.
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
  if p_kind = 'keepsake' and public.hg_valley_big() then
    if not exists (select 1 from game.valley_points v where v.user_id = me and v.kind = 'keepsake' and v.ref = v_id)
       and not exists (select 1 from game.valley_goes g where g.user_id = me and g.thing = 'keepsake' and g.ref = v_id) then
      -- With the day full it isn't kept: later tells the game to send it another day.
      if coalesce((public.hg_valley_go(me, d, 'keepsake', v_id, null, true, false, null, 'mark') ->> 'later')::boolean, false) then
        return public.hg_valley_json(me, d) || jsonb_build_object('later', true);
      end if;
    end if;
  else
    perform public.hg_valley_award(me, p_kind, v_id, d, p_kind);
  end if;
  return public.hg_valley_json(me, d);
end;
$$;
revoke execute on function public.hg_valley_mark(text, text, date) from public, anon;
grant execute on function public.hg_valley_mark(text, text, date) to authenticated;

-- Deeper rooms (0502). With big_xp on, each room is its thing (digs-2, digs-3).
create or replace function public.hg_deeper(p_level text, p_run uuid, p_room int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_level text := lower(trim(p_level));
  v_thing text;
  wins int;
  done int;
  paid int;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null then
    raise exception 'A deeper win needs its own id.';
  end if;
  if p_room is null or p_room not in (2, 3) then
    raise exception 'Only rooms 2 and 3 are deeper.';
  end if;
  if not exists (select 1 from game.levels l where l.id = v_level and l.battle and l.enabled) then
    raise exception 'That puzzle isn''t a battle.';
  end if;
  v_thing := coalesce((select t.id from game.valley_things t where t.level_id = v_level and t.room = p_room
                       order by t.sort limit 1), v_level || '-' || p_room);
  perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
  if exists (select 1 from game.valley_points v
             where v.user_id = me and v.kind = 'battle'
               and v.ref = 'deep:' || v_level || ':' || p_room || ':' || p_run::text)
     or exists (select 1 from game.valley_goes g where g.user_id = me and g.thing = v_thing and g.run = p_run) then
    return public.hg_valley_json(me, d);
  end if;
  select count(*)::int into wins from game.scores s
   where s.user_id = me and s.level_id = v_level and s.day = d and s.won;
  select count(*)::int into done from (
    select 1 from game.valley_points v
     where v.user_id = me and v.kind = 'battle' and v.day = d and v.ref like 'deep:' || v_level || ':' || p_room || ':%'
    union all
    select 1 from game.valley_goes g
     where g.user_id = me and g.day = d and g.thing = v_thing and g.source = 'deeper' and g.big) x;
  if wins <= done then
    raise exception 'Send the won round first.';
  end if;
  if public.hg_valley_big() then
    perform public.hg_valley_go(me, d, v_thing, null, p_run, true, false, null, 'deeper', false, false, null, v_level);
  else
    paid := public.hg_valley_award(me, 'battle', 'deep:' || v_level || ':' || p_room || ':' || p_run::text, d,
                                   public.hg_valley_grp(v_thing, v_level));
    perform public.hg_valley_go(me, d, v_thing, null, p_run, true, false, null, 'deeper', false, false, paid, v_level);
  end if;
  return public.hg_valley_json(me, d);
end;
$$;
revoke execute on function public.hg_deeper(text, uuid, int, date) from public, anon;
grant execute on function public.hg_deeper(text, uuid, int, date) to authenticated;

-- Errands (0501): finishing one is a go (inside the cap) with big_xp on.
create or replace function public.hg_errand_step(p_run uuid, p_errand text, p_step text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  v_id text := lower(trim(p_errand));
  e game.errands%rowtype;
  a game.errand_asks%rowtype;
  pts int := 0;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null or p_step is null or p_step not in ('asked', 'done') then
    raise exception 'A step is asked or done, with its run.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_errand'), hashtext(me::text));

  if exists (select 1 from game.errand_asks x where x.user_id = me
             and ((p_step = 'asked' and x.asked_run = p_run) or (p_step = 'done' and x.done_run = p_run))) then
    return public.hg_errands_json(me, d) || jsonb_build_object('points', 0, 'valley', public.hg_valley_json(me, d));
  end if;

  select * into e from game.errands x where x.id = v_id;
  if not found then
    raise exception 'That isn''t on the list.';
  end if;
  select * into a from game.errand_asks x
  where x.user_id = me and x.errand_id = v_id and x.done_day is null
  order by x.day desc, x.id desc limit 1;

  if p_step = 'asked' then
    if a.id is not null then
      return public.hg_errands_json(me, d) || jsonb_build_object('points', 0, 'valley', public.hg_valley_json(me, d));
    end if;
    if not public.hg_errand_open(me, v_id, d) then
      raise exception 'That isn''t on the list.';
    end if;
    if exists (select 1 from game.errand_asks x join game.errands y on y.id = x.errand_id
               where x.user_id = me and x.done_day is null and y.neighbor = e.neighbor) then
      raise exception 'One errand at a time for each neighbor.';
    end if;
    if exists (select 1 from game.errand_asks x where x.user_id = me and x.day = d) then
      raise exception 'One new errand a day.';
    end if;
    insert into game.errand_asks (user_id, errand_id, day, asked_run) values (me, v_id, d, p_run);
  else
    if a.id is null then
      raise exception 'Take the errand first.';
    end if;
    if not exists (select 1 from game.errands y join game.neighbors n on n.id = y.neighbor and n.enabled
                   where y.id = v_id and y.status <> 'off') then
      raise exception 'That isn''t on the list.';
    end if;
    update game.errand_asks set done_day = greatest(d, a.day), done_run = p_run, done_at = now() where id = a.id;
    perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
    if public.hg_valley_big() then
      pts := (public.hg_valley_go(me, d, 'errand', a.id::text, p_run, true, false, null, 'errand') ->> 'got')::int;
    else
      perform 1 from game.valley_config for share;
      insert into game.valley_points (user_id, kind, ref, day, pts, thing)
      select me, 'errand', a.id::text, d, greatest(0, c.errand_pts), 'errands' from game.valley_config c
      on conflict (user_id, kind, ref) do nothing
      returning game.valley_points.pts into pts;
      pts := coalesce(pts, 0);
      perform public.hg_valley_level_up(me);
      perform public.hg_valley_go(me, d, 'errand', a.id::text, p_run, true, false, null, 'errand', false, true, pts);
    end if;
  end if;
  return public.hg_errands_json(me, d) || jsonb_build_object('points', pts, 'valley', public.hg_valley_json(me, d));
end;
$$;
revoke execute on function public.hg_errand_step(uuid, text, text, date) from public, anon;
grant execute on function public.hg_errand_step(uuid, text, text, date) to authenticated;

-- The world boss (0503): each batch is a go; with big_xp on, the batch that
-- takes the day's counted rings to boss_rings (10) pays the boss thing, once a day.
create or replace function public.hg_boss_rings(p_event text, p_run uuid, p_rings int, p_seconds int, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date := public.hg_day(p_day);
  e game.boss_events;
  prior game.boss_runs;
  v_test boolean;
  v_over boolean;
  v_day int;
  v_24h int;
  v_counted int := 0;
  v_new boolean;
  v_rings_today int;
  v_paid boolean;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_run is null then
    raise exception 'A batch needs its own id.';
  end if;
  select * into e from game.boss_events where id = p_event for update;
  if e.id is null then
    raise exception 'No such event.';
  end if;
  select * into prior from game.boss_runs r where r.user_id = me and r.run = p_run and r.event_id = e.id;
  if prior.run is not null then
    return public.hg_boss_json(e.id, me, d) || jsonb_build_object('counted', prior.counted);
  end if;
  if not public.hg_boss_visible(e, me) then
    raise exception 'No such event.';
  end if;
  if not public.hg_boss_started(e, me) then
    raise exception 'He isn''t here yet.';
  end if;
  if p_rings is null or p_rings < 1 or p_rings > 60 then
    raise exception 'A batch is 1 to 60 rings.';
  end if;
  if p_seconds is null or p_seconds < 0 or p_rings > floor(p_seconds / e.seconds_per_ring) + 2 then
    raise exception 'Too many rings for the time.';
  end if;

  v_test := e.testers_only;
  v_over := now() > e.ends_at + interval '10 minutes';
  if not v_over and e.beaten_at is null
     and (e.testers_only or not coalesce((select p.is_test from public.profiles p where p.id = me), false)) then
    select coalesce(sum(r.counted), 0) into v_day from game.boss_runs r
     where r.event_id = e.id and r.user_id = me and r.day = d;
    select coalesce(sum(r.counted), 0) into v_24h from game.boss_runs r
     where r.event_id = e.id and r.user_id = me and r.at > now() - interval '24 hours';
    v_counted := greatest(0, least(p_rings, e.per_day - v_day, 2 * e.per_day - v_24h));
  end if;

  insert into game.boss_runs (event_id, user_id, run, day, rings, counted, test)
  values (e.id, me, p_run, d, p_rings, v_counted, v_test);

  if v_counted > 0 then
    v_new := not exists (select 1 from game.boss_rings r where r.event_id = e.id and r.user_id = me and r.rings > 0);
    insert into game.boss_rings as r (event_id, user_id, day, rings)
    values (e.id, me, d, v_counted)
    on conflict (event_id, user_id, day) do update set rings = r.rings + excluded.rings;
    update game.boss_events b
       set total = b.total + v_counted,
           players = b.players + case when v_new then 1 else 0 end
     where b.id = e.id
     returning * into e;
    if e.total >= public.hg_boss_strength(e) then
      update game.boss_events set beaten_at = now() where id = e.id and beaten_at is null;
    end if;
  end if;

  -- The Valley: the batch is a go; the one reaching the day's rings pays.
  perform pg_advisory_xact_lock(hashtext('hg_valley'), hashtext(me::text));
  select coalesce(sum(r.counted), 0) into v_rings_today from game.boss_runs r where r.user_id = me and r.day = d;
  v_paid := exists (select 1 from game.valley_goes g where g.user_id = me and g.day = d and g.thing = 'boss' and g.pts > 0);
  if public.hg_valley_big() and v_counted > 0 and not v_paid
     and v_rings_today >= (select c.boss_rings from game.valley_config c) then
    perform public.hg_valley_go(me, d, 'boss', e.id, p_run, true, false, p_seconds, 'boss');
  else
    perform public.hg_valley_go(me, d, 'boss', e.id, p_run, v_counted > 0, false, p_seconds, 'boss', false, true, 0);
  end if;

  return public.hg_boss_json(e.id, me, d)
    || jsonb_build_object('counted', v_counted)
    || case when v_over then jsonb_build_object('over', true) else '{}'::jsonb end;
end;
$$;
revoke execute on function public.hg_boss_rings(text, uuid, int, int, date) from public, anon;
grant execute on function public.hg_boss_rings(text, uuid, int, int, date) to authenticated;

-- ── What was there before ──

-- Every score already kept is a go (paid 0), so Most played has its history.
insert into game.valley_goes (user_id, day, at, thing, grp, run, source, won, free, play, seconds, pts, big)
select s.user_id, s.day, s.at, public.hg_valley_score_thing(s.level_id),
       public.hg_valley_grp(public.hg_valley_score_thing(s.level_id), s.level_id),
       s.run_id, 'score', s.won, s.free, true, s.seconds, 0, false
from game.scores s
on conflict do nothing;

-- The thing each points row was for, where it's certain.
update game.valley_points v set thing = public.hg_valley_grp(public.hg_valley_score_thing(v.ref), v.ref)
 where v.thing is null and v.kind = 'puzzle';
update game.valley_points v set thing = public.hg_valley_grp(public.hg_valley_score_thing(split_part(v.ref, ':', 1)), split_part(v.ref, ':', 1))
 where v.thing is null and v.kind = 'daily_win';
update game.valley_points v set thing = public.hg_valley_grp(public.hg_valley_score_thing(s.level_id), s.level_id)
  from game.scores s
 where v.thing is null and v.kind in ('free_win', 'battle') and v.ref !~ '^deep:' and s.user_id = v.user_id and s.run_id::text = v.ref;
update game.valley_points v set thing = public.hg_valley_grp(public.hg_valley_score_thing(split_part(v.ref, ':', 2)), split_part(v.ref, ':', 2))
 where v.thing is null and v.kind = 'battle' and v.ref ~ '^deep:';
update game.valley_points set thing = 'errands' where thing is null and kind = 'errand';
update game.valley_points set thing = kind where thing is null and kind in ('place', 'doghouse', 'build', 'keepsake');

-- ── Admin ──

create or replace function public.hg_is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.hg_is_admin() from public, anon, authenticated;

-- What turning it on would do, for the confirm sheet.
create or replace function public.admin_hg_big_preview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.hg_is_admin() then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         t as (select v.user_id, sum(v.pts)::int + public.hg_valley_lift(v.user_id) as total
               from game.valley_points v join real r on r.id = v.user_id group by v.user_id),
         mid as (select total from t order by total limit 1 offset (select count(*) / 2 from t)),
         active as (select g.user_id from game.players g join real r on r.id = g.user_id
                    where g.last_at > now() - interval '14 days'),
         earners as (select distinct g.user_id from game.valley_goes g where g.source = 'earn')
    select jsonb_build_object(
      'on', c.big_xp,
      'big_at', c.big_at,
      'big_undone_at', c.big_undone_at,
      'players', (select count(*) from t),
      'example', (select jsonb_build_object(
          'level', public.hg_valley_level_for(m.total),
          'points', m.total,
          'next_at', public.hg_valley_at(public.hg_valley_level_for(m.total) + 1)) from mid m),
      'active_14d', (select count(*) from active),
      'active_new', (select count(*) from active a where a.user_id in (select user_id from earners)),
      'earn_since', (select min(g.at) from game.valley_goes g where g.source = 'earn'))
    from game.valley_config c);
end;
$$;
revoke execute on function public.admin_hg_big_preview() from public, anon;
grant execute on function public.admin_hg_big_preview() to authenticated;

-- On: copy, then x3, under the config row's lock. Off: the undo.
create or replace function public.admin_hg_set_big_xp(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c game.valley_config%rowtype;
begin
  if not public.hg_is_admin() then
    raise exception 'Admins only.';
  end if;
  if p_on is null then
    raise exception 'On or off.';
  end if;
  select * into c from game.valley_config for update;
  if p_on = c.big_xp then
    return public.admin_hg_big_preview();
  end if;
  if p_on then
    delete from game.valley_points_c2 where true;
    delete from game.valley_lift_c2 where true;
    insert into game.valley_points_c2 (user_id, kind, ref, pts) select user_id, kind, ref, pts from game.valley_points;
    insert into game.valley_lift_c2 (user_id, lift) select user_id, lift from game.valley_lift;
    update game.valley_points set pts = pts * 3 where pts > 0;
    update game.valley_lift set lift = lift * 3 where true;
    update game.valley_config set
      big_xp = true, big_at = now(),
      puzzle_pts = puzzle_pts * 3, place_pts = place_pts * 3, doghouse_pts = doghouse_pts * 3,
      build_pts = build_pts * 3, marks_cap = marks_cap * 3, updated_at = now()
    where id;
  else
    update game.valley_points v set pts = b.pts
      from game.valley_points_c2 b where b.user_id = v.user_id and b.kind = v.kind and b.ref = v.ref;
    update game.valley_points v set pts = v.pts / 3
     where not exists (select 1 from game.valley_points_c2 b where b.user_id = v.user_id and b.kind = v.kind and b.ref = v.ref);
    update game.valley_lift l set lift = b.lift from game.valley_lift_c2 b where b.user_id = l.user_id;
    update game.valley_config set
      big_xp = false, big_undone_at = now(),
      puzzle_pts = puzzle_pts / 3, place_pts = place_pts / 3, doghouse_pts = doghouse_pts / 3,
      build_pts = build_pts / 3, marks_cap = marks_cap / 3, updated_at = now()
    where id;
  end if;
  return public.admin_hg_big_preview();
end;
$$;
revoke execute on function public.admin_hg_set_big_xp(boolean) from public, anon;
grant execute on function public.admin_hg_set_big_xp(boolean) to authenticated;

-- One thing's numbers. Nulls keep what's there.
create or replace function public.admin_hg_set_valley_thing(p_id text, p_xp int, p_min_seconds int, p_day_max int,
  p_enabled boolean, p_after_n int default null, p_after_xp int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.hg_is_admin() then
    raise exception 'Admins only.';
  end if;
  if p_xp is not null and p_xp not between 0 and 1000 then
    raise exception 'XP is 0 to 1,000.';
  end if;
  update game.valley_things set
    xp = coalesce(p_xp, xp),
    min_seconds = case when p_min_seconds is null then min_seconds else greatest(0, p_min_seconds) end,
    day_max = case when p_day_max is null then day_max when p_day_max <= 0 then null else p_day_max end,
    enabled = coalesce(p_enabled, enabled),
    after_n = coalesce(p_after_n, after_n),
    after_xp = coalesce(p_after_xp, after_xp)
  where id = lower(trim(p_id));
  if not found then
    raise exception 'That isn''t on the list.';
  end if;
end;
$$;
revoke execute on function public.admin_hg_set_valley_thing(text, int, int, int, boolean, int, int) from public, anon;
grant execute on function public.admin_hg_set_valley_thing(text, int, int, int, boolean, int, int) to authenticated;

-- 0499's numbers, and the new ones: day_xp_cap, second_pct, later_pct,
-- loss_pct, easy_pct, paid_losses, boss_rings.
create or replace function public.admin_hg_set_valley(p_xp_enabled boolean, p_xp_per_level int, p_numbers jsonb default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  n jsonb := coalesce(p_numbers, '{}'::jsonb);
begin
  if not public.hg_is_admin() then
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
    day_xp_cap = greatest(0, coalesce((n ->> 'day_xp_cap')::int, day_xp_cap)),
    second_pct = least(100, greatest(0, coalesce((n ->> 'second_pct')::int, second_pct))),
    later_pct = least(100, greatest(0, coalesce((n ->> 'later_pct')::int, later_pct))),
    loss_pct = least(100, greatest(0, coalesce((n ->> 'loss_pct')::int, loss_pct))),
    easy_pct = least(100, greatest(0, coalesce((n ->> 'easy_pct')::int, easy_pct))),
    paid_losses = greatest(0, coalesce((n ->> 'paid_losses')::int, paid_losses)),
    boss_rings = greatest(1, coalesce((n ->> 'boss_rings')::int, boss_rings)),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_hg_set_valley(boolean, int, jsonb) from public, anon;
grant execute on function public.admin_hg_set_valley(boolean, int, jsonb) to authenticated;

-- 0502's overview, with the switch, the cap, the fading and the things.
create or replace function public.admin_hg_valley_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.hg_is_admin() then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         lv as (select v.user_id, max(v.level) as level from game.valley_levels v join real r on r.id = v.user_id group by v.user_id),
         bt as (select v.*, v.ref like 'deep:%' as deep from game.valley_points v join real r on r.id = v.user_id
                where v.kind = 'battle' and v.at > now() - interval '7 days')
    select to_jsonb(c) - 'id' - 'updated_at' - 'lifted_at' || jsonb_build_object(
      'curve', case when c.big_xp then 3 else 2 end,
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
      'battle_rounds_7d', (select count(*) from bt where not bt.deep),
      'battle_people_7d', (select count(distinct bt.user_id) from bt),
      'deeper_7d', (select count(*) from bt where bt.deep),
      'deeper_room3_7d', (select count(*) from bt where bt.deep and bt.ref like 'deep:%:3:%'),
      'deeper_pts_7d', (select coalesce(sum(bt.pts), 0) from bt where bt.deep),
      'deeper_people_7d', (select count(distinct bt.user_id) from bt where bt.deep),
      'battle_ids', (select coalesce(jsonb_agg(g.id order by g.sort, g.id), '[]'::jsonb) from game.levels g where g.battle),
      'points_7d', (select coalesce(jsonb_object_agg(k.kind, k.pts), '{}'::jsonb)
                    from (select v.kind, sum(v.pts) as pts from game.valley_points v join real r on r.id = v.user_id
                          where v.at > now() - interval '7 days' group by v.kind) k),
      'things', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'grp', t.grp, 'label', t.label, 'via', t.via,
                    'xp', t.xp, 'after_n', t.after_n, 'after_xp', t.after_xp, 'min_seconds', t.min_seconds,
                    'day_max', t.day_max, 'enabled', t.enabled, 'fades', t.fades, 'once', t.once_ever)
                    order by t.sort, t.id), '[]'::jsonb) from game.valley_things t),
      'ids', (select coalesce(jsonb_agg(jsonb_build_object('kind', i.kind, 'id', i.id, 'enabled', i.enabled) order by i.kind, i.id), '[]'::jsonb)
              from game.valley_ids i))
    from game.valley_config c);
end;
$$;
revoke execute on function public.admin_hg_valley_overview() from public, anon;
grant execute on function public.admin_hg_valley_overview() to authenticated;

-- What gets played, and what earns the most XP, over the last p_days (7 or
-- 30). Totals only; test accounts out.
create or replace function public.admin_hg_usage(p_days int)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - make_interval(days => case when p_days = 30 then 30 else 7 end);
begin
  if not public.hg_is_admin() then
    raise exception 'Admins only.';
  end if;
  return (
    with real as (select p.id from public.profiles p where not p.is_test),
         c as (select * from game.valley_config),
         g as (select x.* from game.valley_goes x join real r on r.id = x.user_id where x.at > since),
         v as (select x.* from game.valley_points x join real r on r.id = x.user_id where x.at > since and x.thing is not null),
         names as (select grp from g union select thing from v),
         xp_day as (select x.user_id, x.day, sum(x.pts) as pts from v x group by x.user_id, x.day having sum(x.pts) > 0),
         capday as (select x.user_id, x.day from g x where x.big group by x.user_id, x.day
                    having sum(x.pts) >= (select day_xp_cap from c)),
         lv10 as (select l.user_id, l.at,
                    (select min(x.at) from game.valley_points x where x.user_id = l.user_id) as first_at
                  from game.valley_levels l join real r on r.id = l.user_id where l.level = 10)
    select jsonb_build_object(
      'days', case when p_days = 30 then 30 else 7 end,
      'things', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', n.grp,
          'label', coalesce((select l.name from game.levels l where l.id = n.grp),
                            (select t.label from game.valley_things t where t.grp = n.grp order by t.sort limit 1),
                            initcap(replace(n.grp, '-', ' '))),
          'xp', (select coalesce(sum(x.pts), 0) from v x where x.thing = n.grp),
          'xp_people', (select count(distinct x.user_id) from v x where x.thing = n.grp and x.pts > 0),
          'plays', (select count(*) from g x where x.grp = n.grp and x.play),
          'wins', (select count(*) from g x where x.grp = n.grp and x.play and x.won),
          'people', (select count(distinct x.user_id) from g x where x.grp = n.grp and x.play),
          'free', (select count(*) from g x where x.grp = n.grp and x.play and x.free),
          'easy', (select count(*) from g x where x.grp = n.grp and x.easy),
          'capped', (select count(*) from g x where x.grp = n.grp and x.capped))), '[]'::jsonb) from names n),
      'cap', (select day_xp_cap from c),
      'big', (select big_xp from c),
      'capped_people', (select count(distinct user_id) from capday),
      'capped_days', (select count(*) from capday),
      'plays_after_cap', (select count(*) from g where capped),
      'median_day_xp', (select coalesce(percentile_disc(0.5) within group (order by pts), 0) from xp_day),
      'level10_people', (select count(*) from lv10),
      'level10_days', (select percentile_disc(0.5) within group (order by greatest(1, ceil(extract(epoch from at - first_at) / 86400))::int)
                       from lv10 where first_at is not null),
      'earn_since', (select min(x.at) from game.valley_goes x where x.source = 'earn'),
      'xp_since', (select min(x.at) from game.valley_points x where x.kind = 'go')));
end;
$$;
revoke execute on function public.admin_hg_usage(int) from public, anon;
grant execute on function public.admin_hg_usage(int) to authenticated;
