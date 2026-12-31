-- 0543: a link to a Global challenge (Steve, Dec 31 2026: "I want to send a
-- group message that is a Hound Link that goes directly to the Join aspect of
-- the global"). houndchallenge.net/g/<id> shows the challenge to anyone,
-- signed out too, and opens Hound on its page (the goal pick and Join for a
-- goal each). Like community_code_public (0152): the name, the kind, the start
-- and how many are in, for a Global still open, nothing personal.

create or replace function public.global_challenge_public(p_id uuid)
returns table (name text, kind public.challenge_kind, starts_at timestamptz, participant_count int, goal_each boolean)
language sql
stable
security definer set search_path = public
as $$
  select c.name, c.kind, c.starts_at,
    (select count(*)::int from public.challenge_participants cp
       join public.profiles pr on pr.id = cp.user_id
      where cp.challenge_id = c.id and not coalesce(pr.is_test, false)),
    coalesce(c.distance_per_person, false)
  from public.challenges c
  where c.id = p_id and c.is_global and c.ends_at > now();
$$;
revoke execute on function public.global_challenge_public(uuid) from public;
grant execute on function public.global_challenge_public(uuid) to anon, authenticated;
