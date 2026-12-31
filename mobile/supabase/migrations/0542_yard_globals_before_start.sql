-- 0542: a Global in the yard shows from 3 days before it starts, not only once
-- it has (Steve, Dec 31 2026: the year's Move challenge, starting Jan 1, was
-- switched on in the yard and didn't show). The same window as the welcome
-- wizard's offer (0539). Joining a Global before it starts already works;
-- the app's sheet says "Day 1 of N" until then. Only yard_globals changes.
create or replace function public.yard_globals()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select auth.uid() as uid, public.country_of_user(auth.uid()) as country,
           coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) as admin
  ), mine as (
    select c.*,
      exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = (select uid from me)) as joined
    from public.challenges c
    where c.yard_on and c.is_global
      and c.starts_at <= now() + interval '3 days' and c.ends_at > now()
      and (select uid from me) is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'kind', c.kind,
      'prop', c.yard_prop,
      'world_tour', coalesce(c.world_tour, false),
      'order', c.yard_order,
      'starts_at', c.starts_at,
      'ends_at', c.ends_at,
      'joined', c.joined,
      'can_join', c.join_closes_at is null or c.join_closes_at > now(),
      'opened', exists (select 1 from public.yard_global_notes n
                        where n.user_id = (select uid from me) and n.challenge_id = c.id and n.action in ('tap', 'open')),
      'players', (select count(*)::int from public.challenge_participants cp where cp.challenge_id = c.id),
      'friends', coalesce((
        select jsonb_agg(f.first) from (
          select split_part(p.name, ' ', 1) as first
          from public.challenge_participants cp
          join public.profiles p on p.id = cp.user_id
          join public.friendships fr on fr.status = 'accepted'
            and ((fr.requester_id = (select uid from me) and fr.recipient_id = cp.user_id)
              or (fr.recipient_id = (select uid from me) and fr.requester_id = cp.user_id))
          where cp.challenge_id = c.id
          order by cp.joined_at desc nulls last
          limit 3) f), '[]'::jsonb),
      'friends_n', (
        select count(*)::int from public.challenge_participants cp
        join public.friendships fr on fr.status = 'accepted'
          and ((fr.requester_id = (select uid from me) and fr.recipient_id = cp.user_id)
            or (fr.recipient_id = (select uid from me) and fr.requester_id = cp.user_id))
        where cp.challenge_id = c.id)
    ) order by c.yard_order, c.starts_at), '[]'::jsonb)
  from mine c
  where c.joined
     or ((c.audience_countries is null or (select admin from me) or (select country from me) = any(c.audience_countries))
         and (c.join_closes_at is null or c.join_closes_at > now()));
$$;
revoke execute on function public.yard_globals() from public, anon;
grant execute on function public.yard_globals() to authenticated;
