-- 0510: calling a friend into Hound Legends (the game's project, Dec 2026;
-- Steve, on the GC1-GC4 mock: "I'm good with this as a start").
--
-- A player taps a friend in the game and Hound sends that friend a push
-- (send-social-push's kind 'game_call'): "Hound Legends / Steve wants to play
-- capture the flag". The player never sends words: only which game.
--
--   hg_call(p_friend uuid, p_game text, p_day date) -> { sent, why, next_at, id }
--     p_game: 'flag' | 'crates' | 'play'. p_day: the phone's day (hg_day).
--     why, when not sent:
--       'off'          Admin's switch is off (admins and test accounts can
--                      still call each other while it is, to try it)
--       'cant'         not someone this player can call (see who below); one
--                      answer for all of it, so a friend's switch isn't shown
--       'friend_wait'  called this friend in the last friend_gap_min (120);
--                      next_at is when they can be called again
--       'sent_limit'   sent_day (5) calls today already; next_at their midnight
--       'their_limit'  the friend got received_day (3) today already
--       'quiet'        the friend's clock is outside quiet_to..quiet_from
--                      (9 AM to 8 PM); next_at their next 9 AM
--   hg_callable(p_day date default null) ->
--     { enabled, on, sent_left (null without p_day),
--       friends: [{ id, next_at }] }   next_at null: can call now
--     only friends who can be called at all. on is the caller's own switch.
--   hg_set_calls(p_on boolean) -> hg_callable(). The same switch as Hound's
--     Settings -> Notifications -> Game invites from friends
--     (profiles.alert_game_call_push_enabled).
--   note_game_call_tap(p_call uuid, p_opened text) -> Hound, when a call's push
--     is tapped: p_opened 'game' (Legends opened), 'download' (its download
--     link) or 'site' (houndchallenge.net/legends). The friend only; once.
--   legends_links() -> { ios, android } for Hound: where to get the game when it
--     isn't on the phone (game.version_config's links, either null).
--   admin_hg_calls_overview(), admin_hg_set_calls(...) -> Admin -> Hound Game
--     -> Game invites.
--
-- Who can be called: a friend (accepted, not an automatic first friendship,
-- not blocked either way) who has opened the game (game.players), with a phone
-- registered (device_push_tokens), "Nudges, reactions & trash talk" on and
-- "Game invites from friends" on. A test account and a real one never call
-- each other (two test accounts can, for trying it on staging).

create table if not exists game.call_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  friend_gap_min int not null default 120 check (friend_gap_min between 0 and 10080),
  sent_day int not null default 5 check (sent_day between 0 and 100),
  received_day int not null default 3 check (received_day between 0 and 100),
  quiet_from int not null default 20 check (quiet_from between 1 and 24),
  quiet_to int not null default 9 check (quiet_to between 0 and 23),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into game.call_config (id) values (true) on conflict (id) do nothing;
alter table game.call_config enable row level security;

create table if not exists game.calls (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  game text not null check (game in ('flag', 'crates', 'play')),
  day date not null,       -- the caller's day
  to_day date not null,    -- the friend's day when it went
  sent_at timestamptz not null default now(),
  tapped_at timestamptz,
  opened text check (opened in ('game', 'download', 'site'))
);
create index if not exists calls_from_idx on game.calls (from_user, day);
create index if not exists calls_to_idx on game.calls (to_user, to_day);
create index if not exists calls_pair_idx on game.calls (from_user, to_user, sent_at desc);
create index if not exists calls_sent_idx on game.calls (sent_at);
alter table game.calls enable row level security;

-- Calls that didn't go, by why, for Admin.
create table if not exists game.call_misses (
  day date not null,
  why text not null,
  n int not null default 0,
  primary key (day, why)
);
alter table game.call_misses enable row level security;

alter table public.profiles add column if not exists alert_game_call_push_enabled boolean not null default true;
grant update (alert_game_call_push_enabled) on public.profiles to authenticated;

-- Whether p_me can ever call p_friend (limits and the clock aside).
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
     and exists (select 1 from public.device_push_tokens t where t.user_id = p_friend)
     and coalesce((select p.alert_social_push_enabled and p.alert_game_call_push_enabled
                   from public.profiles p where p.id = p_friend), false)
     and public.is_test_account(p_me) = public.is_test_account(p_friend);
