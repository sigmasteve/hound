-- 0475: Steps you can trust (Steve, Dec 2026: "when Today loads, mock up a
-- way to highlight the last time steps or move > 0 was sync'd"; the Sync1-6
-- row of the design canvas, "looks good now"). An iPhone reads Health only
-- while it's unlocked, so most steps reach Hound when it's opened: a number
-- on a board can be hours old and look like a real total, or a real 0.
--
--   daily_step_totals.steps_at   when the phone last saved a count above 0
--                                for that day (updated_at moves on every
--                                save, a 0 too), with prev_steps / prev_at,
--                                the count before the last rise and when it
--                                came, so Today can say "+3,420 since
--                                11:20 AM" (`daily_step_totals_a_seen`,
--                                named to run first, before keep_steps puts
--                                a refused 0 back to the old count).
--   my_step_freshness(day)       Today's pill.
--   challenge_step_freshness     a challenge board's "synced 6h ago" tags.
--   stale_steps_due(users)       the 6 PM nudge (send-stale-data-alerts):
--                                one a day, naming one running challenge,
--                                for anyone whose steps last came in
--                                stale_hours (5) ago or more. It replaces
--                                the 24-hour alert, which went once per
--                                challenge; send-login-reminders skips
--                                anyone who got it that day.
--   step_fresh_config            Admin's switch and hours.
--   note_step_fresh / admin_step_fresh_overview   Admin → Health syncs.
--
-- Run this once, after 0474, in the SQL Editor.

alter table public.daily_step_totals
  add column if not exists steps_at timestamptz,
  add column if not exists prev_steps integer,
  add column if not exists prev_at timestamptz;

-- The best we know for days already saved.
update public.daily_step_totals
set steps_at = updated_at
where steps > 0 and steps_at is null and day >= current_date - 7;

-- Only the phone's own saves count (a server job writing a total isn't the
-- phone hearing from Health). Cheapest checks first: this runs on every sync.
create or replace function public.daily_step_totals_a_seen()
returns trigger
language plpgsql
as $$
begin
  if new.steps <= 0 or current_user <> 'authenticated' then
    return new;
  end if;
  -- prev_* is the count before this save: the same count again means
  -- nothing new arrived, so Today shows nothing.
  if tg_op = 'UPDATE' then
    new.prev_steps := least(old.steps, new.steps);
    new.prev_at := old.steps_at;
  end if;
  new.steps_at := now();
  return new;
end;
$$;
revoke execute on function public.daily_step_totals_a_seen() from public, anon, authenticated;

drop trigger if exists daily_step_totals_a_seen on public.daily_step_totals;
create trigger daily_step_totals_a_seen
  before insert or update on public.daily_step_totals
  for each row execute procedure public.daily_step_totals_a_seen();

create table if not exists public.step_fresh_config (
  id boolean primary key default true check (id),
  nudge_enabled boolean not null default true,
  -- The nudge: steps last in this many hours ago or more.
  stale_hours integer not null default 5 check (stale_hours between 1 and 24),
  -- A board's tag: today's number this many hours old or more.
  board_hours integer not null default 3 check (board_hours between 1 and 24),
  updated_at timestamptz not null default now()
);
insert into public.step_fresh_config (id) values (true) on conflict do nothing;
alter table public.step_fresh_config enable row level security;

create table if not exists public.step_fresh_events (
  day date not null default current_date,
  what text not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  n integer not null default 1,
  primary key (day, what, user_id)
);
alter table public.step_fresh_events enable row level security;

-- The nudge's sends are kept with the other alerts.
alter table public.alert_deliveries drop constraint if exists alert_deliveries_kind_check;
alter table public.alert_deliveries
  add constraint alert_deliveries_kind_check check (kind in ('stale_data', 'daily_standings', 'stale_steps'));

