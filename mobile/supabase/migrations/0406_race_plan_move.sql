-- Training for a race: move a day (0406; Steve, Dec 2026, testing: "if I
-- have to move a day, how can I do that?").
--
-- A workout not done yet moves to another day of its own week, today or
-- later; if that day has a workout not done yet, the two swap. Kept to the
-- week, so a week's runs (and its Bones) stay that week's; away longer,
-- Pause. A missed one moved to a later day is back on.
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
