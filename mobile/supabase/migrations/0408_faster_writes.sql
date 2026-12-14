-- 0408: faster writes on every app open and sync (Steve's Query Performance
-- export, Dec 2026). The busiest statements were the phone's own writes, and
-- each paid for work it didn't need:
--
-- - profiles.time_zone is written on every open (launchReport), and its check
--   searched pg_timezone_names, the list of every zone read from disk: about
--   25 ms a write here, far more under load, and every other write to that
--   profile waited behind it (the profile updates topped out at the 8 s
--   statement timeout). Now an unchanged zone isn't checked at all, and a new
--   one is checked by using it (`now() at time zone`), which reads the zone
--   Postgres already has cached.
-- - A step sync's row for a Move points challenge recomputed the day's Move
--   points from every workout (move_points_day) on every sync. Move points
--   only change when a workout does, and a workout's change already refreshes
--   that day's rows (move_workout_changed → move_refresh_day, which runs a
--   level down, from that trigger). So a sync written straight from the
--   phone (trigger depth 1) keeps the Move points already worked out; a new
--   day still works them out.
-- - The phone resends its recent workouts on every sync. A resend identical
--   to what's saved now changes nothing: no Move points refresh across every
--   challenge, no race plan tick, no roulette check (a BEFORE trigger named to
--   run first returns null for an unchanged row).
-- - clubs_badge worked out each club's whole row (members, role, open, new)
--   to read its 'new'; now it counts just that.
-- - roulette_on_evidence opened a subtransaction (its exception block) on
--   every write to the tables it watches, for everyone; now only for someone
--   with an open spin.
--
-- Run this once, after 0407, in the SQL Editor.

-- ── The time zone check ──
create or replace function public.profiles_valid_time_zone()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.time_zone is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.time_zone is not distinct from old.time_zone then
    return new;
  end if;
  begin
    perform now() at time zone new.time_zone;
  exception when others then
    new.time_zone := null;
  end;
  return new;
end;
$$;
revoke execute on function public.profiles_valid_time_zone() from public, anon, authenticated;

-- ── A step sync keeps the day's Move points ──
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
  -- Written straight from the phone (depth 1) onto a saved day: the Move
  -- points already worked out stand; a workout's change refreshes them
  -- (move_refresh_day, a level down). (0408)
  if tg_op = 'UPDATE' and pg_trigger_depth() = 1 and old.move_pts is not null then
    new.move_pts := old.move_pts;
  else
    new.move_pts := public.move_points_day(new.user_id, new.day);
  end if;
  new.steps := coalesce(new.raw_steps, 0) + new.move_pts;
  return new;
end;
$$;
revoke execute on function public.move_snapshot() from public, anon, authenticated;

-- ── An unchanged workout resend changes nothing ──
create or replace function public.workout_history_unchanged()
returns trigger
language plpgsql
as $$
begin
  if new is not distinct from old then
    return null;
  end if;
  return new;
end;
$$;
revoke execute on function public.workout_history_unchanged() from public, anon, authenticated;
drop trigger if exists a_workout_history_unchanged on public.workout_history;
create trigger a_workout_history_unchanged before update on public.workout_history
  for each row execute function public.workout_history_unchanged();

-- ── The Clubs tab's badge, counting only what's new ──
create or replace function public.clubs_badge()
returns int
language sql
stable
security definer set search_path = public
as $$
  select (
    (select count(*) from public.club_members m
       join public.clubs cl on cl.id = m.club_id and cl.removed_at is null
       join public.club_posts cp on cp.club_id = m.club_id and cp.posted_at > m.seen_at and cp.posted_by is distinct from m.user_id
       join public.challenges c on c.id = cp.challenge_id
      where m.user_id = auth.uid() and not m.muted
        and public.club_challenge_open(c)
        and not exists (select 1 from public.challenge_participants x where x.challenge_id = c.id and x.user_id = m.user_id))
    + (select count(*) from public.club_invites i join public.clubs c on c.id = i.club_id
       where i.user_id = auth.uid() and i.status = 'pending' and c.removed_at is null)
    + public.community_new_count(auth.uid())
    + (select count(*) from public.clubs_new_public(auth.uid(), (select pr.clubs_seen_at from public.profiles pr where pr.id = auth.uid())))
  )::int;
$$;
revoke execute on function public.clubs_badge() from public, anon;
grant execute on function public.clubs_badge() to authenticated;

-- ── Roulette's check, only for someone with an open spin ──
create or replace function public.roulette_on_evidence()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  who uuid;
begin
  who := case when tg_table_name in ('nudges', 'challenge_reactions') then (to_jsonb(new) ->> 'from_user')::uuid
              else (to_jsonb(new) ->> 'user_id')::uuid end;
  if who is null or not exists (select 1 from public.roulette_spins s where s.user_id = who and s.status = 'open') then
    return new;
  end if;
  begin
    perform public.roulette_recheck(who);
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke execute on function public.roulette_on_evidence() from public, anon, authenticated;
