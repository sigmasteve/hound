-- 0508: which version of Hound Legends each player is on, and telling the ones
-- behind where to get the new one (the game's project, Dec 2026; Steve there
-- picked "Version list and a message", no lock; hound-game PR 95).
--
-- What the game sends, unchanged: hg_hello(p_version) keeps
-- game.players.version (40 characters at most; null from a browser keeps the
-- last one). It used to be a fixed "0.1.0"; now it reads
--   "1.0.0 android 2026-12-26T21:04Z"
-- the version, the phone (ios, ipad or android), then when the code it runs
-- was published (may be missing). Anything that doesn't read that way ("0.1.0"
-- included) is "Not known yet".
--
-- The game's own setting (game.version_config), not app_version_gate (that one
-- shuts people out of the fitness app): the version that's out (blank: nobody
-- sees a message), an iPhone link and an Android link, each https:// or
-- itms-beta:// (opens TestFlight) or blank.
--
--   hg_hello(p_version) -> as before, plus
--     newest: null while the version is blank, else
--       { version: "1.1.0", ios: "itms-beta://" | null, android: "https://..." | null }
--     ios is for iPhones and iPads. The phone compares versions itself, and a
--     phone with no link for its kind shows nothing.
--   admin_hg_versions_overview() -> Admin -> Hound Game -> Versions:
--     { newest: { version, ios, android, updated_at } (version null when blank),
--       players, on_newest, would_see,
--       versions: [{ version, people: [person] }]  oldest version first,
--       unknown: [person],
--       person: { id, name, initials, username, use_username, email, is_admin,
--         last_active_at, created_at, organization_id, equipped_*_id (Admin's
--         usual row, to open their page), phone, published, last_at } }
--     on_newest: known and at or past the newest. would_see: known, behind
--     the newest, with a link for their phone. Test accounts left out.
--   admin_hg_set_versions(p_version, p_ios, p_android) -> the overview.
--     Blank (or null) clears each one.
--
-- Versions sort as numbers (1.10.0 after 1.9.0): hg_version_parts.

