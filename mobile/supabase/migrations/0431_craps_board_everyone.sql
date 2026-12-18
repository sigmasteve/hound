-- 0431: Hound Craps' board shows everyone playing (Steve, Dec 2026, on a
-- 45-player Global: "Where is the rest of the leaderboard. I need to see who
-- is playing"). The Top tab held the first 25 and you; now it holds the first
-- 200 who've rolled, then everyone who's joined but not rolled yet (no place,
-- by name), so the board is the whole table. The card shows the top 3 and the
-- people either side of you with See all, and Board › opens it in full.

create or replace function public.craps_board(p_challenge uuid, p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
  g public.craps_games%rowtype;
  me_row public.craps_players%rowtype;
  mine record;
  today date;
  v_status text;
  v_field int;
  v_played int;
  v_club uuid;
  v_club_json jsonb;
  v_rows jsonb;
  v_more int;
  v_me jsonb;
  v_podium jsonb;
  v_mine_paid jsonb;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge;
  select * into g from public.craps_games where challenge_id = p_challenge;
  if c.id is null or g.challenge_id is null or c.kind::text <> 'craps' then
    raise exception 'not authorized';
  end if;
  if p_tab is null or p_tab not in ('top', 'friends', 'club') then
    raise exception 'Pick Top, Friends or My club.';
  end if;
  today := public.soccer_today(caller);
  v_status := case when c.score_settled_at is not null or now() >= c.ends_at
                        or today > public.soccer_first_day(c) + c.duration_days - 1 then 'final'
                   when now() < c.starts_at or today < public.soccer_first_day(c) then 'upcoming' else 'live' end;
  select count(*) into v_field from public.craps_players p where p.challenge_id = p_challenge;
  select count(*) into v_played from public.craps_positions(p_challenge);

  select * into me_row from public.craps_players p where p.challenge_id = p_challenge and p.user_id = caller;
  if me_row.user_id is not null then
    select x.* into mine from public.craps_positions(p_challenge) x where x.user_id = caller;
    v_me := jsonb_build_object('pos', mine.pos, 'tied', coalesce(mine.tied, false), 'net', me_row.net,
                               'rolls', me_row.rolls, 'level', me_row.level, 'best_win', me_row.best_win);
  end if;

  select cl.id into v_club
  from public.club_members cm
  join public.clubs cl on cl.id = cm.club_id and cl.removed_at is null
  where cm.user_id = caller
  order by (select count(*) from public.club_members m2
            join public.craps_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
            where m2.club_id = cl.id) desc, cl.created_at, cl.id
  limit 1;
  if v_club is not null then
    select jsonb_build_object('id', cl.id, 'name', cl.name, 'playing', (
        select count(*) from public.club_members m2
        join public.craps_players p on p.challenge_id = p_challenge and p.user_id = m2.user_id
        where m2.club_id = cl.id))
      into v_club_json from public.clubs cl where cl.id = v_club;
  end if;

  with ord as (select * from public.craps_positions(p_challenge)),
  base as (
    select p.user_id, o.pos, o.idx, o.tied
    from public.craps_players p
    left join ord o on o.user_id = p.user_id
    where p.challenge_id = p_challenge
      and case p_tab
        when 'top' then o.idx <= 200 or o.idx is null or p.user_id = caller
        when 'friends' then p.user_id = caller or public.golf_are_friends(p.user_id, caller)
        else p.user_id = caller or (v_club is not null and exists (
          select 1 from public.club_members m where m.club_id = v_club and m.user_id = p.user_id))
      end
  )
  select coalesce(jsonb_agg(public.craps_row_json(p_challenge, b.user_id, caller, b.pos, b.tied)
                            || jsonb_build_object('in_club', v_club is not null and exists (
                                 select 1 from public.club_members m where m.club_id = v_club and m.user_id = b.user_id))
                            order by b.idx nulls last, public.golf_name(b.user_id)), '[]'::jsonb)
    into v_rows
  from base b;

  if p_tab = 'top' and v_played > 200 and (mine.idx is null or mine.idx > 201) then
    select count(*) into v_more from public.craps_positions(p_challenge) o
      where o.idx > 200 and (mine.idx is null or o.idx < mine.idx);
  end if;

  if v_status = 'final' then
    select coalesce(jsonb_agg(jsonb_build_object(
        'place', x.pos, 'tied', x.tied, 'user_id', x.user_id, 'name', public.golf_name(x.user_id), 'initials', pr.initials,
        'icon_id', pr.equipped_icon_id, 'net', x.net, 'rolls', x.rolls,
        'bones', coalesce(p.place_bones, 0), 'coins', coalesce(p.place_coins, 0))
      order by x.idx), '[]'::jsonb)
      into v_podium
    from public.craps_positions(p_challenge) x
    join public.profiles pr on pr.id = x.user_id
    join public.craps_players p on p.challenge_id = p_challenge and p.user_id = x.user_id
    where x.pos <= 3;
    if me_row.user_id is not null then
      v_mine_paid := jsonb_build_object('paid', g.paid_at is not null, 'place', me_row.place,
        'place_bones', me_row.place_bones, 'place_coins', me_row.place_coins);
    end if;
  end if;

  return jsonb_build_object(
    'field', v_field, 'played', v_played, 'status', v_status,
    'ends_at', c.ends_at, 'join_closes_at', c.join_closes_at, 'days', c.duration_days,
    'day_no', greatest(1, least(c.duration_days, today - public.soccer_first_day(c) + 1)),
    'joined', me_row.user_id is not null,
    'me', v_me, 'rows', v_rows, 'more', v_more, 'club', v_club_json,
    'prizes', g.prizes,
    'podium', v_podium, 'my_prizes', v_mine_paid);
end;
$$;
revoke execute on function public.craps_board(uuid, text) from public, anon;
grant execute on function public.craps_board(uuid, text) to authenticated;
