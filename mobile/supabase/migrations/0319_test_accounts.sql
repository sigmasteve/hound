-- 0319: test accounts (Steve, Dec 2026). Uploading an Android App Bundle to
-- Google Play runs its pre-launch report: a robot on Google's test phones
-- taps through Hound, and "Continue with Google" makes real accounts
-- (firstname.lastname.12345@gmail.com, a few an upload). An admin marks
-- them as test accounts (Admin → a person's page, or Overview → Status →
-- Test accounts), which:
--   - takes them out of every Global that hasn't ended, and keeps them
--     from joining one again (auto-join on the first open, Try this, Join);
--   - leaves them out of the user count (Admin's "registered" and the
--     new-user push's "that's N users"), Admin's engagement numbers, the
--     step rank ("#1 of 43 on Hound today") and People you may know.
-- Unmarking puts them back in the counts; it doesn't rejoin Globals.
--
-- Run this once, after 0318, in the SQL Editor.

alter table public.profiles
  add column if not exists is_test boolean not null default false,
  add column if not exists test_marked_at timestamptz,
  add column if not exists test_marked_by uuid references public.profiles (id) on delete set null;
-- Not granted to signed-in users (0092: private columns stay private).

create index if not exists profiles_test_idx on public.profiles (id) where is_test;

create or replace function public.is_test_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select p.is_test from public.profiles p where p.id = p_user), false);
$$;

revoke execute on function public.is_test_account(uuid) from public, anon, authenticated;

-- A test account doesn't join a Global, however it tries.
create or replace function public.challenge_participants_no_test_in_globals()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_test_account(new.user_id)
     and exists (select 1 from public.challenges c where c.id = new.challenge_id and c.is_global) then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function public.challenge_participants_no_test_in_globals() from public, anon, authenticated;

drop trigger if exists challenge_participants_no_test_in_globals on public.challenge_participants;
create trigger challenge_participants_no_test_in_globals
  before insert on public.challenge_participants
  for each row execute function public.challenge_participants_no_test_in_globals();

-- Mark or unmark. Marking takes them out of the Globals that haven't ended.
create or replace function public.admin_set_test_account(p_user uuid, p_test boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  left_n int := 0;
begin
  if not exists (select 1 from public.profiles p where p.id = caller and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_user = caller then
    raise exception 'That''s you.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'No such person.';
  end if;
  update public.profiles
    set is_test = coalesce(p_test, false),
        test_marked_at = case when p_test then now() else null end,
        test_marked_by = case when p_test then caller else null end
    where id = p_user;
  if p_test then
    with gone as (
      delete from public.challenge_participants cp
      using public.challenges c
      where c.id = cp.challenge_id and c.is_global and cp.user_id = p_user and c.ends_at > now()
      returning 1
    )
    select count(*) into left_n from gone;
  end if;
  return jsonb_build_object('is_test', coalesce(p_test, false), 'left_globals', left_n);
end;
$$;

revoke execute on function public.admin_set_test_account(uuid, boolean) from public, anon;
grant execute on function public.admin_set_test_account(uuid, boolean) to authenticated;

-- Admin → Overview → Status → Test accounts: who's marked, and the people
-- who look like a pre-launch robot's and aren't marked yet (a
-- name.name.12345@gmail.com address, Android, joined in the last 30 days,
-- no steps since), to check against Play Console's pre-launch report.
create or replace function public.admin_test_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'marked', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'created_at', p.created_at,
        'marked_at', p.test_marked_at, 'platform', p.app_platform, 'version', p.app_version
      ) order by p.test_marked_at desc nulls last)
      from public.profiles p where p.is_test
    ), '[]'::jsonb),
    'maybe', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'created_at', p.created_at,
        'platform', p.app_platform, 'version', p.app_version
      ) order by p.created_at desc)
      from public.profiles p
      where not p.is_test and not p.is_admin and not coalesce(p.is_default_friend, false)
        and p.created_at > now() - interval '30 days'
        and p.email ~* '^[a-z]+\.?[a-z]*\.[0-9]{5}@gmail\.com$'
        and not exists (select 1 from public.daily_step_totals d where d.user_id = p.id and d.steps > 0)
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.admin_test_accounts() from public, anon;
grant execute on function public.admin_test_accounts() to authenticated;

-- Admin's "N registered", without test accounts (and how many those are).
create or replace function public.admin_user_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'registered', (select count(*) from public.profiles p where not p.is_test),
    'test', (select count(*) from public.profiles p where p.is_test)
  );
end;
$$;

revoke execute on function public.admin_user_counts() from public, anon;
grant execute on function public.admin_user_counts() to authenticated;