$$;
revoke execute on function public.hg_call_can(uuid, uuid) from public, anon, authenticated;

-- When p_friend can next be called by p_me: null for now.
create or replace function public.hg_call_next_at(p_me uuid, p_friend uuid)
returns timestamptz
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.call_config;
  tz text := coalesce((select nullif(p.time_zone, '') from public.profiles p where p.id = p_friend), 'America/New_York');
  loc timestamp := now() at time zone tz;
  v_last timestamptz;
  v_wait timestamptz;
  v_open timestamptz;
begin
  select * into c from game.call_config where id;
  select max(k.sent_at) into v_last from game.calls k where k.from_user = p_me and k.to_user = p_friend;
  if v_last is not null and v_last + make_interval(mins => c.friend_gap_min) > now() then
    v_wait := v_last + make_interval(mins => c.friend_gap_min);
  end if;
  -- Their quiet hours, or their day full: their next quiet_to o'clock.
  v_open := case when extract(hour from loc) < c.quiet_to then loc::date + make_interval(hours => c.quiet_to)
                 else loc::date + 1 + make_interval(hours => c.quiet_to) end at time zone tz;
  if extract(hour from loc) < c.quiet_to or extract(hour from loc) >= c.quiet_from then
    v_wait := greatest(v_wait, v_open);
  elsif (select count(*) from game.calls k where k.to_user = p_friend and k.to_day = loc::date) >= c.received_day then
    v_wait := greatest(v_wait, (loc::date + 1 + make_interval(hours => c.quiet_to)) at time zone tz);
  end if;
  return v_wait;
end;
$$;
revoke execute on function public.hg_call_next_at(uuid, uuid) from public, anon, authenticated;

create or replace function public.hg_call_miss(p_why text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  insert into game.call_misses as m (day, why, n) values ((now() at time zone 'utc')::date, p_why, 1)
  on conflict (day, why) do update set n = m.n + 1;
end;
$$;
revoke execute on function public.hg_call_miss(text) from public, anon, authenticated;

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
  -- One at a time a caller, so two quick taps can't both pass the limits.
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
  insert into game.calls (from_user, to_user, game, day, to_day)
  values (me, p_friend, p_game, v_day, loc::date)
  returning id into v_id;
  perform public.social_notify(jsonb_build_object(
    'kind', 'game_call', 'from_user', me, 'to_user', p_friend, 'challenge_id', null,
    'game', p_game, 'call_id', v_id, 'name', public.board_name(p_friend, me)));
  return jsonb_build_object('sent', true, 'why', null, 'id', v_id,
                            'next_at', now() + make_interval(mins => c.friend_gap_min));
end;
$$;
revoke execute on function public.hg_call(uuid, text, date) from public, anon;
grant execute on function public.hg_call(uuid, text, date) to authenticated;

create or replace function public.hg_callable(p_day date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c game.call_config;
  v_day date;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_day is not null then
    v_day := public.hg_day(p_day);
  end if;
  select * into c from game.call_config where id;
  return jsonb_build_object(
    'enabled', c.enabled or public.hg_boss_tester(me),
    'on', coalesce((select p.alert_game_call_push_enabled from public.profiles p where p.id = me), true),
    'sent_left', case when v_day is null then null
                      else greatest(0, c.sent_day - (select count(*) from game.calls k
                                                     where k.from_user = me and k.day = v_day)::int) end,
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.uid, 'next_at', public.hg_call_next_at(me, f.uid)) order by f.uid)
      from (select case when x.requester_id = me then x.recipient_id else x.requester_id end as uid
            from public.friendships x where x.status = 'accepted' and me in (x.requester_id, x.recipient_id)) f
      where public.hg_call_can(me, f.uid)
        and (c.enabled or (public.hg_boss_tester(me) and public.hg_boss_tester(f.uid)))), '[]'::jsonb));
end;
$$;
revoke execute on function public.hg_callable(date) from public, anon;
grant execute on function public.hg_callable(date) to authenticated;

