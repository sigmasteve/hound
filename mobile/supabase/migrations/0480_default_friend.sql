-- 0480: the default first friend takes asks only from real friends.
--
-- Every new account is friends with the default first friend (0034's
-- is_default_friend: Steve). With the Jan 1 launch, everyone would ask him for
-- a pair streak, invite him to games, message him and ping him. Steve, Dec
-- 2026: "Let's limit pair streaks and others, unless I initiate them ... I also
-- want my actual friends and contacts to invite me to a match"; "can we add an
-- admin flag for default friend, so I can modify it to a separate account or
-- test account in the future".
--
-- A friendship the signup made is `auto` (friendships.auto). Over an automatic
-- friendship (`friend_held(from, to)`), the other person can't:
--   - ask the default friend for a pair streak (pair_streaks' trigger; and
--     pair_matches leaves them out),
--   - open a chat with them (a DM is refused, a group leaves them out),
--   - invite them to a challenge (challenge_invites' trigger),
--   - send them friend pings: nudges, reactions, yard pawprints and treats,
--     gifts, trash talk, bounties and Journeys posted, club invites, comments
--     (send-social-push asks `social_held_recipients`),
--   - see their recorded walks, runs and reps in the feed (social_feed,
--     social_can_see).
-- It becomes a real friendship once the default friend starts one of those
-- with them (a pair ask, a chat, a challenge invite), or marks them real on
-- Admin → Status → First friend (`default_friend_set_real`), which suggests
-- the ones they've already played, chatted or paired with. Friends made by a
-- code, a link, a request or the default friend's own invite are real from
-- the start.
--
-- Admin's person page has the Default first friend switch
-- (`admin_set_default_friend`): it only changes who new signups are friended
-- with; friendships already made stay.

alter table public.friendships add column if not exists auto boolean not null default false;

-- Friendships the signup made: with a default friend, within 5 minutes of the
-- account being made. Later ones came from a code, a link or a request.
update public.friendships f
   set auto = true
  from public.profiles d, public.profiles p
 where d.is_default_friend
   and ((f.requester_id = d.id and f.recipient_id = p.id) or (f.recipient_id = d.id and f.requester_id = p.id))
   and f.status = 'accepted'
   and f.created_at <= p.created_at + interval '5 minutes';

-- New ones as they're made (handle_new_user, 0034): not when the default
-- friend invited this email themselves (pending_invites, still there then).
create or replace function public.friendships_mark_auto()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.status = 'accepted'
     and exists (select 1 from public.profiles d where d.id = new.requester_id and d.is_default_friend)
     and exists (select 1 from public.profiles p where p.id = new.recipient_id and p.created_at > now() - interval '5 minutes')
     and not exists (select 1 from public.pending_invites i join public.profiles p on lower(p.email) = lower(i.email)
                      where p.id = new.recipient_id and i.inviter_id = new.requester_id) then
    new.auto := true;
  end if;
  return new;
end;
$$;
revoke execute on function public.friendships_mark_auto() from public, anon, authenticated;
drop trigger if exists friendships_mark_auto on public.friendships;
create trigger friendships_mark_auto before insert on public.friendships
  for each row execute function public.friendships_mark_auto();

-- Whether p_from's asks are held from p_to: p_to is a default friend and
-- their friendship is still automatic.
create or replace function public.friend_held(p_from uuid, p_to uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select p_from is not null and p_to is not null and p_from <> p_to
     and coalesce((select d.is_default_friend from public.profiles d where d.id = p_to), false)
     and not coalesce((select d.is_default_friend from public.profiles d where d.id = p_from), false)
     and exists (select 1 from public.friendships f
                  where f.auto and f.status = 'accepted'
                    and least(f.requester_id, f.recipient_id) = least(p_from, p_to)
                    and greatest(f.requester_id, f.recipient_id) = greatest(p_from, p_to));
$$;
revoke execute on function public.friend_held(uuid, uuid) from public, anon, authenticated;

-- The default friend started something with them: the friendship is real.
create or replace function public.friend_make_real(p_default uuid, p_other uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.friendships f
     set auto = false
   where f.auto
     and coalesce((select d.is_default_friend from public.profiles d where d.id = p_default), false)
     and least(f.requester_id, f.recipient_id) = least(p_default, p_other)
     and greatest(f.requester_id, f.recipient_id) = greatest(p_default, p_other);
$$;
revoke execute on function public.friend_make_real(uuid, uuid) from public, anon, authenticated;

-- send-social-push: which of p_to this sender's pings are held from.
create or replace function public.social_held_recipients(p_from uuid, p_to uuid[])
returns uuid[]
language sql
stable
security definer set search_path = public
as $$
  select coalesce(array_agg(t), '{}'::uuid[]) from unnest(coalesce(p_to, '{}'::uuid[])) t
   where public.friend_held(p_from, t);
$$;
revoke execute on function public.social_held_recipients(uuid, uuid[]) from public, anon, authenticated;

-- The words when an ask is held: "<Name> is everyone's first friend on Hound".
create or replace function public.friend_held_words(p_to uuid, p_what text)
returns text
language sql
stable
security definer set search_path = public
as $$
  select coalesce(nullif(split_part(btrim(p.name), ' ', 1), ''), p.username, 'They')
         || ' is everyone''s first friend on Hound, so ' || p_what || ' only from friends they know. Try another friend.'
    from public.profiles p where p.id = p_to;
$$;
revoke execute on function public.friend_held_words(uuid, text) from public, anon, authenticated;

-- Pair streaks: held both ways round the ask.
create or replace function public.pair_streaks_default_friend()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if public.friend_held(new.a, new.b) then
    raise exception '%', public.friend_held_words(new.b, 'they take pair streak asks');
  end if;
  perform public.friend_make_real(new.a, new.b);
  return new;
end;
$$;
revoke execute on function public.pair_streaks_default_friend() from public, anon, authenticated;
drop trigger if exists pair_streaks_default_friend on public.pair_streaks;
create trigger pair_streaks_default_friend before insert on public.pair_streaks
  for each row execute function public.pair_streaks_default_friend();

-- Chats: a DM from an automatic friend is refused; a group leaves them out.
-- One the default friend opens makes it real.
create or replace function public.chat_members_default_friend()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  c public.chats%rowtype;
begin
  select * into c from public.chats where id = new.chat_id;
  if c.kind not in ('dm', 'group') or c.created_by is null or c.created_by = new.user_id then
    return new;
  end if;
  if public.friend_held(c.created_by, new.user_id) then
    if c.kind = 'dm' then
      raise exception '%', public.friend_held_words(new.user_id, 'they take messages');
    end if;
    return null;
  end if;
  perform public.friend_make_real(c.created_by, new.user_id);
  return new;
end;
$$;
revoke execute on function public.chat_members_default_friend() from public, anon, authenticated;
drop trigger if exists chat_members_default_friend on public.chat_members;
create trigger chat_members_default_friend before insert on public.chat_members
  for each row execute function public.chat_members_default_friend();

-- Challenge invites.
create or replace function public.challenge_invites_default_friend()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if public.friend_held(new.inviter_id, new.invitee_id) then
    raise exception '%', public.friend_held_words(new.invitee_id, 'they take invites');
  end if;
  perform public.friend_make_real(new.inviter_id, new.invitee_id);
  return new;
end;
$$;
revoke execute on function public.challenge_invites_default_friend() from public, anon, authenticated;
drop trigger if exists challenge_invites_default_friend on public.challenge_invites;
create trigger challenge_invites_default_friend before insert on public.challenge_invites
  for each row execute function public.challenge_invites_default_friend();

-- Admin's person page: Default first friend on or off.
create or replace function public.admin_set_default_friend(p_user uuid, p_on boolean)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'No such person.';
  end if;
  update public.profiles set is_default_friend = coalesce(p_on, false) where id = p_user;
  return coalesce(p_on, false);
end;
$$;
revoke execute on function public.admin_set_default_friend(uuid, boolean) from public, anon;
grant execute on function public.admin_set_default_friend(uuid, boolean) to authenticated;

create or replace function public.admin_is_default_friend(p_user uuid)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return coalesce((select is_default_friend from public.profiles where id = p_user), false);
end;
$$;
revoke execute on function public.admin_is_default_friend(uuid) from public, anon;
grant execute on function public.admin_is_default_friend(uuid) to authenticated;

-- The default friend marks friends real, or back to automatic.
create or replace function public.default_friend_set_real(p_friends uuid[], p_real boolean)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  n int;
begin
  if not coalesce((select is_default_friend from public.profiles where id = me), false) then
    raise exception 'Only the default first friend can do that.';
  end if;
  update public.friendships f
     set auto = not coalesce(p_real, true)
   where f.status = 'accepted'
     and ((f.requester_id = me and f.recipient_id = any (p_friends)) or (f.recipient_id = me and f.requester_id = any (p_friends)));
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.default_friend_set_real(uuid[], boolean) from public, anon;
grant execute on function public.default_friend_set_real(uuid[], boolean) to authenticated;

-- Admin → Status → First friend: who the default friends are and, for the
-- caller when they're one, every friend with whether it's real and what they
-- already do together (played a game that isn't a Global, chatted, paired),
-- which is what's suggested.
create or replace function public.admin_default_friend_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine boolean;
begin
  if not coalesce((select is_admin from public.profiles where id = me), false) then
    raise exception 'Admins only.';
  end if;
  mine := coalesce((select is_default_friend from public.profiles where id = me), false);
  return jsonb_build_object(
    'defaults', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username,
                                   'test', p.is_test, 'me', p.id = me) order by p.created_at)
                          from public.profiles p where p.is_default_friend), '[]'::jsonb),
    'me_default', mine,
    'friends', case when not mine then '[]'::jsonb else coalesce((
      with fr as (
        select case when f.requester_id = me then f.recipient_id else f.requester_id end as uid, f.auto
          from public.friendships f
         where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
      ),
      sig as (
        select fr.uid, fr.auto,
          exists (select 1 from public.challenge_participants a
                    join public.challenge_participants b on b.challenge_id = a.challenge_id and b.user_id = fr.uid
                    join public.challenges c on c.id = a.challenge_id
                   where a.user_id = me and not c.is_global) as played,
          exists (select 1 from public.chats c
                   where c.kind = 'dm' and c.dm_key = least(me::text, fr.uid::text) || ':' || greatest(me::text, fr.uid::text)
                     and exists (select 1 from public.chat_messages m where m.chat_id = c.id)) as chatted,
          exists (select 1 from public.pair_streaks ps
                   where least(ps.a, ps.b) = least(me, fr.uid) and greatest(ps.a, ps.b) = greatest(me, fr.uid)) as paired
          from fr
      )
      select jsonb_agg(jsonb_build_object(
               'id', s.uid, 'name', p.name, 'username', p.username, 'real', not s.auto,
               'played', s.played, 'chatted', s.chatted, 'paired', s.paired,
               'suggested', s.auto and (s.played or s.chatted or s.paired), 'joined', p.created_at)
             order by (s.auto and (s.played or s.chatted or s.paired)) desc, not s.auto desc, p.name)
        from sig s join public.profiles p on p.id = s.uid
       where not p.is_test
    ), '[]'::jsonb) end
  );
