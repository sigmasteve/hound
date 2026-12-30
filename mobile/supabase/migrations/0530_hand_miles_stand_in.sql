-- Typed miles stand in for the walks they were typed for (Steve, Dec 2026:
-- "Hound should swap the typed miles for the walks (As long as they're
-- relatively close). We don't want folks to lose a ton of miles").
--
-- In a miles Distance challenge that counts workouts (not every mile,
-- distance_source 'all'), someone whose walks weren't reaching Hound typed
-- them in with Add miles. Once their walks sync, the same walk would count
-- twice. Now, each day:
--
--   counted = greatest(typed, walks that were missing when it was typed)
--           + every other walk
--
-- "The typing" is the latest created_at of that day's hand_miles rows (an
-- edit keeps created_at). A walk was missing when it was typed if it started
-- before the typing but first reached Hound after it
-- (workout_history.synced_at, set once, as the row is first saved): that's
-- the walk the miles were typed for, so the higher of the two counts, never
-- both. A walk already in Hound when the miles were typed was showing, so
-- the typed miles were more on top (Steve, Dec 30: "I did 6.83 miles on my
-- watch and then I did more and add 1.25 afterwards"), and a walk that
-- started after the typing can't have been typed. Both count in full. Of two
-- apps' copies of one walk only the one that counts is looked at
-- (move_dup_of). And only for someone whose walks weren't reaching Hound
-- when they typed (nothing with miles synced in the 7 days before;
-- hand_miles_walks_syncing). Someone whose walks sync every day typed miles
-- for another walk (Steve, Dec 30: Draeesq walks from his car to work, types
-- it, and records a different walk), so both count. And only once Hound
-- could see those 7 days: the account and their place in the challenge both
-- 7 days old when they typed (hand_miles_saw_week; Steve, Dec 30: Draeesq
-- joined the last week of November, so his Dec 1 had no week behind it).
-- So nobody ends up with fewer miles than they typed, nor
-- fewer than their walks.
--
-- The phone's own miles (raw_distance_mi) stay what the phone counted
-- (its on-foot / rides rules and skips). The server takes off the walks it
-- knows were missing when the miles were typed: workouts with miles on that day of the
-- person's own calendar in workout_history, from Health or Hound ('manual'
-- left out), counted by name the challenge's way (on foot, or rides only)
-- and not skipped, at most the typed miles and at most the phone's miles.
-- Anything Hound can't place (a workout the phone counted that isn't in
-- workout_history, a name it can't read) counts on top: when unsure, the
-- miles are kept.

-- progress_snapshots.hand_mi is now the typed miles that count on top
-- (typed less what the walks already cover), so every reader of
-- distance_mi = raw + hand_mi, the miles check's included, stays right.
-- hand_typed_mi keeps what was typed and hand_overlap_mi what the walks
-- covered.

alter table public.progress_snapshots add column if not exists hand_typed_mi numeric;
alter table public.progress_snapshots add column if not exists hand_overlap_mi numeric;

-- Whether a challenge's phone miles are workouts (the rule applies).
create or replace function public.hand_miles_stand_in_applies(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select c.kind::text = 'distance' and c.distance_goal_unit = 'miles'
       and coalesce(c.distance_source, '') <> 'all'
      from public.challenges c where c.id = p_challenge), false);
$$;
revoke execute on function public.hand_miles_stand_in_applies(uuid) from public, anon, authenticated;

-- Whether walks with miles were reaching Hound for this person in the 7
-- days before p_at (from Health or a watch, not typed).
create or replace function public.hand_miles_walks_syncing(p_user uuid, p_at timestamptz)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.workout_history w
                 where w.user_id = p_user and w.source <> 'manual' and coalesce(w.distance_mi, 0) > 0
                   and w.synced_at < p_at and w.synced_at >= p_at - interval '7 days');
$$;
revoke execute on function public.hand_miles_walks_syncing(uuid, timestamptz) from public, anon, authenticated;

-- Whether Hound could see the 7 days before p_at: the account and the
-- person's place in the challenge were both made at least 7 days before.
-- Before that, no walks syncing is missing history, not missing walks.
create or replace function public.hand_miles_saw_week(p_challenge uuid, p_user uuid, p_at timestamptz)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles p
                 join public.challenge_participants cp on cp.user_id = p.id and cp.challenge_id = p_challenge
                 where p.id = p_user
                   and p.created_at <= p_at - interval '7 days'
                   and cp.joined_at <= p_at - interval '7 days');
$$;
revoke execute on function public.hand_miles_saw_week(uuid, uuid, timestamptz) from public, anon, authenticated;

