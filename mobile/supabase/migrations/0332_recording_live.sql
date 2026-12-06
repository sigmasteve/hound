-- Hound: a recording shown live on the lock screen (Steve, Dec 2026: "For
-- recording in hound, can they show up as a live display on the phone lock
-- screen"). The phone does it (an iPhone Live Activity, on 1.3.0, and
-- Android's pinned notification with the time, miles and Pause / Finish);
-- this only counts it for Admin → Overview → Fitness → Record & reps:
--
--   move_sessions.live_display   'ios' or 'android' once the recording was
--                                shown live
--   move_sessions.live_taps      taps on it that opened the recording
--   note_recording_live(session, what)   'ios' | 'android' | 'tap', the
--                                session's owner only
--
-- Run this once, after 0331, in the SQL Editor.

alter table public.move_sessions add column if not exists live_display text check (live_display in ('ios', 'android'));
alter table public.move_sessions add column if not exists live_taps int not null default 0;

create or replace function public.note_recording_live(p_session uuid, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_what not in ('ios', 'android', 'tap') then
    return;
  end if;
  if p_what = 'tap' then
    update public.move_sessions s set live_taps = s.live_taps + 1 where s.id = p_session and s.user_id = auth.uid();
  else
    update public.move_sessions s set live_display = p_what where s.id = p_session and s.user_id = auth.uid();
  end if;
end;
$$;
revoke execute on function public.note_recording_live(uuid, text) from public, anon;
grant execute on function public.note_recording_live(uuid, text) to authenticated;

-- 0321's, with the live numbers.
create or replace function public.admin_record_reps_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'record', jsonb_build_object(
      'tried', (select count(distinct r.user_id) from public.move_routes r),
      'people_7d', (select count(distinct r.user_id) from public.move_routes r where r.created_at >= since),
      'started_7d', (select count(*) from public.move_sessions s where s.kind in ('walk', 'run', 'hike', 'ride') and s.started_at >= since),
      'cancelled_7d', (select count(*) from public.move_sessions s where s.kind in ('walk', 'run', 'hike', 'ride') and s.started_at >= since and s.cancelled),
      'health_saved_7d', (select count(*) from public.move_routes r where r.created_at >= since and r.health_saved),
      'shared_people', (select count(distinct r.user_id) from public.move_routes r where r.shares > 0),
      'shared_7d', (select count(*) from public.move_routes r where r.last_shared_at >= since),
      'past_people_7d', (select count(distinct v.user_id) from public.recording_list_views v where v.viewed_at >= since),
      -- 0332: shown live on the lock screen (an iPhone Live Activity, or
      -- Android's pinned notification), and taps on it.
      'live_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.live_display is not null),
      'live_ios_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.live_display = 'ios'),
      'live_android_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.live_display = 'android'),
      'live_taps_7d', (select coalesce(sum(s.live_taps), 0) from public.move_sessions s where s.started_at >= since),
      'live_tap_people_7d', (select count(distinct s.user_id) from public.move_sessions s where s.started_at >= since and s.live_taps > 0),
      'by_kind', coalesce((
        select jsonb_object_agg(k.kind, jsonb_build_object('count', k.n, 'people', k.people, 'miles', k.miles, 'minutes', k.minutes))
        from (
          select r.kind, count(*) as n, count(distinct r.user_id) as people, round(sum(r.distance_mi), 1) as miles,
                 coalesce(sum(s.minutes), 0) as minutes
          from public.move_routes r join public.move_sessions s on s.id = r.session_id
          where r.created_at >= since group by r.kind) k), '{}'::jsonb)),
    'reps', jsonb_build_object(
      'tried', (select count(distinct c.user_id) from public.rep_counts c),
      'people_7d', (select count(distinct c.user_id) from public.rep_counts c where c.created_at >= since),
      'sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since),
      'reps_7d', (select coalesce(sum(c.reps), 0) from public.rep_counts c where c.created_at >= since),
      'camera_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.method = 'camera'),
      'motion_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.method = 'motion'),
      'adjusted_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.adjusted <> 0),
      'exercises_7d', coalesce((
        select jsonb_agg(jsonb_build_object('exercise', e.exercise, 'sets', e.n, 'reps', e.reps) order by e.n desc)
        from (select c.exercise, count(*) as n, sum(c.reps) as reps from public.rep_counts c
              where c.created_at >= since group by c.exercise order by count(*) desc limit 8) e), '[]'::jsonb),
      'events_7d', coalesce((
        select jsonb_object_agg(e.event, e.n)
        from (select v.event, count(*) as n from public.rep_events v where v.created_at >= since group by v.event) e), '{}'::jsonb)),
    'config', public.my_rep_config());
end;
$$;
revoke execute on function public.admin_record_reps_overview() from public, anon;
grant execute on function public.admin_record_reps_overview() to authenticated;
