-- 0426: auto-pause on recorded walks, runs, hikes and rides (Steve, Dec 2026:
-- "if I'm running in the city and come to a red light - I shouldn't have to
-- click pause"; AP1-AP5 on the design canvas). The phone pauses and carries
-- on by itself (record/autoPause.ts); this keeps, for Admin, whether it was on
-- and the stops it made.
--
--   move_sessions.auto_pause / auto_pauses / auto_paused_s
--   note_auto_pause(session, on, count, secs)   the phone, after a recording.
--   admin_auto_pause_overview()                 Admin → Fitness → Record & reps.

alter table public.move_sessions add column if not exists auto_pause boolean;
alter table public.move_sessions add column if not exists auto_pauses int;
alter table public.move_sessions add column if not exists auto_paused_s int;

create or replace function public.note_auto_pause(p_session uuid, p_on boolean, p_count int, p_secs int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  update public.move_sessions s
     set auto_pause = coalesce(p_on, false),
         auto_pauses = greatest(0, least(500, coalesce(p_count, 0))),
         auto_paused_s = greatest(0, least(86400, coalesce(p_secs, 0)))
   where s.id = p_session and s.user_id = auth.uid() and s.kind in ('walk', 'run', 'hike', 'ride');
end;
$$;
revoke execute on function public.note_auto_pause(uuid, boolean, int, int) from public, anon;
grant execute on function public.note_auto_pause(uuid, boolean, int, int) to authenticated;

create or replace function public.admin_auto_pause_overview()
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
    'on_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.auto_pause),
    'off_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.auto_pause = false),
    'people_7d', (select count(distinct s.user_id) from public.move_sessions s where s.started_at >= since and s.auto_pause),
    'stops_7d', (select coalesce(sum(s.auto_pauses), 0) from public.move_sessions s where s.started_at >= since and s.auto_pause),
    'paused_min_7d', (select coalesce(round(sum(s.auto_paused_s) / 60.0), 0) from public.move_sessions s where s.started_at >= since and s.auto_pause),
    'with_stops_7d', (select count(*) from public.move_sessions s where s.started_at >= since and s.auto_pauses > 0),
    'by_kind', coalesce((
      select jsonb_object_agg(k.kind, jsonb_build_object('on', k.on_n, 'off', k.off_n, 'stops', k.stops))
      from (select s.kind, count(*) filter (where s.auto_pause) as on_n, count(*) filter (where s.auto_pause = false) as off_n,
                   coalesce(sum(s.auto_pauses) filter (where s.auto_pause), 0) as stops
            from public.move_sessions s where s.started_at >= since and s.auto_pause is not null group by s.kind) k), '{}'::jsonb));
end;
$$;
revoke execute on function public.admin_auto_pause_overview() from public, anon;
grant execute on function public.admin_auto_pause_overview() to authenticated;
