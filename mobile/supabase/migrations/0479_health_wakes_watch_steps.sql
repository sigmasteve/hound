-- 0479: syncing while Hound is closed (1.4.1; Steve, Dec 2026: "Yes do the
-- syncing while Hound is closed into 1.4.1"; the research doc "Making
-- Hound's health syncing seamless", claude.ai/artifact/K1YNQMuy71eTzjDvnefuBh).
--
--   watch_steps            the Apple Watch sends the steps it reads for its
--                          complication. A watch on the wrist can read Health
--                          while the iPhone is locked, which the phone can't.
--                          Only ever raises: today's daily_step_totals, and
--                          today's saved day in each running challenge that
--                          counts the phone's steps. Never makes a challenge
--                          day the phone hasn't written (the phone knows each
--                          challenge's days), never lowers a number.
--   note_health_sync       takes 'bg_wake': Apple Health waking Hound for new
--                          steps or workouts (HealthKit background delivery).
--   admin_health_sync_extra the wakes by result, and the watch's sends, on
--                          Admin → Status → Health syncs.
--
-- Safe before 1.4.1 ships: nothing calls watch_steps until a 1.4.1 watch,
-- and no phone sends 'bg_wake' before it.
--
-- Run this once, after 0478, in the SQL Editor.

alter table public.watch_activity
  add column if not exists step_sends int not null default 0,
  add column if not exists step_raises int not null default 0;

-- The kinds whose days are the phone's synced steps (usesDeviceSteps in
-- src/challenges/scoring.ts: change them together).
create or replace function public.watch_steps_kind_ok(c public.challenges)
returns boolean
language sql
immutable
as $$
  select c.kind in ('steps', 'streak', 'rally', 'soccer', 'cricket', 'baseball', 'hoops', 'horse', 'golf',
                    'derby', 'shootout', 'football', 'bowling', 'ramproll', 'pinball', 'range', 'puttputt',
                    'breakaway', 'nets', 'threept', 'dunk', 'craps', 'bout', 'titlebout', 'roulette', 'chess',
                    'slots', 'longshot', 'bullseye')
      or (c.kind = 'hunt' and c.scoring_method = 'device_steps')
      or (c.kind in ('distance', 'tag') and c.distance_goal_unit = 'steps');
$$;
revoke execute on function public.watch_steps_kind_ok(public.challenges) from public, anon, authenticated;

create or replace function public.watch_steps(p_device uuid, p_secret text, p_day date, p_steps int)
returns jsonb
language plpgsql
security definer set search_path = public, extensions
as $$
declare
  u uuid := public.watch_act_as(p_device, p_secret);
  tz text;
  local_day date;
  cur int;
  raised boolean := false;
  n_days int := 0;
begin
  if p_steps is null or p_steps <= 0 then
    return jsonb_build_object('raised', false, 'challenges', 0);
  end if;
  if p_steps > 150000 then
    raise exception 'That''s more steps than a day holds.';
  end if;
  -- The person's own day, as daily_step_totals_guard (0474) allows.
  select p.time_zone into tz from public.profiles p where p.id = u;
  begin
    local_day := (now() at time zone coalesce(tz, 'America/New_York'))::date;
  exception when others then
    local_day := current_date;
  end;
  if p_day is null or p_day not between local_day - 1 and local_day + 1 then
    raise exception 'That day is not allowed.';
  end if;

  insert into public.watch_activity (user_id, day, step_sends) values (u, p_day, 1)
    on conflict (user_id, day) do update set step_sends = public.watch_activity.step_sends + 1;

  select d.steps into cur from public.daily_step_totals d where d.user_id = u and d.day = p_day;
  if cur is null or cur < p_steps then
    -- Written as the owner, so 0475's trigger leaves steps_at alone: set it
    -- here, so Today and the boards see fresh steps.
    insert into public.daily_step_totals as d (user_id, day, steps, steps_at)
    values (u, p_day, p_steps, now())
    on conflict (user_id, day) do update
      set steps = excluded.steps,
          prev_steps = d.steps,
          prev_at = d.steps_at,
          steps_at = now(),
          updated_at = now();
    raised := true;
  end if;

  -- Today's saved day in each challenge still running (or just ended: late
  -- steps count until it settles) that counts the phone's steps. A Move
  -- points challenge's day is raw_steps + Move points: its trigger
  -- (move_snapshot) takes the new steps as raw_steps and keeps the points.
  with up as (
    update public.progress_snapshots p
       set steps = p_steps
      from public.challenges c
     where p.user_id = u and p.day = p_day and c.id = p.challenge_id
       and public.watch_steps_kind_ok(c)
       and c.ends_at > now() - interval '2 days'
       and (case when c.counts = 'move' then coalesce(p.raw_steps, 0) else coalesce(p.steps, 0) end) < p_steps
    returning 1
  )
  select count(*) into n_days from up;

  if raised or n_days > 0 then
    update public.watch_activity set step_raises = step_raises + 1 where user_id = u and day = p_day;
  end if;
  return jsonb_build_object('raised', raised, 'challenges', n_days);
