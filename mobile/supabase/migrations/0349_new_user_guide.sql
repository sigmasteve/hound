-- 0349: new users get in, then are guided (Steve, Dec 2026: "I went through
-- the process for a new user and this seems overwhelming ... the 3rd
-- wizard screen asks me to JOIN the global challenges, but this screen
-- says I'm already in"; mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY,
-- the new-user row). The welcome wizard's games page shows the 3 Globals
-- Today's first open would have joined (0222), ticked: the person keeps the
-- ones they want and is in only those. No sweep on Today after that, and
-- no "You're in" card. Then Today's 3-tap tour, once.
--
--   auto_join_candidates(user)    0222's choice, in order (the sweep uses it)
--   welcome_pick_globals()        the wizard's 3, and how many more are open
--   welcome_join_globals(ids)     joins the kept ones; no sweep, no card after
--   my_today_tour()               show the tour? (a new account, not seen)
--   note_today_tour(what, step)   'shown', 'done' or 'skip' at a step
--   admin_new_user_guide_overview()  Admin → Overview → Status → Auto-join
--
-- Run this once, after 0348, in the SQL Editor.

create table if not exists public.welcome_global_picks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  kept boolean not null,
  joined boolean not null default false,
  at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);
alter table public.welcome_global_picks enable row level security;
revoke all on public.welcome_global_picks from anon, authenticated;

create table if not exists public.today_tours (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  shown_at timestamptz not null default now(),
  done_at timestamptz,
  skipped_at timestamptz,
  skipped_step int
);
alter table public.today_tours enable row level security;
revoke all on public.today_tours from anon, authenticated;

-- 0222's choice (with each kind's "set up first" rule since): Globals not
-- over, not yet joined, live ones with 2+ days left first (soonest to end),
-- then upcoming (soonest to start).
create or replace function public.auto_join_candidates(p_user uuid)
returns setof public.challenges
language sql
stable
security definer set search_path = public
as $$
    select x.* from public.challenges x
    where x.is_global and not coalesce(x.community, false)
      and x.kind::text not in ('seventyfive', 'checklist')
      and now() < x.ends_at
      and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = p_user)
      -- The Derby and the Shootout take nobody until they're set up.
      and (x.kind::text <> 'derby' or exists (select 1 from public.derby_games g where g.challenge_id = x.id))
      and (x.kind::text <> 'shootout' or exists (select 1 from public.shootout_games g where g.challenge_id = x.id))
      -- 0298: nor does Punt, Pass & Kick.
      and (x.kind::text <> 'football' or exists (select 1 from public.football_games g where g.challenge_id = x.id))
      -- 0313: nor Kennel Lanes.
      and (x.kind::text <> 'bowling' or exists (select 1 from public.lanes_games g where g.challenge_id = x.id))
      -- 0314: nor Ramp Roll.
      and (x.kind::text <> 'ramproll' or exists (select 1 from public.ramp_games g where g.challenge_id = x.id))
      -- 0331: nor Putt-Putt.
      and (x.kind::text <> 'puttputt' or exists (select 1 from public.putt_games g where g.challenge_id = x.id))
      -- 0334: nor Breakaway.
      and (x.kind::text <> 'breakaway' or exists (select 1 from public.breakaway_games g where g.challenge_id = x.id))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$$;
revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;

create or replace function public.auto_join_open_globals()
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  p public.profiles%rowtype;
  c record;
  n int := 0;
begin
  if caller is null then
    raise exception 'not authorized';
  end if;
  select * into p from public.profiles where id = caller for update;
  if p.id is null or p.globals_auto_joined_at is not null then
    return public.auto_join_card();
  end if;
  update public.profiles set globals_auto_joined_at = now() where id = caller;
  -- New accounts only.
  if p.created_at < now() - interval '7 days' then
    return public.auto_join_card();
  end if;
  for c in select * from public.auto_join_candidates(caller) loop
    exit when n >= 3;
    begin
      insert into public.challenge_participants (challenge_id, user_id) values (c.id, caller);
      insert into public.global_auto_joins (user_id, challenge_id, late)
        values (caller, c.id, now() >= c.join_closes_at)
        on conflict do nothing;
      n := n + 1;
    exception when others then
      -- A challenge that won't take them (a kind's own rule): skip it.
      null;
    end;
  end loop;
  return public.auto_join_card();
end;
$$;
revoke execute on function public.auto_join_open_globals() from public, anon;
grant execute on function public.auto_join_open_globals() to authenticated;

-- The wizard's games page: the 3 a new account would be put in, and how
-- many other Globals they could join. Empty once they've been through it
-- (or swept), and for accounts over 7 days old.
create or replace function public.welcome_pick_globals()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  p public.profiles%rowtype;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into p from public.profiles where id = caller;
  if p.id is null or p.globals_auto_joined_at is not null or p.created_at < now() - interval '7 days' or coalesce(p.is_test, false) then
    return jsonb_build_object('picks', '[]'::jsonb, 'more', 0);
  end if;
  return (
    with c as (select x.*, row_number() over () as n from public.auto_join_candidates(caller) x)
    select jsonb_build_object(
      'picks', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'starts_at', c.starts_at, 'ends_at', c.ends_at) order by c.n)
                         from c where c.n <= 3), '[]'::jsonb),
      'more', (select count(*) from c where c.n > 3)));
