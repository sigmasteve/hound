-- 0474: iPhones saving 0 steps (Steve, Dec 2026: "How do I check the last
-- sync ... someone with the username Dee_Man", and the 15-33% of iPhones
-- at 0 each day behind it).
--
--   daily_step_totals_guard   yesterday by the person's own day. It took
--                             the server's (UTC) date, so from 7 PM Eastern
--                             yesterday's full count was refused and a day
--                             kept the 0 saved just after midnight.
--   profiles.app_device       'iphone' or 'ipad' (note_device, each open):
--                             an iPad counts no steps itself.
--   note_health_sync          takes 'health_ask': Apple Health asked again
--                             for a Hound with no answer on Steps.
--   admin_health_sync_extra   Admin → Health syncs: the asks, and iPhones
--                             against iPads.
--
-- Run this once, after 0473, in the SQL Editor.

-- The fast path is the old window, so most writes check nothing more;
-- otherwise the person's own date (profiles.time_zone) decides, still
-- yesterday, today and tomorrow only.
create or replace function public.daily_step_totals_guard()
returns trigger
language plpgsql
as $$
declare
  tz text;
  local_day date;
begin
  if current_user not in ('authenticated', 'anon')
     or new.day between current_date - 1 and current_date + 1 then
    return new;
  end if;
  select p.time_zone into tz from public.profiles p where p.id = new.user_id;
  begin
    local_day := (now() at time zone coalesce(tz, 'America/New_York'))::date;
  exception when others then
    local_day := current_date;
  end;
  if new.day not between local_day - 1 and local_day + 1 then
    raise exception 'That day is not allowed.';
  end if;
  return new;
end;
$$;
revoke execute on function public.daily_step_totals_guard() from public, anon, authenticated;

alter table public.profiles add column if not exists app_device text check (app_device is null or app_device in ('iphone', 'ipad'));

create or replace function public.note_device(p_device text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_device is null or p_device not in ('iphone', 'ipad') then
    return;
  end if;
  update public.profiles set app_device = p_device
    where id = auth.uid() and app_device is distinct from p_device;
end;
$$;
revoke execute on function public.note_device(text) from public, anon;
grant execute on function public.note_device(text) to authenticated;

-- 0457's, taking 'health_ask' too.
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
    continue when k is null or k not in ('bg_run', 'bg_setup', 'bg_access', 'read_failed', 'health_ask');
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

-- Admin: the asks (people and times, by answer) and who's on an iPhone or
-- an iPad, test accounts left out.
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
    )
  );
end;
$$;
revoke execute on function public.admin_health_sync_extra(int) from public, anon;
grant execute on function public.admin_health_sync_extra(int) to authenticated;
