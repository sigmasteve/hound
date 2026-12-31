-- 0539: the welcome wizard offers the yard's featured Global, unticked
-- (Steve, Dec 31 2026: "How can I prioritize the Move challenge as the first
-- one new and existing users see", then "Yes, unticked row in the wizard").
--
-- 0536 keeps year-long Globals out of the wizard's three ticked picks, and a
-- new account's first day hides Try this, so a new person first met the year's
-- challenge on day 2. Now the wizard's Your first games also gets one offer:
-- the first Global Admin has in the yard (Publish → Challenges → In the yard,
-- 0448) that isn't already among the three, shown first and NOT ticked.
-- Nobody is joined to it unless they tick it.
--
-- welcome_pick_globals answers `offer` beside `picks` (an older app ignores
-- it); welcome_join_globals joins the offer only when it's in p_keep, and
-- notes what was offered and kept in welcome_offers (never global_auto_joins,
-- since nothing was picked for them). Admin's New users in Global challenges
-- card counts it (admin_new_user_guide_overview's offer_*).
--
-- Run once in the SQL Editor, then publish the app update.

create table if not exists public.welcome_offers (
  user_id uuid not null references public.profiles (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  kept boolean not null,
  joined boolean not null,
  at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);
alter table public.welcome_offers enable row level security;
revoke all on public.welcome_offers from anon, authenticated;

-- The one Global the wizard offers this person: featured in the yard, not
-- ended, open to join, starting within 3 days, not joined, for their country,
-- and not one of the three ticked picks.
create or replace function public.welcome_offer_global(p_user uuid)
returns setof public.challenges
language sql
stable
security definer set search_path = public
as $$
  select x.* from public.challenges x
  where x.is_global and x.yard_on and not coalesce(x.community, false)
    and now() < x.ends_at
    and x.starts_at <= now() + interval '3 days'
    and (x.join_closes_at is null or now() < x.join_closes_at)
    and not exists (select 1 from public.challenge_participants cp where cp.challenge_id = x.id and cp.user_id = p_user)
    and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    and x.id not in (select c.id from public.auto_join_candidates(p_user) c limit 3)
  order by x.yard_order, x.starts_at
  limit 1
$$;
revoke execute on function public.welcome_offer_global(uuid) from public, anon, authenticated;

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
    return jsonb_build_object('picks', '[]'::jsonb, 'more', 0, 'offer', null);
  end if;
  return (
    with c as (select x.*, row_number() over () as n from public.auto_join_candidates(caller) x)
    select jsonb_build_object(
      'picks', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'kind', c.kind, 'starts_at', c.starts_at, 'ends_at', c.ends_at) order by c.n)
                         from c where c.n <= 3), '[]'::jsonb),
      'more', (select count(*) from c where c.n > 3),
      'offer', (select jsonb_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'starts_at', o.starts_at, 'ends_at', o.ends_at,
                                          'extended', coalesce(o.extended, false),
                                          -- A Move points year: the row says the smallest goal as
                                          -- time a day, and the goal they'd start on.
                                          'points', coalesce(o.extended, false) and public.extended_points(o),
                                          'goal', case when coalesce(o.extended, false) then public.extended_goal(o) end)
                from public.welcome_offer_global(caller) o)));
end;
$$;
revoke execute on function public.welcome_pick_globals() from public, anon;
grant execute on function public.welcome_pick_globals() to authenticated;

create or replace function public.welcome_join_globals(p_keep uuid[])
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  p public.profiles%rowtype;
  c record;
  o public.challenges%rowtype;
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
  -- The offer first: read before the picks are joined, so it's the one shown.
  select * into o from public.welcome_offer_global(caller);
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
  if o.id is not null and not coalesce(p.is_test, false) then
    ok := false;
    if o.id = any(coalesce(p_keep, '{}'::uuid[])) then
      begin
        insert into public.challenge_participants (challenge_id, user_id) values (o.id, caller)
          on conflict (challenge_id, user_id) do nothing;
        ok := true;
        n := n + 1;
      exception when others then
        null;
      end;
    end if;
    insert into public.welcome_offers (user_id, challenge_id, kept, joined)
      values (caller, o.id, o.id = any(coalesce(p_keep, '{}'::uuid[])), ok)
      on conflict (user_id, challenge_id) do update set kept = excluded.kept, joined = excluded.joined;
  end if;
  return n;
end;
$$;
revoke execute on function public.welcome_join_globals(uuid[]) from public, anon;
grant execute on function public.welcome_join_globals(uuid[]) to authenticated;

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
    -- 0539: the yard's featured Global, offered unticked.
    'offer_7d', coalesce((
      select jsonb_agg(jsonb_build_object('name', z.name, 'offered', z.offered, 'joined', z.joined) order by z.offered desc)
      from (select c.name, count(*) as offered, count(*) filter (where o.joined) as joined
            from public.welcome_offers o join public.challenges c on c.id = o.challenge_id
            where o.at >= since group by c.id, c.name) z), '[]'::jsonb),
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
