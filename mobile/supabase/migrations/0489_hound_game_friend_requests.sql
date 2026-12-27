-- 0489: answering Hound friend requests from the hound game (Steve, Dec 2026:
-- his daughter should be able to say yes to a friend request inside the game).
--
-- The game never writes Hound's tables itself, so two calls do what the
-- Friends screen does (supabaseFriends.ts):
--   hg_friend_requests()          the requests waiting on your yes:
--                                 [{id (the friendship's id), user_id, name, at}],
--                                 newest first, the name by board_name (their
--                                 username, since they aren't a friend yet),
--                                 blocked people left out.
--   hg_answer_friend(p_id, p_accept)
--                                 only the person asked can answer. Yes sets
--                                 the request accepted, as the app does, so
--                                 0065's trigger pushes "accepted" to whoever
--                                 asked; no deletes it, as the app's Decline
--                                 does (no push). An answered or missing
--                                 request is a plain error. Returns
--                                 {id, accepted, user_id, name}.
--
-- And add_friend_by_code (0019), which the game also uses:
--   - a code between two people where either has blocked the other now says
--     the code matches no one, as for a wrong code (it made them friends);
--   - a code redeemed between people who are only friends because the signup
--     made it (friendships.auto, 0480: everyone's first friend) makes that
--     friendship real instead of saying "You're already friends", since a code
--     is a friend made on purpose (0480's own rule).
--
-- Run this once, after 0488, in the SQL Editor.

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
    select jsonb_agg(jsonb_build_object('id', f.id, 'user_id', f.requester_id,
        'name', public.board_name(me, f.requester_id), 'at', f.created_at)
      order by f.created_at desc, f.id)
    from public.friendships f
    where f.recipient_id = me and f.status = 'pending'
      and not public.social_blocked(me, f.requester_id)), '[]'::jsonb);
end;
$$;
revoke execute on function public.hg_friend_requests() from public, anon;
grant execute on function public.hg_friend_requests() to authenticated;

create or replace function public.hg_answer_friend(p_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  f public.friendships%rowtype;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_id is null or p_accept is null then
    raise exception 'Say which request, and yes or no.';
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

create or replace function public.add_friend_by_code(code text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  owner_id uuid;
  me uuid := auth.uid();
  existing record;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;

  select id into owner_id from public.profiles where friend_code = code;
  -- Blocked either way reads as a wrong code, so it tells no one anything.
  if owner_id is null or (owner_id <> me and public.social_blocked(me, owner_id)) then
    raise exception 'That code doesn''t match anyone on Hound.';
  end if;
  if owner_id = me then
    raise exception 'That''s your own code.';
  end if;

  select id, status, auto into existing
  from public.friendships
  where (requester_id = owner_id and recipient_id = me)
     or (requester_id = me and recipient_id = owner_id)
  limit 1;

  if found then
    if existing.status = 'accepted' then
      if existing.auto then
        -- Friends only because the signup made it: a code is on purpose.
        update public.friendships set auto = false where id = existing.id;
        return;
      end if;
      raise exception 'You''re already friends.';
    end if;
    -- Either direction, a pending row just needed one side to say yes.
    update public.friendships set status = 'accepted' where id = existing.id;
    return;
  end if;

  -- Opening someone's own code is already mutual: straight to 'accepted'.
  insert into public.friendships (requester_id, recipient_id, status)
  values (owner_id, me, 'accepted');
end;
$$;
revoke execute on function public.add_friend_by_code(text) from public, anon;
grant execute on function public.add_friend_by_code(text) to authenticated;
