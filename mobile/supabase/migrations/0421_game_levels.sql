-- 0421: Starting a game opens by Hound level, not Bones (Steve, Dec 2026:
-- "Since we have over 30 challenges, instead of gating them by bones, can
-- we gate by Levels within Hound? I want to be able to hide most of the
-- features until Level 4 or 5+. However, everyone can still join a global
-- challenge or a friends challenge or a club challenge. They just cannot
-- start them"; the Lv1-Lv5 row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY;
-- "Build it with those levels, keep Bones unlocks, create should hide games
-- you can't start yet. Yes, same level for publishing a community
-- challenge. Admins and test accounts can start anything").
--
-- - game_levels: each kind's level to start it (Admin's). A kind with no
--   row opens at 0.
-- - game_level_config.enabled: Level (on) or the old Bones gates (off,
--   challenge_unlock_gates, 0067/0217), so it can go back.
-- - game_unlocks_kept: whoever had already earned a game's Bones gate keeps
--   it (Bingo 250, 75 Day 500), taken once, here.
-- - challenge_unlock_guard (0217) checks the level as a game is made:
--   friends' games, community challenges (publish_community_challenge) and
--   a club's games (club_start_game) alike, since all are made as the
--   caller. Globals, server jobs, admins and test accounts are never
--   checked, and joining never was.
-- - A level that opens games is noted (game_level_reached, a trigger on
--   profiles.xp_total) and pushed in waking hours (board_push, kind
--   'level_games', hound-game-levels-push).
-- - my_game_levels() for the app; note_game_level() counts taps on a
--   locked game, "See what's coming", Start one from the level-up card and
--   the push opened; admin_game_levels_overview() and the setters for
--   Admin → Overview → Status → Game levels.

-- ── Config and levels ──

create table if not exists public.game_level_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  push boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.game_level_config (id) values (true) on conflict do nothing;
alter table public.game_level_config enable row level security;

create table if not exists public.game_levels (
  kind public.challenge_kind primary key,
  min_level int not null check (min_level between 0 and 50),
  updated_at timestamptz not null default now()
);
alter table public.game_levels enable row level security;

insert into public.game_levels (kind, min_level) values
  -- Right away: the races and the habit.
  ('steps', 0), ('streak', 0), ('distance', 0), ('tictacgo', 0),
  -- About 4 days.
  ('journey', 2), ('checklist', 2), ('chess', 2),
  -- About 1½ weeks: the sports games.
  ('golf', 4), ('puttputt', 4), ('hoops', 4), ('horse', 4), ('bowling', 4), ('ramproll', 4),
  ('range', 4), ('pinball', 4), ('rally', 4), ('bout', 4), ('longshot', 4), ('bullseye', 4),
  ('dunk', 4), ('threept', 4), ('breakaway', 4), ('football', 4), ('shootout', 4), ('derby', 4),
  ('nets', 4),
  -- About 2½ weeks (Tracker): board & casino and team games.
  ('roulette', 5), ('slots', 5), ('craps', 5), ('houndopoly', 5), ('bingo', 5), ('soccer', 5),
  ('cricket', 5), ('baseball', 5), ('packs', 5), ('tag', 5), ('hunt', 5),
  -- About a month.
  ('seventyfive', 7), ('titlebout', 7), ('doors', 7)
on conflict (kind) do nothing;

-- Bones unlocks already earned are kept.
create table if not exists public.game_unlocks_kept (
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind public.challenge_kind not null,
  kept_at timestamptz not null default now(),
  primary key (user_id, kind)
);
alter table public.game_unlocks_kept enable row level security;
insert into public.game_unlocks_kept (user_id, kind)
  select p.id, g.kind
  from public.profiles p
  join public.challenge_unlock_gates g on coalesce(p.bones_earned_total, 0) >= g.bones_required
on conflict do nothing;

create table if not exists public.game_level_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  what text not null check (what in ('locked_tap', 'see_coming', 'levelup_start', 'push_open', 'start_refused')),
  kind text,
  at timestamptz not null default now()
);
create index if not exists game_level_events_at on public.game_level_events (at);
alter table public.game_level_events enable row level security;

-- A level that opened games, for the push and Admin.
create table if not exists public.game_level_reached (
  user_id uuid not null references public.profiles(id) on delete cascade,
  level int not null,
  opened text[] not null,
  at timestamptz not null default now(),
  pushed_at timestamptz,
  push_done boolean not null default false,
  primary key (user_id, level)
);
create index if not exists game_level_reached_due on public.game_level_reached (at) where not push_done;
alter table public.game_level_reached enable row level security;

