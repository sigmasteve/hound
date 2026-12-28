-- 0521: the new-user admin push says which app someone joined (Steve, Dec 28
-- 2026: "is there a way to indicate if they sign up for normal Hound or Hound
-- Legends?"; he picked N1 with the launch-week grouping, N2 later).
--
-- Until now 0077's trigger sent "New Hound user 🎉" the moment a profile was
-- made, before either app had opened, so it could never say which. Now the
-- sign-up waits in admin_signup_alerts until it's known:
--   Legends  game.players.made_here (hg_hello, 0486/0520), or a game email
--            sign-up's auth metadata from = 'hound-game'. Then up to
--            username_min (2) minutes more for the username the game asks for.
--   Hound    profiles.last_active_at (Hound's launch report on its first open).
--   neither  after unknown_min (10) minutes: "hasn't opened either app yet".
-- One alert a person. pg_cron 'hound-admin-signup-alerts' every minute
-- (admin_signup_tick) hands what's ready to send-admin-signup-alerts (kind
-- 'batch'). Launch week: while group_at (3) or more people signed up in the
-- last group_min (10) minutes, what's ready goes as one alert split by app, at
-- most one every group_min minutes.
--
-- Nothing is lost if a send fails: a row is only done when the function says
-- Expo took it (admin_signup_sent); otherwise it's handed over again after
-- retry_min (5) minutes, up to max_tries (12), and the daily summary lists
-- everyone regardless. Accounts made before this runs are never queued.
--
-- Each admin: profiles.admin_signup_hound / admin_signup_legends (both on),
-- under 0077's admin_signup_push. A person's Admin page: admin_signup_app_of().
-- The daily summary is split by app with who tried both (admin_signup_digest_json).
--
-- Deploy the function FIRST (it still takes 0077's calls), then run this:
--   supabase functions deploy send-admin-signup-alerts
--
-- Run this once, after 0520, in the SQL Editor.

create table if not exists public.admin_signup_alerts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  tries int not null default 0,
  sent_at timestamptz,
  app text check (app is null or app in ('hound', 'legends')),
  how text check (how is null or how in ('one', 'group', 'unknown'))
);
create index if not exists admin_signup_alerts_waiting on public.admin_signup_alerts (created_at) where sent_at is null;
alter table public.admin_signup_alerts enable row level security;

create table if not exists public.admin_signup_config (
  id boolean primary key default true check (id),
  username_min int not null default 2 check (username_min between 0 and 30),
  unknown_min int not null default 10 check (unknown_min between 1 and 120),
  group_at int not null default 3 check (group_at between 2 and 100),
  group_min int not null default 10 check (group_min between 1 and 120),
  retry_min int not null default 5 check (retry_min between 1 and 60),
  max_tries int not null default 12 check (max_tries between 1 and 100)
);
insert into public.admin_signup_config (id) values (true) on conflict do nothing;
alter table public.admin_signup_config enable row level security;

alter table public.profiles
  add column if not exists admin_signup_hound boolean not null default true,
  add column if not exists admin_signup_legends boolean not null default true;
grant update (admin_signup_hound, admin_signup_legends) on public.profiles to authenticated;

-- Which app a person joined, or null while neither has opened.
create or replace function public.admin_signup_app(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when exists (select 1 from game.players g where g.user_id = p_user and g.made_here)
      or exists (select 1 from auth.users u where u.id = p_user and u.raw_user_meta_data ->> 'from' = 'hound-game')
      then 'legends'
    when exists (select 1 from public.profiles p where p.id = p_user and p.last_active_at is not null)
      then 'hound'
  end;
$$;
revoke execute on function public.admin_signup_app(uuid) from public, anon, authenticated;

-- The phone they joined on: 'iPhone', 'iPad', 'Android' or null.
create or replace function public.admin_signup_phone(p_user uuid, p_app text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case
    when p_app = 'legends' then
      (select case public.hg_version_phone(g.version) when 'ios' then 'iPhone' when 'ipad' then 'iPad' when 'android' then 'Android' end
         from game.players g where g.user_id = p_user)
    else
      (select case when p.app_device = 'ipad' then 'iPad'
                   when p.app_platform = 'ios' then 'iPhone'
                   when p.app_platform = 'android' then 'Android' end
         from public.profiles p where p.id = p_user)
  end;
$$;
revoke execute on function public.admin_signup_phone(uuid, text) from public, anon, authenticated;

-- What the alert says about one person. name_default: "Hound user" or the start
-- of their email (0520), so the alert shows the username instead.
create or replace function public.admin_signup_person(p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'initials', p.initials, 'username', p.username, 'email', p.email,
    'created_at', p.created_at, 'app', a.app, 'phone', public.admin_signup_phone(p.id, a.app),
    'name_default', public.profile_name_is_default(p.id),
    'opened_both', (p.last_active_at is not null and exists (select 1 from game.players g where g.user_id = p.id)))
  from public.profiles p
  cross join lateral (select public.admin_signup_app(p.id) as app) a
  where p.id = p_user;
$$;
revoke execute on function public.admin_signup_person(uuid) from public, anon, authenticated;

create or replace function public.admin_signup_counts()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.profiles where not coalesce(is_test, false)),
    'legends', (select count(*) from game.players g join public.profiles p on p.id = g.user_id
                 where g.made_here and not coalesce(p.is_test, false)));
$$;
revoke execute on function public.admin_signup_counts() from public, anon, authenticated;

-- A new profile waits here instead of alerting at once (0077's trigger function,
-- same name, so the trigger itself is unchanged).
create or replace function public.profiles_after_insert_admin_alert()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    insert into public.admin_signup_alerts (user_id) values (new.id) on conflict do nothing;
  exception when others then
    -- Never let the alert stop a sign-up: fall back to 0077's instant alert.
    perform public.admin_signup_notify(new.id);
  end;
  return new;
end;
$$;
revoke execute on function public.profiles_after_insert_admin_alert() from public, anon, authenticated;

-- What's ready to go now: [{ id, app, how }]. how 'one' a person, 'group' with
-- the others in that call, 'unknown' (neither app after unknown_min). Claims
-- them, so a minute's tick never hands one over twice while it's being sent.
create or replace function public.admin_signup_ready()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.admin_signup_config;
  v_ready jsonb := '[]'::jsonb;
  v_burst boolean;
  v_group_wait boolean;
  r record;
begin
  select * into c from public.admin_signup_config where id;
  v_burst := (select count(*) from public.admin_signup_alerts
               where created_at > now() - make_interval(mins => c.group_min)) >= c.group_at;
  v_group_wait := exists (select 1 from public.admin_signup_alerts
                           where how = 'group' and sent_at > now() - make_interval(mins => c.group_min));
  for r in
    select x.user_id, x.created_at, public.admin_signup_app(x.user_id) as app, p.username,
           (select g.first_at from game.players g where g.user_id = x.user_id) as game_at
      from public.admin_signup_alerts x
      join public.profiles p on p.id = x.user_id
     where x.sent_at is null
       and x.tries < c.max_tries
       and (x.claimed_at is null or x.claimed_at < now() - make_interval(mins => c.retry_min))
     order by x.created_at
     for update of x skip locked
  loop
    if r.app = 'hound'
       or (r.app = 'legends' and (r.username is not null
           or coalesce(r.game_at, r.created_at) < now() - make_interval(mins => c.username_min)))
       or (r.app is null and r.created_at < now() - make_interval(mins => c.unknown_min)) then
      if v_burst and v_group_wait then
        continue; -- launch week: waits for the next grouped alert
      end if;
      v_ready := v_ready || jsonb_build_object('id', r.user_id, 'app', r.app,
        'how', case when v_burst then 'group' when r.app is null then 'unknown' else 'one' end);
      update public.admin_signup_alerts set claimed_at = now(), tries = tries + 1 where user_id = r.user_id;
    end if;
  end loop;
  return v_ready;
end;
$$;
revoke execute on function public.admin_signup_ready() from public, anon, authenticated;

-- Every minute.
create or replace function public.admin_signup_tick()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  v_ready jsonb := public.admin_signup_ready();
begin
  if jsonb_array_length(v_ready) = 0 then
    return 0;
  end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-admin-signup-alerts'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('kind', 'batch', 'people', v_ready));
  exception when others then
    null; -- claimed rows go again after retry_min
  end;
  return jsonb_array_length(v_ready);
end;
$$;
revoke execute on function public.admin_signup_tick() from public, anon, authenticated;

-- The function, once Expo has taken the alert (or no admin wanted it): done.
create or replace function public.admin_signup_sent(p_people jsonb)
returns int
language sql
security definer set search_path = public
as $$
  with d as (
    update public.admin_signup_alerts x
       set sent_at = now(), app = e.app, how = e.how
      from jsonb_to_recordset(p_people) as e(id uuid, app text, how text)
     where x.user_id = e.id and x.sent_at is null
    returning 1)
  select count(*)::int from d;
$$;
revoke execute on function public.admin_signup_sent(jsonb) from public, anon, authenticated;

-- What the function needs to word the alerts: { people: [...], total, legends }.
create or replace function public.admin_signup_batch_json(p_ids uuid[])
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'people', coalesce((select jsonb_agg(public.admin_signup_person(u) order by o)
                          from unnest(p_ids) with ordinality as t(u, o)
                         where exists (select 1 from public.profiles p where p.id = u)), '[]'::jsonb))
    || public.admin_signup_counts();
