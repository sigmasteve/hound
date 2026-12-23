-- The chase in a Most steps race (Steve, Dec 2026: "a better visual for
-- step/move point races ... interactive. Maybe tagging someone to chase for
-- the next day"; MR1-MR7 on the design canvas. He picked the winding trail
-- in 3D with the chase, and "Catching does mean winning the day head to head
-- to make it interesting for folks who will never make the top of the
-- leaderboard. In order to pass, they will still need to have more total move
-- points. Replace the auto-picked rival with who gets tag").
--
-- Each day you chase one person ahead of you on the board. Pick them the day
-- before (any time; one pick a day, changeable until the day starts); pick no
-- one and you chase whoever was just ahead when the day began, as the old
-- rival did. Out-move them on the day (progress_snapshots.steps, which is
-- steps + Move points in a Move points race) and you caught them: Bones for
-- the chaser. They out-move you (or tie) and they held you off: Bones for
-- them, once a day however many chased them. The person you tag gets a push.
-- A day settles at noon the day after, on both people's clocks, so a phone
-- that syncs yesterday in the morning still counts.
--
-- Rides the challenge's Rivals switch (challenges.step_rivals, 0233): the
-- chase is the rival now.
--
--   race_chase_config  the switch, the Bones, the pushes
--   race_chases        one row a chaser a day: whom, picked or auto, the result
--   race_chase_notes   what people opened (Admin)

create table if not exists public.race_chase_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  caught_bones int not null default 25 check (caught_bones between 0 and 1000),
  held_bones int not null default 25 check (held_bones between 0 and 1000),
  -- The most chase Bones one person gets a day, all their races together.
  day_cap int not null default 50 check (day_cap between 0 and 5000),
  push_tagged boolean not null default true,
  push_result boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.race_chase_config (id) values (true) on conflict do nothing;
alter table public.race_chase_config enable row level security;

create table if not exists public.race_chases (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  chaser uuid not null references public.profiles (id) on delete cascade,
  target uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  auto boolean not null default false,
  picked_at timestamptz not null default now(),
  chaser_pts int,
  target_pts int,
  result text check (result in ('caught', 'held', 'none')),
  settled_at timestamptz,
  bones_chaser int not null default 0,
  bones_target int not null default 0,
  tagged_push_at timestamptz,
  result_push_at timestamptz,
  unique (challenge_id, chaser, day),
  check (chaser <> target)
);
create index if not exists race_chases_target on public.race_chases (challenge_id, target, day);
create index if not exists race_chases_open on public.race_chases (settled_at) where settled_at is null;
alter table public.race_chases enable row level security;

create table if not exists public.race_chase_notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  day date not null,
  kind text not null,
  at timestamptz not null default now(),
  primary key (user_id, challenge_id, day, kind)
);
alter table public.race_chase_notes enable row level security;

-- ── Helpers ──

-- The race's first and last calendar days (each player's day is their own
-- date, 0085).
create or replace function public.race_days(p_challenge uuid)
returns table (first_day date, last_day date)
language sql
stable
security definer set search_path = public
as $$
  select f, f + greatest(1, c.duration_days) - 1
  from public.challenges c
  cross join lateral (select coalesce(c.start_day, (c.starts_at at time zone 'America/New_York')::date) as f) s
  where c.id = p_challenge;
$$;
revoke execute on function public.race_days(uuid) from public, anon, authenticated;

-- Is this challenge a race with the chase on.
create or replace function public.race_chase_on(p_challenge uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.enabled from public.race_chase_config c), false)
     and exists (select 1 from public.challenges ch where ch.id = p_challenge and ch.kind = 'steps' and ch.step_rivals);
$$;
revoke execute on function public.race_chase_on(uuid) from public, anon, authenticated;

-- One person's points on one day of the race.
create or replace function public.race_day_pts(p_challenge uuid, p_user uuid, p_day date)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select s.steps from public.progress_snapshots s
                   where s.challenge_id = p_challenge and s.user_id = p_user and s.day = p_day), 0);
