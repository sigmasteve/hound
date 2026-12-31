-- 0534: Extended distance in Move points (Steve, Dec 2026: "I want each person
-- to see their goal towards 2 million move points (or which number)", for a
-- year-long Global from Jan 1; YM1-YM3 on the design canvas).
--
-- An Extended distance challenge (0423) can now be a steps Distance
-- (distance_goal_unit 'steps'): each person's goal is points, the challenge's
-- goal is distance_goal_steps, and everyone's total is their days' steps from
-- progress_snapshots.steps, which with counts = 'move' is steps + Move points.
-- Miles challenges are unchanged.
--
-- Each person picks their own goal (extended_pick_goal: 1, 2, 3 or 4 million
-- on the card, or any number from 100,000 to 10,000,000) in their first
-- extended_config.pick_days (7) days; then it's set until repick_months (1)
-- after their first day (Steve: "people can update their goals on February
-- 1st (or a month after when they join)"), and from then they can change it.
-- A late joiner's pick is scaled to the days left, as the default is. Every
-- pick is kept with the goal before it (extended_goal_picks.goal / prev_goal),
-- so a raised or lowered goal can be marked later. The card shows a stop every
-- extended_config.stop_every (250,000); paying for stops comes later, worked
-- out from the days already saved.

alter table public.extended_config add column if not exists pick_days int not null default 7
  check (pick_days between 0 and 366);
alter table public.extended_config add column if not exists repick_months int not null default 1
  check (repick_months between 0 and 12);
alter table public.extended_goal_picks add column if not exists goal numeric;
alter table public.extended_goal_picks add column if not exists prev_goal numeric;
alter table public.extended_goal_picks add column if not exists phase text
  check (phase is null or phase in ('start', 'change'));

-- When a person may pick (their first pick_days days) and change (from
-- repick_months after their first day) their goal.
create or replace function public.extended_pick_open(c public.challenges, p_first date, p_today date)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_first is null then null
    when p_today <= p_first + (select pick_days from public.extended_config) - 1 then 'start'
    when p_today >= (p_first + make_interval(months => (select repick_months from public.extended_config)))::date
         and p_today <= public.extended_last_day(c) then 'change'
  end;
$$;
revoke execute on function public.extended_pick_open(public.challenges, date, date) from public, anon, authenticated;
alter table public.extended_config add column if not exists stop_every bigint not null default 250000
  check (stop_every between 1000 and 100000000);

-- goal_mi holds points in a points challenge.
alter table public.challenge_participants drop constraint if exists challenge_participants_goal_mi_check;
alter table public.challenge_participants add constraint challenge_participants_goal_mi_check
  check (goal_mi is null or (goal_mi > 0 and goal_mi <= 100000000));

-- ── Points or miles ──

create or replace function public.extended_points(c public.challenges)
returns boolean
language sql
immutable
as $$
  select coalesce(c.distance_goal_unit, 'miles') = 'steps';
$$;
revoke execute on function public.extended_points(public.challenges) from public, anon, authenticated;

create or replace function public.extended_goal(c public.challenges)
returns numeric
language sql
immutable
as $$
  select case when public.extended_points(c) then c.distance_goal_steps::numeric else c.distance_goal_mi end;
$$;
revoke execute on function public.extended_goal(public.challenges) from public, anon, authenticated;

create or replace function public.extended_total(c public.challenges, p_user uuid, p_from date default null, p_to date default null)
returns numeric
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(case when public.extended_points(c) then s.steps::numeric else s.distance_mi end), 0)
  from public.progress_snapshots s
  where s.challenge_id = c.id and s.user_id = p_user
    and (p_from is null or s.day >= p_from) and (p_to is null or s.day < p_to);
$$;
revoke execute on function public.extended_total(public.challenges, uuid, date, date) from public, anon, authenticated;

-- "1,250 miles" / "250,000 Move points"
create or replace function public.extended_words(c public.challenges, p numeric)
returns text
language sql
immutable
as $$
  select case when public.extended_points(c)
    then to_char(round(p), 'FM999,999,999,990') || case when c.counts = 'move' then ' Move points' else ' steps' end
    else public.extended_mi(p) || ' miles' end;
$$;
revoke execute on function public.extended_words(public.challenges, numeric) from public, anon, authenticated;

create or replace function public.extended_share(c public.challenges, p_first date)
returns numeric
language sql
immutable
as $$
  select greatest(1, round(public.extended_goal(c) * greatest(1, public.extended_last_day(c) - p_first + 1) / greatest(1, c.duration_days)));
$$;
revoke execute on function public.extended_share(public.challenges, date) from public, anon, authenticated;