end;
$$;
revoke execute on function public.welcome_pick_globals() from public, anon;
grant execute on function public.welcome_pick_globals() to authenticated;

-- "Play these": joins the ones kept (only from the 3 offered), notes what
-- was offered and kept for Admin, and closes Today's sweep and its card.
create or replace function public.welcome_join_globals(p_keep uuid[])
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  p public.profiles%rowtype;
  c record;
  n int := 0;
  k int := 0;
  ok boolean;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into p from public.profiles where id = caller for update;
  if p.id is null or p.globals_auto_joined_at is not null then
    return 0;
  end if;
  update public.profiles set globals_auto_joined_at = now(), globals_card_done_at = now() where id = caller;
  if p.created_at < now() - interval '7 days' then
    return 0;
  end if;
  for c in select * from public.auto_join_candidates(caller) loop
    exit when k >= 3;
    k := k + 1;
    ok := false;
    if c.id = any(coalesce(p_keep, '{}'::uuid[])) then
      begin
        insert into public.challenge_participants (challenge_id, user_id) values (c.id, caller);
        insert into public.global_auto_joins (user_id, challenge_id, late)
          values (caller, c.id, now() >= c.join_closes_at)
          on conflict do nothing;
        ok := true;
        n := n + 1;
      exception when others then
        null;
      end;
    end if;
    insert into public.welcome_global_picks (user_id, challenge_id, kept, joined)
      values (caller, c.id, c.id = any(coalesce(p_keep, '{}'::uuid[])), ok)
      on conflict (user_id, challenge_id) do update set kept = excluded.kept, joined = excluded.joined;
  end loop;
  return n;
end;
$$;
revoke execute on function public.welcome_join_globals(uuid[]) from public, anon;
grant execute on function public.welcome_join_globals(uuid[]) to authenticated;

-- Today's tour: once, for an account that finished the welcome wizard in
-- the last 7 days.
create or replace function public.my_today_tour()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('show',
    exists (select 1 from public.profiles p
            where p.id = auth.uid() and p.welcome_done_at > now() - interval '7 days'
              and not exists (select 1 from public.today_tours t where t.user_id = p.id)));
$$;
revoke execute on function public.my_today_tour() from public, anon;
grant execute on function public.my_today_tour() to authenticated;

create or replace function public.note_today_tour(p_what text, p_step int default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_what not in ('shown', 'done', 'skip') then
    raise exception 'shown, done or skip.';
  end if;
  insert into public.today_tours (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  if p_what = 'done' then
    update public.today_tours set done_at = coalesce(done_at, now()) where user_id = auth.uid();
  elsif p_what = 'skip' then
    update public.today_tours set skipped_at = coalesce(skipped_at, now()), skipped_step = coalesce(skipped_step, greatest(1, least(3, coalesce(p_step, 1))))
      where user_id = auth.uid() and done_at is null;
  end if;
end;
$$;
revoke execute on function public.note_today_tour(text, int) from public, anon;
grant execute on function public.note_today_tour(text, int) to authenticated;

create or replace function public.admin_new_user_guide_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  perform public.admin_require();
  return jsonb_build_object(
    'wizard_people_7d', (select count(distinct w.user_id) from public.welcome_global_picks w where w.at >= since),
    'offered_7d', (select count(*) from public.welcome_global_picks w where w.at >= since),
    'kept_7d', (select count(*) from public.welcome_global_picks w where w.at >= since and w.kept),
    'kept_none_7d', (select count(*) from (select w.user_id from public.welcome_global_picks w where w.at >= since
                                           group by w.user_id having not bool_or(w.kept)) z),
    'unticked_7d', coalesce((
      select jsonb_agg(jsonb_build_object('name', z.name, 'offered', z.offered, 'unticked', z.unticked) order by z.unticked desc)
      from (select c.name, count(*) as offered, count(*) filter (where not w.kept) as unticked
            from public.welcome_global_picks w join public.challenges c on c.id = w.challenge_id
            where w.at >= since group by c.id, c.name order by count(*) filter (where not w.kept) desc limit 8) z), '[]'::jsonb),
    'tour_shown_7d', (select count(*) from public.today_tours t where t.shown_at >= since),
    'tour_done_7d', (select count(*) from public.today_tours t where t.shown_at >= since and t.done_at is not null),
    'tour_skipped_7d', coalesce((
      select jsonb_object_agg(z.step, z.n)
      from (select t.skipped_step as step, count(*) as n from public.today_tours t
            where t.shown_at >= since and t.skipped_at is not null group by t.skipped_step) z), '{}'::jsonb));
end;
$$;
revoke execute on function public.admin_new_user_guide_overview() from public, anon;
grant execute on function public.admin_new_user_guide_overview() to authenticated;
