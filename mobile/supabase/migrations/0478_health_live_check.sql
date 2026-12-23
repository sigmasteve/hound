-- 0478: the live health check (Steve, Dec 2026: "on the first or second page
-- of the health connection screen, and anytime someone goes to Move->Health,
-- we can validate in real-time connectivity to pull data"; HC1-HC6 on the
-- design canvas). The phone reads a little from Apple Health or Health
-- Connect, says what came back on the welcome page's Connect Health and on
-- Health data, and counts it in 0457's log:
--   note_health_sync   takes 'live_check' (reason '<place>:<tone>' for each
--                      check, 'row:<code>' for each line that wasn't fine)
--                      and 'live_fix' (reason: the fix button tapped).
--   admin_health_check_overview(days)   Admin → Status → Health syncs:
--                      checks by place and result, the problems found, the
--                      fixes tapped; people and times, test accounts left out.
--
-- Undo: drop function public.admin_health_check_overview(int); and put back
-- 0474's note_health_sync.

-- 0474's, taking 'live_check' and 'live_fix' too.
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
    continue when k is null or k not in ('bg_run', 'bg_setup', 'bg_access', 'read_failed', 'health_ask', 'live_check', 'live_fix');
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

create or replace function public.admin_health_check_overview(p_days int default 7)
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
    'checks', coalesce((
      select jsonb_agg(jsonb_build_object('place', split_part(reason, ':', 1), 'tone', split_part(reason, ':', 2),
                                          'platform', platform, 'times', times, 'people', people)
                       order by split_part(reason, ':', 1), times desc)
      from (select reason, platform, sum(n)::int as times, count(distinct user_id)::int as people
            from public.health_sync_days
            where kind = 'live_check' and reason not like 'row:%' and day >= since
              and not public.is_test_account(user_id)
            group by reason, platform) x
    ), '[]'::jsonb),
    'problems', coalesce((
      select jsonb_agg(jsonb_build_object('code', substr(reason, 5), 'platform', platform, 'times', times, 'people', people)
                       order by people desc, times desc)
      from (select reason, platform, sum(n)::int as times, count(distinct user_id)::int as people
            from public.health_sync_days
            where kind = 'live_check' and reason like 'row:%' and day >= since
              and not public.is_test_account(user_id)
            group by reason, platform) x
    ), '[]'::jsonb),
    'fixes', coalesce((
      select jsonb_agg(jsonb_build_object('fix', reason, 'times', times, 'people', people) order by times desc)
      from (select reason, sum(n)::int as times, count(distinct user_id)::int as people
            from public.health_sync_days
            where kind = 'live_fix' and day >= since and not public.is_test_account(user_id)
            group by reason) x
    ), '[]'::jsonb),
    'people', (select count(distinct user_id)::int from public.health_sync_days
               where kind = 'live_check' and day >= since and not public.is_test_account(user_id))
  );
end;
$$;
revoke execute on function public.admin_health_check_overview(int) from public, anon;
grant execute on function public.admin_health_check_overview(int) to authenticated;