-- ── Who can start what ──

create or replace function public.game_min_level(p_kind public.challenge_kind)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select g.min_level from public.game_levels g where g.kind = p_kind), 0);
$$;
revoke execute on function public.game_min_level(public.challenge_kind) from public, anon, authenticated;

-- Admins and test accounts start anything.
create or replace function public.game_level_bypass(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = p_user), false)
      or public.is_test_account(p_user);
$$;
revoke execute on function public.game_level_bypass(uuid) from public, anon, authenticated;

create or replace function public.challenge_unlock_guard()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  need int;
  have int;
  lvl int;
begin
  -- Global challenges are for everyone; server jobs have no caller.
  if new.is_global or auth.uid() is null or new.created_by is distinct from auth.uid() then
    return new;
  end if;
  if coalesce((select c.enabled from public.game_level_config c), false) then
    need := public.game_min_level(new.kind);
    if need <= 0 or public.game_level_bypass(new.created_by) then
      return new;
    end if;
    if exists (select 1 from public.game_unlocks_kept k where k.user_id = new.created_by and k.kind = new.kind) then
      return new;
    end if;
    select public.level_for_xp(coalesce(p.xp_total, 0)) into lvl from public.profiles p where p.id = new.created_by;
    if coalesce(lvl, 0) < need then
      raise exception 'You can start this game at Level %. You can still join one.', need;
    end if;
    return new;
  end if;
  -- Levels off: the Bones gates, as 0217.
  select g.bones_required into need from public.challenge_unlock_gates g where g.kind = new.kind;
  if need is null then
    return new;
  end if;
  select coalesce(p.bones_earned_total, 0) into have from public.profiles p where p.id = new.created_by;
  if coalesce(have, 0) < need then
    raise exception 'This game opens at % Bones earned by playing.', need;
  end if;
  return new;
end;
$$;
revoke execute on function public.challenge_unlock_guard() from public, anon, authenticated;

-- ── A level that opens games ──

create or replace function public.game_levels_on_xp()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  was int;
  now_lvl int;
  opened text[];
begin
  was := public.level_for_xp(coalesce(old.xp_total, 0));
  now_lvl := public.level_for_xp(coalesce(new.xp_total, 0));
  if now_lvl <= was then
    return null;
  end if;
  select array_agg(g.kind::text order by g.kind::text) into opened
  from public.game_levels g
  where g.min_level > was and g.min_level <= now_lvl and g.min_level > 0;
  if opened is not null then
    insert into public.game_level_reached (user_id, level, opened)
    values (new.id, now_lvl, opened)
    on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.game_levels_on_xp() from public, anon, authenticated;
drop trigger if exists game_levels_on_xp on public.profiles;
create trigger game_levels_on_xp after update of xp_total on public.profiles
  for each row when (new.xp_total > old.xp_total)
  execute procedure public.game_levels_on_xp();

-- "Level 4: 19 new games to start"
create or replace function public.game_level_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
  sent boolean;
  first_names text;
begin
  if not coalesce((select c.enabled and c.push from public.game_level_config c), false) then
    return 0;
  end if;
  -- Two days to find a waking hour, then let it go.
  update public.game_level_reached set push_done = true
    where not push_done and at < now() - interval '2 days';
  for r in
    select g.* from public.game_level_reached g
    where not g.push_done
    order by g.at
    limit 500
  loop
    -- Only the highest level waiting for a person.
    if exists (select 1 from public.game_level_reached o where o.user_id = r.user_id and not o.push_done and o.level > r.level) then
      update public.game_level_reached set push_done = true where user_id = r.user_id and level = r.level;
      continue;
    end if;
    first_names := public.game_level_names(r.opened);
    sent := public.board_push(
      r.user_id, 'level_games',
      'Level ' || r.level || ': ' ||
        case when cardinality(r.opened) = 1 then 'a new game to start' else cardinality(r.opened) || ' new games to start' end,
      first_names || '. Start one with friends.',
      jsonb_build_object('type', 'game_levels', 'level', r.level));
    if sent then
      update public.game_level_reached set push_done = true, pushed_at = now() where user_id = r.user_id and level = r.level;
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.game_level_push_due() from public, anon, authenticated;

