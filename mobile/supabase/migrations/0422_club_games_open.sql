-- 0422: club challenges stay open (Steve, Dec 2026: "As the creator of
-- challenges in Clubs, I want to be able to modify them if they close after a
-- few days for people. Club challenges should be open, especially for new
-- users who join a club").
--
-- Before: a game started from a club's Start a game closed to new players on
-- day 3 (join_closes_at), and one made in New challenge and posted to a club
-- closed 24 hours after it started. Now a challenge in a club (started for it,
-- or posted to it) takes new players until it ends, so someone who joins the
-- club next week can still play. Its creator, or the club's owner or
-- organizers, can close joining and open it again (club_join_closed_at,
-- club_challenge_set_open). A Global or a community challenge posted to a
-- club keeps its own window, and a Chase with a head start keeps its roles'
-- window. A challenge can be posted to a club any time before it ends.

alter table public.challenges add column if not exists club_join_closed_at timestamptz;

-- Each close and reopen, for Admin.
create table if not exists public.club_join_changes (
  id bigserial primary key,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  open boolean not null,
  at timestamptz not null default now()
);
alter table public.club_join_changes enable row level security;
revoke all on public.club_join_changes from anon, authenticated;

-- A challenge in a club: started for one or posted to one, and not a Global
-- or a community challenge (those keep their own joining).
create or replace function public.challenge_in_club(c public.challenges)
returns boolean
language sql
stable
as $$
  select not coalesce(c.is_global, false) and not coalesce(c.community, false)
    and (c.club_id is not null or exists (select 1 from public.club_posts cp where cp.challenge_id = c.id));
$$;
revoke execute on function public.challenge_in_club(public.challenges) from public, anon, authenticated;

create or replace function public.club_challenge_open(c public.challenges)
returns boolean
language sql
stable
as $$
  select now() < c.ends_at
    and case
      when c.kind = 'hunt' and coalesce(c.head_start_days, 0) > 0
        then (c.join_closes_at is null or now() < c.join_closes_at)
             and now() < c.starts_at + make_interval(days => c.head_start_days)
      when public.challenge_in_club(c) then c.club_join_closed_at is null
      else (c.join_closes_at is null or now() < c.join_closes_at)
           and now() < greatest(c.starts_at, c.created_at) + interval '24 hours'
    end;
$$;
revoke execute on function public.club_challenge_open(public.challenges) from public, anon, authenticated;

-- When it stops taking new players (Needs you's order).
create or replace function public.club_join_closes(c public.challenges)
returns timestamptz
language sql
stable
as $$
  select case
    when c.kind = 'hunt' and coalesce(c.head_start_days, 0) > 0
      then least(c.ends_at, coalesce(c.join_closes_at, 'infinity'::timestamptz), c.starts_at + make_interval(days => c.head_start_days))
    when public.challenge_in_club(c) then least(c.ends_at, coalesce(c.club_join_closed_at, 'infinity'::timestamptz))
    else least(c.ends_at, coalesce(c.join_closes_at, 'infinity'::timestamptz), greatest(c.starts_at, c.created_at) + interval '24 hours')
  end;
$$;
revoke execute on function public.club_join_closes(public.challenges) from public, anon, authenticated;

-- A club game's own joining window now runs to its end, so every read of
-- join_closes_at agrees (the ones already running too).
update public.challenges c set join_closes_at = c.ends_at
where c.club_id is not null and c.ends_at > now() and c.join_closes_at is distinct from c.ends_at
  and not coalesce(c.is_global, false) and not (c.kind = 'hunt' and coalesce(c.head_start_days, 0) > 0);

create or replace function public.club_start_game(
  p_club_id uuid,
  p_kind text,
  p_name text,
  p_days int,
  p_starts_at timestamptz,
  p_start_day date
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cl public.clubs;
  v_starts timestamptz;
  v_ends timestamptz;
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_kind public.challenge_kind;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cl from public.clubs where id = p_club_id and removed_at is null;
  if not found then
    raise exception 'That club isn''t on Hound anymore.';
  end if;
  if not exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  if not public.club_quick_kind(p_kind) then
    raise exception 'That game is started from New challenge, with the club picked.';
  end if;
  begin
    v_kind := p_kind::public.challenge_kind;
  exception when invalid_text_representation then
    raise exception 'That game isn''t on this server yet.';
  end;
  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception 'A club game runs 1 to 30 days.';
  end if;
  if v_name is null or char_length(v_name) > 60 then
    raise exception 'Give it a name (up to 60 letters).';
  end if;
  perform public.club_words_check(v_name, null, null);
  v_starts := greatest(coalesce(p_starts_at, now()), now() - interval '1 day');
  if v_starts > now() + interval '8 days' then
    raise exception 'Start it within the week.';
  end if;
  v_ends := v_starts + make_interval(days => p_days);
  -- A double tap: the same game by the same person in the last minute
  -- opens the one just made instead of making a second (0388). Any other
  -- game starts, so a club runs as many at once as its members like.
  select c.id into v_id from public.challenges c
  where c.club_id = cl.id and c.created_by = me and c.kind = v_kind
    and c.created_at > now() - interval '1 minute'
  order by c.created_at desc limit 1;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at, club_id)
  values (v_name, v_kind, me, p_days, v_starts, v_ends, v_ends, cl.id)
  returning id into v_id;
  -- Move points on where the game can count them (the ten Global-only games
  -- and the anyone's games set it up themselves, 0387 and their triggers).
  update public.challenges c set counts = 'move' where c.id = v_id and public.move_counts_kind_ok(c);
  if p_start_day is not null and abs(p_start_day - (v_starts at time zone 'UTC')::date) <= 1 then
    update public.challenges set start_day = p_start_day where id = v_id;
  end if;
  insert into public.challenge_participants (challenge_id, user_id) values (v_id, me) on conflict do nothing;
  perform public.post_to_clubs(v_id, array[cl.id]);
  return v_id;
end;
$$;
revoke execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) from public, anon;
grant execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) to authenticated;

-- Posting: any time before it ends (a Global or a community challenge keeps
-- its own window).
create or replace function public.post_to_clubs(p_challenge_id uuid, p_club_ids uuid[])
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
  cl public.clubs;
  n int := 0;
  to_users uuid[];
begin
  select * into c from public.challenges where id = p_challenge_id;
  if not found or c.created_by is distinct from me then
    raise exception 'Only the challenge''s creator can post it to clubs.';
  end if;
  if not public.club_kind_ok(c.kind) then
    raise exception 'That kind of challenge can''t be posted to a club.';
  end if;
  if now() >= c.ends_at then
    raise exception 'This challenge has ended.';
  end if;
  if (coalesce(c.is_global, false) or coalesce(c.community, false)) and not public.club_challenge_open(c) then
    raise exception 'This challenge isn''t taking new players anymore.';
  end if;
  if c.club_join_closed_at is not null then
    raise exception 'Joining is closed for this challenge. Open it again first.';
  end if;
  for cl in
    select x.* from public.clubs x
    join public.club_members m on m.club_id = x.id and m.user_id = me
    where x.id = any (coalesce(p_club_ids, '{}')) and x.removed_at is null
  loop
    insert into public.club_posts (club_id, challenge_id, posted_by) values (cl.id, c.id, me) on conflict do nothing;
    if found then
      n := n + 1;
      select array_agg(m.user_id) into to_users from public.club_members m
        where m.club_id = cl.id and m.user_id <> me and not m.muted
          and not exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = m.user_id)
          and public.social_push_reachable(m.user_id);
      if to_users is not null then
        perform public.social_notify(jsonb_build_object(
          'kind', 'club_post',
          'from_user', me,
          'to_users', to_jsonb(to_users),
          'challenge_id', c.id,
          'challenge_name', c.name,
          'club_id', cl.id,
          'club_name', cl.name
        ));
      end if;
    end if;
  end loop;
  return n;
