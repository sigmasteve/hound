-- Hound: Fetch Trail's power-ups (Steve, Dec 2026: "can we add some
-- power-ups to the trail"; and "a countdown timer for the short lived
-- bonuses/gears", which is the app's alone). Found on the trail, free,
-- about one every 250-350 m: 2× Treats (8 s, every treat counts twice),
-- Slow-mo (6 s, the trail at 60%) and Shield (10 s, one crash forgiven).
--
--   fetch_run_finish takes the run's power-ups (p_powers: double, slow,
--   shield, and saved, the crashes a Shield took), at most one per 200 m
--   the run allows; each 2× Treats raises the treats it allows by 100. It
--   keeps them in fetch_runs.powers for Admin.
--   admin_fetch_overview adds powers_7d.
--
-- Run this once, after 0337, in the SQL Editor.

alter table public.fetch_runs add column if not exists powers jsonb not null default '{}'::jsonb;

-- The old five-argument one goes, so a call with five names finds this one.
drop function if exists public.fetch_run_finish(uuid, int, int, text, jsonb);

create or replace function public.fetch_run_finish(p_run uuid, p_meters int, p_treats int, p_crash text, p_doors jsonb default '{}'::jsonb,
                                                   p_powers jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.fetch_runs := public.fetch_open_run(p_run);
  secs numeric := extract(epoch from (now() - r.started_at));
  dn int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0) + coalesce((p_doors ->> 'room')::int, 0) + coalesce((p_doors ->> 'squirrel')::int, 0), 0),
                  1 + (secs * 26 + 30)::int / 200);
  sk int := least(greatest(coalesce((p_doors ->> 'skip')::int, 0), 0), dn);
  rm int := least(greatest(coalesce((p_doors ->> 'room')::int, 0), 0), dn - sk);
  sq int := least(greatest(coalesce((p_doors ->> 'squirrel')::int, 0), 0), dn - sk - rm);
  ca int := least(greatest(coalesce((p_doors ->> 'caught')::int, 0), 0), sq);
  pn int;
  pd int;
  ps int;
  ph int;
  pv int;
  m int;
  t int;
  s int;
  best int;
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30 + 150 * sk)::int);
  -- Power-ups: one per 200 m at most, then each kind within what's left.
  pn := 1 + m / 200;
  pd := least(greatest(coalesce((p_powers ->> 'double')::int, 0), 0), pn);
  ps := least(greatest(coalesce((p_powers ->> 'slow')::int, 0), 0), pn - pd);
  ph := least(greatest(coalesce((p_powers ->> 'shield')::int, 0), 0), pn - pd - ps);
  pv := least(greatest(coalesce((p_powers ->> 'saved')::int, 0), 0), ph);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30 + 200 * rm + 25 * ca + 100 * pd);
  update public.fetch_runs set finished_at = now(), meters = m, treats = t,
    doors = case when sk + rm + sq > 0 then jsonb_build_object('skip', sk, 'room', rm, 'squirrel', sq, 'caught', ca) else '{}'::jsonb end,
    powers = case when pd + ps + ph > 0 then jsonb_build_object('double', pd, 'slow', ps, 'shield', ph, 'saved', pv) else '{}'::jsonb end,
    crash = case when p_crash in ('log', 'bush', 'fence', 'root', 'quit') then p_crash else 'quit' end where id = r.id
    returning score into s;
  select max(x.score) into best from public.fetch_runs x where x.user_id = r.user_id and x.day = r.day and x.finished_at is not null;
  return jsonb_build_object('meters', m, 'treats', t, 'score', s, 'best', best, 'new_best', s >= best and s > 0);
end;
$$;
revoke execute on function public.fetch_run_finish(uuid, int, int, text, jsonb, jsonb) from public, anon;
grant execute on function public.fetch_run_finish(uuid, int, int, text, jsonb, jsonb) to authenticated;

-- ── Admin: the power-ups ──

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
    -- 0338: the power-ups picked up this week, the crashes a Shield saved,
    -- and by how many people.
    'powers_7d', (select jsonb_build_object(
                   'double', coalesce(sum((r.powers ->> 'double')::int), 0), 'slow', coalesce(sum((r.powers ->> 'slow')::int), 0),
                   'shield', coalesce(sum((r.powers ->> 'shield')::int), 0), 'saved', coalesce(sum((r.powers ->> 'saved')::int), 0),
                   'people', count(distinct r.user_id) filter (where r.powers <> '{}'::jsonb))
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
