-- Pair streaks (Steve, Dec 2026: "Build both", the Back1-Back2 boards of the
-- "Coming back" row on the design canvas; the research doc's first retention
-- idea: a goal two friends share).
--
-- Two friends, a goal each hits every day, and a streak that only grows on a
-- day both hit it. The goal is each person's own Move goal (so a walker and a
-- runner pair fairly), one number of Move points for both, or both finishing a
-- fast on plan. Each person has one freeze a week: a day one of them missed
-- still counts if their freeze covers it. When one finishes, the other gets
-- "Sam's done. Your turn". Bones for both at 7, 30 and 100 days.
--
-- A day is each person's own calendar day, read from what Hound already
-- keeps: Move points days from move_board_totals (steps + Move points, the
-- Move ring's total), the step goal from goals, fasts from fasts.local_day. A
-- day settles once it's over for both of them (pair_settle), as the pair is
-- read and every 30 minutes (hound-pair-streaks).
--
--   pair_config     the switch, freezes a week, Bones at each milestone
--   pair_streaks    the pair: who asked whom, the goal, the streak
--   pair_days       each settled day: who did it, whose freeze covered it

create table if not exists public.pair_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  freezes_week int not null default 1 check (freezes_week between 0 and 7),
  max_pairs int not null default 5 check (max_pairs between 1 and 20),
  bones jsonb not null default '{"7": 50, "30": 200, "100": 500}'::jsonb,
  push_turn boolean not null default true,
  push_risk boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.pair_config (id) values (true) on conflict do nothing;
alter table public.pair_config enable row level security;
revoke all on public.pair_config from anon, authenticated;

create table if not exists public.pair_streaks (
  id uuid primary key default gen_random_uuid(),
  -- a asked, b was asked.
  a uuid not null references public.profiles (id) on delete cascade,
  b uuid not null references public.profiles (id) on delete cascade,
  goal_kind text not null default 'own' check (goal_kind in ('own', 'number', 'fast')),
  goal_number int check (goal_number is null or goal_number between 1000 and 100000),
  status text not null default 'invited' check (status in ('invited', 'active', 'declined', 'ended')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  started_on date,
  ended_at timestamptz,
  ended_by uuid,
  streak int not null default 0,
  best int not null default 0,
  settled_through date,
  milestones int[] not null default '{}',
  check (a <> b)
);
create unique index if not exists pair_streaks_live on public.pair_streaks (least(a, b), greatest(a, b))
  where status in ('invited', 'active');
create index if not exists pair_streaks_a on public.pair_streaks (a) where status in ('invited', 'active');
create index if not exists pair_streaks_b on public.pair_streaks (b) where status in ('invited', 'active');
alter table public.pair_streaks enable row level security;
revoke all on public.pair_streaks from anon, authenticated;

create table if not exists public.pair_days (
  pair_id uuid not null references public.pair_streaks (id) on delete cascade,
  day date not null,
  a_done boolean not null,
  b_done boolean not null,
  a_frozen boolean not null default false,
  b_frozen boolean not null default false,
  kept boolean not null,
  primary key (pair_id, day)
);
alter table public.pair_days enable row level security;
revoke all on public.pair_days from anon, authenticated;

alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk'));

-- ── A person's day ──

create or replace function public.pair_today(p_user uuid)
returns date
language sql
stable
security definer set search_path = public
as $$
  select public.board_local_now(p_user)::date;
$$;
revoke execute on function public.pair_today(uuid) from public, anon, authenticated;

-- The day's Move points target for this goal (null for a fasting pair).
create or replace function public.pair_target(p_user uuid, p_kind text, p_number int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case p_kind
    when 'number' then p_number
    when 'own' then coalesce((select g.target::int from public.goals g
                              where g.user_id = p_user and g.metric = 'steps' and g.period = 'day' and g.archived_at is null
                              order by g.created_at desc limit 1), 10000)
    else null end;
$$;
revoke execute on function public.pair_target(uuid, text, int) from public, anon, authenticated;

create or replace function public.pair_total(p_user uuid, p_day date)
returns bigint
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select t.total from public.move_board_totals t where t.user_id = p_user and t.day = p_day), 0);
$$;
revoke execute on function public.pair_total(uuid, date) from public, anon, authenticated;

create or replace function public.pair_done(p_user uuid, p_day date, p_kind text, p_number int)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select case when p_kind = 'fast'
    then exists (select 1 from public.fasts f where f.user_id = p_user and f.local_day = p_day and f.on_plan)
    else public.pair_total(p_user, p_day) >= public.pair_target(p_user, p_kind, p_number) end;
$$;
revoke execute on function public.pair_done(uuid, date, text, int) from public, anon, authenticated;

-- Freezes a person has used on this pair in the week holding p_day.
create or replace function public.pair_freezes_used(p_pair uuid, p_side text, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(*)::int from public.pair_days d
  where d.pair_id = p_pair and d.day >= date_trunc('week', p_day)::date and d.day < date_trunc('week', p_day)::date + 7
    and case when p_side = 'a' then d.a_frozen else d.b_frozen end;
$$;
revoke execute on function public.pair_freezes_used(uuid, text, date) from public, anon, authenticated;

-- Settle every day that's over for both of them, oldest first: both did it
-- (the streak grows), a miss covered by that person's freeze (it holds), or a
-- miss (it's back to 0). Bones for both at each milestone, once a pair.
create or replace function public.pair_settle(p_pair uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  c public.pair_config;
  p public.pair_streaks;
  through date;
  d date;
  ad boolean; bd boolean; af boolean; bf boolean; kept boolean;
  s int; v_best int;
  m text;
  amt int;
  done_ms int[];
begin
  select * into c from public.pair_config;
  select * into p from public.pair_streaks where id = p_pair for update;
  if not found or p.status <> 'active' or p.started_on is null then return; end if;
  through := least(public.pair_today(p.a), public.pair_today(p.b)) - 1;
  d := coalesce(p.settled_through + 1, p.started_on);
  if d > through then return; end if;
  if through - d > 400 then d := through - 400; end if;
  s := p.streak; v_best := p.best; done_ms := p.milestones;
  while d <= through loop
    ad := public.pair_done(p.a, d, p.goal_kind, p.goal_number);
    bd := public.pair_done(p.b, d, p.goal_kind, p.goal_number);
    af := false; bf := false;
    if ad and bd then
      kept := true;
      s := s + 1;
    else
      af := not ad and public.pair_freezes_used(p.id, 'a', d) < c.freezes_week;
      bf := not bd and public.pair_freezes_used(p.id, 'b', d) < c.freezes_week;
      kept := (ad or af) and (bd or bf);
      if not kept then
        af := false; bf := false;
        s := 0;
      end if;
    end if;
    insert into public.pair_days (pair_id, day, a_done, b_done, a_frozen, b_frozen, kept)
      values (p.id, d, ad, bd, af, bf, kept)
      on conflict (pair_id, day) do nothing;
    v_best := greatest(v_best, s);
    for m in select jsonb_object_keys(c.bones) loop
      if s = m::int and not (m::int = any (done_ms)) then
        amt := (c.bones->>m)::int;
        done_ms := done_ms || m::int;
        if amt > 0 then
          update public.profiles set bones_balance = bones_balance + amt
            where id in (p.a, p.b) and not public.is_test_account(id);
          insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
            select u, 'pair_milestone', 0, 0, amt from unnest(array[p.a, p.b]) u where not public.is_test_account(u);
        end if;
      end if;
    end loop;
    d := d + 1;
  end loop;
  update public.pair_streaks set streak = s, best = v_best, settled_through = through, milestones = done_ms where id = p.id;
end;
$$;
revoke execute on function public.pair_settle(uuid) from public, anon, authenticated;

-- One person's side of today, as the viewer sees it.
create or replace function public.pair_side(p_user uuid, p_kind text, p_number int)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'done', public.pair_done(p_user, public.pair_today(p_user), p_kind, p_number),
    'total', public.pair_total(p_user, public.pair_today(p_user)),
    'target', public.pair_target(p_user, p_kind, p_number));
$$;
revoke execute on function public.pair_side(uuid, text, int) from public, anon, authenticated;

create or replace function public.pair_json(p_viewer uuid, p public.pair_streaks)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.pair_config;
  fr uuid := case when p.a = p_viewer then p.b else p.a end;
  me_side text := case when p.a = p_viewer then 'a' else 'b' end;
  mine jsonb;
  theirs jsonb;
  both_today boolean;
begin
  select * into c from public.pair_config;
  mine := public.pair_side(p_viewer, p.goal_kind, p.goal_number);
  theirs := public.pair_side(fr, p.goal_kind, p.goal_number);
  both_today := p.status = 'active' and (mine->>'done')::boolean and (theirs->>'done')::boolean;
  return jsonb_build_object(
    'id', p.id,
    'status', p.status,
    'asked_by_me', p.a = p_viewer,
    'friend', (select jsonb_build_object('id', pr.id,
                 'name', coalesce(nullif(btrim(pr.name), ''), pr.username, 'Friend'),
                 'initials', coalesce(nullif(pr.initials, ''), upper(left(coalesce(nullif(btrim(pr.name), ''), pr.username, '?'), 1))))
               from public.profiles pr where pr.id = fr),
    'goal_kind', p.goal_kind,
    'goal_number', p.goal_number,
    -- Today counts as soon as both have done it.
    'streak', p.streak + case when both_today then 1 else 0 end,
    'best', greatest(p.best, p.streak + case when both_today then 1 else 0 end),
    'started_on', p.started_on,
    'me', mine,
    'them', theirs,
    'freezes_left', greatest(0, c.freezes_week - public.pair_freezes_used(p.id, me_side, public.pair_today(p_viewer))),
    'freezes_week', c.freezes_week,
    'next_bones', (select jsonb_build_object('at', k::int, 'bones', (c.bones->>k)::int)
                   from jsonb_object_keys(c.bones) k
                   where k::int > p.streak + case when both_today then 1 else 0 end
                   order by k::int limit 1));
end;
$$;
revoke execute on function public.pair_json(uuid, public.pair_streaks) from public, anon, authenticated;

-- Your pairs (running and asked), the ones you've been asked into, settled
-- as they're read.
create or replace function public.pair_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r record;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  for r in select id from public.pair_streaks where status = 'active' and (a = me or b = me) loop
    perform public.pair_settle(r.id);
  end loop;
  return jsonb_build_object(
    'enabled', (select enabled from public.pair_config),
    'max_pairs', (select max_pairs from public.pair_config),
    'pairs', coalesce((
      select jsonb_agg(public.pair_json(me, p) order by p.status = 'active' desc, p.streak desc, p.created_at)
      from public.pair_streaks p
      where (p.a = me or p.b = me) and (p.status = 'active' or (p.status = 'invited' and p.a = me))), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(public.pair_json(me, p) order by p.created_at desc)
      from public.pair_streaks p where p.b = me and p.status = 'invited'), '[]'::jsonb));
end;
$$;
revoke execute on function public.pair_state() from public, anon;
grant execute on function public.pair_state() to authenticated;

create or replace function public.pair_push(p_user uuid, p_kind text, p_title text, p_body text)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_social_push_enabled from public.profiles p where p.id = p_user), true) then return false; end if;
  if p_kind is not null then
    insert into public.daily_push_log (user_id, day, kind, title)
      values (p_user, public.pair_today(p_user), p_kind, p_title)
      on conflict (user_id, day, kind) do nothing;
    if not found then return false; end if;
  end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-board-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('recipient_id', p_user, 'title', p_title, 'body', p_body,
        'data', jsonb_build_object('type', 'pair', 'kind', coalesce(p_kind, 'pair_invite'), 'day', public.pair_today(p_user))));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.pair_push(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.pair_invite(p_friend uuid, p_kind text default 'own', p_number int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.pair_config;
  v_id uuid;
  my_name text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.pair_config;
  if not c.enabled then raise exception 'Pair streaks are off right now.'; end if;
  if p_friend is null or p_friend = me then raise exception 'Pick a friend.'; end if;
  if p_kind not in ('own', 'number', 'fast') then raise exception 'Pick a goal.'; end if;
  if p_kind = 'number' and (p_number is null or p_number not between 1000 and 100000) then
    raise exception 'Pick a number of Move points.';
  end if;
  if not exists (select 1 from public.friendships f where f.status = 'accepted'
                   and ((f.requester_id = me and f.recipient_id = p_friend) or (f.recipient_id = me and f.requester_id = p_friend))) then
    raise exception 'You can pair up with friends only.';
  end if;
  if exists (select 1 from public.pair_streaks p where p.status in ('invited', 'active')
               and least(p.a, p.b) = least(me, p_friend) and greatest(p.a, p.b) = greatest(me, p_friend)) then
    raise exception 'You two already have a pair streak.';
  end if;
  if (select count(*) from public.pair_streaks p where p.status in ('invited', 'active') and (p.a = me or p.b = me)) >= c.max_pairs then
    raise exception 'That''s the most pairs at once (%). End one to start another.', c.max_pairs;
  end if;
  insert into public.pair_streaks (a, b, goal_kind, goal_number)
    values (me, p_friend, p_kind, case when p_kind = 'number' then p_number end)
    returning id into v_id;
  select coalesce(nullif(btrim(name), ''), username, 'A friend') into my_name from public.profiles where id = me;
  perform public.pair_push(p_friend, null, my_name || ' wants a pair streak with you 🔥',
    case p_kind when 'fast' then 'Finish your fast each day, both of you, and the streak grows.'
                when 'number' then 'Both reach ' || to_char(p_number, 'FM999,999') || ' Move points a day, and the streak grows.'
                else 'Both hit your own Move goal each day, and the streak grows.' end);
  return jsonb_build_object('id', v_id);
end;
$$;
revoke execute on function public.pair_invite(uuid, text, int) from public, anon;
grant execute on function public.pair_invite(uuid, text, int) to authenticated;

create or replace function public.pair_respond(p_pair uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  p public.pair_streaks;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into p from public.pair_streaks where id = p_pair and b = me and status = 'invited' for update;
  if not found then raise exception 'That invite is gone.'; end if;
  if p_accept then
    if (select count(*) from public.pair_streaks x where x.status = 'active' and (x.a = me or x.b = me))
       >= (select max_pairs from public.pair_config) then
      raise exception 'That''s the most pairs at once. End one to start this.';
    end if;
    update public.pair_streaks set status = 'active', accepted_at = now(),
      started_on = least(public.pair_today(p.a), public.pair_today(p.b))
      where id = p_pair;
  else
    update public.pair_streaks set status = 'declined', ended_at = now(), ended_by = me where id = p_pair;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.pair_respond(uuid, boolean) from public, anon;
grant execute on function public.pair_respond(uuid, boolean) to authenticated;

create or replace function public.pair_end(p_pair uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  update public.pair_streaks set status = 'ended', ended_at = now(), ended_by = me
    where id = p_pair and (a = me or b = me) and status in ('invited', 'active');
  if not found then raise exception 'That pair has already ended.'; end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.pair_end(uuid) from public, anon;
grant execute on function public.pair_end(uuid) to authenticated;

-- Every 30 minutes: settle the days that are over, then "Sam's done, your
-- turn" (once a person a day, 9 AM to 9 PM their time) and, from 7 PM, "your
-- streak ends tonight" when neither has done it (a streak of 3 or more).
create or replace function public.pair_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.pair_config;
  r record;
  n int := 0;
  hr int;
  fr_name text;
  left_pts bigint;
  j jsonb;
begin
  select * into c from public.pair_config;
  if not c.enabled then return 0; end if;
  for r in select id from public.pair_streaks where status = 'active' loop
    perform public.pair_settle(r.id);
  end loop;
  for r in
    select p.*, s.me, case when s.me = p.a then p.b else p.a end as fr
    from public.pair_streaks p
    cross join lateral (values (p.a), (p.b)) s(me)
    where p.status = 'active'
  loop
    hr := extract(hour from public.board_local_now(r.me));
    if hr < 9 or hr >= 21 then continue; end if;
    if public.pair_done(r.me, public.pair_today(r.me), r.goal_kind, r.goal_number) then continue; end if;
    select coalesce(nullif(split_part(btrim(name), ' ', 1), ''), username, 'Your friend') into fr_name from public.profiles where id = r.fr;
    if public.pair_done(r.fr, public.pair_today(r.fr), r.goal_kind, r.goal_number) then
      if not c.push_turn then continue; end if;
      left_pts := greatest(0, coalesce(public.pair_target(r.me, r.goal_kind, r.goal_number), 0) - public.pair_total(r.me, public.pair_today(r.me)));
      if public.pair_push(r.me, 'pair_turn', fr_name || '''s done. Your turn 🔥',
           case when r.goal_kind = 'fast' then 'Finish your fast today and your streak grows to ' || (r.streak + 1) || '.'
                else 'Day ' || (r.streak + 1) || ' needs you both: ' || to_char(left_pts, 'FM999,999') || ' Move points to go. ' || public.board_walk(left_pts) end) then
        n := n + 1;
      end if;
    elsif hr >= 19 and r.streak >= 3 and c.push_risk then
      if public.pair_push(r.me, 'pair_risk', 'Your ' || r.streak || '-day streak with ' || fr_name || ' ends tonight',
           'Neither of you has done today''s goal yet. A walk keeps it alive.') then
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.pair_tick() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('hound-pair-streaks');
exception when others then null;
end $$;
select cron.schedule('hound-pair-streaks', '12,42 * * * *', $$ select public.pair_tick(); $$);

-- ── Admin ──

create or replace function public.admin_pairs_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.pair_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.pair_config;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'active', (select count(*) from public.pair_streaks where status = 'active'),
    'people', (select count(distinct u) from public.pair_streaks p, unnest(array[p.a, p.b]) u
               where p.status = 'active' and not public.is_test_account(u)),
    'waiting', (select count(*) from public.pair_streaks where status = 'invited'),
    'asked_30', (select count(*) from public.pair_streaks where created_at > now() - interval '30 days'),
    'accepted_30', (select count(*) from public.pair_streaks where created_at > now() - interval '30 days' and accepted_at is not null),
    'declined_30', (select count(*) from public.pair_streaks where created_at > now() - interval '30 days' and status = 'declined'),
    'ended_30', (select count(*) from public.pair_streaks where ended_at > now() - interval '30 days' and status = 'ended'),
    'by_goal', (select coalesce(jsonb_object_agg(goal_kind, n), '{}'::jsonb) from
                (select goal_kind, count(*) n from public.pair_streaks where status = 'active' group by goal_kind) g),
    'streaks', jsonb_build_object(
      'zero', (select count(*) from public.pair_streaks where status = 'active' and streak = 0),
      'to6', (select count(*) from public.pair_streaks where status = 'active' and streak between 1 and 6),
      'to29', (select count(*) from public.pair_streaks where status = 'active' and streak between 7 and 29),
      'plus30', (select count(*) from public.pair_streaks where status = 'active' and streak >= 30),
      'longest', (select coalesce(max(streak), 0) from public.pair_streaks where status = 'active'),
      'best_ever', (select coalesce(max(best), 0) from public.pair_streaks)),
    'days_30', jsonb_build_object(
      'settled', (select count(*) from public.pair_days where day > current_date - 30),
      'both', (select count(*) from public.pair_days where day > current_date - 30 and a_done and b_done),
      'frozen', (select count(*) from public.pair_days where day > current_date - 30 and (a_frozen or b_frozen)),
      'broken', (select count(*) from public.pair_days where day > current_date - 30 and not kept)),
    'bones_paid', (select coalesce(sum(bones_points), 0) from public.activity_events where kind = 'pair_milestone'),
    'pushes_30', (select coalesce(jsonb_object_agg(kind, jsonb_build_object('sent', sent, 'opened', opened)), '{}'::jsonb) from
                  (select kind, count(*) sent, count(opened_at) opened from public.daily_push_log
                   where kind in ('pair_turn', 'pair_risk') and day > current_date - 30 group by kind) k));
end;
$$;
revoke execute on function public.admin_pairs_overview() from public, anon;
grant execute on function public.admin_pairs_overview() to authenticated;

create or replace function public.admin_set_pair_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.pair_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    freezes_week = coalesce((p->>'freezes_week')::int, freezes_week),
    max_pairs = coalesce((p->>'max_pairs')::int, max_pairs),
    bones = coalesce(p->'bones', bones),
    push_turn = coalesce((p->>'push_turn')::boolean, push_turn),
    push_risk = coalesce((p->>'push_risk')::boolean, push_risk),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.pair_config c);
end;
$$;
revoke execute on function public.admin_set_pair_config(jsonb) from public, anon;
grant execute on function public.admin_set_pair_config(jsonb) to authenticated;

-- Today's Pair streak card opens and closes like the others (note_today_tap,
-- last from 0411, with the pair card's two taps added).
create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless',
    'recording_seen', 'recording', 'fetch_trail', 'bone_pile',
    'games_hold', 'games_unpin', 'games_order',
    'ring_hold_steps', 'ring_hold_fasting', 'ring_hold_move',
    'ring_record', 'ring_recording', 'ring_reps', 'ring_log', 'ring_move',
    'ring_fast_start', 'ring_fast_end', 'ring_fasting', 'ring_goals', 'ring_rank', 'ring_stats',
    'section_open_hound', 'section_open_move', 'section_open_games',
    'section_close_hound', 'section_close_move', 'section_close_games',
    -- 0406: the Training card opens and closes too.
    'section_open_train', 'section_close_train',
    -- 0411: the Rivalry card.
    'section_open_rivalry', 'section_close_rivalry',
    -- 0439: the Pair streak card.
    'section_open_pair', 'section_close_pair'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;
revoke execute on function public.note_today_tap(text) from public, anon;
grant execute on function public.note_today_tap(text) to authenticated;
