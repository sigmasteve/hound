-- 0415: fasting streaks you can see coming (Steve, Dec 2026: "We need to add
-- ways to collect bones For fasting based on streaks. I think we do but is it
-- obvious"; "Love the fasting mockup. Build it": the "Fasting streaks: Bones
-- you can see coming" row of claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
--   More stops  21 days 300, 50 days 750, 75 days 1,000, and after 100 every
--               30 days (130, 160, ...) 500. Nothing paid between 30 and 100,
--               or after 100, before.
--   Multiplier  the day's fast Bones times the streak: x1.5 from day 7, x2 from
--               day 30 (`mult_7`, `mult_30`, percents), by the streak the fast
--               makes. A 16 h fast pays 15, 23 from day 7, 30 from day 30.
--   Moments     each milestone reached is kept (`fasting_milestones`), so the
--               phone shows it once over Fasting or Today, with Share.
--   Admin       every number is Admin's (Bones → Fasting), and Overview →
--               Fitness → Fasting streaks counts it all
--               (`admin_fasting_streak_overview`).
--
-- The ladder on the Fasting screen, the pill on Today and the night-before
-- nudge (a phone notification, like the fasting reminders) are the app's.
--
-- Run this once, after 0414, in the SQL Editor.

alter table public.fasting_config
  add column if not exists streak_21 int not null default 300 check (streak_21 >= 0),
  add column if not exists streak_50 int not null default 750 check (streak_50 >= 0),
  add column if not exists streak_75 int not null default 1000 check (streak_75 >= 0),
  -- Every 30 days after 100 (130, 160, ...).
  add column if not exists streak_every int not null default 500 check (streak_every >= 0),
  -- The day's fast Bones times this, in percent, from day 7 and from day 30.
  add column if not exists mult_7 int not null default 150 check (mult_7 between 100 and 500),
  add column if not exists mult_30 int not null default 200 check (mult_30 between 100 and 500);

-- What the streak multiplier added to a fast's Bones (for Admin).
alter table public.fasts add column if not exists streak_extra int not null default 0;

-- Each milestone a streak reached, once each time it's reached.
create table if not exists public.fasting_milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  fast_id uuid references public.fasts (id) on delete set null,
  streak int not null,
  bones int not null default 0,
  mult int not null default 100,
  reached_at timestamptz not null default now(),
  seen_at timestamptz,
  shared_at timestamptz
);
create index if not exists fasting_milestones_user on public.fasting_milestones (user_id, reached_at desc);
alter table public.fasting_milestones enable row level security;
revoke all on public.fasting_milestones from anon, authenticated;

-- Taps and nudges the phone reports, for Admin.
create table if not exists public.fasting_streak_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('ladder_open', 'pill_tap', 'nudge_set', 'nudge_open', 'moment_seen', 'moment_share')),
  created_at timestamptz not null default now()
);
create index if not exists fasting_streak_events_at on public.fasting_streak_events (created_at);
alter table public.fasting_streak_events enable row level security;
revoke all on public.fasting_streak_events from anon, authenticated;

-- What reaching day s pays: 3, 7, 14, 21, 30, 50, 75, 100, then every 30.
create or replace function public.fasting_streak_bones(s int, c public.fasting_config)
returns int
language sql
immutable
as $$
  select case
    when s = 3 then c.streak_3 when s = 7 then c.streak_7 when s = 14 then c.streak_14
    when s = 21 then c.streak_21 when s = 30 then c.streak_30 when s = 50 then c.streak_50
    when s = 75 then c.streak_75 when s = 100 then c.streak_100
    when s > 100 and (s - 100) % 30 = 0 then c.streak_every
    else 0 end;
$$;
revoke execute on function public.fasting_streak_bones(int, public.fasting_config) from public, anon, authenticated;

-- The streak's multiplier on the day's fast Bones, in percent.
create or replace function public.fasting_streak_mult(s int, c public.fasting_config)
returns int
language sql
immutable
as $$
  select case when s >= 30 then c.mult_30 when s >= 7 then c.mult_7 else 100 end;
$$;
revoke execute on function public.fasting_streak_mult(int, public.fasting_config) from public, anon, authenticated;

