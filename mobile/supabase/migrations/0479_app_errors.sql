-- 0479: app errors, so Admin sees when Hound breaks on someone's phone.
--
-- Steve, Dec 2026, getting ready for the Jan 1 launch: "Let's build the app
-- crashes work". Until now a JavaScript error only reached the console: the
-- one ErrorBoundary showed "Something went wrong" and nobody heard about it.
-- The phone now keeps each error (a screen that failed to draw, any other
-- uncaught JavaScript error, and whether it closed the app) and sends them
-- the next time Hound opens (`note_app_errors`). Admin → Overview → Status →
-- App errors groups them by message (`admin_app_errors_overview`): how often,
-- how many people, which versions and screens, the latest stack, and the last
-- ones to come in. Native crashes (Swift, Kotlin) never reach JavaScript, so
-- they still come from the phone's crash files.
--
-- Kept 30 days. At most 50 rows a person a day: the same error again that
-- day adds to its row's count instead. Test accounts are left out of Admin.

create table if not exists public.app_errors (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  day date not null default (now() at time zone 'utc')::date,
  kind text not null check (kind in ('render', 'js', 'fatal')),
  message text not null,
  stack text,
  screen text,
  app_version text,
  ota_update_id text,
  platform text,
  os_version text,
  fingerprint text not null,
  times int not null default 1
);

create index if not exists app_errors_at on public.app_errors (at);
create index if not exists app_errors_user_day on public.app_errors (user_id, day, fingerprint);

alter table public.app_errors enable row level security;
revoke all on public.app_errors from public, anon, authenticated;

-- One error's group: its kind and message, numbers and quoted bits taken
-- out so "id 41" and "id 97" are one error.
create or replace function public.app_error_fingerprint(p_kind text, p_message text)
returns text
language sql
immutable
set search_path = public
as $$
  select md5(coalesce(p_kind, '') || ':' ||
    regexp_replace(regexp_replace(left(coalesce(p_message, ''), 300), '"[^"]*"|''[^'']*''', '"…"', 'g'), '[0-9]+', '#', 'g'));
$$;

revoke execute on function public.app_error_fingerprint(text, text) from public, anon, authenticated;

-- The phone's batch: up to 20 errors, each
--   { kind, message, stack, screen, app_version, ota_update_id, platform,
--     os_version, at }
-- Returns how many were taken (all of them, counted or capped), so the phone
-- can forget them.
create or replace function public.note_app_errors(p_errors jsonb)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  e jsonb;
  v_kind text;
  v_msg text;
  v_at timestamptz;
  v_day date;
  v_fp text;
  v_taken int := 0;
begin
  if v_user is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_errors is null or jsonb_typeof(p_errors) <> 'array' then
    return 0;
  end if;

  for e in select value from jsonb_array_elements(p_errors) with ordinality as x(value, n) where n <= 20 loop
    v_taken := v_taken + 1;
    if jsonb_typeof(e) <> 'object' then continue; end if;
    v_kind := case when e->>'kind' in ('render', 'js', 'fatal') then e->>'kind' else 'js' end;
    v_msg := left(coalesce(nullif(btrim(e->>'message'), ''), 'Unknown error'), 500);
    begin
      v_at := (e->>'at')::timestamptz;
    exception when others then
      v_at := null;
    end;
    if v_at is null or v_at > now() + interval '5 minutes' or v_at < now() - interval '14 days' then
      v_at := now();
    end if;
    v_day := (v_at at time zone 'utc')::date;
    v_fp := public.app_error_fingerprint(v_kind, v_msg);

    update public.app_errors
       set times = times + 1, at = greatest(at, v_at)
     where id = (select id from public.app_errors
                  where user_id = v_user and day = v_day and fingerprint = v_fp
                  order by id desc limit 1);
    if found then continue; end if;

    if (select count(*) from public.app_errors where user_id = v_user and day = v_day) >= 50 then
      continue;
    end if;

    insert into public.app_errors
      (user_id, at, day, kind, message, stack, screen, app_version, ota_update_id, platform, os_version, fingerprint)
    values
      (v_user, v_at, v_day, v_kind, v_msg, left(e->>'stack', 4000), left(e->>'screen', 80),
       left(e->>'app_version', 40), left(e->>'ota_update_id', 80), left(e->>'platform', 20),
       left(e->>'os_version', 40), v_fp);
  end loop;

  -- Keep 30 days. A small batch each time keeps it cheap.
  delete from public.app_errors
   where id in (select id from public.app_errors where at < now() - interval '30 days' order by id limit 200);

  return v_taken;
