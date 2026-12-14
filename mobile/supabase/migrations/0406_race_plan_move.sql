-- Training for a race: move a day (0406; Steve, Dec 2026, testing: "if I
-- have to move a day, how can I do that?").
--
-- A workout not done yet moves to another day of its own week, today or
-- later; if that day has a workout not done yet, the two swap. Kept to the
-- week, so a week's runs (and its Bones) stay that week's; away longer,
-- Pause. A missed one moved to a later day is back on.
--
-- Also: the Training card's open and close taps join note_today_tap's list.
--
-- Run once in the SQL Editor, after 0404.

create or replace function public.race_plan_move(p_id bigint, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  w public.race_plan_workouts;
  p public.race_plans;
  other public.race_plan_workouts;
  today date;
begin
  select r.* into w from public.race_plan_workouts r join public.race_plans pl on pl.id = r.plan_id
    where r.id = p_id and pl.user_id = me and pl.status in ('active', 'paused');
  if w.id is null then raise exception 'That isn''t in your plan.'; end if;
  select * into p from public.race_plans where id = w.plan_id;
  today := public.race_today(me);
  if w.done_at is not null then raise exception 'That one''s done already.'; end if;
  if p_day is null or p_day = w.day then return public.race_plan_state(); end if;
  if p_day < today then raise exception 'Pick today or a day after.'; end if;
  if (p_day - p.start_date) / 7 + 1 <> w.week then
    raise exception 'Keep it in the same week. Away longer? Pause the plan.';
  end if;
  select * into other from public.race_plan_workouts where plan_id = p.id and day = p_day;
  if other.id is not null and other.done_at is not null then
    raise exception 'That day''s workout is done already.';
  end if;
  -- The unique (plan, day) is checked at the end of the statement, so the
  -- two can trade places in one update.
  update public.race_plan_workouts
    set day = case when id = w.id then p_day else w.day end,
        moved_from = case when id = w.id then coalesce(w.moved_from, w.day) else coalesce(other.moved_from, other.day) end,
        missed = case when id = w.id then false else missed end
    where id in (w.id, other.id);
  insert into public.race_plan_notes (user_id, action, n) values (me, 'move', 1)
    on conflict (user_id, action) do update set n = race_plan_notes.n + 1, last_at = now();
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_move(bigint, date) from public, anon;
grant execute on function public.race_plan_move(bigint, date) to authenticated;

-- 'move' and 'detail' (a day opened) join the notes Admin counts.
alter table public.race_plan_notes drop constraint if exists race_plan_notes_action_check;
alter table public.race_plan_notes add constraint race_plan_notes_action_check
  check (action in ('open', 'setup', 'start_hound', 'watch', 'coach_step', 'mark', 'pause', 'resume', 'end',
                    'health_read', 'manual_base', 'move', 'detail'));

-- Today's Training card opens and closes like the other sections (Steve, Dec
-- 2026: "Training Card should also be closed by default"); its taps count.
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
    'section_close_hound', 'section_close_move', 'section_close_games',
    -- 0406: the Training card opens and closes too.
    'section_open_train', 'section_close_train'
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
