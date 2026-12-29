-- 0524: inviting friends into Hound Legends, and the lanterns (Steve, Dec
-- 2026: "Yes, build it now" to Hound's half of the game's invites and
-- lanterns). The game's half is in sigmasteve/hound-game.
--
--   hg_invite_code()       your invite code for the game (10 characters,
--                          a-z and 2-9 without 0 o 1 l i), made once and kept;
--                          null while Admin's switch is off. Separate from
--                          Hound's friend code: it never makes a friend by
--                          itself.
--   hg_invite_who(code)    {name} of the code's owner, or null (a wrong code,
--                          either one blocking the other, the switch off).
--                          Signed out too: houndchallenge.net/play/<code>
--                          shows it. The name is board_name (a stranger's
--                          username, else their hound's name).
--   hg_invite_use(code)    {ok, why, name}: a normal pending friend request
--                          from you to the code's owner, which they still
--                          answer (hg_answer_friend or Hound's Friends). If
--                          they had already asked you, it's accepted; an
--                          automatic friendship with the default friend
--                          (0480) stays, with an ask beside it they answer
--                          (game.invite_asks: yes makes it real, no keeps it
--                          automatic; hg_friend_requests lists it and
--                          hg_answer_friend answers it). why: 'not_found' (wrong,
--                          blocked, switch off), 'self', 'already' (already
--                          real friends), 'limit' (20 tries a person in 24
--                          hours). A second use answers the same as the first.
--   Who invited whom       game.invites: one row an invitee (the first code
--                          they used), only when they're new to Legends (first
--                          opened it in the last 7 days, or not yet, and no
--                          bridge won before), never with a test account on
--                          either side; new_account says the Hound account
--                          itself was made in the 7 days before. Complete (completed_at) once the friendship
--                          is accepted and the invitee has won a round of
--                          'bridge' (Free play counts), stamped by triggers on
--                          friendships and game.scores.
--   hg_friends()           each row adds fitness (they've opened Hound:
--                          Fitness, profiles.last_active_at) and invited (one
--                          brought the other, complete); plays (0490) already
--                          says whether they've opened Legends.
--   hg_friend_requests()   each row adds invited (the request came from your
--                          own code).
--   admin_hg_invites_overview(), admin_hg_set_invites(enabled)
--                          Admin -> Hound Game -> Social -> Inviting friends.
--                          On to start.
--
-- No matching by network or phone: the code travels only by link, paste or
-- QR. Codes are about 50 bits, and signed-out misses are capped for everyone
-- (game.invite_misses, 600 in 10 minutes), so the /play page can't be used to
-- go through codes.
--
-- Run this once, after 0523, in the SQL Editor.

create table if not exists game.invite_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  tries_day int not null default 20 check (tries_day between 1 and 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into game.invite_config (id) values (true) on conflict (id) do nothing;
alter table game.invite_config enable row level security;

create table if not exists game.invite_codes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code text not null unique check (code ~ '^[a-z2-9]{10}$'),
  created_at timestamptz not null default now()
);
alter table game.invite_codes enable row level security;

create table if not exists game.invites (
  invitee uuid primary key references public.profiles (id) on delete cascade,
  inviter uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  -- The invitee's account was made in the 7 days before the code was used.
  new_account boolean not null default false,
  -- The friendship was already on its way (they'd asked, or the automatic one).
  accepted_at timestamptz,
  bridge_at timestamptz,
  completed_at timestamptz,
  check (invitee <> inviter)
);
create index if not exists game_invites_inviter on game.invites (inviter);
alter table game.invites enable row level security;

-- An ask to make an automatic friendship (0480) real, from the default
-- friend's code: the friendship can't hold a pending request beside it.
create table if not exists game.invite_asks (
  friendship_id uuid primary key references public.friendships (id) on delete cascade,
  asker uuid not null references public.profiles (id) on delete cascade,
  answerer uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists game_invite_asks_answerer on game.invite_asks (answerer);
alter table game.invite_asks enable row level security;

-- Every use of a code, for the limit and Admin's counts.
create table if not exists game.invite_tries (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  why text not null
);
create index if not exists game_invite_tries_user on game.invite_tries (user_id, at);
alter table game.invite_tries enable row level security;

-- Codes looked up that matched no one, 10 minutes a row, for everyone.
create table if not exists game.invite_misses (
  bucket timestamptz primary key,
  n int not null default 0
);
alter table game.invite_misses enable row level security;

revoke all on game.invite_config, game.invite_codes, game.invites, game.invite_asks, game.invite_tries, game.invite_misses
  from public, anon, authenticated;
revoke all on all sequences in schema game from public, anon, authenticated;

create or replace function public.hg_invite_new_code()
returns text
language plpgsql
volatile
security definer set search_path = public
as $$
declare
  abc constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  c text;
  b bytea;
begin
  loop
    b := extensions.gen_random_bytes(10);
    c := '';
    for i in 0..9 loop
      c := c || substr(abc, (get_byte(b, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from game.invite_codes x where x.code = c);
  end loop;
  return c;
end;
$$;
revoke execute on function public.hg_invite_new_code() from public, anon, authenticated;

-- The code's owner, or null. Never a blocked pair.
create or replace function public.hg_invite_owner(p_code text, p_viewer uuid)
returns uuid
language sql
stable
security definer set search_path = public
as $$
  select x.user_id from game.invite_codes x
  where x.code = lower(btrim(p_code))
    and (p_viewer is null or p_viewer = x.user_id or not public.social_blocked(p_viewer, x.user_id));
$$;
revoke execute on function public.hg_invite_owner(text, uuid) from public, anon, authenticated;

create or replace function public.hg_invite_code()
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c text;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if not (select enabled from game.invite_config where id) then
    return null;
  end if;
  select code into c from game.invite_codes where user_id = me;
  if c is null then
    insert into game.invite_codes (user_id, code) values (me, public.hg_invite_new_code())
    on conflict (user_id) do nothing;
    select code into c from game.invite_codes where user_id = me;
  end if;
  return c;
end;
$$;
revoke execute on function public.hg_invite_code() from public, anon;
grant execute on function public.hg_invite_code() to authenticated;

create or replace function public.hg_invite_who(p_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  owner uuid;
  b timestamptz := to_timestamp(floor(extract(epoch from now()) / 600) * 600);
begin
  if not (select enabled from game.invite_config where id) or p_code is null
     or lower(btrim(p_code)) !~ '^[a-z2-9]{10}$' then
    return null;
  end if;
  -- Too many misses lately: answer nothing for anyone signed out until it calms.
  if me is null and coalesce((select sum(m.n) from game.invite_misses m where m.bucket >= b - interval '10 minutes'), 0) >= 600 then
    return null;
  end if;
  owner := public.hg_invite_owner(p_code, me);
  if owner is null then
    insert into game.invite_misses as m (bucket, n) values (b, 1)
    on conflict (bucket) do update set n = m.n + 1;
    delete from game.invite_misses where bucket < now() - interval '1 day';
    return null;
  end if;
  return jsonb_build_object('name', public.board_name(me, owner));
end;
$$;
revoke execute on function public.hg_invite_who(text) from public;
grant execute on function public.hg_invite_who(text) to anon, authenticated;

-- Stamp an invite complete once the pair are friends and the invitee won the bridge.
create or replace function public.hg_invite_check(p_invitee uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v game.invites%rowtype;
begin
  select * into v from game.invites where invitee = p_invitee and completed_at is null for update;
  if not found then
    return;
  end if;
  if v.accepted_at is null and exists (
      select 1 from public.friendships f
      where f.status = 'accepted' and not f.auto
        and least(f.requester_id, f.recipient_id) = least(v.invitee, v.inviter)
        and greatest(f.requester_id, f.recipient_id) = greatest(v.invitee, v.inviter)) then
    v.accepted_at := now();
  end if;
  if v.bridge_at is null then
    v.bridge_at := (select min(s.at) from game.scores s where s.user_id = v.invitee and s.level_id = 'bridge' and s.won);
  end if;
  update game.invites
     set accepted_at = v.accepted_at, bridge_at = v.bridge_at,
         completed_at = case when v.accepted_at is not null and v.bridge_at is not null then now() end
   where invitee = v.invitee;
end;
$$;
revoke execute on function public.hg_invite_check(uuid) from public, anon, authenticated;

create or replace function public.hg_invite_use(p_code text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c game.invite_config;
  owner uuid;
  f public.friendships%rowtype;
  v_name text;
  v_why text;
  v_used boolean;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  select * into c from game.invite_config where id;
  owner := case when c.enabled then public.hg_invite_owner(p_code, me) end;

  -- Used before (they're on record as brought in by this code): no try
  -- counted, and the same answer as the first time.
  v_used := owner is not null and exists (select 1 from game.invites i where i.invitee = me and i.inviter = owner);
  if not v_used and (select count(*) from game.invite_tries t where t.user_id = me and t.at > now() - interval '1 day') >= c.tries_day then
    return jsonb_build_object('ok', false, 'why', 'limit', 'name', null);
  end if;

  if owner is null then
    v_why := 'not_found';
  elsif owner = me then
    v_why := 'self';
  end if;
  if v_why is not null then
    insert into game.invite_tries (user_id, why) values (me, v_why);
    return jsonb_build_object('ok', false, 'why', v_why, 'name', case when v_why = 'self' then 'You' end);
  end if;

  select * into f from public.friendships x
  where least(x.requester_id, x.recipient_id) = least(me, owner)
    and greatest(x.requester_id, x.recipient_id) = greatest(me, owner)
  order by (x.status = 'accepted') desc limit 1 for update;

  if found and f.status = 'accepted' and not f.auto then
    if v_used then
      return jsonb_build_object('ok', true, 'why', null, 'name', public.board_name(me, owner));
    end if;
    insert into game.invite_tries (user_id, why) values (me, 'already');
    return jsonb_build_object('ok', false, 'why', 'already', 'name', public.board_name(me, owner));
  end if;

  if not found then
    insert into public.friendships (requester_id, recipient_id, status) values (me, owner, 'pending');
  elsif f.status = 'accepted' then
    -- Automatic (0480): a code isn't the default friend starting something,
    -- so it's a request they answer like anyone's. One row a pair, so the
    -- automatic friendship stays and the ask waits beside it; yes makes it
    -- real, no leaves it automatic.
    insert into game.invite_asks (friendship_id, asker, answerer) values (f.id, me, owner)
    on conflict (friendship_id) do nothing;
  elsif f.requester_id = owner then
    -- They'd already asked: this is the yes.
    update public.friendships set status = 'accepted' where id = f.id;
  end if;
  -- (A request of ours already waiting stays as it is.)

  if v_used then
    return jsonb_build_object('ok', true, 'why', null, 'name', public.board_name(me, owner));
  end if;
  insert into game.invite_tries (user_id, why) values (me, 'ok');
  -- Brought in: new to Legends (first opened it in the last 7 days, or not
  -- yet) and no bridge won before. Anyone else still gets the request.
  if not public.is_test_account(me) and not public.is_test_account(owner)
     and not exists (select 1 from game.players g where g.user_id = me and g.first_at < now() - interval '7 days')
     and not exists (select 1 from game.scores s where s.user_id = me and s.level_id = 'bridge' and s.won) then
    insert into game.invites (invitee, inviter, new_account)
    select me, owner, p.created_at > now() - interval '7 days' from public.profiles p where p.id = me
    on conflict (invitee) do nothing;
    perform public.hg_invite_check(me);
  end if;
  v_name := public.board_name(me, owner);
  return jsonb_build_object('ok', true, 'why', null, 'name', v_name);
end;
$$;
revoke execute on function public.hg_invite_use(text) from public, anon;
grant execute on function public.hg_invite_use(text) to authenticated;

-- Triggers that complete an invite.
create or replace function public.hg_invite_on_friendship()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.status = 'accepted' and not new.auto
     and (tg_op = 'INSERT' or old.status is distinct from 'accepted' or old.auto) then
    if exists (select 1 from game.invites i where i.completed_at is null
               and i.invitee in (new.requester_id, new.recipient_id)) then
      perform public.hg_invite_check(new.requester_id);
      perform public.hg_invite_check(new.recipient_id);
    end if;
  end if;
  return null;
end;
$$;
revoke execute on function public.hg_invite_on_friendship() from public, anon, authenticated;
drop trigger if exists hg_invite_on_friendship on public.friendships;
create trigger hg_invite_on_friendship after insert or update of status, auto on public.friendships
  for each row execute function public.hg_invite_on_friendship();

create or replace function public.hg_invite_on_score()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.won and new.level_id = 'bridge'
     and exists (select 1 from game.invites i where i.invitee = new.user_id and i.completed_at is null) then
    perform public.hg_invite_check(new.user_id);
  end if;
  return null;
end;
$$;
revoke execute on function public.hg_invite_on_score() from public, anon, authenticated;
drop trigger if exists hg_invite_on_score on game.scores;
create trigger hg_invite_on_score after insert on game.scores
  for each row execute function public.hg_invite_on_score();

-- Whether one of the two brought the other, complete.
create or replace function public.hg_invited(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from game.invites i where i.completed_at is not null
                 and ((i.invitee = p_a and i.inviter = p_b) or (i.invitee = p_b and i.inviter = p_a)));
$$;
revoke execute on function public.hg_invited(uuid, uuid) from public, anon, authenticated;

-- hg_friends (0490) with fitness and invited.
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
        'plays', exists (select 1 from game.players g where g.user_id = f.uid),
        'fitness', p.last_active_at is not null,
        'invited', public.hg_invited(me, f.uid)) order by public.board_name(me, f.uid), f.uid)
    from (select case when x.requester_id = me then x.recipient_id else x.requester_id end as uid
          from public.friendships x
          where x.status = 'accepted' and not x.auto and me in (x.requester_id, x.recipient_id)) f
    join public.profiles p on p.id = f.uid
    where not public.social_blocked(me, f.uid)), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_friends() from public, anon;
grant execute on function public.hg_friends() to authenticated;

-- hg_friend_requests (0489) with invited, and asks from the default friend's code.
create or replace function public.hg_friend_requests()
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
    select jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.uid,
        'name', public.board_name(me, r.uid), 'at', r.at,
        'invited', exists (select 1 from game.invites i where i.invitee = r.uid and i.inviter = me))
      order by r.at desc, r.id)
    from (select f.id, f.requester_id as uid, f.created_at as at
          from public.friendships f
          where f.recipient_id = me and f.status = 'pending'
          union all
          select a.friendship_id, a.asker, a.at
          from game.invite_asks a join public.friendships f on f.id = a.friendship_id
          where a.answerer = me and f.status = 'accepted' and f.auto) r
    where not public.social_blocked(me, r.uid)), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_friend_requests() from public, anon;
grant execute on function public.hg_friend_requests() to authenticated;

-- hg_answer_friend (0489), which also answers an ask beside an automatic
-- friendship: yes makes it real, no leaves it automatic.
create or replace function public.hg_answer_friend(p_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  f public.friendships%rowtype;
  a game.invite_asks%rowtype;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_id is null or p_accept is null then
    raise exception 'Say which request, and yes or no.';
  end if;
  select * into a from game.invite_asks x where x.friendship_id = p_id and x.answerer = me for update;
  if found then
    select * into f from public.friendships x where x.id = p_id for update;
    delete from game.invite_asks where friendship_id = p_id;
    if p_accept and f.status = 'accepted' and f.auto then
      update public.friendships set auto = false where id = f.id;
    end if;
    return jsonb_build_object('id', p_id, 'accepted', p_accept, 'user_id', a.asker,
                              'name', public.board_name(me, a.asker));
  end if;
  select * into f from public.friendships x where x.id = p_id and x.recipient_id = me for update;
  if not found then
    raise exception 'That request isn''t there any more.';
  end if;
  if f.status <> 'pending' then
    raise exception 'You already answered that one.';
  end if;
  if public.social_blocked(me, f.requester_id) then
    raise exception 'That request isn''t there any more.';
  end if;
  if p_accept then
    update public.friendships set status = 'accepted' where id = f.id;
  else
    delete from public.friendships where id = f.id;
  end if;
  return jsonb_build_object('id', f.id, 'accepted', p_accept, 'user_id', f.requester_id,
                            'name', public.board_name(me, f.requester_id));
end;
$$;
revoke execute on function public.hg_answer_friend(uuid, boolean) from public, anon;
grant execute on function public.hg_answer_friend(uuid, boolean) to authenticated;

-- ── Admin ──

create or replace function public.admin_hg_invites_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.invite_config;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from game.invite_config where id;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'tries_day', c.tries_day, 'updated_at', c.updated_at),
    'codes', (select count(*) from game.invite_codes x where not public.is_test_account(x.user_id)),
    'invites', (select count(*) from game.invites),
    'invites_week', (select count(*) from game.invites where at >= since),
    'new_accounts', (select count(*) from game.invites where new_account),
    'accepted', (select count(*) from game.invites where accepted_at is not null),
    'bridge', (select count(*) from game.invites where bridge_at is not null),
    'complete', (select count(*) from game.invites where completed_at is not null),
    'complete_week', (select count(*) from game.invites where completed_at >= since),
    'inviters', (select count(distinct inviter) from game.invites),
    'tries_week', coalesce((select jsonb_object_agg(why, n) from (
        select t.why, count(*)::int as n from game.invite_tries t
        where t.at >= since and not public.is_test_account(t.user_id) group by t.why) x), '{}'::jsonb),
    'misses_day', coalesce((select sum(n) from game.invite_misses where bucket >= now() - interval '1 day'), 0),
    'top', coalesce((select jsonb_agg(r order by (r->>'complete')::int desc, (r->>'invites')::int desc) from (
        select jsonb_build_object('id', i.inviter, 'name', public.golf_name(i.inviter),
          'invites', count(*), 'complete', count(i.completed_at)) as r
        from game.invites i group by i.inviter
        order by count(i.completed_at) desc, count(*) desc limit 10) y), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_hg_invites_overview() from public, anon;
grant execute on function public.admin_hg_invites_overview() to authenticated;

create or replace function public.admin_hg_set_invites(p_enabled boolean, p_tries_day int default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update game.invite_config
     set enabled = coalesce(p_enabled, enabled),
         tries_day = coalesce(p_tries_day, tries_day),
         updated_at = now(), updated_by = auth.uid()
   where id;
  return public.admin_hg_invites_overview();
end;
$$;
revoke execute on function public.admin_hg_set_invites(boolean, int) from public, anon;
grant execute on function public.admin_hg_set_invites(boolean, int) to authenticated;

-- To undo:
-- drop function public.admin_hg_set_invites(boolean, int);
-- drop function public.admin_hg_invites_overview();
-- (hg_friends and hg_friend_requests: put back 0490's and 0489's)
-- drop function public.hg_invited(uuid, uuid);
-- drop trigger hg_invite_on_score on game.scores; drop function public.hg_invite_on_score();
-- drop trigger hg_invite_on_friendship on public.friendships; drop function public.hg_invite_on_friendship();
-- drop function public.hg_invite_use(text); drop function public.hg_invite_check(uuid);
-- drop function public.hg_invite_who(text); drop function public.hg_invite_code();
-- drop function public.hg_invite_owner(text, uuid); drop function public.hg_invite_new_code();
-- (hg_answer_friend: put back 0489's)
-- drop table game.invite_misses, game.invite_tries, game.invite_asks, game.invites, game.invite_codes, game.invite_config;
