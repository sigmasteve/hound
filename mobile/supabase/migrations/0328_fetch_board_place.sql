-- 0328: Fetch Trail's board on the screen (Steve, Dec 2026: "Where do I see
-- the leaderboard" ... "yes add it"). Today's runs are a section on the
-- Fetch Trail screen, always there, not only after a run: fetch_state adds
-- your place today (my_place: 1 + the people whose best beats yours; null
-- before your first run, or for a test account) and how many ran (runners),
-- so you see where you stand outside the top 10. The same board, its top
-- three and your place, is on Today's Hound card (Steve: "I also want Fetch
-- Trail to be on the Today screen on the Hound card ... and the leaderboard
-- as well"), and note_today_tap counts its taps ('fetch_trail') for Admin →
-- Overview → Status → Customize Today.
--
-- Run this once, after 0327, in the SQL Editor.

create or replace function public.fetch_state(p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.fetch_caller(p_local_date);
  c public.fetch_config;
  eq public.fetch_equipped;
begin
  select * into c from public.fetch_config where id;
  insert into public.fetch_equipped (user_id) values (me) on conflict do nothing;
  select * into eq from public.fetch_equipped where user_id = me;
  return jsonb_build_object(
    'enabled', c.enabled,
    'gear', public.fetch_gear(me, p_local_date),
    'golden_prices', to_jsonb(c.golden_prices),
    -- How fast the trail runs (0327, Admin): the start, how much faster every
    -- 100 m, and the top speed, in meters a second.
    'speed', jsonb_build_object('start', c.speed_start, 'per100', c.speed_per100, 'max', c.speed_max),
    'bones', (select p.bones_balance from public.profiles p where p.id = me),
    'best', (select jsonb_build_object('score', r.score, 'meters', r.meters, 'treats', r.treats, 'golden', r.golden) from public.fetch_runs r
             where r.user_id = me and r.day = p_local_date and r.finished_at is not null order by r.score desc, r.meters desc limit 1),
    'runs_today', (select count(*) from public.fetch_runs r where r.user_id = me and r.day = p_local_date and r.finished_at is not null),
    -- Today's best run per person by score, with its meters, treats and the
    -- Golden Bones it used.
    'board', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'name', b.name, 'score', b.score, 'meters', b.meters, 'treats', b.treats,
                                          'golden', b.golden, 'me', b.user_id = me) order by b.score desc, b.meters desc)
      from (
        select * from (
          select distinct on (r.user_id) r.user_id, r.score, r.meters, r.treats, r.golden,
                 coalesce(nullif(p.username, ''), nullif(p.name, ''), 'A hound') as name
          from public.fetch_runs r join public.profiles p on p.id = r.user_id
          where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
          order by r.user_id, r.score desc, r.meters desc
        ) d order by d.score desc, d.meters desc limit 10
      ) b), '[]'::jsonb),
    -- Your place today among everyone's best runs, and how many ran (0328),
    -- so the screen can show where you stand outside the top 10.
    'my_place', (with bests as (
                   select distinct on (r.user_id) r.user_id, r.score, r.meters
                   from public.fetch_runs r
                   where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)
                   order by r.user_id, r.score desc, r.meters desc),
                 mine as (select * from bests where bests.user_id = me)
                 select case when exists (select 1 from mine)
                   then 1 + (select count(*) from bests b, mine m where (b.score, b.meters) > (m.score, m.meters)) end),
    'runners', (select count(distinct r.user_id) from public.fetch_runs r
                where r.day = p_local_date and r.finished_at is not null and not public.is_test_account(r.user_id)),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'category', i.category, 'name', i.name, 'price', i.price, 'seasonal', i.seasonal,
                         'owned', i.price = 0 or exists (select 1 from public.fetch_owned o where o.user_id = me and o.item_id = i.id)) order by i.category, i.sort)
                       from public.fetch_items i), '[]'::jsonb),
    'equipped', jsonb_build_object('board', eq.board, 'rocket', eq.rocket, 'trail', eq.trail, 'extra', eq.extra));
end;
$$;
revoke execute on function public.fetch_state(date) from public, anon;
grant execute on function public.fetch_state(date) to authenticated;

create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless',
    'recording_seen', 'recording', 'fetch_trail'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;

revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;
