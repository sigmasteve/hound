-- Hound: hold a Your day ring for its shortcuts (Steve, Dec 2026: "I love
-- the 'your games' section and ability to hold on a game icon to pull up a
-- shortcut menu. Let's do the same for the main circles ... start with Move
-- circle. I should be able to record walk/run, count reps, log an activity.
-- For fasting, start fast, end fast"). The app does the work (Record, Count
-- reps, Log an activity, fasting_start / fasting_end as before); this counts
-- it for Admin:
--
--   note_today_tap           also takes 'ring_hold_<steps|fasting|move>'
--                            and the shortcut picked ('ring_record',
--                            'ring_reps', 'ring_log', 'ring_fast_start',
--                            'ring_fast_end', ...).
--   admin_today_games_overview()  adds the ring holds this week by ring,
--                            the people, and the shortcuts picked.
--
-- Run this once, after 0356, in the SQL Editor.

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
    'recording_seen', 'recording', 'fetch_trail',
    'games_hold', 'games_unpin', 'games_order',
    'ring_hold_steps', 'ring_hold_fasting', 'ring_hold_move',
    'ring_record', 'ring_recording', 'ring_reps', 'ring_log', 'ring_move',
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats'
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

create or replace function public.admin_today_games_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - 7;
begin
  perform public.admin_require();
  return jsonb_build_object(
    'hiding_people', (select count(distinct g.user_id) from public.today_games g
                      join public.challenges c on c.id = g.challenge_id
                      where g.hidden and c.ends_at > now() and not public.is_test_account(g.user_id)),
    'hidden_games', (select count(*) from public.today_games g join public.challenges c on c.id = g.challenge_id
                     where g.hidden and c.ends_at > now() and not public.is_test_account(g.user_id)),
    'ordered_people', (select count(distinct g.user_id) from public.today_games g where g.pos is not null and not public.is_test_account(g.user_id)),
    'hold_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_hold' and t.day > since),
    'hold_people_7d', (select count(distinct t.user_id) from public.today_taps t where t.what = 'games_hold' and t.day > since),
    'unpin_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_unpin' and t.day > since),
    'order_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_order' and t.day > since),
    'ring_holds_7d', jsonb_build_object(
      'steps', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'ring_hold_steps' and t.day > since),
      'fasting', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'ring_hold_fasting' and t.day > since),
      'move', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'ring_hold_move' and t.day > since)),
    'ring_hold_people_7d', (select count(distinct t.user_id) from public.today_taps t where t.what like 'ring\_hold\_%' and t.day > since),
    'ring_actions_7d', (select coalesce(jsonb_agg(jsonb_build_object('action', x.what, 'n', x.n) order by x.n desc), '[]'::jsonb)
                        from (select substr(t.what, 6) as what, sum(t.n) as n from public.today_taps t
                              where t.what like 'ring\_%' and t.what not like 'ring\_hold\_%' and t.day > since group by t.what) x),
    'tours', (select coalesce(jsonb_agg(jsonb_build_object('tour', x.tour, 'shown', x.shown, 'done', x.done, 'skipped', x.skipped, 'covered', x.covered) order by x.tour), '[]'::jsonb)
              from (select w.tour, count(*) filter (where not w.covered) as shown, count(*) filter (where w.done_at is not null) as done,
                           count(*) filter (where w.skipped_at is not null) as skipped, count(*) filter (where w.covered) as covered
                    from public.today_whats_new w group by w.tour) x));
end;
$$;
revoke execute on function public.admin_today_games_overview() from public, anon;
grant execute on function public.admin_today_games_overview() to authenticated;
