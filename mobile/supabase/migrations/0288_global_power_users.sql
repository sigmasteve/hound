-- Hound: add power users to a Global challenge (Steve, Nov 2026: "I need
-- an option to add 'power users' to global challenges as an admin. Power
-- users are users that have been in over 5 - 10 global challenges. Let me
-- be able to configure the filter").
--
--   The filter   in at least min_globals Global challenges (and at most
--                max_globals, when set), active in the last active_days
--                days (when set), not banned, not in this one already.
--                Saved each time it's used (global_power_config), so the
--                next challenge starts from the same numbers.
--   Preview      admin_global_power_preview: how many match, and who.
--   Add          admin_global_power_add: joins each one the way a Global
--                is joined (the game's own join rules apply; one that
--                won't take someone is skipped), logs it in
--                global_power_adds, and, if asked, sends them a push
--                (send-social-push's 'global_added' kind: redeploy it).
--   Admin        admin_global_power_overview (Admin → Overview → Games →
--                Power users): added, still in, left.
--
-- Run this once, after 0287, in the SQL Editor, and redeploy
-- send-social-push.

create table public.global_power_config (
  id boolean primary key default true,
  constraint global_power_config_singleton check (id),
  min_globals int not null default 5 check (min_globals between 1 and 500),
  max_globals int check (max_globals is null or max_globals between 1 and 500),
  active_days int default 30 check (active_days is null or active_days between 1 and 365),
  push boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  constraint global_power_config_range check (max_globals is null or max_globals >= min_globals)
);
insert into public.global_power_config (id) values (true) on conflict (id) do nothing;
alter table public.global_power_config enable row level security;
revoke all on public.global_power_config from anon, authenticated;

create table public.global_power_adds (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);
create index global_power_adds_added on public.global_power_adds (added_at);
alter table public.global_power_adds enable row level security;
revoke all on public.global_power_adds from anon, authenticated;

create or replace function public.global_power_require_admin()
returns void
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
end;
$$;
revoke execute on function public.global_power_require_admin() from public, anon, authenticated;

-- Who matches: how many other Globals each has been in, and when they
-- were last on Hound.
create or replace function public.global_power_candidates(p_challenge uuid, p_min int, p_max int, p_active_days int)
returns table (user_id uuid, globals int, last_active_at timestamptz)
language sql
stable
security definer set search_path = public
as $$
  select p.id, count(distinct cp.challenge_id)::int, p.last_active_at
  from public.profiles p
  join public.challenge_participants cp on cp.user_id = p.id
  join public.challenges c on c.id = cp.challenge_id and c.is_global and not coalesce(c.community, false) and c.id <> p_challenge
  where not exists (select 1 from public.challenge_participants x where x.challenge_id = p_challenge and x.user_id = p.id)
    and (p_active_days is null or p.last_active_at >= now() - make_interval(days => p_active_days))
    and not exists (select 1 from auth.users u where u.id = p.id and u.banned_until > now())
  group by p.id, p.last_active_at
  having count(distinct cp.challenge_id) >= greatest(coalesce(p_min, 1), 1)
     and (p_max is null or count(distinct cp.challenge_id) <= p_max);
$$;
revoke execute on function public.global_power_candidates(uuid, int, int, int) from public, anon, authenticated;

create or replace function public.global_power_check(p_challenge uuid, p_min int, p_max int, p_active_days int)
returns public.challenges
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.challenges;
begin
  perform public.global_power_require_admin();
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or not c.is_global then
    raise exception 'That isn''t a Global challenge.';
  end if;
  if now() >= c.ends_at then
    raise exception 'That challenge has ended.';
  end if;
  if p_min is null or p_min < 1 or p_min > 500 then
    raise exception 'Pick at least 1 Global challenge.';
  end if;
  if p_max is not null and (p_max < p_min or p_max > 500) then
    raise exception 'The most has to be at least the fewest.';
  end if;
  if p_active_days is not null and (p_active_days < 1 or p_active_days > 365) then
    raise exception 'Active in the last 1 to 365 days, or any time.';
  end if;
  return c;
end;
$$;
revoke execute on function public.global_power_check(uuid, int, int, int) from public, anon, authenticated;

-- The saved filter, to start the panel from.
create or replace function public.admin_global_power_config()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  g public.global_power_config;
begin
  perform public.global_power_require_admin();
  select * into g from public.global_power_config where id;
  return jsonb_build_object('min_globals', g.min_globals, 'max_globals', g.max_globals, 'active_days', g.active_days, 'push', g.push);
end;
$$;
revoke execute on function public.admin_global_power_config() from public, anon;
grant execute on function public.admin_global_power_config() to authenticated;

-- How many match, and the first 50 of them (most Globals first).
create or replace function public.admin_global_power_preview(p_challenge uuid, p_min int, p_max int default null, p_active_days int default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.global_power_check(p_challenge, p_min, p_max, p_active_days);
  return jsonb_build_object(
    'count', (select count(*) from public.global_power_candidates(p_challenge, p_min, p_max, p_active_days)),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'username', p.username, 'globals', k.globals,
        'last_active_at', k.last_active_at) order by k.globals desc, k.last_active_at desc nulls last)
      from (select * from public.global_power_candidates(p_challenge, p_min, p_max, p_active_days)
            order by globals desc, last_active_at desc nulls last limit 50) k
      join public.profiles p on p.id = k.user_id), '[]'));
