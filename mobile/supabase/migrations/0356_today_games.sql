-- Hound: Your games on Today, your way (Steve, Dec 2026: four Pinballs on
-- Today looked the same, and "I want to be able to also UNPIN from today,
-- from this same screen"; options A + C + D of the mock-up row "Your games
-- on Today", claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY).
--
--   today_games              per person and challenge: hidden from Today,
--                            and its place in your own order (null: the
--                            default order).
--   my_today_games()         each running challenge you're in: hidden, its
--                            place, and for a game of two the other
--                            player's name and initials (the icon's face).
--   set_today_game_hidden    Hide from Today / Show on Today. A hidden game
--                            stays on the Challenges tab; its pushes come.
--   set_today_game_order     your order, the ids top to bottom.
--   note_today_tap           also counts the hold menu ('games_hold'),
--                            Unpin ('games_unpin') and a drag ('games_order').
--
-- What's new on Today (Steve, Dec 2026: "think of a guided flow that can
-- show new and existing users how to use this section ... Let's do that for
-- any major changes to the Today screen"): a short tour per change, once.
--
--   today_whats_new          per person and tour: shown, done, skipped.
--   my_today_whats_new(ids)  the tours of those ids you haven't seen.
--   note_today_whats_new     'shown', 'done', 'skip' (at a step) or
--                            'covered' (a new account's first tour showed it).
--
--   admin_today_games_overview()  Admin → Overview → Status → Your games.
--
-- Run this once, after 0355, in the SQL Editor.

create table if not exists public.today_games (
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  hidden boolean not null default false,
  pos integer,
  hidden_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);
alter table public.today_games enable row level security;
revoke all on public.today_games from anon, authenticated;

create or replace function public.my_today_games()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'hidden', coalesce(g.hidden, false),
        'pos', g.pos,
        'vs', (select case when count(*) = 2 then
                  (select jsonb_build_object('name', public.golf_name(o.user_id), 'initials', p.initials)
                   from public.challenge_participants o join public.profiles p on p.id = o.user_id
                   where o.challenge_id = c.id and o.user_id <> me limit 1) end
               from public.challenge_participants a where a.challenge_id = c.id))
      order by g.pos nulls last, c.ends_at)
    from public.challenge_participants cp
    join public.challenges c on c.id = cp.challenge_id
    left join public.today_games g on g.user_id = me and g.challenge_id = c.id
    where cp.user_id = me and c.ends_at > now() - interval '1 day'), '[]'::jsonb);
end;
$$;
revoke execute on function public.my_today_games() from public, anon;
grant execute on function public.my_today_games() to authenticated;

