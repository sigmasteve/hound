-- 0407: the Clubs tab with many clubs (Steve, Dec 2026: "make the club tab
-- scrollable or collapsible or something to make it easier to identify and
-- scroll through"; he picked D of the "Clubs tab with many clubs" row on
-- claude.ai/artifact/1W66rA2yLuZSamTVXSJRqY: "Build the pinned up front
-- layout ... See all should open B format. Walking/Hiking/Cycling can share
-- one group. Something new should always highlight if nothing is pinned").
--
-- - Pins: up to 3 clubs pinned as big cards at the top of the tab, each
--   person's own (club_pins). Leaving a club drops its pin.
-- - my_clubs_tab: your clubs with what's going on in each (the games you're
--   playing there, its race group, who's fasting now) and whether it's
--   pinned, plus the public clubs made since you last looked.
-- - New public clubs flag the Clubs tab (Steve: "the Clubs tabs stay flagged
--   when there's a new public Club created"): clubs_badge counts the public
--   clubs made since you last opened the tab (profiles.clubs_seen_at), not
--   yours, not a test account's; mark_clubs_seen clears it. A challenge
--   started in or posted to one of your clubs already counts (club_row's new).
-- - note_clubs_tab and admin_clubs_tab_overview: Admin → Overview → Fitness →
--   Clubs tab.
--
-- Run this once, after 0406, in the SQL Editor.

create table if not exists public.club_pins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  club_id uuid not null references public.clubs (id) on delete cascade,
  pinned_at timestamptz not null default now(),
  primary key (user_id, club_id)
);
alter table public.club_pins enable row level security;

-- Leaving a club (or being removed) drops its pin.
create or replace function public.club_pins_on_leave()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.club_pins p where p.user_id = old.user_id and p.club_id = old.club_id;
  return old;
end;
$$;
revoke execute on function public.club_pins_on_leave() from public, anon, authenticated;
drop trigger if exists club_pins_on_leave on public.club_members;
create trigger club_pins_on_leave after delete on public.club_members
  for each row execute function public.club_pins_on_leave();

-- When each person last opened the Clubs tab: public clubs made after it are new.
alter table public.profiles add column if not exists clubs_seen_at timestamptz;
alter table public.profiles alter column clubs_seen_at set default now();
update public.profiles set clubs_seen_at = now() where clubs_seen_at is null;

create table if not exists public.clubs_tab_events (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default current_date,
  what text not null check (what in ('see_all', 'filter', 'search', 'pin', 'unpin', 'open_pinned', 'open_new', 'open_all', 'open_new_club')),
  n int not null default 1,
  primary key (user_id, day, what)
);
alter table public.clubs_tab_events enable row level security;

-- Public clubs made since p_since that p_user isn't in: not their own, not a
-- test account's, not removed.
create or replace function public.clubs_new_public(p_user uuid, p_since timestamptz)
returns setof public.clubs
language sql
stable
security definer set search_path = public
as $$
  select c.* from public.clubs c
  where c.is_public and c.removed_at is null and c.created_at > coalesce(p_since, now())
    and c.created_by is distinct from p_user
    and not exists (select 1 from public.profiles pr where pr.id = c.created_by and pr.is_test)
    and not exists (select 1 from public.club_members m where m.club_id = c.id and m.user_id = p_user);
$$;
revoke execute on function public.clubs_new_public(uuid, timestamptz) from public, anon, authenticated;

-- The Clubs tab: each of your clubs with what's going on, and the new public clubs.
create or replace function public.my_clubs_tab()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  v_seen timestamptz;
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  select pr.clubs_seen_at into v_seen from public.profiles pr where pr.id = me;
  return jsonb_build_object(
    'clubs', coalesce((
      select jsonb_agg(public.club_row(c, me) || jsonb_build_object(
          'pinned_at', (select p.pinned_at from public.club_pins p where p.user_id = me and p.club_id = c.id),
          'race_group', c.race_group,
          'training', (select count(*) from public.race_plans rp where rp.club_id = c.id and rp.status in ('active', 'paused')),
          'fasting_now', case when c.sport = 'fasting' then (
              select count(*) from public.fasts f join public.club_members cm on cm.user_id = f.user_id and cm.club_id = c.id
              join public.fasting_profiles fp on fp.user_id = f.user_id and fp.share and fp.age = 'ok'
              where f.ended_at is null) else 0 end,
          -- The club's games you're playing now, newest first.
          'playing', coalesce((
            select jsonb_agg(jsonb_build_object('id', g.id, 'kind', g.kind, 'name', g.name) order by g.created_at desc)
            from public.challenges g
            where (g.club_id = c.id or exists (select 1 from public.club_posts cp where cp.club_id = c.id and cp.challenge_id = g.id))
              and now() < g.ends_at and g.score_settled_at is null
              and exists (select 1 from public.challenge_participants x where x.challenge_id = g.id and x.user_id = me)
          ), '[]'::jsonb))
        order by m.joined_at)
      from public.club_members m join public.clubs c on c.id = m.club_id
      where m.user_id = me and c.removed_at is null
    ), '[]'::jsonb),
    'new_clubs', coalesce((
      select jsonb_agg(public.club_row(n, me) order by n.created_at desc)
      from (select * from public.clubs_new_public(me, v_seen) order by created_at desc limit 5) n
    ), '[]'::jsonb),
    'new_clubs_count', (select count(*) from public.clubs_new_public(me, v_seen))
  );
end;
$$;
revoke execute on function public.my_clubs_tab() from public, anon;
grant execute on function public.my_clubs_tab() to authenticated;

-- Pin (up to 3) or unpin one of your clubs. Returns how many are pinned.
create or replace function public.pin_club(p_club uuid, p_on boolean)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_on then
    if not exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = me) then
      raise exception 'Join the club first.';
    end if;
    if not exists (select 1 from public.club_pins p where p.user_id = me and p.club_id = p_club)
       and (select count(*) from public.club_pins p where p.user_id = me) >= 3 then
      raise exception 'You can pin 3 clubs. Unpin one first.';
    end if;
    insert into public.club_pins (user_id, club_id) values (me, p_club) on conflict do nothing;
  else
    delete from public.club_pins p where p.user_id = me and p.club_id = p_club;
  end if;
  return (select count(*) from public.club_pins p where p.user_id = me)::int;
end;
$$;
revoke execute on function public.pin_club(uuid, boolean) from public, anon;
grant execute on function public.pin_club(uuid, boolean) to authenticated;

-- Opening the Clubs tab: the new public clubs are seen.
create or replace function public.mark_clubs_seen()
returns void
language sql
security definer set search_path = public
as $$
  update public.profiles set clubs_seen_at = now() where id = auth.uid();
$$;
revoke execute on function public.mark_clubs_seen() from public, anon;
grant execute on function public.mark_clubs_seen() to authenticated;

-- The Clubs tab's badge (0306's), with the new public clubs.
create or replace function public.clubs_badge()
returns int
language sql
stable
security definer set search_path = public
as $$
  select (
    coalesce((
      select sum((public.club_row(c, auth.uid())->>'new')::int)
      from public.club_members m join public.clubs c on c.id = m.club_id
      where m.user_id = auth.uid() and c.removed_at is null and not m.muted
    ), 0)
    + (select count(*) from public.club_invites i join public.clubs c on c.id = i.club_id
       where i.user_id = auth.uid() and i.status = 'pending' and c.removed_at is null)
    + public.community_new_count(auth.uid())
    + (select count(*) from public.clubs_new_public(auth.uid(), (select pr.clubs_seen_at from public.profiles pr where pr.id = auth.uid())))
  )::int;
