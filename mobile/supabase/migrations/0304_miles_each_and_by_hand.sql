-- 0304: Miles challenges: a goal for each person, and miles added by hand
-- (Steve, Dec 2026: a friend's "100 miles in December", "miles, not steps
-- ... can we add miles manually if need be in a slick interface". His
-- picks: a per-person goal; hand miles a creator's switch with a daily cap
-- the creator picks, and anyone who missed days can add them back to the
-- start of the challenge).
--
-- Only a miles Distance challenge (kind 'distance', unit 'miles') has them.
--
--   distance_per_person  false: everyone's miles add up toward the group
--                        target, as before. true: distance_goal_mi is each
--                        person's own goal ("100 miles each"); the board is
--                        still most miles, and who has reached it shows.
--   hand_miles_cap       null: no miles by hand (the default). A number:
--                        hand miles are on, up to that many a person a day
--                        (1 to 50).
--
-- Hand miles (hand_miles, a row an entry: walk, jog or run, the day, the
-- miles) can go on any day from the challenge's first to today, so someone
-- who didn't open Hound for days can catch up. They join the day's
-- progress server-side: progress_snapshots keeps the phone's own miles in
-- raw_distance_mi and the day's hand miles in hand_mi, and distance_mi is
-- the two added (progress_snapshots_miles_by_hand, which runs after
-- progress_snapshots_keep_steps: the names sort that way), so the board,
-- results and prizes need nothing new. An entry can be changed (miles, day,
-- activity) or deleted while the challenge runs (Steve: "super easy and
-- clean to set miles and modify if required"), still within the day's cap.
-- Nothing here touches steps or Move points.
--
--   hand_miles_state(challenge)              the sheet: the cap, the days
--                                            you can add to, your entries,
--                                            everyone's hand miles
--   add_hand_miles(challenge, day, activity, miles)
--   update_hand_miles(id, day, activity, miles)
--   remove_hand_miles(id)
--   admin_miles_overview()                   Admin → Games → Miles
--
-- Run this once, after 0303, in the SQL Editor. The app reads the two new
-- columns, so run it before `npm run update:production`.

alter table public.challenges
  add column if not exists distance_per_person boolean not null default false,
  add column if not exists hand_miles_cap numeric check (hand_miles_cap is null or (hand_miles_cap >= 1 and hand_miles_cap <= 50));

alter table public.progress_snapshots
  add column if not exists raw_distance_mi numeric,
  add column if not exists hand_mi numeric not null default 0;

create table if not exists public.hand_miles (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  activity text not null check (activity in ('walk', 'jog', 'run')),
  miles numeric not null check (miles > 0 and miles <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz
);
alter table public.hand_miles add column if not exists updated_at timestamptz;
create index if not exists hand_miles_by_day on public.hand_miles (challenge_id, user_id, day);
create index if not exists hand_miles_at on public.hand_miles (created_at desc);
alter table public.hand_miles enable row level security;
revoke all on public.hand_miles from anon, authenticated;

-- A day's hand miles join its progress: distance_mi = the phone's miles +
-- the hand miles. A write that changes distance_mi is the phone's (its
-- miles); one that leaves it (add_hand_miles' touch) keeps them.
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
drop trigger if exists progress_snapshots_miles_by_hand on public.progress_snapshots;
create trigger progress_snapshots_miles_by_hand before insert or update on public.progress_snapshots
  for each row execute function public.progress_snapshots_miles_by_hand();

-- Put a day's progress right after its hand miles change.
create or replace function public.hand_miles_refresh(p_challenge uuid, p_user uuid, p_day date)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.progress_snapshots (challenge_id, user_id, day, steps, distance_mi, raw_distance_mi)
    values (p_challenge, p_user, p_day, 0, 0, 0)
  on conflict (challenge_id, user_id, day) do update set hand_mi = public.progress_snapshots.hand_mi;
end;
$$;
revoke execute on function public.hand_miles_refresh(uuid, uuid, date) from public, anon, authenticated;

-- Why hand miles can't be added here, or null when they can.
create or replace function public.hand_miles_reason(p_challenge uuid, p_user uuid)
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
    return 'Miles by hand are for a miles challenge.';
  end if;
  if c.hand_miles_cap is null then
    return 'This challenge counts only the miles your phone tracks.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = p_user) then
    return 'Join the challenge to add miles.';
  end if;
  if c.score_settled_at is not null or now() >= c.ends_at + interval '1 day' then
    return 'This challenge is over.';
  end if;
  if public.soccer_today(p_user) < c.start_day then
    return 'This challenge hasn''t started yet.';
  end if;
  return null;
end;
$$;
revoke execute on function public.hand_miles_reason(uuid, uuid) from public, anon, authenticated;

create or replace function public.hand_miles_state(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  first_day date;
  last_day date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then
    raise exception 'That challenge isn''t there.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join the challenge to see that.';
  end if;
  first_day := c.start_day;
  last_day := least(public.soccer_today(me), c.start_day + c.duration_days - 1);
  return jsonb_build_object(
    'per_person', c.distance_per_person,
    'goal_mi', c.distance_goal_mi,
    'cap', c.hand_miles_cap,
    'reason', public.hand_miles_reason(p_challenge, me),
    'first_day', first_day,
    'last_day', last_day,
    -- Your entries, newest first, and which can still be undone.
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'day', h.day, 'activity', h.activity, 'miles', h.miles,
                                          'at', h.created_at, 'can_edit', public.hand_miles_reason(p_challenge, me) is null)
                       order by h.created_at desc)
      from public.hand_miles h where h.challenge_id = p_challenge and h.user_id = me), '[]'::jsonb),
    -- Your hand miles by day, for "N left on that day".
    'by_day', coalesce((
      select jsonb_object_agg(x.day, x.miles) from (
        select h.day, sum(h.miles) as miles from public.hand_miles h
        where h.challenge_id = p_challenge and h.user_id = me group by h.day) x), '{}'::jsonb),
    -- Everyone's hand miles, so the board can mark them.
    'by_user', coalesce((
      select jsonb_object_agg(x.user_id, x.miles) from (
        select h.user_id, sum(h.miles) as miles from public.hand_miles h
        where h.challenge_id = p_challenge group by h.user_id) x), '{}'::jsonb));