-- End your fast: 0324's, with the day's Bones times the streak's multiplier,
-- the new milestones, and each milestone kept for its moment.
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
  base int := 0;
  pay int := 0;
  mult int := 100;
  milestone int := 0;
  milestone_at int := null;
  old_streak int;
  new_streak int;
  best int;
  k int;
  b int;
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
    base := public.fasting_hours_bones(h, c);
  end if;

  select * into fp from public.fasting_profiles where user_id = me for update;
  old_streak := public.fasting_numbers_streak(me, p_local_date);
  update public.fasts set ended_at = en, hours = h, on_plan = plan_ok, local_day = p_local_date, bones = base
    where id = f.id;
  perform public.fasting_restreak(me);
  select streak, best_streak into new_streak, best from public.fasting_profiles where user_id = me;
  -- The streak this fast makes multiplies the day's Bones.
  mult := public.fasting_streak_mult(coalesce(new_streak, 0), c);
  pay := (base * mult + 50) / 100;
  -- A bonus for each milestone passed, once, each kept for its moment.
  if new_streak > old_streak then
    for k in old_streak + 1 .. least(new_streak, old_streak + 10) loop
      b := public.fasting_streak_bones(k, c);
      if b > 0 then
        milestone := milestone + b;
        milestone_at := k;
        insert into public.fasting_milestones (user_id, fast_id, streak, bones, mult)
          values (me, f.id, k, b, public.fasting_streak_mult(k, c));
      end if;
    end loop;
  end if;
  update public.fasts set bones = pay + milestone, streak_extra = pay - base where id = f.id;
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
    'bones', pay, 'base_bones', base, 'mult', mult,
    'milestone_bones', milestone, 'milestone_at', milestone_at, 'pack_bones', pack_paid,
    'streak', new_streak, 'best_streak', best,
    'longest', greatest(prev_longest, h), 'new_longest', h > prev_longest and prev_longest > 0);
end;
$$;
revoke execute on function public.fasting_end(date, timestamptz) from public, anon;
grant execute on function public.fasting_end(date, timestamptz) to authenticated;

