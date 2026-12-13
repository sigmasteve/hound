-- 0399: the Move board shows usernames (Steve, Dec 2026, looking at it on
-- his brother's and his mom's phones: every stranger read "Scout 🐾", the
-- name a new hound starts with: "we should still show usernames").
--
-- Someone who isn't your friend is shown by their username (the handle
-- they picked in Hound, never their real name); with no username, by their
-- hound's name with the paw, as before. Friends keep golf_name (their
-- name, or their username when they chose to go by it), you're "You".
-- board_name serves the Move board, who passed you, its pushes and Fetch
-- Trail's target and ghosts; move_rank_board is the Move rank screen's top 10.
--
-- Run this once, after 0398.

create or replace function public.board_username(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select nullif(btrim(p.username), '') from public.profiles p where p.id = p_user;
$$;
revoke execute on function public.board_username(uuid) from public, anon, authenticated;

create or replace function public.board_name(p_viewer uuid, p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_viewer = p_user then 'You'
    when public.board_are_friends(p_viewer, p_user) then public.golf_name(p_user)
    else coalesce(public.board_username(p_user),
                  coalesce((select k.name from public.kennels k where k.user_id = p_user), 'A hound') || ' 🐾') end;
$$;
revoke execute on function public.board_name(uuid, uuid) from public, anon, authenticated;

create or replace function public.move_rank_board(p_period text default 'today', p_day date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  len int;
  d0 date;
  v_tab text := case when p_period = 'week' then 'week' else 'today' end;
  my_country text;
  v_me jsonb;
  v_top jsonb;
  v_countries jsonb;
  v_friends jsonb;
  v_hound jsonb;
  v_best jsonb;
  local_day date;
begin
  if me is null then
    raise exception 'not authorized';
  end if;
  d := public.step_rank_day(p_day);
  len := case when v_tab = 'week' then 7 else 1 end;
  d0 := d - (len - 1);
  my_country := public.country_of_user(me);

  -- Counted for Admin, on your own day.
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into local_day from public.profiles p where p.id = me;
  insert into public.move_rank_views (user_id, day, tab, n)
    values (me, coalesce(local_day, (now() at time zone 'UTC')::date), v_tab, 1)
    on conflict (user_id, day, tab) do update set n = public.move_rank_views.n + 1;

  if to_regclass('pg_temp.mr_now') is null then
    create temp table mr_now (user_id uuid, steps bigint, move bigint, total bigint, place bigint, country text) on commit drop;
  end if;
  truncate mr_now;
  insert into mr_now select * from public.move_rank_totals(d0, d);

  if to_regclass('pg_temp.mr_circle') is null then
    create temp table mr_circle (user_id uuid primary key) on commit drop;
  end if;
  truncate mr_circle;
  insert into mr_circle
    select me
    union
    select case when f.requester_id = me then f.recipient_id else f.requester_id end
    from public.friendships f
    where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me);

  -- You.
  select jsonb_build_object(
      'place', n.place,
      'people', (select count(*) from mr_now),
      'steps', n.steps,
      'move', n.move,
      'total', n.total,
      'before', (select b.place from public.move_rank_totals(d0 - len, d - len) b where b.user_id = me),
      'beforePeople', (select count(*) from public.move_rank_totals(d0 - len, d - len)),
      'country', case when my_country is not null then jsonb_build_object(
          'code', my_country,
          'name', (select cn.name from public.country_names cn where cn.code = my_country),
          'place', (select count(*) + 1 from mr_now o where o.country = my_country and o.total > n.total),
          'people', (select count(*) from mr_now o where o.country = my_country)) end)
    into v_me
    from mr_now n where n.user_id = me;
  if v_me is not null and coalesce((v_me -> 'country' ->> 'people')::int, 0) < 3 then
    v_me := v_me - 'country' || jsonb_build_object('country', null);
  end if;

  -- The top 10.
  select coalesce(jsonb_agg(jsonb_build_object(
      'place', n.place,
      -- 0399: someone who isn't a friend shows by their username, or their
      -- hound's name (with the paw) when they have none.
      'name', case when n.user_id = me then 'You'
                   when c.user_id is not null then public.golf_name(n.user_id)
                   else coalesce(public.board_username(n.user_id),
                                 (select k.name from public.kennels k where k.user_id = n.user_id), 'A hound') end,
      'hound', c.user_id is null and public.board_username(n.user_id) is null,
      'friend', c.user_id is not null and n.user_id <> me,
      'me', n.user_id = me,
      'country', n.country,
      'total', n.total) order by n.place, n.user_id), '[]'::jsonb)
    into v_top
    from (select * from mr_now order by place, user_id limit 10) n
    left join mr_circle c on c.user_id = n.user_id;

  -- Countries, by their average.
  select coalesce(jsonb_agg(x order by (x ->> 'place')::int, x ->> 'code'), '[]'::jsonb)
    into v_countries
    from (
      select jsonb_build_object(
          'code', g.country,
          'name', (select cn.name from public.country_names cn where cn.code = g.country),
          'people', g.people,
          'avg', g.avg,
          'best', g.best,
          'place', rank() over (order by g.avg desc),
          'mine', g.country = my_country) as x
      from (
        select n.country, count(*) as people, round(avg(n.total))::bigint as avg, max(n.total) as best
        from mr_now n where n.country is not null group by n.country
      ) g
    ) y;

  -- You and your friends.
  select coalesce(jsonb_agg(jsonb_build_object(
      'place', f.fplace,
      'hound', f.place,
      'name', case when f.user_id = me then 'You' else public.golf_name(f.user_id) end,
      'initials', p.initials,
      'country', f.country,
      'steps', f.steps,
      'move', f.move,
      'total', f.total,
      'me', f.user_id = me) order by f.fplace, f.user_id), '[]'::jsonb)
    into v_friends
    from (select n.*, row_number() over (order by n.total desc, n.user_id) as fplace from mr_now n join mr_circle c on c.user_id = n.user_id) f
    join public.profiles p on p.id = f.user_id;

  -- Everyone together.
  select jsonb_build_object(
      'total', coalesce(sum(n.total), 0),
      'people', count(*),
      'countries', count(distinct n.country),
      'avg', coalesce(round(avg(n.total)), 0))
    into v_hound
    from mr_now n;

  -- Today: your best place this week, and its day.
  if v_tab = 'today' then
    select jsonb_build_object('place', b.place, 'day', b.day)
      into v_best
      from (
        select dd::date as day, (select t.place from public.move_rank_totals(dd::date, dd::date) t where t.user_id = me) as place
        from generate_series(d - 6, d, interval '1 day') dd
      ) b
      where b.place is not null
      order by b.place, b.day desc
      limit 1;
  end if;

  return jsonb_build_object(
    'period', v_tab,
    'from', d0,
    'to', d,
    'me', v_me,
    'best', v_best,
    'top', v_top,
    'countries', v_countries,
    'friends', v_friends,
    'hound', v_hound);
end;
$$;
revoke execute on function public.move_rank_board(text, date) from public, anon;
grant execute on function public.move_rank_board(text, date) to authenticated;