create or replace function public.set_today_game_hidden(p_challenge uuid, p_hidden boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'You''re not in that challenge.';
  end if;
  insert into public.today_games (user_id, challenge_id, hidden, hidden_at)
    values (me, p_challenge, coalesce(p_hidden, false), case when p_hidden then now() end)
    on conflict (user_id, challenge_id) do update
      set hidden = excluded.hidden,
          hidden_at = case when excluded.hidden then coalesce(public.today_games.hidden_at, now()) end,
          updated_at = now();
end;
$$;
revoke execute on function public.set_today_game_hidden(uuid, boolean) from public, anon;
grant execute on function public.set_today_game_hidden(uuid, boolean) to authenticated;

-- Your order, top to bottom. Games left out keep theirs; one you're not in
-- is skipped.
create or replace function public.set_today_game_order(p_ids uuid[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if cardinality(coalesce(p_ids, '{}')) > 200 then
    raise exception 'Too many.';
  end if;
  insert into public.today_games (user_id, challenge_id, pos)
    select me, x.id, x.n::int
    from unnest(p_ids) with ordinality as x(id, n)
    where exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = me)
    on conflict (user_id, challenge_id) do update set pos = excluded.pos, updated_at = now();
end;
$$;
revoke execute on function public.set_today_game_order(uuid[]) from public, anon;
grant execute on function public.set_today_game_order(uuid[]) to authenticated;

-- The hold menu, Unpin and a drag join Today's taps.
create or replace function public.note_today_tap(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  today date;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what is null or p_what not in (
    'steps', 'fasting', 'move', 'water', 'customize',
    'upnext', 'play_start', 'play_turn', 'play_done', 'play_stop',
    'try_seen', 'try_open', 'try_join', 'try_dismiss', 'hound_strip',
    'line_steps', 'line_fast', 'line_games', 'line_starter', 'line_streak', 'line_hound', 'line_spoken',
    'goals_card_seen', 'goals_card', 'breathless',
    'recording_seen', 'recording', 'fetch_trail',
    'games_hold', 'games_unpin', 'games_order'
  ) then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.today_taps (user_id, day, what, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_what, 1)
    on conflict (user_id, day, what) do update set n = public.today_taps.n + 1;
end;
$$;

-- ── What's new on Today ──

create table if not exists public.today_whats_new (
  user_id uuid not null references public.profiles (id) on delete cascade,
  tour text not null check (tour ~ '^[a-z0-9-]{1,40}$'),
  shown_at timestamptz not null default now(),
  done_at timestamptz,
  skipped_at timestamptz,
  skipped_step int,
  covered boolean not null default false,
  primary key (user_id, tour)
);
alter table public.today_whats_new enable row level security;
revoke all on public.today_whats_new from anon, authenticated;

create or replace function public.my_today_whats_new(p_tours text[])
returns text[]
language sql
stable
security definer set search_path = public
as $$
  select coalesce(array_agg(t order by n), '{}')
  from unnest(coalesce(p_tours, '{}')) with ordinality as x(t, n)
  where auth.uid() is not null
    and not exists (select 1 from public.today_whats_new w where w.user_id = auth.uid() and w.tour = x.t);
$$;
revoke execute on function public.my_today_whats_new(text[]) from public, anon;
grant execute on function public.my_today_whats_new(text[]) to authenticated;

create or replace function public.note_today_whats_new(p_tour text, p_what text, p_step int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what not in ('shown', 'done', 'skip', 'covered') then
    raise exception 'shown, done, skip or covered.';
  end if;
  if p_tour is null or p_tour !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'Which tour?';
  end if;
  insert into public.today_whats_new (user_id, tour, covered) values (auth.uid(), p_tour, p_what = 'covered')
    on conflict (user_id, tour) do nothing;
  if p_what = 'done' then
    update public.today_whats_new set done_at = coalesce(done_at, now()) where user_id = auth.uid() and tour = p_tour;
  elsif p_what = 'skip' then
    update public.today_whats_new set skipped_at = coalesce(skipped_at, now()), skipped_step = coalesce(skipped_step, greatest(1, least(20, coalesce(p_step, 1))))
      where user_id = auth.uid() and tour = p_tour and done_at is null;
  end if;
end;
$$;
revoke execute on function public.note_today_whats_new(text, text, int) from public, anon;
grant execute on function public.note_today_whats_new(text, text, int) to authenticated;

-- ── Admin ──

create or replace function public.admin_today_games_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := current_date - 7;
begin
  perform public.admin_require();
  return jsonb_build_object(
    'hiding_people', (select count(distinct g.user_id) from public.today_games g
                      join public.challenges c on c.id = g.challenge_id
                      where g.hidden and c.ends_at > now() and not public.is_test_account(g.user_id)),
    'hidden_games', (select count(*) from public.today_games g join public.challenges c on c.id = g.challenge_id
                     where g.hidden and c.ends_at > now() and not public.is_test_account(g.user_id)),
    'ordered_people', (select count(distinct g.user_id) from public.today_games g where g.pos is not null and not public.is_test_account(g.user_id)),
    'hold_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_hold' and t.day > since),
    'hold_people_7d', (select count(distinct t.user_id) from public.today_taps t where t.what = 'games_hold' and t.day > since),
    'unpin_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_unpin' and t.day > since),
    'order_7d', (select coalesce(sum(t.n), 0) from public.today_taps t where t.what = 'games_order' and t.day > since),
    'tours', (select coalesce(jsonb_agg(jsonb_build_object('tour', x.tour, 'shown', x.shown, 'done', x.done, 'skipped', x.skipped, 'covered', x.covered) order by x.tour), '[]'::jsonb)
              from (select w.tour, count(*) filter (where not w.covered) as shown, count(*) filter (where w.done_at is not null) as done,
                           count(*) filter (where w.skipped_at is not null) as skipped, count(*) filter (where w.covered) as covered
                    from public.today_whats_new w group by w.tour) x));
end;
$$;
revoke execute on function public.admin_today_games_overview() from public, anon;
grant execute on function public.admin_today_games_overview() to authenticated;
