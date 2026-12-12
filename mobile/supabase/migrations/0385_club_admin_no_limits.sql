-- 0385: no club limits for admins (Steve, Dec 2026: "as an admin, I
-- shouldn't have limits to clubs I can create").
--   - Starting clubs: admins were already free of the level, the account's
--     age and how many they run (0263's club_create_problem); unchanged.
--   - Joining: admins are now free of how many clubs one person can be in
--     (club_config.max_joined, 20) and of a club being full
--     (max_members, 500), so an admin can be in every club they start.
--     Everyone else keeps Admin → Clubs' numbers.
--
-- Run this once, after 0263, in the SQL Editor.

create or replace function public.club_join_problem(p_club uuid, p_user uuid)
returns text
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.club_config;
  comm public.community_config;
  cl public.clubs;
  org_kind text;
  org_ok boolean;
  is_admin boolean;
begin
  select * into cfg from public.club_config;
  select * into comm from public.community_config;
  select * into cl from public.clubs where id = p_club;
  if not found or cl.removed_at is not null then
    return 'That club isn''t on Hound anymore.';
  end if;
  if exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = p_user) then
    return null;
  end if;
  if not cfg.enabled then
    return 'Clubs are switched off right now.';
  end if;
  is_admin := coalesce((select p.is_admin from public.profiles p where p.id = p_user), false);
  if not cl.hound and not is_admin and (select count(*) from public.club_members m where m.club_id = p_club) >= cfg.max_members then
    return 'This club is full.';
  end if;
  if not is_admin and (select count(*) from public.club_members m join public.clubs c on c.id = m.club_id
      where m.user_id = p_user and c.removed_at is null) >= cfg.max_joined then
    return format('You''re in %s clubs already. Leave one first.', cfg.max_joined);
  end if;
  if comm.age_gate then
    select o.kind, o.community_ok into org_kind, org_ok
      from public.organizations o join public.profiles p on p.organization_id = o.id where p.id = p_user;
    if org_kind = 'school' and not coalesce(org_ok, false) then
      return 'Clubs aren''t available through your school.';
    end if;
    if not exists (select 1 from public.community_age_ok a where a.user_id = p_user) then
      return 'age';
    end if;
  end if;
  if (select p.username from public.profiles p where p.id = p_user) is null then
    return 'username';
  end if;
  return null;
end;
$$;
revoke execute on function public.club_join_problem(uuid, uuid) from public, anon, authenticated;
