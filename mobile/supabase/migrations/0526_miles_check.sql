-- 0526: miles have to be explained, and App in review (Steve, Dec 2026).
--
-- Google's reviewer login (googlereview@) synced 12 days of a review phone's
-- made-up Health Connect history into Walk Around the World: 1,164 miles on
-- 222K steps (about 105 miles). On Android Hound reads Health Connect's
-- Distance from every app on the phone, and the only server limit was 0090's
-- 150 miles a day. Steve: "What are potential ways to game the system and we
-- must stop it"; he picked "miles must be backed, big days flagged".
--
-- 1. The miles check. A day's phone miles (distance_mi less hand miles) count
--    up to what explains them: the day's steps at a long stride
--    (`miles_check_config.steps_per_mile`, 1,300: about 4 ft, a runner's) plus
--    the miles of that day's workouts from Health or Hound (workout_history,
--    not 'manual'; each at most `max_mph` for its minutes). A real ultra or a
--    long ride has its steps or its watch workout behind it. The miles the
--    phone sent are kept (`progress_snapshots.sent_mi`), so a workout that
--    arrives after its day (a trigger on workout_history) puts the day right.
--    Hand miles (0304, the creator's own cap) are left alone.
--    Every write, whoever makes it, so a client writing straight to the table
--    can't get past it either.
-- 2. Flags. A day that was cut, or that counts more than `flag_mi` (50), is a
--    row in `miles_flags` for Admin → Overview → Games → Miles checks: Count
--    it all (`miles_rule` 'all'), Steps only ('steps'), or back to automatic.
-- 3. App in review. Reviewer accounts (`review_accounts`: Apple's, Google's)
--    are test accounts except while their store's switch is on
--    (`review_mode`): on unmarks them (they can join Globals like anyone),
--    off marks them again (out of running Globals). Admin → Status → Test
--    accounts.
--
-- Existing days in running challenges are checked as this runs (the ones
-- with more miles than their steps explain).
--
-- Run this once, after 0525, in the SQL Editor.

-- ─────────────────────────────────────────────────────────────────────
-- 1. The miles check
-- ─────────────────────────────────────────────────────────────────────

create table if not exists public.miles_check_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  -- Steps for a mile at the longest stride we allow (4 ft is 1,320).
  steps_per_mile integer not null default 1300 check (steps_per_mile between 800 and 3000),
  -- A day counting more than this goes on Admin's list, even when explained.
  flag_mi integer not null default 50 check (flag_mi between 10 and 150),
  -- A workout's miles count up to this speed for its minutes.
  max_mph integer not null default 36 check (max_mph between 10 and 60),
  updated_at timestamptz not null default now()
);
insert into public.miles_check_config (id) values (true) on conflict do nothing;
alter table public.miles_check_config enable row level security;
revoke all on public.miles_check_config from anon, authenticated;

alter table public.progress_snapshots
  -- What the phone sent for its own miles, before the check.
  add column if not exists sent_mi numeric(6, 2),
  -- Admin's decision for this day: 'all' counts what was sent, 'steps' only
  -- its steps' miles; null is automatic.
  add column if not exists miles_rule text check (miles_rule in ('all', 'steps'));

create table if not exists public.miles_flags (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('cut', 'big')),
  sent_mi numeric not null,
  steps integer not null default 0,
  steps_mi numeric not null default 0,
  workout_mi numeric not null default 0,
  counted_mi numeric not null,
  first_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided text check (decided in ('all', 'steps')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  primary key (challenge_id, user_id, day)
);
create index if not exists miles_flags_open on public.miles_flags (updated_at desc) where decided is null;
alter table public.miles_flags enable row level security;
revoke all on public.miles_flags from anon, authenticated;

-- A day's workout miles from Health or Hound, each at most max_mph for its
-- minutes, on the person's own calendar day.
create or replace function public.miles_workout_mi(p_user uuid, p_day date)
returns numeric
language plpgsql
stable
security definer set search_path = public
as $$
declare
  tz text;
  mph integer;
  total numeric;