$$;
revoke execute on function public.clubs_badge() from public, anon;
grant execute on function public.clubs_badge() to authenticated;

create or replace function public.note_clubs_tab(p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null or p_what not in ('see_all', 'filter', 'search', 'pin', 'unpin', 'open_pinned', 'open_new', 'open_all', 'open_new_club') then
    return;
  end if;
  insert into public.clubs_tab_events (user_id, what) values (auth.uid(), p_what)
  on conflict (user_id, day, what) do update set n = public.clubs_tab_events.n + 1;
end;
$$;
revoke execute on function public.note_clubs_tab(text) from public, anon;
grant execute on function public.note_clubs_tab(text) to authenticated;

-- Admin → Overview → Fitness → Clubs tab: who pins, what they pin, and how
-- the tab is used (the last 30 days), test accounts left out.
create or replace function public.admin_clubs_tab_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'pinners', (select count(distinct p.user_id) from public.club_pins p join public.profiles pr on pr.id = p.user_id where not pr.is_test),
    'pins', (select count(*) from public.club_pins p join public.profiles pr on pr.id = p.user_id where not pr.is_test),
    'many', (select count(*) from (select m.user_id from public.club_members m join public.profiles pr on pr.id = m.user_id
              where not pr.is_test group by m.user_id having count(*) > 4) x),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('name', t.name, 'pins', t.pins) order by t.pins desc, t.name)
      from (select c.name, count(*) as pins from public.club_pins p join public.clubs c on c.id = p.club_id
            join public.profiles pr on pr.id = p.user_id where not pr.is_test
            group by c.id, c.name order by count(*) desc, c.name limit 5) t
    ), '[]'::jsonb),
    'new_public_7d', (select count(*) from public.clubs c left join public.profiles pr on pr.id = c.created_by
                      where c.is_public and c.removed_at is null and c.created_at > now() - interval '7 days' and not coalesce(pr.is_test, false)),
    'events', coalesce((
      select jsonb_object_agg(e.what, jsonb_build_object('times', e.times, 'people', e.people))
      from (select ev.what, sum(ev.n)::int as times, count(distinct ev.user_id)::int as people
            from public.clubs_tab_events ev join public.profiles pr on pr.id = ev.user_id
            where not pr.is_test and ev.day > current_date - 30 group by ev.what) e
    ), '{}'::jsonb)
  );
end;
$$;
revoke execute on function public.admin_clubs_tab_overview() from public, anon;
grant execute on function public.admin_clubs_tab_overview() to authenticated;
