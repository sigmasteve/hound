-- 0423: Extended distance (Steve, Dec 2026: "For the year challenge or any
-- distance challenge, I like the mockup and want to build it. Let's name it
-- something like 'extended distance', so we can choose any mileage as well as
-- time, with defaults to end of year, 365 days, etc."; the Yr1-Yr6 row of
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
-- A miles Distance challenge where each person has their own goal (0304) can
-- run long: up to extended_config.max_days (366), any mileage. Create makes
-- the challenge as before (a friends' one up to 100 days, a community one up
-- to 31) and then extended_setup stretches it to its real length, sets each
-- person's goal and keeps joining open until it ends.
--
-- Someone who joins after the first day gets the miles left in the time left
-- as their goal (challenge_participants.goal_mi), or takes on the whole goal
-- (extended_set_my_goal). extended_state is the card: your total against your
-- goal, the pace today, a total a month, everyone against their own goal, the
-- group together, and a finish not yet seen. Reaching your goal is the
-- Distance Finisher badge and extended_config.finish_bones (extended_check,
-- run as the card is read and hourly by hound-extended-distance), with a push.
-- On the 1st of each month a push with last month's miles and whether you're
-- on pace (extended_tick), on Settings' News and challenge invites switch.
-- Admin → Overview → Fitness → Extended distance (admin_extended_overview).

create table if not exists public.extended_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  max_days int not null default 366 check (max_days between 32 and 731),
  finish_bones int not null default 500 check (finish_bones between 0 and 10000),
  month_push boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.extended_config (id) values (true) on conflict do nothing;
alter table public.extended_config enable row level security;
revoke all on public.extended_config from anon, authenticated;

alter table public.challenges add column if not exists extended boolean not null default false;
-- A person's own goal in an Extended distance challenge (a late joiner's
-- share of the time left); null is the challenge's goal.
alter table public.challenge_participants add column if not exists goal_mi numeric
  check (goal_mi is null or (goal_mi > 0 and goal_mi <= 100000));

create table if not exists public.extended_finishers (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  goal_mi numeric not null,
  total_mi numeric not null,
  finished_on date not null,
  finished_at timestamptz not null default now(),
  bones int not null default 0,
  seen_at timestamptz,
  primary key (challenge_id, user_id)
);
alter table public.extended_finishers enable row level security;
revoke all on public.extended_finishers from anon, authenticated;

-- The 1st-of-the-month push, once a person a month.
create table if not exists public.extended_month_pushes (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  month date not null,
  sent_at timestamptz not null default now(),
  primary key (challenge_id, user_id, month)
);
alter table public.extended_month_pushes enable row level security;
revoke all on public.extended_month_pushes from anon, authenticated;

-- Goal picks (Admin: who took the whole goal on).
create table if not exists public.extended_goal_picks (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  full_goal boolean not null,
  at timestamptz not null default now()
);
alter table public.extended_goal_picks enable row level security;
revoke all on public.extended_goal_picks from anon, authenticated;

insert into public.achievements (id, name, description, bones, sort_order) values
  ('distance_finisher', 'Distance Finisher', 'Reach your goal in an Extended distance challenge.', 0, 150)
on conflict (id) do nothing;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish'));

-- ── Days and goals ──

