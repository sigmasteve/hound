-- Fast together with a club (Steve, Dec 2026: "I want to start a fast
-- together with my Fasting club. I have too many friends to select";
-- FC1-FC4, he picked both ways in). A pack fast (0261) can be a club's:
--
--   fast_packs.club_id          the club it asked; null for friends' packs.
--   fast_pack_members.paid_at   when a club pack paid that member.
--
-- A club fast asks everyone in the club who can fast (16+, Fasting set
-- up), friends or not, up to 50, never anyone either side has blocked.
-- Whoever can't fast just isn't asked, and nothing says why. One club
-- fast a club in 20 hours, so a busy club isn't pushed all day; a muted
-- club (its bell) still gets the invite in Needs you, without the push.
-- Anyone already fasting joins with the fast they're on (0261's join),
-- and so does the starter.
--
-- The Bones: a friends' pack still pays only when everyone who joined
-- ends on plan. A club pack pays each member who ends on plan, once at
-- least two have, so one miss doesn't cost the rest.

alter table public.fast_packs
  add column if not exists club_id uuid references public.clubs (id) on delete set null;
create index if not exists fast_packs_club on public.fast_packs (club_id, created_at) where club_id is not null;
alter table public.fast_pack_members add column if not exists paid_at timestamptz;

-- Whom a club fast asks: the club's members who can fast, not me, not
-- blocked either way, those who fasted most recently first, 50 at most.
create or replace function public.fasting_club_invitees(p_club uuid, p_me uuid)
returns uuid[]
language sql
stable
security definer set search_path = public
as $$
  select coalesce(array_agg(x.user_id order by x.last_fast desc nulls last, x.joined_at), '{}')
  from (
    select m.user_id, m.joined_at,
           (select max(f.started_at) from public.fasts f where f.user_id = m.user_id) as last_fast
    from public.club_members m
    join public.fasting_profiles fp on fp.user_id = m.user_id and fp.age = 'ok'
    where m.club_id = p_club and m.user_id <> p_me
      and not exists (select 1 from public.user_blocks b
                      where (b.blocker = p_me and b.blocked = m.user_id) or (b.blocker = m.user_id and b.blocked = p_me))
    order by last_fast desc nulls last, m.joined_at
    limit 50
  ) x;
$$;
revoke execute on function public.fasting_club_invitees(uuid, uuid) from public, anon, authenticated;

-- The club fast started in the last 20 hours, if any.
create or replace function public.fasting_club_today(p_club uuid)
returns public.fast_packs
language sql
stable
security definer set search_path = public
as $$
  select * from public.fast_packs
  where club_id = p_club and created_at > now() - interval '20 hours'
  order by created_at desc limit 1;
$$;
revoke execute on function public.fasting_club_today(uuid) from public, anon, authenticated;

-- My clubs, for the top of Fast together (FC1): how many each would ask,
-- how many of them are fasting now, and today's club fast if one started.
create or replace function public.fasting_my_clubs()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  return coalesce((
    select jsonb_agg(j order by (j ->> 'can_join')::int desc, j ->> 'name')
    from (
      select jsonb_build_object(
        'id', cl.id, 'name', cl.name, 'sport', cl.sport,
        'can_join', cardinality(inv.ids),
        'fasting_now', (select count(*) from public.fasts f where f.user_id = any (inv.ids) and f.ended_at is null and f.pack_id is null),
        'today', public.fasting_club_today_json(cl.id, me)) j
      from public.club_members m
      join public.clubs cl on cl.id = m.club_id and cl.removed_at is null
      cross join lateral (select public.fasting_club_invitees(cl.id, me) ids) inv
      where m.user_id = me and cardinality(inv.ids) > 0
    ) x), '[]');
end;
$$;

