-- 0455: The Daily Sniff (Steve, Dec 2026: "Mock trivia as something that be a
-- daily game, but create it in a way that move to sponsor or global challenge
-- in the future"; "we will need to not replicate questions too frequently. May
-- need a question store ... populated with AI calls on a schedule"; "it should
-- be a prompt on the Yard ... once the turn is done, it goes away"; "I want to
-- build it now and have all users see it today"; the Sniff Quiz row of the
-- design canvas, Tq1-Tq11).
--
--   the day      10 multiple-choice questions, the same 10 for everyone on a
--                day (sniff_sets), easy to hard: Dogs 3, Fitness 3, Food 2,
--                World 1, Hound 1 (sniff_config.mix). 20 seconds on the first
--                down to 8 on the last (secs). A right answer is 100 plus up
--                to 100 for speed (what's left of its time), the 10th counts
--                double. One go a day: with the same 10 for everyone, a second
--                go would know the answers.
--   the server   times every question itself: a question is sent only when
--                it's asked (sniff_question), with its choices in an order of
--                its own for this person, never with the answer, and the
--                answer is judged against when it was sent (sniff_answer, a
--                grace of grace_ms for the network). Leaving mid-question
--                is out of time: there's no pause.
--   Move points  Sniff (two wrong answers taken away) per 1,500 cardio, Paws
--                (+5 s on one question) per 1,500 strength, 3 of each a day at
--                most; Bonus 5 (five more questions, added to the day's score)
--                at 5,000 Move points. Never sold.
--   Bones        25 daily play Bones for the day's first go (0414's, game
--                'sniff'), and perfect_bones (50) for all 10 right.
--   friends      what each friend picked (after you've played), who you passed
--                (a push), Wave, Dare; boards Today, Friends, This week (the
--                days added up) and All time (days played, then points: the
--                board that grows with showing up).
--   the store    sniff_questions: each with its answer, three wrong ones, a
--                fact, a source and a level. A question isn't used again for
--                reuse_days (365); if the approved ones run short, the least
--                recently used fill in, so a day is never empty. Every Sunday
--                the sniff-topup Edge Function asks Claude (Admin's model) for
--                topup_n new ones in the mix; near-copies of any already in
--                the store are dropped (pg_trgm), and they wait as drafts for
--                Admin → Publish → Quiz unless Admin turns auto-approve on. A
--                question players report as wrong can be voided: everyone who
--                answered it gets its 100.
--   the morning  a push ("Your paper's here") for people who've played more
--                than morning_after (10) days, at the hour they usually play,
--                only while today's is unread, and not after 7 unread in a row.
--   later        a set belongs to a day or to a challenge (sniff_sets.
--                challenge_id): a Global week, a club game or a sponsor's
--                tagged question are their own sets on the same engine.
--
-- Open to everyone (sniff_config.enabled, on), on every build that has it.
--
-- Run this once, after 0453, in the SQL Editor.

create extension if not exists pg_trgm with schema extensions;

create table if not exists public.sniff_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  secs int[] not null default '{20,18,16,15,14,12,11,10,9,8}',
  bonus_secs int[] not null default '{12,11,10,9,8}',
  base_pts int not null default 100 check (base_pts between 0 and 10000),
  speed_pts int not null default 100 check (speed_pts between 0 and 10000),
  last_mult int not null default 2 check (last_mult between 1 and 10),
  grace_ms int not null default 1500 check (grace_ms between 0 and 10000),
  sniff_per int not null default 1500 check (sniff_per > 0),
  paws_per int not null default 1500 check (paws_per > 0),
  paws_s int not null default 5 check (paws_s between 1 and 60),
  max_each int not null default 3 check (max_each between 0 and 20),
  bonus_at int not null default 5000 check (bonus_at > 0),
  perfect_bones int not null default 50 check (perfect_bones between 0 and 10000),
  reuse_days int not null default 365 check (reuse_days between 1 and 3650),
  mix jsonb not null default '{"dogs":3,"fitness":3,"food":2,"world":1,"hound":1}',
  pushes boolean not null default true,
  morning_push boolean not null default true,
  morning_after int not null default 10 check (morning_after between 0 and 1000),
  topup_on boolean not null default true,
  topup_n int not null default 105 check (topup_n between 0 and 400),
  auto_approve boolean not null default false,
  model text not null default 'claude-haiku-5-5' check (model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  updated_at timestamptz not null default now()
);
insert into public.sniff_config (id) values (true) on conflict (id) do nothing;
alter table public.sniff_config enable row level security;
revoke all on public.sniff_config from anon, authenticated;

create or replace function public.sniff_norm(p text)
returns text
language sql
immutable
as $$
  select trim(regexp_replace(regexp_replace(lower(coalesce(p, '')), '[^a-z0-9 ]', '', 'g'), '\s+', ' ', 'g'));
$$;
revoke execute on function public.sniff_norm(text) from public, anon, authenticated;

create table if not exists public.sniff_questions (
  id bigint generated always as identity primary key,
  cat text not null check (cat in ('dogs', 'fitness', 'food', 'world', 'hound')),
  level int not null default 2 check (level between 1 and 3),
  question text not null check (length(question) between 8 and 220),
  answer text not null check (length(answer) between 1 and 60),
  wrong text[] not null check (array_length(wrong, 1) = 3),
  fact text not null default '' check (length(fact) <= 320),
  source text not null default '' check (length(source) <= 120),
  status text not null default 'draft' check (status in ('draft', 'approved', 'rejected', 'void')),
  origin text not null default 'seed' check (origin in ('seed', 'ai', 'admin')),
  unsure boolean not null default false,
  norm text generated always as (public.sniff_norm(question)) stored,
  created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  last_used date,
  uses int not null default 0
);
create unique index if not exists sniff_questions_norm on public.sniff_questions (norm);
create index if not exists sniff_questions_pick on public.sniff_questions (status, cat, last_used);
create index if not exists sniff_questions_trgm on public.sniff_questions using gin (norm extensions.gin_trgm_ops);
alter table public.sniff_questions enable row level security;
revoke all on public.sniff_questions from anon, authenticated;

-- A set: the day's 10 (kind 'daily'), or its Bonus 5. A set for a challenge
-- (a Global week, a club game) carries its challenge_id; the daily ones don't.
create table if not exists public.sniff_sets (
  id bigint generated always as identity primary key,
  day date not null,
  kind text not null check (kind in ('daily', 'bonus')),
  challenge_id uuid references public.challenges (id) on delete cascade,
  qids bigint[] not null,
  made text not null default 'auto' check (made in ('auto', 'admin')),
  created_at timestamptz not null default now()
);
create unique index if not exists sniff_sets_day on public.sniff_sets (day, kind) where challenge_id is null;
alter table public.sniff_sets enable row level security;
revoke all on public.sniff_sets from anon, authenticated;

create table if not exists public.sniff_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  set_id bigint not null references public.sniff_sets (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('daily', 'bonus')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  -- The question being asked (0-based) and when it was sent.
  idx int not null default 0,
  shown_at timestamptz,
  -- Each question's choices for this person: display position → option
  -- (0 the answer, 1-3 the wrong ones).
  orders jsonb not null default '{}'::jsonb,
  -- Sniff and Paws by question: {"3": {"sniff": [1, 2]}, "5": {"paws": true}}.
  perks jsonb not null default '{}'::jsonb,
  score int not null default 0,
  right_n int not null default 0,
  fast_n int not null default 0,
  sniffs int not null default 0,
  paws int not null default 0,
  perfect_bones int not null default 0,
  from_where text,
  unique (user_id, set_id)
);
create index if not exists sniff_runs_day on public.sniff_runs (day, kind, score desc);
create index if not exists sniff_runs_user on public.sniff_runs (user_id, day);
alter table public.sniff_runs enable row level security;
revoke all on public.sniff_runs from anon, authenticated;

create table if not exists public.sniff_answers (
  run_id bigint not null references public.sniff_runs (id) on delete cascade,
  idx int not null,
  question_id bigint not null references public.sniff_questions (id) on delete cascade,
  shown_at timestamptz not null,
  answered_at timestamptz not null default now(),
  -- The option picked (0 the answer), null when time ran out.
  choice int check (choice is null or choice between 0 and 3),
  correct boolean not null default false,
  ms int,
  points int not null default 0,
  primary key (run_id, idx)
);
create index if not exists sniff_answers_q on public.sniff_answers (question_id);
alter table public.sniff_answers enable row level security;
revoke all on public.sniff_answers from anon, authenticated;

create table if not exists public.sniff_reports (
  question_id bigint not null references public.sniff_questions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null default '' check (length(reason) <= 200),
  created_at timestamptz not null default now(),
  handled text check (handled is null or handled in ('kept', 'voided', 'fixed')),
  primary key (question_id, user_id)
);
alter table public.sniff_reports enable row level security;
revoke all on public.sniff_reports from anon, authenticated;

create table if not exists public.sniff_nudges (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('wave', 'dare')),
  created_at timestamptz not null default now(),
  primary key (from_id, to_id, day, kind)
);
alter table public.sniff_nudges enable row level security;
revoke all on public.sniff_nudges from anon, authenticated;

-- Each AI top-up, for Admin.
create table if not exists public.sniff_topups (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  model text,
  asked int not null default 0,
  added int not null default 0,
  dropped int not null default 0,
  ok boolean not null default false,
  note text,
  in_tok int not null default 0,
  out_tok int not null default 0
);
alter table public.sniff_topups enable row level security;
revoke all on public.sniff_topups from anon, authenticated;

-- The Daily Sniff's pushes join the Move board's (one a kind a person a day).
alter table public.daily_push_log drop constraint if exists daily_push_log_kind_check;
alter table public.daily_push_log add constraint daily_push_log_kind_check check (kind in (
  'passed', 'morning', 'trail', 'ghost', 'bone_pass', 'bone_wave', 'bone_ask', 'bone_dare', 'bone_gift',
  'rivalry_lead', 'rivalry_day', 'rivalry_final', 'extended_month', 'extended_finish',
  'pair_turn', 'pair_risk', 'league_line', 'league_result', 'pup_pass', 'pup_wave', 'pup_dare',
  'year_recap', 'sniff_pass', 'sniff_wave', 'sniff_dare', 'sniff_morning'));

-- ── Sets ──

-- The day's set (or its Bonus 5), made the first time it's asked for: the
-- mix's questions from the approved ones not used for reuse_days, easy to
-- hard; short of those, the least recently used approved ones fill in.
create or replace function public.sniff_make_set(p_day date, p_kind text)
returns public.sniff_sets
language plpgsql
security definer set search_path = public
as $$
declare
  c public.sniff_config;
  s public.sniff_sets;
  picked bigint[] := '{}';
  v_cat text;
  n int;
  need int;
  extra bigint[];
  ordered bigint[];
begin
  select * into s from public.sniff_sets x where x.day = p_day and x.kind = p_kind and x.challenge_id is null;
  if s.id is not null then
    return s;
  end if;
  perform pg_advisory_xact_lock(hashtext('sniff_set:' || p_day::text || ':' || p_kind));
  select * into s from public.sniff_sets x where x.day = p_day and x.kind = p_kind and x.challenge_id is null;
  if s.id is not null then
    return s;
  end if;
  select * into c from public.sniff_config where id;
  if p_kind = 'daily' then
    for v_cat, n in select k, (v #>> '{}')::int from jsonb_each(c.mix) as e(k, v) loop
      select coalesce(array_agg(q.id), '{}') into extra from (
        select q.id from public.sniff_questions q
        where q.status = 'approved' and q.cat = v_cat and not (q.id = any (picked))
          and (q.last_used is null or q.last_used < p_day - c.reuse_days)
        order by random() limit greatest(n, 0)) q;
      picked := picked || extra;
    end loop;
    need := 10;
  else
    select coalesce(array_agg(q.id), '{}') into extra from (
      select q.id from public.sniff_questions q
      where q.status = 'approved' and q.level >= 2
        and (q.last_used is null or q.last_used < p_day - c.reuse_days)
        and not exists (select 1 from public.sniff_sets x where x.day = p_day and q.id = any (x.qids))
      order by random() limit 5) q;
    picked := extra;
    need := 5;
  end if;
  -- Short of unused ones: the least recently used approved ones.
  if coalesce(array_length(picked, 1), 0) < need then
    select coalesce(array_agg(q.id), '{}') into extra from (
      select q.id from public.sniff_questions q
      where q.status = 'approved' and not (q.id = any (picked))
        and not exists (select 1 from public.sniff_sets x where x.day = p_day and q.id = any (x.qids))
      order by q.last_used nulls first, random() limit need - coalesce(array_length(picked, 1), 0)) q;
    picked := picked || extra;
  end if;
  if coalesce(array_length(picked, 1), 0) = 0 then
    raise exception 'The Daily Sniff has no questions yet.';
  end if;
  -- Easy to hard; the Hound question never last.
  select array_agg(q.id order by q.level + case when q.cat = 'hound' then -0.5 else 0 end, random()) into ordered
    from public.sniff_questions q where q.id = any (picked);
  insert into public.sniff_sets (day, kind, qids) values (p_day, p_kind, ordered) returning * into s;
  update public.sniff_questions set last_used = p_day, uses = uses + 1 where id = any (ordered);
  return s;
end;
$$;
revoke execute on function public.sniff_make_set(date, text) from public, anon, authenticated;

-- Sets a week ahead, so Admin can see and change them (pg_cron, daily).
create or replace function public.sniff_make_ahead()
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  d date;
begin
  for d in select generate_series(current_date - 1, current_date + 7, interval '1 day')::date loop
    begin
      perform public.sniff_make_set(d, 'daily');
    exception when others then
      null;
    end;
  end loop;
end;
$$;
revoke execute on function public.sniff_make_ahead() from public, anon, authenticated;

-- ── Pieces ──

create or replace function public.sniff_open()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.enabled from public.sniff_config c where c.id), false)
      or coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;
revoke execute on function public.sniff_open() from public, anon, authenticated;

-- A question's seconds in a set.
create or replace function public.sniff_secs(p_kind text, p_idx int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select coalesce(case when p_kind = 'bonus' then c.bonus_secs[p_idx + 1] else c.secs[p_idx + 1] end, 10)
  from public.sniff_config c where c.id;
$$;
revoke execute on function public.sniff_secs(text, int) from public, anon, authenticated;

-- Sniff and Paws earned today, and what's left after the day's runs; the
-- Bonus 5's Move points.
create or replace function public.sniff_perks(p_user uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.sniff_config;
  pts jsonb := public.bone_points(p_user, p_day);
  s_earned int;
  p_earned int;
  s_used int;
  p_used int;
  allp int := coalesce((pts ->> 'all')::int, 0);
begin
  select * into c from public.sniff_config where id;
  s_earned := least(c.max_each, coalesce((pts ->> 'cardio')::int, 0) / c.sniff_per);
  p_earned := least(c.max_each, coalesce((pts ->> 'strength')::int, 0) / c.paws_per);
  select coalesce(sum(r.sniffs), 0), coalesce(sum(r.paws), 0) into s_used, p_used
    from public.sniff_runs r where r.user_id = p_user and r.day = p_day;
  return jsonb_build_object(
    'sniff', greatest(0, s_earned - s_used), 'paws', greatest(0, p_earned - p_used),
    'sniff_need', case when s_earned < c.max_each then c.sniff_per * (coalesce((pts ->> 'cardio')::int, 0) / c.sniff_per + 1) - coalesce((pts ->> 'cardio')::int, 0) end,
    'paws_need', case when p_earned < c.max_each then c.paws_per * (coalesce((pts ->> 'strength')::int, 0) / c.paws_per + 1) - coalesce((pts ->> 'strength')::int, 0) end,
    'bonus', allp >= c.bonus_at,
    'bonus_need', greatest(0, c.bonus_at - allp),
    'points', allp);
end;
$$;
revoke execute on function public.sniff_perks(uuid, date) from public, anon, authenticated;

-- A person's day: the day's runs added up (the 10 and the Bonus 5).
create or replace function public.sniff_day_scores(p_day date)
returns table (user_id uuid, score int, right_n int, place int)
language sql
stable
security definer set search_path = public
as $$
  select d.user_id, d.score, d.right_n, (row_number() over (order by d.score desc, d.right_n desc, d.first_at, d.user_id))::int
  from (select r.user_id, sum(r.score)::int as score, sum(r.right_n)::int as right_n, min(r.finished_at) as first_at
        from public.sniff_runs r
        where r.day = p_day and r.finished_at is not null and not public.is_test_account(r.user_id)
          and exists (select 1 from public.sniff_runs d where d.user_id = r.user_id and d.day = p_day and d.kind = 'daily' and d.finished_at is not null)
        group by r.user_id) d;
$$;
revoke execute on function public.sniff_day_scores(date) from public, anon, authenticated;

-- Days played in a row, up to p_day (yesterday's keeps it until today's is played).
create or replace function public.sniff_streak(p_user uuid, p_day date)
returns int
language plpgsql
stable
security definer set search_path = public
as $$
declare
  d date := p_day;
  n int := 0;
begin
  if not exists (select 1 from public.sniff_runs r where r.user_id = p_user and r.day = d and r.kind = 'daily' and r.finished_at is not null) then
    d := d - 1;
  end if;
  while exists (select 1 from public.sniff_runs r where r.user_id = p_user and r.day = d and r.kind = 'daily' and r.finished_at is not null) loop
    n := n + 1;
    d := d - 1;
  end loop;
  return n;
end;
$$;
revoke execute on function public.sniff_streak(uuid, date) from public, anon, authenticated;

create or replace function public.sniff_run_of(p_run bigint)
returns public.sniff_runs
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs;
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into r from public.sniff_runs where id = p_run for update;
  if r.id is null or r.user_id <> auth.uid() then
    raise exception 'That paper isn''t yours.';
  end if;
  return r;
end;
$$;
revoke execute on function public.sniff_run_of(bigint) from public, anon, authenticated;

-- Out of time on the question being asked: it scores 0 and the next is up.
-- Loops over every question whose time ran out while no one was looking.
create or replace function public.sniff_expire(p_run bigint)
returns public.sniff_runs
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs;
  s public.sniff_sets;
  c public.sniff_config;
  lim int;
begin
  select * into c from public.sniff_config where id;
  loop
    select * into r from public.sniff_runs where id = p_run;
    select * into s from public.sniff_sets where id = r.set_id;
    exit when r.finished_at is not null or r.shown_at is null or r.idx >= array_length(s.qids, 1);
    lim := public.sniff_secs(r.kind, r.idx) * 1000
      + case when (r.perks -> r.idx::text ->> 'paws')::boolean then c.paws_s * 1000 else 0 end + c.grace_ms;
    exit when now() < r.shown_at + make_interval(secs => lim / 1000.0);
    insert into public.sniff_answers (run_id, idx, question_id, shown_at, choice, correct, ms, points)
      values (r.id, r.idx, s.qids[r.idx + 1], r.shown_at, null, false, null, 0)
      on conflict do nothing;
    update public.sniff_runs set idx = idx + 1, shown_at = null where id = r.id;
  end loop;
  return r;
end;
$$;
revoke execute on function public.sniff_expire(bigint) from public, anon, authenticated;

-- The question being asked: sent now if it hasn't been (its clock starts),
-- its choices in this person's order, never the answer. Null once all are
-- answered.
create or replace function public.sniff_serve(p_run bigint)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs := public.sniff_expire(p_run);
  s public.sniff_sets;
  q public.sniff_questions;
  c public.sniff_config;
  ord int[];
  opts text[];
  secs int;
  extra int := 0;
begin
  select * into c from public.sniff_config where id;
  select * into s from public.sniff_sets where id = r.set_id;
  if r.finished_at is not null or r.idx >= array_length(s.qids, 1) then
    return null;
  end if;
  select * into q from public.sniff_questions where id = s.qids[r.idx + 1];
  if r.orders ? r.idx::text then
    select array_agg(x::int order by n) into ord from jsonb_array_elements_text(r.orders -> r.idx::text) with ordinality as e(x, n);
  else
    select array_agg(v order by random()) into ord from unnest(array[0, 1, 2, 3]) v;
  end if;
  if r.shown_at is null then
    update public.sniff_runs set shown_at = now(), orders = orders || jsonb_build_object(r.idx::text, to_jsonb(ord))
      where id = r.id returning * into r;
  end if;
  opts := array[q.answer] || q.wrong;
  secs := public.sniff_secs(r.kind, r.idx);
  if (r.perks -> r.idx::text ->> 'paws')::boolean then
    extra := c.paws_s;
  end if;
  return jsonb_build_object(
    'idx', r.idx, 'n', array_length(s.qids, 1), 'kind', r.kind,
    'question', q.question, 'cat', q.cat,
    'choices', (select jsonb_agg(opts[o + 1] order by i) from unnest(ord) with ordinality as u(o, i)),
    'secs', secs, 'extra', extra,
    'left_ms', greatest(0, round((secs + extra) * 1000 - extract(epoch from (now() - r.shown_at)) * 1000))::int,
    'double', r.kind = 'daily' and r.idx = array_length(s.qids, 1) - 1,
    'gone', coalesce(r.perks -> r.idx::text -> 'sniff', '[]'::jsonb),
    'paws', extra > 0,
    'score', r.score);
end;
$$;
revoke execute on function public.sniff_serve(bigint) from public, anon, authenticated;

-- ── For the app ──

create or replace function public.sniff_state(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.sniff_config;
  s public.sniff_sets;
  d public.sniff_runs;
  b public.sniff_runs;
  perks jsonb;
begin
  select * into c from public.sniff_config where id;
  if not public.sniff_open() then
    return jsonb_build_object('enabled', false);
  end if;
  begin
    s := public.sniff_make_set(p_day, 'daily');
  exception when others then
    return jsonb_build_object('enabled', false, 'empty', true);
  end;
  -- A paper left open (Hound closed mid-question) runs out its clock.
  for d in select * from public.sniff_runs r where r.user_id = me and r.finished_at is null loop
    perform public.sniff_expire(d.id);
  end loop;
  perform public.sniff_close_stale(me);
  select * into d from public.sniff_runs r where r.user_id = me and r.set_id = s.id;
  select * into b from public.sniff_runs r where r.user_id = me and r.day = p_day and r.kind = 'bonus';
  perks := public.sniff_perks(me, p_day);
  return jsonb_build_object(
    'enabled', true,
    'day', p_day,
    'cats', (select jsonb_object_agg(x.cat, x.n) from (select q.cat, count(*)::int as n from public.sniff_questions q where q.id = any (s.qids) group by q.cat) x),
    'n', array_length(s.qids, 1),
    'secs', to_jsonb(c.secs[1:array_length(s.qids, 1)]),
    'rules', jsonb_build_object('base', c.base_pts, 'speed', c.speed_pts, 'last_mult', c.last_mult, 'paws_s', c.paws_s,
      'sniff_per', c.sniff_per, 'paws_per', c.paws_per, 'bonus_at', c.bonus_at, 'perfect_bones', c.perfect_bones,
      'daily_bones', (select x.sniff_bones from public.daily_play_config x where x.id)),
    'run', case when d.id is not null then jsonb_build_object('id', d.id, 'done', d.finished_at is not null, 'idx', d.idx,
      'score', d.score, 'right', d.right_n, 'fast', d.fast_n) end,
    'read', d.finished_at is not null,
    'bonus_run', case when b.id is not null then jsonb_build_object('id', b.id, 'done', b.finished_at is not null, 'idx', b.idx,
      'score', b.score, 'right', b.right_n) end,
    'perks', perks,
    'streak', public.sniff_streak(me, p_day),
    'days', (select count(*)::int from public.sniff_runs r where r.user_id = me and r.kind = 'daily' and r.finished_at is not null),
    'my_score', (select x.score from public.sniff_day_scores(p_day) x where x.user_id = me),
    'my_place', (select x.place from public.sniff_day_scores(p_day) x where x.user_id = me),
    'players', (select count(*)::int from public.sniff_day_scores(p_day)),
    -- You and your friends today: who played and their scores (never their
    -- answers before you've played).
    'friends', coalesce((
      select jsonb_agg(f.j order by f.score desc nulls last, f.name)
      from (
        select public.bone_who(u.id, me) || jsonb_build_object('score', x.score, 'right', x.right_n,
                 'played', x.score is not null) as j, x.score, public.bone_name(u.id) as name
        from (select me as id union select fid from public.bone_friend_ids(me) fid) u
        left join lateral (select y.score, y.right_n from public.sniff_day_scores(p_day) y where y.user_id = u.id) x on true
        where u.id = me or not public.is_test_account(u.id)
      ) f), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('score', x.score, 'right', x.right_n, 'place', x.place)
                       order by x.place)
                     from public.sniff_day_scores(p_day) x where x.place <= 10), '[]'::jsonb));
end;
$$;
revoke execute on function public.sniff_state(date) from public, anon;
grant execute on function public.sniff_state(date) to authenticated;

-- Papers left open over 2 hours, or from an earlier day, run out and close.
create or replace function public.sniff_close_stale(p_user uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  x record;
  s public.sniff_sets;
  i int;
begin
  for x in select r.* from public.sniff_runs r
           where r.user_id = p_user and r.finished_at is null and r.started_at < now() - interval '2 hours' loop
    select * into s from public.sniff_sets where id = x.set_id;
    for i in x.idx .. array_length(s.qids, 1) - 1 loop
      insert into public.sniff_answers (run_id, idx, question_id, shown_at, choice, correct, ms, points)
        values (x.id, i, s.qids[i + 1], coalesce(x.shown_at, now()), null, false, null, 0)
        on conflict do nothing;
    end loop;
    update public.sniff_runs set idx = array_length(s.qids, 1), shown_at = null, finished_at = now() where id = x.id;
  end loop;
end;
$$;
revoke execute on function public.sniff_close_stale(uuid) from public, anon, authenticated;

-- Open today's paper ('daily') or the Bonus 5 ('bonus'): its first question
-- (or the one it was on). One go each a day.
create or replace function public.sniff_start(p_day date, p_kind text, p_from text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  s public.sniff_sets;
  r public.sniff_runs;
begin
  if not public.sniff_open() then
    raise exception 'The Daily Sniff isn''t out yet.';
  end if;
  if p_kind is null or p_kind not in ('daily', 'bonus') then
    raise exception 'Pick today''s paper or the Bonus 5.';
  end if;
  if p_kind = 'bonus' then
    if not exists (select 1 from public.sniff_runs d where d.user_id = me and d.day = p_day and d.kind = 'daily' and d.finished_at is not null) then
      raise exception 'Read today''s paper first.';
    end if;
    if not (public.sniff_perks(me, p_day) ->> 'bonus')::boolean
       and not exists (select 1 from public.sniff_runs x where x.user_id = me and x.day = p_day and x.kind = 'bonus') then
      raise exception 'The Bonus 5 opens at % Move points today.', (select to_char(c.bonus_at, 'FM999,999') from public.sniff_config c where c.id);
    end if;
  end if;
  s := public.sniff_make_set(p_day, p_kind);
  select * into r from public.sniff_runs x where x.user_id = me and x.set_id = s.id;
  if r.id is null then
    insert into public.sniff_runs (user_id, set_id, day, kind, from_where)
      values (me, s.id, p_day, p_kind, left(p_from, 20))
      returning * into r;
  elsif r.finished_at is not null then
    raise exception 'You''ve read today''s paper. A new one comes tomorrow.';
  end if;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'question', public.sniff_serve(r.id));
end;
$$;
revoke execute on function public.sniff_start(date, text, text) from public, anon;
grant execute on function public.sniff_start(date, text, text) to authenticated;

-- The question being asked now (after Hound comes back, say). Null: done.
create or replace function public.sniff_question(p_run bigint)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs := public.sniff_run_of(p_run);
begin
  return public.sniff_serve(r.id);
end;
$$;
revoke execute on function public.sniff_question(bigint) from public, anon;
grant execute on function public.sniff_question(bigint) to authenticated;

-- Sniff (two wrong answers gone) or Paws (+paws_s seconds) on the question
-- being asked; once each a question.
create or replace function public.sniff_use(p_run bigint, p_idx int, p_perk text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs := public.sniff_run_of(p_run);
  left_ jsonb;
  ord int[];
  gone int[];
begin
  r := public.sniff_expire(r.id);
  if r.finished_at is not null or r.idx <> p_idx or r.shown_at is null then
    raise exception 'That question is over.';
  end if;
  if p_perk not in ('sniff', 'paws') then
    raise exception 'Sniff or Paws.';
  end if;
  if r.perks -> p_idx::text ? p_perk then
    raise exception 'Already used on this one.';
  end if;
  left_ := public.sniff_perks(r.user_id, r.day);
  if (left_ ->> p_perk)::int <= 0 then
    raise exception 'None left today. Move points earn more.';
  end if;
  if p_perk = 'sniff' then
    select array_agg(x::int order by n) into ord from jsonb_array_elements_text(r.orders -> p_idx::text) with ordinality as e(x, n);
    -- Two of the wrong ones, by display position (0-3).
    select array_agg(i - 1) into gone from (
      select i from unnest(ord) with ordinality as u(o, i) where o <> 0 order by md5(r.id::text || ':' || p_idx || ':' || i) limit 2) z;
    update public.sniff_runs set sniffs = sniffs + 1,
      perks = perks || jsonb_build_object(p_idx::text, coalesce(perks -> p_idx::text, '{}'::jsonb) || jsonb_build_object('sniff', to_jsonb(gone)))
      where id = r.id;
  else
    update public.sniff_runs set paws = paws + 1,
      perks = perks || jsonb_build_object(p_idx::text, coalesce(perks -> p_idx::text, '{}'::jsonb) || jsonb_build_object('paws', true))
      where id = r.id;
  end if;
  return public.sniff_serve(r.id);
end;
$$;
revoke execute on function public.sniff_use(bigint, int, text) from public, anon;
grant execute on function public.sniff_use(bigint, int, text) to authenticated;

-- An answer (a display position 0-3; null: out of time). Judged against when
-- the question was sent. Gives what was right, the points, how Hound
-- answered and the fact.
create or replace function public.sniff_answer(p_run bigint, p_idx int, p_pick int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs := public.sniff_run_of(p_run);
  c public.sniff_config;
  s public.sniff_sets;
  q public.sniff_questions;
  ord int[];
  allowed_ms int;
  elapsed int;
  opt int;
  ok boolean := false;
  pts int := 0;
  fast boolean := false;
  n int;
  late boolean := false;
begin
  select * into c from public.sniff_config where id;
  select * into s from public.sniff_sets where id = r.set_id;
  n := array_length(s.qids, 1);
  if r.finished_at is not null or r.idx <> p_idx or r.shown_at is null then
    -- Answered already, or its time ran out: say what happened to it.
    if exists (select 1 from public.sniff_answers a where a.run_id = r.id and a.idx = p_idx) then
      late := true;
    else
      raise exception 'That question isn''t being asked.';
    end if;
  end if;
  select * into q from public.sniff_questions where id = s.qids[p_idx + 1];
  select array_agg(x::int order by k) into ord from jsonb_array_elements_text(r.orders -> p_idx::text) with ordinality as e(x, k);
  if not late then
    allowed_ms := public.sniff_secs(r.kind, p_idx) * 1000
      + case when (r.perks -> p_idx::text ->> 'paws')::boolean then c.paws_s * 1000 else 0 end;
    elapsed := round(extract(epoch from (now() - r.shown_at)) * 1000)::int;
    if p_pick between 0 and 3 and elapsed <= allowed_ms + c.grace_ms then
      opt := ord[p_pick + 1];
      ok := opt = 0;
    end if;
    if ok then
      pts := c.base_pts + round(c.speed_pts * greatest(0, allowed_ms - elapsed)::numeric / allowed_ms)::int;
      if r.kind = 'daily' and p_idx = n - 1 then
        pts := pts * c.last_mult;
      end if;
      fast := elapsed <= allowed_ms / 2;
    end if;
    insert into public.sniff_answers (run_id, idx, question_id, shown_at, choice, correct, ms, points)
      values (r.id, p_idx, q.id, r.shown_at, opt, ok, least(elapsed, 600000), pts);
    update public.sniff_runs set idx = idx + 1, shown_at = null, score = score + pts,
      right_n = right_n + case when ok then 1 else 0 end, fast_n = fast_n + case when fast then 1 else 0 end
      where id = r.id returning * into r;
  else
    select a.choice, a.correct, a.points, a.ms into opt, ok, pts, elapsed from public.sniff_answers a where a.run_id = r.id and a.idx = p_idx;
  end if;
  return jsonb_build_object(
    'idx', p_idx, 'correct', ok, 'points', pts, 'ms', elapsed, 'fast', fast, 'late', late or opt is null,
    'right_pick', (select i - 1 from unnest(ord) with ordinality as u(o, i) where o = 0),
    'your_pick', case when opt is not null then (select i - 1 from unnest(ord) with ordinality as u(o, i) where o = opt) end,
    'score', r.score, 'next', r.idx < n, 'n', n,
    'fact', q.fact, 'source', q.source, 'question_id', q.id,
    -- How everyone answered this question, by this person's display order.
    'pct', (with t as (
              select a.choice from public.sniff_answers a join public.sniff_runs x on x.id = a.run_id
              where a.question_id = q.id and not public.is_test_account(x.user_id))
            select jsonb_agg(coalesce(round(100.0 * (select count(*) from t where t.choice = o) / nullif((select count(*) from t), 0))::int, 0) order by i)
            from unnest(ord) with ordinality as u(o, i)),
    -- Friends who've answered it, and whether they got it.
    'friends', coalesce((select jsonb_agg(public.bone_who(x.user_id, r.user_id) || jsonb_build_object('right', a.correct,
                   'pick', case when a.choice is not null then (select i - 1 from unnest(ord) with ordinality as u(o, i) where o = a.choice) end))
                 from public.sniff_answers a join public.sniff_runs x on x.id = a.run_id
                 where a.question_id = q.id and x.user_id <> r.user_id and public.board_are_friends(x.user_id, r.user_id)
                   and x.day between r.day - 1 and r.day + 1), '[]'::jsonb));
end;
$$;
revoke execute on function public.sniff_answer(bigint, int, int) from public, anon;
grant execute on function public.sniff_answer(bigint, int, int) to authenticated;

-- The end of a paper: the score, your day and place, friends you passed
-- (each told, once a day), the friend just ahead, a perfect 10's Bones, the
-- streak.
create or replace function public.sniff_finish(p_run bigint)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.sniff_runs := public.sniff_run_of(p_run);
  c public.sniff_config;
  s public.sniff_sets;
  n int;
  prev int;
  mine int;
  v_passed jsonb := '[]'::jsonb;
  v_ahead jsonb;
  bones int := 0;
  f record;
begin
  select * into c from public.sniff_config where id;
  select * into s from public.sniff_sets where id = r.set_id;
  n := array_length(s.qids, 1);
  r := public.sniff_expire(r.id);
  if r.finished_at is null then
    if r.idx < n then
      raise exception 'There are questions left.';
    end if;
    prev := (select x.score from public.sniff_day_scores(r.day) x where x.user_id = r.user_id);
    if r.kind = 'daily' and r.right_n = n and c.perfect_bones > 0
       and not exists (select 1 from public.sniff_runs o where o.user_id = r.user_id and o.perfect_bones > 0 and o.day = r.day) then
      bones := c.perfect_bones;
      update public.profiles set bones_balance = bones_balance + bones where id = r.user_id;
      insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
        values (r.user_id, 'daily_play', 0, 0, bones);
    end if;
    update public.sniff_runs set finished_at = now(), perfect_bones = bones where id = r.id returning * into r;
    mine := (select x.score from public.sniff_day_scores(r.day) x where x.user_id = r.user_id);
    for f in
      select fid, x.score from public.bone_friend_ids(r.user_id) fid
      join lateral (select y.score from public.sniff_day_scores(r.day) y where y.user_id = fid) x on true
      where not public.is_test_account(fid) and x.score > 0 and x.score < mine and (prev is null or prev <= x.score)
      order by x.score desc
    loop
      v_passed := v_passed || jsonb_build_array(jsonb_build_object('user_id', f.fid, 'name', public.bone_name(f.fid), 'score', f.score));
      if c.pushes then
        perform public.board_push(f.fid, 'sniff_pass', public.golf_name(r.user_id) || ' passed you on The Daily Sniff',
          to_char(mine, 'FM999,999,990') || ' on today''s paper.', jsonb_build_object('type', 'daily_sniff'));
      end if;
    end loop;
  else
    mine := (select x.score from public.sniff_day_scores(r.day) x where x.user_id = r.user_id);
    bones := r.perfect_bones;
  end if;
  select jsonb_build_object('user_id', fid, 'name', public.bone_name(fid), 'score', x.score)
    into v_ahead
    from public.bone_friend_ids(r.user_id) fid
    join lateral (select y.score from public.sniff_day_scores(r.day) y where y.user_id = fid) x on true
    where not public.is_test_account(fid) and x.score > coalesce(mine, -1)
    order by x.score
    limit 1;
  return jsonb_build_object(
    'kind', r.kind, 'score', r.score, 'right', r.right_n, 'fast', r.fast_n, 'n', n,
    'day_score', mine,
    'place', (select x.place from public.sniff_day_scores(r.day) x where x.user_id = r.user_id),
    'players', (select count(*)::int from public.sniff_day_scores(r.day)),
    'passed', v_passed, 'ahead', v_ahead, 'perfect_bones', bones,
    'streak', public.sniff_streak(r.user_id, r.day),
    'perks', public.sniff_perks(r.user_id, r.day));
end;
$$;
revoke execute on function public.sniff_finish(bigint) from public, anon;
grant execute on function public.sniff_finish(bigint) to authenticated;

-- The day's questions with what you picked, the answer, the fact and how
-- your friends answered: only once you've read today's paper.
create or replace function public.sniff_review(p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
begin
  if not exists (select 1 from public.sniff_runs r where r.user_id = me and r.day = p_day and r.kind = 'daily' and r.finished_at is not null) then
    raise exception 'Read today''s paper first.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'kind', r.kind, 'idx', a.idx, 'question_id', q.id, 'question', q.question, 'cat', q.cat,
      'answer', q.answer, 'yours', case when a.choice is null then null when a.choice = 0 then q.answer else q.wrong[a.choice] end,
      'correct', a.correct, 'points', a.points, 'ms', a.ms, 'fact', q.fact, 'source', q.source, 'void', q.status = 'void',
      'reported', exists (select 1 from public.sniff_reports x where x.question_id = q.id and x.user_id = me),
      'everyone', (select round(100.0 * count(*) filter (where b.correct) / nullif(count(*), 0))::int
                   from public.sniff_answers b join public.sniff_runs y on y.id = b.run_id
                   where b.question_id = q.id and not public.is_test_account(y.user_id)),
      'friends', coalesce((select jsonb_agg(public.bone_who(y.user_id, me) || jsonb_build_object('right', b.correct,
                     'said', case when b.choice is null then null when b.choice = 0 then q.answer else q.wrong[b.choice] end))
                   from public.sniff_answers b join public.sniff_runs y on y.id = b.run_id
                   where b.question_id = q.id and y.user_id <> me and public.board_are_friends(y.user_id, me)), '[]'::jsonb))
      order by r.kind desc, a.idx)
    from public.sniff_runs r
    join public.sniff_answers a on a.run_id = r.id
    join public.sniff_questions q on q.id = a.question_id
    where r.user_id = me and r.day = p_day and r.finished_at is not null), '[]'::jsonb);
end;
$$;
revoke execute on function public.sniff_review(date) from public, anon;
grant execute on function public.sniff_review(date) to authenticated;

-- The boards: today (everyone, or you and your friends), this week (Monday
-- to Sunday, the days added up) and all time (days played, then points).
create or replace function public.sniff_board(p_day date, p_tab text default 'today')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  wk date := p_day - ((extract(isodow from p_day)::int) - 1);
  v_rows jsonb;
  v_me jsonb;
  v_count int;
begin
  if p_tab is null or p_tab not in ('today', 'friends', 'week', 'alltime') then
    raise exception 'Pick Today, Friends, This week or All time.';
  end if;
  with runs as (
    select r.user_id, r.day, r.score, r.right_n from public.sniff_runs r
    where r.finished_at is not null and not public.is_test_account(r.user_id)
      and case p_tab when 'alltime' then true when 'week' then r.day between wk and wk + 6 else r.day = p_day end
      and (p_tab <> 'friends' or r.user_id = me or public.board_are_friends(r.user_id, me))
  ),
  totals as (
    select x.user_id, sum(x.score)::int as score, count(distinct x.day)::int as days, sum(x.right_n)::int as right_n
    from runs x group by x.user_id
  ),
  ranked as (
    select t.*, (row_number() over (order by case when p_tab = 'alltime' then t.days else 0 end desc, t.score desc, t.user_id))::int as place
    from totals t
  )
  select
    coalesce((select jsonb_agg(public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score,
                'days', x.days, 'right', x.right_n) order by x.place)
              from ranked x where x.place <= 25), '[]'::jsonb),
    (select public.bone_who(x.user_id, me) || jsonb_build_object('place', x.place, 'score', x.score, 'days', x.days, 'right', x.right_n)
     from ranked x where x.user_id = me),
    (select count(*)::int from ranked)
    into v_rows, v_me, v_count;
  return jsonb_build_object('tab', p_tab, 'rows', v_rows, 'me_row', v_me, 'players', v_count);
end;
$$;
revoke execute on function public.sniff_board(date, text) from public, anon;
grant execute on function public.sniff_board(date, text) to authenticated;

-- "Something wrong with this question?": only one you've answered.
create or replace function public.sniff_report(p_question bigint, p_reason text)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.sniff_answers a join public.sniff_runs r on r.id = a.run_id
                 where a.question_id = p_question and r.user_id = me) then
    raise exception 'Answer it first.';
  end if;
  insert into public.sniff_reports (question_id, user_id, reason)
    values (p_question, me, left(coalesce(p_reason, ''), 200))
    on conflict (question_id, user_id) do update set reason = excluded.reason, created_at = now();
  return true;
end;
$$;
revoke execute on function public.sniff_report(bigint, text) from public, anon;
grant execute on function public.sniff_report(bigint, text) to authenticated;

-- Wave (as you pass a friend) or Dare (beat my score): once a pair a day each.
create or replace function public.sniff_nudge(p_to uuid, p_kind text)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  d date;
  mine int;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_kind not in ('wave', 'dare') then
    raise exception 'Wave or Dare.';
  end if;
  if p_to is null or p_to = me or not public.board_are_friends(me, p_to) then
    raise exception 'Only a friend.';
  end if;
  d := public.board_local_now(me)::date;
  select x.score into mine from public.sniff_day_scores(d) x where x.user_id = me;
  if mine is null then
    raise exception 'Read today''s paper first.';
  end if;
  insert into public.sniff_nudges (from_id, to_id, day, kind) values (me, p_to, d, p_kind) on conflict do nothing;
  if not found then
    return false;
  end if;
  if (select c.pushes from public.sniff_config c where c.id) then
    if p_kind = 'wave' then
      perform public.board_push(p_to, 'sniff_wave', public.golf_name(me) || ' waved as they passed you on The Daily Sniff',
        'Today''s paper is still out there.', jsonb_build_object('type', 'daily_sniff'));
    else
      perform public.board_push(p_to, 'sniff_dare', public.golf_name(me) || ' dared you: ' || to_char(mine, 'FM999,999,990') || ' on The Daily Sniff',
        'Ten questions, about two minutes. Can you beat it?', jsonb_build_object('type', 'daily_sniff'));
    end if;
  end if;
  return true;
end;
$$;
revoke execute on function public.sniff_nudge(uuid, text) from public, anon;
grant execute on function public.sniff_nudge(uuid, text) to authenticated;

-- ── The morning push ──

-- "Your paper's here": for people who've read more than morning_after
-- papers, at the hour they usually play (their last 14), while today's is
-- unread; not after 7 unread in a row. pg_cron, every 30 minutes; board_push
-- keeps it to one a day and their waking hours.
create or replace function public.sniff_morning_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.sniff_config;
  x record;
  sent int := 0;
  local_now timestamp;
  usual int;
begin
  select * into c from public.sniff_config where id;
  if not c.enabled or not c.morning_push then
    return 0;
  end if;
  for x in
    select r.user_id, count(*) as n, max(r.started_at) as last_at
    from public.sniff_runs r
    where r.kind = 'daily' and r.finished_at is not null
    group by r.user_id
    having count(*) > c.morning_after
  loop
    local_now := public.board_local_now(x.user_id);
    if exists (select 1 from public.sniff_runs r where r.user_id = x.user_id and r.day = local_now::date and r.kind = 'daily') then
      continue;
    end if;
    if (select count(*) from public.daily_push_log l where l.user_id = x.user_id and l.kind = 'sniff_morning'
          and l.sent_at > x.last_at) >= 7 then
      continue;
    end if;
    select least(20, greatest(9, mode() within group (order by extract(hour from (r.started_at at time zone
             coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = x.user_id), 'America/New_York')))::int)))
      into usual
      from (select started_at from public.sniff_runs r where r.user_id = x.user_id and r.kind = 'daily' order by r.started_at desc limit 14) r;
    if extract(hour from local_now)::int <> usual then
      continue;
    end if;
    if public.board_push(x.user_id, 'sniff_morning', 'Your paper''s here 📰',
         'Today''s Daily Sniff: 10 questions, about two minutes.', jsonb_build_object('type', 'daily_sniff')) then
      sent := sent + 1;
    end if;
  end loop;
  return sent;
