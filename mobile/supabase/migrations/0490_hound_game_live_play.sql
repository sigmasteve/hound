-- 0490: walking together in the hound game (Steve, Dec 2026, in the game's
-- project: "Yes, friends only, no chat", so he and his daughter can walk round
-- the game together; anyone can hide). Off until Admin turns it on.
--
-- Each player has one private Supabase Realtime channel, broadcast only:
--   topic  hg:valley:<user id>:<key>
-- The key is 18 random hex characters, made fresh whenever who may watch could
-- have shrunk: hiding (or showing again), a friendship ending or turning
-- automatic, a block, or Admin's switch going off. Realtime checks access when
-- a channel is joined and keeps it until the sign-in token renews, so someone
-- just unfriended could have kept listening; with a new key they're left on a
-- topic nobody sends to any more, and they're never told the new one. A key
-- also can't be guessed, so a stranger can't find a channel even where
-- Realtime's "Allow public access" is still on (turn it off anyway: see below).
--
-- Who sees whom: two players who are accepted friends, not automatic (0480:
-- everyone's first friend), neither blocking the other, both playing the
-- game, and both showing themselves. Hiding works both ways: a hidden player
-- is seen by no one and sees no one.
--
--   hg_live()               {on, show_me, me: {topic} | null,
--                            friends: [{id, name, topic, live_at}]}
--                           Call it on opening the game and every 30 s while
--                           it's on screen: it hands out the current keys
--                           (and marks you live, at most once a minute).
--   hg_set_show_me(p_on)    your own switch (null: back to Admin's default);
--                           answers as hg_live(), with your new topic.
--   Policies on realtime.messages (hg_live_send, hg_live_read): signed in,
--   extension 'broadcast', and only topics starting hg:valley:. Send only on
--   your own current topic while it's on and you show; read your own, or a
--   friend's that hg_live() lists for you. Hound itself uses no Realtime, so
--   nothing else is opened or closed by them (policies only ever add access).
--   The game's event is 'at' (a room, a spot, where it's walking to, the
--   puzzle open). Nothing is kept on the server: no positions, no messages.
--
--   hg_friends() (0486) now leaves out automatic friendships, so the default
--   friend's hound doesn't visit every new player. Admin's Everyone's first
--   friend card (Real) or redeeming a friend code (0489) makes one real.
--
--   Admin: admin_hg_live_overview(), admin_hg_set_live(p_enabled,
--   p_default_show), on Admin -> Hound Game.
--
-- In the dashboard, once, staging then production: Realtime -> Settings ->
-- turn off "Allow public access", so only private channels can be joined.
--
-- Run this once, after 0489, in the SQL Editor.

create table if not exists game.live_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  -- A new player shows to their friends unless they hide.
  default_show boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into game.live_config (id) values (true) on conflict (id) do nothing;
alter table game.live_config enable row level security;

create table if not exists game.live (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- null: Admin's default.
  show boolean,
  key text not null default encode(extensions.gen_random_bytes(9), 'hex'),
  key_at timestamptz not null default now(),
  live_at timestamptz,
  first_live_at timestamptz,
  hid_at timestamptz,
  shown_at timestamptz
);
alter table game.live enable row level security;

create or replace function public.hg_live_on()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select c.enabled from game.live_config c), false);
$$;
revoke execute on function public.hg_live_on() from public, anon, authenticated;

-- Shows to friends: plays the game and hasn't hidden.
create or replace function public.hg_live_shows(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from game.players g where g.user_id = p_user)
     and coalesce((select l.show from game.live l where l.user_id = p_user),
                  (select c.default_show from game.live_config c), false);
$$;
revoke execute on function public.hg_live_shows(uuid) from public, anon, authenticated;

