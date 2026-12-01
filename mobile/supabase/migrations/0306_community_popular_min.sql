-- 0306: How many people a community challenge needs to show under Popular
-- this week on the Clubs tab is Admin's (Steve, Dec 2026: "make it an
-- Admin setting, default 1"). It was a fixed 3, so while Hound is small
-- nothing showed. Admin → Overview → Fitness → Clubs, next to the Popular
-- community challenges switch. Featured ones list on their own, as before.
--
-- And new ones are flagged (Steve: "when a new community challenge is
-- available, is there a way to highlight or flag the Club tab"): the Clubs
-- tab's badge (clubs_badge) also counts community challenges that show on
-- the tab (featured, or popular by Admin's number), that you could join,
-- that came since you last opened Community challenges (community_seen;
-- before you ever have, the last 7 days). list_community_challenges says
-- how many (new_count, for a dot on that part); mark_community_seen clears
-- them. Admin's clubs overview counts who opened it this week.
--
-- Run this once, after 0305, in the SQL Editor.

alter table public.club_config
  add column if not exists community_popular_min integer not null default 1
    check (community_popular_min between 1 and 50);

-- When each person last opened Community challenges.
create table if not exists public.community_seen (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);
alter table public.community_seen enable row level security;
revoke all on public.community_seen from anon, authenticated;

-- Community challenges on the tab, joinable, new to this person.
create or replace function public.community_new_count(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(*)::int
  from public.challenges c, public.club_config cfg
  where c.community and c.review_state = 'listed' and not c.code_off and c.organization_id is null
    and c.ends_at > now() and (c.join_closes_at is null or c.join_closes_at > now())
    and c.created_by <> p_user
    and not exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = p_user)
    and c.created_at > coalesce((select s.seen_at from public.community_seen s where s.user_id = p_user), now() - interval '7 days')
    and (c.featured or (cfg.community_list_on
         and (select count(*) from public.challenge_participants p where p.challenge_id = c.id) >= coalesce(cfg.community_popular_min, 1)));
$$;
revoke execute on function public.community_new_count(uuid) from public, anon, authenticated;

create or replace function public.mark_community_seen()
returns void
language sql
security definer set search_path = public
as $$
  insert into public.community_seen (user_id, seen_at) select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set seen_at = now();
$$;
revoke execute on function public.mark_community_seen() from public, anon;
grant execute on function public.mark_community_seen() to authenticated;

-- 0187's, plus the new community challenges.
create or replace function public.clubs_badge()
returns int
language sql
stable
security definer set search_path = public
as $$
  select (
    coalesce((
      select sum((public.club_row(c, auth.uid())->>'new')::int)
      from public.club_members m join public.clubs c on c.id = m.club_id
      where m.user_id = auth.uid() and c.removed_at is null and not m.muted
    ), 0)
    + (select count(*) from public.club_invites i join public.clubs c on c.id = i.club_id
       where i.user_id = auth.uid() and i.status = 'pending' and c.removed_at is null)
    + public.community_new_count(auth.uid())
  )::int;
$$;
revoke execute on function public.clubs_badge() from public, anon;
grant execute on function public.clubs_badge() to authenticated;

CREATE OR REPLACE FUNCTION public.list_community_challenges()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with live as (
    select c.*,
      (select count(*) from public.challenge_participants p where p.challenge_id = c.id) as players,
      (select count(*) from public.challenge_participants p where p.challenge_id = c.id and p.joined_at > now() - interval '7 days') as week_joins,
      exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = auth.uid()) as joined
    from public.challenges c
    where c.community and c.review_state = 'listed' and not c.code_off and c.organization_id is null
      and c.ends_at > now() and (c.join_closes_at is null or c.join_closes_at > now())
  )
  select jsonb_build_object(
    'new_count', public.community_new_count(auth.uid()),
    'featured', coalesce((
      select jsonb_agg(public.community_list_row(l.id, l.name, l.description, l.kind, l.created_by, l.players, l.starts_at, l.ends_at, l.duration_days, l.join_code, l.joined) order by l.starts_at)
      from live l where l.featured
    ), '[]'::jsonb),
    'popular', case when (select cfg.community_list_on from public.club_config cfg) then coalesce((
      select jsonb_agg(x.j order by x.week_joins desc, x.players desc)
      from (
        select l.week_joins, l.players,
          public.community_list_row(l.id, l.name, l.description, l.kind, l.created_by, l.players, l.starts_at, l.ends_at, l.duration_days, l.join_code, l.joined) as j
        from live l where not l.featured
          and l.players >= (select coalesce(cfg.community_popular_min, 1) from public.club_config cfg)
        order by l.week_joins desc, l.players desc limit 15
      ) x
    ), '[]'::jsonb) else '[]'::jsonb end
  );
$function$;
revoke execute on function public.list_community_challenges() from public, anon;
grant execute on function public.list_community_challenges() to authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_club_config(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from public.profiles x where x.id = auth.uid() and x.is_admin) then
    raise exception 'not authorized';
  end if;
  if (p ? 'min_level') and ((p->>'min_level')::int < 1 or (p->>'min_level')::int > 50) then
    raise exception 'The level is 1 to 50.';
  end if;
  if (p ? 'community_popular_min') and ((p->>'community_popular_min')::int < 1 or (p->>'community_popular_min')::int > 50) then
    raise exception 'The fewest people is 1 to 50.';
  end if;
  update public.club_config cfg set
    enabled = coalesce((p->>'enabled')::boolean, cfg.enabled),
    min_level = coalesce((p->>'min_level')::int, cfg.min_level),
    min_account_days = coalesce((p->>'min_account_days')::int, cfg.min_account_days),
    search_on = coalesce((p->>'search_on')::boolean, cfg.search_on),
    community_list_on = coalesce((p->>'community_list_on')::boolean, cfg.community_list_on),
    community_popular_min = coalesce((p->>'community_popular_min')::int, cfg.community_popular_min),
    max_owned = coalesce((p->>'max_owned')::int, cfg.max_owned),
    max_joined = coalesce((p->>'max_joined')::int, cfg.max_joined),
    max_members = coalesce((p->>'max_members')::int, cfg.max_members),
    updated_at = now()
  where cfg.id;
end;
$function$;
revoke execute on function public.admin_set_club_config(jsonb) from public, anon;
grant execute on function public.admin_set_club_config(jsonb) to authenticated;

-- 0187's, plus who opened Community challenges this week.
CREATE OR REPLACE FUNCTION public.admin_clubs_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  with live as (select * from public.clubs c where c.removed_at is null)
  select jsonb_build_object(
    'config', (select to_jsonb(cfg) - 'id' from public.club_config cfg),
    'clubs', (select count(*) from live),
    'public', (select count(*) from live where is_public),
    'private', (select count(*) from live where not is_public),
    'new_7d', (select count(*) from live where created_at > now() - interval '7 days'),
    'people', (select count(distinct m.user_id) from public.club_members m join live l on l.id = m.club_id),
    'memberships', (select count(*) from public.club_members m join live l on l.id = m.club_id),
    'joined_7d', (select count(*) from public.club_members m join live l on l.id = m.club_id where m.joined_at > now() - interval '7 days' and m.role <> 'owner'),
    'active_30d', (select count(distinct cp.club_id) from public.club_posts cp join live l on l.id = cp.club_id where cp.posted_at > now() - interval '30 days'),
    'posts_30d', (select count(*) from public.club_posts cp where cp.posted_at > now() - interval '30 days'),
    'club_joins_30d', (select count(*) from public.club_joins j where j.joined_at > now() - interval '30 days'),
    'invites_30d', (select count(*) from public.club_invites i where i.created_at > now() - interval '30 days'),
    'community_opened_7d', (select count(*) from public.community_seen s where s.seen_at > now() - interval '7 days'),
    'invites_accepted_30d', (select count(*) from public.club_invites i where i.status = 'accepted' and i.created_at > now() - interval '30 days'),
    'by_sport', coalesce((select jsonb_object_agg(s.sport, s.n) from (select sport, count(*) n from live group by sport) s), '{}'::jsonb),
    'newest', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'sport', c.sport, 'city', c.city, 'is_public', c.is_public, 'created_at', c.created_at,
        'members', (select count(*) from public.club_members m where m.club_id = c.id),
        'posts', (select count(*) from public.club_posts cp where cp.club_id = c.id),
        'owner', (select coalesce(p.username, p.name) from public.club_members m join public.profiles p on p.id = m.user_id where m.club_id = c.id and m.role = 'owner')
      ) order by c.created_at desc)
      from (select * from live order by created_at desc limit 20) c
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$function$;
revoke execute on function public.admin_clubs_overview() from public, anon;
grant execute on function public.admin_clubs_overview() to authenticated;
