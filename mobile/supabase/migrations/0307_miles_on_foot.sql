-- 0307: what counts in a miles challenge (Steve, Dec 2026: a tester in the
-- 100 miles for December, "it counted my bike and run miles. Can I edit?").
--
-- A miles Distance challenge that counts logged workouts took every
-- workout's miles, rides included. Now:
--
--   challenges.miles_on_foot   the creator's choice: walks, runs and hikes
--                              only (true, the default for new ones), or
--                              rides too. The creator can change it while
--                              it runs (set_miles_on_foot); everyone's
--                              phone counts again on its next sync.
--   challenge_workout_skips    a person's own workouts left out of a
--                              challenge ("Don't count" on its card). It
--                              only ever lowers their own miles.
--   set_my_miles_days          the phone's miles for days it read workouts
--                              on but none counted: 0 is real then, and an
--                              app write of 0 keeps what was there (0115).
--
-- The phone does the counting (it has the workouts); the server keeps the
-- choices. Running December miles challenges switch to on foot (the
-- creator can switch back). Admin → Overview → Games → Miles challenges.
--
-- Run this once, after 0306, in the SQL Editor.

alter table public.challenges add column if not exists miles_on_foot boolean not null default false;
alter table public.challenges add column if not exists miles_on_foot_set_at timestamptz;
alter table public.challenges alter column miles_on_foot set default true;

update public.challenges c set miles_on_foot = true
where c.kind::text = 'distance' and coalesce(c.distance_goal_unit, 'miles') = 'miles'
  and coalesce(c.distance_source, 'workouts') = 'workouts'
  and c.start_day >= date '2026-11-30' and now() < c.ends_at;

create table if not exists public.challenge_workout_skips (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The workout's own id on the phone (HealthKit's uuid, Health
  -- Connect's record id), as Bingo keys them (0054: a start time isn't
  -- one workout).
  workout_key text not null check (length(workout_key) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id, workout_key)
);
alter table public.challenge_workout_skips enable row level security;
revoke all on public.challenge_workout_skips from anon, authenticated;

