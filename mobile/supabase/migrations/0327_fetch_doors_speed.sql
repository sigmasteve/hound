-- 0327: Fetch Trail winds, with dog doors, and Admin sets its speed
-- (Steve, Dec 2026; mock-up claude.ai/artifact/Av7NHCQxbgz9gkB9XC9AE9, the
-- Fetch Trail board: "build it into the app on staging, reduce the speed
-- formula some and also make it an admin setting for how fast it goes ...
-- increase consistently but control it and not as fast as currently").
--
-- Speed: the trail starts at speed_start meters a second and runs
-- speed_per100 faster every 100 m, up to speed_max (defaults 9, 0.5 and 20:
-- 20 m/s at 2.2 km; it was 17 by 480 m). A rocket is half again, held under
-- 25. fetch_state hands the three to the phone; Admin → Overview → Hound →
-- Fetch Trail sets them (admin_set_fetch_config).
--
-- Dog doors: every 300 m a fence crosses the trail with two doors in it:
-- skip (+150 m), room (8 s of treats) or squirrel (a 15 s chase; caught,
-- 25 treats). The phone says which it went through when the run ends
-- (fetch_run_finish's p_doors: {skip, room, squirrel, caught}); the server
-- allows for them in its checks (150 m a skip on top of the time, 200
-- treats a treat room, 25 a squirrel caught; one door per 200 m at most) and
-- keeps them for Admin. A crash can be a fence or a root now too.
--
-- Run this once, after 0326, in the SQL Editor.

alter table public.fetch_config add column if not exists speed_start numeric not null default 9;
alter table public.fetch_config add column if not exists speed_per100 numeric not null default 0.5;
alter table public.fetch_config add column if not exists speed_max numeric not null default 20;
alter table public.fetch_config drop constraint if exists fetch_config_speed_ok;
alter table public.fetch_config add constraint fetch_config_speed_ok
  check (speed_start between 4 and 15 and speed_per100 between 0 and 3 and speed_max between speed_start and 22);

alter table public.fetch_runs add column if not exists doors jsonb not null default '{}'::jsonb;
alter table public.fetch_runs drop constraint if exists fetch_runs_crash_check;
alter table public.fetch_runs add constraint fetch_runs_crash_check check (crash is null or crash in ('log', 'bush', 'fence', 'root', 'quit'));

create or replace function public.fetch_state(p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  c public.fetch_config;
  eq public.fetch_equipped;
begin
  select * into c from public.fetch_config where id;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  select * into eq from public.fetch_equipped where user_id = me;
  return jsonb_build_object(
    'enabled', c.enabled,
    'gear', public.fetch_gear(me, p_local_date),
    'golden_prices', to_jsonb(c.golden_prices),
    -- How fast the trail runs (0327, Admin): the start, how much faster every
    -- 100 m, and the top speed, in meters a second.
    'speed', jsonb_build_object('start', c.speed_start, 'per100', c.speed_per100, 'max', c.speed_max),
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'best', (select jsonb_build_object('score', r.score, 'meters', r.meters, 'treats', r.treats, 'golden', r.golden) from public.fetch_runs r
             where r.user_id = me and r.day = p_local_date and r.finished_at is not null order by r.score desc, r.meters desc limit 1),
    'runs_today', (select count(*) from public.fetch_runs r where r.user_id = me and r.day = p_local_date and r.finished_at is not null),
    -- Today's best run per person by score, with its meters, treats and the
    -- Golden Bones it used.
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.name, 'score', b.score, 'meters', b.meters, 'treats', b.treats,
                                          'golden', b.golden, 'me', b.user_id = me) order by b.score desc, b.meters desc)
      from (
        select * from (
          select distinct on (r.user_id) r.user_id, r.score, r.meters, r.treats, r.golden,
                 coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
          from public.fetch_runs r join public.profiles p on p.id = r.user_id
          where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
          order by r.user_id, r.score desc, r.meters desc
        ) d order by d.score desc, d.meters desc limit 10
      ) b), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;
revoke execute on function public.fetch_state(date) from public, anon;
grant execute on function public.fetch_state(date) to authenticated;

-- The run ends: its distance, treats and doors, checked against the time it
-- ran. Replaces 0325/0326's four-argument version.
drop function if exists public.fetch_run_finish(uuid, int, int, text);
create or replace function public.fetch_run_finish(p_run uuid, p_meters int, p_treats int, p_crash text, p_doors jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  secs numeric := extract(epoch from (now() - r.started_at));
  -- At most one door per 200 m the time allows (a door comes every 300 m, and
  -- after a skip's 150 m the next is at least 200 m on).
  dn int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0) + coalesce((p_doors ->> 'room')::int, 0) + coalesce((p_doors ->> 'squirrel')::int, 0), 0),
                  1 + (secs * 26 + 30)::int / 200);
  sk int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0), 0), dn);
  rm int := least(greatest(coalesce((p_doors ->> 'room')::int, 0), 0), dn - sk);
  sq int := least(greatest(coalesce((p_doors ->> 'squirrel')::int, 0), 0), dn - sk - rm);
  ca int := least(greatest(coalesce((p_doors ->> 'caught')::int, 0), 0), sq);
  m int;
  t int;
  s int;
  best int;
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30 + 150 * sk)::int);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30 + 200 * rm + 25 * ca);
  update public.fetch_runs set finished_at = now(), meters = m, treats = t,
    doors = case when sk + rm + sq > 0 then jsonb_build_object('skip', sk, 'room', rm, 'squirrel', sq, 'caught', ca) else '{}'::jsonb end,
    crash = case when p_crash in ('log', 'bush', 'fence', 'root', 'quit') then p_crash else 'quit' end where id = r.id
    returning score into s;
  select max(x.score) into best from public.fetch_runs x where x.user_id = r.user_id and x.day = r.day and x.finished_at is not null;
  return jsonb_build_object('meters', m, 'treats', t, 'score', s, 'best', best, 'new_best', s >= best and s > 0);