-- A person's first day in it: the challenge's first day, or the day they
-- joined if later (its creator's is always the first day).
create or replace function public.extended_first_day(c public.challenges, p_joined timestamptz, p_user uuid)
returns date
language sql
stable
as $$
  select case when p_user = c.created_by then c.start_day
              else greatest(c.start_day, (p_joined at time zone public.workout_log_tz(p_user))::date) end;
$$;
revoke execute on function public.extended_first_day(public.challenges, timestamptz, uuid) from public, anon, authenticated;

-- The challenge's last day.
create or replace function public.extended_last_day(c public.challenges)
returns date
language sql
immutable
as $$
  select c.start_day + c.duration_days - 1;
$$;
revoke execute on function public.extended_last_day(public.challenges) from public, anon, authenticated;

-- The share of the goal for the days from p_first to the last day.
create or replace function public.extended_share(c public.challenges, p_first date)
returns numeric
language sql
immutable
as $$
  select greatest(1, round(c.distance_goal_mi * greatest(1, public.extended_last_day(c) - p_first + 1) / greatest(1, c.duration_days)));
$$;
revoke execute on function public.extended_share(public.challenges, date) from public, anon, authenticated;

-- A late joiner's goal is the miles left in the time left.
create or replace function public.extended_on_join()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  first date;
begin
  select * into c from public.challenges where id = new.challenge_id;
  if not found or not c.extended or c.start_day is null then
    return null;
  end if;
  first := public.extended_first_day(c, new.joined_at, new.user_id);
  if first > c.start_day then
    update public.challenge_participants set goal_mi = public.extended_share(c, first)
    where challenge_id = new.challenge_id and user_id = new.user_id and goal_mi is null;
  end if;
  return null;
end;
$$;
revoke execute on function public.extended_on_join() from public, anon, authenticated;
drop trigger if exists extended_after_join on public.challenge_participants;
create trigger extended_after_join after insert on public.challenge_participants
  for each row execute procedure public.extended_on_join();

-- ── Making one ──

-- Right after Create makes a miles Distance challenge with each person's own
-- goal: its real length (7 to max_days days), the goal, and optionally a later
-- first day ("All of 2027" starts Jan 1, past a community challenge's 14 days).
-- Only its creator, only before anyone else has joined.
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
  if c.kind::text <> 'distance' or coalesce(c.distance_goal_unit, 'miles') <> 'miles' or c.is_global then
    raise exception 'Extended distance is a miles Distance challenge.';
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
    join_closes_at = case when c.join_closes_at is null then null else v_start + make_interval(days => p_days) end
  where id = c.id;
  return public.extended_state(c.id);
end;
$$;
revoke execute on function public.extended_setup(uuid, int, numeric, date) from public, anon;
grant execute on function public.extended_setup(uuid, int, numeric, date) to authenticated;

-- A late joiner: the miles left in the time left (p_full false), or the whole
-- goal (true).
create or replace function public.extended_set_my_goal(p_challenge uuid, p_full boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
  p public.challenge_participants;
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended then
    raise exception 'That isn''t an Extended distance challenge.';
  end if;
  select * into p from public.challenge_participants where challenge_id = c.id and user_id = me;
  if not found then
    raise exception 'Join it first.';
  end if;
  if exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me) then
    raise exception 'You''ve already reached your goal.';
  end if;
  update public.challenge_participants set goal_mi = case
      when coalesce(p_full, false) then null
      else public.extended_share(c, public.extended_first_day(c, p.joined_at, me)) end
  where challenge_id = c.id and user_id = me;
  insert into public.extended_goal_picks (challenge_id, user_id, full_goal) values (c.id, me, coalesce(p_full, false));
  return public.extended_state(c.id);
end;
$$;
revoke execute on function public.extended_set_my_goal(uuid, boolean) from public, anon;
grant execute on function public.extended_set_my_goal(uuid, boolean) to authenticated;

-- ── Finishing ──

create or replace function public.extended_push(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_reasons_config;
  local_now timestamp := public.board_local_now(p_user);
  hr int := extract(hour from local_now);
begin
  select * into c from public.daily_reasons_config;
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_news_push_enabled from public.profiles p where p.id = p_user), false) then return false; end if;
  if hr < coalesce(c.push_from_hour, 9) or hr >= coalesce(c.push_to_hour, 20) then return false; end if;
  insert into public.daily_push_log (user_id, day, kind, title)
    values (p_user, local_now::date, p_kind, p_title)
    on conflict (user_id, day, kind) do nothing;
  if not found then return false; end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-board-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('recipient_id', p_user, 'title', p_title, 'body', p_body,
        'data', coalesce(p_data, '{}'::jsonb) || jsonb_build_object('type', 'extended', 'day', local_now::date, 'kind', p_kind)));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.extended_push(uuid, text, text, text, jsonb) from public, anon, authenticated;

-- "1,250" for the pushes' words.
create or replace function public.extended_mi(p numeric)
returns text
language sql
immutable
as $$
  select case when p >= 100 then to_char(round(p), 'FM999,999,990') else to_char(round(p, 1), 'FM999,990.0') end;
