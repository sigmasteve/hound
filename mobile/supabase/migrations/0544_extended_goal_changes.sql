-- Raised and adjusted goals in a Move points year, and a 5 million goal
-- behind a switch (Steve, Jan 1 2027, on the February mock he hearted: "a
-- modified goal to LOWER, should have an icon or something to indicate that
-- it was modified (not to stigmatize)... However, if it's increased,
-- something also should highlight the increase"; "maybe in a few months, we
-- can add a 5 million points option as well - but can build it as part of
-- this").
--
-- Each person's goal is compared with the first one they picked (in the
-- first week or, from a month after their own first day, any time: 0534):
-- higher is 'up', for everyone to see with the new goal; lower is 'adjusted', a quiet mark with no numbers for anyone
-- but them. Raises of the last 7 days are the board's cheers; a lowered goal
-- is never announced.

alter table public.extended_goal_picks add column if not exists full_pick numeric;
alter table public.extended_config add column if not exists five_m boolean not null default false;

-- 0534's, now keeping the goal as picked (the whole-year number) beside the
-- one scaled to the person's days.
create or replace function public.extended_pick_goal(p_challenge uuid, p_goal numeric)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  cfg public.extended_config;
  c public.challenges;
  p public.challenge_participants;
  first date;
  v numeric;
  phase text;
  prev numeric;
begin
  select * into cfg from public.extended_config;
  select * into c from public.challenges where id = p_challenge;
  if not found or not c.extended or not public.extended_points(c) then
    raise exception 'That isn''t a Move points year challenge.';
  end if;
  select * into p from public.challenge_participants where challenge_id = c.id and user_id = me;
  if not found then
    raise exception 'Join it first.';
  end if;
  if exists (select 1 from public.extended_finishers f where f.challenge_id = c.id and f.user_id = me) then
    raise exception 'You''ve already reached your goal.';
  end if;
  first := public.extended_first_day(c, p.joined_at, me);
  phase := public.extended_pick_open(c, first, public.soccer_today(me));
  if phase is null then
    raise exception 'You can change your goal from %.',
      to_char((first + make_interval(months => cfg.repick_months))::date, 'FMMon FMDD');
  end if;
  prev := coalesce(p.goal_mi, public.extended_goal(c));
  if p_goal is null or p_goal < 100000 or p_goal > 10000000 then
    raise exception 'Pick a goal of 100,000 to 10,000,000.';
  end if;
  v := greatest(1, round(p_goal * greatest(1, public.extended_last_day(c) - first + 1) / greatest(1, c.duration_days)));
  update public.challenge_participants
    set goal_mi = case when v = public.extended_goal(c) then null else v end
  where challenge_id = c.id and user_id = me;
  insert into public.extended_goal_picks (challenge_id, user_id, full_goal, goal, prev_goal, phase, full_pick)
    values (c.id, me, true, v, prev, phase, p_goal);
  return public.extended_state(c.id);
end;
$$;
revoke execute on function public.extended_pick_goal(uuid, numeric) from public, anon;
grant execute on function public.extended_pick_goal(uuid, numeric) to authenticated;

