-- 0546: today on Move as a share card (Steve, Jan 2027: "a way to create a
-- share card of today's Move screen, with options to include resting heart
-- rate and breathless minutes"; MV1-MV8 on the design canvas). The card is
-- drawn on the phone; the server only counts:
--   move_shares                    one row a sheet opened or card shared
--   note_move_share(...)           the phone's count (50 a person a day at most)
--   admin_move_share_overview()    Admin → Fitness → Today's Move card
-- Safe to run before or after the app update: older phones never call it.

create table if not exists public.move_shares (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  action text not null check (action in ('open', 'share')),
  -- The picture that went out ('stats', 'yard3d', 'yard2d', 'hound', 'hound3d'); null on an open.
  picture text check (picture in ('stats', 'yard3d', 'yard2d', 'hound', 'hound3d')),
  -- Whether each health number was offered (there was a number) and switched on.
  can_resting boolean not null default false,
  resting boolean not null default false,
  can_breathless boolean not null default false,
  breathless boolean not null default false,
  workouts smallint not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists move_shares_created on public.move_shares (created_at);
alter table public.move_shares enable row level security;
revoke all on public.move_shares from anon, authenticated;

create or replace function public.note_move_share(
  p_action text,
  p_picture text,
  p_resting boolean,
  p_breathless boolean,
  p_can_resting boolean,
  p_can_breathless boolean,
  p_workouts integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_action not in ('open', 'share') then
    return;
  end if;
  if (select count(*) from public.move_shares m where m.user_id = me and m.created_at > now() - interval '1 day') >= 50 then
    return;
  end if;
  insert into public.move_shares (user_id, action, picture, can_resting, resting, can_breathless, breathless, workouts)
  values (
    me,
    p_action,
    case when p_action = 'share' and p_picture in ('stats', 'yard3d', 'yard2d', 'hound', 'hound3d') then p_picture end,
    coalesce(p_can_resting, false),
    coalesce(p_can_resting, false) and coalesce(p_resting, false),
    coalesce(p_can_breathless, false),
    coalesce(p_can_breathless, false) and coalesce(p_breathless, false),
    least(greatest(coalesce(p_workouts, 0), 0), 50)
  );
end;
$$;
revoke execute on function public.note_move_share(text, text, boolean, boolean, boolean, boolean, integer) from public, anon;
grant execute on function public.note_move_share(text, text, boolean, boolean, boolean, boolean, integer) to authenticated;

create or replace function public.admin_move_share_overview()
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
    with m as (
      select m.* from public.move_shares m
      join public.profiles p on p.id = m.user_id
      where not coalesce(p.is_test, false)
    ), wk as (select * from m where created_at >= since),
    sh as (select * from wk where action = 'share')
    select jsonb_build_object(
      'tried', (select count(distinct user_id) from m where action = 'share'),
      'people_7d', (select count(distinct user_id) from sh),
      'opens_7d', (select count(*) from wk where action = 'open'),
      'shares_7d', (select count(*) from sh),
      'pictures', coalesce((select jsonb_object_agg(picture, n) from (select picture, count(*) as n from sh group by picture) x), '{}'::jsonb),
      'resting_offered_7d', (select count(*) from sh where can_resting),
      'resting_on_7d', (select count(*) from sh where resting),
      'breathless_offered_7d', (select count(*) from sh where can_breathless),
      'breathless_on_7d', (select count(*) from sh where breathless),
      'workouts', coalesce((select jsonb_object_agg(k, n) from (
        select case when workouts = 0 then '0' when workouts = 1 then '1' when workouts = 2 then '2' else '3+' end as k, count(*) as n
        from sh group by 1) x), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_move_share_overview() from public, anon;
grant execute on function public.admin_move_share_overview() to authenticated;
