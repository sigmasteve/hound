-- 0473: counts for the Spotify and Apple Music buttons.
--
-- Run it once in the SQL Editor before the app's update.

-- Your music (Mu1-Mu3 on the design canvas; Steve, Dec 2026: "can we connect
-- or play spotify or apple music while the countdown is on"): Just stretch,
-- Breathe and Be still have Spotify and Apple Music buttons that open the app
-- (nothing is linked to an account). Each tap is counted for Admin.
create table if not exists public.music_taps (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  app text not null check (app in ('spotify', 'apple')),
  place text not null check (place in ('stretch', 'breathe', 'still')),
  at timestamptz not null default now()
);
create index if not exists music_taps_at on public.music_taps (at);
alter table public.music_taps enable row level security;
revoke all on public.music_taps from anon, authenticated;

create or replace function public.note_music(p_app text, p_place text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_app not in ('spotify', 'apple') or p_place not in ('stretch', 'breathe', 'still') then
    return;
  end if;
  insert into public.music_taps (user_id, app, place) values (auth.uid(), p_app, p_place);
end;
$$;
revoke execute on function public.note_music(text, text) from public, anon;
grant execute on function public.note_music(text, text) to authenticated;

create or replace function public.admin_music_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return (
    with m as (
      select * from public.music_taps x where x.at >= now() - interval '30 days' and not public.is_test_account(x.user_id)
    )
    select jsonb_build_object(
      'people', (select count(distinct user_id) from m),
      'taps', coalesce((select jsonb_object_agg(k, n) from (select place || '_' || app k, count(*) n from m group by 1) t), '{}'::jsonb))
  );
end;
$$;
revoke execute on function public.admin_music_overview() from public, anon;
grant execute on function public.admin_music_overview() to authenticated;
