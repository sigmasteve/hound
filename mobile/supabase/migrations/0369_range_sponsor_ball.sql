-- Hound: Hound Range's sponsor gives a bonus ball for a visit (Steve, Dec
-- 2026: "I like the 'See the offer', by clicking it - shouldn't something
-- happen within the game or give a bonus or something"). Like Fetch Trail's
-- "Visit & keep going" (a free Golden Bone, 0363): tap the sponsor between
-- balls (the bay screen) or after your last ball (the finish), and back from
-- their page you get a ball more today, once a day.
--
--   range_config.sponsor_balls  balls a visit gives (1; 0 turns it off).
--   sponsor_rewards             kind 'ball', with the challenge it's for.
--   range_allow                 adds today's bonus balls to the bucket.
--   range_sponsor_offer         whether today's is still there.
--   range_sponsor_visit         gives it (the live campaign, once a day).
--   admin_sponsor_campaigns     the report adds the bonus balls and visitors.
--   admin_set_range_config      takes sponsor_balls.
--
-- Run this once, after 0368, in the SQL Editor.

alter table public.range_config add column if not exists sponsor_balls integer not null default 1 check (sponsor_balls between 0 and 5);

alter table public.sponsor_rewards add column if not exists challenge_id uuid references public.challenges(id) on delete cascade;
alter table public.sponsor_rewards drop constraint if exists sponsor_rewards_kind_check;
alter table public.sponsor_rewards add constraint sponsor_rewards_kind_check check (kind in ('continue', 'treats', 'ball'));

