-- 0400: Today's sections open and close by their label, in your own order
-- (Steve, Dec 2026: "since it can be overwhelming, let's always show Your Day
-- and make the other cards collapsible"; "start out collapsible and have users
-- click the labels"; "customize today - should allow us to move those 3
-- sections around (higher or lower)"; the "Today: Your day always open" row
-- of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
-- - set_today_prefs keeps `order`, the three sections under Your day
--   ('hound', 'move', 'games' in any order), and keeps the saved one when a
--   save doesn't send it (the app's switches send only their own).
-- - set_today_prefs takes `close_daily` too: Customize Today's "Close them
--   each morning" (Steve, Dec 2026: "reset options (start close) each day").
-- - note_today_tap counts a section opened or closed by its label.
-- - admin_today_overview: who moved the sections, and what they put first.
-- Which sections are open is kept on the phone (home/sectionOpen.ts).
--
-- Run this once, after 0399.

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
    'recording_seen', 'recording', 'fetch_trail', 'bone_pile',
    'games_hold', 'games_unpin', 'games_order',
    'ring_hold_steps', 'ring_hold_fasting', 'ring_hold_move',
    'ring_record', 'ring_recording', 'ring_reps', 'ring_log', 'ring_move',
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats',
    'section_open_hound', 'section_open_move', 'section_open_games',
    'section_close_hound', 'section_close_move', 'section_close_games'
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

create or replace function public.set_today_prefs(p_prefs jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  allowed constant text[] := array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'one_line', 'goals_card', 'water_big', 'board_high', 'close_daily'];
  cleaned jsonb;
  kept jsonb;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into cleaned
    from jsonb_each(case when jsonb_typeof(p_prefs) = 'object' then p_prefs else '{}'::jsonb end) e
    where e.key = any (allowed) and jsonb_typeof(e.value) = 'boolean';
  -- 0400: the order of Today's three sections, kept when not sent.
  if jsonb_typeof(p_prefs -> 'order') = 'array' and jsonb_array_length(p_prefs -> 'order') = 3
     and (select count(distinct v) from jsonb_array_elements_text(p_prefs -> 'order') v where v in ('hound', 'move', 'games')) = 3 then
    cleaned := cleaned || jsonb_build_object('order', p_prefs -> 'order');
  else
    select t.prefs -> 'order' into kept from public.today_prefs t where t.user_id = caller;
    if jsonb_typeof(kept) = 'array' then
      cleaned := cleaned || jsonb_build_object('order', kept);
    end if;
  end if;
  if not cleaned ? 'water_big' then
    select t.prefs -> 'water_big' into kept from public.today_prefs t where t.user_id = caller;
    if jsonb_typeof(kept) = 'boolean' then
      cleaned := cleaned || jsonb_build_object('water_big', kept);
    end if;
  end if;
  insert into public.today_prefs (user_id, prefs, updated_at)
    values (caller, cleaned, now())
    on conflict (user_id) do update set prefs = excluded.prefs, updated_at = now();
  return cleaned;
end;
$$;

create or replace function public.admin_today_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  result jsonb;
  since date := (now() at time zone 'UTC')::date - 7;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;

  select jsonb_build_object(
    -- An extra on (the one line is on unless turned off, and water's look
    -- isn't an extra, so neither counts).
    'customized', (select count(*) from public.today_prefs t where exists (select 1 from jsonb_each(t.prefs - 'one_line' - 'water_big' - 'order') e where e.value = 'true'::jsonb)),
    -- 0283: the one line turned off.
    'line_off', (select count(*) from public.today_prefs t where t.prefs -> 'one_line' = 'false'::jsonb),
    -- 0342: it's off until turned on now; who turned it on.
    'line_on', (select count(*) from public.today_prefs t where t.prefs -> 'one_line' = 'true'::jsonb),
    'saved', (select count(*) from public.today_prefs),
    'customized_7d', (select count(*) from public.today_prefs t where t.updated_at >= now() - interval '7 days'),
    'extras', (
      select jsonb_object_agg(k, (select count(*) from public.today_prefs t where t.prefs -> k = 'true'::jsonb))
      from unnest(array['week', 'rank', 'journey', 'fasting_card', 'holiday', 'hound_top', 'goals_card', 'board_high']) k
    ),
    -- 0318: water on Your day, among people with a water goal.
    'water', jsonb_build_object(
      'big', (select count(*) from public.water_goals w join public.today_prefs t using (user_id) where t.prefs -> 'water_big' = 'true'::jsonb),
      'slim', (select count(*) from public.water_goals w left join public.today_prefs t using (user_id) where coalesce(t.prefs -> 'water_big', 'false'::jsonb) <> 'true'::jsonb)
    ),
    'taps_7d', coalesce((
      select jsonb_object_agg(what, jsonb_build_object('people', people, 'taps', taps))
      from (
        select what, count(distinct user_id) as people, sum(n) as taps
        from public.today_taps where day > since group by what
      ) g
    ), '{}'::jsonb),
    -- 0400: who moved Today's sections, and what they put first.
    'ordered', (select count(*) from public.today_prefs t where jsonb_typeof(t.prefs -> 'order') = 'array'),
    'close_daily', (select count(*) from public.today_prefs t where t.prefs -> 'close_daily' = 'true'::jsonb),
    'first', jsonb_build_object(
      'hound', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'hound'),
      'move', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'move'),
      'games', (select count(*) from public.today_prefs t where t.prefs -> 'order' ->> 0 = 'games')),
    'tapped_ever', (select count(distinct user_id) from public.today_taps where what <> 'customize')
  ) into result;
  return result;
end;
$$;

revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;
revoke execute on function public.set_today_prefs(jsonb) from public, anon;
grant execute on function public.set_today_prefs(jsonb) to authenticated;
revoke execute on function public.admin_today_overview() from public, anon;
grant execute on function public.admin_today_overview() to authenticated;
