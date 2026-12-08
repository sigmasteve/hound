-- 0351: regional, the first batch (Steve, Dec 2026: "build it as drawn";
-- mock-up claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY, the regional row).
-- Country comes from 0350's country_of (the phone's time zone, else its
-- region setting).
--
--   1. A Global for some countries: challenges.audience_countries (null =
--      everyone). Admin sets it (admin_set_challenge_audience) and sees who
--      it reaches (admin_audience_count). Only those people see it in Join
--      (list_global_challenges), Try this and new users' first games
--      (auto_join_candidates), and only they can join (a trigger; admins
--      too). Join's cards say how many are playing in your country.
--   3. Your country on the boards: challenge_country_board (the players in
--      your country, once there are 5) and my_move_rank_country (Move rank
--      among your country, from 5 people).
--   4. Holidays by country: holiday_theme_runs.audience_countries and
--      opt_in ("+ anyone who turns it on"); get_holiday_theme shows a run to
--      its countries and anyone who turned it on (holiday_opt_ins,
--      set_holiday_opt_in, holiday_opt_in_offers for Customize Today).
--   5. Kilometres: profiles.distance_unit, kept by set_distance_unit (the
--      phone formats; everything is still stored in miles).
--   admin_regional_overview()  Admin → Overview → Status → Where people are
--
-- Run this once, after 0350, in the SQL Editor.

-- ── Whose country ──

create or replace function public.country_of_user(p_user uuid)
returns text
language sql
stable
security definer set search_path = public
as $$
  select public.country_of(p.time_zone, p.region) from public.profiles p where p.id = p_user;
$$;
revoke execute on function public.country_of_user(uuid) from public, anon, authenticated;

create or replace function public.my_country()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object('code', c, 'name', (select n.name from public.country_names n where n.code = c))
  from (select public.country_of_user(auth.uid()) as c) x;
$$;
revoke execute on function public.my_country() from public, anon;
grant execute on function public.my_country() to authenticated;

-- ── 1. Globals for some countries ──

alter table public.challenges add column if not exists audience_countries text[]
  check (audience_countries is null or (cardinality(audience_countries) between 1 and 60 and array_to_string(audience_countries, ',') ~ '^[A-Z]{2}(,[A-Z]{2})*$'));

create or replace function public.admin_set_challenge_audience(p_challenge uuid, p_countries text[])
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  cs text[];
begin
  perform public.admin_require();
  if not exists (select 1 from public.challenges c where c.id = p_challenge and c.is_global) then
    raise exception 'Only a Global challenge has an audience.';
  end if;
  select array_agg(distinct upper(trim(x)) order by upper(trim(x))) into cs
    from unnest(coalesce(p_countries, '{}'::text[])) x where upper(trim(x)) ~ '^[A-Z]{2}$';
  update public.challenges set audience_countries = case when cardinality(cs) > 0 then cs end where id = p_challenge;
end;
$$;
revoke execute on function public.admin_set_challenge_audience(uuid, text[]) from public, anon;
grant execute on function public.admin_set_challenge_audience(uuid, text[]) to authenticated;

-- How many people (not test accounts) are in those countries.
create or replace function public.admin_audience_count(p_countries text[])
returns int
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.admin_require();
  return (select count(*) from public.profiles p
          where not public.is_test_account(p.id) and public.country_of(p.time_zone, p.region) = any(coalesce(p_countries, '{}'::text[])));
end;
$$;
revoke execute on function public.admin_audience_count(text[]) from public, anon;
grant execute on function public.admin_audience_count(text[]) to authenticated;

-- Only the countries it's for can join (an admin can, to look after it).
create or replace function public.challenge_audience_guard()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  aud text[];
  mine text;
begin
  select c.audience_countries into aud from public.challenges c where c.id = new.challenge_id;
  if aud is null or coalesce((select p.is_admin from public.profiles p where p.id = new.user_id), false) then
    return new;
  end if;
  mine := public.country_of_user(new.user_id);
  if mine is null or not (mine = any(aud)) then
    raise exception 'This challenge is for people in %.',
      (select string_agg(coalesce(n.name, a), ', ' order by coalesce(n.name, a)) from unnest(aud) a left join public.country_names n on n.code = a);
  end if;
  return new;
end;
$$;
revoke execute on function public.challenge_audience_guard() from public, anon, authenticated;
drop trigger if exists challenge_audience_guard on public.challenge_participants;
create trigger challenge_audience_guard before insert on public.challenge_participants
  for each row execute function public.challenge_audience_guard();