-- A person's page: whether they're marked.
create or replace function public.admin_is_test_account(p_user uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return public.is_test_account(p_user);
end;
$$;

revoke execute on function public.admin_is_test_account(uuid) from public, anon;
grant execute on function public.admin_is_test_account(uuid) to authenticated;

-- The rest leave test accounts out: Admin's engagement (members), People
-- you may know, and the step ranks. Each as before otherwise.

CREATE OR REPLACE FUNCTION public.admin_engagement()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- The admin's own day (it was UTC's, which turned over at 7 PM Eastern).
  today date;
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(auth.uid());

  with members as (
    select p.id, p.created_at, (p.created_at at time zone coalesce(p.time_zone, 'America/New_York'))::date as joined_on,
      coalesce(p.time_zone, 'America/New_York') as tz
    from public.profiles p
    where not coalesce(p.is_default_friend, false) and not p.is_test
  ),
  -- A day someone opened Hound, on their own calendar: any visit Time in
  -- Hound recorded (0310: every screen), and, for the days before it, the
  -- daily bonus (which only Today claims).
  opens as (
    select t.user_id, t.day
    from public.app_time_days t
    join members m on m.id = t.user_id
    where t.secs > 0 and t.day > today - 75
    union
    select a.user_id, (a.created_at at time zone m.tz)::date
    from public.activity_events a
    join members m on m.id = a.user_id
    where a.kind = 'daily_bonus' and a.created_at > now() - interval '75 days'
  ),
  recent as (
    select m.* from members m where m.created_at > now() - interval '30 days'
  )
  select jsonb_build_object(
    'members', (select count(*) from members),
    'active', jsonb_build_object(
      'day', (select count(distinct user_id) from opens where day >= today - 0),
      'week', (select count(distinct user_id) from opens where day > today - 7),
      'month', (select count(distinct user_id) from opens where day > today - 30)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d::date, 'people', (select count(*) from opens o where o.day = d::date)) order by d)
      from generate_series(today - 13, today, interval '1 day') d
    ),
    'new_members', jsonb_build_object(
      'joined', (select count(*) from recent),
      'health', (select count(*) from recent r where exists (
        select 1 from public.daily_step_totals d where d.user_id = r.id and d.steps > 0)),
      'uses', (select count(*) from recent r join public.profiles p on p.id = r.id where cardinality(p.hound_uses) > 0),
      'goals', (select count(*) from recent r join public.hound_settings h on h.user_id = r.id where h.goals_set_at is not null),
      'notifications', (select count(*) from recent r join public.profiles p on p.id = r.id where p.push_permission = 'granted'),
      'friend', (select count(*) from recent r where exists (
        select 1 from public.friendships f
        join public.profiles other
          on other.id = case when f.requester_id = r.id then f.recipient_id else f.requester_id end
        where (f.requester_id = r.id or (f.recipient_id = r.id and f.status = 'accepted'))
          and not other.is_default_friend)),
      'challenge', (select count(*) from recent r where exists (
        select 1 from public.challenge_participants cp where cp.user_id = r.id)),
      'finished_setup', (select count(*) from recent r join public.profiles p on p.id = r.id where p.welcome_done_at is not null),
      'hound_avatar', (select count(*) from recent r join public.profiles p on p.id = r.id where p.equipped_icon_id like 'hound:%')
    ),
    'came_back', jsonb_build_object(
      'next_day_of', (select count(*) from members m where m.joined_on between today - 31 and today - 2),
      'next_day', (select count(*) from members m where m.joined_on between today - 31 and today - 2
        and exists (select 1 from opens o where o.user_id = m.id and o.day = m.joined_on + 1)),
      'second_week_of', (select count(*) from members m where m.joined_on between today - 60 and today - 14),
      'second_week', (select count(*) from members m where m.joined_on between today - 60 and today - 14
        and exists (select 1 from opens o where o.user_id = m.id and o.day between m.joined_on + 7 and m.joined_on + 13))
    ),
    'week', jsonb_build_object(
      'goal_days', (select count(*) from public.activity_events a where a.kind = 'goal_day' and a.created_at > now() - interval '7 days'),
      'treats', (select count(*) from public.kennels k where k.treated_on > today - 7),
      'kennel_items', (select count(*) from public.kennel_purchases k where k.purchased_at > now() - interval '7 days' and k.bones > 0),
      'bone_digs', (select count(*) from public.bone_digs b where b.day > today - 7),
      'bounties', (select count(*) from public.bounties b where b.created_at > now() - interval '7 days'),
      'challenges', (select count(*) from public.challenges c where c.created_at > now() - interval '7 days' and not c.is_global),
      'global_joins', (select count(*) from public.challenge_participants cp join public.challenges c on c.id = cp.challenge_id
        where c.is_global and cp.joined_at > now() - interval '7 days'),
      'sponsor_taps', (select count(*) from public.sponsor_link_clicks s where s.clicked_at > now() - interval '7 days')
    ),
    'kennel', jsonb_build_object(
      'kennels', (select count(*) from public.kennels k join members m on m.id = k.user_id),
      'hound', (select count(*) from public.kennels k join members m on m.id = k.user_id where k.breed_id is null),
      'breeds', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id,
          'name', i.name,
          'wearing', (select count(*) from public.kennels k join members m on m.id = k.user_id where k.breed_id = i.id),
          'bought', (select count(*) from public.kennel_purchases pu join members m on m.id = pu.user_id where pu.item_id = i.id)
        ) order by i.name), '[]'::jsonb)
        from public.kennel_items i where i.slot = 'breed'
      )
    )
  ) into result;

  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.people_you_may_know()
 RETURNS TABLE(user_id uuid, name text, initials text, frame_id text, background_id text, icon_id text, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not (select suggestions_enabled from public.friend_discovery_config) then
    return;
  end if;

  return query
    with my_friends as (
      select case when f.requester_id = me then f.recipient_id else f.requester_id end as fid
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
    ),
    connected as (
      select case when f.requester_id = me then f.recipient_id else f.requester_id end as uid
      from public.friendships f
      where f.requester_id = me or f.recipient_id = me
    ),
    challenge_mates as (
      select distinct other.user_id as uid
      from public.challenge_participants mine
      join public.challenge_participants other
        on other.challenge_id = mine.challenge_id and other.user_id <> me
      where mine.user_id = me
    ),
    mutuals as (
      select case when f.requester_id = mf.fid then f.recipient_id else f.requester_id end as uid,
        count(*)::int as n
      from my_friends mf
      join public.friendships f
        on f.status = 'accepted' and (f.requester_id = mf.fid or f.recipient_id = mf.fid)
      group by 1
    ),
    candidates as (
      select p.id,
        case
          when cm.uid is not null then 1
          when mu.uid is not null then 2
          else 3
        end as rank,
        case
          when cm.uid is not null then 'In a challenge with you'
          when mu.n = 1 then '1 mutual friend'
          when mu.uid is not null then mu.n || ' mutual friends'
          else 'New to Hound'
        end as why,
        coalesce(mu.n, 0) as mutual_count,
        p.created_at
      from public.profiles p
      left join challenge_mates cm on cm.uid = p.id
      left join mutuals mu on mu.uid = p.id
      where p.id <> me
        and p.discoverable
        and not p.is_default_friend
        and not p.is_test
        and p.id not in (select uid from connected)
        and (cm.uid is not null or mu.uid is not null or p.created_at > now() - interval '14 days')
    )
    select p.id,
      case when p.use_username and p.username is not null then p.username else p.name end,
      p.initials, p.equipped_frame_id, p.equipped_background_id, p.equipped_icon_id,
      c.why
    from candidates c
    join public.profiles p on p.id = c.id
    order by c.rank, c.mutual_count desc, c.created_at desc
    limit 10;
end;
$function$;

CREATE OR REPLACE FUNCTION public.my_daily_step_rank(p_day date DEFAULT NULL::date)
 RETURNS TABLE(rank bigint, total_users bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select rank, total_users
  from (
    select
      user_id,
      rank() over (order by steps desc) as rank,
      count(*) over () as total_users
    from public.daily_step_totals
    where day = public.step_rank_day(p_day) and not public.is_test_account(user_id)
  ) ranked
  where user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.my_daily_step_rank_change(p_day date DEFAULT NULL::date)
 RETURNS TABLE(rank bigint, total_users bigint, yesterday_rank bigint, yesterday_total_users bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with today as (
    select user_id, rank() over (order by steps desc) as rank, count(*) over () as total_users
    from public.daily_step_totals
    where day = public.step_rank_day(p_day) and not public.is_test_account(user_id)
  ),
  yesterday as (
    select user_id, rank() over (order by steps desc) as rank, count(*) over () as total_users
    from public.daily_step_totals
    where day = public.step_rank_day(p_day) - 1 and not public.is_test_account(user_id)
  )
  select t.rank, t.total_users, y.rank, y.total_users
  from today t
  left join yesterday y on y.user_id = t.user_id
  where t.user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.my_weekly_step_rank(p_day date DEFAULT NULL::date)
 RETURNS TABLE(rank bigint, total_users bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select rank, total_users
  from (
    select
      user_id,
      rank() over (order by weekly_steps desc) as rank,
      count(*) over () as total_users
    from (
      select user_id, sum(steps) as weekly_steps
      from public.daily_step_totals
      where day > public.step_rank_day(p_day) - 7
        and day <= public.step_rank_day(p_day)
        and not public.is_test_account(user_id)
      group by user_id
    ) totals
  ) ranked
  where user_id = auth.uid();
$function$;

-- To undo: drop the trigger and the new functions, put admin_engagement
-- (0311), people_you_may_know and the step ranks back as they were, and
-- alter table public.profiles drop column is_test, drop column test_marked_at,
-- drop column test_marked_by;
