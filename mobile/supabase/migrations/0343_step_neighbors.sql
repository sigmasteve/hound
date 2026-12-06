-- Hound: the Step rank tile on Today shows the people just above and below
-- you (Steve, Dec 2026: pictures for Step rank and Your challenges, option
-- 3 of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, "Faces and game icons").
-- Your rank stays among everyone on Hound (my_daily_step_rank); the faces
-- are your friends, since Hound doesn't show strangers' names or steps
-- anywhere: you and your accepted friends with steps today, by steps, and
-- the one just above you and the one just below (two below when you're on
-- top, two above when you're last). Test accounts are left out.
--
-- Run this once in the SQL Editor.

create or replace function public.my_step_neighbors(p_day date default null)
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
  ranked as (
    select t.user_id, t.steps, row_number() over (order by t.steps desc, t.user_id) as place
    from public.daily_step_totals t
    join circle c on c.user_id = t.user_id
    where t.day = d and (t.user_id = me or not public.is_test_account(t.user_id))
  )
  select jsonb_agg(jsonb_build_object(
      'place', r.place,
      'name', case when r.user_id = me then 'You' else public.golf_name(r.user_id) end,
      'initials', p.initials,
      'steps', r.steps,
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
revoke execute on function public.my_step_neighbors(date) from public, anon;
grant execute on function public.my_step_neighbors(date) to authenticated;