end;
$$;
revoke execute on function public.post_to_clubs(uuid, uuid[]) from public, anon;
grant execute on function public.post_to_clubs(uuid, uuid[]) to authenticated;

-- Who can open and close a club challenge's joining: its creator, or an owner
-- or organizer of a club it's in.
create or replace function public.club_challenge_can_edit(c public.challenges, p_user uuid)
returns boolean
language sql
stable
as $$
  select p_user is not null and (
    c.created_by = p_user
    or exists (
      select 1 from public.club_members m
      where m.user_id = p_user and m.role in ('owner', 'organizer')
        and (m.club_id = c.club_id or exists (select 1 from public.club_posts cp where cp.challenge_id = c.id and cp.club_id = m.club_id))
    )
  );
$$;
revoke execute on function public.club_challenge_can_edit(public.challenges, uuid) from public, anon, authenticated;

-- Open or close joining. Returns challenge_club's answer.
create or replace function public.club_challenge_set_open(p_challenge uuid, p_open boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
begin
  select * into c from public.challenges where id = p_challenge;
  if not found or not public.challenge_in_club(c) then
    raise exception 'That challenge isn''t in a club.';
  end if;
  if not public.club_challenge_can_edit(c, me) then
    raise exception 'Only whoever made it, or the club''s organizers, can change that.';
  end if;
  if now() >= c.ends_at then
    raise exception 'This challenge has ended.';
  end if;
  if (c.club_join_closed_at is null) is distinct from coalesce(p_open, true) then
    update public.challenges set club_join_closed_at = case when coalesce(p_open, true) then null else now() end
    where id = c.id;
    insert into public.club_join_changes (challenge_id, user_id, open) values (c.id, me, coalesce(p_open, true));
  end if;
  return public.challenge_club(c.id);
end;
$$;
revoke execute on function public.club_challenge_set_open(uuid, boolean) from public, anon;
grant execute on function public.club_challenge_set_open(uuid, boolean) to authenticated;

-- The club a challenge is in: the one it was started for, else the first it
-- was posted to (one of yours first). Now with whether it takes new players,
-- whether you can change that, and whether it was started for the club.
create or replace function public.challenge_club(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', cl.id, 'name', cl.name, 'sport', cl.sport, 'color', cl.color, 'games', to_jsonb(cl.games),
    'member', exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = auth.uid()),
    'started_here', c.club_id is not null,
    'open', public.club_challenge_open(c),
    'closed_at', c.club_join_closed_at,
    'ended', now() >= c.ends_at,
    'can_edit', public.club_challenge_can_edit(c, auth.uid()),
    'players', (select count(*) from public.challenge_participants p where p.challenge_id = c.id))
  from public.challenges c
  join lateral (
    select x.* from public.clubs x
    where x.removed_at is null
      and (x.id = c.club_id or (c.club_id is null and exists (select 1 from public.club_posts cp where cp.club_id = x.id and cp.challenge_id = c.id)))
    order by (x.id = c.club_id) desc nulls last,
             exists (select 1 from public.club_members m where m.club_id = x.id and m.user_id = auth.uid()) desc,
             x.name
    limit 1
  ) cl on true
  where c.id = p_challenge and auth.uid() is not null
    and not coalesce(c.is_global, false) and not coalesce(c.community, false);