-- ── Making one ──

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
  pts boolean;
begin
  select * into cfg from public.extended_config;
  if not coalesce(cfg.enabled, false) then
    raise exception 'Extended distance is off right now.';
  end if;
  select * into c from public.challenges where id = p_challenge for update;
  if not found or c.created_by is distinct from me then
    raise exception 'Only whoever made it can set that up.';
  end if;
  pts := public.extended_points(c);
  if c.kind::text <> 'distance' then
    raise exception 'Extended distance is a Distance challenge.';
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
  if pts and (p_goal_mi is null or p_goal_mi < 1000 or p_goal_mi > 100000000) then
    raise exception 'Pick a goal of 1,000 to 100,000,000.';
  end if;
  if not pts and (p_goal_mi is null or p_goal_mi < 1 or p_goal_mi > 100000) then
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
    delete from public.progress_snapshots s where s.challenge_id = c.id and s.day < v_day;
  end if;
  update public.challenges set
    extended = true,
    distance_per_person = true,
    distance_goal_unit = case when pts then 'steps' else 'miles' end,
    distance_goal_mi = case when pts then null else round(p_goal_mi, 1) end,
    distance_goal_steps = case when pts then round(p_goal_mi)::int else distance_goal_steps end,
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

-- A person picks their own goal in a points challenge (YM2): p_goal for the
-- whole challenge, scaled to the days left for a late joiner. In their first
-- pick_days days, or from repick_months after their first day; not once
-- they've reached it.
create or replace function public.extended_pick_goal(p_challenge uuid, p_goal numeric)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cfg public.extended_config;
  c public.challenges;
  p public.challenge_participants;
  first date;
  v numeric;
  phase text;
  prev numeric;
begin
  select * into cfg from public.extended_config;
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended or not public.extended_points(c) then
    raise exception 'That isn''t a Move points year challenge.';
  end if;
  select * into p from public.challenge_participants where challenge_id = c.id and user_id = me;
  if not found then
    raise exception 'Join it first.';
  end if;
  if exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me) then
    raise exception 'You''ve already reached your goal.';
  end if;
  first := public.extended_first_day(c, p.joined_at, me);
  phase := public.extended_pick_open(c, first, public.soccer_today(me));
  if phase is null then
    raise exception 'You can change your goal from %.',
      to_char((first + make_interval(months => cfg.repick_months))::date, 'FMMon FMDD');
  end if;
  prev := coalesce(p.goal_mi, public.extended_goal(c));
  if p_goal is null or p_goal < 100000 or p_goal > 10000000 then
    raise exception 'Pick a goal of 100,000 to 10,000,000.';
  end if;
  v := greatest(1, round(p_goal * greatest(1, public.extended_last_day(c) - first + 1) / greatest(1, c.duration_days)));
  update public.challenge_participants
    set goal_mi = case when v = public.extended_goal(c) then null else v end
  where challenge_id = c.id and user_id = me;
  insert into public.extended_goal_picks (challenge_id, user_id, full_goal, goal, prev_goal, phase)
    values (c.id, me, true, v, prev, phase);
  return public.extended_state(c.id);
end;
$$;
revoke execute on function public.extended_pick_goal(uuid, numeric) from public, anon;
grant execute on function public.extended_pick_goal(uuid, numeric) to authenticated;

-- ── Finishing ──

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
    select p.user_id, coalesce(p.goal_mi, public.extended_goal(c)) as goal,
           public.extended_total(c, p.user_id) as total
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
      public.extended_words(c, r.goal) || '!',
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
  cfg public.extended_config;
  c public.challenges;
  today date;
  last_day date;
  mine public.challenge_participants;
  my_first date;
  my_goal numeric;
  my_total numeric := 0;
  fin public.extended_finishers;
  pts boolean;
  out jsonb;
