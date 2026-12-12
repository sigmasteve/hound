-- 0389: joining a club game from the club's Our games.
--
-- Steve, Dec 2026: Join on Our games (the top of a club's page) opened the
-- game's page before joining, and a friends' game is only readable by its
-- players, so the page said "Cannot coerce the result to a single JSON
-- object"; Join in the club's list further down joined first and worked.
-- The app now joins first there too, through join_club_challenge, which
-- also takes a game made for the club (challenges.club_id, 0386) that was
-- never posted to it, like one started from New challenge with the club
-- set.

create or replace function public.join_club_challenge(p_club_id uuid, p_challenge_id uuid, p_via text default 'club')
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.challenges;
begin
  if not exists (select 1 from public.club_members m join public.clubs x on x.id = m.club_id
                 where m.club_id = p_club_id and m.user_id = me and x.removed_at is null) then
    raise exception 'Join the club first.';
  end if;
  if not exists (select 1 from public.club_posts cp where cp.club_id = p_club_id and cp.challenge_id = p_challenge_id)
     and not exists (select 1 from public.challenges x where x.id = p_challenge_id and x.club_id = p_club_id) then
    raise exception 'That challenge isn''t in this club anymore.';
  end if;
  select * into c from public.challenges where id = p_challenge_id;
  if exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = me) then
    return;
  end if;
  if not public.club_challenge_open(c) then
    raise exception 'Joining for this challenge has closed.';
  end if;
  insert into public.challenge_participants (challenge_id, user_id, role)
    values (c.id, me, case when c.kind = 'hunt' then 'hunted' end)
    on conflict (challenge_id, user_id) do nothing;
  delete from public.challenge_invites i where i.challenge_id = c.id and i.invitee_id = me;
  insert into public.club_joins (club_id, challenge_id, user_id, via)
    values (p_club_id, c.id, me, case when p_via = 'needs_you' then 'needs_you' else 'club' end)
    on conflict do nothing;
end;
$$;
revoke execute on function public.join_club_challenge(uuid, uuid, text) from public, anon;
grant execute on function public.join_club_challenge(uuid, uuid, text) to authenticated;