drop function if exists public.list_global_challenges(boolean);
create or replace function public.list_global_challenges(p_include_ended boolean default false)
returns table (
  id uuid,
  name text,
  kind public.challenge_kind,
  duration_days int,
  starts_at timestamptz,
  ends_at timestamptz,
  join_closes_at timestamptz,
  created_at timestamptz,
  daily_goal_steps int,
  distance_goal_unit text,
  distance_goal_mi numeric,
  distance_goal_steps int,
  bingo_card_type text,
  participant_count int,
  joined boolean,
  course_id text,
  distance_source text,
  -- 0351: who it's for (null = everyone), and how many of the players are
  -- in your country.
  audience_countries text[],
  local_count int
)
language sql
stable
security definer
set search_path = public
as $$
  with me as (select public.country_of_user(auth.uid()) as country,
                     coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) as admin)
  select c.id, c.name, c.kind, c.duration_days, c.starts_at, c.ends_at, c.join_closes_at, c.created_at,
    c.daily_goal_steps, c.distance_goal_unit, c.distance_goal_mi, c.distance_goal_steps, c.bingo_card_type,
    (select count(*)::int from public.challenge_participants cp where cp.challenge_id = c.id),
    exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = auth.uid()),
    c.course_id,
    c.distance_source,
    c.audience_countries,
    case when (select country from me) is null then null else
      (select count(*)::int from public.challenge_participants cp join public.profiles p on p.id = cp.user_id
       where cp.challenge_id = c.id and public.country_of(p.time_zone, p.region) = (select country from me)) end
  from public.challenges c
  -- Global ones, and community ones you've featured (0152).
  where (c.is_global or (c.community and c.featured and c.review_state = 'listed' and not c.code_off))
    and auth.uid() is not null
    and (c.ends_at > now() or p_include_ended)
    and (c.audience_countries is null or (select admin from me) or (select country from me) = any(c.audience_countries)
         or exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id and cp.user_id = auth.uid()))
  order by case when p_include_ended then c.created_at end desc, c.starts_at asc
  limit 50;
$$;
revoke execute on function public.list_global_challenges(boolean) from public, anon;
grant execute on function public.list_global_challenges(boolean) to authenticated;

-- 0349's choice, now only Globals for your country (or everyone).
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
      -- 0351: a Global for some countries offers itself only there.
      and (x.audience_countries is null or public.country_of_user(p_user) = any(x.audience_countries))
    order by
      case when x.starts_at <= now() and x.ends_at > now() + interval '2 days' then 0
           when x.starts_at > now() then 1 else 2 end,
      case when x.starts_at <= now() then x.ends_at else x.starts_at end
$$;
revoke execute on function public.auto_join_candidates(uuid) from public, anon, authenticated;

-- ── 3. Your country on the boards ──

-- The players in your country, once there are 5 of them (fewer is no race).
create or replace function public.challenge_country_board(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  mine text := public.country_of_user(auth.uid());
  ids uuid[];
begin
  if auth.uid() is null or mine is null then
    return null;
  end if;
  select array_agg(cp.user_id) into ids
    from public.challenge_participants cp join public.profiles p on p.id = cp.user_id
    where cp.challenge_id = p_challenge and not public.is_test_account(p.id) and public.country_of(p.time_zone, p.region) = mine;
  if coalesce(cardinality(ids), 0) < 5 then
    return null;
  end if;
  return jsonb_build_object('code', mine, 'name', (select n.name from public.country_names n where n.code = mine), 'members', to_jsonb(ids));
end;
$$;
revoke execute on function public.challenge_country_board(uuid) from public, anon;
grant execute on function public.challenge_country_board(uuid) to authenticated;

-- Today's Move rank among your country (steps + Move points, as 0346), from 5 people.
create or replace function public.my_move_rank_country(p_day date default null)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with me as (select public.country_of_user(auth.uid()) as c),
  today as (
    select t.user_id, rank() over (order by t.steps + public.move_points_day(t.user_id, t.day) desc) as rank, count(*) over () as total
    from public.daily_step_totals t join public.profiles p on p.id = t.user_id
    where t.day = public.step_rank_day(p_day) and not public.is_test_account(t.user_id)
      and public.country_of(p.time_zone, p.region) = (select c from me)
  )
  select case when t.total >= 5 then jsonb_build_object('code', (select c from me), 'name', (select n.name from public.country_names n where n.code = (select c from me)),
                                                       'rank', t.rank, 'total', t.total) end
  from today t where t.user_id = auth.uid();
$$;
revoke execute on function public.my_move_rank_country(date) from public, anon;
grant execute on function public.my_move_rank_country(date) to authenticated;

-- ── 4. Holidays by country ──

alter table public.holiday_theme_runs add column if not exists audience_countries text[]
  check (audience_countries is null or (cardinality(audience_countries) between 1 and 60 and array_to_string(audience_countries, ',') ~ '^[A-Z]{2}(,[A-Z]{2})*$'));
alter table public.holiday_theme_runs add column if not exists opt_in boolean not null default false;

create table if not exists public.holiday_opt_ins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  run_id bigint not null references public.holiday_theme_runs (id) on delete cascade,
  at timestamptz not null default now(),
  primary key (user_id, run_id)
);
alter table public.holiday_opt_ins enable row level security;
revoke all on public.holiday_opt_ins from anon, authenticated;

