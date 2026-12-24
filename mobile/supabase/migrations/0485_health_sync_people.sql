-- 0485: Admin → Status → Health syncs, sorted by what Steve can do about it
-- (Steve, Dec 2026, on the card's long "Who" list: two people who needed to
-- reconnect were buried among phones that were only locked; "yes" to putting
-- "Needs to reconnect" at the top and folding the rest into counts).
--
--   admin_health_sync_people(p_days)   each person with a refused read or a
--     skipped background sync in the last p_days days, in one bucket:
--       reconnect   no Health decision on this install (HealthKit code 5) or
--                   Steps not allowed, and no sign of a good read since (a
--                   count above 0 saved by the phone, 0475's steps_at, or
--                   Apple Health answering when asked again): listed
--       locked      an iPhone that was locked (code 6; nothing to do, its
--                   steps come when it's opened): a count
--       background  an Android phone refused because Hound wasn't open
--                   (until the build after 1.4.0): a count
--       reconnected was blocked like that and has read fine since: a count
--       other       anything else, listed with its reason
--
-- Each row is sorted again from its error, not only its reason: before 0474
-- the phone filed every HealthKit refusal as 'error', and Health Connect's
-- "must be in foreground" SecurityException as 'no_permission'. A background
-- run that couldn't read ('cant_read') only says why through the read
-- itself, so a person's reads decide first.
--
-- Run this once, after 0484, in the SQL Editor.

create or replace function public.health_sync_why(p_kind text, p_reason text, p_detail text, p_platform text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_kind = 'read_failed' and (p_reason = 'not_determined' or p_detail ~* 'healthkit\D+Code=5\M') then 'not_determined'
    when p_kind = 'read_failed' and (p_reason = 'locked' or p_detail ~* 'healthkit\D+Code=6\M') then 'locked'
    when p_reason = 'background' or p_detail ~* 'foreground' then 'background'
    when p_kind = 'read_failed' and (p_detail ~* 'healthkit\D+Code=4\M') then 'no_permission'
    when p_kind in ('bg_run', 'bg_setup') and p_reason = 'cant_read' then
      case p_platform when 'ios' then 'locked' when 'android' then 'background' else 'cant_read' end
    else p_reason
  end;
$$;
revoke execute on function public.health_sync_why(text, text, text, text) from public, anon, authenticated;

create or replace function public.admin_health_sync_people(p_days int default 7)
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
      select h.user_id, h.kind, h.n, h.last_at, h.last_detail, h.platform,
             public.health_sync_why(h.kind, h.reason, h.last_detail, h.platform) as why
      from public.health_sync_days h
      where h.day >= since and not public.is_test_account(h.user_id)
        and (h.kind = 'read_failed' or (h.kind in ('bg_run', 'bg_setup') and h.reason <> 'ok'))
    ),
    -- Each person's reasons added up over the days; their own reads first.
    sums as (
      select user_id, why, bool_or(kind = 'read_failed') as is_read, sum(n)::int as times,
             max(last_at) as last_at,
             (array_agg(last_detail order by last_at desc) filter (where last_detail is not null))[1] as detail
      from h group by user_id, why
    ),
    top as (
      select distinct on (user_id) user_id, why, detail
      from sums order by user_id, is_read desc, times desc, last_at desc
    ),
    -- The last time Health said there's no decision, or Steps aren't allowed.
    blocked as (
      select user_id, max(last_at) as at, min(last_at) as first_at,
             (array_agg(why order by last_at desc))[1] as why,
             (array_agg(detail order by last_at desc) filter (where detail is not null))[1] as detail
      from sums where why in ('not_determined', 'no_permission') group by user_id
    ),
    -- Any sign of a good read since.
    good as (
      select b.user_id,
             greatest(
               (select max(d.steps_at) from public.daily_step_totals d
                where d.user_id = b.user_id and d.day >= since - 1),
               (select max(a.last_at) from public.health_sync_days a
                where a.user_id = b.user_id and a.day >= since and a.kind = 'health_ask' and a.reason = 'answered'),
               (select max(a.last_at) from public.health_sync_days a
                where a.user_id = b.user_id and a.day >= since and a.kind = 'bg_run' and a.reason = 'ok')
             ) as at
      from blocked b
    ),
    people as (
      select x.user_id,
             (select hh.platform from public.health_sync_days hh where hh.user_id = x.user_id and hh.day >= since
              order by hh.last_at desc limit 1) as platform,
             (select hh.app_version from public.health_sync_days hh where hh.user_id = x.user_id and hh.day >= since
              and hh.app_version is not null order by hh.last_at desc limit 1) as version,
             (select sum(times) from sums s where s.user_id = x.user_id)::int as times,
             (select max(last_at) from sums s where s.user_id = x.user_id) as last_at,
             case
               when b.user_id is not null and (g.at is null or g.at < b.at) then 'reconnect'
               when x.why in ('not_determined', 'no_permission') then 'reconnected'
               when x.why = 'locked' then 'locked'
               when x.why = 'background' then 'background'
               else 'other'
             end as bucket,
             x.why, x.detail, b.why as blocked_why, b.first_at as blocked_since, b.detail as blocked_detail
      from top x
      left join blocked b on b.user_id = x.user_id
      left join good g on g.user_id = x.user_id
    ),
    named as (
      select pe.*, coalesce(p.name, 'Someone') as name, p.username, p.last_active_at
      from people pe join public.profiles p on p.id = pe.user_id
    )
    select jsonb_build_object(
      'reconnect', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', user_id, 'name', name, 'username', username, 'platform', platform, 'version', version,
                 'why', blocked_why, 'since', blocked_since, 'last_at', last_at, 'opened_at', last_active_at,
                 'detail', blocked_detail)
               order by last_active_at desc nulls last)
        from named where bucket = 'reconnect'
      ), '[]'::jsonb),
      'reconnected', (select count(*) from named where bucket = 'reconnected'),
      'locked', jsonb_build_object(
        'people', (select count(*) from named where bucket = 'locked'),
        'times', coalesce((select sum(times) from named where bucket = 'locked'), 0)),
      'background', jsonb_build_object(
        'people', (select count(*) from named where bucket = 'background'),
        'times', coalesce((select sum(times) from named where bucket = 'background'), 0)),
      'other', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', user_id, 'name', name, 'platform', platform, 'version', version, 'why', why,
                 'times', times, 'last_at', last_at, 'detail', detail)
               order by times desc, last_at desc)
        from (select * from named where bucket = 'other' order by times desc, last_at desc limit 40) o
      ), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_health_sync_people(int) from public, anon;
grant execute on function public.admin_health_sync_people(int) to authenticated;
