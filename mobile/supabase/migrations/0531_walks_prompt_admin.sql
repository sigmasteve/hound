-- 0531: Admin's counts for the walks card (NW5; Steve, Dec 2026: the
-- "Walks not reaching Hound" card on a workout-miles challenge, and the amber
-- Walks row on Health data, mocked as NW1-NW6). The app already sends each
-- tap as note_health_sync kind 'walk_prompt' (PR 1196), reason
-- '<place>:<what>' (card:seen, card:watch, card:phone, card:ask_again,
-- card:found, card:still_none, card:hide, sheet:open_health, sheet:record,
-- health_data:watch, health_data:phone); until now the server dropped them.
--
-- admin_walks_prompt_overview: who needs it now (in a running miles challenge
-- that counts workouts, steps this week, no walk with miles from Health or a
-- watch in 30 days), what people tapped, and who got fixed (saw the card, and
-- a walk with miles reached Hound after). Counts only, test accounts out.
--
-- Run this once in the SQL Editor (any time; the app needs nothing new).

-- 0514's, taking 'walk_prompt' too.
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
    continue when k is null or k not in ('bg_run', 'bg_setup', 'bg_access', 'read_failed', 'health_ask', 'live_check', 'live_fix', 'bg_wake', 'walk_prompt');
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

create or replace function public.admin_walks_prompt_overview(p_days int default 30)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - greatest(1, least(coalesce(p_days, 30), 90)) + 1;
  res jsonb;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  with need as (
    select distinct p.id, coalesce(nullif(p.username, ''), p.name) as name,
           coalesce(p.app_device, p.app_platform) as phone
    from public.challenge_participants cp
    join public.challenges c on c.id = cp.challenge_id
    join public.profiles p on p.id = cp.user_id
    where c.kind::text = 'distance' and c.distance_goal_unit = 'miles'
      and coalesce(c.distance_source, '') <> 'all'
      and c.starts_at <= now() and c.ends_at > now()
      and not coalesce(p.is_test, false)
      and exists (select 1 from public.daily_step_totals s
                  where s.user_id = p.id and s.day >= current_date - 7 and s.steps > 0)
      and not exists (select 1 from public.workout_history w
                      where w.user_id = p.id and w.source <> 'manual' and coalesce(w.distance_mi, 0) > 0
                        and w.occurred_at > now() - interval '30 days')
  ), ev as (
    select h.user_id, h.reason, h.n, h.day, h.last_at
    from public.health_sync_days h
    join public.profiles p on p.id = h.user_id
    where h.kind = 'walk_prompt' and h.day >= since and not coalesce(p.is_test, false)
  ), seen as (
    select user_id, min(day) as first_day from ev where reason = 'card:seen' group by user_id
  ), fixed as (
    select s.user_id from seen s
    where exists (select 1 from public.workout_history w
                  where w.user_id = s.user_id and w.source <> 'manual' and coalesce(w.distance_mi, 0) > 0
                    and w.synced_at >= s.first_day::timestamptz)
  )
  select jsonb_build_object(
    'days', current_date - since + 1,
    'need_now', (select count(*) from need),
    'need', coalesce((select jsonb_agg(jsonb_build_object('user_id', id, 'name', name, 'phone', phone) order by name)
                      from (select * from need order by name limit 30) n), '[]'::jsonb),
    'seen', (select count(*) from seen),
    'fixed', (select count(*) from fixed),
    'taps', coalesce((select jsonb_agg(jsonb_build_object('what', reason, 'times', times, 'people', people) order by people desc, reason)
                      from (select reason, sum(n)::int as times, count(distinct user_id)::int as people
                            from ev group by reason) t), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;
revoke execute on function public.admin_walks_prompt_overview(int) from public, anon;
grant execute on function public.admin_walks_prompt_overview(int) to authenticated;

-- To undo: note_health_sync as in 0514, and drop admin_walks_prompt_overview.
