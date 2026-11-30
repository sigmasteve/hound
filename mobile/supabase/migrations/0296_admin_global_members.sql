-- 0296: who's in a Global challenge, for Admin → Publish → Global
-- challenges (Steve, Nov 2026: "I need to see a list of the people in the
-- global challenges"). One row a member: who they are (as Admin's user
-- list shows them, so a tap opens their page), when and how they joined
-- (Hound put them in on their first open, 0222; an admin added them as a
-- power user, 0288; or they joined themselves), and what they've synced
-- into it (the board's total and the days with a sync).
--
-- Run this once, after 0295, in the SQL Editor.

create table if not exists public.global_admin_adds (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
alter table public.global_admin_adds enable row level security;
revoke all on public.global_admin_adds from anon, authenticated;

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
           case when exists (select 1 from public.global_admin_adds g where g.challenge_id = p_challenge and g.user_id = p.id) then 'admin'
                when exists (select 1 from public.global_power_adds g where g.challenge_id = p_challenge and g.user_id = p.id) then 'power'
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

-- Add one person to a Global, by an admin. A game that won't take them
-- (full, not set up, its own rule) says why.
create or replace function public.admin_global_add_person(p_challenge uuid, p_user uuid, p_push boolean default true)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  select * into c from public.challenges where id = p_challenge and is_global;
  if c.id is null then
    raise exception 'That isn''t a Global challenge.';
  end if;
  if c.ends_at <= now() or c.score_settled_at is not null then
    raise exception 'That challenge has ended.';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'No such person.';
  end if;
  if exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = p_user) then
    raise exception 'They''re already in it.';
  end if;
  begin
    insert into public.challenge_participants (challenge_id, user_id) values (p_challenge, p_user);
  exception when others then
    raise exception 'The game won''t take them: %', sqlerrm;
  end;
  insert into public.global_admin_adds (challenge_id, user_id, added_by) values (p_challenge, p_user, auth.uid())
    on conflict (challenge_id, user_id) do update set added_at = now(), added_by = excluded.added_by;
  if coalesce(p_push, true) then
    begin
      perform public.social_notify(jsonb_build_object(
        'kind', 'global_added', 'from_user', null, 'to_users', jsonb_build_array(p_user), 'challenge_id', c.id,
        'message', format('You''re in %s. Hound saved you a spot. Tap to see it.', c.name)));
    exception when others then
      null;
    end;
  end if;
  return jsonb_build_object('added', true);
end;
$$;
revoke execute on function public.admin_global_add_person(uuid, uuid, boolean) from public, anon;
grant execute on function public.admin_global_add_person(uuid, uuid, boolean) to authenticated;

-- To undo: drop function public.admin_global_add_person(uuid, uuid, boolean);
--   drop function public.admin_global_members(uuid); drop table public.global_admin_adds;
