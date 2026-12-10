-- Hound: a sponsor's report in one place, and a PDF to send them (Steve,
-- Dec 2026: "We need to build the mechanisms to get to the reports easy for
-- me, as well as make a shareable PDF"). Until now a Global's sponsor and a
-- game's sponsor were two reports in two folds; now each sponsor has one,
-- with every game it's on (Fetch Trail, Hound Range) and every Global, for
-- any dates.
--
--   admin_sponsor_full_report  one sponsor: its details, the totals, a day
--                              by day, each game's campaign (by placement,
--                              and the game's extras) and each Global (its
--                              players, by placement, a Golf hole), between
--                              two dates (all of it when they're left out).
--   admin_sponsor_index        every sponsor: what's live, this week and all
--                              time, when its report was last sent, and
--                              whether one is due (something of theirs ended
--                              in the last 30 days and no report went since).
--   sponsor_report_log         each report opened and PDF shared
--                              (note_sponsor_report), for "sent" and "due".
--
-- Counts only, as always: nothing about who played goes to a sponsor, and
-- test accounts are left out.
--
-- Run this once, after 0369, in the SQL Editor.

create table if not exists public.sponsor_report_log (
  id bigserial primary key,
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  admin_id uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('open', 'pdf')),
  from_day date,
  to_day date,
  at timestamptz not null default now()
);
create index if not exists sponsor_report_log_sponsor on public.sponsor_report_log (sponsor_id, at desc);
alter table public.sponsor_report_log enable row level security;
revoke all on public.sponsor_report_log from anon, authenticated;

