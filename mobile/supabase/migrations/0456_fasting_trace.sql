-- Hound: fasts that go missing (Steve, Dec 2026: an Android user "had two
-- instances of the app forgetting I started the fast the night before").
-- The server had neither fast and nothing told us why: a start that never
-- arrived and one cancelled in its first 15 minutes (fasting_cancel deletes
-- the row) look the same. And the next morning they couldn't put the fast
-- back: a start, or a fix to one, went back 12 hours at most.
--
--   fasting_begin   a fast can start up to 24 hours back (was 12).
--   fasting_fix     the fast you're on can move its start up to 24 hours
--                   before you pressed Start (was 12).
--   fasting_log     every fast started, ended, fixed or cancelled (a
--                   trigger on fasts), and from the app a start or cancel
--                   that failed (note_fasting_event). 90 days.
--   admin_fasting_log(p_user)  a person's last 30 days of it, newest first.
--
-- Run this once, after 0455, in the SQL Editor.

create or replace function public.fasting_begin(p_user uuid, p_plan_hours int, p_started_at timestamptz, p_pack uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  st timestamptz := coalesce(p_started_at, now());
  id uuid;
begin
  if p_plan_hours is null or p_plan_hours < 12 or p_plan_hours > 24 then
    raise exception 'A plan is 12 to 24 hours.';
  end if;
  if st > now() + interval '1 minute' or st < now() - interval '24 hours' then
    raise exception 'You can start a fast up to 24 hours back.';
  end if;
  if exists (select 1 from public.fasts f where f.user_id = p_user and f.ended_at is null) then
    raise exception 'You''re already fasting.';
  end if;
  -- Not over a fast you've already ended.
  if exists (select 1 from public.fasts f where f.user_id = p_user and f.ended_at > st) then
    raise exception 'That''s before your last fast ended.';
  end if;
  insert into public.fasts (user_id, goal_hours, started_at, pack_id)
    values (p_user, p_plan_hours, least(st, now()), p_pack) returning fasts.id into id;
  update public.fasting_profiles set plan_hours = p_plan_hours, updated_at = now() where user_id = p_user;
  return id;
end;
$$;
revoke execute on function public.fasting_begin(uuid, int, timestamptz, uuid) from public, anon, authenticated;

create or replace function public.fasting_fix(p_fast_id uuid, p_started_at timestamptz, p_ended_at timestamptz default null, p_local_date date default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  f public.fasts;
  end_utc date;
begin
  perform public.fasting_require_ok(me);
  select * into f from public.fasts where id = p_fast_id and user_id = me;
  if f.id is null then
    raise exception 'That fast isn''t yours.';
  end if;
  if f.ended_at is null and p_ended_at is not null then
    raise exception 'End it with End fast.';
  end if;
  if f.ended_at is not null and f.ended_at < now() - interval '7 days' then
    raise exception 'You can fix fasts from the last 7 days.';
  end if;
  if p_started_at < f.created_at - interval '24 hours' then
    raise exception 'A fast can start up to 24 hours before you pressed Start.';
  end if;
  if f.ended_at is not null then
    if p_ended_at is null then
      raise exception 'Pick when it ended.';
    end if;
    end_utc := (p_ended_at at time zone 'utc')::date;
    if p_local_date is null or p_local_date < end_utc - 1 or p_local_date > end_utc + 1 then
      raise exception 'Invalid date.';
    end if;
  end if;
  return public.fasting_apply_fix(f.id, p_started_at, p_ended_at, case when f.ended_at is null then null else p_local_date end, me, false);
end;
$$;
revoke execute on function public.fasting_fix(uuid, timestamptz, timestamptz, date) from public, anon;
grant execute on function public.fasting_fix(uuid, timestamptz, timestamptz, date) to authenticated;

-- ── The log ──

create table if not exists public.fasting_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  -- start, end, fix, cancel (from the fasts table); start_failed,
  -- cancel_failed, end_failed (from the app).
  kind text not null check (kind in ('start', 'end', 'fix', 'cancel', 'start_failed', 'end_failed', 'cancel_failed')),
  fast_id uuid,
  started_at timestamptz,
  ended_at timestamptz,
  -- Who did it: the person, or someone else (an admin's fix or delete).
  by_self boolean,
  -- The app's error, or where it was tapped ('fasting', 'today', 'watch').
  detail text,
  platform text,
  app_version text
);
create index if not exists fasting_log_user_at on public.fasting_log (user_id, at desc);
create index if not exists fasting_log_at on public.fasting_log (at);
alter table public.fasting_log enable row level security;
revoke all on public.fasting_log from anon, authenticated;

create or replace function public.fasting_log_trigger()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.fasting_log (user_id, kind, fast_id, started_at, by_self)
      values (new.user_id, 'start', new.id, new.started_at, me is null or me = new.user_id);
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.fasting_log (user_id, kind, fast_id, started_at, ended_at, by_self)
      values (old.user_id, 'cancel', old.id, old.started_at, old.ended_at, me is null or me = old.user_id);
    return old;
  end if;
  -- An update: ending it, or its times fixed. Bones, feel and the rest
  -- aren't news.
  if old.ended_at is null and new.ended_at is not null then
    insert into public.fasting_log (user_id, kind, fast_id, started_at, ended_at, by_self)
      values (new.user_id, 'end', new.id, new.started_at, new.ended_at, me is null or me = new.user_id);
  elsif old.started_at is distinct from new.started_at or (old.ended_at is not null and old.ended_at is distinct from new.ended_at) then
    insert into public.fasting_log (user_id, kind, fast_id, started_at, ended_at, by_self, detail)
      values (new.user_id, 'fix', new.id, new.started_at, new.ended_at, me is null or me = new.user_id,
              'was ' || old.started_at::text || coalesce(' to ' || old.ended_at::text, ''));
  end if;
  return new;
exception when others then
  -- The log never stops a fast.
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function public.fasting_log_trigger() from public, anon, authenticated;

drop trigger if exists fasts_log on public.fasts;
create trigger fasts_log
  after insert or update or delete on public.fasts
  for each row execute function public.fasting_log_trigger();

-- From the app: a start, end or cancel that failed, with its error.
create or replace function public.note_fasting_event(p_kind text, p_detail text default null, p_platform text default null, p_version text default null)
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
  if p_kind is null or p_kind not in ('start_failed', 'end_failed', 'cancel_failed') then
    raise exception 'Unknown event.';
  end if;
  -- Enough for a person's day, never a flood.
  if (select count(*) from public.fasting_log where user_id = me and at > now() - interval '1 day') >= 200 then
    return;
  end if;
  insert into public.fasting_log (user_id, kind, by_self, detail, platform, app_version)
    values (me, p_kind, true, left(p_detail, 300),
            case when p_platform in ('ios', 'android', 'web') then p_platform end, left(p_version, 20));
  delete from public.fasting_log where at < now() - interval '90 days';
end;
$$;
revoke execute on function public.note_fasting_event(text, text, text, text) from public, anon;
grant execute on function public.note_fasting_event(text, text, text, text) to authenticated;

-- Admin: a person's last 30 days of the log, newest first.
create or replace function public.admin_fasting_log(p_user uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', l.at, 'kind', l.kind, 'fast_id', l.fast_id, 'started_at', l.started_at,
             'ended_at', l.ended_at, 'by_self', l.by_self, 'detail', l.detail,
             'platform', l.platform, 'app_version', l.app_version) order by l.at desc, l.id desc)
      from public.fasting_log l
     where l.user_id = p_user and l.at > now() - interval '30 days'
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_fasting_log(uuid) from public, anon;
grant execute on function public.admin_fasting_log(uuid) to authenticated;

-- Undo:
--   drop trigger fasts_log on public.fasts;
--   drop function public.fasting_log_trigger(), public.note_fasting_event(text, text, text, text),
--     public.admin_fasting_log(uuid);
--   drop table public.fasting_log;
--   and 0261's fasting_begin and 0286's fasting_fix.
