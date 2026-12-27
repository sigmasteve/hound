-- 0513: Hound Legends' own notifications (the game's project, Dec 2026; Steve
-- there picked "Calls, gifts and Old Thunder" for the game's 1.2.0 build).
--
-- Until now hg_call's push (0510) went only to phones with Hound on them. The
-- game registers its own push tokens here, in game.push_tokens, never in
-- device_push_tokens: every Hound push reads that table, and a game token in it
-- would get all of Hound's fitness messages. Nothing here changes a Hound push.
--
--   hg_push_on(p_token text, p_platform text, p_app text default null)
--       -> hg_push_state(). p_platform 'ios' | 'ipad' | 'android'. p_app is
--       the game's own build id ('production', 'staging', ...), so tokens from
--       two Expo projects are never sent in one request. Like
--       claim_push_token: the token belongs to whoever is signed in now.
--   hg_push_off(p_token text) -> void. At sign-out, or when the phone's
--       permission goes. Only the caller's own token.
--   hg_push_state() -> { on, calls, gifts, visits }, all booleans. on false:
--       every kind is off in Admin for this person, so the game hides it all.
--       calls is the same switch as hg_set_calls and Hound's Settings ->
--       Notifications -> Game invites from friends.
--   hg_push_set(p_calls, p_gifts, p_visits boolean) -> hg_push_state().
--       A null keeps that switch as it is.
--   hg_push_tap(p_push uuid) -> void. A gift's or a visit's push was tapped
--       (data.pushId); a call's tap is note_game_call_tap(callId, 'game'), as
--       Hound's.
--
-- The messages, each { type, pushId, ... } in the push's data:
--   game_call  hg_call (0510). If the friend has a game token it goes there and
--              not to Hound (one call is one message); else to Hound as before.
--              data { type, pushId, callId, game, fromUserId }.
--   game_gift  "Sky left something at your doghouse": a friend left a print or
--              a gift (hg_leave). One a day a person, 9 AM to 8 PM their time,
--              never while they're playing (the game opened, or saved, in the
--              last playing_min minutes); one left outside those waits for the
--              next run. data { type, pushId, fromUserId }.
--   game_boss  "Old Thunder is in the valley": once a visit a person, in their
--              9 AM to 8 PM, while it's on and not beaten, never to someone who
--              has opened the game since it began. Testers only while the visit
--              is. data { type, pushId, eventId }.
-- Each has an Admin switch, on to start (game.push_config). Test accounts and
-- real ones never reach each other. No words a player typed, no "come back".
-- pg_cron 'hound-game-pushes' every 15 minutes (hg_push_tick).
--
-- Sound: a call 'howl.wav' on the game's 'calls' channel, a gift or a visit
-- 'default' on 'valley'.
--
-- send-game-push (an Edge Function) sends what Postgres hands it, grouped by
-- app, and drops a token Expo answers DeviceNotRegistered
-- (hg_push_drop_tokens). Deploy it with this migration:
--   supabase functions deploy send-game-push
--
-- Admin -> Hound Game -> Game notifications: admin_hg_push_overview(),
-- admin_hg_set_push(...).
--
-- Run this once, after 0512, in the SQL Editor.

create table if not exists game.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'ipad', 'android')),
  app text not null default 'production' check (app ~ '^[a-z0-9_-]{1,30}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists game_push_tokens_user on game.push_tokens (user_id);
alter table game.push_tokens enable row level security;

create table if not exists game.push_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  gifts boolean not null default true,
  visits boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table game.push_prefs enable row level security;

create table if not exists game.push_config (
  id boolean primary key default true check (id),
  gifts_enabled boolean not null default true,
  visits_enabled boolean not null default true,
  from_hour int not null default 9 check (from_hour between 0 and 23),
  to_hour int not null default 20 check (to_hour between 1 and 24),
  playing_min int not null default 15 check (playing_min between 0 and 240),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  check (from_hour < to_hour)
);
insert into game.push_config (id) values (true) on conflict (id) do nothing;
alter table game.push_config enable row level security;

-- Every push sent to a game phone, for the limits and Admin's counts.
create table if not exists game.pushes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('call', 'gift', 'boss')),
  ref text,          -- the call's id, the visitor's id, the visit's id
  day date not null, -- their own day
  tokens int not null default 0,
  sent_at timestamptz not null default now(),
  tapped_at timestamptz
);
create unique index if not exists game_pushes_gift_day on game.pushes (user_id, day) where kind = 'gift';
create unique index if not exists game_pushes_boss_once on game.pushes (user_id, ref) where kind = 'boss';
create index if not exists game_pushes_sent on game.pushes (sent_at);
alter table game.pushes enable row level security;