end;
$$;
revoke execute on function public.sniff_morning_due() from public, anon, authenticated;

-- ── Daily play Bones (0414) for the day's first paper ──

alter table public.daily_play_config add column if not exists sniff_bones int not null default 25
  check (sniff_bones between 0 and 1000);
alter table public.daily_play_bones drop constraint if exists daily_play_bones_game_check;
alter table public.daily_play_bones add constraint daily_play_bones_game_check check (game in ('fetch', 'bone', 'pup', 'sniff'));

create or replace function public.daily_play_pay(p_user uuid, p_game text, p_day date)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.daily_play_config;
  amount int;
  got int;
begin
  select * into c from public.daily_play_config where id;
  if c.id is null or not c.enabled then
    return 0;
  end if;
  amount := case p_game when 'fetch' then c.fetch_bones when 'pup' then c.pup_bones when 'sniff' then c.sniff_bones else c.bone_bones end;
  if amount <= 0 then
    return 0;
  end if;
  if exists (select 1 from public.daily_play_bones d
              where d.user_id = p_user and d.game = p_game and d.paid_at > now() - interval '18 hours') then
    return 0;
  end if;
  insert into public.daily_play_bones (user_id, game, day, bones)
    values (p_user, p_game, p_day, amount)
    on conflict (user_id, game, day) do nothing;
  get diagnostics got = row_count;
  if got = 0 then
    return 0;
  end if;
  update public.profiles set bones_balance = bones_balance + amount where id = p_user;
  insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
    values (p_user, 'daily_play', 0, 0, amount);
  return amount;
