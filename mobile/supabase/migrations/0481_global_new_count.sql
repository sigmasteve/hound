-- New Globals flag Games (Steve, Dec 2026: "the community challenge seems to
-- alert people without being annoying because of the red flag", then "build
-- it now" for Globals). The Games tab's red count already has invites, club
-- games and new community challenges (0428, 0434); a Global you could join
-- that you haven't seen joins it, with a dot on Join's Games chip, until the
-- chip is opened (mark_globals_seen) or you join it. No push, no pop-up.
--
-- New: published since you last opened the Games chip, and within 7 days of
-- the later of when it was published and when it starts, so a Global
-- published on Dec 23 for Jan 1 still flags through Jan 7. Only ones you
-- can see (its countries, 0351), still open to join, not your own, never
-- for a test account.

create table if not exists public.global_seen (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.global_seen enable row level security;

create or replace function public.global_new_count(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case when p_user is null or public.is_test_account(p_user) then 0 else (
    select count(*)::int
    from public.challenges c
    where c.is_global
      and c.ends_at > now()
      and (c.join_closes_at is null or c.join_closes_at > now())
      and c.created_by is distinct from p_user
      and greatest(c.created_at, c.starts_at) > now() - interval '7 days'
      and c.created_at > coalesce((select s.seen_at from public.global_seen s where s.user_id = p_user), '-infinity'::timestamptz)
      and (c.audience_countries is null or public.country_of_user(p_user) = any(c.audience_countries))
      and not exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = p_user)
  ) end;
$$;
revoke execute on function public.global_new_count(uuid) from public, anon, authenticated;

create or replace function public.my_global_new()
returns int
language sql
stable
security definer set search_path = public
as $$
  select public.global_new_count(auth.uid());
$$;
revoke execute on function public.my_global_new() from public, anon;
grant execute on function public.my_global_new() to authenticated;

create or replace function public.mark_globals_seen()
returns void
language sql
volatile
security definer set search_path = public
as $$
  insert into public.global_seen (user_id, seen_at) select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set seen_at = excluded.seen_at;
$$;
revoke execute on function public.mark_globals_seen() from public, anon;
grant execute on function public.mark_globals_seen() to authenticated;
