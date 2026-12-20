-- 0447: Global challenges in the yard (Steve, Dec 2026: "I'm not sure if people
-- see certain global challenges, I want to be able to put a different global
-- challenge on the yard to make it easier to get to"; the "Globals in the yard"
-- row of the design canvas, FG1-5, "Build it as mocked").
--
-- An admin features up to 3 Globals (Admin → Publish → Challenges → In the
-- yard). The yard shows one of them a day as a prop at the near end of the
-- driveway: a garden globe, a putting green, a ball cart or a yard sign, picked
-- from the game's kind unless Admin overrides it (`yard_prop`). Everyone who can
-- see the Global sees it, in it or not (Steve: "the prop HAS to show people
-- already in it, especially because I tend to add power users directly. They
-- would have no indicator that they're in one"): someone in it who has never
-- opened it comes first ("You're in!"), then one they aren't in, then the rest.
-- No sponsor's name on the prop yet (Steve).
--
-- `yard_global_notes` counts what people saw and did with it, and when someone
-- opens a Global's page at all ('open'), so the yard knows they've seen it.

alter table public.challenges add column if not exists yard_on boolean not null default false;
alter table public.challenges add column if not exists yard_prop text
  check (yard_prop is null or yard_prop in ('globe', 'green', 'cart', 'sign'));
alter table public.challenges add column if not exists yard_order int not null default 0;

create table if not exists public.yard_global_notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  action text not null check (action in ('seen', 'tap', 'open', 'join')),
  day date not null default current_date,
  n int not null default 1,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, challenge_id, action, day)
);
create index if not exists yard_global_notes_challenge on public.yard_global_notes (challenge_id, action);
alter table public.yard_global_notes enable row level security;

-- The featured Globals running now that this person can see: theirs to join,
-- or theirs already. The app picks the one to show today.
create or replace function public.yard_globals()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select auth.uid() as uid, public.country_of_user(auth.uid()) as country,
           coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) as admin
  ), mine as (
    select c.*,
      exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = (select uid from me)) as joined
    from public.challenges c
    where c.yard_on and c.is_global
      and c.starts_at <= now() and c.ends_at > now()
      and (select uid from me) is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'kind', c.kind,
      'prop', c.yard_prop,
      'world_tour', coalesce(c.world_tour, false),
      'order', c.yard_order,
      'starts_at', c.starts_at,
      'ends_at', c.ends_at,
      'joined', c.joined,
      'can_join', c.join_closes_at is null or c.join_closes_at > now(),
      'opened', exists (select 1 from public.yard_global_notes n
                        where n.user_id = (select uid from me) and n.challenge_id = c.id and n.action in ('tap', 'open')),
      'players', (select count(*)::int from public.challenge_participants cp where cp.challenge_id = c.id),
      'friends', coalesce((
        select jsonb_agg(f.first) from (
          select split_part(p.name, ' ', 1) as first
          from public.challenge_participants cp
          join public.profiles p on p.id = cp.user_id
          join public.friendships fr on fr.status = 'accepted'
            and ((fr.requester_id = (select uid from me) and fr.recipient_id = cp.user_id)
              or (fr.recipient_id = (select uid from me) and fr.requester_id = cp.user_id))
          where cp.challenge_id = c.id
          order by cp.joined_at desc nulls last
          limit 3) f), '[]'::jsonb),
      'friends_n', (
        select count(*)::int from public.challenge_participants cp
        join public.friendships fr on fr.status = 'accepted'
          and ((fr.requester_id = (select uid from me) and fr.recipient_id = cp.user_id)
            or (fr.recipient_id = (select uid from me) and fr.requester_id = cp.user_id))
        where cp.challenge_id = c.id)
    ) order by c.yard_order, c.starts_at), '[]'::jsonb)
  from mine c
  where c.joined
     or ((c.audience_countries is null or (select admin from me) or (select country from me) = any(c.audience_countries))
         and (c.join_closes_at is null or c.join_closes_at > now()));
$$;
revoke execute on function public.yard_globals() from public, anon;
grant execute on function public.yard_globals() to authenticated;