$$;
revoke execute on function public.extended_mi(numeric) from public, anon, authenticated;

-- Everyone who has reached their goal and isn't noted yet: noted, paid,
-- badged, told.
create or replace function public.extended_check(p_challenge uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  b int := coalesce((select finish_bones from public.extended_config), 0);
  r record;
  n int := 0;
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended then return 0; end if;
  for r in
    select p.user_id, coalesce(p.goal_mi, c.distance_goal_mi) as goal,
           coalesce((select sum(s.distance_mi) from public.progress_snapshots s
                     where s.challenge_id = c.id and s.user_id = p.user_id), 0) as total
    from public.challenge_participants p
    where p.challenge_id = c.id
      and not exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = p.user_id)
  loop
    continue when r.goal is null or r.total < r.goal;
    insert into public.extended_finishers (challenge_id, user_id, goal_mi, total_mi, finished_on, bones)
      values (c.id, r.user_id, r.goal, r.total, public.soccer_today(r.user_id),
              case when public.is_test_account(r.user_id) then 0 else b end)
      on conflict do nothing;
    continue when not found;
    n := n + 1;
    insert into public.user_achievements (user_id, achievement_id) values (r.user_id, 'distance_finisher') on conflict do nothing;
    if b > 0 and not public.is_test_account(r.user_id) then
      update public.profiles set bones_balance = bones_balance + b where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'extended_finish', 0, 0, b);
    end if;
    perform public.extended_push(r.user_id, 'extended_finish',
      public.extended_mi(r.goal) || ' miles!',
      'You reached your goal in ' || c.name || case when b > 0 then '. ' || b || ' Bones and the Distance Finisher badge.' else '.' end,
      jsonb_build_object('challengeId', c.id));
  end loop;
  return n;
end;
$$;
revoke execute on function public.extended_check(uuid) from public, anon, authenticated;

-- ── The card ──

create or replace function public.extended_state(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
  today date;
  last_day date;
  mine public.challenge_participants;
  my_first date;
  my_goal numeric;
  my_total numeric := 0;
  fin public.extended_finishers;
  out jsonb;
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended or me is null then
    return null;
  end if;
  if not exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = me)
     and c.created_by is distinct from me
     and not exists (select 1 from public.profiles p where p.id = me and p.is_admin) then
    return null;
  end if;
  if now() < c.ends_at + interval '2 days' then
    perform public.extended_check(c.id);
  end if;
  today := public.soccer_today(me);
  last_day := public.extended_last_day(c);
  select * into mine from public.challenge_participants where challenge_id = c.id and user_id = me;
  if found then
    my_first := public.extended_first_day(c, mine.joined_at, me);
    my_goal := coalesce(mine.goal_mi, c.distance_goal_mi);
    select coalesce(sum(s.distance_mi), 0) into my_total from public.progress_snapshots s
      where s.challenge_id = c.id and s.user_id = me;
    select * into fin from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me;
  end if;

  with people as (
    select p.user_id, p.joined_at, coalesce(p.goal_mi, c.distance_goal_mi) as goal, p.goal_mi is not null as own_goal,
           public.extended_first_day(c, p.joined_at, p.user_id) as first,
           coalesce((select sum(s.distance_mi) from public.progress_snapshots s
                     where s.challenge_id = c.id and s.user_id = p.user_id), 0) as total,
           exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = p.user_id) as done
    from public.challenge_participants p
    where p.challenge_id = c.id
  ), paced as (
    select x.*,
           x.goal * greatest(0, least(today, last_day) - x.first + 1)::numeric / greatest(1, last_day - x.first + 1) as pace
    from people x
  )
  select jsonb_build_object(
    'name', c.name,
    'goal', c.distance_goal_mi,
    'days', c.duration_days,
    'start_day', c.start_day,
    'last_day', last_day,
    'today', today,
    'day', greatest(0, least(today, last_day) - c.start_day + 1),
    'ended', now() >= c.ends_at,
    'joined', mine.user_id is not null,
    'my_first', my_first,
    'my_goal', my_goal,
    'own_goal', mine.goal_mi is not null,
    'late', my_first is not null and my_first > c.start_day,
    'full_share', case when my_first is not null and my_first > c.start_day then public.extended_share(c, my_first) end,
    'my_total', my_total,
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'mi', m.mi) order by m.month), '[]'::jsonb) from (
        select to_char(date_trunc('month', s.day), 'YYYY-MM') as month, sum(s.distance_mi) as mi
        from public.progress_snapshots s where s.challenge_id = c.id and s.user_id = me group by 1) m),
    'finished', case when fin.user_id is null then null else jsonb_build_object(
        'on', fin.finished_on, 'goal', fin.goal_mi, 'bones', fin.bones, 'seen', fin.seen_at is not null) end,
    'together', (select coalesce(sum(total), 0) from paced),
    'people', (select count(*) from paced),
    'on_pace', (select count(*) from paced where done or total >= pace),
    'finishers', (select count(*) from paced where done),
    'board', (select coalesce(jsonb_agg(jsonb_build_object(
          'user_id', z.user_id,
          'name', public.board_name(me, z.user_id),
          'me', z.user_id = me,
          'total', round(z.total, 1),
          'goal', z.goal,
          'pace', round(z.pace, 1),
          'done', z.done
        ) order by z.done desc, (z.total / nullif(z.goal, 0)) desc, z.user_id), '[]'::jsonb)
        from paced z)
  ) into out;
  return out;
