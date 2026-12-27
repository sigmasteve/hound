-- 0429: Games → Join is everything you could join (Steve, Dec 2026: "Maybe
-- Join can be leveraged for games, clubs, challenges, etc. - this way it can
-- get more usage"; "Build Join as drawn", Join1-Join2 on the design canvas).
-- The phone puts it together from reads it already has (invites, club games,
-- Global challenges, community challenges, Pack Activities); this adds the
-- clubs you could join with why they'd suit you, and counts the Join tab's
-- joins by kind for Admin.
--
--   join_clubs_suggest()     public clubs you're not in: new, your friends'
--                            and near you, each with its reason.
--   note_invite_flag(...)    takes the Join tab's places too.

create or replace function public.join_clubs_suggest()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  my_cc text;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not coalesce((select cfg.enabled from public.club_config cfg), false) then
    return '[]'::jsonb;
  end if;
  my_cc := public.country_of_user(me);
  return coalesce((
    select jsonb_agg(r.j || jsonb_build_object(
        'friends', r.friends, 'friend_count', r.friend_count, 'local', r.local,
        'created_at', r.created_at, 'is_new', r.created_at > now() - interval '14 days')
      order by r.friend_count desc, (r.created_at > now() - interval '14 days') desc, r.local desc, r.members desc, r.name)
    from (
      select public.club_row(c, me) as j, c.name, c.created_at,
        (select count(*) from public.club_members m where m.club_id = c.id) as members,
        coalesce((
          select jsonb_agg(x.name) from (
            select coalesce(nullif(p.name, ''), p.username, 'A friend') as name
            from public.club_members m
            join public.friendships f on f.status = 'accepted'
              and ((f.requester_id = me and f.recipient_id = m.user_id) or (f.recipient_id = me and f.requester_id = m.user_id))
            join public.profiles p on p.id = m.user_id
            where m.club_id = c.id
            order by p.name
            limit 3) x), '[]'::jsonb) as friends,
        (select count(*) from public.club_members m
          join public.friendships f on f.status = 'accepted'
            and ((f.requester_id = me and f.recipient_id = m.user_id) or (f.recipient_id = me and f.requester_id = m.user_id))
          where m.club_id = c.id) as friend_count,
        case when my_cc is null then 0 else
          (select count(*) from public.club_members m where m.club_id = c.id
             and public.country_of_user(m.user_id) = my_cc) end as local
      from public.clubs c
      where c.is_public and c.removed_at is null
        and not exists (select 1 from public.club_members m where m.club_id = c.id and m.user_id = me)
        and not public.is_test_account(c.created_by)
      order by c.created_at desc
      limit 200
    ) r
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.join_clubs_suggest() from public, anon;
grant execute on function public.join_clubs_suggest() to authenticated;

-- The Join tab's places, a kind each (0428's counts, Admin's Invites and joining).
create or replace function public.note_invite_flag(p_place text, p_action text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_place is null or p_place not in ('today', 'games', 'club_card', 'club_page',
       'join_all', 'join_games', 'join_clubs', 'join_community', 'join_pack', 'join_teams')
     or p_action is null or p_action not in ('seen', 'join', 'decline', 'not_now', 'badge') then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.invite_flag_taps (user_id, day, place, action, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_place, p_action, 1)
    on conflict (user_id, day, place, action) do update set n = public.invite_flag_taps.n + 1;
end;
$$;
revoke execute on function public.note_invite_flag(text, text) from public, anon;
grant execute on function public.note_invite_flag(text, text) to authenticated;
