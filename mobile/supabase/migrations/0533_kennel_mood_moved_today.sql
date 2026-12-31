-- A hound whose person moved today isn't Sleepy (Steve, Dec 2026: a
-- friend walked and worked out, and his hound still slept all day in the
-- Kennel, because the mood only counted days with every goal done and a
-- treat). 0156's kennel_view, with one change: a Kennel walk today
-- (hound_walks) or a workout of 10 minutes or more today (workout_history,
-- on the person's own day, Hound's own sessions and hand logs included)
-- makes the mood at least 'okay'. Hungry still wins in Classic care, and
-- happy is as it was.

create or replace function public.kennel_moved_today(p_user uuid, p_day date)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.hound_walks w where w.user_id = p_user and w.day = p_day)
    or exists (
      select 1 from public.workout_history x
      where x.user_id = p_user
        and x.occurred_at >= (p_day - 1)::timestamptz and x.occurred_at < (p_day + 2)::timestamptz
        and (x.occurred_at at time zone public.workout_log_tz(p_user))::date = p_day
        and greatest(coalesce(case when x.source = 'manual' then x.logged_min end, x.duration_min, 0), 0) >= 10);
$$;
revoke execute on function public.kennel_moved_today(uuid, date) from public, anon, authenticated;

create or replace function public.kennel_view(p_user uuid, p_day date)
returns table (
  name text,
  care_mode text,
  mood text,
  goal_days_7 integer,
  goal_day_today boolean,
  treated_today boolean,
  hearts integer,
  neck_id text,
  head_id text,
  face_id text,
  coat_id text,
  ears text,
  tail text,
  markings text,
  breed_id text,
  body_id text,
  feet_id text
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  k public.kennels;
  days integer;
  today_hit boolean;
  treated boolean;
  h integer;
  score integer;
  m text;
begin
  select * into k from public.kennels x where x.user_id = p_user;
  if not found then
    k.name := 'Scout';
    k.care_mode := 'gentle';
    k.hearts := 3;
    k.ears := 'floppy';
    k.tail := 'wavy';
    k.markings := 'none';
  end if;
  select count(*)::integer into days from public.activity_events e
    where e.user_id = p_user and e.kind = 'goal_day' and e.created_at > now() - interval '7 days';
  today_hit := exists (select 1 from public.goal_streaks g where g.user_id = p_user and g.last_hit_on >= p_day);
  treated := coalesce(k.treated_on >= p_day, false);
  h := public.kennel_hearts(k, p_day);
  score := least(days, 7) + case when treated then 2 else 0 end;
  m := case
    when k.care_mode = 'classic' and h = 0 then 'hungry'
    when today_hit or score >= 4 then 'happy'
    when score >= 2 then 'okay'
    when public.kennel_moved_today(p_user, p_day) then 'okay'
    else 'sleepy'
  end;
  return query select
    k.name, k.care_mode, m, least(days, 7), today_hit, treated,
    case when k.care_mode = 'classic' then h end,
    k.neck_id, k.head_id, k.face_id, k.coat_id, k.ears, k.tail, k.markings, k.breed_id, k.body_id, k.feet_id;
end;
$$;

revoke execute on function public.kennel_view(uuid, date) from public, anon, authenticated;