$$;
revoke execute on function public.challenge_club(uuid) from public, anon;
grant execute on function public.challenge_club(uuid) to authenticated;

-- ── Admin → Overview → Fitness → Clubs for games: joining ──
-- A late joiner joined a club challenge after it would have closed before
-- 0422 (day 3 for a club's game, a day for one posted to a club).
create or replace function public.admin_club_joining_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return (
    with club_ch as (
      select c.* from public.challenges c
      where not coalesce(c.is_global, false) and not coalesce(c.community, false)
        and (c.club_id is not null or exists (select 1 from public.club_posts cp where cp.challenge_id = c.id))
    ),
    late as (
      select p.user_id, p.challenge_id, p.joined_at,
             exists (select 1 from public.club_members m
                     where m.user_id = p.user_id and m.joined_at > greatest(c.starts_at, c.created_at)
                       and (m.club_id = c.club_id or exists (select 1 from public.club_posts cp where cp.challenge_id = c.id and cp.club_id = m.club_id))) as new_member
      from club_ch c join public.challenge_participants p on p.challenge_id = c.id
      where p.user_id is distinct from c.created_by and not public.is_test_account(p.user_id)
        and p.joined_at > greatest(c.starts_at, c.created_at) + case when c.club_id is not null then interval '3 days' else interval '24 hours' end
    )
    select jsonb_build_object(
      'open_now', (select count(*) from club_ch c where now() < c.ends_at and c.club_join_closed_at is null),
      'closed_now', (select count(*) from club_ch c where now() < c.ends_at and c.club_join_closed_at is not null),
      'closes', (select count(*) from public.club_join_changes x where not x.open),
      'reopens', (select count(*) from public.club_join_changes x where x.open),
      'late_7d', (select count(*) from late where joined_at > now() - interval '7 days'),
      'late_ever', (select count(*) from late),
      'late_new_members', (select count(*) from late where new_member),
      'late_people', (select count(distinct user_id) from late)
    )
  );
end;
$$;
revoke execute on function public.admin_club_joining_overview() from public, anon;
grant execute on function public.admin_club_joining_overview() to authenticated;
