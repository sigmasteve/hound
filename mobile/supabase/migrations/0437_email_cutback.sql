-- 0437: fewer emails, to people who'll read them (Steve, Dec 2026, looking at
-- Resend's log: "Need to figure out how to stop emails for folks who have not
-- logged in over time. We are wasting capacity and threshold by sending all
-- these messages out"; "build the email cutback").
--
-- The three daily emails (the 9 PM "Hound hasn't seen you today", the 6 PM
-- stale-data alert and the 8 PM standings) went to everyone with email on,
-- the default, however long since they last opened Hound, and alongside the
-- push with the same words. Now each daily sender asks `email_plan` who to
-- email:
--   - nobody whose address bounced or marked Hound as spam (`email_suppressions`,
--     filled by the `resend-webhook` Edge Function from Resend's events);
--   - nobody a push reaches (push first: a token and push on), so email is the
--     fallback for people without push;
--   - nobody who hasn't opened Hound for `active_days` (7). The 9 PM reminder
--     becomes a weekly "Hound misses you" for `winback_weeks` (4) more weeks,
--     then nothing; opening Hound again puts them back;
--   - no test accounts;
--   - and only while today's emails are under `daily_cap` less `reserve`
--     (the reserve keeps room for invites), and the month's under `monthly_cap`.
-- Invites and friend requests (the people asked for them) are never capped,
-- only skipped for a bounced address (`email_note`). Every decision is logged
-- (`email_log`, 90 days) for Admin → Overview → Status → Emails.

create table if not exists public.email_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,         -- the cutback's rules on
  active_days int not null default 7,
  winback_weeks int not null default 4,
  push_first boolean not null default true,
  daily_cap int not null default 100,
  monthly_cap int not null default 3000,
  reserve int not null default 20,
  kinds jsonb not null default '{"login_reminder": true, "stale_alert": true, "standings": true}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into public.email_config (id) values (true) on conflict do nothing;
alter table public.email_config enable row level security;
revoke all on public.email_config from anon, authenticated;

create table if not exists public.email_log (
  id bigserial primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  kind text not null,
  status text not null,   -- sent, winback, or why not: push, inactive, bounced, cap, off, test
  created_at timestamptz not null default now()
);
create index if not exists email_log_at on public.email_log (created_at);
create index if not exists email_log_user on public.email_log (user_id, created_at) where status in ('sent', 'winback');
alter table public.email_log enable row level security;
revoke all on public.email_log from anon, authenticated;

create table if not exists public.email_suppressions (
  email text primary key,            -- lower-cased
  reason text not null,              -- bounced, complained
  detail text,
  created_at timestamptz not null default now(),
  events int not null default 1
);
alter table public.email_suppressions enable row level security;
revoke all on public.email_suppressions from anon, authenticated;

-- Emails sent (or winbacks) since the start of the UTC day / month: Resend
-- counts by its own day, so the reserve leaves room for the difference.
create or replace function public.email_sent_since(p_since timestamptz)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(*)::int from public.email_log where created_at >= p_since and status in ('sent', 'winback');
$$;
revoke execute on function public.email_sent_since(timestamptz) from public, anon, authenticated;

-- Who to email of a daily sender's recipients. p_users are the people it
-- would email, p_push those of them a push reaches. Returns
-- {send: [uuid], winback: [uuid]} (winback ⊂ send: the weekly "misses you").
-- Called by the Edge Functions with the service role only.
create or replace function public.email_plan(p_kind text, p_users uuid[], p_push uuid[] default '{}')
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.email_config%rowtype;
  r record;
  v_status text;
  v_send uuid[] := '{}';
  v_win uuid[] := '{}';
  v_today int;
  v_month int;
  v_room int;
begin
  select * into c from public.email_config;
  delete from public.email_log where created_at < now() - interval '90 days';
  v_today := public.email_sent_since(date_trunc('day', now() at time zone 'utc') at time zone 'utc');
  v_month := public.email_sent_since(date_trunc('month', now() at time zone 'utc') at time zone 'utc');
  v_room := least(c.daily_cap - c.reserve - v_today, c.monthly_cap - c.reserve - v_month);

  for r in
    select p.id, p.email, p.last_active_at
    from public.profiles p
    where p.id = any (p_users)
    order by p.last_active_at desc nulls last   -- the most recently active first, if the cap bites
  loop
    v_status := null;
    if coalesce((c.kinds ->> p_kind)::boolean, true) = false then
      v_status := 'off';
    elsif public.is_test_account(r.id) then
      v_status := 'test';
    elsif r.email is null or exists (select 1 from public.email_suppressions s where s.email = lower(r.email)) then
      v_status := 'bounced';
    elsif c.enabled and c.push_first and r.id = any (coalesce(p_push, '{}')) then
      v_status := 'push';
    elsif c.enabled and (r.last_active_at is null or r.last_active_at < now() - make_interval(days => c.active_days)) then
      -- Gone quiet: the 9 PM reminder turns weekly for a few weeks, then stops.
      if p_kind = 'login_reminder'
         and r.last_active_at is not null
         and r.last_active_at >= now() - make_interval(days => c.active_days + 7 * c.winback_weeks)
         and not exists (select 1 from public.email_log l where l.user_id = r.id and l.status in ('sent', 'winback')
                           and l.created_at > now() - interval '7 days') then
        v_status := 'winback';
      else
        v_status := 'inactive';
      end if;
    else
      v_status := 'sent';
    end if;

    if v_status in ('sent', 'winback') and c.enabled then
      if v_room <= 0 then
        v_status := 'cap';
      else
        v_room := v_room - 1;
      end if;
    end if;

    insert into public.email_log (user_id, kind, status) values (r.id, p_kind, v_status);
    if v_status in ('sent', 'winback') then
      v_send := v_send || r.id;
      if v_status = 'winback' then v_win := v_win || r.id; end if;
    end if;
  end loop;
  return jsonb_build_object('send', to_jsonb(v_send), 'winback', to_jsonb(v_win));
end;
$$;
revoke execute on function public.email_plan(text, uuid[], uuid[]) from public, anon, authenticated;

-- An email someone asked for (an invite, a friend request, a team invite):
-- never capped, only skipped for an address that bounced. Logged so Admin's
-- counts are the whole of what went out. Returns whether to send.
create or replace function public.email_note(p_kind text, p_email text, p_user uuid default null)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  v_ok boolean;
begin
  v_ok := p_email is not null
    and not exists (select 1 from public.email_suppressions s where s.email = lower(trim(p_email)));
  insert into public.email_log (user_id, kind, status)
  values (p_user, p_kind, case when v_ok then 'sent' else 'bounced' end);
  return v_ok;
end;
$$;
revoke execute on function public.email_note(text, text, uuid) from public, anon, authenticated;

-- Resend says an address bounced (permanently) or someone marked us as spam.
create or replace function public.email_suppress(p_email text, p_reason text, p_detail text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_email is null or p_reason not in ('bounced', 'complained') then return; end if;
  insert into public.email_suppressions (email, reason, detail)
  values (lower(trim(p_email)), p_reason, left(p_detail, 300))
  on conflict (email) do update
    set events = public.email_suppressions.events + 1,
        reason = case when excluded.reason = 'complained' then 'complained' else public.email_suppressions.reason end,
        detail = coalesce(excluded.detail, public.email_suppressions.detail);
end;
$$;
revoke execute on function public.email_suppress(text, text, text) from public, anon, authenticated;

-- ── Admin ──

create or replace function public.admin_email_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.email_config%rowtype;
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_month timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.email_config;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'active_days', c.active_days, 'winback_weeks', c.winback_weeks,
      'push_first', c.push_first, 'daily_cap', c.daily_cap, 'monthly_cap', c.monthly_cap, 'reserve', c.reserve,
      'kinds', c.kinds),
    'today', public.email_sent_since(v_day),
    'month', public.email_sent_since(v_month),
    'today_by_kind', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, count(*)::int as n from public.email_log
        where created_at >= v_day and status in ('sent', 'winback') group by kind) x), '{}'::jsonb),
    -- What the rules held back over the last 7 days, and what went.
    'week', coalesce((select jsonb_object_agg(status, n) from (
        select status, count(*)::int as n from public.email_log
        where created_at > now() - interval '7 days' group by status) x), '{}'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'sent', s, 'held', h) order by d desc) from (
        select (created_at at time zone 'utc')::date as d,
               count(*) filter (where status in ('sent', 'winback'))::int as s,
               count(*) filter (where status not in ('sent', 'winback'))::int as h
        from public.email_log where created_at > now() - interval '14 days' group by 1) x), '[]'::jsonb),
    -- People the daily emails no longer reach because they've gone quiet.
    'quiet', (select count(*)::int from public.profiles p
              where not public.is_test_account(p.id)
                and (p.last_active_at is null or p.last_active_at < now() - make_interval(days => c.active_days))),
    'gone', (select count(*)::int from public.profiles p
             where not public.is_test_account(p.id)
               and (p.last_active_at is null
                    or p.last_active_at < now() - make_interval(days => c.active_days + 7 * c.winback_weeks))),
    'suppressed', (select count(*)::int from public.email_suppressions),
    'suppressions', coalesce((select jsonb_agg(jsonb_build_object('email', s.email, 'reason', s.reason, 'detail', s.detail,
        'at', s.created_at, 'events', s.events, 'relay', s.email like '%@privaterelay.appleid.com',
        'name', (select p.name from public.profiles p where lower(p.email) = s.email limit 1)) order by s.created_at desc)
      from (select * from public.email_suppressions order by created_at desc limit 100) s), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_email_overview() from public, anon;
grant execute on function public.admin_email_overview() to authenticated;

create or replace function public.admin_set_email_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.email_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    active_days = greatest(1, least(90, coalesce((p ->> 'active_days')::int, active_days))),
    winback_weeks = greatest(0, least(12, coalesce((p ->> 'winback_weeks')::int, winback_weeks))),
    push_first = coalesce((p ->> 'push_first')::boolean, push_first),
    daily_cap = greatest(10, least(100000, coalesce((p ->> 'daily_cap')::int, daily_cap))),
    monthly_cap = greatest(100, least(3000000, coalesce((p ->> 'monthly_cap')::int, monthly_cap))),
    reserve = greatest(0, least(1000, coalesce((p ->> 'reserve')::int, reserve))),
    kinds = case when jsonb_typeof(p -> 'kinds') = 'object' then kinds || (p -> 'kinds') else kinds end,
    updated_at = now()
  where id;
  return public.admin_email_overview();
end;
$$;
revoke execute on function public.admin_set_email_config(jsonb) from public, anon;
grant execute on function public.admin_set_email_config(jsonb) to authenticated;

-- Take an address off the list (they fixed their mailbox, or Apple's relay
-- now forwards Hound's mail).
create or replace function public.admin_email_unsuppress(p_email text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p_email = '*relay' then
    delete from public.email_suppressions where email like '%@privaterelay.appleid.com';
  else
    delete from public.email_suppressions where email = lower(trim(p_email));
  end if;
  return public.admin_email_overview();
end;
$$;
revoke execute on function public.admin_email_unsuppress(text) from public, anon;
grant execute on function public.admin_email_unsuppress(text) to authenticated;