end;
$$;
revoke execute on function public.daily_play_pay(uuid, text, date) from public, anon, authenticated;

create or replace function public.daily_play_on_sniff_run()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.kind = 'daily' then
    begin
      perform public.daily_play_pay(new.user_id, 'sniff', new.day);
    exception when others then
      null;
    end;
  end if;
  return null;
end;
$$;
revoke execute on function public.daily_play_on_sniff_run() from public, anon, authenticated;

drop trigger if exists daily_play_sniff on public.sniff_runs;
create trigger daily_play_sniff after insert on public.sniff_runs
  for each row execute function public.daily_play_on_sniff_run();

create or replace function public.my_daily_play_bones(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.daily_play_config;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into c from public.daily_play_config where id;
  return jsonb_build_object(
    'enabled', coalesce(c.enabled, false),
    'fetch', jsonb_build_object('bones', coalesce(c.fetch_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'fetch'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'bone', jsonb_build_object('bones', coalesce(c.bone_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'bone'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'pup', jsonb_build_object('bones', coalesce(c.pup_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'pup'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))),
    'sniff', jsonb_build_object('bones', coalesce(c.sniff_bones, 0),
      'paid', exists (select 1 from public.daily_play_bones d where d.user_id = me and d.game = 'sniff'
                      and (d.day = p_day or d.paid_at > now() - interval '18 hours'))));
end;
$$;
revoke execute on function public.my_daily_play_bones(date) from public, anon;
grant execute on function public.my_daily_play_bones(date) to authenticated;

-- ── The AI top-up (the sniff-topup Edge Function) ──

-- What to ask for: the switch, the model, how many and the mix, and a sample
-- of what's in the store so the model writes new ones. Service only.
create or replace function public.sniff_topup_plan()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.sniff_config;
begin
  select * into c from public.sniff_config where id;
  return jsonb_build_object('ok', c.topup_on and c.topup_n > 0, 'model', c.model, 'n', c.topup_n, 'mix', c.mix,
    'have', (select jsonb_object_agg(x.cat, x.n) from (select q.cat, count(*)::int as n from public.sniff_questions q
               where q.status in ('approved', 'draft') group by q.cat) x),
    'recent', coalesce((select jsonb_agg(z.question) from (select q.question from public.sniff_questions q
                 where q.status <> 'rejected' order by q.created_at desc limit 300) z), '[]'::jsonb));
end;
$$;
revoke execute on function public.sniff_topup_plan() from public, anon, authenticated;

-- Keep the new questions: anything too like a question already in the store
-- is dropped. Drafts unless Admin's auto-approve is on. Service only.
create or replace function public.sniff_topup_save(p_items jsonb, p_meta jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.sniff_config;
  it jsonb;
  added int := 0;
  dropped int := 0;
  nrm text;
  w text[];
begin
  select * into c from public.sniff_config where id;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    begin
      nrm := public.sniff_norm(it ->> 'question');
      select array_agg(v) into w from jsonb_array_elements_text(it -> 'wrong') v;
      if coalesce(array_length(w, 1), 0) <> 3
         or (it ->> 'cat') not in ('dogs', 'fitness', 'food', 'world', 'hound')
         or exists (select 1 from public.sniff_questions q where q.norm operator(extensions.%) nrm
                      and extensions.similarity(q.norm, nrm) > 0.6)
         or lower(it ->> 'answer') = any (select lower(x) from unnest(w) x) then
        dropped := dropped + 1;
        continue;
      end if;
      insert into public.sniff_questions (cat, level, question, answer, wrong, fact, source, status, origin, unsure)
        values (it ->> 'cat', least(3, greatest(1, coalesce((it ->> 'level')::int, 2))), left(it ->> 'question', 220),
                left(it ->> 'answer', 60), array[left(w[1], 60), left(w[2], 60), left(w[3], 60)],
                left(coalesce(it ->> 'fact', ''), 320), left(coalesce(it ->> 'source', ''), 120),
                case when c.auto_approve and not coalesce((it ->> 'unsure')::boolean, false) then 'approved' else 'draft' end,
                'ai', coalesce((it ->> 'unsure')::boolean, false))
        on conflict (norm) do nothing;
      if found then added := added + 1; else dropped := dropped + 1; end if;
    exception when others then
      dropped := dropped + 1;
    end;
  end loop;
  insert into public.sniff_topups (model, asked, added, dropped, ok, note, in_tok, out_tok)
    values (p_meta ->> 'model', coalesce((p_meta ->> 'asked')::int, 0), added, dropped, coalesce((p_meta ->> 'ok')::boolean, true),
            left(p_meta ->> 'note', 300), coalesce((p_meta ->> 'in')::int, 0), coalesce((p_meta ->> 'out')::int, 0));
  return jsonb_build_object('added', added, 'dropped', dropped);
end;
$$;
revoke execute on function public.sniff_topup_save(jsonb, jsonb) from public, anon, authenticated;

-- Sunday's top-up: the Edge Function with the service key (pg_net).
create or replace function public.sniff_topup_kick()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select c.topup_on from public.sniff_config c where c.id), false) then
    return;
  end if;
  perform net.http_post(
    url := public.edge_function_url('sniff-topup'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'topup'),
    timeout_milliseconds := 120000);
exception when others then
  null;
end;
$$;
revoke execute on function public.sniff_topup_kick() from public, anon, authenticated;

-- ── Admin ──

create or replace function public.sniff_admin_check()
returns void
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
end;
$$;
revoke execute on function public.sniff_admin_check() from public, anon, authenticated;

create or replace function public.sniff_q_json(q public.sniff_questions)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', q.id, 'cat', q.cat, 'level', q.level, 'question', q.question, 'answer', q.answer,
    'wrong', to_jsonb(q.wrong), 'fact', q.fact, 'source', q.source, 'status', q.status, 'origin', q.origin,
    'unsure', q.unsure, 'uses', q.uses, 'last_used', q.last_used, 'created_at', q.created_at,
    'right_pct', (select round(100.0 * count(*) filter (where a.correct) / nullif(count(*), 0))::int
                  from public.sniff_answers a where a.question_id = q.id),
    'reports', (select count(*)::int from public.sniff_reports r where r.question_id = q.id and r.handled is null));
$$;
revoke execute on function public.sniff_q_json(public.sniff_questions) from public, anon, authenticated;

-- Admin → Publish → Quiz and Overview → Games → The Daily Sniff.
create or replace function public.admin_sniff_overview()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.sniff_config;
  since timestamptz := now() - interval '7 days';
  per_day int;
  fresh int;
begin
  perform public.sniff_admin_check();
  perform public.sniff_make_ahead();
  select * into c from public.sniff_config where id;
  per_day := 15;
  fresh := (select count(*)::int from public.sniff_questions q where q.status = 'approved'
            and (q.last_used is null or q.last_used < current_date - c.reuse_days));
  return (
    with runs as (select r.* from public.sniff_runs r where not public.is_test_account(r.user_id))
    select jsonb_build_object(
      'config', to_jsonb(c) - 'id',
      'daily_bones', (select d.sniff_bones from public.daily_play_config d where d.id),
      'store', jsonb_build_object(
        'approved', (select count(*) from public.sniff_questions q where q.status = 'approved'),
        'draft', (select count(*) from public.sniff_questions q where q.status = 'draft'),
        'void', (select count(*) from public.sniff_questions q where q.status = 'void'),
        'rejected', (select count(*) from public.sniff_questions q where q.status = 'rejected'),
        'fresh', fresh,
        'days_left', fresh / per_day,
        'by_cat', (select jsonb_object_agg(x.cat, x.n) from (select q.cat, count(*)::int as n from public.sniff_questions q
                     where q.status = 'approved' and (q.last_used is null or q.last_used < current_date - c.reuse_days) group by q.cat) x)),
      'drafts', coalesce((select jsonb_agg(public.sniff_q_json(q) order by q.unsure desc, q.created_at desc)
                          from (select * from public.sniff_questions where status = 'draft' order by created_at desc limit 80) q), '[]'::jsonb),
      'reported', coalesce((select jsonb_agg(public.sniff_q_json(q) || jsonb_build_object('reasons',
                              (select jsonb_agg(r.reason) from public.sniff_reports r where r.question_id = q.id and r.handled is null and r.reason <> '')))
                            from public.sniff_questions q
                            where exists (select 1 from public.sniff_reports r where r.question_id = q.id and r.handled is null)), '[]'::jsonb),
      'days', coalesce((select jsonb_agg(jsonb_build_object('day', s.day, 'id', s.id, 'made', s.made,
                          'questions', (select jsonb_agg(public.sniff_q_json(q) order by u.i) from unnest(s.qids) with ordinality as u(qid, i)
                                        join public.sniff_questions q on q.id = u.qid),
                          'players', (select count(*) from runs r where r.set_id = s.id and r.finished_at is not null))
                         order by s.day)
                        from public.sniff_sets s where s.kind = 'daily' and s.challenge_id is null and s.day between current_date - 1 and current_date + 13), '[]'::jsonb),
      'topups', coalesce((select jsonb_agg(to_jsonb(t) order by t.at desc) from (select * from public.sniff_topups order by at desc limit 6) t), '[]'::jsonb),
      'players_today', (select count(distinct r.user_id) from runs r where r.day = current_date and r.kind = 'daily'),
      'players_week', (select count(distinct r.user_id) from runs r where r.started_at >= since),
      'players_ever', (select count(distinct r.user_id) from runs r),
      'came_back_7d', (select count(*) from (select r.user_id from runs r where r.started_at >= since and r.kind = 'daily'
                        group by r.user_id having count(distinct r.day) >= 2) z),
      'avg_score_today', (select coalesce(round(avg(r.score)), 0) from runs r where r.day = current_date and r.kind = 'daily' and r.finished_at is not null),
      'avg_right_7d', (select coalesce(round(avg(r.right_n), 1), 0) from runs r where r.started_at >= since and r.kind = 'daily' and r.finished_at is not null),
      'perfect_7d', (select count(*) from runs r where r.started_at >= since and r.kind = 'daily' and r.right_n = 10),
      'bonus_7d', (select count(*) from runs r where r.started_at >= since and r.kind = 'bonus'),
      'sniffs_7d', (select coalesce(sum(r.sniffs), 0) from runs r where r.started_at >= since),
      'paws_7d', (select coalesce(sum(r.paws), 0) from runs r where r.started_at >= since),
      'out_of_time_7d', (select count(*) from public.sniff_answers a join runs r on r.id = a.run_id where r.started_at >= since and a.choice is null),
      'from_7d', coalesce((select jsonb_object_agg(z.f, z.n) from (select coalesce(r.from_where, 'other') as f, count(*) as n from runs r
                  where r.started_at >= since and r.kind = 'daily' group by 1) z), '{}'::jsonb),
      'streaks', (select jsonb_build_object('3+', count(*) filter (where s >= 3), '7+', count(*) filter (where s >= 7))
                  from (select public.sniff_streak(u.user_id, current_date) as s from (select distinct r.user_id from runs r where r.started_at >= since) u) z),
      'waves_7d', (select count(*) from public.sniff_nudges n where n.kind = 'wave' and n.created_at >= since),
      'dares_7d', (select count(*) from public.sniff_nudges n where n.kind = 'dare' and n.created_at >= since),
      'reports_7d', (select count(*) from public.sniff_reports r where r.created_at >= since),
      'pushes_7d', coalesce((select jsonb_object_agg(z.kind, z.n) from (select l.kind, count(*) as n from public.daily_push_log l
                    where l.kind like 'sniff_%' and l.sent_at >= since group by l.kind) z), '{}'::jsonb),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'sniff_%' and l.sent_at >= since and l.opened_at is not null),
      'daily_bones_7d', (select coalesce(sum(d.bones), 0) from public.daily_play_bones d
                         where d.game = 'sniff' and d.paid_at >= since and not public.is_test_account(d.user_id)),
      'perfect_bones_7d', (select coalesce(sum(r.perfect_bones), 0) from runs r where r.started_at >= since))
  );
end;
$$;
revoke execute on function public.admin_sniff_overview() from public, anon;
grant execute on function public.admin_sniff_overview() to authenticated;

-- Any of the numbers, by name (others left as they are).
create or replace function public.admin_set_sniff_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.sniff_admin_check();
  update public.sniff_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    base_pts = coalesce((p ->> 'base_pts')::int, base_pts),
    speed_pts = coalesce((p ->> 'speed_pts')::int, speed_pts),
    last_mult = coalesce((p ->> 'last_mult')::int, last_mult),
    sniff_per = coalesce((p ->> 'sniff_per')::int, sniff_per),
    paws_per = coalesce((p ->> 'paws_per')::int, paws_per),
    paws_s = coalesce((p ->> 'paws_s')::int, paws_s),
    max_each = coalesce((p ->> 'max_each')::int, max_each),
    bonus_at = coalesce((p ->> 'bonus_at')::int, bonus_at),
    perfect_bones = coalesce((p ->> 'perfect_bones')::int, perfect_bones),
    reuse_days = coalesce((p ->> 'reuse_days')::int, reuse_days),
    pushes = coalesce((p ->> 'pushes')::boolean, pushes),
    morning_push = coalesce((p ->> 'morning_push')::boolean, morning_push),
    morning_after = coalesce((p ->> 'morning_after')::int, morning_after),
    topup_on = coalesce((p ->> 'topup_on')::boolean, topup_on),
    topup_n = coalesce((p ->> 'topup_n')::int, topup_n),
    auto_approve = coalesce((p ->> 'auto_approve')::boolean, auto_approve),
    model = coalesce(p ->> 'model', model),
    updated_at = now()
  where id;
  if p ? 'daily_bones' then
    update public.daily_play_config set sniff_bones = (p ->> 'daily_bones')::int, updated_at = now() where id;
  end if;
end;
$$;
revoke execute on function public.admin_set_sniff_config(jsonb) from public, anon;
grant execute on function public.admin_set_sniff_config(jsonb) to authenticated;

-- A question: approve, reject, keep (a report was wrong), void (it was wrong:
-- everyone who answered it gets base_pts), or edit (its words, answer, wrong
-- ones, fact, source, level, category; approved as it's saved). p_id null
-- with 'add' adds a new one, approved.
create or replace function public.admin_sniff_question(p_id bigint, p_action text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  q public.sniff_questions;
  base int := (select c.base_pts from public.sniff_config c where c.id);
  w text[];
begin
  perform public.sniff_admin_check();
  if p_action = 'add' then
    select array_agg(v) into w from jsonb_array_elements_text(p -> 'wrong') v;
    insert into public.sniff_questions (cat, level, question, answer, wrong, fact, source, status, origin, reviewed_by, reviewed_at)
      values (p ->> 'cat', coalesce((p ->> 'level')::int, 2), p ->> 'question', p ->> 'answer', w,
              coalesce(p ->> 'fact', ''), coalesce(p ->> 'source', ''), 'approved', 'admin', auth.uid(), now())
      returning * into q;
    return public.sniff_q_json(q);
  end if;
  select * into q from public.sniff_questions where id = p_id for update;
  if q.id is null then
    raise exception 'No such question.';
  end if;
  if p_action = 'approve' then
    update public.sniff_questions set status = 'approved', unsure = false, reviewed_by = auth.uid(), reviewed_at = now() where id = q.id returning * into q;
  elsif p_action = 'reject' then
    update public.sniff_questions set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now() where id = q.id returning * into q;
  elsif p_action = 'keep' then
    update public.sniff_reports set handled = 'kept' where question_id = q.id and handled is null;
  elsif p_action = 'void' then
    update public.sniff_questions set status = 'void', reviewed_by = auth.uid(), reviewed_at = now() where id = q.id returning * into q;
    update public.sniff_reports set handled = 'voided' where question_id = q.id and handled is null;
    -- Everyone who missed it gets its base points.
    with fix as (
      update public.sniff_answers a set points = base, correct = true
      where a.question_id = q.id and not a.correct
      returning a.run_id)
    update public.sniff_runs r set score = r.score + base * x.n, right_n = r.right_n + x.n
      from (select run_id, count(*)::int as n from fix group by run_id) x where r.id = x.run_id;
  elsif p_action = 'edit' then
    select array_agg(v) into w from jsonb_array_elements_text(p -> 'wrong') v;
    update public.sniff_questions set
      question = coalesce(p ->> 'question', question), answer = coalesce(p ->> 'answer', answer),
      wrong = coalesce(case when array_length(w, 1) = 3 then w end, wrong),
      fact = coalesce(p ->> 'fact', fact), source = coalesce(p ->> 'source', source),
      level = coalesce((p ->> 'level')::int, level), cat = coalesce(p ->> 'cat', cat),
      status = case when status in ('draft', 'rejected') then 'approved' else status end,
      unsure = false, reviewed_by = auth.uid(), reviewed_at = now()
    where id = q.id returning * into q;
    update public.sniff_reports set handled = 'fixed' where question_id = q.id and handled is null;
  else
    raise exception 'Unknown action.';
  end if;
  return public.sniff_q_json(q);
end;
$$;
revoke execute on function public.admin_sniff_question(bigint, text, jsonb) from public, anon;
grant execute on function public.admin_sniff_question(bigint, text, jsonb) to authenticated;

-- Every draft approved (the unsure ones left for a look).
create or replace function public.admin_sniff_approve_all()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  n int;
begin
  perform public.sniff_admin_check();
  update public.sniff_questions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where status = 'draft' and not unsure;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.admin_sniff_approve_all() from public, anon;
grant execute on function public.admin_sniff_approve_all() to authenticated;

-- Swap one question of a day that hasn't been played yet for another of the
-- same category (p_new null: picked from the store).
create or replace function public.admin_sniff_swap(p_set bigint, p_idx int, p_new bigint default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  s public.sniff_sets;
  old public.sniff_questions;
  nq bigint := p_new;
  c public.sniff_config;
begin
  perform public.sniff_admin_check();
  select * into c from public.sniff_config where id;
  select * into s from public.sniff_sets where id = p_set for update;
  if s.id is null or p_idx < 0 or p_idx >= array_length(s.qids, 1) then
    raise exception 'No such question in that set.';
  end if;
  if exists (select 1 from public.sniff_runs r where r.set_id = s.id) then
    raise exception 'People have started that paper.';
  end if;
  select * into old from public.sniff_questions where id = s.qids[p_idx + 1];
  if nq is null then
    select q.id into nq from public.sniff_questions q
      where q.status = 'approved' and q.cat = old.cat and not (q.id = any (s.qids))
        and (q.last_used is null or q.last_used < s.day - c.reuse_days)
      order by abs(q.level - old.level), random() limit 1;
    if nq is null then
      select q.id into nq from public.sniff_questions q
        where q.status = 'approved' and not (q.id = any (s.qids))
        order by q.last_used nulls first, random() limit 1;
    end if;
  end if;
  if nq is null then
    raise exception 'Nothing to swap in.';
  end if;
  update public.sniff_sets set qids[p_idx + 1] = nq, made = 'admin' where id = s.id;
  update public.sniff_questions set last_used = s.day, uses = uses + 1 where id = nq;
  update public.sniff_questions set uses = greatest(0, uses - 1),
    last_used = (select max(x.day) from public.sniff_sets x where x.id <> s.id and old.id = any (x.qids))
    where id = old.id;
  return (select public.sniff_q_json(q) from public.sniff_questions q where q.id = nq);
end;
$$;
revoke execute on function public.admin_sniff_swap(bigint, int, bigint) from public, anon;
grant execute on function public.admin_sniff_swap(bigint, int, bigint) to authenticated;

-- "Run now": Admin's own top-up, through the same Edge Function.
create or replace function public.admin_sniff_topup_now()
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.sniff_admin_check();
  perform net.http_post(
    url := public.edge_function_url('sniff-topup'),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'topup'),
    timeout_milliseconds := 120000);
end;
$$;
revoke execute on function public.admin_sniff_topup_now() from public, anon;
grant execute on function public.admin_sniff_topup_now() to authenticated;

-- Today's taps: the yard's paper and Today's (note_today_tap, last from
-- 0449, with 'daily_sniff' added).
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
    'section_open_train', 'section_close_train',
    'section_open_rivalry', 'section_close_rivalry',
    'section_open_pair', 'section_close_pair',
    'pup_up',
    -- 0455: The Daily Sniff from Today.
    'daily_sniff'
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

-- ── Schedules ──

do $$
begin
  perform cron.unschedule('hound-sniff-sets') where exists (select 1 from cron.job where jobname = 'hound-sniff-sets');
  perform cron.unschedule('hound-sniff-morning') where exists (select 1 from cron.job where jobname = 'hound-sniff-morning');
  perform cron.unschedule('hound-sniff-topup') where exists (select 1 from cron.job where jobname = 'hound-sniff-topup');
exception when others then
  null;
end $$;
select cron.schedule('hound-sniff-sets', '7 4 * * *', $$ select public.sniff_make_ahead(); $$);
select cron.schedule('hound-sniff-morning', '5,35 * * * *', $$ select public.sniff_morning_due(); $$);
select cron.schedule('hound-sniff-topup', '20 14 * * 0', $$ select public.sniff_topup_kick(); $$);

-- ── The starter store: written by hand, approved, so the first weeks need no AI ──

insert into public.sniff_questions (cat, level, question, answer, wrong, fact, source, status, origin)
select cat, level, question, answer, wrong, fact, source, 'approved', 'seed' from (values
  ('dogs', 1, 'Which breed is the smallest recognized by the AKC?', 'Chihuahua', array['Pomeranian', 'Yorkshire Terrier', 'Papillon'], 'Many Chihuahuas weigh under 6 pounds.', 'AKC'),
  ('dogs', 2, 'How many teeth does an adult dog have?', '42', array['32', '28', '36'], 'That''s 10 more than an adult human.', 'AKC'),
  ('dogs', 3, 'How many baby teeth does a puppy have?', '28', array['42', '20', '32'], 'Puppy teeth fall out from about 3 to 6 months old.', 'AKC'),
  ('dogs', 2, 'What''s a dog''s normal body temperature?', '101–102.5°F', array['97–98°F', '98.6°F', '104–105°F'], 'Dogs run a few degrees warmer than people.', 'AKC'),
  ('dogs', 1, 'Which breed is the fastest dog?', 'Greyhound', array['Whippet', 'Border Collie', 'Dalmatian'], 'Greyhounds can reach about 45 mph in a sprint.', 'AKC'),
  ('dogs', 2, 'About how fast can a Greyhound sprint?', '45 mph', array['25 mph', '35 mph', '60 mph'], 'They reach top speed within a few strides.', 'AKC'),
  ('dogs', 1, 'Which breed is famous for its blue-black tongue?', 'Chow Chow', array['Beagle', 'Boxer', 'Dalmatian'], 'Chow puppies are born with pink tongues that darken.', 'AKC'),
  ('dogs', 1, 'Which breed is known as the ''barkless dog''?', 'Basenji', array['Whippet', 'Vizsla', 'Shiba Inu'], 'Basenjis yodel instead of barking.', 'AKC'),
  ('dogs', 1, 'What do Dalmatian puppies look like at birth?', 'All white', array['Fully spotted', 'All black', 'Brown and white'], 'Their spots start showing at about two weeks.', 'AKC'),
  ('dogs', 1, 'What is a group of puppies born together called?', 'A litter', array['A pack', 'A brood', 'A clutch'], 'An average litter is about five or six puppies.', 'AKC'),
  ('dogs', 2, 'Where do dogs mainly sweat?', 'Their paw pads', array['Their tongue', 'Their ears', 'All over their skin'], 'Panting does most of the cooling.', 'AKC'),
  ('dogs', 2, 'How much better is a dog''s sense of smell than ours?', 'Tens of thousands of times', array['About 10 times', 'About 100 times', 'About the same'], 'Part of a dog''s brain for smell is far bigger than ours.', 'PBS NOVA'),
  ('dogs', 3, 'About how many scent receptors does a dog''s nose have?', 'Up to 300 million', array['About 6 million', 'About 30 million', 'About 3 billion'], 'People have about 6 million.', 'PBS NOVA'),
  ('dogs', 1, 'Which breed was bred to hunt badgers?', 'Dachshund', array['Beagle', 'Corgi', 'Basset Hound'], 'Their long, low build fit into badger dens.', 'AKC'),
  ('dogs', 2, '''Dachshund'' means ''badger dog'' in which language?', 'German', array['Dutch', 'Danish', 'Swedish'], 'Dachs is German for badger; Hund is dog.', 'AKC'),
  ('dogs', 1, 'Which herding breed often tops lists of the smartest dogs?', 'Border Collie', array['Poodle', 'Labrador Retriever', 'Beagle'], 'It ranked first in Stanley Coren''s The Intelligence of Dogs.', 'Coren, 1994'),
  ('dogs', 2, 'What color are most puppies'' eyes when they first open?', 'Blue', array['Brown', 'Green', 'Gray'], 'Their adult color settles in over the next weeks.', 'AKC'),
  ('dogs', 2, 'At about what age do puppies open their eyes?', '10–14 days', array['At birth', '4–5 weeks', '2 months'], 'They''re born with their eyes and ears sealed.', 'AKC'),
  ('dogs', 2, 'Which breed became the AKC''s most popular in 2022, ending the Lab''s 31-year run?', 'French Bulldog', array['Golden Retriever', 'German Shepherd', 'Poodle'], 'The Labrador had been number one since 1991.', 'AKC'),
  ('dogs', 1, 'Which dog orbited Earth aboard Sputnik 2 in 1957?', 'Laika', array['Belka', 'Strelka', 'Hachiko'], 'Laika was a stray from the streets of Moscow.', 'NASA'),
  ('dogs', 1, 'The Shiba Inu comes from which country?', 'Japan', array['China', 'Korea', 'Tibet'], 'It''s one of Japan''s oldest breeds.', 'AKC'),
  ('dogs', 2, 'The Lhasa Apso comes from where?', 'Tibet', array['Japan', 'Mongolia', 'Thailand'], 'It''s named after Lhasa, Tibet''s capital.', 'AKC'),
  ('dogs', 1, 'Which short-legged breed was Queen Elizabeth II''s favorite?', 'Pembroke Welsh Corgi', array['Dachshund', 'Basset Hound', 'Beagle'], 'She owned more than 30 corgis over her life.', 'Royal Collection'),
  ('dogs', 1, 'What is the Saint Bernard famous for?', 'Mountain rescue in the Alps', array['Sled racing', 'Truffle hunting', 'Herding sheep'], 'Monks at the Great St Bernard Pass used them.', 'AKC'),
  ('dogs', 1, 'The Iditarod sled dog race is run in which state?', 'Alaska', array['Minnesota', 'Montana', 'Maine'], 'It runs about 1,000 miles to Nome.', 'Iditarod'),
  ('dogs', 2, 'In 1925, sled dogs raced to Nome, Alaska, carrying what?', 'Diphtheria medicine', array['Mail', 'Gold', 'Food'], 'The relay became known as the Great Serum Run.', 'Smithsonian'),
  ('dogs', 3, 'Which sled dog ran the longest, toughest leg of the 1925 serum run?', 'Togo', array['Balto', 'Laika', 'Hachiko'], 'Balto ran the final leg and got the fame.', 'Smithsonian'),
  ('dogs', 1, 'Hachikō, the famously loyal dog, waited at a station in which city?', 'Tokyo', array['Osaka', 'Kyoto', 'Seoul'], 'His statue stands outside Shibuya Station.', ''),
  ('dogs', 2, 'What breed was Hachikō?', 'Akita', array['Shiba Inu', 'Chow Chow', 'Samoyed'], 'He waited for his owner every day for nearly 10 years.', ''),
  ('dogs', 3, 'What is the scientific name for a dog''s whiskers?', 'Vibrissae', array['Cilia', 'Papillae', 'Setae'], 'They sense air currents and nearby objects.', ''),
  ('dogs', 2, 'How many toes does a dog usually have on each front foot, dewclaw included?', '5', array['4', '6', '3'], 'Most have 4 on each back foot.', 'AKC'),
  ('dogs', 3, 'Which breed has six toes on each foot?', 'Norwegian Lundehund', array['Basenji', 'Akita', 'Samoyed'], 'The extra toes helped it climb cliffs to hunt puffins.', 'AKC'),
  ('dogs', 1, 'Which of these fruits is toxic to dogs?', 'Grapes', array['Blueberries', 'Watermelon', 'Banana'], 'Grapes and raisins can cause kidney failure in dogs.', 'ASPCA'),
  ('dogs', 2, 'Which sugar-free sweetener is very dangerous to dogs?', 'Xylitol', array['Stevia', 'Sucralose', 'Aspartame'], 'It''s found in some gum, candy and peanut butter.', 'FDA'),
  ('dogs', 2, 'What in chocolate makes it toxic to dogs?', 'Theobromine', array['Sugar', 'Cocoa butter', 'Tannin'], 'Dogs break it down much more slowly than people do.', 'ASPCA'),
  ('dogs', 2, 'Which kind of chocolate is most dangerous to dogs?', 'Baking chocolate', array['Milk chocolate', 'White chocolate', 'Chocolate milk'], 'Darker chocolate has much more theobromine.', 'ASPCA'),
  ('dogs', 2, 'In dog breeding, a puppy''s mother is called its what?', 'Dam', array['Sire', 'Doe', 'Ewe'], 'The father is the sire.', 'AKC'),
  ('dogs', 2, 'The hairless Xoloitzcuintli comes from which country?', 'Mexico', array['Egypt', 'China', 'Greece'], 'The Aztecs kept it more than 3,000 years ago.', 'AKC'),
  ('dogs', 2, 'The Labrador Retriever was first developed where?', 'Newfoundland, Canada', array['England', 'Norway', 'Iceland'], 'Fishermen used them to haul nets and fetch fish.', 'AKC'),
  ('dogs', 2, 'Which breed''s coat grows into long cords like dreadlocks?', 'Komondor', array['Afghan Hound', 'Bichon Frise', 'Samoyed'], 'The cords helped it blend in with the sheep it guarded.', 'AKC'),
  ('dogs', 1, 'What breed is Scooby-Doo?', 'Great Dane', array['Bloodhound', 'Mastiff', 'Boxer'], 'His designer based him on a Great Dane.', ''),
  ('dogs', 1, 'What breed is Snoopy?', 'Beagle', array['Basset Hound', 'Dalmatian', 'Jack Russell Terrier'], 'Peanuts first ran in 1950.', ''),
  ('dogs', 2, 'What breed is Toto in The Wizard of Oz film?', 'Cairn Terrier', array['Yorkshire Terrier', 'Scottish Terrier', 'West Highland Terrier'], 'Toto was played by a dog named Terry.', ''),
  ('dogs', 1, 'Which breed''s tracking has been accepted as evidence in court?', 'Bloodhound', array['Beagle', 'Basset Hound', 'Boxer'], 'Bloodhounds can follow a trail days old.', 'AKC'),
  ('dogs', 1, 'What part of a dog is as unique as a human fingerprint?', 'Its nose print', array['Its paw pad', 'Its ear shape', 'Its tongue'], 'Some kennel clubs have used nose prints as ID.', ''),
  ('dogs', 1, 'How do dogs see colors?', 'Mostly blues and yellows', array['Only black and white', 'Mostly reds and greens', 'Just like we do'], 'Dogs have two kinds of color cones; we have three.', ''),
  ('dogs', 3, 'Dogs can hear sounds up to about what pitch?', '45,000 Hz', array['20,000 Hz', '10,000 Hz', '200,000 Hz'], 'People top out around 20,000 Hz.', ''),
  ('dogs', 3, 'What is the gray wolf''s scientific name?', 'Canis lupus', array['Canis latrans', 'Vulpes vulpes', 'Canis aureus'], 'Dogs descend from an ancient wolf population.', ''),
  ('dogs', 2, 'What''s the scientific name for the dog?', 'Canis familiaris', array['Felis catus', 'Canis latrans', 'Vulpes vulpes'], 'Many scientists write it Canis lupus familiaris.', ''),
  ('dogs', 2, 'About how many breeds does the American Kennel Club recognize?', 'About 200', array['About 50', 'About 100', 'About 500'], 'Worldwide, there are hundreds more.', 'AKC'),
  ('dogs', 1, 'The Westminster Kennel Club Dog Show is held in which city?', 'New York', array['Boston', 'Chicago', 'Philadelphia'], 'It''s one of the oldest sporting events in the US, from 1877.', 'Westminster KC'),
  ('dogs', 3, 'Which breed has won Westminster''s Best in Show the most times?', 'Wire Fox Terrier', array['Poodle', 'Scottish Terrier', 'English Springer Spaniel'], 'It has won 15 times.', 'Westminster KC'),
  ('dogs', 2, 'How long is a dog''s pregnancy?', 'About 9 weeks', array['About 4 weeks', 'About 4 months', 'About 6 months'], 'It''s around 63 days.', 'AKC'),
  ('dogs', 1, 'Which spotted breed is linked with firehouses?', 'Dalmatian', array['Pointer', 'Great Dane', 'Beagle'], '', ''),
  ('dogs', 2, 'Why did firehouses first keep Dalmatians?', 'To run with horse-drawn engines', array['To smell smoke', 'To pull hoses', 'To rescue people'], 'They cleared the way and calmed the horses.', 'AKC'),
  ('dogs', 2, 'The Pug comes from which country?', 'China', array['Netherlands', 'England', 'France'], 'Dutch traders brought pugs to Europe in the 1500s.', 'AKC'),
  ('dogs', 2, 'What breed was the film star Rin Tin Tin?', 'German Shepherd', array['Collie', 'Husky', 'Doberman'], 'He was rescued from a World War I battlefield.', ''),
  ('dogs', 1, 'What breed was Lassie?', 'Rough Collie', array['Border Collie', 'Shetland Sheepdog', 'Australian Shepherd'], 'The first Lassie was played by a male dog named Pal.', ''),
  ('dogs', 2, 'Which white Siberian breed is known for its ''smile''?', 'Samoyed', array['Siberian Husky', 'Alaskan Malamute', 'Great Pyrenees'], 'The upturned mouth helps keep drool from freezing.', 'AKC'),
  ('dogs', 2, 'The Basenji comes from where?', 'Central Africa', array['Egypt', 'India', 'Australia'], '', 'AKC'),
  ('dogs', 1, 'What is Australia''s wild dog called?', 'Dingo', array['Coyote', 'Jackal', 'Dhole'], '', ''),
  ('dogs', 2, 'Which breed is also called the Blue Heeler?', 'Australian Cattle Dog', array['Australian Shepherd', 'Border Collie', 'Corgi'], 'It nips at the heels of cattle to move them.', 'AKC'),
  ('dogs', 3, 'Where was the Australian Shepherd actually developed?', 'The United States', array['Australia', 'Spain', 'Scotland'], 'It worked on ranches in the American West.', 'AKC'),
  ('dogs', 2, 'About when do a puppy''s ears open?', '2–3 weeks old', array['At birth', '2 months old', '6 months old'], 'Puppies are born deaf.', 'AKC'),
  ('dogs', 3, 'What''s the name of a dog''s third eyelid?', 'Nictitating membrane', array['Tapetum lucidum', 'Sclera', 'Lens'], 'It sweeps across the eye to protect it.', ''),
  ('dogs', 3, 'What makes a dog''s eyes glow in the dark?', 'Tapetum lucidum', array['Nictitating membrane', 'Cornea', 'Iris'], 'It reflects light back through the eye to see in the dark.', ''),
  ('dogs', 2, 'Which president had a Scottish Terrier named Fala?', 'Franklin D. Roosevelt', array['Harry Truman', 'Dwight Eisenhower', 'John F. Kennedy'], 'There''s a statue of Fala at the FDR Memorial.', ''),
  ('dogs', 1, 'Bo and Sunny, two Portuguese Water Dogs, lived in the White House with which president?', 'Barack Obama', array['George W. Bush', 'Bill Clinton', 'Joe Biden'], '', ''),
  ('dogs', 1, 'Which giant breed is famous for water rescue?', 'Newfoundland', array['Saint Bernard', 'Great Dane', 'Mastiff'], 'They have webbed feet and a water-resistant coat.', 'AKC'),
  ('dogs', 3, 'The Pharaoh Hound is the national dog of which country?', 'Malta', array['Egypt', 'Greece', 'Turkey'], 'Its ears and nose blush when it''s excited.', 'AKC'),
  ('dogs', 3, 'About how many taste buds does a dog have?', 'About 1,700', array['About 9,000', 'About 100', 'About 50,000'], 'People have about 9,000.', ''),
  ('dogs', 2, '''Corgi'' is often said to mean ''dwarf dog'' in which language?', 'Welsh', array['Gaelic', 'Old English', 'Norse'], '', ''),
  ('dogs', 2, 'Which breed is called the ''King of Terriers''?', 'Airedale Terrier', array['Bull Terrier', 'Fox Terrier', 'Scottish Terrier'], 'It''s the largest of the terriers.', 'AKC'),
  ('dogs', 2, 'About how many hours a day do adult dogs sleep?', '12–14 hours', array['4–6 hours', '8 hours', '20 hours'], 'Puppies and older dogs sleep even more.', ''),
  ('dogs', 2, 'Which Hungarian breed is nicknamed the ''Velcro dog''?', 'Vizsla', array['Beagle', 'Dalmatian', 'Basset Hound'], 'It sticks close to its people.', 'AKC'),
  ('dogs', 2, 'Which tri-colored Swiss breed once pulled carts on farms?', 'Bernese Mountain Dog', array['Newfoundland', 'Great Dane', 'Rottweiler'], '', 'AKC'),
  ('dogs', 2, 'The Rottweiler is named after a town in which country?', 'Germany', array['Switzerland', 'Italy', 'Austria'], 'Rottweil''s butchers used them to drive cattle.', 'AKC'),
  ('dogs', 1, 'What do dogs mostly do to cool down?', 'Pant', array['Sweat through their skin', 'Roll in dirt', 'Lick their paws'], '', 'AKC'),
  ('dogs', 2, 'Which breed was the inspiration for the Disney film ''Lady and the Tramp''s'' Lady?', 'Cocker Spaniel', array['Beagle', 'Poodle', 'Corgi'], '', ''),
  ('dogs', 2, 'Which breed''s name comes from the Chinese for ''lion dog'' and was bred for royalty?', 'Shih Tzu', array['Pug', 'Chow Chow', 'Akita'], '', 'AKC'),
  ('dogs', 1, 'What does a puppy grow into?', 'A dog', array['A wolf', 'A fox', 'A coyote'], 'Just checking you''re awake.', ''),
  ('fitness', 1, 'How many miles is a marathon?', '26.2', array['13.1', '24', '30'], 'The distance was fixed at the 1908 London Olympics.', 'World Athletics'),
  ('fitness', 1, 'How many miles is a half marathon?', '13.1', array['10', '12.5', '15'], '', 'World Athletics'),
  ('fitness', 1, 'About how many miles is a 10K race?', '6.2', array['5', '10', '3.1'], '', ''),
  ('fitness', 1, 'About how many miles is a 5K?', '3.1', array['5', '2', '4.5'], '', ''),
  ('fitness', 1, 'How long is one lap of a standard running track?', '400 meters', array['200 meters', '800 meters', '1,000 meters'], 'Measured in lane one.', 'World Athletics'),
  ('fitness', 1, 'About how many laps of a standard track make a mile?', '4', array['2', '6', '8'], 'Four laps is 1,600 m; a mile is 1,609 m.', ''),
  ('fitness', 1, 'The marathon is named after a legend of a runner carrying news from Marathon to where?', 'Athens', array['Sparta', 'Rome', 'Olympia'], '', ''),
  ('fitness', 2, 'Who ran the first mile under four minutes, in 1954?', 'Roger Bannister', array['Jesse Owens', 'Steve Prefontaine', 'Emil Zátopek'], 'He ran 3:59.4 at Oxford.', ''),
  ('fitness', 2, 'Who first ran a marathon in under two hours, in 2019?', 'Eliud Kipchoge', array['Mo Farah', 'Kenenisa Bekele', 'Haile Gebrselassie'], 'It was a special event, so it isn''t an official record.', ''),
  ('fitness', 2, 'What''s the largest muscle in the human body?', 'Gluteus maximus', array['Biceps', 'Latissimus dorsi', 'Deltoid'], '', ''),
  ('fitness', 1, 'Where are your quads?', 'Front of the thigh', array['Back of the thigh', 'Calf', 'Upper arm'], 'Quadriceps means four heads: four muscles.', ''),
  ('fitness', 1, 'Where are your hamstrings?', 'Back of the thigh', array['Front of the thigh', 'Lower back', 'Shin'], '', ''),
  ('fitness', 2, 'How many heads does the biceps muscle have?', 'Two', array['One', 'Three', 'Four'], 'The triceps has three.', ''),
  ('fitness', 3, 'What''s the big calf muscle that shapes the back of your lower leg?', 'Gastrocnemius', array['Tibialis anterior', 'Rectus femoris', 'Sartorius'], '', ''),
  ('fitness', 3, 'What''s the longest muscle in the human body?', 'Sartorius', array['Gluteus maximus', 'Rectus abdominis', 'Biceps femoris'], 'It runs from the hip across the thigh to the knee.', ''),
  ('fitness', 1, 'How many bones are in the adult human body?', '206', array['186', '226', '300'], '', ''),
  ('fitness', 2, 'About how many bones are babies born with?', 'About 300', array['206', 'About 150', 'About 500'], 'Many fuse together as we grow.', ''),
  ('fitness', 3, 'Which chewing muscle is often called the strongest for its size?', 'Masseter', array['Tongue', 'Diaphragm', 'Deltoid'], '', ''),
  ('fitness', 1, 'What''s the longest bone in the human body?', 'Femur', array['Tibia', 'Humerus', 'Spine'], '', ''),
  ('fitness', 2, 'Where is the smallest bone in your body?', 'In your ear', array['In your pinky toe', 'In your nose', 'In your wrist'], 'The stapes is about 3 mm long.', ''),
  ('fitness', 1, 'What''s a typical resting heart rate for adults?', '60–100 bpm', array['30–50 bpm', '100–140 bpm', '140–180 bpm'], 'Many fit athletes sit lower.', 'American Heart Association'),
  ('fitness', 2, 'What''s the common rule of thumb for estimating max heart rate?', '220 minus your age', array['200 minus your age', '180 plus your age', '160 minus half your age'], 'Hound uses a watch''s own highs when it has them.', ''),
  ('fitness', 2, 'Who is the burpee named after?', 'A physiologist, Royal H. Burpee', array['A seed company', 'A Navy SEAL', 'A gym chain'], 'He created it as a fitness test in the 1930s.', ''),
  ('fitness', 1, 'Pilates is named after whom?', 'Joseph Pilates', array['A Roman general', 'A yoga teacher', 'A town in Italy'], 'He developed it in the early 1900s.', ''),
  ('fitness', 1, 'Yoga began in which country?', 'India', array['China', 'Japan', 'Tibet'], '', ''),
  ('fitness', 1, '''Downward dog'' is a pose from what?', 'Yoga', array['Pilates', 'Tai chi', 'Barre'], 'Dogs do it too, usually after a nap.', ''),
  ('fitness', 1, 'Tai chi began in which country?', 'China', array['Japan', 'Korea', 'Thailand'], '', ''),
  ('fitness', 1, 'About how long does the Tour de France last?', 'Three weeks', array['One week', 'Two days', 'Two months'], 'It has 21 stages.', ''),
  ('fitness', 1, 'What color jersey does the Tour de France leader wear?', 'Yellow', array['Green', 'Polka dot', 'White'], '', ''),
  ('fitness', 2, 'Who wears the polka-dot jersey in the Tour de France?', 'The best climber', array['The best sprinter', 'The youngest rider', 'The overall leader'], '', ''),
  ('fitness', 3, 'How far is the swim in a full Ironman triathlon?', '2.4 miles', array['1 mile', '0.5 miles', '5 miles'], '', 'Ironman'),
  ('fitness', 3, 'How far is the bike leg of a full Ironman?', '112 miles', array['56 miles', '100 miles', '140 miles'], '', 'Ironman'),
  ('fitness', 2, 'How does a full Ironman triathlon end?', 'With a full marathon', array['With a half marathon', 'With a 10K', 'With a 5K'], '', 'Ironman'),
  ('fitness', 1, 'What''s the order of a triathlon?', 'Swim, bike, run', array['Run, bike, swim', 'Bike, swim, run', 'Swim, run, bike'], '', ''),
  ('fitness', 1, 'How long is an Olympic swimming pool?', '50 meters', array['25 meters', '100 meters', '75 meters'], '', ''),
  ('fitness', 1, 'Who has won the most Olympic gold medals?', 'Michael Phelps', array['Usain Bolt', 'Carl Lewis', 'Mark Spitz'], 'He won 23 golds.', ''),
  ('fitness', 2, 'What''s Usain Bolt''s 100 m world record?', '9.58 seconds', array['9.69 seconds', '9.79 seconds', '9.88 seconds'], 'Set in Berlin in 2009.', 'World Athletics'),
  ('fitness', 1, 'In running, what does ''PR'' stand for?', 'Personal record', array['Pace rate', 'Practice run', 'Peak rhythm'], 'Also called a PB, personal best.', ''),
  ('fitness', 2, '''Fartlek'', a kind of run, means what in Swedish?', 'Speed play', array['Long and slow', 'Hill sprint', 'Rest day'], '', ''),
  ('fitness', 1, 'What does HIIT stand for?', 'High-intensity interval training', array['Heavy iron interval training', 'High-impact indoor training', 'Hold it, it''s tough'], '', ''),
  ('fitness', 1, 'In the gym, a ''rep'' is short for what?', 'Repetition', array['Rest period', 'Replay', 'Report'], '', ''),
  ('fitness', 1, 'Which lift is done lying on a bench?', 'Bench press', array['Deadlift', 'Squat', 'Bent-over row'], '', ''),
  ('fitness', 1, 'Where does a deadlift start?', 'On the floor', array['At your shoulders', 'Overhead', 'On a bench'], '', ''),
  ('fitness', 1, 'A plank mainly works which part of you?', 'Your core', array['Your calves', 'Your biceps', 'Your neck'], '', ''),
  ('fitness', 2, 'The 10,000-steps goal began with a pedometer sold in which country?', 'Japan', array['The United States', 'Germany', 'Sweden'], 'It was called the manpo-kei, ''10,000-step meter'', in 1965.', ''),
  ('fitness', 1, 'About how many steps does an average adult take in a mile?', 'About 2,000', array['About 500', 'About 5,000', 'About 10,000'], 'It depends on your stride.', ''),
  ('fitness', 1, 'What''s normal body temperature in Celsius?', '37°C', array['35°C', '39°C', '40°C'], 'That''s 98.6°F.', ''),
  ('fitness', 1, 'Sunlight helps your skin make which vitamin?', 'Vitamin D', array['Vitamin C', 'Vitamin B12', 'Vitamin A'], '', ''),
  ('fitness', 2, 'What does VO2 max measure?', 'The most oxygen your body can use', array['Your highest heart rate', 'How big your lungs are', 'How fast you can sprint'], '', ''),
  ('fitness', 1, 'Sumo wrestling is the national sport of which country?', 'Japan', array['China', 'Korea', 'Mongolia'], '', ''),
  ('fitness', 3, 'The Boston Marathon, the oldest yearly marathon, was first run in what year?', '1897', array['1920', '1950', '1870'], '', 'Boston Athletic Association'),
  ('fitness', 2, 'Which of these is NOT a World Marathon Major?', 'Paris', array['Berlin', 'Tokyo', 'Chicago'], '', 'World Marathon Majors'),
  ('fitness', 1, 'A spin class is done on what?', 'A stationary bike', array['A treadmill', 'A rowing machine', 'An elliptical'], '', ''),
  ('fitness', 2, 'What''s another name for an indoor rowing machine?', 'An erg', array['An elliptical', 'A stepper', 'A glider'], 'Short for ergometer.', ''),
  ('fitness', 1, 'Where were the first modern Olympics held in 1896?', 'Athens', array['Paris', 'London', 'Rome'], '', 'IOC'),
  ('fitness', 1, 'Which city hosts the 2028 Summer Olympics?', 'Los Angeles', array['Brisbane', 'Paris', 'Tokyo'], 'Brisbane hosts in 2032.', 'IOC'),
  ('fitness', 1, 'How many Olympic rings are there?', 'Five', array['Four', 'Six', 'Seven'], '', 'IOC'),
  ('fitness', 1, 'How many events are in a decathlon?', 'Ten', array['Seven', 'Five', 'Twelve'], 'The heptathlon has seven.', ''),
  ('fitness', 2, 'How long is an NBA game, not counting overtime?', '48 minutes', array['40 minutes', '60 minutes', '90 minutes'], 'Four 12-minute quarters.', 'NBA'),
  ('fitness', 1, 'How long is a soccer match, not counting added time?', '90 minutes', array['60 minutes', '80 minutes', '120 minutes'], '', ''),
  ('fitness', 1, 'How many players does each soccer team have on the field?', '11', array['9', '10', '12'], '', ''),
  ('fitness', 1, 'How many holes does a standard round of golf have?', '18', array['9', '12', '21'], '', ''),
  ('fitness', 1, 'In golf, one under par on a hole is called what?', 'Birdie', array['Eagle', 'Bogey', 'Albatross'], '', ''),
  ('fitness', 1, 'In golf, two under par on a hole is called what?', 'Eagle', array['Birdie', 'Bogey', 'Condor'], '', ''),
  ('fitness', 1, 'What''s a perfect score in ten-pin bowling?', '300', array['200', '250', '400'], 'Twelve strikes in a row.', ''),
  ('fitness', 1, 'How high is a regulation basketball rim?', '10 feet', array['8 feet', '9 feet', '12 feet'], '', 'NBA'),
  ('fitness', 2, 'How far is the free-throw line from the backboard?', '15 feet', array['10 feet', '12 feet', '19 feet'], '', 'NBA'),
  ('fitness', 3, 'How far is the NBA three-point line at the top of the arc?', '23 feet 9 inches', array['19 feet 9 inches', '21 feet', '25 feet'], 'It''s 22 feet in the corners.', 'NBA'),
  ('fitness', 1, 'How many pins are in ten-pin bowling?', '10', array['9', '12', '8'], '', ''),
  ('fitness', 1, 'Which swimming stroke is usually the fastest?', 'Freestyle', array['Butterfly', 'Backstroke', 'Breaststroke'], '', ''),
  ('fitness', 1, 'Which muscles do squats mainly work?', 'Legs and glutes', array['Chest and arms', 'Neck and shoulders', 'Forearms'], '', ''),
  ('fitness', 2, 'Which muscle makes a ''six-pack''?', 'Rectus abdominis', array['Obliques', 'Transverse abdominis', 'Serratus'], '', ''),
  ('fitness', 1, 'Where are your ''lats''?', 'Your back', array['Your chest', 'Your thighs', 'Your neck'], 'Latissimus dorsi, the widest muscle of the back.', ''),
  ('fitness', 1, 'Where are your ''delts''?', 'Your shoulders', array['Your back', 'Your calves', 'Your stomach'], '', ''),
  ('fitness', 2, 'More than half your bones are in your what?', 'Hands and feet', array['Skull and spine', 'Ribs', 'Arms and legs'], 'Each foot has 26 bones; each hand 27.', ''),
  ('fitness', 1, 'About how much of an adult''s body is water?', 'About 60%', array['About 30%', 'About 45%', 'About 85%'], '', 'USGS'),
  ('fitness', 2, 'About how many muscles are in the human body?', 'Over 600', array['About 100', '206', 'About 2,000'], '', ''),
  ('fitness', 1, 'The Achilles tendon connects your calf to what?', 'Your heel bone', array['Your knee', 'Your toes', 'Your shin'], '', ''),
  ('fitness', 1, 'What''s the proper name for your kneecap?', 'Patella', array['Tibia', 'Fibula', 'Scapula'], '', ''),
  ('fitness', 1, 'What''s the proper name for your shoulder blade?', 'Scapula', array['Clavicle', 'Sternum', 'Humerus'], '', ''),
  ('fitness', 1, 'The ''clean and jerk'' is from which sport?', 'Weightlifting', array['Gymnastics', 'Rowing', 'Wrestling'], '', ''),
  ('fitness', 1, 'A race longer than a marathon is called what?', 'An ultramarathon', array['A super marathon', 'A mega race', 'An Ironman'], '', ''),
  ('fitness', 3, 'The Comrades Marathon, about 55 miles, is run in which country?', 'South Africa', array['Kenya', 'Australia', 'Greece'], '', ''),
  ('fitness', 3, 'In 2023, who set the men''s marathon world record of 2:00:35 in Chicago?', 'Kelvin Kiptum', array['Eliud Kipchoge', 'Kenenisa Bekele', 'Mo Farah'], '', 'World Athletics'),
  ('fitness', 3, 'In 2024, who set the women''s marathon world record of 2:09:56 in Chicago?', 'Ruth Chepngetich', array['Tigst Assefa', 'Brigid Kosgei', 'Paula Radcliffe'], '', 'World Athletics'),
  ('fitness', 2, 'In cricket, how many balls are in an over?', '6', array['4', '8', '10'], '', ''),
  ('fitness', 2, 'How many players are on a baseball team''s field on defense?', '9', array['8', '10', '11'], '', ''),
  ('fitness', 2, 'How many periods are in an NHL hockey game?', 'Three', array['Two', 'Four', 'Five'], '', 'NHL'),
  ('fitness', 1, 'What does a pedometer count?', 'Steps', array['Heartbeats', 'Calories', 'Breaths'], '', ''),
  ('food', 1, 'Which fruit wears its seeds on the outside?', 'Strawberry', array['Raspberry', 'Blueberry', 'Kiwi'], 'About 200 on each berry.', ''),
  ('food', 2, 'Botanically, a banana is a what?', 'Berry', array['Nut', 'Vegetable', 'Legume'], 'Strawberries, oddly, are not true berries.', ''),
  ('food', 1, 'Peanuts are actually what?', 'Legumes', array['Tree nuts', 'Palm seeds', 'Berries'], 'They grow underground, like beans'' cousins.', ''),
  ('food', 1, 'Which country grows the most coffee?', 'Brazil', array['Colombia', 'Vietnam', 'Ethiopia'], '', ''),
  ('food', 2, 'Where did the coffee plant come from?', 'Ethiopia', array['Brazil', 'Colombia', 'Indonesia'], '', ''),
  ('food', 1, 'Oranges are famous for which vitamin?', 'Vitamin C', array['Vitamin D', 'Vitamin K', 'Vitamin B12'], '', ''),
  ('food', 2, 'Sushi rice is seasoned with which vinegar?', 'Rice vinegar', array['Malt vinegar', 'Apple cider vinegar', 'Balsamic vinegar'], 'Plus a little sugar and salt.', ''),
  ('food', 1, 'What''s the main ingredient in guacamole?', 'Avocado', array['Peas', 'Green tomato', 'Cucumber'], '', ''),
  ('food', 1, 'Hummus is made mostly from what?', 'Chickpeas', array['Lentils', 'White beans', 'Peas'], '', ''),
  ('food', 1, 'Tofu is made from what?', 'Soybeans', array['Chickpeas', 'Rice', 'Wheat'], '', ''),
  ('food', 1, 'Marzipan is made from which nut?', 'Almond', array['Cashew', 'Pistachio', 'Hazelnut'], '', ''),
  ('food', 1, 'Which nut is in Nutella?', 'Hazelnut', array['Almond', 'Peanut', 'Walnut'], '', ''),
  ('food', 2, 'Botanically, quinoa is a what?', 'Seed', array['Cereal grass', 'Nut', 'Bean'], 'It''s related to spinach and beets.', ''),
  ('food', 2, 'How many calories are in one gram of protein?', '4', array['9', '7', '2'], 'Carbs are 4 too.', 'USDA'),
  ('food', 2, 'How many calories are in one gram of fat?', '9', array['4', '7', '12'], '', 'USDA'),
  ('food', 1, 'Which food can last thousands of years sealed?', 'Honey', array['Bread', 'Butter', 'Peanut butter'], 'Edible honey has been found in ancient Egyptian tombs.', ''),
  ('food', 1, 'Bees make honey from what?', 'Nectar', array['Pollen', 'Tree sap', 'Dew'], '', ''),
  ('food', 2, 'Saffron comes from what?', 'A crocus flower', array['Tree bark', 'A seed pod', 'A root'], 'Each flower gives only three threads.', ''),
  ('food', 1, 'Which is the most expensive spice by weight?', 'Saffron', array['Vanilla', 'Cardamom', 'Cinnamon'], '', ''),
  ('food', 2, 'Vanilla comes from which kind of plant?', 'An orchid', array['A bean plant', 'A tree bark', 'A lily'], '', ''),
  ('food', 1, 'Cinnamon comes from which part of a tree?', 'Bark', array['Seeds', 'Flowers', 'Roots'], '', ''),
  ('food', 2, 'Most ''wasabi'' served outside Japan is mostly what?', 'Horseradish', array['Ginger', 'Green chili', 'Real wasabi root'], 'Real wasabi is rare and costly.', ''),
  ('food', 1, 'The Scoville scale measures what?', 'Spicy heat', array['Sweetness', 'Sourness', 'Saltiness'], '', ''),
  ('food', 2, 'Which compound makes chili peppers hot?', 'Capsaicin', array['Caffeine', 'Menthol', 'Citric acid'], '', ''),
  ('food', 1, 'Pizza Margherita comes from which Italian city?', 'Naples', array['Rome', 'Milan', 'Venice'], '', ''),
  ('food', 1, 'Paella comes from which country?', 'Spain', array['Italy', 'Portugal', 'Mexico'], 'From Valencia.', ''),
  ('food', 1, 'Kimchi is a staple of which country?', 'Korea', array['Japan', 'China', 'Thailand'], '', ''),
  ('food', 1, 'Pho, a noodle soup, comes from which country?', 'Vietnam', array['Thailand', 'China', 'Cambodia'], '', ''),
  ('food', 2, 'Which strong-smelling fruit is called the ''king of fruits'' in Southeast Asia?', 'Durian', array['Jackfruit', 'Mango', 'Lychee'], 'Some hotels and trains ban it.', ''),
  ('food', 2, 'What''s the largest fruit that grows on trees?', 'Jackfruit', array['Durian', 'Coconut', 'Pomelo'], 'One can weigh over 80 pounds.', ''),
  ('food', 1, 'Potatoes first came from where?', 'South America', array['Ireland', 'Russia', 'Germany'], 'From the Andes in Peru and Bolivia.', ''),
  ('food', 2, 'Tomatoes first came from where?', 'The Americas', array['Italy', 'Spain', 'Greece'], '', ''),
  ('food', 1, 'Chocolate is made from the seeds of which tree?', 'Cacao', array['Carob', 'Coffee', 'Coconut'], '', ''),
  ('food', 2, 'What color were the first cultivated carrots?', 'Purple', array['Orange', 'Red', 'Green'], 'Orange carrots became common in the 1600s.', ''),
  ('food', 1, 'What gave Popeye his strength?', 'Spinach', array['Kale', 'Broccoli', 'Peas'], '', ''),
  ('food', 2, 'The part of broccoli we eat is mostly what?', 'Flower buds', array['Leaves', 'Roots', 'Seeds'], '', ''),
  ('food', 3, 'Cashew nuts grow hanging from what?', 'A cashew apple', array['A palm tree''s shell', 'Underground roots', 'A pea-like pod'], 'The shell around it is toxic to touch.', ''),
  ('food', 3, 'About how long does a pineapple take to grow?', 'About 2 years', array['3 months', '6 months', '5 years'], '', ''),
  ('food', 2, 'What decides the color of an egg''s shell?', 'The hen''s breed', array['The hen''s diet', 'How fresh it is', 'How healthy it is'], '', 'USDA'),
  ('food', 2, 'What sets the color of an egg''s yolk?', 'The hen''s diet', array['The hen''s age', 'The shell''s color', 'How long it''s boiled'], '', ''),
  ('food', 2, 'Traditional caviar comes from which fish?', 'Sturgeon', array['Salmon', 'Tuna', 'Cod'], '', ''),
  ('food', 1, 'What makes bread dough rise?', 'Yeast making gas', array['Salt', 'Sugar alone', 'Cold air'], 'The yeast gives off carbon dioxide.', ''),
  ('food', 1, 'Sourdough bread rises with what?', 'A wild yeast starter', array['Baking soda', 'Eggs', 'Beer'], '', ''),
  ('food', 3, 'What''s the medical name for ice-cream ''brain freeze''?', 'Sphenopalatine ganglioneuralgia', array['Cerebral frigidity', 'Glacial cephalgia', 'Hypothermic migraine'], '', ''),
  ('food', 1, 'At sea level, water boils at what temperature?', '212°F', array['200°F', '180°F', '250°F'], 'That''s 100°C.', ''),
  ('food', 1, 'How many teaspoons are in a tablespoon?', '3', array['2', '4', '5'], '', ''),
  ('food', 2, 'How many cups are in a quart?', '4', array['2', '3', '8'], '', ''),
  ('food', 2, 'Green tea and black tea come from what?', 'The same plant', array['Different trees', 'Different mints', 'Different seaweeds'], 'Camellia sinensis; it''s how the leaves are handled that differs.', ''),
  ('food', 1, 'Matcha is a powdered form of what?', 'Green tea', array['Seaweed', 'Spinach', 'Mint'], '', ''),
  ('food', 2, 'A coffee ''bean'' is really what?', 'The seed of a fruit', array['A bean', 'A nut', 'A dried berry skin'], 'Coffee grows in red fruit called cherries.', ''),
  ('food', 1, 'Traditional Scottish porridge is made from what?', 'Oats', array['Rice', 'Corn', 'Barley'], '', ''),
  ('food', 2, 'Kombucha is fermented what?', 'Tea', array['Milk', 'Cabbage', 'Apple juice'], '', ''),
  ('food', 3, 'Where did kiwifruit originally come from?', 'China', array['New Zealand', 'Australia', 'Chile'], 'It was once called the Chinese gooseberry.', ''),
  ('food', 1, 'Which drink is made by fermenting grapes?', 'Wine', array['Beer', 'Cider', 'Sake'], '', ''),
  ('food', 2, 'Which country is the world''s biggest producer of olive oil?', 'Spain', array['Italy', 'Greece', 'Turkey'], '', ''),
  ('food', 1, 'Which fruit is used to make guava jam?', 'Guava', array['Papaya', 'Mango', 'Fig'], 'Sometimes the question is easy.', ''),
  ('food', 2, 'Which vegetable has the nickname ''lady''s fingers''?', 'Okra', array['Asparagus', 'Green beans', 'Celery'], '', ''),
  ('food', 2, 'Wasabi, mustard and horseradish are in which plant family?', 'Cabbage family', array['Mint family', 'Onion family', 'Daisy family'], '', ''),
  ('food', 1, 'Which nut is used to make pesto alla genovese?', 'Pine nuts', array['Peanuts', 'Pecans', 'Macadamias'], '', ''),
  ('food', 2, 'Bananas are naturally high in which mineral?', 'Potassium', array['Iron', 'Iodine', 'Zinc'], '', 'USDA'),
  ('world', 1, 'What''s the largest ocean?', 'Pacific', array['Atlantic', 'Indian', 'Arctic'], '', ''),
  ('world', 1, 'What''s the tallest mountain above sea level?', 'Mount Everest', array['K2', 'Kilimanjaro', 'Denali'], 'About 29,032 feet.', ''),
  ('world', 1, 'What''s the smallest country in the world?', 'Vatican City', array['Monaco', 'San Marino', 'Liechtenstein'], '', ''),
  ('world', 1, 'Which country has the most people?', 'India', array['China', 'United States', 'Indonesia'], 'India passed China in 2023.', 'UN'),
  ('world', 1, 'What''s the largest country by area?', 'Russia', array['Canada', 'China', 'United States'], '', ''),
  ('world', 1, 'What''s the capital of Australia?', 'Canberra', array['Sydney', 'Melbourne', 'Perth'], '', ''),
  ('world', 1, 'What''s the capital of Canada?', 'Ottawa', array['Toronto', 'Montreal', 'Vancouver'], '', ''),
  ('world', 2, 'What''s the capital of Brazil?', 'Brasília', array['Rio de Janeiro', 'São Paulo', 'Salvador'], 'It was built from scratch and opened in 1960.', ''),
  ('world', 2, 'What''s the capital of Nigeria?', 'Abuja', array['Lagos', 'Kano', 'Ibadan'], 'Lagos is its biggest city.', ''),
  ('world', 1, 'What''s the capital of India?', 'New Delhi', array['Mumbai', 'Kolkata', 'Bengaluru'], '', ''),
  ('world', 2, 'What''s the capital of Vietnam?', 'Hanoi', array['Ho Chi Minh City', 'Da Nang', 'Hue'], '', ''),
  ('world', 2, 'What''s the capital of Ghana?', 'Accra', array['Kumasi', 'Tamale', 'Cape Coast'], '', ''),
  ('world', 2, 'Which continent has the most countries?', 'Africa', array['Asia', 'Europe', 'South America'], 'It has 54.', ''),
  ('world', 1, 'What''s the largest hot desert?', 'Sahara', array['Gobi', 'Kalahari', 'Arabian'], 'Antarctica is the largest desert of all.', ''),
  ('world', 1, 'The Great Barrier Reef is off which country?', 'Australia', array['Indonesia', 'Philippines', 'New Zealand'], '', ''),
  ('world', 1, 'Machu Picchu is in which country?', 'Peru', array['Bolivia', 'Chile', 'Mexico'], '', ''),
  ('world', 3, 'Counting its territories, which country has the most time zones?', 'France', array['Russia', 'United States', 'United Kingdom'], 'Twelve, thanks to its overseas territories.', ''),
  ('world', 2, 'Mount Kilimanjaro is in which country?', 'Tanzania', array['Kenya', 'Uganda', 'Ethiopia'], '', ''),
  ('world', 1, 'Which city is called the Big Apple?', 'New York', array['Chicago', 'Los Angeles', 'Boston'], '', ''),
  ('world', 1, 'Which river runs through Cairo?', 'Nile', array['Tigris', 'Jordan', 'Congo'], '', ''),
  ('world', 1, 'Which country is shaped like a boot?', 'Italy', array['Greece', 'Spain', 'Portugal'], '', ''),
  ('world', 1, 'The Christ the Redeemer statue overlooks which city?', 'Rio de Janeiro', array['São Paulo', 'Lima', 'Buenos Aires'], '', ''),
  ('world', 2, 'Which language has the most native speakers?', 'Mandarin Chinese', array['English', 'Spanish', 'Hindi'], '', ''),
  ('world', 1, 'Which country is called the land of fire and ice?', 'Iceland', array['Norway', 'Greenland', 'Chile'], '', ''),
  ('world', 1, 'Stonehenge is in which country?', 'England', array['Ireland', 'Scotland', 'France'], '', ''),
  ('world', 1, 'Which country gave the US the Statue of Liberty?', 'France', array['England', 'Spain', 'Italy'], '', ''),
  ('world', 2, 'How many miles around is Earth at the equator, about?', '24,901', array['12,500', '40,075', '93,000'], 'In kilometers it''s about 40,075.', 'NASA'),
  ('world', 1, 'Tokyo is the capital of which country?', 'Japan', array['China', 'South Korea', 'Thailand'], '', ''),
  ('world', 2, 'Which city is the biggest in Vietnam?', 'Ho Chi Minh City', array['Hanoi', 'Da Nang', 'Hue'], '', ''),
  ('world', 2, 'Which is Nigeria''s biggest city?', 'Lagos', array['Abuja', 'Kano', 'Accra'], '', ''),
  ('world', 1, 'On which continent is Egypt?', 'Africa', array['Asia', 'Europe', 'Oceania'], 'Its Sinai Peninsula reaches into Asia.', ''),
  ('world', 2, 'Which country has the most lakes?', 'Canada', array['Finland', 'Russia', 'United States'], '', ''),
  ('hound', 1, 'In Hound, what counts every kind of movement, steps and workouts together?', 'Move points', array['Paw Coins', 'Treats', 'XP'], 'Walkers, riders and lifters all score.', 'Hound'),
  ('hound', 1, 'In Hound, one Move point is worth what?', 'One step', array['One minute', 'One calorie', 'One mile'], 'A workout earns its minutes times its activity''s rate.', 'Hound'),
  ('hound', 1, 'What does Hound''s Kennel shop take?', 'Bones', array['Paw Coins', 'Treats', 'Kibble'], '', 'Hound'),
  ('hound', 1, 'In Fetch Trail, what lets you keep running after a crash?', 'A Golden Bone', array['A Treat magnet', 'Spring paws', 'A Rocket'], 'Up to five a run.', 'Hound'),
  ('hound', 3, 'In Fetch Trail, how often does a fence with dog doors cross the trail?', 'Every 300 m', array['Every 100 m', 'Every 500 m', 'Every 1,000 m'], 'Behind a door: +150 m, a treat room or a squirrel chase.', 'Hound'),
  ('hound', 2, 'Which Fetch Trail power-up forgives one crash?', 'Shield', array['Slow-mo', '2× Treats', 'Rocket'], 'It lasts 10 seconds.', 'Hound'),
  ('hound', 2, 'How many tiles are in a full Bone Pile?', '144', array['100', '72', '120'], 'Four of each of 34 types, and 8 bonus tiles.', 'Hound'),
  ('hound', 3, 'In Bone Pile, a match within how many seconds of the last one builds your combo?', '3', array['1', '5', '10'], 'Up to ×5.', 'Hound'),
  ('hound', 2, 'What''s the top tier of Hound''s weekly leagues?', 'Diamond', array['Platinum', 'Gold', 'Ruby'], 'Bronze, Silver, Gold, Platinum, Diamond.', 'Hound'),
  ('hound', 3, 'What''s par for Putt-Putt''s 18 holes?', '51', array['54', '72', '36'], '', 'Hound'),
  ('hound', 2, 'Walk Around the World''s pool is 24,901 miles. What is that?', 'Earth''s way round at the equator', array['The distance to the Moon', 'Every US highway end to end', 'The Nile there and back'], '', 'Hound'),
  ('hound', 3, 'After New York, what''s the first stop on Walk Around the World?', 'Rio de Janeiro', array['London', 'Lagos', 'Paris'], '', 'Hound'),
  ('hound', 3, 'Breathless minutes count time at what share of your max heart rate or more?', '75%', array['50%', '60%', '90%'], '', 'Hound'),
  ('hound', 3, 'Hound''s fasting streak counts any fast at least as long as which plan?', '12:12', array['16:8', '18:6', '20:4'], 'On plan or not.', 'Hound'),
  ('hound', 3, 'From what day of a fasting streak do a fast''s Bones double?', 'Day 30', array['Day 7', 'Day 14', 'Day 100'], '×1.5 from day 7.', 'Hound'),
  ('hound', 2, 'In Hound Range, what does a bull''s-eye score?', '×3', array['×2', '×5', '×10'], 'The middle ring ×2, the outer ×1.', 'Hound'),
  ('hound', 2, 'In Hound Range, which club covers about 150 to 210 yards?', 'Driver', array['Wedge', 'Iron', 'Putter'], '', 'Hound'),
  ('hound', 2, 'In the 3-Point Contest, how many racks of balls go round the arc?', 'Five', array['Four', 'Six', 'Three'], 'Five balls on each.', 'Hound'),
  ('hound', 2, 'In the 3-Point Contest, what''s a money ball worth?', '2 points', array['3 points', '1 point', '5 points'], '', 'Hound'),
  ('hound', 2, 'In Hound Dunk, how many judges score each dunk?', 'Five', array['Three', 'Seven', 'One'], 'All hounds.', 'Hound'),
  ('hound', 2, 'In Hound Pinball, spelling which word on the lanes starts multiball?', 'H-O-U-N-D', array['B-O-N-E-S', 'F-E-T-C-H', 'P-A-W-S'], '', 'Hound'),
  ('hound', 3, 'Pair streaks pay Bones at 7 days, 30 days and when?', '100 days', array['50 days', '60 days', '365 days'], 'To both of you.', 'Hound'),
  ('hound', 2, 'In Hound Chess, what is the rook?', 'A doghouse', array['A fire hydrant', 'A bone', 'A tennis ball'], '', 'Hound'),
  ('hound', 1, 'In Hound Chess, what are the pawns?', 'Puppies', array['Bones', 'Balls', 'Cats'], '', 'Hound'),
  ('hound', 2, 'Hound Chess in 3D has two sets: Hound and what?', 'Marble', array['Wood', 'Glass', 'Gold'], '', 'Hound'),
  ('hound', 3, 'In Breakaway, how many tacklers are on the field?', '12', array['11', '10', '15'], 'About a third dive low.', 'Hound'),
  ('hound', 2, 'In Breakaway, how many lanes can you run in?', '5', array['3', '4', '7'], '', 'Hound'),
  ('hound', 3, 'In Fetch Trail, which Move points fill your bag with Spring paws?', 'Strength', array['Cardio', 'Steps', 'Any kind'], 'Cardio brings the Treat magnet.', 'Hound'),
  ('hound', 1, 'In H-O-R-S-E, what happens when you spell the whole word?', 'You''re out', array['You win', 'You start over', 'You get a free shot'], '', 'Hound'),
  ('hound', 1, 'How many frames are in a Kennel Lanes game?', '10', array['12', '8', '5'], 'Scored like real bowling.', 'Hound'),
  ('hound', 2, 'How many Bones does your first Fetch Trail run each day pay?', '25', array['10', '50', '100'], 'Bone Pile pays its own 25.', 'Hound'),
  ('hound', 2, 'How many garden plots does your Kennel have?', 'Three', array['One', 'Five', 'Six'], '', 'Hound')
) as v(cat, level, question, answer, wrong, fact, source)
on conflict (norm) do nothing;