revoke all on game.push_tokens, game.push_prefs, game.push_config, game.pushes from public, anon, authenticated;

-- Which way each call went (0510's were all Hound's).
alter table game.calls add column if not exists via text not null default 'hound' check (via in ('hound', 'game'));

-- ── Helpers ──

create or replace function public.hg_has_game_push(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from game.push_tokens t where t.user_id = p_user);
$$;
revoke execute on function public.hg_has_game_push(uuid) from public, anon, authenticated;

create or replace function public.hg_local_now(p_user uuid)
returns timestamp
language sql
stable
security definer set search_path = public
as $$
  select now() at time zone coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = p_user),
                                     'America/New_York');
$$;
revoke execute on function public.hg_local_now(uuid) from public, anon, authenticated;

-- In their 9 AM to 8 PM (Admin's hours).
create or replace function public.hg_push_hours_ok(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select extract(hour from public.hg_local_now(p_user)) >= c.from_hour
     and extract(hour from public.hg_local_now(p_user)) < c.to_hour
  from game.push_config c where c.id;
$$;
revoke execute on function public.hg_push_hours_ok(uuid) from public, anon, authenticated;

-- Playing now: the game said hello, or saved, in the last playing_min minutes.
create or replace function public.hg_playing(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from game.players g, game.push_config c
                  where c.id and g.user_id = p_user and g.last_at > now() - make_interval(mins => c.playing_min))
      or exists (select 1 from game.saves s, game.push_config c
                  where c.id and s.user_id = p_user and s.updated_at > now() - make_interval(mins => c.playing_min));
$$;
revoke execute on function public.hg_playing(uuid) from public, anon, authenticated;

create or replace function public.hg_boss_name(p_boss text)
returns text
language sql
immutable
as $$
  select case p_boss when 'thunder' then 'Old Thunder' else 'A big visitor' end;
$$;
revoke execute on function public.hg_boss_name(text) from public, anon, authenticated;

-- Logs a push and hands it to send-game-push: every game token the person has,
-- with { type, pushId } added to the data. Returns the push's id, or null when
-- they have no game token.
create or replace function public.hg_push_send(p_user uuid, p_kind text, p_ref text, p_type text,
                                               p_body text, p_data jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid;
  v_msgs jsonb;
  v_n int;
begin
  select count(*) into v_n from game.push_tokens t where t.user_id = p_user;
  if v_n = 0 then
    return null;
  end if;
  insert into game.pushes (user_id, kind, ref, day, tokens)
  values (p_user, p_kind, p_ref, public.hg_local_now(p_user)::date, v_n)
  returning id into v_id;
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'app', t.app, 'title', 'Hound Legends', 'body', p_body,
           'sound', case when p_kind = 'call' then 'howl.wav' else 'default' end,
           'channelId', case when p_kind = 'call' then 'calls' else 'valley' end,
           'data', coalesce(p_data, '{}'::jsonb) || jsonb_build_object('type', p_type, 'pushId', v_id)))
    into v_msgs
    from game.push_tokens t where t.user_id = p_user;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-game-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('messages', v_msgs));
  exception when others then
    null;
  end;
  return v_id;
end;
$$;
revoke execute on function public.hg_push_send(uuid, text, text, text, text, jsonb) from public, anon, authenticated;

-- send-game-push: tokens Expo says are gone.
create or replace function public.hg_push_drop_tokens(p_tokens text[])
returns int
language sql
security definer set search_path = public
as $$
  with d as (delete from game.push_tokens where token = any (p_tokens) returning 1)
  select count(*)::int from d;
$$;
revoke execute on function public.hg_push_drop_tokens(text[]) from public, anon, authenticated;
grant execute on function public.hg_push_drop_tokens(text[]) to service_role;

-- ── The phone's side ──

create or replace function public.hg_push_state()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c game.push_config;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  select * into c from game.push_config where id;
  return jsonb_build_object(
    -- false: nothing to show (every kind is off in Admin for this person).
    'on', c.gifts_enabled or c.visits_enabled
          or coalesce((select k.enabled from game.call_config k where k.id), false) or public.hg_boss_tester(me),
    'calls', coalesce((select p.alert_game_call_push_enabled from public.profiles p where p.id = me), true),
    'gifts', coalesce((select x.gifts from game.push_prefs x where x.user_id = me), true),
    'visits', coalesce((select x.visits from game.push_prefs x where x.user_id = me), true));
