-- Weekly leagues: Admin sets how much of a league can move up (Steve, Dec
-- 2026: "Move up each week" at 10, and Gold still got only 4). A league moved
-- up at most a third of its people, rounded down (league_up_n, 0440), so a
-- Silver league of 14 sent 4 whatever the setting said. Now that share is
-- Admin's, `league_config.up_share` in percent, half to start: the most that
-- move up is the smaller of "Move up each week" and that share of the league,
-- at least 1. Moving down keeps its third. Read when a week settles, so it
-- applies from the next Monday's results; settled weeks stay as they are.
-- Admin's overview lists each league this week with how many it will really
-- move (`leagues_now`).

alter table public.league_config
  add column if not exists up_share int not null default 50 check (up_share between 10 and 100);

create or replace function public.league_up_n(p_n int, p_tier int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_tier >= 5 or p_n < 2 then 0
              else least(c.up, greatest(1, (p_n * c.up_share) / 100)) end
  from public.league_config c;
$$;
revoke execute on function public.league_up_n(int, int) from public, anon, authenticated;

create or replace function public.admin_league_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.league_config;
  wk date := date_trunc('week', now() at time zone 'America/New_York')::date;
  last_wk date;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.league_config;
  select max(week) into last_wk from public.leagues where settled_at is not null;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'week', wk,
    'this_week', jsonb_build_object(
      'leagues', (select count(*) from public.leagues where week = wk),
      'people', (select count(*) from public.league_members where week = wk),
      'by_tier', (select coalesce(jsonb_object_agg(tier, jsonb_build_object('leagues', nl, 'people', np)), '{}'::jsonb) from
                  (select l.tier, count(distinct l.id) nl, count(m.user_id) np
                   from public.leagues l left join public.league_members m on m.league_id = l.id
                   where l.week = wk group by l.tier) t),
      'moved', (select count(*) from public.league_members m
                where m.week = wk and exists (select 1 from public.move_board_totals b
                  where b.user_id = m.user_id and b.day between m.week and m.week + 6 and b.total > 0))),
    'last_week', case when last_wk is null then null else jsonb_build_object(
      'week', last_wk,
      'people', (select count(*) from public.league_members where week = last_wk),
      'up', (select count(*) from public.league_members where week = last_wk and result = 'up'),
      'stay', (select count(*) from public.league_members where week = last_wk and result = 'stay'),
      'down', (select count(*) from public.league_members where week = last_wk and result = 'down'),
      'bones', (select coalesce(sum(bones), 0) from public.league_members where week = last_wk),
      'seen', (select count(*) from public.league_members where week = last_wk and seen_at is not null),
      'shared', (select count(*) from public.league_members where week = last_wk and shared_at is not null),
      'came_back', (select count(*) from public.league_members a
                    where a.week = last_wk and exists (select 1 from public.league_members b
                      where b.user_id = a.user_id and b.week = last_wk + 7))) end,
    -- Each league this week and how many it will really move (0522; Steve,
    -- Dec 2026, surprised that Gold got 4 with "Move up each week" at 10).
    'leagues_now', (select coalesce(jsonb_agg(jsonb_build_object(
                      'tier', x.tier, 'people', x.n,
                      'up', public.league_up_n(x.n, x.tier),
                      'down', public.league_down_n(x.n, x.tier)) order by x.tier, x.created_at), '[]'::jsonb)
                    from (select l.tier, l.created_at, count(m.user_id)::int n
                          from public.leagues l left join public.league_members m on m.league_id = l.id
                          where l.week = wk and l.settled_at is null group by l.id) x),
    'weeks', (select coalesce(sum(1), 0) from (select distinct week from public.leagues) w),
    'bones_paid', (select coalesce(sum(bones), 0) from public.league_members),
    'opens_7', (select coalesce(jsonb_object_agg(what, jsonb_build_object('taps', taps, 'people', people)), '{}'::jsonb) from
                (select what, sum(n) taps, count(distinct user_id) people from public.league_taps
                 where day > current_date - 7 group by what) t),
    'pushes_30', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('sent', sent, 'opened', opened)), '{}'::jsonb) from
                  (select kind, count(*) sent, count(opened_at) opened from public.daily_push_log
                   where kind in ('league_line', 'league_result') and day > current_date - 30 group by kind) k));
end;
$$;
revoke execute on function public.admin_league_overview() from public, anon;
grant execute on function public.admin_league_overview() to authenticated;

create or replace function public.admin_set_league_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.league_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    size = coalesce((p->>'size')::int, size),
    up = coalesce((p->>'up')::int, up),
    down = coalesce((p->>'down')::int, down),
    up_share = coalesce((p->>'up_share')::int, up_share),
    bones_up = coalesce((p->>'bones_up')::int, bones_up),
    bones_place = coalesce(p->'bones_place', bones_place),
    push_line = coalesce((p->>'push_line')::boolean, push_line),
    push_result = coalesce((p->>'push_result')::boolean, push_result),
    line_hour = coalesce((p->>'line_hour')::int, line_hour),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.league_config c);
end;
$$;
revoke execute on function public.admin_set_league_config(jsonb) from public, anon;
grant execute on function public.admin_set_league_config(jsonb) to authenticated;