end;
$$;
revoke execute on function public.fetch_run_finish(uuid, int, int, text, jsonb) from public, anon;
grant execute on function public.fetch_run_finish(uuid, int, int, text, jsonb) to authenticated;

-- ── Admin: the speed and the doors ──

create or replace function public.admin_fetch_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
  c public.fetch_config;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.fetch_config where id;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'board_per', c.board_per, 'rocket_per', c.rocket_per, 'jump_per', c.jump_per, 'magnet_per', c.magnet_per,
                                 'speed_start', c.speed_start, 'speed_per100', c.speed_per100, 'speed_max', c.speed_max),
    -- The dog doors this week: each kind run through, squirrels caught, and by how many people.
    'doors_7d', (select jsonb_build_object(
                   'skip', coalesce(sum((r.doors ->> 'skip')::int), 0), 'room', coalesce(sum((r.doors ->> 'room')::int), 0),
                   'squirrel', coalesce(sum((r.doors ->> 'squirrel')::int), 0), 'caught', coalesce(sum((r.doors ->> 'caught')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.doors <> '{}'::jsonb))
                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'tried', (select count(distinct r.user_id) from public.fetch_runs r where not public.is_test_account(r.user_id)),
    'people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'runs_7d', (select count(*) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'avg_meters_7d', (select coalesce(round(avg(r.meters)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_meters_7d', (select coalesce(max(r.meters), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'avg_score_7d', (select coalesce(round(avg(r.score)), 0) from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'best_score_7d', (select coalesce(max(r.score), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_7d', (select coalesce(sum(r.golden), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_people_7d', (select count(distinct r.user_id) from public.fetch_runs r where r.started_at >= since and r.golden > 0 and not public.is_test_account(r.user_id)),
    'golden_bones_7d', (select coalesce(sum(r.golden_bones), 0) from public.fetch_runs r where r.started_at >= since and not public.is_test_account(r.user_id)),
    'golden_extra_meters_7d', (select coalesce(round(avg(r.meters) filter (where r.golden > 0) - avg(r.meters) filter (where r.golden = 0)), 0)
                                 from public.fetch_runs r where r.started_at >= since and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'packs_open_7d', (select count(*) from public.fetch_events e where e.event = 'packs_open' and e.created_at >= since),
    'packs_bought_7d', (select count(*) from public.fetch_events e where e.event = 'pack_bought' and e.created_at >= since),
    'gear_7d', (select jsonb_build_object(
                  'board', coalesce(sum((r.gear ->> 'board')::int), 0), 'rocket', coalesce(sum((r.gear ->> 'rocket')::int), 0),
                  'jump', coalesce(sum((r.gear ->> 'jump')::int), 0), 'magnet', coalesce(sum((r.gear ->> 'magnet')::int), 0))
                from public.fetch_runs r where r.started_at >= since),
    'shop_bones_7d', (select coalesce(sum(o.bones), 0) from public.fetch_owned o where o.created_at >= since),
    'shop_top', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'owners', x.n) order by x.n desc)
                          from (select i.name, count(*) as n from public.fetch_owned o join public.fetch_items i on i.id = o.item_id
                                group by i.name order by count(*) desc limit 6) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_fetch_overview() from public, anon;
grant execute on function public.admin_fetch_overview() to authenticated;

create or replace function public.admin_set_fetch_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  cfg public.fetch_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k = 'enabled' then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k in ('board_per', 'rocket_per', 'jump_per', 'magnet_per') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 1 or (p ->> k)::numeric > 1000000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'Enter a whole number of Move points from 1 to 1,000,000.';
      end if;
    elsif k in ('speed_start', 'speed_per100', 'speed_max') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a number.'; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cfg from public.fetch_config where id;
  if coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) not between 4 and 15 then
    raise exception 'The starting speed is 4 to 15 meters a second.';
  end if;
  if coalesce((p ->> 'speed_per100')::numeric, cfg.speed_per100) not between 0 and 3 then
    raise exception 'Faster by 0 to 3 meters a second every 100 m.';
  end if;
  if coalesce((p ->> 'speed_max')::numeric, cfg.speed_max) not between coalesce((p ->> 'speed_start')::numeric, cfg.speed_start) and 22 then
    raise exception 'The top speed is from the starting speed up to 22 meters a second.';
  end if;
  update public.fetch_config c set
    enabled = coalesce((p ->> 'enabled')::boolean, c.enabled),
    board_per = coalesce((p ->> 'board_per')::int, c.board_per),
    rocket_per = coalesce((p ->> 'rocket_per')::int, c.rocket_per),
    jump_per = coalesce((p ->> 'jump_per')::int, c.jump_per),
    magnet_per = coalesce((p ->> 'magnet_per')::int, c.magnet_per),
    speed_start = coalesce((p ->> 'speed_start')::numeric, c.speed_start),
    speed_per100 = coalesce((p ->> 'speed_per100')::numeric, c.speed_per100),
    speed_max = coalesce((p ->> 'speed_max')::numeric, c.speed_max),
    updated_at = now()
  where c.id;
end;
$$;
revoke execute on function public.admin_set_fetch_config(jsonb) from public, anon;
grant execute on function public.admin_set_fetch_config(jsonb) to authenticated;