end;
$$;
revoke execute on function public.hg_push_state() from public, anon;
grant execute on function public.hg_push_state() to authenticated;

create or replace function public.hg_push_on(p_token text, p_platform text, p_app text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[^\]]{1,200}\]$' then
    raise exception 'That is not a push token.';
  end if;
  if p_platform is null or p_platform not in ('ios', 'ipad', 'android') then
    raise exception 'A phone is ios, ipad or android.';
  end if;
  if p_app is not null and p_app !~ '^[a-z0-9_-]{1,30}$' then
    raise exception 'That is not an app name.';
  end if;
  insert into game.push_tokens (token, user_id, platform, app)
  values (p_token, me, p_platform, coalesce(p_app, 'production'))
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, app = excluded.app, updated_at = now();
  -- Ten phones at most: the oldest goes.
  delete from game.push_tokens t
   where t.user_id = me
     and t.token not in (select x.token from game.push_tokens x where x.user_id = me
                          order by x.updated_at desc limit 10);
  return public.hg_push_state();
end;
$$;
revoke execute on function public.hg_push_on(text, text, text) from public, anon;
grant execute on function public.hg_push_on(text, text, text) to authenticated;

create or replace function public.hg_push_off(p_token text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  delete from game.push_tokens where token = p_token and user_id = auth.uid();
end;
$$;
revoke execute on function public.hg_push_off(text) from public, anon;
grant execute on function public.hg_push_off(text) to authenticated;

create or replace function public.hg_push_set(p_calls boolean, p_gifts boolean, p_visits boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_calls is not null then
    update public.profiles set alert_game_call_push_enabled = p_calls where id = me;
  end if;
  if p_gifts is not null or p_visits is not null then
    insert into game.push_prefs as x (user_id, gifts, visits)
    values (me, coalesce(p_gifts, true), coalesce(p_visits, true))
    on conflict (user_id) do update
      set gifts = coalesce(p_gifts, x.gifts), visits = coalesce(p_visits, x.visits), updated_at = now();
  end if;
  return public.hg_push_state();
end;
$$;
revoke execute on function public.hg_push_set(boolean, boolean, boolean) from public, anon;
grant execute on function public.hg_push_set(boolean, boolean, boolean) to authenticated;

create or replace function public.hg_push_tap(p_push uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  update game.pushes set tapped_at = now()
   where id = p_push and user_id = auth.uid() and tapped_at is null;
end;
$$;
revoke execute on function public.hg_push_tap(uuid) from public, anon;
grant execute on function public.hg_push_tap(uuid) to authenticated;

-- ── Calls prefer the game ──

-- 0510's rule, with either kind of phone: a game token needs only "Game invites
-- from friends"; a Hound phone alone needs "Nudges, reactions & trash talk" too.
create or replace function public.hg_call_can(p_me uuid, p_friend uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_me is not null and p_friend is not null and p_me <> p_friend
     and exists (select 1 from public.friendships f
                  where f.status = 'accepted' and not f.auto
                    and least(f.requester_id, f.recipient_id) = least(p_me, p_friend)
                    and greatest(f.requester_id, f.recipient_id) = greatest(p_me, p_friend))
     and not public.social_blocked(p_me, p_friend)
     and exists (select 1 from game.players g where g.user_id = p_friend)
     and coalesce((select p.alert_game_call_push_enabled
                          and (public.hg_has_game_push(p_friend)
                               or (p.alert_social_push_enabled
                                   and exists (select 1 from public.device_push_tokens t where t.user_id = p_friend)))
                   from public.profiles p where p.id = p_friend), false)
     and public.is_test_account(p_me) = public.is_test_account(p_friend);
$$;
revoke execute on function public.hg_call_can(uuid, uuid) from public, anon, authenticated;

create or replace function public.hg_call_line(p_game text, p_name text)
returns text
language sql
immutable
as $$
  select case p_game
    when 'flag' then p_name || ' wants to play capture the flag'
    when 'crates' then p_name || ' wants to raid with you'
    else p_name || ' is in the valley. Come play' end;
$$;
revoke execute on function public.hg_call_line(text, text) from public, anon, authenticated;

create or replace function public.hg_call(p_friend uuid, p_game text, p_day date)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_day date;
  c game.call_config;
  tz text;
  loc timestamp;
  my_tz text;
  v_id uuid;
  v_name text;
begin
  v_day := public.hg_day(p_day);
  if p_game is null or p_game not in ('flag', 'crates', 'play') then
    raise exception 'A call is flag, crates or play.';
  end if;
  select * into c from game.call_config where id;
  if not c.enabled and not (public.hg_boss_tester(me) and public.hg_boss_tester(p_friend)) then
    perform public.hg_call_miss('off');
    return jsonb_build_object('sent', false, 'why', 'off', 'next_at', null);
  end if;
  if not public.hg_call_can(me, p_friend) then
    perform public.hg_call_miss('cant');
    return jsonb_build_object('sent', false, 'why', 'cant', 'next_at', null);
  end if;
  perform pg_advisory_xact_lock(hashtext('hg_call'), hashtext(me::text));
  my_tz := coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = me), 'America/New_York');
  if (select count(*) from game.calls k where k.from_user = me and k.day = v_day) >= c.sent_day then
    perform public.hg_call_miss('sent_limit');
    return jsonb_build_object('sent', false, 'why', 'sent_limit', 'next_at', ((v_day + 1)::timestamp at time zone my_tz));
  end if;
  if exists (select 1 from game.calls k where k.from_user = me and k.to_user = p_friend
              and k.sent_at > now() - make_interval(mins => c.friend_gap_min)) then
    perform public.hg_call_miss('friend_wait');
    return jsonb_build_object('sent', false, 'why', 'friend_wait', 'next_at', public.hg_call_next_at(me, p_friend));
  end if;
  tz := coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = p_friend), 'America/New_York');
  loc := now() at time zone tz;
  if extract(hour from loc) < c.quiet_to or extract(hour from loc) >= c.quiet_from then
    perform public.hg_call_miss('quiet');
    return jsonb_build_object('sent', false, 'why', 'quiet', 'next_at', public.hg_call_next_at(me, p_friend));
  end if;
  if (select count(*) from game.calls k where k.to_user = p_friend and k.to_day = loc::date) >= c.received_day then
    perform public.hg_call_miss('their_limit');
    return jsonb_build_object('sent', false, 'why', 'their_limit', 'next_at', public.hg_call_next_at(me, p_friend));
  end if;
  v_name := public.board_name(p_friend, me);
  if public.hg_has_game_push(p_friend) then
    insert into game.calls (from_user, to_user, game, day, to_day, via)
    values (me, p_friend, p_game, v_day, loc::date, 'game')
    returning id into v_id;
    perform public.hg_push_send(p_friend, 'call', v_id::text, 'game_call',
      public.hg_call_line(p_game, coalesce(nullif(btrim(v_name), ''), 'A friend')),
      jsonb_build_object('callId', v_id, 'game', p_game, 'fromUserId', me));
  else
    insert into game.calls (from_user, to_user, game, day, to_day)
    values (me, p_friend, p_game, v_day, loc::date)
    returning id into v_id;
    perform public.social_notify(jsonb_build_object(
      'kind', 'game_call', 'from_user', me, 'to_user', p_friend, 'challenge_id', null,
      'game', p_game, 'call_id', v_id, 'name', v_name));
  end if;
  return jsonb_build_object('sent', true, 'why', null, 'id', v_id,
                            'next_at', now() + make_interval(mins => c.friend_gap_min));