begin
  select * into cfg from public.extended_config;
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
  pts := public.extended_points(c);
  today := public.soccer_today(me);
  last_day := public.extended_last_day(c);
  select * into mine from public.challenge_participants where challenge_id = c.id and user_id = me;
  if found then
    my_first := public.extended_first_day(c, mine.joined_at, me);
    my_goal := coalesce(mine.goal_mi, public.extended_goal(c));
    my_total := public.extended_total(c, me);
    select * into fin from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me;
  end if;

  with people as (
    select p.user_id, p.joined_at, coalesce(p.goal_mi, public.extended_goal(c)) as goal, p.goal_mi is not null as own_goal,
           public.extended_first_day(c, p.joined_at, p.user_id) as first,
           public.extended_total(c, p.user_id) as total,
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
    'unit', case when pts then 'points' else 'miles' end,
    'counts', coalesce(c.counts, 'steps'),
    'stop_every', case when pts then cfg.stop_every end,
    'can_pick', pts and mine.user_id is not null and fin.user_id is null and public.extended_pick_open(c, my_first, today) is not null,
    'pick_phase', case when pts and mine.user_id is not null then public.extended_pick_open(c, my_first, today) end,
    'pick_until', case when pts and my_first is not null then my_first + cfg.pick_days - 1 end,
    'repick_from', case when pts and my_first is not null then (my_first + make_interval(months => cfg.repick_months))::date end,
    'goal', public.extended_goal(c),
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
        select to_char(date_trunc('month', s.day), 'YYYY-MM') as month,
               sum(case when pts then s.steps::numeric else s.distance_mi end) as mi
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

-- ── Hourly: finishes, and the 1st-of-the-month push ──

create or replace function public.extended_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  ch public.challenges;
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
      select p.user_id, p.joined_at, coalesce(p.goal_mi, public.extended_goal(ch)) as goal
      from public.challenge_participants p where p.challenge_id = ch.id
    loop
      local_today := public.soccer_today(r.user_id);
      continue when extract(day from local_today) > 3;
      last_month := (date_trunc('month', local_today) - interval '1 month')::date;
      continue when last_month + interval '1 month' <= ch.start_day;
      continue when exists (select 1 from public.extended_month_pushes x
                            where x.challenge_id = ch.id and x.user_id = r.user_id and x.month = last_month);
      mi := public.extended_total(ch, r.user_id, last_month, (last_month + interval '1 month')::date);
      total := public.extended_total(ch, r.user_id);
      pace := r.goal * greatest(0, least(local_today - 1, public.extended_last_day(ch))
                                   - public.extended_first_day(ch, r.joined_at, r.user_id) + 1)::numeric
              / greatest(1, public.extended_last_day(ch) - public.extended_first_day(ch, r.joined_at, r.user_id) + 1);
      v_title := ch.name || ' · ' || to_char(last_month, 'FMMonth');
      v_body := to_char(last_month, 'FMMonth') || ': ' || public.extended_words(ch, mi) || '. '
        || case when total >= r.goal then 'You''ve reached your goal.'
                when total >= pace then 'On pace: ' || public.extended_words(ch, total) || ' of ' || public.extended_words(ch, r.goal) || '.'
                else public.extended_words(ch, pace - total) || ' behind pace. ' || public.extended_words(ch, total) || ' of ' || public.extended_words(ch, r.goal) || '.' end;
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

-- ── Admin → Fitness → Extended distance: points apart from miles ──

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
      select c.id as challenge_id, c.name, c.ends_at, public.extended_points(c) as pts, p.user_id, p.goal_mi is not null as own_goal,
             coalesce(p.goal_mi, public.extended_goal(c)) as goal,
             public.extended_first_day(c, p.joined_at, p.user_id) > c.start_day as late,
             public.extended_total(c, p.user_id) as total,
             coalesce((select sum(s.hand_mi) from public.progress_snapshots s where s.challenge_id = c.id and s.user_id = p.user_id), 0) as hand,
             coalesce(p.goal_mi, public.extended_goal(c))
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
      'miles', (select round(coalesce(sum(total), 0)) from ppl where not pts),
      'points', (select round(coalesce(sum(total), 0)) from ppl where pts),
      'goals', (select coalesce(jsonb_object_agg(g.goal, g.n), '{}'::jsonb) from (
          select round(goal)::bigint::text as goal, count(*) n from ppl where pts and not late group by 1) g),
      'hand_share', (select case when sum(total) > 0 then round(100 * sum(hand) / sum(total)) else 0 end from ppl where not pts),
      'month_pushes', (select count(*) from public.daily_push_log l where l.kind = 'extended_month'),
      'month_opened', (select count(l.opened_at) from public.daily_push_log l where l.kind = 'extended_month'),
      'challenges', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', z.challenge_id, 'name', z.name, 'people', z.n, 'on_pace', z.on_pace, 'finished', z.fin, 'late', z.late,
            'ends', z.ends_at, 'unit', case when z.pts then 'points' else 'miles' end) order by z.n desc), '[]'::jsonb)
          from (select challenge_id, name, ends_at, pts, count(*) n, count(*) filter (where done or total >= pace) on_pace,
                       count(*) filter (where done) fin, count(*) filter (where late) late
                from ppl group by challenge_id, name, ends_at, pts order by count(*) desc limit 20) z)
    )
  );
end;
$$;
revoke execute on function public.admin_extended_overview() from public, anon;
grant execute on function public.admin_extended_overview() to authenticated;
