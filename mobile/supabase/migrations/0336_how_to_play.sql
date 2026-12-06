-- Hound: "How to play" cards (Steve's sister, Dec 2026: "it would be good
-- to describe how to play for some of the games"). The card shows on a
-- game's screen until it's closed; the phone keeps that against the
-- guide's version (components/HowToPlay.tsx). This counts, for Admin, who
-- saw it, closed it and opened it again, per game: Fetch Trail first, and
-- every new interactive game after it.
--
-- Run this once, after 0335, in the SQL Editor.

create table if not exists public.howto_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game text not null check (char_length(game) between 1 and 40),
  action text not null check (action in ('shown', 'closed', 'reopened')),
  version integer not null default 1,
  at timestamptz not null default now()
);
create index if not exists howto_events_game on public.howto_events (game, at desc);
alter table public.howto_events enable row level security;
revoke all on public.howto_events from anon, authenticated;

create or replace function public.note_howto(p_game text, p_action text, p_version int default 1)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_game is null or char_length(p_game) not between 1 and 40
     or p_action not in ('shown', 'closed', 'reopened') then
    return;
  end if;
  insert into public.howto_events (user_id, game, action, version)
    values (auth.uid(), p_game, p_action, coalesce(p_version, 1));
end;
$$;
revoke execute on function public.note_howto(text, text, int) from public, anon;
grant execute on function public.note_howto(text, text, int) to authenticated;

-- Per game: people who saw it, closed it, opened it again (and how often),
-- and saw it this week.
create or replace function public.admin_howto_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return coalesce((
    select jsonb_object_agg(z.game, jsonb_build_object(
        'shown', z.shown, 'closed', z.closed, 'reopened', z.reopened, 'reopens', z.reopens, 'shown_7d', z.shown_7d))
    from (
      select e.game,
        count(distinct e.user_id) filter (where e.action = 'shown') as shown,
        count(distinct e.user_id) filter (where e.action = 'closed') as closed,
        count(distinct e.user_id) filter (where e.action = 'reopened') as reopened,
        count(*) filter (where e.action = 'reopened') as reopens,
        count(distinct e.user_id) filter (where e.action = 'shown' and e.at > now() - interval '7 days') as shown_7d
      from public.howto_events e
      where not public.is_test_account(e.user_id)
      group by e.game) z), '{}'::jsonb);
end;
$$;
revoke execute on function public.admin_howto_overview() from public, anon;
grant execute on function public.admin_howto_overview() to authenticated;
