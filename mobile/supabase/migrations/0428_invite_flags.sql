-- 0428: invites you can't miss (Steve, Dec 2026: "When inviting to a
-- challenge, where should the user see the option to join. It should be
-- something on the Today/Home screen, the Games tab should also highlight with
-- a flag that something is now joinable and if it's in a club, the club should
-- have a flag"; "It looks like 'Needs you' get embedded or hidden under 'Your
-- games' ... folks may not open that up"; Inv1-Inv5 on the design canvas).
--
-- The phone shows them (Today's Needs you card, the Games tab's count and its
-- Invited card, the games to join on Together → Clubs, NEW on the club's page)
-- from what it already reads: challenge_invites and club_waiting (0252). This
-- keeps, for Admin, where people saw them and what they did there.
--
--   invite_flag_taps                   a person's day: place, action, how many.
--   note_invite_flag(place, action)    the phone.
--   admin_invite_flags_overview()      Admin → Overview → Status → Invites and joining.

create table if not exists public.invite_flag_taps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  place text not null,
  action text not null,
  n int not null default 1,
  primary key (user_id, day, place, action)
);
alter table public.invite_flag_taps enable row level security;

create or replace function public.note_invite_flag(p_place text, p_action text)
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
  if p_place is null or p_place not in ('today', 'games', 'club_card', 'club_page')
     or p_action is null or p_action not in ('seen', 'join', 'decline', 'not_now', 'badge') then
    return;
  end if;
  select (now() at time zone coalesce(nullif(p.time_zone, ''), 'UTC'))::date into today
    from public.profiles p where p.id = caller;
  insert into public.invite_flag_taps (user_id, day, place, action, n)
    values (caller, coalesce(today, (now() at time zone 'UTC')::date), p_place, p_action, 1)
    on conflict (user_id, day, place, action) do update set n = public.invite_flag_taps.n + 1;
end;
$$;
revoke execute on function public.note_invite_flag(text, text) from public, anon;
grant execute on function public.note_invite_flag(text, text) to authenticated;

create or replace function public.admin_invite_flags_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := (now() - interval '30 days')::date;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    -- Waiting now: invites to a challenge that hasn't ended.
    'invites_waiting', (
      select count(*) from public.challenge_invites i
      join public.challenges c on c.id = i.challenge_id
      where c.ends_at > now() and not public.is_test_account(i.invitee_id)),
    'people_invited', (
      select count(distinct i.invitee_id) from public.challenge_invites i
      join public.challenges c on c.id = i.challenge_id
      where c.ends_at > now() and not public.is_test_account(i.invitee_id)),
    -- Unanswered: still waiting two days after it was sent.
    'invites_unanswered', (
      select count(*) from public.challenge_invites i
      join public.challenges c on c.id = i.challenge_id
      where c.ends_at > now() and i.created_at < now() - interval '2 days'
        and not public.is_test_account(i.invitee_id)),
    -- Members with a club game they could join (club_waiting).
    'people_club_games', (
      select count(*) from (
        select distinct m.user_id from public.club_members m
        where not public.is_test_account(m.user_id)) u
      where jsonb_array_length(public.club_waiting_for(u.user_id)) > 0),
    -- The last 30 days, by place: people who saw it, joins, declines.
    'by_place', coalesce((
      select jsonb_object_agg(x.place, jsonb_build_object(
        'seen_people', x.seen_people, 'joins', x.joins, 'join_people', x.join_people,
        'declines', x.declines, 'not_now', x.not_now))
      from (
        select t.place,
               count(distinct t.user_id) filter (where t.action = 'seen') as seen_people,
               coalesce(sum(t.n) filter (where t.action = 'join'), 0) as joins,
               count(distinct t.user_id) filter (where t.action = 'join') as join_people,
               coalesce(sum(t.n) filter (where t.action = 'decline'), 0) as declines,
               coalesce(sum(t.n) filter (where t.action = 'not_now'), 0) as not_now
        from public.invite_flag_taps t
        where t.day >= since and not public.is_test_account(t.user_id)
        group by t.place) x), '{}'::jsonb),
    -- The Games tab's count tapped (Games opened while it showed).
    'badge_taps', (
      select coalesce(sum(t.n), 0) from public.invite_flag_taps t
      where t.day >= since and t.place = 'games' and t.action = 'badge' and not public.is_test_account(t.user_id)),
    'badge_people', (
      select count(distinct t.user_id) from public.invite_flag_taps t
      where t.day >= since and t.place = 'games' and t.action = 'badge' and not public.is_test_account(t.user_id)));
end;
$$;
revoke execute on function public.admin_invite_flags_overview() from public, anon;
grant execute on function public.admin_invite_flags_overview() to authenticated;
