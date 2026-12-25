-- 0498: the 10 AM Move board push says the place alone under 50 people.
--
-- Steve, Dec 2026: "yes hide the count there as well", after the Move board on
-- Today stopped saying "2nd of 10" under 50 people (rank/boardPlace.ts,
-- BOARD_COUNT_FROM). move_board_morning (0359) titled its push "Yesterday:
-- 4th of 38"; under 50 people on yesterday's board it's now "Yesterday: 4th",
-- and from 50 it's as before. Nothing else changes.

create or replace function public.move_board_morning()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  r record;
  pl record;
  n int := 0;
  v_streak int;
  v_bones int;
begin
  select * into c from public.daily_reasons_config;
  if not (c.checkin_on and c.morning_push_on) then return 0; end if;
  for r in
    select p.id, (public.board_local_now(p.id))::date as d, p.daily_bonus_last_claimed_on as last_on, p.daily_bonus_streak as streak
    from public.profiles p
    where p.alert_board_push_enabled
      and not coalesce(p.is_test, false)
      and extract(hour from public.board_local_now(p.id)) = c.morning_hour
      and exists (select 1 from public.device_push_tokens t where t.user_id = p.id)
  loop
    continue when exists (select 1 from public.move_checkins k where k.user_id = r.id and k.day = r.d);
    continue when exists (select 1 from public.app_time_days a where a.user_id = r.id and a.day = r.d);
    continue when exists (select 1 from public.daily_push_log l where l.user_id = r.id and l.day = r.d and l.kind = 'morning');
    select t.total, (select count(*) from public.move_board_totals o where o.day = r.d - 1 and o.total > 0) as people, 0::bigint as place
      into pl
      from public.move_board_totals t where t.user_id = r.id and t.day = r.d - 1 and t.total > 0;
    continue when pl.total is null;
    -- The place as the board saw it (the live totals, not every workout
    -- worked out again): close enough for a push.
    pl.place := (select count(*) from public.move_board_totals o where o.day = r.d - 1 and o.total > pl.total) + 1;
    v_streak := case when r.last_on = r.d - 1 then r.streak else 0 end;
    v_bones := public.move_checkin_bones(pl.place, pl.total)
      + case when r.last_on = r.d then 0
             when (v_streak + 1) % 7 = 0 then coalesce((select dc.weekly_bones from public.daily_bonus_config dc where dc.id), 25)
             else coalesce((select dc.daily_bones from public.daily_bonus_config dc where dc.id), 1) end;
    if public.board_push(r.id, 'morning',
         'Yesterday: ' || public.board_ordinal(pl.place)
           || case when pl.people >= 50 then ' of ' || pl.people else '' end,
         'Your +' || v_bones || ' Bones are waiting. '
           || case when v_streak >= 2 then 'Collect them to keep your ' || v_streak || '-day streak.' else 'Collect them on Today.' end,
         jsonb_build_object('type', 'move_board')) then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.move_board_morning() from public, anon, authenticated;
