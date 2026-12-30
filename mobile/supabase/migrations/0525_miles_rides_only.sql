-- 0525: rides-only miles challenges (Steve, Dec 2026: "2027 bike miles,
-- 2027 workout miles (runs/walks/hikes), and 2027 miles (all step
-- activities)").
--
-- A miles Distance challenge counting logged workouts (0307) took walks,
-- runs and hikes (miles_on_foot, the default) or rides too. Now a third
-- choice, rides only:
--   challenges.miles_rides_only   true: only bike rides' miles count
--                                 (miles_on_foot is then false). The phone
--                                 does the counting (milesCount.ts's
--                                 isRide), as for on foot.
--   set_miles_counts(challenge, mode)   'foot' | 'rides' | 'both', the
--                                 creator's (or an admin's) while it runs.
--   set_miles_on_foot             (0307, older apps) clears rides only.
--   admin_miles_overview          adds rides_only_live; rides_live is
--                                 rides too.

alter table public.challenges add column if not exists miles_rides_only boolean not null default false;

create or replace function public.set_miles_counts(p_challenge uuid, p_mode text)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
begin
  if p_mode is null or p_mode not in ('foot', 'rides', 'both') then
    raise exception 'Pick on foot, rides or both.';
  end if;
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
  update public.challenges
     set miles_on_foot = (p_mode = 'foot'),
         miles_rides_only = (p_mode = 'rides'),
         miles_on_foot_set_at = now()
   where id = p_challenge;
  return p_mode;
end;
$$;
revoke execute on function public.set_miles_counts(uuid, text) from public, anon;
grant execute on function public.set_miles_counts(uuid, text) to authenticated;

create or replace function public.set_miles_on_foot(p_challenge uuid, p_on boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.set_miles_counts(p_challenge, case when coalesce(p_on, true) then 'foot' else 'both' end);
  return coalesce(p_on, true);
end;
$$;
revoke execute on function public.set_miles_on_foot(uuid, boolean) from public, anon;
grant execute on function public.set_miles_on_foot(uuid, boolean) to authenticated;

-- Admin: 0307's, with rides only (0525).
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
                     and coalesce(c.distance_source, 'workouts') = 'workouts' and not c.miles_on_foot and not c.miles_rides_only and now() < c.ends_at),
    'rides_only_live', (select count(*) from public.challenges c
                        where c.kind::text = 'distance' and coalesce(c.distance_goal_unit, 'miles') = 'miles'
                          and coalesce(c.distance_source, 'workouts') = 'workouts' and c.miles_rides_only and now() < c.ends_at),
    'switched_ever', (select count(*) from public.challenges c where c.miles_on_foot_set_at is not null),
    'skip_people_ever', (select count(distinct s.user_id) from public.challenge_workout_skips s),
    'skips_7d', (select count(*) from public.challenge_workout_skips s where s.created_at > now() - interval '7 days'));
end;
$$;
revoke execute on function public.admin_miles_overview() from public, anon;
grant execute on function public.admin_miles_overview() to authenticated;
