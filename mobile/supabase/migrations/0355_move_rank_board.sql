-- Hound: the Move rank screen (Steve, Dec 2026: "This move rank should take
-- us to an overall ranking card that gives a summary of folks on Hound,
-- with country flag and place and any other things you can think of").
-- Today's Move rank tile opens it. One read, for today or the last 7 days,
-- every number the same steps + Move points total as the tile (0346):
--
--   me        your place of everyone on Hound, the period before's place,
--             your steps, Move points and total, your place in your country
--             (from 3 people there), and today your best place this week.
--   top       the top 10, each with their country's flag. Friends and you by
--             name; anyone else by their hound's name (Move rank shows no
--             stranger's name, 0343).
--   countries every country moving, ranked by its average, with how many
--             people, its best total and whether it's yours.
--   friends   you and your friends, ranked, with each one's place on Hound.
--   hound     everyone together: the total moved, people, countries.
--
-- Test accounts are left out (0319). Opening it counts for Admin
-- (move_rank_views; admin_move_rank_overview, Admin → Overview → Status →
-- Move rank).
--
-- Run this once, after 0354, in the SQL Editor.

create table if not exists public.move_rank_views (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  tab text not null check (tab in ('today', 'week')),
  n integer not null default 1,
  primary key (user_id, day, tab)
);
alter table public.move_rank_views enable row level security;

-- Everyone's total from d0 to d1 (steps + Move points), placed, with their
-- country. The building block for the board.
create or replace function public.move_rank_totals(p_d0 date, p_d1 date)
returns table (user_id uuid, steps bigint, move bigint, total bigint, place bigint, country text)
language sql
stable
security definer set search_path = public
as $$
  with per as (
    select t.user_id, sum(t.steps)::bigint as steps, sum(public.move_points_day(t.user_id, t.day))::bigint as move
    from public.daily_step_totals t
    where t.day between p_d0 and p_d1 and not public.is_test_account(t.user_id)
    group by t.user_id
  )
  select x.user_id, x.steps, x.move, x.steps + x.move, rank() over (order by x.steps + x.move desc),
         public.country_of(p.time_zone, p.region)
  from per x join public.profiles p on p.id = x.user_id;
$$;
revoke execute on function public.move_rank_totals(date, date) from public, anon, authenticated;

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
      'name', case when n.user_id = me then 'You'
                   when c.user_id is not null then public.golf_name(n.user_id)
                   else coalesce((select k.name from public.kennels k where k.user_id = n.user_id), 'A hound') end,
      'hound', c.user_id is null,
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

-- Admin → Overview → Status → Move rank: who opens it, how often, which tab.
create or replace function public.admin_move_rank_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.admin_require();
  return jsonb_build_object(
    'people_ever', (select count(distinct v.user_id) from public.move_rank_views v),
    'people_7d', (select count(distinct v.user_id) from public.move_rank_views v where v.day > current_date - 7),
    'opens_7d', (select coalesce(sum(v.n), 0) from public.move_rank_views v where v.day > current_date - 7),
    'week_tab_7d', (select coalesce(sum(v.n), 0) from public.move_rank_views v where v.day > current_date - 7 and v.tab = 'week'),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', x.day, 'people', x.people, 'opens', x.opens) order by x.day desc), '[]'::jsonb)
             from (select v.day, count(distinct v.user_id) as people, sum(v.n) as opens
                   from public.move_rank_views v where v.day > current_date - 7 group by v.day) x),
    'countries_today', (select count(distinct t.country) from public.move_rank_totals(current_date, current_date) t where t.country is not null));
end;
$$;
revoke execute on function public.admin_move_rank_overview() from public, anon;
grant execute on function public.admin_move_rank_overview() to authenticated;
