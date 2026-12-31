-- 0541: the goal card for someone not in a goal-each Global yet (Steve, Dec 31
-- 2026: his son tapped Join on "My 2027: Move at Your Pace" and got an empty
-- board with no goals and no Join). Since PR 1216, Join opens the page's goal
-- pick, which comes from extended_state, but 0534's extended_state answered
-- null to anyone not in it (only members, the creator and admins), so the card
-- never showed. A Global is open to everyone, so anyone signed in now gets its
-- card and can pick a goal and join from it. Friends', club and community
-- challenges keep the members-only rule.
-- Same body as 0534's (renamed to extended_state_base by 0538) with one line
-- added to the check.

create or replace function public.extended_state_base(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cfg public.extended_config;
  c public.challenges;
  today date;
  last_day date;
  mine public.challenge_participants;
  my_first date;
  my_goal numeric;
  my_total numeric := 0;
  fin public.extended_finishers;
  pts boolean;
  out jsonb;
begin
  select * into cfg from public.extended_config;
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended or me is null then
    return null;
  end if;
  if not exists (select 1 from public.challenge_participants p where p.challenge_id = c.id and p.user_id = me)
     and c.created_by is distinct from me
     and not c.is_global
     and not exists (select 1 from public.profiles p where p.id = me and p.is_admin) then
    return null;
  end if;
  if now() < c.ends_at + interval '2 days' then
    perform public.extended_check(c.id);
  end if;
  pts := public.extended_points(c);
  today := public.soccer_today(me);
  last_day := public.extended_last_day(c);
  select * into mine from public.challenge_participants where challenge_id = c.id and user_id = me;
  if found then
    my_first := public.extended_first_day(c, mine.joined_at, me);
    my_goal := coalesce(mine.goal_mi, public.extended_goal(c));
    my_total := public.extended_total(c, me);
    select * into fin from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me;
  end if;

  with people as (
    select p.user_id, p.joined_at, coalesce(p.goal_mi, public.extended_goal(c)) as goal, p.goal_mi is not null as own_goal,
           public.extended_first_day(c, p.joined_at, p.user_id) as first,
           public.extended_total(c, p.user_id) as total,
           exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = p.user_id) as done
    from public.challenge_participants p
    where p.challenge_id = c.id
  ), paced as (
    select x.*,
           x.goal * greatest(0, least(today, last_day) - x.first + 1)::numeric / greatest(1, last_day - x.first + 1) as pace
    from people x
  )
  select jsonb_build_object(
    'name', c.name,
    'unit', case when pts then 'points' else 'miles' end,
    'counts', coalesce(c.counts, 'steps'),
    'stop_every', case when pts then cfg.stop_every end,
    'can_pick', pts and mine.user_id is not null and fin.user_id is null and public.extended_pick_open(c, my_first, today) is not null,
    'pick_phase', case when pts and mine.user_id is not null then public.extended_pick_open(c, my_first, today) end,
    'pick_until', case when pts and my_first is not null then my_first + cfg.pick_days - 1 end,
    'repick_from', case when pts and my_first is not null then (my_first + make_interval(months => cfg.repick_months))::date end,
    'goal', public.extended_goal(c),
    'days', c.duration_days,
    'start_day', c.start_day,
    'last_day', last_day,
    'today', today,
    'day', greatest(0, least(today, last_day) - c.start_day + 1),
    'ended', now() >= c.ends_at,
    'joined', mine.user_id is not null,
    'my_first', my_first,
    'my_goal', my_goal,
    'own_goal', mine.goal_mi is not null,
    'late', my_first is not null and my_first > c.start_day,
    'full_share', case when my_first is not null and my_first > c.start_day then public.extended_share(c, my_first) end,
    'my_total', my_total,
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m.month, 'mi', m.mi) order by m.month), '[]'::jsonb) from (
        select to_char(date_trunc('month', s.day), 'YYYY-MM') as month,
               sum(case when pts then s.steps::numeric else s.distance_mi end) as mi
        from public.progress_snapshots s where s.challenge_id = c.id and s.user_id = me group by 1) m),
    'finished', case when fin.user_id is null then null else jsonb_build_object(
        'on', fin.finished_on, 'goal', fin.goal_mi, 'bones', fin.bones, 'seen', fin.seen_at is not null) end,
    'together', (select coalesce(sum(total), 0) from paced),
    'people', (select count(*) from paced),
    'on_pace', (select count(*) from paced where done or total >= pace),
    'finishers', (select count(*) from paced where done),
    'board', (select coalesce(jsonb_agg(jsonb_build_object(
          'user_id', z.user_id,
          'name', public.board_name(me, z.user_id),
          'me', z.user_id = me,
          'total', round(z.total, 1),
          'goal', z.goal,
          'pace', round(z.pace, 1),
          'done', z.done
        ) order by z.done desc, (z.total / nullif(z.goal, 0)) desc, z.user_id), '[]'::jsonb)
        from paced z)
  ) into out;
  return out;
end;
$$;
revoke execute on function public.extended_state_base(uuid) from public, anon, authenticated;