end;
$$;

revoke execute on function public.note_app_errors(jsonb) from public, anon;
grant execute on function public.note_app_errors(jsonb) to authenticated;

-- Admin → Overview → Status → App errors, over the last p_days (1 to 30).
create or replace function public.admin_app_errors_overview(p_days int default 7)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_days int := greatest(1, least(30, coalesce(p_days, 7)));
  v_from timestamptz := now() - make_interval(days => greatest(1, least(30, coalesce(p_days, 7))));
  v_today date := (now() at time zone 'utc')::date;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;

  return (
    with e as (
      select a.*, coalesce(nullif(p.username, ''), p.name) as who
        from public.app_errors a
        join public.profiles p on p.id = a.user_id
       where a.at >= v_from
         and not public.is_test_account(a.user_id)
    ),
    g as (
      select fingerprint,
             (array_agg(kind order by at desc))[1] as kind,
             (array_agg(message order by at desc))[1] as message,
             (array_agg(stack order by at desc) filter (where stack is not null))[1] as stack,
             sum(times)::int as total,
             count(distinct user_id)::int as people,
             min(at) as first_at,
             max(at) as last_at,
             bool_or(kind = 'fatal') as fatal,
             array_agg(distinct screen) filter (where screen is not null) as screens,
             array_agg(distinct coalesce(app_version, '?') || coalesce(' · ' || left(ota_update_id, 8), '')) as versions,
             array_agg(distinct platform) filter (where platform is not null) as platforms
        from e
       group by fingerprint
    )
    select jsonb_build_object(
      'days', v_days,
      'total', coalesce((select sum(times) from e), 0),
      'people', (select count(distinct user_id) from e),
      'fatal', coalesce((select sum(times) from e where kind = 'fatal'), 0),
      'today', coalesce((select sum(times) from e where day = v_today), 0),
      'today_people', (select count(distinct user_id) from e where day = v_today),
      'by_version', coalesce((
        select jsonb_agg(v order by v->>'last_at' desc)
          from (select jsonb_build_object(
                         'version', coalesce(app_version, '?'),
                         'platform', coalesce(platform, '?'),
                         'ota', left(ota_update_id, 8),
                         'total', sum(times),
                         'people', count(distinct user_id),
                         'last_at', max(at)) as v
                  from e
                 group by app_version, platform, left(ota_update_id, 8)
                 order by max(at) desc
                 limit 12) x), '[]'::jsonb),
      'groups', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'fingerprint', fingerprint, 'kind', kind, 'message', message, 'stack', stack,
                 'total', total, 'people', people, 'first_at', first_at, 'last_at', last_at,
                 'fatal', fatal, 'screens', coalesce(to_jsonb(screens), '[]'::jsonb),
                 'versions', to_jsonb(versions), 'platforms', coalesce(to_jsonb(platforms), '[]'::jsonb))
               order by people desc, total desc, last_at desc)
          from (select * from g order by people desc, total desc, last_at desc limit 30) x), '[]'::jsonb),
      'recent', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'at', at, 'who', who, 'user_id', user_id, 'kind', kind, 'message', message,
                 'screen', screen, 'version', app_version, 'platform', platform, 'times', times)
               order by at desc)
          from (select * from e order by at desc limit 15) x), '[]'::jsonb)
    )
  );
end;
$$;

revoke execute on function public.admin_app_errors_overview(int) from public, anon;
grant execute on function public.admin_app_errors_overview(int) to authenticated;
