-- Opening Hound Legends from Hound (Steve, Dec 2026: "For users who have
-- installed Legends, we need a way to track that ... an icon on the Today
-- screen (yard view) to open up Hound Legends. As well as a place from the
-- Kennel"; he picked a signpost in the yard and a tile in the Kennel's games
-- row).
--
-- Who has it: game.players (0486), written by hg_hello whenever the game opens
-- signed in, with the phone kind in its version since 0508. my_hound_game() is
-- the caller's own row, so the app shows the yard's signpost only to people who
-- play on this kind of phone. A phone can't ask whether the game is installed
-- without a new native build, so a tap that finds no game is noted ('missing')
-- and the app hides the signpost on that phone until the game says hello again.
--
-- Counts for Admin → Hound Game → Opening Legends from Hound.

create or replace function public.my_hound_game()
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object(
       'played', true,
       'last_at', g.last_at,
       'phone', public.hg_version_phone(g.version))
     from game.players g where g.user_id = auth.uid()),
    jsonb_build_object('played', false, 'last_at', null, 'phone', null));
$$;
revoke execute on function public.my_hound_game() from public, anon;
grant execute on function public.my_hound_game() to authenticated;

create table if not exists game.legends_opens (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  place text not null check (place in ('yard', 'kennel', 'sheet')),
  what text not null check (what in ('seen', 'tap', 'game', 'download', 'site', 'missing', 'story')),
  n int not null default 1,
  primary key (user_id, day, place, what)
);
alter table game.legends_opens enable row level security;

-- place: the yard's signpost, the Kennel's tile, or the sheet a Kennel tap
-- opens for someone without the game. what: seen (once a day), tap, where the
-- tap went (game, download, site; missing: a player's tap found no game), and
-- story (the sheet's "See the story").
create or replace function public.note_legends(p_place text, p_what text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_place not in ('yard', 'kennel', 'sheet')
     or p_what not in ('seen', 'tap', 'game', 'download', 'site', 'missing', 'story') then
    return;
  end if;
  insert into game.legends_opens as o (user_id, day, place, what)
    values (me, (now() at time zone 'utc')::date, p_place, p_what)
  on conflict (user_id, day, place, what) do update
    set n = case when p_what = 'seen' then o.n else o.n + 1 end;
end;
$$;
revoke execute on function public.note_legends(text, text) from public, anon;
grant execute on function public.note_legends(text, text) to authenticated;

create or replace function public.admin_hg_legends_opens_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  since date := (now() at time zone 'utc')::date - 29;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    -- Who the yard's signpost is for: played in the last 30 days on a phone
    -- Hound knows the kind of.
    'players_30d', (select count(*) from game.players g
                    where g.last_at > now() - interval '30 days'
                      and public.hg_version_phone(g.version) is not null
                      and not public.is_test_account(g.user_id)),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('place', place, 'what', what, 'people', people, 'n', n,
                                          'week_people', week_people) order by place, what)
      from (
        select o.place, o.what, count(distinct o.user_id) as people, sum(o.n) as n,
               count(distinct o.user_id) filter (where o.day > (now() at time zone 'utc')::date - 7) as week_people
        from game.legends_opens o
        where o.day >= since and not public.is_test_account(o.user_id)
        group by o.place, o.what
      ) t), '[]'::jsonb),
    -- Someone without the game who went on to open it signed in within a week
    -- of a Kennel tap: the tile bringing people in.
    'came_in', (select count(distinct o.user_id) from game.legends_opens o
                join game.players g on g.user_id = o.user_id
                where o.place in ('kennel', 'sheet') and o.what in ('download', 'site', 'story')
                  and o.day >= since and not public.is_test_account(o.user_id)
                  and g.first_at::date between o.day and o.day + 7));
end;
$$;
revoke execute on function public.admin_hg_legends_opens_overview() from public, anon;
grant execute on function public.admin_hg_legends_opens_overview() to authenticated;

-- Rollback:
-- drop function public.admin_hg_legends_opens_overview();
-- drop function public.note_legends(text, text);
-- drop table game.legends_opens;
-- drop function public.my_hound_game();
