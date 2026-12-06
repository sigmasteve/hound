-- Hound: a Fetch Trail run survives the app closing (Steve's daughter's
-- iPad, Dec 2026: the app closed at 18,103 points, after 5 Golden Bones,
-- and the run was saved with 0 m: the phone only sent the distance when a
-- run ended, and the next run's start closed the open one with nothing).
--
--   fetch_run_checkpoint  the phone saves the run's distance, treats, doors
--                         and power-ups every 10 seconds while it runs
--                         (checked against the time, as fetch_run_finish is)
--   fetch_run_start       closes a run left open with those (it always kept
--                         meters and treats; now they're the last saved)
--   fetch_close_stale     a run with nothing saved for 30 minutes ends there
--                         and then, with its last saved distance, so it's on
--                         the board even before the next run; fetch_state
--                         runs it for the caller
--
-- (The crash itself was the app's: every treat, bush and sign built its own
-- 3D shapes and nothing freed them, so a long run ran out of memory.)
--
-- Run this once, after 0338, in the SQL Editor.

alter table public.fetch_runs add column if not exists checkpoint_at timestamptz;

create or replace function public.fetch_run_checkpoint(p_run uuid, p_meters int, p_treats int, p_doors jsonb default '{}'::jsonb,
                                                       p_powers jsonb default '{}'::jsonb)
returns void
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
begin
  m := least(greatest(coalesce(p_meters, 0), 0), (secs * 26 + 30 + 150 * sk)::int);
  pn := 1 + m / 200;
  pd := least(greatest(coalesce((p_powers ->> 'double')::int, 0), 0), pn);
  ps := least(greatest(coalesce((p_powers ->> 'slow')::int, 0), 0), pn - pd);
  ph := least(greatest(coalesce((p_powers ->> 'shield')::int, 0), 0), pn - pd - ps);
  pv := least(greatest(coalesce((p_powers ->> 'saved')::int, 0), 0), ph);
  t := least(greatest(coalesce(p_treats, 0), 0), m / 2 + 30 + 200 * rm + 25 * ca + 100 * pd);
  update public.fetch_runs set meters = m, treats = t, checkpoint_at = now(),
    doors = case when sk + rm + sq > 0 then jsonb_build_object('skip', sk, 'room', rm, 'squirrel', sq, 'caught', ca) else '{}'::jsonb end,
    powers = case when pd + ps + ph > 0 then jsonb_build_object('double', pd, 'slow', ps, 'shield', ph, 'saved', pv) else '{}'::jsonb end
    where id = r.id;
end;
$$;
revoke execute on function public.fetch_run_checkpoint(uuid, int, int, jsonb, jsonb) from public, anon;
grant execute on function public.fetch_run_checkpoint(uuid, int, int, jsonb, jsonb) to authenticated;

-- A run quiet for 30 minutes (no checkpoint, or none since it started)
-- ends with what it last saved.
create or replace function public.fetch_close_stale(p_user uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.fetch_runs set finished_at = now(), meters = coalesce(meters, 0), treats = coalesce(treats, 0), crash = 'quit'
  where user_id = p_user and finished_at is null and coalesce(checkpoint_at, started_at) < now() - interval '30 minutes';
$$;
revoke execute on function public.fetch_close_stale(uuid) from public, anon, authenticated;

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
  -- 0339: a run the app never finished (it closed mid-run) ends with its
  -- last saved distance, once it has been quiet for 30 minutes.
  perform public.fetch_close_stale(me);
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
    -- Your place today among everyone's best runs, and how many ran (0328),
    -- so the screen can show where you stand outside the top 10.
    'my_place', (with bests as (
                   select distinct on (r.user_id) r.user_id, r.score, r.meters
                   from public.fetch_runs r
                   where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
                   order by r.user_id, r.score desc, r.meters desc),
                 mine as (select * from bests where bests.user_id = me)
                 select case when exists (select 1 from mine)
                   then 1 + (select count(*) from bests b, mine m where (b.score, b.meters) > (m.score, m.meters)) end),
    'runners', (select count(distinct r.user_id) from public.fetch_runs r
                where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;

revoke execute on function public.fetch_state(date) from public, anon;
grant execute on function public.fetch_state(date) to authenticated;
