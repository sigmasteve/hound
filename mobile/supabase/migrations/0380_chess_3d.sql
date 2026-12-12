-- Hound: Hound Chess in 3D (Steve, Dec 2026: "Can we make Chess more 3D as
-- well"; "ability to switch between Hound and Marble, build 3D Chess"). The
-- board in 3D on a 1.3.0 build, with Hound or Marble pieces; each phone keeps
-- its own choice, and notes it here for Admin's numbers:
--
--   chess_views            a person's latest view (2D or 3D) and set, and
--                          how many times they've opened the board
--   note_chess_view(view, set)   on opening the board and on a switch
--   admin_chess_view_overview()  who plays in 3D, who in 2D, Hound or
--                          Marble, switches this week (test accounts left
--                          out)
--
-- Only the picture: the server still decides every move (chess_legal).
--
-- Run this once, after 0379, in the SQL Editor.

create table if not exists public.chess_views (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  view text not null check (view in ('2d', '3d')),
  piece_set text not null check (piece_set in ('hound', 'marble')),
  opens integer not null default 0,
  switches integer not null default 0,
  first_3d timestamptz,
  first_marble timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.chess_views enable row level security;
revoke all on public.chess_views from anon, authenticated;

-- p_opened: the board was opened (counts an open); else a switch.
create or replace function public.note_chess_view(p_view text, p_set text, p_opened boolean default true)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_view not in ('2d', '3d') or p_set not in ('hound', 'marble') then
    return;
  end if;
  insert into public.chess_views as c (user_id, view, piece_set, opens, switches, first_3d, first_marble)
    values (me, p_view, p_set, case when p_opened then 1 else 0 end, case when p_opened then 0 else 1 end,
            case when p_view = '3d' then now() end, case when p_set = 'marble' and p_view = '3d' then now() end)
  on conflict (user_id) do update set
    view = excluded.view,
    piece_set = excluded.piece_set,
    opens = c.opens + case when p_opened then 1 else 0 end,
    switches = c.switches + case when p_opened then 0 else 1 end,
    first_3d = coalesce(c.first_3d, excluded.first_3d),
    first_marble = coalesce(c.first_marble, excluded.first_marble),
    updated_at = now();
end;
$$;
revoke execute on function public.note_chess_view(text, text, boolean) from public, anon;
grant execute on function public.note_chess_view(text, text, boolean) to authenticated;

create or replace function public.admin_chess_view_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  return (
    with v as (select * from public.chess_views c where not public.is_test_account(c.user_id))
    select jsonb_build_object(
      'people', (select count(*) from v),
      'tried_3d', (select count(*) from v where first_3d is not null),
      'now_3d', (select count(*) from v where view = '3d'),
      'now_2d', (select count(*) from v where view = '2d'),
      'hound', (select count(*) from v where view = '3d' and piece_set = 'hound'),
      'marble', (select count(*) from v where view = '3d' and piece_set = 'marble'),
      'tried_marble', (select count(*) from v where first_marble is not null),
      'opens', coalesce((select sum(opens) from v), 0),
      'active_week', (select count(*) from v where updated_at > now() - interval '7 days')
    )
  );
end;
$$;
revoke execute on function public.admin_chess_view_overview() from public, anon;
grant execute on function public.admin_chess_view_overview() to authenticated;