end;
$$;
revoke execute on function public.admin_default_friend_overview() from public, anon;
grant execute on function public.admin_default_friend_overview() to authenticated;

-- ── social_feed (0433): the default friend's walks and reps hide from automatic friends ──

create or replace function public.social_feed(p_before timestamptz default null, p_limit int default 20)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  n int := least(greatest(coalesce(p_limit, 20), 1), 40);
  since timestamptz := now() - interval '14 days';
  cut timestamptz := coalesce(p_before, now() + interval '1 minute');
begin
  if me is null then raise exception 'Sign in first.'; end if;
  return coalesce((
    with fr as (
      select case when f.requester_id = me then f.recipient_id else f.requester_id end as fid
      from public.friendships f
      where f.status = 'accepted' and (f.requester_id = me or f.recipient_id = me)
    ),
    who as (
      select fid as uid from fr
      where not public.social_blocked(me, fid)
    ),
    sharers as (
      select uid from who where public.social_shares(uid) and not public.friend_held(me, uid)
      union select me
    ),
    recs as (
      select 'rec:' || s.id as item, coalesce(s.finished_at, s.started_at) as at, s.id as sid, 'rec' as t
      from public.move_sessions s join public.move_routes r on r.session_id = s.id
      where s.user_id in (select uid from sharers) and s.finished_at is not null and not s.cancelled
        and s.finished_at > since and s.finished_at < cut and r.distance_mi >= 0.1
    ),
    reps as (
      select 'reps:' || s.id as item, s.finished_at as at, s.id as sid, 'reps' as t
      from public.move_sessions s
      where s.user_id in (select uid from sharers) and s.ref = 'reps' and s.finished_at is not null and not s.cancelled
        and s.finished_at > since and s.finished_at < cut
        and exists (select 1 from public.move_sets m where m.session_id = s.id)
    ),
    evs as (
      select 'r:' || ae.id as item, ae.created_at as at, ae.user_id as uid,
        case when ae.kind = 'steps_result' then 'won_steps' when ae.kind = 'tictacgo_result' then 'won_tictacgo'
             when ae.kind = 'hunt_result' and ae.score_points = 40 then 'won_chase_hunter'
             when ae.kind = 'hunt_result' then 'won_chase_escape' when ae.kind = 'bingo_result' then 'bingo_blackout'
             else 'streak_survived' end as ek, null::text as detail
      from public.activity_events ae
      where ae.user_id in (select uid from who) and ae.created_at > since and ae.created_at < cut
        and ((ae.kind = 'steps_result' and ae.score_points = 50) or (ae.kind = 'tictacgo_result' and ae.score_points = 35)
          or (ae.kind = 'hunt_result' and ae.score_points in (40, 30)) or (ae.kind = 'bingo_result' and ae.score_points = 40)
          or (ae.kind = 'streak_result' and ae.score_points = 40))
      union all
      select 'a:' || ua.user_id || ':' || ua.achievement_id, ua.earned_at, ua.user_id, 'achievement', a.name
      from public.user_achievements ua join public.achievements a on a.id = ua.achievement_id
      where ua.user_id in (select uid from who) and ua.earned_at > since and ua.earned_at < cut
      union all
      select 'p:' || pre.id, pre.created_at, pre.user_id, 'personal_record', pre.kind || ':' || pre.value::text
      from public.personal_record_events pre
      where pre.user_id in (select uid from who) and pre.created_at > since and pre.created_at < cut
    ),
    allx as (
      select item, at, sid, t, null::uuid as uid, null::text as ek, null::text as detail from recs
      union all select item, at, sid, t, null, null, null from reps
      union all select item, at, null, 'ev', uid, ek, detail from evs
    ),
    page as (select * from allx order by at desc limit n)
    select jsonb_agg(
      case when p.t = 'rec' then public.social_recording_json(me, p.sid)
           when p.t = 'reps' then (
             select jsonb_build_object('item', p.item, 'kind', 'reps', 'at', p.at, 'session_id', s.id,
               'minutes', s.minutes, 'pts', s.pts, 'user', public.social_person(s.user_id), 'mine', s.user_id = me,
               'reps', (select sum(m.reps) from public.move_sets m where m.session_id = s.id),
               'exercise', (select m.exercise from public.move_sets m where m.session_id = s.id
                            group by m.exercise order by sum(m.reps) desc limit 1),
               'exercises', (select count(distinct m.exercise) from public.move_sets m where m.session_id = s.id))
               || public.social_item_meta(me, p.item)
             from public.move_sessions s where s.id = p.sid)
           else jsonb_build_object('item', p.item, 'kind', p.ek, 'detail', p.detail, 'at', p.at,
                  'user', public.social_person(p.uid), 'mine', false) || public.social_item_meta(me, p.item)
      end order by p.at desc)
    from page p
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.social_feed(timestamptz, int) from public, anon;
grant execute on function public.social_feed(timestamptz, int) to authenticated;

-- ── social_can_see (0433): the same for opening one ──

create or replace function public.social_can_see(p_me uuid, p_item text)
returns boolean
language plpgsql
stable
security definer set search_path = public
as $$
declare
  o uuid := public.social_item_owner(p_item);
begin
  if o is null then return false; end if;
  if o = p_me then return true; end if;
  if public.social_blocked(p_me, o) or not public.social_are_friends(p_me, o) then return false; end if;
  if split_part(p_item, ':', 1) in ('rec', 'reps')
     and (not public.social_shares(o) or public.friend_held(p_me, o)) then return false; end if;
  return true;
end;
$$;
revoke execute on function public.social_can_see(uuid, text) from public, anon, authenticated;

-- ── pair_matches (0452): automatic friends don't see the default friend to pair with ──

create or replace function public.pair_matches()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  mine jsonb;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  mine := public.pair_match_stats(me);
  return jsonb_build_object('me', mine, 'friends', coalesce((
    with f as (
      select r.uid, public.pair_match_stats(r.uid) as s,
        exists (select 1 from public.pair_streaks p where p.status in ('invited', 'active')
                and least(p.a, p.b) = least(me, r.uid) and greatest(p.a, p.b) = greatest(me, r.uid)) as paired
      from public.social_friend_rows(me) r
      where not public.is_test_account(r.uid) and not public.friend_held(me, r.uid)
    ),
    sc as (
      select f.*,
        abs((f.s->>'hits')::int - (mine->>'hits')::int) as hit_gap,
        case when greatest((f.s->>'avg')::int, (mine->>'avg')::int) = 0 then 1.0
             else abs((f.s->>'avg')::int - (mine->>'avg')::int)::numeric / greatest((f.s->>'avg')::int, (mine->>'avg')::int) end as gap,
        not f.paired and (f.s->>'avg')::int > 0 and abs((f.s->>'hits')::int - (mine->>'hits')::int) <= 2 as can
      from f
    ),
    rk as (
      select sc.*, row_number() over (partition by sc.can order by sc.hit_gap, sc.gap, sc.uid) as n from sc
    )
    select jsonb_agg(jsonb_build_object(
        'id', rk.uid,
        'name', coalesce(nullif(btrim(pr.name), ''), pr.username, 'Friend'),
        'initials', coalesce(nullif(pr.initials, ''), upper(left(coalesce(nullif(btrim(pr.name), ''), pr.username, '?'), 1))),
        'days', rk.s->'days',
        'hits', (rk.s->>'hits')::int,
        'avg', (rk.s->>'avg')::int,
        'paired', rk.paired,
        'moved', (rk.s->>'avg')::int > 0,
        'match', rk.can and rk.n <= 3,
        'close', rk.gap <= 0.3,
        'number', public.pair_match_number(mine->'totals', rk.s->'totals'))
      order by (rk.can and rk.n <= 3) desc, rk.paired, ((rk.s->>'avg')::int > 0) desc, rk.hit_gap, rk.gap, rk.uid)
    from rk join public.profiles pr on pr.id = rk.uid
  ), '[]'::jsonb));
end;
$$;
revoke execute on function public.pair_matches() from public, anon;
grant execute on function public.pair_matches() to authenticated;
