-- 0518: the workout share video (Steve, Dec 2026: "since we have to do another
-- build for 1.4.1 and I have to pay for it, I want the video in 1.4.1"; "for
-- video round 1, only iphones"). The phone makes the MP4 itself (the
-- hound-video module, AVFoundation, iPhone 1.4.1 and later); the server only
-- counts it for Admin, beside the card's shares (0504):
--
--   note_workout_video(...)          one video shared, or one that failed, and
--                                    how long it took to make
--   admin_workout_share_overview()   now with the videos
--
-- Run this once in the SQL Editor.

alter table public.workout_shares drop constraint if exists workout_shares_picture_check;
alter table public.workout_shares add constraint workout_shares_picture_check
  check (picture in ('track', 'route', 'photo', 'sticker', 'video'));
alter table public.workout_shares drop constraint if exists workout_shares_action_check;
alter table public.workout_shares add constraint workout_shares_action_check
  check (action in ('share', 'copy', 'video_failed'));
alter table public.workout_shares add column if not exists make_ms integer;

create or replace function public.note_workout_video(
  p_session uuid,
  p_sky text,
  p_shown text,
  p_weather text,
  p_metrics text[],
  p_ok boolean,
  p_ms integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  known text[] := array['time', 'pace', 'calories', 'temp', 'steps', 'climb', 'points', 'laps'];
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_sky not in ('auto', 'dawn', 'day', 'night') then
    return;
  end if;
  if (select count(*) from public.workout_shares w where w.user_id = me and w.created_at > now() - interval '1 day') >= 50 then
    return;
  end if;
  insert into public.workout_shares (user_id, session_id, picture, size, sky, sky_shown, weather, metrics, action, make_ms)
  values (
    me,
    (select s.id from public.move_sessions s where s.id = p_session and s.user_id = me),
    'video', 'story', p_sky,
    case when p_shown in ('dawn', 'day', 'night') then p_shown end,
    case when p_weather in ('rain', 'snow') then p_weather end,
    coalesce((select array_agg(m order by o) from unnest(coalesce(p_metrics, '{}')) with ordinality as x(m, o)
              where m = any (known) and o <= 4), '{}'),
    case when coalesce(p_ok, false) then 'share' else 'video_failed' end,
    case when p_ms between 0 and 600000 then p_ms end
  );
  if coalesce(p_ok, false) and p_session is not null then
    update public.move_routes
       set shares = shares + 1, last_shared_at = now()
     where session_id = p_session and user_id = me;
  end if;
end;
$$;
revoke execute on function public.note_workout_video(uuid, text, text, text, text[], boolean, integer) from public, anon;
grant execute on function public.note_workout_video(uuid, text, text, text, text[], boolean, integer) to authenticated;

create or replace function public.admin_workout_share_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with w as (
      select w.* from public.workout_shares w
      join public.profiles p on p.id = w.user_id
      where not coalesce(p.is_test, false)
    ), wk as (select * from w where created_at >= since)
    select jsonb_build_object(
      'tried', (select count(distinct user_id) from w),
      'people_7d', (select count(distinct user_id) from wk),
      'shares_7d', (select count(*) from wk where action = 'share' and picture <> 'video'),
      'copies_7d', (select count(*) from wk where action = 'copy'),
      'sky_changed_7d', (select count(*) from wk where sky <> 'auto'),
      'weather_7d', (select count(*) from wk where weather is not null),
      'pictures', coalesce((select jsonb_object_agg(picture, n) from (select picture, count(*) as n from wk where action <> 'video_failed' group by picture) x), '{}'::jsonb),
      'sizes', coalesce((select jsonb_object_agg(size, n) from (select size, count(*) as n from wk where picture <> 'video' group by size) x), '{}'::jsonb),
      'skies', coalesce((select jsonb_object_agg(coalesce(sky_shown, 'none'), n) from (select sky_shown, count(*) as n from wk where action <> 'video_failed' group by sky_shown) x), '{}'::jsonb),
      'metrics', coalesce((
        select jsonb_agg(jsonb_build_object('metric', m, 'count', n) order by n desc, m)
        from (select m, count(*) as n from wk, unnest(wk.metrics) as m where wk.action <> 'video_failed' group by m) x), '[]'::jsonb),
      'videos_7d', (select count(*) from wk where picture = 'video' and action = 'share'),
      'video_people_7d', (select count(distinct user_id) from wk where picture = 'video' and action = 'share'),
      'video_failed_7d', (select count(*) from wk where action = 'video_failed'),
      'video_tried', (select count(distinct user_id) from w where picture = 'video' and action = 'share'),
      'video_make_s', (select round(avg(make_ms) / 1000.0, 1) from wk where picture = 'video' and action = 'share' and make_ms is not null)
    )
  );
end;
$$;
revoke execute on function public.admin_workout_share_overview() from public, anon;
grant execute on function public.admin_workout_share_overview() to authenticated;
