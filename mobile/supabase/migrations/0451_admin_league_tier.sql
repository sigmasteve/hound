-- Weekly leagues: an admin can see who's in each tier (Steve, Dec 2026: "is
-- there a way to click the Bronze / Silver / Gold buttons on top (as an
-- admin) and see the users in there?" ... "Yes I want that!").
--
-- admin_league_tier(tier, week): every league of that tier in a week (the
-- admin's own this week unless given), each with its people and points in the
-- League screen's own rows (board_row, as the admin sees names), who's moving
-- up and down, and once settled each one's result. The League screen calls it
-- when an admin taps a tier.

create or replace function public.admin_league_tier(p_tier int, p_week date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  wk date;
  v_out jsonb := '[]'::jsonb;
  l record;
  n int;
  up_n int;
  down_n int;
  v_rows jsonb;
begin
  if not coalesce((select is_admin from public.profiles where id = me), false) then
    raise exception 'Admins only.';
  end if;
  wk := coalesce(p_week, public.league_week(me));
  for l in select * from public.leagues where week = wk and tier = p_tier order by created_at loop
    select count(*) into n from public.league_members where league_id = l.id;
    up_n := public.league_up_n(n, l.tier);
    down_n := public.league_down_n(n, l.tier);
    select coalesce(jsonb_agg(public.board_row(me, s.user_id, s.place, s.total, public.country_of_user(s.user_id))
             || jsonb_build_object(
                  'zone', case when s.place <= up_n then 'up' when s.place > n - down_n then 'down' end,
                  'result', (select m.result from public.league_members m where m.league_id = l.id and m.user_id = s.user_id))
             order by s.place), '[]'::jsonb)
      into v_rows
      from public.league_standings(l.id) s;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'id', l.id, 'people', n, 'up', up_n, 'down', down_n,
      'settled', l.settled_at is not null, 'rows', v_rows));
  end loop;
  return jsonb_build_object('week', wk, 'week_no', extract(week from wk)::int, 'tier', p_tier,
    'tier_name', public.league_tier_name(p_tier),
    'people', (select count(*) from public.league_members m join public.leagues x on x.id = m.league_id
               where x.week = wk and x.tier = p_tier),
    'leagues', v_out);
end;
$$;
revoke execute on function public.admin_league_tier(int, date) from public, anon;
grant execute on function public.admin_league_tier(int, date) to authenticated;