-- The theme on today: one for everyone, one for your country, or one you
-- turned on. A run for your country comes before one for everyone.
create or replace function public.get_holiday_theme(p_day date default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('id', r.id, 'theme', r.theme, 'effects', r.effects, 'starts_on', r.starts_on, 'ends_on', r.ends_on,
                            'audience', r.audience_countries)
  from public.holiday_theme_runs r
  where coalesce(p_day, current_date) between r.starts_on and r.ends_on
    and (r.audience_countries is null
         or public.country_of_user(auth.uid()) = any(r.audience_countries)
         or exists (select 1 from public.holiday_opt_ins o where o.run_id = r.id and o.user_id = auth.uid()))
  order by (r.audience_countries is null), r.starts_on desc, r.id desc
  limit 1;
$$;

-- Themes on now that you could turn on (open to anyone who wants them).
create or replace function public.holiday_opt_in_offers(p_day date default null)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'theme', r.theme, 'ends_on', r.ends_on, 'audience', r.audience_countries,
                                               'on', exists (select 1 from public.holiday_opt_ins o where o.run_id = r.id and o.user_id = auth.uid()))
                            order by r.starts_on), '[]'::jsonb)
  from public.holiday_theme_runs r
  where r.opt_in and r.audience_countries is not null
    and coalesce(p_day, current_date) between r.starts_on and r.ends_on
    and not (coalesce(public.country_of_user(auth.uid()), '') = any(r.audience_countries));
$$;
revoke execute on function public.holiday_opt_in_offers(date) from public, anon;
grant execute on function public.holiday_opt_in_offers(date) to authenticated;

create or replace function public.set_holiday_opt_in(p_run bigint, p_on boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_on then
    if not exists (select 1 from public.holiday_theme_runs r where r.id = p_run and r.opt_in) then
      raise exception 'That theme isn''t open to everyone.';
    end if;
    insert into public.holiday_opt_ins (user_id, run_id) values (auth.uid(), p_run) on conflict do nothing;
  else
    delete from public.holiday_opt_ins where user_id = auth.uid() and run_id = p_run;
  end if;
end;
$$;
revoke execute on function public.set_holiday_opt_in(bigint, boolean) from public, anon;
grant execute on function public.set_holiday_opt_in(bigint, boolean) to authenticated;

create or replace function public.admin_set_holiday_audience(p_id bigint, p_countries text[], p_opt_in boolean default false)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  cs text[];
begin
  perform public.admin_require();
  select array_agg(distinct upper(trim(x)) order by upper(trim(x))) into cs
    from unnest(coalesce(p_countries, '{}'::text[])) x where upper(trim(x)) ~ '^[A-Z]{2}$';
  update public.holiday_theme_runs
    set audience_countries = case when cardinality(cs) > 0 then cs end,
        opt_in = case when cardinality(cs) > 0 then coalesce(p_opt_in, false) else false end
    where id = p_id;
  if not found then
    raise exception 'That run is gone.';
  end if;
end;
$$;
revoke execute on function public.admin_set_holiday_audience(bigint, text[], boolean) from public, anon;
grant execute on function public.admin_set_holiday_audience(bigint, text[], boolean) to authenticated;

-- Each run's audience, and who turned it on, for Admin's holiday card.
create or replace function public.admin_holiday_audiences()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.admin_require();
  return coalesce((select jsonb_object_agg(r.id::text, jsonb_build_object('audience', r.audience_countries, 'opt_in', r.opt_in,
                     'opt_ins', (select count(*) from public.holiday_opt_ins o where o.run_id = r.id)))
                   from public.holiday_theme_runs r), '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_holiday_audiences() from public, anon;
grant execute on function public.admin_holiday_audiences() to authenticated;

-- ── 5. Kilometres ──

alter table public.profiles add column if not exists distance_unit text check (distance_unit is null or distance_unit in ('mi', 'km'));

create or replace function public.set_distance_unit(p_unit text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_unit not in ('mi', 'km') then
    return;
  end if;
  update public.profiles set distance_unit = p_unit where id = auth.uid() and distance_unit is distinct from p_unit;
end;
$$;
revoke execute on function public.set_distance_unit(text) from public, anon;
grant execute on function public.set_distance_unit(text) to authenticated;

-- ── Admin ──

create or replace function public.admin_regional_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.admin_require();
  return jsonb_build_object(
    'km', (select count(*) from public.profiles p where p.distance_unit = 'km' and not public.is_test_account(p.id)),
    'mi', (select count(*) from public.profiles p where p.distance_unit = 'mi' and not public.is_test_account(p.id)),
    'regional_challenges', coalesce((
      select jsonb_agg(jsonb_build_object('name', c.name, 'countries', c.audience_countries, 'ends_at', c.ends_at,
                                          'players', (select count(*) from public.challenge_participants cp where cp.challenge_id = c.id))
                       order by c.ends_at)
      from public.challenges c where c.is_global and c.audience_countries is not null and c.ends_at > now() - interval '7 days'), '[]'::jsonb),
    'holiday_opt_ins', (select count(*) from public.holiday_opt_ins));
end;
$$;
revoke execute on function public.admin_regional_overview() from public, anon;
grant execute on function public.admin_regional_overview() to authenticated;