end;
$$;
revoke execute on function public.hg_call(uuid, text, date) from public, anon;
grant execute on function public.hg_call(uuid, text, date) to authenticated;

-- ── Gifts ──

-- A print or a gift waiting at p_owner's doghouse, from a friend, newer than
-- their last gift push: the push, if it's allowed now. Returns its id.
create or replace function public.hg_gift_push(p_owner uuid)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  c game.push_config;
  l game.left_at_home;
  v_day date;
begin
  select * into c from game.push_config where id;
  if not c.gifts_enabled
     or not public.hg_has_game_push(p_owner)
     or not coalesce((select x.gifts from game.push_prefs x where x.user_id = p_owner), true)
     or not public.hg_push_hours_ok(p_owner)
     or public.hg_playing(p_owner) then
    return null;
  end if;
  v_day := public.hg_local_now(p_owner)::date;
  if exists (select 1 from game.pushes p where p.user_id = p_owner and p.kind = 'gift' and p.day = v_day) then
    return null;
  end if;
  select * into l from game.left_at_home x
   where x.owner_id = p_owner and x.taken_at is null and x.wiped_at is null
     and x.at > now() - interval '2 days'
     and x.at > coalesce((select max(p.sent_at) from game.pushes p where p.user_id = p_owner and p.kind = 'gift'),
                         '-infinity'::timestamptz)
     and public.hg_are_friends(p_owner, x.visitor_id)
     and public.is_test_account(p_owner) = public.is_test_account(x.visitor_id)
   order by x.at desc limit 1;
  if l.id is null then
    return null;
  end if;
  return public.hg_push_send(p_owner, 'gift', l.visitor_id::text, 'game_gift',
    coalesce(nullif(btrim(public.board_name(p_owner, l.visitor_id)), ''), 'A friend') || ' left something at your doghouse',
    jsonb_build_object('fromUserId', l.visitor_id));
