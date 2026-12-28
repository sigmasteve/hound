-- 0520: no email codes for names, and Hound Legends asks for a username
-- (Steve, Dec 2026: an Apple sign-up in Hound Legends showed as "58v9cr4fn2";
-- "Yes, build Hound's part").
--
-- An account that arrives with no name was named after the start of its
-- email (handle_new_user, 0034). For Apple's private relay that's a random
-- code; for a real address it's part of the person's email, and every
-- signed-in account can read profiles.name (0092). The game asks for
-- neither a name nor a username, so a game sign-up kept the code.
--
--   handle_new_user           a new account with no name is "Hound user"
--                             (full_name is read too), never the email.
--   profile_name_is_default   the name is blank, the start of their own
--                             email, or "Hound user": an exact test, so a
--                             name someone chose that only looks random
--                             never matches.
--   hg_hello                  also answers username and ask_username (no
--                             username, and made in the game or still a
--                             default name). Older game versions ignore the
--                             new keys.
--   hg_set_username(text)     the game sets the caller's username with
--                             Hound's rules (0030's format and uniqueness,
--                             0089's word filter), refusals as answers:
--                             { ok: false, why: 'format' | 'not_allowed' |
--                             'taken' }. Turns use_username on, and only
--                             while the name is still a default sets the
--                             name to the username. The sign-in account's
--                             metadata is left alone, so Hound's welcome
--                             still asks for a real name.
--
-- Existing accounts keep their names for now (Steve sees the count first).
--
-- Run this once, after 0519, before the game update that calls
-- hg_set_username.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_name text := coalesce(
    nullif(nullif(btrim(new.raw_user_meta_data->>'name'), ''), '-'),
    nullif(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), '-'),
    'Hound user');
begin
  insert into public.profiles (id, name, initials, email, friend_code)
  values (
    new.id,
    v_name,
    upper(left(v_name, 1)),
    new.email,
    public.generate_friend_code()
  );

  insert into public.friendships (requester_id, recipient_id, status)
  select inviter_id, new.id, 'accepted'
  from public.pending_invites
  where email = new.email and inviter_id <> new.id
  on conflict do nothing;

  delete from public.pending_invites where email = new.email;

  insert into public.friendships (requester_id, recipient_id, status)
  select id, new.id, 'accepted'
  from public.profiles
  where is_default_friend and id <> new.id
  on conflict do nothing;

  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.profile_name_is_default(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((
    select p.name is null
        or btrim(p.name) = ''
        or btrim(p.name) = 'Hound user'
        or (coalesce(p.email, '') like '%@%'
            and lower(btrim(p.name)) = lower(split_part(p.email, '@', 1)))
    from public.profiles p where p.id = p_user), false);
$$;
revoke execute on function public.profile_name_is_default(uuid) from public, anon, authenticated;

-- 0508's, with username and ask_username.
create or replace function public.hg_hello(p_version text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_name text;
  v_made boolean;
  v_named boolean;
  v_xp int;
  v_level int;
  v_username text;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  insert into game.players as g (user_id, version, made_here)
  select p.id, left(p_version, 40), p.created_at > now() - interval '1 hour' and p.last_active_at is null
  from public.profiles p where p.id = me
  on conflict (user_id) do update set last_at = now(), version = coalesce(excluded.version, g.version)
  returning g.made_here into v_made;
  select k.name into v_name from public.kennels k where k.user_id = me;
  v_xp := coalesce((select p.xp_total from public.profiles p where p.id = me), 0);
  v_level := public.level_for_xp(v_xp);
  v_named := exists (select 1 from public.hound_intros i where i.user_id = me and i.named_at is not null);
  v_username := (select nullif(btrim(p.username), '') from public.profiles p where p.id = me);
  return jsonb_build_object(
    'made_here', coalesce(v_made, false),
    'hound', coalesce(v_name, 'Scout'),
    'ask_name', coalesce(v_name, 'Scout') = 'Scout' and not v_named,
    'hound_level', v_level,
    'rank', public.hg_rank(v_level),
    'xp_to_next', (10 * (v_level + 1) * (v_level + 1) + 20 * (v_level + 1)) - v_xp,
    'valley', public.hg_valley_json(me, (now() at time zone 'utc')::date),
    'newest', public.hg_newest_json(),
    'username', v_username,
    'ask_username', v_username is null and (coalesce(v_made, false) or public.profile_name_is_default(me)));
end;
$$;
revoke execute on function public.hg_hello(text) from public, anon;
grant execute on function public.hg_hello(text) to authenticated;

create or replace function public.hg_set_username(p_username text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v text := btrim(coalesce(p_username, ''));
  v_name text;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if v !~ '^[A-Za-z0-9_]{3,20}$' then
    return jsonb_build_object('ok', false, 'why', 'format');
  end if;
  if public.username_is_offensive(v) then
    return jsonb_build_object('ok', false, 'why', 'not_allowed');
  end if;
  if exists (select 1 from public.profiles p where p.id = me and p.username = v) then
    return jsonb_build_object('ok', true, 'username', v,
      'name', (select p.name from public.profiles p where p.id = me));
  end if;
  if exists (select 1 from public.profiles p where lower(p.username) = lower(v) and p.id <> me) then
    return jsonb_build_object('ok', false, 'why', 'taken');
  end if;
  begin
    update public.profiles p
       set username = v,
           use_username = true,
           name = case when public.profile_name_is_default(me) then v else p.name end,
           initials = case when public.profile_name_is_default(me) then upper(left(v, 1)) else p.initials end
     where p.id = me
    returning p.name into v_name;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'why', 'taken');
  end;
  return jsonb_build_object('ok', true, 'username', v, 'name', v_name);
end;
$$;
revoke execute on function public.hg_set_username(text) from public, anon;
grant execute on function public.hg_set_username(text) to authenticated;

-- Undo, if needed: put back 0034's handle_new_user and 0508's hg_hello, then
--   drop function public.hg_set_username(text);
--   drop function public.profile_name_is_default(uuid);
