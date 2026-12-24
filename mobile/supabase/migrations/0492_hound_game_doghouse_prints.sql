-- 0492: paw prints and small gifts at a friend's doghouse in the hound game
-- (Steve, Dec 2026, in the game's project, approving its doghouse mock-ups:
-- the doghouse stands in the middle of the park and visiting friends can
-- leave a paw print and a small gift). Separate from the Kennel yard's own
-- prints (leave_pawprint, 0150). No words anywhere: children play this.
--
--   hg_leave(p_friend, p_day, p_gift)
--       a paw print at a friend's doghouse, with an optional gift from the
--       list (flower, ball, sticks, shell; null for none). Once a day per
--       friend; p_day is the visitor's own date (UTC +/- a day). Friends by
--       the hg_friends rule (accepted, not automatic, neither blocking), and
--       refused when the owner has leaving off. Returns {id, day, gift}.
--   A print is {id, by (their user id), name (board_name), hound (their
--       hound's name), coat, breed (Kennel ids), gift, at}.
--   hg_left()
--       what's at your own doghouse: {on (your switch), prints: the newest
--       print from each friend, nine at most, newest first, waiting: the
--       prints you haven't taken in yet}.
--   hg_take_left()
--       takes the waiting prints in, once: {gifts: {flower, ball, sticks,
--       shell}}, how many of each this call took (zeros the next time).
--   hg_wipe_left(p_id)     you wipe one print at your doghouse (its gift too,
--                          if it wasn't taken in).
--   hg_set_leaving(p_on)   your switch (on to start): {on}.
--   hg_park(p_friend) (0491) also returns {on, left_today (you've left one
--       there today, by your own date), prints}. A guest who isn't your own
--       friend has by, name and hound null; you see only your own gift. A
--       park never saved now has built, solved and at null (0491 answered null).
--
-- Prints and gifts between two people are deleted when they stop being
-- friends (unfriended, or the friendship turns automatic) or either blocks
-- the other, and with an account (on delete cascade). Gifts already taken in
-- are the game's to keep.
--
-- Run this once, after 0491, in the SQL Editor.

create table if not exists game.home_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  leaving boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table game.home_prefs enable row level security;

create table if not exists game.left_at_home (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  visitor_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  gift text check (gift is null or gift in ('flower', 'ball', 'sticks', 'shell')),
  at timestamptz not null default now(),
  taken_at timestamptz,
  wiped_at timestamptz,
  unique (owner_id, visitor_id, day),
  check (owner_id <> visitor_id)
);
create index if not exists left_at_home_owner on game.left_at_home (owner_id, at desc);
alter table game.left_at_home enable row level security;

-- Friends for the game: accepted, not automatic, neither blocking (hg_friends).
create or replace function public.hg_are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select a is not null and b is not null and a <> b
     and exists (select 1 from public.friendships f
                 where f.status = 'accepted' and not f.auto
                   and ((f.requester_id = a and f.recipient_id = b) or (f.requester_id = b and f.recipient_id = a)))
     and not public.social_blocked(a, b);
$$;
revoke execute on function public.hg_are_friends(uuid, uuid) from public, anon, authenticated;

create or replace function public.hg_leaving_on(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select h.leaving from game.home_prefs h where h.user_id = p_user), true);
$$;
revoke execute on function public.hg_leaving_on(uuid) from public, anon, authenticated;

create or replace function public.hg_leave(p_friend uuid, p_day date, p_gift text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  utc_today date := (now() at time zone 'utc')::date;
  v_id uuid;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_day is null or p_day < utc_today - 1 or p_day > utc_today + 1 then
    raise exception 'That isn''t today.';
  end if;
  if p_gift is not null and p_gift not in ('flower', 'ball', 'sticks', 'shell') then
    raise exception 'That isn''t a gift.';
  end if;
  if not public.hg_are_friends(me, p_friend) then
    raise exception 'Only at a friend''s doghouse.';
  end if;
  if not public.hg_leaving_on(p_friend) then
    raise exception 'Their doghouse is closed to prints.';
  end if;
  insert into game.left_at_home (owner_id, visitor_id, day, gift)
  values (p_friend, me, p_day, p_gift)
  on conflict (owner_id, visitor_id, day) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'You already left one today.';
  end if;
  return jsonb_build_object('id', v_id, 'day', p_day, 'gift', p_gift);
end;
$$;
revoke execute on function public.hg_leave(uuid, date, text) from public, anon;
grant execute on function public.hg_leave(uuid, date, text) to authenticated;

-- One print, as the game draws it: {id, by, name, hound, coat, breed, gift, at}.
-- p_who false: a guest who isn't the viewer's friend, so by, name and hound
-- are null (the coat and breed still colour the print).
create or replace function public.hg_print_json(p_viewer uuid, l game.left_at_home, p_who boolean, p_gift boolean)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', l.id,
    'by', case when p_who then l.visitor_id end,
    'name', case when p_who then public.board_name(p_viewer, l.visitor_id) end,
    'hound', case when p_who then k.name end,
    'coat', k.coat_id,
    'breed', k.breed_id,
    'gift', case when p_gift then l.gift end,
    'at', l.at)
  from (select 1) one left join public.kennels k on k.user_id = l.visitor_id;
$$;
revoke execute on function public.hg_print_json(uuid, game.left_at_home, boolean, boolean) from public, anon, authenticated;

create or replace function public.hg_left()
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
  return jsonb_build_object(
    'on', public.hg_leaving_on(me),
    'prints', coalesce((
      select jsonb_agg(public.hg_print_json(me, x, true, true) order by x.at desc)
      from (select y.* from (select distinct on (l.visitor_id) l.*
                             from game.left_at_home l
                             where l.owner_id = me and l.wiped_at is null and public.hg_are_friends(me, l.visitor_id)
                             order by l.visitor_id, l.at desc) y
            order by y.at desc limit 9) x), '[]'::jsonb),
    'waiting', coalesce((
      select jsonb_agg(public.hg_print_json(me, l, true, true) order by l.at desc)
      from game.left_at_home l
      where l.owner_id = me and l.taken_at is null and l.wiped_at is null
        and public.hg_are_friends(me, l.visitor_id)), '[]'::jsonb));
end;
$$;
revoke execute on function public.hg_left() from public, anon;
grant execute on function public.hg_left() to authenticated;

create or replace function public.hg_take_left()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  g jsonb := '{"flower": 0, "ball": 0, "sticks": 0, "shell": 0}'::jsonb;
  r record;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  for r in
    update game.left_at_home l set taken_at = now()
     where l.owner_id = me and l.taken_at is null and l.wiped_at is null
       and public.hg_are_friends(me, l.visitor_id)
    returning l.gift
  loop
    if r.gift is not null then
      g := jsonb_set(g, array[r.gift], to_jsonb((g ->> r.gift)::int + 1));
    end if;
  end loop;
  return jsonb_build_object('gifts', g);
end;
$$;
revoke execute on function public.hg_take_left() from public, anon;
grant execute on function public.hg_take_left() to authenticated;

create or replace function public.hg_wipe_left(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  update game.left_at_home set wiped_at = now() where id = p_id and owner_id = me and wiped_at is null;
  if not found then
    raise exception 'That print isn''t there.';
  end if;
end;
$$;
revoke execute on function public.hg_wipe_left(uuid) from public, anon;
grant execute on function public.hg_wipe_left(uuid) to authenticated;

create or replace function public.hg_set_leaving(p_on boolean)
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
  if p_on is null then
    raise exception 'On or off.';
  end if;
  insert into game.home_prefs (user_id, leaving) values (me, p_on)
  on conflict (user_id) do update set leaving = excluded.leaving, updated_at = now();
  return jsonb_build_object('on', p_on);
end;
$$;
revoke execute on function public.hg_set_leaving(boolean) from public, anon;
grant execute on function public.hg_set_leaving(boolean) to authenticated;

-- hg_park (0491) with the doghouse's prints.
create or replace function public.hg_park(p_friend uuid)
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
  if not public.hg_are_friends(me, p_friend) then
    raise exception 'Only a friend''s park.';
  end if;
  -- A park never saved: built, solved and at are null (0491 answered null).
  return coalesce((select jsonb_build_object('built', p.park -> 'built', 'solved', p.park -> 'solved', 'at', p.at)
                   from game.parks p where p.user_id = p_friend),
                  jsonb_build_object('built', null, 'solved', null, 'at', null))
    || jsonb_build_object(
      'on', public.hg_leaving_on(p_friend),
      'left_today', exists (select 1 from game.left_at_home l
                            where l.owner_id = p_friend and l.visitor_id = me
                              and l.day = (now() at time zone coalesce((select pr.time_zone from public.profiles pr where pr.id = me), 'UTC'))::date),
      'prints', coalesce((
        select jsonb_agg(public.hg_print_json(me, x, x.visitor_id = me or public.hg_are_friends(me, x.visitor_id), x.visitor_id = me)
                         order by x.at desc)
        from (select l.* from (select distinct on (l.visitor_id) l.*
                               from game.left_at_home l
                               where l.owner_id = p_friend and l.wiped_at is null
                                 and public.hg_are_friends(p_friend, l.visitor_id)
                               order by l.visitor_id, l.at desc) l
              order by l.at desc limit 9) x), '[]'::jsonb));
end;
$$;
revoke execute on function public.hg_park(uuid) from public, anon;
grant execute on function public.hg_park(uuid) to authenticated;

-- Not friends any more, or a block: what they left each other goes.
create or replace function public.hg_left_on_friendship()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'accepted' then
      delete from game.left_at_home l
       where (l.owner_id = old.requester_id and l.visitor_id = old.recipient_id)
          or (l.owner_id = old.recipient_id and l.visitor_id = old.requester_id);
    end if;
    return old;
  end if;
  if old.status = 'accepted' and (new.status <> 'accepted' or (new.auto and not old.auto)) then
    delete from game.left_at_home l
     where (l.owner_id = old.requester_id and l.visitor_id = old.recipient_id)
        or (l.owner_id = old.recipient_id and l.visitor_id = old.requester_id);
  end if;
  return new;
end;
$$;
revoke execute on function public.hg_left_on_friendship() from public, anon, authenticated;
drop trigger if exists hg_left_on_friendship on public.friendships;
create trigger hg_left_on_friendship after update or delete on public.friendships
  for each row execute function public.hg_left_on_friendship();

create or replace function public.hg_left_on_block()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from game.left_at_home l
   where (l.owner_id = new.blocker and l.visitor_id = new.blocked)
      or (l.owner_id = new.blocked and l.visitor_id = new.blocker);
  return new;
end;
$$;
revoke execute on function public.hg_left_on_block() from public, anon, authenticated;
drop trigger if exists hg_left_on_block on public.user_blocks;
create trigger hg_left_on_block after insert on public.user_blocks
  for each row execute function public.hg_left_on_block();
