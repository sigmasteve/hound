-- 0296: who's in a Global challenge, for Admin → Publish → Global
-- challenges (Steve, Nov 2026: "I need to see a list of the people in the
-- global challenges"). One row a member: who they are (as Admin's user
-- list shows them, so a tap opens their page), when and how they joined
-- (Hound put them in on their first open, 0222; an admin added them as a
-- power user, 0288; or they joined themselves), and what they've synced
-- into it (the board's total and the days with a sync).
--
-- Run this once, after 0295, in the SQL Editor.

create or replace function public.admin_global_members(p_challenge uuid)
returns table (
  id uuid, name text, initials text, username text, use_username boolean, email text,
  is_admin boolean, last_active_at timestamptz, created_at timestamptz, organization_id uuid,
  equipped_frame_id text, equipped_background_id text, equipped_icon_id text,
  joined_at timestamptz, how text, total bigint, days int
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  if not exists (select 1 from public.challenges c where c.id = p_challenge and c.is_global) then
    raise exception 'That isn''t a Global challenge.';
  end if;
  return query
    select p.id, p.name, p.initials, p.username, p.use_username, p.email,
           p.is_admin, p.last_active_at, p.created_at, p.organization_id,
           p.equipped_frame_id, p.equipped_background_id, p.equipped_icon_id,
           cp.joined_at,
           case when exists (select 1 from public.global_power_adds g where g.challenge_id = p_challenge and g.user_id = p.id) then 'power'
                when exists (select 1 from public.global_auto_joins a where a.challenge_id = p_challenge and a.user_id = p.id) then 'auto'
                else 'self' end,
           coalesce((select sum(ps.steps) from public.progress_snapshots ps where ps.challenge_id = p_challenge and ps.user_id = p.id), 0)::bigint,
           (select count(*) from public.progress_snapshots ps where ps.challenge_id = p_challenge and ps.user_id = p.id and ps.steps > 0)::int
    from public.challenge_participants cp
    join public.profiles p on p.id = cp.user_id
    where cp.challenge_id = p_challenge
    order by 16 desc, cp.joined_at, p.name;
end;
$$;
revoke execute on function public.admin_global_members(uuid) from public, anon;
grant execute on function public.admin_global_members(uuid) to authenticated;

-- To undo: drop function public.admin_global_members(uuid);
