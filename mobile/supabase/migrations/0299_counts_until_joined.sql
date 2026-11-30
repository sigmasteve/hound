-- 0299: an admin can turn Move points on (or off) for a Global until
-- anyone has joined, not only until it starts (Steve, Nov 2026: a Punt,
-- Pass & Kick Global published today, starting at midnight so this
-- morning's steps and workouts count, was refused "Only before it starts."
-- when Create turned Move points on, and taken back down). A game's day
-- counts the whole day either way (game_steps, progress_snapshots), so the
-- morning's activity is in.
--
-- Run this once, after 0298, in the SQL Editor.

create or replace function public.admin_set_challenge_counts(p_challenge uuid, p_counts text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c public.challenges;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  if p_counts not in ('steps', 'move') then
    raise exception 'Steps or Move points.';
  end if;
  select * into c from public.challenges where id = p_challenge;
  if c.id is null then
    raise exception 'That challenge isn''t there.';
  end if;
  if c.counts is distinct from p_counts and now() >= c.starts_at
     and exists (select 1 from public.challenge_participants cp where cp.challenge_id = c.id) then
    raise exception 'Only before it starts or anyone joins.';
  end if;
  update public.challenges set counts = p_counts where id = p_challenge;
end;
$function$;
revoke execute on function public.admin_set_challenge_counts(uuid, text) from public, anon;
grant execute on function public.admin_set_challenge_counts(uuid, text) to authenticated;