-- Each person's goal change in a challenge: null when their goal is still
-- the first one they picked, else which way it went from it. A change in the
-- first week counts too (Steve, Jan 1 2027: "I want the arrow or indicator
-- to show to others, because I'm going to raise mine to 5 million").
-- Internal.
create or replace function public.extended_goal_change(p_challenge uuid, p_user uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with picks as (
    select g.* from public.extended_goal_picks g
    where g.challenge_id = p_challenge and g.user_id = p_user and g.goal is not null
  ), l as (select * from picks order by at desc, id desc limit 1),
     f as (select * from picks order by at, id limit 1)
  select case
    when l.id = f.id or l.goal = f.goal then null
    else jsonb_build_object(
      'dir', case when l.goal > f.goal then 'up' else 'adjusted' end,
      'at', l.at,
      'goal', l.goal,
      'prev', f.goal,
      'full', l.full_pick,
      'prev_full', f.full_pick)
  end
  from l cross join f;
$$;
revoke execute on function public.extended_goal_change(uuid, uuid) from public, anon, authenticated;

-- 0540's, adding the goal choices, each board row's change and the cheers.
-- Only 'up' carries a number for other people; 'adjusted' is the mark alone,
-- and my own change (my_change) carries both numbers, for me.
create or replace function public.extended_state(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  out jsonb := public.extended_state_base(p_challenge);
  cfg public.extended_config;
  mine jsonb;
begin
  if out is null then return null; end if;
  select * into cfg from public.extended_config;
  mine := public.extended_goal_change(p_challenge, me);
  return out || jsonb_build_object(
    'marks_earned', (select coalesce(jsonb_agg(x.mark order by x.mark), '[]'::jsonb)
                     from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me),
    'marks_new', (select coalesce(jsonb_agg(jsonb_build_object('mark', x.mark, 'bones', x.bones) order by x.mark), '[]'::jsonb)
                  from public.extended_marks x where x.challenge_id = p_challenge and x.user_id = me and x.seen_at is null),
    'mark_bones', case when cfg.marks_on then cfg.mark_bones else 0 end,
    'million_bones', case when cfg.marks_on then cfg.million_bones else 0 end,
    'picked', exists (select 1 from public.extended_goal_picks g
                      where g.challenge_id = p_challenge and g.user_id = me and g.goal is not null),
    'goal_choices', case when cfg.five_m then '[1000000,2000000,3000000,4000000,5000000]'::jsonb
                         else '[1000000,2000000,3000000,4000000]'::jsonb end,
    'my_change', mine,
    'changes', (select coalesce(jsonb_object_agg(z.user_id::text,
                  case when z.ch->>'dir' = 'up'
                       then jsonb_build_object('dir', 'up', 'full', coalesce(z.ch->'full', z.ch->'goal'))
                       else jsonb_build_object('dir', 'adjusted') end), '{}'::jsonb)
                from (select p.user_id, public.extended_goal_change(p_challenge, p.user_id) as ch
                      from public.challenge_participants p where p.challenge_id = p_challenge) z
                where z.ch is not null),
    'cheers', (select coalesce(jsonb_agg(jsonb_build_object(
                  'user_id', g.user_id, 'name', public.board_name(me, g.user_id),
                  'full', coalesce(g.full_pick, g.goal), 'at', g.at) order by g.at desc), '[]'::jsonb)
               from (select distinct on (x.user_id) x.*
                     from public.extended_goal_picks x
                     where x.challenge_id = p_challenge and x.goal is not null and x.goal > x.prev_goal
                       and x.at > now() - interval '7 days' and not public.is_test_account(x.user_id)
                     order by x.user_id, x.at desc) g
               where (public.extended_goal_change(p_challenge, g.user_id)->>'dir') = 'up'));
end;
$$;
revoke execute on function public.extended_state(uuid) from public, anon;
grant execute on function public.extended_state(uuid) to authenticated;

-- Admin: how many raised or adjusted, and the 5 million switch.
create or replace function public.admin_extended_changes_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return (
    with ppl as (
      select p.challenge_id, p.user_id, public.extended_goal_change(c.id, p.user_id) as ch
      from public.challenges c join public.challenge_participants p on p.challenge_id = c.id
      where c.extended and public.extended_points(c) and not public.is_test_account(p.user_id)
    )
    select jsonb_build_object(
      'five_m', (select five_m from public.extended_config),
      'raised', (select count(*) from ppl where ch->>'dir' = 'up'),
      'adjusted', (select count(*) from ppl where ch->>'dir' = 'adjusted'),
      'changes', (select count(*) from ppl where ch is not null),
      'five_m_picked', (select count(*) from public.challenge_participants p join public.challenges c on c.id = p.challenge_id
                        where c.extended and public.extended_points(c) and not public.is_test_account(p.user_id)
                          and (select g.full_pick from public.extended_goal_picks g
                               where g.challenge_id = c.id and g.user_id = p.user_id and g.goal is not null
                               order by g.at desc, g.id desc limit 1) >= 5000000)));
  end;
$$;
revoke execute on function public.admin_extended_changes_overview() from public, anon;
grant execute on function public.admin_extended_changes_overview() to authenticated;

create or replace function public.admin_set_extended_five_m(p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  update public.extended_config set five_m = coalesce(p_on, five_m), updated_at = now() where id;
  return public.admin_extended_changes_overview();
end;
$$;
revoke execute on function public.admin_set_extended_five_m(boolean) from public, anon;
grant execute on function public.admin_set_extended_five_m(boolean) to authenticated;
