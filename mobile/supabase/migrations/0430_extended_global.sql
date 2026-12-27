-- 0430: Extended distance for Globals (Steve, Dec 2026: "Add Extended distance
-- to Globals", for 2,027 in 2027). 0423 kept it to friends', club and community
-- challenges; an admin can now stretch a Global miles Distance too: a year
-- long, a goal each, joining open to the end, late joiners' share, the finish
-- Bones and badge, and the Global's places paid by miles at the end as before.

create or replace function public.extended_setup(p_challenge uuid, p_days int, p_goal_mi numeric, p_start_day date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cfg public.extended_config;
  c public.challenges;
  tz text := public.workout_log_tz(auth.uid());
  v_start timestamptz;
  v_day date;
begin
  select * into cfg from public.extended_config;
  if not coalesce(cfg.enabled, false) then
    raise exception 'Extended distance is off right now.';
  end if;
  select * into c from public.challenges where id = p_challenge for update;
  if not found or c.created_by is distinct from me then
    raise exception 'Only whoever made it can set that up.';
  end if;
  if c.kind::text <> 'distance' or coalesce(c.distance_goal_unit, 'miles') <> 'miles' then
    raise exception 'Extended distance is a miles Distance challenge.';
  end if;
  -- A Global (0430): only an admin's, as Admin publishes it.
  if c.is_global and not coalesce((select p.is_admin from public.profiles p where p.id = me), false) then
    raise exception 'Only an admin can set up a Global.';
  end if;
  if exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id <> me) then
    raise exception 'Someone has already joined, so its length is set.';
  end if;
  if p_days is null or p_days < 7 or p_days > cfg.max_days then
    raise exception 'Pick 7 to % days.', cfg.max_days;
  end if;
  if p_goal_mi is null or p_goal_mi < 1 or p_goal_mi > 100000 then
    raise exception 'Pick a goal of 1 to 100,000 miles.';
  end if;
  v_start := c.starts_at;
  v_day := coalesce(c.start_day, (c.starts_at at time zone tz)::date);
  if p_start_day is not null and p_start_day <> v_day then
    if p_start_day < (now() at time zone tz)::date or p_start_day > (now() at time zone tz)::date + 366 then
      raise exception 'Start it within the next year.';
    end if;
    v_day := p_start_day;
    v_start := p_start_day::timestamp at time zone tz;
    -- Nothing from before the new first day counts.
    delete from public.progress_snapshots s where s.challenge_id = c.id and s.day < v_day;
  end if;
  update public.challenges set
    extended = true,
    distance_per_person = true,
    distance_goal_unit = 'miles',
    distance_goal_mi = round(p_goal_mi, 1),
    duration_days = p_days,
    starts_at = v_start,
    ends_at = v_start + make_interval(days => p_days),
    start_day = v_day,
    join_closes_at = case when c.join_closes_at is null then null else v_start + make_interval(days => p_days) end,
    -- Goals each: never the group's world tour (0402).
    world_tour = false
  where id = c.id;
  return public.extended_state(c.id);
end;
$$;
revoke execute on function public.extended_setup(uuid, int, numeric, date) from public, anon;
grant execute on function public.extended_setup(uuid, int, numeric, date) to authenticated;