end;
$$;
revoke execute on function public.hand_miles_state(uuid) from public, anon;
grant execute on function public.hand_miles_state(uuid) to authenticated;

create or replace function public.add_hand_miles(p_challenge uuid, p_day date, p_activity text, p_miles numeric)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges%rowtype;
  v_reason text;
  last_day date;
  miles numeric := round(coalesce(p_miles, 0), 2);
  had numeric;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  v_reason := public.hand_miles_reason(p_challenge, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  select * into c from public.challenges where id = p_challenge;
  if p_activity is null or p_activity not in ('walk', 'jog', 'run') then
    raise exception 'Pick walk, jog or run.';
  end if;
  last_day := least(public.soccer_today(me), c.start_day + c.duration_days - 1);
  if p_day is null or p_day < c.start_day or p_day > last_day then
    raise exception 'Pick a day from the challenge''s first day to today.';
  end if;
  if miles <= 0 then
    raise exception 'Enter how many miles.';
  end if;
  -- One at a time per person, so two quick adds can't both pass the cap.
  perform 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me for update;
  select coalesce(sum(h.miles), 0) into had from public.hand_miles h
    where h.challenge_id = p_challenge and h.user_id = me and h.day = p_day;
  if had + miles > c.hand_miles_cap then
    raise exception '%', case when had >= c.hand_miles_cap
      then 'That day already has the most miles you can add by hand (' || trim(to_char(c.hand_miles_cap, 'FM999.99')) || ').'
      else 'You can add up to ' || trim(to_char(c.hand_miles_cap - had, 'FM999.99')) || ' more miles by hand for that day.' end;
  end if;
  insert into public.hand_miles (challenge_id, user_id, day, activity, miles) values (p_challenge, me, p_day, p_activity, miles);
  perform public.hand_miles_refresh(p_challenge, me, p_day);
  return public.hand_miles_state(p_challenge);
end;
$$;
revoke execute on function public.add_hand_miles(uuid, date, text, numeric) from public, anon;
grant execute on function public.add_hand_miles(uuid, date, text, numeric) to authenticated;

-- Change an entry: its miles, day or activity, within the day's cap (not
-- counting the entry itself).
create or replace function public.update_hand_miles(p_id uuid, p_day date, p_activity text, p_miles numeric)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  h public.hand_miles%rowtype;
  c public.challenges%rowtype;
  v_reason text;
  last_day date;
  v_miles numeric := round(coalesce(p_miles, 0), 2);
  had numeric;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into h from public.hand_miles where id = p_id and user_id = me;
  if h.id is null then
    raise exception 'That entry isn''t there.';
  end if;
  v_reason := public.hand_miles_reason(h.challenge_id, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  select * into c from public.challenges where id = h.challenge_id;
  if p_activity is null or p_activity not in ('walk', 'jog', 'run') then
    raise exception 'Pick walk, jog or run.';
  end if;
  last_day := least(public.soccer_today(me), c.start_day + c.duration_days - 1);
  if p_day is null or p_day < c.start_day or p_day > last_day then
    raise exception 'Pick a day from the challenge''s first day to today.';
  end if;
  if v_miles <= 0 then
    raise exception 'Enter how many miles.';
  end if;
  perform 1 from public.challenge_participants cp where cp.challenge_id = h.challenge_id and cp.user_id = me for update;
  select coalesce(sum(x.miles), 0) into had from public.hand_miles x
    where x.challenge_id = h.challenge_id and x.user_id = me and x.day = p_day and x.id <> p_id;
  if had + v_miles > c.hand_miles_cap then
    raise exception '%', case when had >= c.hand_miles_cap
      then 'That day already has the most miles you can add by hand (' || trim(to_char(c.hand_miles_cap, 'FM999.99')) || ').'
      else 'You can add up to ' || trim(to_char(c.hand_miles_cap - had, 'FM999.99')) || ' more miles by hand for that day.' end;
  end if;
  update public.hand_miles set day = p_day, activity = p_activity, miles = v_miles, updated_at = now() where id = p_id;
  perform public.hand_miles_refresh(h.challenge_id, me, h.day);
  if p_day <> h.day then
    perform public.hand_miles_refresh(h.challenge_id, me, p_day);
  end if;
  return public.hand_miles_state(h.challenge_id);
end;
$$;
revoke execute on function public.update_hand_miles(uuid, date, text, numeric) from public, anon;
grant execute on function public.update_hand_miles(uuid, date, text, numeric) to authenticated;

-- Delete an entry, while the challenge runs.
create or replace function public.remove_hand_miles(p_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  h public.hand_miles%rowtype;
  v_reason text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into h from public.hand_miles where id = p_id and user_id = me;
  if h.id is null then
    raise exception 'That entry isn''t there.';
  end if;
  v_reason := public.hand_miles_reason(h.challenge_id, me);
  if v_reason is not null then
    raise exception '%', v_reason;
  end if;
  delete from public.hand_miles where id = p_id;
  perform public.hand_miles_refresh(h.challenge_id, me, h.day);
  return public.hand_miles_state(h.challenge_id);
end;
$$;
revoke execute on function public.remove_hand_miles(uuid) from public, anon;
grant execute on function public.remove_hand_miles(uuid) to authenticated;

-- Admin → Overview → Games → Miles challenges.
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
                 where c.kind::text = 'distance' and c.distance_per_person and now() >= c.ends_at));
end;
$$;
revoke execute on function public.admin_miles_overview() from public, anon;
grant execute on function public.admin_miles_overview() to authenticated;
