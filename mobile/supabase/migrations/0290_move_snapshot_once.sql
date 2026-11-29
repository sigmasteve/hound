-- Hound: a Move points day counts the Move points once (Steve, Nov 2026:
-- "Why is the step race ... ADDING the steps and MOVE when MOVE includes
-- the steps": 16,517 steps and 7,380 from activities showed as 31,277,
-- not 23,897).
--
-- The phone saves a day with an upsert (insert ... on conflict do
-- update). Postgres runs BEFORE INSERT triggers on the row it tries to
-- insert, then, when the day's row is already there, BEFORE UPDATE
-- triggers on the update, whose steps come from that already-processed
-- row (excluded.steps). move_snapshot (0270) ran both times: the insert
-- pass made steps = phone + Move points, and the update pass took that
-- as the phone's steps and added the Move points again. So every sync
-- after a workout counted the day's Move points twice.
--
-- Now the insert pass leaves a row alone when the day's row exists (the
-- update pass does the work), and a sync that sends 0 steps keeps the
-- phone's steps already saved (what progress_snapshots_keep_steps, 0115,
-- does for other challenges; in a Move day it never saw a 0, since the
-- points were already added).
--
-- Then every Move points day is put right: its phone steps from the
-- phone's own daily total (daily_step_totals) where there is one, else
-- the saved number less the Move points added on top, and the day's
-- Move points again.
--
-- Run this once, after 0289, in the SQL Editor.

create or replace function public.move_snapshot()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.challenges c where c.id = new.challenge_id and c.counts = 'move') then
    return new;
  end if;
  -- An upsert whose day is already saved: its update does the work, with
  -- the phone's steps (excluded.steps is this row, untouched).
  if tg_op = 'INSERT' and exists (
    select 1 from public.progress_snapshots p
    where p.challenge_id = new.challenge_id and p.user_id = new.user_id and p.day = new.day
  ) then
    return new;
  end if;
  if pg_trigger_depth() = 1 then
    -- A sync that sends 0 keeps the phone's steps already saved. (The
    -- phone's role: this runs as its owner, so current_user isn't it.)
    if tg_op = 'UPDATE' and coalesce(new.steps, 0) = 0 and coalesce(old.raw_steps, 0) > 0
       and current_setting('role', true) in ('authenticated', 'anon') then
      new.raw_steps := old.raw_steps;
    else
      new.raw_steps := new.steps;
    end if;
  end if;
  new.move_pts := public.move_points_day(new.user_id, new.day);
  new.steps := coalesce(new.raw_steps, 0) + new.move_pts;
  return new;
end;
$$;
revoke execute on function public.move_snapshot() from public, anon, authenticated;

-- Put every Move points day right. Written as steps (the phone's), so
-- move_snapshot sets raw_steps from it and adds the day's points once.
update public.progress_snapshots ps
set steps = greatest(0, coalesce(
      (select d.steps from public.daily_step_totals d where d.user_id = ps.user_id and d.day = ps.day),
      coalesce(ps.raw_steps, 0) - ps.move_pts))
from public.challenges c
where c.id = ps.challenge_id and c.counts = 'move'
  and ps.raw_steps is not null;