$$;
revoke execute on function public.race_day_pts(uuid, uuid, date) from public, anon, authenticated;

-- Everyone's total before a day (null: everything so far).
create or replace function public.race_totals(p_challenge uuid, p_before date)
returns table (user_id uuid, total bigint)
language sql
stable
security definer set search_path = public
as $$
  select cp.user_id, coalesce(sum(s.steps), 0)::bigint
  from public.challenge_participants cp
  left join public.progress_snapshots s
    on s.challenge_id = cp.challenge_id and s.user_id = cp.user_id and (p_before is null or s.day < p_before)
  where cp.challenge_id = p_challenge
  group by cp.user_id;
$$;
revoke execute on function public.race_totals(uuid, date) from public, anon, authenticated;

-- Whoever was just ahead of p_user when p_day began (ties: by id, as the
-- board's order). Null for the leader.
create or replace function public.race_just_ahead(p_challenge uuid, p_user uuid, p_day date)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  with t as (select * from public.race_totals(p_challenge, p_day)),
       me as (select coalesce((select total from t where user_id = p_user), 0) as total)
  select t.user_id from t, me
  where t.user_id <> p_user
    and not public.is_test_account(t.user_id)
    and (t.total > me.total or (t.total = me.total and t.user_id < p_user))
  order by t.total asc, t.user_id desc
  limit 1;
$$;
revoke execute on function public.race_just_ahead(uuid, uuid, date) from public, anon, authenticated;

-- The day's auto chase, made once (whoever was just ahead), unless picked.
create or replace function public.race_chase_ensure(p_challenge uuid, p_user uuid, p_day date)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  tgt uuid;
  rd record;
begin
  select * into rd from public.race_days(p_challenge);
  if rd.first_day is null or p_day < rd.first_day or p_day > rd.last_day then return; end if;
  if exists (select 1 from public.race_chases where challenge_id = p_challenge and chaser = p_user and day = p_day) then return; end if;
  tgt := public.race_just_ahead(p_challenge, p_user, p_day);
  if tgt is null then return; end if;
  insert into public.race_chases (challenge_id, chaser, target, day, auto)
    values (p_challenge, p_user, tgt, p_day, true)
    on conflict (challenge_id, chaser, day) do nothing;
end;
$$;
revoke execute on function public.race_chase_ensure(uuid, uuid, date) from public, anon, authenticated;

create or replace function public.race_first_name(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), p.username, 'Someone') from public.profiles p where p.id = p_user;
$$;
revoke execute on function public.race_first_name(uuid) from public, anon, authenticated;

-- A push about the chase: the Daily standings switch (it's about a race's
-- standings), 9 AM to 9 PM their time, one of each kind a day.
create or replace function public.race_chase_push(p_user uuid, p_kind text, p_title text, p_body text, p_challenge uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  local_now timestamp := public.board_local_now(p_user);
  hr int := extract(hour from local_now);
begin
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_daily_standings_push_enabled from public.profiles p where p.id = p_user), true) then return false; end if;
  if hr < 9 or hr >= 21 then return false; end if;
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
        'data', jsonb_build_object('type', 'race_chase', 'kind', p_kind, 'challenge_id', p_challenge, 'day', local_now::date)));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.race_chase_push(uuid, text, text, text, uuid) from public, anon, authenticated;