begin
  select coalesce(nullif(p.time_zone, ''), 'UTC') into tz from public.profiles p where p.id = p_user;
  select max_mph into mph from public.miles_check_config;
  begin
    select coalesce(sum(least(w.distance_mi, coalesce(w.duration_min, 0) * coalesce(mph, 36) / 60.0)), 0) into total
      from public.workout_history w
      where w.user_id = p_user
        and coalesce(w.distance_mi, 0) > 0
        and w.source <> 'manual'
        and w.occurred_at >= (p_day - 1)::timestamptz and w.occurred_at < (p_day + 2)::timestamptz
        and (w.occurred_at at time zone coalesce(tz, 'UTC'))::date = p_day;
  exception when others then
    select coalesce(sum(least(w.distance_mi, coalesce(w.duration_min, 0) * coalesce(mph, 36) / 60.0)), 0) into total
      from public.workout_history w
      where w.user_id = p_user and coalesce(w.distance_mi, 0) > 0 and w.source <> 'manual'
        and (w.occurred_at at time zone 'UTC')::date = p_day;
  end;
  return coalesce(total, 0);
end;
$$;
revoke execute on function public.miles_workout_mi(uuid, date) from public, anon, authenticated;

-- Runs after 0304/0307's progress_snapshots_miles_by_hand (triggers run in
-- name order), so distance_mi is already the phone's miles plus hand miles.
create or replace function public.progress_snapshots_miles_check()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  cfg public.miles_check_config%rowtype;
  hand numeric := coalesce(new.hand_mi, 0);
  phone numeric := greatest(0, coalesce(new.distance_mi, 0) - coalesce(new.hand_mi, 0));
  old_phone numeric;
  forced boolean := coalesce(current_setting('hound.miles_recheck', true), '') = '1';
  sent numeric;
  steps_n integer;
  steps_mi numeric;
  work_mi numeric := 0;
  counted numeric;
begin
  -- An upsert whose day is already saved: its update does the work.
  if tg_op = 'INSERT' and exists (
    select 1 from public.progress_snapshots p
    where p.challenge_id = new.challenge_id and p.user_id = new.user_id and p.day = new.day
  ) then
    return new;
  end if;

  if tg_op = 'UPDATE' and not forced then
    old_phone := greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0));
    -- Steps, hand miles or a touch: the phone's miles didn't change.
    if phone = old_phone then
      return new;
    end if;
    -- The phone sending the miles it sent before: the day stays as checked.
    if old.sent_mi is not null and phone = old.sent_mi then
      new.raw_distance_mi := old_phone;
      new.distance_mi := least(150, old_phone + hand);
      return new;
    end if;
  end if;

  select * into cfg from public.miles_check_config;
  sent := case when forced and tg_op = 'UPDATE' then coalesce(old.sent_mi, phone) else phone end;
  if not coalesce(cfg.enabled, false) or sent = 0 then
    new.sent_mi := sent;
    return new;
  end if;

  steps_n := coalesce(new.raw_steps, new.steps, 0);
  steps_mi := steps_n::numeric / cfg.steps_per_mile;
  if new.miles_rule = 'all' or sent <= steps_mi then
    counted := sent;
  elsif new.miles_rule = 'steps' then
    counted := round(steps_mi, 2);
  else
    work_mi := public.miles_workout_mi(new.user_id, new.day);
    counted := round(least(sent, steps_mi + work_mi), 2);
  end if;

  new.sent_mi := sent;
  new.raw_distance_mi := counted;
  new.distance_mi := least(150, counted + hand);

  if new.miles_rule is null and (counted < sent - 0.05 or counted > cfg.flag_mi) then
    insert into public.miles_flags as f (challenge_id, user_id, day, kind, sent_mi, steps, steps_mi, workout_mi, counted_mi)
      values (new.challenge_id, new.user_id, new.day, case when counted < sent - 0.05 then 'cut' else 'big' end,
              sent, steps_n, round(steps_mi, 2), round(work_mi, 2), counted)
    on conflict (challenge_id, user_id, day) do update
      set kind = excluded.kind, sent_mi = excluded.sent_mi, steps = excluded.steps, steps_mi = excluded.steps_mi,
          workout_mi = excluded.workout_mi, counted_mi = excluded.counted_mi, updated_at = now(),
          decided = null, decided_by = null, decided_at = null
      where (f.kind, f.sent_mi, f.steps, f.counted_mi, f.decided) is distinct from
            (excluded.kind, excluded.sent_mi, excluded.steps, excluded.counted_mi, null::text);
  elsif new.miles_rule is null and tg_op = 'UPDATE'
        and (coalesce(old.sent_mi, 0) > greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0)) + 0.05
             or greatest(0, coalesce(old.distance_mi, 0) - coalesce(old.hand_mi, 0)) > cfg.flag_mi) then
    -- It was on the list and no longer needs to be (a workout arrived).
    delete from public.miles_flags f
      where f.challenge_id = new.challenge_id and f.user_id = new.user_id and f.day = new.day and f.decided is null;
  end if;
  return new;