end;
$$;
revoke execute on function public.admin_global_power_preview(uuid, int, int, int) from public, anon;
grant execute on function public.admin_global_power_preview(uuid, int, int, int) to authenticated;

-- Add everyone who matches. Saves the filter.
create or replace function public.admin_global_power_add(p_challenge uuid, p_min int, p_max int default null, p_active_days int default null, p_push boolean default true)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.challenges;
  k record;
  added uuid[] := '{}';
  skipped int := 0;
begin
  c := public.global_power_check(p_challenge, p_min, p_max, p_active_days);
  update public.global_power_config
    set min_globals = p_min, max_globals = p_max, active_days = p_active_days, push = coalesce(p_push, true),
        updated_at = now(), updated_by = auth.uid()
    where id;
  for k in select * from public.global_power_candidates(p_challenge, p_min, p_max, p_active_days) loop
    begin
      insert into public.challenge_participants (challenge_id, user_id) values (p_challenge, k.user_id);
      insert into public.global_power_adds (challenge_id, user_id, added_by) values (p_challenge, k.user_id, auth.uid())
        on conflict (challenge_id, user_id) do update set added_at = now(), added_by = excluded.added_by;
      added := array_append(added, k.user_id);
    exception when others then
      -- A game that won't take them (full, not set up, its own rule).
      skipped := skipped + 1;
    end;
  end loop;
  if coalesce(p_push, true) and cardinality(added) > 0 then
    begin
      perform public.social_notify(jsonb_build_object(
        'kind', 'global_added', 'from_user', null, 'to_users', to_jsonb(added), 'challenge_id', c.id,
        'message', format('You''re in %s. You play a lot of Global challenges, so Hound saved you a spot. Tap to see it.', c.name)));
    exception when others then
      null;
    end;
  end if;
  return jsonb_build_object('added', cardinality(added), 'skipped', skipped);
end;
$$;
revoke execute on function public.admin_global_power_add(uuid, int, int, int, boolean) from public, anon;
grant execute on function public.admin_global_power_add(uuid, int, int, int, boolean) to authenticated;

-- Admin → Overview → Games → Power users.
create or replace function public.admin_global_power_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  g public.global_power_config;
begin
  perform public.global_power_require_admin();
  select * into g from public.global_power_config where id;
  return jsonb_build_object(
    'config', jsonb_build_object('min_globals', g.min_globals, 'max_globals', g.max_globals, 'active_days', g.active_days),
    'added', (select count(*) from public.global_power_adds),
    'people', (select count(distinct user_id) from public.global_power_adds),
    'challenges', (select count(distinct challenge_id) from public.global_power_adds),
    'added_30d', (select count(*) from public.global_power_adds where added_at > now() - interval '30 days'),
    'still_in', (select count(*) from public.global_power_adds a
                 where exists (select 1 from public.challenge_participants cp where cp.challenge_id = a.challenge_id and cp.user_id = a.user_id)),
    'left', (select count(*) from public.global_power_adds a
             where not exists (select 1 from public.challenge_participants cp where cp.challenge_id = a.challenge_id and cp.user_id = a.user_id)),
    'by_challenge', coalesce((
      select jsonb_agg(jsonb_build_object('name', x.name, 'added', x.n, 'still_in', x.still_in, 'at', x.at) order by x.at desc)
      from (select c.name, count(*) n, max(a.added_at) at,
                   count(*) filter (where exists (select 1 from public.challenge_participants cp
                                                  where cp.challenge_id = a.challenge_id and cp.user_id = a.user_id)) still_in
            from public.global_power_adds a join public.challenges c on c.id = a.challenge_id
            group by c.id, c.name order by max(a.added_at) desc limit 10) x), '[]'));
end;
$$;
revoke execute on function public.admin_global_power_overview() from public, anon;
grant execute on function public.admin_global_power_overview() to authenticated;
