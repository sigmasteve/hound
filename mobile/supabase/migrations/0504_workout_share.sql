-- 0504: the workout share card (Steve, Dec 2026: "I want a different share
-- card/model for my Hound workouts. I want to be able to see my 3D Hound
-- around a track, as well as the temperature ... a place for me to overlay a
-- picture or video ... should not have the QR codes or app store links ...
-- Also add calorie burn as an option. Similar to year-end review card, I
-- should be able to add metrics to the card"; WS1-WS6 on the design canvas,
-- "Build now with my picks").
--
-- The card is made on the phone (record/../workoutShare/). The server only
-- counts what people share, for Admin:
--
--   note_workout_share(...)          one share or sticker copy, with its picture,
--                                    size, sky and the metrics on it
--   admin_workout_share_overview()   Admin → Overview → Fitness → Workout share card
--
-- Run this once in the SQL Editor.

create table if not exists public.workout_shares (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.move_sessions (id) on delete set null,
  picture text not null check (picture in ('track', 'route', 'photo', 'sticker')),
  size text not null check (size in ('story', 'post', 'square')),
  -- 'auto' when the sky was left to the run's time and weather.
  sky text not null check (sky in ('auto', 'dawn', 'day', 'night')),
  sky_shown text check (sky_shown in ('dawn', 'day', 'night')),
  weather text check (weather in ('rain', 'snow')),
  metrics text[] not null default '{}',
  action text not null check (action in ('share', 'copy')),
  created_at timestamptz not null default now()
);
create index if not exists workout_shares_created on public.workout_shares (created_at);
alter table public.workout_shares enable row level security;
revoke all on public.workout_shares from anon, authenticated;

create or replace function public.note_workout_share(
  p_session uuid,
  p_picture text,
  p_size text,
  p_sky text,
  p_shown text,
  p_weather text,
  p_metrics text[],
  p_action text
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
  if p_picture not in ('track', 'route', 'photo', 'sticker') or p_size not in ('story', 'post', 'square')
     or p_sky not in ('auto', 'dawn', 'day', 'night') or p_action not in ('share', 'copy') then
    return;
  end if;
  -- Counts only: a phone that taps Share all day still writes 50 a day at most.
  if (select count(*) from public.workout_shares w where w.user_id = me and w.created_at > now() - interval '1 day') >= 50 then
    return;
  end if;
  insert into public.workout_shares (user_id, session_id, picture, size, sky, sky_shown, weather, metrics, action)
  values (
    me,
    (select s.id from public.move_sessions s where s.id = p_session and s.user_id = me),
    p_picture, p_size, p_sky,
    case when p_shown in ('dawn', 'day', 'night') then p_shown end,
    case when p_weather in ('rain', 'snow') then p_weather end,
    coalesce((select array_agg(m order by o) from unnest(coalesce(p_metrics, '{}')) with ordinality as x(m, o)
              where m = any (known) and o <= 4), '{}'),
    p_action
  );
  -- The route's own count (0321), as the old card did.
  if p_action = 'share' and p_session is not null then
    update public.move_routes
       set shares = shares + 1, last_shared_at = now()
     where session_id = p_session and user_id = me;
  end if;
end;
$$;
revoke execute on function public.note_workout_share(uuid, text, text, text, text, text, text[], text) from public, anon;
grant execute on function public.note_workout_share(uuid, text, text, text, text, text, text[], text) to authenticated;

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
      'shares_7d', (select count(*) from wk where action = 'share'),
      'copies_7d', (select count(*) from wk where action = 'copy'),
      'sky_changed_7d', (select count(*) from wk where sky <> 'auto'),
      'weather_7d', (select count(*) from wk where weather is not null),
      'pictures', coalesce((select jsonb_object_agg(picture, n) from (select picture, count(*) as n from wk group by picture) x), '{}'::jsonb),
      'sizes', coalesce((select jsonb_object_agg(size, n) from (select size, count(*) as n from wk group by size) x), '{}'::jsonb),
      'skies', coalesce((select jsonb_object_agg(coalesce(sky_shown, 'none'), n) from (select sky_shown, count(*) as n from wk group by sky_shown) x), '{}'::jsonb),
      'metrics', coalesce((
        select jsonb_agg(jsonb_build_object('metric', m, 'count', n) order by n desc, m)
        from (select m, count(*) as n from wk, unnest(wk.metrics) as m group by m) x), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_workout_share_overview() from public, anon;
grant execute on function public.admin_workout_share_overview() to authenticated;
