-- 0506: pausing and removing admins from Admin (Steve, Dec 2026: "a flag or an
-- admin field to remove or pause an admin ... disable admin capabilities
-- without running native SQL"; AD1-AD2).
--
-- Every admin check on the server reads profiles.is_admin, so a pause turns
-- that off: the paused account is an ordinary user everywhere at once, the
-- Admin screens and every admin_* function alike. The pause is remembered in
-- admin_pauses so Resume can turn it back on; Remove turns it off and forgets
-- it (adding an admin is still the SQL Editor's, as 0021 says).
--
-- Only an owner (admin_owners) can pause, resume or remove, so a weaker admin
-- login can't lock the owner out. An owner can't be paused or removed here,
-- nobody can change themselves, and the last active admin can't be paused.
-- Every change is logged (admin_access_log).

create table if not exists public.admin_owners (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admin_owners enable row level security;
revoke all on public.admin_owners from public, anon, authenticated;

create table if not exists public.admin_pauses (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  paused_at timestamptz not null default now(),
  paused_by uuid references public.profiles (id) on delete set null
);
alter table public.admin_pauses enable row level security;
revoke all on public.admin_pauses from public, anon, authenticated;

create table if not exists public.admin_access_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_user uuid references public.profiles (id) on delete set null,
  target uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('pause', 'resume', 'remove'))
);
alter table public.admin_access_log enable row level security;
revoke all on public.admin_access_log from public, anon, authenticated;

-- The owner: Steve's main account, found by its address's hash so the
-- address isn't written here. Another owner is added in the SQL Editor:
--   insert into public.admin_owners (user_id) select id from public.profiles where email = '...';
insert into public.admin_owners (user_id)
select p.id from public.profiles p
where md5(lower(p.email)) = 'ee7b493329d3355627db870fcf4d50f6' and p.is_admin
on conflict do nothing;

create or replace function public.admin_is_owner(p_user uuid)
returns boolean
language sql stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.admin_owners o join public.profiles p on p.id = o.user_id
    where o.user_id = p_user and p.is_admin
  );
$$;
revoke execute on function public.admin_is_owner(uuid) from public, anon, authenticated;

-- How an account signs in (google, apple, email), from auth.identities when
-- it's there (a bare Postgres for the tests has no auth.identities).
create or replace function public.admin_sign_in_kinds(p_user uuid)
returns text
language plpgsql stable
security definer set search_path = public
as $$
declare
  r text;
begin
  if to_regclass('auth.identities') is null then
    return null;
  end if;
  execute 'select string_agg(distinct provider, '','' order by provider) from auth.identities where user_id = $1'
    into r using p_user;
  return r;
end;
$$;
revoke execute on function public.admin_sign_in_kinds(uuid) from public, anon, authenticated;

-- Admin → Overview → Status → Admins: every admin, paused ones too, and the
-- last changes. Any admin can read it; only an owner gets can_change.
create or replace function public.admin_access_overview()
returns jsonb
language plpgsql stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if not coalesce((select is_admin from public.profiles where id = me), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'can_change', public.admin_is_owner(me),
    'admins', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'username', p.username,
          'me', p.id = me,
          'owner', exists (select 1 from public.admin_owners o where o.user_id = p.id),
          'paused', ap.user_id is not null,
          'paused_at', ap.paused_at,
          'sign_in', public.admin_sign_in_kinds(p.id),
          'last_active_at', p.last_active_at
        ) order by (p.id = me) desc, (ap.user_id is not null), p.name)
      from public.profiles p
      left join public.admin_pauses ap on ap.user_id = p.id
      where p.is_admin or ap.user_id is not null
    ), '[]'::jsonb),
    'log', coalesce((
      select jsonb_agg(jsonb_build_object(
          'at', l.at, 'action', l.action,
          'by', l.by_user, 'by_name', b.name,
          'target', l.target, 'target_name', t.name
        ) order by l.at desc, l.id desc)
      from (select * from public.admin_access_log order by at desc, id desc limit 20) l
      left join public.profiles b on b.id = l.by_user
      left join public.profiles t on t.id = l.target
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_access_overview() from public, anon;
grant execute on function public.admin_access_overview() to authenticated;

-- p_action: 'pause', 'resume' or 'remove'.
create or replace function public.admin_set_access(p_user uuid, p_action text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  was_admin boolean;
  was_paused boolean;
begin
  if not public.admin_is_owner(me) then
    raise exception 'Only the owner can change admins.';
  end if;
  if p_action not in ('pause', 'resume', 'remove') then
    raise exception 'Pause, resume or remove.';
  end if;
  if p_user = me then
    raise exception 'You can''t change your own admin access.';
  end if;
  if exists (select 1 from public.admin_owners where user_id = p_user) then
    raise exception 'An owner can''t be paused or removed here.';
  end if;
  -- One change at a time, so two can't both pass the last-admin check.
  perform 1 from public.profiles where is_admin for update;
  select p.is_admin, ap.user_id is not null into was_admin, was_paused
    from public.profiles p left join public.admin_pauses ap on ap.user_id = p.id
    where p.id = p_user;
  if was_admin is null then
    raise exception 'No such person.';
  end if;
  if not was_admin and not was_paused then
    raise exception 'They aren''t an admin.';
  end if;

  if p_action = 'pause' then
    if was_paused then return jsonb_build_object('admin', false, 'paused', true); end if;
    if (select count(*) from public.profiles where is_admin and id <> p_user) = 0 then
      raise exception 'That''s the last active admin.';
    end if;
    update public.profiles set is_admin = false where id = p_user;
    insert into public.admin_pauses (user_id, paused_by) values (p_user, me);
  elsif p_action = 'resume' then
    if not was_paused then return jsonb_build_object('admin', was_admin, 'paused', false); end if;
    update public.profiles set is_admin = true where id = p_user;
    delete from public.admin_pauses where user_id = p_user;
  else
    if was_admin and (select count(*) from public.profiles where is_admin and id <> p_user) = 0 then
      raise exception 'That''s the last active admin.';
    end if;
    update public.profiles set is_admin = false where id = p_user;
    delete from public.admin_pauses where user_id = p_user;
  end if;

  insert into public.admin_access_log (by_user, target, action) values (me, p_user, p_action);
  return jsonb_build_object('admin', p_action = 'resume', 'paused', p_action = 'pause');
end;
$$;
revoke execute on function public.admin_set_access(uuid, text) from public, anon;
grant execute on function public.admin_set_access(uuid, text) to authenticated;