exception when unique_violation then
  return null;
end;
$$;
revoke execute on function public.hg_gift_push(uuid) from public, anon, authenticated;

create or replace function public.hg_on_left_at_home()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  begin
    perform public.hg_gift_push(new.owner_id);
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke execute on function public.hg_on_left_at_home() from public, anon, authenticated;

drop trigger if exists hg_left_at_home_push on game.left_at_home;
create trigger hg_left_at_home_push after insert on game.left_at_home
  for each row execute function public.hg_on_left_at_home();

-- ── Old Thunder ──

-- Everyone with a game phone who should hear a visit has begun. Returns how
-- many were sent.
create or replace function public.hg_boss_push_due()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c game.push_config;
  e game.boss_events;
  u uuid;
  n int := 0;
begin
  select * into c from game.push_config where id;
  if not c.visits_enabled then
    return 0;
  end if;
  for e in select * from game.boss_events b
            where b.enabled and b.beaten_at is null and now() < b.ends_at
              and (now() >= b.starts_at or b.testers_only)
  loop
    for u in
      select distinct t.user_id from game.push_tokens t
       where public.hg_boss_visible(e, t.user_id)
         and public.hg_boss_started(e, t.user_id)
         and coalesce((select x.visits from game.push_prefs x where x.user_id = t.user_id), true)
         and not exists (select 1 from game.pushes p where p.user_id = t.user_id and p.kind = 'boss' and p.ref = e.id)
         -- They've opened the game since it began: they've seen him.
         and not exists (select 1 from game.players g where g.user_id = t.user_id
                          and g.last_at >= least(e.starts_at, now() - make_interval(mins => c.playing_min)))
         and public.hg_push_hours_ok(t.user_id)
    loop
      begin
        if public.hg_push_send(u, 'boss', e.id, 'game_boss', public.hg_boss_name(e.boss) || ' is in the valley',
                               jsonb_build_object('eventId', e.id)) is not null then
          n := n + 1;
        end if;
      exception when unique_violation then
        null;
      end;
    end loop;
  end loop;
  return n;
end;
$$;
revoke execute on function public.hg_boss_push_due() from public, anon, authenticated;

-- Every 15 minutes: gifts that waited for the hours, or for a game to close,
-- and visits that have begun.
create or replace function public.hg_push_tick()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  o uuid;
  g int := 0;
begin
  for o in
    select distinct x.owner_id from game.left_at_home x
     where x.taken_at is null and x.wiped_at is null and x.at > now() - interval '2 days'
       and public.hg_has_game_push(x.owner_id)
  loop
    if public.hg_gift_push(o) is not null then
      g := g + 1;
    end if;
  end loop;
  return jsonb_build_object('gifts', g, 'visits', public.hg_boss_push_due());
end;
$$;
revoke execute on function public.hg_push_tick() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('hound-game-pushes') where exists (select 1 from cron.job where jobname = 'hound-game-pushes');
  perform cron.schedule('hound-game-pushes', '4,19,34,49 * * * *', $c$ select public.hg_push_tick(); $c$);
end $$;

-- ── Admin ──