end;
$$;
revoke execute on function public.progress_snapshots_miles_check() from public, anon, authenticated;
drop trigger if exists progress_snapshots_miles_check on public.progress_snapshots;
create trigger progress_snapshots_miles_check before insert or update on public.progress_snapshots
  for each row execute function public.progress_snapshots_miles_check();

-- Check a person's days again (a workout with miles arrived, or Admin
-- decided): each day goes back to what the phone sent, then through the
-- check.
create or replace function public.miles_recheck(p_user uuid, p_day date, p_challenge uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform set_config('hound.miles_recheck', '1', true);
  update public.progress_snapshots ps set sent_mi = ps.sent_mi
    where ps.user_id = p_user and ps.day = p_day
      and (p_challenge is null or ps.challenge_id = p_challenge)
      and ps.sent_mi is not null;
  perform set_config('hound.miles_recheck', '', true);
end;
$$;
revoke execute on function public.miles_recheck(uuid, date, uuid) from public, anon, authenticated;

-- A workout with miles arriving: any day it was cut from is checked again.
create or replace function public.workout_history_miles_recheck()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  tz text;
  d date;
begin
  if coalesce(new.distance_mi, 0) = 0 or new.source = 'manual' then
    return null;
  end if;
  if tg_op = 'UPDATE' and new.distance_mi is not distinct from old.distance_mi
     and new.occurred_at is not distinct from old.occurred_at and new.duration_min is not distinct from old.duration_min then
    return null;
  end if;
  select coalesce(nullif(p.time_zone, ''), 'UTC') into tz from public.profiles p where p.id = new.user_id;
  begin
    d := (new.occurred_at at time zone tz)::date;
  exception when others then
    d := (new.occurred_at at time zone 'UTC')::date;
  end;
  if exists (select 1 from public.progress_snapshots ps
             where ps.user_id = new.user_id and ps.day = d and ps.miles_rule is null
               and ps.sent_mi > coalesce(ps.raw_distance_mi, 0) + 0.05) then
    perform public.miles_recheck(new.user_id, d);
  end if;
  return null;
end;
$$;
revoke execute on function public.workout_history_miles_recheck() from public, anon, authenticated;
drop trigger if exists workout_history_miles_recheck on public.workout_history;
create trigger workout_history_miles_recheck after insert or update on public.workout_history
  for each row execute function public.workout_history_miles_recheck();

-- ─────────────────────────────────────────────────────────────────────
-- 2. Admin → Overview → Games → Miles checks
-- ─────────────────────────────────────────────────────────────────────

create or replace function public.admin_miles_check_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.miles_check_config%rowtype;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  select * into cfg from public.miles_check_config;
  return jsonb_build_object(
    'enabled', cfg.enabled,
    'steps_per_mile', cfg.steps_per_mile,
    'flag_mi', cfg.flag_mi,
    'max_mph', cfg.max_mph,
    'open', (select count(*) from public.miles_flags f where f.decided is null),
    'cut_7d', (select count(*) from public.miles_flags f where f.kind = 'cut' and f.updated_at > now() - interval '7 days'),
    'people_7d', (select count(distinct f.user_id) from public.miles_flags f where f.updated_at > now() - interval '7 days'),
    'miles_cut_7d', (select coalesce(round(sum(f.sent_mi - f.counted_mi), 1), 0) from public.miles_flags f
                     where f.kind = 'cut' and f.decided is null and f.updated_at > now() - interval '7 days'),
    'days', coalesce((
      select jsonb_agg(s.x order by s.open desc, s.at desc) from (
        select f.decided is null as open, f.updated_at as at,
          jsonb_build_object(
            'challenge_id', f.challenge_id, 'challenge', c.name, 'user_id', f.user_id,
            'name', coalesce(nullif(p.username, ''), p.name), 'is_test', coalesce(p.is_test, false),
            'day', f.day, 'kind', f.kind, 'sent_mi', f.sent_mi, 'steps', f.steps, 'steps_mi', f.steps_mi,
            'workout_mi', f.workout_mi, 'counted_mi', f.counted_mi, 'decided', f.decided, 'at', f.updated_at
          ) as x
        from public.miles_flags f
        join public.challenges c on c.id = f.challenge_id
        join public.profiles p on p.id = f.user_id
        where f.decided is null or f.decided_at > now() - interval '30 days'
        order by (f.decided is null) desc, f.updated_at desc
        limit 100
      ) s
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_miles_check_overview() from public, anon;
grant execute on function public.admin_miles_check_overview() to authenticated;

-- Count it all ('all'), steps only ('steps') or automatic (null).
create or replace function public.admin_miles_decide(p_challenge uuid, p_user uuid, p_day date, p_rule text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  counted numeric;
begin
  if not exists (select 1 from public.profiles p where p.id = me and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_rule is not null and p_rule not in ('all', 'steps') then
    raise exception 'Pick all, steps or automatic.';
  end if;
  if not exists (select 1 from public.progress_snapshots ps
                 where ps.challenge_id = p_challenge and ps.user_id = p_user and ps.day = p_day) then
    raise exception 'That day isn''t saved.';
  end if;
  perform set_config('hound.miles_recheck', '1', true);
  update public.progress_snapshots ps set miles_rule = p_rule
    where ps.challenge_id = p_challenge and ps.user_id = p_user and ps.day = p_day;
  perform set_config('hound.miles_recheck', '', true);
  select ps.raw_distance_mi into counted from public.progress_snapshots ps
    where ps.challenge_id = p_challenge and ps.user_id = p_user and ps.day = p_day;
  update public.miles_flags f
    set decided = p_rule, decided_by = case when p_rule is null then null else me end,
        decided_at = case when p_rule is null then null else now() end,
        counted_mi = coalesce(counted, f.counted_mi), updated_at = now()
    where f.challenge_id = p_challenge and f.user_id = p_user and f.day = p_day;
  return jsonb_build_object('counted_mi', counted, 'rule', p_rule);
end;
$$;
revoke execute on function public.admin_miles_decide(uuid, uuid, date, text) from public, anon;
grant execute on function public.admin_miles_decide(uuid, uuid, date, text) to authenticated;

create or replace function public.admin_set_miles_check(p_enabled boolean, p_steps_per_mile integer, p_flag_mi integer, p_max_mph integer)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  update public.miles_check_config set
    enabled = coalesce(p_enabled, enabled),
    steps_per_mile = coalesce(p_steps_per_mile, steps_per_mile),
    flag_mi = coalesce(p_flag_mi, flag_mi),
    max_mph = coalesce(p_max_mph, max_mph),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_miles_check(boolean, integer, integer, integer) from public, anon;
grant execute on function public.admin_set_miles_check(boolean, integer, integer, integer) to authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 3. App in review
-- ─────────────────────────────────────────────────────────────────────

create table if not exists public.review_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  added_at timestamptz not null default now(),
  added_by uuid references public.profiles (id) on delete set null
);
alter table public.review_accounts enable row level security;
revoke all on public.review_accounts from anon, authenticated;

create table if not exists public.review_mode (
  platform text primary key check (platform in ('ios', 'android')),
  on_now boolean not null default false,
  changed_at timestamptz,
  changed_by uuid references public.profiles (id) on delete set null
);
insert into public.review_mode (platform) values ('ios'), ('android') on conflict do nothing;
alter table public.review_mode enable row level security;
revoke all on public.review_mode from anon, authenticated;

-- A reviewer is a test account unless its store's switch is on.
create or replace function public.review_apply(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  want_test boolean;
begin
  select not m.on_now into want_test
    from public.review_accounts r join public.review_mode m on m.platform = r.platform
    where r.user_id = p_user;
  if want_test is null then
    return;
  end if;
  if want_test and not exists (select 1 from public.profiles p where p.id = p_user and p.is_test) then
    perform public.admin_set_test_account(p_user, true);
  elsif not want_test and exists (select 1 from public.profiles p where p.id = p_user and p.is_test) then
    perform public.admin_set_test_account(p_user, false);
  end if;
end;
$$;
revoke execute on function public.review_apply(uuid) from public, anon, authenticated;

create or replace function public.admin_review_mode()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return coalesce((
    select jsonb_object_agg(m.platform, jsonb_build_object(
      'on', m.on_now,
      'changed_at', m.changed_at,
      'accounts', coalesce((
        select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email, 'is_test', coalesce(p.is_test, false))
                         order by p.name)
        from public.review_accounts r join public.profiles p on p.id = r.user_id
        where r.platform = m.platform
      ), '[]'::jsonb)
    ))
    from public.review_mode m
  ), '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_review_mode() from public, anon;
grant execute on function public.admin_review_mode() to authenticated;

-- Make someone the reviewer account for a store ('ios' / 'android'), or not
-- (null). They follow that store's switch at once.
create or replace function public.admin_set_reviewer(p_user uuid, p_platform text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_user = auth.uid() then
    raise exception 'That''s you.';
  end if;
  if p_platform is null then
    delete from public.review_accounts where user_id = p_user;
    return;
  end if;
  if p_platform not in ('ios', 'android') then
    raise exception 'Pick iPhone or Android.';
  end if;
  insert into public.review_accounts (user_id, platform, added_by) values (p_user, p_platform, auth.uid())
    on conflict (user_id) do update set platform = excluded.platform, added_by = excluded.added_by, added_at = now();
  perform public.review_apply(p_user);
end;
$$;
revoke execute on function public.admin_set_reviewer(uuid, text) from public, anon;
grant execute on function public.admin_set_reviewer(uuid, text) to authenticated;

-- iPhone or Android app in review: on gives that store's reviewer accounts
-- everything (not test accounts), off makes them test accounts again.
create or replace function public.admin_set_review_mode(p_platform text, p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_platform not in ('ios', 'android') then
    raise exception 'Pick iPhone or Android.';
  end if;
  update public.review_mode set on_now = coalesce(p_on, false), changed_at = now(), changed_by = auth.uid()
    where platform = p_platform;
  for r in select user_id from public.review_accounts where platform = p_platform loop
    perform public.review_apply(r.user_id);
    n := n + 1;
  end loop;
  return jsonb_build_object('on', coalesce(p_on, false), 'accounts', n);
end;
$$;
revoke execute on function public.admin_set_review_mode(text, boolean) from public, anon;
grant execute on function public.admin_set_review_mode(text, boolean) to authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- Days already saved in running challenges
-- ─────────────────────────────────────────────────────────────────────

do $$
begin
  perform set_config('hound.miles_recheck', '1', true);
  update public.progress_snapshots ps set sent_mi = null
    from public.challenges c
    where c.id = ps.challenge_id and c.ends_at > now()
      and greatest(0, ps.distance_mi - coalesce(ps.hand_mi, 0)) > coalesce(ps.raw_steps, ps.steps, 0)::numeric / 1300;
  perform set_config('hound.miles_recheck', '', true);
end $$;

-- The two reviewer accounts, set up as they are now: each store's switch
-- starts on when its account isn't marked a test account today, so running
-- this changes no one's access (Apple's review of 1.4.1 is under way).
do $$
declare
  r record;
begin
  for r in
    select u.id, v.platform
      from (values ('applereview@houndchallenge.net', 'ios'),
                   ('googlereview@houndchallenge.net', 'android')) v(email, platform)
      join auth.users u on lower(u.email) = v.email
  loop
    insert into public.review_accounts (user_id, platform) values (r.id, r.platform)
      on conflict (user_id) do nothing;
    update public.review_mode m
      set on_now = not coalesce((select p.is_test from public.profiles p where p.id = r.id), false),
          changed_at = now()
      where m.platform = r.platform;
  end loop;
end $$;