-- What someone did: saw it in the yard, tapped it, joined from it, or opened
-- the Global's page (from anywhere: then it's no longer new to them).
create or replace function public.note_yard_global(p_challenge uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_action not in ('seen', 'tap', 'open', 'join') then
    return;
  end if;
  if not exists (select 1 from public.challenges c where c.id = p_challenge and c.is_global) then
    return;
  end if;
  insert into public.yard_global_notes (user_id, challenge_id, action, day)
  values (auth.uid(), p_challenge, p_action, current_date)
  on conflict (user_id, challenge_id, action, day)
  do update set n = public.yard_global_notes.n + 1, last_at = now();
end;
$$;
revoke execute on function public.note_yard_global(uuid, text) from public, anon;
grant execute on function public.note_yard_global(uuid, text) to authenticated;

-- Admin: the Globals running or coming up, which are in the yard, and what
-- people did with them; ended ones featured in the last 30 days too.
create or replace function public.admin_yard_globals_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  out jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select jsonb_build_object(
    'max', 3,
    'globals', coalesce((
      select jsonb_agg(g order by (g ->> 'yard_on')::boolean desc, (g ->> 'order')::int, g ->> 'starts_at')
      from (
        select jsonb_build_object(
          'id', c.id, 'name', c.name, 'kind', c.kind, 'world_tour', coalesce(c.world_tour, false),
          'starts_at', c.starts_at, 'ends_at', c.ends_at,
          'yard_on', c.yard_on, 'prop', c.yard_prop, 'order', c.yard_order,
          'players', (select count(*)::int from public.challenge_participants cp where cp.challenge_id = c.id),
          'seen', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.challenge_id = c.id and n.action = 'seen'),
          'tapped', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.challenge_id = c.id and n.action = 'tap'),
          'joined', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.challenge_id = c.id and n.action = 'join'),
          -- In it, and never opened it: added by an admin and not found yet.
          'unopened', (select count(*)::int from public.challenge_participants cp
                       join public.profiles p on p.id = cp.user_id and not coalesce(p.is_test, false)
                       where cp.challenge_id = c.id
                         and not exists (select 1 from public.yard_global_notes n
                                         where n.user_id = cp.user_id and n.challenge_id = c.id and n.action in ('tap', 'open')))
        ) as g
        from public.challenges c
        where c.is_global
          and (c.ends_at > now()
               or (c.ends_at > now() - interval '30 days'
                   and exists (select 1 from public.yard_global_notes n where n.challenge_id = c.id and n.action = 'seen')))
      ) x), '[]'::jsonb),
    'week', jsonb_build_object(
      'seen', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.action = 'seen' and n.day > current_date - 7),
      'tapped', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.action = 'tap' and n.day > current_date - 7),
      'joined', (select count(distinct n.user_id)::int from public.yard_global_notes n where n.action = 'join' and n.day > current_date - 7))
  ) into out;
  return out;
end;
$$;
revoke execute on function public.admin_yard_globals_overview() from public, anon;
grant execute on function public.admin_yard_globals_overview() to authenticated;

-- Admin: put a Global in the yard or take it out, pick its prop (null: by its
-- kind) and its place in the order. Up to 3 at once.
create or replace function public.admin_set_yard_global(p_challenge uuid, p_on boolean, p_prop text default null, p_order int default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.challenges;
  prop text := nullif(nullif(p_prop, ''), 'auto');
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null or not c.is_global then
    raise exception 'Only a Global can go in the yard.';
  end if;
  if prop is not null and prop not in ('globe', 'green', 'cart', 'sign') then
    raise exception 'Pick a globe, a putting green, a ball cart or a yard sign.';
  end if;
  if p_on and not c.yard_on and (
      select count(*) from public.challenges x
      where x.yard_on and x.is_global and x.ends_at > now() and x.id <> c.id) >= 3 then
    raise exception 'Up to 3 Globals in the yard at once. Turn one off first.';
  end if;
  update public.challenges set
    yard_on = p_on,
    yard_prop = prop,
    yard_order = coalesce(p_order,
      case when p_on and not c.yard_on
        then coalesce((select max(x.yard_order) + 1 from public.challenges x where x.yard_on and x.ends_at > now()), 0)
        else c.yard_order end)
  where id = p_challenge;
  return public.admin_yard_globals_overview();
end;
$$;
revoke execute on function public.admin_set_yard_global(uuid, boolean, text, int) from public, anon;
grant execute on function public.admin_set_yard_global(uuid, boolean, text, int) to authenticated;
