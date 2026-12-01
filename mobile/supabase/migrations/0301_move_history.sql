-- 0301: Move points over the last 30 days (Steve, Dec 2026: "When someone
-- syncs, how do I see their move points for the last 30 days. Can we add
-- that to YOU -> stats and records").
--
-- Move points aren't stored per day: each day's are worked out from its
-- workouts (move_day_items, 0270 and on), so a history runs that over the
-- days. One shape for both reads:
--   { days: [{day, pts, workouts, minutes}] oldest first, today last,
--     total, avg (the finished days, not today), best: {day, pts} | null,
--     active_days }
--
--   my_move_history(p_local_date, p_days)   You → Stats & records
--   admin_move_history(p_user, p_days)       Admin → a person's page (their
--                                            own today, soccer_today)
--   admin_move_history_overview()            who has looked at theirs
--
-- Run this once, after 0300, in the SQL Editor.

-- Who looked at their own history, a row a person a day (for Admin).
create table if not exists public.move_history_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.move_history_views enable row level security;
revoke all on public.move_history_views from anon, authenticated;

create or replace function public.move_history_json(p_user uuid, p_today date, p_days int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with d as (
    select g::date as day,
      (select coalesce(sum(i.pts), 0)::int from public.move_day_items(p_user, g::date) i) as pts,
      (select count(*)::int from public.move_day_items(p_user, g::date) i
        where i.kind not in ('dup', 'covered') and coalesce(i.pts, 0) > 0) as workouts,
      (select coalesce(sum(i.minutes), 0)::int from public.move_day_items(p_user, g::date) i
        where i.kind not in ('dup', 'covered') and coalesce(i.pts, 0) > 0) as minutes
    from generate_series(p_today - (greatest(1, least(90, p_days)) - 1), p_today, interval '1 day') g
  )
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'pts', d.pts, 'workouts', d.workouts, 'minutes', d.minutes) order by d.day) from d), '[]'::jsonb),
    'total', (select coalesce(sum(d.pts), 0) from d),
    'avg', (select coalesce(round(avg(d.pts)), 0) from d where d.day < p_today),
    'best', (select jsonb_build_object('day', d.day, 'pts', d.pts) from d where d.pts > 0 order by d.pts desc, d.day desc limit 1),
    'active_days', (select count(*) from d where d.pts > 0));
$$;
revoke execute on function public.move_history_json(uuid, date, int) from public, anon, authenticated;

create or replace function public.my_move_history(p_local_date date, p_days int default 30)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  today date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  -- The phone's day, kept within a day of the server's idea of it.
  today := coalesce(p_local_date, public.soccer_today(me));
  if abs(today - public.soccer_today(me)) > 1 then
    today := public.soccer_today(me);
  end if;
  insert into public.move_history_views (user_id, day) values (me, today) on conflict do nothing;
  return public.move_history_json(me, today, coalesce(p_days, 30));
end;
$$;
revoke execute on function public.my_move_history(date, int) from public, anon;
grant execute on function public.my_move_history(date, int) to authenticated;

create or replace function public.admin_move_history(p_user uuid, p_days int default 30)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'No such person.';
  end if;
  return public.move_history_json(p_user, public.soccer_today(p_user), coalesce(p_days, 30));
end;
$$;
revoke execute on function public.admin_move_history(uuid, int) from public, anon;
grant execute on function public.admin_move_history(uuid, int) to authenticated;

create or replace function public.admin_move_history_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'viewers', (select count(distinct v.user_id) from public.move_history_views v),
    'viewers_7d', (select count(distinct v.user_id) from public.move_history_views v where v.day > current_date - 7),
    'views_7d', (select count(*) from public.move_history_views v where v.day > current_date - 7));
end;
$$;
revoke execute on function public.admin_move_history_overview() from public, anon;
grant execute on function public.admin_move_history_overview() to authenticated;