end;
$$;
revoke execute on function public.extended_state(uuid) from public, anon;
grant execute on function public.extended_state(uuid) to authenticated;

-- The finish moment was shown.
create or replace function public.extended_seen_finish(p_challenge uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.extended_finishers set seen_at = now()
  where challenge_id = p_challenge and user_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.extended_seen_finish(uuid) from public, anon;
grant execute on function public.extended_seen_finish(uuid) to authenticated;

-- ── Hourly: finishes, and the 1st-of-the-month push ──

create or replace function public.extended_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  ch record;
  r record;
  n int := 0;
  push_on boolean := coalesce((select month_push from public.extended_config), false);
  local_today date;
  last_month date;
  mi numeric;
  pace numeric;
  total numeric;
  v_title text;
  v_body text;
begin
  for ch in
    select c.* from public.challenges c
    where c.extended and now() < c.ends_at + interval '2 days' and c.start_day is not null
  loop
    n := n + public.extended_check(ch.id);
    continue when not push_on or now() >= ch.ends_at + interval '1 day';
    for r in
      select p.user_id, p.joined_at, coalesce(p.goal_mi, ch.distance_goal_mi) as goal
      from public.challenge_participants p where p.challenge_id = ch.id
    loop
      local_today := public.soccer_today(r.user_id);
      continue when extract(day from local_today) > 3;
      last_month := (date_trunc('month', local_today) - interval '1 month')::date;
      continue when last_month + interval '1 month' <= ch.start_day;
      continue when exists (select 1 from public.extended_month_pushes x
                            where x.challenge_id = ch.id and x.user_id = r.user_id and x.month = last_month);
      select coalesce(sum(s.distance_mi), 0) into mi from public.progress_snapshots s
        where s.challenge_id = ch.id and s.user_id = r.user_id
          and s.day >= last_month and s.day < (last_month + interval '1 month')::date;
      select coalesce(sum(s.distance_mi), 0) into total from public.progress_snapshots s
        where s.challenge_id = ch.id and s.user_id = r.user_id;
      pace := r.goal * greatest(0, least(local_today - 1, public.extended_last_day(ch))
                                   - public.extended_first_day(ch, r.joined_at, r.user_id) + 1)::numeric
              / greatest(1, public.extended_last_day(ch) - public.extended_first_day(ch, r.joined_at, r.user_id) + 1);
      v_title := ch.name || ' · ' || to_char(last_month, 'FMMonth');
      v_body := to_char(last_month, 'FMMonth') || ': ' || public.extended_mi(mi) || ' miles. '
        || case when total >= r.goal then 'You''ve reached your goal.'
                when total >= pace then 'On pace: ' || public.extended_mi(total) || ' of ' || public.extended_mi(r.goal) || '.'
                else public.extended_mi(pace - total) || ' miles behind pace. ' || public.extended_mi(total) || ' of ' || public.extended_mi(r.goal) || '.' end;
      if public.extended_push(r.user_id, 'extended_month', v_title, v_body, jsonb_build_object('challengeId', ch.id)) then
        insert into public.extended_month_pushes (challenge_id, user_id, month) values (ch.id, r.user_id, last_month)
          on conflict do nothing;
      end if;
    end loop;
  end loop;
  return n;
end;
$$;
revoke execute on function public.extended_tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('hound-extended-distance');
exception when others then null;
end $$;
select cron.schedule('hound-extended-distance', '23 * * * *', $$ select public.extended_tick(); $$);

-- ── Admin → Overview → Fitness → Extended distance ──

create or replace function public.admin_extended_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return (
    with ch as (
      select c.* from public.challenges c where c.extended and not public.is_test_account(c.created_by)
    ), ppl as (
      select c.id as challenge_id, c.name, c.ends_at, p.user_id, p.goal_mi is not null as own_goal,
             coalesce(p.goal_mi, c.distance_goal_mi) as goal,
             public.extended_first_day(c, p.joined_at, p.user_id) > c.start_day as late,
             coalesce((select sum(s.distance_mi) from public.progress_snapshots s where s.challenge_id = c.id and s.user_id = p.user_id), 0) as total,
             coalesce((select sum(s.hand_mi) from public.progress_snapshots s where s.challenge_id = c.id and s.user_id = p.user_id), 0) as hand,
             coalesce(p.goal_mi, c.distance_goal_mi)
               * greatest(0, least(public.soccer_today(p.user_id), public.extended_last_day(c)) - public.extended_first_day(c, p.joined_at, p.user_id) + 1)::numeric
               / greatest(1, public.extended_last_day(c) - public.extended_first_day(c, p.joined_at, p.user_id) + 1) as pace,
             exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = p.user_id) as done
      from ch c join public.challenge_participants p on p.challenge_id = c.id
      where not public.is_test_account(p.user_id)
    )
    select jsonb_build_object(
      'config', (select to_jsonb(x) - 'id' from public.extended_config x),
      'live', (select count(*) from ch where now() < ch.ends_at),
      'ever', (select count(*) from ch),
      'people', (select count(distinct user_id) from ppl),
      'live_people', (select count(*) from ppl where now() < ends_at),
      'on_pace', (select count(*) from ppl where now() < ends_at and (done or total >= pace)),
      'late', (select count(*) from ppl where late),
      'late_full', (select count(*) from ppl where late and not own_goal),
      'finished', (select count(*) from ppl where done),
      'bones_paid', (select coalesce(sum(f.bones), 0) from public.extended_finishers f join ch on ch.id = f.challenge_id),
      'miles', (select round(coalesce(sum(total), 0)) from ppl),
      'hand_share', (select case when sum(total) > 0 then round(100 * sum(hand) / sum(total)) else 0 end from ppl),
      'month_pushes', (select count(*) from public.daily_push_log l where l.kind = 'extended_month'),
      'month_opened', (select count(l.opened_at) from public.daily_push_log l where l.kind = 'extended_month'),
      'challenges', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', z.challenge_id, 'name', z.name, 'people', z.n, 'on_pace', z.on_pace, 'finished', z.fin, 'late', z.late,
            'ends', z.ends_at) order by z.n desc), '[]'::jsonb)
          from (select challenge_id, name, ends_at, count(*) n, count(*) filter (where done or total >= pace) on_pace,
                       count(*) filter (where done) fin, count(*) filter (where late) late
                from ppl group by challenge_id, name, ends_at order by count(*) desc limit 20) z)
    )
  );
end;
$$;
revoke execute on function public.admin_extended_overview() from public, anon;
grant execute on function public.admin_extended_overview() to authenticated;

create or replace function public.admin_set_extended_config(p_enabled boolean, p_finish_bones int, p_month_push boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  update public.extended_config set
    enabled = coalesce(p_enabled, enabled),
    finish_bones = coalesce(p_finish_bones, finish_bones),
    month_push = coalesce(p_month_push, month_push),
    updated_at = now()
  where id;
  return public.admin_extended_overview();
end;
$$;
revoke execute on function public.admin_set_extended_config(boolean, int, boolean) from public, anon;
grant execute on function public.admin_set_extended_config(boolean, int, boolean) to authenticated;
