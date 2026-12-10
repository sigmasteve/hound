-- Hound: the Move board's rows keep the people tied with you (Steve, Dec
-- 2026: "Is move Board only going to show 2 users?"). 0359 picked the
-- people above you by a higher total and below you by a lower one, so
-- anyone level with you was left out: just after midnight, with most of
-- the board on 0, the card showed only the leader and you. The rows are
-- now the board's own order (by total, you first among a tie): one above
-- you and one below yesterday, two above and one below today.
--
-- Run this once, after 0360, in the SQL Editor.

create or replace function public.move_checkin_state(p_day date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_reasons_config;
  d date;
  y date;
  mine record;
  v_yesterday jsonb;
  v_today jsonb;
  v_collected jsonb;
  v_rows jsonb;
  v_gap jsonb;
  v_passed jsonb;
  v_people bigint;
  v_before bigint;
  ck public.move_checkins;
  last_on date;
  cur_streak int;
  daily_amt int;
  weekly_amt int;
  next_streak int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_reasons_config;
  if not coalesce(c.checkin_on, false) then
    return jsonb_build_object('on', false);
  end if;
  d := public.step_rank_day(p_day);
  y := d - 1;

  -- Yesterday.
  if to_regclass('pg_temp.mc_y') is null then
    create temp table mc_y (user_id uuid, steps bigint, move bigint, total bigint, place bigint, country text) on commit drop;
  end if;
  truncate mc_y;
  insert into mc_y select * from public.move_rank_totals(y, y);
  select count(*) into v_people from mc_y;
  select * into mine from mc_y where user_id = me;
  select t.place into v_before from public.move_rank_totals(y - 1, y - 1) t where t.user_id = me;
  if mine.user_id is not null then
    select coalesce(jsonb_agg(public.board_row(me, o.user_id, o.place, o.total, o.country) order by o.pos), '[]'::jsonb)
      into v_rows
      from (select m.*, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) o
      where o.pos between (select x.pos from (select m.user_id, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) x where x.user_id = me) - 1
                      and (select x.pos from (select m.user_id, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) x where x.user_id = me) + 1;
  end if;
  v_yesterday := jsonb_build_object(
    'day', y,
    'place', mine.place,
    'people', v_people,
    'total', coalesce(mine.total, 0),
    'before', v_before,
    'rows', coalesce(v_rows, '[]'::jsonb),
    'bones', public.move_checkin_bones(mine.place, mine.total));

  -- Collected today?
  select * into ck from public.move_checkins k where k.user_id = me and k.day = d;
  if ck.user_id is not null then
    v_collected := jsonb_build_object('placeBones', ck.place_bones, 'dailyBones', ck.daily_bones, 'streak', ck.streak);
  end if;

  -- The daily bonus it would pay, and the streak it keeps.
  select p.daily_bonus_last_claimed_on, p.daily_bonus_streak into last_on, cur_streak from public.profiles p where p.id = me;
  select dc.daily_bones, dc.weekly_bones into daily_amt, weekly_amt from public.daily_bonus_config dc where dc.id;
  next_streak := case when last_on = d then cur_streak when last_on = d - 1 then cur_streak + 1 else 1 end;

  -- Today, live.
  truncate mc_y;
  insert into mc_y select * from public.move_rank_totals(d, d);
  select count(*) into v_people from mc_y;
  mine := null;
  select * into mine from mc_y where user_id = me;
  if mine.user_id is not null then
    select coalesce(jsonb_agg(public.board_row(me, o.user_id, o.place, o.total, o.country) order by o.pos), '[]'::jsonb)
      into v_rows
      from (select m.*, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) o
      where o.pos between (select x.pos from (select m.user_id, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) x where x.user_id = me) - 2
                      and (select x.pos from (select m.user_id, row_number() over (order by m.total desc, (m.user_id = me) desc, m.user_id) as pos from mc_y m) x where x.user_id = me) + 1;
    -- The next place up: a friend just above you first, else anyone.
    select jsonb_build_object('name', public.board_name(me, a.user_id), 'points', a.total - mine.total + 1,
                              'place', a.place, 'walk', public.board_walk(a.total - mine.total + 1),
                              'share', round(mine.total::numeric / greatest(a.total, 1), 3))
      into v_gap
      from mc_y a
      where a.total > mine.total
      order by public.board_are_friends(me, a.user_id) and a.total - mine.total < 3000 desc, a.total asc
      limit 1;
    -- Who passed you today and is still ahead.
    select jsonb_build_object('name', public.board_name(me, bp.passer), 'at', bp.at)
      into v_passed
      from public.board_passes bp
      join mc_y a on a.user_id = bp.passer and a.total > mine.total
      where bp.kind = 'move' and bp.passed = me and bp.day = d
      order by bp.at desc
      limit 1;
    v_today := jsonb_build_object(
      'place', mine.place,
      'people', v_people,
      'total', mine.total,
      'rows', v_rows,
      'gap', v_gap,
      'passed', v_passed,
      'bonesTomorrow', public.move_checkin_bones(mine.place, mine.total));
  end if;

  return jsonb_build_object(
    'on', true,
    'day', d,
    'yesterday', v_yesterday,
    'collected', v_collected,
    'daily', jsonb_build_object(
      'claimedToday', last_on = d,
      'streak', next_streak,
      'bones', case when last_on = d then 0 when next_streak % 7 = 0 then coalesce(weekly_amt, 25) else coalesce(daily_amt, 1) end),
    'today', v_today,
    'bones', jsonb_build_object('top3', c.bones_top3, 'top10', c.bones_top10, 'moved', c.bones_moved));
end;
$$;
revoke execute on function public.move_checkin_state(date) from public, anon;
grant execute on function public.move_checkin_state(date) to authenticated;