-- Walk miles Hound has on the person's own day that started before p_before
-- and first reached Hound after it (missing when the miles were typed), one
-- copy a walk:
-- workouts with miles from Health or Hound ('manual' left out), the ones
-- the challenge counts by name (on foot, or rides only), not left out by
-- the person (challenge_workout_skips).
create or replace function public.hand_miles_walks_before(p_challenge uuid, p_user uuid, p_day date, p_before timestamptz)
returns numeric
language plpgsql
stable
security definer set search_path = public
as $$
declare
  tz text;
  foot boolean;
  rides boolean;
  total numeric;
begin
  select coalesce(nullif(p.time_zone, ''), 'UTC') into tz from public.profiles p where p.id = p_user;
  select coalesce(c.miles_on_foot, true), coalesce(c.miles_rides_only, false) into foot, rides
    from public.challenges c where c.id = p_challenge;
  begin
    perform now() at time zone tz;
  exception when others then
    tz := 'UTC';
  end;
  select coalesce(sum(w.distance_mi), 0) into total
    from public.workout_history w
    where w.user_id = p_user
      and coalesce(w.distance_mi, 0) > 0
      and w.source <> 'manual'
      and w.occurred_at < p_before
      and w.synced_at > p_before
      and w.occurred_at >= (p_day - 1)::timestamptz and w.occurred_at < (p_day + 2)::timestamptz
      and (w.occurred_at at time zone tz)::date = p_day
      and case when rides then coalesce(w.name, '') ~* '(cycl|bike|biking|ride|spin)'
               when foot then public.race_on_foot(w.name)
               else true end
      and not exists (select 1 from public.challenge_workout_skips k
                      where k.challenge_id = p_challenge and k.user_id = p_user and k.workout_key = w.source_id)
      and public.move_dup_of(w.user_id, w.source_id) is null;
  return coalesce(total, 0);
end;
$$;
revoke execute on function public.hand_miles_walks_before(uuid, uuid, date, timestamptz) from public, anon, authenticated;

-- 0307's trigger, with the stand-in.
create or replace function public.progress_snapshots_miles_by_hand()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  raw numeric;
  typed numeric;
  typed_at timestamptz;
  before_mi numeric := 0;
  overlap numeric := 0;
begin
  if not exists (select 1 from public.challenges c where c.id = new.challenge_id and c.hand_miles_cap is not null)
     and coalesce(new.hand_mi, 0) = 0 and (tg_op = 'INSERT' or coalesce(old.hand_mi, 0) = 0) then
    return new;
  end if;
  -- An upsert whose day is already saved: its update does the work, with
  -- the phone's miles (excluded.distance_mi is this row, untouched), as
  -- move_snapshot does.
  if tg_op = 'INSERT' and exists (
    select 1 from public.progress_snapshots p
    where p.challenge_id = new.challenge_id and p.user_id = new.user_id and p.day = new.day
  ) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    raw := coalesce(new.raw_distance_mi, new.distance_mi, 0);
  elsif new.raw_distance_mi is distinct from old.raw_distance_mi then
    raw := coalesce(new.raw_distance_mi, 0);
  elsif new.distance_mi is distinct from old.distance_mi then
    raw := coalesce(new.distance_mi, 0);
  else
    raw := coalesce(old.raw_distance_mi, old.distance_mi - coalesce(old.hand_mi, 0), 0);
  end if;
  raw := greatest(0, raw);
  select coalesce(sum(h.miles), 0), max(h.created_at) into typed, typed_at
    from public.hand_miles h
    where h.challenge_id = new.challenge_id and h.user_id = new.user_id and h.day = new.day;
  typed := coalesce(typed, 0);
  if typed > 0 and raw > 0 and public.hand_miles_stand_in_applies(new.challenge_id) then
    before_mi := public.hand_miles_walks_before(new.challenge_id, new.user_id, new.day, typed_at);
    -- Only for someone whose walks weren't reaching Hound when they typed:
    -- nothing with miles had synced in the 7 days before. Someone whose walks
    -- sync typed the miles for another walk, so both count.
    -- And only once Hound could see that week (hand_miles_saw_week).
    if public.hand_miles_saw_week(new.challenge_id, new.user_id, typed_at)
       and not public.hand_miles_walks_syncing(new.user_id, typed_at) then
      overlap := least(typed, raw, before_mi);
    end if;
  end if;
  new.raw_distance_mi := raw;
  new.hand_typed_mi := typed;
  new.hand_overlap_mi := overlap;
  new.hand_mi := typed - overlap;
  new.distance_mi := least(150, raw + new.hand_mi);
  return new;
end;
$$;
revoke execute on function public.progress_snapshots_miles_by_hand() from public, anon, authenticated;

-- Days already saved: put them right (a touch, as hand_miles_refresh does).
update public.progress_snapshots ps
   set hand_mi = ps.hand_mi
  where coalesce(ps.raw_distance_mi, 0) > 0
    and public.hand_miles_stand_in_applies(ps.challenge_id)
    and exists (select 1 from public.hand_miles h
                where h.challenge_id = ps.challenge_id and h.user_id = ps.user_id and h.day = ps.day);
