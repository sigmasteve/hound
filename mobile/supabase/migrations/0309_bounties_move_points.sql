-- 0309: a bounty on steps or on Move points (Steve, Dec 2026: "Bounties
-- should shift to Steps or Move Points").
--
-- bounties.counts is 'steps' (the phone's steps today, as before) or
-- 'move': steps plus today's Move points, what a Move points challenge
-- counts. The poster picks in the sheet. A Move points bounty is claimed
-- with the phone's steps, and the server adds the claimer's own Move
-- points for their day (move_points_day), so the phone can't pad it.
-- list_bounties says which; the pushes say "Move points" for one.
--
-- Admin: admin_bounties_overview(), on Admin → Overview → Status →
-- Engagement (posted, by kind, and claimed, in the last 7 days).
--
-- Run this once, after 0308, in the SQL Editor, then deploy
-- send-social-push, before the app update.

alter table public.bounties add column if not exists counts text not null default 'steps'
  check (counts in ('steps', 'move'));

-- The 3-argument post_bounty goes: the new one takes counts (default
-- steps), so an older app still posts a steps bounty.
drop function if exists public.post_bounty(integer, integer, timestamptz);

create or replace function public.post_bounty(p_target_steps integer, p_bones integer, p_ends_at timestamptz, p_counts text default 'steps')
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  balance integer;
  new_id uuid;
  recipients uuid[];
  kind text := coalesce(p_counts, 'steps');
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if kind not in ('steps', 'move') then
    raise exception 'A bounty is on steps or Move points.';
  end if;
  if p_target_steps is null or p_target_steps not between 2000 and 60000 then
    raise exception 'Pick a target between 2,000 and 60,000.';
  end if;
  if p_bones is null or p_bones not between 10 and 100 then
    raise exception 'A bounty is 10 to 100 Bones.';
  end if;
  if p_ends_at is null or p_ends_at < now() + interval '30 minutes' or p_ends_at > now() + interval '26 hours' then
    raise exception 'It''s too late in the day for a bounty. Post one tomorrow.';
  end if;
  if not exists (
    select 1 from public.friendships f
    where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
  ) then
    raise exception 'Add a friend first: bounties are for your friends.';
  end if;

  perform public.refund_expired_bounties(me);
  if exists (select 1 from public.bounties b where b.poster_id = me and b.status = 'open') then
    raise exception 'You already have a bounty out.';
  end if;
  if (select count(*) from public.bounties b where b.poster_id = me and b.created_at > now() - interval '24 hours') >= 3 then
    raise exception 'That''s 3 bounties today. Post another tomorrow.';
  end if;

  select p.bones_balance into balance from public.profiles p where p.id = me for update;
  if coalesce(balance, 0) < p_bones then
    raise exception 'Not enough Bones for that bounty.';
  end if;

  update public.profiles p set bones_balance = p.bones_balance - p_bones where p.id = me;
  insert into public.bounties (poster_id, target_steps, bones, ends_at, counts)
    values (me, p_target_steps, p_bones, p_ends_at, kind)
    returning id into new_id;

  select coalesce(array_agg(x.friend), '{}') into recipients
  from (
    select case when f.requester_id = me then f.recipient_id else f.requester_id end as friend
    from public.friendships f
    where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
  ) x
  where public.social_push_reachable(x.friend);

  if array_length(recipients, 1) > 0 then
    perform public.social_notify(jsonb_build_object(
      'kind', 'bounty_posted', 'from_user', me, 'challenge_id', null,
      'to_users', to_jsonb(recipients), 'target_steps', p_target_steps, 'bones', p_bones, 'counts', kind));
  end if;

  return new_id;
end;
$$;

revoke execute on function public.post_bounty(integer, integer, timestamptz, text) from public, anon;
grant execute on function public.post_bounty(integer, integer, timestamptz, text) to authenticated;

-- p_steps is the phone's steps today; a Move points bounty adds the
-- claimer's Move points for their own day, worked out here.
create or replace function public.claim_bounty(p_bounty_id uuid, p_steps integer)
returns table (claimed boolean, bones integer)
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  b public.bounties;
  total integer;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_steps is null or p_steps not between 0 and 150000 then
    raise exception 'Invalid steps.';
  end if;
  select * into b from public.bounties x where x.id = p_bounty_id for update;
  if not found or b.poster_id = me or public.friend_relation(me, b.poster_id) <> 'friends' then
    raise exception 'That bounty isn''t open to you.';
  end if;
  total := p_steps + case when b.counts = 'move' then public.move_points_day(me, public.soccer_today(me)) else 0 end;
  if b.status <> 'open' or b.ends_at <= now() or total < b.target_steps then
    return query select false, 0;
    return;
  end if;

  update public.bounties x
    set status = 'claimed', claimed_by = me, claimed_steps = total, settled_at = now()
    where x.id = b.id;
  update public.profiles p set bones_balance = p.bones_balance + b.bones where p.id = me;
  insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
    values (me, 'bounty_won', 0, 0, b.bones);

  if public.social_push_reachable(b.poster_id) then
    perform public.social_notify(jsonb_build_object(
      'kind', 'bounty_claimed', 'from_user', me, 'to_user', b.poster_id, 'challenge_id', null,
      'target_steps', b.target_steps, 'bones', b.bones, 'counts', b.counts));
  end if;

  return query select true, b.bones;
end;
$$;

revoke execute on function public.claim_bounty(uuid, integer) from public, anon;
grant execute on function public.claim_bounty(uuid, integer) to authenticated;

-- list_bounties, with counts (a new column, so it's dropped first).
drop function if exists public.list_bounties();

create function public.list_bounties()
returns table (
  id uuid,
  mine boolean,
  poster_id uuid,
  poster_name text,
  poster_initials text,
  poster_frame_id text,
  poster_background_id text,
  poster_icon_id text,
  target_steps integer,
  bones integer,
  ends_at timestamptz,
  status text,
  claimed_by_me boolean,
  claimer_name text,
  settled_at timestamptz,
  counts text
)
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  perform public.refund_expired_bounties(me);

  return query
    select b.id,
      b.poster_id = me,
      b.poster_id,
      case when p.use_username and p.username is not null then p.username else p.name end,
      p.initials, p.equipped_frame_id, p.equipped_background_id, p.equipped_icon_id,
      b.target_steps, b.bones, b.ends_at, b.status,
      coalesce(b.claimed_by = me, false),
      case when c.id is null then null
           when c.use_username and c.username is not null then c.username else c.name end,
      b.settled_at,
      b.counts
    from public.bounties b
    join public.profiles p on p.id = b.poster_id
    left join public.profiles c on c.id = b.claimed_by
    where (
        b.poster_id = me
        and (b.status = 'open' or b.settled_at > now() - interval '12 hours')
      ) or (
        b.poster_id <> me
        and public.friend_relation(me, b.poster_id) = 'friends'
        and ((b.status = 'open' and b.ends_at > now())
             or (b.status = 'claimed' and b.settled_at > now() - interval '12 hours'))
      )
    order by (b.poster_id = me) desc, (b.status = 'open') desc, b.created_at desc
    limit 20;
end;
$$;

revoke execute on function public.list_bounties() from public, anon;
grant execute on function public.list_bounties() to authenticated;

create or replace function public.admin_bounties_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return (
    select jsonb_build_object(
      'posted_7d', count(*),
      'steps_7d', count(*) filter (where b.counts = 'steps'),
      'move_7d', count(*) filter (where b.counts = 'move'),
      'claimed_steps_7d', count(*) filter (where b.counts = 'steps' and b.status = 'claimed'),
      'claimed_move_7d', count(*) filter (where b.counts = 'move' and b.status = 'claimed'),
      'posters_move_7d', count(distinct b.poster_id) filter (where b.counts = 'move'),
      'move_ever', (select count(*) from public.bounties x where x.counts = 'move'))
    from public.bounties b
    where b.created_at > now() - interval '7 days');
end;
$$;

revoke execute on function public.admin_bounties_overview() from public, anon;
grant execute on function public.admin_bounties_overview() to authenticated;
