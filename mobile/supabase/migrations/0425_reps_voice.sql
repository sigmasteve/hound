-- 0425: the reps coach out loud (Steve, Dec 2026: the 1.4.0 build, "Yes with
-- reps coach"). On 1.4.0 your hound says its lines with text to speech
-- (expo-speech, behind HAS_SPEECH), with a "Your hound talks" switch on
-- Count reps, on by default.
--
--   rep_counts.voice          true: spoken; false: the switch was off; null:
--                             a build that can't speak (before 1.4.0).
--   note_rep_counts           takes each set's 'voice'.
--   admin_record_reps_overview  reps' voice_sets_7d, voice_off_sets_7d,
--                             voice_people_7d (Admin → Fitness → Record & reps).

alter table public.rep_counts add column if not exists voice boolean;

create or replace function public.note_rep_counts(p_session uuid, p_sets jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  st jsonb;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_session is not null and not exists (select 1 from public.move_sessions x where x.id = p_session and x.user_id = me) then
    raise exception 'That session isn''t yours.';
  end if;
  if jsonb_typeof(p_sets) is distinct from 'array' or jsonb_array_length(p_sets) > 40 then
    raise exception 'Up to 40 sets.';
  end if;
  for st in select x from jsonb_array_elements(p_sets) x loop
    continue when coalesce(st ->> 'method', '') not in ('camera', 'motion') or length(trim(coalesce(st ->> 'exercise', ''))) not between 1 and 60;
    insert into public.rep_counts (user_id, session_id, exercise, method, reps, adjusted, coach, shallow, across, sounds, voice)
      values (me, p_session, trim(st ->> 'exercise'), st ->> 'method',
              greatest(0, least(500, coalesce((st ->> 'reps')::int, 0))),
              greatest(-500, least(500, coalesce((st ->> 'adjusted')::int, 0))),
              case when st ->> 'coach' in ('hype', 'drill', 'roast') then st ->> 'coach' end,
              greatest(0, least(500, coalesce((st ->> 'shallow')::int, 0))),
              coalesce((st ->> 'across')::boolean, false),
              coalesce((st ->> 'sounds')::boolean, true),
              case when st ->> 'voice' in ('true', 'false') then (st ->> 'voice')::boolean end);
  end loop;
end;
$$;
revoke execute on function public.note_rep_counts(uuid, jsonb) from public, anon;
grant execute on function public.note_rep_counts(uuid, jsonb) to authenticated;

-- 0348's, with the coach's voice (0425).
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
      -- 0348: the hound coach. Sets by coach, the people who changed it from
      -- Hype, the reps too shallow to count, and sets counted across the room.
      'coach_7d', coalesce((
        select jsonb_object_agg(k.coach, jsonb_build_object('sets', k.n, 'people', k.people))
        from (select c.coach, count(*) as n, count(distinct c.user_id) as people from public.rep_counts c
              where c.created_at >= since and c.coach is not null group by c.coach) k), '{}'::jsonb),
      'coach_changed_people', (select count(distinct c.user_id) from public.rep_counts c where c.coach in ('drill', 'roast')),
      'shallow_7d', (select coalesce(sum(c.shallow), 0) from public.rep_counts c where c.created_at >= since),
      'across_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.across),
      'quiet_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.coach is not null and not c.sounds),
      -- 0425: the coach out loud (1.4.0). Sets on a build that can speak, with
      -- the voice on and turned off, and the people who heard it.
      'voice_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.voice),
      'voice_off_sets_7d', (select count(*) from public.rep_counts c where c.created_at >= since and c.voice = false),
      'voice_people_7d', (select count(distinct c.user_id) from public.rep_counts c where c.created_at >= since and c.voice),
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
