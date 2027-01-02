-- 0549: Today's work on Move's share card (Steve, Jan 2027, training for a
-- race of six 5Ks: "a card ... that has the runs and walks ... work that Steve
-- did today"; TW B, "Runs first"). The card is drawn on the phone from today's
-- recordings and Move's list; this only lets 0546's counts keep the picture
-- 'work', so Admin → Fitness → Today's Move card shows how many shared it.
-- Run it before the app update: 0546's Admin count failed on a share with no
-- picture, which is what a Today's work share is without this. Admin now counts
-- any such share as 'other' too.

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

create or replace function public.admin_move_share_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    with m as (
      select m.* from public.move_shares m
      join public.profiles p on p.id = m.user_id
      where not coalesce(p.is_test, false)
    ), wk as (select * from m where created_at >= since),
    sh as (select * from wk where action = 'share')
    select jsonb_build_object(
      'tried', (select count(distinct user_id) from m where action = 'share'),
      'people_7d', (select count(distinct user_id) from sh),
      'opens_7d', (select count(*) from wk where action = 'open'),
      'shares_7d', (select count(*) from sh),
      'pictures', coalesce((select jsonb_object_agg(picture, n) from (select coalesce(picture, 'other') as picture, count(*) as n from sh group by 1) x), '{}'::jsonb),
      'resting_offered_7d', (select count(*) from sh where can_resting),
      'resting_on_7d', (select count(*) from sh where resting),
      'breathless_offered_7d', (select count(*) from sh where can_breathless),
      'breathless_on_7d', (select count(*) from sh where breathless),
      'workouts', coalesce((select jsonb_object_agg(k, n) from (
        select case when workouts = 0 then '0' when workouts = 1 then '1' when workouts = 2 then '2' else '3+' end as k, count(*) as n
        from sh group by 1) x), '{}'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_move_share_overview() from public, anon;
grant execute on function public.admin_move_share_overview() to authenticated;

-- To undo: delete from public.move_shares where picture = 'work'; then run
-- 0546's note_move_share and picture check again.
