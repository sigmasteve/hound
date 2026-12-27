-- 0434: Together is people, Games is challenges (Steve, Dec 2026, from a
-- user's feedback: "Clear lines of what's the difference between Friends,
-- Club, community and packs"; "Mock up Together as people, Games as
-- challenges"; TP1-TP5 on the design canvas; "Meet ups"). Together becomes
-- Friends | Clubs | Meet ups, and community challenges live in Games → Join.
-- So the clubs badge (Together's red count) no longer counts new community
-- challenges, and the Games tab reads them on their own.

create or replace function public.clubs_badge()
returns int
language sql
stable
security definer set search_path = public
as $$
  select (
    (select count(*) from public.club_members m
       join public.clubs cl on cl.id = m.club_id and cl.removed_at is null
       join public.club_posts cp on cp.club_id = m.club_id and cp.posted_at > m.seen_at and cp.posted_by is distinct from m.user_id
       join public.challenges c on c.id = cp.challenge_id
      where m.user_id = auth.uid() and not m.muted
        and public.club_challenge_open(c)
        and not exists (select 1 from public.challenge_participants x where x.challenge_id = c.id and x.user_id = m.user_id))
    + (select count(*) from public.club_invites i join public.clubs c on c.id = i.club_id
       where i.user_id = auth.uid() and i.status = 'pending' and c.removed_at is null)
    + (select count(*) from public.clubs_new_public(auth.uid(), (select pr.clubs_seen_at from public.profiles pr where pr.id = auth.uid())))
  )::int;
$$;
revoke execute on function public.clubs_badge() from public, anon;
grant execute on function public.clubs_badge() to authenticated;

-- New community challenges you could join, for the Games tab's count and
-- Join's Community chip, until you open the chip (mark_community_seen).
create or replace function public.my_community_new()
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when auth.uid() is null then 0 else public.community_new_count(auth.uid()) end;
$$;
revoke execute on function public.my_community_new() from public, anon;
grant execute on function public.my_community_new() to authenticated;
