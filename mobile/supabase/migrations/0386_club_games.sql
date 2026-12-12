-- 0386: clubs for games (Steve, Dec 2026: "I want to be able to create clubs
-- dedicated to certain challenges. Maybe we can add a sports pill here. All
-- the challenges that we've done, I want to be able to initiate them from
-- the clubs instead of global - in case there's no interest"; "Build the
-- clubs for games as designed"; mock-up Club1-4 on
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
--   Sports        a new club sport, 'sports' (a trophy).
--   the games     a club picks its games (clubs.games, any challenge kinds,
--                 8 at most): they head the club's page, and its badge takes
--                 the first one's icon. Any sport can pick games.
--   a club game   any member starts one of the club's games, or any game,
--                 for the club (club_start_game): a friends' game, not a
--                 Global (no Bones prizes), Move points on where the game
--                 can count them, open to join until day 3 (or the end of a
--                 shorter one), posted to the club with a push to its
--                 members (post_to_clubs). challenges.club_id marks it. The
--                 ten Global-only games (the 3-Point Contest, Cricket Nets,
--                 Breakaway, Kennel Lanes, Punt Pass & Kick, the Shootout,
--                 the Derby, the Title Bout, Daily Doors, Pack Wars) can be
--                 club games too (0387 sets each one up).
--   posting       club_kind_ok takes every newer game too (Putt-Putt, Ramp
--                 Roll, Pinball, Hound Range, Hound Dunk, Golf ...).
--   Admin         Admin → Overview → Fitness → Clubs for games
--                 (admin_club_games_overview).
--
-- Run this once, after 0385, in the SQL Editor, then 0387.

alter table public.clubs drop constraint if exists clubs_sport_check;
alter table public.clubs add constraint clubs_sport_check
  check (sport in ('running', 'cycling', 'walking', 'hiking', 'swimming', 'mixed', 'fasting', 'sports'));

alter table public.clubs add column if not exists games text[] not null default '{}';
alter table public.clubs drop constraint if exists clubs_games_check;
alter table public.clubs add constraint clubs_games_check check (cardinality(games) <= 8);

alter table public.challenges add column if not exists club_id uuid references public.clubs (id) on delete set null;
create index if not exists challenges_club on public.challenges (club_id) where club_id is not null;

-- ── What a club can host ──

-- Every kind a club can post or start (an open group, a board of its own).
-- Not the one-on-one games (Chess, Tic-Tac-Go, Hound Bout) or the team
-- sports whose sides are picked by hand.
create or replace function public.club_kind_ok(p_kind public.challenge_kind)
returns boolean
language sql
immutable
as $$
  select p_kind::text in ('steps', 'streak', 'distance', 'bingo', 'seventyfive', 'journey', 'checklist', 'houndopoly', 'hunt',
                          'bullseye', 'longshot', 'slots', 'roulette',
                          'golf', 'puttputt', 'ramproll', 'pinball', 'range', 'dunk',
                          'threept', 'nets', 'breakaway', 'bowling', 'football', 'shootout', 'derby', 'titlebout', 'doors', 'packs');
$$;
revoke execute on function public.club_kind_ok(public.challenge_kind) from public, anon, authenticated;

-- The games a club can start in one tap (club_start_game): no options to
-- pick but the length. The rest open Create with the club set.
create or replace function public.club_quick_kind(p_kind text)
returns boolean
language sql
immutable
as $$
  select p_kind in ('steps', 'bullseye', 'longshot', 'slots', 'roulette',
                    'puttputt', 'ramproll', 'pinball', 'range', 'dunk',
                    'threept', 'nets', 'breakaway', 'bowling', 'football', 'shootout', 'derby', 'titlebout', 'doors', 'packs');
$$;
revoke execute on function public.club_quick_kind(text) from public, anon, authenticated;

-- A club game stays open to join until its join_closes_at (day 3), not only
-- its first 24 hours.
create or replace function public.club_challenge_open(c public.challenges)
returns boolean
language sql
stable
as $$
  select now() < c.ends_at
    and (c.join_closes_at is null or now() < c.join_closes_at)
    and case
      when c.club_id is not null then true
      when c.kind = 'hunt' and coalesce(c.head_start_days, 0) > 0 then now() < c.starts_at + make_interval(days => c.head_start_days)
      else now() < greatest(c.starts_at, c.created_at) + interval '24 hours'
    end;
$$;
revoke execute on function public.club_challenge_open(public.challenges) from public, anon, authenticated;

-- ── A club's games ──

create or replace function public.club_games_clean(p_games text[])
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(g order by o), '{}')
  from (select distinct on (g) g, o from unnest(coalesce(p_games, '{}')) with ordinality u(g, o)
        where public.club_kind_ok(g::public.challenge_kind) order by g, o) z
  where o is not null
  limit 8;
$$;
revoke execute on function public.club_games_clean(text[]) from public, anon, authenticated;

