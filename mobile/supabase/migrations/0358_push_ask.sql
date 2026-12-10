-- Hound: asking for notifications at a good moment (Steve, Dec 2026: 64 of
-- 195 people had never been asked, 11 had said no; "build the push ask").
-- Until now the only asks were the welcome wizard's page and a card at the
-- bottom of Today, offered twice. The app now also asks right after
-- something that a push would follow up on: a Fetch Trail run, joining a
-- challenge, finishing Play your turns. The phone decides when (once per
-- place, a day apart at least, never once the phone has answered); this
-- counts what happened for Admin:
--
--   push_asks                 one row a person and place: shown, Turn on
--                             tapped, what the phone said, Not now.
--   note_push_ask(place, what)  'shown', 'yes', 'granted', 'denied', 'later'.
--   admin_push_ask_overview() by place, and who pushes can reach now.
--
-- Run this once, after 0357, in the SQL Editor.

create table if not exists public.push_asks (
  user_id uuid not null references public.profiles(id) on delete cascade,
  place text not null,
  shown int not null default 0,
  yes int not null default 0,
  granted int not null default 0,
  denied int not null default 0,
  later int not null default 0,
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, place)
);

alter table public.push_asks enable row level security;
-- No policies: only the functions below read or write it.

create or replace function public.note_push_ask(p_place text, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_place is null or p_place not in ('today', 'wizard', 'fetch_trail', 'joined', 'turns', 'settings') then
    return;
  end if;
  if p_what is null or p_what not in ('shown', 'yes', 'granted', 'denied', 'later') then
    return;
  end if;
  insert into public.push_asks as a (user_id, place, shown, yes, granted, denied, later)
  values (caller, p_place,
    (p_what = 'shown')::int, (p_what = 'yes')::int, (p_what = 'granted')::int,
    (p_what = 'denied')::int, (p_what = 'later')::int)
  on conflict (user_id, place) do update set
    shown = a.shown + excluded.shown,
    yes = a.yes + excluded.yes,
    granted = a.granted + excluded.granted,
    denied = a.denied + excluded.denied,
    later = a.later + excluded.later,
    last_at = now();
end;
$$;

revoke execute on function public.note_push_ask(text, text) from public, anon;
grant execute on function public.note_push_ask(text, text) to authenticated;

create or replace function public.admin_push_ask_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_places jsonb;
  v_reach jsonb;
  v_week jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Only admins can do that.';
  end if;

  -- Each place: the people shown it, who tapped Turn on, what the phone
  -- said, and Not now (people, not taps).
  select coalesce(jsonb_agg(jsonb_build_object(
      'place', place, 'shown', shown, 'yes', yes, 'granted', granted,
      'denied', denied, 'later', later, 'shown_7d', shown_7d) order by shown desc), '[]'::jsonb)
    into v_places
  from (
    select a.place,
      count(*) filter (where a.shown > 0) shown,
      count(*) filter (where a.yes > 0) yes,
      count(*) filter (where a.granted > 0) granted,
      count(*) filter (where a.denied > 0) denied,
      count(*) filter (where a.later > 0) later,
      count(*) filter (where a.shown > 0 and a.last_at > now() - interval '7 days') shown_7d
    from public.push_asks a
    where not public.is_test_account(a.user_id)
    group by a.place
  ) x;

  -- Who a push can reach now (0081's push_permission, and a registered phone).
  select jsonb_build_object(
      'people', count(*),
      'reachable', count(*) filter (where has_token),
      'allowed_no_phone', count(*) filter (where not has_token and push_permission = 'granted'),
      'not_asked', count(*) filter (where not has_token and push_permission = 'undetermined'),
      'denied', count(*) filter (where not has_token and push_permission = 'denied'),
      'unknown', count(*) filter (where not has_token and push_permission is null))
    into v_reach
  from (
    select p.push_permission,
      exists (select 1 from public.device_push_tokens t where t.user_id = p.id) has_token
    from public.profiles p
    where not coalesce(p.is_test, false)
  ) r;

  -- This week, across places: asked, and how many said yes on the phone.
  select jsonb_build_object(
      'asked', count(distinct a.user_id),
      'granted', count(distinct a.user_id) filter (where a.granted > 0))
    into v_week
  from public.push_asks a
  where a.last_at > now() - interval '7 days' and a.shown > 0
    and not public.is_test_account(a.user_id);

  return jsonb_build_object('places', v_places, 'reach', v_reach, 'week', v_week);
end;
$$;

revoke execute on function public.admin_push_ask_overview() from public, anon;
grant execute on function public.admin_push_ask_overview() to authenticated;