-- Two players who may see each other.
create or replace function public.hg_live_pair_ok(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select a is not null and b is not null and a <> b
     and exists (select 1 from public.friendships f
                 where f.status = 'accepted' and not f.auto
                   and ((f.requester_id = a and f.recipient_id = b) or (f.requester_id = b and f.recipient_id = a)))
     and not public.social_blocked(a, b)
     and public.hg_live_shows(a) and public.hg_live_shows(b);
$$;
revoke execute on function public.hg_live_pair_ok(uuid, uuid) from public, anon, authenticated;

create or replace function public.hg_live_key(p_user uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
begin
  insert into game.live (user_id) values (p_user) on conflict (user_id) do nothing;
  select l.key into k from game.live l where l.user_id = p_user;
  return k;
end;
$$;
revoke execute on function public.hg_live_key(uuid) from public, anon, authenticated;

create or replace function public.hg_live_rotate(p_user uuid)
returns void
language sql
security definer set search_path = public
as $$
  update game.live set key = encode(extensions.gen_random_bytes(9), 'hex'), key_at = now() where user_id = p_user;
$$;
revoke execute on function public.hg_live_rotate(uuid) from public, anon, authenticated;

create or replace function public.hg_live_topic(p_user uuid, p_key text)
returns text
language sql
immutable
as $$
  select 'hg:valley:' || p_user::text || ':' || p_key;
$$;
revoke execute on function public.hg_live_topic(uuid, text) from public, anon, authenticated;

-- The policies' check, run as the signed-in caller.
create or replace function public.hg_live_topic_ok(p_topic text, p_send boolean)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  m text[];
  owner uuid;
  k text;
begin
  if me is null or p_topic is null or not public.hg_live_on() then
    return false;
  end if;
  m := regexp_match(p_topic, '^hg:valley:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([0-9a-f]{18})$');
  if m is null then
    return false;
  end if;
  owner := m[1]::uuid;
  select l.key into k from game.live l where l.user_id = owner;
  if k is null or k <> m[2] then
    return false;
  end if;
  if owner = me then
    return public.hg_live_shows(me);
  end if;
  return not p_send and public.hg_live_pair_ok(me, owner);
end;
$$;
revoke execute on function public.hg_live_topic_ok(text, boolean) from public, anon;
grant execute on function public.hg_live_topic_ok(text, boolean) to authenticated;

create or replace function public.hg_live()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_on boolean := public.hg_live_on();
  v_show boolean;
  v_key text;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  v_show := public.hg_live_shows(me);
  if not v_on or not v_show then
    return jsonb_build_object('on', v_on, 'show_me', coalesce((select l.show from game.live l where l.user_id = me),
                              (select c.default_show from game.live_config c)), 'me', null, 'friends', '[]'::jsonb);
  end if;
  v_key := public.hg_live_key(me);
  update game.live set live_at = now(), first_live_at = coalesce(first_live_at, now())
   where user_id = me and (live_at is null or live_at < now() - interval '1 minute');
  return jsonb_build_object(
    'on', true,
    'show_me', true,
    'me', jsonb_build_object('topic', public.hg_live_topic(me, v_key)),
    'friends', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.user_id, 'name', public.board_name(me, l.user_id),
               'topic', public.hg_live_topic(l.user_id, l.key), 'live_at', l.live_at)
             order by l.live_at desc nulls last, l.user_id)
      from game.live l
      where l.user_id in (select case when f.requester_id = me then f.recipient_id else f.requester_id end
                          from public.friendships f
                          where f.status = 'accepted' and not f.auto and me in (f.requester_id, f.recipient_id))
        and public.hg_live_pair_ok(me, l.user_id)), '[]'::jsonb));
end;
$$;
revoke execute on function public.hg_live() from public, anon;
grant execute on function public.hg_live() to authenticated;

create or replace function public.hg_set_show_me(p_on boolean)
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
  perform public.hg_live_key(me);
  update game.live
     set show = p_on,
         hid_at = case when p_on is false then now() else hid_at end,
         shown_at = case when p_on then now() else shown_at end
   where user_id = me;
  -- Whoever was listening is left behind on the old topic.
  perform public.hg_live_rotate(me);
  return public.hg_live();
end;
$$;
revoke execute on function public.hg_set_show_me(boolean) from public, anon;
grant execute on function public.hg_set_show_me(boolean) to authenticated;