$$;
revoke execute on function public.admin_signup_batch_json(uuid[]) from public, anon, authenticated;

-- The daily summary, the last 24 hours: { people: [...], total, legends }.
create or replace function public.admin_signup_digest_json()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select public.admin_signup_batch_json(coalesce(
    (select array_agg(p.id order by p.created_at) from public.profiles p
      where p.created_at > now() - interval '24 hours'), '{}'));
$$;
revoke execute on function public.admin_signup_digest_json() from public, anon, authenticated;

grant execute on function public.admin_signup_sent(jsonb) to service_role;
grant execute on function public.admin_signup_batch_json(uuid[]) to service_role;
grant execute on function public.admin_signup_digest_json() to service_role;

-- A person's Admin page: 'hound', 'legends' or null, and whether they've opened both.
create or replace function public.admin_signup_app_of(p_user uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'app', public.admin_signup_app(p_user),
    'both', exists (select 1 from public.profiles p where p.id = p_user and p.last_active_at is not null)
            and exists (select 1 from game.players g where g.user_id = p_user));
end;
$$;
revoke execute on function public.admin_signup_app_of(uuid) from public, anon;
grant execute on function public.admin_signup_app_of(uuid) to authenticated;

do $$
begin
  perform cron.unschedule('hound-admin-signup-alerts') where exists (select 1 from cron.job where jobname = 'hound-admin-signup-alerts');
  perform cron.schedule('hound-admin-signup-alerts', '* * * * *', $c$ select public.admin_signup_tick(); $c$);
end $$;

-- To undo:
--   select cron.unschedule('hound-admin-signup-alerts');
--   create or replace function public.profiles_after_insert_admin_alert() returns trigger
--     language plpgsql security definer set search_path = public
--     as $f$ begin perform public.admin_signup_notify(new.id); return new; end; $f$;
--   drop function public.admin_signup_app_of(uuid), public.admin_signup_digest_json(),
--     public.admin_signup_batch_json(uuid[]), public.admin_signup_sent(jsonb), public.admin_signup_tick(),
--     public.admin_signup_ready(), public.admin_signup_counts(), public.admin_signup_person(uuid),
--     public.admin_signup_phone(uuid, text), public.admin_signup_app(uuid);
--   drop table public.admin_signup_alerts, public.admin_signup_config;
--   alter table public.profiles drop column admin_signup_hound, drop column admin_signup_legends;
