-- Hound: who shoots in H-O-R-S-E in 3D (Steve, Dec 2026: "Now do H-O-R-S-E
-- in 3D"): the golf games' pick (your hound, a man or a woman) shoots there
-- too, so a pick made there is noted as H-O-R-S-E's: note_golfer and
-- golfer_picks take 'horse'.
--
-- Run this once, after 0001-0377, in the SQL Editor.

alter table public.golfer_picks drop constraint if exists golfer_picks_game_check;
alter table public.golfer_picks add constraint golfer_picks_game_check
  check (game in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse'));

create or replace function public.note_golfer(p_kind text, p_tone int, p_game text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null or p_kind not in ('hound', 'man', 'woman') or p_game not in ('golf', 'puttputt', 'range', 'derby', 'baseball', 'horse')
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
