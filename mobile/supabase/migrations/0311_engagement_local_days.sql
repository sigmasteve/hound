-- 0311: Admin → Engagement's "Opened the app", on each person's own day
-- and from every open (Steve, Dec 2026: at 7:09 PM its "Today" showed 0
-- while the User directory showed 49 in the last 24 hours).
--
-- It counted people who claimed the daily bonus, on UTC calendar days: UTC
-- turns over at 7 PM Eastern, so "Today" dropped to 0 every evening, and
-- the bonus is only claimed on Today, so anyone who opened Hound straight
-- into a game, Fasting or a widget link never counted. Now:
--   - an open is any visit Time in Hound recorded (0310, every screen), on
--     the person's own calendar day; days before 0310 still come from the
--     daily bonus, put on the person's own day too
--   - "today" is the admin's own day (soccer_today), and a member's joining
--     day is theirs, so "came back the next day" is on their calendar
-- Everything else in admin_engagement is as it was.
--
-- Run this once, after 0310, in the SQL Editor.

create or replace function public.admin_engagement()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- The admin's own day (it was UTC's, which turned over at 7 PM Eastern).
  today date;
  result jsonb;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  today := public.soccer_today(auth.uid());

  with members as (
    select p.id, p.created_at, (p.created_at at time zone coalesce(p.time_zone, 'America/New_York'))::date as joined_on,
      coalesce(p.time_zone, 'America/New_York') as tz
    from public.profiles p
    where not coalesce(p.is_default_friend, false)
  ),
  -- A day someone opened Hound, on their own calendar: any visit Time in
  -- Hound recorded (0310: every screen), and, for the days before it, the
  -- daily bonus (which only Today claims).
  opens as (
    select t.user_id, t.day
    from public.app_time_days t
    join members m on m.id = t.user_id
    where t.secs > 0 and t.day > today - 75
    union
    select a.user_id, (a.created_at at time zone m.tz)::date
    from public.activity_events a
    join members m on m.id = a.user_id
    where a.kind = 'daily_bonus' and a.created_at > now() - interval '75 days'
  ),
  recent as (
    select m.* from members m where m.created_at > now() - interval '30 days'
  )
  select jsonb_build_object(
    'members', (select count(*) from members),
    'active', jsonb_build_object(
      'day', (select count(distinct user_id) from opens where day >= today - 0),
      'week', (select count(distinct user_id) from opens where day > today - 7),
      'month', (select count(distinct user_id) from opens where day > today - 30)
    ),
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d::date, 'people', (select count(*) from opens o where o.day = d::date)) order by d)
      from generate_series(today - 13, today, interval '1 day') d
    ),
    'new_members', jsonb_build_object(
      'joined', (select count(*) from recent),
      'health', (select count(*) from recent r where exists (
        select 1 from public.daily_step_totals d where d.user_id = r.id and d.steps > 0)),
      'uses', (select count(*) from recent r join public.profiles p on p.id = r.id where cardinality(p.hound_uses) > 0),
      'goals', (select count(*) from recent r join public.hound_settings h on h.user_id = r.id where h.goals_set_at is not null),
      'notifications', (select count(*) from recent r join public.profiles p on p.id = r.id where p.push_permission = 'granted'),
      'friend', (select count(*) from recent r where exists (
        select 1 from public.friendships f
        join public.profiles other
          on other.id = case when f.requester_id = r.id then f.recipient_id else f.requester_id end
        where (f.requester_id = r.id or (f.recipient_id = r.id and f.status = 'accepted'))
          and not other.is_default_friend)),
      'challenge', (select count(*) from recent r where exists (
        select 1 from public.challenge_participants cp where cp.user_id = r.id)),
      'finished_setup', (select count(*) from recent r join public.profiles p on p.id = r.id where p.welcome_done_at is not null),
      'hound_avatar', (select count(*) from recent r join public.profiles p on p.id = r.id where p.equipped_icon_id like 'hound:%')
    ),
    'came_back', jsonb_build_object(
      'next_day_of', (select count(*) from members m where m.joined_on between today - 31 and today - 2),
      'next_day', (select count(*) from members m where m.joined_on between today - 31 and today - 2
        and exists (select 1 from opens o where o.user_id = m.id and o.day = m.joined_on + 1)),
      'second_week_of', (select count(*) from members m where m.joined_on between today - 60 and today - 14),
      'second_week', (select count(*) from members m where m.joined_on between today - 60 and today - 14
        and exists (select 1 from opens o where o.user_id = m.id and o.day between m.joined_on + 7 and m.joined_on + 13))
    ),
    'week', jsonb_build_object(
      'goal_days', (select count(*) from public.activity_events a where a.kind = 'goal_day' and a.created_at > now() - interval '7 days'),
      'treats', (select count(*) from public.kennels k where k.treated_on > today - 7),
      'kennel_items', (select count(*) from public.kennel_purchases k where k.purchased_at > now() - interval '7 days' and k.bones > 0),
      'bone_digs', (select count(*) from public.bone_digs b where b.day > today - 7),
      'bounties', (select count(*) from public.bounties b where b.created_at > now() - interval '7 days'),
      'challenges', (select count(*) from public.challenges c where c.created_at > now() - interval '7 days' and not c.is_global),
      'global_joins', (select count(*) from public.challenge_participants cp join public.challenges c on c.id = cp.challenge_id
        where c.is_global and cp.joined_at > now() - interval '7 days'),
      'sponsor_taps', (select count(*) from public.sponsor_link_clicks s where s.clicked_at > now() - interval '7 days')
    ),
    'kennel', jsonb_build_object(
      'kennels', (select count(*) from public.kennels k join members m on m.id = k.user_id),
      'hound', (select count(*) from public.kennels k join members m on m.id = k.user_id where k.breed_id is null),
      'breeds', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', i.id,
          'name', i.name,
          'wearing', (select count(*) from public.kennels k join members m on m.id = k.user_id where k.breed_id = i.id),
          'bought', (select count(*) from public.kennel_purchases pu join members m on m.id = pu.user_id where pu.item_id = i.id)
        ) order by i.name), '[]'::jsonb)
        from public.kennel_items i where i.slot = 'breed'
      )
    )
  ) into result;

  return result;
end;
$function$;

revoke execute on function public.admin_engagement() from public, anon;
grant execute on function public.admin_engagement() to authenticated;