create table if not exists game.version_config (
  id boolean primary key default true check (id),
  version text check (version ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$'),
  ios_url text check (char_length(ios_url) <= 500 and ios_url ~* '^(https|itms-beta)://'),
  android_url text check (char_length(android_url) <= 500 and android_url ~* '^(https|itms-beta)://'),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into game.version_config (id) values (true) on conflict (id) do nothing;
alter table game.version_config enable row level security;

-- "1.10.0 android 2026-..." -> {1,10,0}; null when it doesn't read that way.
create or replace function public.hg_version_parts(p text)
returns int[]
language sql
immutable
set search_path = public
as $$
  select case when p ~ '^\d{1,4}\.\d{1,4}\.\d{1,4} (ios|ipad|android)( \S+)?$'
    then string_to_array(split_part(p, ' ', 1), '.')::int[] end;
$$;
revoke execute on function public.hg_version_parts(text) from public, anon, authenticated;

create or replace function public.hg_version_phone(p text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when public.hg_version_parts(p) is not null then split_part(p, ' ', 2) end;
$$;
revoke execute on function public.hg_version_phone(text) from public, anon, authenticated;

create or replace function public.hg_newest_json()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select case when c.version is not null
    then jsonb_build_object('version', c.version, 'ios', c.ios_url, 'android', c.android_url) end
  from game.version_config c where c.id;
$$;
revoke execute on function public.hg_newest_json() from public, anon, authenticated;

-- hg_hello (0494) with newest.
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
  return jsonb_build_object(
    'made_here', coalesce(v_made, false),
    'hound', coalesce(v_name, 'Scout'),
    'ask_name', coalesce(v_name, 'Scout') = 'Scout' and not v_named,
    'hound_level', v_level,
    'rank', public.hg_rank(v_level),
    'xp_to_next', (10 * (v_level + 1) * (v_level + 1) + 20 * (v_level + 1)) - v_xp,
    'valley', public.hg_valley_json(me, (now() at time zone 'utc')::date),
    'newest', public.hg_newest_json());
end;
$$;
revoke execute on function public.hg_hello(text) from public, anon;
grant execute on function public.hg_hello(text) to authenticated;

create or replace function public.admin_hg_versions_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c game.version_config;
  v_new int[];
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from game.version_config where id;
  v_new := string_to_array(c.version, '.')::int[];
  return (
    with g as (
      select g.user_id, g.last_at, g.version as raw,
             public.hg_version_parts(g.version) as parts,
             public.hg_version_phone(g.version) as phone
      from game.players g
      where not public.is_test_account(g.user_id)
    ),
    pp as (
      select g.*, jsonb_build_object(
        'id', p.id, 'name', p.name, 'initials', p.initials, 'username', p.username,
        'use_username', p.use_username, 'email', p.email, 'is_admin', p.is_admin,
        'last_active_at', p.last_active_at, 'created_at', p.created_at,
        'organization_id', p.organization_id, 'equipped_frame_id', p.equipped_frame_id,
        'equipped_background_id', p.equipped_background_id, 'equipped_icon_id', p.equipped_icon_id,
        'phone', g.phone,
        'published', case when g.parts is not null then nullif(split_part(g.raw, ' ', 3), '') end,
        'last_at', g.last_at) as person
      from g join public.profiles p on p.id = g.user_id
    ),
    vs as (
      select parts, array_to_string(parts, '.') as version,
             jsonb_agg(person order by last_at desc, user_id) as people
      from pp where parts is not null group by parts
    )
    select jsonb_build_object(
      'newest', jsonb_build_object('version', c.version, 'ios', c.ios_url, 'android', c.android_url,
                                   'updated_at', c.updated_at),
      'players', (select count(*) from pp),
      'on_newest', case when v_new is null then null
                        else (select count(*) from pp where parts >= v_new) end,
      'would_see', case when v_new is null then 0
                        else (select count(*) from pp
                              where parts < v_new
                                and case when phone = 'android' then c.android_url else c.ios_url end is not null) end,
      'versions', coalesce((select jsonb_agg(jsonb_build_object('version', version, 'people', people) order by parts)
                            from vs), '[]'::jsonb),
      'unknown', coalesce((select jsonb_agg(person order by last_at desc, user_id) from pp where parts is null),
                          '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_hg_versions_overview() from public, anon;
grant execute on function public.admin_hg_versions_overview() to authenticated;

create or replace function public.admin_hg_set_versions(p_version text, p_ios text, p_android text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v text := nullif(btrim(coalesce(p_version, '')), '');
  i text := nullif(btrim(coalesce(p_ios, '')), '');
  a text := nullif(btrim(coalesce(p_android, '')), '');
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if v is not null and v !~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$' then
    raise exception 'A version reads like 1.1.0.';
  end if;
  if (i is not null and (i !~* '^(https|itms-beta)://' or char_length(i) > 500))
     or (a is not null and (a !~* '^(https|itms-beta)://' or char_length(a) > 500)) then
    raise exception 'A link starts with https:// or itms-beta://.';
  end if;
  update game.version_config
     set version = v, ios_url = i, android_url = a, updated_at = now(), updated_by = auth.uid()
   where id;
  return public.admin_hg_versions_overview();
end;
$$;
revoke execute on function public.admin_hg_set_versions(text, text, text) from public, anon;
grant execute on function public.admin_hg_set_versions(text, text, text) to authenticated;

-- To undo: put hg_hello back as 0494 has it, then
-- drop function public.admin_hg_set_versions(text, text, text);
-- drop function public.admin_hg_versions_overview();
-- drop function public.hg_newest_json();
-- drop function public.hg_version_phone(text);
-- drop function public.hg_version_parts(text);
-- drop table game.version_config;