-- Why the caller can't change what counts for them here, or null.
create or replace function public.miles_counting_reason(p_challenge uuid, p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'distance' or coalesce(c.distance_goal_unit, 'miles') <> 'miles' then
    return 'That''s for a miles challenge.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = p_user) then
    return 'Join the challenge first.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at + interval '1 day' then
    return 'This challenge is over.';
  end if;
  return null;
end;
$$;
revoke execute on function public.miles_counting_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.my_workout_skips(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(s.workout_key order by s.created_at, s.workout_key), '[]'::jsonb)
  from public.challenge_workout_skips s
  where s.challenge_id = p_challenge and s.user_id = auth.uid();
$$;
revoke execute on function public.my_workout_skips(uuid) from public, anon;
grant execute on function public.my_workout_skips(uuid) to authenticated;

-- Leave one of your workouts out (p_skip true) or count it again.
create or replace function public.skip_challenge_workout(p_challenge uuid, p_key text, p_skip boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  why text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  why := public.miles_counting_reason(p_challenge, me);
  if why is not null then
    raise exception '%', why;
  end if;
  if p_key is null or length(p_key) not between 1 and 200 then
    raise exception 'Which workout?';
  end if;
  if p_skip then
    insert into public.challenge_workout_skips (challenge_id, user_id, workout_key)
      values (p_challenge, me, p_key) on conflict do nothing;
  else
    delete from public.challenge_workout_skips
    where challenge_id = p_challenge and user_id = me and workout_key = p_key;
  end if;
  return public.my_workout_skips(p_challenge);
end;
$$;
revoke execute on function public.skip_challenge_workout(uuid, text, boolean) from public, anon;
grant execute on function public.skip_challenge_workout(uuid, text, boolean) to authenticated;

-- The creator's (or an admin's) choice: walks, runs and hikes only, or rides too.
create or replace function public.set_miles_on_foot(p_challenge uuid, p_on boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or c.kind::text <> 'distance' or coalesce(c.distance_goal_unit, 'miles') <> 'miles' then
    raise exception 'That''s for a miles challenge.';
  end if;
  if me is null or (c.created_by <> me and not exists (select 1 from public.profiles p where p.id = me and p.is_admin)) then
    raise exception 'Only the challenge''s creator can change that.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at + interval '1 day' then
    raise exception 'This challenge is over.';
  end if;
  update public.challenges set miles_on_foot = coalesce(p_on, true), miles_on_foot_set_at = now() where id = p_challenge;
  return coalesce(p_on, true);
end;
$$;
revoke execute on function public.set_miles_on_foot(uuid, boolean) from public, anon;
grant execute on function public.set_miles_on_foot(uuid, boolean) to authenticated;

-- The phone's own miles for days where it read workouts but none counted
-- (left out, or rides in an on-foot challenge): [{day, mi}]. Within the
-- challenge's days, 0 to 150 a day; hand miles stay added.
create or replace function public.set_my_miles_days(p_challenge uuid, p_days jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  why text;
  e jsonb;
  d date;
  v numeric;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  why := public.miles_counting_reason(p_challenge, me);
  if why is not null then
    raise exception '%', why;
  end if;
  select * into c from public.challenges where id = p_challenge;
  for e in select * from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) loop
    d := (e ->> 'day')::date;
    v := greatest(0, least(150, coalesce((e ->> 'mi')::numeric, 0)));
    if d is null or d < c.start_day or d > c.start_day + c.duration_days - 1 then
      continue;
    end if;
    insert into public.progress_snapshots as p (challenge_id, user_id, day, steps, distance_mi, raw_distance_mi)
      values (p_challenge, me, d, 0, v, v)
    on conflict (challenge_id, user_id, day) do update set raw_distance_mi = v, distance_mi = v;
  end loop;
end;
$$;
revoke execute on function public.set_my_miles_days(uuid, jsonb) from public, anon;
grant execute on function public.set_my_miles_days(uuid, jsonb) to authenticated;

-- 0304's trigger, with one more case: a write that sets the phone's own
-- miles directly (set_my_miles_days) wins, even when the total comes out
-- the same as before.
create or replace function public.progress_snapshots_miles_by_hand()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  raw numeric;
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
  new.raw_distance_mi := greatest(0, raw);
  new.hand_mi := coalesce((select sum(h.miles) from public.hand_miles h
                           where h.challenge_id = new.challenge_id and h.user_id = new.user_id and h.day = new.day), 0);
  new.distance_mi := least(150, new.raw_distance_mi + new.hand_mi);
  return new;
end;
$$;
revoke execute on function public.progress_snapshots_miles_by_hand() from public, anon, authenticated;

-- Admin: 0304's numbers, plus on foot / rides too and what's left out.
create or replace function public.admin_miles_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return jsonb_build_object(
    'miles_live', (select count(*) from public.challenges c
                   where c.kind::text = 'distance' and coalesce(c.distance_goal_unit, 'miles') = 'miles' and now() < c.ends_at),
    'per_person_live', (select count(*) from public.challenges c
                        where c.kind::text = 'distance' and c.distance_per_person and now() < c.ends_at),
    'per_person_ever', (select count(*) from public.challenges c where c.kind::text = 'distance' and c.distance_per_person),
    'hand_on_live', (select count(*) from public.challenges c
                     where c.kind::text = 'distance' and c.hand_miles_cap is not null and now() < c.ends_at),
    'hand_on_ever', (select count(*) from public.challenges c where c.kind::text = 'distance' and c.hand_miles_cap is not null),
    'hand_people_ever', (select count(distinct h.user_id) from public.hand_miles h),
    'hand_people_7d', (select count(distinct h.user_id) from public.hand_miles h where h.created_at > now() - interval '7 days'),
    'hand_entries_7d', (select count(*) from public.hand_miles h where h.created_at > now() - interval '7 days'),
    'hand_miles_7d', (select coalesce(round(sum(h.miles), 1), 0) from public.hand_miles h where h.created_at > now() - interval '7 days'),
    'edited_7d', (select count(*) from public.hand_miles h where h.updated_at > now() - interval '7 days'),
    'hand_by_activity_7d', (select jsonb_build_object(
        'walk', coalesce(round(sum(h.miles) filter (where h.activity = 'walk'), 1), 0),
        'jog', coalesce(round(sum(h.miles) filter (where h.activity = 'jog'), 1), 0),
        'run', coalesce(round(sum(h.miles) filter (where h.activity = 'run'), 1), 0))
      from public.hand_miles h where h.created_at > now() - interval '7 days'),
    -- Catching up: entries for an earlier day than the one they were made on.
    'backfilled_7d', (select count(*) from public.hand_miles h
                      where h.created_at > now() - interval '7 days' and h.day < (h.created_at at time zone 'UTC')::date - 1),
    -- Of the people in per-person challenges that have ended, how many reached the goal.
    'reached_ended', (select count(*) from (
        select cp.challenge_id, cp.user_id from public.challenge_participants cp
        join public.challenges c on c.id = cp.challenge_id
        where c.kind::text = 'distance' and c.distance_per_person and now() >= c.ends_at
          and (select coalesce(sum(ps.distance_mi), 0) from public.progress_snapshots ps
               where ps.challenge_id = cp.challenge_id and ps.user_id = cp.user_id) >= c.distance_goal_mi) r),
    'in_ended', (select count(*) from public.challenge_participants cp
                 join public.challenges c on c.id = cp.challenge_id
                 where c.kind::text = 'distance' and c.distance_per_person and now() >= c.ends_at),
    -- 0307: what counts.
    'on_foot_live', (select count(*) from public.challenges c
                     where c.kind::text = 'distance' and coalesce(c.distance_goal_unit, 'miles') = 'miles'
                       and coalesce(c.distance_source, 'workouts') = 'workouts' and c.miles_on_foot and now() < c.ends_at),
    'rides_live', (select count(*) from public.challenges c
                   where c.kind::text = 'distance' and coalesce(c.distance_goal_unit, 'miles') = 'miles'
                     and coalesce(c.distance_source, 'workouts') = 'workouts' and not c.miles_on_foot and now() < c.ends_at),
    'switched_ever', (select count(*) from public.challenges c where c.miles_on_foot_set_at is not null),
    'skip_people_ever', (select count(distinct s.user_id) from public.challenge_workout_skips s),
    'skips_7d', (select count(*) from public.challenge_workout_skips s where s.created_at > now() - interval '7 days'));
end;
$$;
revoke execute on function public.admin_miles_overview() from public, anon;
grant execute on function public.admin_miles_overview() to authenticated;
