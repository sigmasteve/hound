-- Your hound checks your race plan (Steve, Dec 2026: "Should we leverage any
-- quick and efficient AI call to validate assumptions with a user's race
-- training plan"; "Build it with Haiku (option to change models later), both
-- checks, hound voice, as long as red flag is highlighted, they can start
-- anyway if they want"; AiPlan1-4 on claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
--   1. Start my plan: the plan's numbers (never a name) go to Claude through
--      the race-check Edge Function, which answers with flags in a fixed
--      shape (red, amber, green), each with fixes from the menu the phone
--      sent. A fix rebuilds the plan on the phone with the same rules; the AI
--      never writes the plan. Nothing blocks: red is highlighted and Start
--      still works ("Start my plan anyway").
--   2. Monday check-in: after a light week (under 3 runs in 4) or a strong
--      one (every run, the miles or more), once a week, in the hound's voice.
--      Ease this week (the phone eases this week's runs, the server keeps the
--      new ones) or Keep the plan. An ordinary week calls nothing.
--
-- race_check_config: both switches, the model (Admin's pick) and the start
-- checks a person may make a day. race_checks: every call, its model, time,
-- tokens and flags (codes and levels), and what the person did with it, for
-- Admin's card (admin_race_check_overview).

create table if not exists public.race_check_config (
  id boolean primary key default true check (id),
  start_on boolean not null default true,
  weekly_on boolean not null default true,
  model text not null default 'claude-haiku-5-5' check (model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  per_day int not null default 12 check (per_day between 0 and 100),
  updated_at timestamptz not null default now()
);
alter table public.race_check_config enable row level security;
insert into public.race_check_config (id) values (true) on conflict (id) do nothing;

create table if not exists public.race_checks (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid references public.race_plans (id) on delete set null,
  kind text not null check (kind in ('start', 'weekly')),
  week int,
  model text,
  ms int,
  in_tok int not null default 0,
  out_tok int not null default 0,
  ok boolean not null default false,
  -- start: good | flags; weekly: light | strong | ordinary
  tone text,
  -- [{ code, level, fixes: [ids] }], for counting
  flags jsonb not null default '[]',
  -- What the phone shows.
  result jsonb,
  fixed text[] not null default '{}',
  -- start: started | started_red; weekly: ease | keep | seen
  acted text,
  acted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.race_checks enable row level security;
create index if not exists race_checks_user on public.race_checks (user_id, created_at desc);
create unique index if not exists race_checks_weekly on public.race_checks (plan_id, week) where kind = 'weekly';

-- May this person check now? For the Edge Function (service role): the
-- switch, the day's start checks, and the model to use.
create or replace function public.race_check_may(p_user uuid, p_kind text)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.race_check_config;
  n int;
begin
  select * into c from public.race_check_config;
  if not (select enabled from public.race_config) then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if p_kind = 'start' then
    if not c.start_on then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
    select count(*) into n from public.race_checks
      where user_id = p_user and kind = 'start' and created_at > now() - interval '1 day';
    if n >= c.per_day then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  elsif p_kind = 'weekly' then
    if not c.weekly_on then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  else
    return jsonb_build_object('ok', false, 'reason', 'kind');
  end if;
  return jsonb_build_object('ok', true, 'model', c.model);
end;
$$;
revoke execute on function public.race_check_may(uuid, text) from public, anon, authenticated;

-- Keep a call (the Edge Function, service role). Returns its id.
create or replace function public.race_check_save(
  p_user uuid, p_kind text, p_plan uuid, p_week int, p_model text, p_ms int, p_in int, p_out int,
  p_ok boolean, p_tone text, p_flags jsonb, p_result jsonb)
returns bigint
language plpgsql
security definer set search_path = public
as $$
declare
  rid bigint;
begin
  insert into public.race_checks (user_id, kind, plan_id, week, model, ms, in_tok, out_tok, ok, tone, flags, result)
  values (p_user, p_kind, p_plan, p_week, p_model, p_ms, coalesce(p_in, 0), coalesce(p_out, 0), coalesce(p_ok, false), p_tone,
          coalesce(p_flags, '[]'), p_result)
  on conflict (plan_id, week) where kind = 'weekly' do nothing
  returning id into rid;
  if rid is null and p_kind = 'weekly' then
    select id into rid from public.race_checks where plan_id = p_plan and week = p_week and kind = 'weekly';
  end if;
  return rid;
end;
$$;
revoke execute on function public.race_check_save(uuid, text, uuid, int, text, int, int, int, boolean, text, jsonb, jsonb) from public, anon, authenticated;

-- The week a plan is in today (1 = its first).
create or replace function public.race_plan_week_now(p_plan uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select (public.race_today(p.user_id) - p.start_date) / 7 + 1 from public.race_plans p where p.id = p_plan;
$$;
revoke execute on function public.race_plan_week_now(uuid) from public, anon, authenticated;

-- This week's Monday check-in: the one kept, or whether one is due (the
-- plan is live and past its first week, not in race week, and the switch is
-- on).
create or replace function public.race_checkin_of(p_plan uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  p public.race_plans;
  wk int;
  r public.race_checks;
begin
  select * into p from public.race_plans where id = p_plan;
  if p.id is null or p.status <> 'active' then return null; end if;
  wk := public.race_plan_week_now(p_plan);
  if wk < 2 or wk >= p.weeks then return null; end if;
  select * into r from public.race_checks where plan_id = p_plan and week = wk and kind = 'weekly';
  if r.id is not null then
    if r.tone = 'ordinary' or not r.ok then return jsonb_build_object('due', false); end if;
    return jsonb_build_object('due', false, 'id', r.id, 'week', wk, 'tone', r.tone, 'result', r.result, 'acted', r.acted);
  end if;
  if not (select weekly_on from public.race_check_config) then return null; end if;
  return jsonb_build_object('due', true, 'week', wk);
end;
$$;
revoke execute on function public.race_checkin_of(uuid) from public, anon, authenticated;

-- My plan, with this week's check-in (0404's, plus 'checkin').
create or replace function public.race_plan_state()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  pid uuid;
  d date;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not (select enabled from public.race_config) then return jsonb_build_object('enabled', false); end if;
  select id into pid from public.race_plans where user_id = me and status in ('active', 'paused');
  if pid is not null then
    perform public.race_catch_up(pid);
    for d in select generate_series(greatest((select start_date from public.race_plans where id = pid), public.race_today(me) - 6), public.race_today(me), interval '1 day')::date loop
      perform public.race_tick_day(me, d);
    end loop;
  else
    select id into pid from public.race_plans where user_id = me and status = 'done' and finished_at > now() - interval '14 days'
      order by finished_at desc limit 1;
  end if;
  if pid is null then return jsonb_build_object('enabled', true, 'plan', null); end if;
  return jsonb_build_object('enabled', true, 'checkin', public.race_checkin_of(pid)) || public.race_plan_json(pid);
end;
$$;
revoke execute on function public.race_plan_state() from public, anon;
grant execute on function public.race_plan_state() to authenticated;

-- What the Monday check-in looks at (the Edge Function, service role): last
-- week and this one, in the person's unit, and whether it was light, strong
-- or ordinary. Nothing that names anyone.
create or replace function public.race_checkin_facts(p_user uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  p public.race_plans;
  c jsonb;
  wk int;
  k numeric;
  u text;
  total int;
  got int;
  plan_mi numeric;
  done_mi numeric;
  tone text;
  prev_got int;
  prev_total int;
begin
  select * into p from public.race_plans where user_id = p_user and status = 'active';
  if p.id is null then return jsonb_build_object('due', false); end if;
  c := public.race_checkin_of(p.id);
  if c is null or not coalesce((c ->> 'due')::boolean, false) then return jsonb_build_object('due', false); end if;
  wk := (c ->> 'week')::int;
  u := coalesce((select distance_unit from public.profiles where id = p_user), 'mi');
  k := case when u = 'km' then 1.609344 else 1 end;

  select count(*), count(*) filter (where x.done_at is not null), coalesce(sum(x.miles), 0), coalesce(sum(x.done_mi), 0)
    into total, got, plan_mi, done_mi
    from public.race_plan_workouts x where x.plan_id = p.id and x.week = wk - 1 and x.kind not in ('strength', 'race');
  select count(*), count(*) filter (where x.done_at is not null) into prev_total, prev_got
    from public.race_plan_workouts x where x.plan_id = p.id and x.week = wk - 2 and x.kind not in ('strength', 'race');
  tone := case
    when total = 0 then 'ordinary'
    when got < ceil(total * 0.75) then 'light'
    when got = total and done_mi >= plan_mi * 0.98 then 'strong'
    else 'ordinary' end;

  return jsonb_build_object(
    'due', true, 'plan_id', p.id, 'week', wk, 'tone', tone,
    'facts', jsonb_build_object(
      'unit', u,
      'race', p.distance, 'race_distance', round(p.race_mi * k, 1),
      'weeks', p.weeks, 'this_week', wk, 'weeks_to_race', p.weeks - wk,
      'style', p.style, 'level', p.level,
      'easy_pace_s_per_unit', round(p.easy_pace_s / k), 'goal_pace_s_per_unit', round(p.goal_pace_s / k),
      'last_week', jsonb_build_object(
        'runs_planned', total, 'runs_done', got,
        'distance_planned', round(plan_mi * k, 1), 'distance_done', round(done_mi * k, 1),
        'runs', coalesce((select jsonb_agg(jsonb_build_object(
            'day', to_char(w.day, 'Dy'), 'kind', w.kind, 'planned', round(w.miles * k, 1),
            'done', w.done_at is not null, 'distance_done', round(w.done_mi * k, 1),
            'pace_s_per_unit', case when w.done_mi > 0 and w.done_s > 0 then round(w.done_s / (w.done_mi * k)) end) order by w.day)
          from public.race_plan_workouts w where w.plan_id = p.id and w.week = wk - 1 and w.kind not in ('strength', 'race')), '[]')),
      'week_before', jsonb_build_object('runs_planned', prev_total, 'runs_done', prev_got),
      'this_week_runs', coalesce((select jsonb_agg(jsonb_build_object(
            'day', to_char(w.day, 'Dy'), 'kind', w.kind, 'planned', round(w.miles * k, 1), 'done', w.done_at is not null) order by w.day)
          from public.race_plan_workouts w where w.plan_id = p.id and w.week = wk and w.kind <> 'strength'), '[]')
    ));
end;
$$;
revoke execute on function public.race_checkin_facts(uuid) from public, anon, authenticated;

-- What the person did with a check: a fix applied ('fix:<id>'), started
-- (with a red flag showing or not), or a check-in's Keep / Seen. Ease is
-- race_plan_ease_week.
create or replace function public.note_race_check(p_id bigint, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r public.race_checks;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into r from public.race_checks where id = p_id and user_id = me;
  if r.id is null then return; end if;
  if p_what like 'fix:%' then
    if left(substr(p_what, 5), 30) ~ '^[a-z_]+$' and not (substr(p_what, 5) = any (r.fixed)) then
      update public.race_checks set fixed = fixed || substr(p_what, 5) where id = p_id;
    end if;
  elsif p_what in ('started', 'started_red') and r.kind = 'start' then
    update public.race_checks
      set acted = p_what, acted_at = now(),
          plan_id = coalesce(plan_id, (select id from public.race_plans where user_id = me and status = 'active'))
      where id = p_id and acted is null;
  elsif p_what in ('keep', 'seen') and r.kind = 'weekly' then
    update public.race_checks set acted = p_what, acted_at = now() where id = p_id and acted is null;
  end if;
end;
$$;
revoke execute on function public.note_race_check(bigint, text) from public, anon;
grant execute on function public.note_race_check(bigint, text) to authenticated;

-- Ease this week (the check-in's button): the phone works the easier runs out
-- with the plan's own rules and sends them; only this week's runs that
-- aren't done or the race, and never longer than they were.
create or replace function public.race_plan_ease_week(p_check bigint, p_workouts jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  r public.race_checks;
  wk int;
  e jsonb;
  w public.race_plan_workouts;
  n int := 0;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into r from public.race_checks where id = p_check and user_id = me and kind = 'weekly';
  if r.id is null then raise exception 'That check-in isn''t yours.'; end if;
  if r.acted = 'ease' then return public.race_plan_state(); end if;
  wk := public.race_plan_week_now(r.plan_id);
  if jsonb_typeof(p_workouts) <> 'array' then raise exception 'No runs.'; end if;
  for e in select * from jsonb_array_elements(p_workouts) loop
    select * into w from public.race_plan_workouts where id = (e ->> 'id')::bigint and plan_id = r.plan_id;
    if w.id is null or w.week <> wk or w.done_at is not null or w.kind in ('race', 'strength') then continue; end if;
    if (e ->> 'kind') not in ('easy', 'long') then continue; end if;
    if coalesce((e ->> 'miles')::numeric, 999) > w.miles then continue; end if;
    update public.race_plan_workouts
      set kind = e ->> 'kind', title = left(e ->> 'title', 80), miles = greatest((e ->> 'miles')::numeric, 0),
          steps = coalesce(e -> 'steps', steps), target = coalesce(e -> 'target', target)
      where id = w.id;
    n := n + 1;
  end loop;
  update public.race_checks set acted = 'ease', acted_at = now() where id = p_check;
  return public.race_plan_state();
end;
$$;
revoke execute on function public.race_plan_ease_week(bigint, jsonb) from public, anon;
grant execute on function public.race_plan_ease_week(bigint, jsonb) to authenticated;

-- Admin → Overview → Fitness → AI plan check.
create or replace function public.admin_race_check_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '30 days';
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  return (
    with c as (
      select x.* from public.race_checks x
      where x.created_at > since and not public.is_test_account(x.user_id)
    ),
    f as (
      select c.id, c.fixed, e ->> 'code' as code, e ->> 'level' as level
      from c, jsonb_array_elements(c.flags) e where c.kind = 'start'
    )
    select jsonb_build_object(
      'config', (select to_jsonb(k) - 'id' from public.race_check_config k),
      'models', jsonb_build_array('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'),
      'checked', (select count(*) from c where kind = 'start'),
      'people', (select count(distinct user_id) from c where kind = 'start'),
      'answered', (select count(*) from c where kind = 'start' and ok),
      'flagged', (select count(*) from c where kind = 'start' and ok and tone = 'flags'),
      'red', (select count(*) from c where kind = 'start' and exists (select 1 from jsonb_array_elements(c.flags) e where e ->> 'level' = 'red')),
      'fixes', (select coalesce(sum(cardinality(fixed)), 0) from c where kind = 'start'),
      'started', (select count(*) from c where kind = 'start' and acted in ('started', 'started_red')),
      'started_red', (select count(*) from c where kind = 'start' and acted = 'started_red'),
      'failed', (select count(*) from c where not ok and coalesce(tone, '') <> 'ordinary'),
      'avg_ms', (select round(avg(ms)) from c where ok),
      'checkins', (select count(*) from c where kind = 'weekly' and tone in ('light', 'strong') and ok),
      'light', (select count(*) from c where kind = 'weekly' and tone = 'light' and ok),
      'strong', (select count(*) from c where kind = 'weekly' and tone = 'strong' and ok),
      'eased', (select count(*) from c where kind = 'weekly' and acted = 'ease'),
      'kept', (select count(*) from c where kind = 'weekly' and acted = 'keep'),
      'cost_usd', (select round(coalesce(sum(
          in_tok * case model when 'claude-opus-5-5' then 4.0 when 'claude-sonnet-5-5' then 2.0 else 0.10 end
        + out_tok * case model when 'claude-opus-5-5' then 20.0 when 'claude-sonnet-5-5' then 10.0 else 0.50 end), 0) / 1000000.0, 4) from c),
      'by_code', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'level', level, 'n', n, 'fixed', fx) order by n desc)
          from (select code, max(level) as level, count(*) as n, count(*) filter (where cardinality(fixed) > 0) as fx
                from f where level <> 'green' group by code) g), '[]'),
      'recent', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'tone', tone, 'model', model, 'ms', ms, 'flags', flags,
            'fixed', fixed, 'acted', acted, 'at', created_at) order by created_at desc)
          from (select * from c where ok and coalesce(tone, '') <> 'ordinary' order by created_at desc limit 8) r), '[]')
    )
  );
end;
$$;
revoke execute on function public.admin_race_check_overview() from public, anon;
grant execute on function public.admin_race_check_overview() to authenticated;

create or replace function public.admin_set_race_check(p_start boolean, p_weekly boolean, p_model text, p_per_day int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'not authorized';
  end if;
  if p_model is not null and p_model not in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5') then
    raise exception 'Unknown model.';
  end if;
  update public.race_check_config
    set start_on = coalesce(p_start, start_on), weekly_on = coalesce(p_weekly, weekly_on),
        model = coalesce(p_model, model), per_day = coalesce(least(greatest(p_per_day, 0), 100), per_day), updated_at = now()
    where id;
  return public.admin_race_check_overview();
end;
$$;
revoke execute on function public.admin_set_race_check(boolean, boolean, text, int) from public, anon;
grant execute on function public.admin_set_race_check(boolean, boolean, text, int) to authenticated;
