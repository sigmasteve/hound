-- Hound: Move rank (Steve, Dec 2026: "Instead of Step Rank, can we make it
-- Move Rank?"). Today's rank tile ranked by steps alone; it ranks by the
-- day's Move total now, steps + Move points, the same number as Your day's
-- Move ring, so a rider or a lifter counts as much as a walker (every new
-- game runs on Move points; CLAUDE.md).
--
--   my_daily_move_rank_change   your place among everyone on Hound today by
--                               steps + Move points, and yesterday's (the
--                               tile's "▲ 2 from yesterday"), test accounts
--                               left out, like my_daily_step_rank_change.
--   my_move_neighbors           the friends just above and below you on the
--                               same total (0343's my_step_neighbors on
--                               Move): three rows round you, with each
--                               one's steps, Move points and total.
--
-- The step ranks stay (Stats & records' daily and weekly step ranks).
--
-- Run this once, after 0345, in the SQL Editor.

create or replace function public.my_daily_move_rank_change(p_day date default null)
returns table (rank bigint, total_users bigint, yesterday_rank bigint, yesterday_total_users bigint)
language sql
stable
security definer
set search_path = public
as $$
  with today as (
    select t.user_id, rank() over (order by t.steps + public.move_points_day(t.user_id, t.day) desc) as rank, count(*) over () as total_users
    from public.daily_step_totals t
    where t.day = public.step_rank_day(p_day) and not public.is_test_account(t.user_id)
  ),
  yesterday as (
    select t.user_id, rank() over (order by t.steps + public.move_points_day(t.user_id, t.day) desc) as rank, count(*) over () as total_users
    from public.daily_step_totals t
    where t.day = public.step_rank_day(p_day) - 1 and not public.is_test_account(t.user_id)
  )
  select t.rank, t.total_users, y.rank, y.total_users
  from today t
  left join yesterday y on y.user_id = t.user_id
  where t.user_id = auth.uid();
$$;
revoke execute on function public.my_daily_move_rank_change(date) from public, anon;
grant execute on function public.my_daily_move_rank_change(date) to authenticated;

create or replace function public.my_move_neighbors(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  rows jsonb;
  pos int;
  n int;
  lo int;
begin
  if me is null then
    raise exception 'not authorized';
  end if;
  d := public.step_rank_day(p_day);
  with circle as (
    select me as user_id
    union
    select case when f.requester_id = me then f.recipient_id else f.requester_id end
    from public.friendships f
    where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
  ),
  totals as (
    select t.user_id, t.steps, public.move_points_day(t.user_id, t.day) as move
    from public.daily_step_totals t
    join circle c on c.user_id = t.user_id
    where t.day = d and (t.user_id = me or not public.is_test_account(t.user_id))
  ),
  ranked as (
    select x.*, x.steps + x.move as total, row_number() over (order by x.steps + x.move desc, x.user_id) as place
    from totals x
  )
  select jsonb_agg(jsonb_build_object(
      'place', r.place,
      'name', case when r.user_id = me then 'You' else public.golf_name(r.user_id) end,
      'initials', p.initials,
      'steps', r.steps,
      'move', r.move,
      'total', r.total,
      'me', r.user_id = me) order by r.place)
    into rows
    from ranked r join public.profiles p on p.id = r.user_id;
  n := coalesce(jsonb_array_length(rows), 0);
  pos := (select (x ->> 'place')::int from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) x where (x ->> 'me')::boolean);
  if pos is null then
    return jsonb_build_object('rows', '[]'::jsonb, 'friends', greatest(0, n));
  end if;
  -- Three rows around you: one above and one below where there are both.
  lo := greatest(1, least(pos - 1, n - 2));
  return jsonb_build_object(
    'rows', (select coalesce(jsonb_agg(x order by (x ->> 'place')::int), '[]'::jsonb)
             from jsonb_array_elements(rows) x where (x ->> 'place')::int between lo and lo + 2),
    'friends', n - 1);
end;
$$;
revoke execute on function public.my_move_neighbors(date) from public, anon;
grant execute on function public.my_move_neighbors(date) to authenticated;