-- Tell the person tagged (once, in their waking hours, before the day is out).
create or replace function public.race_chase_tell(p_id uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  r public.race_chases;
  ch text;
  when_ text;
begin
  select * into r from public.race_chases where id = p_id;
  if r.id is null or r.auto or r.tagged_push_at is not null then return false; end if;
  if not coalesce((select push_tagged from public.race_chase_config), false) then return false; end if;
  if public.board_local_now(r.target)::date > r.day then return false; end if;
  select name into ch from public.challenges where id = r.challenge_id;
  when_ := case when public.board_local_now(r.target)::date = r.day then 'today' else 'tomorrow' end;
  if public.race_chase_push(r.target, 'race_chased',
       public.race_first_name(r.chaser) || ' is chasing you ' || when_,
       'In ' || coalesce(ch, 'your race') || '. Out-move them ' || when_ || ' to hold them off.',
       r.challenge_id) then
    update public.race_chases set tagged_push_at = now() where id = p_id;
    return true;
  end if;
  return false;
end;
$$;
revoke execute on function public.race_chase_tell(uuid) from public, anon, authenticated;

-- Chase Bones already paid to someone for a day, across all their races.
create or replace function public.race_chase_paid(p_user uuid, p_day date)
returns int
language sql stable
security definer set search_path = public
as $$
  select coalesce((select sum(bones_chaser) from public.race_chases where chaser = p_user and day = p_day), 0)::int
       + coalesce((select sum(bones_target) from public.race_chases where target = p_user and day = p_day), 0)::int;
$$;
revoke execute on function public.race_chase_paid(uuid, date) from public, anon, authenticated;

-- Settle a day once it's past noon the next day for both of them.
create or replace function public.race_chase_settle(p_id uuid)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  r public.race_chases;
  c public.race_chase_config;
  a int;
  b int;
  res text;
  bc int := 0;
  bt int := 0;
begin
  select * into r from public.race_chases where id = p_id for update;
  if r.id is null or r.settled_at is not null then return false; end if;
  if public.board_local_now(r.chaser) < (r.day + 1) + time '12:00' or public.board_local_now(r.target) < (r.day + 1) + time '12:00' then
    return false;
  end if;
  select * into c from public.race_chase_config;
  a := public.race_day_pts(r.challenge_id, r.chaser, r.day);
  b := public.race_day_pts(r.challenge_id, r.target, r.day);
  res := case when a = 0 and b = 0 then 'none' when a > b then 'caught' else 'held' end;
  if res = 'caught' and not public.is_test_account(r.chaser) then
    bc := c.caught_bones;
  elsif res = 'held' and not public.is_test_account(r.target)
        and not exists (select 1 from public.race_chases o
                        where o.challenge_id = r.challenge_id and o.target = r.target and o.day = r.day and o.bones_target > 0) then
    bt := c.held_bones;
  end if;
  -- One day's chase Bones, every race together, stop at day_cap.
  if bc > 0 then
    bc := least(bc, greatest(0, c.day_cap - public.race_chase_paid(r.chaser, r.day)));
  end if;
  if bt > 0 then
    bt := least(bt, greatest(0, c.day_cap - public.race_chase_paid(r.target, r.day)));
  end if;
  update public.race_chases
    set chaser_pts = a, target_pts = b, result = res, settled_at = now(), bones_chaser = bc, bones_target = bt
    where id = p_id;
  if bc > 0 then
    update public.profiles set bones_balance = bones_balance + bc where id = r.chaser;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points) values (r.chaser, 'race_chase', 0, 0, bc);
  end if;
  if bt > 0 then
    update public.profiles set bones_balance = bones_balance + bt where id = r.target;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points) values (r.target, 'race_chase', 0, 0, bt);
  end if;
  return true;
end;
$$;
revoke execute on function public.race_chase_settle(uuid) from public, anon, authenticated;

-- ── The app ──