create or replace function public.fasting_club_today_json(p_club uuid, p_me uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when pk.id is null then null else jsonb_build_object(
    'pack_id', pk.id, 'from', public.fasting_person(pk.created_by), 'created_at', pk.created_at,
    'mine', (select m.status from public.fast_pack_members m where m.pack_id = pk.id and m.user_id = p_me),
    'joined', (select count(*) from public.fast_pack_members m where m.pack_id = pk.id and m.status = 'joined')) end
  from public.fasting_club_today(p_club) pk;
$$;
revoke execute on function public.fasting_club_today_json(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.fasting_my_clubs() from public, anon;
grant execute on function public.fasting_my_clubs() to authenticated;

-- One club, for Fast with the club (FC3): who'd be asked, who of them is
-- fasting already and how far in, and today's club fast if one started.
create or replace function public.fasting_club_preview(p_club uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  ids uuid[];
begin
  perform public.fasting_require_ok(me);
  if not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
    raise exception 'You''re not in that club.';
  end if;
  ids := public.fasting_club_invitees(p_club, me);
  return jsonb_build_object(
    'id', p_club,
    'name', (select name from public.clubs where id = p_club),
    'people', coalesce((
      select jsonb_agg(public.fasting_person(u) || jsonb_build_object(
               'fast', (select public.fasting_open_json(f) from public.fasts f
                        where f.user_id = u and f.ended_at is null and f.pack_id is null))
             order by n)
      from unnest(ids) with ordinality t(u, n)), '[]'),
    'today', public.fasting_club_today_json(p_club, me),
    'bonus', (select pack_bonus from public.fasting_config where id));
end;
$$;
revoke execute on function public.fasting_club_preview(uuid) from public, anon;
grant execute on function public.fasting_club_preview(uuid) to authenticated;

-- Start (or bring the fast you're on to) a club fast; friends picked
-- beside the club come too.
create or replace function public.fasting_start_club(p_club uuid, p_plan_hours int, p_started_at timestamptz default null, p_invite uuid[] default '{}')
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  club_name text;
  pack uuid;
  fid uuid;
  f public.fasts;
  club_ids uuid[];
  friend_ids uuid[];
  push_ids uuid[];
begin
  perform public.fasting_require_ok(me);
  select cl.name into club_name from public.clubs cl
    join public.club_members m on m.club_id = cl.id and m.user_id = me
    where cl.id = p_club and cl.removed_at is null;
  if club_name is null then
    raise exception 'You''re not in that club.';
  end if;
  perform 1 from public.clubs where id = p_club for update;
  if (public.fasting_club_today(p_club)).id is not null then
    raise exception 'The club already has a fast going today. Join it from Needs you.';
  end if;
  club_ids := public.fasting_club_invitees(p_club, me);
  if cardinality(club_ids) = 0 then
    raise exception 'No one else in the club can fast yet.';
  end if;
  select coalesce(array_agg(distinct u), '{}') into friend_ids
    from unnest(coalesce(p_invite, '{}')) u
    where u <> me and not (u = any (club_ids)) and public.fasting_are_friends(me, u);
  if cardinality(friend_ids) > 10 then
    raise exception 'Invite up to 10 friends.';
  end if;
  select * into f from public.fasts where user_id = me and ended_at is null for update;
  if f.id is not null and f.pack_id is not null then
    raise exception 'You''re already in a pack fast.';
  end if;

  insert into public.fast_packs (created_by, club_id) values (me, p_club) returning id into pack;
  insert into public.fast_pack_members (pack_id, user_id, status, joined_at) values (pack, me, 'joined', now());
  insert into public.fast_pack_members (pack_id, user_id)
    select pack, u from unnest(club_ids || friend_ids) u on conflict do nothing;
  if f.id is not null then
    update public.fasts set pack_id = pack where id = f.id;
    fid := f.id;
  else
    fid := public.fasting_begin(me, p_plan_hours, p_started_at, pack);
  end if;

  -- One push each; a member who muted the club still has the invite.
  select coalesce(array_agg(u), '{}') into push_ids from unnest(club_ids) u
    where not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = u and m.muted);
  perform public.fasting_notify(me, push_ids,
    format('{name} started a club fast in %s. Fast together tonight? 🐾', club_name), pack);
  perform public.fasting_notify(me, friend_ids, '{name} started a fast. Fast together tonight?', pack);
  return jsonb_build_object('fast_id', fid, 'pack_id', pack, 'asked', cardinality(club_ids) + cardinality(friend_ids));
end;
$$;
revoke execute on function public.fasting_start_club(uuid, int, timestamptz, uuid[]) from public, anon;
grant execute on function public.fasting_start_club(uuid, int, timestamptz, uuid[]) to authenticated;

-- Settling: a friends' pack as before; a club pack pays each member who
-- ended on plan once two have, whenever they finish. Returns what the
-- caller got.
create or replace function public.fasting_pack_settle(p_pack uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.fasting_config;
  members uuid[];
  made uuid[];
  paid uuid[];
  pk public.fast_packs;
begin
  select * into pk from public.fast_packs where id = p_pack for update;
  if pk.id is null then
    return 0;
  end if;
  select * into c from public.fasting_config where id;

  if pk.club_id is not null then
    select coalesce(array_agg(m.user_id), '{}') into made
      from public.fast_pack_members m
      where m.pack_id = p_pack and m.status = 'joined'
        and exists (select 1 from public.fasts f where f.pack_id = p_pack and f.user_id = m.user_id and f.ended_at is not null and f.on_plan);
    if cardinality(made) < 2 or c.pack_bonus <= 0 then
      return 0;
    end if;
    with upd as (
      update public.fast_pack_members m set paid_at = now()
      where m.pack_id = p_pack and m.user_id = any (made) and m.paid_at is null
      returning m.user_id)
    select coalesce(array_agg(user_id), '{}') into paid from upd;
    if cardinality(paid) = 0 then
      return 0;
    end if;
    update public.profiles set bones_balance = bones_balance + c.pack_bonus where id = any (paid);
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      select u, 'fasting_pack', 0, 0, c.pack_bonus from unnest(paid) u;
    if pk.bonus_paid_at is null then
      update public.fast_packs set bonus_paid_at = now() where id = p_pack;
    end if;
    perform public.fasting_notify(null, paid,
      format('You made it on plan in your club fast. +%s Bones 🦴', c.pack_bonus), p_pack);
    return case when auth.uid() = any (paid) then c.pack_bonus else 0 end;
  end if;

  if pk.bonus_paid_at is not null then
    return 0;
  end if;
  select array_agg(m.user_id) into members from public.fast_pack_members m where m.pack_id = p_pack and m.status = 'joined';
  if members is null or cardinality(members) < 2 then
    return 0;
  end if;
  -- Still joinable while someone's invited and the 12 hours aren't up.
  if pk.created_at > now() - interval '12 hours'
     and exists (select 1 from public.fast_pack_members m where m.pack_id = p_pack and m.status = 'invited') then
    return 0;
  end if;
  if exists (
    select 1 from unnest(members) u
    where not exists (select 1 from public.fasts f where f.pack_id = p_pack and f.user_id = u and f.ended_at is not null and f.on_plan)
  ) then
    return 0;
  end if;
  update public.fast_packs set bonus_paid_at = now() where id = p_pack;
  if c.pack_bonus > 0 then
    update public.profiles set bones_balance = bones_balance + c.pack_bonus where id = any (members);
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      select u, 'fasting_pack', 0, 0, c.pack_bonus from unnest(members) u;
  end if;
  perform public.fasting_notify(null, members,
    format('Everyone in your pack fast made it. +%s Bones 🦴', c.pack_bonus), p_pack);
  return c.pack_bonus;
end;
$$;
revoke execute on function public.fasting_pack_settle(uuid) from public, anon, authenticated;

-- Inviting more: a club pack can also take club-mates who can fast, and
-- holds 51.
create or replace function public.fasting_pack_invite(p_pack_id uuid, p_friends uuid[])
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  pk public.fast_packs;
  added uuid[];
  mates uuid[] := '{}';
begin
  perform public.fasting_require_ok(me);
  select * into pk from public.fast_packs where id = p_pack_id;
  if pk.id is null or not exists (select 1 from public.fast_pack_members m where m.pack_id = p_pack_id and m.user_id = me and m.status = 'joined') then
    raise exception 'You''re not in that pack fast.';
  end if;
  if pk.created_at < now() - interval '12 hours' then
    raise exception 'That pack fast closed to new people.';
  end if;
  if pk.club_id is not null then
    mates := public.fasting_club_invitees(pk.club_id, me);
  end if;
  with ins as (
    insert into public.fast_pack_members (pack_id, user_id)
    select p_pack_id, u from (select distinct u from unnest(coalesce(p_friends, '{}')) u) x
    where u <> me and (public.fasting_are_friends(me, u) or u = any (mates))
    on conflict do nothing
    returning user_id)
  select coalesce(array_agg(user_id), '{}') into added from ins;
  if pk.club_id is null and (select count(*) from public.fast_pack_members where pack_id = p_pack_id) > 11 then
    raise exception 'A pack fast is up to 11 people.';
  end if;
  if pk.club_id is not null and (select count(*) from public.fast_pack_members where pack_id = p_pack_id) > 61 then
    raise exception 'A club fast is up to 61 people.';
  end if;
  perform public.fasting_notify(me, added, '{name} started a fast. Fast together tonight?', p_pack_id);
  return cardinality(added);
end;
$$;
revoke execute on function public.fasting_pack_invite(uuid, uuid[]) from public, anon;
grant execute on function public.fasting_pack_invite(uuid, uuid[]) to authenticated;

-- The pack page: which club, and the club's rule ('each') with whether
-- I've been paid.
create or replace function public.fasting_pack(p_pack_id uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  pk public.fast_packs;
  c public.fasting_config;
begin
  select * into pk from public.fast_packs where id = p_pack_id;
  if pk.id is null or not exists (select 1 from public.fast_pack_members m where m.pack_id = p_pack_id and m.user_id = me) then
    raise exception 'You''re not in that pack fast.';
  end if;
  select * into c from public.fasting_config where id;
  return jsonb_build_object(
    'id', pk.id, 'created_at', pk.created_at, 'created_by', pk.created_by,
    'join_until', pk.created_at + interval '12 hours',
    'club', case when pk.club_id is null then null
                 else (select jsonb_build_object('id', cl.id, 'name', cl.name) from public.clubs cl where cl.id = pk.club_id) end,
    'each', pk.club_id is not null,
    'bonus', c.pack_bonus,
    'bonus_paid', case when pk.club_id is null then pk.bonus_paid_at is not null
                       else exists (select 1 from public.fast_pack_members m where m.pack_id = pk.id and m.user_id = me and m.paid_at is not null) end,
    'members', coalesce((
      select jsonb_agg(public.fasting_person(m.user_id) || jsonb_build_object(
               'status', m.status, 'me', m.user_id = me,
               'fast', (select jsonb_build_object('goal_hours', f.goal_hours, 'started_at', f.started_at, 'ended_at', f.ended_at,
                         'hours', coalesce(f.hours, round(extract(epoch from (now() - f.started_at)) / 3600.0, 2)), 'on_plan', f.on_plan)
                        from public.fasts f where f.pack_id = pk.id and f.user_id = m.user_id))
             order by m.status = 'joined' desc, m.joined_at nulls last, m.invited_at)
      from public.fast_pack_members m where m.pack_id = pk.id), '[]'),
    'notes', coalesce((
      select jsonb_agg(public.fasting_person(n.user_id) || jsonb_build_object('note', n.note, 'at', n.created_at) order by n.created_at desc)
      from (select * from public.fast_pack_notes where pack_id = pk.id order by created_at desc limit 20) n), '[]'));
end;
$$;
revoke execute on function public.fasting_pack(uuid) from public, anon;
grant execute on function public.fasting_pack(uuid) to authenticated;

-- Invites waiting on you: a club fast says its club.
create or replace function public.fasting_waiting()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'pack_id', pk.id, 'from', public.fasting_person(pk.created_by), 'created_at', pk.created_at,
    'join_until', pk.created_at + interval '12 hours',
    'club', (select cl.name from public.clubs cl where cl.id = pk.club_id),
    'joined', (select count(*) from public.fast_pack_members j where j.pack_id = pk.id and j.status = 'joined'))
    order by pk.created_at desc), '[]')
  from public.fast_pack_members m join public.fast_packs pk on pk.id = m.pack_id
  where m.user_id = auth.uid() and m.status = 'invited' and pk.created_at > now() - interval '12 hours'
    and exists (select 1 from public.fasting_profiles fp where fp.user_id = auth.uid() and fp.age = 'ok');
$$;
revoke execute on function public.fasting_waiting() from public, anon;
grant execute on function public.fasting_waiting() to authenticated;

-- Admin → Overview → Fitness → Fasting: club fasts, last 30 days.
create or replace function public.admin_club_fast_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admins only.';
  end if;
  return (
    select jsonb_build_object(
      'fasts_30d', count(distinct pk.id),
      'clubs_30d', count(distinct pk.club_id),
      'starters_30d', count(distinct pk.created_by),
      'asked_30d', count(m.user_id) filter (where m.user_id <> pk.created_by),
      'joined_30d', count(m.user_id) filter (where m.user_id <> pk.created_by and m.status = 'joined'),
      'paid_30d', count(m.user_id) filter (where m.paid_at is not null),
      'bones_30d', count(m.user_id) filter (where m.paid_at is not null) * (select pack_bonus from public.fasting_config where id))
    from public.fast_packs pk
    join public.fast_pack_members m on m.pack_id = pk.id and not public.is_test_account(m.user_id)
    where pk.club_id is not null and pk.created_at > now() - interval '30 days');
end;
$$;
revoke execute on function public.admin_club_fast_overview() from public, anon;
grant execute on function public.admin_club_fast_overview() to authenticated;

-- Friends I've been in a pack fast with, most recent first, so they lead
-- Fast together's long friend list (FC1).
create or replace function public.fasting_pack_mates()
returns uuid[]
language sql
stable
security definer set search_path = public
as $$
  select coalesce(array_agg(x.user_id order by x.last desc), '{}')
  from (
    select o.user_id, max(pk.created_at) as last
    from public.fast_pack_members mine
    join public.fast_packs pk on pk.id = mine.pack_id
    join public.fast_pack_members o on o.pack_id = pk.id and o.user_id <> mine.user_id and o.status = 'joined'
    where mine.user_id = auth.uid() and mine.status = 'joined'
      and public.fasting_are_friends(auth.uid(), o.user_id)
    group by o.user_id
    order by last desc
    limit 50
  ) x;
$$;
revoke execute on function public.fasting_pack_mates() from public, anon;
grant execute on function public.fasting_pack_mates() to authenticated;
