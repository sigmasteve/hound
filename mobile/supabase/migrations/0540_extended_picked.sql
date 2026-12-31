-- 0540: tell a real goal pick from the default (Steve, Dec 31 2026: Join on
-- Today's Try this put him in the Move points year on the 2M default, and the
-- board showed "Your goal 2M" collapsed, so he never saw the four choices).
-- Every pick is a row in extended_goal_picks with its goal (0534); joining
-- writes none. extended_state now says `picked`, and the card keeps the goal
-- rows open until there is one.

create or replace function public.extended_state(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  out jsonb := public.extended_state_base(p_challenge);
  cfg public.extended_config;
begin
  if out is null then return null; end if;
  select * into cfg from public.extended_config;
  return out || jsonb_build_object(
    'marks_earned', (select coalesce(jsonb_agg(x.mark order by x.mark), '[]'::jsonb)
                     from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me),
    'marks_new', (select coalesce(jsonb_agg(jsonb_build_object('mark', x.mark, 'bones', x.bones) order by x.mark), '[]'::jsonb)
                  from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me and x.seen_at is null),
    'mark_bones', case when cfg.marks_on then cfg.mark_bones else 0 end,
    'million_bones', case when cfg.marks_on then cfg.million_bones else 0 end,
    'picked', exists (select 1 from public.extended_goal_picks g
                      where g.challenge_id = p_challenge and g.user_id = me and g.goal is not null));
end;
$$;
revoke execute on function public.extended_state(uuid) from public, anon;
grant execute on function public.extended_state(uuid) to authenticated;
