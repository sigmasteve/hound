-- 0491: visiting a friend's park in the hound game (Steve, Dec 2026, in the
-- game's project: "Build it, guests see only friends"). What a player builds
-- was kept only on their phone; Hound now keeps one copy friends can read.
--
--   hg_save_park(p_park)   returns nothing. One park a player, replacing the
--                          last; the same park again writes nothing.
--                          p_park is {"built": {"<spot>": "<item>", ...},
--                          "solved": ["<puzzle>", ...]} and nothing else:
--                          every spot, item and puzzle an id (a-z, 0-9, -, _,
--                          up to 40), at most 100 built and 200 solved, 4 KB
--                          at most. No words a player typed can get in, so
--                          nothing one child writes reaches another.
--   hg_park(p_friend)      {built, solved, at}, or null if they've never
--                          saved one. Only between accepted friends who
--                          aren't automatic (0480) and neither blocking the
--                          other, as hg_friends; anyone else gets an error.
--                          Whether they play, hide from live play or live
--                          play is on doesn't matter: a park isn't where
--                          someone is now.
--
-- Run this once, after 0490, in the SQL Editor.

create table if not exists game.parks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  park jsonb not null,
  at timestamptz not null default now()
);
alter table game.parks enable row level security;

create or replace function public.hg_park_ok(p jsonb)
returns boolean
language sql
immutable
as $$
  select p is not null and jsonb_typeof(p) = 'object'
     and octet_length(p::text) <= 4096
     and (select coalesce(bool_and(k in ('built', 'solved')), true) from jsonb_object_keys(p) k)
     and jsonb_typeof(coalesce(p -> 'built', '{}'::jsonb)) = 'object'
     and jsonb_typeof(coalesce(p -> 'solved', '[]'::jsonb)) = 'array'
     and (select count(*) <= 100
                 and coalesce(bool_and(e.key ~ '^[a-z0-9_-]{1,40}$' and jsonb_typeof(e.value) = 'string'
                                       and (e.value #>> '{}') ~ '^[a-z0-9_-]{1,40}$'), true)
          from jsonb_each(coalesce(p -> 'built', '{}'::jsonb)) e)
     and (select count(*) <= 200
                 and coalesce(bool_and(jsonb_typeof(s) = 'string' and (s #>> '{}') ~ '^[a-z0-9_-]{1,40}$'), true)
          from jsonb_array_elements(coalesce(p -> 'solved', '[]'::jsonb)) s);
$$;
revoke execute on function public.hg_park_ok(jsonb) from public, anon, authenticated;

create or replace function public.hg_save_park(p_park jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v jsonb;
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if not coalesce(public.hg_park_ok(p_park), false) then
    raise exception 'That park doesn''t look right.';
  end if;
  v := jsonb_build_object('built', coalesce(p_park -> 'built', '{}'::jsonb),
                          'solved', coalesce(p_park -> 'solved', '[]'::jsonb));
  insert into game.parks (user_id, park) values (me, v)
  on conflict (user_id) do update set park = excluded.park, at = now()
    where game.parks.park is distinct from excluded.park;
end;
$$;
revoke execute on function public.hg_save_park(jsonb) from public, anon;
grant execute on function public.hg_save_park(jsonb) to authenticated;

create or replace function public.hg_park(p_friend uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in first.';
  end if;
  if p_friend is null or p_friend = me
     or not exists (select 1 from public.friendships f
                    where f.status = 'accepted' and not f.auto
                      and ((f.requester_id = me and f.recipient_id = p_friend) or (f.requester_id = p_friend and f.recipient_id = me)))
     or public.social_blocked(me, p_friend) then
    raise exception 'Only a friend''s park.';
  end if;
  return (select jsonb_build_object('built', p.park -> 'built', 'solved', p.park -> 'solved', 'at', p.at)
          from game.parks p where p.user_id = p_friend);
end;
$$;
revoke execute on function public.hg_park(uuid) from public, anon;
grant execute on function public.hg_park(uuid) to authenticated;