-- The games' names for a push: "Golf, Putt-Putt and 17 more".
create or replace function public.game_level_names(p_kinds text[])
returns text
language sql
immutable
as $$
  with names as (
    select k, case k
      when 'golf' then 'Golf' when 'puttputt' then 'Putt-Putt' when 'horse' then 'H-O-R-S-E'
      when 'bowling' then 'Kennel Lanes' when 'range' then 'Hound Range' when 'pinball' then 'Hound Pinball'
      when 'hoops' then 'Hoops' when 'ramproll' then 'Ramp Roll' when 'dunk' then 'Hound Dunk'
      when 'roulette' then 'Hound Roulette' when 'slots' then 'Paw Slots' when 'craps' then 'Hound Craps'
      when 'houndopoly' then 'Houndopoly' when 'bingo' then 'Bingo' when 'soccer' then 'Soccer'
      when 'cricket' then 'Cricket' when 'baseball' then 'Baseball' when 'journey' then 'Journeys'
      when 'checklist' then 'Checklist' when 'chess' then 'Hound Chess' when 'seventyfive' then '75 Day'
      when 'titlebout' then 'the Title Bout' when 'doors' then 'Daily Doors' when 'tag' then 'Chase'
      when 'hunt' then 'Hunt' when 'packs' then 'Pack Wars' when 'rally' then 'Rally'
      when 'bout' then 'Bout' when 'longshot' then 'Long Shot' when 'bullseye' then 'Bullseye'
      when 'threept' then 'the 3-Point Contest' when 'breakaway' then 'Breakaway'
      when 'football' then 'Punt, Pass & Kick' when 'shootout' then 'the Shootout' when 'derby' then 'the Derby'
      when 'nets' then 'Cricket Nets' else initcap(k) end as nm,
      ord
    from unnest(p_kinds) with ordinality as u(k, ord)
  ),
  firsts as (
    select nm from names
    order by case k when 'golf' then 0 when 'puttputt' then 1 when 'horse' then 2 when 'bowling' then 3
                    when 'craps' then 4 when 'roulette' then 5 when 'soccer' then 6 when 'journey' then 7
                    when 'seventyfive' then 8 else 9 end, ord
    limit 2
  )
  select case
    when cardinality(p_kinds) <= 2 then (select string_agg(nm, ' and ') from firsts)
    else (select string_agg(nm, ', ') from firsts) || ' and ' || (cardinality(p_kinds) - 2) || ' more'
  end;
$$;
revoke execute on function public.game_level_names(text[]) from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('hound-game-levels-push');
exception when others then null;
end $$;
select cron.schedule('hound-game-levels-push', '13,43 * * * *', $$ select public.game_level_push_due(); $$);

-- ── The app's read ──

-- Every kind with its level and whether you can start it now. With levels
-- off, the Bones gates and what you've earned instead.
create or replace function public.my_game_levels()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  on_ boolean := coalesce((select c.enabled from public.game_level_config c), false);
  xp int;
  lvl int;
  earned int;
  bypass boolean;
begin
  if me is null then
    raise exception 'not signed in';
  end if;
  select coalesce(p.xp_total, 0), coalesce(p.bones_earned_total, 0) into xp, earned from public.profiles p where p.id = me;
  lvl := public.level_for_xp(coalesce(xp, 0));
  bypass := public.game_level_bypass(me);
  return jsonb_build_object(
    'on', on_,
    'level', lvl,
    'xp', coalesce(xp, 0),
    'earned', coalesce(earned, 0),
    'bypass', bypass,
    'games', (
      select coalesce(jsonb_object_agg(e0.kind::text, jsonb_build_object(
        'level', coalesce(g.min_level, 0),
        'bones', b.bones_required,
        'kept', k.kind is not null,
        'open', case
          when bypass then true
          when on_ then coalesce(g.min_level, 0) <= lvl or k.kind is not null
          else b.bones_required is null or coalesce(earned, 0) >= b.bones_required end
      )), '{}'::jsonb)
      from unnest(enum_range(null::public.challenge_kind)) as e0(kind)
      left join public.game_levels g on g.kind = e0.kind
      left join public.challenge_unlock_gates b on b.kind = e0.kind
      left join public.game_unlocks_kept k on k.user_id = me and k.kind = e0.kind
    )
  );
end;
$$;
revoke execute on function public.my_game_levels() from public, anon;
grant execute on function public.my_game_levels() to authenticated;