create or replace function public.admin_hg_push_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.push_config;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from game.push_config where id;
  return (
    with t as (select * from game.push_tokens where not public.is_test_account(user_id)),
         k as (select * from game.pushes where sent_at >= since and not public.is_test_account(user_id))
    select jsonb_build_object(
      'config', jsonb_build_object('gifts_enabled', c.gifts_enabled, 'visits_enabled', c.visits_enabled,
        'from_hour', c.from_hour, 'to_hour', c.to_hour, 'playing_min', c.playing_min, 'updated_at', c.updated_at),
      'phones', jsonb_build_object(
        'people', (select count(distinct user_id) from t),
        'ios', (select count(*) from t where platform = 'ios'),
        'ipad', (select count(*) from t where platform = 'ipad'),
        'android', (select count(*) from t where platform = 'android')),
      'kinds', jsonb_build_object(
        'call', jsonb_build_object(
          'sent', (select count(*) from k where kind = 'call'),
          'people', (select count(distinct user_id) from k where kind = 'call'),
          'tapped', (select count(*) from game.calls x where x.via = 'game' and x.sent_at >= since
                       and x.tapped_at is not null and not public.is_test_account(x.to_user)),
          'to_hound', (select count(*) from game.calls x where x.via = 'hound' and x.sent_at >= since
                         and not public.is_test_account(x.to_user))),
        'gift', jsonb_build_object(
          'sent', (select count(*) from k where kind = 'gift'),
          'people', (select count(distinct user_id) from k where kind = 'gift'),
          'tapped', (select count(*) from k where kind = 'gift' and tapped_at is not null)),
        'boss', jsonb_build_object(
          'sent', (select count(*) from k where kind = 'boss'),
          'people', (select count(distinct user_id) from k where kind = 'boss'),
          'tapped', (select count(*) from k where kind = 'boss' and tapped_at is not null))),
      'switched_off', jsonb_build_object(
        'calls', (select count(distinct t.user_id) from t join public.profiles p on p.id = t.user_id
                   where not p.alert_game_call_push_enabled),
        'gifts', (select count(distinct t.user_id) from t join game.push_prefs x on x.user_id = t.user_id where not x.gifts),
        'visits', (select count(distinct t.user_id) from t join game.push_prefs x on x.user_id = t.user_id where not x.visits)))
  );
end;
$$;
revoke execute on function public.admin_hg_push_overview() from public, anon;
grant execute on function public.admin_hg_push_overview() to authenticated;

create or replace function public.admin_hg_set_push(p_gifts boolean, p_visits boolean,
                                                    p_from_hour int, p_to_hour int, p_playing_min int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if coalesce(p_from_hour, (select from_hour from game.push_config where id))
     >= coalesce(p_to_hour, (select to_hour from game.push_config where id)) then
    raise exception 'Notifications end after they start.';
  end if;
  update game.push_config
     set gifts_enabled = coalesce(p_gifts, gifts_enabled),
         visits_enabled = coalesce(p_visits, visits_enabled),
         from_hour = coalesce(p_from_hour, from_hour),
         to_hour = coalesce(p_to_hour, to_hour),
         playing_min = coalesce(p_playing_min, playing_min),
         updated_at = now(), updated_by = auth.uid()
   where id;
  return public.admin_hg_push_overview();
end;
$$;
revoke execute on function public.admin_hg_set_push(boolean, boolean, int, int, int) from public, anon;
grant execute on function public.admin_hg_set_push(boolean, boolean, int, int, int) to authenticated;

-- To undo (0510's hg_call and hg_call_can come back by running their part of
-- 0510 again):
-- select cron.unschedule('hound-game-pushes');
-- drop trigger hg_left_at_home_push on game.left_at_home;
-- drop function public.admin_hg_set_push(boolean, boolean, int, int, int);
-- drop function public.admin_hg_push_overview();
-- drop function public.hg_push_tick(); drop function public.hg_boss_push_due();
-- drop function public.hg_on_left_at_home(); drop function public.hg_gift_push(uuid);
-- drop function public.hg_call_line(text, text);
-- drop function public.hg_push_tap(uuid); drop function public.hg_push_set(boolean, boolean, boolean);
-- drop function public.hg_push_off(text); drop function public.hg_push_on(text, text, text);
-- drop function public.hg_push_state(); drop function public.hg_push_drop_tokens(text[]);
-- drop function public.hg_push_send(uuid, text, text, text, text, jsonb);
-- drop function public.hg_boss_name(text); drop function public.hg_playing(uuid);
-- drop function public.hg_push_hours_ok(uuid); drop function public.hg_local_now(uuid);
-- drop function public.hg_has_game_push(uuid);
-- alter table game.calls drop column via;
-- drop table game.pushes; drop table game.push_config; drop table game.push_prefs; drop table game.push_tokens;
