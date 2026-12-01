-- 0303: The week in review reads Move points too (Steve, Dec 2026: "Week in
-- Review should probably be expanded to be total of Steps and Activity
-- (Move)"), through my_move_history; p_quiet keeps that read out of Admin's
-- "Looked at their last 30 days" (move_history_views), which should count
-- only the card in Stats & records.
--
-- Run this once, after 0302, in the SQL Editor.

drop function if exists public.my_move_history(date, int);
create or replace function public.my_move_history(p_local_date date, p_days int default 30, p_quiet boolean default false)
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
  if not coalesce(p_quiet, false) then
    insert into public.move_history_views (user_id, day) values (me, today) on conflict do nothing;
  end if;
  return public.move_history_json(me, today, coalesce(p_days, 30));
end;
$$;
revoke execute on function public.my_move_history(date, int, boolean) from public, anon;
grant execute on function public.my_move_history(date, int, boolean) to authenticated;