create or replace function public.create_club(
  p_name text,
  p_sport text,
  p_city text,
  p_description text,
  p_color text,
  p_public boolean,
  p_games text[]
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r jsonb;
  g text[];
begin
  begin
    g := public.club_games_clean(p_games);
  exception when invalid_text_representation then
    raise exception 'One of those games isn''t on Hound.';
  end;
  if cardinality(coalesce(p_games, '{}')) > 8 then
    raise exception 'A club can pick up to 8 games.';
  end if;
  r := public.create_club(p_name, p_sport, p_city, p_description, p_color, p_public);
  update public.clubs set games = g where id = (r->>'id')::uuid;
  return r;
end;
$$;
revoke execute on function public.create_club(text, text, text, text, text, boolean, text[]) from public, anon;
grant execute on function public.create_club(text, text, text, text, text, boolean, text[]) to authenticated;

create or replace function public.update_club(p_club_id uuid, p_name text, p_sport text, p_city text, p_description text, p_color text, p_games text[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  g text[];
begin
  begin
    g := public.club_games_clean(p_games);
  exception when invalid_text_representation then
    raise exception 'One of those games isn''t on Hound.';
  end;
  if cardinality(coalesce(p_games, '{}')) > 8 then
    raise exception 'A club can pick up to 8 games.';
  end if;
  perform public.update_club(p_club_id, p_name, p_sport, p_city, p_description, p_color);
  update public.clubs set games = g where id = p_club_id and removed_at is null;
end;
$$;
revoke execute on function public.update_club(uuid, text, text, text, text, text, text[]) from public, anon;
grant execute on function public.update_club(uuid, text, text, text, text, text, text[]) to authenticated;

-- club_row (0262) with the club's games.
create or replace function public.club_row(cl public.clubs, p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', cl.id,
    'name', cl.name,
    'sport', cl.sport,
    'city', cl.city,
    'description', cl.description,
    'color', cl.color,
    'is_public', cl.is_public,
    'hound', cl.hound,
    'games', to_jsonb(cl.games),
    'members', (select count(*) from public.club_members m where m.club_id = cl.id),
    'role', (select m.role from public.club_members m where m.club_id = cl.id and m.user_id = p_user),
    'muted', coalesce((select m.muted from public.club_members m where m.club_id = cl.id and m.user_id = p_user), false),
    'open', (
      select count(*) from public.club_posts cp join public.challenges c on c.id = cp.challenge_id
      where cp.club_id = cl.id and public.club_challenge_open(c)
        and not exists (select 1 from public.challenge_participants x where x.challenge_id = c.id and x.user_id = p_user)
    ),
    'new', (
      select count(*) from public.club_posts cp join public.challenges c on c.id = cp.challenge_id
      join public.club_members m on m.club_id = cl.id and m.user_id = p_user
      where cp.club_id = cl.id and cp.posted_at > m.seen_at and public.club_challenge_open(c)
        and cp.posted_by is distinct from p_user
        and not exists (select 1 from public.challenge_participants x where x.challenge_id = c.id and x.user_id = p_user)
    )
  );
$$;
revoke execute on function public.club_row(public.clubs, uuid) from public, anon, authenticated;

-- The club's games for its page: each picked game, and the games running
-- for the club now (started for it, or posted to it), newest first.
create or replace function public.club_games_state(p_club_id uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cl public.clubs;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cl from public.clubs where id = p_club_id and removed_at is null;
  if not found then
    raise exception 'That club isn''t on Hound anymore.';
  end if;
  if not cl.is_public and not exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  return jsonb_build_object(
    'games', to_jsonb(cl.games),
    'running', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'kind', c.kind, 'name', c.name, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
          'players', (select count(*) from public.challenge_participants p where p.challenge_id = c.id),
          'joined', exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = me),
          'open', public.club_challenge_open(c))
        order by c.created_at desc), '[]'::jsonb)
      from public.challenges c
      where (c.club_id = cl.id or exists (select 1 from public.club_posts cp where cp.club_id = cl.id and cp.challenge_id = c.id))
        and now() < c.ends_at and c.score_settled_at is null),
    'last', (
      select coalesce(jsonb_agg(z.j order by z.ended desc), '[]'::jsonb) from (
        select c.ends_at as ended, jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'ends_at', c.ends_at,
          'days', c.duration_days) as j
        from public.challenges c
        where c.club_id = cl.id and (now() >= c.ends_at or c.score_settled_at is not null)
        order by c.ends_at desc limit 5) z)
  );
end;
$$;
revoke execute on function public.club_games_state(uuid) from public, anon;
grant execute on function public.club_games_state(uuid) to authenticated;

-- ── Starting a game for the club ──

