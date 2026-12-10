-- Hound: who swings in the 3D golf games (Steve, Dec 2026: "some users want
-- a more human-centric experience potential with the club moving as well -
-- can we modify Putt-putt, Hound Range and Golf to allow a selection"; "if
-- we going to a guy, we should also have a woman with a cap"). The choice is
-- kept on the phone (three/golferPref.ts) and is only the picture; this
-- keeps each person's latest pick and every change, for Admin.
--
--   note_golfer(kind, tone, game)  kind 'hound' | 'man' | 'woman', tone 1-5,
--                                  game 'golf' | 'puttputt' | 'range'.
--   admin_golfer_overview()        who's on each, the tones, where they
--                                  chose, changes this week (test accounts
--                                  left out).
--
-- Run this once, after 0365, in the SQL Editor.

create table if not exists public.golfer_picks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('hound', 'man', 'woman')),
  tone integer not null check (tone between 1 and 5),
  game text not null check (game in ('golf', 'puttputt', 'range')),
  updated_at timestamptz not null default now()
);

create table if not exists public.golfer_pick_log (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  tone integer not null,
  game text not null,
  at timestamptz not null default now()
);
create index if not exists golfer_pick_log_at on public.golfer_pick_log (at desc);

alter table public.golfer_picks enable row level security;
alter table public.golfer_pick_log enable row level security;
revoke all on public.golfer_picks, public.golfer_pick_log from anon, authenticated;

create or replace function public.note_golfer(p_kind text, p_tone int, p_game text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_kind not in ('hound', 'man', 'woman') or p_game not in ('golf', 'puttputt', 'range')
     or coalesce(p_tone, 0) not between 1 and 5 then
    return;
  end if;
  insert into public.golfer_picks (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game)
    on conflict (user_id) do update set kind = excluded.kind, tone = excluded.tone, game = excluded.game, updated_at = now();
  insert into public.golfer_pick_log (user_id, kind, tone, game) values (me, p_kind, p_tone, p_game);
end;
$$;
revoke execute on function public.note_golfer(text, int, text) from public, anon;
grant execute on function public.note_golfer(text, int, text) to authenticated;

create or replace function public.admin_golfer_overview()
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
    with picks as (select * from public.golfer_picks g where not public.is_test_account(g.user_id)),
    log as (select * from public.golfer_pick_log l where not public.is_test_account(l.user_id))
    select jsonb_build_object(
      'chose', (select count(*) from picks),
      'hound', (select count(*) from picks where kind = 'hound'),
      'man', (select count(*) from picks where kind = 'man'),
      'woman', (select count(*) from picks where kind = 'woman'),
      'tones', (select coalesce(jsonb_object_agg(z.tone, z.n), '{}'::jsonb)
                from (select tone::text as tone, count(*) as n from picks where kind <> 'hound' group by tone) z),
      'by_game', (select coalesce(jsonb_object_agg(z.game, z.n), '{}'::jsonb)
                  from (select game, count(*) as n from log group by game) z),
      'changes_7d', (select count(*) from log where at > now() - interval '7 days'),
      'people_7d', (select count(distinct user_id) from log where at > now() - interval '7 days'))
  );
end;
$$;
revoke execute on function public.admin_golfer_overview() from public, anon;
grant execute on function public.admin_golfer_overview() to authenticated;