-- A friendship that ends or turns automatic, and a block: new keys for both.
create or replace function public.hg_live_on_friendship()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'accepted' then
      perform public.hg_live_rotate(old.requester_id);
      perform public.hg_live_rotate(old.recipient_id);
    end if;
    return old;
  end if;
  if old.status = 'accepted' and (new.status <> 'accepted' or (new.auto and not old.auto)
      or new.requester_id <> old.requester_id or new.recipient_id <> old.recipient_id) then
    perform public.hg_live_rotate(old.requester_id);
    perform public.hg_live_rotate(old.recipient_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.hg_live_on_friendship() from public, anon, authenticated;
drop trigger if exists hg_live_on_friendship on public.friendships;
create trigger hg_live_on_friendship after update or delete on public.friendships
  for each row execute function public.hg_live_on_friendship();

create or replace function public.hg_live_on_block()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.hg_live_rotate(new.blocker);
  perform public.hg_live_rotate(new.blocked);
  return new;
end;
$$;
revoke execute on function public.hg_live_on_block() from public, anon, authenticated;
drop trigger if exists hg_live_on_block on public.user_blocks;
create trigger hg_live_on_block after insert on public.user_blocks
  for each row execute function public.hg_live_on_block();

-- The policies, on Supabase's Realtime table. A copy of Postgres without
-- Realtime (the tests' image) has no realtime.messages, so this is a function
-- the migration runs when the table is there.
create or replace function public.hg_live_install_policies(p_schema text default 'realtime')
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  -- p_schema is only for the tests, whose stand-in can't live in realtime.
  if to_regclass(format('%I.messages', p_schema)) is null then
    return false;
  end if;
  execute format('drop policy if exists hg_live_send on %I.messages', p_schema);
  execute format($p$create policy hg_live_send on %1$I.messages for insert to authenticated
    with check (messages.extension = 'broadcast'
                and (select %1$I.topic()) like 'hg:valley:%%'
                and (select public.hg_live_topic_ok((select %1$I.topic()), true)))$p$, p_schema);
  execute format('drop policy if exists hg_live_read on %I.messages', p_schema);
  execute format($p$create policy hg_live_read on %1$I.messages for select to authenticated
    using (messages.extension = 'broadcast'
           and (select %1$I.topic()) like 'hg:valley:%%'
           and (select public.hg_live_topic_ok((select %1$I.topic()), false)))$p$, p_schema);
  return true;
end;
$$;
revoke execute on function public.hg_live_install_policies(text) from public, anon, authenticated;
select public.hg_live_install_policies();

-- hg_friends (0486) without automatic friendships.
create or replace function public.hg_friends()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.uid, 'name', public.board_name(me, f.uid),
        'plays', exists (select 1 from game.players g where g.user_id = f.uid)) order by public.board_name(me, f.uid), f.uid)
    from (select case when x.requester_id = me then x.recipient_id else x.requester_id end as uid
          from public.friendships x
          where x.status = 'accepted' and not x.auto and me in (x.requester_id, x.recipient_id)) f
    where not public.social_blocked(me, f.uid)), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_friends() from public, anon;
grant execute on function public.hg_friends() to authenticated;

-- ── Admin ──

create or replace function public.admin_hg_live_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with pl as (select g.user_id, l.show, l.live_at, l.first_live_at, l.hid_at
                from game.players g join public.profiles p on p.id = g.user_id
                left join game.live l on l.user_id = g.user_id
                where not p.is_test)
    select jsonb_build_object(
      'enabled', c.enabled,
      'default_show', c.default_show,
      'players', (select count(*) from pl),
      'hidden', (select count(*) from pl where pl.show is false),
      'shown_by_choice', (select count(*) from pl where pl.show is true),
      'tried', (select count(*) from pl where pl.first_live_at is not null),
      'live_now', (select count(*) from pl where pl.live_at > now() - interval '5 minutes'),
      'live_today', (select count(*) from pl where pl.live_at > now() - interval '24 hours'),
      'live_7d', (select count(*) from pl where pl.live_at > now() - interval '7 days'),
      'hid_7d', (select count(*) from pl where pl.hid_at > now() - interval '7 days'),
      'with_a_friend', (select count(*) from pl where exists (
          select 1 from pl o where o.user_id <> pl.user_id and public.hg_live_pair_ok(pl.user_id, o.user_id))))
    from game.live_config c);
end;
$$;
revoke execute on function public.admin_hg_live_overview() from public, anon;
grant execute on function public.admin_hg_live_overview() to authenticated;

create or replace function public.admin_hg_set_live(p_enabled boolean, p_default_show boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  was boolean;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select c.enabled into was from game.live_config c;
  update game.live_config
     set enabled = coalesce(p_enabled, enabled), default_show = coalesce(p_default_show, default_show), updated_at = now()
   where id;
  -- Switched off, or the default now hides: nobody keeps listening.
  if (was and p_enabled is false) or p_default_show is false then
    update game.live set key = encode(extensions.gen_random_bytes(9), 'hex'), key_at = now() where true;
  end if;
end;
$$;
revoke execute on function public.admin_hg_set_live(boolean, boolean) from public, anon;
grant execute on function public.admin_hg_set_live(boolean, boolean) to authenticated;