create or replace function public.hg_set_calls(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  update public.profiles set alert_game_call_push_enabled = coalesce(p_on, true) where id = auth.uid();
  return public.hg_callable(null);
end;
$$;
revoke execute on function public.hg_set_calls(boolean) from public, anon;
grant execute on function public.hg_set_calls(boolean) to authenticated;

create or replace function public.note_game_call_tap(p_call uuid, p_opened text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  update game.calls
     set tapped_at = now(),
         opened = case when p_opened in ('game', 'download', 'site') then p_opened end
   where id = p_call and to_user = auth.uid() and tapped_at is null;
end;
$$;
revoke execute on function public.note_game_call_tap(uuid, text) from public, anon;
grant execute on function public.note_game_call_tap(uuid, text) to authenticated;

create or replace function public.legends_links()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('ios', c.ios_url, 'android', c.android_url) from game.version_config c where c.id;
$$;
revoke execute on function public.legends_links() from public, anon;
grant execute on function public.legends_links() to authenticated;

create or replace function public.admin_hg_calls_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.call_config;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from game.call_config where id;
  return (
    with k as (
      select * from game.calls where sent_at >= since and not public.is_test_account(from_user)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'friend_gap_min', c.friend_gap_min,
        'sent_day', c.sent_day, 'received_day', c.received_day,
        'quiet_from', c.quiet_from, 'quiet_to', c.quiet_to, 'updated_at', c.updated_at),
      'sent', (select count(*) from k),
      'tapped', (select count(*) from k where tapped_at is not null),
      'opened', jsonb_build_object(
        'game', (select count(*) from k where opened = 'game'),
        'download', (select count(*) from k where opened = 'download'),
        'site', (select count(*) from k where opened = 'site')),
      'games', jsonb_build_object(
        'flag', (select count(*) from k where game = 'flag'),
        'crates', (select count(*) from k where game = 'crates'),
        'play', (select count(*) from k where game = 'play')),
      'callers', (select count(distinct from_user) from k),
      'called', (select count(distinct to_user) from k),
      'misses', coalesce((select jsonb_object_agg(why, n) from (
          select m.why, sum(m.n)::int as n from game.call_misses m
          where m.day >= (since at time zone 'utc')::date group by m.why) x), '{}'::jsonb),
      'switched_off', (select count(*) from game.players g join public.profiles p on p.id = g.user_id
                       where not p.alert_game_call_push_enabled and not p.is_test),
      'players', (select count(*) from game.players g where not public.is_test_account(g.user_id)))
  );
end;
$$;
revoke execute on function public.admin_hg_calls_overview() from public, anon;
grant execute on function public.admin_hg_calls_overview() to authenticated;

create or replace function public.admin_hg_set_calls(
  p_enabled boolean, p_friend_gap_min int, p_sent_day int, p_received_day int,
  p_quiet_from int, p_quiet_to int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if coalesce(p_quiet_to, 9) >= coalesce(p_quiet_from, 20) then
    raise exception 'Calls end after they start.';
  end if;
  update game.call_config
     set enabled = coalesce(p_enabled, enabled),
         friend_gap_min = coalesce(p_friend_gap_min, friend_gap_min),
         sent_day = coalesce(p_sent_day, sent_day),
         received_day = coalesce(p_received_day, received_day),
         quiet_from = coalesce(p_quiet_from, quiet_from),
         quiet_to = coalesce(p_quiet_to, quiet_to),
         updated_at = now(), updated_by = auth.uid()
   where id;
  return public.admin_hg_calls_overview();
end;
$$;
revoke execute on function public.admin_hg_set_calls(boolean, int, int, int, int, int) from public, anon;
grant execute on function public.admin_hg_set_calls(boolean, int, int, int, int, int) to authenticated;

-- To undo:
-- drop function public.admin_hg_set_calls(boolean, int, int, int, int, int);
-- drop function public.admin_hg_calls_overview();
-- drop function public.legends_links();
-- drop function public.note_game_call_tap(uuid, text);
-- drop function public.hg_set_calls(boolean);
-- drop function public.hg_callable(date);
-- drop function public.hg_call(uuid, text, date);
-- drop function public.hg_call_miss(text);
-- drop function public.hg_call_next_at(uuid, uuid);
-- drop function public.hg_call_can(uuid, uuid);
-- alter table public.profiles drop column alert_game_call_push_enabled;
-- drop table game.call_misses; drop table game.calls; drop table game.call_config;
