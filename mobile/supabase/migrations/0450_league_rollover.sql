-- Weekly leagues: moving up or down actually moves you (Steve, Dec 2026, on
-- the first Monday: "Why am I not in silver league?", 1st of 63 in Bronze and
-- still in Bronze for Week 52).
--
-- A week ends at each person's midnight, but it settles on Monday at 12:00
-- UTC (league_due). In between, the half-hourly tick (and league_state) put
-- everyone who'd moved into the new week's league, on the tier of a week that
-- had no result yet, so their old tier. league_place never looks again once
-- the row exists, so settling the week after changed nobody's tier.
--
-- Now settling a league moves each member already placed in the next week
-- onto the tier they earned (league_move: the first league of that tier with
-- room, else a new one). The row is kept, so the week's points (worked out
-- from move_board_totals by day) stay. And once, here, every unsettled week's
-- member whose last settled week says otherwise is moved the same way.

-- Move someone's row for a week onto a tier, if it isn't on it already and
-- that week hasn't settled.
create or replace function public.league_move(p_user uuid, p_week date, p_tier int)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  m public.league_members;
  v_league uuid;
begin
  select * into m from public.league_members where user_id = p_user and week = p_week for update;
  if not found or m.tier = p_tier or m.result is not null then return; end if;
  if exists (select 1 from public.leagues where id = m.league_id and settled_at is not null) then return; end if;
  select * into c from public.league_config;
  perform pg_advisory_xact_lock(hashtext('league:' || p_week || ':' || p_tier));
  select l.id into v_league from public.leagues l
    where l.week = p_week and l.tier = p_tier and l.settled_at is null
      and (select count(*) from public.league_members x where x.league_id = l.id) < c.size
    order by l.created_at limit 1;
  if v_league is null then
    insert into public.leagues (week, tier) values (p_week, p_tier) returning id into v_league;
  end if;
  update public.league_members set league_id = v_league, tier = p_tier
    where user_id = p_user and week = p_week;
end;
$$;
revoke execute on function public.league_move(uuid, date, int) from public, anon, authenticated;

-- Settle one league: places, who goes up or down, Bones; then anyone already
-- in next week's leagues goes to the tier this week gave them.
create or replace function public.league_settle(p_league uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.league_config;
  l public.leagues;
  n int;
  up_n int;
  down_n int;
  r record;
  res text;
  amt int;
begin
  select * into c from public.league_config;
  select * into l from public.leagues where id = p_league for update;
  if not found or l.settled_at is not null then return; end if;
  select count(*) into n from public.league_members where league_id = p_league;
  up_n := public.league_up_n(n, l.tier);
  down_n := public.league_down_n(n, l.tier);
  for r in select * from public.league_standings(p_league) loop
    res := case
      when r.place <= up_n and r.total > 0 then 'up'
      when l.tier > 1 and (r.place > n - down_n or r.total = 0) then 'down'
      else 'stay' end;
    amt := case when res = 'up' then c.bones_up else 0 end
         + case when r.total > 0 then coalesce((c.bones_place ->> r.place::text)::int, 0) else 0 end;
    if public.is_test_account(r.user_id) then amt := 0; end if;
    update public.league_members
      set total = r.total, place = r.place, people = n, result = res, bones = amt
      where league_id = p_league and user_id = r.user_id;
    if amt > 0 then
      update public.profiles set bones_balance = bones_balance + amt where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'league_week', 0, 0, amt);
    end if;
    if res <> 'stay' then
      perform public.league_move(r.user_id, l.week + 7,
        greatest(1, least(5, l.tier + case res when 'up' then 1 else -1 end)));
    end if;
  end loop;
  update public.leagues set settled_at = now() where id = p_league;
end;
$$;
revoke execute on function public.league_settle(uuid) from public, anon, authenticated;

-- Once: the first week settled moves its top 10 up, not 5 (Steve, Dec 2026:
-- "Yes, update 0450 to 10", so Silver starts with 10; he raises Admin's "Move
-- up each week" to 10 for the weeks after). Places 6 to 10 of each league of
-- that week who moved and stayed are moving up, with the move-up Bones like
-- the top 5 (the moment says so), and see the moment again. Never more than a
-- third of a league, as league_up_n.
do $$
declare
  c public.league_config;
  wk date;
  r record;
begin
  select * into c from public.league_config;
  select min(week) into wk from public.leagues where settled_at is not null;
  if wk is null then return; end if;
  for r in
    select m.user_id, m.week, m.league_id
    from public.league_members m
    join public.leagues l on l.id = m.league_id
    where m.week = wk and m.result = 'stay' and m.total > 0 and l.tier < 5
      and m.place <= least(10, greatest(1, m.people / 3))
  loop
    update public.league_members
      set result = 'up', seen_at = null, pushed_at = null,
          bones = bones + case when public.is_test_account(r.user_id) then 0 else c.bones_up end
      where user_id = r.user_id and week = r.week;
    if not public.is_test_account(r.user_id) and c.bones_up > 0 then
      update public.profiles set bones_balance = bones_balance + c.bones_up where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'league_week', 0, 0, c.bones_up);
    end if;
  end loop;
end;
$$;

-- Once: the weeks already placed on the wrong tier (Week 52's first Monday).
do $$
declare
  r record;
begin
  for r in
    select m.user_id, m.week,
           greatest(1, least(5, p.tier + case p.result when 'up' then 1 when 'down' then -1 else 0 end)) as want
    from public.league_members m
    join public.leagues l on l.id = m.league_id and l.settled_at is null
    join lateral (select x.tier, x.result from public.league_members x
                  where x.user_id = m.user_id and x.week < m.week and x.result is not null
                  order by x.week desc limit 1) p on true
    where m.result is null
  loop
    perform public.league_move(r.user_id, r.week, r.want);
  end loop;
end;
$$;
