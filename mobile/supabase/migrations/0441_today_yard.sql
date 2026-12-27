-- 0441: Today as your hound's yard (Steve, Dec 2026: "I want to add the Hound's
-- yard with each category there ... we need to have a switch at the top of
-- customize today to Go back to the original view"; "Opt-in first with a guided
-- tour ... We need an admin flag to enable this so when I push the update it
-- doesn't just show automatically. I want to be able to test the features myself
-- first in production"; "Only 3D phones get this"; the "Today as your hound's
-- yard" row of the design canvas, Yard1-4).
--
-- Today can be drawn two ways: Classic (the sections, as before) or the yard
-- (a 3D scene with Your day over the sky and the rest as things in the yard).
-- Everyone starts on Classic. Two Admin switches (Steve, Dec 2026: "a switch
-- for turning on the opt-in tour, and also a switch for just having it in
-- customize today. I want to have non-admins try it out before a tour show it
-- on next-open"): In Customize Today lets everyone on a 3D build pick it there;
-- The tour offers it once, on the next open (and opens Customize Today's choice
-- too). With both off only admins and test accounts can pick it.
--
--   today_yard_config   the two switches: in Customize Today, the tour
--   today_view          each person's pick, and their answer to the tour
--   today_yard_events   counts for Admin (the tour, taps on things, the action)

create table if not exists public.today_yard_config (
  id boolean primary key default true check (id),
  customize boolean not null default false,
  tour boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.today_yard_config (id) values (true) on conflict do nothing;
alter table public.today_yard_config enable row level security;
revoke all on public.today_yard_config from anon, authenticated;

create table if not exists public.today_view (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  view text not null default 'classic' check (view in ('classic', 'yard')),
  -- The tour: when it was shown and what they said ('yes', 'no').
  tour_at timestamptz,
  tour_answer text check (tour_answer in ('yes', 'no')),
  first_yard_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.today_view enable row level security;
revoke all on public.today_view from anon, authenticated;

create table if not exists public.today_yard_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  what text not null,
  n int not null default 1,
  primary key (user_id, day, what)
);
alter table public.today_yard_events enable row level security;
revoke all on public.today_yard_events from anon, authenticated;

-- Whether this person may pick the yard: either of Admin's switches, or an
-- admin or a test account trying it first.
create or replace function public.today_yard_open_for(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce((select customize or tour from public.today_yard_config), false)
      or coalesce((select p.is_admin or coalesce(p.is_test, false) from public.profiles p where p.id = p_user), false);
$$;
revoke execute on function public.today_yard_open_for(uuid) from public, anon, authenticated;

-- What Today draws for the caller, and whether to offer the tour.
create or replace function public.my_today_view()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  v public.today_view;
  open boolean;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  select * into v from public.today_view where user_id = caller;
  open := public.today_yard_open_for(caller);
  return jsonb_build_object(
    -- A yard picked before the switch went off (or by an admin since demoted)
    -- falls back to Classic.
    'view', case when open and v.view = 'yard' then 'yard' else 'classic' end,
    'can_pick', open,
    -- The tour, once, only while Admin's tour switch is on.
    'tour', coalesce((select tour from public.today_yard_config), false) and v.tour_at is null
  );
end;
$$;
revoke execute on function public.my_today_view() from public, anon;
grant execute on function public.my_today_view() to authenticated;

-- Pick a view (Customize Today, or the tour's answer: p_tour 'yes' / 'no').
create or replace function public.set_today_view(p_view text, p_tour text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
  was text;
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_view not in ('classic', 'yard') then
    raise exception 'Pick the yard or Classic.';
  end if;
  if p_view = 'yard' and not public.today_yard_open_for(caller) then
    raise exception 'The yard isn''t open yet.';
  end if;
  if p_tour is not null and p_tour not in ('yes', 'no') then
    raise exception 'Unknown answer.';
  end if;
  select view into was from public.today_view where user_id = caller;
  insert into public.today_view (user_id, view, tour_at, tour_answer, first_yard_at)
    values (caller, p_view, case when p_tour is not null then now() end, p_tour, case when p_view = 'yard' then now() end)
    on conflict (user_id) do update set
      view = excluded.view,
      tour_at = coalesce(public.today_view.tour_at, excluded.tour_at),
      tour_answer = coalesce(excluded.tour_answer, public.today_view.tour_answer),
      first_yard_at = coalesce(public.today_view.first_yard_at, excluded.first_yard_at),
      updated_at = now();
  if p_tour is null and coalesce(was, 'classic') <> p_view then
    perform public.note_today_yard('switch_' || p_view);
  end if;
  return public.my_today_view();
end;
$$;
revoke execute on function public.set_today_view(text, text) from public, anon;
grant execute on function public.set_today_view(text, text) to authenticated;

-- Counts for Admin: the tour ('tour_shown', 'tour_yes', 'tour_no'), a tap on a
-- thing in the yard ('tap_day', 'tap_games', 'tap_hound', 'tap_board', ...),
-- the action under the yard ('action'), opens of the yard ('open').
create or replace function public.note_today_yard(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null or p_what is null or p_what !~ '^[a-z_]{1,32}$' then
    return;
  end if;
  insert into public.today_yard_events (user_id, day, what)
    values (caller, (now() at time zone 'UTC')::date, p_what)
    on conflict (user_id, day, what) do update set n = public.today_yard_events.n + 1;
end;
$$;
revoke execute on function public.note_today_yard(text) from public, anon;
grant execute on function public.note_today_yard(text) to authenticated;

create or replace function public.admin_set_today_yard(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.today_yard_config set
    customize = coalesce((p->>'customize')::boolean, customize),
    tour = coalesce((p->>'tour')::boolean, tour),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.today_yard_config c);
end;
$$;
revoke execute on function public.admin_set_today_yard(jsonb) from public, anon;
grant execute on function public.admin_set_today_yard(jsonb) to authenticated;

-- Admin → Overview → Status → Today's yard.
create or replace function public.admin_today_yard_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := (now() at time zone 'UTC')::date - 7;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'customize', (select customize from public.today_yard_config),
    'tour_on', (select tour from public.today_yard_config),
    'on_yard', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                 where v.view = 'yard' and not coalesce(p.is_test, false)),
    'tried', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
               where v.first_yard_at is not null and not coalesce(p.is_test, false)),
    'back_to_classic', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                         where v.first_yard_at is not null and v.view = 'classic' and not coalesce(p.is_test, false)),
    'tour', jsonb_build_object(
      'shown', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
                 where v.tour_at is not null and not coalesce(p.is_test, false)),
      'yes', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
               where v.tour_answer = 'yes' and not coalesce(p.is_test, false)),
      'no', (select count(*) from public.today_view v join public.profiles p on p.id = v.user_id
              where v.tour_answer = 'no' and not coalesce(p.is_test, false))
    ),
    -- This week: what people did in the yard, people and times.
    'week', coalesce((
      select jsonb_object_agg(what, jsonb_build_object('people', people, 'n', n))
      from (
        select e.what, count(distinct e.user_id) as people, sum(e.n) as n
        from public.today_yard_events e join public.profiles p on p.id = e.user_id
        where e.day >= since and not coalesce(p.is_test, false)
        group by e.what
      ) w
    ), '{}'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_today_yard_overview() from public, anon;
grant execute on function public.admin_today_yard_overview() to authenticated;
