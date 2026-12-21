-- 0457: what each phone's Health reads and background syncs did, for Admin
-- (Steve, Dec 2026: "Is there a way or do we log when something is blocked or
-- refused. That would be great data to capture"). Android's syncs were
-- unreliable: Health Connect refused every background read (Hound didn't have
-- READ_HEALTH_DATA_IN_BACKGROUND) and its call limits turned days into 0. The
-- phone counts what happened and sends the counts in a batch; nothing here
-- slows a sync.
--
--   health_sync_days   a person's day: platform, kind, reason, how many times,
--                      the last time and its error, the app version. One row
--                      a person, day, platform, kind and reason. 90 days.
--     kind 'bg_run'      a background sync: reason 'ok', 'no_session', 'no_health',
--                        'cant_read' (Health refused the read), 'failed'
--     kind 'bg_setup'    the phone wouldn't schedule background syncs:
--                        reason 'restricted' / 'unavailable' / 'failed'
--     kind 'bg_access'   Android only, once a day: whether Health Connect
--                        lets Hound read in the background ('granted' /
--                        'missing' / 'unsupported')
--     kind 'read_failed' a Health read that was refused or failed: reason
--                        'rate_limited', 'no_permission', 'background',
--                        'history' (older than Health Connect's 30 days),
--                        'unavailable' or 'error'; detail is the data type
--                        and the error
--   note_health_sync(p_rows jsonb)   from the app, its counts since it last sent
--   admin_health_sync_overview(p_days)   Admin → Overview → Status → Health syncs
--
-- Run this once, after 0456, in the SQL Editor.

create table if not exists public.health_sync_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  platform text not null,
  kind text not null,
  reason text not null,
  n int not null default 0,
  bg_n int not null default 0,
  last_at timestamptz not null default now(),
  last_detail text,
  app_version text,
  primary key (user_id, day, platform, kind, reason)
);
create index if not exists health_sync_days_day on public.health_sync_days (day);
alter table public.health_sync_days enable row level security;
revoke all on public.health_sync_days from public, anon, authenticated;

-- From the app: [{day, kind, reason, n, bg_n, at, detail}], with the platform
-- and version once. Unknown kinds and reasons are dropped, not refused, so a
-- newer app's new reason never fails the batch.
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
    continue when k is null or k not in ('bg_run', 'bg_setup', 'bg_access', 'read_failed');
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

-- Admin: the last p_days days, test accounts left out.
create or replace function public.admin_health_sync_overview(p_days int default 7)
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
  return (
    with h as (
      select h.* from public.health_sync_days h
      where h.day >= since and not public.is_test_account(h.user_id)
    ),
    -- Each person's latest Android answer on background access.
    access as (
      select distinct on (user_id) user_id, reason from h
      where kind = 'bg_access' order by user_id, day desc, last_at desc
    )
    select jsonb_build_object(
      'days', greatest(1, least(coalesce(p_days, 7), 90)),
      'reporting', (select count(distinct user_id) from h),
      'by_platform', coalesce((
        select jsonb_agg(jsonb_build_object('platform', platform, 'people', people) order by people desc)
        from (select platform, count(distinct user_id)::int as people from h group by platform) x
      ), '[]'::jsonb),
      'bg_runs', coalesce((
        select jsonb_agg(jsonb_build_object('platform', platform, 'reason', reason, 'runs', runs, 'people', people)
                         order by platform, runs desc)
        from (select platform, reason, sum(n)::int as runs, count(distinct user_id)::int as people
              from h where kind in ('bg_run', 'bg_setup') group by platform, reason) x
      ), '[]'::jsonb),
      'bg_access', jsonb_build_object(
        'granted', (select count(*) from access where reason = 'granted'),
        'missing', (select count(*) from access where reason = 'missing'),
        'unsupported', (select count(*) from access where reason = 'unsupported')
      ),
      'refused', coalesce((
        select jsonb_agg(jsonb_build_object('platform', platform, 'reason', reason, 'times', times, 'in_bg', in_bg,
                                            'people', people) order by times desc)
        from (select platform, reason, sum(n)::int as times, sum(bg_n)::int as in_bg,
                     count(distinct user_id)::int as people
              from h where kind = 'read_failed' group by platform, reason) x
      ), '[]'::jsonb),
      'people', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', x.user_id, 'name', coalesce(p.name, 'Someone'), 'platform', x.platform,
                 'version', x.version, 'refused', x.refused, 'bg_ok', x.bg_ok, 'bg_skipped', x.bg_skipped,
                 'top_reason', x.top_reason, 'last_at', x.last_at, 'last_detail', x.last_detail,
                 'bg_access', (select reason from access a where a.user_id = x.user_id))
               order by x.refused + x.bg_skipped desc, x.last_at desc)
        from (
          select user_id,
                 (array_agg(platform order by last_at desc))[1] as platform,
                 (array_agg(app_version order by last_at desc) filter (where app_version is not null))[1] as version,
                 coalesce(sum(n) filter (where kind = 'read_failed'), 0)::int as refused,
                 coalesce(sum(n) filter (where kind = 'bg_run' and reason = 'ok'), 0)::int as bg_ok,
                 coalesce(sum(n) filter (where kind in ('bg_run', 'bg_setup') and reason <> 'ok'), 0)::int as bg_skipped,
                 (array_agg(reason order by n desc) filter (where kind = 'read_failed' or (kind in ('bg_run', 'bg_setup') and reason <> 'ok')))[1] as top_reason,
                 max(last_at) as last_at,
                 (array_agg(last_detail order by last_at desc) filter (where last_detail is not null))[1] as last_detail
          from h group by user_id
          having coalesce(sum(n) filter (where kind = 'read_failed' or (kind in ('bg_run', 'bg_setup') and reason <> 'ok')), 0) > 0
          order by coalesce(sum(n) filter (where kind = 'read_failed' or (kind in ('bg_run', 'bg_setup') and reason <> 'ok')), 0) desc, max(last_at) desc
          limit 50
        ) x
        join public.profiles p on p.id = x.user_id
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_health_sync_overview(int) from public, anon;
grant execute on function public.admin_health_sync_overview(int) to authenticated;
