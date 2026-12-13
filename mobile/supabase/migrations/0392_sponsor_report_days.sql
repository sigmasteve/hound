-- 0392: a sponsor's full report (0370, last redefined in 0384) left out a
-- day of activity at either end. Its default range was UTC's dates (from the
-- first start's date to today in UTC), but every row (views, taps, rounds,
-- rewards) is dated by the player's own day: in the Americas just after
-- midnight UTC that's still yesterday, before the first start's date, and in
-- India in the evening it's already tomorrow, after "today". The default now
-- runs a day either side. Ranges the app passes (This month, 30 days, 7
-- days) are unchanged. Caught by tests 250 and 251, which failed when CI ran
-- at 01:06 UTC.

CREATE OR REPLACE FUNCTION public.admin_sponsor_full_report(p_sponsor uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.sponsors%rowtype;
  d1 date;
  d0 date;
  f0 date;
  f1 date;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  select * into s from public.sponsors x where x.id = p_sponsor;
  if s.id is null then
    raise exception 'No such sponsor.';
  end if;
  -- d0..d1 is the report's range, as before: the first start's date to
  -- today in UTC unless the app passes dates. The rows are dated by each
  -- player's own day, which can be a day behind (the Americas) or ahead
  -- (India, Asia), so with no dates passed the rows are read a day either
  -- side (f0..f1), and the day by day stretches to a day that had any.
  d1 := coalesce(p_to, (now() at time zone 'utc')::date);
  d0 := coalesce(p_from, least(
    (select min(c.starts_at)::date from public.sponsor_campaigns c where c.sponsor_id = s.id),
    (select min(c.starts_at)::date from public.challenges c where c.sponsor_id = s.id and c.is_global),
    d1));
  if d0 > d1 then
    d0 := d1;
  end if;
  f0 := case when p_from is null then d0 - 1 else d0 end;
  f1 := case when p_to is null then d1 + 1 else d1 end;
  return (
    with camp as (
      select c.* from public.sponsor_campaigns c
      where c.sponsor_id = s.id and c.starts_at::date <= f1 and coalesce(c.ended_at, c.ends_at)::date >= f0
    ),
    glob as (
      select c.* from public.challenges c
      where c.sponsor_id = s.id and c.is_global and c.starts_at::date <= f1 and c.ends_at::date >= f0
    ),
    st as (
      select x.* from public.sponsor_stats x join camp on camp.id = x.campaign_id
      where x.day between f0 and f1 and not public.is_test_account(x.user_id)
    ),
    gv as (
      select v.* from public.sponsor_views v join glob on glob.id = v.challenge_id
      where v.day between f0 and f1 and not public.is_test_account(v.user_id)
    ),
    gt as (
      select k.* from public.sponsor_link_clicks k join glob on glob.id = k.challenge_id
      where k.clicked_at::date between f0 and f1 and not public.is_test_account(k.user_id)
    ),
    rw as (
      select r.* from public.sponsor_rewards r join camp on camp.id = r.campaign_id
      where r.day between f0 and f1 and not public.is_test_account(r.user_id)
    ),
    rb as (
      select b.* from public.range_balls b join camp on camp.id = b.sponsor_id
      where b.day between f0 and f1 and not public.is_test_account(b.user_id)
    ),
    tr as (
      select t.* from public.threept_rounds t join camp on camp.id = t.sponsor_id
      where t.day between f0 and f1 and t.done and not public.is_test_account(t.user_id)
    ),
    dk as (
      select t.* from public.dunk_attempts t join camp on camp.id = t.sponsor_id
      where t.day between f0 and f1 and not public.is_test_account(t.user_id)
    )
    select jsonb_build_object(
      'sponsor', jsonb_build_object('id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color,
                                    'link', s.link_url, 'label', s.link_label, 'message', s.message),
      'from', d0,
      'to', d1,
      'generatedAt', now(),
      'totals', jsonb_build_object(
        'people', (select count(distinct u) from (select st.user_id u from st union select gv.user_id from gv union select gt.user_id from gt) x),
        'views', (select coalesce(sum(st.views), 0) from st) + (select coalesce(sum(gv.views), 0) from gv),
        'seconds', (select coalesce(sum(st.seconds), 0) from st),
        'taps', (select coalesce(sum(st.taps), 0) from st) + (select count(*) from gt),
        'games', (select count(*) from camp),
        'globals', (select count(*) from glob)),
      'days', (
        select coalesce(jsonb_agg(jsonb_build_object('day', z.dd, 'views', z.v, 'taps', z.t) order by z.dd), '[]'::jsonb)
        from (
          select g.dd::date as dd,
            (select coalesce(sum(st.views), 0) from st where st.day = g.dd::date)
              + (select coalesce(sum(gv.views), 0) from gv where gv.day = g.dd::date) as v,
            (select coalesce(sum(st.taps), 0) from st where st.day = g.dd::date)
              + (select count(*) from gt where gt.clicked_at::date = g.dd::date) as t
          from generate_series(
            least(d0, (select min(a.day) from (select st.day from st union all select gv.day from gv union all select gt.clicked_at::date from gt) a)),
            greatest(d1, (select max(a.day) from (select st.day from st union all select gv.day from gv union all select gt.clicked_at::date from gt) a)),
            interval '1 day') g(dd)
        ) z),
      'games', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', c.id, 'surface', c.surface,
          'startsAt', c.starts_at, 'endsAt', coalesce(c.ended_at, c.ends_at),
          'status', public.sponsor_campaign_status(c),
          'placements', to_jsonb(c.placements),
          'people', (select count(distinct st.user_id) from st where st.campaign_id = c.id),
          'views', (select coalesce(sum(st.views), 0) from st where st.campaign_id = c.id),
          'seconds', (select coalesce(sum(st.seconds), 0) from st where st.campaign_id = c.id),
          'taps', (select coalesce(sum(st.taps), 0) from st where st.campaign_id = c.id),
          'byPlacement', coalesce((
            select jsonb_object_agg(z.placement, jsonb_build_object('views', z.v, 'seconds', z.sec, 'taps', z.t, 'people', z.p))
            from (select st.placement, sum(st.views) v, sum(st.seconds) sec, sum(st.taps) t, count(distinct st.user_id) p
                  from st where st.campaign_id = c.id group by st.placement) z), '{}'::jsonb),
          'continues', (select count(*) from rw where rw.campaign_id = c.id and rw.kind = 'continue'),
          'treats', (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'treats'),
          'lookers', (select count(distinct rw.user_id) from rw where rw.campaign_id = c.id and rw.kind = 'treats'),
          'bonusBalls', (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'ball'),
          'visitors', (select count(distinct rw.user_id) from rw where rw.campaign_id = c.id and rw.kind = 'ball'),
          'targetHits', (select count(*) from rb where rb.sponsor_id = c.id and rb.sponsor_hit),
          'goldenBalls', (select count(*) from rb where rb.sponsor_id = c.id and rb.golden),
          'deepBalls', case when c.surface = 'threept' then (select coalesce(sum(rw.amount), 0) from rw where rw.campaign_id = c.id and rw.kind = 'ball') end,
          'deepShot', case when c.surface = 'threept' then (select count(*) from tr where tr.sponsor_id = c.id and tr.deep_shot) end,
          'deepMade', case when c.surface = 'threept' then (select count(*) from tr where tr.sponsor_id = c.id and tr.deep_made) end,
          'carVisits', case when c.surface = 'dunk' then (select count(*) from rw where rw.campaign_id = c.id and rw.kind = 'car') end,
          'carVisitors', case when c.surface = 'dunk' then (select count(distinct rw.user_id) from rw where rw.campaign_id = c.id and rw.kind = 'car') end,
          'carJumps', case when c.surface = 'dunk' then (select count(*) from dk where dk.sponsor_id = c.id and dk.car) end,
          'carMade', case when c.surface = 'dunk' then (select count(*) from dk where dk.sponsor_id = c.id and dk.car and dk.made) end,
          'target', c.range_target,
          'prizeNote', c.prize_note
        ) order by c.starts_at), '[]'::jsonb)
        from camp c),
      'globals', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', g.id, 'name', g.name, 'kind', g.kind,
          'startsAt', g.starts_at, 'endsAt', g.ends_at,
          'status', case when now() >= g.ends_at then 'ended' when now() < g.starts_at then 'scheduled' else 'live' end,
          'players', (select count(*) from public.challenge_participants cp
                      where cp.challenge_id = g.id and not public.is_test_account(cp.user_id)),
          'people', (select count(distinct gv.user_id) from gv where gv.challenge_id = g.id),
          'views', (select coalesce(sum(gv.views), 0) from gv where gv.challenge_id = g.id),
          'taps', (select count(*) from gt where gt.challenge_id = g.id),
          'byPlacement', coalesce((
            select jsonb_object_agg(z.placement, jsonb_build_object('views', z.v, 'people', z.p, 'taps', z.t))
            from (select pl.placement,
                    (select coalesce(sum(gv.views), 0) from gv where gv.challenge_id = g.id and gv.placement = pl.placement) v,
                    (select count(distinct gv.user_id) from gv where gv.challenge_id = g.id and gv.placement = pl.placement) p,
                    (select count(*) from gt where gt.challenge_id = g.id and gt.placement = pl.placement) t
                  from unnest(array['presented', 'today', 'board', 'course', 'hole', 'finish', 'prizes']) pl(placement)) z
            where z.v > 0 or z.t > 0), '{}'::jsonb),
          'prizeNote', g.sponsor_prize_note,
          'hole', case when g.kind::text = 'golf' and g.sponsor_hole is not null then jsonb_build_object(
            'hole', g.sponsor_hole,
            'played', (select count(*) from public.golf_shots x where x.challenge_id = g.id
                       and public.golf_course_no(x.hole) = g.sponsor_hole and x.score is not null),
            'birdies', (select count(*) from public.golf_shots x where x.challenge_id = g.id
                        and public.golf_course_no(x.hole) = g.sponsor_hole and x.holed and x.score <= x.par - 1),
            'bones', (select coalesce(sum(p.sponsor_bones), 0) from public.golf_players p where p.challenge_id = g.id)) end
        ) order by g.starts_at), '[]'::jsonb)
        from glob g),
      'lastSent', (select max(l.at) from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf')
    )
  );
end;
$function$;

revoke execute on function public.admin_sponsor_full_report(uuid, date, date) from public, anon;
grant execute on function public.admin_sponsor_full_report(uuid, date, date) to authenticated;