-- The streak for the phone: the milestones with what each pays and when it
-- was last reached, the multiplier now and next, and a milestone not yet
-- shown (reached in the last 3 days).
create or replace function public.my_fasting_streak(p_local_date date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  fp public.fasting_profiles;
  c public.fasting_config;
  s int;
  steps int[] := array[3, 7, 14, 21, 30, 50, 75, 100];
  k int;
  ladder jsonb := '[]';
  m public.fasting_milestones;
  free_day date;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  perform public.fasting_check_date(p_local_date);
  select * into fp from public.fasting_profiles where user_id = me;
  if fp.user_id is null or fp.age is distinct from 'ok' then
    return null;
  end if;
  select * into c from public.fasting_config where id;
  s := coalesce(public.fasting_numbers_streak(me, p_local_date), 0);
  -- Past 100, the next few every-30 stops.
  k := 130;
  while k <= greatest(s, 100) + 60 loop
    steps := steps || k;
    k := k + 30;
  end loop;
  foreach k in array steps loop
    ladder := ladder || jsonb_build_object(
      'day', k, 'bones', public.fasting_streak_bones(k, c), 'mult', public.fasting_streak_mult(k, c),
      'new', k in (21, 50, 75) or k > 100,
      'reached_at', (select max(x.reached_at) from public.fasting_milestones x where x.user_id = me and x.streak = k));
  end loop;
  select * into m from public.fasting_milestones x
    where x.user_id = me and x.seen_at is null and x.reached_at > now() - interval '3 days'
    order by x.streak desc, x.reached_at desc limit 1;
  select max(z.day) into free_day from public.fasting_freezes z
    where z.user_id = me and z.day >= p_local_date - 2;
  return jsonb_build_object(
    'streak', s,
    'best', coalesce(fp.best_streak, 0),
    'mult', public.fasting_streak_mult(s, c),
    'ladder', ladder,
    'mult_7', c.mult_7, 'mult_30', c.mult_30,
    -- A free miss that's holding the streak up lately.
    'freeze_day', case when s > 0 then free_day end,
    'moment', case when m.id is null then null else jsonb_build_object(
      'id', m.id, 'streak', m.streak, 'bones', m.bones, 'mult', m.mult,
      'next', (select jsonb_build_object('day', y, 'bones', public.fasting_streak_bones(y, c))
               from generate_series(m.streak + 1, m.streak + 400) y
               where public.fasting_streak_bones(y, c) > 0 order by y limit 1)) end);
end;
$$;
revoke execute on function public.my_fasting_streak(date) from public, anon;
grant execute on function public.my_fasting_streak(date) to authenticated;

-- The phone reports the ladder, the Today pill, the nudge and the moment.
create or replace function public.note_fasting_streak(p_kind text, p_milestone uuid default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_kind not in ('ladder_open', 'pill_tap', 'nudge_set', 'nudge_open', 'moment_seen', 'moment_share') then
    raise exception 'Unknown kind.';
  end if;
  -- The nudge is set each time Fasting or Today loads: once a day counts.
  if p_kind = 'nudge_set' and exists (
    select 1 from public.fasting_streak_events e
    where e.user_id = me and e.kind = 'nudge_set' and e.created_at > now() - interval '20 hours') then
    return;
  end if;
  insert into public.fasting_streak_events (user_id, kind) values (me, p_kind);
  if p_milestone is not null and p_kind = 'moment_seen' then
    update public.fasting_milestones set seen_at = coalesce(seen_at, now())
      where user_id = me and (id = p_milestone or (seen_at is null and reached_at <= (select reached_at from public.fasting_milestones where id = p_milestone and user_id = me)));
  elsif p_milestone is not null and p_kind = 'moment_share' then
    update public.fasting_milestones set shared_at = coalesce(shared_at, now()), seen_at = coalesce(seen_at, now())
      where user_id = me and id = p_milestone;
  end if;
end;
$$;
revoke execute on function public.note_fasting_streak(text, uuid) from public, anon;
grant execute on function public.note_fasting_streak(text, uuid) to authenticated;

-- Admin → Bones: the new stops and the multipliers join the fasting settings.
create or replace function public.admin_set_fasting_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Admins only.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k = 'games_on' then
      if jsonb_typeof(p -> k) <> 'boolean' then
        raise exception 'On or off.';
      end if;
      continue;
    end if;
    if k in ('mult_7', 'mult_30') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 100 or (p ->> k)::numeric > 500
         or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
        raise exception 'A multiplier is a whole percent from 100 (x1) to 500 (x5).';
      end if;
      continue;
    end if;
    if k not in ('bones_12', 'bones_14', 'bones_16', 'bones_18', 'bones_20', 'streak_3', 'streak_7', 'streak_14',
                 'streak_21', 'streak_30', 'streak_50', 'streak_75', 'streak_100', 'streak_every', 'pack_bonus', 'game_bones') then
      raise exception 'Unknown setting %.', k;
    end if;
    if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric < 0 or (p ->> k)::numeric > 100000 or (p ->> k)::numeric <> floor((p ->> k)::numeric) then
      raise exception 'Enter a whole number of Bones from 0 to 100,000.';
    end if;
  end loop;
  update public.fasting_config c set
    bones_12 = coalesce((p ->> 'bones_12')::int, c.bones_12),
    bones_14 = coalesce((p ->> 'bones_14')::int, c.bones_14),
    bones_16 = coalesce((p ->> 'bones_16')::int, c.bones_16),
    bones_18 = coalesce((p ->> 'bones_18')::int, c.bones_18),
    bones_20 = coalesce((p ->> 'bones_20')::int, c.bones_20),
    streak_3 = coalesce((p ->> 'streak_3')::int, c.streak_3),
    streak_7 = coalesce((p ->> 'streak_7')::int, c.streak_7),
    streak_14 = coalesce((p ->> 'streak_14')::int, c.streak_14),
    streak_21 = coalesce((p ->> 'streak_21')::int, c.streak_21),
    streak_30 = coalesce((p ->> 'streak_30')::int, c.streak_30),
    streak_50 = coalesce((p ->> 'streak_50')::int, c.streak_50),
    streak_75 = coalesce((p ->> 'streak_75')::int, c.streak_75),
    streak_100 = coalesce((p ->> 'streak_100')::int, c.streak_100),
    streak_every = coalesce((p ->> 'streak_every')::int, c.streak_every),
    mult_7 = coalesce((p ->> 'mult_7')::int, c.mult_7),
    mult_30 = coalesce((p ->> 'mult_30')::int, c.mult_30),
    pack_bonus = coalesce((p ->> 'pack_bonus')::int, c.pack_bonus),
    game_bones = coalesce((p ->> 'game_bones')::int, c.game_bones),
    games_on = coalesce((p ->> 'games_on')::boolean, c.games_on),
    updated_at = now()
  where c.id;
end;
$$;
revoke execute on function public.admin_set_fasting_config(jsonb) from public, anon;
grant execute on function public.admin_set_fasting_config(jsonb) to authenticated;

-- Admin → Overview → Fitness → Fasting streaks.
create or replace function public.admin_fasting_streak_overview()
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
    with live as (
      select fp.user_id, fp.streak, fp.best_streak from public.fasting_profiles fp
      where fp.age = 'ok' and fp.streak > 0 and fp.last_on >= current_date - 2
        and not public.is_test_account(fp.user_id)
    ), ms as (
      select m.* from public.fasting_milestones m where not public.is_test_account(m.user_id)
    ), ev as (
      select e.* from public.fasting_streak_events e
      where e.created_at > now() - interval '30 days' and not public.is_test_account(e.user_id)
    )
    select jsonb_build_object(
      'on_streak', (select count(*) from live where streak >= 2),
      'streak_7', (select count(*) from live where streak >= 7),
      'streak_30', (select count(*) from live where streak >= 30),
      'best_streak', coalesce((select max(best_streak) from public.fasting_profiles fp where not public.is_test_account(fp.user_id)), 0),
      'milestones_30d', (select count(*) from ms where reached_at > now() - interval '30 days'),
      'milestone_people_30d', (select count(distinct user_id) from ms where reached_at > now() - interval '30 days'),
      'milestone_bones_30d', coalesce((select sum(bones) from ms where reached_at > now() - interval '30 days'), 0),
      'by_step', coalesce((select jsonb_agg(jsonb_build_object('day', x.streak, 'reached', x.n, 'people', x.p) order by x.streak)
                           from (select streak, count(*) n, count(distinct user_id) p from ms
                                 where reached_at > now() - interval '30 days' group by streak) x), '[]'),
      'mult_bones_7d', coalesce((select sum(f.streak_extra) from public.fasts f
                                 where f.ended_at > now() - interval '7 days' and not public.is_test_account(f.user_id)), 0),
      'mult_fasts_7d', (select count(*) from public.fasts f
                        where f.ended_at > now() - interval '7 days' and f.streak_extra > 0 and not public.is_test_account(f.user_id)),
      'moments_seen_30d', (select count(*) from ms where seen_at > now() - interval '30 days'),
      'moments_shared_30d', (select count(*) from ms where shared_at > now() - interval '30 days'),
      'ladder_opens_30d', (select count(*) from ev where kind = 'ladder_open'),
      'ladder_people_30d', (select count(distinct user_id) from ev where kind = 'ladder_open'),
      'pill_taps_30d', (select count(*) from ev where kind = 'pill_tap'),
      'nudges_set_30d', (select count(*) from ev where kind = 'nudge_set'),
      'nudges_opened_30d', (select count(*) from ev where kind = 'nudge_open'),
      'config', (select jsonb_build_object(
                   'streak_3', c.streak_3, 'streak_7', c.streak_7, 'streak_14', c.streak_14, 'streak_21', c.streak_21,
                   'streak_30', c.streak_30, 'streak_50', c.streak_50, 'streak_75', c.streak_75, 'streak_100', c.streak_100,
                   'streak_every', c.streak_every, 'mult_7', c.mult_7, 'mult_30', c.mult_30)
                 from public.fasting_config c where c.id)));
end;
$$;
revoke execute on function public.admin_fasting_streak_overview() from public, anon;
grant execute on function public.admin_fasting_streak_overview() to authenticated;

-- To undo: run 0324's fasting_end, 0261's fasting_streak_bones and 0269's
-- admin_set_fasting_config again, then
-- drop function public.my_fasting_streak(date); drop function public.note_fasting_streak(text, uuid);
-- drop function public.admin_fasting_streak_overview(); drop function public.fasting_streak_mult(int, public.fasting_config);
-- drop table public.fasting_streak_events; drop table public.fasting_milestones;
-- alter table public.fasts drop column streak_extra;
-- alter table public.fasting_config drop column streak_21, drop column streak_50, drop column streak_75,
--   drop column streak_every, drop column mult_7, drop column mult_30;
