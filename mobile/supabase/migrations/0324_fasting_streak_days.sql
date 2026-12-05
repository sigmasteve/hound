-- 0324: the fasting streak is the days you fasted in a row (Steve, Dec 2026:
-- "Streak should be the number of days fasted in a row - not just on
-- plan", and "I did a 23 hour fast, so it skipped a day"). It counted
-- only fasts that met their goal, each on the day it ended, so a 15 h
-- fast on a 16 h plan broke it, and a long fast that ended late left a
-- day with no fast ending on it.
--
-- Now any fast at least as long as the shortest plan Hound lists (12:12,
-- so 12 h; Steve: "as long as it's the minimum we have listed") counts
-- for every day it covers, from the day it started to the day it
-- ended. Rest days and the one free miss a week still don't break it.
-- When a fast ends the streak is counted again from the fasts (as a Fix
-- already did, 0286), and the streak bonuses pay for each milestone
-- passed (a fast can add two days at once). Days on plan (the week's
-- board, the 30-day count) are unchanged. Everyone's streak is counted
-- again once, here, under the new rule; the best streak never goes down
-- and no bonuses are paid for that.
--
-- Run this once, after 0323, in the SQL Editor.

-- The shortest plan Hound lists: PLANS[0] in src/fasting/fasting.ts and
-- the goal checks (fasts.goal_hours, fasting_set_goal). Change them
-- together, and the streak follows.
create or replace function public.fasting_shortest_plan()
returns int
language sql
immutable
as $$ select 12 $$;
revoke execute on function public.fasting_shortest_plan() from public, anon, authenticated;

-- The days a person's fasts count for: each fast that's long enough, from
-- the day it started (in their time zone, at most 3 days back) to the day
-- it ended.
create or replace function public.fasting_streak_days(p_user uuid)
returns setof date
language sql
stable
security definer set search_path = public
as $$
  select distinct d::date
  from public.fasts f
  cross join lateral (
    select coalesce(nullif((select p.time_zone from public.profiles p where p.id = p_user), ''), 'UTC') as tz
  ) z
  cross join lateral generate_series(
    least(f.local_day, greatest(f.local_day - 3, (f.started_at at time zone z.tz)::date)),
    f.local_day, interval '1 day') d
  where f.user_id = p_user and f.ended_at is not null and f.local_day is not null
    and (f.on_plan or f.hours >= public.fasting_shortest_plan());
$$;
revoke execute on function public.fasting_streak_days(uuid) from public, anon, authenticated;

-- 0286's count again, over those days instead of the days on plan.
create or replace function public.fasting_restreak(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  fp public.fasting_profiles;
  d date;
  last date := null;
  s int := 0;
  best int := 0;
begin
  select * into fp from public.fasting_profiles where user_id = p_user for update;
  if fp.user_id is null then
    return;
  end if;
  delete from public.fasting_freezes where user_id = p_user;
  for d in select x from public.fasting_streak_days(p_user) x order by 1
  loop
    if last is not null and public.fasting_streak_holds(p_user, last, d, fp.rest_days, true) then
      s := s + 1;
    else
      s := 1;
    end if;
    best := greatest(best, s);
    last := d;
  end loop;
  update public.fasting_profiles
    set streak = s, best_streak = greatest(best_streak, best), last_on = last, updated_at = now()
    where user_id = p_user;
end;
$$;
revoke execute on function public.fasting_restreak(uuid) from public, anon, authenticated;

-- End your fast: 0261's, with the streak counted from the days fasted.
create or replace function public.fasting_end(p_local_date date, p_ended_at timestamptz default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  fp public.fasting_profiles;
  c public.fasting_config;
  f public.fasts;
  en timestamptz := coalesce(p_ended_at, now());
  h numeric;
  plan_ok boolean;
  pay int := 0;
  milestone int := 0;
  old_streak int;
  new_streak int;
  best int;
  k int;
  prev_longest numeric;
  pack_paid int := 0;
begin
  fp := public.fasting_require_ok(me);
  perform public.fasting_check_date(p_local_date);
  select * into f from public.fasts where user_id = me and ended_at is null for update;
  if f.id is null then
    raise exception 'You''re not fasting.';
  end if;
  if en > now() + interval '1 minute' or en <= f.started_at then
    raise exception 'That time is outside your fast.';
  end if;
  en := least(en, now());
  select * into c from public.fasting_config where id;
  select coalesce(max(hours), 0) into prev_longest from public.fasts where user_id = me and ended_at is not null;

  h := round(extract(epoch from (en - f.started_at)) / 3600.0, 2);
  plan_ok := h >= f.goal_hours;
  if not exists (select 1 from public.fasts x where x.user_id = me and x.local_day = p_local_date and x.bones > 0) then
    pay := public.fasting_hours_bones(h, c);
  end if;

  select * into fp from public.fasting_profiles where user_id = me for update;
  old_streak := public.fasting_numbers_streak(me, p_local_date);
  update public.fasts set ended_at = en, hours = h, on_plan = plan_ok, local_day = p_local_date, bones = pay
    where id = f.id;
  perform public.fasting_restreak(me);
  select streak, best_streak into new_streak, best from public.fasting_profiles where user_id = me;
  -- A bonus for each milestone passed (3, 7, 14, 30, 100), once.
  if new_streak > old_streak then
    for k in old_streak + 1 .. least(new_streak, old_streak + 10) loop
      milestone := milestone + public.fasting_streak_bones(k, c);
    end loop;
  end if;
  if milestone > 0 then
    update public.fasts set bones = pay + milestone where id = f.id;
  end if;
  if pay + milestone > 0 then
    update public.profiles set bones_balance = bones_balance + pay + milestone where id = me;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      values (me, 'fasting', 0, 0, pay + milestone);
  end if;
  if f.pack_id is not null then
    pack_paid := public.fasting_pack_settle(f.pack_id);
  end if;

  return jsonb_build_object(
    'fast_id', f.id, 'hours', h, 'goal_hours', f.goal_hours, 'on_plan', plan_ok,
    'bones', pay, 'milestone_bones', milestone, 'pack_bones', pack_paid,
    'streak', new_streak, 'best_streak', best,
    'longest', greatest(prev_longest, h), 'new_longest', h > prev_longest and prev_longest > 0);
end;
$$;
revoke execute on function public.fasting_end(date, timestamptz) from public, anon;
grant execute on function public.fasting_end(date, timestamptz) to authenticated;

-- The streak standing on a day, as fasting_numbers shows it.
create or replace function public.fasting_numbers_streak(p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case
    when fp.last_on is null then 0
    when fp.last_on >= p_day then fp.streak
    when public.fasting_streak_holds(p_user, fp.last_on, p_day, fp.rest_days, false) then fp.streak
    else 0 end
  from public.fasting_profiles fp where fp.user_id = p_user;
$$;
revoke execute on function public.fasting_numbers_streak(uuid, date) from public, anon, authenticated;

-- Everyone's streak, counted again under the new rule (no bonuses for it).
select public.fasting_restreak(fp.user_id) from public.fasting_profiles fp;

-- To undo: run 0261's fasting_end and 0286's fasting_restreak again, then
-- drop function public.fasting_streak_days(uuid); drop function public.fasting_numbers_streak(uuid, date);
-- drop function public.fasting_shortest_plan();