-- Today: the day's count, when it last came and what it was before; and,
-- when today has nothing yet, the last day that did.
create or replace function public.my_step_freshness(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  t public.daily_step_totals%rowtype;
  last_row public.daily_step_totals%rowtype;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into t from public.daily_step_totals where user_id = caller and day = p_day;
  select * into last_row from public.daily_step_totals
  where user_id = caller and day < p_day and day >= p_day - 7 and steps > 0 and steps_at is not null
  order by day desc limit 1;
  return jsonb_build_object(
    'now', now(),
    'steps', coalesce(t.steps, 0),
    'steps_at', t.steps_at,
    'prev_steps', t.prev_steps,
    'prev_at', t.prev_at,
    'last_day', last_row.day,
    'last_steps', last_row.steps,
    'last_at', last_row.steps_at
  );
end;
$$;
revoke execute on function public.my_step_freshness(date) from public, anon;
grant execute on function public.my_step_freshness(date) to authenticated;

-- A board's tags: when each player's phone last sent steps above 0. For
-- anyone who can see the board (its players, a Global's visitors, admins);
-- the time only, never the count.
create or replace function public.challenge_step_freshness(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  c public.challenges%rowtype;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if not found then
    return jsonb_build_object('rows', '[]'::jsonb);
  end if;
  if not (c.is_global
          or exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = caller)
          or coalesce((select is_admin from public.profiles where id = caller), false)) then
    raise exception 'You are not in that challenge.';
  end if;
  return jsonb_build_object(
    'now', now(),
    'board_hours', (select board_hours from public.step_fresh_config),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', cp.user_id, 'steps_at', s.at))
      from public.challenge_participants cp
      left join lateral (
        select max(d.steps_at) as at from public.daily_step_totals d
        where d.user_id = cp.user_id and d.day >= current_date - 3
      ) s on true
      where cp.challenge_id = p_challenge
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.challenge_step_freshness(uuid) from public, anon;
grant execute on function public.challenge_step_freshness(uuid) to authenticated;

-- The 6 PM nudge: of these people (it's 6 PM for them, they want the stale
-- alert), whoever is in a running challenge that counts synced steps and
-- whose steps last came in stale_hours ago or more, with the challenge that
-- ends soonest. Never a test account, never twice a day (the caller checks
-- alert_deliveries by each person's day). Service only.
create or replace function public.stale_steps_due(p_users uuid[])
returns table (user_id uuid, challenge_id uuid, challenge_name text, start_day date, duration_days integer, last_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  with cfg as (select * from public.step_fresh_config where nudge_enabled)
  select u.id, ch.id, ch.name, ch.start_day, ch.duration_days, s.at
  from cfg, unnest(p_users) as u(id)
  join public.profiles p on p.id = u.id and not coalesce(p.is_test, false)
  left join lateral (
    select max(d.steps_at) as at from public.daily_step_totals d
    where d.user_id = u.id and d.day >= current_date - 3
  ) s on true
  join lateral (
    select c.id, c.name, c.start_day, c.duration_days
    from public.challenge_participants cp
    join public.challenges c on c.id = cp.challenge_id
    where cp.user_id = u.id
      and c.kind in ('steps', 'distance', 'streak', 'hunt', 'tag')
      and c.starts_at < now() and c.ends_at > now()
    order by c.ends_at
    limit 1
  ) ch on true
  where s.at is null or s.at < now() - make_interval(hours => cfg.stale_hours);
$$;
revoke execute on function public.stale_steps_due(uuid[]) from public, anon, authenticated;
grant execute on function public.stale_steps_due(uuid[]) to service_role;

create or replace function public.note_step_fresh(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in ('pill_new', 'pill_zero', 'pill_check', 'pill_sync', 'pill_log', 'board_tag', 'nudge_open') then
    raise exception 'Unknown: %', p_what;
  end if;
  insert into public.step_fresh_events (day, what, user_id) values (current_date, p_what, caller)
  on conflict (day, what, user_id) do update set n = public.step_fresh_events.n + 1;
end;
$$;
revoke execute on function public.note_step_fresh(text) from public, anon;
grant execute on function public.note_step_fresh(text) to authenticated;

-- Admin → Status → Health syncs: how fresh steps are, the pills, the tags
-- and the nudge, over the last p_days (the nudge's sends keep 14 days).
create or replace function public.admin_step_fresh_overview(p_days int default 7)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - greatest(1, least(coalesce(p_days, 7), 14)) + 1;
  cfg public.step_fresh_config%rowtype;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into cfg from public.step_fresh_config;
  return jsonb_build_object(
    'config', jsonb_build_object('nudge_enabled', cfg.nudge_enabled, 'stale_hours', cfg.stale_hours, 'board_hours', cfg.board_hours),
    -- Everyone with steps in the last 3 days, by how long ago their last came.
    'fresh', (
      select jsonb_build_object(
        'hour', count(*) filter (where at >= now() - interval '1 hour'),
        'hours', count(*) filter (where at < now() - interval '1 hour' and at >= now() - make_interval(hours => cfg.stale_hours)),
        'stale', count(*) filter (where at < now() - make_interval(hours => cfg.stale_hours) and at >= now() - interval '24 hours'),
        'day', count(*) filter (where at < now() - interval '24 hours'))
      from (
        select d.user_id, max(d.steps_at) as at
        from public.daily_step_totals d
        join public.profiles p on p.id = d.user_id and not coalesce(p.is_test, false)
        where d.day >= current_date - 3 and d.steps_at is not null
        group by d.user_id
      ) x
    ),
    'events', coalesce((
      select jsonb_object_agg(what, jsonb_build_object('times', times, 'people', people))
      from (select what, sum(n)::int as times, count(distinct user_id)::int as people
            from public.step_fresh_events where day >= since group by what) e
    ), '{}'::jsonb),
    'nudges', (
      select jsonb_build_object(
        'sent', count(*),
        'people', count(distinct a.recipient_id),
        'synced_2h', count(*) filter (where exists (
          select 1 from public.daily_step_totals d
          where d.user_id = a.recipient_id and d.day >= a.day - 1
            and d.steps_at between a.sent_at and a.sent_at + interval '2 hours')))
      from public.alert_deliveries a
      where a.kind = 'stale_steps' and a.day >= since
    )
  );
end;
$$;
revoke execute on function public.admin_step_fresh_overview(int) from public, anon;
grant execute on function public.admin_step_fresh_overview(int) to authenticated;

create or replace function public.admin_set_step_fresh_config(p_nudge_enabled boolean, p_stale_hours int, p_board_hours int)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.step_fresh_config set
    nudge_enabled = coalesce(p_nudge_enabled, nudge_enabled),
    stale_hours = coalesce(p_stale_hours, stale_hours),
    board_hours = coalesce(p_board_hours, board_hours),
    updated_at = now();
end;
$$;
revoke execute on function public.admin_set_step_fresh_config(boolean, int, int) from public, anon;
grant execute on function public.admin_set_step_fresh_config(boolean, int, int) to authenticated;

-- To undo:
--   drop trigger daily_step_totals_a_seen on public.daily_step_totals;
--   drop function public.daily_step_totals_a_seen(), public.my_step_freshness(date),
--     public.challenge_step_freshness(uuid), public.stale_steps_due(uuid[]),
--     public.note_step_fresh(text), public.admin_step_fresh_overview(int),
--     public.admin_set_step_fresh_config(boolean, int, int);
--   drop table public.step_fresh_events, public.step_fresh_config;
--   alter table public.daily_step_totals drop column steps_at, drop column prev_steps, drop column prev_at;
--   (and redeploy the old send-stale-data-alerts)