-- Any member starts one: a friends' game (not a Global), Move points on
-- where the game counts them, joining open until day 3 (or the end of a
-- shorter one), posted to the club with a push. Returns the challenge.
create or replace function public.club_start_game(
  p_club_id uuid,
  p_kind text,
  p_name text,
  p_days int,
  p_starts_at timestamptz,
  p_start_day date
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cl public.clubs;
  v_starts timestamptz;
  v_ends timestamptz;
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_kind public.challenge_kind;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into cl from public.clubs where id = p_club_id and removed_at is null;
  if not found then
    raise exception 'That club isn''t on Hound anymore.';
  end if;
  if not exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = me) then
    raise exception 'Join the club first.';
  end if;
  if not public.club_quick_kind(p_kind) then
    raise exception 'That game is started from New challenge, with the club picked.';
  end if;
  begin
    v_kind := p_kind::public.challenge_kind;
  exception when invalid_text_representation then
    raise exception 'That game isn''t on this server yet.';
  end;
  if p_days is null or p_days < 1 or p_days > 30 then
    raise exception 'A club game runs 1 to 30 days.';
  end if;
  if v_name is null or char_length(v_name) > 60 then
    raise exception 'Give it a name (up to 60 letters).';
  end if;
  perform public.club_words_check(v_name, null, null);
  v_starts := greatest(coalesce(p_starts_at, now()), now() - interval '1 day');
  if v_starts > now() + interval '8 days' then
    raise exception 'Start it within the week.';
  end if;
  v_ends := v_starts + make_interval(days => p_days);
  if exists (select 1 from public.challenges c where c.club_id = cl.id and c.created_by = me and c.created_at > now() - interval '1 minute') then
    raise exception 'One at a time: that one''s just started.';
  end if;
  insert into public.challenges (name, kind, created_by, duration_days, starts_at, ends_at, join_closes_at, club_id)
  values (v_name, v_kind, me, p_days, v_starts, v_ends, least(v_ends, v_starts + interval '3 days'), cl.id)
  returning id into v_id;
  -- Move points on where the game can count them (the ten Global-only games
  -- and the anyone's games set it up themselves, 0387 and their triggers).
  update public.challenges c set counts = 'move' where c.id = v_id and public.move_counts_kind_ok(c);
  if p_start_day is not null and abs(p_start_day - (v_starts at time zone 'UTC')::date) <= 1 then
    update public.challenges set start_day = p_start_day where id = v_id;
  end if;
  insert into public.challenge_participants (challenge_id, user_id) values (v_id, me) on conflict do nothing;
  perform public.post_to_clubs(v_id, array[cl.id]);
  return v_id;
end;
$$;
revoke execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) from public, anon;
grant execute on function public.club_start_game(uuid, text, text, int, timestamptz, date) to authenticated;

-- A challenge's club, for its page ("Hoop Hounds club game · Club ›").
create or replace function public.challenge_club(p_challenge uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('id', cl.id, 'name', cl.name, 'sport', cl.sport, 'color', cl.color, 'games', to_jsonb(cl.games),
    'member', exists (select 1 from public.club_members m where m.club_id = cl.id and m.user_id = auth.uid()))
  from public.challenges c join public.clubs cl on cl.id = c.club_id and cl.removed_at is null
  where c.id = p_challenge and auth.uid() is not null;
$$;
revoke execute on function public.challenge_club(uuid) from public, anon;
grant execute on function public.challenge_club(uuid) to authenticated;

-- ── Admin → Overview → Fitness → Clubs for games ──

create or replace function public.admin_club_games_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'sports_clubs', (select count(*) from public.clubs c where c.sport = 'sports' and c.removed_at is null),
    'clubs_with_games', (select count(*) from public.clubs c where cardinality(c.games) > 0 and c.removed_at is null),
    'games_7d', (select count(*) from public.challenges c where c.club_id is not null and c.created_at > now() - interval '7 days'
                   and not public.is_test_account(c.created_by)),
    'games_ever', (select count(*) from public.challenges c where c.club_id is not null and not public.is_test_account(c.created_by)),
    'live', (select count(*) from public.challenges c where c.club_id is not null and now() < c.ends_at and c.score_settled_at is null),
    'clubs_started', (select count(distinct c.club_id) from public.challenges c where c.club_id is not null),
    'players_ever', (select count(distinct p.user_id) from public.challenges c join public.challenge_participants p on p.challenge_id = c.id
                       where c.club_id is not null and not public.is_test_account(p.user_id)),
    'by_kind', (select coalesce(jsonb_agg(jsonb_build_object('kind', z.kind, 'games', z.n, 'players', z.players) order by z.n desc), '[]'::jsonb) from (
        select c.kind::text as kind, count(distinct c.id) as n,
               count(p.user_id) filter (where not public.is_test_account(p.user_id)) as players
        from public.challenges c left join public.challenge_participants p on p.challenge_id = c.id
        where c.club_id is not null group by 1) z),
    'picked', (select coalesce(jsonb_agg(jsonb_build_object('kind', z.g, 'clubs', z.n) order by z.n desc), '[]'::jsonb) from (
        select g, count(*) as n from public.clubs c, unnest(c.games) g where c.removed_at is null group by g) z),
    'top_clubs', (select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name, 'games', z.n) order by z.n desc), '[]'::jsonb) from (
        select cl.id, cl.name, count(*) as n from public.challenges c join public.clubs cl on cl.id = c.club_id
        group by cl.id, cl.name order by count(*) desc limit 10) z)
  );
end;
$$;
revoke execute on function public.admin_club_games_overview() from public, anon;
grant execute on function public.admin_club_games_overview() to authenticated;