-- 0365's, with the bonus balls.
create or replace function public.range_allow(p_challenge uuid, p_user uuid, p_day date)
returns table (points int, balls int, next_at int, strength_pts int, cardio_pts int, power boolean, steady boolean)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  cfg public.range_config;
begin
  select * into cfg from public.range_config where id;
  points := public.game_steps(p_challenge, p_user, p_day);
  balls := least(cfg.max_balls, cfg.free_balls + cfg.balls_per * (points / cfg.per_pts));
  next_at := case when balls < cfg.max_balls then (points / cfg.per_pts + 1) * cfg.per_pts end;
  -- A visit to the sponsor's page today (0369): its bonus balls, on top.
  balls := balls + coalesce((select sum(r.amount) from public.sponsor_rewards r
                              where r.user_id = p_user and r.challenge_id = p_challenge and r.day = p_day and r.kind = 'ball'), 0)::int;
  select coalesce(sum(i.pts) filter (where i.activity in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int,
         coalesce(sum(i.pts) filter (where i.activity not in ('strength_light', 'strength_heavy', 'cross_training')), 0)::int
    into strength_pts, cardio_pts
    from public.move_day_items(p_user, p_day) i where i.kind not in ('dup', 'covered');
  power := strength_pts >= cfg.power_need;
  steady := cardio_pts >= cfg.steady_need;
  return next;
end;
$$;
revoke execute on function public.range_allow(uuid, uuid, date) from public, anon, authenticated;

-- Whether today's bonus ball is still there for this challenge.
create or replace function public.range_sponsor_offer(p_challenge uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.sponsor_campaigns := public.sponsor_live_campaign('range');
  n int := (select sponsor_balls from public.range_config where id);
begin
  if me is null or c.id is null or n <= 0
     or not ('bay_screen' = any (c.placements) or 'finish' = any (c.placements)) then
    return jsonb_build_object('balls', 0, 'done', false);
  end if;
  return jsonb_build_object('balls', n, 'campaign', c.id,
    'done', exists (select 1 from public.sponsor_rewards r
                    where r.campaign_id = c.id and r.user_id = me and r.day = public.soccer_today(me) and r.kind = 'ball'));
end;
$$;
revoke execute on function public.range_sponsor_offer(uuid) from public, anon;
grant execute on function public.range_sponsor_offer(uuid) to authenticated;

-- Back from the sponsor's page: today's bonus ball, once a day.
create or replace function public.range_sponsor_visit(p_challenge uuid)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.sponsor_campaigns := public.sponsor_live_campaign('range');
  n int := (select sponsor_balls from public.range_config where id);
  ch public.challenges;
  d date := public.soccer_today(me);
begin
  if me is null then
    raise exception 'Sign in to do that.';
  end if;
  if c.id is null or n <= 0 or not ('bay_screen' = any (c.placements) or 'finish' = any (c.placements)) then
    raise exception 'That offer has ended.';
  end if;
  select * into ch from public.challenges x where x.id = p_challenge;
  if ch.id is null or ch.kind::text <> 'range' or now() < ch.starts_at or now() >= ch.ends_at
     or not exists (select 1 from public.challenge_participants cp where cp.challenge_id = p_challenge and cp.user_id = me) then
    raise exception 'Join Hound Range to play.';
  end if;
  if exists (select 1 from public.sponsor_rewards r where r.campaign_id = c.id and r.user_id = me and r.day = d and r.kind = 'ball') then
    return jsonb_build_object('balls', 0);
  end if;
  insert into public.sponsor_rewards (campaign_id, user_id, day, kind, amount, challenge_id) values (c.id, me, d, 'ball', n, p_challenge);
  return jsonb_build_object('balls', n);
end;
$$;
revoke execute on function public.range_sponsor_visit(uuid) from public, anon;
grant execute on function public.range_sponsor_visit(uuid) to authenticated;

create or replace function public.admin_set_range_config(p_config jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'not authorized';
  end if;
  update public.range_config set
    free_balls = coalesce((p_config ->> 'free_balls')::int, free_balls),
    per_pts = coalesce((p_config ->> 'per_pts')::int, per_pts),
    balls_per = coalesce((p_config ->> 'balls_per')::int, balls_per),
    max_balls = coalesce((p_config ->> 'max_balls')::int, max_balls),
    power_need = coalesce((p_config ->> 'power_need')::int, power_need),
    steady_need = coalesce((p_config ->> 'steady_need')::int, steady_need),
    power_yd = coalesce((p_config ->> 'power_yd')::int, power_yd),
    golden_mult = coalesce((p_config ->> 'golden_mult')::int, golden_mult),
    sponsor_mult = coalesce((p_config ->> 'sponsor_mult')::int, sponsor_mult),
    paw_rate = coalesce((p_config ->> 'paw_rate')::int, paw_rate),
    sponsor_balls = coalesce((p_config ->> 'sponsor_balls')::int, sponsor_balls),
    updated_at = now()
  where id;
  return (select to_jsonb(x) - 'id' from public.range_config x where x.id);
end;
$$;
revoke execute on function public.admin_set_range_config(jsonb) from public, anon;
grant execute on function public.admin_set_range_config(jsonb) to authenticated;

-- 0367's, with Hound Range's bonus balls from a visit.
create or replace function public.admin_sponsor_campaigns()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return jsonb_build_object(
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'surface', c.surface, 'name', c.name, 'logo', c.logo_url, 'color', c.color,
        'link', c.link_url, 'label', c.link_label, 'message', c.message, 'sign', c.sign_text,
        'startsAt', c.starts_at, 'endsAt', c.ends_at, 'paused', c.paused, 'endedAt', c.ended_at,
        'placements', to_jsonb(c.placements), 'continuesDay', c.visit_continues_day, 'lookTreats', c.look_treats,
        'target', c.range_target, 'prizeNote', c.prize_note,
        'sponsorId', c.sponsor_id,
        'status', case when c.ended_at is not null or now() >= c.ends_at then 'ended'
                       when c.paused then 'paused'
                       when now() < c.starts_at then 'scheduled'
                       when (public.sponsor_live_campaign(c.surface)).id = c.id then 'live'
                       else 'waiting' end,
        'report', (
          select jsonb_build_object(
            'people', count(distinct s.user_id),
            'views', coalesce(sum(s.views), 0),
            'seconds', coalesce(sum(s.seconds), 0),
            'taps', coalesce(sum(s.taps), 0),
            'byPlacement', coalesce((
              select jsonb_object_agg(x.placement, jsonb_build_object('views', x.v, 'seconds', x.s, 'taps', x.t))
              from (select s2.placement, sum(s2.views) v, sum(s2.seconds) s, sum(s2.taps) t
                    from public.sponsor_stats s2
                    where s2.campaign_id = c.id and not public.is_test_account(s2.user_id)
                    group by s2.placement) x), '{}'::jsonb),
            'continues', (select count(*) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'continue' and not public.is_test_account(r.user_id)),
            'treats', (select coalesce(sum(r.amount), 0) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'treats' and not public.is_test_account(r.user_id)),
            'lookers', (select count(distinct r.user_id) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'treats' and not public.is_test_account(r.user_id)),
            'targetHits', (select count(*) from public.range_balls b where b.sponsor_id = c.id and b.sponsor_hit and not public.is_test_account(b.user_id)),
            'goldenBalls', (select count(*) from public.range_balls b where b.sponsor_id = c.id and b.golden and not public.is_test_account(b.user_id)),
            'bonusBalls', (select coalesce(sum(r.amount), 0) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'ball' and not public.is_test_account(r.user_id)),
            'visitors', (select count(distinct r.user_id) from public.sponsor_rewards r where r.campaign_id = c.id and r.kind = 'ball' and not public.is_test_account(r.user_id)))
          from public.sponsor_stats s
          where s.campaign_id = c.id and not public.is_test_account(s.user_id))
      ) order by c.starts_at desc, c.created_at desc)
      from public.sponsor_campaigns c), '[]'::jsonb),
    'sponsors', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'logo', s.logo_url, 'color', s.color, 'link', s.link_url, 'label', s.link_label,
        'message', s.message, 'sign', s.sign_text, 'archived', s.archived_at is not null)
        order by s.archived_at nulls first, lower(s.name))
      from public.sponsors s), '[]'::jsonb),
    'week', (
      select jsonb_build_object(
        'live', (select count(*) from public.sponsor_campaigns c where public.sponsor_is_live(c)),
        'people', count(distinct s.user_id),
        'views', coalesce(sum(s.views), 0),
        'seconds', coalesce(sum(s.seconds), 0),
        'taps', coalesce(sum(s.taps), 0))
      from public.sponsor_stats s
      where s.day > (now() at time zone 'utc')::date - 7 and not public.is_test_account(s.user_id)));
end;
$$;
revoke execute on function public.admin_sponsor_campaigns() from public, anon;
grant execute on function public.admin_sponsor_campaigns() to authenticated;
