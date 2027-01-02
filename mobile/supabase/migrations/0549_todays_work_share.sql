-- 0549: Today's work on Move's share card (Steve, Jan 2027, training for a
-- race of six 5Ks: "a card ... that has the runs and walks ... work that Steve
-- did today"; TW B, "Runs first"). The card is drawn on the phone from today's
-- recordings and Move's list; this only lets 0546's counts keep the picture
-- 'work', so Admin → Fitness → Today's Move card shows how many shared it.
-- Safe before or after the app update: without it a Today's work share is
-- counted with no picture, and nothing else changes.

alter table public.move_shares drop constraint if exists move_shares_picture_check;
alter table public.move_shares add constraint move_shares_picture_check
  check (picture in ('work', 'stats', 'yard3d', 'yard2d', 'hound', 'hound3d'));

create or replace function public.note_move_share(
  p_action text,
  p_picture text,
  p_resting boolean,
  p_breathless boolean,
  p_can_resting boolean,
  p_can_breathless boolean,
  p_workouts integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if p_action not in ('open', 'share') then
    return;
  end if;
  if (select count(*) from public.move_shares m where m.user_id = me and m.created_at > now() - interval '1 day') >= 50 then
    return;
  end if;
  insert into public.move_shares (user_id, action, picture, can_resting, resting, can_breathless, breathless, workouts)
  values (
    me,
    p_action,
    case when p_action = 'share' and p_picture in ('work', 'stats', 'yard3d', 'yard2d', 'hound', 'hound3d') then p_picture end,
    coalesce(p_can_resting, false),
    coalesce(p_can_resting, false) and coalesce(p_resting, false),
    coalesce(p_can_breathless, false),
    coalesce(p_can_breathless, false) and coalesce(p_breathless, false),
    least(greatest(coalesce(p_workouts, 0), 0), 50)
  );
end;
$$;

revoke execute on function public.note_move_share(text, text, boolean, boolean, boolean, boolean, integer) from public, anon;
grant execute on function public.note_move_share(text, text, boolean, boolean, boolean, boolean, integer) to authenticated;

-- To undo: delete from public.move_shares where picture = 'work'; then run
-- 0546's note_move_share and picture check again.