-- Pick tomorrow's chase: someone ahead of you on the board now.
create or replace function public.race_chase_pick(p_challenge uuid, p_target uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  rd record;
  mine bigint;
  theirs bigint;
  rid uuid;
  prev uuid;
begin
  if me is null or not exists (select 1 from public.challenge_participants where challenge_id = p_challenge and user_id = me) then
    raise exception 'not authorized';
  end if;
  if not public.race_chase_on(p_challenge) then raise exception 'The chase is off in this race.'; end if;
  if p_target = me or not exists (select 1 from public.challenge_participants where challenge_id = p_challenge and user_id = p_target) then
    raise exception 'Pick someone in this race.';
  end if;
  d := public.board_local_now(me)::date + 1;
  select * into rd from public.race_days(p_challenge);
  if d > rd.last_day then raise exception 'The race ends before tomorrow.'; end if;
  if d < rd.first_day then d := rd.first_day; end if;
  select coalesce(sum(steps), 0) into mine from public.progress_snapshots where challenge_id = p_challenge and user_id = me;
  select coalesce(sum(steps), 0) into theirs from public.progress_snapshots where challenge_id = p_challenge and user_id = p_target;
  if theirs < mine then raise exception 'Pick someone ahead of you.'; end if;
  select target into prev from public.race_chases where challenge_id = p_challenge and chaser = me and day = d;
  insert into public.race_chases (challenge_id, chaser, target, day, auto, picked_at)
    values (p_challenge, me, p_target, d, false, now())
    on conflict (challenge_id, chaser, day) do update
      set target = excluded.target, auto = false, picked_at = now(),
          tagged_push_at = case when race_chases.target = excluded.target then race_chases.tagged_push_at end
    returning id into rid;
  insert into public.race_chase_notes (user_id, challenge_id, day, kind)
    values (me, p_challenge, public.board_local_now(me)::date, 'pick') on conflict do nothing;
  perform public.race_chase_tell(rid);
  return jsonb_build_object('day', d, 'target', p_target, 'changed', prev is distinct from p_target);
end;
$$;
revoke execute on function public.race_chase_pick(uuid, uuid) from public, anon;
grant execute on function public.race_chase_pick(uuid, uuid) to authenticated;

-- Take tomorrow's pick back (you'll chase whoever's just ahead).
create or replace function public.race_chase_unpick(p_challenge uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'not authorized'; end if;
  delete from public.race_chases
    where challenge_id = p_challenge and chaser = me and day = public.board_local_now(me)::date + 1 and settled_at is null;
end;
$$;
revoke execute on function public.race_chase_unpick(uuid) from public, anon;
grant execute on function public.race_chase_unpick(uuid) to authenticated;

-- Your chase today, who's chasing you, tomorrow's pick and the last results.
create or replace function public.race_chase_state(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  rd record;
  t public.race_chases;
  tm public.race_chases;
  c public.race_chase_config;
begin
  if me is null or not exists (select 1 from public.challenge_participants where challenge_id = p_challenge and user_id = me) then
    raise exception 'not authorized';
  end if;
  select * into c from public.race_chase_config;
  if not public.race_chase_on(p_challenge) then return jsonb_build_object('enabled', false); end if;
  d := public.board_local_now(me)::date;
  select * into rd from public.race_days(p_challenge);
  perform public.race_chase_ensure(p_challenge, me, d);
  select * into t from public.race_chases where challenge_id = p_challenge and chaser = me and day = d;
  select * into tm from public.race_chases where challenge_id = p_challenge and chaser = me and day = d + 1;
  return jsonb_build_object(
    'enabled', true,
    'day', d,
    'first_day', rd.first_day,
    'last_day', rd.last_day,
    'caught_bones', c.caught_bones,
    'held_bones', c.held_bones,
    'my_pts', public.race_day_pts(p_challenge, me, d),
    'today', case when t.id is null then null else jsonb_build_object(
      'target', t.target, 'auto', t.auto, 'their_pts', public.race_day_pts(p_challenge, t.target, d)) end,
    'tomorrow', case when tm.id is null then null else jsonb_build_object('target', tm.target, 'auto', tm.auto) end,
    'can_pick', d + 1 <= rd.last_day,
    'chasers', coalesce((select jsonb_agg(jsonb_build_object('id', r.chaser, 'auto', r.auto, 'pts', public.race_day_pts(p_challenge, r.chaser, d)) order by r.auto, r.picked_at)
                         from public.race_chases r where r.challenge_id = p_challenge and r.target = me and r.day = d), '[]'::jsonb),
    'tagged_tomorrow', coalesce((select jsonb_agg(r.chaser) from public.race_chases r
                                 where r.challenge_id = p_challenge and r.target = me and r.day = d + 1 and not r.auto), '[]'::jsonb),
    'results', coalesce((select jsonb_agg(x order by x->>'day' desc) from (
        select jsonb_build_object('day', r.day, 'role', case when r.chaser = me then 'chaser' else 'target' end,
                 'other', case when r.chaser = me then r.target else r.chaser end, 'auto', r.auto,
                 'result', r.result, 'mine', case when r.chaser = me then r.chaser_pts else r.target_pts end,
                 'theirs', case when r.chaser = me then r.target_pts else r.chaser_pts end,
                 'bones', case when r.chaser = me then r.bones_chaser else r.bones_target end) x
        from public.race_chases r
        where r.challenge_id = p_challenge and (r.chaser = me or r.target = me) and r.settled_at is not null and r.day >= d - 2
          and (r.chaser = me or r.result = 'held')) q), '[]'::jsonb),
    'record', jsonb_build_object(
      'caught', (select count(*) from public.race_chases where challenge_id = p_challenge and chaser = me and result = 'caught'),
      'held', (select count(*) from public.race_chases where challenge_id = p_challenge and target = me and result = 'held'))
  );
end;
$$;
revoke execute on function public.race_chase_state(uuid) from public, anon;
grant execute on function public.race_chase_state(uuid) to authenticated;

-- What people opened, once a day a kind (Admin's card).
create or replace function public.note_race_chase(p_challenge uuid, p_kind text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or not exists (select 1 from public.challenge_participants where challenge_id = p_challenge and user_id = me) then
    raise exception 'not authorized';
  end if;
  if p_kind not in ('race3d', 'race2d', 'leader', 'field', 'sheet', 'push_open') then raise exception 'Unknown kind.'; end if;
  insert into public.race_chase_notes (user_id, challenge_id, day, kind)
    values (me, p_challenge, public.board_local_now(me)::date, p_kind)
    on conflict do nothing;
end;
$$;
revoke execute on function public.note_race_chase(uuid, text) from public, anon;
grant execute on function public.note_race_chase(uuid, text) to authenticated;

-- ── Every 30 minutes: make the day's auto chases, tell, settle, report ──
create or replace function public.race_chase_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.race_chase_config;
  ch record;
  r record;
  n int := 0;
  nm text;
begin
  select * into c from public.race_chase_config;
  if not c.enabled then return 0; end if;
  -- Today's auto chases for everyone in a running race.
  for ch in
    select x.id from public.challenges x
    where x.kind = 'steps' and x.step_rivals and x.starts_at <= now() and x.ends_at > now()
  loop
    for r in select cp.user_id from public.challenge_participants cp
             where cp.challenge_id = ch.id and not public.is_test_account(cp.user_id) loop
      perform public.race_chase_ensure(ch.id, r.user_id, public.board_local_now(r.user_id)::date);
    end loop;
  end loop;
  -- The tagged who haven't heard yet.
  for r in select id from public.race_chases where not auto and tagged_push_at is null and settled_at is null loop
    if public.race_chase_tell(r.id) then n := n + 1; end if;
  end loop;
  -- Settle what's over.
  for r in select id from public.race_chases where settled_at is null and day < current_date loop
    perform public.race_chase_settle(r.id);
  end loop;
  -- The results, once each.
  if c.push_result then
    for r in
      select rc.*, x.name as ch_name from public.race_chases rc join public.challenges x on x.id = rc.challenge_id
      where rc.settled_at > now() - interval '2 days' and rc.result_push_at is null and rc.result in ('caught', 'held')
    loop
      nm := public.race_first_name(case when r.result = 'caught' then r.target else r.chaser end);
      if r.result = 'caught' then
        if public.race_chase_push(r.chaser, 'race_chase_result', 'You caught ' || nm || '!',
             to_char(r.chaser_pts, 'FM999,999') || ' to ' || to_char(r.target_pts, 'FM999,999') || ' yesterday in ' || r.ch_name
               || case when r.bones_chaser > 0 then '. +' || r.bones_chaser || ' Bones.' else '.' end,
             r.challenge_id) then n := n + 1; end if;
      else
        if public.race_chase_push(r.chaser, 'race_chase_result', nm || ' held you off',
             to_char(r.target_pts, 'FM999,999') || ' to your ' || to_char(r.chaser_pts, 'FM999,999') || ' yesterday in ' || r.ch_name || '. Chase again tonight?',
             r.challenge_id) then n := n + 1; end if;
        if r.bones_target > 0 then
          perform public.race_chase_push(r.target, 'race_chase_held', 'You held off ' || public.race_first_name(r.chaser),
             'They chased you yesterday in ' || r.ch_name || '. +' || r.bones_target || ' Bones.', r.challenge_id);
        end if;
      end if;
      -- Marked either way: a missed window isn't news a day late.
      update public.race_chases set result_push_at = now() where id = r.id;
    end loop;
  end if;
  return n;
end;
$$;
revoke execute on function public.race_chase_tick() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('hound-race-chase');
exception when others then null;
end $$;
select cron.schedule('hound-race-chase', '22,52 * * * *', $$ select public.race_chase_tick(); $$);

-- ── Admin ──
create or replace function public.admin_race_chase_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.race_chase_config;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then raise exception 'not authorized'; end if;
  select * into c from public.race_chase_config;
  return jsonb_build_object(
    'config', to_jsonb(c),
    'live_races', (select count(*) from public.challenges x where x.kind = 'steps' and x.step_rivals and x.starts_at <= now() and x.ends_at > now()),
    'picks_7d', (select count(*) from public.race_chases where not auto and picked_at > now() - interval '7 days'),
    'pickers_7d', (select count(distinct chaser) from public.race_chases where not auto and picked_at > now() - interval '7 days'),
    'picks_ever', (select count(*) from public.race_chases where not auto),
    'pickers_ever', (select count(distinct chaser) from public.race_chases where not auto),
    'auto_7d', (select count(*) from public.race_chases where auto and day > current_date - 7),
    'caught_7d', (select count(*) from public.race_chases where result = 'caught' and day > current_date - 8),
    'held_7d', (select count(*) from public.race_chases where result = 'held' and day > current_date - 8),
    'none_7d', (select count(*) from public.race_chases where result = 'none' and day > current_date - 8),
    'caught_picked_7d', (select count(*) from public.race_chases where result = 'caught' and not auto and day > current_date - 8),
    'settled_picked_7d', (select count(*) from public.race_chases where result in ('caught', 'held') and not auto and day > current_date - 8),
    'caught_auto_7d', (select count(*) from public.race_chases where result = 'caught' and auto and day > current_date - 8),
    'settled_auto_7d', (select count(*) from public.race_chases where result in ('caught', 'held') and auto and day > current_date - 8),
    'bones_7d', (select coalesce(sum(bones_chaser + bones_target), 0) from public.race_chases where settled_at > now() - interval '7 days'),
    'tagged_pushes_7d', (select count(*) from public.race_chases where tagged_push_at > now() - interval '7 days'),
    'seen_7d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
       select kind, count(distinct user_id) as n from public.race_chase_notes where day > current_date - 7 group by kind) q),
    'most_tagged', (select coalesce(jsonb_agg(jsonb_build_object('name', public.race_first_name(target), 'n', n) order by n desc), '[]'::jsonb) from (
       select target, count(*) as n from public.race_chases where not auto and picked_at > now() - interval '7 days'
       group by target order by count(*) desc limit 5) q)
  );
end;
$$;
revoke execute on function public.admin_race_chase_overview() from public, anon;
grant execute on function public.admin_race_chase_overview() to authenticated;

create or replace function public.admin_set_race_chase_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then raise exception 'not authorized'; end if;
  update public.race_chase_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    caught_bones = coalesce((p->>'caught_bones')::int, caught_bones),
    held_bones = coalesce((p->>'held_bones')::int, held_bones),
    day_cap = coalesce((p->>'day_cap')::int, day_cap),
    push_tagged = coalesce((p->>'push_tagged')::boolean, push_tagged),
    push_result = coalesce((p->>'push_result')::boolean, push_result),
    updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_race_chase_config(jsonb) from public, anon;
grant execute on function public.admin_set_race_chase_config(jsonb) to authenticated;