create or replace function public.note_sponsor_report(p_sponsor uuid, p_kind text, p_from date default null, p_to date default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  if p_kind not in ('open', 'pdf') then
    return;
  end if;
  insert into public.sponsor_report_log (sponsor_id, admin_id, kind, from_day, to_day)
  values (p_sponsor, auth.uid(), p_kind, p_from, p_to);
end;
$$;
revoke execute on function public.note_sponsor_report(uuid, text, date, date) from public, anon;
grant execute on function public.note_sponsor_report(uuid, text, date, date) to authenticated;

-- A campaign's state, as Admin's cards say it.
create or replace function public.sponsor_campaign_status(c public.sponsor_campaigns)
returns text
language sql
stable
security definer set search_path = public
as $$
  select case when c.ended_at is not null or now() >= c.ends_at then 'ended'
              when c.paused then 'paused'
              when now() < c.starts_at then 'scheduled'
              when (public.sponsor_live_campaign(c.surface)).id = c.id then 'live'
              else 'waiting' end;
$$;
revoke execute on function public.sponsor_campaign_status(public.sponsor_campaigns) from public, anon, authenticated;

create or replace function public.admin_sponsor_full_report(p_sponsor uuid, p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  s public.sponsors%rowtype;
  d1 date;
  d0 date;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  select * into s from public.sponsors x where x.id = p_sponsor;
  if s.id is null then
    raise exception 'No such sponsor.';
  end if;
  d1 := coalesce(p_to, (now() at time zone 'utc')::date);
  d0 := coalesce(p_from, least(
    (select min(c.starts_at)::date from public.sponsor_campaigns c where c.sponsor_id = s.id),
    (select min(c.starts_at)::date from public.challenges c where c.sponsor_id = s.id and c.is_global),
    d1));
  if d0 > d1 then
    d0 := d1;
  end if;
  return (
    with camp as (
      select c.* from public.sponsor_campaigns c
      where c.sponsor_id = s.id and c.starts_at::date <= d1 and coalesce(c.ended_at, c.ends_at)::date >= d0
    ),
    glob as (
      select c.* from public.challenges c
      where c.sponsor_id = s.id and c.is_global and c.starts_at::date <= d1 and c.ends_at::date >= d0
    ),
    st as (
      select x.* from public.sponsor_stats x join camp on camp.id = x.campaign_id
      where x.day between d0 and d1 and not public.is_test_account(x.user_id)
    ),
    gv as (
      select v.* from public.sponsor_views v join glob on glob.id = v.challenge_id
      where v.day between d0 and d1 and not public.is_test_account(v.user_id)
    ),
    gt as (
      select k.* from public.sponsor_link_clicks k join glob on glob.id = k.challenge_id
      where k.clicked_at::date between d0 and d1 and not public.is_test_account(k.user_id)
    ),
    rw as (
      select r.* from public.sponsor_rewards r join camp on camp.id = r.campaign_id
      where r.day between d0 and d1 and not public.is_test_account(r.user_id)
    ),
    rb as (
      select b.* from public.range_balls b join camp on camp.id = b.sponsor_id
      where b.day between d0 and d1 and not public.is_test_account(b.user_id)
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
          from generate_series(d0, d1, interval '1 day') g(dd)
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
$$;
revoke execute on function public.admin_sponsor_full_report(uuid, date, date) from public, anon;
grant execute on function public.admin_sponsor_full_report(uuid, date, date) to authenticated;

-- Every sponsor, for Admin's list and Needs you.
create or replace function public.admin_sponsor_index()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  wk date := (now() at time zone 'utc')::date - 6;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return coalesce((
    select jsonb_agg(z.j order by z.archived, z.live desc, lower(z.name))
    from (
      select s.name, s.archived_at is not null as archived,
        (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id and public.sponsor_is_live(c))
          + (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global and now() >= c.starts_at and now() < c.ends_at) as live,
        jsonb_build_object(
          'id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color, 'archived', s.archived_at is not null,
          'live', (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id and public.sponsor_is_live(c))
                  + (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global and now() >= c.starts_at and now() < c.ends_at),
          'games', (select count(*) from public.sponsor_campaigns c where c.sponsor_id = s.id),
          'globals', (select count(*) from public.challenges c where c.sponsor_id = s.id and c.is_global),
          'views7d', (select coalesce(sum(x.views), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                      where c.sponsor_id = s.id and x.day >= wk and not public.is_test_account(x.user_id))
                   + (select coalesce(sum(v.views), 0) from public.sponsor_views v join public.challenges c on c.id = v.challenge_id
                      where c.sponsor_id = s.id and v.day >= wk and not public.is_test_account(v.user_id)),
          'taps7d', (select coalesce(sum(x.taps), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                     where c.sponsor_id = s.id and x.day >= wk and not public.is_test_account(x.user_id))
                  + (select count(*) from public.sponsor_link_clicks k join public.challenges c on c.id = k.challenge_id
                     where c.sponsor_id = s.id and k.clicked_at::date >= wk and not public.is_test_account(k.user_id)),
          'viewsAll', (select coalesce(sum(x.views), 0) from public.sponsor_stats x join public.sponsor_campaigns c on c.id = x.campaign_id
                       where c.sponsor_id = s.id and not public.is_test_account(x.user_id))
                    + (select coalesce(sum(v.views), 0) from public.sponsor_views v join public.challenges c on c.id = v.challenge_id
                       where c.sponsor_id = s.id and not public.is_test_account(v.user_id)),
          'lastSent', (select max(l.at) from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf'),
          -- The newest thing of theirs that ended in the last 30 days, if no
          -- report has gone since it ended.
          'due', (
            select jsonb_build_object('name', e.name, 'endedAt', e.ended)
            from (
              select (case c.surface when 'range' then 'Hound Range' when 'fetch_trail' then 'Fetch Trail' else c.surface end) as name,
                     coalesce(c.ended_at, c.ends_at) as ended
              from public.sponsor_campaigns c where c.sponsor_id = s.id
              union all
              select c.name, c.ends_at from public.challenges c where c.sponsor_id = s.id and c.is_global
            ) e
            where e.ended <= now() and e.ended > now() - interval '30 days'
              and not exists (select 1 from public.sponsor_report_log l where l.sponsor_id = s.id and l.kind = 'pdf' and l.at >= e.ended)
            order by e.ended desc limit 1)
        ) as j
      from public.sponsors s
    ) z), '[]'::jsonb);
end;
$$;
revoke execute on function public.admin_sponsor_index() from public, anon;
grant execute on function public.admin_sponsor_index() to authenticated;

-- Undo, if needed:
--   drop function public.admin_sponsor_full_report(uuid, date, date), public.admin_sponsor_index(),
--     public.note_sponsor_report(uuid, text, date, date), public.sponsor_campaign_status(public.sponsor_campaigns);
--   drop table public.sponsor_report_log;
