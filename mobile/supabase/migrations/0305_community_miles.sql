-- 0305: A community challenge ("Anyone with the code", 0152) can be a miles
-- challenge with a goal for each person and miles by hand (0304), too
-- (Steve, Dec 2026: a December 100 miles "makes more sense for a Community
-- Challenge where folks can join as needed"). Its join window already runs
-- as long as the creator picks, to the last day; publish_community_challenge
-- now takes p_distance_per_person and p_hand_miles_cap (the old signature
-- goes, so a call without them isn't ambiguous; both default to off).
-- It can also run 31 days now (it was 3 to 30), so a whole month fits.
--
-- Run this once, after 0304, in the SQL Editor.

drop function if exists public.publish_community_challenge(text, text, public.challenge_kind, int, timestamptz, timestamptz, boolean, int, text, numeric, int, text, text, text, int);
CREATE OR REPLACE FUNCTION public.publish_community_challenge(p_name text, p_description text, p_kind challenge_kind, p_duration_days integer, p_starts_at timestamp with time zone, p_join_closes_at timestamp with time zone, p_org_only boolean DEFAULT false, p_daily_goal_steps integer DEFAULT NULL::integer, p_distance_goal_unit text DEFAULT NULL::text, p_distance_goal_mi numeric DEFAULT NULL::numeric, p_distance_goal_steps integer DEFAULT NULL::integer, p_bingo_card_type text DEFAULT NULL::text, p_course_id text DEFAULT NULL::text, p_distance_source text DEFAULT NULL::text, p_bingo_size integer DEFAULT NULL::integer, p_distance_per_person boolean DEFAULT false, p_hand_miles_cap numeric DEFAULT NULL::numeric)
 RETURNS TABLE(id uuid, join_code text, review_state text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare
  me uuid := auth.uid();
  cfg public.community_config;
  problem text;
  ends timestamptz;
  new_id uuid;
  code text;
  state text;
  my_org uuid;
  nm text := trim(coalesce(p_name, ''));
  descr text := nullif(trim(coalesce(p_description, '')), '');
begin
  if p_bingo_size is not null and p_bingo_size not in (3, 4, 5) then
    raise exception 'A Bingo card is 3×3, 4×4 or 5×5.';
  end if;
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cfg from public.community_config;
  problem := public.community_publish_problem(me);
  if problem is not null then
    raise exception '%', problem;
  end if;
  if cfg.age_gate and not exists (select 1 from public.community_age_ok a where a.user_id = me) then
    raise exception 'Confirm you''re 13 or older first.';
  end if;
  if p_kind not in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly') then
    raise exception 'That kind of challenge can''t be a community challenge.';
  end if;
  if char_length(nm) < 1 or char_length(nm) > 40 then
    raise exception 'Give it a name of up to 40 characters.';
  end if;
  if char_length(coalesce(descr, '')) > 120 then
    raise exception 'Keep the description to 120 characters.';
  end if;
  problem := coalesce(public.community_words_problem(nm), public.community_words_problem(descr));
  if problem is not null then
    raise exception '%', problem;
  end if;
  if p_kind = 'seventyfive' then
    if p_duration_days <> 75 then
      raise exception 'A 75 Day Challenge runs 75 days.';
    end if;
  elsif p_duration_days is null or p_duration_days < 3 or p_duration_days > 31 then
    raise exception 'A community challenge runs 3 to 31 days.';
  end if;
  if p_starts_at is null or p_starts_at < now() - interval '1 day' or p_starts_at > now() + interval '15 days' then
    raise exception 'Pick a start date in the next two weeks.';
  end if;
  ends := p_starts_at + make_interval(days => p_duration_days);
  if p_join_closes_at is null or p_join_closes_at <= now() or p_join_closes_at > ends then
    raise exception 'Joining has to close after now and no later than the challenge ends.';
  end if;
  if p_kind = 'streak' and coalesce(p_daily_goal_steps, 0) <= 0 then
    raise exception 'A Daily Streak needs a daily step goal.';
  end if;
  if p_kind = 'distance' and not (
    (p_distance_goal_unit = 'miles' and coalesce(p_distance_goal_mi, 0) > 0)
    or (p_distance_goal_unit = 'steps' and coalesce(p_distance_goal_steps, 0) > 0)
  ) then
    raise exception 'A Distance challenge needs a group target.';
  end if;
  if p_kind = 'journey' and (p_course_id is null or coalesce(p_distance_goal_mi, 0) <= 0) then
    raise exception 'A Journey needs a course.';
  end if;
  if p_distance_source is not null and p_distance_source not in ('workouts', 'all') then
    raise exception 'Miles count from logged workouts or every mile.';
  end if;
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.ends_at > now() and c.review_state <> 'removed'
  ) >= cfg.max_live then
    raise exception 'You have % community challenges running. Wait for one to end first.', cfg.max_live;
  end if;
  if (
    select count(*) from public.challenges c
    where c.created_by = me and c.community and c.created_at > now() - interval '7 days'
  ) >= cfg.max_per_week then
    raise exception 'You''ve published % this week. Try again in a few days.', cfg.max_per_week;
  end if;
  if p_org_only then
    select p.organization_id into my_org from public.profiles p where p.id = me;
    if my_org is null then
      raise exception 'You''re not in an organization.';
    end if;
  end if;

  code := public.community_new_code();
  state := case when cfg.pre_review then 'pending' else 'listed' end;
  insert into public.challenges (
    name, kind, created_by, duration_days, starts_at, ends_at,
    daily_goal_steps, distance_goal_unit, distance_goal_mi, distance_goal_steps, bingo_card_type, course_id,
    distance_source, bingo_size, is_global, join_closes_at, organization_id,
    community, join_code, description, review_state,
    distance_per_person, hand_miles_cap
  ) values (
    nm, p_kind, me, p_duration_days, p_starts_at, ends,
    case when p_kind = 'streak' then p_daily_goal_steps end,
    case when p_kind = 'distance' then p_distance_goal_unit when p_kind = 'journey' then 'miles' end,
    case when (p_kind = 'distance' and p_distance_goal_unit = 'miles') or p_kind = 'journey' then p_distance_goal_mi end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'steps' then p_distance_goal_steps end,
    case when p_kind = 'bingo' then coalesce(p_bingo_card_type, 'variety') end,
    case when p_kind = 'journey' or (p_kind = 'distance' and p_distance_goal_unit = 'miles') then p_course_id end,
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_distance_source end,
    case when p_kind = 'bingo' and coalesce(p_bingo_card_type, 'variety') = 'hound' then p_bingo_size end,
    false, p_join_closes_at, my_org,
    true, code, descr, state,
    -- 0305: a miles challenge's goal for each person, and miles by hand.
    p_kind = 'distance' and p_distance_goal_unit = 'miles' and coalesce(p_distance_per_person, false),
    case when p_kind = 'distance' and p_distance_goal_unit = 'miles' then p_hand_miles_cap end
  )
  returning challenges.id into new_id;
  insert into public.challenge_participants (challenge_id, user_id) values (new_id, me)
    on conflict (challenge_id, user_id) do nothing;
  return query select new_id, code, state;
end;
$function$;

revoke execute on function public.publish_community_challenge(text, text, public.challenge_kind, int, timestamptz, timestamptz, boolean, int, text, numeric, int, text, text, text, int, boolean, numeric) from public, anon;
grant execute on function public.publish_community_challenge(text, text, public.challenge_kind, int, timestamptz, timestamptz, boolean, int, text, numeric, int, text, text, text, int, boolean, numeric) to authenticated;
