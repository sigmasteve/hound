-- 0321: past walks, runs, hikes and rides (Steve, Dec 2026: "how do you
-- find my Hound workout from yesterday if I wanted to share it to social
-- media"). Move shows today's recordings (0320); Move → Your walks & rides
-- lists every one before, newest first, each with its route and Share.
--
--   my_past_recordings(p_before, p_limit)  finished recordings, newest first
--   note_recording_share(p_session)        Share was used on one
--   admin_record_reps_overview             + who shared, who looked back
--
-- Run this once, after 0320, in the SQL Editor.

alter table public.move_routes add column if not exists shares int not null default 0;
alter table public.move_routes add column if not exists last_shared_at timestamptz;

-- One row a person a day they opened the list (for Admin).
create table if not exists public.recording_list_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  viewed_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.recording_list_views enable row level security;
revoke all on public.recording_list_views from anon, authenticated;

-- Finished recordings started before p_before (all of them when null),
-- newest first, p_limit at most (1 to 50). The first page notes the look.
create or replace function public.my_past_recordings(p_before timestamptz default null, p_limit int default 20)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  n int := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_before is null and n > 1 then
    insert into public.recording_list_views (user_id) values (me)
    on conflict (user_id, day) do update set viewed_at = now();
  end if;
  return coalesce((
    select jsonb_agg(x.j order by x.started_at desc)
    from (
      select s.started_at, jsonb_build_object(
        'id', s.id,
        'source_id', s.source_id,
        'kind', r.kind,
        'started_at', s.started_at,
        'finished_at', s.finished_at,
        'minutes', s.minutes,
        'distance_mi', r.distance_mi,
        'climb_ft', r.climb_ft,
        'steps', r.steps,
        'pts', s.pts,
        'health_saved', r.health_saved,
        'shares', r.shares,
        'points', r.points
      ) as j
      from public.move_sessions s
      join public.move_routes r on r.session_id = s.id
      where s.user_id = me and s.finished_at is not null and not s.cancelled
        and (p_before is null or s.started_at < p_before)
      order by s.started_at desc
      limit n
    ) x
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_past_recordings(timestamptz, int) from public, anon;
grant execute on function public.my_past_recordings(timestamptz, int) to authenticated;

create or replace function public.note_recording_share(p_session uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  update public.move_routes
     set shares = shares + 1, last_shared_at = now()
   where session_id = p_session and user_id = auth.uid();
end;
$$;
revoke execute on function public.note_recording_share(uuid) from public, anon;
grant execute on function public.note_recording_share(uuid) to authenticated;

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

-- To undo: drop function public.my_past_recordings(timestamptz, int);
-- drop function public.note_recording_share(uuid);
-- drop table public.recording_list_views;
-- alter table public.move_routes drop column shares, drop column last_shared_at;
-- and run 0317's admin_record_reps_overview again.