end;
$$;
revoke execute on function public.watch_steps(uuid, text, date, int) from public;
grant execute on function public.watch_steps(uuid, text, date, int) to anon, authenticated;

-- 0478's, with 'bg_wake'.
create or replace function public.note_health_sync(p_rows jsonb, p_platform text default null, p_version text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  plat text := case when p_platform in ('ios', 'android', 'web') then p_platform else 'other' end;
  r jsonb;
  d date;
  k text;
  why text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    return;
  end if;
  for r in select value from jsonb_array_elements(p_rows) limit 100 loop
    k := r ->> 'kind';
    why := left(coalesce(r ->> 'reason', 'error'), 40);
    continue when k is null or k not in ('bg_run', 'bg_setup', 'bg_access', 'read_failed', 'health_ask', 'live_check', 'live_fix', 'bg_wake');
    begin
      d := (r ->> 'day')::date;
    exception when others then
      d := null;
    end;
    continue when d is null or d < current_date - 7 or d > current_date + 1;
    insert into public.health_sync_days as h (user_id, day, platform, kind, reason, n, bg_n, last_at, last_detail, app_version)
    values (me, d, plat, k, why,
            greatest(1, least(coalesce((r ->> 'n')::int, 1), 5000)),
            greatest(0, least(coalesce((r ->> 'bg_n')::int, 0), 5000)),
            least(now(), coalesce((r ->> 'at')::timestamptz, now())),
            left(r ->> 'detail', 300), left(p_version, 20))
    on conflict (user_id, day, platform, kind, reason) do update
      set n = least(h.n + excluded.n, 100000),
          bg_n = least(h.bg_n + excluded.bg_n, 100000),
          last_at = greatest(h.last_at, excluded.last_at),
          last_detail = coalesce(excluded.last_detail, h.last_detail),
          app_version = coalesce(excluded.app_version, h.app_version);
  end loop;
  delete from public.health_sync_days where day < current_date - 90;
end;
$$;
revoke execute on function public.note_health_sync(jsonb, text, text) from public, anon;
grant execute on function public.note_health_sync(jsonb, text, text) to authenticated;

-- 0474's, with the wakes and the watch's sends.
create or replace function public.admin_health_sync_extra(p_days int default 7)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - greatest(1, least(coalesce(p_days, 7), 90)) + 1;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'asks', coalesce((
      select jsonb_agg(jsonb_build_object('reason', reason, 'times', times, 'people', people) order by times desc)
      from (select reason, sum(n)::int as times, count(distinct user_id)::int as people
            from public.health_sync_days
            where kind = 'health_ask' and day >= since and not public.is_test_account(user_id)
            group by reason) x
    ), '[]'::jsonb),
    'devices', jsonb_build_object(
      'iphone', (select count(*) from public.profiles where app_device = 'iphone' and not coalesce(is_test, false)),
      'ipad', (select count(*) from public.profiles where app_device = 'ipad' and not coalesce(is_test, false))
    ),
    'wakes', coalesce((
      select jsonb_agg(jsonb_build_object('reason', reason, 'times', times, 'people', people) order by times desc)
      from (select reason, sum(n)::int as times, count(distinct user_id)::int as people
            from public.health_sync_days
            where kind = 'bg_wake' and day >= since and not public.is_test_account(user_id)
            group by reason) x
    ), '[]'::jsonb),
    'watch_steps', (
      select jsonb_build_object(
        'people', count(distinct user_id) filter (where step_sends > 0),
        'sends', coalesce(sum(step_sends), 0),
        'raises', coalesce(sum(step_raises), 0),
        'raised_people', count(distinct user_id) filter (where step_raises > 0))
      from public.watch_activity
      where day >= since and not public.is_test_account(user_id)
    )
  );
end;
$$;
revoke execute on function public.admin_health_sync_extra(int) from public, anon;
grant execute on function public.admin_health_sync_extra(int) to authenticated;

-- To undo:
--   drop function public.watch_steps(uuid, text, date, int);
--   drop function public.watch_steps_kind_ok(public.challenges);
--   alter table public.watch_activity drop column step_sends, drop column step_raises;
--   and run 0478's note_health_sync and 0474's admin_health_sync_extra again.