create or replace function public.note_game_level(p_what text, p_kind text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_what not in ('locked_tap', 'see_coming', 'levelup_start', 'push_open', 'start_refused') then
    return;
  end if;
  -- A few a minute at most.
  if (select count(*) from public.game_level_events e where e.user_id = me and e.at > now() - interval '1 minute') >= 20 then
    return;
  end if;
  insert into public.game_level_events (user_id, what, kind) values (me, p_what, left(p_kind, 40));
end;
$$;
revoke execute on function public.note_game_level(text, text) from public, anon;
grant execute on function public.note_game_level(text, text) to authenticated;

-- ── Admin ──

create or replace function public.admin_game_levels_overview()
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
    with people as (
      select p.id, public.level_for_xp(coalesce(p.xp_total, 0)) as lvl
      from public.profiles p
      where p.last_active_at > now() - interval '30 days'
        and not coalesce(p.is_test, false) and not coalesce(p.is_admin, false)
    ),
    ev as (
      select e.* from public.game_level_events e
      join people pe on pe.id = e.user_id
      where e.at > now() - interval '7 days'
    ),
    kinds as (
      select e0.kind, coalesce(g.min_level, 0) as min_level
      from (select unnest(enum_range(null::public.challenge_kind)) as kind) e0
      left join public.game_levels g on g.kind = e0.kind
    )
    select jsonb_build_object(
      'on', (select c.enabled from public.game_level_config c),
      'push', (select c.push from public.game_level_config c),
      'active_30d', (select count(*) from people),
      'by_level', jsonb_build_object(
        '0-1', (select count(*) from people where lvl <= 1),
        '2-3', (select count(*) from people where lvl between 2 and 3),
        '4', (select count(*) from people where lvl = 4),
        '5-6', (select count(*) from people where lvl between 5 and 6),
        '7+', (select count(*) from people where lvl >= 7)),
      'kept', (select count(*) from public.game_unlocks_kept),
      'locked_taps_7d', (select count(*) from ev where what = 'locked_tap'),
      'tappers_7d', (select count(distinct user_id) from ev where what = 'locked_tap'),
      'see_coming_7d', (select count(*) from ev where what = 'see_coming'),
      'refused_7d', (select count(*) from ev where what = 'start_refused'),
      'levelup_start_7d', (select count(*) from ev where what = 'levelup_start'),
      'reached_7d', (select count(distinct r.user_id) from public.game_level_reached r
                     join people pe on pe.id = r.user_id where r.at > now() - interval '7 days'),
      'pushed_7d', (select count(*) from public.game_level_reached r
                    join people pe on pe.id = r.user_id where r.pushed_at > now() - interval '7 days'),
      'push_opened_7d', (select count(*) from ev where what = 'push_open'),
      'games', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'kind', k.kind,
          'level', k.min_level,
          'can_start', (select count(*) from people pe
                        where pe.lvl >= k.min_level
                           or exists (select 1 from public.game_unlocks_kept kk where kk.user_id = pe.id and kk.kind = k.kind)),
          'made_30d', (select count(*) from public.challenges c
                       where c.kind = k.kind and not c.is_global and c.created_at > now() - interval '30 days'),
          'locked_taps_7d', (select count(*) from ev where ev.what = 'locked_tap' and ev.kind = k.kind::text)
        ) order by k.min_level, k.kind::text), '[]'::jsonb)
        from kinds k
      )
    )
  );
end;
$$;
revoke execute on function public.admin_game_levels_overview() from public, anon;
grant execute on function public.admin_game_levels_overview() to authenticated;

create or replace function public.admin_set_game_level(p_kinds text[], p_level int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if p_level is null or p_level < 0 or p_level > 50 then
    raise exception 'A level is 0 to 50.';
  end if;
  insert into public.game_levels (kind, min_level, updated_at)
    select k::public.challenge_kind, p_level, now() from unnest(p_kinds) k
  on conflict (kind) do update set min_level = excluded.min_level, updated_at = now();
end;
$$;
revoke execute on function public.admin_set_game_level(text[], int) from public, anon;
grant execute on function public.admin_set_game_level(text[], int) to authenticated;

create or replace function public.admin_set_game_levels_config(p_on boolean default null, p_push boolean default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.game_level_config
    set enabled = coalesce(p_on, enabled), push = coalesce(p_push, push), updated_at = now()
    where id;
end;
$$;
revoke execute on function public.admin_set_game_levels_config(boolean, boolean) from public, anon;
grant execute on function public.admin_set_game_levels_config(boolean, boolean) to authenticated;
